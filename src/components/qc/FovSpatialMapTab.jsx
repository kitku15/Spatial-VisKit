"use client";

import { useState, useMemo } from "react";
import QcPlot from "./QcPlot";
import QcInfoTooltip from "./QcInfoTooltip";
import { QC_TOOLTIPS } from "../../constants/qcTooltips";
import { themeColors } from "../../config/config";

const FOV_METRIC_TOOLTIP = {
  median_counts: QC_TOOLTIPS.fov_tiles,
  neighbor_zscore: QC_TOOLTIPS.fov_neighbor_z,
  neg_rate_pct: QC_TOOLTIPS.fov_neg_rate,
  mean_unassigned: QC_TOOLTIPS.fov_unassigned,
  pct_approx_border: QC_TOOLTIPS.fov_border_pct,
};

const COLOR_OPTIONS = [
  { key: "median_counts", label: "Median Transcripts", scale: "Viridis" },
  { key: "neighbor_zscore", label: "FOV-to-Neighbor Z-Score", scale: "RdBu" },
  {
    key: "neg_rate_pct",
    label: "Negative Control Rate (% > 0)",
    scale: "YlOrRd",
  },
  {
    key: "mean_unassigned",
    label: "Mean Unassigned Transcripts",
    scale: "Plasma",
  },
  {
    key: "pct_approx_border",
    label: "Approx. % Border Cells",
    scale: "Cividis",
  },
];

// RGB stop tables matching Plotly's named colorscales so filled FOV rectangles
// match the colorbar exactly.
const COLORSCALE_STOPS = {
  Viridis: [
    [0.0, [68, 1, 84]],
    [0.25, [59, 82, 139]],
    [0.5, [33, 145, 140]],
    [0.75, [94, 201, 98]],
    [1.0, [253, 231, 37]],
  ],
  RdBu: [
    // Reversed RdBu: negative Z = blue, 0 = light neutral, positive Z = red
    [0.0, [5, 113, 176]],
    [0.25, [146, 197, 222]],
    [0.5, [247, 247, 247]],
    [0.75, [244, 165, 130]],
    [1.0, [202, 0, 32]],
  ],
  YlOrRd: [
    [0.0, [255, 255, 178]],
    [0.33, [254, 204, 92]],
    [0.66, [253, 141, 60]],
    [1.0, [189, 0, 38]],
  ],
  Plasma: [
    [0.0, [13, 8, 135]],
    [0.33, [126, 3, 168]],
    [0.66, [204, 71, 120]],
    [1.0, [240, 249, 33]],
  ],
  Cividis: [
    [0.0, [0, 32, 77]],
    [0.33, [65, 77, 107]],
    [0.66, [124, 123, 120]],
    [1.0, [253, 234, 69]],
  ],
};

function toPlotlyColorscale(scaleName) {
  const stops = COLORSCALE_STOPS[scaleName] || COLORSCALE_STOPS.Viridis;
  return stops.map(([t, [r, g, b]]) => [t, `rgb(${r},${g},${b})`]);
}

function sampleColor(scaleName, value, cmin, cmax) {
  const stops = COLORSCALE_STOPS[scaleName] || COLORSCALE_STOPS.Viridis;
  const span = cmax - cmin || 1;
  const t = Math.max(0, Math.min(1, (value - cmin) / span));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, rgb0] = stops[i];
    const [t1, rgb1] = stops[i + 1];
    if (t >= t0 && t <= t1) {
      const f = (t - t0) / (t1 - t0 || 1);
      const r = Math.round(rgb0[0] + f * (rgb1[0] - rgb0[0]));
      const g = Math.round(rgb0[1] + f * (rgb1[1] - rgb0[1]));
      const b = Math.round(rgb0[2] + f * (rgb1[2] - rgb0[2]));
      return `rgba(${r},${g},${b},0.92)`;
    }
  }
  const last = stops[stops.length - 1][1];
  return `rgba(${last[0]},${last[1]},${last[2]},0.92)`;
}

