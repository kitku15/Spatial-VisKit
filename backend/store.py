import gc
import json
import logging
import os
import re
import threading
import time
import traceback
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote

import fsspec
import numpy as np
import pandas as pd
import requests
import urllib3
import zarr

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

_LOCAL_DATA_URL_RE = re.compile(r"/api/local-data/([^/?#]+)")
_SKIP_SCAN_DIRS = {"aux_data", "node_modules", "__pycache__", ".git", ".next"}


def as_str_series(s: pd.Series, fill: str = "Unknown") -> pd.Series:
    """Safely fill NA and convert a Series (including pd.Categorical) to strings."""
    if isinstance(s.dtype, pd.CategoricalDtype):
        if s.isna().any():
            if fill not in s.cat.categories:
                s = s.cat.add_categories([fill])
            s = s.fillna(fill)
        return s.astype(str)
    return s.fillna(fill).astype(str)


def get_local_datasets_root() -> Path | None:
    """Return the configured local datasets directory if set and present on disk."""
    raw = os.getenv("LOCAL_DATASETS_DIR", "").strip()
    if not raw:
        return None
    p = Path(raw).expanduser()
    if p.exists() and p.is_dir():
        return p.resolve()
    return None


def _sanitize_dataset_id(rel_parts: tuple[str, ...], fallback_name: str) -> str:
    raw = "__".join(rel_parts) if rel_parts else fallback_name
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", raw).strip("._-")
    return safe or "local_dataset"


def discover_local_datasets(max_depth: int = 3) -> dict[str, Path]:
    """Scan LOCAL_DATASETS_DIR (up to max_depth) for folders containing dataset_config.json."""
    root = get_local_datasets_root()
    if root is None:
        return {}

    found: dict[str, Path] = {}

    def _walk(current: Path, depth: int) -> None:
        cfg_file = current / "dataset_config.json"
        if cfg_file.is_file():
            rel = current.relative_to(root)
            ds_id = _sanitize_dataset_id(rel.parts, root.name)
            base_id = ds_id
            suffix = 2
            while ds_id in found and found[ds_id] != current:
                ds_id = f"{base_id}_{suffix}"
                suffix += 1
            found[ds_id] = current
            return  # Don't descend inside a dataset bundle

        if depth >= max_depth:
            return

        try:
            children = sorted(current.iterdir(), key=lambda c: c.name.lower())
        except OSError:
            return

        for child in children:
            if not child.is_dir():
                continue
            name = child.name
            if (
                name.startswith(".")
                or name.endswith(".zarr")
                or name in _SKIP_SCAN_DIRS
            ):
                continue
            _walk(child, depth + 1)

    _walk(root, 0)
    return found


def resolve_local_dataset_dir(data_url: str) -> Path | None:
    """If data_url points to /api/local-data/<dataset_id>, resolve its local Path on disk."""
    if not data_url:
        return None
    clean = data_url.rstrip("/")
    m = _LOCAL_DATA_URL_RE.search(clean)
    if not m:
        return None
    ds_id = unquote(m.group(1))
    return discover_local_datasets().get(ds_id)


