import gzip
import io
import logging
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
import pandas as pd
import scipy.sparse as sp
import zarr
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse

import hashlib
import json
import asyncio
import base64
import requests
import urllib3
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from cachetools import TTLCache
import gseapy as gp

from pydantic import BaseModel
from store import (
    as_str_series,
    discover_local_datasets,
    get_local_datasets_root,
    resolve_local_dataset_dir,
    store_manager,
)
from schemas import (
    CohortCompareRequest,
    CohortCountRequest,
    CohortGeoJSONExportRequest,
    CohortMaskRequest,
    CohortMuSpAnExportRequest,
    ExportRequest,
    ExportPreviewRequest,
    GSEARequest,
    QCExportIdsRequest,
)
from cohorts import (
    compute_cohort_count,
    compute_cohort_mask_indices,
    compute_compare_de,
    compute_compare_overview,
    compute_compare_tf,
    export_cohort_to_muspan_csv,
    export_cohorts_to_geojson,
)
from export_utils import (
    get_export_schema,
    compute_export_preview,
    build_export_dataframe,
    iter_chunked_delimited,
)
from qc import (
    compute_qc_summary,
    compute_qc_interactive,
    compute_qc_genes,
    evaluate_qc_export_ids,
    resolve_columns,
)
from composition import compute_diff_abundance, compute_composition_spatial
from tissue3d import (
    build_tissue3d_slide,
    build_tissue3d_feature,
    build_tissue3d_polygons,
    build_tissue3d_polygon_mesh,
    query_cell_neighbors,
    resolve_lasso_cell_ids,
)
from signalling3d import build_signalling3d_catalog, build_signalling3d_pathway

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Cache up to 50 unique queries for 1 hour to prevent redundant calculations
gsea_cache = TTLCache(maxsize=50, ttl=3600)
qc_summary_cache = TTLCache(maxsize=64, ttl=3600)
qc_interactive_cache = TTLCache(maxsize=16, ttl=3600)
qc_genes_cache = TTLCache(maxsize=32, ttl=3600)
comp_extra_cache = TTLCache(maxsize=16, ttl=3600)
comp_diff_cache = TTLCache(maxsize=64, ttl=3600)
comp_spatial_cache = TTLCache(maxsize=16, ttl=3600)
cohort_compare_cache = TTLCache(maxsize=32, ttl=1800)
export_schema_cache = TTLCache(maxsize=16, ttl=3600)
vitessce_csv_cache = TTLCache(maxsize=64, ttl=3600)
vitessce_seg_cache = TTLCache(maxsize=4, ttl=1800)
spatial_ccc_cache = TTLCache(maxsize=32, ttl=3600)
obs_num_cache = TTLCache(maxsize=64, ttl=3600)
figure_data_cache = TTLCache(maxsize=24, ttl=1800)
metadata_gzip_cache = TTLCache(maxsize=16, ttl=3600)
genes_gzip_cache = TTLCache(maxsize=8, ttl=3600)
obs_gzip_cache = TTLCache(maxsize=4, ttl=1800)
locations_gzip_cache = TTLCache(maxsize=4, ttl=1800)
expression_gzip_cache = TTLCache(maxsize=64, ttl=1800)
tissue3d_slide_cache = TTLCache(maxsize=12, ttl=1800)
tissue3d_feature_cache = TTLCache(maxsize=96, ttl=1800)
tissue3d_poly_mesh_cache = TTLCache(maxsize=8, ttl=1800)
signalling3d_catalog_cache = TTLCache(maxsize=12, ttl=1800)
signalling3d_pathway_cache = TTLCache(maxsize=48, ttl=1800)


def _json_gzip_response(gz_bytes: bytes, request: Request) -> Response:
    """Serve pre-compressed JSON bytes directly when client accepts gzip."""
    accept = request.headers.get("accept-encoding", "").lower()
    if "gzip" in accept:
        return Response(
            content=gz_bytes,
            media_type="application/json",
            headers={"Content-Encoding": "gzip", "Vary": "Accept-Encoding"},
        )
    return Response(
        content=gzip.decompress(gz_bytes),
        media_type="application/json",
        headers={"Vary": "Accept-Encoding"},
    )


# Process pool isolates heavy computation from the async event loop
executor = ProcessPoolExecutor(max_workers=2)


def _run_gsea_task(params_dict, data_url):
    ct = params_dict["celltype"]
    comp = params_dict["comparison"]
    db = params_dict["database"]

    local_dir = resolve_local_dataset_dir(data_url)
    if local_dir is not None:
        local_pq = local_dir / "aux_data" / "gsea" / "rankings" / f"{ct}_{comp}.parquet"
        if not local_pq.is_file():
            raise ValueError(f"Local ranking file not found at {local_pq}")
        df = pd.read_parquet(local_pq)
    else:
        pq_path = f"{data_url.rstrip('/')}/aux_data/gsea/rankings/{ct}_{comp}.parquet"

        try:
            # Fetch file via standard HTTP request, load into memory buffer, then read.
            # This prevents Cloudflare R2 from blocking Pandas' native fsspec HTTP calls.
            resp = requests.get(pq_path, verify=False)
            if resp.status_code != 200:
                raise ValueError(f"HTTP {resp.status_code} - File missing or blocked")

            df = pd.read_parquet(io.BytesIO(resp.content))
        except Exception as e:
            raise ValueError(f"Ranking file not found at {pq_path}. Error: {str(e)}")
    rnk = df[["names", "logfoldchanges"]].copy()
    rnk["names"] = rnk["names"].astype(str).str.upper()
    rnk = rnk.sort_values(by="logfoldchanges", ascending=False)

    pre_res = gp.prerank(
        rnk=rnk,
        gene_sets=db,
        min_size=params_dict["min_size"],
        max_size=params_dict["max_size"],
        threads=1,
        seed=42,
        verbose=False,
    )

    res_df = pre_res.res2d
    if res_df.empty:
        return {"table": [], "network": {"nodes": [], "edges": []}}

    padj = params_dict["padj_threshold"]
    nes_thresh = params_dict["nes_threshold"]

    sig = res_df[
        (res_df["FDR q-val"] <= padj) & (res_df["NES"].abs() >= nes_thresh)
    ].copy()
    sig["FDR q-val"] = sig["FDR q-val"].replace(0, 1e-10)

    net_nodes, net_edges = [], []
    try:
        nodes, edges = gp.enrichment_map(sig)
        if not nodes.empty and not edges.empty:
            for idx, row in nodes.iterrows():
                net_nodes.append(
                    {
                        "id": str(idx),
                        "name": row["Term"],
                        "nes": float(row["NES"]),
                        "hits": float(row.get("Hits_ratio", 0.5)),
                    }
                )
            for idx, row in edges.iterrows():
                net_edges.append(
                    {
                        "source": str(row["src_idx"]),
                        "target": str(row["targ_idx"]),
                        "weight": float(row["jaccard_coef"]),
                    }
                )
    except Exception:
        pass

    return {
        "table": sig.to_dict(orient="records"),
        "network": {"nodes": net_nodes, "edges": net_edges},
    }


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # App starts stateless. Data is loaded dynamically when requested.
    yield


