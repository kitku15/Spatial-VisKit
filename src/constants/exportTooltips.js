export const EXPORT_TOOLTIPS = {
  lassoRoi: {
    title: "Spatial Lasso ROI",
    what: "Restricts the exported table to cells inside a region you lassoed in the Interactive Explorer (or uploaded from a Vitessce Cell Sets CSV).",
    lookFor:
      "Any selection saved via the '+' button in Interactive Explorer → Cell Sets appears automatically in the dropdown here—no CSV upload round-trip needed.",
  },
  filterLogic: {
    title: "AND / OR Filter Logic",
    what: "Controls how multiple filter rules combine: AND requires every rule to match (intersection), while OR keeps cells matching at least one rule (union).",
    lookFor:
      "Use AND to narrow down a specific niche (e.g., Tumor cells AND total_counts >= 200). Use OR to pool multiple clusters or regions together.",
  },
  filterOperators: {
    title: "Categorical & Numeric Operators",
    what: "Categorical columns support is (==), is not (!=), and comma-separated in lists. Numeric QC columns support >=, <=, and between ranges.",
    lookFor:
      "Combine cluster/sample rules with numeric QC cutoffs (e.g., total_counts >= 100, Area.um2 between 20 and 500) to export clean, analysis-ready subsets.",
  },
  livePreview: {
    title: "Live Spatial Match Preview",
    what: "Dry-runs your active filters and lasso ROI against the dataset to show the exact matched cell count and where those cells sit on the tissue.",
    lookFor:
      "Blue points are cells that will be exported; light gray points are excluded. Check that your rules capture the intended anatomical compartment before downloading.",
  },
  coordinates: {
    title: "Spatial & UMAP Coordinates",
    what: "Appends cell-level spatial coordinates (spatial_x, spatial_y) and/or 2D UMAP coordinates (UMAP_1, UMAP_2) directly as columns in your export.",
    lookFor:
      "Enable these if you plan to re-plot spatial maps or UMAPs downstream in Python, R, ggplot2, or Prism without reloading the full Zarr store.",
  },
  exportFormat: {
    title: "Output File Format",
    what: "Choose between CSV (universal), TSV (tab-separated, safe for commas in names), or Apache Parquet (columnar binary, 5–10× smaller and instant to load in Python/R).",
    lookFor:
      "Use Parquet for large exports (>20k cells or many genes) to keep file sizes small and load times fast in pandas, Polars, or R arrow.",
  },
  pseudobulk: {
    title: "Pseudobulk Aggregation",
    what: "Collapses matched cells into one summary row per group (e.g., per Cluster or Sample), reporting cell count (n_cells) plus the Mean or Sum of each selected gene and numeric metric.",
    lookFor:
      "Use Sum for count-based differential expression (DESeq2 / edgeR / pyDESeq2) and Mean for quick heatmaps, dotplots, or pathway comparisons.",
  },
  pythonSnippet: {
    title: "Reproducible Python / Scanpy Snippet",
    what: "Generates clean, copy-pasteable Python code reproducing your exact filter rules, coordinate columns, gene selection, and optional pseudobulk aggregation on an AnnData object.",
    lookFor:
      "Paste this into a Jupyter notebook or methods appendix so collaborators can reproduce your exported subset from the raw .h5ad / .zarr file.",
  },
};
