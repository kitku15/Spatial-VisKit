import logging
from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import fisher_exact, mannwhitneyu

from qc import resolve_columns

logger = logging.getLogger(__name__)


def _bh_fdr(pvals: list[float | None]) -> list[float | None]:
    """Benjamini-Hochberg FDR adjustment preserving None entries."""
    indexed = [(i, p) for i, p in enumerate(pvals) if p is not None and np.isfinite(p)]
    out: list[float | None] = [None] * len(pvals)
    m = len(indexed)
    if m == 0:
        return out

    indexed.sort(key=lambda t: t[1])
    q_sorted = [0.0] * m
    running_min = 1.0
    for rank_idx in range(m - 1, -1, -1):
        _, p = indexed[rank_idx]
        q = min(running_min, (p * m) / (rank_idx + 1))
        q = max(0.0, min(1.0, q))
        running_min = q
        q_sorted[rank_idx] = q

    for (orig_idx, _), q in zip(indexed, q_sorted):
        out[orig_idx] = float(q)
    return out


def compute_diff_abundance(
    store,
    eff_cfg: dict,
    group_col: str,
    group_a: str,
    group_b: str,
    breakdown_col: str,
    filter_col: str = "None",
    filter_val: str = "",
    replicate_col: str = "",
) -> dict[str, Any]:
    """Compute per-cluster differential abundance comparing Target (group_b) vs Reference (group_a)."""
    df = store.obs_df
    if df is None or group_col not in df.columns or breakdown_col not in df.columns:
        return {
            "group_col": group_col,
            "group_a": group_a,
            "group_b": group_b,
            "breakdown_col": breakdown_col,
            "n_a": 0,
            "n_b": 0,
            "has_area": False,
            "replicate_col": None,
            "n_rep_a": 0,
            "n_rep_b": 0,
            "rows": [],
        }

    mask = np.ones(len(df), dtype=bool)
    if filter_col and filter_col != "None" and filter_col in df.columns and filter_val:
        mask &= df[filter_col].astype(str).to_numpy() == str(filter_val)

    g_vals = df[group_col].astype(str).to_numpy()
    b_vals = df[breakdown_col].astype(str).to_numpy()
    valid_b = (b_vals != "") & (b_vals != "nan") & (b_vals != "None")

    mask_a = mask & valid_b & (g_vals == str(group_a))
    mask_b = mask & valid_b & (g_vals == str(group_b))

    n_a = int(np.sum(mask_a))
    n_b = int(np.sum(mask_b))

    resolved = resolve_columns(df)
    area_col = resolved.get("area_um2")
    has_area = bool(area_col and area_col in df.columns)
    area_arr = (
        pd.to_numeric(df[area_col], errors="coerce")
        .fillna(0.0)
        .to_numpy(dtype=np.float64)
        if has_area
        else None
    )
    area_a_mm2 = float(np.sum(area_arr[mask_a]) / 1e6) if has_area else 0.0
    area_b_mm2 = float(np.sum(area_arr[mask_b]) / 1e6) if has_area else 0.0

    # Unique clusters present in either group
    clusters = sorted(set(b_vals[mask_a].tolist()) | set(b_vals[mask_b].tolist()))

    # Optional replicate-level Mann-Whitney U test (requires >=3 replicates per group)
    use_rep = bool(
        replicate_col
        and replicate_col != "None"
        and replicate_col in df.columns
        and replicate_col != group_col
    )
    rep_pcts_a: dict[str, list[float]] = {c: [] for c in clusters}
    rep_pcts_b: dict[str, list[float]] = {c: [] for c in clusters}
    n_rep_a = 0
    n_rep_b = 0

    if use_rep:
        rep_vals = df[replicate_col].astype(str).to_numpy()
        for side_mask, bucket in ((mask_a, rep_pcts_a), (mask_b, rep_pcts_b)):
            side_reps = sorted(
                r
                for r in set(rep_vals[side_mask].tolist())
                if r and r not in ("nan", "None")
            )
            if side_mask is mask_a:
                n_rep_a = len(side_reps)
            else:
                n_rep_b = len(side_reps)
            for rv in side_reps:
                rmask = side_mask & (rep_vals == rv)
                rtot = int(np.sum(rmask))
                if rtot == 0:
                    continue
                sub_b = b_vals[rmask]
                vc = pd.Series(sub_b).value_counts().to_dict()
                for c in clusters:
                    bucket[c].append((100.0 * vc.get(c, 0)) / rtot)

    can_run_mwu = use_rep and n_rep_a >= 3 and n_rep_b >= 3

    counts_a_map = pd.Series(b_vals[mask_a]).value_counts().to_dict() if n_a else {}
    counts_b_map = pd.Series(b_vals[mask_b]).value_counts().to_dict() if n_b else {}

    raw_rows = []
    fisher_pvals: list[float | None] = []
    mwu_pvals: list[float | None] = []

    PSEUDO_PCT = 0.01  # 0.01% pseudocount prevents log2(0)

    for c in clusters:
        ca = int(counts_a_map.get(c, 0))
        cb = int(counts_b_map.get(c, 0))
        pct_a = (100.0 * ca / n_a) if n_a > 0 else 0.0
        pct_b = (100.0 * cb / n_b) if n_b > 0 else 0.0

        log2_fc = float(np.log2((pct_b + PSEUDO_PCT) / (pct_a + PSEUDO_PCT)))

        dens_a = (ca / area_a_mm2) if (has_area and area_a_mm2 > 0) else None
        dens_b = (cb / area_b_mm2) if (has_area and area_b_mm2 > 0) else None
        density_log2_fc = (
            float(np.log2((dens_b + 0.1) / (dens_a + 0.1)))
            if (dens_a is not None and dens_b is not None)
            else None
        )

        # Two-sided Fisher's exact test: Target (B) vs Reference (A)
        # Table: [[cb, n_b - cb], [ca, n_a - ca]] -> OR > 1 means enriched in B
        if n_a > 0 and n_b > 0:
            try:
                odds, pval = fisher_exact(
                    [[cb, max(0, n_b - cb)], [ca, max(0, n_a - ca)]],
                    alternative="two-sided",
                )
                odds_ratio = float(odds) if np.isfinite(odds) else None
                p_fisher = float(pval) if np.isfinite(pval) else 1.0
            except Exception:
                odds_ratio = None
                p_fisher = 1.0
        else:
            odds_ratio = None
            p_fisher = 1.0

        p_mwu = None
        if can_run_mwu and len(rep_pcts_a[c]) >= 3 and len(rep_pcts_b[c]) >= 3:
            try:
                _, pm = mannwhitneyu(
                    rep_pcts_b[c], rep_pcts_a[c], alternative="two-sided"
                )
                p_mwu = float(pm) if np.isfinite(pm) else 1.0
            except Exception:
                p_mwu = 1.0

        fisher_pvals.append(p_fisher)
        mwu_pvals.append(p_mwu)
        raw_rows.append(
            {
                "cluster": c,
                "count_a": ca,
                "count_b": cb,
                "pct_a": round(pct_a, 2),
                "pct_b": round(pct_b, 2),
                "delta_pct": round(pct_b - pct_a, 2),
                "density_a": round(dens_a, 1) if dens_a is not None else None,
                "density_b": round(dens_b, 1) if dens_b is not None else None,
                "log2_fc": round(log2_fc, 3),
                "density_log2_fc": round(density_log2_fc, 3)
                if density_log2_fc is not None
                else None,
                "odds_ratio": round(odds_ratio, 3) if odds_ratio is not None else None,
                "p_value": p_fisher,
                "rep_p_value": p_mwu,
            }
        )

    fisher_fdrs = _bh_fdr(fisher_pvals)
    mwu_fdrs = _bh_fdr(mwu_pvals)

    for idx, row in enumerate(raw_rows):
        row["fdr"] = fisher_fdrs[idx]
        row["rep_fdr"] = mwu_fdrs[idx]

    # Sort by |log2_fc| descending so strongest enrichments/depletions appear first
    raw_rows.sort(key=lambda r: abs(r["log2_fc"]), reverse=True)

    return {
        "group_col": group_col,
        "group_a": group_a,
        "group_b": group_b,
        "breakdown_col": breakdown_col,
        "n_a": n_a,
        "n_b": n_b,
        "area_a_mm2": round(area_a_mm2, 3) if has_area else None,
        "area_b_mm2": round(area_b_mm2, 3) if has_area else None,
        "has_area": has_area,
        "replicate_col": replicate_col if use_rep else None,
        "n_rep_a": n_rep_a,
        "n_rep_b": n_rep_b,
        "can_run_mwu": can_run_mwu,
        "rows": raw_rows,
    }


