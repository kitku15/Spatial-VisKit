"use client";

import { useState, useEffect, useMemo } from "react";
import { largeColorPalette } from "../config/config";
import InfoTooltip from "../components/ui/InfoTooltip";
import {
  PRESET_PALETTES,
  QUICK_SWATCHES,
  COLOR_SETTINGS_TOOLTIPS,
  resolveCategoryColor,
  normalizeHex,
} from "../utils/colorUtils";
import { useDataset } from "../providers/viewerContext";
import { useObsQuery } from "../hooks/useDatasetQueries";

const MAX_CATEGORIES_LIMIT = 100;

function LabelColorCard({
  category,
  label,
  cellCount,
  currentColor,
  isOverridden,
  onChangeColor,
  onResetLabel,
}) {
  const [hexDraft, setHexDraft] = useState(currentColor);

  useEffect(() => {
    setHexDraft(currentColor);
  }, [currentColor]);

  const commitHex = (raw) => {
    const valid = normalizeHex(raw.startsWith("#") ? raw : `#${raw}`);
    if (valid) {
      onChangeColor(label, valid);
    } else {
      setHexDraft(currentColor);
    }
  };

  return (
    <div
      className={`flex flex-col gap-2 p-3 rounded-lg border transition bg-app ${
        isOverridden
          ? "border-primary/60 shadow-sm"
          : "border-borderLight hover:border-borderMain"
      }`}
    >
      <div className="flex items-center gap-2.5">
        {/* Native color picker styled as crisp swatch */}
        <label
          className="relative w-9 h-9 rounded-md border border-borderMain shadow-inner shrink-0 cursor-pointer overflow-hidden"
          style={{ backgroundColor: currentColor }}
          title={`Pick color for ${label}`}
        >
          <input
            type="color"
            aria-label={`Color picker for ${category} ${label}`}
            value={currentColor}
            onChange={(e) => onChangeColor(label, e.target.value.toUpperCase())}
            className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
          />
        </label>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span
              className="text-sm font-bold text-textMain truncate"
              title={label}
            >
              {label}
            </span>
            {isOverridden && (
              <button
                type="button"
                onClick={() => onResetLabel(label)}
                title="Revert this label to default"
                className="text-[10px] font-bold text-textMuted hover:text-danger shrink-0"
              >
                ↺
              </button>
            )}
          </div>
          <div className="text-[11px] text-textMuted font-medium">
            n = {cellCount.toLocaleString()} cells
          </div>
        </div>
      </div>

      {/* Editable Hex Code input */}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          aria-label={`Hex code for ${label}`}
          value={hexDraft}
          onChange={(e) => setHexDraft(e.target.value)}
          onBlur={() => commitHex(hexDraft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitHex(hexDraft);
          }}
          maxLength={7}
          className="w-full border border-borderMain bg-panel text-textMain font-mono text-xs px-2 h-7 rounded outline-none focus:border-primary uppercase"
        />
      </div>

      {/* Quick 1-click preset swatch chips */}
      <div className="flex items-center gap-1 flex-wrap">
        {QUICK_SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            title={`Set ${label} to ${hex}`}
            onClick={() => onChangeColor(label, hex)}
            className={`w-4 h-4 rounded-sm border transition-transform hover:scale-110 ${
              currentColor.toUpperCase() === hex.toUpperCase()
                ? "border-slate-900 ring-1 ring-slate-900 scale-110"
                : "border-black/15"
            }`}
            style={{ backgroundColor: hex }}
          />
        ))}
      </div>
    </div>
  );
}

