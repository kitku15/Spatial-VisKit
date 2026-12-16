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
      "• Spatial & UMAP: Explore the tissue map and UMAP side-by-side with synced selection.\n" +
      "• Coloring: Use 'Color By' to color cells by Clusters, Annotations, or Metadata.\n" +
      "• Gene Expression: Click any gene in the bottom-right list to overlay its expression heatmap.\n" +
      "• Pie Chart Filtering: Click a slice in the composition chart to highlight only that cell type.",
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
};
