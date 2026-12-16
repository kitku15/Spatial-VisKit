"""Unified Cohort & ROI comparison engine for Spatial-VisKit.

Supports arbitrary cell cohorts defined by any combination of:
- Categorical / numeric /obs metadata filters (Slide, Sample, Cell Type, ROI Class, etc.)
- Explicit 2D polygons (from GeoJSON import or spatial/UMAP lasso)
- Explicit cell ID lists (from Vitessce "My Selections")
- Optional intersection filter ("Compare within Cell Type")

Statistical best practices implemented:
- Automatic multi-sample replicate awareness (test_level="auto"):
  * When both cohorts contain >= 3 distinct samples:
    - Composition: propeller-style arcsin(sqrt(p)) Welch's t-test across samples (Phipson et al. 2022)
    - Continuous (QC, Signatures, LR, Morphometrics, TF): per-sample mean comparison
      (Welch's t-test + Cohen's d or Mann-Whitney U + rank-biserial r) to avoid pseudoreplication
      (Squair et al. 2021).
  * When either cohort has < 3 samples (e.g., single-slide lasso ROIs):
    - Composition: exploratory cell-level 2x2 Fisher's exact test + global Pearson chi-square
    - Continuous skewed metrics (QC, Morphometrics, LR): Mann-Whitney U + rank-biserial r
      (or user-selected Welch's t-test + Cohen's d)
    - TF activity (signed ULM t-statistics): Welch's t-test + Cohen's d (aligned with DecoupleR)
- Independent-group guarantee: overlap_mode="exclude" (default) drops shared cells before testing.
- Accurate tissue area & cluster density: exact shoelace polygon area for explicit polygons;
  pruned-Delaunay alpha-shape area (trimming edges > 3x median neighbor distance) for cell clouds.
- Benjamini-Hochberg FDR applied consistently per feature family.
"""

from __future__ import annotations

import json
import logging
import math
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import numpy as np
import pandas as pd
import scipy.sparse as sp
import zarr
from scipy import optimize, special, stats
from scipy.spatial import ConvexHull, Delaunay

from store import as_str_series

logger = logging.getLogger(__name__)

COMPOSITION_LFC_PSEUDOCOUNT = 0.05  # percentage points
MIN_REPLICATE_SAMPLES = 3
ALPHA_SHAPE_EDGE_MULT = 3.0


def _safe_float(v: Any, digits: int = 4) -> float | None:
    try:
        f = float(v)
        if math.isfinite(f):
            return round(f, digits)
        return None
    except (TypeError, ValueError):
        return None


def _bh_fdr(pvals: np.ndarray) -> np.ndarray:
    """Benjamini-Hochberg FDR adjustment safe against NaN/empty arrays."""
    p = np.asarray(pvals, dtype=np.float64)
    out = np.ones_like(p, dtype=np.float64)
    valid = np.isfinite(p)
    if not np.any(valid):
        return out
    pv = np.clip(p[valid], 0.0, 1.0)
    try:
        out[valid] = stats.false_discovery_control(pv, method="bh")
    except Exception:
        n = len(pv)
        order = np.argsort(pv)
        ranked = pv[order] * n / np.arange(1, n + 1, dtype=np.float64)
        ranked = np.minimum.accumulate(ranked[::-1])[::-1]
        adj = np.empty(n, dtype=np.float64)
        adj[order] = np.clip(ranked, 0.0, 1.0)
        out[valid] = adj
    return out


def _cohens_d(
    mean_a: float, var_a: float, n_a: int, mean_b: float, var_b: float, n_b: int
) -> float:
    """Pooled-SD Cohen's d effect size (positive = higher in Cohort A)."""
    if n_a < 2 or n_b < 2:
        return 0.0
    pooled_var = ((n_a - 1) * max(0.0, var_a) + (n_b - 1) * max(0.0, var_b)) / max(
        1, (n_a + n_b - 2)
    )
    sd = math.sqrt(pooled_var)
    if sd <= 1e-12:
        return 0.0
    return (mean_a - mean_b) / sd


def _rank_biserial_from_u(u_stat: float, n_a: int, n_b: int) -> float:
    """Rank-biserial correlation r in [-1, 1] from Mann-Whitney U (positive = A > B)."""
    denom = float(n_a) * float(n_b)
    if denom <= 0:
        return 0.0
    return (2.0 * u_stat / denom) - 1.0


def _points_in_polygon(coords: np.ndarray, polygon: list[list[float]]) -> np.ndarray:
    """Fast vectorized ray-casting point-in-polygon with bounding-box prefilter."""
    n = len(coords)
    if n == 0 or not polygon or len(polygon) < 3:
        return np.zeros(n, dtype=bool)

    poly = np.asarray(polygon, dtype=np.float64)
    if poly.ndim != 2 or poly.shape[1] < 2:
        return np.zeros(n, dtype=bool)
    px = poly[:, 0]
    py = poly[:, 1]

    min_x, max_x = float(np.min(px)), float(np.max(px))
    min_y, max_y = float(np.min(py)), float(np.max(py))

    x = coords[:, 0]
    y = coords[:, 1]
    in_bbox = (x >= min_x) & (x <= max_x) & (y >= min_y) & (y <= max_y)
    cand_idx = np.flatnonzero(in_bbox)
    if len(cand_idx) == 0:
        return np.zeros(n, dtype=bool)

    cx = x[cand_idx]
    cy = y[cand_idx]
    inside = np.zeros(len(cand_idx), dtype=bool)

    m = len(px)
    j = m - 1
    for i in range(m):
        xi, yi = px[i], py[i]
        xj, yj = px[j], py[j]
        denom = (yj - yi) if (yj != yi) else 1e-12
        cond = ((yi > cy) != (yj > cy)) & (cx < (xj - xi) * (cy - yi) / denom + xi)
        inside ^= cond
        j = i

    mask = np.zeros(n, dtype=bool)
    mask[cand_idx] = inside
    return mask


def _shoelace_area(polygon: list[list[float]]) -> float:
    """Exact 2D polygon area via the shoelace formula."""
    if not polygon or len(polygon) < 3:
        return 0.0
    arr = np.asarray(polygon, dtype=np.float64)
    if arr.ndim != 2 or arr.shape[1] < 2:
        return 0.0
    x = arr[:, 0]
    y = arr[:, 1]
    return float(0.5 * abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))))


def _eval_single_filter(df: pd.DataFrame, rule: dict[str, Any]) -> np.ndarray:
    """Evaluate a single metadata filter rule {col, op, values/value}."""
    n = len(df)
    col = rule.get("col") or rule.get("column")
    if not col or col not in df.columns:
        return np.ones(n, dtype=bool)

    op = str(rule.get("op") or "in").strip().lower()
    values = rule.get("values")
    if values is None and "value" in rule:
        v = rule["value"]
        values = v if isinstance(v, list) else [v]

    series = df[col]
    if op in ("in", "==", "eq", "not_in", "!=", "neq"):
        val_set = {str(v) for v in (values or []) if v is not None and str(v) != ""}
        if not val_set:
            return np.ones(n, dtype=bool)
        if isinstance(series.dtype, pd.CategoricalDtype):
            cats = series.cat.categories.astype(str)
            matching_codes = np.flatnonzero(np.isin(cats, list(val_set)))
            if len(matching_codes) == 0:
                m = np.zeros(n, dtype=bool)
            else:
                m = np.isin(series.cat.codes.to_numpy(), matching_codes)
        else:
            m = as_str_series(series).isin(val_set).to_numpy(dtype=bool)
        return ~m if op in ("not_in", "!=", "neq") else m

    num = pd.to_numeric(series, errors="coerce").to_numpy(dtype=np.float64)
    try:
        threshold = float(values[0] if isinstance(values, list) else values)
    except (TypeError, ValueError, IndexError):
        return np.ones(n, dtype=bool)

    if op in (">", "gt"):
        return np.isfinite(num) & (num > threshold)
    if op in (">=", "gte"):
        return np.isfinite(num) & (num >= threshold)
    if op in ("<", "lt"):
        return np.isfinite(num) & (num < threshold)
    if op in ("<=", "lte"):
        return np.isfinite(num) & (num <= threshold)
    return np.ones(n, dtype=bool)


def resolve_cohort_mask(
    store,
    eff_cfg: dict[str, Any],
    spec: dict[str, Any] | None,
    restrict_filter: dict[str, Any] | None = None,
) -> np.ndarray:
    """Resolve a CohortSpec dict into a boolean mask over store.obs_df."""
    df = store.obs_df
    if df is None or len(df) == 0:
        return np.zeros(0, dtype=bool)

    n = len(df)
    if not spec:
        mask = np.ones(n, dtype=bool)
    else:
        filters = spec.get("filters") or []
        logic = str(spec.get("logic") or "AND").upper()
        polygons = spec.get("polygons") or []
        if spec.get("polygon") and not polygons:
            polygons = [spec["polygon"]]
        cell_ids = spec.get("cell_ids") or spec.get("cellIds") or []

        has_filters = len(filters) > 0
        has_polygons = len(polygons) > 0
        has_cell_ids = len(cell_ids) > 0

        if not (has_filters or has_polygons or has_cell_ids):
            mask = np.ones(n, dtype=bool)
        else:
            mask = np.ones(n, dtype=bool)

            if has_filters:
                sub_masks = [_eval_single_filter(df, r) for r in filters]
                if logic == "OR":
                    f_mask = np.zeros(n, dtype=bool)
                    for sm in sub_masks:
                        f_mask |= sm
                else:
                    f_mask = np.ones(n, dtype=bool)
                    for sm in sub_masks:
                        f_mask &= sm
                mask &= f_mask

            if has_polygons:
                obsm_key = (
                    spec.get("obsm_key") or eff_cfg.get("spatial_key") or "global"
                )
                coords = store.get_obsm(obsm_key)
                if coords is not None and len(coords) == n:
                    coords_2d = np.asarray(coords, dtype=np.float64)[:, :2]
                    p_mask = np.zeros(n, dtype=bool)
                    for poly in polygons:
                        p_mask |= _points_in_polygon(coords_2d, poly)
                    mask &= p_mask
                else:
                    mask &= False

            if has_cell_ids:
                id_set = {str(cid) for cid in cell_ids}
                c_mask = df.index.astype(str).isin(id_set)
                mask &= np.asarray(c_mask, dtype=bool)

    if restrict_filter and restrict_filter.get("col") and restrict_filter.get("values"):
        mask &= _eval_single_filter(df, restrict_filter)

    return mask


def resolve_cohort_pair(
    store,
    eff_cfg: dict[str, Any],
    cohort_a: dict[str, Any],
    cohort_b: dict[str, Any] | None = None,
    compare_vs_rest: bool = False,
    rest_scope: str = "dataset",
    restrict_filter: dict[str, Any] | None = None,
    overlap_mode: str = "exclude",
) -> tuple[np.ndarray, np.ndarray, int]:
    """Resolve Cohort A and Cohort B masks, handling overlap cleanly."""
    mask_a = resolve_cohort_mask(
        store, eff_cfg, cohort_a, restrict_filter=restrict_filter
    )
    df = store.obs_df

    if compare_vs_rest or cohort_b is None:
        base_universe = np.ones(len(df), dtype=bool)
        if rest_scope == "same_slide":
            slide_col = eff_cfg.get("slide_col")
            if slide_col and slide_col in df.columns and np.any(mask_a):
                slides_a = set(as_str_series(df.loc[mask_a, slide_col]).unique())
                base_universe &= as_str_series(df[slide_col]).isin(slides_a).to_numpy()
        elif rest_scope == "same_sample":
            sample_col = eff_cfg.get("sample_col")
            if sample_col and sample_col in df.columns and np.any(mask_a):
                samples_a = set(as_str_series(df.loc[mask_a, sample_col]).unique())
                base_universe &= (
                    as_str_series(df[sample_col]).isin(samples_a).to_numpy()
                )

        if (
            restrict_filter
            and restrict_filter.get("col")
            and restrict_filter.get("values")
        ):
            base_universe &= _eval_single_filter(df, restrict_filter)

        mask_b = base_universe & (~mask_a)
    else:
        mask_b = resolve_cohort_mask(
            store, eff_cfg, cohort_b, restrict_filter=restrict_filter
        )

    overlap_mask = mask_a & mask_b
    overlap = int(np.sum(overlap_mask))
    if overlap > 0 and str(overlap_mode).lower() != "include":
        mask_a = mask_a & (~overlap_mask)
        mask_b = mask_b & (~overlap_mask)
    return mask_a, mask_b, overlap


