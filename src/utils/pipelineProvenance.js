"use client";

import { parseTomlToConfig } from "./tomlConfig";

/**
 * Strict Tier 1 / Tier 2 scientific-key allowlist for client-side .toml side-loading.
 * Tier 3 fields (local file paths, internal directories, threads, n_jobs, log_level,
 * plot flags, dot sizes) are explicitly excluded and can never enter report state or PDF.
 */
function pickAllowed(obj, allowedKeys) {
  if (!obj || typeof obj !== "object") return {};
  const out = {};
  for (const key of allowedKeys) {
    const val = obj[key];
    if (val !== undefined && val !== null && val !== "") {
      out[key] = val;
    }
  }
  return out;
}

export function extractAllowedTomlProvenance(tomlText) {
  const raw = parseTomlToConfig(tomlText || "");
  if (!raw || typeof raw !== "object") {
    throw new Error("Could not parse TOML content.");
  }

  const project = raw.project || {};
  const mods = raw.modules || {};
  const qcRaw = mods.QualityControl || {};
  const drRaw = mods.DimensionReduction || {};
  const annRaw = mods.Annotate || {};
  const annDeRaw = annRaw.DE_params || {};
  const ssRaw = mods.SpatialStat || {};
  const msRaw = mods.MuSpan || {};
  const dcRaw = mods.Decoupler || {};
  const cpdbRaw = mods.Cellphonedb || {};
  const lianaRaw = mods.LIANA || {};
  const causalRaw = mods.LIANA_Causal || {};
  const deRaw = mods.DEAnalysis || {};
  const pbRaw = mods.Pseudobulk || {};
  const gseaRaw = mods.GSEA || {};

  // Determine latent method cleanly without leaking paths
  const latentMethod = drRaw.use_scanvi
    ? `scANVI (${drRaw.scanvi_mode || "scarches"})`
    : drRaw.use_scviva
      ? "scVIVA / scVI"
      : drRaw.umap_latent || "PCA";

  return {
    pipeline: {
      name: "scSpatial-Kit",
      data_type:
        project.data_type === "CosMx" || project.data_type === "Xenium"
          ? project.data_type
          : undefined,
      segmentation: qcRaw.proseg_zarr_path ? "Proseg" : "Vendor",
      seed: typeof raw.seed === "number" ? raw.seed : undefined,
      batch_key: typeof project.batch_key === "string" ? project.batch_key : undefined,
      sample_key: typeof project.sample_key === "string" ? project.sample_key : undefined,
    },
    parameters: {
      qc: {
        ...pickAllowed(qcRaw, [
          "threshold_method",
          "mad_multiplier",
          "min_sample_cells_for_mad",
          "min_counts",
          "min_genes",
          "min_area",
          "max_area",
          "min_dapi",
          "min_cells",
          "roi_drop_classes",
        ]),
        ...(qcRaw.roi_geojson_path ? { roi_geojson_used: true } : {}),
      },
      dimred: {
        latent_method: latentMethod,
        ...pickAllowed(drRaw, [
          "n_comps",
          "n_neighbors",
          "resolution",
          "cluster_name",
          "n_latent",
          "n_layers",
          "scviva_spatial_knn",
          "scvi_epochs",
          "scviva_epochs",
          "scanvi_epochs",
        ]),
      },
      annotation: {
        ...pickAllowed(annRaw, [
          "chosen_cluster",
          "CellTypist_anno",
          "CellTypist_model",
          "ScType_anno",
          "ScType_tissue",
        ]),
        ...pickAllowed(annDeRaw, [
          "pval_adj",
          "logfoldchange",
          "min_expr_frac",
          "specificity_margin",
          "junk_prefixes",
        ]),
      },
      spatial_stats: {
        ...pickAllowed(ssRaw, [
          "chosen_cluster",
          "subsample_fraction",
          "n_perms_moran",
        ]),
        ...pickAllowed(msRaw, [
          "max_distance",
          "max_edge_distance",
          "distance_list",
          "k_list",
        ]),
      },
      decoupler: pickAllowed(dcRaw, [
        "organism",
        "grn",
        "dorothea_levels",
        "celltype_key",
      ]),
      ccc: {
        ...pickAllowed(cpdbRaw, [
          "cpdb_version",
          "microenv_resolution",
          "use_cellsign",
          "human",
        ]),
        ...pickAllowed(lianaRaw, [
          "resource_name",
          "bandwidth",
          "cutoff",
          "nz_prop",
          "n_nmf_components",
        ]),
        ...pickAllowed(causalRaw, [
          "expr_prop",
          "num_top_receptors",
          "num_top_tfs",
          "curation_effort",
          "stable_runs",
        ]),
      },
      de_gsea: {
        ...pickAllowed(deRaw, [
          "celltype_col",
          "treatment_col",
          "comparisons",
          "pca_n_top_genes",
        ]),
        ...pickAllowed(pbRaw, ["min_cells", "min_counts", "min_prop"]),
        ...pickAllowed(gseaRaw, [
          "databases",
          "nes_threshold",
          "padj_threshold",
          "min_size",
          "max_size",
        ]),
      },
    },
  };
}