app = FastAPI(title="Spatial Transcriptomics API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5)


def _get_store(data_url: str):
    if not data_url:
        raise HTTPException(status_code=400, detail="Missing data_url parameter")
    try:
        s = store_manager.get_store(data_url)
        if s.obs_df is None or s.var_df is None or s.zarr_store is None:
            raise HTTPException(
                status_code=500,
                detail="Data failed to load from URL. Check backend logs.",
            )
        return s
    except Exception as e:
        logger.error(f"Error in _get_store: {e}")
        raise HTTPException(status_code=500, detail=str(e))


def _get_effective_config(store, config_b64: str = None) -> dict:
    has_sep_tf = bool(
        store.ensure_tf_store()
        and store.tf_zarr_store is not None
        and not store.has_main_tf_features()
    )
    tf_features = (
        [str(t) for t in store.tf_var_df.index]
        if has_sep_tf and store.tf_var_df is not None
        else []
    )
    base_cfg = {
        "slide_col": store.slide_col,
        "sample_col": store.sample_col,
        "spatial_key": store.spatial_key,
        "vitessce_dot_size": store.vitessce_dot_size,
        "primary_annotation": store.primary_annotation,
        "dynamic_annotations": store.dynamic_annotations,
        "extra_obs_sets": store.extra_obs_sets,
        "has_segmentations": store.has_segmentations,
        "zarr_filename": store.zarr_filename_actual,
        "tf_zarr_filename": store.tf_zarr_filename,
        "tf_in_separate_zarr": has_sep_tf,
        "tf_features": tf_features,
        "available_embeddings": store.available_embeddings,
    }
    if config_b64:
        try:
            override = json.loads(base64.b64decode(config_b64).decode("utf-8"))
            base_cfg.update(override)
        except Exception as e:
            logger.warning(f"Failed to parse config_b64: {e}")
    return base_cfg


def _inspect_local_zarr_summary(zarr_dir: Path, cfg: dict) -> dict:
    """Read n_cells, n_genes, and platform (CosMx/Xenium) from lightweight Zarr JSON metadata."""
    n_cells = None
    n_genes = None
    obs_cols: list[str] = []

    try:
        zmeta_path = zarr_dir / ".zmetadata"
        meta = None
        if zmeta_path.is_file():
            with open(zmeta_path, "r", encoding="utf-8") as f:
                meta = json.load(f).get("metadata", {})

        def _get_json(rel: str):
            if meta is not None and rel in meta:
                return meta[rel]
            p = zarr_dir / rel
            if p.is_file():
                with open(p, "r", encoding="utf-8") as f:
                    return json.load(f)
            return None

        # Shape from X/.zattrs (sparse AnnData) or X/.zarray (dense AnnData)
        for rel in ("X/.zattrs", "X/.zarray"):
            obj = _get_json(rel)
            if (
                isinstance(obj, dict)
                and isinstance(obj.get("shape"), list)
                and len(obj["shape"]) == 2
            ):
                n_cells = int(obj["shape"][0])
                n_genes = int(obj["shape"][1])
                break

        obs_attrs = _get_json("obs/.zattrs")
        if isinstance(obs_attrs, dict):
            obs_cols = obs_attrs.get("column-order") or []
            if n_cells is None:
                idx_key = obs_attrs.get("_index", "_index")
                idx_arr = _get_json(f"obs/{idx_key}/.zarray")
                if isinstance(idx_arr, dict) and idx_arr.get("shape"):
                    n_cells = int(idx_arr["shape"][0])

        if n_genes is None:
            var_attrs = _get_json("var/.zattrs")
            if isinstance(var_attrs, dict):
                idx_key = var_attrs.get("_index", "_index")
                idx_arr = _get_json(f"var/{idx_key}/.zarray")
                if isinstance(idx_arr, dict) and idx_arr.get("shape"):
                    n_genes = int(idx_arr["shape"][0])
    except Exception:
        pass

    col_set = set(obs_cols)
    spatial_key = str(cfg.get("spatial_key") or "").lower()
    if {"Mean.DAPI", "Area.um2", "fov"} & col_set or spatial_key == "global":
        platform = "CosMx"
    elif {
        "cell_area",
        "nucleus_area",
        "transcript_counts",
    } & col_set or spatial_key == "spatial":
        platform = "Xenium"
    else:
        platform = None

    return {"platform": platform, "n_cells": n_cells, "n_genes": n_genes}


@app.get("/api/local-datasets")
def get_local_datasets():
    """Auto-discover local Module 10 dataset bundles under LOCAL_DATASETS_DIR."""
    root = get_local_datasets_root()
    if root is None:
        return {"local_mode_available": False, "datasets": []}

    datasets = []
    for ds_id, ds_dir in discover_local_datasets().items():
        cfg_path = ds_dir / "dataset_config.json"
        cfg = {}
        try:
            with open(cfg_path, "r", encoding="utf-8") as f:
                cfg = json.load(f)
        except Exception:
            continue

        zarr_name = cfg.get("zarr_filename", "")
        if not zarr_name:
            continue

        rel_label = (
            ds_dir.name if ds_dir == root else ds_dir.relative_to(root).as_posix()
        )
        has_aux_data = (ds_dir / "aux_data").is_dir()
        summary = _inspect_local_zarr_summary(ds_dir / zarr_name, cfg)
        datasets.append(
            {
                "id": ds_id,
                "name": ds_dir.name,
                "path_label": rel_label,
                "zarr_filename": zarr_name,
                "has_segmentations": cfg.get("has_segmentations", True),
                "has_aux_data": has_aux_data,
                "recommended_mode": "full" if has_aux_data else "lite",
                "relative_url": f"/api/local-data/{ds_id}",
                "platform": summary["platform"],
                "n_cells": summary["n_cells"],
                "n_genes": summary["n_genes"],
            }
        )

    return {"local_mode_available": True, "datasets": datasets}


@app.get("/api/sample-centroids")
def get_sample_centroids(
    data_url: str,
    slide: str = "All",
    config_b64: str = None,
):
    """Return median spatial centroids per sample for a given slide (used for Vitessce sample labels)."""
    store = _get_store(data_url)
    cfg = _get_effective_config(store, config_b64)
    spatial_key = cfg.get("spatial_key") or "global"
    slide_col = cfg.get("slide_col") or "slide_id"
    sample_col = cfg.get("sample_col") or "sample_id"

    coords = store.get_obsm(spatial_key)
    obs_df = store.obs_df
    if (
        coords is None
        or obs_df is None
        or coords.ndim != 2
        or coords.shape[1] < 2
        or sample_col not in obs_df.columns
    ):
        return {"slide": slide, "samples": []}

    samples_arr = as_str_series(obs_df[sample_col], fill="").to_numpy()
    mask = np.ones(len(samples_arr), dtype=bool)
    if slide and slide != "All" and slide_col in obs_df.columns:
        slides_arr = as_str_series(obs_df[slide_col], fill="").to_numpy()
        mask &= slides_arr == str(slide)

    cond_arr = None
    for cand in ("Condition", "DiseaseType", "Inflammation", "TreatmentResponse"):
        if cand in obs_df.columns:
            cond_arr = as_str_series(obs_df[cand], fill="").to_numpy()
            break

    xs = np.asarray(coords[:, 0], dtype=float)
    ys = np.asarray(coords[:, 1], dtype=float)
    valid = mask & np.isfinite(xs) & np.isfinite(ys)

    by_sample: dict[str, list[int]] = {}
    idxs = np.nonzero(valid)[0]
    for i in idxs:
        s_val = str(samples_arr[i])
        if not s_val or s_val in ("nan", "None", "All", "Unknown"):
            continue
        by_sample.setdefault(s_val, []).append(int(i))

    out = []
    for s_name, row_idxs in sorted(by_sample.items()):
        arr_idx = np.asarray(row_idxs, dtype=int)
        cond_val = None
        if cond_arr is not None and len(arr_idx) > 0:
            vals, counts = np.unique(cond_arr[arr_idx], return_counts=True)
            top = str(vals[int(np.argmax(counts))])
            if top and top not in ("nan", "None", "Unknown"):
                cond_val = top
        sx = xs[arr_idx]
        sy = ys[arr_idx]
        x_lo, x_hi = float(np.percentile(sx, 2)), float(np.percentile(sx, 98))
        y_lo, y_hi = float(np.percentile(sy, 2)), float(np.percentile(sy, 98))
        out.append(
            {
                "sample": s_name,
                "x": float((x_lo + x_hi) * 0.5),
                "y": float((y_lo + y_hi) * 0.5),
                "min_y": y_lo,
                "max_y": y_hi,
                "span_x": max(x_hi - x_lo, 1.0),
                "span_y": max(y_hi - y_lo, 1.0),
                "n_cells": int(len(arr_idx)),
                "condition": cond_val,
            }
        )

    return {"slide": slide, "samples": out}


@app.api_route("/api/local-data/{dataset_id}/{rel_path:path}", methods=["GET", "HEAD"])
def serve_local_dataset_file(dataset_id: str, rel_path: str):
    """Serve local Zarr chunks, dotfiles (.zattrs/.zmetadata), and aux_data/* with Range & HEAD support."""
    ds_dir = discover_local_datasets().get(dataset_id)
    if ds_dir is None:
        raise HTTPException(status_code=404, detail="Local dataset not found")

    try:
        resolved_base = ds_dir.resolve()
        target = (resolved_base / rel_path).resolve()
        if not target.is_relative_to(resolved_base):
            raise HTTPException(status_code=403, detail="Invalid path")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid path")

    if not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")

    name = target.name
    if name in (".zattrs", ".zarray", ".zgroup", ".zmetadata") or name.endswith(
        ".json"
    ):
        media_type = "application/json"
    else:
        guessed, _ = mimetypes.guess_type(str(target))
        media_type = guessed or "application/octet-stream"

    return FileResponse(
        path=target,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.get("/api/qc/summary")
def get_qc_summary(data_url: str, slide: str = "All", config_b64: str = None):
    cache_key = (data_url.rstrip("/"), slide or "All", config_b64 or "")
    cached = qc_summary_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    summary = compute_qc_summary(store, eff_cfg, slide=slide or "All")
    qc_summary_cache[cache_key] = summary
    return summary


@app.get("/api/composition/extra")
def get_composition_extra(data_url: str, config_b64: str = None):
    """Lightweight extra columns for /composition: cell area (for cells/mm²)
    and low-cardinality integer spatial/niche columns (e.g., fov, spatial_microenvironment)
    not included in /api/obs."""
    cache_key = (data_url.rstrip("/"), config_b64 or "")
    cached = comp_extra_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    obs_df = store.obs_df
    resolved = resolve_columns(obs_df)

    # 1. Resolve per-cell area in um² (rounded to 1 decimal for compact JSON)
    area_col = resolved.get("area_um2")
    area_um2 = None
    area_unit = "µm²"
    if area_col and area_col in obs_df.columns:
        arr = (
            pd.to_numeric(obs_df[area_col], errors="coerce")
            .fillna(0.0)
            .to_numpy(dtype=np.float64)
        )
        area_um2 = np.round(arr, 1).tolist()
        if area_col.lower() == "area":
            area_unit = "px²"

    # 2. Include low-cardinality integer spatial/grouping columns skipped by /api/obs
    extra_cols: dict[str, list[str]] = {}
    candidate_names = {"fov", "spatial_microenvironment"}
    for item in eff_cfg.get("extra_obs_sets") or []:
        path = str(item.get("path", ""))
        if path.startswith("obs/"):
            candidate_names.add(path[4:])

    for col in obs_df.columns:
        if col in candidate_names or col.lower() in {"fov", "spatial_microenvironment"}:
            if (
                obs_df[col].dtype not in ["category", "object"]
                and obs_df[col].nunique() < 200
            ):
                extra_cols[col] = as_str_series(obs_df[col]).tolist()

    payload = {
        "area_col": area_col,
        "area_unit": area_unit,
        "area_um2": area_um2,
        "extra_cols": extra_cols,
    }
    comp_extra_cache[cache_key] = payload
    return payload


@app.get("/api/composition/diff_abundance")
def get_composition_diff_abundance(
    data_url: str,
    group_col: str,
    group_a: str,
    group_b: str,
    breakdown_col: str,
    filter_col: str = "None",
    filter_val: str = "",
    replicate_col: str = "",
    config_b64: str = None,
):
    cache_key = (
        data_url.rstrip("/"),
        group_col,
        group_a,
        group_b,
        breakdown_col,
        filter_col or "None",
        filter_val or "",
        replicate_col or "",
        config_b64 or "",
    )
    cached = comp_diff_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    payload = compute_diff_abundance(
        store,
        eff_cfg,
        group_col=group_col,
        group_a=group_a,
        group_b=group_b,
        breakdown_col=breakdown_col,
        filter_col=filter_col or "None",
        filter_val=filter_val or "",
        replicate_col=replicate_col or "",
    )
    comp_diff_cache[cache_key] = payload
    return payload


@app.get("/api/composition/spatial")
def get_composition_spatial(
    data_url: str,
    slide: str = "",
    embedding: str = "",
    config_b64: str = None,
):
    cache_key = (
        data_url.rstrip("/"),
        slide or "",
        embedding or "",
        config_b64 or "",
    )
    cached = comp_spatial_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    payload = compute_composition_spatial(
        store, eff_cfg, slide=slide or "", embedding=embedding or ""
    )
    comp_spatial_cache[cache_key] = payload
    return payload


class RelabelExportRequest(BaseModel):
    source_col: str
    new_col_name: str = "relabeled_annotation"
    mapping: dict[str, str] = {}


@app.post("/api/annotation/export_relabel")
def post_annotation_export_relabel(
    req: RelabelExportRequest,
    data_url: str,
):
    """Stream cell_annotations.csv mapping cell_id + source_col -> new biological labels."""
    store = _get_store(data_url)
    df = store.obs_df
    if df is None or req.source_col not in df.columns:
        raise HTTPException(
            status_code=400, detail=f"Column '{req.source_col}' not found in dataset."
        )

    orig_vals = as_str_series(df[req.source_col])
    mapped_vals = orig_vals.map(lambda v: req.mapping.get(v, v) or v)
    out_df = pd.DataFrame(
        {
            "cell_id": df.index.astype(str),
            req.source_col: orig_vals.to_numpy(),
            req.new_col_name or "relabeled_annotation": mapped_vals.to_numpy(),
        }
    )
    csv_bytes = out_df.to_csv(index=False).encode("utf-8")
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="cell_annotations.csv"'},
    )


@app.get("/api/qc/genes")
def get_qc_genes(data_url: str, config_b64: str = None):
    cache_key = (data_url.rstrip("/"), config_b64 or "")
    cached = qc_genes_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    payload = compute_qc_genes(store, eff_cfg)
    qc_genes_cache[cache_key] = payload
    return payload


@app.get("/api/qc/interactive")
def get_qc_interactive(
    data_url: str,
    slide: str = "All",
    n: str = "",
    r: str = "",
    embedding: str = "",
    config_b64: str = None,
):
    cache_key = (
        data_url.rstrip("/"),
        slide or "All",
        n or "",
        r or "",
        embedding or "",
        config_b64 or "",
    )
    cached = qc_interactive_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    payload = compute_qc_interactive(
        store,
        eff_cfg,
        slide=slide or "All",
        n=n or "",
        r=r or "",
        embedding=embedding or "",
    )
    qc_interactive_cache[cache_key] = payload
    return payload


@app.post("/api/qc/export_ids")
def post_qc_export_ids(
    req: QCExportIdsRequest,
    data_url: str,
    config_b64: str = None,
):
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    result = evaluate_qc_export_ids(store, eff_cfg, req)

    if req.format == "json":
        payload = json.dumps(result, indent=2)
        return StreamingResponse(
            io.BytesIO(payload.encode("utf-8")),
            media_type="application/json",
            headers={
                "Content-Disposition": f'attachment; filename="qc_{req.mode}_cells.json"'
            },
        )

    buf = io.StringIO()
    buf.write("cell_id\n")
    for cid in result["cell_ids"]:
        buf.write(f"{cid}\n")
    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="qc_{req.mode}_cells.csv"'
        },
    )