def _get_microns_per_unit(df: pd.DataFrame) -> float | None:
    if "Area" in df.columns and "Area.um2" in df.columns:
        a_px = pd.to_numeric(df["Area"], errors="coerce").to_numpy(dtype=np.float64)
        a_um = pd.to_numeric(df["Area.um2"], errors="coerce").to_numpy(dtype=np.float64)
        valid = (a_px > 0) & (a_um > 0) & np.isfinite(a_px) & np.isfinite(a_um)
        if np.any(valid):
            return float(np.median(np.sqrt(a_um[valid] / a_px[valid])))
    return None


def _alpha_shape_area_2d(
    pts: np.ndarray, edge_mult: float = ALPHA_SHAPE_EDGE_MULT
) -> float:
    """Compute tissue area of a 2D point cloud via pruned-Delaunay alpha shape.

    Trims triangles whose longest edge exceeds edge_mult * median edge length so
    hollow lumens, U-shaped folds, and gaps between biopsies are excluded.
    """
    n = len(pts)
    if n < 4:
        return 0.0
    # Cap Delaunay triangulation points for fast (<50ms) area estimation on huge slides
    if n > 25000:
        rng = np.random.default_rng(42)
        pts = pts[rng.choice(n, size=25000, replace=False)]
    try:
        tri = Delaunay(pts)
    except Exception:
        return 0.0
    simplices = tri.simplices
    p0 = pts[simplices[:, 0]]
    p1 = pts[simplices[:, 1]]
    p2 = pts[simplices[:, 2]]

    d01 = np.hypot(p1[:, 0] - p0[:, 0], p1[:, 1] - p0[:, 1])
    d12 = np.hypot(p2[:, 0] - p1[:, 0], p2[:, 1] - p1[:, 1])
    d20 = np.hypot(p0[:, 0] - p2[:, 0], p0[:, 1] - p2[:, 1])
    max_edge = np.maximum(np.maximum(d01, d12), d20)
    med_edge = float(np.median(np.concatenate([d01, d12, d20])))
    if not math.isfinite(med_edge) or med_edge <= 0:
        return 0.0

    keep = max_edge <= (edge_mult * med_edge)
    if not np.any(keep):
        return 0.0

    # Shoelace / cross-product area of kept triangles
    areas = 0.5 * np.abs(
        (p1[keep, 0] - p0[keep, 0]) * (p2[keep, 1] - p0[keep, 1])
        - (p2[keep, 0] - p0[keep, 0]) * (p1[keep, 1] - p0[keep, 1])
    )
    return float(np.sum(areas))


def _estimate_area(
    df: pd.DataFrame,
    coords: np.ndarray | None,
    mask: np.ndarray,
    sample_col: str | None,
    microns_per_unit: float | None,
    spec: dict[str, Any] | None = None,
) -> tuple[float | None, str, str]:
    """Estimate physical area (mm^2) or coordinate area + return method description."""
    unit = "mm²" if microns_per_unit else "units²"

    # 1. Exact shoelace polygon area when explicit polygons define the cohort
    polys = (spec or {}).get("polygons") or []
    if (spec or {}).get("polygon") and not polys:
        polys = [spec["polygon"]]
    if polys:
        raw_area = sum(_shoelace_area(p) for p in polys)
        if raw_area > 0:
            if microns_per_unit:
                return (
                    round(raw_area * (microns_per_unit**2) / 1e6, 4),
                    unit,
                    "exact_polygon",
                )
            return round(raw_area, 2), unit, "exact_polygon"

    # 2. Pruned-Delaunay alpha-shape per sample (handles concave shapes & lumens)
    if coords is None or int(np.sum(mask)) < 4:
        return None, unit, "none"

    idx = np.flatnonzero(mask)
    total_coord_area = 0.0

    if sample_col and sample_col in df.columns:
        samples = as_str_series(df[sample_col].iloc[idx]).to_numpy()
        for s in np.unique(samples):
            pts = coords[idx[samples == s], :2]
            if len(pts) >= 4:
                total_coord_area += _alpha_shape_area_2d(pts)
    else:
        total_coord_area = _alpha_shape_area_2d(coords[idx, :2])

    if total_coord_area <= 0:
        return None, unit, "none"

    if microns_per_unit:
        area_mm2 = total_coord_area * (microns_per_unit**2) / 1e6
        return round(area_mm2, 4), unit, "alpha_shape"
    return round(total_coord_area, 2), unit, "alpha_shape"


def _resolve_effective_test_level(
    requested: str, n_samples_a: int, n_samples_b: int
) -> tuple[str, str | None]:
    """Determine 'sample' vs 'cell' testing and return an optional fallback note."""
    req = str(requested or "auto").strip().lower()
    can_sample = (
        n_samples_a >= MIN_REPLICATE_SAMPLES and n_samples_b >= MIN_REPLICATE_SAMPLES
    )
    if req == "cell":
        return "cell", None
    if req == "sample":
        if can_sample:
            return "sample", None
        return (
            "cell",
            f"Sample-level testing requires >= {MIN_REPLICATE_SAMPLES} samples per cohort "
            f"(found {n_samples_a} vs {n_samples_b}); fell back to exploratory cell-level testing.",
        )
    # "auto"
    return ("sample" if can_sample else "cell"), None


def compute_cohort_count(
    store, eff_cfg: dict[str, Any], spec: dict[str, Any], restrict_filter=None
) -> dict[str, Any]:
    """Quick count & metadata summary for a single cohort."""
    df = store.obs_df
    n_total = len(df)
    mask = resolve_cohort_mask(store, eff_cfg, spec, restrict_filter=restrict_filter)
    n_cells = int(np.sum(mask))
    sample_col = eff_cfg.get("sample_col")
    slide_col = eff_cfg.get("slide_col")

    samples: list[dict[str, Any]] = []
    slides: list[dict[str, Any]] = []
    if n_cells > 0:
        if sample_col and sample_col in df.columns:
            vc = as_str_series(df.loc[mask, sample_col]).value_counts()
            samples = [{"name": str(k), "count": int(v)} for k, v in vc.items()]
        if slide_col and slide_col in df.columns:
            vc = as_str_series(df.loc[mask, slide_col]).value_counts()
            slides = [{"name": str(k), "count": int(v)} for k, v in vc.items()]

    return {
        "n_cells": n_cells,
        "total_cells": n_total,
        "pct_total": round(100.0 * n_cells / n_total, 2) if n_total else 0.0,
        "n_samples": len(samples),
        "samples": samples[:30],
        "slides": slides[:20],
    }


def compute_cohort_mask_indices(
    store,
    eff_cfg: dict[str, Any],
    spec: dict[str, Any],
    include_cell_ids: bool = False,
) -> dict[str, Any]:
    """Return exact integer row indices (and optional cell IDs) for Per-Tab Cohort Filtering."""
    df = store.obs_df
    n_total = len(df)
    mask = resolve_cohort_mask(store, eff_cfg, spec)
    indices = np.flatnonzero(mask)
    out: dict[str, Any] = {
        "name": str(spec.get("name") or "Cohort"),
        "n_cells": int(len(indices)),
        "total_cells": n_total,
        "pct_total": round(100.0 * len(indices) / n_total, 2) if n_total else 0.0,
        "indices": indices.tolist(),
    }
    if include_cell_ids:
        out["cell_ids"] = df.index.astype(str).to_numpy()[indices].tolist()
    return out


def _run_two_sample_continuous(
    va: np.ndarray, vb: np.ndarray, method: str
) -> tuple[float, float, float, str]:
    """Run Mann-Whitney U (+ rank-biserial r) or Welch's t-test (+ Cohen's d).

    Returns (test_stat, pval, effect_size, effect_label).
    """
    n_a, n_b = len(va), len(vb)
    if n_a < 2 or n_b < 2:
        return 0.0, 1.0, 0.0, "r" if method == "mannwhitney" else "d"

    if method == "mannwhitney":
        try:
            res = stats.mannwhitneyu(va, vb, alternative="two-sided")
            u_val = float(res.statistic) if np.isfinite(res.statistic) else 0.0
            p_val = float(res.pvalue) if np.isfinite(res.pvalue) else 1.0
            r_rb = _rank_biserial_from_u(u_val, n_a, n_b)
            return u_val, p_val, r_rb, "r"
        except Exception:
            return 0.0, 1.0, 0.0, "r"

    # Welch's t-test + Cohen's d
    mean_a, mean_b = float(np.mean(va)), float(np.mean(vb))
    var_a = float(np.var(va, ddof=1))
    var_b = float(np.var(vb, ddof=1))
    t_stat, pval = stats.ttest_ind(va, vb, equal_var=False)
    t_val = 0.0 if not np.isfinite(t_stat) else float(t_stat)
    p_val = 1.0 if not np.isfinite(pval) else float(pval)
    d_val = _cohens_d(mean_a, var_a, n_a, mean_b, var_b, n_b)
    return t_val, p_val, d_val, "d"


def _compare_numeric_columns(
    df: pd.DataFrame,
    cols: list[str],
    mask_a: np.ndarray,
    mask_b: np.ndarray,
    continuous_test: str = "mannwhitney",
    test_level: str = "cell",
    sample_series: pd.Series | None = None,
    include_hist: bool = False,
) -> list[dict[str, Any]]:
    """Compare numeric columns between Cohort A and B with effect size & BH FDR."""
    rows: list[dict[str, Any]] = []
    pvals: list[float] = []
    method = "welch" if str(continuous_test).lower() == "welch" else "mannwhitney"

    use_sample_level = test_level == "sample" and sample_series is not None
    samples_a = sample_series[mask_a].to_numpy() if use_sample_level else None
    samples_b = sample_series[mask_b].to_numpy() if use_sample_level else None

    for col in cols:
        if col not in df.columns:
            continue
        arr = pd.to_numeric(df[col], errors="coerce").to_numpy(dtype=np.float64)
        va_raw = arr[mask_a]
        vb_raw = arr[mask_b]
        fin_a = np.isfinite(va_raw)
        fin_b = np.isfinite(vb_raw)
        va = va_raw[fin_a]
        vb = vb_raw[fin_b]
        if len(va) < 2 or len(vb) < 2:
            continue

        mean_a = float(np.mean(va))
        mean_b = float(np.mean(vb))
        med_a = float(np.median(va))
        med_b = float(np.median(vb))
        iqr_a = float(np.percentile(va, 75) - np.percentile(va, 25))
        iqr_b = float(np.percentile(vb, 75) - np.percentile(vb, 25))

        if use_sample_level:
            s_means_a = (
                pd.Series(va)
                .groupby(samples_a[fin_a])
                .mean()
                .dropna()
                .to_numpy(dtype=np.float64)
            )
            s_means_b = (
                pd.Series(vb)
                .groupby(samples_b[fin_b])
                .mean()
                .dropna()
                .to_numpy(dtype=np.float64)
            )
            if len(s_means_a) >= 2 and len(s_means_b) >= 2:
                stat_val, p_val, eff_val, eff_label = _run_two_sample_continuous(
                    s_means_a, s_means_b, method
                )
            else:
                stat_val, p_val, eff_val, eff_label = _run_two_sample_continuous(
                    va, vb, method
                )
        else:
            stat_val, p_val, eff_val, eff_label = _run_two_sample_continuous(
                va, vb, method
            )

        pvals.append(p_val)
        entry: dict[str, Any] = {
            "metric": col,
            "mean_a": _safe_float(mean_a, 4),
            "mean_b": _safe_float(mean_b, 4),
            "diff": _safe_float(mean_a - mean_b, 4),
            "median_a": _safe_float(med_a, 4),
            "median_b": _safe_float(med_b, 4),
            "iqr_a": _safe_float(iqr_a, 4),
            "iqr_b": _safe_float(iqr_b, 4),
            "stat": _safe_float(stat_val, 3),
            "effect_size": _safe_float(eff_val, 3),
            "effect_label": eff_label,
            "pval": p_val,
        }

        if include_hist:
            lo = float(min(np.percentile(va, 1), np.percentile(vb, 1)))
            hi = float(max(np.percentile(va, 99), np.percentile(vb, 99)))
            if hi <= lo:
                hi = lo + 1.0
            edges = np.linspace(lo, hi, 26)
            ha, _ = np.histogram(va, bins=edges)
            hb, _ = np.histogram(vb, bins=edges)
            entry["hist"] = {
                "centers": np.round(0.5 * (edges[:-1] + edges[1:]), 3).tolist(),
                "pct_a": np.round(100.0 * ha / max(1, len(va)), 3).tolist(),
                "pct_b": np.round(100.0 * hb / max(1, len(vb)), 3).tolist(),
            }

        rows.append(entry)

    if rows:
        adj = _bh_fdr(np.array(pvals, dtype=np.float64))
        for r, q in zip(rows, adj):
            r["padj"] = float(q)
    return rows


