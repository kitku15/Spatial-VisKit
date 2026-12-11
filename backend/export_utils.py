import io
import logging
from typing import Any, Iterator

import numpy as np
import pandas as pd
import scipy.sparse as sp
import zarr

logger = logging.getLogger(__name__)

SKIP_FILTER_COLS = {
    "cell_id",
    "cell_id_string",
    "cellsegmentationsetid",
    "assay_type",
    "width",
    "centroid_x",
    "centroid_y",
}


def get_export_schema(store, eff_cfg: dict) -> dict[str, Any]:
    """Return categorical & numeric /obs schema, spatial/UMAP availability, and scale."""
    df = store.obs_df
    if df is None:
        return {
            "total_cells": 0,
            "categorical_cols": {},
            "numeric_cols": {},
            "all_obs_cols": [],
            "available_embeddings": [],
            "has_spatial": False,
            "microns_per_unit": None,
        }

    categorical_cols: dict[str, list[str]] = {}
    numeric_cols: dict[str, dict[str, float]] = {}

    for col in sorted(df.columns):
        if col.lower() in SKIP_FILTER_COLS:
            continue
        series = df[col]
        if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(
            series
        ):
            nunique = int(series.nunique(dropna=True))
            # Low-cardinality integer columns like fov / spatial_microenvironment work great as categoricals too
            if col.lower() in {"fov", "spatial_microenvironment"} and nunique < 200:
                vals = sorted(series.dropna().astype(str).unique().tolist())
                categorical_cols[col] = vals
                continue
            arr = (
                pd.to_numeric(series, errors="coerce")
                .dropna()
                .to_numpy(dtype=np.float64)
            )
            if len(arr) > 0:
                numeric_cols[col] = {
                    "min": round(float(np.min(arr)), 3),
                    "max": round(float(np.max(arr)), 3),
                    "median": round(float(np.median(arr)), 3),
                }
        else:
            nunique = int(series.nunique(dropna=True))
            if 0 < nunique < 150:
                vals = sorted(
                    v
                    for v in series.fillna("Unknown").astype(str).unique().tolist()
                    if v and v not in ("nan", "None")
                )
                categorical_cols[col] = vals

    # Auto-derive physical microns_per_unit if Area and Area.um2 exist
    microns_per_unit = None
    if "Area" in df.columns and "Area.um2" in df.columns:
        a_px = pd.to_numeric(df["Area"], errors="coerce").to_numpy(dtype=np.float64)
        a_um = pd.to_numeric(df["Area.um2"], errors="coerce").to_numpy(dtype=np.float64)
        valid = (a_px > 0) & (a_um > 0) & np.isfinite(a_px) & np.isfinite(a_um)
        if np.any(valid):
            microns_per_unit = round(
                float(np.median(np.sqrt(a_um[valid] / a_px[valid]))), 5
            )

    all_obs_cols = sorted(list(categorical_cols.keys()) + list(numeric_cols.keys()))
    spatial_key = eff_cfg.get("spatial_key") or "global"
    has_spatial = store.get_obsm(spatial_key) is not None

    return {
        "total_cells": int(len(df)),
        "categorical_cols": categorical_cols,
        "numeric_cols": numeric_cols,
        "all_obs_cols": all_obs_cols,
        "available_embeddings": eff_cfg.get("available_embeddings") or [],
        "has_spatial": has_spatial,
        "microns_per_unit": microns_per_unit,
    }


def evaluate_export_mask(
    df: pd.DataFrame,
    filters: list,
    logic: str = "AND",
    lasso_cells: list[str] | None = None,
) -> np.ndarray:
    """Evaluate AND/OR categorical + numeric filter rules and optional lasso cell IDs."""
    n = len(df)
    if n == 0:
        return np.zeros(0, dtype=bool)

    rule_masks: list[np.ndarray] = []
    for f in filters or []:
        col = f.column
        if col not in df.columns:
            continue
        op = (f.op or "==").strip().lower()
        val = f.value

        if op in (">=", "<=", ">", "<", "between"):
            num_arr = pd.to_numeric(df[col], errors="coerce").to_numpy(dtype=np.float64)
            try:
                v_min = float(val) if val is not None and val != "" else None
            except (TypeError, ValueError):
                v_min = None
            if op == ">=" and v_min is not None:
                rule_masks.append(np.isfinite(num_arr) & (num_arr >= v_min))
            elif op == "<=" and v_min is not None:
                rule_masks.append(np.isfinite(num_arr) & (num_arr <= v_min))
            elif op == ">" and v_min is not None:
                rule_masks.append(np.isfinite(num_arr) & (num_arr > v_min))
            elif op == "<" and v_min is not None:
                rule_masks.append(np.isfinite(num_arr) & (num_arr < v_min))
            elif op == "between" and v_min is not None and f.value_max is not None:
                v_max = float(f.value_max)
                lo, hi = (v_min, v_max) if v_min <= v_max else (v_max, v_min)
                rule_masks.append(
                    np.isfinite(num_arr) & (num_arr >= lo) & (num_arr <= hi)
                )
        else:
            str_arr = df[col].fillna("Unknown").astype(str).to_numpy()
            if op == "!=":
                rule_masks.append(str_arr != str(val))
            elif op == "in":
                if isinstance(val, list):
                    targets = {str(x) for x in val}
                else:
                    targets = {
                        x.strip() for x in str(val or "").split(",") if x.strip()
                    }
                rule_masks.append(np.isin(str_arr, list(targets)))
            else:
                rule_masks.append(str_arr == str(val))

    if not rule_masks:
        combined = np.ones(n, dtype=bool)
    elif str(logic).upper() == "OR":
        combined = np.zeros(n, dtype=bool)
        for m in rule_masks:
            combined |= m
    else:
        combined = np.ones(n, dtype=bool)
        for m in rule_masks:
            combined &= m

    if lasso_cells:
        lasso_set = set(str(c) for c in lasso_cells)
        combined &= df.index.astype(str).isin(lasso_set)

    return combined


