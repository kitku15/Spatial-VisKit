import logging
from typing import Any

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

from store import as_str_series

logger = logging.getLogger(__name__)

# Multi-platform (CosMx, Xenium, Visium, Scanpy) case-insensitive column aliases
COLUMN_ALIASES: dict[str, list[str]] = {
    "total_counts": [
        "total_counts",
        "nCount_RNA",
        "transcript_counts",
        "n_counts",
    ],
    "n_genes": [
        "n_genes_by_counts",
        "nFeature_RNA",
        "n_genes",
        "num_genes",
    ],
    "area_um2": [
        "Area.um2",
        "cell_area",
        "area_um2",
        "Area",
        "area",
    ],
    "area_px": [
        "Area",
        "area_px",
    ],
    "nucleus_area": [
        "nucleus_area",
        "NucleusArea",
        "nucleus_area_um2",
    ],
    "aspect_ratio": [
        "AspectRatio",
        "aspect_ratio",
    ],
    "negprobes": [
        "nCount_negprobes",
        "control_probe_counts",
        "total_counts_negprobes",
        "total_counts_control",
        "control_counts",
    ],
    "falsecode": [
        "nCount_falsecode",
        "control_codeword_counts",
        "total_counts_falsecode",
        "blank_counts",
    ],
    "pct_control": [
        "pct_counts_control",
        "pct_counts_negprobes",
    ],
    "unassigned": [
        "unassignedTranscripts",
        "unassigned_transcripts",
        "pct_unassigned",
    ],
    "fov": [
        "fov",
        "FOV",
        "fov_id",
        "fov_labels",
    ],
    "segmentation": [
        "cellSegmentationSetName",
        "segmentation_method",
        "cellSegmentationSetId",
    ],
}


def resolve_columns(obs_df: pd.DataFrame) -> dict[str, str | None]:
    """Resolve canonical QC metric keys to actual column names in obs_df."""
    lower_map = {c.lower(): c for c in obs_df.columns}
    resolved: dict[str, str | None] = {}
    for canonical, candidates in COLUMN_ALIASES.items():
        found = None
        for cand in candidates:
            if cand in obs_df.columns:
                found = cand
                break
            if cand.lower() in lower_map:
                found = lower_map[cand.lower()]
                break
        resolved[canonical] = found
    return resolved


def _to_numeric(series: pd.Series) -> np.ndarray:
    arr = pd.to_numeric(series, errors="coerce").to_numpy(dtype=np.float64)
    return arr


def _safe_float(val: Any, ndigits: int = 3) -> float | None:
    if val is None or not np.isfinite(val):
        return None
    return round(float(val), ndigits)


def _compute_stats(
    arr: np.ndarray, label: str, unit: str = ""
) -> dict[str, Any] | None:
    valid = arr[np.isfinite(arr)]
    if valid.size == 0:
        return None
    q1, med, q3 = np.percentile(valid, [25, 50, 75])
    p01, p99 = np.percentile(valid, [1, 99])
    iqr = q3 - q1
    mad = float(np.median(np.abs(valid - med)))
    # Consistent MAD scaling factor (~1.4826) for normal-equivalent cutoffs
    mad_scaled = mad * 1.4826
    return {
        "label": label,
        "unit": unit,
        "n": int(valid.size),
        "mean": _safe_float(np.mean(valid)),
        "median": _safe_float(med),
        "q1": _safe_float(q1),
        "q3": _safe_float(q3),
        "iqr": _safe_float(iqr),
        "mad": _safe_float(mad),
        "mad3_low": _safe_float(med - 3.0 * mad_scaled),
        "mad3_high": _safe_float(med + 3.0 * mad_scaled),
        "mad5_low": _safe_float(med - 5.0 * mad_scaled),
        "mad5_high": _safe_float(med + 5.0 * mad_scaled),
        "p01": _safe_float(p01),
        "p99": _safe_float(p99),
        "pct_zero": _safe_float(100.0 * np.mean(valid == 0), 2),
        "pct_gt_zero": _safe_float(100.0 * np.mean(valid > 0), 2),
    }


def _sample_values(arr: np.ndarray, max_points: int = 350) -> list[float]:
    """Deterministic evenly-spaced quantile-preserving sample for compact violins."""
    valid = arr[np.isfinite(arr)]
    if valid.size == 0:
        return []
    if valid.size <= max_points:
        return [round(float(x), 3) for x in valid]
    # Trim extreme >99.5th percentile outliers only for violin shape readability,
    # keeping deterministic quantile spacing across the full distribution.
    sorted_vals = np.sort(valid)
    idx = np.linspace(0, sorted_vals.size - 1, max_points, dtype=int)
    return [round(float(x), 3) for x in sorted_vals[idx]]


def _factorize_column(
    series: pd.Series, fill: str = "Unknown"
) -> tuple[np.ndarray, list[str]]:
    """Return compact integer codes and string labels without materializing N Python strings."""
    if isinstance(series.dtype, pd.CategoricalDtype):
        codes = series.cat.codes.to_numpy(dtype=np.int32, copy=False)
        cats = [str(c) for c in series.cat.categories]
        if (codes < 0).any():
            if fill in cats:
                fill_idx = cats.index(fill)
            else:
                fill_idx = len(cats)
                cats.append(fill)
            codes = np.where(codes >= 0, codes, fill_idx)
        return codes, cats
    raw_codes, uniques = pd.factorize(series, sort=False)
    cats = [str(u) for u in uniques]
    codes = raw_codes.astype(np.int32, copy=False)
    if (codes < 0).any():
        if fill in cats:
            fill_idx = cats.index(fill)
        else:
            fill_idx = len(cats)
            cats.append(fill)
        codes = np.where(codes >= 0, codes, fill_idx)
    return codes, cats


