export const DE_TOOLTIPS = {
  oneVsRest: {
    title: "One-vs-Rest Cluster Markers",
    what: "Compares expression in the selected cluster against all other cells combined to identify defining marker genes.",
    lookFor:
      "Genes with high positive Log2FC and low Adjusted P-value are specific markers for this cluster; click any gene on the Volcano or Table to inspect its expression violin.",
  },
  thresholds: {
    title: "Log2FC & Adjusted P-Value Cutoffs",
    what: "Log2 Fold Change measures effect size (+1 = 2x higher, -1 = 2x lower). Adjusted P-Value (FDR) controls false positives across all tested genes.",
    lookFor:
      "Tighten Log2FC (e.g., >= 1.5) to isolate strong lineage markers, or relax it to see subtle transcriptional shifts.",
  },
  volcano: {
    title: "Volcano Plot",
    what: "Plots statistical significance (-Log10 Adjusted P-Value) against effect size (Log2 Fold Change) for every tested gene.",
    lookFor:
      "Red points (top-right) are significantly upregulated markers; blue points (top-left) are depleted. Click any point to load its violin plot.",
  },
  violin: {
    title: "Cluster Expression Violin",
    what: "Shows the single-cell distribution of log-normalized expression for the selected gene across every cluster, with box + mean overlays.",
    lookFor:
      "Check both peak height and % Expressing. Toggle 'Hide Zeros' to inspect expression levels only among cells where the transcript was detected.",
  },
};

export const CONDITIONS_DE_TOOLTIPS = {
  comparison: {
    title: "Pairwise Condition DE",
    what: "Compares gene expression within a single cell type between two experimental or clinical conditions (Test vs. Reference).",
    lookFor:
      "Positive Log2FC means higher expression in the Test condition (left side of 'vs'); negative Log2FC means higher in the Reference condition.",
  },
  volcanoMa: {
    title: "Volcano vs. MA Plot",
    what: "Volcano plots Log2FC vs. statistical significance (-Log10 Adj. P). MA plots Log2FC vs. mean expression (baseMean) on a log scale.",
    lookFor:
      "Use the MA plot to verify that large fold changes aren't driven solely by ultra-lowly expressed genes (far left).",
  },
  splitViolin: {
    title: "Split Condition Violin",
    what: "Compares the single-cell distribution of a gene in Test (red, right half) vs. Reference (blue, left half) within the chosen cell type. Dotted lines show group means.",
    lookFor:
      "Compare both the mean shift and % expressing. Enable 'Hide Zeros' when spatial dropout makes the bulk of the violin sit at 0.",
  },
  hideZeros: {
    title: "Hide Zero-Count Cells",
    what: "Excludes cells with 0 detected transcripts for the plotted gene before rendering the violin and computing the dotted mean lines.",
    lookFor:
      "Useful in targeted spatial panels where many cells have 0 counts, letting you see whether expressing cells shift upward in intensity.",
  },
};

export const GSEA_TOOLTIPS = {
  nes: {
    title: "Normalized Enrichment Score (NES)",
    what: "Measures how strongly a pathway's genes cluster at the top (+NES, upregulated in Test) or bottom (-NES, downregulated in Test) of the ranked DE gene list, normalized for pathway size.",
    lookFor:
      "|NES| >= 1.5 with FDR q-val <= 0.05 indicates strong, coordinated pathway-level regulation.",
  },
  fdr: {
    title: "FDR q-val & Gene Set Size",
    what: "FDR q-val is the false-discovery-rate adjusted p-value across all pathways in the selected database. Min/Max Size bounds how many measured panel genes must overlap a pathway.",
    lookFor:
      "For targeted CosMx/Xenium panels (300–1,000 genes), keep Min Size small (5–10) so relevant pathways aren't filtered out.",
  },
  leadingEdge: {
    title: "Leading-Edge Genes",
    what: "The core subset of genes inside a pathway that contribute most strongly to its enrichment score peak.",
    lookFor:
      "Inspecting leading-edge genes tells you which concrete genes drive a pathway hit—and lets you jump straight into Multiplex Overlay to see them on tissue.",
  },
  network: {
    title: "Enrichment Network Map",
    what: "Connects enriched pathways (nodes colored by NES) with edges whose thickness reflects Jaccard gene overlap between pathways.",
    lookFor:
      "Clusters of connected nodes represent redundant biological themes (e.g., overlapping interferon/cytokine pathways). Click any node to view its leading-edge genes.",
  },
};

