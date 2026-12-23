"""Backend helpers for Condition & 3D Signalling inside Cell-Cell Signaling.

Unifies:
- CellPhoneDB interactions (aux_data/cpdb_edges.json)
- LIANA spatial LR pairs (obs["LR_*"])
- Module 8c Causal CCC intracellular cascades (aux_data/causal_ccc/)
- Conditions DE log2FoldChange & padj (aux_data/conditions_de_analysis/)
- Live per-condition, per-slide, and per-sample pure RNA expression from Zarr /X (CSC)
"""

from __future__ import annotations

import json
import logging
import re
from collections import defaultdict, deque
from typing import Any

import numpy as np
import pandas as pd
import requests
import scipy.sparse as sp
import zarr

from store import DataStore, as_str_series

logger = logging.getLogger(__name__)

_DUMMY_NODE_PREFIXES = ("_s", "_pert", "_meas")
_PREFERRED_TREATMENT_COLS = [
    "Condition",
    "condition",
    "DiseaseType",
    "disease_type",
    "TreatmentResponse",
    "treatment_response",
    "Diagnosis",
    "diagnosis",
    "Group",
    "group",
]


def _norm_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(name or "").strip().lower()).strip("_")


def _read_aux_json(store: DataStore, rel_path: str) -> Any | None:
    """Read an aux_data JSON file from local_dir or over HTTP(S)."""
    clean = rel_path.lstrip("/")
    if store.local_dir is not None:
        p = store.local_dir / clean
        if p.is_file():
            try:
                return json.loads(p.read_text(encoding="utf-8"))
            except Exception as exc:
                logger.warning(f"Failed reading local {p}: {exc}")
                return None
        return None

    url = f"{store.base_url}/{clean}"
    try:
        res = requests.get(url, verify=False, timeout=15)
        if res.status_code == 200:
            return res.json()
    except Exception as exc:
        logger.warning(f"Failed fetching {url}: {exc}")
    return None


def _slice_gene_dense(store: DataStore, gene_name: str) -> np.ndarray | None:
    """Return a dense float32 expression vector (length n_obs) for one gene from Zarr /X."""
    if store.zarr_store is None or store.var_df is None or store.obs_df is None:
        return None
    if gene_name not in store.var_df.index:
        return None

    n_obs = len(store.obs_df)
    gene_idx = store.var_df.index.get_loc(gene_name)
    if isinstance(gene_idx, slice):
        gene_idx = gene_idx.start
    elif isinstance(gene_idx, np.ndarray):
        gene_idx = int(np.where(gene_idx)[0][0])
    else:
        gene_idx = int(gene_idx)

    X_group = store.zarr_store["X"]
    out = np.zeros(n_obs, dtype=np.float32)

    if isinstance(X_group, zarr.Group) and "data" in X_group:
        encoding = X_group.attrs.get("encoding-type", "")
        if "csc" in encoding:
            indptr = X_group["indptr"]
            start, end = int(indptr[gene_idx]), int(indptr[gene_idx + 1])
            if end > start:
                idx = np.asarray(X_group["indices"][start:end], dtype=np.int64)
                vals = np.asarray(X_group["data"][start:end], dtype=np.float32)
                out[idx] = vals
            return out
        # Fallback for CSR
        mat = sp.csr_matrix(
            (X_group["data"][:], X_group["indices"][:], X_group["indptr"][:]),
            shape=(n_obs, len(store.var_df)),
        )
        return np.asarray(mat[:, gene_idx].toarray(), dtype=np.float32).ravel()

    # Dense Zarr array
    return np.asarray(X_group[:, gene_idx], dtype=np.float32).ravel()


