"""Backend helpers for the 3D Tissue Explorer (Option A inside Interactive Explorer).

Streams compact typed-array buffers (positions with Proseg Z, UMAP coordinates,
relative cell sizes, category codes, local density) and on-demand Delaunay
direct-neighbour / radius neighbourhood queries directly from the BYOD Zarr store.
"""

from __future__ import annotations

import base64
import logging
from typing import Any

import numpy as np
import pandas as pd
from cachetools import TTLCache
from scipy.spatial import Delaunay, QhullError, cKDTree

from store import DataStore, as_str_series

logger = logging.getLogger(__name__)

SHUFFLE_SEED = 21122023
NEIGHBOURHOOD_RADIUS_UM = 54.0
DIRECT_NEIGHBOUR_MAX_UM = 30.0
MAX_CELL_TYPES = 160

# Preferred obs columns for sample-level condition / disease badges
_PREFERRED_LABEL_COLS = [
    "DiseaseType",
    "disease_type",
    "Condition",
    "condition",
    "TreatmentResponse",
    "treatment_response",
    "Diagnosis",
    "diagnosis",
    "Group",
    "group",
    "Status",
    "status",
    "Region",
    "region",
]

# Columns to exclude from the label-column picker (too technical or redundant)
_EXCLUDE_LABEL_COLS = {
    "slide_id",
    "sample_id",
    "fov",
    "fov_labels",
    "cell_id",
    "cell_ID",
    "cell_id_str",
    "original_cell_id",
    "cell",
    "version",
    "Panel",
    "assay_type",
    "Run_Tissue_name",
    "cellSegmentationSetId",
    "cellSegmentationSetName",
}

# Cache per-sample Delaunay adjacency + KD-tree so repeated cell clicks are instant
_sample_spatial_cache: TTLCache = TTLCache(maxsize=24, ttl=1800)


def _b64(arr: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(arr).tobytes()).decode("ascii")


def _resolve_umap_key(store: DataStore, requested: str) -> str | None:
    if store.zarr_store is None or "obsm" not in store.zarr_store:
        return None
    obsm_keys = list(store.zarr_store["obsm"].keys())
    clean = requested[5:] if requested.startswith("obsm/") else requested
    if clean in obsm_keys:
        return clean
    for k in obsm_keys:
        if k.startswith("X_umap"):
            return k
    return None


def _detect_label_columns(obs_df: pd.DataFrame, sample_col: str | None) -> tuple[list[str], str]:
    """Find categorical/low-cardinality obs columns suitable for sample-level badges."""
    candidates: list[str] = []
    for col in obs_df.columns:
        if col in _EXCLUDE_LABEL_COLS or col == sample_col:
            continue
        if col.startswith(("LR_", "CCC_", "Sig_", "leiden", "CellTypist_", "RNA_", "negprobes_", "falsecode_")):
            continue
        s = obs_df[col]
        if isinstance(s.dtype, pd.CategoricalDtype) or s.dtype == object or pd.api.types.is_string_dtype(s):
            nunique = int(s.nunique(dropna=True))
            if 1 <= nunique <= 25:
                candidates.append(col)

    # Sort preferred clinical/condition columns first
    preferred_rank = {name: i for i, name in enumerate(_PREFERRED_LABEL_COLS)}
    candidates.sort(key=lambda c: (preferred_rank.get(c, 999), c.lower()))

    default_col = ""
    for pref in _PREFERRED_LABEL_COLS:
        if pref in candidates:
            default_col = pref
            break
    if not default_col and candidates:
        default_col = candidates[0]
    return candidates, default_col


def _extract_z_coords(obs_df: pd.DataFrame, mask_idx: np.ndarray) -> tuple[np.ndarray, bool, dict[str, Any]]:
    """Extract Proseg / measured Z coordinates if present in obs."""
    z_col = None
    for cand in ("centroid_z", "z", "Z", "center_z", "nucleus_z"):
        if cand in obs_df.columns:
            z_col = cand
            break

    if z_col is None:
        return np.zeros(len(mask_idx), dtype=np.float32), False, {
            "column": None,
            "min": 0.0,
            "max": 0.0,
            "span": 0.0,
            "isRelative": False,
        }

    raw = pd.to_numeric(obs_df[z_col].iloc[mask_idx], errors="coerce").to_numpy(dtype=np.float32)
    finite = np.isfinite(raw)
    if not finite.any():
        return np.zeros(len(mask_idx), dtype=np.float32), False, {
            "column": z_col,
            "min": 0.0,
            "max": 0.0,
            "span": 0.0,
            "isRelative": False,
        }

    med = float(np.nanmedian(raw))
    raw = np.where(finite, raw, med).astype(np.float32)
    z_min = float(raw.min())
    z_max = float(raw.max())
    span = z_max - z_min
    if span < 1e-6:
        return np.zeros(len(mask_idx), dtype=np.float32), False, {
            "column": z_col,
            "min": z_min,
            "max": z_max,
            "span": 0.0,
            "isRelative": False,
        }

    # Center around median and normalize into [-0.5, 0.5] so uZScale behaves consistently
    # whether centroid_z is relative (0..1, CosMx Proseg) or in microns (e.g. 0..20 µm, Xenium).
    is_relative = z_min >= -0.5 and z_max <= 2.0
    z_norm = ((raw - med) / span).astype(np.float32)
    return z_norm, True, {
        "column": z_col,
        "min": round(z_min, 4),
        "max": round(z_max, 4),
        "span": round(span, 4),
        "isRelative": is_relative,
    }


