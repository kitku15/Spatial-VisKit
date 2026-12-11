"use client";

import { useState, useMemo } from "react";
import QcPlot from "./QcPlot";
import QcInfoTooltip from "./QcInfoTooltip";
import { QC_TOOLTIPS } from "../../constants/qcTooltips";
import { largeColorPalette, themeColors } from "../../config/config";

const METRIC_TOOLTIP_MAP = {
  total_counts: QC_TOOLTIPS.dist_total_counts,
  n_genes: QC_TOOLTIPS.dist_n_genes,
  genes_per_transcript: QC_TOOLTIPS.dist_genes_per_transcript,
  area_um2: QC_TOOLTIPS.dist_cell_area,
  nucleus_area: QC_TOOLTIPS.dist_nucleus_area,
  nucleus_to_cell_ratio: QC_TOOLTIPS.dist_nuc_cell_ratio,
  log2_aspect_ratio: QC_TOOLTIPS.dist_log2_aspect,
  transcript_density_100um2: QC_TOOLTIPS.dist_density_100um2,
  log2_transcript_density: QC_TOOLTIPS.dist_log2_density,
};

const METRIC_ORDER = [
  "total_counts",
  "n_genes",
  "genes_per_transcript",
  "area_um2",
  "nucleus_area",
  "nucleus_ratio",
  "log2_aspect_ratio",
  "transcript_density_100um2",
  "log2_transcript_density",
  "negprobes",
  "falsecode",
  "pct_control",
  "unassigned",
];

function fmt(val, digits = 2) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (Math.abs(val) >= 100)
    return val.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return val.toFixed(digits);
}

