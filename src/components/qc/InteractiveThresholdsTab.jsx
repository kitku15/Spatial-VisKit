"use client";

import { useState, useMemo } from "react";
import QcPlot from "./QcPlot";
import QcInfoTooltip from "./QcInfoTooltip";
import { QC_TOOLTIPS } from "../../constants/qcTooltips";
import { API_BASE_URL, themeColors } from "../../config/config";
import { resolveCategoryColor } from "../../utils/colorUtils";

function buildDefaultThresholds(bounds) {
  if (!bounds) return {};
  return {
    min_counts: bounds.total_counts ? bounds.total_counts.min : null,
    max_counts: bounds.total_counts ? bounds.total_counts.max : null,
    min_genes: bounds.n_genes ? bounds.n_genes.min : null,
    min_area: bounds.area ? bounds.area.min : null,
    max_area: bounds.area ? bounds.area.max : null,
    max_neg_probes: bounds.neg_probes ? bounds.neg_probes.max : null,
    min_density: bounds.density ? bounds.density.min : null,
  };
}

function buildMadPreset(bounds, level) {
  if (!bounds) return {};
  const loKey = level === 3 ? "mad3_low" : "mad5_low";
  const hiKey = level === 3 ? "mad3_high" : "mad5_high";
  return {
    min_counts: bounds.total_counts ? bounds.total_counts[loKey] : null,
    max_counts: bounds.total_counts ? bounds.total_counts[hiKey] : null,
    min_genes: bounds.n_genes ? bounds.n_genes[loKey] : null,
    min_area: bounds.area ? bounds.area[loKey] : null,
    max_area: bounds.area ? bounds.area[hiKey] : null,
    max_neg_probes: bounds.neg_probes ? bounds.neg_probes[hiKey] : null,
    min_density: bounds.density ? bounds.density[loKey] : null,
  };
}

function generatePythonSnippet(thresholds, cols, slide) {
  const lines = [
    "import numpy as np",
    "import scanpy as sc",
    "",
    "# Load your AnnData object",
    'adata = sc.read_zarr("path/to/dataset.zarr")',
    "",
    "mask = np.ones(adata.n_obs, dtype=bool)",
  ];
  if (slide && slide !== "All" && cols?.slide) {
    lines.push(
      `# Optional: scope to slide '${slide}'`,
      `# adata = adata[adata.obs["${cols.slide}"].astype(str) == "${slide}"].copy()`,
    );
  }
  if (cols?.total_counts && thresholds.min_counts != null) {
    lines.push(
      `mask &= adata.obs["${cols.total_counts}"] >= ${thresholds.min_counts}`,
    );
  }
  if (cols?.total_counts && thresholds.max_counts != null) {
    lines.push(
      `mask &= adata.obs["${cols.total_counts}"] <= ${thresholds.max_counts}`,
    );
  }
  if (cols?.n_genes && thresholds.min_genes != null) {
    lines.push(
      `mask &= adata.obs["${cols.n_genes}"] >= ${thresholds.min_genes}`,
    );
  }
  if (cols?.area && thresholds.min_area != null) {
    lines.push(`mask &= adata.obs["${cols.area}"] >= ${thresholds.min_area}`);
  }
  if (cols?.area && thresholds.max_area != null) {
    lines.push(`mask &= adata.obs["${cols.area}"] <= ${thresholds.max_area}`);
  }
  if (cols?.neg_probes && thresholds.max_neg_probes != null) {
    lines.push(
      `mask &= adata.obs["${cols.neg_probes}"] <= ${thresholds.max_neg_probes}`,
    );
  }
  if (
    cols?.total_counts &&
    cols?.area &&
    thresholds.min_density != null &&
    thresholds.min_density > 0
  ) {
    lines.push(
      `density_100 = (adata.obs["${cols.total_counts}"] / adata.obs["${cols.area}"]) * 100.0`,
      `mask &= density_100 >= ${thresholds.min_density}`,
    );
  }
  lines.push(
    "",
    "adata_filtered = adata[mask].copy()",
    'print(f"Kept {adata_filtered.n_obs}/{adata.n_obs} cells ({100*adata_filtered.n_obs/adata.n_obs:.1f}%)")',
  );
  return lines.join("\n");
}

