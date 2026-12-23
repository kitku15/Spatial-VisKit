export const tabInfo = {
  qc: {
    title: "Quality Control Guide",
    content:
      "• Overview: View pre-filter distributions of total transcripts, unique genes, cell area, and nucleus signal.\n" +
      "• Thresholds: Red dashed lines mark the QC cutoffs used to remove noise and artifacts.\n" +
      "• Slide Selection: View aggregate metrics across all slides, or inspect an individual slide for batch effects.",
  },
  interactive: {
    title: "Interactive Explorer Guide",
    content:
      "• Tissue & UMAP Explorer: View filled cell polygons or fast GPU dots in Tissue, UMAP, or independent Side-by-Side mode, with Color By, Gene Overlays, and Composition tabs on the right.\n" +
      "• 3D Depth Modes: Inspect measured Proseg Z elevation on Tissue, or stack custom Compartments and Cell Types in 3D across both Tissue and UMAP.\n" +
      "• Tissue ↔ UMAP Morph: Drag the Tissue–UMAP slider (or press U) to smoothly morph cells between Tissue and UMAP coordinates.\n" +
      "• Sample Badges: In Slide view (Sample = All), left-click a sample badge to filter directly to that sample, or right-click it to expand per-sample cell counts.\n" +
      "• Freehand Lasso & Single-Cell Contacts: Press L to draw a Lasso ROI (highlighted across both Tissue & UMAP and saved to Cohorts), or click any cell for its 54 µm neighbourhood and Delaunay direct contacts (press Esc to clear).",
  },
  composition: {
    title: "Composition Analysis Guide",
    content:
      "• Compare cell-type proportions, counts, or tissue densities across conditions or samples.\n" +
      "• Filter By (Optional): Isolate a subset of cells before charting (e.g., only 'Immune' cells).\n" +
      "• X-Axis Group: Defines the columns on the chart (e.g., Condition or Sample ID).\n" +
      "• Breakdown/Colors: Defines the cell types or clusters shown in each group.",
  },
  multiplex: {
    title: "Multiplex Gene Overlay Guide",
    content:
      "• Additive Blending: Visualize up to 5 spatial genes simultaneously using additive RGB blending (e.g., Red + Green = Yellow).\n" +
      "• Thresholds: Adjust each channel's cutoff slider to suppress background noise and highlight strong signals.\n" +
      "• Spatial Context: Select a specific Sample to view tissue without overlapping coordinates.",
  },
  stats: {
    title: "Spatial Statistics Guide",
    content:
      "• Neighborhoods: Heatmap of cell-type colocalization (red) or avoidance (blue) based on Z-scores.\n" +
      "• Distances (PCF): Pair Correlation Function curves—spikes above the red dashed line show the interaction radius (µm).\n" +
      "• Morphology: Compare physical cell geometry (e.g., Area) across clusters.\n" +
      "• Autocorrelation: Identify spatially structured genes and hubs via Network Centrality and Moran's I.\n" +
      "• Spatial View: Map clusters or search genes on the right to verify spatial statistics on tissue.",
  },
  tf: {
    title: "Transcription Factor Analysis Guide",
    content:
      "• Enrichment Heatmap: Displays Z-scaled TF activity scores per cell type.\n" +
      "• Spatial/UMAP Explorer: Click a TF to view its predicted activity across tissue and UMAP.\n" +
      "• Thresholding: Adjust 'Min Color Threshold' to hide low-activity background cells.",
  },
  ccc: {
    title: "Cell-Cell Communication Guide",
    content:
      "• Chord Diagram: Directed ligand–receptor interactions from Sender (thick base) to Receiver.\n" +
      "• Filters: Isolate interactions by Microenvironment, Sender/Receiver cell type, or Ligand–Receptor pair.\n" +
      "• Visual Settings: Switch 'Color By' to trace outgoing signals, incoming signals, or pair types.",
  },
  annotation: {
    title: "Cell Type Annotation Guide",
    content:
      "• Sankey Diagram: Compare how cells map across clustering resolutions or annotation methods.\n" +
      "• Hover Insights: Hover or click any cluster node to inspect its cell count, purity, and markers.\n" +
      "• Flow Tracking: Inspect where cells came from (Previous Step) and how they split (Next Step).",
  },
  deAnalysis: {
    title: "Cluster DE Analysis Guide",
    content:
      "• Target Cluster: Choose an annotation and cluster to view its defining marker genes vs. all other cells.\n" +
      "• Volcano Plot: Significance vs. Log₂FC—top-right genes are upregulated markers.\n" +
      "• Marker Table: Browse top defining genes for every cluster.\n" +
      "• Violin Plot: Click or search any gene to compare its expression across all clusters.",
  },
  conditionsDe: {
    title: "Conditions DE Guide",
    content:
      "• Pairwise Comparison: Select a cell type and two conditions to compare.\n" +
      "• Volcano & Table: View top upregulated and downregulated genes between conditions.\n" +
      "• Split Violins: Compare up to 3 genes side-by-side; dotted lines mark group means.\n" +
      "• Hide Zeros: Exclude 0-count cells to compare shifts among expressing cells.",
  },
  spatialCcc: {
    title: "Spatial CCC (LIANA) Guide",
    content:
      "• Interaction Mapping: Select a Ligand–Receptor pair or communication factor to view its spatial footprint.\n" +
      "• Intensity Threshold: Adjust 'Min Color Threshold' to hide low-scoring background cells.\n" +
      "• Single-Cell Resolution: Captures local cell–cell communication across physical space.",
  },
  causal: {
    title: "Condition Signaling (Causal) Guide",
    content:
      "• Maps how condition-altered Ligand–Receptor signals link through intracellular kinases to downstream Transcription Factors.\n" +
      "• Condition-Altered Signals (Top-Left): Ligand–Receptor pairs up-regulated (Red) or down-regulated (Blue) between conditions.\n" +
      "• Altered TF Activity (Bottom-Left): Transcription Factors shifted in the Receiver cell.\n" +
      "• Causal Network (Right): Links Receptors (Green) through Kinases (Grey) to TFs (Purple). Solid = Activation, Dashed = Inhibition.",
  },
  gsea: {
    title: "Interactive GSEA Guide",
    content:
      "• Overview: Run Gene Set Enrichment Analysis (GSEA) to identify enriched pathways between conditions.\n" +
      "• Tuning: Choose a Cell Type, Database (e.g., KEGG, Reactome), and size/significance thresholds.\n" +
      "• Dual-Axis Plot: Compares Normalized Enrichment Score (NES, bars) against significance (line).\n" +
      "• Network Map: Connects pathways that share overlapping leading-edge genes.",
  },
  signatures: {
    title: "Gene Signature Scoring Guide",
    content:
      "• Signature Scores: Visualize continuous pathway/program scores (e.g., Inflammatory, Epithelial) across tissue space or UMAP.\n" +
      "• Analytics Tabs: Compare cluster means (Bar / Heatmap) or inspect single-cell score distributions across Clusters or Conditions (Single-Cell Violins).\n" +
      "• Gene Inspector: Click any gene to overlay its raw expression on the map, or open the top 5 signature genes together in Multiplex Overlay.",
  },
  compare: {
    title: "Custom Cohorts & ROIs Guide",
    content:
      "• Cohort Builder: Compare any two cell groups side-by-side — saved lasso ROIs, Slides, Samples, Conditions, GeoJSON regions, or any metadata column.\n" +
      "• Replicate-Aware Stats: Automatically uses sample-level tests when >= 3 biological replicates exist per cohort, or exploratory cell-level tests otherwise.\n" +
      "• Multi-Modal Tabs: Inspect differences across Composition, QC, Morphometrics, Signatures, Spatial LR, TF Activity, and Differential Expression.",
  },
  export: {
    title: "Export & Figures Guide",
    content:
      "• Cohort & Metadata Filters: Start from a saved lasso ROI or combine categorical/numeric filters with AND/OR logic.\n" +
      "• Data Exports: Download filtered cell metadata, expression matrices (CSV/Parquet), or reproducible Python snippets.\n" +
      "• High-DPI Figures: Render publication-ready spatial or UMAP figures with custom legends and scale bars.",
  },
  colors: {
    title: "Color Palette Guide",
    content:
      "• Instant Sync: Customizing any cluster or metadata color updates all interactive maps, plots, and exported figures immediately.\n" +
      "• Presets & Overrides: Apply curated palettes to an entire category or fine-tune individual labels.\n" +
      "• Lab Sharing: Export your palette overrides as JSON and import them on another machine to keep figures consistent.",
  },
};