def compute_composition_spatial(
    store, eff_cfg: dict, slide: str = "", embedding: str = ""
) -> dict[str, Any]:
    """Return compact columnar (x, y) spatial coordinates, optional UMAP coordinates,
    and original row indices for one slide to power Linked Spatial/UMAP Previews."""
    df = store.obs_df
    spatial_key = eff_cfg.get("spatial_key") or "global"
    coords = store.get_obsm(spatial_key)
    if df is None or coords is None:
        return {
            "available_slides": [],
            "active_slide": "",
            "x": [],
            "y": [],
            "umap_x": None,
            "umap_y": None,
            "indices": [],
        }

    slide_col = eff_cfg.get("slide_col")
    available_slides: list[str] = []
    if slide_col and slide_col in df.columns:
        available_slides = sorted(
            s
            for s in df[slide_col].astype(str).unique().tolist()
            if s and s not in ("nan", "None")
        )

    active_slide = (
        slide
        if (slide and slide in available_slides)
        else (available_slides[0] if available_slides else "All")
    )

    if active_slide != "All" and slide_col and slide_col in df.columns:
        mask = df[slide_col].astype(str).to_numpy() == active_slide
    else:
        mask = np.ones(len(df), dtype=bool)

    idx = np.flatnonzero(mask)
    x = np.round(np.asarray(coords[idx, 0], dtype=np.float64), 1).tolist()
    y = np.round(np.asarray(coords[idx, 1], dtype=np.float64), 1).tolist()

    umap_x = None
    umap_y = None
    if embedding:
        emb_coords = store.get_obsm(embedding)
        if emb_coords is not None and len(emb_coords) == len(df):
            umap_x = np.round(
                np.asarray(emb_coords[idx, 0], dtype=np.float64), 2
            ).tolist()
            umap_y = np.round(
                np.asarray(emb_coords[idx, 1], dtype=np.float64), 2
            ).tolist()

    return {
        "available_slides": available_slides,
        "active_slide": active_slide,
        "n_cells": int(len(idx)),
        "x": x,
        "y": y,
        "umap_x": umap_x,
        "umap_y": umap_y,
        "indices": idx.tolist(),
    }