function SlideFovMap({
  slideName,
  slideFovs,
  metricKey,
  activeOpt,
  cmin,
  cmax,
  highlightOutliers,
  selectedFovKey,
  onSelectFov,
  showColorbar,
  tall,
}) {
  const plotlyScale = useMemo(
    () => toPlotlyColorscale(activeOpt.scale),
    [activeOpt.scale],
  );

  const { traces, shapes, xRange, yRange, outlierCount } = useMemo(() => {
    if (!slideFovs.length) {
      return {
        traces: [],
        shapes: [],
        xRange: [0, 1],
        yRange: [0, 1],
        outlierCount: 0,
      };
    }

    // Fallback box half-width if an older backend didn't emit x_min/x_max
    const fallbackHalf = 200;
    const boxes = slideFovs.map((f) => {
      const x0 = f.x_min ?? f.x - fallbackHalf;
      const x1 = f.x_max ?? f.x + fallbackHalf;
      const y0 = f.y_min ?? f.y - fallbackHalf;
      const y1 = f.y_max ?? f.y + fallbackHalf;
      // Ensure non-zero box even for single-cell FOVs
      const pad = x1 === x0 || y1 === y0 ? 50 : 0;
      return { x0: x0 - pad, x1: x1 + pad, y0: y0 - pad, y1: y1 + pad };
    });

    const minX = Math.min(...boxes.map((b) => b.x0));
    const maxX = Math.max(...boxes.map((b) => b.x1));
    const minY = Math.min(...boxes.map((b) => b.y0));
    const maxY = Math.max(...boxes.map((b) => b.y1));
    const padX = Math.max((maxX - minX) * 0.05, 50);
    const padY = Math.max((maxY - minY) * 0.05, 50);

    const rectShapes = [];
    const outlierShapes = [];
    const selectedShapes = [];
    let outliers = 0;

    slideFovs.forEach((f, idx) => {
      const b = boxes[idx];
      const val = f[metricKey] ?? cmin;
      const fill = sampleColor(activeOpt.scale, val, cmin, cmax);
      const key = `${f.slide}::${f.fov}`;

      rectShapes.push({
        type: "rect",
        xref: "x",
        yref: "y",
        x0: b.x0,
        x1: b.x1,
        y0: b.y0,
        y1: b.y1,
        fillcolor: fill,
        line: { width: 1, color: "rgba(15,23,42,0.32)" },
        layer: "below",
      });

      if (f.is_outlier) {
        outliers++;
        if (highlightOutliers) {
          outlierShapes.push({
            type: "rect",
            xref: "x",
            yref: "y",
            x0: b.x0,
            x1: b.x1,
            y0: b.y0,
            y1: b.y1,
            fillcolor: "rgba(0,0,0,0)",
            line: { width: 2.5, color: themeColors.danger },
            layer: "above",
          });
        }
      }

      if (selectedFovKey === key) {
        selectedShapes.push({
          type: "rect",
          xref: "x",
          yref: "y",
          x0: b.x0,
          x1: b.x1,
          y0: b.y0,
          y1: b.y1,
          fillcolor: "rgba(6,182,212,0.18)",
          line: { width: 3.5, color: "#06b6d4" },
          layer: "above",
        });
      }
    });

    const hoverText = slideFovs.map(
      (f) =>
        `<b>FOV ${f.fov}</b> (${f.slide})<br>` +
        `Sample: ${f.sample}<br>` +
        `Cells: ${f.n_cells.toLocaleString()}<br>` +
        `Median Transcripts: ${f.median_counts ?? "—"}<br>` +
        `Median Genes: ${f.median_genes ?? "—"}<br>` +
        `Neg Control &gt;0: ${f.neg_rate_pct !== null ? f.neg_rate_pct + "%" : "—"}<br>` +
        `Approx. Border Cells: ${f.pct_approx_border}%<br>` +
        `Neighbor Z-Score: ${f.neighbor_zscore ?? "—"}` +
        (f.is_outlier ? "<br><b>⚠ Spatial Outlier (|Z| ≥ 2)</b>" : ""),
    );

    // Transparent centroid markers carry the shared colorbar, hover tooltips,
    // and click-to-select interactivity without overlapping fixed-pixel squares.
    const hoverTrace = {
      type: "scatter",
      mode: "markers",
      x: slideFovs.map((f) => f.x),
      y: slideFovs.map((f) => f.y),
      text: hoverText,
      customdata: slideFovs.map((f) => `${f.slide}::${f.fov}`),
      hovertemplate: "%{text}<extra></extra>",
      marker: {
        size: 16,
        opacity: 0,
        color: slideFovs.map((f) => f[metricKey] ?? cmin),
        colorscale: plotlyScale,
        cmin,
        cmax,
        showscale: showColorbar,
        colorbar: showColorbar
          ? {
              title: { text: activeOpt.label, side: "right" },
              thickness: 13,
              len: 0.9,
            }
          : undefined,
      },
      showlegend: false,
    };

    return {
      traces: [hoverTrace],
      shapes: [...rectShapes, ...outlierShapes, ...selectedShapes],
      xRange: [minX - padX, maxX + padX],
      yRange: [minY - padY, maxY + padY],
      outlierCount: outliers,
    };
  }, [
    slideFovs,
    metricKey,
    activeOpt,
    cmin,
    cmax,
    highlightOutliers,
    selectedFovKey,
    showColorbar,
    plotlyScale,
  ]);

  return (
    <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div
          className="text-sm font-bold text-textMain truncate"
          title={slideName}
        >
          {slideName}
        </div>
        <div className="text-xs text-textMuted shrink-0">
          {slideFovs.length} FOVs
          {outlierCount > 0 && (
            <>
              {" "}
              •{" "}
              <span className="text-danger font-semibold">
                {outlierCount} outlier{outlierCount === 1 ? "" : "s"}
              </span>
            </>
          )}
        </div>
      </div>

      <div className={tall ? "h-[520px] w-full" : "h-[430px] w-full"}>
        <QcPlot
          data={traces}
          layout={{
            autosize: true,
            margin: { l: 55, r: showColorbar ? 75 : 20, t: 10, b: 45 },
            hovermode: "closest",
            xaxis: {
              title: { text: "Spatial X", standoff: 6 },
              range: xRange,
              constrain: "domain",
              zeroline: false,
              showgrid: true,
              gridcolor: "rgba(148,163,184,0.2)",
            },
            yaxis: {
              title: { text: "Spatial Y", standoff: 6 },
              range: yRange,
              scaleanchor: "x",
              scaleratio: 1,
              constrain: "domain",
              zeroline: false,
              showgrid: true,
              gridcolor: "rgba(148,163,184,0.2)",
            },
            shapes,
            paper_bgcolor: themeColors.paper,
            plot_bgcolor: themeColors.background,
            font: { color: themeColors.label, size: 11 },
          }}
          config={{ displayModeBar: true, responsive: true }}
          onClick={(ev) => {
            const key = ev?.points?.[0]?.customdata;
            if (key) onSelectFov(key);
          }}
          useResizeHandler={true}
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    </div>
  );
}