def compute_compare_overview(
    store,
    eff_cfg: dict[str, Any],
    cohort_a: dict[str, Any],
    cohort_b: dict[str, Any] | None,
    compare_vs_rest: bool,
    rest_scope: str,
    restrict_filter: dict[str, Any] | None,
    annotation_col: str | None,
    test_level: str = "auto",
    continuous_test: str = "mannwhitney",
    overlap_mode: str = "exclude",
) -> dict[str, Any]:
    """Tier A instant comparison: summary, composition, QC, signatures, spatial LR/CCC."""
    df = store.obs_df
    n_total = len(df)
    mask_a, mask_b, overlap = resolve_cohort_pair(
        store,
        eff_cfg,
        cohort_a=cohort_a,
        cohort_b=cohort_b,
        compare_vs_rest=compare_vs_rest,
        rest_scope=rest_scope,
        restrict_filter=restrict_filter,
        overlap_mode=overlap_mode,
    )

    n_a = int(np.sum(mask_a))
    n_b = int(np.sum(mask_b))
    sample_col = eff_cfg.get("sample_col")
    sample_series = (
        as_str_series(df[sample_col])
        if sample_col and sample_col in df.columns
        else None
    )
    spatial_key = eff_cfg.get("spatial_key") or "global"
    coords = store.get_obsm(spatial_key)
    coords_2d = (
        np.asarray(coords, dtype=np.float64)[:, :2]
        if coords is not None and len(coords) == n_total
        else None
    )
    mpu = _get_microns_per_unit(df)

    def _cohort_summary(
        mask: np.ndarray, n_c: int, label: str, spec: dict[str, Any] | None
    ) -> dict[str, Any]:
        samples_list: list[str] = []
        if n_c > 0 and sample_series is not None:
            samples_list = sorted(sample_series[mask].unique().tolist())
        area, area_unit, area_method = _estimate_area(
            df, coords_2d, mask, sample_col, mpu, spec=spec
        )
        density = round(n_c / area, 2) if (area and area > 0) else None
        return {
            "name": label,
            "n_cells": n_c,
            "pct_total": round(100.0 * n_c / n_total, 2) if n_total else 0.0,
            "n_samples": len(samples_list),
            "samples": samples_list,
            "area": area,
            "area_unit": area_unit,
            "area_method": area_method,
            "density": density,
        }

    summary_a = _cohort_summary(
        mask_a, n_a, cohort_a.get("name") or "Cohort A", cohort_a
    )
    summary_b = _cohort_summary(
        mask_b,
        n_b,
        (
            "Rest"
            if (compare_vs_rest or not cohort_b)
            else (cohort_b.get("name") or "Cohort B")
        ),
        None if (compare_vs_rest or not cohort_b) else cohort_b,
    )

    eff_level, level_note = _resolve_effective_test_level(
        test_level, summary_a["n_samples"], summary_b["n_samples"]
    )
    cont_method = "welch" if str(continuous_test).lower() == "welch" else "mannwhitney"
    overlap_clean = "include" if str(overlap_mode).lower() == "include" else "exclude"

    # --- 1. Cluster Composition (propeller arcsin-sqrt sample test OR Fisher cell test) ---
    ann_col = annotation_col
    if not ann_col or ann_col not in df.columns:
        primary = eff_cfg.get("primary_annotation")
        if primary and primary in df.columns:
            ann_col = primary
        else:
            for c in df.columns:
                if (
                    not pd.api.types.is_numeric_dtype(df[c])
                    and 1 < df[c].nunique() < 100
                ):
                    ann_col = c
                    break

    composition_rows: list[dict[str, Any]] = []
    chi2_stat: float | None = None
    chi2_pval: float | None = None
    comp_test_used = (
        "propeller_arcsin_sqrt_welch" if eff_level == "sample" else "fisher_exact"
    )

    if ann_col and ann_col in df.columns and n_a > 0 and n_b > 0:
        s_all = as_str_series(df[ann_col])
        vc_a = s_all[mask_a].value_counts()
        vc_b = s_all[mask_b].value_counts()
        all_cats = sorted(set(vc_a.index.tolist()) | set(vc_b.index.tolist()))

        # Per-sample proportions matrix when running sample-level replicate mode
        sample_props_a: pd.DataFrame | None = None
        sample_props_b: pd.DataFrame | None = None
        if eff_level == "sample" and sample_series is not None:
            ct_a = pd.crosstab(sample_series[mask_a], s_all[mask_a]).reindex(
                columns=all_cats, fill_value=0
            )
            ct_b = pd.crosstab(sample_series[mask_b], s_all[mask_b]).reindex(
                columns=all_cats, fill_value=0
            )
            sample_props_a = ct_a.div(ct_a.sum(axis=1).clip(lower=1), axis=0)
            sample_props_b = ct_b.div(ct_b.sum(axis=1).clip(lower=1), axis=0)

        pvals_comp: list[float] = []
        table_rows: list[list[int]] = []
        area_a = summary_a["area"]
        area_b = summary_b["area"]

        for cat in all_cats:
            ca = int(vc_a.get(cat, 0))
            cb = int(vc_b.get(cat, 0))
            pa = 100.0 * ca / n_a
            pb = 100.0 * cb / n_b
            lfc = math.log2(
                (pa + COMPOSITION_LFC_PSEUDOCOUNT) / (pb + COMPOSITION_LFC_PSEUDOCOUNT)
            )
            dens_a = round(ca / area_a, 2) if (area_a and area_a > 0) else None
            dens_b = round(cb / area_b, 2) if (area_b and area_b > 0) else None

            odds_f: float | None = None
            sd_a: float | None = None
            sd_b: float | None = None
            mean_sample_a: float | None = None
            mean_sample_b: float | None = None

            if (
                eff_level == "sample"
                and sample_props_a is not None
                and sample_props_b is not None
            ):
                p_sa = sample_props_a[cat].to_numpy(dtype=np.float64)
                p_sb = sample_props_b[cat].to_numpy(dtype=np.float64)
                mean_sample_a = round(float(np.mean(p_sa) * 100.0), 2)
                mean_sample_b = round(float(np.mean(p_sb) * 100.0), 2)
                sd_a = round(float(np.std(p_sa, ddof=1) * 100.0), 2)
                sd_b = round(float(np.std(p_sb, ddof=1) * 100.0), 2)
                # propeller arcsin-sqrt variance-stabilizing transform (Phipson et al. 2022)
                t_a = np.arcsin(np.sqrt(np.clip(p_sa, 0.0, 1.0)))
                t_b = np.arcsin(np.sqrt(np.clip(p_sb, 0.0, 1.0)))
                t_stat, pv = stats.ttest_ind(t_a, t_b, equal_var=False)
                pv_f = float(pv) if np.isfinite(pv) else 1.0
                odds_f = _safe_float(t_stat, 2)
            else:
                table_2x2 = [[ca, max(0, n_a - ca)], [cb, max(0, n_b - cb)]]
                try:
                    odds, pv = stats.fisher_exact(table_2x2)
                    odds_f = _safe_float(odds, 3) if np.isfinite(odds) else None
                    pv_f = float(pv) if np.isfinite(pv) else 1.0
                except Exception:
                    odds_f, pv_f = None, 1.0

            pvals_comp.append(pv_f)
            if ca + cb > 0:
                table_rows.append([ca, cb])

            composition_rows.append(
                {
                    "cluster": cat,
                    "count_a": ca,
                    "pct_a": round(pa, 2),
                    "count_b": cb,
                    "pct_b": round(pb, 2),
                    "sample_mean_a": mean_sample_a,
                    "sample_sd_a": sd_a,
                    "sample_mean_b": mean_sample_b,
                    "sample_sd_b": sd_b,
                    "density_a": dens_a,
                    "density_b": dens_b,
                    "diff_pct": round(pa - pb, 2),
                    "log2_fc": round(lfc, 3),
                    "stat_or_odds": odds_f,
                    "pval": pv_f,
                }
            )

        adj_comp = _bh_fdr(np.array(pvals_comp, dtype=np.float64))
        for r, q in zip(composition_rows, adj_comp):
            r["padj"] = float(q)

        composition_rows.sort(key=lambda r: abs(r["diff_pct"]), reverse=True)

        if len(table_rows) >= 2:
            try:
                c2, cp, _, _ = stats.chi2_contingency(np.asarray(table_rows))
                chi2_stat = _safe_float(c2, 2)
                chi2_pval = float(cp) if np.isfinite(cp) else None
            except Exception:
                pass

    # --- 2. QC Metrics ---
    qc_candidates = [
        "total_counts",
        "n_genes_by_counts",
        "pct_counts_control",
        "Area.um2",
        "Area",
        "cell_area",
        "Mean.DAPI",
        "nucleus_area",
    ]
    qc_cols = [c for c in qc_candidates if c in df.columns]
    if "Area.um2" in qc_cols and "Area" in qc_cols:
        qc_cols.remove("Area")
    qc_rows = (
        _compare_numeric_columns(
            df,
            qc_cols,
            mask_a,
            mask_b,
            continuous_test=cont_method,
            test_level=eff_level,
            sample_series=sample_series,
            include_hist=True,
        )
        if n_a >= 2 and n_b >= 2
        else []
    )

    # --- 3. Pre-scored Signatures (Sig_*) ---
    sig_cols = [c for c in df.columns if c.startswith("Sig_")]
    sig_rows = (
        _compare_numeric_columns(
            df,
            sig_cols,
            mask_a,
            mask_b,
            continuous_test=cont_method,
            test_level=eff_level,
            sample_series=sample_series,
            include_hist=False,
        )
        if sig_cols and n_a >= 2 and n_b >= 2
        else []
    )
    for r in sig_rows:
        r["label"] = r["metric"][4:]
    sig_rows.sort(key=lambda r: abs(r.get("effect_size") or 0.0), reverse=True)

    # --- 4. Spatial LIANA LR_* & CCC_* ---
    lr_cols = [c for c in df.columns if c.startswith("LR_")]
    ccc_cols = [c for c in df.columns if c.startswith("CCC_")]
    lr_rows = (
        _compare_numeric_columns(
            df,
            lr_cols,
            mask_a,
            mask_b,
            continuous_test=cont_method,
            test_level=eff_level,
            sample_series=sample_series,
            include_hist=False,
        )
        if lr_cols and n_a >= 2 and n_b >= 2
        else []
    )
    for r in lr_rows:
        r["label"] = r["metric"][3:].replace("^", " -> ")
    lr_rows.sort(key=lambda r: abs(r.get("effect_size") or 0.0), reverse=True)

    ccc_rows = (
        _compare_numeric_columns(
            df,
            ccc_cols,
            mask_a,
            mask_b,
            continuous_test=cont_method,
            test_level=eff_level,
            sample_series=sample_series,
            include_hist=False,
        )
        if ccc_cols and n_a >= 2 and n_b >= 2
        else []
    )
    for r in ccc_rows:
        r["label"] = r["metric"][4:]
    ccc_rows.sort(key=lambda r: abs(r.get("effect_size") or 0.0), reverse=True)

    # --- 5. Optional Local Morphometrics ---
    morph_rows: list[dict[str, Any]] = []
    if store.local_dir is not None and n_a >= 2 and n_b >= 2:
        stats_dir = store.local_dir / "aux_data" / "spatial_stats"
        if stats_dir.is_dir():
            involved_samples = set(summary_a["samples"]) | set(summary_b["samples"])
            morph_dfs = []
            for s in involved_samples:
                mp = stats_dir / s / "morphometrics.csv"
                if mp.is_file():
                    try:
                        sub_m = pd.read_csv(mp)
                        sub_m["__sample__"] = s
                        morph_dfs.append(sub_m)
                    except Exception:
                        pass
            if morph_dfs:
                mdf = pd.concat(morph_dfs, ignore_index=True)
                id_col = "Cell_ID" if "Cell_ID" in mdf.columns else mdf.columns[0]
                mdf[id_col] = mdf[id_col].astype(str)
                ids_a = set(df.index.astype(str)[mask_a])
                ids_b = set(df.index.astype(str)[mask_b])
                ma = mdf[id_col].isin(ids_a).to_numpy()
                mb = mdf[id_col].isin(ids_b).to_numpy()
                m_cols = [
                    c
                    for c in mdf.columns
                    if c not in (id_col, "Cluster", "__sample__")
                    and pd.api.types.is_numeric_dtype(mdf[c])
                ]
                if np.sum(ma) >= 2 and np.sum(mb) >= 2 and m_cols:
                    morph_rows = _compare_numeric_columns(
                        mdf,
                        m_cols,
                        ma,
                        mb,
                        continuous_test=cont_method,
                        test_level=eff_level,
                        sample_series=mdf["__sample__"],
                        include_hist=False,
                    )

    # Check TF availability
    has_tf = False
    tf_source_hint = None
    if store.ensure_tf_store():
        has_tf = True
        tf_source_hint = "tf_zarr"
    elif store.var_df is not None and any(
        str(v).startswith("TF_") for v in store.var_df.index
    ):
        has_tf = True
        tf_source_hint = "main_zarr_TF_prefix"

    # Detect if user is comparing categories of the exact same column as annotation_col
    filter_cols_used = {
        f.get("col")
        for f in (cohort_a.get("filters") or [])
        + ((cohort_b or {}).get("filters") or [])
        if f.get("col")
    }
    same_col_as_filter = bool(ann_col and ann_col in filter_cols_used)

    # Build transparent, publication-ready Methods & Parameters metadata
    comp_desc = (
        f"Sample-level arcsin-sqrt transformed Welch's t-test (propeller method, Phipson et al. 2022) across "
        f"n={summary_a['n_samples']} vs n={summary_b['n_samples']} samples"
        if eff_level == "sample"
        else "Exploratory cell-level two-sided 2x2 Fisher's exact test per cluster + global Pearson chi-square "
        "(cells within a tissue section are spatially autocorrelated; interpret effect sizes alongside p-values)"
    )
    cont_desc = (
        f"{'Sample-level (per-sample mean)' if eff_level == 'sample' else 'Cell-level'} "
        + (
            "two-sided Mann-Whitney U (Wilcoxon rank-sum) with rank-biserial correlation (r)"
            if cont_method == "mannwhitney"
            else "two-sided Welch's t-test (unequal variance) with pooled Cohen's d"
        )
    )
    tf_desc = (
        f"{'Sample-level (per-sample mean)' if eff_level == 'sample' else 'Cell-level'} "
        "two-sided Welch's t-test with pooled Cohen's d on DecoupleR ULM activity scores"
    )
    area_desc = (
        f"Exact shoelace polygon area (polygons) / Pruned-Delaunay alpha-shape (edge <= {ALPHA_SHAPE_EDGE_MULT:.0f}x median neighbor distance)"
        + (f", scaled at {mpu:.4f} um/unit" if mpu else ", in native coordinate units")
    )
    overlap_desc = (
        f"{overlap:,} overlapping cells excluded from both groups prior to testing"
        if overlap_clean == "exclude"
        else f"{overlap:,} overlapping cells retained in both groups (violates independence)"
    )

    methods_text = (
        f"Cohort comparison performed in Spatial-VisKit: '{summary_a['name']}' "
        f"(n={n_a:,} cells across {summary_a['n_samples']} samples) vs '{summary_b['name']}' "
        f"(n={n_b:,} cells across {summary_b['n_samples']} samples). "
        f"Overlap handling: {overlap_desc}. "
        f"Cell-type composition ({ann_col}): {comp_desc}; log2FC pseudocount = {COMPOSITION_LFC_PSEUDOCOUNT}%. "
        f"QC/Signatures/Spatial LR/Morphometrics: {cont_desc}. "
        f"TF activity ({tf_source_hint or 'N/A'}): {tf_desc}. "
        f"Multiple-testing correction: Benjamini-Hochberg FDR applied independently per feature family. "
        f"Tissue area & density: {area_desc}."
    )

    return {
        "summary": {
            "cohort_a": summary_a,
            "cohort_b": summary_b,
            "overlap_cells": overlap,
            "overlap_mode": overlap_clean,
            "total_cells": n_total,
            "can_sample_level": summary_a["n_samples"] >= MIN_REPLICATE_SAMPLES
            and summary_b["n_samples"] >= MIN_REPLICATE_SAMPLES,
            "effective_test_level": eff_level,
            "requested_test_level": test_level,
            "level_note": level_note,
            "continuous_test": cont_method,
            "same_col_as_filter": same_col_as_filter,
        },
        "annotation_col": ann_col,
        "composition": {
            "test_used": comp_test_used,
            "rows": composition_rows,
            "chi2": chi2_stat,
            "chi2_pval": chi2_pval,
        },
        "qc": qc_rows,
        "signatures": sig_rows,
        "spatial_lr": lr_rows[:40],
        "spatial_ccc": ccc_rows,
        "morphometrics": morph_rows,
        "capabilities": {
            "has_tf": has_tf,
            "tf_source": tf_source_hint,
            "has_signatures": len(sig_rows) > 0,
            "has_spatial_lr": len(lr_rows) > 0 or len(ccc_rows) > 0,
            "has_morphometrics": len(morph_rows) > 0,
        },
        "methods": {
            "effective_test_level": eff_level,
            "min_replicate_samples": MIN_REPLICATE_SAMPLES,
            "composition_test": comp_desc,
            "continuous_test": cont_desc,
            "tf_test": tf_desc,
            "fdr_method": "Benjamini-Hochberg (BH) FDR per feature family",
            "lfc_pseudocount_pct": COMPOSITION_LFC_PSEUDOCOUNT,
            "area_method": area_desc,
            "microns_per_unit": round(mpu, 5) if mpu else None,
            "overlap_handling": overlap_desc,
            "histogram_bins": "25 bins, 1st-99th percentile range, normalized to % of cohort",
            "summary_text": methods_text,
        },
    }