def _parse_interaction_genes(
    interaction: str, gene_lookup_lower: dict[str, str]
) -> tuple[str, str]:
    """Extract (ligand_gene, receptor_gene) from a CellPhoneDB or LIANA interaction string."""
    raw = str(interaction or "").strip()
    if "^" in raw:
        left, right = raw.split("^", 1)
    elif "_" in raw:
        parts = raw.split("_")
        left = parts[0]
        right = "_".join(parts[1:])
    else:
        return "", ""

    def first_gene(side: str) -> str:
        # Exact match first
        exact = gene_lookup_lower.get(side.lower())
        if exact:
            return exact
        for tok in re.split(r"[_:+\-\s/]+", side):
            if not tok:
                continue
            hit = gene_lookup_lower.get(tok.lower())
            if hit:
                return hit
        # Fall back to first uppercase-like token
        toks = [t for t in re.split(r"[_:+\-\s/]+", side) if t]
        return toks[0] if toks else side

    return first_gene(left), first_gene(right)


def _detect_columns(
    store: DataStore,
    eff_cfg: dict[str, Any],
    cond_de_meta: dict[str, Any] | None,
) -> tuple[str, str, str, str]:
    """Resolve (celltype_col, treatment_col, slide_col, sample_col)."""
    obs_df = store.obs_df
    assert obs_df is not None
    cfg_de = (cond_de_meta or {}).get("config", {})

    celltype_col = cfg_de.get("celltype_col") or eff_cfg.get("primary_annotation") or ""
    if celltype_col not in obs_df.columns:
        for cand in ("Manual_annotation", "Final_Annotation", "cell_type", "celltype"):
            if cand in obs_df.columns:
                celltype_col = cand
                break
    if celltype_col not in obs_df.columns:
        # Fallback to first dynamic annotation or categorical column
        for col in obs_df.columns:
            if col.startswith("leiden") and obs_df[col].nunique() < 60:
                celltype_col = col
                break

    treatment_col = cfg_de.get("treatment_col") or ""
    if treatment_col not in obs_df.columns:
        for cand in _PREFERRED_TREATMENT_COLS:
            if cand in obs_df.columns and 2 <= obs_df[cand].nunique(dropna=True) <= 20:
                treatment_col = cand
                break

    slide_col = eff_cfg.get("slide_col") or store.slide_col or ""
    if slide_col not in obs_df.columns:
        slide_col = ""
    sample_col = eff_cfg.get("sample_col") or store.sample_col or ""
    if sample_col not in obs_df.columns:
        sample_col = ""

    return celltype_col, treatment_col, slide_col, sample_col


def _parse_causal_files(
    causal_meta: dict[str, Any] | None, known_comparisons: list[str]
) -> dict[tuple[str, str, str], str]:
    """Parse causal_metadata.json filenames cleanly into (comparison, norm_src, norm_tgt) -> filename.

    Fixes WebVisPrep.py's first-underscore split bug (e.g. CPIc_vs_Healthy -> CPIc + vs_Healthy_T_cells).
    """
    mapping: dict[tuple[str, str, str], str] = {}
    if not isinstance(causal_meta, dict):
        return mapping

    # Longest comparison IDs first so VEDO_NR_vs_VEDO_R matches before VEDO_NR
    sorted_comps = sorted(set(known_comparisons), key=len, reverse=True)

    for entries in causal_meta.values():
        if not isinstance(entries, list):
            continue
        for entry in entries:
            fname = str(entry.get("file", ""))
            if not fname.startswith("causal_data_") or not fname.endswith(".json"):
                continue
            stem = fname[len("causal_data_") : -len(".json")]
            matched_comp = ""
            rest = ""
            for comp in sorted_comps:
                prefix = f"{comp}_"
                if stem.startswith(prefix):
                    matched_comp = comp
                    rest = stem[len(prefix) :]
                    break
            if not matched_comp:
                # Generic fallback: match <test>_vs_<ref>_<src>_to_<tgt>
                m = re.match(r"^(.+?_vs_[^_]+)_(.+)_to_(.+)$", stem)
                if m:
                    matched_comp, src_raw, tgt_raw = m.group(1), m.group(2), m.group(3)
                    mapping[(matched_comp, _norm_key(src_raw), _norm_key(tgt_raw))] = fname
                continue

            if "_to_" not in rest:
                continue
            src_raw, tgt_raw = rest.rsplit("_to_", 1)
            mapping[(matched_comp, _norm_key(src_raw), _norm_key(tgt_raw))] = fname

    return mapping