def _build_group_distributions(
    df: pd.DataFrame,
    group_col: str | None,
    metric_arrays: dict[str, np.ndarray | None],
) -> dict[str, Any] | None:
    if not group_col or group_col not in df.columns:
        return None
    codes, cats = _factorize_column(df[group_col], fill="Unknown")
    n_cats = len(cats)
    if n_cats == 0:
        return None

    counts = np.bincount(codes, minlength=n_cats)
    present_codes = [c for c in range(n_cats) if counts[c] > 0]
    if not present_codes:
        return None

    # Cap at 30 groups so giant cohorts don't bloat JSON
    if len(present_codes) > 30:
        present_codes.sort(key=lambda c: int(counts[c]), reverse=True)
        selected_codes = present_codes[:30]
    else:
        selected_codes = sorted(present_codes, key=lambda c: cats[c])

    unique_groups = [cats[c] for c in selected_codes]

    # Single-pass O(N) partition of row indices by group code
    order = np.argsort(codes, kind="mergesort")
    ends = np.cumsum(counts)
    starts = np.empty_like(ends)
    starts[0] = 0
    if n_cats > 1:
        starts[1:] = ends[:-1]

    group_indices = {cats[c]: order[starts[c] : ends[c]] for c in selected_codes}

    out: dict[str, Any] = {
        "group_col": group_col,
        "groups": unique_groups,
        "metrics": {},
    }
    for m_key, arr in metric_arrays.items():
        if arr is None:
            continue
        per_group = {}
        for g in unique_groups:
            vals = arr[group_indices[g]]
            valid = vals[np.isfinite(vals)]
            n_valid = valid.size
            if n_valid == 0:
                continue
            # Sort once: compute quartiles AND evenly-spaced violin sample from sorted array
            sorted_vals = np.sort(valid)
            q1 = float(sorted_vals[int(0.25 * (n_valid - 1))])
            med = float(sorted_vals[int(0.50 * (n_valid - 1))])
            q3 = float(sorted_vals[int(0.75 * (n_valid - 1))])
            if n_valid <= 300:
                samples = np.round(sorted_vals.astype(np.float64), 3).tolist()
            else:
                idx = np.linspace(0, n_valid - 1, 300, dtype=int)
                samples = np.round(sorted_vals[idx].astype(np.float64), 3).tolist()
            per_group[g] = {
                "n": int(n_valid),
                "median": _safe_float(med),
                "q1": _safe_float(q1),
                "q3": _safe_float(q3),
                "samples": samples,
            }
        if per_group:
            out["metrics"][m_key] = per_group
    return out


def _build_area_vs_counts(
    area: np.ndarray | None,
    counts: np.ndarray | None,
    area_unit: str,
) -> dict[str, Any] | None:
    if area is None or counts is None:
        return None
    mask = np.isfinite(area) & np.isfinite(counts) & (area > 0) & (counts > 0)
    a = area[mask]
    c = counts[mask]
    if a.size < 10:
        return None

    # Linear 2D histogram capped at 99th percentile for clean visualization
    a_max = float(np.percentile(a, 99))
    c_max = float(np.percentile(c, 99))
    a_min = max(0.0, float(np.percentile(a, 0.5)))
    c_min = max(0.0, float(np.percentile(c, 0.5)))

    nbins = 60
    lin_z, lin_x, lin_y = np.histogram2d(
        a,
        c,
        bins=nbins,
        range=[[a_min, max(a_max, a_min + 1)], [c_min, max(c_max, c_min + 1)]],
    )

    # Log10 2D histogram
    la = np.log10(a)
    lc = np.log10(c)
    log_z, log_x, log_y = np.histogram2d(
        la,
        lc,
        bins=nbins,
        range=[
            [float(np.percentile(la, 0.2)), float(np.percentile(la, 99.8))],
            [float(np.percentile(lc, 0.2)), float(np.percentile(lc, 99.8))],
        ],
    )

    # Quadrant summary using median area & median counts as natural split
    med_a = float(np.median(a))
    med_c = float(np.median(c))
    q1_a, q3_a = np.percentile(a, [25, 75])
    q1_c, q3_c = np.percentile(c, [25, 75])
    density_100 = (c / a) * 100.0
    med_density = float(np.median(density_100))

    return {
        "n_cells": int(a.size),
        "area_unit": area_unit,
        "median_area": _safe_float(med_a, 2),
        "median_counts": _safe_float(med_c, 1),
        "p99_area": _safe_float(a_max, 2),
        "p99_counts": _safe_float(c_max, 1),
        "median_density_100": _safe_float(med_density, 2),
        "quadrant_thresholds": {
            "low_area": _safe_float(q1_a, 2),
            "high_area": _safe_float(q3_a, 2),
            "low_counts": _safe_float(q1_c, 1),
            "high_counts": _safe_float(q3_c, 1),
        },
        "linear": {
            "x_edges": [round(float(x), 2) for x in lin_x],
            "y_edges": [round(float(y), 2) for y in lin_y],
            # Transpose so z[y_idx][x_idx] matches Plotly heatmap convention
            "z": lin_z.T.astype(int).tolist(),
        },
        "log10": {
            "x_edges": [round(float(x), 4) for x in log_x],
            "y_edges": [round(float(y), 4) for y in log_y],
            "z": log_z.T.astype(int).tolist(),
        },
    }