export default function DistributionsProbesTab({ qcSummary }) {
  const [groupBy, setGroupBy] = useState("by_slide");
  const [plotKind, setPlotKind] = useState("violin");
  const [selectedMetric, setSelectedMetric] = useState("total_counts");

  const metrics = qcSummary?.metrics || {};
  const probes = qcSummary?.probes || {};
  const distributions = useMemo(
    () => qcSummary?.distributions || {},
    [qcSummary],
  );

  const availableDistKeys = useMemo(() => {
    const activeDist =
      distributions[groupBy] ||
      distributions.by_slide ||
      distributions.by_sample;
    if (!activeDist?.metrics) return [];
    return METRIC_ORDER.filter((k) => Boolean(activeDist.metrics[k]));
  }, [distributions, groupBy]);

  const effectiveMetric = availableDistKeys.includes(selectedMetric)
    ? selectedMetric
    : availableDistKeys[0] || "";

  const activeDist =
    distributions[groupBy] || distributions.by_slide || distributions.by_sample;

  const violinTraces = useMemo(() => {
    if (!activeDist || !effectiveMetric) return [];
    const perGroup = activeDist.metrics?.[effectiveMetric];
    if (!perGroup) return [];
    return activeDist.groups
      .filter((g) => perGroup[g]?.samples?.length > 0)
      .map((g, idx) => {
        const color = largeColorPalette[idx % largeColorPalette.length];
        if (plotKind === "box") {
          return {
            type: "box",
            name: g,
            y: perGroup[g].samples,
            marker: { color },
            boxmean: true,
          };
        }
        return {
          type: "violin",
          name: g,
          y: perGroup[g].samples,
          box: { visible: true },
          meanline: { visible: true },
          line: { color },
          fillcolor: color,
          opacity: 0.65,
          points: false,
        };
      });
  }, [activeDist, effectiveMetric, plotKind]);

  const presentMetrics = METRIC_ORDER.filter((k) => Boolean(metrics[k]));

  const hasProbeSection = Boolean(
    probes.negprobes ||
    probes.falsecode ||
    probes.unassigned ||
    probes.segmentation_counts,
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Negative Control, Blank Probes, Unassigned & Segmentation Panel */}
      {hasProbeSection && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {probes.negprobes && (
            <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Negative Control Probes</span>
                <QcInfoTooltip {...QC_TOOLTIPS.dist_negprb} />
              </span>
              <div className="text-2xl font-bold text-textMain">
                {fmt(probes.negprobes.mean, 3)}{" "}
                <span className="text-xs font-normal text-textMuted">
                  mean/cell
                </span>
              </div>
              <div className="text-xs text-textMuted flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                <span>
                  Med:{" "}
                  <b className="text-textMain">
                    {fmt(probes.negprobes.median, 1)}
                  </b>
                </span>
                <span>
                  Cells &gt;0:{" "}
                  <b className="text-textMain">
                    {fmt(probes.negprobes.pct_gt_zero, 1)}%
                  </b>
                </span>
                {probes.estimated_fdr_pct !== null &&
                  probes.estimated_fdr_pct !== undefined && (
                    <span>
                      Est. FDR:{" "}
                      <b className="text-primary">
                        {fmt(probes.estimated_fdr_pct, 3)}%
                      </b>
                    </span>
                  )}
              </div>
            </div>
          )}

          {probes.falsecode && (
            <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Falsecode / Blank Probes</span>
                <QcInfoTooltip {...QC_TOOLTIPS.dist_falsecode} />
              </span>
              <div className="text-2xl font-bold text-textMain">
                {fmt(probes.falsecode.mean, 3)}{" "}
                <span className="text-xs font-normal text-textMuted">
                  mean/cell
                </span>
              </div>
              <div className="text-xs text-textMuted flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                <span>
                  Med:{" "}
                  <b className="text-textMain">
                    {fmt(probes.falsecode.median, 1)}
                  </b>
                </span>
                <span>
                  Cells &gt;0:{" "}
                  <b className="text-textMain">
                    {fmt(probes.falsecode.pct_gt_zero, 1)}%
                  </b>
                </span>
                {probes.pct_control && (
                  <span>
                    % Ctrl:{" "}
                    <b className="text-textMain">
                      {fmt(probes.pct_control.mean, 2)}%
                    </b>
                  </span>
                )}
              </div>
            </div>
          )}

          {probes.unassigned && (
            <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Unassigned Transcripts</span>
                <QcInfoTooltip {...QC_TOOLTIPS.dist_unassigned} />
              </span>
              <div className="text-2xl font-bold text-textMain">
                {fmt(probes.unassigned.median, 3)}{" "}
                <span className="text-xs font-normal text-textMuted">
                  median
                </span>
              </div>
              <div className="text-xs text-textMuted flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                <span>
                  Mean:{" "}
                  <b className="text-textMain">
                    {fmt(probes.unassigned.mean, 3)}
                  </b>
                </span>
                <span>
                  IQR: {fmt(probes.unassigned.q1, 2)}–
                  {fmt(probes.unassigned.q3, 2)}
                </span>
              </div>
            </div>
          )}

          {probes.segmentation_counts && (
            <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Segmentation Method</span>
                <QcInfoTooltip {...QC_TOOLTIPS.dist_segmentation} />
              </span>
              <div className="mt-1 flex flex-col gap-1 max-h-20 overflow-y-auto text-xs">
                {Object.entries(probes.segmentation_counts).map(
                  ([name, cnt]) => (
                    <div
                      key={name}
                      className="flex justify-between gap-2 text-textMain"
                    >
                      <span className="truncate font-medium" title={name}>
                        {name}
                      </span>
                      <span className="text-textMuted shrink-0">
                        {cnt.toLocaleString()}
                      </span>
                    </div>
                  ),
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Side-by-Side Slide / Sample Violin & Box Explorer */}
      {availableDistKeys.length > 0 && (
        <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-textMain text-base">
                Side-by-Side Distribution Comparison
              </h3>
              <p className="text-xs text-textMuted">
                Post-filter cell distributions grouped by slide or sample to
                spot batch shifts and morphology outliers.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 font-semibold text-textMuted">
                Metric:
                <select
                  value={effectiveMetric}
                  onChange={(e) => setSelectedMetric(e.target.value)}
                  className="border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
                >
                  {availableDistKeys.map((k) => (
                    <option key={k} value={k}>
                      {metrics[k]?.label || k}
                    </option>
                  ))}
                </select>
              </label>

              {distributions.by_slide && distributions.by_sample && (
                <div className="inline-flex rounded border border-borderMain overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setGroupBy("by_slide")}
                    className={`px-2.5 h-8 font-semibold transition-colors ${
                      groupBy === "by_slide"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    By Slide
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupBy("by_sample")}
                    className={`px-2.5 h-8 font-semibold transition-colors ${
                      groupBy === "by_sample"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    By Sample
                  </button>
                </div>
              )}

              <div className="inline-flex items-center gap-1">
                <div className="inline-flex rounded border border-borderMain overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPlotKind("violin")}
                    className={`px-2.5 h-8 font-semibold transition-colors ${
                      plotKind === "violin"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    Violin
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlotKind("box")}
                    className={`px-2.5 h-8 font-semibold transition-colors ${
                      plotKind === "box"
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMain hover:bg-app"
                    }`}
                  >
                    Box
                  </button>
                </div>
                <QcInfoTooltip {...QC_TOOLTIPS.dist_plot_mode} />
              </div>
            </div>
          </div>

          <div className="h-[380px] w-full">
            <QcPlot
              data={violinTraces}
              layout={{
                autosize: true,
                margin: { l: 60, r: 20, t: 16, b: 80 },
                showlegend: false,
                yaxis: {
                  title: {
                    text: metrics[effectiveMetric]?.label || effectiveMetric,
                    standoff: 10,
                  },
                },
                xaxis: { tickangle: -25 },
                paper_bgcolor: themeColors.paper,
                plot_bgcolor: themeColors.paper,
                font: { color: themeColors.label, size: 11 },
              }}
              config={{ displayModeBar: true, responsive: true }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          </div>
        </div>
      )}

      {/* Complete Post-Filter Metric Summary Table (Median, IQR, 3x & 5x MAD) */}
      <div className="bg-panel p-4 border border-borderLight rounded shadow-sm">
        <h3 className="font-bold text-textMain text-base mb-3">
          Post-Filter Cell-Level QC Summary Statistics
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-borderMain text-textMuted uppercase tracking-wider">
                <th className="py-2 pr-3">Metric</th>
                <th className="py-2 px-3 text-right">Median</th>
                <th className="py-2 px-3 text-right">Mean</th>
                <th className="py-2 px-3 text-right">
                  IQR (Q1–Q3)
                  <QcInfoTooltip {...QC_TOOLTIPS.col_iqr} />
                </th>
                <th className="py-2 px-3 text-right">
                  3× MAD Range
                  <QcInfoTooltip {...QC_TOOLTIPS.col_mad} />
                </th>
                <th className="py-2 px-3 text-right">
                  5× MAD Range
                  <QcInfoTooltip {...QC_TOOLTIPS.col_mad} />
                </th>
                <th className="py-2 pl-3 text-right">
                  % Zero
                  <QcInfoTooltip {...QC_TOOLTIPS.col_pct_zero} />
                </th>
              </tr>
            </thead>
            <tbody>
              {presentMetrics.map((key) => {
                const m = metrics[key];
                const tip = METRIC_TOOLTIP_MAP[key];
                return (
                  <tr
                    key={key}
                    className="border-b border-borderLight hover:bg-app transition-colors"
                  >
                    <td className="py-2 pr-3 font-semibold text-textMain">
                      <span className="inline-flex items-center">
                        {m.label}
                        {tip && <QcInfoTooltip {...tip} />}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-textMain">
                      {fmt(m.median)}
                    </td>
                    <td className="py-2 px-3 text-right text-textMuted">
                      {fmt(m.mean)}
                    </td>
                    <td className="py-2 px-3 text-right text-textMuted">
                      {fmt(m.q1)} – {fmt(m.q3)}
                    </td>
                    <td className="py-2 px-3 text-right text-textMuted">
                      {fmt(Math.max(0, m.mad3_low ?? 0))} – {fmt(m.mad3_high)}
                    </td>
                    <td className="py-2 px-3 text-right text-textMuted">
                      {fmt(Math.max(0, m.mad5_low ?? 0))} – {fmt(m.mad5_high)}
                    </td>
                    <td className="py-2 pl-3 text-right text-textMuted">
                      {fmt(m.pct_zero, 1)}%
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