def build_signalling3d_catalog(
    store: DataStore, eff_cfg: dict[str, Any]
) -> dict[str, Any]:
    """Build unified catalog of comparisons, sender/receiver pairs, LR interactions, and samples."""
    if store.obs_df is None or store.var_df is None:
        raise ValueError("Dataset not loaded.")

    obs_df = store.obs_df
    cond_de_meta = _read_aux_json(store, "aux_data/conditions_de_analysis/conditions_de_metadata.json")
    cpdb_edges = _read_aux_json(store, "aux_data/cpdb_edges.json") or []
    causal_meta = _read_aux_json(store, "aux_data/causal_ccc/causal_metadata.json")

    celltype_col, treatment_col, slide_col, sample_col = _detect_columns(
        store, eff_cfg, cond_de_meta
    )

    # Canonical cell types from obs
    canonical_cts: list[str] = []
    norm_to_canonical: dict[str, str] = {}
    if celltype_col:
        ct_vals = sorted(
            [
                s
                for s in as_str_series(obs_df[celltype_col]).unique().tolist()
                if s and s.lower() not in ("nan", "none", "unknown")
            ]
        )
        canonical_cts = ct_vals
        for ct in ct_vals:
            norm_to_canonical[_norm_key(ct)] = ct

    # Available comparisons (from conditions_de_metadata.json, else pairwise from treatment_col)
    comp_ids: set[str] = set()
    if isinstance(cond_de_meta, dict) and isinstance(cond_de_meta.get("comparisons"), dict):
        for comps in cond_de_meta["comparisons"].values():
            if isinstance(comps, list):
                comp_ids.update(str(c) for c in comps)

    conditions_in_obs: list[str] = []
    if treatment_col:
        conditions_in_obs = sorted(
            [
                s
                for s in as_str_series(obs_df[treatment_col]).unique().tolist()
                if s and s.lower() not in ("nan", "none", "unknown")
            ]
        )
        if not comp_ids and len(conditions_in_obs) >= 2:
            # Prefer Healthy / Control as reference
            ref = next(
                (c for c in conditions_in_obs if c.lower() in ("healthy", "control", "normal", "ctrl")),
                conditions_in_obs[0],
            )
            for c in conditions_in_obs:
                if c != ref:
                    comp_ids.add(f"{c}_vs_{ref}")

    comparisons = []
    for cid in sorted(comp_ids):
        if "_vs_" in cid:
            test_cond, ref_cond = cid.split("_vs_", 1)
        else:
            test_cond, ref_cond = cid, ""
        comparisons.append(
            {
                "id": cid,
                "test": test_cond,
                "reference": ref_cond,
                "label": f"{test_cond} vs {ref_cond}" if ref_cond else cid,
            }
        )

    # Condition -> slides & samples list
    condition_samples: dict[str, list[dict[str, Any]]] = defaultdict(list)
    if treatment_col:
        cond_s = as_str_series(obs_df[treatment_col])
        sample_s = (
            as_str_series(obs_df[sample_col])
            if sample_col
            else pd.Series(["All"] * len(obs_df), index=obs_df.index)
        )
        slide_s = (
            as_str_series(obs_df[slide_col])
            if slide_col
            else pd.Series(["All"] * len(obs_df), index=obs_df.index)
        )
        tmp = pd.DataFrame({"cond": cond_s, "sample": sample_s, "slide": slide_s})
        grouped = tmp.groupby(["cond", "sample", "slide"], observed=True).size()
        for (cond_v, samp_v, slide_v), cnt in grouped.items():
            if str(cond_v).lower() in ("nan", "none", "unknown"):
                continue
            condition_samples[str(cond_v)].append(
                {
                    "sampleId": str(samp_v),
                    "slideId": str(slide_v),
                    "cells": int(cnt),
                }
            )
        for k in condition_samples:
            condition_samples[k].sort(key=lambda x: (x["slideId"], x["sampleId"]))

    # Map gene names case-insensitively
    gene_lookup_lower = {str(g).lower(): str(g) for g in store.var_df.index}

    # Causal files map: (comp, norm_src, norm_tgt) -> filename
    causal_map = _parse_causal_files(causal_meta, [c["id"] for c in comparisons])

    # Aggregate CellPhoneDB edges by canonical (sender, receiver)
    pair_lrs: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    if isinstance(cpdb_edges, list):
        for edge in cpdb_edges:
            if not isinstance(edge, dict):
                continue
            src_raw = str(edge.get("source", ""))
            tgt_raw = str(edge.get("target", ""))
            src = norm_to_canonical.get(_norm_key(src_raw), src_raw)
            tgt = norm_to_canonical.get(_norm_key(tgt_raw), tgt_raw)
            inter = str(edge.get("interaction", ""))
            val = float(edge.get("value", 0.0) or 0.0)
            if not src or not tgt or not inter:
                continue
            lig, rec = _parse_interaction_genes(inter, gene_lookup_lower)
            pair_lrs[(src, tgt)].append(
                {
                    "id": inter,
                    "ligand": lig,
                    "receptor": rec,
                    "score": round(val, 3),
                    "source": "CellPhoneDB",
                }
            )

    # Also collect LIANA spatial LR pairs from obs["LR_*"]
    liana_lrs: list[dict[str, Any]] = []
    for col in obs_df.columns:
        if col.startswith("LR_"):
            raw_lr = col[3:]
            lig, rec = _parse_interaction_genes(raw_lr, gene_lookup_lower)
            liana_lrs.append(
                {
                    "id": raw_lr,
                    "ligand": lig,
                    "receptor": rec,
                    "source": "LIANA",
                }
            )

    # Ensure every causal_ccc pair also appears even if not in cpdb_edges
    pair_causal: dict[tuple[str, str], dict[str, str]] = defaultdict(dict)
    for (comp_id, n_src, n_tgt), fname in causal_map.items():
        src = norm_to_canonical.get(n_src, n_src)
        tgt = norm_to_canonical.get(n_tgt, n_tgt)
        pair_causal[(src, tgt)][comp_id] = fname
        pair_lrs.setdefault((src, tgt), [])

    pairs_out = []
    for (src, tgt), lrs in pair_lrs.items():
        lrs_sorted = sorted(lrs, key=lambda x: -x["score"])
        pairs_out.append(
            {
                "sender": src,
                "receiver": tgt,
                "lrCount": len(lrs_sorted),
                "hasCausalByComp": pair_causal.get((src, tgt), {}),
                "topLrs": lrs_sorted[:40],
            }
        )
    # Prioritize pairs that have causal networks, then highest LR count
    pairs_out.sort(
        key=lambda p: (
            -len(p["hasCausalByComp"]),
            -p["lrCount"],
            p["sender"],
            p["receiver"],
        )
    )

    return {
        "celltypeCol": celltype_col,
        "treatmentCol": treatment_col,
        "slideCol": slide_col,
        "sampleCol": sample_col,
        "cellTypes": canonical_cts,
        "conditions": conditions_in_obs,
        "comparisons": comparisons,
        "conditionSamples": dict(condition_samples),
        "pairs": pairs_out,
        "lianaLrs": liana_lrs[:60],
        "hasCausalCcc": len(causal_map) > 0,
        "hasConditionsDe": bool(cond_de_meta),
    }


