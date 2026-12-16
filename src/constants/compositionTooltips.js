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
    what: "Compare % of cells (normalized to 100%), raw cell counts, or density (cells/mm² of occupied tissue area).",
    lookFor:
      "In Proportions (%), one expanding population makes others appear to shrink—check cells/mm² for true tissue density.",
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
    what: "Plots each replicate's proportion, count, or density as individual dots and boxplots per X-axis group.",
    lookFor:
      "Verify that pooled shifts separate consistently across replicates rather than being driven by one outlier FOV or sample.",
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
    what: "Tests which cell types or clusters are enriched or depleted in Group B relative to Group A.",
    lookFor:
      "Red bars (right) are enriched in Group B; blue bars (left) are depleted—click any bar to highlight it on tissue.",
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
    what: "False Discovery Rate adjusted p-value across tested clusters (* < 0.05, ** < 0.01, *** < 0.001).",
    lookFor:
      "Always pair FDR with effect size (|Log₂ FC|) and check Replicate FDR when ≥3 replicates exist.",
  },
  rep_test: {
    title: "Replicate Mann-Whitney U Test",
    what: "Tests whether per-replicate cluster percentages differ consistently between Group B and Group A (requires ≥3 replicates/group).",
    lookFor:
      "More conservative and reliable than pooled cell-level Fisher tests because it accounts for replicate variability.",
  },
  spatial_preview: {
    title: "Linked Spatial Tissue Preview",
    what: "Highlights the selected cluster against muted background cells on the active slide's tissue coordinates.",
    lookFor:
      "Click any cluster in the charts or table to see whether it forms a localized niche or spreads diffusely.",
  },
};