export const CCC_TOOLTIPS = {
  microenv: {
    title: "Microenvironment Filter",
    what: "Restricts CellPhoneDB interactions to cell types that physically co-occur within the selected spatial microenvironment region.",
    lookFor:
      "Switch between specific spatial niches (Region 0, 1, ...) to see how signaling rewires across tissue compartments.",
  },
  senderReceiver: {
    title: "Directed Sender → Receiver Filters",
    what: "Sender expresses the Ligand; Receiver expresses the cognate Receptor. Use the swap button to inspect reciprocal signaling between two cell types.",
    lookFor:
      "Isolating one Sender and one Receiver cleanly reveals the exact molecular axes mediating their crosstalk.",
  },
  strength: {
    title: "Interaction Strength & Min Cells",
    what: "Strength reflects the combined Ligand–Receptor mean expression score from CellPhoneDB. Min Cells filters out noisy edges involving rare cell types.",
    lookFor:
      "Raise Min Strength or use Top N in the Bubble Plot to focus on the dominant, high-confidence signaling pairs.",
  },
  views: {
    title: "Bubble Plot vs. Chord vs. Table",
    what: "Bubble Plot maps Ligand–Receptor pairs against Sender→Receiver pairs without visual overlap. Chord summarizes aggregate flow around a ring. Table supports search & CSV export.",
    lookFor:
      "Use Bubble Plot for reading exact L–R pairs cleanly; click any pair to verify spatial co-localization in Multiplex Overlay.",
  },
};

export const SPATIAL_CCC_TOOLTIPS = {
  target: {
    title: "LIANA+ Spatial Interaction Target",
    what: "LR_* scores measure single-cell local Ligand–Receptor co-expression weighted by physical spatial proximity. CCC_Factor* scores are NMF latent signaling programs combining many co-occurring LR pairs.",
    lookFor:
      "Use the ranked sidebar to find LR pairs with the highest mean score or % active cells, then open the Ligand + Receptor directly in Multiplex Overlay.",
  },
  ranking: {
    title: "Ranked Spatial LR Summary",
    what: "Aggregates each LR_* and CCC_Factor* column across the currently selected Slide/Sample, reporting Mean Score, 95th percentile, % Active Cells (>0), and the most enriched cluster.",
    lookFor:
      "Pairs with high p95 and moderate % Active often mark focal signaling hotspots (e.g., tumor-stroma boundary or immune niches).",
  },
};

export const CAUSAL_CCC_TOOLTIPS = {
  lrSignals: {
    title: "Condition-Altered LR Signals",
    what: "Shows Ligand–Receptor pairs whose signaling strength shifted between conditions. Color encodes the Wald statistic (Red = up in Test, Blue = up in Ref); dot size encodes -log10(p-value).",
    lookFor:
      "Click any dot to highlight that Receptor and its downstream signaling cascade inside the Causal Network on the right.",
  },
  tfShifts: {
    title: "Altered Receiver TF Activity",
    what: "Transcription factors inside the Receiver cell type whose inferred activity significantly changed between conditions (Wald statistic).",
    lookFor:
      "Click any TF bar to trace which upstream Receptors and Kinases connect to it in the Causal Network.",
  },
  causalNetwork: {
    title: "Prior Knowledge Causal Network",
    what: "Directed intracellular signaling graph linking altered Receptors (Green) through intermediate Kinases/Signaling proteins (Gray) to altered Transcription Factors (Purple).",
    lookFor:
      "Solid edges indicate activation (+1); dashed red edges indicate inhibition (-1). Use Node Search or click LR/TF items to highlight connected pathways.",
  },
};