def _zarr_slice_with_retry(arr, slc, max_retries: int = 3):
    """Read a Zarr slice with exponential backoff on transient HTTP 429/5xx."""
    delay = 0.6
    for attempt in range(max_retries + 1):
        try:
            return arr[slc]
        except Exception as e:
            msg = str(e)
            is_transient = "429" in msg or "Too Many Requests" in msg or "503" in msg
            if is_transient and attempt < max_retries:
                time.sleep(delay)
                delay *= 2.0
                continue
            raise


def _read_zarr_columns_stats(
    X_group,
    n_total: int,
    col_indices: np.ndarray,
    col_names: list[str],
    mask_a: np.ndarray,
    mask_b: np.ndarray,
    is_remote: bool = False,
    sample_codes: np.ndarray | None = None,
    n_unique_samples: int = 0,
    test_level: str = "cell",
) -> list[dict[str, Any]]:
    """Compute Welch's t-test + Cohen's d across selected Zarr /X columns.

    Supports both cell-level and sample-level (per-sample mean) replicate testing
    while streaming row-chunks or CSC batches to keep RAM <50 MB at 1M+ cells.
    """
    n_a = int(np.sum(mask_a))
    n_b = int(np.sum(mask_b))
    if n_a < 2 or n_b < 2 or len(col_indices) == 0:
        return []

    use_sample_level = (
        test_level == "sample" and sample_codes is not None and n_unique_samples >= 2
    )
    a_sample_ids = (
        np.unique(sample_codes[mask_a])
        if use_sample_level
        else np.empty(0, dtype=np.int32)
    )
    b_sample_ids = (
        np.unique(sample_codes[mask_b])
        if use_sample_level
        else np.empty(0, dtype=np.int32)
    )
    if use_sample_level and (len(a_sample_ids) < 2 or len(b_sample_ids) < 2):
        use_sample_level = False

    is_sparse = isinstance(X_group, zarr.Group) and "data" in X_group
    encoding = str(X_group.attrs.get("encoding-type", "")).lower() if is_sparse else ""

    rows: list[dict[str, Any]] = []
    pvals: list[float] = []

    def _finalize_from_cell_stats(
        name: str,
        mean_a: float,
        var_a: float,
        na_j: int,
        mean_b: float,
        var_b: float,
        nb_j: int,
    ):
        se = math.sqrt(var_a / na_j + var_b / nb_j)
        if se <= 1e-12:
            tv, pv = 0.0, 1.0
        else:
            tv = (mean_a - mean_b) / se
            num_df = (var_a / na_j + var_b / nb_j) ** 2
            den_df = ((var_a / na_j) ** 2) / (na_j - 1) + ((var_b / nb_j) ** 2) / (
                nb_j - 1
            )
            df_w = max(1.0, num_df / max(den_df, 1e-12))
            pv = float(2.0 * stats.t.sf(abs(tv), df_w))
        d_val = _cohens_d(mean_a, var_a, na_j, mean_b, var_b, nb_j)
        return pv, {
            "tf": name,
            "mean_a": _safe_float(mean_a, 4),
            "mean_b": _safe_float(mean_b, 4),
            "diff": _safe_float(mean_a - mean_b, 4),
            "effect_size": _safe_float(d_val, 3),
            "effect_label": "d",
            "t_stat": _safe_float(tv, 3),
            "pval": pv,
        }

    def _finalize_from_sample_means(
        name: str,
        cell_mean_a: float,
        cell_mean_b: float,
        s_vals_a: np.ndarray,
        s_vals_b: np.ndarray,
    ):
        sa = s_vals_a[np.isfinite(s_vals_a)]
        sb = s_vals_b[np.isfinite(s_vals_b)]
        if len(sa) < 2 or len(sb) < 2:
            return 1.0, {
                "tf": name,
                "mean_a": _safe_float(cell_mean_a, 4),
                "mean_b": _safe_float(cell_mean_b, 4),
                "diff": _safe_float(cell_mean_a - cell_mean_b, 4),
                "effect_size": 0.0,
                "effect_label": "d",
                "t_stat": 0.0,
                "pval": 1.0,
            }
        tv, pv, d_val, _ = _run_two_sample_continuous(sa, sb, "welch")
        return pv, {
            "tf": name,
            "mean_a": _safe_float(float(np.mean(sa)), 4),
            "mean_b": _safe_float(float(np.mean(sb)), 4),
            "diff": _safe_float(float(np.mean(sa) - np.mean(sb)), 4),
            "effect_size": _safe_float(d_val, 3),
            "effect_label": "d",
            "t_stat": _safe_float(tv, 3),
            "pval": pv,
        }

    if is_sparse and "csc" in encoding:
        indptr = X_group["indptr"][:]
        indices_arr = X_group["indices"]
        data_arr = X_group["data"]
        a_lookup = mask_a
        b_lookup = mask_b

        sample_counts_a = (
            np.bincount(sample_codes[mask_a], minlength=n_unique_samples)
            if use_sample_level
            else None
        )
        sample_counts_b = (
            np.bincount(sample_codes[mask_b], minlength=n_unique_samples)
            if use_sample_level
            else None
        )

        order = np.argsort(col_indices)
        sorted_cols = [int(col_indices[i]) for i in order]
        sorted_names = [col_names[i] for i in order]

        batches: list[list[tuple[int, str, int, int]]] = []
        curr_batch: list[tuple[int, str, int, int]] = []
        curr_nnz = 0
        for col_idx, name in zip(sorted_cols, sorted_names):
            start, end = int(indptr[col_idx]), int(indptr[col_idx + 1])
            if start >= end:
                continue
            nnz = end - start
            if curr_batch and (
                start != curr_batch[-1][3] or curr_nnz + nnz > 2_500_000
            ):
                batches.append(curr_batch)
                curr_batch = []
                curr_nnz = 0
            curr_batch.append((col_idx, name, start, end))
            curr_nnz += nnz
        if curr_batch:
            batches.append(curr_batch)

        def _read_csc_batch(batch: list[tuple[int, str, int, int]]):
            b_start = batch[0][2]
            b_end = batch[-1][3]
            r_all = _zarr_slice_with_retry(indices_arr, slice(b_start, b_end))
            v_all = np.asarray(
                _zarr_slice_with_retry(data_arr, slice(b_start, b_end)),
                dtype=np.float64,
            )
            out_batch = []
            for _col_idx, name, start, end in batch:
                s0 = start - b_start
                s1 = end - b_start
                r_idx = r_all[s0:s1]
                vals = v_all[s0:s1]

                in_a = a_lookup[r_idx]
                in_b = b_lookup[r_idx]
                va_nz = vals[in_a]
                vb_nz = vals[in_b]

                sum_a = float(np.sum(va_nz))
                sum_b = float(np.sum(vb_nz))
                mean_a = sum_a / n_a
                mean_b = sum_b / n_b

                if use_sample_level:
                    s_sum_a = np.bincount(
                        sample_codes[r_idx[in_a]],
                        weights=va_nz,
                        minlength=n_unique_samples,
                    )
                    s_sum_b = np.bincount(
                        sample_codes[r_idx[in_b]],
                        weights=vb_nz,
                        minlength=n_unique_samples,
                    )
                    s_means_a = s_sum_a[a_sample_ids] / np.maximum(
                        1, sample_counts_a[a_sample_ids]
                    )
                    s_means_b = s_sum_b[b_sample_ids] / np.maximum(
                        1, sample_counts_b[b_sample_ids]
                    )
                    out_batch.append(
                        _finalize_from_sample_means(
                            name, mean_a, mean_b, s_means_a, s_means_b
                        )
                    )
                else:
                    sum2_a = float(np.sum(va_nz * va_nz))
                    sum2_b = float(np.sum(vb_nz * vb_nz))
                    var_a = max(0.0, (sum2_a - n_a * mean_a * mean_a) / (n_a - 1))
                    var_b = max(0.0, (sum2_b - n_b * mean_b * mean_b) / (n_b - 1))
                    out_batch.append(
                        _finalize_from_cell_stats(
                            name, mean_a, var_a, n_a, mean_b, var_b, n_b
                        )
                    )
            return out_batch

        if len(batches) <= 1 or is_remote:
            for b in batches:
                for pv, row in _read_csc_batch(b):
                    pvals.append(pv)
                    rows.append(row)
        else:
            with ThreadPoolExecutor(max_workers=min(4, len(batches))) as pool:
                for b_res in pool.map(_read_csc_batch, batches):
                    for pv, row in b_res:
                        pvals.append(pv)
                        rows.append(row)
    else:
        if is_sparse:
            mat = sp.csr_matrix(
                (X_group["data"][:], X_group["indices"][:], X_group["indptr"][:]),
                shape=(n_total, X_group.attrs.get("shape", [n_total, 0])[1]),
            )
            sub_a = mat[mask_a][:, col_indices].toarray().astype(np.float64)
            sub_b = mat[mask_b][:, col_indices].toarray().astype(np.float64)
            for j, name in enumerate(col_names):
                if use_sample_level:
                    sa_s = (
                        pd.Series(sub_a[:, j])
                        .groupby(sample_codes[mask_a])
                        .mean()
                        .to_numpy(dtype=np.float64)
                    )
                    sb_s = (
                        pd.Series(sub_b[:, j])
                        .groupby(sample_codes[mask_b])
                        .mean()
                        .to_numpy(dtype=np.float64)
                    )
                    pv, row = _finalize_from_sample_means(
                        name,
                        float(np.mean(sub_a[:, j])),
                        float(np.mean(sub_b[:, j])),
                        sa_s,
                        sb_s,
                    )
                else:
                    pv, row = _finalize_from_cell_stats(
                        name,
                        float(np.mean(sub_a[:, j])),
                        float(np.var(sub_a[:, j], ddof=1)),
                        len(sub_a),
                        float(np.mean(sub_b[:, j])),
                        float(np.var(sub_b[:, j], ddof=1)),
                        len(sub_b),
                    )
                pvals.append(pv)
                rows.append(row)
        else:
            # Dense Zarr array (tf_zarr): stream by row-chunk, skipping empty chunks
            chunks = getattr(X_group, "chunks", None)
            row_step = int(chunks[0]) if chunks and chunks[0] > 0 else 16384
            row_step = max(1024, min(row_step, 65536))
            n_cols = len(col_indices)
            is_contiguous = (
                n_cols > 1 and int(col_indices[-1] - col_indices[0] + 1) == n_cols
            )
            c0 = int(col_indices[0])
            c1 = int(col_indices[-1]) + 1

            active_ranges: list[tuple[int, int]] = []
            for r0 in range(0, n_total, row_step):
                r1 = min(n_total, r0 + row_step)
                if np.any(mask_a[r0:r1]) or np.any(mask_b[r0:r1]):
                    active_ranges.append((r0, r1))

            def _process_chunk(rng: tuple[int, int]):
                r0, r1 = rng
                ma_sub = mask_a[r0:r1]
                mb_sub = mask_b[r0:r1]
                if is_contiguous:
                    block = np.asarray(
                        _zarr_slice_with_retry(X_group, (slice(r0, r1), slice(c0, c1))),
                        dtype=np.float32,
                    )
                else:
                    block = np.asarray(
                        X_group.oindex[r0:r1, col_indices], dtype=np.float32
                    )

                sa = np.zeros(n_cols, dtype=np.float64)
                s2a = np.zeros(n_cols, dtype=np.float64)
                ca = np.zeros(n_cols, dtype=np.int64)
                sb = np.zeros(n_cols, dtype=np.float64)
                s2b = np.zeros(n_cols, dtype=np.float64)
                cb = np.zeros(n_cols, dtype=np.int64)

                per_s_sum_a = (
                    np.zeros((n_unique_samples, n_cols), dtype=np.float64)
                    if use_sample_level
                    else None
                )
                per_s_cnt_a = (
                    np.zeros((n_unique_samples, n_cols), dtype=np.int64)
                    if use_sample_level
                    else None
                )
                per_s_sum_b = (
                    np.zeros((n_unique_samples, n_cols), dtype=np.float64)
                    if use_sample_level
                    else None
                )
                per_s_cnt_b = (
                    np.zeros((n_unique_samples, n_cols), dtype=np.int64)
                    if use_sample_level
                    else None
                )

                if np.any(ma_sub):
                    xa = block[ma_sub]
                    fin_a = np.isfinite(xa)
                    xa_clean = np.where(fin_a, xa, 0.0).astype(np.float64)
                    sa = xa_clean.sum(axis=0)
                    s2a = (xa_clean * xa_clean).sum(axis=0)
                    ca = fin_a.sum(axis=0)
                    if use_sample_level:
                        sc_a = sample_codes[r0:r1][ma_sub]
                        for sid in np.unique(sc_a):
                            m_s = sc_a == sid
                            per_s_sum_a[sid] += xa_clean[m_s].sum(axis=0)
                            per_s_cnt_a[sid] += fin_a[m_s].sum(axis=0)

                if np.any(mb_sub):
                    xb = block[mb_sub]
                    fin_b = np.isfinite(xb)
                    xb_clean = np.where(fin_b, xb, 0.0).astype(np.float64)
                    sb = xb_clean.sum(axis=0)
                    s2b = (xb_clean * xb_clean).sum(axis=0)
                    cb = fin_b.sum(axis=0)
                    if use_sample_level:
                        sc_b = sample_codes[r0:r1][mb_sub]
                        for sid in np.unique(sc_b):
                            m_s = sc_b == sid
                            per_s_sum_b[sid] += xb_clean[m_s].sum(axis=0)
                            per_s_cnt_b[sid] += fin_b[m_s].sum(axis=0)

                return (
                    sa,
                    s2a,
                    ca,
                    sb,
                    s2b,
                    cb,
                    per_s_sum_a,
                    per_s_cnt_a,
                    per_s_sum_b,
                    per_s_cnt_b,
                )

            sum_a = np.zeros(n_cols, dtype=np.float64)
            sum2_a = np.zeros(n_cols, dtype=np.float64)
            cnt_a = np.zeros(n_cols, dtype=np.int64)
            sum_b = np.zeros(n_cols, dtype=np.float64)
            sum2_b = np.zeros(n_cols, dtype=np.float64)
            cnt_b = np.zeros(n_cols, dtype=np.int64)
            tot_s_sum_a = (
                np.zeros((n_unique_samples, n_cols), dtype=np.float64)
                if use_sample_level
                else None
            )
            tot_s_cnt_a = (
                np.zeros((n_unique_samples, n_cols), dtype=np.int64)
                if use_sample_level
                else None
            )
            tot_s_sum_b = (
                np.zeros((n_unique_samples, n_cols), dtype=np.float64)
                if use_sample_level
                else None
            )
            tot_s_cnt_b = (
                np.zeros((n_unique_samples, n_cols), dtype=np.int64)
                if use_sample_level
                else None
            )

            def _accum(res_tuple):
                nonlocal sum_a, sum2_a, cnt_a, sum_b, sum2_b, cnt_b
                sa, s2a, ca, sb, s2b, cb, psa, pca, psb, pcb = res_tuple
                sum_a += sa
                sum2_a += s2a
                cnt_a += ca
                sum_b += sb
                sum2_b += s2b
                cnt_b += cb
                if use_sample_level:
                    tot_s_sum_a[:] += psa
                    tot_s_cnt_a[:] += pca
                    tot_s_sum_b[:] += psb
                    tot_s_cnt_b[:] += pcb

            if len(active_ranges) <= 1 or is_remote:
                for rng in active_ranges:
                    _accum(_process_chunk(rng))
            else:
                with ThreadPoolExecutor(max_workers=min(4, len(active_ranges))) as pool:
                    for res_t in pool.map(_process_chunk, active_ranges):
                        _accum(res_t)

            for j, name in enumerate(col_names):
                na_j = int(cnt_a[j])
                nb_j = int(cnt_b[j])
                if na_j < 2 or nb_j < 2:
                    continue
                ma_j = sum_a[j] / na_j
                mb_j = sum_b[j] / nb_j
                if use_sample_level:
                    ca_s = tot_s_cnt_a[a_sample_ids, j]
                    cb_s = tot_s_cnt_b[b_sample_ids, j]
                    va_s = np.where(
                        ca_s > 0,
                        tot_s_sum_a[a_sample_ids, j] / np.maximum(1, ca_s),
                        np.nan,
                    )
                    vb_s = np.where(
                        cb_s > 0,
                        tot_s_sum_b[b_sample_ids, j] / np.maximum(1, cb_s),
                        np.nan,
                    )
                    pv, row = _finalize_from_sample_means(name, ma_j, mb_j, va_s, vb_s)
                else:
                    va_j = max(0.0, (sum2_a[j] - na_j * ma_j * ma_j) / (na_j - 1))
                    vb_j = max(0.0, (sum2_b[j] - nb_j * mb_j * mb_j) / (nb_j - 1))
                    pv, row = _finalize_from_cell_stats(
                        name, ma_j, va_j, na_j, mb_j, vb_j, nb_j
                    )
                pvals.append(pv)
                rows.append(row)

    if rows:
        adj = _bh_fdr(np.array(pvals, dtype=np.float64))
        for r, q in zip(rows, adj):
            r["padj"] = float(q)
        rows.sort(key=lambda r: abs(r.get("effect_size") or 0.0), reverse=True)
    return rows


