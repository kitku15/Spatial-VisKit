"use client";

import { useState, useMemo, useCallback } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import { themeColors } from "../../config/config";
import InfoTooltip from "../ui/InfoTooltip";
import { COMPOSITION_TOOLTIPS } from "../../constants/compositionTooltips";
import { useCompositionDiffAbundanceQuery } from "../../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

function sigStars(q) {
  if (q === null || q === undefined) return "";
  if (q < 0.001) return "***";
  if (q < 0.01) return "**";
  if (q < 0.05) return "*";
  return "";
}

function fmtP(p) {
  if (p === null || p === undefined) return "—";
  if (p < 1e-4) return p.toExponential(1);
  return p.toFixed(4);
}

export default function DifferentialAbundancePanel({
  dataUrl,
  configB64,
  groupCol,
  xLabels,
  breakdownCol,
  filterCol,
  filterVal,
  availableCols,
  colorMap,
  selectedCluster,
  onSelectCluster,
}) {
  const [groupA, setGroupA] = useState("");
  const [groupB, setGroupB] = useState("");
  const [repCol, setRepCol] = useState("fov");
  const [sortBy, setSortBy] = useState("log2_fc"); // "log2_fc" | "fdr" | "odds_ratio" | "cluster"
  const [sortDir, setSortDir] = useState("desc");

  const effectiveGroupA = useMemo(() => {
    if (groupA && xLabels.includes(groupA)) return groupA;
    return xLabels[0] || "";
  }, [groupA, xLabels]);

  const effectiveGroupB = useMemo(() => {
    if (groupB && xLabels.includes(groupB) && groupB !== effectiveGroupA) {
      return groupB;
    }
    return xLabels.find((x) => x !== effectiveGroupA) || "";
  }, [groupB, xLabels, effectiveGroupA]);

  const effectiveRepCol = useMemo(() => {
    if (repCol === "None") return "";
    if (repCol && availableCols.includes(repCol) && repCol !== groupCol) {
      return repCol;
    }
    if (availableCols.includes("fov") && groupCol !== "fov") return "fov";
    if (availableCols.includes("sample_id") && groupCol !== "sample_id")
      return "sample_id";
    return "";
  }, [repCol, availableCols, groupCol]);

  const { data: diffData, isLoading } = useCompositionDiffAbundanceQuery(
    dataUrl,
    {
      groupCol,
      groupA: effectiveGroupA,
      groupB: effectiveGroupB,
      breakdownCol,
      filterCol,
      filterVal,
      replicateCol: effectiveRepCol,
      configB64,
    },
  );

  const handleSwap = () => {
    const prevA = effectiveGroupA;
    const prevB = effectiveGroupB;
    setGroupA(prevB);
    setGroupB(prevA);
  };

  const rows = useMemo(() => diffData?.rows || [], [diffData]);

  const sortedRows = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sortBy === "cluster") return dir * a.cluster.localeCompare(b.cluster);
      if (sortBy === "fdr") return dir * ((a.fdr ?? 1) - (b.fdr ?? 1));
      if (sortBy === "odds_ratio") {
        return dir * ((a.odds_ratio ?? 0) - (b.odds_ratio ?? 0));
      }
      return dir * (a.log2_fc - b.log2_fc);
    });
  }, [rows, sortBy, sortDir]);

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "fdr" || col === "cluster" ? "asc" : "desc");
    }
  };

  // Diverging horizontal bar chart sorted by log2_fc ascending (so highest enrichment is at top)
  const chartModel = useMemo(() => {
    if (!rows.length) return null;
    const ordered = [...rows].sort((a, b) => a.log2_fc - b.log2_fc);
    const yLabels = ordered.map((r) => r.cluster);
    const xVals = ordered.map((r) => r.log2_fc);
    const colors = ordered.map((r) => {
      const isSig = (r.fdr ?? 1) < 0.05;
      if (!isSig) return "#94a3b8";
      return r.log2_fc >= 0 ? "#dc2626" : "#2563eb";
    });
    const textLabels = ordered.map((r) => {
      const stars = sigStars(r.fdr);
      const sign = r.log2_fc >= 0 ? "+" : "";
      return `${sign}${r.log2_fc.toFixed(2)} ${stars}`.trim();
    });
    const hoverText = ordered.map(
      (r) =>
        `<b>${r.cluster}</b><br>` +
        `${effectiveGroupA}: ${r.pct_a}% (${r.count_a.toLocaleString()} cells)<br>` +
        `${effectiveGroupB}: ${r.pct_b}% (${r.count_b.toLocaleString()} cells)<br>` +
        `Log₂ FC: ${r.log2_fc >= 0 ? "+" : ""}${r.log2_fc.toFixed(3)}<br>` +
        `Odds Ratio: ${r.odds_ratio ?? "—"}<br>` +
        `Fisher FDR: ${fmtP(r.fdr)}` +
        (r.rep_fdr !== null && r.rep_fdr !== undefined
          ? `<br>Replicate FDR (${diffData?.replicate_col}): ${fmtP(r.rep_fdr)}`
          : ""),
    );

    const maxAbs = Math.max(1, ...xVals.map((v) => Math.abs(v)));

    return {
      trace: {
        type: "bar",
        orientation: "h",
        x: xVals,
        y: yLabels,
        text: textLabels,
        textposition: "outside",
        hovertext: hoverText,
        hovertemplate: "%{hovertext}<extra></extra>",
        marker: {
          color: colors,
          line: {
            width: ordered.map((r) =>
              r.cluster === selectedCluster ? 2.5 : 0,
            ),
            color: "#0f172a",
          },
        },
      },
      xRange: [-(maxAbs * 1.32), maxAbs * 1.32],
      height: Math.max(320, Math.min(620, ordered.length * 30 + 110)),
    };
  }, [rows, effectiveGroupA, effectiveGroupB, selectedCluster, diffData]);

  const handleExportStatsCsv = useCallback(() => {
    if (!rows.length) return;
    const headers = [
      "cluster",
      `${effectiveGroupA}_count`,
      `${effectiveGroupA}_pct`,
      `${effectiveGroupB}_count`,
      `${effectiveGroupB}_pct`,
      "delta_pct",
      "log2_fc",
      "odds_ratio",
      "fisher_p",
      "fisher_fdr",
      ...(diffData?.can_run_mwu ? ["rep_mwu_p", "rep_mwu_fdr"] : []),
    ];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csvLines = [headers.map(esc).join(",")];
    for (const r of sortedRows) {
      const vals = [
        r.cluster,
        r.count_a,
        r.pct_a,
        r.count_b,
        r.pct_b,
        r.delta_pct,
        r.log2_fc,
        r.odds_ratio ?? "",
        r.p_value,
        r.fdr ?? "",
        ...(diffData?.can_run_mwu
          ? [r.rep_p_value ?? "", r.rep_fdr ?? ""]
          : []),
      ];
      csvLines.push(vals.map(esc).join(","));
    }
    const blob = new Blob([csvLines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `diff_abundance_${effectiveGroupB}_vs_${effectiveGroupA}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [rows, sortedRows, effectiveGroupA, effectiveGroupB, diffData]);

  if (xLabels.length < 2) {
    return (
      <div className="bg-panel border border-borderLight shadow-sm rounded p-4 text-xs text-textMuted">
        Select an X-Axis Group with at least 2 categories to run Differential
        Abundance testing.
      </div>
    );
  }

  return (
    <div className="bg-panel border border-borderLight shadow-sm rounded p-4 flex flex-col gap-4">
      {/* Header & 2-Group Comparison Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borderLight pb-3">
        <div>
          <h3 className="font-bold text-sm text-textMain flex items-center">
            <span>Differential Abundance &amp; Enrichment</span>
            <InfoTooltip {...COMPOSITION_TOOLTIPS.diff_abundance} />
          </h3>
          <p className="text-[11px] text-textMuted mt-0.5">
            Positive Log₂ FC = enriched in{" "}
            <b className="text-danger">{effectiveGroupB}</b> vs. reference{" "}
            <b className="text-primary">{effectiveGroupA}</b>. Click any bar or
            row to highlight on the Spatial Map.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-textMuted">
            Ref (A):
            <select
              value={effectiveGroupA}
              onChange={(e) => setGroupA(e.target.value)}
              className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
            >
              {xLabels.map((lbl) => (
                <option key={lbl} value={lbl}>
                  {lbl}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleSwap}
            className="px-2 h-8 rounded border border-borderMain bg-app text-textMain hover:bg-hover font-bold"
            title="Swap Reference (A) and Target (B)"
          >
            ⇄
          </button>

          <label className="flex items-center gap-1.5 font-semibold text-textMuted">
            Target (B):
            <select
              value={effectiveGroupB}
              onChange={(e) => setGroupB(e.target.value)}
              className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
            >
              {xLabels
                .filter((lbl) => lbl !== effectiveGroupA)
                .map((lbl) => (
                  <option key={lbl} value={lbl}>
                    {lbl}
                  </option>
                ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 font-semibold text-textMuted ml-1">
            Replicates:
            <select
              value={effectiveRepCol || "None"}
              onChange={(e) => setRepCol(e.target.value)}
              className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
            >
              <option value="None">None (Pooled Fisher)</option>
              {availableCols
                .filter((c) => c !== groupCol)
                .map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
            </select>
            <InfoTooltip {...COMPOSITION_TOOLTIPS.rep_test} />
          </label>

          <button
            type="button"
            onClick={handleExportStatsCsv}
            disabled={!rows.length}
            className="px-3 h-8 rounded font-semibold bg-primary text-textInverse hover:bg-primary-dark disabled:opacity-50 transition-colors"
          >
            Export Stats CSV
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-10 text-center text-xs text-textMuted">
          Computing differential abundance statistics...
        </div>
      ) : !chartModel ? (
        <div className="py-8 text-center text-xs text-textMuted">
          No overlapping clusters found for this comparison.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Diverging Log2 FC Bar Chart (5/12) */}
          <div className="xl:col-span-5 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-textMain flex items-center">
                Log₂ Fold-Change ({effectiveGroupB} / {effectiveGroupA})
                <InfoTooltip {...COMPOSITION_TOOLTIPS.log2_fc} />
              </span>
              <span className="text-[11px] text-textMuted">
                nA={diffData?.n_a?.toLocaleString()} · nB=
                {diffData?.n_b?.toLocaleString()}
              </span>
            </div>
            <div style={{ height: chartModel.height }} className="w-full">
              <Plot
                data={[chartModel.trace]}
                layout={{
                  autosize: true,
                  margin: { l: 115, r: 45, t: 10, b: 42 },
                  xaxis: {
                    title: { text: "Log₂ Fold-Change", font: { size: 11 } },
                    range: chartModel.xRange,
                    zeroline: true,
                    zerolinecolor: "#334155",
                    zerolinewidth: 1.5,
                    gridcolor: "#e2e8f0",
                  },
                  yaxis: { automargin: true, tickfont: { size: 10 } },
                  paper_bgcolor: themeColors.paper,
                  plot_bgcolor: themeColors.paper,
                  font: { color: themeColors.label, size: 10 },
                }}
                config={{ displayModeBar: false, responsive: true }}
                onClick={(ev) => {
                  const cl = ev?.points?.[0]?.y;
                  if (cl && onSelectCluster) onSelectCluster(cl);
                }}
                useResizeHandler={true}
                style={{ width: "100%", height: "100%" }}
              />
            </div>
          </div>

          {/* Sortable Differential Abundance Table (7/12) */}
          <div className="xl:col-span-7 flex flex-col gap-2">
            {diffData?.replicate_col && !diffData?.can_run_mwu && (
              <div className="text-[11px] bg-app border border-borderLight rounded px-2.5 py-1.5 text-textMuted">
                Replicate Mann-Whitney skipped for{" "}
                <b>{diffData.replicate_col}</b> (found {diffData.n_rep_a} in{" "}
                {effectiveGroupA}, {diffData.n_rep_b} in {effectiveGroupB};
                needs ≥3 per group — try <b>fov</b>).
              </div>
            )}
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto border border-borderLight rounded">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="sticky top-0 bg-app text-textMuted uppercase tracking-wider border-b border-borderLight z-10">
                  <tr>
                    <th
                      onClick={() => handleSort("cluster")}
                      className="py-2 px-2.5 cursor-pointer select-none hover:text-textMain"
                    >
                      Cluster
                    </th>
                    <th className="py-2 px-2 text-right whitespace-nowrap">
                      {effectiveGroupA} (%)
                    </th>
                    <th className="py-2 px-2 text-right whitespace-nowrap">
                      {effectiveGroupB} (%)
                    </th>
                    <th
                      onClick={() => handleSort("log2_fc")}
                      className="py-2 px-2 text-right cursor-pointer select-none hover:text-textMain whitespace-nowrap"
                    >
                      Log₂ FC
                      <InfoTooltip {...COMPOSITION_TOOLTIPS.log2_fc} />
                    </th>
                    <th
                      onClick={() => handleSort("odds_ratio")}
                      className="py-2 px-2 text-right cursor-pointer select-none hover:text-textMain whitespace-nowrap"
                    >
                      OR
                      <InfoTooltip {...COMPOSITION_TOOLTIPS.odds_ratio} />
                    </th>
                    <th
                      onClick={() => handleSort("fdr")}
                      className="py-2 px-2 text-right cursor-pointer select-none hover:text-textMain whitespace-nowrap"
                    >
                      FDR
                      <InfoTooltip {...COMPOSITION_TOOLTIPS.fdr} />
                    </th>
                    {diffData?.can_run_mwu && (
                      <th className="py-2 px-2 text-right whitespace-nowrap">
                        Rep FDR
                        <InfoTooltip {...COMPOSITION_TOOLTIPS.rep_test} />
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderLight">
                  {sortedRows.map((r) => {
                    const isSelected = r.cluster === selectedCluster;
                    const fcColor =
                      (r.fdr ?? 1) < 0.05
                        ? r.log2_fc >= 0
                          ? "text-danger font-bold"
                          : "text-primary font-bold"
                        : "text-textMuted";
                    return (
                      <tr
                        key={r.cluster}
                        onClick={() =>
                          onSelectCluster && onSelectCluster(r.cluster)
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-amber-50 ring-1 ring-inset ring-amber-400"
                            : "hover:bg-hover"
                        }`}
                      >
                        <td className="py-1.5 px-2.5 font-semibold text-textMain whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor:
                                  colorMap?.[r.cluster] || "#64748b",
                              }}
                            />
                            {r.cluster}
                          </span>
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-textMuted">
                          {r.pct_a.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-textMain">
                          {r.pct_b.toFixed(1)}%
                        </td>
                        <td
                          className={`py-1.5 px-2 text-right font-mono ${fcColor}`}
                        >
                          {r.log2_fc >= 0 ? "+" : ""}
                          {r.log2_fc.toFixed(2)} {sigStars(r.fdr)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-textMuted">
                          {r.odds_ratio !== null && r.odds_ratio !== undefined
                            ? r.odds_ratio.toFixed(2)
                            : "—"}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono text-textMuted">
                          {fmtP(r.fdr)}
                        </td>
                        {diffData?.can_run_mwu && (
                          <td className="py-1.5 px-2 text-right font-mono text-textMain">
                            {fmtP(r.rep_fdr)} {sigStars(r.rep_fdr)}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