def _build_fov_summary(
    df: pd.DataFrame,
    coords: np.ndarray | None,
    cols: dict[str, str | None],
    slide_col: str | None,
    sample_col: str | None,
) -> dict[str, Any] | None:
    fov_col = cols.get("fov")
    if not fov_col or fov_col not in df.columns or coords is None:
        return None
    n_total = len(df)
    if len(coords) != n_total or n_total == 0:
        return None

    fov_codes, fov_cats = _factorize_column(df[fov_col], fill="Unknown")
    if slide_col and slide_col in df.columns:
        slide_codes, slide_cats = _factorize_column(df[slide_col], fill="All")
    else:
        slide_codes = np.zeros(n_total, dtype=np.int32)
        slide_cats = ["All"]

    if sample_col and sample_col in df.columns:
        sample_codes, sample_cats = _factorize_column(df[sample_col], fill="All")
    else:
        sample_codes = np.zeros(n_total, dtype=np.int32)
        sample_cats = ["All"]

    n_fov_cats = max(1, len(fov_cats))
    pair_keys = slide_codes.astype(np.int64) * n_fov_cats + fov_codes.astype(np.int64)
    order = np.argsort(pair_keys, kind="mergesort")
    sorted_keys = pair_keys[order]
    boundaries = np.flatnonzero(np.diff(sorted_keys)) + 1
    starts = np.concatenate(([0], boundaries))
    ends = np.concatenate((boundaries, [n_total]))

    x_all = np.asarray(coords[:, 0], dtype=np.float64)[order]
    y_all = np.asarray(coords[:, 1], dtype=np.float64)[order]
    sample_ordered = sample_codes[order]
    n_sample_cats = max(1, len(sample_cats))

    counts_col = cols.get("total_counts")
    genes_col = cols.get("n_genes")
    area_col = cols.get("area_um2")
    neg_col = cols.get("negprobes")
    unassigned_col = cols.get("unassigned")

    counts_all = _to_numeric(df[counts_col])[order] if counts_col else None
    genes_all = _to_numeric(df[genes_col])[order] if genes_col else None
    area_all = _to_numeric(df[area_col])[order] if area_col else None
    neg_all = _to_numeric(df[neg_col])[order] if neg_col else None
    unassigned_all = _to_numeric(df[unassigned_col])[order] if unassigned_col else None

    rows: list[dict[str, Any]] = []
    for s_idx, e_idx in zip(starts, ends):
        n_cells = int(e_idx - s_idx)
        if n_cells == 0:
            continue
        pkey = int(sorted_keys[s_idx])
        s_code = pkey // n_fov_cats
        f_code = pkey % n_fov_cats

        xs = x_all[s_idx:e_idx]
        ys = y_all[s_idx:e_idx]
        x_min, x_max = float(np.min(xs)), float(np.max(xs))
        y_min, y_max = float(np.min(ys)), float(np.max(ys))
        x_pad = max((x_max - x_min) * 0.05, 1e-6)
        y_pad = max((y_max - y_min) * 0.05, 1e-6)
        border_mask = (
            (xs <= x_min + x_pad)
            | (xs >= x_max - x_pad)
            | (ys <= y_min + y_pad)
            | (ys >= y_max - y_pad)
        )

        mode_sample_code = int(
            np.bincount(sample_ordered[s_idx:e_idx], minlength=n_sample_cats).argmax()
        )

        row: dict[str, Any] = {
            "slide": slide_cats[s_code],
            "fov": fov_cats[f_code],
            "sample": sample_cats[mode_sample_code],
            "n_cells": n_cells,
            "x": round(float(np.mean(xs)), 2),
            "y": round(float(np.mean(ys)), 2),
            "x_min": round(x_min, 2),
            "x_max": round(x_max, 2),
            "y_min": round(y_min, 2),
            "y_max": round(y_max, 2),
            "pct_approx_border": round(float(100.0 * np.mean(border_mask)), 2),
            "median_counts": (
                _safe_float(np.nanmedian(counts_all[s_idx:e_idx]), 1)
                if counts_all is not None
                else None
            ),
            "median_genes": (
                _safe_float(np.nanmedian(genes_all[s_idx:e_idx]), 1)
                if genes_all is not None
                else None
            ),
            "median_area": (
                _safe_float(np.nanmedian(area_all[s_idx:e_idx]), 1)
                if area_all is not None
                else None
            ),
            "mean_negprobes": (
                _safe_float(np.nanmean(neg_all[s_idx:e_idx]), 3)
                if neg_all is not None
                else None
            ),
            "neg_rate_pct": (
                _safe_float(100.0 * np.nanmean(neg_all[s_idx:e_idx] > 0), 2)
                if neg_all is not None
                else None
            ),
            "mean_unassigned": (
                _safe_float(np.nanmean(unassigned_all[s_idx:e_idx]), 3)
                if unassigned_all is not None
                else None
            ),
            "neighbor_zscore": None,
            "is_outlier": False,
        }
        rows.append(row)

    # Compute FOV-to-neighbor Z-score per slide using k=8 spatial nearest FOVs
    by_slide: dict[str, list[int]] = {}
    for idx, r in enumerate(rows):
        by_slide.setdefault(r["slide"], []).append(idx)

    for slide_val, indices in by_slide.items():
        valid_idx = [i for i in indices if rows[i]["median_counts"] is not None]
        if len(valid_idx) < 4:
            continue
        pts = np.array(
            [[rows[i]["x"], rows[i]["y"]] for i in valid_idx], dtype=np.float64
        )
        vals = np.array([rows[i]["median_counts"] for i in valid_idx], dtype=np.float64)
        k = min(9, len(valid_idx))  # self + up to 8 neighbors
        tree = cKDTree(pts)
        _, nbrs = tree.query(pts, k=k)
        for pos, row_idx in enumerate(valid_idx):
            nbr_indices = [n for n in np.atleast_1d(nbrs[pos]) if n != pos]
            if not nbr_indices:
                continue
            nbr_vals = vals[nbr_indices]
            std = float(np.std(nbr_vals))
            if std > 1e-9:
                z = (vals[pos] - float(np.mean(nbr_vals))) / std
                rows[row_idx]["neighbor_zscore"] = round(float(z), 2)
                rows[row_idx]["is_outlier"] = bool(abs(float(z)) >= 2.0)
            else:
                rows[row_idx]["neighbor_zscore"] = 0.0

    outlier_count = sum(1 for r in rows if r["is_outlier"])
    return {
        "n_fovs": len(rows),
        "n_outliers": outlier_count,
        "has_negprobes": neg_col is not None,
        "has_unassigned": unassigned_col is not None,
        "fovs": rows,
    }


