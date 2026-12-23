"use client";

/**
 * Curated plain-English Method Catalog & dynamic narrative interpolation for
 * scientific PDF reports. Bridges computational rigor (exact parameters when
 * available) with clear, jargon-free explanations for wet-lab & clinical readers.
 */

export function generateMethodsSummary(provenance, datasetInfo) {
  if (!provenance) return "";
  const { pipeline, params, attrition, detectedOutputs } = provenance;
  const sentences = [];

  // 1. Platform, segmentation, scope & QC
  const platform = pipeline.data_type || "Spatial transcriptomics";
  const cleanSeg = pipeline.segmentation
    ? String(pipeline.segmentation).replace(/[()]/g, "").replace(/\s+/g, " ").trim()
    : "";
  const segText = cleanSeg ? ` (${cleanSeg} segmentation)` : "";
  const scopeParts = [];
  if (datasetInfo?.slideCount) {
    scopeParts.push(
      `${datasetInfo.slideCount} ${datasetInfo.slideCount === 1 ? "slide" : "slides"}`,
    );
  }
  if (datasetInfo?.sampleCount) {
    scopeParts.push(
      `${datasetInfo.sampleCount} ${datasetInfo.sampleCount === 1 ? "sample" : "samples"}`,
    );
  }
  const seedPart = pipeline.seed != null ? `, seed=${pipeline.seed}` : "";

  if (detectedOutputs?.hasQc) {
    const qc = params.qc || {};
    const methodPhrase =
      qc.threshold_method === "mad"
        ? `per-sample MAD (x${qc.mad_multiplier ?? 3}) filtering`
        : "configured QC thresholds";
    let retentionPhrase = "";
    if (attrition?.rawCells && attrition?.filteredCells) {
      const prefix = attrition.isApprox ? "~" : "";
      retentionPhrase = `, retaining ${Number(attrition.filteredCells).toLocaleString("en-US")} of ${prefix}${Number(attrition.rawCells).toLocaleString("en-US")} cells (${attrition.retainedPct?.toFixed(1)}%)`;
    } else if (attrition?.filteredCells) {
      retentionPhrase = `, yielding ${Number(attrition.filteredCells).toLocaleString("en-US")} post-QC cells`;
    }
    sentences.push(
      `${platform} data${segText}${scopeParts.length ? ` across ${scopeParts.join(" and ")}` : ""} were processed with ${pipeline.name || "scSpatial-Kit"}${seedPart} using ${methodPhrase}${retentionPhrase}, followed by library-size normalization and log2(x+1) transformation.`,
    );
  } else {
    sentences.push(
      `${platform} data${segText}${scopeParts.length ? ` across ${scopeParts.join(" and ")}` : ""} were processed with ${pipeline.name || "scSpatial-Kit"}${seedPart}.`,
    );
  }

  // 3. Dimensionality reduction & clustering
  if (detectedOutputs?.hasDimRed) {
    const dr = params.dimred || {};
    const latent = dr.latent_method || "PCA";
    const pcs = dr.n_comps ? ` (${dr.n_comps} components)` : "";
    const activeCl =
      dr.n_neighbors && dr.resolution
        ? ` with graph clustering (n_neighbors=${Array.isArray(dr.n_neighbors) ? dr.n_neighbors[0] : dr.n_neighbors}, resolution=${Array.isArray(dr.resolution) ? dr.resolution[0] : dr.resolution})`
        : "";
    sentences.push(
      `Cells were embedded into UMAP space using ${latent}${pcs}${activeCl}.`,
    );
  }

  // 4. Cell-type annotation & markers
  if (detectedOutputs?.hasMarkers || params.annotation?.chosen_cluster) {
    const ann = params.annotation || {};
    const refs = [];
    if (ann.celltypist_model || ann.CellTypist_model) {
      refs.push(`CellTypist (${ann.celltypist_model || ann.CellTypist_model})`);
    }
    if (ann.sctype_tissue || ann.ScType_tissue) {
      refs.push(`ScType (${ann.sctype_tissue || ann.ScType_tissue})`);
    }
    if (refs.length > 0) {
      sentences.push(
        `Cell identities were annotated using ${refs.join(" and ")} alongside cluster marker differential expression.`,
      );
    } else if (detectedOutputs?.hasMarkers) {
      sentences.push(
        `Cluster marker genes were identified via differential expression across cell-type annotations.`,
      );
    }
  }

  // 5. Downstream modules (strictly gated to detected outputs)
  const downstreamSentences = [];
  if (detectedOutputs?.hasConditionsDe || detectedOutputs?.hasGsea) {
    const dg = params.de_gsea || {};
    const dbs = dg.gsea_databases || dg.databases;
    const dbText =
      Array.isArray(dbs) && dbs.length > 0
        ? ` against ${dbs.slice(0, 3).join(", ")}`
        : "";
    downstreamSentences.push(
      `Condition-level differential expression used pseudobulk PyDESeq2${
        detectedOutputs?.hasGsea ? ` with pre-ranked GSEA${dbText}` : ""
      }.`,
    );
  }
  if (detectedOutputs?.hasCpdb || detectedOutputs?.hasLiana) {
    const ccc = params.ccc || {};
    const parts = [];
    if (detectedOutputs?.hasCpdb) {
      parts.push(
        `CellPhoneDB${ccc.cpdb_version ? ` (${ccc.cpdb_version})` : ""}`,
      );
    }
    if (detectedOutputs?.hasLiana) {
      const bw = ccc.liana_bandwidth ?? ccc.bandwidth;
      const res = ccc.liana_resource || ccc.resource_name;
      parts.push(
        `LIANA spatial co-expression${res || bw ? ` (${[res, bw ? `${bw} um bandwidth` : null].filter(Boolean).join(", ")})` : ""}`,
      );
    }
    downstreamSentences.push(
      `Cell-cell signaling was quantified with ${parts.join(" and ")}.`,
    );
  }
  if (detectedOutputs?.hasDecoupler) {
    const dc = params.decoupler || {};
    const grn = dc.grn ? ` (${dc.grn})` : "";
    downstreamSentences.push(
      `Transcription factor activities were inferred per cell using DecoupleR${grn}.`,
    );
  }

  return [...sentences, ...downstreamSentences].join(" ");
}