def _extract_relative_sizes(obs_df: pd.DataFrame, mask_idx: np.ndarray) -> np.ndarray:
    """Compute relative cell radius encoded as uint8 (0..255 for 0..2x median radius)."""
    if "volume" in obs_df.columns:
        vol = pd.to_numeric(obs_df["volume"].iloc[mask_idx], errors="coerce").to_numpy(dtype=np.float32)
        valid = np.isfinite(vol) & (vol > 0)
        if valid.any():
            med = float(np.median(vol[valid]))
            rel = np.cbrt(np.where(valid, vol, med) / max(med, 1e-6))
            return np.clip(rel / 2.0 * 255.0, 12, 255).round().astype(np.uint8)

    for area_col in ("Area.um2", "cell_area", "Area"):
        if area_col in obs_df.columns:
            area = pd.to_numeric(obs_df[area_col].iloc[mask_idx], errors="coerce").to_numpy(dtype=np.float32)
            valid = np.isfinite(area) & (area > 0)
            if valid.any():
                med = float(np.median(area[valid]))
                rel = np.sqrt(np.where(valid, area, med) / max(med, 1e-6))
                return np.clip(rel / 2.0 * 255.0, 12, 255).round().astype(np.uint8)

    return np.full(len(mask_idx), 128, dtype=np.uint8)


def _compute_slide_order(
    obs_df: pd.DataFrame,
    slide_col: str | None,
    sample_col: str | None,
    slide: str,
    sample: str,
    microenv: str = "All",
) -> tuple[np.ndarray, np.ndarray]:
    """Return (ordered_obs_indices, ordered_sample_ids) matching SpatialScene's per-sample shuffle."""
    n_total = len(obs_df)
    mask = np.ones(n_total, dtype=bool)
    if slide and slide != "All" and slide_col and slide_col in obs_df.columns:
        mask &= as_str_series(obs_df[slide_col]).to_numpy() == slide
    if sample and sample != "All" and sample_col and sample_col in obs_df.columns:
        mask &= as_str_series(obs_df[sample_col]).to_numpy() == sample
    if (
        microenv
        and microenv != "All"
        and "spatial_microenvironment" in obs_df.columns
    ):
        mask &= as_str_series(obs_df["spatial_microenvironment"]).to_numpy() == str(microenv)

    base_idx = np.flatnonzero(mask)
    if len(base_idx) == 0:
        return np.empty(0, dtype=np.uint32), np.empty(0, dtype=object)

    if sample_col and sample_col in obs_df.columns:
        sample_vals = as_str_series(obs_df[sample_col].iloc[base_idx]).to_numpy()
    else:
        sample_vals = np.full(len(base_idx), slide or "Sample_1", dtype=object)

    # Deterministic shuffle then stable sort by sample_id (for progressive camera-move rendering)
    rng = np.random.default_rng(SHUFFLE_SEED)
    perm = rng.permutation(len(base_idx))
    shuf_idx = base_idx[perm]
    shuf_samples = sample_vals[perm]
    order = np.argsort(shuf_samples, kind="stable")
    return shuf_idx[order].astype(np.uint32), shuf_samples[order]