def compute_qc_summary(
    store,
    eff_cfg: dict[str, Any],
    slide: str = "All",
) -> dict[str, Any]:
    """Compute a lean, multi-platform post-filter QC summary from store.obs_df."""
    obs_df = store.obs_df
    slide_col = eff_cfg.get("slide_col")
    sample_col = eff_cfg.get("sample_col")
    spatial_key = eff_cfg.get("spatial_key")

    available_slides = (
        sorted(obs_df[slide_col].dropna().astype(str).unique().tolist())
        if slide_col and slide_col in obs_df.columns
        else []
    )

    # Filter to selected slide if requested
    if slide and slide != "All" and slide_col and slide_col in obs_df.columns:
        mask = obs_df[slide_col].astype(str).to_numpy() == str(slide)
        df = obs_df.iloc[mask]
    else:
        mask = None
        df = obs_df

    cols = resolve_columns(df)

    # Extract numeric arrays safely
    counts = _to_numeric(df[cols["total_counts"]]) if cols["total_counts"] else None
    n_genes = _to_numeric(df[cols["n_genes"]]) if cols["n_genes"] else None
    area = _to_numeric(df[cols["area_um2"]]) if cols["area_um2"] else None
    area_unit = (
        "µm²" if (cols["area_um2"] and "um" in cols["area_um2"].lower()) else "px"
    )
    nuc_area = _to_numeric(df[cols["nucleus_area"]]) if cols["nucleus_area"] else None
    aspect = _to_numeric(df[cols["aspect_ratio"]]) if cols["aspect_ratio"] else None
    negprobes = _to_numeric(df[cols["negprobes"]]) if cols["negprobes"] else None
    falsecode = _to_numeric(df[cols["falsecode"]]) if cols["falsecode"] else None
    pct_ctrl = _to_numeric(df[cols["pct_control"]]) if cols["pct_control"] else None
    unassigned = _to_numeric(df[cols["unassigned"]]) if cols["unassigned"] else None

    # Derived metrics
    genes_per_tx = None
    if counts is not None and n_genes is not None:
        with np.errstate(divide="ignore", invalid="ignore"):
            genes_per_tx = np.where(counts > 0, n_genes / counts, np.nan)

    # Nucleus-to-cell area ratio (auto-align units if nucleus_area is in px while Area.um2 is µm²)
    nuc_ratio = None
    if nuc_area is not None and area is not None:
        denom = area
        if cols["area_px"] and cols["area_px"] != cols["area_um2"]:
            med_nuc = (
                np.nanmedian(nuc_area[nuc_area > 0]) if np.any(nuc_area > 0) else 0
            )
            med_um2 = np.nanmedian(area[area > 0]) if np.any(area > 0) else 1
            if med_nuc > med_um2 * 1.2:
                denom = _to_numeric(df[cols["area_px"]])
        with np.errstate(divide="ignore", invalid="ignore"):
            raw_ratio = np.where(denom > 0, nuc_area / denom, np.nan)
            nuc_ratio = np.where(
                (raw_ratio >= 0) & (raw_ratio <= 1.5), raw_ratio, np.nan
            )

    log2_aspect = None
    if aspect is not None:
        with np.errstate(divide="ignore", invalid="ignore"):
            log2_aspect = np.where(aspect > 0, np.log2(aspect), np.nan)

    tx_density_100 = None
    log2_tx_density = None
    if counts is not None and area is not None:
        with np.errstate(divide="ignore", invalid="ignore"):
            tx_density_100 = np.where(area > 0, (counts / area) * 100.0, np.nan)
            log2_tx_density = np.where(
                (area > 0) & (counts > 0), np.log2(counts / area), np.nan
            )

    metrics = {
        "total_counts": _compute_stats(counts, "Total Transcripts", "counts")
        if counts is not None
        else None,
        "n_genes": _compute_stats(n_genes, "Unique Genes", "genes")
        if n_genes is not None
        else None,
        "genes_per_transcript": _compute_stats(
            genes_per_tx, "Genes-to-Transcripts Ratio", "ratio"
        )
        if genes_per_tx is not None
        else None,
        "area_um2": _compute_stats(area, f"Cell Area ({area_unit})", area_unit)
        if area is not None
        else None,
        "nucleus_area": _compute_stats(nuc_area, "Nucleus Area", area_unit)
        if nuc_area is not None
        else None,
        "nucleus_ratio": _compute_stats(nuc_ratio, "Nucleus-to-Cell Ratio", "ratio")
        if nuc_ratio is not None
        else None,
        "log2_aspect_ratio": _compute_stats(log2_aspect, "log2(Aspect Ratio)", "log2")
        if log2_aspect is not None
        else None,
        "transcript_density_100um2": _compute_stats(
            tx_density_100, f"Transcript Density (per 100 {area_unit})", f"/{area_unit}"
        )
        if tx_density_100 is not None
        else None,
        "log2_transcript_density": _compute_stats(
            log2_tx_density, f"log2(Transcripts / {area_unit})", "log2"
        )
        if log2_tx_density is not None
        else None,
        "negprobes": _compute_stats(negprobes, "Negative Control Probes", "counts")
        if negprobes is not None
        else None,
        "falsecode": _compute_stats(falsecode, "Falsecode / Blank Probes", "counts")
        if falsecode is not None
        else None,
        "pct_control": _compute_stats(pct_ctrl, "% Control Counts", "%")
        if pct_ctrl is not None
        else None,
        "unassigned": _compute_stats(unassigned, "Unassigned Transcripts", "")
        if unassigned is not None
        else None,
    }

    # Estimate false discovery rate (%) from negative control probes vs total transcripts
    estimated_fdr_pct = None
    if negprobes is not None and counts is not None:
        mean_counts = float(np.nanmean(counts))
        mean_neg = float(np.nanmean(negprobes))
        if mean_counts > 0:
            # Conservative cell-level control-to-total ratio (%)
            estimated_fdr_pct = round(100.0 * (mean_neg / mean_counts), 3)

    seg_counts = None
    if cols["segmentation"] and cols["segmentation"] in df.columns:
        vc = as_str_series(df[cols["segmentation"]]).value_counts()
        seg_counts = {str(k): int(v) for k, v in vc.items()}

    probes = {
        "negprobes": metrics["negprobes"],
        "falsecode": metrics["falsecode"],
        "pct_control": metrics["pct_control"],
        "estimated_fdr_pct": estimated_fdr_pct,
        "unassigned": metrics["unassigned"],
        "segmentation_counts": seg_counts,
    }

    dist_arrays = {
        "total_counts": counts,
        "n_genes": n_genes,
        "genes_per_transcript": genes_per_tx,
        "area_um2": area,
        "nucleus_ratio": nuc_ratio,
        "log2_aspect_ratio": log2_aspect,
        "transcript_density_100um2": tx_density_100,
        "log2_transcript_density": log2_tx_density,
        "negprobes": negprobes,
    }
    by_slide = _build_group_distributions(df, slide_col, dist_arrays)
    by_sample = _build_group_distributions(df, sample_col, dist_arrays)

    area_vs_counts = _build_area_vs_counts(area, counts, area_unit)

    # Spatial coordinates for per-FOV map
    coords = None
    if (
        spatial_key
        and store.zarr_store is not None
        and "obsm" in store.zarr_store
        and spatial_key in store.zarr_store["obsm"]
    ):
        try:
            full_coords = store.zarr_store["obsm"][spatial_key][:]
            coords = full_coords[mask] if mask is not None else full_coords
        except Exception as e:
            logger.warning(f"Could not read obsm/{spatial_key} for FOV QC: {e}")

    fov_summary = _build_fov_summary(df, coords, cols, slide_col, sample_col)

    return {
        "slide": slide,
        "n_cells": int(len(df)),
        "total_postfilter_cells": int(len(obs_df)),
        "n_genes_panel": int(len(store.var_df)) if store.var_df is not None else 0,
        "available_slides": available_slides,
        "area_unit": area_unit,
        "detected_columns": cols,
        "metrics": metrics,
        "probes": probes,
        "distributions": {
            "by_slide": by_slide,
            "by_sample": by_sample,
        },
        "area_vs_counts": area_vs_counts,
        "fov_summary": fov_summary,
    }