@app.get("/api/metadata")
def get_metadata(request: Request, data_url: str, config_b64: str = None):
    cache_key = (data_url.rstrip("/"), config_b64 or "")
    cached = metadata_gzip_cache.get(cache_key)
    if cached is not None:
        return _json_gzip_response(cached, request)

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)

    slide_col = eff_cfg.get("slide_col")
    sample_col = eff_cfg.get("sample_col")

    hierarchy = {}
    if (
        slide_col
        and slide_col in store.obs_df.columns
        and sample_col
        and sample_col in store.obs_df.columns
    ):
        for slide in store.obs_df[slide_col].dropna().unique():
            samples = (
                store.obs_df[store.obs_df[slide_col] == slide][sample_col]
                .dropna()
                .unique()
                .tolist()
            )
            hierarchy[str(slide)] = [str(s) for s in samples]
    elif slide_col and slide_col in store.obs_df.columns:
        for slide in store.obs_df[slide_col].dropna().unique():
            hierarchy[str(slide)] = ["All"]
    else:
        hierarchy = {"All": ["All"]}

    obsm_keys = (
        list(store.zarr_store["obsm"].keys()) if "obsm" in store.zarr_store else []
    )

    # Identify genuinely categorical / discrete low-cardinality obs columns (< 100 unique values)
    # so UI config editors never let users pick continuous float metrics like Mean.DAPI or Area.
    categorical_obs_columns = []
    categorical_obs_counts = {}
    for col in store.obs_df.columns:
        if str(col).startswith("_"):
            continue
        s = store.obs_df[col]
        is_cat_like = (
            isinstance(s.dtype, pd.CategoricalDtype)
            or s.dtype == object
            or pd.api.types.is_string_dtype(s)
            or pd.api.types.is_bool_dtype(s)
        )
        # Allow discrete integer IDs like fov if low-cardinality, never floats
        is_discrete_int = pd.api.types.is_integer_dtype(
            s
        ) and not pd.api.types.is_bool_dtype(s)
        if not (is_cat_like or is_discrete_int):
            continue
        try:
            nunique = int(s.nunique(dropna=True))
        except Exception:
            continue
        if 1 <= nunique < 100:
            categorical_obs_columns.append(str(col))
            categorical_obs_counts[str(col)] = nunique

    payload = {
        "n_cells": len(store.obs_df),
        "n_genes": len(store.var_df),
        "obs_columns": list(store.obs_df.columns),
        "categorical_obs_columns": categorical_obs_columns,
        "categorical_obs_counts": categorical_obs_counts,
        "obsm_keys": obsm_keys,
        "hierarchy": hierarchy,
        **eff_cfg,
    }
    gz_bytes = gzip.compress(
        json.dumps(payload, separators=(",", ":")).encode("utf-8"), compresslevel=5
    )
    metadata_gzip_cache[cache_key] = gz_bytes
    return _json_gzip_response(gz_bytes, request)