def build_tissue3d_slide(
    store: DataStore,
    slide: str,
    sample: str,
    category: str,
    embedding: str,
    label_col: str = "",
    eff_cfg: dict[str, Any] | None = None,
    microenv: str = "All",
) -> dict[str, Any]:
    """Assemble the complete 3D Tissue Explorer payload for a slide/sample from Zarr."""
    if store.obs_df is None or store.zarr_store is None:
        raise ValueError("Dataset not loaded.")

    obs_df = store.obs_df
    cfg = eff_cfg or {}
    spatial_key = cfg.get("spatial_key") or store.spatial_key or "global"
    slide_col = cfg["slide_col"] if "slide_col" in cfg else store.slide_col
    sample_col = cfg["sample_col"] if "sample_col" in cfg else store.sample_col
    spatial_arr = store.get_obsm(spatial_key)
    if spatial_arr is None:
        raise ValueError(f"Spatial coordinates '{spatial_key}' not found in Zarr obsm.")

    ordered_idx, ordered_samples = _compute_slide_order(
        obs_df, slide_col, sample_col, slide, sample, microenv=microenv
    )
    n_cells = len(ordered_idx)
    if n_cells == 0:
        raise ValueError(f"No cells found for slide='{slide}', sample='{sample}'.")

    # 1. Spatial XY + Proseg Z
    xy = np.asarray(spatial_arr[ordered_idx, :2], dtype=np.float32).copy()

    # Tile slides side-by-side when viewing All Slides + All Samples (matches Multiplex Overlay)
    if (
        (not slide or slide == "All")
        and (not sample or sample == "All")
        and slide_col
        and slide_col in obs_df.columns
    ):
        slide_vals = as_str_series(obs_df[slide_col].iloc[ordered_idx]).to_numpy()
        unique_slides = sorted(set(slide_vals.tolist()))
        if len(unique_slides) > 1:
            cursor = 0.0
            for sl in unique_slides:
                sl_mask = slide_vals == sl
                sl_x = xy[sl_mask, 0]
                finite = np.isfinite(sl_x)
                if not finite.any():
                    continue
                min_x = float(sl_x[finite].min())
                max_x = float(sl_x[finite].max())
                span = max(max_x - min_x, 1.0)
                xy[sl_mask, 0] = sl_x + (cursor - min_x)
                cursor += span + max(span * 0.08, 200.0)

    z_norm, has_measured_z, z_stats = _extract_z_coords(obs_df, ordered_idx)
    positions = np.column_stack([xy[:, 0], xy[:, 1], z_norm]).astype(np.float32)

    # 2. UMAP (scaled to 0..1 preserving aspect ratio)
    umap_key = _resolve_umap_key(store, embedding)
    has_umap = False
    if umap_key is not None:
        umap_raw = store.get_obsm(umap_key)
        if umap_raw is not None and len(umap_raw) == len(obs_df):
            u = np.asarray(umap_raw[ordered_idx, :2], dtype=np.float64)
            u_min = np.nanmin(u, axis=0)
            u_max = np.nanmax(u, axis=0)
            span = max(float((u_max - u_min).max()), 1e-6)
            u_scaled = ((u - (u_min + u_max) / 2.0) / span + 0.5).astype(np.float32)
            u_scaled = np.nan_to_num(u_scaled, nan=0.5).astype(np.float32)
            has_umap = True
        else:
            u_scaled = np.full((n_cells, 2), 0.5, dtype=np.float32)
    else:
        u_scaled = np.full((n_cells, 2), 0.5, dtype=np.float32)

    # 3. Relative cell sizes
    sizes = _extract_relative_sizes(obs_df, ordered_idx)

    # 4. Category / annotation codes
    if category not in obs_df.columns:
        # Fallback to first categorical column
        fallback = next((c for c in obs_df.columns if obs_df[c].nunique() < MAX_CELL_TYPES), None)
        if fallback is None:
            raise ValueError(f"Category column '{category}' not found in obs.")
        category = fallback

    cat_series = as_str_series(obs_df[category].iloc[ordered_idx])
    unique_cats = sorted(cat_series.unique().tolist())
    if len(unique_cats) > MAX_CELL_TYPES:
        top_cats = cat_series.value_counts().index[: MAX_CELL_TYPES - 1].tolist()
        top_set = set(top_cats)
        cat_series = cat_series.where(cat_series.isin(top_set), "Other")
        unique_cats = sorted(cat_series.unique().tolist())

    cat_to_id = {name: i for i, name in enumerate(unique_cats)}
    cell_types = cat_series.map(cat_to_id).to_numpy(dtype=np.uint8)

    # 5. Candidate label columns & active label column for sample badges
    available_label_cols, default_label_col = _detect_label_columns(obs_df, store.sample_col)
    active_label_col = label_col if (label_col in obs_df.columns) else default_label_col

    secondary_col = ""
    if active_label_col in ("DiseaseType", "disease_type"):
        for cand in ("TreatmentResponse", "treatment_response"):
            if cand in obs_df.columns:
                secondary_col = cand
                break

    label_vals = (
        as_str_series(obs_df[active_label_col].iloc[ordered_idx], fill="").to_numpy()
        if active_label_col
        else None
    )
    secondary_vals = (
        as_str_series(obs_df[secondary_col].iloc[ordered_idx], fill="").to_numpy()
        if secondary_col
        else None
    )

    # 6. Per-sample metadata, bounds, cell-type counts, and fast KD-tree local density
    density = np.zeros(n_cells, dtype=np.uint16)
    samples_meta: list[dict[str, Any]] = []
    # Since ordered_samples is sorted, contiguous spans correspond to each sample
    sample_names, split_starts, split_counts = np.unique(
        ordered_samples, return_index=True, return_counts=True
    )
    # Restore sorted appearance order
    span_order = np.argsort(split_starts)
    for idx_s in span_order:
        s_name = str(sample_names[idx_s])
        start = int(split_starts[idx_s])
        count = int(split_counts[idx_s])
        end = start + count

        s_xy = xy[start:end]
        s_min = [float(s_xy[:, 0].min()), float(s_xy[:, 1].min())]
        s_max = [float(s_xy[:, 0].max()), float(s_xy[:, 1].max())]

        # Local density within NEIGHBOURHOOD_RADIUS_UM via cKDTree
        try:
            tree = cKDTree(s_xy)
            counts_in_rad = tree.query_ball_point(s_xy, r=NEIGHBOURHOOD_RADIUS_UM, return_length=True)
            density[start:end] = np.clip(np.asarray(counts_in_rad) - 1, 0, 65535).astype(np.uint16)
        except Exception as exc:
            logger.warning(f"Density computation skipped for sample {s_name}: {exc}")

        # Dominant condition/disease label for this sample
        cond_label = ""
        if label_vals is not None:
            vals, cnts = np.unique(label_vals[start:end], return_counts=True)
            top_val = str(vals[int(np.argmax(cnts))])
            if top_val and top_val.lower() not in ("nan", "none", "unknown"):
                cond_label = top_val

        sec_label = ""
        if secondary_vals is not None:
            vals, cnts = np.unique(secondary_vals[start:end], return_counts=True)
            top_val = str(vals[int(np.argmax(cnts))])
            if top_val and top_val != cond_label and top_val.lower() not in ("nan", "none", "unknown"):
                sec_label = top_val

        s_types = cell_types[start:end]
        type_counts = np.bincount(s_types, minlength=len(unique_cats)).tolist()

        samples_meta.append(
            {
                "id": s_name,
                "start": start,
                "count": count,
                "bounds": {"min": s_min, "max": s_max},
                "conditionLabel": cond_label,
                "secondaryLabel": sec_label,
                "countsByType": type_counts,
            }
        )

    total_counts_by_type = np.bincount(cell_types, minlength=len(unique_cats)).tolist()

    return {
        "slide": slide,
        "sample": sample,
        "category": category,
        "embedding": umap_key or "",
        "hasUmap": has_umap,
        "hasMeasuredZ": has_measured_z,
        "zStats": z_stats,
        "cellCount": n_cells,
        "bounds": {
            "min": [float(xy[:, 0].min()), float(xy[:, 1].min())],
            "max": [float(xy[:, 0].max()), float(xy[:, 1].max())],
        },
        "cellTypeNames": unique_cats,
        "cellTypeCounts": total_counts_by_type,
        "availableLabelCols": available_label_cols,
        "activeLabelCol": active_label_col,
        "samples": samples_meta,
        "buffers": {
            "positions": _b64(positions),
            "umap": _b64(u_scaled),
            "sizes": _b64(sizes),
            "cellTypes": _b64(cell_types),
            "density": _b64(density),
        },
    }