export default function ColorSettings({
  customColors,
  setCustomColors,
  datasetConfig,
}) {
  const { dataUrl, configB64 } = useDataset();
  const { data: obsData = null, isLoading } = useObsQuery(dataUrl, configB64);

  const primaryCol = datasetConfig?.primary_annotation || "";

  // Sort categories with primary annotation pinned first
  const categoryStats = useMemo(() => {
    if (!obsData) return [];
    const cols = Object.keys(obsData);
    const items = cols.map((col) => {
      const arr = obsData[col] || [];
      const counts = {};
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i];
        if (!v || v === "nan" || v === "None") continue;
        counts[v] = (counts[v] || 0) + 1;
      }
      const labels = Object.keys(counts).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true }),
      );
      const overrideCount = labels.filter((l) =>
        Boolean(customColors[`${col}::${l}`] || customColors[l]),
      ).length;
      return {
        col,
        labels,
        counts,
        nUnique: labels.length,
        overrideCount,
        isPrimary: col === primaryCol,
      };
    });

    items.sort((a, b) => {
      if (a.isPrimary && !b.isPrimary) return -1;
      if (!a.isPrimary && b.isPrimary) return 1;
      const aLeiden = a.col.toLowerCase().includes("leiden");
      const bLeiden = b.col.toLowerCase().includes("leiden");
      if (aLeiden && !bLeiden) return -1;
      if (!aLeiden && bLeiden) return 1;
      return a.col.localeCompare(b.col);
    });
    return items;
  }, [obsData, primaryCol, customColors]);

  const [selectedCol, setSelectedCol] = useState("");
  const [labelSearch, setLabelSearch] = useState("");
  const [sortMode, setSortMode] = useState("label"); // "label" | "count"
  const [importStatus, setImportStatus] = useState("");

  useEffect(() => {
    if (categoryStats.length > 0 && !selectedCol) {
      setSelectedCol(categoryStats[0].col);
    }
  }, [categoryStats, selectedCol]);

  const activeCategoryObj = useMemo(
    () =>
      categoryStats.find((c) => c.col === selectedCol) ||
      categoryStats[0] ||
      null,
    [categoryStats, selectedCol],
  );

  const uniqueLabels = useMemo(
    () => activeCategoryObj?.labels || [],
    [activeCategoryObj],
  );
  const labelCounts = useMemo(
    () => activeCategoryObj?.counts || {},
    [activeCategoryObj],
  );
  const isTooManyCategories = uniqueLabels.length > MAX_CATEGORIES_LIMIT;

  const displayedLabels = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    let list = uniqueLabels.filter((l) => !q || l.toLowerCase().includes(q));
    if (sortMode === "count") {
      list = [...list].sort(
        (a, b) => (labelCounts[b] || 0) - (labelCounts[a] || 0),
      );
    }
    return list;
  }, [uniqueLabels, labelSearch, sortMode, labelCounts]);

  // Scope overrides to `${selectedCol}::${label}` so editing e.g. "0" in one
  // clustering column doesn't silently overwrite "0" in other columns (fov, microenv, etc.)
  const handleColorChange = (label, newColor) => {
    const clean = normalizeHex(newColor);
    if (!clean) return;
    setCustomColors((prev) => {
      const key = selectedCol ? `${selectedCol}::${label}` : label;
      return { ...prev, [key]: clean };
    });
  };

  const handleResetLabel = (label) => {
    setCustomColors((prev) => {
      const next = { ...prev };
      if (selectedCol) delete next[`${selectedCol}::${label}`];
      delete next[label];
      return next;
    });
  };

  const applyPresetPalette = (paletteColors) => {
    if (isTooManyCategories || uniqueLabels.length === 0) return;
    setCustomColors((prev) => {
      const next = { ...prev };
      uniqueLabels.forEach((lbl, idx) => {
        const key = selectedCol ? `${selectedCol}::${lbl}` : lbl;
        next[key] = paletteColors[idx % paletteColors.length].toUpperCase();
      });
      return next;
    });
  };

  const handleShufflePalette = () => {
    if (isTooManyCategories || uniqueLabels.length === 0) return;
    const currentList = uniqueLabels.map((lbl, idx) =>
      resolveCategoryColor(selectedCol, lbl, customColors, idx),
    );
    const shuffled = [...currentList];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    applyPresetPalette(shuffled);
  };

  const handleResetCategory = () => {
    if (isTooManyCategories || uniqueLabels.length === 0) return;
    setCustomColors((prev) => {
      const next = { ...prev };
      uniqueLabels.forEach((lbl) => {
        delete next[lbl];
        if (selectedCol) delete next[`${selectedCol}::${lbl}`];
      });
      return next;
    });
  };

  const handleResetAll = () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        "Reset ALL custom colors across every category to defaults?",
      )
    ) {
      return;
    }
    setCustomColors({});
  };

  const handleExportJson = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      colors: customColors,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "spatial_viskit_palette.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawMap =
        parsed?.colors && typeof parsed.colors === "object"
          ? parsed.colors
          : parsed;
      if (!rawMap || typeof rawMap !== "object") {
        throw new Error("Invalid palette JSON format.");
      }
      const cleaned = {};
      Object.entries(rawMap).forEach(([k, v]) => {
        const hex = normalizeHex(v);
        if (hex) cleaned[k] = hex;
      });
      setCustomColors((prev) => ({ ...prev, ...cleaned }));
      setImportStatus(`Imported ${Object.keys(cleaned).length} colors!`);
      setTimeout(() => setImportStatus(""), 3000);
    } catch (err) {
      setImportStatus(`Import failed: ${err.message}`);
      setTimeout(() => setImportStatus(""), 5000);
    } finally {
      e.target.value = "";
    }
  };

  const totalOverrides = Object.keys(customColors || {}).length;

  return (
    <div className="p-6 flex flex-col gap-4 h-full bg-app overflow-hidden">
      {/* Top Header & Lab Sharing Bar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h2 className="text-lg font-bold text-textMain flex items-center">
            Color Palette Studio
            <InfoTooltip {...COLOR_SETTINGS_TOOLTIPS.overrides} />
          </h2>
          <p className="text-xs text-textMuted">
            Changes sync instantaneously across Interactive Explorer,
            Composition, Annotation, CCC, Spatial Stats, TF, Signatures, DE, QC
            &amp; PNG Legends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {importStatus && (
            <span className="text-xs font-bold text-success px-2 py-1 rounded bg-app border border-success/40">
              {importStatus}
            </span>
          )}
          <button
            type="button"
            onClick={handleExportJson}
            className="px-3 h-8 text-xs font-bold rounded border border-borderMain bg-app text-textMain hover:border-primary hover:text-primary transition"
          >
            Export Palette (.json)
          </button>
          <label className="cursor-pointer px-3 h-8 inline-flex items-center text-xs font-bold rounded border border-borderMain bg-app text-textMain hover:border-primary hover:text-primary transition">
            Import Palette (.json)
            <input
              type="file"
              accept=".json"
              onChange={handleImportJson}
              className="hidden"
            />
          </label>
          <InfoTooltip {...COLOR_SETTINGS_TOOLTIPS.sharing} />

          <button
            type="button"
            onClick={handleResetAll}
            disabled={totalOverrides === 0}
            className="px-3 h-8 text-xs font-bold rounded border border-danger/40 bg-danger-light text-danger-dark hover:bg-danger hover:text-textInverse transition disabled:opacity-40"
          >
            Reset All ({totalOverrides})
          </button>
        </div>
      </div>

      {/* Main Split: Left Category Sidebar + Right Editor */}
      <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0 overflow-hidden">
        {/* Left Sidebar: Categories */}
        <div className="w-full lg:w-64 shrink-0 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden">
          <div className="bg-app border-b border-borderLight px-3 py-2 text-xs font-bold text-textMuted uppercase tracking-wider">
            Categories ({categoryStats.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-borderLight">
            {isLoading ? (
              <div className="p-4 text-xs text-textMuted">
                Loading categories...
              </div>
            ) : (
              categoryStats.map((cat) => {
                const isActive = cat.col === activeCategoryObj?.col;
                return (
                  <button
                    key={cat.col}
                    type="button"
                    onClick={() => {
                      setSelectedCol(cat.col);
                      setLabelSearch("");
                    }}
                    className={`w-full text-left px-3 py-2.5 transition flex flex-col gap-0.5 ${
                      isActive
                        ? "bg-primary-light/80 border-l-4 border-primary"
                        : "hover:bg-app"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-bold truncate ${
                          isActive ? "text-primary-dark" : "text-textMain"
                        }`}
                        title={cat.col}
                      >
                        {cat.isPrimary ? `★ ${cat.col}` : cat.col}
                      </span>
                      <span className="text-[10px] font-semibold text-textMuted shrink-0">
                        {cat.nUnique}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-textMuted">
                      <span>
                        {cat.isPrimary ? "Primary Clusters" : "Metadata"}
                      </span>
                      {cat.overrideCount > 0 && (
                        <span className="text-primary font-bold">
                          {cat.overrideCount} custom
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: Presets, Preview Strip & Label Cards */}
        <div className="flex-1 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden min-h-0">
          {/* Preset Palette Bar */}
          <div className="bg-app border-b border-borderLight px-4 py-3 flex flex-col gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-textMain uppercase flex items-center mr-1">
                  Apply Preset:
                  <InfoTooltip {...COLOR_SETTINGS_TOOLTIPS.presets} />
                </span>
                {PRESET_PALETTES.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    disabled={isTooManyCategories}
                    onClick={() => applyPresetPalette(pal.colors)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-borderMain bg-panel text-[11px] font-bold text-textMain hover:border-primary hover:text-primary transition disabled:opacity-40"
                  >
                    <span className="inline-flex gap-0.5">
                      {pal.colors.slice(0, 4).map((hex) => (
                        <span
                          key={hex}
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                    {pal.name}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={isTooManyCategories}
                  onClick={handleShufflePalette}
                  className="px-2.5 py-1 rounded border border-borderMain bg-panel text-[11px] font-bold text-textMain hover:border-primary hover:text-primary transition disabled:opacity-40"
                >
                  Shuffle
                </button>
              </div>

              <button
                type="button"
                onClick={handleResetCategory}
                disabled={isTooManyCategories}
                className="px-2.5 py-1 rounded border border-danger/40 bg-danger-light text-danger-dark text-[11px] font-bold hover:bg-danger hover:text-textInverse transition disabled:opacity-40"
              >
                Reset Category
              </button>
            </div>

            {/* Search + Sort + Live Palette Contrast Strip */}
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={labelSearch}
                onChange={(e) => setLabelSearch(e.target.value)}
                placeholder={`Filter labels in ${activeCategoryObj?.col || ""}...`}
                className="border border-borderMain bg-panel px-2.5 h-8 rounded text-xs w-56 outline-none focus:border-primary"
              />
              <select
                aria-label="Sort labels"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
                className="border border-borderMain bg-panel px-2 h-8 rounded text-xs"
              >
                <option value="label">Sort: Label Name</option>
                <option value="count">Sort: Cell Count (High → Low)</option>
              </select>

              {/* Live Contrast / Palette Preview Bar */}
              {!isTooManyCategories && uniqueLabels.length > 0 && (
                <div className="flex-1 min-w-[160px] flex items-center gap-1 h-6 bg-panel border border-borderLight rounded p-1 overflow-hidden">
                  {uniqueLabels.map((lbl, idx) => (
                    <div
                      key={lbl}
                      className="flex-1 h-full rounded-sm"
                      title={`${lbl}: ${resolveCategoryColor(activeCategoryObj?.col, lbl, customColors, idx)}`}
                      style={{
                        backgroundColor: resolveCategoryColor(
                          activeCategoryObj?.col,
                          lbl,
                          customColors,
                          idx,
                        ),
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Cards Grid */}
          <div className="flex-1 overflow-y-auto p-4">
            {isTooManyCategories ? (
              <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-danger-light bg-danger-light/10 rounded-lg">
                <span className="text-danger-dark font-bold text-base mb-2">
                  Too Many Unique Values ({uniqueLabels.length})
                </span>
                <p className="text-textMuted text-xs text-center max-w-md">
                  The category <b>&quot;{activeCategoryObj?.col}&quot;</b>{" "}
                  contains more than {MAX_CATEGORIES_LIMIT} unique values.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                {displayedLabels.map((label) => {
                  const origIdx = uniqueLabels.indexOf(label);
                  const currentColor = resolveCategoryColor(
                    activeCategoryObj?.col,
                    label,
                    customColors,
                    origIdx,
                  );
                  const defaultColor =
                    largeColorPalette[origIdx % largeColorPalette.length];
                  const isOverridden =
                    Boolean(
                      customColors[`${activeCategoryObj?.col}::${label}`] ||
                      customColors[label],
                    ) &&
                    currentColor.toUpperCase() !== defaultColor.toUpperCase();

                  return (
                    <LabelColorCard
                      key={`${activeCategoryObj?.col}-${label}`}
                      category={activeCategoryObj?.col || ""}
                      label={label}
                      cellCount={labelCounts[label] || 0}
                      currentColor={currentColor}
                      isOverridden={isOverridden}
                      onChangeColor={handleColorChange}
                      onResetLabel={handleResetLabel}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