@app.get("/api/genes")
def get_genes(request: Request, data_url: str):
    cache_key = data_url.rstrip("/")
    cached = genes_gzip_cache.get(cache_key)
    if cached is not None:
        return _json_gzip_response(cached, request)

    store = _get_store(data_url)
    res = []
    seen = set()
    has_type = "feature_type" in store.var_df.columns
    if has_type:
        for g, ftype in zip(store.var_df.index, store.var_df["feature_type"]):
            g_str = str(g)
            res.append({"original": g_str, "safe": g_str, "type": str(ftype)})
            seen.add(g_str)
    else:
        for g in store.var_df.index:
            g_str = str(g)
            res.append({"original": g_str, "safe": g_str, "type": "Gene"})
            seen.add(g_str)

    if not store.has_main_tf_features() and store.ensure_tf_store():
        if store.tf_var_df is not None:
            for tf in store.tf_var_df.index:
                tf_str = str(tf)
                if tf_str not in seen:
                    res.append(
                        {
                            "original": tf_str,
                            "safe": tf_str,
                            "type": "TF",
                            "source": "tf_zarr",
                        }
                    )
                    seen.add(tf_str)

    gz_bytes = gzip.compress(
        json.dumps(res, separators=(",", ":")).encode("utf-8"), compresslevel=5
    )
    genes_gzip_cache[cache_key] = gz_bytes
    return _json_gzip_response(gz_bytes, request)


def _slice_zarr_x_column(zarr_store, var_df, n_obs: int, gene_name: str):
    gene_idx = var_df.index.get_loc(gene_name)
    if isinstance(gene_idx, slice):
        gene_idx = gene_idx.start
    elif isinstance(gene_idx, np.ndarray):
        gene_idx = np.where(gene_idx)[0][0]
    else:
        gene_idx = int(gene_idx)

    X_group = zarr_store["X"]

    if isinstance(X_group, zarr.Group) and "data" in X_group:
        encoding = X_group.attrs.get("encoding-type", "")
        if "csc" in encoding:
            indptr, indices, data = (
                X_group["indptr"],
                X_group["indices"],
                X_group["data"],
            )
            start, end = int(indptr[gene_idx]), int(indptr[gene_idx + 1])

            if start == end:
                return {gene_name: {"i": [], "v": []}}

            return {
                gene_name: {
                    "i": indices[start:end].tolist(),
                    "v": np.round(
                        np.asarray(data[start:end], dtype=np.float64), 3
                    ).tolist(),
                }
            }
        else:
            sparse_mat = sp.csr_matrix(
                (X_group["data"][:], X_group["indices"][:], X_group["indptr"][:]),
                shape=(n_obs, len(var_df)),
            )
            col_data = sparse_mat[:, gene_idx].toarray().flatten()
            non_zero = np.nonzero(col_data)[0]
            return {
                gene_name: {
                    "i": non_zero.tolist(),
                    "v": np.round(col_data[non_zero].astype(np.float64), 3).tolist(),
                }
            }

    elif isinstance(X_group, zarr.Array):
        col_data = X_group[:, gene_idx]
        non_zero = np.nonzero(col_data)[0]
        return {
            gene_name: {
                "i": non_zero.tolist(),
                "v": np.round(col_data[non_zero].astype(np.float64), 3).tolist(),
            }
        }

    raise HTTPException(
        status_code=500, detail=f"Unknown Zarr X format: {type(X_group)}"
    )


@app.get("/api/expression/{gene_name:path}")
def get_expression(
    request: Request, gene_name: str, data_url: str, source: str = "auto"
):
    cache_key = (data_url.rstrip("/"), source, gene_name)
    cached = expression_gzip_cache.get(cache_key)
    if cached is not None:
        return _json_gzip_response(cached, request)

    store = _get_store(data_url)
    try:
        payload = None
        # When explicitly requesting TF activity scores (e.g. from /tf Single-Cell Violin),
        # prefer the sibling TF Zarr store even if the TF symbol is also measured in the RNA panel.
        if (
            source == "tf"
            and store.ensure_tf_store()
            and store.tf_zarr_store is not None
            and store.tf_var_df is not None
            and gene_name in store.tf_var_df.index
        ):
            payload = _slice_zarr_x_column(
                store.tf_zarr_store, store.tf_var_df, len(store.obs_df), gene_name
            )
        elif gene_name in store.var_df.index:
            payload = _slice_zarr_x_column(
                store.zarr_store, store.var_df, len(store.obs_df), gene_name
            )
        elif (
            store.ensure_tf_store()
            and store.tf_zarr_store is not None
            and store.tf_var_df is not None
            and gene_name in store.tf_var_df.index
        ):
            payload = _slice_zarr_x_column(
                store.tf_zarr_store, store.tf_var_df, len(store.obs_df), gene_name
            )
        else:
            raise HTTPException(status_code=404, detail="Gene not found.")

        gz_bytes = gzip.compress(
            json.dumps(payload, separators=(",", ":")).encode("utf-8"),
            compresslevel=5,
        )
        expression_gzip_cache[cache_key] = gz_bytes
        return _json_gzip_response(gz_bytes, request)

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching expression for {gene_name}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/obs")
def get_obs(request: Request, data_url: str, cols: str | None = None):
    requested_cols = (
        tuple(c.strip() for c in cols.split(",") if c.strip()) if cols else None
    )
    cache_key = (data_url.rstrip("/"), requested_cols)
    cached = obs_gzip_cache.get(cache_key)
    if cached is not None:
        return _json_gzip_response(cached, request)

    store = _get_store(data_url)

    ignore_cols = {
        "cell_id",
        "cell_id_string",
        "cellsegmentationsetid",
        "assay_type",
        "width",
        "centroid_x",
        "centroid_y",
    }
    if requested_cols:
        cat_cols = [c for c in requested_cols if c in store.obs_df.columns]
    else:
        cat_cols = [
            c
            for c in store.obs_df.columns
            if c.lower() not in ignore_cols
            and store.obs_df[c].dtype in ["category", "object"]
            and store.obs_df[c].nunique() < 100
        ]

    payload = {c: as_str_series(store.obs_df[c]).tolist() for c in cat_cols}
    gz_bytes = gzip.compress(
        json.dumps(payload, separators=(",", ":")).encode("utf-8"), compresslevel=5
    )
    obs_gzip_cache[cache_key] = gz_bytes
    return _json_gzip_response(gz_bytes, request)


@app.get("/api/locations")
def get_locations(request: Request, data_url: str, config_b64: str = None):
    cache_key = (data_url.rstrip("/"), config_b64 or "")
    cached = locations_gzip_cache.get(cache_key)
    if cached is not None:
        return _json_gzip_response(cached, request)

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    spatial_key = eff_cfg.get("spatial_key")

    if not spatial_key:
        raise HTTPException(
            status_code=500, detail="No spatial coordinates found in obsm."
        )
    coords = store.get_obsm(spatial_key)
    if coords is None:
        raise HTTPException(
            status_code=500, detail=f"Key {spatial_key} not found in obsm."
        )

    slide_col = eff_cfg.get("slide_col")
    sample_col = eff_cfg.get("sample_col")

    slides = (
        as_str_series(store.obs_df[slide_col]).tolist()
        if slide_col and slide_col in store.obs_df.columns
        else ["All"] * len(store.obs_df)
    )
    samples = (
        as_str_series(store.obs_df[sample_col]).tolist()
        if sample_col and sample_col in store.obs_df.columns
        else ["All"] * len(store.obs_df)
    )

    payload = {
        "id": store.obs_df.index.tolist(),
        "x": np.round(coords[:, 0].astype(np.float64), 2).tolist(),
        "y": np.round(coords[:, 1].astype(np.float64), 2).tolist(),
        "slide": slides,
        "sample": samples,
    }
    gz_bytes = gzip.compress(
        json.dumps(payload, separators=(",", ":")).encode("utf-8"), compresslevel=5
    )
    locations_gzip_cache[cache_key] = gz_bytes
    return _json_gzip_response(gz_bytes, request)