/**
 * Concise single-line methodological note rendered only where statistical
 * interpretation requires it (QC, DE/GSEA, CCC). Self-evident sections return "".
 */
export function getSectionFootnote(sectionKey, provenance) {
  const p = provenance?.params || {};
  switch (sectionKey) {
    case "qc": {
      const method =
        p.qc?.threshold_method === "mad"
          ? `per-sample MAD (${p.qc.mad_multiplier ?? 3}x) cutoffs`
          : "configured minimum transcript, gene, and area cutoffs";
      return `Cells failing ${method} were excluded prior to normalization; transcript density reflects transcripts per 100 µm² of cell area.`;
    }
    case "composition":
      return "";
    case "markers": {
      const cut =
        p.annotation?.pval_adj != null || p.annotation?.de_pval_adj != null
          ? `Markers filtered at padj <= ${p.annotation.pval_adj ?? p.annotation.de_pval_adj}, log2FC >= ${p.annotation.logfoldchange ?? p.annotation.de_logfc ?? "-"}.`
          : "";
      return cut;
    }
    case "conditionsDe":
    case "gsea": {
      const dbs = p.de_gsea?.gsea_databases || p.de_gsea?.databases;
      const dbNote =
        Array.isArray(dbs) && dbs.length > 0
          ? ` Databases: ${dbs.slice(0, 3).join(", ")}.`
          : "";
      return `Pseudobulk PyDESeq2 aggregates per-sample counts to avoid single-cell p-value inflation; GSEA positive/negative NES indicates enrichment in test vs reference.${dbNote}`;
    }
    case "ccc": {
      const bw = p.ccc?.liana_bandwidth ?? p.ccc?.bandwidth;
      const res = p.ccc?.liana_resource || p.ccc?.resource_name;
      const lianaDetail = bw || res ? ` (${[res, bw ? `${bw} um bandwidth` : null].filter(Boolean).join(", ")})` : "";
      return `CellPhoneDB tests ligand-receptor significance across microenvironments; LIANA${lianaDetail} scores local spatial co-expression.`;
    }
    case "pinned":
      return "";
    default:
      return "";
  }
}