def _resolve_cluster_column(
    obs_df: pd.DataFrame,
    eff_cfg: dict[str, Any],
    n: str = "",
    r: str = "",
) -> str | None:
    """Resolve the active clustering/annotation column for Cluster-Loss Sanity Check."""
    if n and r:
        for ann in eff_cfg.get("dynamic_annotations") or []:
            prefix = ann.get("prefix")
            if prefix:
                for cand in (f"named_{prefix}_n{n}_r{r}", f"{prefix}_n{n}_r{r}"):
                    if cand in obs_df.columns:
                        return cand
    primary = eff_cfg.get("primary_annotation")
    if primary and primary in obs_df.columns:
        return primary
    for col in obs_df.columns:
        if col.startswith(("named_leiden", "leiden")):
            return col
    return None


def _resolve_umap_coords(
    store,
    embedding: str = "",
) -> tuple[str | None, np.ndarray | None]:
    """Read 2D UMAP/embedding coordinates from obsm if available."""
    if store.zarr_store is None or "obsm" not in store.zarr_store:
        return None, None
    obsm = store.zarr_store["obsm"]
    candidates = []
    if embedding and embedding != "none":
        candidates.append(embedding)
    try:
        keys = [k for k in obsm.keys() if not k.startswith("_")]
    except Exception:
        keys = []
    for k in keys:
        if "umap" in k.lower() and k not in candidates:
            candidates.append(k)
    for key in candidates:
        if key in obsm:
            try:
                arr = obsm[key][:]
                if arr.ndim == 2 and arr.shape[1] >= 2:
                    return key, arr[:, :2]
            except Exception as e:
                logger.warning(f"Could not load obsm/{key}: {e}")
    return None, None


def _metric_bounds(
    arr: np.ndarray | None, is_int: bool = False
) -> dict[str, Any] | None:
    if arr is None:
        return None
    valid = arr[np.isfinite(arr)]
    if valid.size == 0:
        return None
    med = float(np.median(valid))
    mad = float(np.median(np.abs(valid - med))) * 1.4826
    lo = float(np.min(valid))
    hi = float(np.max(valid))
    p99 = float(np.percentile(valid, 99))
    rnd = (lambda v: int(round(v))) if is_int else (lambda v: round(float(v), 2))
    return {
        "min": rnd(lo),
        "max": rnd(hi),
        "p99": rnd(p99),
        "median": rnd(med),
        "mad3_low": rnd(max(lo, med - 3.0 * mad)),
        "mad3_high": rnd(min(hi, med + 3.0 * mad)),
        "mad5_low": rnd(max(lo, med - 5.0 * mad)),
        "mad5_high": rnd(min(hi, med + 5.0 * mad)),
    }


