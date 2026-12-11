// Plain-English 2-part micro-explanations for /multiplex microscopy controls and canvas options.

export const MULTIPLEX_TOOLTIPS = {
  min_cutoff: {
    title: "Min Cutoff (Noise Floor)",
    what: "Minimum expression value required for a cell to light up in this channel. Cells at or below this cutoff are treated as unexpressed (0% brightness).",
    lookFor:
      "Raise Min Cutoff slightly above 0 to suppress low-level background scatter and isolate genuinely positive cells.",
  },
  max_contrast: {
    title: "Max Contrast (Saturation Ceiling)",
    what: "Expression level mapped to 100% channel brightness. Values above Max Contrast are clipped to full intensity.",
    lookFor:
      "Lower Max Contrast (or click Auto-Contrast) when a few extreme outlier cells make the rest of the tissue look too dim.",
  },
  auto_contrast: {
    title: "Auto-Contrast (99th Percentile)",
    what: "Automatically sets Min Cutoff to 0 and Max Contrast to the 99th percentile (p99) of non-zero expressing cells in the active sample.",
    lookFor:
      "One-click microscopy stretch that prevents 1% of hyper-expressing outliers from crushing the dynamic range of the tissue.",
  },
  mute_solo: {
    title: "Mute (Eye) & Solo (S) Controls",
    what: "Mute temporarily hides a channel without losing its gene or contrast sliders. Solo (S) isolates just that single channel so you can inspect its exact spatial pattern.",
    lookFor:
      "Flip Solo on and off between Ch1 and Ch2 to verify whether bright overlap regions are true co-expression or just one channel dominating.",
  },
  canvas_theme: {
    title: "Dark (Microscopy) vs. Light (Publication) Mode",
    what: "Dark mode uses classic fluorescence additive RGB blending on black (Cyan + Magenta = White). Light mode uses subtractive ink blending on white (ideal for paper figures).",
    lookFor:
      "Use Dark mode for interactive exploration of faint signals; switch to Light mode before clicking Export PNG for print-ready slides or manuscripts.",
  },
  overlap_legend: {
    title: "Active Channels & Overlap Legend",
    what: "Displays each unmuted channel's color and [Min..Max] contrast window, plus the exact blended color produced when two channels co-express in the same cell.",
    lookFor:
      "Use the Overlap swatch to immediately spot double-positive cells (e.g., bright white in Dark mode for Cyan + Magenta).",
  },
  cluster_filter: {
    title: "Filter by Cluster / Cell Type",
    what: "Restricts the microscopy overlay, co-expression stats, and spatial proximity check to cells belonging to a single cluster, cell type, or spatial niche.",
    lookFor:
      "Great for checking whether two genes co-express specifically inside one lineage (e.g., macrophages or T cells) rather than across the whole tissue.",
  },
  copos_only: {
    title: "Highlight Co-Positive (Double+) Only",
    what: "Shows ONLY cells that exceed the Min Cutoff in BOTH Channel 1 and Channel 2, hiding or dimming single-positive cells.",
    lookFor:
      "Instantly isolates rare double-positive populations (e.g., CD8+ GZMB+ cytotoxic T cells) without visual clutter from single-positive cells.",
  },
  coexpr_stats: {
    title: "Live Co-Expression Breakdown",
    what: "Counts cells passing your active Min Cutoff sliders in Channel 1 only, Channel 2 only, Both (Double+), or Neither (Double−).",
    lookFor:
      "Drag either channel's Min Cutoff slider to see how strict vs. lenient gating changes the Double+ population.",
  },
  pearson_r: {
    title: "Pearson Correlation (r)",
    what: "Linear correlation (−1 to +1) between continuous Channel 1 and Channel 2 expression across all active cells.",
    lookFor:
      "Positive r (>0.2) indicates genes tend to rise together in the same cells; negative r indicates mutually exclusive lineages.",
  },
  odds_ratio: {
    title: "Co-Expression Odds Ratio (OR)",
    what: "Ratio of how much more likely a Channel 1+ cell is to also be Channel 2+ compared to a Channel 1− cell (with 0.5 continuity correction).",
    lookFor:
      "OR > 2 indicates strong positive co-expression enrichment; OR ≈ 1 means independent expression; OR < 0.5 indicates mutual exclusivity.",
  },
  facs_quadrant: {
    title: "2-Gene FACS-Style Quadrant Scatter",
    what: "Plots Channel 1 expression (X-axis) against Channel 2 expression (Y-axis) for every cell, split into 4 quadrants by your live Min Cutoff crosshairs.",
    lookFor:
      "A clear diagonal or upper-right cloud confirms true co-expression; L-shaped hugging of the X and Y axes indicates mutually exclusive cell types.",
  },
  spatial_proximity: {
    title: "Spatial Proximity Check (Ch1+ → Ch2+)",
    what: "Measures the exact nearest-neighbor Euclidean distance from each Channel 1+ cell to the closest Channel 2+ cell, compared against a random tissue baseline.",
    lookFor:
      "An enrichment ratio > 1.2× (observed median distance shorter than random) suggests Ch1+ and Ch2+ cells physically sit next to each other—supporting paracrine Ligand–Receptor signaling!",
  },
};