def _get_or_build_sample_spatial(
    cache_key: tuple[str, str, str, str, float],
    sample_xy: np.ndarray,
    start_offset: int,
    max_edge_um: float,
) -> tuple[cKDTree, list[list[int]]]:
    cached = _sample_spatial_cache.get(cache_key)
    if cached is not None:
        return cached

    tree = cKDTree(sample_xy)
    count = len(sample_xy)
    neighbours: list[list[int]] = [[] for _ in range(count)]

    if count >= 4:
        try:
            simplices = Delaunay(sample_xy).simplices
            edges = np.vstack(
                [simplices[:, [0, 1]], simplices[:, [0, 2]], simplices[:, [1, 2]]]
            )
            edges = np.unique(np.sort(edges, axis=1), axis=0)
            lengths = np.linalg.norm(
                sample_xy[edges[:, 0]] - sample_xy[edges[:, 1]], axis=1
            )
            kept = edges[lengths <= max_edge_um]
            for a, b in kept:
                neighbours[int(a)].append(int(b) + start_offset)
                neighbours[int(b)].append(int(a) + start_offset)
        except QhullError as exc:
            logger.warning(f"Delaunay triangulation failed for {cache_key}: {exc}")

    result = (tree, neighbours)
    _sample_spatial_cache[cache_key] = result
    return result