def compute_qc_interactive(
    store,
    eff_cfg: dict[str, Any],
    slide: str = "All",
    n: str = "",
    r: str = "",
    embedding: str = "",
    max_points: int = 150000,
) -> dict[str, Any]:
    """Return compact columnar numeric arrays for client-side interactive QC sliders."""
    obs_df = store.obs_df
    slide_col = eff_cfg.get("slide_col")
    spatial_key = eff_cfg.get("spatial_key")

    if slide and slide != "All" and slide_col and slide_col in obs_df.columns:
        slide_mask = obs_df[slide_col].astype(str).to_numpy() == str(slide)
        row_indices = np.flatnonzero(slide_mask)
    else:
        row_indices = np.arange(len(obs_df))

    total_cells = int(len(row_indices))
    sampled = False
    if total_cells > max_points:
        # Deterministic evenly-spaced sample for 500k+ datasets
        take = np.linspace(0, total_cells - 1, max_points, dtype=int)
        row_indices = row_indices[take]
        sampled = True

    df = obs_df.iloc[row_indices]
    cols = resolve_columns(df)

    # Spatial coordinates
    x_arr = None
    y_arr = None
    if (
        spatial_key
        and store.zarr_store is not None
        and "obsm" in store.zarr_store
        and spatial_key in store.zarr_store["obsm"]
    ):
        try:
            coords = store.zarr_store["obsm"][spatial_key][:][row_indices]
            x_arr = np.round(coords[:, 0].astype(np.float64), 1).tolist()
            y_arr = np.round(coords[:, 1].astype(np.float64), 1).tolist()
        except Exception as e:
            logger.warning(f"Could not read spatial coords for interactive QC: {e}")

    # UMAP coordinates
    umap_key, full_umap = _resolve_umap_coords(store, embedding=embedding)
    umap_x = None
    umap_y = None
    if full_umap is not None and len(full_umap) == len(obs_df):
        sub_umap = full_umap[row_indices]
        umap_x = np.round(sub_umap[:, 0].astype(np.float64), 2).tolist()
        umap_y = np.round(sub_umap[:, 1].astype(np.float64), 2).tolist()

    # Numeric QC arrays (rounded compactly)
    counts = _to_numeric(df[cols["total_counts"]]) if cols["total_counts"] else None
    n_genes = _to_numeric(df[cols["n_genes"]]) if cols["n_genes"] else None
    area = _to_numeric(df[cols["area_um2"]]) if cols["area_um2"] else None
    area_unit = (
        "µm²" if (cols["area_um2"] and "um" in cols["area_um2"].lower()) else "px"
    )
    negprobes = _to_numeric(df[cols["negprobes"]]) if cols["negprobes"] else None

    density = None
    if counts is not None and area is not None:
        with np.errstate(divide="ignore", invalid="ignore"):
            density = np.where(area > 0, (counts / area) * 100.0, 0.0)

    # Integer-encoded cluster column
    cluster_col = _resolve_cluster_column(df, eff_cfg, n=n, r=r)
    cluster_idx = None
    cluster_names = None
    if cluster_col and cluster_col in df.columns:
        cat = pd.Categorical(as_str_series(df[cluster_col]))
        cluster_names = [str(c) for c in cat.categories.tolist()]
        cluster_idx = cat.codes.astype(int).tolist()

    # Integer-encoded slide column
    slide_idx = None
    slide_names = None
    if slide_col and slide_col in df.columns:
        s_cat = pd.Categorical(as_str_series(df[slide_col], "All"))
        slide_names = [str(s) for s in s_cat.categories.tolist()]
        slide_idx = s_cat.codes.astype(int).tolist()

    def _to_int_list(arr: np.ndarray | None) -> list[int] | None:
        if arr is None:
            return None
        return np.nan_to_num(arr, nan=0.0).round().astype(int).tolist()

    def _to_float_list(arr: np.ndarray | None, decimals: int = 1) -> list[float] | None:
        if arr is None:
            return None
        return np.round(np.nan_to_num(arr, nan=0.0), decimals).tolist()

    return {
        "slide": slide,
        "total_cells": total_cells,
        "n_points": int(len(df)),
        "sampled": sampled,
        "area_unit": area_unit,
        "cluster_col": cluster_col,
        "umap_key": umap_key,
        "detected_columns": {
            "total_counts": cols["total_counts"],
            "n_genes": cols["n_genes"],
            "area": cols["area_um2"],
            "neg_probes": cols["negprobes"],
            "slide": slide_col,
            "cluster": cluster_col,
        },
        "bounds": {
            "total_counts": _metric_bounds(counts, is_int=True),
            "n_genes": _metric_bounds(n_genes, is_int=True),
            "area": _metric_bounds(area, is_int=False),
            "neg_probes": _metric_bounds(negprobes, is_int=True),
            "density": _metric_bounds(density, is_int=False),
        },
        "x": x_arr,
        "y": y_arr,
        "umap_x": umap_x,
        "umap_y": umap_y,
        "total_counts": _to_int_list(counts),
        "n_genes": _to_int_list(n_genes),
        "area": _to_float_list(area, 1),
        "neg_probes": _to_int_list(negprobes),
        "density": _to_float_list(density, 1),
        "cluster_idx": cluster_idx,
        "cluster_names": cluster_names,
        "slide_idx": slide_idx,
        "slide_names": slide_names,
    }


