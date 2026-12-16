"use client";

import { useState, useMemo } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import { themeColors } from "../../config/config";
import InfoTooltip from "../ui/InfoTooltip";
import { MULTIPLEX_TOOLTIPS } from "../../constants/multiplexTooltips";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

const rgbToCss = (rgb) => `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;

export default function CoExpressionPanel({
  stats,
  spec1,
  spec2,
  indices,
  overlapRgb,
  coPositiveOnly,
  onToggleCoPositiveOnly,
}) {
  const [showFacs, setShowFacs] = useState(false);

  // Build 4-quadrant FACS scattergl traces only when user expands the plot
  const facsModel = useMemo(() => {
    if (!showFacs || !stats || !spec1 || !spec2 || !indices?.length) {
      return null;
    }

    const d1 = spec1.dense;
    const d2 = spec2.dense;
    const c1 = spec1.minCutoff;
    const c2 = spec2.minCutoff;

    const qBoth = { x: [], y: [] };
    const q1Only = { x: [], y: [] };
    const q2Only = { x: [], y: [] };
    const qNeg = { x: [], y: [] };

    let max1 = Math.max(0.5, c1 * 1.2);
    let max2 = Math.max(0.5, c2 * 1.2);

    // Deterministic stride cap for Double- background dots if >12k so FACS stays instant
    const negStride =
      stats.doubleNeg > 12000 ? Math.ceil(stats.doubleNeg / 8000) : 1;
    let negSeen = 0;

    for (let k = 0; k < indices.length; k++) {
      const idx = indices[k];
      const v1 = d1[idx];
      const v2 = d2[idx];
      if (v1 > max1) max1 = v1;
      if (v2 > max2) max2 = v2;

      const p1 = v1 > c1;
      const p2 = v2 > c2;
      if (p1 && p2) {
        qBoth.x.push(v1);
        qBoth.y.push(v2);
      } else if (p1) {
        q1Only.x.push(v1);
        q1Only.y.push(v2);
      } else if (p2) {
        q2Only.x.push(v1);
        q2Only.y.push(v2);
      } else {
        if (negSeen % negStride === 0) {
          qNeg.x.push(v1);
          qNeg.y.push(v2);
        }
        negSeen++;
      }
    }

    const traces = [
      {
        type: "scattergl",
        mode: "markers",
        name: `Double− (${stats.pctDoubleNeg.toFixed(1)}%)`,
        x: qNeg.x,
        y: qNeg.y,
        marker: { size: 3, color: "#cbd5e1", opacity: 0.45 },
        hoverinfo: "skip",
      },
      {
        type: "scattergl",
        mode: "markers",
        name: `${spec1.name}+ Only (${stats.pctCh1Only.toFixed(1)}%)`,
        x: q1Only.x,
        y: q1Only.y,
        marker: { size: 4, color: "#0284c7", opacity: 0.75 },
        hovertemplate: `${spec1.name}: %{x:.2f}<br>${spec2.name}: %{y:.2f}<extra></extra>`,
      },
      {
        type: "scattergl",
        mode: "markers",
        name: `${spec2.name}+ Only (${stats.pctCh2Only.toFixed(1)}%)`,
        x: q2Only.x,
        y: q2Only.y,
        marker: { size: 4, color: "#db2777", opacity: 0.75 },
        hovertemplate: `${spec1.name}: %{x:.2f}<br>${spec2.name}: %{y:.2f}<extra></extra>`,
      },
      {
        type: "scattergl",
        mode: "markers",
        name: `Double+ (${stats.pctDoublePos.toFixed(1)}%)`,
        x: qBoth.x,
        y: qBoth.y,
        marker: { size: 5, color: "#f59e0b", opacity: 0.9 },
        hovertemplate: `<b>Double+</b><br>${spec1.name}: %{x:.2f}<br>${spec2.name}: %{y:.2f}<extra></extra>`,
      },
    ];

    const pad1 = max1 * 0.08;
    const pad2 = max2 * 0.08;

    return {
      traces,
      xRange: [-pad1 * 0.5, max1 + pad1],
      yRange: [-pad2 * 0.5, max2 + pad2],
      c1,
      c2,
    };
  }, [showFacs, stats, spec1, spec2, indices]);

  if (!stats || !spec1 || !spec2) return null;

  const prox = stats.proximity;

  return (
    <div className="bg-panel border border-borderLight shadow-sm rounded p-4 flex flex-col gap-3">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borderLight pb-2.5">
        <div className="flex items-center gap-2">
          <h3 className="font-bold text-sm text-textMain flex items-center">
            <span>
              Quantitative Co-Expression &amp; Proximity:{" "}
              <span className="text-primary">{spec1.name}</span> ×{" "}
              <span className="text-primary">{spec2.name}</span>
            </span>
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.coexpr_stats} />
          </h3>
          <span className="text-[11px] text-textMuted">
            ({stats.total.toLocaleString()} active cells)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-textMain cursor-pointer">
            <input
              type="checkbox"
              checked={coPositiveOnly}
              onChange={(e) => onToggleCoPositiveOnly(e.target.checked)}
              className="accent-primary"
            />
            Highlight Co-Positive Only
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.copos_only} />
          </label>

          <button
            type="button"
            onClick={() => setShowFacs((v) => !v)}
            className={`px-3 h-8 rounded font-semibold border transition-colors flex items-center gap-1 ${
              showFacs
                ? "bg-primary text-textInverse border-primary"
                : "bg-app text-textMain border-borderMain hover:bg-hover"
            }`}
          >
            {showFacs ? "Hide FACS Quadrant Plot" : "Show FACS Quadrant Plot"}
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.facs_quadrant} />
          </button>
        </div>
      </div>

      {/* KPI Strip: 4 Co-Expression & Stats Cards + Spatial Proximity Card */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 text-xs">
        <div className="bg-app border border-borderLight rounded p-2.5">
          <div className="text-[10px] font-bold uppercase text-textMuted truncate">
            {spec1.name}+ Only
          </div>
          <div className="text-base font-bold font-mono text-textMain mt-0.5">
            {stats.ch1Only.toLocaleString()}
          </div>
          <div className="text-[11px] text-textMuted">
            {stats.pctCh1Only.toFixed(1)}% of cells
          </div>
        </div>

        <div className="bg-app border border-borderLight rounded p-2.5">
          <div className="text-[10px] font-bold uppercase text-textMuted truncate">
            {spec2.name}+ Only
          </div>
          <div className="text-base font-bold font-mono text-textMain mt-0.5">
            {stats.ch2Only.toLocaleString()}
          </div>
          <div className="text-[11px] text-textMuted">
            {stats.pctCh2Only.toFixed(1)}% of cells
          </div>
        </div>

        <div className="bg-amber-50/70 border border-amber-300 rounded p-2.5">
          <div className="text-[10px] font-bold uppercase text-amber-900 flex items-center gap-1">
            {overlapRgb && (
              <span
                className="w-2.5 h-2.5 rounded-full border border-slate-400 shrink-0"
                style={{ backgroundColor: rgbToCss(overlapRgb) }}
              />
            )}
            <span>Co-Positive (Double+)</span>
          </div>
          <div className="text-base font-bold font-mono text-amber-950 mt-0.5">
            {stats.doublePos.toLocaleString()}
          </div>
          <div className="text-[11px] text-amber-800 font-semibold">
            {stats.pctDoublePos.toFixed(1)}% of cells
          </div>
        </div>

        <div className="bg-app border border-borderLight rounded p-2.5">
          <div className="text-[10px] font-bold uppercase text-textMuted flex items-center">
            <span>Pearson r</span>
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.pearson_r} />
          </div>
          <div className="text-base font-bold font-mono text-textMain mt-0.5">
            {stats.pearsonR >= 0 ? "+" : ""}
            {stats.pearsonR.toFixed(3)}
          </div>
          <div className="text-[11px] text-textMuted">
            Continuous expr. corr.
          </div>
        </div>

        <div className="bg-app border border-borderLight rounded p-2.5">
          <div className="text-[10px] font-bold uppercase text-textMuted flex items-center">
            <span>Odds Ratio</span>
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.odds_ratio} />
          </div>
          <div className="text-base font-bold font-mono text-textMain mt-0.5">
            {stats.oddsRatio >= 100 ? ">100" : stats.oddsRatio.toFixed(2)}×
          </div>
          <div className="text-[11px] text-textMuted">
            {stats.oddsRatio > 1.5
              ? "Co-expressed"
              : stats.oddsRatio < 0.67
                ? "Mutually exclusive"
                : "Near independent"}
          </div>
        </div>

        <div className="bg-app border border-borderLight rounded p-2.5">
          <div className="text-[10px] font-bold uppercase text-textMuted flex items-center">
            <span>Ch1+ → Ch2+ NN Dist</span>
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.spatial_proximity} />
          </div>
          <div className="text-base font-bold font-mono text-textMain mt-0.5">
            {prox?.medianDist != null ? prox.medianDist.toFixed(1) : "—"}
          </div>
          <div className="text-[11px] text-textMuted">
            {prox?.enrichmentRatio != null ? (
              <span
                className={
                  prox.enrichmentRatio >= 1.2
                    ? "text-success-dark font-semibold"
                    : "text-textMuted"
                }
              >
                {prox.enrichmentRatio.toFixed(2)}× vs. random (
                {prox.pctClose.toFixed(0)}% ≤ {prox.rClose})
              </span>
            ) : (
              "Need ≥5 pos cells/ch"
            )}
          </div>
        </div>
      </div>

      {/* Collapsible 2-Gene FACS Quadrant Scatter */}
      {showFacs && facsModel && (
        <div className="border-t border-borderLight pt-3">
          <div className="w-full h-[360px]">
            <Plot
              data={facsModel.traces}
              layout={{
                autosize: true,
                margin: { l: 55, r: 20, t: 24, b: 48 },
                legend: { orientation: "h", y: 1.09, x: 0, font: { size: 11 } },
                xaxis: {
                  title: `${spec1.name} Expression`,
                  range: facsModel.xRange,
                  gridcolor: "#e2e8f0",
                  zeroline: false,
                },
                yaxis: {
                  title: `${spec2.name} Expression`,
                  range: facsModel.yRange,
                  gridcolor: "#e2e8f0",
                  zeroline: false,
                },
                shapes: [
                  {
                    type: "line",
                    x0: facsModel.c1,
                    x1: facsModel.c1,
                    y0: facsModel.yRange[0],
                    y1: facsModel.yRange[1],
                    line: { color: "#dc2626", width: 1.5, dash: "dash" },
                  },
                  {
                    type: "line",
                    x0: facsModel.xRange[0],
                    x1: facsModel.xRange[1],
                    y0: facsModel.c2,
                    y1: facsModel.c2,
                    line: { color: "#dc2626", width: 1.5, dash: "dash" },
                  },
                ],
                annotations: [
                  {
                    x: 0.98,
                    y: 0.96,
                    xref: "paper",
                    yref: "paper",
                    xanchor: "right",
                    text: `<b>Q2 Double+: ${stats.pctDoublePos.toFixed(1)}%</b>`,
                    showarrow: false,
                    bgcolor: "rgba(254, 243, 199, 0.9)",
                    bordercolor: "#f59e0b",
                    borderpad: 3,
                    font: { size: 11, color: "#78350f" },
                  },
                  {
                    x: 0.02,
                    y: 0.96,
                    xref: "paper",
                    yref: "paper",
                    xanchor: "left",
                    text: `Q1 ${spec2.name}+: ${stats.pctCh2Only.toFixed(1)}%`,
                    showarrow: false,
                    bgcolor: "rgba(255,255,255,0.85)",
                    borderpad: 3,
                    font: { size: 10, color: "#be185d" },
                  },
                  {
                    x: 0.98,
                    y: 0.04,
                    xref: "paper",
                    yref: "paper",
                    xanchor: "right",
                    text: `Q4 ${spec1.name}+: ${stats.pctCh1Only.toFixed(1)}%`,
                    showarrow: false,
                    bgcolor: "rgba(255,255,255,0.85)",
                    borderpad: 3,
                    font: { size: 10, color: "#0369a1" },
                  },
                ],
                paper_bgcolor: themeColors.paper,
                plot_bgcolor: "#ffffff",
                font: { color: themeColors.label, size: 11 },
              }}
              config={{ displayModeBar: true, responsive: true }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
