"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Palette, RotateCcw, X } from "lucide-react";

const STORAGE_KEY = "svk_temp_theme_playground_v1";

export const THEME_PRESETS = [
  {
    id: "amaranth-licorice",
    name: "Amaranth & Licorice",
    note: "Inspired by your swatch: Licorice #191516, Raisin #382E31, Amaranth #AC274F, Blush #EB638B & Misty Rose #FFD9DA",
    colors: {
      bgApp: "#faf6f7",
      bgPanel: "#ffffff",
      bgSidebar: "#f5ecef",
      bgHeader: "#191516",
      primary: "#191516",
      accent: "#ac274f",
      borderMain: "#e5d5da",
      accentLight: "#ffd9da",
      primaryDark: "#382e31",
      accentDark: "#8a1e3f",
    },
  },
  {
    id: "scspatial-berry-ink",
    name: "scSpatial Berry & Ink",
    note: "Exact MkDocs brand: crisp white/gray, charcoal #111111 actions, berry-pink #d81b60 active states",
    colors: {
      bgApp: "#f5f5f5",
      bgPanel: "#ffffff",
      bgSidebar: "#f7f7f8",
      bgHeader: "#111111",
      primary: "#141414",
      accent: "#d81b60",
      borderMain: "#e0e0e0",
    },
  },
  {
    id: "academic-rose-slate",
    name: "Academic Rose & Slate",
    note: "Softer, lower-saturation rose-pink + cool slate for long lab sessions",
    colors: {
      bgApp: "#f8fafc",
      bgPanel: "#ffffff",
      bgSidebar: "#f1f5f9",
      bgHeader: "#1e293b",
      primary: "#334155",
      accent: "#be185d",
      borderMain: "#cbd5e1",
    },
  },
  {
    id: "spatial-cat",
    name: "Spatial Cat (Ink, Berry & Amber)",
    note: "Warm paper & sand surfaces echoing the golden tissue dots in the cat logo",
    colors: {
      bgApp: "#faf8f5",
      bgPanel: "#ffffff",
      bgSidebar: "#f4f0e8",
      bgHeader: "#18181b",
      primary: "#18181b",
      accent: "#d81b60",
      borderMain: "#e5dfd3",
      warning: "#d97706",
    },
  },
  {
    id: "berry-primary",
    name: "Berry Primary",
    note: "Berry-magenta primary buttons paired with crisp charcoal header & borders",
    colors: {
      bgApp: "#f8f7f9",
      bgPanel: "#ffffff",
      bgSidebar: "#f3f1f5",
      bgHeader: "#18181b",
      primary: "#d81b60",
      accent: "#b0154e",
      borderMain: "#e2dde6",
    },
  },
  {
    id: "original-blue",
    name: "Original Blue (Baseline)",
    note: "Current Spatial-VisKit default theme for instant A/B comparison",
    colors: {
      bgApp: "#f8fafc",
      bgPanel: "#ffffff",
      bgSidebar: "#f1f5f9",
      bgHeader: "#232834",
      primary: "#3b82f6",
      accent: "#3b82f6",
      borderMain: "#cbd5e1",
    },
  },
];

const DEFAULT_COLORS = THEME_PRESETS[5].colors;

function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixHex(hex, targetHex, weight) {
  const a = hexToRgb(hex);
  const b = hexToRgb(targetHex);
  if (!a || !b) return hex;
  return rgbToHex({
    r: a.r + (b.r - a.r) * weight,
    g: a.g + (b.g - a.g) * weight,
    b: a.b + (b.b - a.b) * weight,
  });
}

function applyThemeToDocument(colors) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const primaryLight =
    colors.primaryLight || mixHex(colors.primary, "#ffffff", 0.9);
  const primaryDark =
    colors.primaryDark || mixHex(colors.primary, "#000000", 0.22);
  const accentLight =
    colors.accentLight || mixHex(colors.accent, "#ffffff", 0.9);
  const accentDark =
    colors.accentDark || mixHex(colors.accent, "#000000", 0.18);
  const borderLight = mixHex(colors.borderMain, "#ffffff", 0.45);
  const borderDark = mixHex(colors.borderMain, "#000000", 0.2);

  root.style.setProperty("--bg-app", colors.bgApp);
  root.style.setProperty("--bg-panel", colors.bgPanel);
  root.style.setProperty("--bg-sidebar", colors.bgSidebar);
  root.style.setProperty("--bg-header", colors.bgHeader);
  root.style.setProperty("--primary", colors.primary);
  root.style.setProperty("--primary-light", primaryLight);
  root.style.setProperty("--primary-dark", primaryDark);
  root.style.setProperty("--accent", colors.accent);
  root.style.setProperty("--accent-light", accentLight);
  root.style.setProperty("--accent-dark", accentDark);
  root.style.setProperty("--border-main", colors.borderMain);
  root.style.setProperty("--border-light", borderLight);
  root.style.setProperty("--border-dark", borderDark);
  if (colors.warning) {
    root.style.setProperty("--warning", colors.warning);
  } else {
    root.style.removeProperty("--warning");
  }
}

function clearThemeOverrides() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const prop of [
    "--bg-app",
    "--bg-panel",
    "--bg-sidebar",
    "--bg-header",
    "--primary",
    "--primary-light",
    "--primary-dark",
    "--accent",
    "--accent-light",
    "--accent-dark",
    "--border-main",
    "--border-light",
    "--border-dark",
    "--warning",
  ]) {
    root.style.removeProperty(prop);
  }
}