@app.get("/api/composition")
def get_composition(data_url: str, config_b64: str = None):
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)

    ignore_cols = {
        "cell_id",
        "cell_id_string",
        "cellsegmentationsetid",
        "assay_type",
        "width",
        "centroid_x",
        "centroid_y",
    }
    cat_cols = [
        c
        for c in store.obs_df.columns
        if (store.obs_df[c].dtype in ["category", "object"])
        and store.obs_df[c].nunique() < 100
        and c.lower() not in ignore_cols
    ]

    def get_counts(df: pd.DataFrame) -> dict:
        res = {}
        for col in cat_cols:
            if col in df.columns:
                counts = df[col].value_counts().to_dict()
                res[col] = {str(k): int(v) for k, v in counts.items()}
        return res

    composition = {"All_All": get_counts(store.obs_df)}

    slide_col = eff_cfg.get("slide_col")
    sample_col = eff_cfg.get("sample_col")

    if slide_col and slide_col in store.obs_df.columns:
        for slide in store.obs_df[slide_col].dropna().unique():
            slide_mask = store.obs_df[slide_col] == slide
            composition[f"{slide}_All"] = get_counts(store.obs_df[slide_mask])

            if sample_col and sample_col in store.obs_df.columns:
                samples = store.obs_df[slide_mask][sample_col].dropna().unique()
                for sample in samples:
                    sample_mask = slide_mask & (store.obs_df[sample_col] == sample)
                    composition[f"{slide}_{sample}"] = get_counts(
                        store.obs_df[sample_mask]
                    )

    return composition


@app.get("/api/sankey")
def get_sankey(col_a: str, col_b: str, data_url: str):
    store = _get_store(data_url)
    if col_a not in store.obs_df.columns or col_b not in store.obs_df.columns:
        raise HTTPException(
            status_code=400, detail=f"Columns {col_a} or {col_b} not found."
        )

    df = store.obs_df[[col_a, col_b]].dropna().copy()
    df["source_node"] = col_a + "_" + df[col_a].astype(str)
    df["target_node"] = col_b + "_" + df[col_b].astype(str)

    flows = df.groupby(["source_node", "target_node"]).size().reset_index(name="value")
    flows = flows[flows["value"] > 0]

    unique_nodes = list(
        pd.unique(flows[["source_node", "target_node"]].values.ravel("K"))
    )
    node_map = {name: i for i, name in enumerate(unique_nodes)}

    nodes = [{"name": name} for name in unique_nodes]
    links = [
        {
            "source": node_map[row["source_node"]],
            "target": node_map[row["target_node"]],
            "value": int(row["value"]),
        }
        for _, row in flows.iterrows()
    ]

    return {"nodes": nodes, "links": links}


@app.get("/api/export/schema")
def get_export_schema_endpoint(data_url: str, config_b64: str = None):
    cache_key = (data_url.rstrip("/"), config_b64 or "")
    cached = export_schema_cache.get(cache_key)
    if cached is not None:
        return cached
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    payload = get_export_schema(store, eff_cfg)
    export_schema_cache[cache_key] = payload
    return payload


@app.post("/api/export/preview")
def post_export_preview(
    req: ExportPreviewRequest, data_url: str, config_b64: str = None
):
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    return compute_export_preview(store, eff_cfg, req)


@app.post("/api/export")
def export_data(req: ExportRequest, data_url: str, config_b64: str = None):
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)

    out_df = build_export_dataframe(store, eff_cfg, req)
    if out_df.empty:
        raise HTTPException(status_code=400, detail="No cells match the given filters.")

    fmt = (req.format or "csv").lower()
    prefix = "spatial_pseudobulk" if req.pseudobulk_col else "spatial_export"

    if fmt == "parquet":
        buf = io.BytesIO()
        out_df.to_parquet(buf, index=True, engine="pyarrow")
        buf.seek(0)
        return Response(
            content=buf.getvalue(),
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{prefix}.parquet"'},
        )

    if fmt == "tsv":
        return StreamingResponse(
            iter_chunked_delimited(out_df, sep="\t", chunk_size=5000),
            media_type="text/tab-separated-values",
            headers={"Content-Disposition": f'attachment; filename="{prefix}.tsv"'},
        )

    return StreamingResponse(
        iter_chunked_delimited(out_df, sep=",", chunk_size=5000),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{prefix}.csv"'},
    )