def _load_de_lookup(
    store: DataStore, celltype: str, comparison: str, cond_de_meta: dict[str, Any] | None
) -> dict[str, dict[str, float | None]]:
    """Load {gene: {log2fc, padj, baseMean}} from aux_data/conditions_de_analysis/."""
    de_keys = list(((cond_de_meta or {}).get("comparisons") or {}).keys())
    target_norm = _norm_key(celltype)
    matched_key = next((k for k in de_keys if _norm_key(k) == target_norm), None)
    if not matched_key:
        matched_key = re.sub(r"\s+", "_", celltype)

    raw = _read_aux_json(
        store,
        f"aux_data/conditions_de_analysis/{matched_key}_comparison_{comparison}.json",
    )
    if not isinstance(raw, dict):
        return {}

    names = raw.get("names") or []
    logfc = raw.get("logfc") or []
    pvals = raw.get("pvals") or []
    base_mean = raw.get("baseMean") or []
    out: dict[str, dict[str, float | None]] = {}
    for i, g in enumerate(names):
        fc = logfc[i] if i < len(logfc) else None
        pv = pvals[i] if i < len(pvals) else None
        bm = base_mean[i] if i < len(base_mean) else None
        out[str(g)] = {
            "log2fc": round(float(fc), 3) if fc is not None and np.isfinite(fc) else None,
            "padj": float(pv) if pv is not None and np.isfinite(pv) else None,
            "baseMean": round(float(bm), 2) if bm is not None and np.isfinite(bm) else None,
        }
    return out