function mergeShallow(base, overlay) {
  const out = { ...(base || {}) };
  for (const [k, v] of Object.entries(overlay || {})) {
    if (v !== undefined && v !== null && v !== "") {
      out[k] = v;
    }
  }
  return out;
}

function formatVal(v) {
  if (Array.isArray(v)) {
    return v
      .map((item) => (Array.isArray(item) ? item.join(" vs ") : String(item)))
      .join(", ");
  }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

/**
 * Unify provenance from:
 * 1. aux_data/pipeline_manifest.json (Phase B, highest priority)
 * 2. Client-side allowlisted .toml side-load (Phase A, legacy datasets)
 * 3. Derived dataset metadata (dataset_config.json, qc_thresholds.json, qc_histograms.json)
 *
 * Strictly gates all displayed stages & appendix rows to modules whose outputs
 * actually exist in the active dataset.
 */
export function buildUnifiedProvenance({
  manifest = null,
  tomlProvenance = null,
  datasetConfig = {},
  qcThresholds = null,
  qcHistograms = null,
  datasetInfo = {},
  reproInfo = {},
  detectedOutputs = {},
}) {
  const tAll = qcThresholds?.All || qcThresholds || {};
  const inferredPlatform =
    datasetConfig?.spatial_key === "spatial"
      ? "Xenium"
      : datasetConfig?.spatial_key === "global"
        ? "CosMx"
        : undefined;

  const hasProsegZ =
    Array.isArray(datasetConfig?.obs_columns) &&
    datasetConfig.obs_columns.some((c) =>
      ["centroid_z", "z", "z_location"].includes(String(c).toLowerCase()),
    );

  // Merge pipeline identity: derived -> toml -> manifest
  const pipeline = mergeShallow(
    mergeShallow(
      {
        name: "scSpatial-Kit",
        data_type: inferredPlatform,
        segmentation: hasProsegZ ? "Proseg (3D Z)" : "Cell Boundaries",
        batch_key: datasetConfig?.slide_col || undefined,
        sample_key: datasetConfig?.sample_col || undefined,
      },
      tomlProvenance?.pipeline,
    ),
    manifest?.pipeline,
  );

  // Merge parameters per module: derived -> toml -> manifest
  const derivedQc = pickAllowed(tAll, [
    "threshold_method",
    "mad_multiplier",
    "min_counts",
    "min_genes",
    "min_area",
    "max_area",
    "min_dapi",
    "min_cells",
  ]);
  const derivedDimRed = {
    latent_method: reproInfo?.embedding?.includes("scviva")
      ? "scVIVA / scVI"
      : reproInfo?.embedding?.includes("scanvi")
        ? "scANVI"
        : "PCA",
    ...(reproInfo?.n ? { n_neighbors: [reproInfo.n] } : {}),
    ...(reproInfo?.r ? { resolution: [reproInfo.r] } : {}),
  };

  const params = {
    qc: mergeShallow(
      mergeShallow(derivedQc, tomlProvenance?.parameters?.qc),
      manifest?.parameters?.qc,
    ),
    dimred: mergeShallow(
      mergeShallow(derivedDimRed, tomlProvenance?.parameters?.dimred),
      manifest?.parameters?.dimred,
    ),
    annotation: mergeShallow(
      mergeShallow(
        { chosen_cluster: datasetConfig?.primary_annotation || undefined },
        tomlProvenance?.parameters?.annotation,
      ),
      manifest?.parameters?.annotation,
    ),
    spatial_stats: mergeShallow(
      tomlProvenance?.parameters?.spatial_stats,
      manifest?.parameters?.spatial_stats,
    ),
    decoupler: mergeShallow(
      tomlProvenance?.parameters?.decoupler,
      manifest?.parameters?.decoupler,
    ),
    ccc: mergeShallow(
      tomlProvenance?.parameters?.ccc,
      manifest?.parameters?.ccc,
    ),
    de_gsea: mergeShallow(
      tomlProvenance?.parameters?.de_gsea,
      manifest?.parameters?.de_gsea,
    ),
  };

  // Attrition: exact from manifest, or derived from qc_histograms.json (~approximate)
  let rawCells = manifest?.attrition?.raw_cells ?? null;
  let attritionApprox = false;
  if (rawCells === null && qcHistograms) {
    const histAll =
      qcHistograms.All || qcHistograms[Object.keys(qcHistograms)[0]];
    const countsArr = histAll?.total_counts?.counts;
    if (Array.isArray(countsArr) && countsArr.length > 0) {
      rawCells = countsArr.reduce((sum, v) => sum + (Number(v) || 0), 0);
      attritionApprox = true;
    }
  }
  const filteredCells =
    manifest?.attrition?.filtered_cells ?? datasetInfo?.totalCells ?? null;
  const retainedPct =
    rawCells && filteredCells && rawCells > 0
      ? Math.min(100, (100 * filteredCells) / rawCells)
      : manifest?.attrition?.retained_pct ?? null;

  const attrition = {
    rawCells,
    filteredCells,
    retainedPct,
    isApprox: attritionApprox,
    rawGenes: manifest?.attrition?.raw_genes ?? null,
    filteredGenes: manifest?.attrition?.filtered_genes ?? null,
  };

  // Gate executed stages strictly by detected outputs in Spatial-VisKit (Guardrail #1)
  const downstreamList = [];
  if (detectedOutputs.hasSpatialStats) downstreamList.push("Spatial Stats");
  if (detectedOutputs.hasDecoupler) downstreamList.push("TF Activity");
  if (detectedOutputs.hasCpdb || detectedOutputs.hasLiana) {
    downstreamList.push("CCC");
  }
  if (detectedOutputs.hasConditionsDe) downstreamList.push("Cond DE");
  if (detectedOutputs.hasGsea) downstreamList.push("GSEA");
  if (detectedOutputs.hasSignatures) downstreamList.push("Signatures");

  const pipelineStages = [
    {
      id: "ingest",
      label: "Ingest & Segment",
      detail: [pipeline.data_type || "Spatial", pipeline.segmentation]
        .filter(Boolean)
        .join(" | "),
      active: true,
    },
    {
      id: "qc",
      label: "QC & Filter",
      detail:
        params.qc.threshold_method === "mad"
          ? `Per-Sample MAD (${params.qc.mad_multiplier ?? 3}x)`
          : params.qc.min_counts != null || params.qc.min_genes != null
            ? `>=${params.qc.min_counts ?? "-"} tx, >=${params.qc.min_genes ?? "-"} genes`
            : detectedOutputs.hasQc
              ? "Filtered"
              : "Pre-filtered",
      active: Boolean(detectedOutputs.hasQc),
    },
    {
      id: "dimred",
      label: "Embed & Cluster",
      detail: `${params.dimred.latent_method || "PCA"}${
        reproInfo?.n && reproInfo?.r ? ` (n=${reproInfo.n}, r=${reproInfo.r})` : ""
      }`,
      active: Boolean(detectedOutputs.hasDimRed),
    },
    {
      id: "annotate",
      label: "Annotate & Markers",
      detail:
        params.annotation.CellTypist_model ||
        params.annotation.celltypist_model ||
        datasetConfig?.primary_annotation ||
        "Clustered",
      active: Boolean(detectedOutputs.hasMarkers || datasetConfig?.primary_annotation),
    },
    {
      id: "downstream",
      label: "Downstream",
      detail:
        downstreamList.length > 0
          ? downstreamList.slice(0, 3).join(", ") +
            (downstreamList.length > 3 ? ` +${downstreamList.length - 3}` : "")
          : "Core Explorer",
      active: downstreamList.length > 0,
    },
  ];

  // Build Reproducibility Appendix Rows (strictly gated to executed modules!)
  const reproAppendixRows = [];
  const pushGroup = (moduleName, entries) => {
    for (const [label, val] of entries) {
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        reproAppendixRows.push([moduleName, label, formatVal(val)]);
      }
    }
  };

  pushGroup("Pipeline", [
    ["Platform", pipeline.data_type],
    ["Segmentation", pipeline.segmentation],
    ["Pipeline Version", pipeline.version],
    ["Random Seed", pipeline.seed],
    ["Batch / Sample Keys", [pipeline.batch_key, pipeline.sample_key].filter(Boolean).join(" / ")],
  ]);

  if (detectedOutputs.hasQc) {
    pushGroup("Quality Control", [
      ["Threshold Method", params.qc.threshold_method],
      ["MAD Multiplier", params.qc.threshold_method === "mad" ? params.qc.mad_multiplier : null],
      ["Min Counts / Min Genes", params.qc.min_counts != null || params.qc.min_genes != null ? `${params.qc.min_counts ?? "-"} / ${params.qc.min_genes ?? "-"}` : null],
      ["Cell Area Range", params.qc.min_area != null || params.qc.max_area != null ? `${params.qc.min_area ?? "-"} to ${params.qc.max_area ?? "-"}` : null],
      ["Min DAPI Signal", params.qc.min_dapi],
      ["Min Cells per Gene", params.qc.min_cells],
      ["GeoJSON ROI Filtering", params.qc.roi_geojson_used ? `Enabled${params.qc.roi_drop_classes?.length ? ` (dropped: ${formatVal(params.qc.roi_drop_classes)})` : ""}` : null],
    ]);
  }

  if (detectedOutputs.hasDimRed) {
    pushGroup("Embedding & Clustering", [
      ["Latent / Integration Method", params.dimred.latent_method],
      ["PCs / Latent Dims", params.dimred.n_comps ?? params.dimred.n_latent],
      ["Active Clustering (n, r)", reproInfo?.n && reproInfo?.r ? `n=${reproInfo.n}, r=${reproInfo.r}` : null],
      ["Neighbors Grid", params.dimred.n_neighbors],
      ["Resolution Grid", params.dimred.resolution],
      ["scVIVA Spatial kNN", params.dimred.scviva_spatial_knn],
    ]);
  }

  if (detectedOutputs.hasMarkers || datasetConfig?.primary_annotation) {
    pushGroup("Annotation & Markers", [
      ["Primary Annotation", datasetConfig?.primary_annotation],
      ["CellTypist Model", params.annotation.celltypist_model || params.annotation.CellTypist_model],
      ["ScType Tissue DB", params.annotation.sctype_tissue || params.annotation.ScType_tissue],
      ["Marker DE Cutoffs", params.annotation.pval_adj != null || params.annotation.de_pval_adj != null ? `padj <= ${params.annotation.pval_adj ?? params.annotation.de_pval_adj}, log2FC >= ${params.annotation.logfoldchange ?? params.annotation.de_logfc ?? "-"}` : null],
      ["Min Expr Fraction", params.annotation.min_expr_frac ?? params.annotation.de_min_expr_frac],
    ]);
  }

  if (detectedOutputs.hasSpatialStats) {
    pushGroup("Spatial Statistics", [
      ["Moran's I Permutations", params.spatial_stats.n_perms_moran],
      ["Subsample Fraction", params.spatial_stats.subsample_fraction],
      ["MuSpAn Max Distance", params.spatial_stats.max_distance ?? params.spatial_stats.muspan_max_distance],
      ["MuSpAn kNN / Distances", params.spatial_stats.k_list],
    ]);
  }

  if (detectedOutputs.hasDecoupler) {
    pushGroup("TF Activity (Decoupler)", [
      ["Organism", params.decoupler.organism],
      ["GRN Resource", params.decoupler.grn],
      ["DoRothEA Confidence", params.decoupler.dorothea_levels],
    ]);
  }

  if (detectedOutputs.hasCpdb || detectedOutputs.hasLiana) {
    pushGroup("Cell-Cell Communication", [
      ["CellPhoneDB Version", detectedOutputs.hasCpdb ? params.ccc.cpdb_version : null],
      ["Microenv Resolution", detectedOutputs.hasCpdb ? params.ccc.microenv_resolution : null],
      ["LIANA Resource", detectedOutputs.hasLiana ? params.ccc.liana_resource || params.ccc.resource_name : null],
      ["LIANA Spatial Bandwidth", detectedOutputs.hasLiana ? (params.ccc.liana_bandwidth ?? params.ccc.bandwidth) : null],
      ["LIANA NMF Components", detectedOutputs.hasLiana ? (params.ccc.liana_n_nmf ?? params.ccc.n_nmf_components) : null],
      ["Causal Curation Effort", detectedOutputs.hasCausal ? params.ccc.curation_effort : null],
    ]);
  }

  if (detectedOutputs.hasConditionsDe || detectedOutputs.hasGsea) {
    pushGroup("Conditions DE & GSEA", [
      ["DE Framework", detectedOutputs.hasConditionsDe ? params.de_gsea.method || "PyDESeq2 (Pseudobulk)" : null],
      ["Treatment Column", params.de_gsea.treatment_col],
      ["Pseudobulk Min Cells / Counts", params.de_gsea.min_cells != null || params.de_gsea.pseudobulk_min_cells != null ? `${params.de_gsea.min_cells ?? params.de_gsea.pseudobulk_min_cells} cells / ${params.de_gsea.min_counts ?? params.de_gsea.pseudobulk_min_counts ?? "-"} counts` : null],
      ["GSEA Databases", detectedOutputs.hasGsea ? params.de_gsea.gsea_databases || params.de_gsea.databases : null],
      ["GSEA Significance Cutoffs", detectedOutputs.hasGsea && (params.de_gsea.padj_threshold != null || params.de_gsea.gsea_padj_threshold != null) ? `FDR <= ${params.de_gsea.padj_threshold ?? params.de_gsea.gsea_padj_threshold}, |NES| >= ${params.de_gsea.nes_threshold ?? params.de_gsea.gsea_nes_threshold ?? "-"}` : null],
    ]);
  }

  const sourceLabel = manifest
    ? "pipeline_manifest.json"
    : tomlProvenance
      ? "Uploaded .toml + Dataset Metadata"
      : "Derived from Dataset Metadata";

  const hasExternalProvenance = Boolean(manifest || tomlProvenance);

  return {
    pipeline,
    params,
    attrition,
    pipelineStages,
    reproAppendixRows,
    detectedOutputs,
    sourceLabel,
    hasExternalProvenance,
  };
}
