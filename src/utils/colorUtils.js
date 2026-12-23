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

export const MAJOR_GROUP_PALETTES = [
  {
    id: "classic_rbyg",
    name: "Classic (Red / Blue / Yellow / Green)",
    colors: [
      "#DC2626", // Red
      "#2563EB", // Blue
      "#D97706", // Amber / Yellow
      "#16A34A", // Green
      "#9333EA", // Purple
      "#0891B2", // Cyan / Teal
      "#DB2777", // Magenta / Pink
      "#475569", // Slate
    ],
  },
  {
    id: "okabe_major",
    name: "Okabe-Ito",
    colors: [
      "#0072B2",
      "#D55E00",
      "#009E73",
      "#E69F00",
      "#CC79A7",
      "#56B4E9",
      "#332288",
      "#4D4D4D",
    ],
  },
  {
    id: "npg_major",
    name: "Nature / NPG",
    colors: [
      "#E64B35",
      "#3C5488",
      "#00A087",
      "#E18727",
      "#7876B1",
      "#4DBBD5",
      "#EE4C97",
      "#7E6148",
    ],
  },
];

export function hexToHsl(hex) {
  const [r255, g255, b255] = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

export function hslToHex(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (v) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Generate N perceptually distinct, readable shades of a lineage base color.
 * Keeps shades away from pure white/black and adds a gentle analogous hue
 * drift when a group has many subtypes so every cluster remains distinguishable.
 */
export function generateLineageShades(
  baseHex,
  count,
  spread = "balanced",
  reverse = false,
) {
  const clean = normalizeHex(baseHex) || "#2563EB";
  if (count <= 0) return [];
  if (count === 1) return [clean];

  const [baseH, baseS, baseL] = hexToHsl(clean);
  let minL;
  let maxL;
  let hueDrift = count >= 5 ? 14 : count >= 3 ? 8 : 4;

  if (spread === "subtle") {
    minL = Math.max(24, baseL - 15);
    maxL = Math.min(80, baseL + 15);
    hueDrift *= 0.5;
  } else if (spread === "vivid") {
    minL = 22;
    maxL = 82;
    hueDrift *= 1.3;
  } else {
    minL = 28;
    maxL = 78;
  }

  // For yellow/amber hues (35°–68°), slightly avoid muddy dark olives
  if (baseH >= 35 && baseH <= 68) {
    minL = Math.max(minL, 34);
    maxL = Math.min(84, maxL + 4);
  }

  const shades = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const l = maxL - t * (maxL - minL); // light -> dark
    const h = baseH + (t - 0.5) * hueDrift;
    // Slight saturation lift in midtones so pale/dark ends stay vibrant
    const s =
      baseS < 12
        ? baseS
        : Math.max(28, Math.min(95, baseS + (0.5 - Math.abs(t - 0.5)) * 10));
    shades.push(hslToHex(h, s, l));
  }

  return reverse ? shades.reverse() : shades;
}