def query_cell_neighbors(
    store: DataStore,
    data_url: str,
    slide: str,
    sample: str,
    category: str,
    cell_idx: int,
    radius_um: float = NEIGHBOURHOOD_RADIUS_UM,
    max_contact_um: float = DIRECT_NEIGHBOUR_MAX_UM,
    eff_cfg: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute single-cell metadata, Delaunay direct neighbours, and radius neighbourhood."""
    if store.obs_df is None or store.zarr_store is None:
        raise ValueError("Dataset not loaded.")

    obs_df = store.obs_df
    cfg = eff_cfg or {}
    spatial_key = cfg.get("spatial_key") or store.spatial_key or "global"
    slide_col = cfg["slide_col"] if "slide_col" in cfg else store.slide_col
    sample_col = cfg["sample_col"] if "sample_col" in cfg else store.sample_col
    spatial_arr = store.get_obsm(spatial_key)
    if spatial_arr is None:
        raise ValueError(f"Spatial coordinates '{spatial_key}' not found.")

    ordered_idx, ordered_samples = _compute_slide_order(
        obs_df, slide_col, sample_col, slide, sample
    )
    if cell_idx < 0 or cell_idx >= len(ordered_idx):
        raise ValueError(f"cell_idx {cell_idx} out of range (0..{len(ordered_idx)-1}).")

    obs_row = int(ordered_idx[cell_idx])
    sample_id = str(ordered_samples[cell_idx])

    # Locate contiguous span of this sample in ordered_idx
    sample_mask = ordered_samples == sample_id
    sample_positions = np.flatnonzero(sample_mask)
    s_start = int(sample_positions[0])
    s_end = int(sample_positions[-1]) + 1
    local_idx = cell_idx - s_start

    sample_obs_idx = ordered_idx[s_start:s_end]
    sample_xy = np.asarray(spatial_arr[sample_obs_idx, :2], dtype=np.float32)

    cache_key = (data_url, slide, sample, sample_id, float(max_contact_um))
    tree, delaunay_adj = _get_or_build_sample_spatial(
        cache_key, sample_xy, s_start, max_contact_um
    )

    direct_viewer_indices = delaunay_adj[local_idx]
    pt = sample_xy[local_idx]

    # Radius neighbourhood
    rad_local = tree.query_ball_point(pt, r=float(radius_um))
    rad_local = [i for i in rad_local if i != local_idx]

    # Nearest cell distance
    if len(sample_xy) > 1:
        dists, _ = tree.query(pt, k=2)
        nearest_um = float(dists[1])
    else:
        nearest_um = 0.0

    # Category counts for direct neighbours & neighbourhood
    if category not in obs_df.columns:
        category = next((c for c in obs_df.columns if obs_df[c].nunique() < MAX_CELL_TYPES), obs_df.columns[0])
    sample_cats = as_str_series(obs_df[category].iloc[sample_obs_idx]).to_numpy()
    cell_type = str(sample_cats[local_idx])

    direct_counts: dict[str, int] = {}
    for v_idx in direct_viewer_indices:
        t = str(sample_cats[v_idx - s_start])
        direct_counts[t] = direct_counts.get(t, 0) + 1
    direct_by_type = [
        {"name": k, "count": v}
        for k, v in sorted(direct_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    rad_counts: dict[str, int] = {}
    for l_idx in rad_local:
        t = str(sample_cats[l_idx])
        rad_counts[t] = rad_counts.get(t, 0) + 1
    rad_total = len(rad_local)
    nhood_by_type = [
        {
            "name": k,
            "count": v,
            "percent": round((v / rad_total) * 100.0, 1) if rad_total > 0 else 0.0,
        }
        for k, v in sorted(rad_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    # Collect helpful metadata fields from obs_df for the clicked cell
    row_s = obs_df.iloc[obs_row]
    obs_details: dict[str, Any] = {}
    detail_candidates = [
        ("FOV", ("fov",)),
        ("Total Counts", ("total_counts", "nCount_RNA")),
        ("Genes Detected", ("n_genes_by_counts", "nFeature_RNA")),
        ("Area (µm²)", ("Area.um2", "cell_area", "Area")),
        ("Volume", ("volume",)),
        ("Proseg Z", ("centroid_z",)),
        ("Disease / Condition", ("DiseaseType", "Condition", "disease_type", "condition")),
        ("Treatment Response", ("TreatmentResponse", "treatment_response")),
        ("Microenvironment", ("spatial_microenvironment",)),
    ]
    for label, cols in detail_candidates:
        for c in cols:
            if c in obs_df.columns:
                val = row_s[c]
                if pd.notna(val):
                    if isinstance(val, (np.floating, float)):
                        obs_details[label] = round(float(val), 3 if c == "centroid_z" else 1)
                    elif isinstance(val, (np.integer, int)):
                        obs_details[label] = int(val)
                    else:
                        s_val = str(val)
                        if s_val.lower() not in ("nan", "none"):
                            obs_details[label] = s_val
                break

    cell_id = str(obs_df.index[obs_row])

    return {
        "cellIdx": cell_idx,
        "cellId": cell_id,
        "sampleId": sample_id,
        "cellType": cell_type,
        "coords": [
            round(float(pt[0]), 1),
            round(float(pt[1]), 1),
            round(float(row_s["centroid_z"]), 3) if "centroid_z" in obs_df.columns and pd.notna(row_s["centroid_z"]) else None,
        ],
        "nearestUm": round(nearest_um, 1),
        "radiusUm": float(radius_um),
        "maxContactUm": float(max_contact_um),
        "directNeighbours": direct_viewer_indices,
        "directByType": direct_by_type,
        "neighbourhoodTotal": rad_total,
        "neighbourhoodByType": nhood_by_type,
        "details": obs_details,
    }


def _read_zarr_x_col_dense(zarr_grp: Any, var_df: pd.DataFrame, n_obs: int, feature_name: str) -> np.ndarray | None:
    """Read one feature column as a dense float32 array from a Zarr group's /X."""
    if zarr_grp is None or var_df is None or feature_name not in var_df.index:
        return None
    import scipy.sparse as sp
    import zarr

    idx_loc = var_df.index.get_loc(feature_name)
    if isinstance(idx_loc, slice):
        col_i = idx_loc.start
    elif isinstance(idx_loc, np.ndarray):
        col_i = int(np.where(idx_loc)[0][0])
    else:
        col_i = int(idx_loc)

    X_group = zarr_grp["X"]
    out = np.zeros(n_obs, dtype=np.float32)
    if isinstance(X_group, zarr.Group) and "data" in X_group:
        enc = X_group.attrs.get("encoding-type", "")
        if "csc" in enc:
            indptr = X_group["indptr"]
            start, end = int(indptr[col_i]), int(indptr[col_i + 1])
            if end > start:
                rows = np.asarray(X_group["indices"][start:end], dtype=np.int64)
                vals = np.asarray(X_group["data"][start:end], dtype=np.float32)
                out[rows] = vals
            return out
        mat = sp.csr_matrix(
            (X_group["data"][:], X_group["indices"][:], X_group["indptr"][:]),
            shape=(n_obs, len(var_df)),
        )
        return np.asarray(mat[:, col_i].toarray(), dtype=np.float32).ravel()
    return np.asarray(X_group[:, col_i], dtype=np.float32).ravel()


def build_tissue3d_feature(
    store: DataStore,
    slide: str,
    sample: str,
    feature_type: str,
    feature_name: str,
    eff_cfg: dict[str, Any] | None = None,
    microenv: str = "All",
) -> dict[str, Any]:
    """Return a uint8-quantized (0..255) continuous feature overlay aligned 1:1 with /api/tissue3d/slide."""
    if store.obs_df is None or store.zarr_store is None:
        raise ValueError("Dataset not loaded.")

    obs_df = store.obs_df
    cfg = eff_cfg or {}
    slide_col = cfg["slide_col"] if "slide_col" in cfg else store.slide_col
    sample_col = cfg["sample_col"] if "sample_col" in cfg else store.sample_col

    ordered_idx, _ = _compute_slide_order(
        obs_df, slide_col, sample_col, slide, sample, microenv=microenv
    )
    if len(ordered_idx) == 0:
        raise ValueError(f"No cells found for slide='{slide}', sample='{sample}'.")

    ftype = (feature_type or "gene").lower()
    raw_full: np.ndarray | None = None

    if ftype == "obs":
        if feature_name in obs_df.columns:
            raw_full = pd.to_numeric(obs_df[feature_name], errors="coerce").to_numpy(dtype=np.float32)
    elif ftype == "tf":
        # Check sibling TF Zarr first, then main Zarr (TF_{name} or {name}), then obs
        if store.ensure_tf_store() and store.tf_zarr_store is not None and store.tf_var_df is not None:
            for cand in (feature_name, f"TF_{feature_name}", feature_name.removeprefix("TF_")):
                raw_full = _read_zarr_x_col_dense(store.tf_zarr_store, store.tf_var_df, len(obs_df), cand)
                if raw_full is not None:
                    break
        if raw_full is None and store.var_df is not None:
            for cand in (f"TF_{feature_name}", feature_name):
                raw_full = _read_zarr_x_col_dense(store.zarr_store, store.var_df, len(obs_df), cand)
                if raw_full is not None:
                    break
        if raw_full is None:
            for cand in (feature_name, f"TF_{feature_name}"):
                if cand in obs_df.columns:
                    raw_full = pd.to_numeric(obs_df[cand], errors="coerce").to_numpy(dtype=np.float32)
                    break
    else:
        # "gene" (fallback to obs if not in var_df)
        if store.var_df is not None:
            raw_full = _read_zarr_x_col_dense(store.zarr_store, store.var_df, len(obs_df), feature_name)
        if raw_full is None and feature_name in obs_df.columns:
            raw_full = pd.to_numeric(obs_df[feature_name], errors="coerce").to_numpy(dtype=np.float32)

    if raw_full is None:
        raise ValueError(f"Feature '{feature_name}' (type='{ftype}') not found in dataset.")

    vals = np.nan_to_num(raw_full[ordered_idx], nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32)
    vmin = float(vals.min())
    vmax = float(vals.max())
    # Use 99.5th percentile for upper color scale so single extreme outliers don't flatten the map
    pos_vals = vals[vals > vmin] if vmax > vmin else vals
    p995 = float(np.percentile(pos_vals, 99.5)) if len(pos_vals) > 0 else vmax
    hi = p995 if p995 > vmin else (vmax if vmax > vmin else vmin + 1.0)
    span = max(hi - vmin, 1e-6)

    norm = np.clip((vals - vmin) / span, 0.0, 1.0)
    quant = np.round(norm * 255.0).astype(np.uint8)
    nonzero_pct = round(float((vals > 0).mean() * 100.0), 1)

    return {
        "featureName": feature_name,
        "featureType": ftype,
        "cellCount": len(vals),
        "min": round(vmin, 4),
        "max": round(vmax, 4),
        "scaleMax": round(hi, 4),
        "nonzeroPct": nonzero_pct,
        "values": _b64(quant),
    }


# LRU cache for parsed segmentation JSON dictionaries (avoid re-reading 50MB+ files on every pan/zoom)
_seg_json_cache: TTLCache = TTLCache(maxsize=4, ttl=1800)


def _load_segmentation_dict(store: DataStore, slide: str, sample: str) -> dict[str, Any] | None:
    """Load the smallest matching aux_data/segmentations/*.json dictionary (cached)."""
    import json
    import requests

    candidates = []
    if sample and sample != "All":
        candidates.append(f"aux_data/segmentations/segmentations_{sample}.json")
    if slide and slide != "All":
        candidates.append(f"aux_data/segmentations/segmentations_{slide}.json")
    candidates.append("aux_data/segmentations/segmentations.json")

    for rel in candidates:
        cache_key = (store.base_url, rel)
        cached = _seg_json_cache.get(cache_key)
        if cached is not None:
            return cached

        if store.local_dir is not None:
            p = store.local_dir / rel
            if p.is_file():
                try:
                    data = json.loads(p.read_text(encoding="utf-8"))
                    if isinstance(data, dict):
                        _seg_json_cache[cache_key] = data
                        return data
                except Exception as exc:
                    logger.warning(f"Failed reading local segmentation {p}: {exc}")
        else:
            url = f"{store.base_url}/{rel}"
            try:
                res = requests.get(url, verify=False, timeout=20)
                if res.status_code == 200:
                    data = res.json()
                    if isinstance(data, dict):
                        _seg_json_cache[cache_key] = data
                        return data
            except Exception as exc:
                logger.warning(f"Failed fetching remote segmentation {url}: {exc}")
    return None


def build_tissue3d_polygons(
    store: DataStore,
    slide: str,
    sample: str,
    xmin: float,
    xmax: float,
    ymin: float,
    ymax: float,
    max_cells: int = 3500,
    eff_cfg: dict[str, Any] | None = None,
    microenv: str = "All",
) -> dict[str, Any]:
    """Return cell segmentation polygon rings ONLY for cells inside the zoomed-in viewport."""
    if store.obs_df is None or store.zarr_store is None:
        raise ValueError("Dataset not loaded.")

    obs_df = store.obs_df
    cfg = eff_cfg or {}
    if cfg.get("has_segmentations") is False:
        return {"count": 0, "polygons": []}

    spatial_key = cfg.get("spatial_key") or store.spatial_key or "global"
    slide_col = cfg["slide_col"] if "slide_col" in cfg else store.slide_col
    sample_col = cfg["sample_col"] if "sample_col" in cfg else store.sample_col
    spatial_arr = store.get_obsm(spatial_key)
    if spatial_arr is None:
        return {"count": 0, "polygons": []}

    ordered_idx, _ = _compute_slide_order(
        obs_df, slide_col, sample_col, slide, sample, microenv=microenv
    )
    if len(ordered_idx) == 0:
        return {"count": 0, "polygons": []}

    xy = np.asarray(spatial_arr[ordered_idx, :2], dtype=np.float32)
    in_box = (
        (xy[:, 0] >= xmin)
        & (xy[:, 0] <= xmax)
        & (xy[:, 1] >= ymin)
        & (xy[:, 1] <= ymax)
    )
    visible_viewer_indices = np.flatnonzero(in_box)
    if len(visible_viewer_indices) == 0:
        return {"count": 0, "polygons": []}

    # Cap to max_cells so rendering stays 60 FPS
    if len(visible_viewer_indices) > max_cells:
        visible_viewer_indices = visible_viewer_indices[:max_cells]

    seg_dict = _load_segmentation_dict(store, slide, sample)
    if not seg_dict:
        return {"count": 0, "polygons": []}

    obs_index = obs_df.index
    polygons = []
    for v_idx in visible_viewer_indices:
        obs_row = int(ordered_idx[int(v_idx)])
        cid = str(obs_index[obs_row])
        ring = seg_dict.get(cid)
        if ring and len(ring) >= 3:
            polygons.append({"i": int(v_idx), "p": ring})

    return {"count": len(polygons), "polygons": polygons}


def resolve_lasso_cell_ids(
    store: DataStore,
    slide: str,
    sample: str,
    viewer_indices: list[int],
    eff_cfg: dict[str, Any] | None = None,
    microenv: str = "All",
) -> list[str]:
    """Map viewer cell indices from a Freehand Lasso selection back to canonical obs cell IDs."""
    if store.obs_df is None or not viewer_indices:
        return []
    obs_df = store.obs_df
    cfg = eff_cfg or {}
    slide_col = cfg["slide_col"] if "slide_col" in cfg else store.slide_col
    sample_col = cfg["sample_col"] if "sample_col" in cfg else store.sample_col
    ordered_idx, _ = _compute_slide_order(
        obs_df, slide_col, sample_col, slide, sample, microenv=microenv
    )
    n = len(ordered_idx)
    obs_index = obs_df.index
    out = []
    for v_idx in viewer_indices:
        if 0 <= v_idx < n:
            out.append(str(obs_index[int(ordered_idx[v_idx])]))
    return out


MAX_POLYGON_MESH_CELLS = 95_000


def build_tissue3d_polygon_mesh(
    store: DataStore,
    slide: str,
    sample: str,
    category: str,
    eff_cfg: dict[str, Any] | None = None,
    microenv: str = "All",
    force: bool = False,
) -> dict[str, Any]:
    """Build compact binary triangulated filled-polygon mesh + boundary outline indices.

    Each polygon ring [p0..p_{m-1}] is fan-triangulated around its centroid so
    Three.js renders all filled cell shapes in 1 single GPU Mesh draw call with
    crisp dark borders (LineSegments sharing the exact same vertex buffer).
    """
    if store.obs_df is None or store.zarr_store is None:
        raise ValueError("Dataset not loaded.")

    obs_df = store.obs_df
    cfg = eff_cfg or {}
    if cfg.get("has_segmentations") is False:
        return {"available": False, "reason": "disabled", "cellCount": 0}

    slide_col = cfg["slide_col"] if "slide_col" in cfg else store.slide_col
    sample_col = cfg["sample_col"] if "sample_col" in cfg else store.sample_col

    ordered_idx, _ = _compute_slide_order(
        obs_df, slide_col, sample_col, slide, sample, microenv=microenv
    )
    n_cells = len(ordered_idx)
    if n_cells == 0:
        return {"available": False, "reason": "empty", "cellCount": 0}

    if n_cells > MAX_POLYGON_MESH_CELLS and not force:
        return {
            "available": False,
            "tooLarge": True,
            "cellCount": n_cells,
            "maxCells": MAX_POLYGON_MESH_CELLS,
        }

    seg_dict = _load_segmentation_dict(store, slide, sample)
    if not seg_dict:
        return {"available": False, "reason": "no_segmentations", "cellCount": n_cells}

    # Z coordinates & category codes matching build_tissue3d_slide 1:1
    z_norm, _, _ = _extract_z_coords(obs_df, ordered_idx)
    if category not in obs_df.columns:
        category = next(
            (c for c in obs_df.columns if obs_df[c].nunique() < MAX_CELL_TYPES),
            obs_df.columns[0],
        )
    cat_series = as_str_series(obs_df[category].iloc[ordered_idx])
    unique_cats = sorted(cat_series.unique().tolist())
    if len(unique_cats) > MAX_CELL_TYPES:
        top_set = set(cat_series.value_counts().index[: MAX_CELL_TYPES - 1].tolist())
        cat_series = cat_series.where(cat_series.isin(top_set), "Other")
        unique_cats = sorted(cat_series.unique().tolist())
    cat_to_id = {name: i for i, name in enumerate(unique_cats)}
    cell_types = cat_series.map(cat_to_id).to_numpy(dtype=np.uint8)

    obs_index = obs_df.index

    # First pass: collect valid rings and count vertices/triangles/edges
    valid_rings: list[tuple[int, int, float, np.ndarray]] = []
    total_verts = 0
    total_tris = 0
    total_edges = 0

    for v_idx in range(n_cells):
        cid = str(obs_index[int(ordered_idx[v_idx])])
        ring_raw = seg_dict.get(cid)
        if not ring_raw or len(ring_raw) < 3:
            continue
        pts = np.asarray(ring_raw, dtype=np.float32)
        if pts.ndim != 2 or pts.shape[1] < 2 or len(pts) < 3:
            continue
        # Drop duplicate closing vertex if last == first
        if len(pts) > 3 and np.allclose(pts[0, :2], pts[-1, :2]):
            pts = pts[:-1]
        m = len(pts)
        if m < 3:
            continue
        valid_rings.append((v_idx, int(cell_types[v_idx]), float(z_norm[v_idx]), pts[:, :2]))
        total_verts += m + 1  # centroid + m boundary vertices
        total_tris += m
        total_edges += m

    if total_verts == 0:
        return {"available": False, "reason": "no_matching_polygons", "cellCount": n_cells}

    pos_arr = np.empty((total_verts, 3), dtype=np.float32)
    cell_idx_arr = np.empty(total_verts, dtype=np.uint32)
    type_arr = np.empty(total_verts, dtype=np.uint8)
    tri_arr = np.empty(total_tris * 3, dtype=np.uint32)
    edge_arr = np.empty(total_edges * 2, dtype=np.uint32)

    v_off = 0
    t_off = 0
    e_off = 0

    for viewer_i, c_type, z_val, pts in valid_rings:
        m = len(pts)
        cx = float(pts[:, 0].mean())
        cy = float(pts[:, 1].mean())

        # Centroid at v_off, ring vertices at v_off+1 .. v_off+m
        pos_arr[v_off, 0] = cx
        pos_arr[v_off, 1] = cy
        pos_arr[v_off, 2] = z_val
        pos_arr[v_off + 1 : v_off + 1 + m, 0] = pts[:, 0]
        pos_arr[v_off + 1 : v_off + 1 + m, 1] = pts[:, 1]
        pos_arr[v_off + 1 : v_off + 1 + m, 2] = z_val

        cell_idx_arr[v_off : v_off + 1 + m] = viewer_i
        type_arr[v_off : v_off + 1 + m] = c_type

        k = np.arange(m, dtype=np.uint32)
        v_cur = (v_off + 1) + k
        v_nxt = (v_off + 1) + ((k + 1) % m)

        tri_arr[t_off : t_off + m * 3 : 3] = v_off
        tri_arr[t_off + 1 : t_off + m * 3 : 3] = v_cur
        tri_arr[t_off + 2 : t_off + m * 3 : 3] = v_nxt

        edge_arr[e_off : e_off + m * 2 : 2] = v_cur
        edge_arr[e_off + 1 : e_off + m * 2 : 2] = v_nxt

        v_off += m + 1
        t_off += m * 3
        e_off += m * 2

    return {
        "available": True,
        "cellCount": n_cells,
        "polygonCount": len(valid_rings),
        "vertexCount": total_verts,
        "buffers": {
            "positions": _b64(pos_arr),
            "cellIndices": _b64(cell_idx_arr),
            "types": _b64(type_arr),
            "triIndices": _b64(tri_arr),
            "edgeIndices": _b64(edge_arr),
        },
    }