def compute_export_preview(store, eff_cfg: dict, req) -> dict[str, Any]:
    """Dry-run filter rules and return live matched counts + compact single-slide preview coords."""
    df = store.obs_df
    total = int(len(df)) if df is not None else 0
    if df is None or total == 0:
        return {
            "matched_cells": 0,
            "total_cells": 0,
            "pct_matched": 0.0,
            "available_slides": [],
            "active_slide": "",
            "bg_x": [],
            "bg_y": [],
            "fg_x": [],
            "fg_y": [],
        }

    mask = evaluate_export_mask(
        df, req.filters, logic=req.logic, lasso_cells=req.lasso_cells
    )
    matched = int(np.sum(mask))

    slide_col = eff_cfg.get("slide_col")
    available_slides: list[str] = []
    if slide_col and slide_col in df.columns:
        available_slides = sorted(
            s
            for s in df[slide_col].astype(str).unique().tolist()
            if s and s not in ("nan", "None")
        )

    active_slide = (
        req.slide
        if (req.slide and req.slide in available_slides)
        else (available_slides[0] if available_slides else "All")
    )

    spatial_key = eff_cfg.get("spatial_key") or "global"
    coords = store.get_obsm(spatial_key)
    bg_x: list[float] = []
    bg_y: list[float] = []
    fg_x: list[float] = []
    fg_y: list[float] = []

    if coords is not None and len(coords) == total:
        if active_slide != "All" and slide_col and slide_col in df.columns:
            slide_mask = df[slide_col].astype(str).to_numpy() == active_slide
        else:
            slide_mask = np.ones(total, dtype=bool)

        fg_idx = np.flatnonzero(slide_mask & mask)
        bg_idx = np.flatnonzero(slide_mask & (~mask))

        # Cap background dots to <=12k with deterministic stride for fast preview payloads
        if len(bg_idx) > 12000:
            step = max(1, len(bg_idx) // 12000)
            bg_idx = bg_idx[::step]

        fg_x = np.round(np.asarray(coords[fg_idx, 0], dtype=np.float64), 1).tolist()
        fg_y = np.round(np.asarray(coords[fg_idx, 1], dtype=np.float64), 1).tolist()
        bg_x = np.round(np.asarray(coords[bg_idx, 0], dtype=np.float64), 1).tolist()
        bg_y = np.round(np.asarray(coords[bg_idx, 1], dtype=np.float64), 1).tolist()

    return {
        "matched_cells": matched,
        "total_cells": total,
        "pct_matched": round((100.0 * matched) / total, 2) if total else 0.0,
        "available_slides": available_slides,
        "active_slide": active_slide,
        "bg_x": bg_x,
        "bg_y": bg_y,
        "fg_x": fg_x,
        "fg_y": fg_y,
    }


def _extract_gene_vectors_float32(
    store, row_indices: np.ndarray, genes: list[str]
) -> dict[str, np.ndarray]:
    """Read only requested gene columns for matched row_indices as float32 (RAM-safe)."""
    out: dict[str, np.ndarray] = {}
    if not genes or len(row_indices) == 0 or store.zarr_store is None:
        return out

    X_group = store.zarr_store["X"]
    n_total = len(store.obs_df)
    is_sparse_group = isinstance(X_group, zarr.Group) and "data" in X_group
    encoding = (
        str(X_group.attrs.get("encoding-type", "")).lower() if is_sparse_group else ""
    )

    # Pre-read CSC indptr once (~54 KB)
    indptr = X_group["indptr"][:] if (is_sparse_group and "csc" in encoding) else None
    indices_arr = (
        X_group["indices"] if (is_sparse_group and "csc" in encoding) else None
    )
    data_arr = X_group["data"] if (is_sparse_group and "csc" in encoding) else None

    csr_mat = None
    if is_sparse_group and "csc" not in encoding:
        csr_mat = sp.csr_matrix(
            (X_group["data"][:], X_group["indices"][:], X_group["indptr"][:]),
            shape=(n_total, len(store.var_df)),
        )

    for gene in genes:
        if gene not in store.var_df.index:
            continue
        loc = store.var_df.index.get_loc(gene)
        if isinstance(loc, slice):
            gene_idx = loc.start
        elif isinstance(loc, np.ndarray):
            gene_idx = int(np.where(loc)[0][0])
        else:
            gene_idx = int(loc)

        if indptr is not None:
            start, end = int(indptr[gene_idx]), int(indptr[gene_idx + 1])
            dense = np.zeros(n_total, dtype=np.float32)
            if start < end:
                dense[indices_arr[start:end]] = data_arr[start:end]
            out[f"Expr_{gene}"] = dense[row_indices]
        elif csr_mat is not None:
            out[f"Expr_{gene}"] = (
                csr_mat[row_indices, gene_idx].toarray().astype(np.float32).flatten()
            )
        else:
            out[f"Expr_{gene}"] = np.asarray(
                X_group[:, gene_idx][row_indices], dtype=np.float32
            )

    return out


def build_export_dataframe(store, eff_cfg: dict, req) -> pd.DataFrame:
    """Build the filtered cell-level or pseudobulk DataFrame for export."""
    df = store.obs_df
    mask = evaluate_export_mask(
        df, req.filters, logic=req.logic, lasso_cells=req.lasso_cells
    )
    row_indices = np.flatnonzero(mask)
    if len(row_indices) == 0:
        return pd.DataFrame()

    # Pseudobulk aggregated export (Group x Genes/Numeric metrics)
    if req.pseudobulk_col and req.pseudobulk_col in df.columns:
        groups = df[req.pseudobulk_col].iloc[row_indices].fillna("Unknown").astype(str)
        work = pd.DataFrame({"__group__": groups.to_numpy()})

        gene_cols = _extract_gene_vectors_float32(store, row_indices, req.genes or [])
        for col_name, vec in gene_cols.items():
            work[col_name] = vec

        # Also include any selected numeric obs columns
        for c in req.obs_columns or []:
            if (
                c in df.columns
                and c != req.pseudobulk_col
                and pd.api.types.is_numeric_dtype(df[c])
            ):
                work[c] = pd.to_numeric(
                    df[c].iloc[row_indices], errors="coerce"
                ).to_numpy(dtype=np.float32)

        counts = work.groupby("__group__").size().rename("n_cells")
        numeric_cols = [c for c in work.columns if c != "__group__"]
        if numeric_cols:
            agg_fn = "sum" if str(req.pseudobulk_agg).lower() == "sum" else "mean"
            agg_df = getattr(work.groupby("__group__")[numeric_cols], agg_fn)()
            out = pd.concat([counts, agg_df], axis=1)
        else:
            out = counts.to_frame()
        out.index.name = req.pseudobulk_col
        return out

    # Standard cell-level export
    valid_cols = [c for c in (req.obs_columns or []) if c in df.columns]
    out = df.iloc[row_indices][valid_cols].copy()
    out.index.name = "cell_id"

    if req.include_spatial:
        spatial_key = eff_cfg.get("spatial_key") or "global"
        coords = store.get_obsm(spatial_key)
        if coords is not None and len(coords) == len(df):
            out["spatial_x"] = np.round(coords[row_indices, 0].astype(np.float64), 2)
            out["spatial_y"] = np.round(coords[row_indices, 1].astype(np.float64), 2)

    if req.include_umap:
        emb_key = req.embedding or "X_umap"
        emb = store.get_obsm(emb_key)
        if emb is not None and len(emb) == len(df):
            out["UMAP_1"] = np.round(emb[row_indices, 0].astype(np.float64), 4)
            out["UMAP_2"] = np.round(emb[row_indices, 1].astype(np.float64), 4)

    gene_cols = _extract_gene_vectors_float32(store, row_indices, req.genes or [])
    for col_name, vec in gene_cols.items():
        out[col_name] = vec

    return out


def iter_chunked_delimited(
    df: pd.DataFrame, sep: str = ",", chunk_size: int = 5000
) -> Iterator[bytes]:
    """Stream a DataFrame in small row chunks to keep Render RAM flat."""
    n = len(df)
    for start in range(0, n, chunk_size):
        chunk = df.iloc[start : start + chunk_size]
        buf = io.StringIO()
        chunk.to_csv(buf, sep=sep, header=(start == 0), index=True)
        yield buf.getvalue().encode("utf-8")