function generateRSnippet(thresholds, cols, slide) {
  const lines = [
    "library(SpatialExperiment)",
    "",
    "# Assumes `spe` is your SpatialExperiment object",
    "cd <- colData(spe)",
    "keep <- rep(TRUE, ncol(spe))",
  ];
  if (slide && slide !== "All" && cols?.slide) {
    lines.push(
      `# Optional: scope to slide '${slide}'`,
      `# keep <- keep & (as.character(cd[["${cols.slide}"]]) == "${slide}")`,
    );
  }
  if (cols?.total_counts && thresholds.min_counts != null) {
    lines.push(
      `keep <- keep & (cd[["${cols.total_counts}"]] >= ${thresholds.min_counts})`,
    );
  }
  if (cols?.total_counts && thresholds.max_counts != null) {
    lines.push(
      `keep <- keep & (cd[["${cols.total_counts}"]] <= ${thresholds.max_counts})`,
    );
  }
  if (cols?.n_genes && thresholds.min_genes != null) {
    lines.push(
      `keep <- keep & (cd[["${cols.n_genes}"]] >= ${thresholds.min_genes})`,
    );
  }
  if (cols?.area && thresholds.min_area != null) {
    lines.push(
      `keep <- keep & (cd[["${cols.area}"]] >= ${thresholds.min_area})`,
    );
  }
  if (cols?.area && thresholds.max_area != null) {
    lines.push(
      `keep <- keep & (cd[["${cols.area}"]] <= ${thresholds.max_area})`,
    );
  }
  if (cols?.neg_probes && thresholds.max_neg_probes != null) {
    lines.push(
      `keep <- keep & (cd[["${cols.neg_probes}"]] <= ${thresholds.max_neg_probes})`,
    );
  }
  if (
    cols?.total_counts &&
    cols?.area &&
    thresholds.min_density != null &&
    thresholds.min_density > 0
  ) {
    lines.push(
      `density_100 <- (cd[["${cols.total_counts}"]] / cd[["${cols.area}"]]) * 100`,
      `keep <- keep & (density_100 >= ${thresholds.min_density})`,
    );
  }
  lines.push(
    "",
    "spe_filtered <- spe[, keep]",
    'message(sprintf("Kept %d / %d cells (%.1f%%)", ncol(spe_filtered), ncol(spe), 100 * ncol(spe_filtered) / ncol(spe)))',
  );
  return lines.join("\n");
}

function SliderControl({ label, value, min, max, step, unit = "", onChange }) {
  if (value === null || value === undefined) return null;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-textMain">{label}</span>
        <span className="font-mono text-primary font-bold">
          {typeof value === "number" ? value.toLocaleString() : value}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary cursor-pointer"
      />
      <div className="flex justify-between text-[10px] text-textMuted">
        <span>{min.toLocaleString()}</span>
        <span>{max.toLocaleString()}</span>
      </div>
    </div>
  );
}