@app.post("/api/gsea")
async def run_gsea_endpoint(req: GSEARequest, data_url: str):
    # Validate the data_url exists, but we don't need the store object itself
    _get_store(data_url)

    req_dict = req.dict() if hasattr(req, "dict") else req.model_dump()
    param_str = json.dumps(req_dict, sort_keys=True) + data_url
    cache_key = hashlib.md5(param_str.encode()).hexdigest()

    if cache_key in gsea_cache:
        return gsea_cache[cache_key]

    loop = asyncio.get_running_loop()
    try:
        res = await loop.run_in_executor(executor, _run_gsea_task, req_dict, data_url)
        gsea_cache[cache_key] = res
        return res
    except Exception as e:
        logger.error(f"GSEA Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


def _get_filtered_cell_mask(
    store, eff_cfg: dict, slide: str = "All", sample: str = "All"
) -> np.ndarray:
    """Boolean mask of rows in store.obs_df matching the requested slide/sample filter."""
    obs_df = store.obs_df
    mask = np.ones(len(obs_df), dtype=bool)
    slide_col = eff_cfg.get("slide_col")
    sample_col = eff_cfg.get("sample_col")

    if slide and slide != "All" and slide_col and slide_col in obs_df.columns:
        mask &= obs_df[slide_col].astype(str).to_numpy() == str(slide)
    if sample and sample != "All" and sample_col and sample_col in obs_df.columns:
        mask &= obs_df[sample_col].astype(str).to_numpy() == str(sample)
    return mask


def _coords_to_csv_bytes(obs_ids, coords: np.ndarray, col_x: str, col_y: str) -> bytes:
    """Serialize (obs_id, x, y) into compact CSV bytes for Vitessce CsvLoader."""
    x_vals = np.round(np.asarray(coords[:, 0], dtype=np.float64), 3)
    y_vals = np.round(np.asarray(coords[:, 1], dtype=np.float64), 3)
    df = pd.DataFrame({"obs_id": obs_ids, col_x: x_vals, col_y: y_vals})
    return df.to_csv(index=False).encode("utf-8")


@app.get("/api/obs/numeric_column")
def get_obs_numeric_column(
    data_url: str,
    col: str,
    group_col: str = "",
    slide: str = "All",
    sample: str = "All",
    config_b64: str = None,
):
    """Return grouped single-cell values for a numeric /obs column (e.g. Sig_*)."""
    cache_key = (
        data_url.rstrip("/"),
        col,
        group_col or "",
        slide or "All",
        sample or "All",
        config_b64 or "",
    )
    cached = obs_num_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    obs_df = store.obs_df

    if col not in obs_df.columns:
        raise HTTPException(status_code=404, detail=f"Column '{col}' not found in /obs")

    mask = _get_filtered_cell_mask(store, eff_cfg, slide=slide, sample=sample)
    sub_df = obs_df.loc[mask]

    resolved_group = group_col
    if not resolved_group or resolved_group not in sub_df.columns:
        resolved_group = eff_cfg.get("primary_annotation")
        if not resolved_group or resolved_group not in sub_df.columns:
            resolved_group = next(
                (
                    c
                    for c in sub_df.columns
                    if "leiden" in c.lower() or "celltype" in c.lower()
                ),
                "",
            )

    vals = pd.to_numeric(sub_df[col], errors="coerce").to_numpy(dtype=np.float64)
    valid_mask = np.isfinite(vals)
    groups_out = {}

    if resolved_group and resolved_group in sub_df.columns:
        g_series = as_str_series(sub_df[resolved_group]).to_numpy()
        for g_name in sorted(set(g_series[valid_mask])):
            g_vals = vals[valid_mask & (g_series == g_name)]
            if len(g_vals) == 0:
                continue
            # Cap per-group points to 4,000 with deterministic stride for crisp browser violins
            if len(g_vals) > 4000:
                step = max(1, len(g_vals) // 4000)
                g_vals = g_vals[::step]
            groups_out[g_name] = {
                "values": np.round(g_vals, 4).tolist(),
                "n": int(np.sum(valid_mask & (g_series == g_name))),
                "median": round(float(np.median(g_vals)), 4),
                "mean": round(float(np.mean(g_vals)), 4),
            }
    else:
        g_vals = vals[valid_mask]
        if len(g_vals) > 4000:
            step = max(1, len(g_vals) // 4000)
            g_vals = g_vals[::step]
        groups_out["All"] = {
            "values": np.round(g_vals, 4).tolist(),
            "n": int(np.sum(valid_mask)),
            "median": round(float(np.median(g_vals)), 4) if len(g_vals) else 0.0,
            "mean": round(float(np.mean(g_vals)), 4) if len(g_vals) else 0.0,
        }

    payload = {
        "col": col,
        "group_col": resolved_group,
        "groups": groups_out,
    }
    obs_num_cache[cache_key] = payload
    return payload


@app.get("/api/spatial_ccc/summary")
def get_spatial_ccc_summary(
    data_url: str,
    slide: str = "All",
    sample: str = "All",
    config_b64: str = None,
):
    """Rank all LR_* and CCC_* spatial interaction columns in RAM with per-cluster means."""
    cache_key = (
        data_url.rstrip("/"),
        slide or "All",
        sample or "All",
        config_b64 or "",
    )
    cached = spatial_ccc_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    obs_df = store.obs_df

    mask = _get_filtered_cell_mask(store, eff_cfg, slide=slide, sample=sample)
    sub_df = obs_df.loc[mask]
    n_cells = int(len(sub_df))

    # Pick cluster column for per-cluster enrichment breakdown
    cluster_col = eff_cfg.get("primary_annotation")
    if not cluster_col or cluster_col not in sub_df.columns:
        cluster_col = next(
            (
                c
                for c in sub_df.columns
                if "leiden" in c.lower() or "celltype" in c.lower()
            ),
            None,
        )
    cluster_series = (
        as_str_series(sub_df[cluster_col])
        if (cluster_col and cluster_col in sub_df.columns and n_cells > 0)
        else None
    )

    target_cols = [
        c for c in obs_df.columns if c.startswith("LR_") or c.startswith("CCC_")
    ]

    items = []
    for col in target_cols:
        is_lr = col.startswith("LR_")
        arr = pd.to_numeric(sub_df[col], errors="coerce").to_numpy(dtype=np.float64)
        valid = arr[np.isfinite(arr)]
        if len(valid) == 0:
            continue

        mean_val = float(np.mean(valid))
        p95_val = float(np.percentile(valid, 95))
        pct_pos = float(np.mean(valid > 0) * 100.0)

        cluster_means = {}
        top_cluster = ""
        if cluster_series is not None:
            grp = pd.Series(arr, index=sub_df.index).groupby(cluster_series).mean()
            cluster_means = {
                str(k): round(float(v), 4) for k, v in grp.items() if np.isfinite(v)
            }
            if cluster_means:
                top_cluster = max(cluster_means.items(), key=lambda kv: kv[1])[0]

        ligand, receptor = None, None
        if is_lr:
            parts = col[3:].split("^")
            ligand = parts[0] if len(parts) > 0 else None
            receptor = parts[1] if len(parts) > 1 else None

        items.append(
            {
                "id": col,
                "type": "LR" if is_lr else "CCC",
                "label": col[3:].replace("^", " → ")
                if is_lr
                else col.replace("CCC_", "NMF "),
                "ligand": ligand,
                "receptor": receptor,
                "mean_score": round(mean_val, 4),
                "p95_score": round(p95_val, 4),
                "pct_positive": round(pct_pos, 2),
                "top_cluster": top_cluster,
                "cluster_means": cluster_means,
            }
        )

    items.sort(key=lambda x: x["mean_score"], reverse=True)
    payload = {
        "n_cells": n_cells,
        "cluster_col": cluster_col,
        "items": items,
    }
    spatial_ccc_cache[cache_key] = payload
    return payload


@app.get("/api/vitessce/figure_data")
def get_vitessce_figure_data(
    data_url: str,
    slide: str = "All",
    sample: str = "All",
    embedding: str = "X_umap",
    label_col: str = "",
    gene: str = "",
    config_b64: str = None,
):
    """Return index-aligned coords, labels, cell IDs, and optional gene expression for High-DPI Canvas2D export."""
    emb_key = embedding[5:] if embedding.startswith("obsm/") else embedding
    cache_key = (
        data_url.rstrip("/"),
        slide or "All",
        sample or "All",
        emb_key,
        label_col or "",
        gene or "",
        config_b64 or "",
    )
    cached = figure_data_cache.get(cache_key)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    obs_df = store.obs_df

    mask = _get_filtered_cell_mask(store, eff_cfg, slide=slide, sample=sample)
    row_idx = np.flatnonzero(mask)
    cell_ids = obs_df.index.astype(str).to_numpy()[row_idx].tolist()

    spatial_key = eff_cfg.get("spatial_key") or "global"
    sp_coords = store.get_obsm(spatial_key)
    x_list, y_list = [], []
    if sp_coords is not None and len(sp_coords) == len(obs_df):
        x_list = np.round(
            np.asarray(sp_coords[row_idx, 0], dtype=np.float64), 2
        ).tolist()
        y_list = np.round(
            np.asarray(sp_coords[row_idx, 1], dtype=np.float64), 2
        ).tolist()

    emb_coords = store.get_obsm(emb_key)
    ux_list, uy_list = [], []
    if emb_coords is not None and len(emb_coords) == len(obs_df):
        ux_list = np.round(
            np.asarray(emb_coords[row_idx, 0], dtype=np.float64), 4
        ).tolist()
        uy_list = np.round(
            np.asarray(emb_coords[row_idx, 1], dtype=np.float64), 4
        ).tolist()

    labels = None
    if label_col and label_col in obs_df.columns:
        labels = as_str_series(obs_df[label_col].iloc[row_idx]).tolist()

    expr_list = None
    expr_min = 0.0
    expr_max = 1.0
    if gene and store.var_df is not None and store.zarr_store is not None:
        gene_match = None
        if gene in store.var_df.index:
            gene_match = gene
        else:
            lower_map = {str(g).lower(): g for g in store.var_df.index}
            gene_match = lower_map.get(gene.lower())

        if gene_match is not None:
            from export_utils import _extract_gene_vectors_float32

            vecs = _extract_gene_vectors_float32(store, row_idx, [gene_match])
            col_key = f"Expr_{gene_match}"
            if col_key in vecs:
                arr = vecs[col_key]
                expr_min = round(float(np.min(arr)), 4) if len(arr) else 0.0
                expr_max = round(float(np.max(arr)), 4) if len(arr) else 1.0
                expr_list = np.round(arr.astype(np.float64), 3).tolist()

    payload = {
        "cell_ids": cell_ids,
        "x": x_list,
        "y": y_list,
        "umap_x": ux_list,
        "umap_y": uy_list,
        "labels": labels,
        "expr": expr_list,
        "expr_min": expr_min,
        "expr_max": expr_max,
    }
    figure_data_cache[cache_key] = payload
    return payload


@app.get("/api/vitessce/obs_locations.csv")
def get_vitessce_obs_locations_csv(
    data_url: str,
    slide: str = "All",
    sample: str = "All",
    config_b64: str = None,
):
    cache_key = (
        "loc",
        data_url.rstrip("/"),
        slide or "All",
        sample or "All",
        config_b64 or "",
    )
    cached = vitessce_csv_cache.get(cache_key)
    if cached is not None:
        return Response(
            content=cached,
            media_type="text/csv",
            headers={"Cache-Control": "public, max-age=3600"},
        )

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    spatial_key = eff_cfg.get("spatial_key") or "global"
    coords = store.get_obsm(spatial_key)
    if coords is None:
        raise HTTPException(
            status_code=404, detail=f"Spatial key 'obsm/{spatial_key}' not found"
        )

    mask = _get_filtered_cell_mask(store, eff_cfg, slide=slide, sample=sample)
    obs_ids = store.obs_df.index.to_numpy()[mask]
    csv_bytes = _coords_to_csv_bytes(obs_ids, coords[mask], "x", "y")
    vitessce_csv_cache[cache_key] = csv_bytes
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.get("/api/vitessce/obs_embedding.csv")
def get_vitessce_obs_embedding_csv(
    data_url: str,
    embedding: str = "X_umap",
    slide: str = "All",
    sample: str = "All",
    config_b64: str = None,
):
    emb_key = embedding[5:] if embedding.startswith("obsm/") else embedding
    cache_key = (
        "emb",
        data_url.rstrip("/"),
        emb_key,
        slide or "All",
        sample or "All",
        config_b64 or "",
    )
    cached = vitessce_csv_cache.get(cache_key)
    if cached is not None:
        return Response(
            content=cached,
            media_type="text/csv",
            headers={"Cache-Control": "public, max-age=3600"},
        )

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    coords = store.get_obsm(emb_key)
    if coords is None:
        raise HTTPException(
            status_code=404, detail=f"Embedding 'obsm/{emb_key}' not found"
        )

    mask = _get_filtered_cell_mask(store, eff_cfg, slide=slide, sample=sample)
    obs_ids = store.obs_df.index.to_numpy()[mask]
    csv_bytes = _coords_to_csv_bytes(obs_ids, coords[mask], "umap_x", "umap_y")
    vitessce_csv_cache[cache_key] = csv_bytes
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.get("/api/vitessce/obs_segmentations.json")
def get_vitessce_obs_segmentations_json(
    data_url: str,
    slide: str = "All",
    sample: str = "All",
    config_b64: str = None,
):
    """Serve slide-filtered segmentation polygons by checking R2 slide JSON first,
    then merging per-sample segmentation JSONs for that slide (or filtering the full file)."""
    base = data_url.rstrip("/")
    cache_key = ("seg", base, slide or "All", sample or "All", config_b64 or "")
    cached = vitessce_seg_cache.get(cache_key)
    if cached is not None:
        return Response(
            content=cached,
            media_type="application/json",
            headers={"Cache-Control": "public, max-age=3600"},
        )

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    headers = {"User-Agent": "Mozilla/5.0"}
    seg_base = f"{base}/aux_data/segmentations"
    local_seg_dir: Path | None = (
        store.local_dir / "aux_data" / "segmentations"
        if store.local_dir is not None
        else None
    )

    def _read_seg_bytes(filename: str, timeout: int = 30) -> bytes | None:
        if local_seg_dir is not None:
            p = local_seg_dir / filename
            return p.read_bytes() if p.is_file() else None
        r = requests.get(
            f"{seg_base}/{filename}",
            headers=headers,
            verify=False,
            timeout=timeout,
        )
        return r.content if r.status_code == 200 else None

    # 1. If a specific sample was requested, proxy/fetch its file directly.
    if sample and sample != "All":
        sample_bytes = _read_seg_bytes(f"segmentations_{sample}.json", timeout=30)
        if sample_bytes is not None:
            vitessce_seg_cache[cache_key] = sample_bytes
            return Response(
                content=sample_bytes,
                media_type="application/json",
                headers={"Cache-Control": "public, max-age=3600"},
            )

    # 2. If slide-only filter: try pre-built slide JSON first (probing raw & Slide_-prefixed/stripped forms safely),
    # then merge per-sample JSONs.
    if slide and slide != "All":
        slide_str = str(slide)
        slide_candidates = [f"segmentations_{slide_str}.json"]
        if slide_str.startswith("Slide_"):
            raw_slide = slide_str[len("Slide_") :]
            if raw_slide:
                slide_candidates.append(f"segmentations_{raw_slide}.json")
        else:
            slide_candidates.append(f"segmentations_Slide_{slide_str}.json")

        for cand_name in slide_candidates:
            slide_bytes = _read_seg_bytes(cand_name, timeout=20)
            if slide_bytes is not None:
                vitessce_seg_cache[cache_key] = slide_bytes
                return Response(
                    content=slide_bytes,
                    media_type="application/json",
                    headers={"Cache-Control": "public, max-age=3600"},
                )

        slide_col = eff_cfg.get("slide_col")
        sample_col = eff_cfg.get("sample_col")
        if (
            slide_col
            and sample_col
            and slide_col in store.obs_df.columns
            and sample_col in store.obs_df.columns
        ):
            slide_mask = store.obs_df[slide_col].astype(str) == str(slide)
            samples_in_slide = (
                store.obs_df.loc[slide_mask, sample_col].astype(str).unique().tolist()
            )
            if samples_in_slide:

                def _fetch_sample_seg(s_name: str):
                    raw = _read_seg_bytes(f"segmentations_{s_name}.json", timeout=30)
                    return json.loads(raw) if raw is not None else None

                merged = {}
                with ThreadPoolExecutor(
                    max_workers=min(6, len(samples_in_slide))
                ) as pool:
                    for part in pool.map(_fetch_sample_seg, samples_in_slide):
                        if isinstance(part, dict):
                            merged.update(part)

                if merged:
                    payload = json.dumps(merged, separators=(",", ":")).encode("utf-8")
                    vitessce_seg_cache[cache_key] = payload
                    return Response(
                        content=payload,
                        media_type="application/json",
                        headers={"Cache-Control": "public, max-age=3600"},
                    )

    # 3. Fallback: fetch full segmentations.json and filter keys by active mask.
    full_bytes = _read_seg_bytes("segmentations.json", timeout=60)
    if full_bytes is None:
        raise HTTPException(
            status_code=404, detail="Segmentation JSON not found for dataset"
        )
    if (slide and slide != "All") or (sample and sample != "All"):
        mask = _get_filtered_cell_mask(store, eff_cfg, slide=slide, sample=sample)
        keep_ids = set(store.obs_df.index.astype(str).to_numpy()[mask])
        full_dict = json.loads(full_bytes)
        filtered_dict = {k: v for k, v in full_dict.items() if k in keep_ids}
        payload = json.dumps(filtered_dict, separators=(",", ":")).encode("utf-8")
    else:
        payload = full_bytes

    vitessce_seg_cache[cache_key] = payload
    return Response(
        content=payload,
        media_type="application/json",
        headers={"Cache-Control": "public, max-age=3600"},
    )


# =============================================================================
# Cohort & ROI Compare Endpoints (Phase 1 — Tier A Live Engine)
# =============================================================================


def _cohort_cache_key(
    kind: str, data_url: str, config_b64: str | None, payload_dict: dict
) -> str:
    raw = json.dumps(
        {
            "k": kind,
            "u": data_url.rstrip("/"),
            "c": config_b64 or "",
            "p": payload_dict,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


@app.post("/api/cohorts/count")
def post_cohort_count(
    req: CohortCountRequest,
    data_url: str,
    config_b64: str = None,
):
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    return compute_cohort_count(
        store,
        eff_cfg,
        req.cohort.model_dump(),
        restrict_filter=req.restrict_filter.model_dump()
        if req.restrict_filter
        else None,
    )


@app.post("/api/cohorts/mask")
def post_cohort_mask(
    req: CohortMaskRequest,
    data_url: str,
    config_b64: str = None,
):
    payload = req.model_dump()
    ck = _cohort_cache_key("mask", data_url, config_b64, payload)
    cached = cohort_compare_cache.get(ck)
    if cached is not None:
        return cached
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    res = compute_cohort_mask_indices(
        store,
        eff_cfg,
        payload["cohort"],
        include_cell_ids=bool(payload.get("include_cell_ids")),
    )
    cohort_compare_cache[ck] = res
    return res


@app.post("/api/cohorts/compare/de")
def post_cohort_compare_de(
    req: CohortCompareRequest,
    data_url: str,
    config_b64: str = None,
):
    payload = req.model_dump()
    ck = _cohort_cache_key("de", data_url, config_b64, payload)
    cached = cohort_compare_cache.get(ck)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    res = compute_compare_de(
        store,
        eff_cfg,
        cohort_a=payload["cohort_a"],
        cohort_b=payload["cohort_b"],
        compare_vs_rest=payload["compare_vs_rest"],
        rest_scope=payload["rest_scope"],
        restrict_filter=payload["restrict_filter"],
        test_level=payload.get("test_level", "auto"),
        overlap_mode=payload.get("overlap_mode", "exclude"),
        gene_scope=payload.get("gene_scope", "auto"),
        min_pct=float(payload.get("min_pct", 5.0)),
    )
    cohort_compare_cache[ck] = res
    return res


@app.post("/api/cohorts/compare/overview")
def post_cohort_compare_overview(
    req: CohortCompareRequest,
    data_url: str,
    config_b64: str = None,
):
    payload = req.model_dump()
    ck = _cohort_cache_key("overview", data_url, config_b64, payload)
    cached = cohort_compare_cache.get(ck)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    res = compute_compare_overview(
        store,
        eff_cfg,
        cohort_a=payload["cohort_a"],
        cohort_b=payload["cohort_b"],
        compare_vs_rest=payload["compare_vs_rest"],
        rest_scope=payload["rest_scope"],
        restrict_filter=payload["restrict_filter"],
        annotation_col=payload["annotation_col"],
        test_level=payload.get("test_level", "auto"),
        continuous_test=payload.get("continuous_test", "mannwhitney"),
        overlap_mode=payload.get("overlap_mode", "exclude"),
    )
    cohort_compare_cache[ck] = res
    return res


@app.post("/api/cohorts/compare/tf")
def post_cohort_compare_tf(
    req: CohortCompareRequest,
    data_url: str,
    config_b64: str = None,
):
    payload = req.model_dump()
    ck = _cohort_cache_key("tf", data_url, config_b64, payload)
    cached = cohort_compare_cache.get(ck)
    if cached is not None:
        return cached

    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    res = compute_compare_tf(
        store,
        eff_cfg,
        cohort_a=payload["cohort_a"],
        cohort_b=payload["cohort_b"],
        compare_vs_rest=payload["compare_vs_rest"],
        rest_scope=payload["rest_scope"],
        restrict_filter=payload["restrict_filter"],
        test_level=payload.get("test_level", "auto"),
        overlap_mode=payload.get("overlap_mode", "exclude"),
    )
    cohort_compare_cache[ck] = res
    return res


@app.post("/api/cohorts/export_geojson")
def post_cohort_export_geojson(
    req: CohortGeoJSONExportRequest,
    data_url: str,
    config_b64: str = None,
):
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    data = export_cohorts_to_geojson(
        store, eff_cfg, [c.model_dump() for c in req.cohorts]
    )
    return Response(
        content=data,
        media_type="application/geo+json",
        headers={
            "Content-Disposition": 'attachment; filename="spatial_viskit_rois.geojson"'
        },
    )


@app.post("/api/cohorts/export_muspan_csv")
def post_cohort_export_muspan_csv(
    req: CohortMuSpAnExportRequest,
    data_url: str,
    config_b64: str = None,
):
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    data = export_cohort_to_muspan_csv(
        store,
        eff_cfg,
        req.cohort.model_dump(),
        annotation_col=req.annotation_col,
    )
    safe_name = "".join(
        ch if (ch.isalnum() or ch in ("_", "-")) else "_"
        for ch in (req.cohort.name or "roi")
    )
    return Response(
        content=data,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}_selection.csv"'
        },
    )


@app.get("/api/tissue3d/slide")
def get_tissue3d_slide(
    request: Request,
    data_url: str,
    slide: str = "All",
    sample: str = "All",
    category: str = "",
    embedding: str = "obsm/X_umap",
    label_col: str = "",
    microenv: str = "All",
    config_b64: str = None,
):
    """Return packed 3D Tissue Explorer buffers (XYZ with Proseg Z, UMAP, sizes, types, samples)."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    cache_key = (
        data_url,
        slide,
        sample,
        category,
        embedding,
        label_col,
        microenv,
        config_b64 or "",
    )
    gz = tissue3d_slide_cache.get(cache_key)
    if gz is None:
        try:
            payload = build_tissue3d_slide(
                store=store,
                slide=slide,
                sample=sample,
                category=category,
                embedding=embedding,
                label_col=label_col,
                eff_cfg=eff_cfg,
                microenv=microenv,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            logging.exception("Error building /api/tissue3d/slide")
            raise HTTPException(status_code=500, detail=str(exc))
        gz = gzip.compress(json.dumps(payload).encode("utf-8"), compresslevel=5)
        tissue3d_slide_cache[cache_key] = gz
    return _json_gzip_response(gz, request)


@app.get("/api/tissue3d/feature")
def get_tissue3d_feature(
    request: Request,
    data_url: str,
    feature_name: str,
    feature_type: str = "gene",
    slide: str = "All",
    sample: str = "All",
    microenv: str = "All",
    config_b64: str = None,
):
    """Return uint8-quantized continuous feature overlay (gene, TF, or obs column) aligned with /api/tissue3d/slide."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    cache_key = (
        data_url,
        slide,
        sample,
        microenv,
        feature_type,
        feature_name,
        config_b64 or "",
    )
    gz = tissue3d_feature_cache.get(cache_key)
    if gz is None:
        try:
            payload = build_tissue3d_feature(
                store=store,
                slide=slide,
                sample=sample,
                feature_type=feature_type,
                feature_name=feature_name,
                eff_cfg=eff_cfg,
                microenv=microenv,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            logging.exception("Error building /api/tissue3d/feature")
            raise HTTPException(status_code=500, detail=str(exc))
        gz = gzip.compress(json.dumps(payload).encode("utf-8"), compresslevel=5)
        tissue3d_feature_cache[cache_key] = gz
    return _json_gzip_response(gz, request)


@app.get("/api/tissue3d/polygons")
def get_tissue3d_polygons(
    data_url: str,
    xmin: float,
    xmax: float,
    ymin: float,
    ymax: float,
    slide: str = "All",
    sample: str = "All",
    microenv: str = "All",
    max_cells: int = 3500,
    config_b64: str = None,
):
    """Return cell segmentation polygons ONLY for cells inside the zoomed-in viewport (LOD)."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    try:
        return build_tissue3d_polygons(
            store=store,
            slide=slide,
            sample=sample,
            xmin=xmin,
            xmax=xmax,
            ymin=ymin,
            ymax=ymax,
            max_cells=min(max(max_cells, 100), 6000),
            eff_cfg=eff_cfg,
            microenv=microenv,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logging.exception("Error loading /api/tissue3d/polygons")
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/tissue3d/polygon_mesh")
def get_tissue3d_polygon_mesh(
    request: Request,
    data_url: str,
    slide: str = "All",
    sample: str = "All",
    category: str = "",
    microenv: str = "All",
    force: bool = False,
    config_b64: str = None,
):
    """Return gzipped binary triangulated filled-polygon mesh + border edge indices for GPU rendering."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    cache_key = (data_url, slide, sample, category, microenv, force, config_b64 or "")
    gz = tissue3d_poly_mesh_cache.get(cache_key)
    if gz is None:
        try:
            payload = build_tissue3d_polygon_mesh(
                store=store,
                slide=slide,
                sample=sample,
                category=category,
                eff_cfg=eff_cfg,
                microenv=microenv,
                force=force,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            logging.exception("Error building /api/tissue3d/polygon_mesh")
            raise HTTPException(status_code=500, detail=str(exc))
        gz = gzip.compress(json.dumps(payload).encode("utf-8"), compresslevel=5)
        tissue3d_poly_mesh_cache[cache_key] = gz
    return _json_gzip_response(gz, request)


class LassoIdsRequest(BaseModel):
    viewer_indices: list[int]
    slide: str = "All"
    sample: str = "All"
    microenv: str = "All"


@app.post("/api/tissue3d/lasso_ids")
def post_tissue3d_lasso_ids(
    req: LassoIdsRequest,
    data_url: str,
    config_b64: str = None,
):
    """Resolve viewer indices selected by Freehand Lasso back to canonical obs cell IDs."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    cell_ids = resolve_lasso_cell_ids(
        store=store,
        slide=req.slide,
        sample=req.sample,
        viewer_indices=req.viewer_indices,
        eff_cfg=eff_cfg,
        microenv=req.microenv,
    )
    return {"count": len(cell_ids), "cellIds": cell_ids}


@app.get("/api/tissue3d/neighbors")
def get_tissue3d_neighbors(
    data_url: str,
    cell_idx: int,
    slide: str = "All",
    sample: str = "All",
    category: str = "",
    radius_um: float = 54.0,
    max_contact_um: float = 30.0,
    config_b64: str = None,
):
    """Return single-cell details, Delaunay direct neighbours, and radius neighbourhood."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    try:
        return query_cell_neighbors(
            store=store,
            data_url=data_url,
            slide=slide,
            sample=sample,
            category=category,
            cell_idx=cell_idx,
            radius_um=radius_um,
            max_contact_um=max_contact_um,
            eff_cfg=eff_cfg,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logging.exception("Error computing /api/tissue3d/neighbors")
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/signalling3d/catalog")
def get_signalling3d_catalog(
    request: Request,
    data_url: str,
    config_b64: str = None,
):
    """Return unified catalog of condition comparisons, sender->receiver pairs, LR interactions, and slides/samples."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    cache_key = (data_url, config_b64 or "")
    gz = signalling3d_catalog_cache.get(cache_key)
    if gz is None:
        try:
            payload = build_signalling3d_catalog(store=store, eff_cfg=eff_cfg)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            logging.exception("Error building /api/signalling3d/catalog")
            raise HTTPException(status_code=500, detail=str(exc))
        gz = gzip.compress(json.dumps(payload).encode("utf-8"), compresslevel=5)
        signalling3d_catalog_cache[cache_key] = gz
    return _json_gzip_response(gz, request)


@app.get("/api/signalling3d/pathway")
def get_signalling3d_pathway(
    request: Request,
    data_url: str,
    comparison: str,
    sender: str,
    receiver: str,
    lr: str = "",
    test_slide: str = "All",
    test_sample: str = "All",
    ref_slide: str = "All",
    ref_sample: str = "All",
    config_b64: str = None,
):
    """Return layered Sender->Ligand->Receptor->Cascade->TF graph with log2FC and per-slide/sample pure RNA."""
    store = _get_store(data_url)
    eff_cfg = _get_effective_config(store, config_b64)
    cache_key = (
        data_url,
        comparison,
        sender,
        receiver,
        lr,
        test_slide,
        test_sample,
        ref_slide,
        ref_sample,
        config_b64 or "",
    )
    gz = signalling3d_pathway_cache.get(cache_key)
    if gz is None:
        try:
            payload = build_signalling3d_pathway(
                store=store,
                eff_cfg=eff_cfg,
                comparison=comparison,
                sender=sender,
                receiver=receiver,
                lr=lr,
                test_slide=test_slide,
                test_sample=test_sample,
                ref_slide=ref_slide,
                ref_sample=ref_sample,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            logging.exception("Error building /api/signalling3d/pathway")
            raise HTTPException(status_code=500, detail=str(exc))
        gz = gzip.compress(json.dumps(payload).encode("utf-8"), compresslevel=5)
        signalling3d_pathway_cache[cache_key] = gz
    return _json_gzip_response(gz, request)