function loadSavedState() {
  if (typeof window === "undefined") {
    return { presetId: "original-blue", colors: DEFAULT_COLORS };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { presetId: "original-blue", colors: DEFAULT_COLORS };
    const parsed = JSON.parse(raw);
    if (parsed?.colors?.primary) {
      return {
        presetId: parsed.presetId || "custom",
        colors: { ...DEFAULT_COLORS, ...parsed.colors },
      };
    }
  } catch {
    // ignore corrupted localStorage
  }
  return { presetId: "original-blue", colors: DEFAULT_COLORS };
}

const COLOR_FIELDS = [
  { key: "bgApp", label: "Background" },
  { key: "bgPanel", label: "Surface / Card" },
  { key: "bgSidebar", label: "Sidebar" },
  { key: "bgHeader", label: "Header" },
  { key: "primary", label: "Primary Action" },
  { key: "accent", label: "Accent / Active" },
  { key: "borderMain", label: "Border" },
];

export default function TempThemePlayground() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(loadSavedState);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (state.presetId === "original-blue") {
      clearThemeOverrides();
    } else {
      applyThemeToDocument(state.colors);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  const selectPreset = (preset) => {
    setState({ presetId: preset.id, colors: { ...preset.colors } });
  };

  const updateColor = (key, val) => {
    setState((prev) => ({
      presetId: "custom",
      colors: { ...prev.colors, [key]: val },
    }));
  };

  const handleReset = () => {
    setState({ presetId: "original-blue", colors: { ...DEFAULT_COLORS } });
  };

  const handleCopy = async () => {
    const c = state.colors;
    const payload = [
      `/* Selected Theme: ${state.presetId} */`,
      `:root {`,
      `  --bg-app: ${c.bgApp};`,
      `  --bg-panel: ${c.bgPanel};`,
      `  --bg-sidebar: ${c.bgSidebar};`,
      `  --bg-header: ${c.bgHeader};`,
      `  --primary: ${c.primary};`,
      `  --primary-light: ${c.primaryLight || mixHex(c.primary, "#ffffff", 0.9)};`,
      `  --primary-dark: ${c.primaryDark || mixHex(c.primary, "#000000", 0.22)};`,
      `  --accent: ${c.accent};`,
      `  --accent-light: ${c.accentLight || mixHex(c.accent, "#ffffff", 0.9)};`,
      `  --accent-dark: ${c.accentDark || mixHex(c.accent, "#000000", 0.18)};`,
      `  --border-main: ${c.borderMain};`,
      `  --border-light: ${mixHex(c.borderMain, "#ffffff", 0.45)};`,
      `  --border-dark: ${mixHex(c.borderMain, "#000000", 0.2)};`,
      `}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 left-4 z-[90] inline-flex items-center gap-2 px-3 py-2 rounded-full bg-panel text-textMain border border-borderMain shadow-lg hover:border-accent text-xs font-bold transition-all cursor-pointer"
        title="Open Temporary Theme Playground"
      >
        <span
          className="w-3 h-3 rounded-full border border-black/15 shrink-0"
          style={{ background: state.colors.accent }}
          aria-hidden="true"
        />
        <Palette size={14} aria-hidden="true" />
        <span>Theme Lab (Temp)</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-4 left-4 z-[90] w-80 max-h-[82vh] bg-panel text-textMain border border-borderMain rounded-xl shadow-2xl flex flex-col overflow-hidden">
      <div className="px-3.5 py-2.5 bg-header text-textInverse flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold">
          <Palette size={14} aria-hidden="true" />
          <span>Theme Lab (Temp)</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Collapse Theme Lab"
          className="p-1 rounded hover:bg-white/15 transition-colors cursor-pointer"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="p-3.5 overflow-y-auto flex flex-col gap-3.5 text-xs">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-textMuted mb-1.5">
            Curated Presets
          </div>
          <div className="flex flex-col gap-1.5">
            {THEME_PRESETS.map((preset) => {
              const active = state.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectPreset(preset)}
                  className={`text-left p-2 rounded-lg border transition-all cursor-pointer ${
                    active
                      ? "border-accent bg-accent-light/60"
                      : "border-borderLight bg-app hover:border-borderMain"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-textMain">
                      {preset.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {[
                        preset.colors.bgHeader,
                        preset.colors.primary,
                        preset.colors.accent,
                        preset.colors.bgApp,
                      ].map((hex, i) => (
                        <span
                          key={i}
                          className="w-3 h-3 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="text-[10px] text-textMuted leading-snug mt-0.5">
                    {preset.note}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2.5 border-t border-borderLight">
          <div className="text-[10px] font-bold uppercase tracking-wider text-textMuted mb-2">
            Fine-Tune Colors
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {COLOR_FIELDS.map(({ key, label }) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2"
              >
                <span className="text-[11px] font-medium text-textMain">
                  {label}
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={
                      /^#[0-9a-fA-F]{6}$/.test(state.colors[key] || "")
                        ? state.colors[key]
                        : "#000000"
                    }
                    onChange={(e) => updateColor(key, e.target.value)}
                    className="w-6 h-6 rounded border border-borderMain cursor-pointer bg-transparent p-0"
                  />
                  <input
                    type="text"
                    value={state.colors[key] || ""}
                    onChange={(e) => updateColor(key, e.target.value)}
                    className="w-20 px-1.5 py-0.5 rounded border border-borderMain bg-app text-[11px] font-mono text-textMain outline-none focus:border-accent"
                  />
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="px-3.5 py-2.5 border-t border-borderLight bg-app flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-borderMain bg-panel text-textMain hover:text-danger hover:border-danger text-[11px] font-semibold transition-colors cursor-pointer"
        >
          <RotateCcw size={12} aria-hidden="true" />
          Reset
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-textInverse text-[11px] font-bold shadow-sm transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check size={12} aria-hidden="true" />
              Copied!
            </>
          ) : (
            <>
              <Copy size={12} aria-hidden="true" />
              Copy Theme Values
            </>
          )}
        </button>
      </div>
    </div>
  );
}