def compute_compare_tf(
    store,
    eff_cfg: dict[str, Any],
    cohort_a: dict[str, Any],
    cohort_b: dict[str, Any] | None,
    compare_vs_rest: bool,
    rest_scope: str,
    restrict_filter: dict[str, Any] | None,
    test_level: str = "auto",
    overlap_mode: str = "exclude",
) -> dict[str, Any]:
    """Compare per-cell TF activity between Cohort A and Cohort B (with Cohen's d & BH FDR)."""
    mask_a, mask_b, overlap = resolve_cohort_pair(
        store,
        eff_cfg,
        cohort_a=cohort_a,
        cohort_b=cohort_b,
        compare_vs_rest=compare_vs_rest,
        rest_scope=rest_scope,
        restrict_filter=restrict_filter,
        overlap_mode=overlap_mode,
    )
    n_a, n_b = int(np.sum(mask_a)), int(np.sum(mask_b))
    if n_a < 2 or n_b < 2:
        return {
            "available": False,
            "reason": "Need at least 2 cells in each cohort.",
            "rows": [],
        }

    df = store.obs_df
    sample_col = eff_cfg.get("sample_col")
    sample_codes_main = None
    n_unique_samples = 0
    n_samp_a = 0
    n_samp_b = 0
    if sample_col and sample_col in df.columns:
        s_str = as_str_series(df[sample_col])
        cat = pd.Categorical(s_str)
        sample_codes_main = cat.codes.astype(np.int32)
        n_unique_samples = len(cat.categories)
        n_samp_a = int(len(np.unique(sample_codes_main[mask_a])))
        n_samp_b = int(len(np.unique(sample_codes_main[mask_b])))

    eff_level, level_note = _resolve_effective_test_level(
        test_level, n_samp_a, n_samp_b
    )

    # Prefer dedicated TF Zarr if present (2-Zarr pipeline standard)
    if store.ensure_tf_store() and store.tf_zarr_store is not None:
        tf_store = store.tf_zarr_store
        tf_obs = tf_store["obs"]
        tf_idx_col = tf_obs.attrs.get("_index", "_index")
        tf_obs_ids = tf_obs[tf_idx_col][:]
        if len(tf_obs_ids) > 0 and isinstance(tf_obs_ids[0], bytes):
            tf_obs_ids = np.array([x.decode("utf-8") for x in tf_obs_ids])
        else:
            tf_obs_ids = np.asarray(tf_obs_ids, dtype=str)

        main_ids = df.index.astype(str).to_numpy()
        if len(tf_obs_ids) == len(main_ids) and np.array_equal(tf_obs_ids, main_ids):
            tf_mask_a, tf_mask_b = mask_a, mask_b
            tf_sample_codes = sample_codes_main
        else:
            id_to_pos = {cid: i for i, cid in enumerate(main_ids)}
            tf_mask_a = np.zeros(len(tf_obs_ids), dtype=bool)
            tf_mask_b = np.zeros(len(tf_obs_ids), dtype=bool)
            tf_sample_codes = (
                np.zeros(len(tf_obs_ids), dtype=np.int32)
                if sample_codes_main is not None
                else None
            )
            for i, cid in enumerate(tf_obs_ids):
                pos = id_to_pos.get(cid)
                if pos is not None:
                    tf_mask_a[i] = mask_a[pos]
                    tf_mask_b[i] = mask_b[pos]
                    if tf_sample_codes is not None:
                        tf_sample_codes[i] = sample_codes_main[pos]

        tf_names = [str(x) for x in store.tf_var_df.index.tolist()]
        col_indices = np.arange(len(tf_names), dtype=np.int64)
        rows = _read_zarr_columns_stats(
            tf_store["X"],
            len(tf_obs_ids),
            col_indices,
            tf_names,
            tf_mask_a,
            tf_mask_b,
            is_remote=store.local_dir is None,
            sample_codes=tf_sample_codes,
            n_unique_samples=n_unique_samples,
            test_level=eff_level,
        )
        return {
            "available": True,
            "source": "tf_zarr",
            "effective_test_level": eff_level,
            "level_note": level_note,
            "n_samples_a": n_samp_a,
            "n_samples_b": n_samp_b,
            "n_a": int(np.sum(tf_mask_a)),
            "n_b": int(np.sum(tf_mask_b)),
            "overlap_cells": overlap,
            "total_tfs": len(rows),
            "rows": rows,
        }

    # Fallback: TF_* features inside main /X (1-Zarr legacy format like data_pCosMx_new)
    if store.var_df is not None and store.zarr_store is not None:
        var_names = store.var_df.index.astype(str).tolist()
        tf_pairs = [
            (idx, name[3:])
            for idx, name in enumerate(var_names)
            if name.startswith("TF_")
        ]
        if tf_pairs:
            col_indices = np.array([p[0] for p in tf_pairs], dtype=np.int64)
            tf_names = [p[1] for p in tf_pairs]
            rows = _read_zarr_columns_stats(
                store.zarr_store["X"],
                len(df),
                col_indices,
                tf_names,
                mask_a,
                mask_b,
                is_remote=store.local_dir is None,
                sample_codes=sample_codes_main,
                n_unique_samples=n_unique_samples,
                test_level=eff_level,
            )
            return {
                "available": True,
                "source": "main_zarr_TF_prefix",
                "effective_test_level": eff_level,
                "level_note": level_note,
                "n_samples_a": n_samp_a,
                "n_samples_b": n_samp_b,
                "n_a": n_a,
                "n_b": n_b,
                "overlap_cells": overlap,
                "total_tfs": len(rows),
                "rows": rows,
            }

    return {
        "available": False,
        "reason": "No Transcription Factor activity data found in this dataset.",
        "rows": [],
    }