export const SPATIAL_STATS_TOOLTIPS = {
  nhood: {
    title: "Neighborhood Enrichment (Z-Score)",
    what: "Tests whether two cell types are spatial neighbors more often (Z > 0, red) or less often (Z < 0, blue) than expected by random permutation of cell labels.",
    lookFor:
      "Strong positive values (Z >= 2) indicate co-localized niches; strong negative values (Z <= -2) indicate spatial exclusion or compartmentalization.",
  },
  pcf: {
    title: "Cross-PCF g(r) (Pair Correlation)",
    what: "Measures how likely Cell Type B is to be found at exact distance r (µm) from Cell Type A, relative to Complete Spatial Randomness (g(r) = 1).",
    lookFor:
      "Peaks above the red dashed line (g(r) > 1) reveal the physical interaction radius; dips below 1 indicate repulsion or exclusion zones. Overlay up to 4 pairs to compare.",
  },
  morph: {
    title: "Cell Morphometrics",
    what: "Physical segmentation geometry metrics per cell (Area, Perimeter, Convexity, Circularity, Principal Axis Angle) grouped by cluster.",
    lookFor:
      "Distinct morphological signatures help validate cell types (e.g., elongated fibroblasts vs. compact round lymphocytes) or spot segmentation artifacts.",
  },
  centrality: {
    title: "Network Centrality",
    what: "Graph-theoretic properties of each cell type in the tissue neighbor graph: Degree (average connections), Closeness (centrality in tissue), and Average Clustering (local tightness).",
    lookFor:
      "High Average Clustering indicates tight homotypic islands/nests; high Degree/Closeness marks broadly infiltrating or hub populations.",
  },
  moran: {
    title: "Moran's I Spatial Autocorrelation",
    what: "Measures whether a gene's expression is spatially clustered (I > 0) or randomly scattered (I ≈ 0) across the tissue, with Benjamini-Hochberg FDR significance.",
    lookFor:
      "Keep 'Hide Control Probes' enabled so CosMx NegPrb/SystemControl probes don't obscure biological spatial markers. Click any gene to inspect it in Multiplex.",
  },
};

export const TF_TOOLTIPS = {
  heatmap: {
    title: "TF Enrichment Heatmap (Z-Scaled)",
    what: "Summarizes inferred Transcription Factor regulon activity (from downstream target gene expression) Z-scaled across cell clusters.",
    lookFor:
      "Use 'Sort by Cluster' to bring a cluster's top master regulators to the left, and click any TF column to inspect its per-cluster bar and single-cell violin distribution.",
  },
  violin: {
    title: "Single-Cell TF Activity Distribution",
    what: "Plots cell-level inferred TF activity scores grouped by Cluster or by an experimental/clinical Condition.",
    lookFor:
      "Check whether a TF's enrichment is uniform across a cluster or driven by a specific subpopulation or condition (e.g., inflamed vs. non-inflamed).",
  },
};

export const SIGNATURE_TOOLTIPS = {
  score: {
    title: "Gene Signature Score",
    what: "Aggregates expression of a curated gene set (e.g., Inflammatory, Epithelial) into a single continuous pathway/program score per cell.",
    lookFor:
      "Compare signature scores across clusters or conditions using the Single-Cell Violin tab, then click individual genes below or jump to Multiplex to verify co-expression on tissue.",
  },
  inspector: {
    title: "Signature Gene Inspector",
    what: "Lists the constituent genes defining the active signature. Highlighted badges indicate genes measured in this spatial panel.",
    lookFor:
      "Click any single gene to overlay it on the Vitessce map, or click 'Inspect Top 5 in Multiplex' to check whether the signature genes co-localize in the same cells.",
  },
};
