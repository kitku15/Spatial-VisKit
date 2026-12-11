// Plain-English 2-part micro-explanations for /composition controls, view modes, metric modes, and table columns.

export const COMPOSITION_TOOLTIPS = {
  filter_by: {
    title: "Filter By (Subset Cells)",
    what: "Optionally restrict the entire analysis to a single slice of the dataset (for example, only one Slide, only Inflamed tissue, or one Spatial Microenvironment).",
    lookFor:
      "Use this to control for confounders—e.g., comparing Healthy vs. UC within a single niche or checking whether one slide drives an overall trend.",
  },
  xaxis_group: {
    title: "X-Axis Group",
    what: "The biological condition, sample, slide, FOV, or spatial niche placed along the horizontal axis (each bar or heatmap column).",
    lookFor:
      "Start with a condition (e.g., DiseaseType or Inflammation) for high-level trends, then switch to sample_id or fov to verify consistency across replicates.",
  },
  breakdown_col: {
    title: "Breakdown / Cell Types",
    what: "The cell type, cluster, or annotation category used to color and split each group.",
    lookFor:
      "Compare broad annotations first, then switch to finer Leiden clusters to pinpoint which specific sub-population is expanding or shrinking.",
  },
  metric_mode: {
    title: "Proportions (%) vs. Counts vs. Cells/mm²",
    what: "Proportions normalize every bar to 100%; Raw Counts show absolute cell numbers; Cells/mm² divides cell counts by occupied cellular area (sum of Area.um² ÷ 10⁶).",
    lookFor:
      "Watch for compositional bias: in Proportions (%), if one cell type (e.g., immune infiltrate) expands sharply, all other cell types appear to shrink even if their true tissue density (cells/mm²) never changed!",
  },
  view_stacked: {
    title: "Stacked Bar Chart",
    what: "Shows the composition of each X-axis group as stacked segments with total cell counts (n=) labeled above every bar.",
    lookFor:
      "Great for big-picture shifts among abundant cell types. Click any legend item to toggle it, or switch to Heatmap when inspecting rare (<5%) clusters.",
  },
  view_heatmap: {
    title: "Composition Heatmap",
    what: "Displays every cluster (rows) across every X-axis group (columns) as a color-coded matrix with exact numeric values inside each cell.",
    lookFor:
      "Much easier than stacked bars for spotting 2×–5× changes in rare populations (e.g., a 0.8% → 2.4% shift that is invisible in a 100% stacked bar).",
  },
  view_replicates: {
    title: "Grouped Box & Strip Plot (Replicates)",
    what: "Computes each cluster's proportion, count, or density separately inside each replicate (sample_id or fov) and plots individual dots + boxplots per X-axis group.",
    lookFor:
      "Checks biological reproducibility! A big difference in pooled stacked bars is only trustworthy if the replicate dots separate consistently rather than coming from a single outlier FOV/sample.",
  },
  replicate_col: {
    title: "Replicate Unit",
    what: "Defines the independent sampling unit (e.g., sample_id or fov) used to generate individual points in the Box & Strip plot.",
    lookFor:
      "Use sample_id for true sample-level variation, or fov for spatial variability across fields of view within a slide.",
  },
  bar_sort: {
    title: "Group Sorting",
    what: "Orders X-axis groups alphabetically, by total cell count (largest first), or by the abundance of a specific cluster you pick.",
    lookFor:
      "Sorting by a key cluster (e.g., immune or tumor cluster) immediately ranks samples/FOVs from lowest to highest infiltration.",
  },
  summary_table: {
    title: "Composition Summary Table & CSV Export",
    what: "Exact numeric breakdown for every X-axis group (Total Cells, Occupied Area in mm², and each cluster's value in your active metric mode).",
    lookFor:
      "Check Total Cells (n) and Area (mm²) to make sure a dramatic percentage jump isn't caused by a tiny group with very few cells. Click Export CSV to download for R/Python.",
  },
  diff_abundance: {
    title: "Differential Abundance (Group B vs. Group A)",
    what: "Statistically tests which cell types or clusters are enriched or depleted in Target (Group B) relative to Reference (Group A).",
    lookFor:
      "Bars extending right (red) are enriched in Group B; bars extending left (blue) are depleted in Group B (higher in Group A). Click any bar to highlight that cluster on the Spatial Tissue Preview!",
  },
  log2_fc: {
    title: "Log₂ Fold-Change (Log₂ FC)",
    what: "Log₂ ratio of cluster proportion in Group B divided by Group A (with a 0.01% pseudocount). +1.0 = 2× higher in Group B; −1.0 = 2× lower; 0 = unchanged.",
    lookFor:
      "Focus on clusters with both a meaningful effect size (|Log₂ FC| ≥ 0.5–1.0) and statistical significance (FDR < 0.05), not tiny 0.1% shifts with huge cell counts.",
  },
  odds_ratio: {
    title: "Odds Ratio (OR)",
    what: "From the 2×2 Fisher's exact contingency table comparing cluster membership in Group B vs. Group A. OR > 1 means enriched in Group B; OR < 1 means depleted.",
    lookFor:
      "An OR of 2.0 means a cell in Group B has roughly twice the odds of belonging to this cluster compared to Group A.",
  },
  fdr: {
    title: "Benjamini-Hochberg FDR (q-value)",
    what: "False Discovery Rate adjusted p-value correcting for testing many clusters simultaneously. Stars: * < 0.05, ** < 0.01, *** < 0.001.",
    lookFor:
      "Note: Pooled cell-level Fisher tests have very high power with tens of thousands of cells—always pair FDR with effect size (|Log₂ FC|) and, when ≥3 FOV/sample replicates exist, check the Replicate FDR!",
  },
  rep_test: {
    title: "Replicate Mann-Whitney U Test",
    what: "Tests whether per-replicate cluster percentages (e.g., across FOVs or samples) differ consistently between Group B and Group A (requires ≥3 replicates per group).",
    lookFor:
      "Much more conservative and reliable than pooled cell-level Fisher p-values because it accounts for spatial/sample-to-sample variability instead of treating every cell as independent.",
  },
  spatial_preview: {
    title: "Linked Spatial Tissue Preview (WebGL)",
    what: "Highlights the currently selected cluster in its cluster color against muted slate-gray background cells on the real tissue coordinates of the active slide.",
    lookFor:
      "Click any cluster in the Stacked Bar, Heatmap, Summary Table, or Differential Abundance chart to immediately see whether an enriched cluster forms a localized lesion/niche or spreads diffusely.",
  },
};