def evaluate_qc_export_ids(
    store,
    eff_cfg: dict[str, Any],
    req,
) -> dict[str, Any]:
    """Evaluate interactive QC thresholds server-side on all cells and return IDs."""
    obs_df = store.obs_df
    slide_col = eff_cfg.get("slide_col")

    if req.slide and req.slide != "All" and slide_col and slide_col in obs_df.columns:
        df = obs_df[obs_df[slide_col].astype(str) == str(req.slide)]
    else:
        df = obs_df

    cols = resolve_columns(df)
    n = len(df)
    flagged = np.zeros(n, dtype=bool)

    counts = _to_numeric(df[cols["total_counts"]]) if cols["total_counts"] else None
    n_genes = _to_numeric(df[cols["n_genes"]]) if cols["n_genes"] else None
    area = _to_numeric(df[cols["area_um2"]]) if cols["area_um2"] else None
    negprobes = _to_numeric(df[cols["negprobes"]]) if cols["negprobes"] else None

    if counts is not None:
        if req.min_counts is not None:
            flagged |= counts < req.min_counts
        if req.max_counts is not None:
            flagged |= counts > req.max_counts
    if n_genes is not None and req.min_genes is not None:
        flagged |= n_genes < req.min_genes
    if area is not None:
        if req.min_area is not None:
            flagged |= area < req.min_area
        if req.max_area is not None:
            flagged |= area > req.max_area
    if negprobes is not None and req.max_neg_probes is not None:
        flagged |= negprobes > req.max_neg_probes
    if counts is not None and area is not None and req.min_density is not None:
        with np.errstate(divide="ignore", invalid="ignore"):
            density = np.where(area > 0, (counts / area) * 100.0, 0.0)
        flagged |= density < req.min_density

    cell_ids = df.index.astype(str).to_numpy()
    if req.mode == "kept":
        selected_ids = cell_ids[~flagged].tolist()
    else:
        selected_ids = cell_ids[flagged].tolist()

    return {
        "slide": req.slide,
        "mode": req.mode,
        "total_cells": int(n),
        "n_flagged": int(np.sum(flagged)),
        "n_kept": int(np.sum(~flagged)),
        "thresholds": {
            "min_counts": req.min_counts,
            "max_counts": req.max_counts,
            "min_genes": req.min_genes,
            "min_area": req.min_area,
            "max_area": req.max_area,
            "max_neg_probes": req.max_neg_probes,
            "min_density": req.min_density,
        },
        "cell_ids": selected_ids,
    }


def _read_zarr_col(group, col_name: str):
    """Safely read a Zarr dataframe column (plain array or categorical group)."""
    import zarr

    item = group[col_name]
    if isinstance(item, zarr.Array):
        vals = item[:]
        if len(vals) > 0 and isinstance(vals[0], bytes):
            return [v.decode("utf-8") for v in vals]
        return vals
    if isinstance(item, zarr.Group) and "codes" in item and "categories" in item:
        codes = item["codes"][:]
        cats = [
            c.decode("utf-8") if isinstance(c, bytes) else str(c)
            for c in item["categories"][:]
        ]
        return [cats[c] if 0 <= c < len(cats) else "Unknown" for c in codes]
    return None


def _classify_gene_category(gene_name: str, raw_feature_type: str | None) -> str:
    """Map a gene name + optional feature_type to a clean QC probe category."""
    ft_low = (raw_feature_type or "").strip().lower()
    g_low = gene_name.strip().lower()

    if "falsecode" in ft_low or "blank" in ft_low or "unassigned" in ft_low:
        return "Falsecode / Blank"
    if "systemcontrol" in ft_low or "system_control" in ft_low:
        return "System Control"
    if "neg" in ft_low or "control" in ft_low:
        return "Negative Control"
    if "custom" in ft_low or "add-on" in ft_low:
        return "Custom Panel"

    if (
        g_low.startswith("negative")
        or g_low.startswith("negprb")
        or g_low.startswith("negcontrol")
        or g_low.startswith("neg_control")
    ):
        return "Negative Control"
    if g_low.startswith("systemcontrol") or g_low.startswith("system_control"):
        return "System Control"
    if (
        g_low.startswith("falsecode")
        or g_low.startswith("blank")
        or g_low.startswith("deprecated")
        or g_low.startswith("unassigned")
    ):
        return "Falsecode / Blank"

    return "Pre-designed Genes"