export default function InteractiveThresholdsTab({
  interactiveData,
  isLoading,
  isError,
  dataUrl,
  configB64,
  selectedSlide,
  customColors = {},
}) {
  const bounds = interactiveData?.bounds;
  const defaultThresholds = useMemo(
    () => buildDefaultThresholds(bounds),
    [bounds],
  );

  // User overrides on top of defaults (cleared cleanly on Reset / slide change)
  const [overrides, setOverrides] = useState({});
  const [previewMode, setPreviewMode] = useState("spatial"); // "spatial" | "umap"
  const [mapSlideIdx, setMapSlideIdx] = useState("0"); // index into slide_names or "all"
  const [codeLang, setCodeLang] = useState("python");
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  const thresholds = useMemo(
    () => ({ ...defaultThresholds, ...overrides }),
    [defaultThresholds, overrides],
  );

  const updateThreshold = (key, val) => {
    setOverrides((prev) => ({ ...prev, [key]: val }));
  };

  const applyPreset = (type) => {
    if (type === "reset") {
      setOverrides({});
    } else if (type === "mad3") {
      setOverrides(buildMadPreset(bounds, 3));
    } else if (type === "mad5") {
      setOverrides(buildMadPreset(bounds, 5));
    }
  };

  const slideNames = useMemo(
    () => interactiveData?.slide_names || [],
    [interactiveData],
  );
  const effectiveSlideIdx =
    slideNames.length <= 1
      ? "all"
      : mapSlideIdx === "all" || Number(mapSlideIdx) < slideNames.length
        ? mapSlideIdx
        : "0";

  // Fast Uint8Array client-side filter + cluster-loss + WebGL coordinate split
  const evalResult = useMemo(() => {
    if (!interactiveData || !interactiveData.n_points) return null;

    const n = interactiveData.n_points;
    const counts = interactiveData.total_counts;
    const genes = interactiveData.n_genes;
    const area = interactiveData.area;
    const neg = interactiveData.neg_probes;
    const density = interactiveData.density;
    const cIdx = interactiveData.cluster_idx;
    const cNames = interactiveData.cluster_names || [];
    const sIdx = interactiveData.slide_idx;

    const minC = thresholds.min_counts;
    const maxC = thresholds.max_counts;
    const minG = thresholds.min_genes;
    const minA = thresholds.min_area;
    const maxA = thresholds.max_area;
    const maxN = thresholds.max_neg_probes;
    const minD = thresholds.min_density;

    const mask = new Uint8Array(n); // 0 = retained, 1 = flagged
    let flaggedCount = 0;
    let totalTx = 0;
    let retainedTx = 0;

    const numClusters = cNames.length;
    const clusterTotal = new Uint32Array(numClusters);
    const clusterFlagged = new Uint32Array(numClusters);

    for (let i = 0; i < n; i++) {
      let flag = 0;
      if (counts) {
        const c = counts[i];
        totalTx += c;
        if (minC != null && c < minC) flag = 1;
        else if (maxC != null && c > maxC) flag = 1;
      }
      if (!flag && genes && minG != null && genes[i] < minG) flag = 1;
      if (!flag && area) {
        const a = area[i];
        if (minA != null && a < minA) flag = 1;
        else if (maxA != null && a > maxA) flag = 1;
      }
      if (!flag && neg && maxN != null && neg[i] > maxN) flag = 1;
      if (!flag && density && minD != null && density[i] < minD) flag = 1;

      mask[i] = flag;
      if (flag) {
        flaggedCount++;
      } else if (counts) {
        retainedTx += counts[i];
      }

      if (cIdx && numClusters > 0) {
        const ci = cIdx[i];
        if (ci >= 0 && ci < numClusters) {
          clusterTotal[ci]++;
          if (flag) clusterFlagged[ci]++;
        }
      }
    }

    // Build cluster-loss rows sorted highest % lost first
    const clusterLoss = [];
    for (let ci = 0; ci < numClusters; ci++) {
      const tot = clusterTotal[ci];
      if (tot === 0) continue;
      const flg = clusterFlagged[ci];
      clusterLoss.push({
        name: cNames[ci],
        total: tot,
        flagged: flg,
        pctLost: (100 * flg) / tot,
      });
    }
    clusterLoss.sort((a, b) => b.pctLost - a.pctLost);

    // Prepare WebGL scattergl coordinates (Spatial or UMAP)
    const useUmap =
      previewMode === "umap" &&
      interactiveData.umap_x &&
      interactiveData.umap_y;
    const srcX = useUmap ? interactiveData.umap_x : interactiveData.x;
    const srcY = useUmap ? interactiveData.umap_y : interactiveData.y;
    const filterSlideCode =
      !useUmap && effectiveSlideIdx !== "all"
        ? Number(effectiveSlideIdx)
        : null;

    const keptX = [];
    const keptY = [];
    const flagX = [];
    const flagY = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    if (srcX && srcY) {
      for (let i = 0; i < n; i++) {
        if (filterSlideCode !== null && sIdx && sIdx[i] !== filterSlideCode) {
          continue;
        }
        const xv = srcX[i];
        const yv = srcY[i];
        if (xv < minX) minX = xv;
        if (xv > maxX) maxX = xv;
        if (yv < minY) minY = yv;
        if (yv > maxY) maxY = yv;
        if (mask[i]) {
          flagX.push(xv);
          flagY.push(yv);
        } else {
          keptX.push(xv);
          keptY.push(yv);
        }
      }
    }

    const padX = Number.isFinite(minX) ? Math.max((maxX - minX) * 0.04, 1) : 1;
    const padY = Number.isFinite(minY) ? Math.max((maxY - minY) * 0.04, 1) : 1;

    return {
      n,
      flaggedCount,
      retainedCount: n - flaggedCount,
      pctCellsRetained: n > 0 ? (100 * (n - flaggedCount)) / n : 100,
      pctTxRetained: totalTx > 0 ? (100 * retainedTx) / totalTx : 100,
      clusterLoss,
      useUmap,
      keptX,
      keptY,
      flagX,
      flagY,
      xRange: Number.isFinite(minX) ? [minX - padX, maxX + padX] : undefined,
      yRange: Number.isFinite(minY) ? [minY - padY, maxY + padY] : undefined,
    };
  }, [interactiveData, thresholds, previewMode, effectiveSlideIdx]);

  const handleExportIds = async (mode, format) => {
    if (!dataUrl) return;
    setExporting(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/qc/export_ids?data_url=${encodeURIComponent(dataUrl)}&config_b64=${configB64 || ""}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slide: selectedSlide || "All",
            min_counts: thresholds.min_counts,
            max_counts: thresholds.max_counts,
            min_genes: thresholds.min_genes,
            min_area: thresholds.min_area,
            max_area: thresholds.max_area,
            max_neg_probes: thresholds.max_neg_probes,
            min_density: thresholds.min_density,
            mode,
            format,
          }),
        },
      );
      if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `qc_${mode}_cells.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to export QC IDs:", err);
      alert("Export failed. Check console for details.");
    } finally {
      setExporting(false);
    }
  };

  const codeSnippet = useMemo(() => {
    const cols = interactiveData?.detected_columns;
    return codeLang === "python"
      ? generatePythonSnippet(thresholds, cols, selectedSlide)
      : generateRSnippet(thresholds, cols, selectedSlide);
  }, [codeLang, thresholds, interactiveData, selectedSlide]);

  if (isLoading) {
    return (
      <div className="bg-panel p-8 border border-borderLight rounded text-center text-textMuted text-sm">
        Loading compact cell-level QC arrays for interactive filtering...
      </div>
    );
  }

  if (isError || !interactiveData || !evalResult) {
    return (
      <div className="bg-panel p-8 border border-borderLight rounded text-center text-danger text-sm">
        Failed to load interactive QC data from backend.
      </div>
    );
  }

  const areaUnit = interactiveData.area_unit || "µm²";
  const hasUmap = Boolean(interactiveData.umap_x && interactiveData.umap_y);

  // Cluster-loss horizontal bar trace (top 25 highest-loss clusters)
  const topLoss = evalResult.clusterLoss.slice(0, 25).reverse();
  const clusterBarTrace = {
    type: "bar",
    orientation: "h",
    y: topLoss.map((c) => c.name),
    x: topLoss.map((c) => Number(c.pctLost.toFixed(2))),
    customdata: topLoss.map((c) => [c.flagged, c.total]),
    marker: {
      color: topLoss.map((c, idx) =>
        resolveCategoryColor(
          interactiveData.cluster_col || "",
          c.name,
          customColors,
          idx,
        ),
      ),
    },
    hovertemplate:
      "<b>%{y}</b><br>Lost: %{x:.1f}% (%{customdata[0]:,} / %{customdata[1]:,} cells)<extra></extra>",
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Live Readout + Presets + Export Toolbar */}
      <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
              Cells Retained
            </div>
            <div className="text-xl font-bold text-success-dark">
              {evalResult.pctCellsRetained.toFixed(1)}%{" "}
              <span className="text-xs font-normal text-textMuted">
                ({evalResult.retainedCount.toLocaleString()} /{" "}
                {evalResult.n.toLocaleString()})
              </span>
            </div>
          </div>

          <div className="border-l border-borderLight h-9" />

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
              Flagged Cells
            </div>
            <div className="text-xl font-bold text-danger">
              {evalResult.flaggedCount.toLocaleString()}
            </div>
          </div>

          <div className="border-l border-borderLight h-9" />

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
              Transcripts Retained
            </div>
            <div className="text-xl font-bold text-primary">
              {evalResult.pctTxRetained.toFixed(1)}%
            </div>
          </div>

          {interactiveData.sampled && (
            <span className="text-[11px] px-2 py-1 rounded bg-warning-light text-warning-dark font-semibold">
              Preview sampled ({interactiveData.n_points.toLocaleString()} of{" "}
              {interactiveData.total_cells.toLocaleString()} cells; exports run
              on all cells)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => applyPreset("mad3")}
            className="px-3 h-8 rounded border border-primary text-primary font-semibold hover:bg-primary-light transition-colors cursor-pointer"
          >
            3× MAD Preset
          </button>
          <button
            type="button"
            onClick={() => applyPreset("mad5")}
            className="px-3 h-8 rounded border border-primary text-primary font-semibold hover:bg-primary-light transition-colors cursor-pointer"
          >
            5× MAD Preset
          </button>
          <button
            type="button"
            onClick={() => applyPreset("reset")}
            className="px-3 h-8 rounded border border-borderMain text-textMain font-semibold hover:bg-app transition-colors cursor-pointer"
          >
            Reset
          </button>

          <div className="border-l border-borderLight h-6 mx-1" />

          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExportIds("flagged", "csv")}
            className="px-3 h-8 rounded bg-danger text-textInverse font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {exporting ? "Exporting..." : "Flagged CSV"}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExportIds("kept", "csv")}
            className="px-3 h-8 rounded bg-success text-textInverse font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            Kept CSV
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExportIds("flagged", "json")}
            className="px-3 h-8 rounded border border-borderMain bg-panel text-textMain font-semibold hover:border-primary hover:text-primary disabled:opacity-50 cursor-pointer"
          >
            JSON + Thresholds
          </button>
          <button
            type="button"
            onClick={() => setShowCodeModal(true)}
            className="px-3 h-8 rounded bg-primary text-textInverse font-semibold hover:opacity-90 cursor-pointer"
          >
            Python / R Code
          </button>
        </div>
      </div>

      {/* Main Split: Sliders (Left) + WebGL Spatial/UMAP Preview (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Sliders Panel */}
        <div className="xl:col-span-4 bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-4">
          <div className="border-b border-borderLight pb-2">
            <h3 className="font-bold text-textMain text-sm flex items-center">
              <span>Secondary QC Threshold Sliders</span>
              <QcInfoTooltip {...QC_TOOLTIPS.int_sliders} />
            </h3>
            <p className="text-[11px] text-textMuted">
              Instant client-side filtering — drag to inspect spatial &amp;
              cluster impact.
            </p>
          </div>

          {bounds?.total_counts && (
            <>
              <SliderControl
                label="Min Total Transcripts"
                value={thresholds.min_counts}
                min={bounds.total_counts.min}
                max={bounds.total_counts.p99}
                step={Math.max(1, Math.round(bounds.total_counts.p99 / 200))}
                onChange={(v) => updateThreshold("min_counts", v)}
              />
              <SliderControl
                label="Max Total Transcripts"
                value={thresholds.max_counts}
                min={bounds.total_counts.min}
                max={bounds.total_counts.max}
                step={Math.max(1, Math.round(bounds.total_counts.max / 200))}
                onChange={(v) => updateThreshold("max_counts", v)}
              />
            </>
          )}

          {bounds?.n_genes && (
            <SliderControl
              label="Min Unique Genes"
              value={thresholds.min_genes}
              min={bounds.n_genes.min}
              max={bounds.n_genes.p99}
              step={Math.max(1, Math.round(bounds.n_genes.p99 / 150))}
              onChange={(v) => updateThreshold("min_genes", v)}
            />
          )}

          {bounds?.area && (
            <>
              <SliderControl
                label={`Min Cell Area (${areaUnit})`}
                value={thresholds.min_area}
                min={bounds.area.min}
                max={bounds.area.p99}
                step={Math.max(0.5, Number((bounds.area.p99 / 200).toFixed(1)))}
                unit={areaUnit}
                onChange={(v) => updateThreshold("min_area", v)}
              />
              <SliderControl
                label={`Max Cell Area (${areaUnit})`}
                value={thresholds.max_area}
                min={bounds.area.min}
                max={bounds.area.max}
                step={Math.max(1, Number((bounds.area.max / 200).toFixed(1)))}
                unit={areaUnit}
                onChange={(v) => updateThreshold("max_area", v)}
              />
            </>
          )}

          {bounds?.neg_probes && (
            <SliderControl
              label="Max Negative Probes"
              value={thresholds.max_neg_probes}
              min={bounds.neg_probes.min}
              max={bounds.neg_probes.max}
              step={1}
              onChange={(v) => updateThreshold("max_neg_probes", v)}
            />
          )}

          {bounds?.density && (
            <SliderControl
              label={`Min Transcript Density (/100 ${areaUnit})`}
              value={thresholds.min_density}
              min={bounds.density.min}
              max={bounds.density.p99}
              step={Math.max(
                0.5,
                Number((bounds.density.p99 / 150).toFixed(1)),
              )}
              onChange={(v) => updateThreshold("min_density", v)}
            />
          )}
        </div>

        {/* WebGL Tissue / UMAP Preview */}
        <div className="xl:col-span-8 bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-bold text-textMain text-sm flex items-center">
                <span>
                  {evalResult.useUmap
                    ? `Provisional UMAP Sanity Check (${interactiveData.umap_key})`
                    : "Live Flagged-Cell Spatial Tissue Preview (WebGL)"}
                </span>
                <QcInfoTooltip {...QC_TOOLTIPS.int_spatial_preview} />
              </h3>
              <p className="text-[11px] text-textMuted">
                Retained cells in slate gray; flagged cells highlighted in red.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {!evalResult.useUmap && slideNames.length > 1 && (
                <label className="flex items-center gap-1.5 text-textMuted font-semibold">
                  Preview Slide:
                  <select
                    value={effectiveSlideIdx}
                    onChange={(e) => setMapSlideIdx(e.target.value)}
                    className="border border-borderMain rounded px-2 h-7 bg-panel text-textMain font-medium outline-none"
                  >
                    {slideNames.map((s, idx) => (
                      <option key={s} value={String(idx)}>
                        {s}
                      </option>
                    ))}
                    <option value="all">All Slides Combined</option>
                  </select>
                </label>
              )}

              {hasUmap && (
                <div className="inline-flex rounded border border-borderMain overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPreviewMode("spatial")}
                    className={`px-2.5 h-7 font-semibold transition-colors cursor-pointer ${
                      previewMode === "spatial"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    Spatial Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("umap")}
                    className={`px-2.5 h-7 font-semibold transition-colors cursor-pointer ${
                      previewMode === "umap"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    UMAP View
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="h-[490px] w-full">
            <QcPlot
              data={[
                {
                  type: "scattergl",
                  mode: "markers",
                  name: `Retained (${evalResult.keptX.length.toLocaleString()})`,
                  x: evalResult.keptX,
                  y: evalResult.keptY,
                  hoverinfo: "skip",
                  marker: {
                    size: 2,
                    color: "rgba(148, 163, 184, 0.42)",
                  },
                },
                {
                  type: "scattergl",
                  mode: "markers",
                  name: `Flagged (${evalResult.flagX.length.toLocaleString()})`,
                  x: evalResult.flagX,
                  y: evalResult.flagY,
                  hoverinfo: "skip",
                  marker: {
                    size: 3.5,
                    color: "#ef4444",
                    opacity: 0.9,
                  },
                },
              ]}
              layout={{
                autosize: true,
                margin: { l: 55, r: 16, t: 10, b: 45 },
                legend: {
                  orientation: "h",
                  y: 1.07,
                  x: 0,
                  font: { size: 11 },
                },
                xaxis: {
                  title: {
                    text: evalResult.useUmap ? "UMAP 1" : "Spatial X",
                    standoff: 6,
                  },
                  range: evalResult.xRange,
                  constrain: "domain",
                  zeroline: false,
                },
                yaxis: {
                  title: {
                    text: evalResult.useUmap ? "UMAP 2" : "Spatial Y",
                    standoff: 6,
                  },
                  range: evalResult.yRange,
                  scaleanchor: evalResult.useUmap ? undefined : "x",
                  scaleratio: evalResult.useUmap ? undefined : 1,
                  constrain: "domain",
                  zeroline: false,
                },
                paper_bgcolor: themeColors.paper,
                plot_bgcolor: themeColors.background,
                font: { color: themeColors.label, size: 11 },
              }}
              config={{ displayModeBar: true, responsive: true }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          </div>
        </div>
      </div>

      {/* Cluster-Loss Sanity Check */}
      {evalResult.clusterLoss.length > 0 && (
        <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-textMain text-sm flex items-center">
                <span>
                  Cluster-Loss Sanity Check ({interactiveData.cluster_col})
                </span>
                <QcInfoTooltip {...QC_TOOLTIPS.int_cluster_loss} />
              </h3>
              <p className="text-[11px] text-textMuted">
                Percentage of cells flagged per provisional cluster (sorted
                highest loss first) to ensure cutoffs do not wipe out rare or
                low-RNA cell types.
              </p>
            </div>
          </div>

          <div
            style={{
              height: Math.max(260, Math.min(520, topLoss.length * 24 + 80)),
            }}
            className="w-full"
          >
            <QcPlot
              data={[clusterBarTrace]}
              layout={{
                autosize: true,
                margin: { l: 170, r: 24, t: 10, b: 42 },
                xaxis: {
                  title: { text: "% Cells Flagged / Removed", standoff: 8 },
                  range: [0, 100],
                },
                yaxis: { automargin: true },
                paper_bgcolor: themeColors.paper,
                plot_bgcolor: themeColors.paper,
                font: { color: themeColors.label, size: 11 },
              }}
              config={{ displayModeBar: false, responsive: true }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          </div>
        </div>
      )}

      {/* Reproducible Python / R Code Snippet Modal */}
      {showCodeModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-panel border border-borderMain rounded-lg shadow-xl max-w-2xl w-full flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-borderLight flex items-center justify-between">
              <h3 className="font-bold text-textMain text-base">
                Reproducible QC Filter Snippet
              </h3>
              <button
                type="button"
                onClick={() => setShowCodeModal(false)}
                className="text-textMuted hover:text-textMain font-bold text-lg px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="inline-flex rounded border border-borderMain overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setCodeLang("python");
                      setCopied(false);
                    }}
                    className={`px-3 h-8 font-semibold cursor-pointer ${
                      codeLang === "python"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    Python (AnnData / Scanpy)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCodeLang("r");
                      setCopied(false);
                    }}
                    className={`px-3 h-8 font-semibold cursor-pointer ${
                      codeLang === "r"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    R (SpatialExperiment)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(codeSnippet);
                    setCopied(true);
                  }}
                  className="px-3 h-8 rounded bg-primary text-textInverse text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  {copied ? "✓ Copied!" : "Copy Code"}
                </button>
              </div>

              <pre className="bg-slate-900 text-slate-100 text-xs p-4 rounded overflow-x-auto max-h-96 font-mono leading-relaxed">
                {codeSnippet}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
