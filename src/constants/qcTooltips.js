// Concise, plain-English 2-part micro-explanations for every /qc card, chart, toggle, and table column.
// Each entry has: { title, what, lookFor }.

export const QC_TOOLTIPS = {
  // ── Top KPI Banner ──────────────────────────────────────────────────────────
  kpi_pre_post: {
    title: "Pre → Post Cells",
    what: "Total segmented cells before upstream QC filtering compared to cells kept in the active Zarr dataset.",
    lookFor:
      "Most healthy spatial tissues retain 70–95% of cells. Very low retention (<50%) can signal aggressive thresholds, poor tissue adhesion, or empty-glass FOVs.",
  },
  kpi_median_transcripts: {
    title: "Median Transcripts per Cell",
    what: "The middle value (50th percentile) of total detected RNA molecules per cell, with the interquartile range (25th–75th percentile).",
    lookFor:
      "Higher medians indicate stronger RNA capture. Compare across slides—a >2× drop on one slide often indicates RNA degradation or imaging batch effects.",
  },
  kpi_median_genes: {
    title: "Median Unique Genes per Cell",
    what: "The middle number of distinct genes detected per cell (transcriptional complexity).",
    lookFor:
      "Should scale smoothly with total transcripts. Very low unique genes despite high transcripts suggests a few hyper-abundant genes dominating capture.",
  },
  kpi_median_density: {
    title: "Median Transcript Density",
    what: "RNA transcripts normalized by cell area (counts per 100 µm²), separating cell size from RNA concentration.",
    lookFor:
      "True cells have consistent RNA density across sizes. Extremely low density points to over-expanded/empty segmentation polygons or tissue tears.",
  },
  kpi_est_fdr: {
    title: "Estimated Neg-Probe FDR",
    what: "Estimated false discovery rate: average negative control probe counts divided by average real gene transcripts, expressed as a percentage.",
    lookFor:
      "Values below 1% indicate clean, specific hybridization. Values above 2–5% suggest elevated background binding or optical decoding noise.",
  },

  // ── Pre-Filter Overview ─────────────────────────────────────────────────────
  pre_total_counts: {
    title: "Total Transcripts (Pre-Filter)",
    what: "Distribution of total RNA counts per cell before pipeline filtering, with the applied minimum cutoff line.",
    lookFor:
      "A bimodal peak near zero is normal (empty polygons/debris). The cutoff line should sit cleanly in the valley between debris and true cells.",
  },
  pre_n_genes: {
    title: "Unique Genes per Cell (Pre-Filter)",
    what: "Distribution of distinct genes detected per cell before filtering.",
    lookFor:
      "Healthy cells form a smooth bell or right-skewed distribution above the cutoff; a sharp spike at 0–5 genes represents background noise.",
  },
  pre_area: {
    title: "Cell Area (Pre-Filter)",
    what: "Distribution of segmented cell surface area (µm²) before filtering.",
    lookFor:
      "Watch for tiny fragments on the left (<15–20 µm²) and an extreme right tail of giant polygons (often merged doublets or segmentation bleed).",
  },
  pre_neg_probes: {
    title: "Negative Control Probes (Pre-Filter)",
    what: "Distribution of non-targeting control probes per cell before filtering.",
    lookFor:
      "The vast majority of cells should sit at 0. A long tail of cells with multiple negative probes indicates localized background or autofluorescence.",
  },
  pre_mad_lines: {
    title: "MAD Lines (3× & 5× MAD)",
    what: "Median Absolute Deviation (MAD) is a robust, outlier-resistant measure of spread. 3× MAD (strict) and 5× MAD (lenient) mark standard statistical outlier cutoffs.",
    lookFor:
      "Use these reference lines to check whether the pipeline's fixed cutoffs align with the natural statistical tails of your tissue.",
  },
  pre_pct_cut: {
    title: "% Removed Badge",
    what: "Bin-estimated percentage of pre-filter cells that fall outside the pipeline's red dashed threshold line for this single metric.",
    lookFor:
      "Helps pinpoint which individual filter removed the most cells. If one metric removes >30% alone, double-check that it isn't wiping out small real cells (e.g., T cells).",
  },
  pre_log_scale: {
    title: "Log X / Log Y Toggles",
    what: "Switches the histogram X-axis (metric values) or Y-axis (cell counts) to a logarithmic scale.",
    lookFor:
      "Turn on Log Y to clearly inspect small outlier tails and rare extreme cells that get flattened on a linear scale.",
  },
  pre_multi_slide: {
    title: "Multi-Slide Overlay",
    what: "Overlays normalized density curves for every slide on the same axes instead of showing a single aggregate histogram.",
    lookFor:
      "Well-matched slides overlap closely. Shifted peaks between slides reveal slide-to-slide batch effects in RNA capture or segmentation.",
  },

  // ── Distributions & Probes ──────────────────────────────────────────────────
  dist_negprb: {
    title: "Negative Control Probes (NegPrb)",
    what: "Probes designed not to match any endogenous transcript in the organism, measuring non-specific background binding.",
    lookFor:
      "Low mean (<0.5/cell), low % of cells >0, and estimated FDR <1% indicate clean assay specificity.",
  },
  dist_falsecode: {
    title: "Falsecode / Blank Probes",
    what: "Unassigned optical barcodes that should never occur in tissue, measuring imaging and barcode decoding errors.",
    lookFor:
      "Should remain near zero across cells. Elevated falsecode rates can indicate optical crowding or focus drift.",
  },
  dist_unassigned: {
    title: "Unassigned / Extracellular Transcripts",
    what: "Detected RNA transcripts that fell outside any segmented cell boundary (or per-cell unassigned metric if exported).",
    lookFor:
      "High unassigned rates (>30–40%) often mean cell segmentation boundaries are too tight or missing cytoplasmic extensions.",
  },
  dist_segmentation: {
    title: "Segmentation Methods",
    what: "Breakdown of how cells were segmented (e.g., nuclear-only vs. membrane/cytoplasm-expanded segmentation sets).",
    lookFor:
      "Check if one slide relies heavily on a fallback segmentation method, which can shift cell area and transcript counts.",
  },
  dist_plot_mode: {
    title: "Violin vs. Box Toggle",
    what: "Switches side-by-side slide comparisons between full density violins (showing multimodality) and compact boxplots (median + IQR).",
    lookFor:
      "Use Violin to spot bimodal populations or debris shoulders; use Box for crisp median/IQR comparison across many slides.",
  },
  dist_total_counts: {
    title: "Total Transcripts",
    what: "Total RNA molecules detected per post-filter cell.",
    lookFor:
      "Consistent medians across slides; watch for extreme outliers or very wide spread.",
  },
  dist_n_genes: {
    title: "Unique Genes",
    what: "Number of distinct genes with at least 1 transcript in each cell.",
    lookFor:
      "Should mirror total transcripts without collapsing to a small handful of genes.",
  },
  dist_genes_per_transcript: {
    title: "Genes / Transcripts Ratio",
    what: "Unique genes divided by total transcripts per cell (ranges 0 to 1), measuring library complexity.",
    lookFor:
      "Very low ratios (<0.15) mean a few genes account for nearly all counts; ratios near 1.0 occur in very low-count cells where every transcript is a different gene.",
  },
  dist_cell_area: {
    title: "Cell Area (µm²)",
    what: "Total 2D segmented area of each cell in square micrometers.",
    lookFor:
      "Should match expected biology (e.g., 30–250 µm² for most mammalian cells). Very large areas (>400 µm²) can indicate merged neighboring cells.",
  },
  dist_nucleus_area: {
    title: "Nucleus Area (µm²)",
    what: "Segmented nuclear area in square micrometers (typically from DAPI stain).",
    lookFor:
      "Stable nuclear size across slides confirms consistent DAPI imaging and nuclear segmentation.",
  },
  dist_nuc_cell_ratio: {
    title: "Nucleus-to-Cell Ratio",
    what: "Nucleus area divided by total cell area (0 to 1).",
    lookFor:
      "Values near 1.0 mean almost no cytoplasm was captured (common in lymphocytes or tight nuclear segmentation); very low values (<0.1) can flag over-expanded polygons.",
  },
  dist_log2_aspect: {
    title: "log₂(Aspect Ratio)",
    what: "Log₂ of cell major-to-minor axis ratio. 0 means a perfectly circular cell; 1 means 2× longer than wide.",
    lookFor:
      "Most cells sit between 0 and 1.5. Extreme values (>2.5) often mark elongated fibroblasts/myocytes or stretched segmentation artifacts along tissue folds.",
  },
  dist_density_100um2: {
    title: "Transcript Density (counts / 100 µm²)",
    what: "Total RNA transcripts per 100 µm² of cell area.",
    lookFor:
      "Highlights cells with unusually sparse RNA (possible empty/over-expanded boundaries) versus dense, transcriptionally active cells.",
  },
  dist_log2_density: {
    title: "log₂(Transcripts / Area)",
    what: "Log₂-transformed transcript density per µm², compressing heavy right tails into a symmetric bell curve.",
    lookFor:
      "Ideal for spotting bimodal density distributions (a low-density noise shoulder separated from true cells).",
  },
  col_pct_zero: {
    title: "% Zero",
    what: "Percentage of cells with an exact value of 0 for this metric.",
    lookFor:
      "For transcripts/genes, 0% is expected post-filter. For negative probes, a high % Zero (e.g. >80%) is ideal.",
  },
  col_iqr: {
    title: "IQR (Interquartile Range)",
    what: "The middle 50% of cells (25th to 75th percentile, Q1–Q3).",
    lookFor:
      "A robust measure of typical cell-to-cell spread unaffected by extreme outliers.",
  },
  col_mad: {
    title: "MAD (Median Absolute Deviation)",
    what: "Median distance of cells from the dataset median—an outlier-resistant alternative to standard deviation.",
    lookFor: "Used to compute 3× and 5× MAD statistical outlier boundaries.",
  },

  // ── Counts per Gene ─────────────────────────────────────────────────────────
  genes_scurve: {
    title: "Counts per Gene S-Curve",
    what: "Every gene in the panel plotted by its total expression/detection count on a Log₁₀ X-axis against its ascending rank on the Y-axis.",
    lookFor:
      "A smooth S-curve where real biological genes sit well to the right of Negative/System Control probes. Overlap between real genes and negative controls marks genes near the noise floor.",
  },
  genes_categories: {
    title: "Gene & Probe Categories",
    what: "Groups panel features into Pre-designed biological genes vs. Negative Control, System Control, or Falsecode/Blank probes.",
    lookFor:
      "Control probes should cluster at the bottom-left (lowest counts). Any control probe ranking high among real genes warrants investigation.",
  },
  genes_rank_table: {
    title: "Gene Rank Table",
    what: "Searchable, sortable list of all genes ranked from #1 (highest counts) downward. Click any row to pinpoint it on the S-curve.",
    lookFor:
      "Search for expected tissue marker genes to confirm they are strongly detected, or sort ascending to inspect low-count genes and control probes.",
  },

  // ── Area vs. Transcripts ────────────────────────────────────────────────────
  biv_heatmap: {
    title: "Cell Area vs. Total Transcripts (2D Density)",
    what: "Server-binned 2D density heatmap showing how cell size (µm²) relates to total RNA counts across all cells.",
    lookFor:
      "Healthy cells form a tight diagonal cloud rising from bottom-left to top-right. Off-diagonal clusters reveal segmentation artifacts.",
  },
  biv_scale: {
    title: "Log₁₀ vs. Linear Scale",
    what: "Toggles the heatmap axes between Log₁₀ (best for wide dynamic ranges) and Linear coordinates.",
    lookFor:
      "Log₁₀ makes small debris and density slope lines much easier to read; Linear highlights extreme giant doublets.",
  },
  biv_slopes: {
    title: "Diagonal Density Slope Lines",
    what: "Reference lines of constant transcript density (e.g., 10, 50, 200, 1000 counts per 100 µm²).",
    lookFor:
      "True cells typically track along a consistent density band. Cells dropping far below the lower slope lines have sparse RNA for their size.",
  },
  biv_quadrants: {
    title: "Four Diagnostic Quadrants",
    what: "Bottom-left: Debris/fragments (small & low RNA). Top-left: Compact/high-density cells (e.g., plasma cells). Top-right: Large or merged doublets. Bottom-right: Empty/over-expanded polygons.",
    lookFor:
      "Heavy density in Bottom-right (Empty Polygons) or Top-right (Merged Doublets) indicates segmentation tuning or stricter area/density cutoffs may help.",
  },

  // ── FOV Spatial Map ─────────────────────────────────────────────────────────
  fov_tiles: {
    title: "Per-FOV Spatial Tiles",
    what: "True-to-scale map of every Field of View (FOV) tile on the slide, colored by the selected QC metric.",
    lookFor:
      "Spatial gradients, dark stripes, or isolated red-outlined tiles reveal localized focus loss, tissue detachment, bubbles, or edge artifacts.",
  },
  fov_neighbor_z: {
    title: "FOV-to-Neighbor Z-Score (|Z| ≥ 2)",
    what: "Compares each FOV's median transcript count to its nearest neighboring FOVs on the same slide (in standard deviations).",
    lookFor:
      "Tiles with |Z| ≥ 2 (highlighted outline) are local spatial anomalies—e.g., a blurry or damaged FOV sitting next to healthy tissue.",
  },
  fov_neg_rate: {
    title: "Neg Control Rate (%)",
    what: "Percentage of cells in that FOV with at least one detected negative control probe.",
    lookFor:
      "Hotspots of high negative-probe rates point to localized background fluorescence, debris, or reagent pooling on part of the slide.",
  },
  fov_unassigned: {
    title: "Mean Unassigned Transcripts",
    what: "Average unassigned/extracellular transcript metric per FOV.",
    lookFor:
      "Elevated unassigned transcripts in specific FOVs suggest poor segmentation boundaries or tissue tearing in that region.",
  },
  fov_border_pct: {
    title: "Approx. % Border Cells",
    what: "Percentage of cells sitting near the outer edge of each FOV tile, where cells are often partially cut off by the imaging frame.",
    lookFor:
      "High border % on small or sparse FOVs can artificially lower median counts and cell areas.",
  },
  fov_table: {
    title: "Top FOVs to Inspect",
    what: "FOVs ranked by anomaly score (|Neighbor Z|). Click any row to highlight that exact tile on the spatial map above.",
    lookFor:
      "Inspect FOVs with |Z| ≥ 2, very low cell counts, or elevated negative-probe rates to decide whether to exclude damaged FOVs.",
  },

  // ── Interactive Thresholds ──────────────────────────────────────────────────
  int_sliders: {
    title: "Live Threshold Sliders & Presets",
    what: "Adjust minimum/maximum cutoffs client-side to preview which cells would be flagged without modifying the underlying Zarr file.",
    lookFor:
      "Try 3× MAD (strict) or 5× MAD (lenient) presets first, then watch both the Spatial Tissue Preview and Cluster-Loss chart before exporting.",
  },
  int_spatial_preview: {
    title: "Live Flagged-Cell Tissue Preview",
    what: "Plots kept cells in light gray and cells flagged by your current sliders in bright red at their real tissue coordinates.",
    lookFor:
      "Good QC removes scattered noise randomly across the tissue. If red cells form a clean anatomical layer or whole structure, your threshold is too strict!",
  },
  int_cluster_loss: {
    title: "Cluster-Loss Sanity Check",
    what: "Shows what percentage of each provisional cell cluster would be removed under your current sliders (sorted highest-loss first).",
    lookFor:
      "Watch out for rare or naturally low-RNA cell types (e.g., lymphocytes, T cells) losing >40–50% of their cells while larger epithelial cells stay untouched.",
  },
};