class DataStore:
    def __init__(self, base_url: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.config_url = f"{self.base_url}/dataset_config.json"
        self.local_dir: Path | None = resolve_local_dataset_dir(self.base_url)

        # Zarr & Data State
        self.zarr_url: str | None = None
        self.zarr_store: zarr.Group | None = None
        self.obs_df: pd.DataFrame | None = None
        self.var_df: pd.DataFrame | None = None
        self.tf_zarr_url: str | None = None
        self.tf_zarr_store: zarr.Group | None = None
        self.tf_var_df: pd.DataFrame | None = None
        self._tf_probed: bool = False
        self._tf_lock = threading.Lock()
        self._obsm_cache: dict[str, object] = {}
        self._obsm_lock = threading.Lock()

        # Configuration Settings
        self.slide_col: str | None = None
        self.sample_col: str | None = None
        self.spatial_key: str | None = None
        self.vitessce_dot_size: int = 2
        self.primary_annotation: str = "Final_Annotation"
        self.dynamic_annotations: list[dict[str, str]] = [
            {"name": "Cell Clusters (Leiden)", "prefix": "leiden"}
        ]
        self.extra_obs_sets: list[dict[str, str]] = []
        self.tf_zarr_filename: str = ""
        self.zarr_filename_actual: str = ""
        self.available_embeddings: list[dict[str, str]] = []
        self.has_segmentations: bool = True

    def load_data(self) -> None:
        self._load_config_json()

        if not self.zarr_filename_actual:
            logger.warning("No zarr_filename found in remote dataset_config.json!")
            return

        self.zarr_url = f"{self.base_url}/{self.zarr_filename_actual}"
        if self.local_dir is not None:
            local_zarr_path = self.local_dir / self.zarr_filename_actual
            logger.info(f"Opening local Zarr store directly from {local_zarr_path}...")
        else:
            logger.info(f"Connecting to remote Zarr store at {self.zarr_url}...")

        try:
            t0 = time.perf_counter()
            if self.local_dir is not None:
                local_zarr_str = str(self.local_dir / self.zarr_filename_actual)
                try:
                    self.zarr_store = zarr.open_consolidated(local_zarr_str, mode="r")
                    logger.info(
                        "Opened local Zarr store using consolidated metadata (.zmetadata)"
                    )
                except Exception:
                    self.zarr_store = zarr.open(local_zarr_str, mode="r")
            else:
                # Create an HTTP mapper so Zarr can stream chunks from Cloudflare
                mapper = fsspec.get_mapper(self.zarr_url)
                try:
                    self.zarr_store = zarr.open_consolidated(mapper, mode="r")
                    logger.info(
                        "Opened Zarr store using consolidated metadata (.zmetadata)"
                    )
                except Exception:
                    self.zarr_store = zarr.open(mapper, mode="r")

            self._load_dataframes()
            self._auto_detect_config()
            self._populate_metadata()

            logger.info(
                f"Dataset ready ({len(self.obs_df) if self.obs_df is not None else 0} cells) "
                f"in {time.perf_counter() - t0:.2f}s"
            )
        except Exception as e:
            logger.error(f"FATAL ERROR ON STARTUP: {e}")
            traceback.print_exc()
            # Reset states so it knows it failed
            self.zarr_store = None
            self.obs_df = None
            self.var_df = None

    def _load_config_json(self) -> None:
        try:
            config = None
            if self.local_dir is not None:
                cfg_path = self.local_dir / "dataset_config.json"
                if cfg_path.is_file():
                    with open(cfg_path, "r", encoding="utf-8") as f:
                        config = json.load(f)
                else:
                    logger.error(f"Local dataset_config.json not found: {cfg_path}")
                    return
            else:
                resp = requests.get(self.config_url, verify=False)
                if resp.status_code == 200:
                    config = resp.json()
                else:
                    logger.error(
                        f"Cloudflare returned HTTP {resp.status_code} for config: {resp.text}"
                    )
                    return

            if isinstance(config, dict):
                self.zarr_filename_actual = config.get("zarr_filename", "")
                self.tf_zarr_filename = config.get("tf_zarr_filename", "")
                self.slide_col = config.get("slide_col")

                # THESE MUST BE OUTSIDE THE ELSE BLOCK!
                self.sample_col = config.get("sample_col")
                self.spatial_key = config.get("spatial_key")
                self.vitessce_dot_size = config.get("vitessce_dot_size", 2)
                self.primary_annotation = config.get(
                    "primary_annotation", "Final_Annotation"
                )
                self.dynamic_annotations = config.get(
                    "dynamic_annotations",
                    [{"name": "Cell Clusters (Leiden)", "prefix": "leiden"}],
                )
                self.extra_obs_sets = config.get("extra_obs_sets", [])
                self.available_embeddings = config.get(
                    "available_embeddings",
                    [{"name": "UMAP", "path": "obsm/X_umap"}],
                )
                if (
                    "has_segmentations" in config
                    and config["has_segmentations"] is not None
                ):
                    self.has_segmentations = bool(config["has_segmentations"])
                else:
                    self.has_segmentations = True
        except Exception as e:
            logger.warning(f"Failed to parse dataset_config.json: {e}")

    def _load_dataframes(self) -> None:
        # FIX 1: 'is None' prevents HTTP directory listing
        if self.zarr_store is None:
            return

        try:
            logger.info("Fetching /obs directly to avoid listing...")
            obs_group = self.zarr_store["obs"]
            obs_dict = {}

            # Read column-order from .zattrs to prevent directory listing over HTTP
            cols = obs_group.attrs.get("column-order", [])
            if not cols:
                try:
                    # Fallback: this MIGHT trigger directory listing, but we try/except it
                    cols = [k for k in obs_group.keys() if not k.startswith("_")]
                except Exception as e:
                    logger.warning(
                        f"Could not list obs columns (Cloudflare blocking directory listing): {e}"
                    )
                    cols = []

            valid_cols = [col for col in cols if not col.startswith("_")]

            def _fetch_obs_column(col: str):
                try:
                    item = obs_group[col]
                    if isinstance(item, zarr.Array):
                        arr = item[:]
                        if isinstance(arr, np.ndarray):
                            if arr.dtype == np.float64:
                                return col, arr.astype(np.float32)
                            if arr.dtype == np.int64 and arr.size > 0:
                                lo, hi = int(arr.min()), int(arr.max())
                                if -2147483648 <= lo and hi <= 2147483647:
                                    return col, arr.astype(np.int32)
                            elif arr.dtype == np.uint64 and arr.size > 0:
                                if int(arr.max()) <= 4294967295:
                                    return col, arr.astype(np.uint32)
                            elif arr.dtype.kind in ("S", "U", "O") and arr.size > 1000:
                                if arr.dtype.kind == "S":
                                    arr = np.char.decode(arr, "utf-8")
                                uniques = pd.unique(arr)
                                if len(uniques) <= 200:
                                    return col, pd.Categorical(arr)
                        return col, arr
                    if isinstance(item, zarr.Group):
                        if "codes" in item and "categories" in item:
                            codes = np.asarray(item["codes"][:])
                            cats = [
                                c.decode("utf-8") if isinstance(c, bytes) else str(c)
                                for c in item["categories"][:]
                            ]
                            if (codes < 0).any():
                                if "Unknown" in cats:
                                    unk_idx = cats.index("Unknown")
                                else:
                                    unk_idx = len(cats)
                                    cats.append("Unknown")
                                codes = np.where(codes >= 0, codes, unk_idx)
                            return col, pd.Categorical.from_codes(
                                codes, categories=cats
                            )
                except Exception as col_err:
                    logger.warning(f"Failed to parse column '{col}': {col_err}")
                return col, None

            t_obs = time.perf_counter()
            configured_workers = max(1, int(os.getenv("OBS_LOAD_WORKERS", "12")))
            max_workers = min(configured_workers, max(1, len(valid_cols)))
            with ThreadPoolExecutor(max_workers=max_workers) as pool:
                for col, values in pool.map(_fetch_obs_column, valid_cols):
                    if values is not None:
                        obs_dict[col] = values
            logger.info(
                f"Loaded {len(obs_dict)}/{len(valid_cols)} /obs columns "
                f"in {time.perf_counter() - t_obs:.2f}s (workers={max_workers})"
            )

            self.obs_df = pd.DataFrame(obs_dict)
            obs_index_name = obs_group.attrs.get("_index", "_index")
            if obs_index_name in obs_group:
                idx_vals = obs_group[obs_index_name][:]
                if len(idx_vals) > 0 and isinstance(idx_vals[0], bytes):
                    idx_vals = [x.decode("utf-8") for x in idx_vals]
                self.obs_df.index = list(idx_vals)
            elif "cell_id" in self.obs_df.columns:
                self.obs_df.index = self.obs_df["cell_id"].astype(str)

            var_group = self.zarr_store["var"]
            index_name = var_group.attrs.get("_index", "_index")
            var_idx = var_group[index_name][:]
            if len(var_idx) > 0 and isinstance(var_idx[0], bytes):
                var_idx = [x.decode("utf-8") for x in var_idx]
            self.var_df = pd.DataFrame(index=list(var_idx))

            # Load var["feature_type"] if present (supports both array and categorical group)
            var_cols = var_group.attrs.get("column-order", [])
            if not var_cols or "feature_type" in var_cols:
                try:
                    ft_item = var_group["feature_type"]
                    if isinstance(ft_item, zarr.Array):
                        ft_vals = ft_item[:]
                        if len(ft_vals) > 0 and isinstance(ft_vals[0], bytes):
                            ft_vals = [x.decode("utf-8") for x in ft_vals]
                        self.var_df["feature_type"] = [str(v) for v in ft_vals]
                    elif isinstance(ft_item, zarr.Group) and (
                        "codes" in ft_item and "categories" in ft_item
                    ):
                        codes = ft_item["codes"][:]
                        cats = [
                            c.decode("utf-8") if isinstance(c, bytes) else str(c)
                            for c in ft_item["categories"][:]
                        ]
                        self.var_df["feature_type"] = [
                            cats[c] if c >= 0 else "Gene" for c in codes
                        ]
                except Exception:
                    pass
        except Exception as e:
            logger.error(f"Error building dataframes: {e}")
            raise

    def _auto_detect_config(self) -> None:
        if self.obs_df is None or self.zarr_store is None:
            return

        obs_cols_lower = {c.lower(): c for c in self.obs_df.columns}

        if not self.slide_col:
            for target in ["slide_id", "batch", "slide id", "slide"]:
                if target in obs_cols_lower:
                    self.slide_col = obs_cols_lower[target]
                    break

        if not self.sample_col:
            for target in ["sample_id", "sample", "sample id", "library_id", "fov"]:
                if target in obs_cols_lower:
                    self.sample_col = obs_cols_lower[target]
                    break

        # FIX 2: Bypassing "in" keyword because it triggers directory listing over HTTP
        if not self.spatial_key:
            try:
                obsm_group = self.zarr_store["obsm"]
                for target in ["global", "spatial", "X_spatial", "X_global"]:
                    try:
                        # Attempt to access the key directly to avoid listing
                        _ = obsm_group[target]
                        self.spatial_key = target
                        logger.info(f"Auto-detected spatial key: {target}")
                        break
                    except KeyError:
                        pass
            except KeyError:
                pass  # No obsm group found

        if self.slide_col and self.slide_col in self.obs_df.columns:
            col_s = self.obs_df[self.slide_col]
            if isinstance(col_s.dtype, pd.CategoricalDtype):
                new_cats = [
                    f"Slide_{x}" if str(x).isdigit() else str(x)
                    for x in col_s.cat.categories
                ]
                # Deduplicate if e.g. both "1" and "Slide_1" existed
                if len(set(new_cats)) == len(new_cats):
                    self.obs_df[self.slide_col] = col_s.cat.rename_categories(new_cats)
                else:
                    self.obs_df[self.slide_col] = pd.Categorical(
                        col_s.astype(str).map(
                            lambda x: f"Slide_{x}" if x.isdigit() else x
                        )
                    )
            else:
                self.obs_df[self.slide_col] = pd.Categorical(
                    col_s.astype(str).map(lambda x: f"Slide_{x}" if x.isdigit() else x)
                )

    def has_main_tf_features(self) -> bool:
        """Check whether the primary Zarr /var already contains TF features."""
        if self.var_df is None or len(self.var_df) == 0:
            return False
        if "feature_type" in self.var_df.columns:
            if (self.var_df["feature_type"].astype(str) == "TF").any():
                return True
        return any(str(g).startswith("TF_") for g in self.var_df.index)

    def ensure_tf_store(self) -> bool:
        """Lazily resolve and open a sibling TF Zarr store when configured or when
        the primary /X has no TF_* features."""
        if self._tf_probed:
            return self.tf_zarr_store is not None

        with self._tf_lock:
            if self._tf_probed:
                return self.tf_zarr_store is not None
            self._tf_probed = True

            # Skip probing if primary Zarr already has TF features and no explicit tf_zarr_filename
            if not self.tf_zarr_filename and self.has_main_tf_features():
                return False

            candidates: list[str] = []
            if self.tf_zarr_filename:
                candidates.append(self.tf_zarr_filename)
            elif self.zarr_filename_actual:
                if self.zarr_filename_actual.endswith("_web.zarr"):
                    candidates.append(f"{self.zarr_filename_actual[:-9]}_tf_web.zarr")
                elif self.zarr_filename_actual.endswith(".zarr"):
                    stem = self.zarr_filename_actual[:-5]
                    candidates.extend([f"{stem}_tf_web.zarr", f"{stem}_tf.zarr"])

            for cand in candidates:
                tf_url = f"{self.base_url}/{cand}"
                try:
                    if self.local_dir is not None:
                        local_tf_dir = self.local_dir / cand
                        if not local_tf_dir.is_dir():
                            continue
                        try:
                            tf_store = zarr.open_consolidated(
                                str(local_tf_dir), mode="r"
                            )
                        except Exception:
                            tf_store = zarr.open(str(local_tf_dir), mode="r")
                    else:
                        probe = requests.get(
                            f"{tf_url}/.zgroup", verify=False, timeout=5
                        )
                        if probe.status_code != 200:
                            probe = requests.get(
                                f"{tf_url}/.zattrs", verify=False, timeout=5
                            )
                        if probe.status_code != 200:
                            continue

                        mapper = fsspec.get_mapper(tf_url)
                        try:
                            tf_store = zarr.open_consolidated(mapper, mode="r")
                        except Exception:
                            tf_store = zarr.open(mapper, mode="r")

                    var_group = tf_store["var"]
                    idx_name = var_group.attrs.get("_index", "_index")
                    tf_idx = var_group[idx_name][:]
                    if len(tf_idx) > 0 and isinstance(tf_idx[0], bytes):
                        tf_idx = [x.decode("utf-8") for x in tf_idx]

                    self.tf_zarr_store = tf_store
                    self.tf_var_df = pd.DataFrame(index=list(tf_idx))
                    self.tf_var_df["feature_type"] = "TF"
                    self.tf_zarr_filename = cand
                    self.tf_zarr_url = tf_url
                    logger.info(
                        f"Opened sibling TF Zarr store '{cand}' ({len(self.tf_var_df)} TFs)"
                    )
                    return True
                except Exception as e:
                    logger.warning(f"Failed to probe TF Zarr '{cand}': {e}")

            return False

    def get_obsm(self, key: str):
        """Return a cached 2D obsm array from the Zarr store (fetching once over HTTP)."""
        if self.zarr_store is None or not key:
            return None
        clean_key = key[5:] if key.startswith("obsm/") else key
        cached = self._obsm_cache.get(clean_key)
        if cached is not None:
            return cached
        with self._obsm_lock:
            cached = self._obsm_cache.get(clean_key)
            if cached is not None:
                return cached
            try:
                arr = self.zarr_store["obsm"][clean_key][:]
                self._obsm_cache[clean_key] = arr
                return arr
            except Exception as e:
                logger.warning(f"Failed to load obsm/{clean_key}: {e}")
                return None

    def _populate_metadata(self) -> None:
        # If we successfully loaded extra_obs_sets from the cloud config, don't overwrite them
        if self.obs_df is None or len(self.extra_obs_sets) > 0:
            return

        self.dynamic_annotations = []
        for c in self.obs_df.columns:
            if c.lower() in ["cell_id", "centroid_x", "centroid_y"]:
                continue
            if self.obs_df[c].nunique() < 100:
                self.extra_obs_sets.append(
                    {"name": str(c).replace("_", " ").title(), "path": f"obs/{c}"}
                )


# Store Manager for BYOD Multi-tenant architecture (bounded LRU to cap RAM)
class StoreManager:
    def __init__(self, max_stores: int | None = None):
        self.max_stores = max(
            1,
            max_stores
            if max_stores is not None
            else int(os.getenv("MAX_CACHED_DATASETS", "2")),
        )
        self.stores: OrderedDict[str, DataStore] = OrderedDict()
        self._locks_guard = threading.Lock()
        self._url_locks: dict[str, threading.Lock] = {}

    def get_store(self, data_url: str) -> DataStore:
        if not data_url:
            raise ValueError("No data_url provided.")

        data_url = data_url.rstrip("/")

        # Fast path: already cached (refresh LRU recency)
        with self._locks_guard:
            existing = self.stores.get(data_url)
            if existing is not None:
                self.stores.move_to_end(data_url)
                return existing
            url_lock = self._url_locks.setdefault(data_url, threading.Lock())

        # Per-data_url singleflight lock prevents cold-cache stampedes when
        # multiple endpoints hit the same dataset concurrently.
        with url_lock:
            with self._locks_guard:
                existing = self.stores.get(data_url)
                if existing is not None:
                    self.stores.move_to_end(data_url)
                    return existing

            logger.info(f"Initializing new dataset from {data_url}")
            new_store = DataStore(data_url)
            new_store.load_data()

            # ONLY cache it if it successfully loaded data!
            if new_store.obs_df is not None:
                evicted = []
                with self._locks_guard:
                    self.stores[data_url] = new_store
                    self.stores.move_to_end(data_url)
                    while len(self.stores) > self.max_stores:
                        evicted_url, _ = self.stores.popitem(last=False)
                        evicted.append(evicted_url)
                if evicted:
                    logger.info(
                        f"Evicted {len(evicted)} LRU dataset(s) from cache: {evicted}"
                    )
                    gc.collect()
            else:
                logger.error("Dataset failed to load properly. Skipping cache.")
                return new_store

            return new_store


store_manager = StoreManager()