export default function FovSpatialMapTab({ fovSummary }) {
  const [colorMetric, setColorMetric] = useState("median_counts");
  const [highlightOutliers, setHighlightOutliers] = useState(true);
  const [sortBy, setSortBy] = useState("neighbor_zscore");
  const [slideView, setSlideView] = useState("side-by-side");
  const [selectedFovKey, setSelectedFovKey] = useState(null);

  const fovs = useMemo(() => fovSummary?.fovs || [], [fovSummary]);

  const slideGroups = useMemo(() => {
    const map = new Map();
    fovs.forEach((f) => {
      if (!map.has(f.slide)) map.set(f.slide, []);
      map.get(f.slide).push(f);
    });
    return Array.from(map.entries());
  }, [fovs]);

  const availableColorOptions = useMemo(
    () =>
      COLOR_OPTIONS.filter((opt) =>
        fovs.some((f) => f[opt.key] !== null && f[opt.key] !== undefined),
      ),
    [fovs],
  );

  const effectiveMetric = availableColorOptions.some(
    (o) => o.key === colorMetric,
  )
    ? colorMetric
    : availableColorOptions[0]?.key || "median_counts";

  const activeOpt =
    availableColorOptions.find((o) => o.key === effectiveMetric) ||
    COLOR_OPTIONS[0];

  // Shared global colorscale range across all slides so colors are comparable
  const { cmin, cmax } = useMemo(() => {
    if (effectiveMetric === "neighbor_zscore") {
      return { cmin: -3, cmax: 3 };
    }
    const vals = fovs
      .map((f) => f[effectiveMetric])
      .filter((v) => v !== null && v !== undefined && Number.isFinite(v));
    if (!vals.length) return { cmin: 0, cmax: 1 };
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return { cmin: lo, cmax: hi === lo ? lo + 1 : hi };
  }, [fovs, effectiveMetric]);

  const displayedSlides = useMemo(() => {
    if (slideGroups.length <= 1 || slideView === "side-by-side") {
      return slideGroups;
    }
    const match = slideGroups.find(([name]) => name === slideView);
    return match ? [match] : slideGroups;
  }, [slideGroups, slideView]);

  const sortedFovs = useMemo(() => {
    const copy = [...fovs];
    copy.sort((a, b) => {
      if (sortBy === "neighbor_zscore") {
        return (
          Math.abs(b.neighbor_zscore ?? 0) - Math.abs(a.neighbor_zscore ?? 0)
        );
      }
      if (sortBy === "median_counts") {
        return (a.median_counts ?? Infinity) - (b.median_counts ?? Infinity);
      }
      return (b[sortBy] ?? -Infinity) - (a[sortBy] ?? -Infinity);
    });
    return copy.slice(0, 20);
  }, [fovs, sortBy]);

  const toggleSelectFov = (key) => {
    setSelectedFovKey((prev) => (prev === key ? null : key));
  };

  if (!fovSummary || fovs.length === 0) {
    return (
      <div className="bg-panel p-8 border border-borderLight rounded text-center text-textMuted text-sm">
        FOV IDs or spatial coordinates were not detected in this dataset.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Controls bar */}
      <div className="bg-panel px-4 py-3 border border-borderLight rounded shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-textMain text-base flex items-center">
            <span>Per-FOV Spatial QC Map ({fovSummary.n_fovs} FOVs)</span>
            <QcInfoTooltip {...QC_TOOLTIPS.fov_tiles} />
          </h3>
          <p className="text-xs text-textMuted">
            True-to-scale FOV footprints with per-slide neighbor Z-scores.{" "}
            <span className="text-danger font-semibold">
              {fovSummary.n_outliers} outlier FOV
              {fovSummary.n_outliers === 1 ? "" : "s"}
            </span>{" "}
            flagged (|Z| ≥ 2.0). Click any FOV or table row to highlight it.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {slideGroups.length > 1 && (
            <label className="flex items-center gap-1.5 font-semibold text-textMuted">
              Slide View:
              <select
                value={slideView}
                onChange={(e) => setSlideView(e.target.value)}
                className="border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
              >
                <option value="side-by-side">Side-by-Side (All Slides)</option>
                {slideGroups.map(([name]) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex items-center gap-1.5 font-semibold text-textMuted">
            Color by:
            <select
              value={effectiveMetric}
              onChange={(e) => setColorMetric(e.target.value)}
              className="border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
            >
              {availableColorOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
            <QcInfoTooltip
              {...(FOV_METRIC_TOOLTIP[effectiveMetric] ||
                QC_TOOLTIPS.fov_tiles)}
            />
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer font-medium text-textMain">
            <input
              type="checkbox"
              checked={highlightOutliers}
              onChange={(e) => setHighlightOutliers(e.target.checked)}
              className="accent-danger"
            />
            Outlier Outlines (|Z| ≥ 2)
            <QcInfoTooltip {...QC_TOOLTIPS.fov_neighbor_z} />
          </label>

          {selectedFovKey && (
            <button
              type="button"
              onClick={() => setSelectedFovKey(null)}
              className="px-2.5 h-8 rounded border border-cyan-500 text-cyan-700 bg-cyan-50 font-semibold hover:bg-cyan-100 transition-colors"
            >
              ✕ Clear Selected FOV
            </button>
          )}
        </div>
      </div>

      {/* Per-Slide Tightly Framed Maps */}
      <div
        className={
          displayedSlides.length > 1
            ? "grid grid-cols-1 xl:grid-cols-2 gap-4"
            : "grid grid-cols-1 gap-4"
        }
      >
        {displayedSlides.map(([slideName, slideFovs], idx) => (
          <SlideFovMap
            key={slideName}
            slideName={slideName}
            slideFovs={slideFovs}
            metricKey={effectiveMetric}
            activeOpt={activeOpt}
            cmin={cmin}
            cmax={cmax}
            highlightOutliers={highlightOutliers}
            selectedFovKey={selectedFovKey}
            onSelectFov={toggleSelectFov}
            showColorbar={idx === displayedSlides.length - 1}
            tall={displayedSlides.length === 1}
          />
        ))}
      </div>

      {/* Interactive Top 20 FOVs Table */}
      <div className="bg-panel p-4 border border-borderLight rounded shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="font-bold text-textMain text-sm flex items-center">
              <span>Top 20 FOVs to Inspect</span>
              <QcInfoTooltip {...QC_TOOLTIPS.fov_table} />
            </h4>
            <p className="text-[11px] text-textMuted">
              Click a row to highlight that FOV in cyan on the spatial map
              above.
            </p>
          </div>
          <label className="text-xs text-textMuted flex items-center gap-1.5 font-semibold">
            Sort by:
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="border border-borderMain rounded px-2 h-7 bg-panel text-textMain font-medium outline-none"
            >
              <option value="neighbor_zscore">
                Highest |Neighbor Z-Score|
              </option>
              <option value="median_counts">Lowest Median Transcripts</option>
              {fovSummary.has_negprobes && (
                <option value="neg_rate_pct">Highest Neg-Control Rate</option>
              )}
              <option value="pct_approx_border">
                Highest Approx. Border %
              </option>
            </select>
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-borderMain text-textMuted uppercase tracking-wider">
                <th className="py-2 pr-3">Slide</th>
                <th className="py-2 px-2">FOV</th>
                <th className="py-2 px-2 text-right">Cells</th>
                <th className="py-2 px-2 text-right">Med Counts</th>
                <th className="py-2 px-2 text-right">Med Genes</th>
                {fovSummary.has_negprobes && (
                  <th className="py-2 px-2 text-right">
                    Neg &gt;0 %
                    <QcInfoTooltip {...QC_TOOLTIPS.fov_neg_rate} />
                  </th>
                )}
                <th className="py-2 px-2 text-right">
                  Border %
                  <QcInfoTooltip {...QC_TOOLTIPS.fov_border_pct} />
                </th>
                <th className="py-2 pl-2 text-right">
                  Neighbor Z
                  <QcInfoTooltip {...QC_TOOLTIPS.fov_neighbor_z} />
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedFovs.map((f) => {
                const key = `${f.slide}::${f.fov}`;
                const isSelected = selectedFovKey === key;
                return (
                  <tr
                    key={key}
                    onClick={() => toggleSelectFov(key)}
                    className={`border-b border-borderLight cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-cyan-50 ring-1 ring-inset ring-cyan-400"
                        : f.is_outlier
                          ? "bg-danger-light/40 hover:bg-danger-light/70"
                          : "hover:bg-app"
                    }`}
                  >
                    <td className="py-1.5 pr-3 text-textMuted truncate max-w-[180px]">
                      {f.slide}
                    </td>
                    <td className="py-1.5 px-2 font-bold text-textMain">
                      {isSelected ? `▶ ${f.fov}` : f.fov}
                    </td>
                    <td className="py-1.5 px-2 text-right text-textMain">
                      {f.n_cells.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-semibold text-textMain">
                      {f.median_counts ?? "—"}
                    </td>
                    <td className="py-1.5 px-2 text-right text-textMuted">
                      {f.median_genes ?? "—"}
                    </td>
                    {fovSummary.has_negprobes && (
                      <td className="py-1.5 px-2 text-right text-textMuted">
                        {f.neg_rate_pct !== null ? `${f.neg_rate_pct}%` : "—"}
                      </td>
                    )}
                    <td className="py-1.5 px-2 text-right text-textMuted">
                      {f.pct_approx_border}%
                    </td>
                    <td
                      className={`py-1.5 pl-2 text-right font-bold ${
                        f.is_outlier ? "text-danger" : "text-textMain"
                      }`}
                    >
                      {f.neighbor_zscore !== null ? f.neighbor_zscore : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
