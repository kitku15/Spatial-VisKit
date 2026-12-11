import { largeColorPalette } from "../config/config";

export const PRESET_PALETTES = [
  {
    id: "okabe_ito",
    name: "Okabe-Ito (Colorblind-Safe)",
    colors: [
      "#E69F00",
      "#56B4E9",
      "#009E73",
      "#F0E442",
      "#0072B2",
      "#D55E00",
      "#CC79A7",
      "#4D4D4D",
      "#117733",
      "#88CCEE",
      "#DDCC77",
      "#CC6677",
      "#AA4499",
      "#332288",
      "#44AA99",
      "#882255",
    ],
  },
  {
    id: "npg",
    name: "Nature / NPG",
    colors: [
      "#E64B35",
      "#4DBBD5",
      "#00A087",
      "#3C5488",
      "#F39B7F",
      "#8491B4",
      "#91D1C2",
      "#DC0000",
      "#7E6148",
      "#B09C85",
      "#E18727",
      "#20854E",
      "#7876B1",
      "#6F99AD",
      "#FFDC91",
      "#EE4C97",
    ],
  },
  {
    id: "scanpy_tab20",
    name: "Scanpy / Tab20",
    colors: [
      "#1F77B4",
      "#FF7F0E",
      "#2CA02C",
      "#D62728",
      "#9467BD",
      "#8C564B",
      "#E377C2",
      "#7F7F7F",
      "#BCBD22",
      "#17BECF",
      "#AEC7E8",
      "#FFBB78",
      "#98DF8A",
      "#FF9896",
      "#C5B0D5",
      "#C49C94",
      "#F7B6D2",
      "#C7C7C7",
      "#DBDB8D",
      "#9EDAE5",
    ],
  },
  {
    id: "seurat_pastel",
    name: "Seurat / Pastel",
    colors: [
      "#F8766D",
      "#DE8C00",
      "#B79F00",
      "#7CAE00",
      "#00BA38",
      "#00C08B",
      "#00BFC4",
      "#00B4F0",
      "#619CFF",
      "#C77CFF",
      "#F564E3",
      "#FF64B0",
      "#FB9A99",
      "#A6CEE3",
      "#B2DF8A",
      "#FDBF6F",
    ],
  },
  {
    id: "viridis_turbo",
    name: "Viridis / Turbo",
    colors: [
      "#30123B",
      "#4662D7",
      "#35ABF8",
      "#1AE4B6",
      "#72FE5E",
      "#C8EF34",
      "#FABA39",
      "#F66B19",
      "#CB2A04",
      "#7A0403",
      "#440154",
      "#3B528B",
      "#21918C",
      "#5EC962",
      "#FDE725",
      "#2A788E",
    ],
  },
];

export const QUICK_SWATCHES = [
  "#E64B35",
  "#4DBBD5",
  "#00A087",
  "#3C5488",
  "#E69F00",
  "#CC79A7",
  "#2CA02C",
  "#9467BD",
  "#FF1493",
  "#334155",
];

export const COLOR_SETTINGS_TOOLTIPS = {
  overrides: {
    title: "Browser-Saved Color Overrides",
    what: "Custom colors are saved automatically in your browser's localStorage and immediately synchronized across Interactive Explorer, Composition, Annotation, CCC, Spatial Stats, TF, Signatures, DE, QC, and exported PNG legends.",
    lookFor:
      "Use 'Reset Category' or 'Reset All' to revert to default palette colors at any time.",
  },
  presets: {
    title: "Curated Scientific Palettes",
    what: "Applies a publication-ready color palette across every label in the selected category in one click.",
    lookFor:
      "Use Okabe-Ito for colorblind-safe figures, Nature / NPG for crisp journal aesthetics, or Shuffle to separate adjacent clusters that look too similar.",
  },
  sharing: {
    title: "Export & Import Lab Palettes (.json)",
    what: "Saves your entire custom color mapping to a portable JSON file (or loads one shared by a collaborator).",
    lookFor:
      "Commit or share the exported JSON alongside your manuscript scripts so every figure from your lab uses identical cluster colors.",
  },
};

export function normalizeHex(hex) {
  if (!hex || typeof hex !== "string") return null;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

/**
 * Unified deterministic color resolver shared across all views, Vitessce layers,
 * and exported PNG legends.
 * Priority:
 *  1. Category-scoped override: customColors[`${category}::${label}`]
 *  2. Flat label override: customColors[label]
 *  3. Prefix-stripped label override (e.g. "Cluster 0" -> "0")
 *  4. Deterministic palette fallback: largeColorPalette[fallbackIndex % len]
 */
export function resolveCategoryColor(
  category,
  label,
  customColors = {},
  fallbackIndex = 0,
) {
  const lbl = String(label ?? "").trim();
  if (customColors && typeof customColors === "object") {
    if (category) {
      const scoped = normalizeHex(customColors[`${category}::${lbl}`]);
      if (scoped) return scoped;
    }
    const direct = normalizeHex(customColors[lbl]);
    if (direct) return direct;

    const stripped = lbl
      .replace(/^Cluster[_\s]+/i, "")
      .replace(/^Cl[_\s]+/i, "")
      .trim();
    if (stripped && stripped !== lbl) {
      const strippedHit = normalizeHex(customColors[stripped]);
      if (strippedHit) return strippedHit;
    } else if (lbl) {
      const prefixedHit =
        normalizeHex(customColors[`Cluster_${lbl}`]) ||
        normalizeHex(customColors[`Cluster ${lbl}`]);
      if (prefixedHit) return prefixedHit;
    }
  }
  const idx = Number.isFinite(fallbackIndex) ? Math.abs(fallbackIndex) : 0;
  return largeColorPalette[idx % largeColorPalette.length];
}

export function hexToRgb(hex) {
  const clean = normalizeHex(hex) || "#3B82F6";
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return [r, g, b];
}