def export_cohorts_to_geojson(
    store, eff_cfg: dict[str, Any], cohorts: list[dict[str, Any]]
) -> bytes:
    """Export Cohorts to Module 1 QualityControl.py-compatible GeoJSON FeatureCollection."""
    df = store.obs_df
    spatial_key = eff_cfg.get("spatial_key") or "global"
    coords = store.get_obsm(spatial_key)
    coords_2d = (
        np.asarray(coords, dtype=np.float64)[:, :2]
        if coords is not None and len(coords) == len(df)
        else None
    )
    sample_col = eff_cfg.get("sample_col")
    features: list[dict[str, Any]] = []
    shape_counter = 1

    for cohort in cohorts:
        name = str(cohort.get("name") or f"ROI_{shape_counter}")
        color = str(cohort.get("color") or "#3b82f6")
        explicit_polys = cohort.get("polygons") or []
        if cohort.get("polygon") and not explicit_polys:
            explicit_polys = [cohort["polygon"]]

        if explicit_polys:
            sample_label = "All"
            for f in cohort.get("filters") or []:
                if f.get("col") == sample_col and f.get("values"):
                    sample_label = str(f["values"][0])
                    break
            for poly in explicit_polys:
                if len(poly) < 3:
                    continue
                ring = [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in poly]
                if ring[0] != ring[-1]:
                    ring.append(ring[0])
                features.append(
                    {
                        "type": "Feature",
                        "geometry": {"type": "Polygon", "coordinates": [ring]},
                        "properties": {
                            "class": name,
                            "region_folder": sample_label,
                            "biopsy_id": sample_label,
                            "shape_id": f"svk_shape_{shape_counter}",
                            "class_color": color,
                            "generated": False,
                        },
                    }
                )
                shape_counter += 1
        elif coords_2d is not None:
            mask = resolve_cohort_mask(store, eff_cfg, cohort)
            idx = np.flatnonzero(mask)
            if len(idx) < 3:
                continue
            if sample_col and sample_col in df.columns:
                samples = as_str_series(df[sample_col].iloc[idx]).to_numpy()
                groups = [(str(s), idx[samples == s]) for s in np.unique(samples)]
            else:
                groups = [("All", idx)]

            for s_name, g_idx in groups:
                if len(g_idx) < 3:
                    continue
                pts = coords_2d[g_idx]
                try:
                    hull = ConvexHull(pts)
                    ring = [
                        [round(float(pts[v, 0]), 2), round(float(pts[v, 1]), 2)]
                        for v in hull.vertices
                    ]
                    ring.append(ring[0])
                    features.append(
                        {
                            "type": "Feature",
                            "geometry": {"type": "Polygon", "coordinates": [ring]},
                            "properties": {
                                "class": name,
                                "region_folder": s_name,
                                "biopsy_id": s_name,
                                "shape_id": f"svk_hull_{shape_counter}",
                                "class_color": color,
                                "generated": False,
                                "n_cells": int(len(g_idx)),
                            },
                        }
                    )
                    shape_counter += 1
                except Exception:
                    continue

    fc = {"type": "FeatureCollection", "features": features}
    return json.dumps(fc, indent=2).encode("utf-8")


def export_cohort_to_muspan_csv(
    store,
    eff_cfg: dict[str, Any],
    cohort: dict[str, Any],
    annotation_col: str | None = None,
) -> bytes:
    """Export a Cohort as a Module 6 MuSpAn Selection CSV (CosMx or Xenium format)."""
    df = store.obs_df
    mask = resolve_cohort_mask(store, eff_cfg, cohort)
    sub = df.loc[mask]

    ann_col = annotation_col
    if not ann_col or ann_col not in df.columns:
        ann_col = eff_cfg.get("primary_annotation")
    if not ann_col or ann_col not in df.columns:
        cluster_vals = np.full(len(sub), "Unknown", dtype=object)
    else:
        cluster_vals = as_str_series(sub[ann_col]).to_numpy()

    if "fov" in df.columns or "cell_ID" in df.columns:
        cell_ids = (
            sub["cell_ID"].to_numpy()
            if "cell_ID" in sub.columns
            else sub.index.astype(str).to_numpy()
        )
        fov_vals = (
            sub["fov"].to_numpy()
            if "fov" in sub.columns
            else np.zeros(len(sub), dtype=int)
        )
        out = pd.DataFrame(
            {
                "cell_ID": cell_ids,
                "fov": fov_vals,
                "cluster_name": cluster_vals,
            }
        )
        return out.to_csv(index=False).encode("utf-8")

    cell_ids = (
        sub["cell_id"].to_numpy()
        if "cell_id" in sub.columns
        else sub.index.astype(str).to_numpy()
    )
    transcripts = (
        pd.to_numeric(sub["total_counts"], errors="coerce")
        .fillna(0)
        .astype(int)
        .to_numpy()
        if "total_counts" in sub.columns
        else np.zeros(len(sub), dtype=int)
    )
    area_col = (
        "cell_area"
        if "cell_area" in sub.columns
        else ("Area.um2" if "Area.um2" in sub.columns else None)
    )
    areas = (
        pd.to_numeric(sub[area_col], errors="coerce").fillna(0.0).round(2).to_numpy()
        if area_col
        else np.zeros(len(sub), dtype=float)
    )
    sel_name = str(cohort.get("name") or "SpatialVisKit_ROI")
    total_area = float(np.sum(areas))
    header = f"#Selection name: {sel_name}\n#Area (µm^2): {total_area:.2f}\n"
    out = pd.DataFrame(
        {
            "Cell ID": cell_ids,
            "Cluster": [f"Cluster {c}" for c in cluster_vals],
            "Transcripts": transcripts,
            "Area (µm^2)": areas,
        }
    )
    return (header + out.to_csv(index=False)).encode("utf-8")