def build_signalling3d_pathway(
    store: DataStore,
    eff_cfg: dict[str, Any],
    comparison: str,
    sender: str,
    receiver: str,
    lr: str = "",
    test_slide: str = "All",
    test_sample: str = "All",
    ref_slide: str = "All",
    ref_sample: str = "All",
) -> dict[str, Any]:
    """Assemble full 3D/2D signalling pathway graph + log2FC + per-sample/slide pure RNA."""
    if store.obs_df is None or store.var_df is None:
        raise ValueError("Dataset not loaded.")

    obs_df = store.obs_df
    cond_de_meta = _read_aux_json(store, "aux_data/conditions_de_analysis/conditions_de_metadata.json")
    cpdb_edges = _read_aux_json(store, "aux_data/cpdb_edges.json") or []
    causal_meta = _read_aux_json(store, "aux_data/causal_ccc/causal_metadata.json")

    celltype_col, treatment_col, slide_col, sample_col = _detect_columns(
        store, eff_cfg, cond_de_meta
    )
    if not celltype_col or not treatment_col:
        raise ValueError("Could not determine cell type or condition column in obs.")

    if "_vs_" in comparison:
        test_cond, ref_cond = comparison.split("_vs_", 1)
    else:
        raise ValueError(f"Invalid comparison '{comparison}' (expected '<test>_vs_<reference>').")

    gene_lookup_lower = {str(g).lower(): str(g) for g in store.var_df.index}

    # Resolve canonical sender & receiver names in obs
    obs_cts = as_str_series(obs_df[celltype_col])
    norm_to_obs_ct = {_norm_key(c): c for c in obs_cts.unique().tolist()}
    sender_obs = norm_to_obs_ct.get(_norm_key(sender), sender)
    receiver_obs = norm_to_obs_ct.get(_norm_key(receiver), receiver)

    # 1. Load optional Module 8c causal cascade for (comparison, sender, receiver)
    known_comps = set()
    if isinstance(cond_de_meta, dict) and isinstance(cond_de_meta.get("comparisons"), dict):
        for cs in cond_de_meta["comparisons"].values():
            known_comps.update(cs)
    known_comps.add(comparison)
    causal_map = _parse_causal_files(causal_meta, list(known_comps))
    causal_file = causal_map.get((comparison, _norm_key(sender), _norm_key(receiver)))
    causal_raw = (
        _read_aux_json(store, f"aux_data/causal_ccc/{causal_file}")
        if causal_file
        else None
    )

    # 2. Collect Ligand -> Receptor pairs for this sender -> receiver
    src_norm, tgt_norm = _norm_key(sender), _norm_key(receiver)
    matched_lrs: list[dict[str, Any]] = []
    if isinstance(cpdb_edges, list):
        for e in cpdb_edges:
            if (
                isinstance(e, dict)
                and _norm_key(e.get("source", "")) == src_norm
                and _norm_key(e.get("target", "")) == tgt_norm
            ):
                inter = str(e.get("interaction", ""))
                lig, rec = _parse_interaction_genes(inter, gene_lookup_lower)
                if lig and rec:
                    matched_lrs.append(
                        {
                            "id": inter,
                            "ligand": lig,
                            "receptor": rec,
                            "score": round(float(e.get("value", 0.0) or 0.0), 3),
                            "source": "CellPhoneDB",
                        }
                    )

    # Add LIANA spatial LR pairs if specifically requested or if CPDB has none
    if lr and lr != "ALL":
        specific = [x for x in matched_lrs if x["id"] == lr]
        if not specific:
            lig, rec = _parse_interaction_genes(lr, gene_lookup_lower)
            if lig and rec:
                specific = [
                    {
                        "id": lr,
                        "ligand": lig,
                        "receptor": rec,
                        "score": 1.0,
                        "source": "LIANA",
                    }
                ]
        selected_lrs = specific
    else:
        matched_lrs.sort(key=lambda x: -x["score"])
        # Deduplicate by (ligand, receptor) and keep top 6 for visual clarity
        seen_lr = set()
        selected_lrs = []
        for item in matched_lrs:
            key = (item["ligand"], item["receptor"])
            if key in seen_lr:
                continue
            seen_lr.add(key)
            selected_lrs.append(item)
            if len(selected_lrs) >= 6:
                break

    # 3. Build unified layered graph (Level 0: Ligands, Level 1: Receptors, Level 2..k-1: Kinases, Level k: TFs)
    nodes_map: dict[str, dict[str, Any]] = {}
    edges_list: list[dict[str, Any]] = []
    edge_seen: set[tuple[str, str]] = set()

    def add_edge(u: str, v: str, sign: int = 1, weight: float = 1.0):
        if u == v or (u, v) in edge_seen:
            return
        edge_seen.add((u, v))
        edges_list.append({"from": u, "to": v, "sign": int(sign), "weight": round(float(weight), 3)})

    # Add Ligand -> Receptor pairs
    for item in selected_lrs:
        lig_id = f"ligand:{item['ligand']}"
        rec_id = item["receptor"]
        if lig_id not in nodes_map:
            nodes_map[lig_id] = {
                "id": lig_id,
                "label": item["ligand"],
                "gene": item["ligand"],
                "kind": "ligand",
                "cellType": sender_obs,
                "level": 0,
            }
        if rec_id not in nodes_map:
            nodes_map[rec_id] = {
                "id": rec_id,
                "label": item["receptor"],
                "gene": item["receptor"],
                "kind": "receptor",
                "cellType": receiver_obs,
                "level": 1,
            }
        add_edge(lig_id, rec_id, sign=1, weight=item["score"])

    # Enrich with Module 8c intracellular cascade (Receptor -> Kinase -> TF) when available
    has_causal_cascade = False
    if isinstance(causal_raw, dict) and isinstance(causal_raw.get("network"), dict):
        net = causal_raw["network"]
        raw_nodes = net.get("nodes") or []
        raw_edges = net.get("edges") or []

        valid_ids = {
            str(n["id"])
            for n in raw_nodes
            if n.get("id") and not str(n["id"]).startswith(_DUMMY_NODE_PREFIXES)
        }
        if valid_ids:
            has_causal_cascade = True
            type_by_id = {
                str(n["id"]): str(n.get("type", "Kinase/Protein"))
                for n in raw_nodes
                if str(n.get("id")) in valid_ids
            }
            adj: dict[str, list[tuple[str, int, float]]] = defaultdict(list)
            indeg: dict[str, int] = {nid: 0 for nid in valid_ids}
            for e in raw_edges:
                u, v = str(e.get("source", "")), str(e.get("target", ""))
                if u in valid_ids and v in valid_ids and u != v:
                    adj[u].append((v, int(e.get("sign", 1) or 1), float(e.get("weight", 1.0) or 1.0)))
                    indeg[v] += 1

            # BFS from receptors / zero-indegree nodes to assign clean topological levels
            roots = [
                nid
                for nid in valid_ids
                if type_by_id.get(nid) == "Receptor" or indeg[nid] == 0
            ]
            level_map: dict[str, int] = {}
            q = deque()
            for r in roots:
                level_map[r] = 1
                q.append(r)
            while q:
                cur = q.popleft()
                for nxt, _, _ in adj[cur]:
                    cand_lvl = min(level_map[cur] + 1, 4)
                    if nxt not in level_map or cand_lvl > level_map[nxt]:
                        level_map[nxt] = cand_lvl
                        q.append(nxt)

            max_sig_lvl = max((v for k, v in level_map.items() if type_by_id.get(k) != "TF"), default=2)
            tf_lvl = max(max_sig_lvl + 1, 3)

            for nid in valid_ids:
                ntype = type_by_id.get(nid, "Kinase/Protein")
                if ntype == "TF":
                    kind = "tf"
                    lvl = tf_lvl
                elif ntype == "Receptor" or level_map.get(nid, 2) == 1:
                    kind = "receptor"
                    lvl = 1
                else:
                    kind = "signalling"
                    lvl = min(level_map.get(nid, 2), tf_lvl - 1)

                if nid not in nodes_map:
                    nodes_map[nid] = {
                        "id": nid,
                        "label": nid,
                        "gene": gene_lookup_lower.get(nid.lower(), nid),
                        "kind": kind,
                        "cellType": receiver_obs,
                        "level": lvl,
                    }

            for u, nbrs in adj.items():
                for v, sgn, w in nbrs:
                    add_edge(u, v, sign=sgn, weight=w)

    if not nodes_map:
        raise ValueError(
            f"No ligand–receptor interactions or causal network found for {sender} → {receiver}."
        )

    # 4. Load DE log2FC & padj for sender and receiver
    sender_de = _load_de_lookup(store, sender_obs, comparison, cond_de_meta)
    receiver_de = _load_de_lookup(store, receiver_obs, comparison, cond_de_meta)

    # 5. Compute live Pure RNA expression (per-condition + per-slide/sample) from Zarr /X
    cond_arr = as_str_series(obs_df[treatment_col]).to_numpy()
    ct_arr = obs_cts.to_numpy()
    slide_arr = (
        as_str_series(obs_df[slide_col]).to_numpy()
        if slide_col
        else np.full(len(obs_df), "All", dtype=object)
    )
    sample_arr = (
        as_str_series(obs_df[sample_col]).to_numpy()
        if sample_col
        else np.full(len(obs_df), "All", dtype=object)
    )

    def _build_mask(ct_name: str, cond_name: str, sld: str, smp: str) -> np.ndarray:
        m = (ct_arr == ct_name) & (cond_arr == cond_name)
        if sld and sld != "All":
            m &= slide_arr == sld
        if smp and smp != "All":
            m &= sample_arr == smp
        return m

    masks = {
        (sender_obs, "test"): _build_mask(sender_obs, test_cond, test_slide, test_sample),
        (sender_obs, "ref"): _build_mask(sender_obs, ref_cond, ref_slide, ref_sample),
        (receiver_obs, "test"): _build_mask(receiver_obs, test_cond, test_slide, test_sample),
        (receiver_obs, "ref"): _build_mask(receiver_obs, ref_cond, ref_slide, ref_sample),
    }

    # Pre-index per-sample cell masks for sender & receiver in both conditions
    sample_masks: dict[str, list[tuple[str, str, str, np.ndarray]]] = defaultdict(list)
    for ct_target in {sender_obs, receiver_obs}:
        in_ct_cond = (ct_arr == ct_target) & ((cond_arr == test_cond) | (cond_arr == ref_cond))
        idx_ct = np.flatnonzero(in_ct_cond)
        if len(idx_ct) == 0:
            continue
        sub_df = pd.DataFrame(
            {
                "idx": idx_ct,
                "sample": sample_arr[idx_ct],
                "slide": slide_arr[idx_ct],
                "cond": cond_arr[idx_ct],
            }
        )
        for (smp, sld, cnd), grp in sub_df.groupby(["sample", "slide", "cond"], observed=True):
            sample_masks[ct_target].append(
                (str(smp), str(sld), str(cnd), grp["idx"].to_numpy(dtype=np.int64))
            )

    # Slice each unique gene once
    unique_genes = {n["gene"] for n in nodes_map.values() if n["gene"]}
    gene_vectors: dict[str, np.ndarray | None] = {
        g: _slice_gene_dense(store, g) for g in unique_genes
    }

    nodes_out = []
    by_node_samples: dict[str, list[dict[str, Any]]] = {}

    for node in nodes_map.values():
        g = node["gene"]
        ct = node["cellType"]
        vec = gene_vectors.get(g)
        de_dict = sender_de if node["kind"] == "ligand" else receiver_de
        de_info = de_dict.get(g, {})

        m_test = masks[(ct, "test")]
        m_ref = masks[(ct, "ref")]
        n_test = int(m_test.sum())
        n_ref = int(m_ref.sum())

        if vec is not None and n_test > 0:
            v_test = vec[m_test]
            test_det = round(float((v_test > 0).mean() * 100.0), 1)
            test_mean = round(float(v_test.mean()), 3)
        else:
            test_det, test_mean = 0.0, 0.0

        if vec is not None and n_ref > 0:
            v_ref = vec[m_ref]
            ref_det = round(float((v_ref > 0).mean() * 100.0), 1)
            ref_mean = round(float(v_ref.mean()), 3)
        else:
            ref_det, ref_mean = 0.0, 0.0

        # If DE log2fc is absent (e.g. gene filtered out of DESeq2), compute pure-RNA log2FC fallback
        log2fc = de_info.get("log2fc")
        fc_source = "DESeq2" if log2fc is not None else "PureRNA"
        if log2fc is None and vec is not None and n_test > 0 and n_ref > 0:
            log2fc = round(float(np.log2((test_mean + 0.05) / (ref_mean + 0.05))), 3)

        # Per-sample pure RNA breakdown for this node
        s_rows = []
        if vec is not None:
            for smp, sld, cnd, idxs in sample_masks.get(ct, []):
                vals = vec[idxs]
                s_rows.append(
                    {
                        "sampleId": smp,
                        "slideId": sld,
                        "condition": cnd,
                        "cells": int(len(idxs)),
                        "detectedPct": round(float((vals > 0).mean() * 100.0), 1),
                        "meanExpr": round(float(vals.mean()), 3),
                    }
                )
            s_rows.sort(key=lambda r: (0 if r["condition"] == test_cond else 1, r["slideId"], r["sampleId"]))
        by_node_samples[node["id"]] = s_rows

        nodes_out.append(
            {
                **node,
                "measured": vec is not None,
                "log2fc": log2fc,
                "fcSource": fc_source,
                "padj": de_info.get("padj"),
                "baseMean": de_info.get("baseMean"),
                "testCells": n_test,
                "testDetectedPct": test_det,
                "testMeanExpr": test_mean,
                "refCells": n_ref,
                "refDetectedPct": ref_det,
                "refMeanExpr": ref_mean,
            }
        )

    nodes_out.sort(key=lambda n: (n["level"], n["label"]))

    return {
        "comparison": {"id": comparison, "test": test_cond, "reference": ref_cond},
        "sender": sender_obs,
        "receiver": receiver_obs,
        "selectedLr": lr or "ALL",
        "hasCausalCascade": has_causal_cascade,
        "ligands": selected_lrs,
        "nodes": nodes_out,
        "edges": edges_list,
        "samplesByNode": by_node_samples,
    }
