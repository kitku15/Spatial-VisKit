// Plain-English 2-part micro-explanations for /annotation controls, views, agreement metrics, and Insights.

export const ANNOTATION_TOOLTIPS = {
  flow_steps: {
    title: "Annotation Flow Steps",
    what: "Ordered sequence of clustering resolutions, cell-type annotations, or metadata categories to compare cell-by-cell from left to right.",
    lookFor:
      "Compare two clustering resolutions (e.g. n15 vs. n30) to check cluster stability, or map clusters → DiseaseType / Microenvironment to see biological alignment.",
  },
  slide_sample_filter: {
    title: "Slide & Sample Filter",
    what: "Restricts the Sankey diagram, overlap matrix, and agreement scores (ARI/NMI) to cells from a single Slide or Sample.",
    lookFor:
      "Check whether cluster agreement holds consistently on every individual slide, or if one slide has lower agreement due to batch effects.",
  },
  min_flow: {
    title: "Min-Flow Threshold (%)",
    what: "Hides tiny cross-cluster links below the chosen percentage of total cells (e.g. <0.5%) so the Sankey stays clean and readable.",
    lookFor:
      "Raise the slider slightly (0.3%–1.0%) to strip away stray boundary cells and reveal the dominant biological cluster transitions.",
  },
  view_sankey: {
    title: "Sankey Flow View",
    what: "Multi-step alluvial flow diagram where bar height is proportional to cell count and ribbon width shows how many cells transition between labels.",
    lookFor:
      "Clean 1-to-1 ribbons mean high stability. A single cluster splitting into two major ribbons indicates a sub-population emerging at higher resolution.",
  },
  view_matrix: {
    title: "Confusion / Overlap Matrix Heatmap",
    what: "Pairwise 2D heatmap comparing two adjacent steps (Row = Step A, Column = Step B) with exact overlap values printed inside each cell.",
    lookFor:
      "Much easier than a Sankey for inspecting exact percentages and Jaccard similarity when there are 10–20+ clusters.",
  },
  matrix_mode: {
    title: "Matrix Normalization Mode",
    what: "Row % shows where each Step A cluster goes; Col % shows where each Step B cluster comes from; Jaccard is |A ∩ B| / |A ∪ B| (0–1 symmetric overlap); Counts shows raw cells.",
    lookFor:
      "Use Jaccard Index to spot true 1-to-1 cluster matches (values near 1.0), and Row % / Col % to diagnose asymmetric splits or merges.",
  },
  metric_ari: {
    title: "Adjusted Rand Index (ARI)",
    what: "Measures overall agreement between two clusterings corrected for random chance (1.0 = identical partitions; 0.0 = random agreement; <0 = worse than chance).",
    lookFor:
      "ARI > 0.7 indicates strong clustering reproducibility; 0.4–0.7 indicates moderate agreement with notable splits/merges; <0.3 means substantially different groupings.",
  },
  metric_nmi: {
    title: "Normalized Mutual Information (NMI)",
    what: "Information-theoretic agreement score (0 to 1) measuring how much knowing a cell's label in Step A reduces uncertainty about its label in Step B.",
    lookFor:
      "Unlike ARI, NMI is more sensitive to rare clusters. High NMI (>0.75) with slightly lower ARI often means clusters are cleanly nested (one splits cleanly into sub-clusters).",
  },
  metric_purity: {
    title: "Weighted Mean Purity",
    what: "For each cluster, the fraction of its cells mapping to its single largest match in the next step, averaged across all cells.",
    lookFor:
      "High purity (>85%) means clusters stay cohesive. Low purity (<60%) signals a heterogeneous cluster fragmenting across multiple groups.",
  },
  metric_entropy: {
    title: "Mean Normalized Entropy",
    what: "Measures how evenly a cluster splits across multiple targets (0.00 = all cells go to one target; 1.00 = split completely evenly across all targets).",
    lookFor:
      "Lower is cleaner! A high-entropy node (>0.5) is an unstable or mixed cluster that deserves closer inspection.",
  },
  insight_panel: {
    title: "Bidirectional Node & Bridge Insights",
    what: "Hover or click any cluster node (to see both COMES FROM and BECOMES transitions + Purity/Entropy) or click an individual flow ribbon / matrix cell (to inspect that exact bridge).",
    lookFor:
      "Click a node or ribbon to pin it while you inspect its numbers, Top Marker Genes, and Spatial/UMAP location.",
  },
  spatial_umap_preview: {
    title: "Linked Spatial & UMAP Preview (WebGL)",
    what: "Plots the exact cells belonging to your selected Node OR split Bridge (Source → Target) on the tissue (x, y) coordinates or UMAP embedding.",
    lookFor:
      "For split flows (A → B), check whether those cells cluster in one anatomical region on tissue (a true sub-niche) or scatter randomly across boundaries (clustering jitter).",
  },
  top_markers: {
    title: "Top Biological Marker Genes",
    what: "Automatically fetched from precomputed Differential Expression JSONs (aux_data/de_analysis/) for the selected cluster, with Negative/SystemControl probes filtered out.",
    lookFor:
      "Use the top Log₂ FC genes to identify the biological cell type (e.g., EPCAM/KRT for epithelial, CD3/CD8 for T cells, CD68/C1QA for macrophages) before relabeling below.",
  },
  relabel_sandbox: {
    title: "Interactive Relabel & Merge Sandbox",
    what: "Map raw cluster IDs to biological cell-type names, merge multiple clusters by giving them the same name, preview the merged Sankey live, and export cell_annotations.csv + a Python/Scanpy snippet.",
    lookFor:
      "Nothing modifies your underlying Zarr file—use this sandbox to prototype cell-type annotations safely and reproduce them cleanly in Python.",
  },
};