DE_LFC_PSEUDOCOUNT = 1e-3
MIN_CELLS_PER_SAMPLE_DE = 5


def _limma_trend_ebayes(
    means_a: np.ndarray,
    means_b: np.ndarray,
    vars_a: np.ndarray,
    vars_b: np.ndarray,
    n_a: int,
    n_b: int,
) -> tuple[np.ndarray, np.ndarray, float]:
    """Smyth (2004) / Law et al. (2014) limma-trend Empirical Bayes moderated t-test.

    Borrows variance information across all tested genes along the mean-variance
    trend to stabilize small-sample replicate comparisons (e.g., n = 3-8 samples/group).
    Returns (mod_t, pvals, prior_df_d0).
    """
    n_genes = len(means_a)
    df_res = max(1, n_a + n_b - 2)
    pooled_var = (
        (n_a - 1) * np.maximum(0.0, vars_a) + (n_b - 1) * np.maximum(0.0, vars_b)
    ) / df_res
    avg_expr = 0.5 * (means_a + means_b)

    # Fit smooth mean-variance trend on finite positive variances
    valid = np.isfinite(pooled_var) & (pooled_var > 1e-12) & np.isfinite(avg_expr)
    if int(np.sum(valid)) < 20:
        # Too few genes to estimate Empirical Bayes prior; fall back to ordinary pooled t
        se = np.sqrt(np.maximum(pooled_var, 1e-12) * (1.0 / n_a + 1.0 / n_b))
        t_ord = np.where(se > 1e-12, (means_a - means_b) / se, 0.0)
        p_ord = 2.0 * stats.t.sf(np.abs(t_ord), df_res)
        return t_ord, np.nan_to_num(p_ord, nan=1.0), 0.0

    z = np.log(pooled_var[valid])
    x = avg_expr[valid]

    # Smooth running-mean trend of log(s_g^2) vs average log-expression (12 quantile bins)
    n_bins = max(4, min(15, len(x) // 40))
    quantiles = np.linspace(0.0, 1.0, n_bins + 1)
    bin_edges = np.unique(np.quantile(x, quantiles))
    if len(bin_edges) >= 3:
        bx, by = [], []
        for k in range(len(bin_edges) - 1):
            lo, hi = bin_edges[k], bin_edges[k + 1]
            in_b = (x >= lo) & (x <= hi if k == len(bin_edges) - 2 else x < hi)
            if np.any(in_b):
                bx.append(float(np.median(x[in_b])))
                by.append(float(np.mean(z[in_b])))
        if len(bx) >= 2:
            trend_valid = np.interp(x, bx, by)
            trend_all = np.interp(avg_expr, bx, by)
        else:
            m_z = float(np.mean(z))
            trend_valid = np.full_like(z, m_z)
            trend_all = np.full(n_genes, m_z, dtype=np.float64)
    else:
        m_z = float(np.mean(z))
        trend_valid = np.full_like(z, m_z)
        trend_all = np.full(n_genes, m_z, dtype=np.float64)

    # Smyth (2004) method-of-moments estimation of prior degrees of freedom d0
    e_res = z - trend_valid
    var_e = float(np.var(e_res, ddof=1))
    trigamma_d = float(special.polygamma(1, df_res / 2.0))
    target_trigamma = var_e - trigamma_d

    if target_trigamma <= 1e-6:
        d0 = 100.0
    else:
        # Solve polygamma(1, d0/2) = target_trigamma
        try:
            half_d0 = optimize.brentq(
                lambda u: float(special.polygamma(1, u)) - target_trigamma,
                1e-4,
                500.0,
                xtol=1e-6,
            )
            d0 = float(2.0 * half_d0)
        except Exception:
            # Asymptotic approx: polygamma(1, u) ~ 1/u
            d0 = float(min(100.0, max(0.5, 2.0 / target_trigamma)))

    # Bias-corrected gene-specific prior variance s0_g^2 along the mean-variance trend
    offset = (
        float(special.digamma(d0 / 2.0))
        - math.log(d0 / 2.0)
        - float(special.digamma(df_res / 2.0))
        + math.log(df_res / 2.0)
    )
    s0_sq = np.exp(np.clip(trend_all + offset, -25.0, 25.0))

    # Moderated variance & moderated t-statistic
    s_tilde_sq = (d0 * s0_sq + df_res * np.maximum(0.0, pooled_var)) / (d0 + df_res)
    se_mod = np.sqrt(np.maximum(s_tilde_sq, 1e-12) * (1.0 / n_a + 1.0 / n_b))
    mod_t = np.where(se_mod > 1e-12, (means_a - means_b) / se_mod, 0.0)
    mod_t = np.nan_to_num(mod_t, nan=0.0, posinf=0.0, neginf=0.0)
    df_total = df_res + d0
    pvals = 2.0 * stats.t.sf(np.abs(mod_t), df_total)
    pvals = np.clip(np.nan_to_num(pvals, nan=1.0), 0.0, 1.0)
    return mod_t, pvals, round(d0, 2)


def _detect_log_base(zarr_store) -> tuple[float, str]:
    """Detect log transformation base from /uns/log1p/base; default base 2 (pipeline standard)."""
    try:
        if zarr_store is not None and "uns" in zarr_store:
            uns = zarr_store["uns"]
            if "log1p" in uns:
                lp = uns["log1p"]
                base = None
                if isinstance(lp, zarr.Group) and "base" in lp:
                    raw = lp["base"][()]
                    if raw is not None:
                        base = float(np.asarray(raw).item())
                elif hasattr(lp, "attrs") and "base" in lp.attrs:
                    raw = lp.attrs["base"]
                    if raw is not None:
                        base = float(raw)
                if base is not None and math.isfinite(base) and base > 1.0:
                    return base, "uns/log1p/base"
                # Scanpy writes log1p with base=None meaning natural log e
                return math.e, "uns/log1p (natural log e)"
    except Exception:
        pass
    return 2.0, "default_log2 (pipeline Module 1 standard)"


def compute_compare_de(
    store,
    eff_cfg: dict[str, Any],
    cohort_a: dict[str, Any],
    cohort_b: dict[str, Any] | None,
    compare_vs_rest: bool,
    rest_scope: str,
    restrict_filter: dict[str, Any] | None,
    test_level: str = "auto",
    overlap_mode: str = "exclude",
    gene_scope: str = "auto",
    min_pct: float = 5.0,
) -> dict[str, Any]:
    """On-demand Exploratory Differential Expression between Cohort A and Cohort B.

    Streams CSC columns in RAM-bounded batches (<80 MB even at 1M+ cells) and
    respects multi-sample replicate awareness (sample-level Welch t-test when
    >= 3 samples per cohort, exploratory cell-level Welch t-test otherwise).
    """
    if store.zarr_store is None or store.var_df is None or "X" not in store.zarr_store:
        return {
            "available": False,
            "reason": "Expression matrix /X is not available in this dataset.",
            "rows": [],
        }

    mask_a, mask_b, overlap = resolve_cohort_pair(
        store,
        eff_cfg,
        cohort_a=cohort_a,
        cohort_b=cohort_b,
        compare_vs_rest=compare_vs_rest,
        rest_scope=rest_scope,
        restrict_filter=restrict_filter,
        overlap_mode=overlap_mode,
    )
    n_a, n_b = int(np.sum(mask_a)), int(np.sum(mask_b))
    if n_a < 2 or n_b < 2:
        return {
            "available": False,
            "reason": f"Need at least 2 cells in each cohort (got {n_a} vs {n_b}).",
            "rows": [],
        }

    df = store.obs_df
    sample_col = eff_cfg.get("sample_col")
    sample_codes = None
    n_unique_samples = 0
    n_samp_a = 0
    n_samp_b = 0
    if sample_col and sample_col in df.columns:
        cat = pd.Categorical(as_str_series(df[sample_col]))
        sample_codes = cat.codes.astype(np.int32)
        n_unique_samples = len(cat.categories)
        n_samp_a = int(len(np.unique(sample_codes[mask_a])))
        n_samp_b = int(len(np.unique(sample_codes[mask_b])))

    eff_level, level_note = _resolve_effective_test_level(
        test_level, n_samp_a, n_samp_b
    )
    use_sample_level = (
        eff_level == "sample"
        and sample_codes is not None
        and n_samp_a >= MIN_REPLICATE_SAMPLES
        and n_samp_b >= MIN_REPLICATE_SAMPLES
    )

    # Identify real genes (exclude TF_* / Sig_* pseudo-features in 1-Zarr datasets)
    var_df = store.var_df
    all_var_names = var_df.index.astype(str).tolist()
    real_gene_indices = [
        i
        for i, name in enumerate(all_var_names)
        if not name.startswith("TF_") and not name.startswith("Sig_")
    ]
    total_genes_in_dataset = len(real_gene_indices)

    # Check HVG availability
    hvg_indices: list[int] = []
    if "highly_variable" in var_df.columns:
        hv_col = var_df["highly_variable"]
        hv_bool = hv_col.astype(str).str.lower().isin(["true", "1", "1.0"]).to_numpy()
        hvg_indices = [i for i in real_gene_indices if hv_bool[i]]

    is_remote = store.local_dir is None
    req_scope = str(gene_scope or "auto").strip().lower()
    if req_scope == "auto":
        effective_scope = "hvg" if (is_remote and len(hvg_indices) >= 100) else "all"
    elif req_scope == "hvg" and len(hvg_indices) >= 50:
        effective_scope = "hvg"
    else:
        effective_scope = "all"

    selected_indices = hvg_indices if effective_scope == "hvg" else real_gene_indices
    if not selected_indices:
        return {"available": False, "reason": "No genes found in /var.", "rows": []}

    min_pct_clamped = max(0.0, min(50.0, float(min_pct)))
    log_base, log_base_source = _detect_log_base(store.zarr_store)
    ln_base = math.log(log_base)

    X_group = store.zarr_store["X"]
    is_sparse = isinstance(X_group, zarr.Group) and "data" in X_group
    encoding = str(X_group.attrs.get("encoding-type", "")).lower() if is_sparse else ""

    a_sample_ids = (
        np.unique(sample_codes[mask_a])
        if use_sample_level
        else np.empty(0, dtype=np.int32)
    )
    b_sample_ids = (
        np.unique(sample_codes[mask_b])
        if use_sample_level
        else np.empty(0, dtype=np.int32)
    )
    sample_counts_a = (
        np.bincount(sample_codes[mask_a], minlength=n_unique_samples)
        if use_sample_level
        else None
    )
    sample_counts_b = (
        np.bincount(sample_codes[mask_b], minlength=n_unique_samples)
        if use_sample_level
        else None
    )
    # Exclude tiny samples (<5 cells for this cohort/cell type) if >= 3 replicates remain per group
    if use_sample_level:
        a_filt = a_sample_ids[sample_counts_a[a_sample_ids] >= MIN_CELLS_PER_SAMPLE_DE]
        b_filt = b_sample_ids[sample_counts_b[b_sample_ids] >= MIN_CELLS_PER_SAMPLE_DE]
        if (
            len(a_filt) >= MIN_REPLICATE_SAMPLES
            and len(b_filt) >= MIN_REPLICATE_SAMPLES
        ):
            a_sample_ids = a_filt
            b_sample_ids = b_filt
            n_samp_a = int(len(a_sample_ids))
            n_samp_b = int(len(b_sample_ids))

    rows: list[dict[str, Any]] = []
    pvals: list[float] = []
    # Buffers for limma-trend Empirical Bayes moderation across all tested genes in sample-level mode
    eb_means_a: list[float] = []
    eb_means_b: list[float] = []
    eb_vars_a: list[float] = []
    eb_vars_b: list[float] = []

    def _score_gene_arrays(
        name: str, r_idx: np.ndarray, vals: np.ndarray
    ) -> tuple[float, dict[str, Any], tuple[float, float, float, float] | None] | None:
        in_a = mask_a[r_idx]
        in_b = mask_b[r_idx]
        nnz_a = int(np.sum(in_a))
        nnz_b = int(np.sum(in_b))
        pct_a = 100.0 * nnz_a / n_a
        pct_b = 100.0 * nnz_b / n_b
        if max(pct_a, pct_b) < min_pct_clamped:
            return None

        va_nz = vals[in_a]
        vb_nz = vals[in_b]
        sum_a = float(np.sum(va_nz))
        sum_b = float(np.sum(vb_nz))
        mean_log_a = sum_a / n_a
        mean_log_b = sum_b / n_b

        # Linear-scale mean expression for true Log2FC (zero entries map to base^0 - 1 = 0)
        lin_a = float(np.sum(np.expm1(np.clip(va_nz, 0.0, 25.0) * ln_base))) / n_a
        lin_b = float(np.sum(np.expm1(np.clip(vb_nz, 0.0, 25.0) * ln_base))) / n_b
        log2fc = math.log2((lin_a + DE_LFC_PSEUDOCOUNT) / (lin_b + DE_LFC_PSEUDOCOUNT))
        mean_expr = 0.5 * (lin_a + lin_b)

        eb_tuple = None
        if use_sample_level:
            s_sum_a = np.bincount(
                sample_codes[r_idx[in_a]], weights=va_nz, minlength=n_unique_samples
            )
            s_sum_b = np.bincount(
                sample_codes[r_idx[in_b]], weights=vb_nz, minlength=n_unique_samples
            )
            sa = s_sum_a[a_sample_ids] / np.maximum(1, sample_counts_a[a_sample_ids])
            sb = s_sum_b[b_sample_ids] / np.maximum(1, sample_counts_b[b_sample_ids])
            ma_s = float(np.mean(sa))
            mb_s = float(np.mean(sb))
            va_s = float(np.var(sa, ddof=1))
            vb_s = float(np.var(sb, ddof=1))
            d_val = _cohens_d(ma_s, va_s, len(sa), mb_s, vb_s, len(sb))
            tv, pv = (
                0.0,
                1.0,
            )  # finalized jointly via limma-trend eBayes across all genes
            eb_tuple = (ma_s, mb_s, va_s, vb_s)
        else:
            sum2_a = float(np.sum(va_nz * va_nz))
            sum2_b = float(np.sum(vb_nz * vb_nz))
            var_a = max(0.0, (sum2_a - n_a * mean_log_a * mean_log_a) / (n_a - 1))
            var_b = max(0.0, (sum2_b - n_b * mean_log_b * mean_log_b) / (n_b - 1))
            se = math.sqrt(var_a / n_a + var_b / n_b)
            if se <= 1e-12:
                tv, pv = 0.0, 1.0
            else:
                tv = (mean_log_a - mean_log_b) / se
                num_df = (var_a / n_a + var_b / n_b) ** 2
                den_df = ((var_a / n_a) ** 2) / (n_a - 1) + ((var_b / n_b) ** 2) / (
                    n_b - 1
                )
                df_w = max(1.0, num_df / max(den_df, 1e-12))
                pv = float(2.0 * stats.t.sf(abs(tv), df_w))
            d_val = _cohens_d(mean_log_a, var_a, n_a, mean_log_b, var_b, n_b)

        return (
            pv,
            {
                "gene": name,
                "log2fc": _safe_float(log2fc, 4),
                "mean_a": _safe_float(mean_log_a, 4),
                "mean_b": _safe_float(mean_log_b, 4),
                "mean_expr": _safe_float(mean_expr, 4),
                "pct_a": round(pct_a, 1),
                "pct_b": round(pct_b, 1),
                "effect_size": _safe_float(d_val, 3),
                "t_stat": _safe_float(tv, 3),
                "pval": pv,
            },
            eb_tuple,
        )

    if is_sparse and "csc" in encoding:
        indptr = X_group["indptr"][:]
        indices_arr = X_group["indices"]
        data_arr = X_group["data"]

        batches: list[list[tuple[int, str, int, int]]] = []
        curr_batch: list[tuple[int, str, int, int]] = []
        curr_nnz = 0
        for col_idx in selected_indices:
            start, end = int(indptr[col_idx]), int(indptr[col_idx + 1])
            if start >= end:
                continue
            nnz = end - start
            if curr_batch and (
                start != curr_batch[-1][3] or curr_nnz + nnz > 3_500_000
            ):
                batches.append(curr_batch)
                curr_batch = []
                curr_nnz = 0
            curr_batch.append((col_idx, all_var_names[col_idx], start, end))
            curr_nnz += nnz
        if curr_batch:
            batches.append(curr_batch)

        def _process_de_batch(batch: list[tuple[int, str, int, int]]):
            b_start = batch[0][2]
            b_end = batch[-1][3]
            r_all = _zarr_slice_with_retry(indices_arr, slice(b_start, b_end))
            v_all = np.asarray(
                _zarr_slice_with_retry(data_arr, slice(b_start, b_end)),
                dtype=np.float64,
            )
            out_b = []
            for _col_idx, name, start, end in batch:
                s0 = start - b_start
                s1 = end - b_start
                res = _score_gene_arrays(name, r_all[s0:s1], v_all[s0:s1])
                if res is not None:
                    out_b.append(res)
            return out_b

        def _append_de_res(item):
            pv, row, eb_t = item
            pvals.append(pv)
            rows.append(row)
            if eb_t is not None:
                eb_means_a.append(eb_t[0])
                eb_means_b.append(eb_t[1])
                eb_vars_a.append(eb_t[2])
                eb_vars_b.append(eb_t[3])

        if len(batches) <= 1 or is_remote:
            for b in batches:
                for item in _process_de_batch(b):
                    _append_de_res(item)
        else:
            with ThreadPoolExecutor(max_workers=min(4, len(batches))) as pool:
                for b_res in pool.map(_process_de_batch, batches):
                    for item in b_res:
                        _append_de_res(item)
    else:
        n_total = len(df)
        if is_sparse:
            mat = sp.csr_matrix(
                (X_group["data"][:], X_group["indices"][:], X_group["indptr"][:]),
                shape=(n_total, len(all_var_names)),
            ).tocsc()
            for col_idx in selected_indices:
                start, end = int(mat.indptr[col_idx]), int(mat.indptr[col_idx + 1])
                if start >= end:
                    continue
                res = _score_gene_arrays(
                    all_var_names[col_idx],
                    mat.indices[start:end],
                    mat.data[start:end].astype(np.float64),
                )
                if res is not None:
                    pvals.append(res[0])
                    rows.append(res[1])
                    if res[2] is not None:
                        eb_means_a.append(res[2][0])
                        eb_means_b.append(res[2][1])
                        eb_vars_a.append(res[2][2])
                        eb_vars_b.append(res[2][3])
        else:
            for col_idx in selected_indices:
                col_vec = np.asarray(X_group[:, col_idx], dtype=np.float64)
                nz = np.flatnonzero(col_vec > 0)
                if len(nz) == 0:
                    continue
                res = _score_gene_arrays(all_var_names[col_idx], nz, col_vec[nz])
                if res is not None:
                    pvals.append(res[0])
                    rows.append(res[1])
                    if res[2] is not None:
                        eb_means_a.append(res[2][0])
                        eb_means_b.append(res[2][1])
                        eb_vars_a.append(res[2][2])
                        eb_vars_b.append(res[2][3])

    prior_d0: float | None = None
    if rows:
        if use_sample_level and len(eb_means_a) == len(rows):
            mod_t, mod_p, prior_d0 = _limma_trend_ebayes(
                np.asarray(eb_means_a, dtype=np.float64),
                np.asarray(eb_means_b, dtype=np.float64),
                np.asarray(eb_vars_a, dtype=np.float64),
                np.asarray(eb_vars_b, dtype=np.float64),
                len(a_sample_ids),
                len(b_sample_ids),
            )
            for idx_r, row in enumerate(rows):
                row["t_stat"] = _safe_float(mod_t[idx_r], 3)
                row["pval"] = float(mod_p[idx_r])
            pvals = mod_p.tolist()

        adj = _bh_fdr(np.array(pvals, dtype=np.float64))
        for r, q in zip(rows, adj):
            r["padj"] = float(q)
        rows.sort(
            key=lambda r: (
                r["padj"],
                -abs(r["log2fc"] or 0.0),
            )
        )

    # Compute automatic scientific guardrail warnings
    capture_warning = None
    if "total_counts" in df.columns:
        tc = pd.to_numeric(df["total_counts"], errors="coerce").to_numpy(
            dtype=np.float64
        )
        tca = tc[mask_a]
        tcb = tc[mask_b]
        tca = tca[np.isfinite(tca)]
        tcb = tcb[np.isfinite(tcb)]
        if len(tca) >= 2 and len(tcb) >= 2:
            med_a, med_b = float(np.median(tca)), float(np.median(tcb))
            ratio = max(med_a, med_b) / max(1e-6, min(med_a, med_b))
            _, _, r_tc, _ = _run_two_sample_continuous(tca, tcb, "mannwhitney")
            if abs(r_tc) >= 0.3 or ratio >= 1.35:
                capture_warning = (
                    f"Cohort A and Cohort B differ substantially in transcript capture "
                    f"(median total_counts: {med_a:.0f} vs {med_b:.0f}, rank-biserial r={r_tc:+.2f}). "
                    "Check whether DE genes reflect technical capture or slide batch differences."
                )

    composition_warning = (
        "Comparing all cell types together mixes cell-type abundance shifts with transcriptional changes. "
        "Select a single cell type in 'Restrict Both to Cell Type' above to isolate cell-intrinsic DE."
        if not (restrict_filter and restrict_filter.get("values"))
        else None
    )

    test_desc = (
        f"Sample-level limma-trend Empirical Bayes moderated t-test (Smyth 2004; Law et al. 2014) on per-sample mean log-expression "
        f"(n={n_samp_a} vs n={n_samp_b} samples, prior df d0={prior_d0}, min {MIN_CELLS_PER_SAMPLE_DE} cells/sample) + Cohen's d"
        if use_sample_level
        else f"Exploratory cell-level Welch's t-test on log-expression (n={n_a:,} vs n={n_b:,} cells) + Cohen's d"
    )

    return {
        "available": True,
        "effective_test_level": eff_level,
        "level_note": level_note,
        "n_a": n_a,
        "n_b": n_b,
        "n_samples_a": n_samp_a,
        "n_samples_b": n_samp_b,
        "overlap_cells": overlap,
        "gene_scope_used": effective_scope,
        "has_hvg": len(hvg_indices) >= 50,
        "hvg_count": len(hvg_indices),
        "total_genes": total_genes_in_dataset,
        "tested_genes": len(rows),
        "min_pct": min_pct_clamped,
        "log_base": round(log_base, 4),
        "log_base_source": log_base_source,
        "warnings": {
            "composition": composition_warning,
            "capture_depth": capture_warning,
        },
        "methods_text": (
            f"Exploratory DE: {test_desc}; BH FDR across {len(rows):,} tested genes "
            f"(scope={effective_scope}, min_pct >= {min_pct_clamped}% in either cohort; "
            f"linear-scale Log2FC from log base {log_base:.2f} [{log_base_source}], pseudocount={DE_LFC_PSEUDOCOUNT}). "
            "Note: Exploratory Welch test on normalized /X; use pipeline PyDESeq2 (Conditions DE tab) for formal multi-replicate count modeling."
        ),
        "rows": rows,
    }