def compute_qc_genes(store, eff_cfg: dict) -> dict[str, Any]:
    """Compute per-gene counts, ranks (1 = highest), and probe categories for /qc."""
    import zarr

    zarr_store = store.zarr_store
    if zarr_store is None or store.var_df is None:
        return {
            "metric_label": "Transcript Counts",
            "metric_source": "unavailable",
            "n_genes": 0,
            "total_sum": 0,
            "categories": [],
            "genes": [],
        }

    raw_names = [
        g.decode("utf-8") if isinstance(g, bytes) else str(g)
        for g in store.var_df.index
    ]
    n_var = len(raw_names)
    var_group = zarr_store["var"]
    var_cols = list(var_group.attrs.get("column-order", []))
    var_cols_lower = {c.lower(): c for c in var_cols}

    # 1. Read optional feature_type / category column from /var
    raw_feature_types = None
    for cand in [
        "feature_type",
        "feature_types",
        "codeword_category",
        "gene_category",
        "category",
        "panel",
    ]:
        if cand in var_cols_lower:
            try:
                raw_feature_types = _read_zarr_col(var_group, var_cols_lower[cand])
            except Exception as exc:
                logger.warning(f"Could not read var/{var_cols_lower[cand]}: {exc}")
            break

    # Exclude synthetic non-gene rows (e.g., Signature, TF, Pathway) if present
    non_gene_types = {"signature", "tf", "pathway", "regulon", "gsva", "module"}
    keep_mask = np.ones(n_var, dtype=bool)
    if raw_feature_types is not None and len(raw_feature_types) == n_var:
        for i, ft in enumerate(raw_feature_types):
            if str(ft).strip().lower() in non_gene_types:
                keep_mask[i] = False

    # 2. Resolve per-gene counts (prefer /var total_counts; fast CSC indptr fallback)
    counts_arr = None
    metric_label = "Transcript Counts"
    metric_source = "var_total_counts"

    def _is_valid_gene_counts(arr: np.ndarray) -> bool:
        finite = arr[np.isfinite(arr)]
        if finite.size == 0:
            return False
        if float(np.min(finite)) < 0.0 or float(np.max(finite)) <= 0.0:
            return False
        # Reject constant columns (e.g. n_cells_by_counts computed on a dense scaled matrix)
        if finite.size > 1 and float(np.max(finite)) == float(np.min(finite)):
            return False
        return True

    for cand in [
        "total_counts",
        "n_counts",
        "transcript_counts",
        "gene_counts",
        "counts",
        "sum",
    ]:
        if cand in var_cols_lower:
            try:
                vals = _read_zarr_col(var_group, var_cols_lower[cand])
                if vals is not None and len(vals) == n_var:
                    arr = np.asarray(vals, dtype=np.float64)
                    if _is_valid_gene_counts(arr):
                        counts_arr = arr
                        metric_label = "Transcript Counts"
                        metric_source = f"var/{var_cols_lower[cand]}"
                        break
                    logger.warning(
                        f"Ignoring invalid var/{var_cols_lower[cand]} "
                        f"(negative, zero, or constant); falling back."
                    )
            except Exception as exc:
                logger.warning(f"Could not read var/{var_cols_lower[cand]}: {exc}")

    if counts_arr is None:
        for cand in ["n_cells_by_counts", "n_cells"]:
            if cand in var_cols_lower:
                try:
                    vals = _read_zarr_col(var_group, var_cols_lower[cand])
                    if vals is not None and len(vals) == n_var:
                        arr = np.asarray(vals, dtype=np.float64)
                        if _is_valid_gene_counts(arr):
                            counts_arr = arr
                            metric_label = "Expressing Cells (Non-Zero)"
                            metric_source = f"var/{var_cols_lower[cand]}"
                            break
                        logger.warning(
                            f"Ignoring invalid var/{var_cols_lower[cand]} "
                            f"(negative, zero, or constant); falling back."
                        )
                except Exception as exc:
                    logger.warning(f"Could not read var/{var_cols_lower[cand]}: {exc}")

    if counts_arr is None:
        try:
            x_node = zarr_store["X"]
            if isinstance(x_node, zarr.Group) and "indptr" in x_node:
                enc = str(x_node.attrs.get("encoding-type", "")).lower()
                indptr = np.asarray(x_node["indptr"][:], dtype=np.int64)
                if "csc" in enc and len(indptr) == n_var + 1:
                    # O(n_genes) ~54 KB read: exact non-zero expressing cells per gene
                    counts_arr = np.diff(indptr).astype(np.float64)
                    metric_label = "Expressing Cells (Non-Zero)"
                    metric_source = "csc_indptr"
                elif "csr" in enc and "indices" in x_node:
                    indices = x_node["indices"][:]
                    counts_arr = np.bincount(indices, minlength=n_var).astype(
                        np.float64
                    )
                    metric_label = "Expressing Cells (Non-Zero)"
                    metric_source = "csr_indices"
            elif isinstance(x_node, zarr.Array):
                # Chunk-wise sum along axis 0 for dense arrays
                total = np.zeros(n_var, dtype=np.float64)
                step = max(1, x_node.chunks[0] if x_node.chunks else 2048)
                for start in range(0, x_node.shape[0], step):
                    block = x_node[start : start + step, :]
                    total += np.nansum(block, axis=0)
                counts_arr = total
                metric_label = "Total Expression"
                metric_source = "dense_sum"
        except Exception as exc:
            logger.warning(f"Failed computing gene counts from X: {exc}")

    if counts_arr is None:
        counts_arr = np.zeros(n_var, dtype=np.float64)
        metric_source = "fallback_zeros"

    counts_arr = np.nan_to_num(counts_arr, nan=0.0, posinf=0.0, neginf=0.0)

    # 3. Build filtered gene records, sort descending by count (Rank 1 = highest)
    records = []
    for i in range(n_var):
        if not keep_mask[i]:
            continue
        ft_val = (
            str(raw_feature_types[i])
            if raw_feature_types is not None and i < len(raw_feature_types)
            else None
        )
        cat = _classify_gene_category(raw_names[i], ft_val)
        val = int(round(float(counts_arr[i])))
        records.append((raw_names[i], val, cat))

    # Sort descending by count, tie-break alphabetically by gene name
    records.sort(key=lambda r: (-r[1], r[0]))

    genes_out = [
        {
            "gene": name,
            "total_counts": cnt,
            "rank": idx + 1,
            "category": cat,
        }
        for idx, (name, cnt, cat) in enumerate(records)
    ]

    # Category summaries
    cat_buckets: dict[str, list[int]] = {}
    for _, cnt, cat in records:
        cat_buckets.setdefault(cat, []).append(cnt)

    cat_order = [
        "Pre-designed Genes",
        "Custom Panel",
        "Negative Control",
        "System Control",
        "Falsecode / Blank",
    ]
    ordered_cats = [c for c in cat_order if c in cat_buckets] + [
        c for c in cat_buckets if c not in cat_order
    ]

    categories_out = []
    for cat in ordered_cats:
        arr = np.asarray(cat_buckets[cat], dtype=np.float64)
        categories_out.append(
            {
                "name": cat,
                "count": int(len(arr)),
                "median_counts": int(round(float(np.median(arr)))) if len(arr) else 0,
                "max_counts": int(round(float(np.max(arr)))) if len(arr) else 0,
                "total_counts": int(round(float(np.sum(arr)))) if len(arr) else 0,
            }
        )

    return {
        "metric_label": metric_label,
        "metric_source": metric_source,
        "n_genes": len(genes_out),
        "total_sum": int(sum(r[1] for r in records)),
        "categories": categories_out,
        "genes": genes_out,
    }
