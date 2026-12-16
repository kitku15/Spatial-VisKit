"use client";

import { useMemo, useState } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";

import { themeColors } from "../../config/config";
import InfoTooltip from "../ui/InfoTooltip";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

const COLOR_A = "#2563eb";
const COLOR_B = "#dc2626";

function fmtPval(p) {
  if (p == null || !Number.isFinite(p)) return "—";
  if (p < 1e-4) return p.toExponential(2);
  return p.toFixed(4);
}

function fmtNum(v, digits = 3) {
  if (v == null || !Number.isFinite(v)) return "—";
  return Number(v).toLocaleString(undefined, {
    maximumFractionDigits: digits,
  });
}

export default function ExploratoryDEPanel({
  nameA,
  nameB,
  deData,
  deLoading,
  deError,
  geneScope,
  setGeneScope,
  minPct,
  setMinPct,
  onRunDe,
  restrictCluster,
}) {
  const [plotMode, setPlotMode] = useState("volcano"); // "volcano" | "ma"
  const [lfcThresh, setLfcThresh] = useState(0.5);
  const [padjThresh, setPadjThresh] = useState(0.05);
  const [search, setSearch] = useState("");
  const [showGuide, setShowGuide] = useState(true);

  const rows = useMemo(() => deData?.rows || [], [deData]);

  const classified = useMemo(() => {
    const upA = [];
    const upB = [];
    const ns = [];
    for (const r of rows) {
      const lfc = r.log2fc ?? 0;
      const padj = r.padj ?? 1;
      const negLogP = -Math.log10(Math.max(padj, 1e-300));
      const item = { ...r, negLogP };
      if (padj <= padjThresh && lfc >= lfcThresh) upA.push(item);
      else if (padj <= padjThresh && lfc <= -lfcThresh) upB.push(item);
      else ns.push(item);
    }
    return { upA, upB, ns };
  }, [rows, lfcThresh, padjThresh]);

  const topAnnotations = useMemo(() => {
    const pickA = [...classified.upA]
      .sort((a, b) => Math.abs(b.log2fc) - Math.abs(a.log2fc))
      .slice(0, 7);
    const pickB = [...classified.upB]
      .sort((a, b) => Math.abs(b.log2fc) - Math.abs(a.log2fc))
      .slice(0, 7);
    return [...pickA, ...pickB];
  }, [classified]);

  const filteredTableRows = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) => String(r.gene).toLowerCase().includes(q));
  }, [rows, search]);

  const handleDownloadCsv = () => {
    if (!rows.length) return;
    const header =
      "gene,log2fc,mean_log_a,mean_log_b,mean_linear_expr,pct_expr_a,pct_expr_b,cohens_d,t_stat,pval,padj_bh\n";
    const body = rows
      .map((r) =>
        [
          JSON.stringify(r.gene),
          r.log2fc ?? "",
          r.mean_a ?? "",
          r.mean_b ?? "",
          r.mean_expr ?? "",
          r.pct_a ?? "",
          r.pct_b ?? "",
          r.effect_size ?? "",
          r.t_stat ?? "",
          r.pval ?? "",
          r.padj ?? "",
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `exploratory_de_${nameA.replace(/[^a-zA-Z0-9_-]/g, "_")}_vs_${nameB.replace(/[^a-zA-Z0-9_-]/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Control & Run Strip */}
      <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold text-textMain">
                Exploratory Differential Expression (On-Demand)
              </h3>
              <InfoTooltip
                title="Exploratory Spatial DE"
                what="Streams gene columns from /X to compute linear-scale Log2FC, % expressed, Cohen's d, and replicate-aware Welch's t-test (BH FDR) between Cohort A and Cohort B."
                lookFor="Designed for rapid hypothesis generation on arbitrary lassos or tissue cohorts. For formal multi-replicate condition modeling, use the pipeline's Conditions DE Analysis (PyDESeq2) tab."
              />
            </div>
            <p className="text-[11px] text-textMuted">
              Best for <strong>Lasso ROIs</strong>,{" "}
              <strong>Cluster A vs. Cluster B</strong>, and{" "}
              <strong>ad-hoc niches</strong>. For planned study conditions, use{" "}
              <strong>Conditions DE Analysis (PyDESeq2)</strong>; for 1-vs-Rest
              cluster markers, use <strong>Cell Type DE Analysis</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-textMain flex items-center gap-1.5">
              Gene Scope:
              <select
                value={geneScope}
                onChange={(e) => setGeneScope(e.target.value)}
                className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain"
              >
                <option value="auto">Auto (All local / HVGs remote)</option>
                <option value="all">All Genes</option>
                <option value="hvg">Highly Variable Genes (Fast)</option>
              </select>
            </label>

            <label className="text-xs font-semibold text-textMain flex items-center gap-1.5">
              Min % Expr:
              <select
                value={String(minPct)}
                onChange={(e) => setMinPct(Number(e.target.value))}
                className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain"
              >
                <option value="0">0% (all non-zero)</option>
                <option value="1">1%</option>
                <option value="5">5% (Recommended)</option>
                <option value="10">10%</option>
              </select>
            </label>

            <button
              type="button"
              onClick={onRunDe}
              disabled={deLoading}
              className="px-4 h-8 text-xs font-bold rounded bg-primary text-textInverse hover:bg-primary-dark disabled:opacity-40 cursor-pointer shadow-sm"
            >
              {deLoading ? "Scanning /X..." : "Run Exploratory DE"}
            </button>
          </div>
        </div>

        {/* Built-in Scientific Interpretation Guide */}
        <div className="border border-borderLight rounded-lg bg-app/70 px-3.5 py-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-textMain">
              Scientific Interpretation Guide (Please Read Before Drawing
              Conclusions)
            </span>
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="text-primary font-semibold hover:underline cursor-pointer"
            >
              {showGuide ? "Hide" : "Show"}
            </button>
          </div>
          {showGuide && (
            <ul className="mt-2 space-y-1 text-textMuted list-disc pl-4 leading-relaxed">
              <li>
                <strong className="text-textMain">
                  Segmentation bleed-through (CosMx / Xenium):
                </strong>{" "}
                Cells bordering another lineage (e.g., T cells touching
                epithelium) often absorb neighboring transcripts (such as{" "}
                <code>EPCAM</code>, <code>MUC2</code>, <code>KRT8</code>). Check{" "}
                <strong>% Expr A / B</strong> and verify spatial expression
                before concluding lineage reprogramming.
              </li>
              <li>
                <strong className="text-textMain">
                  Avoid circular inference on hand-drawn lassos:
                </strong>{" "}
                If you lassoed a patch <em>because</em> a gene or cluster looked
                high there, its p-value is post-selection (descriptive ranking
                only, not confirmatory proof).
              </li>
              <li>
                <strong className="text-textMain">
                  Composition vs. cell-intrinsic shifts:
                </strong>{" "}
                {restrictCluster ? (
                  <>
                    Currently restricted to <strong>{restrictCluster}</strong>{" "}
                    (good for isolating cell-intrinsic changes).
                  </>
                ) : (
                  <>
                    Currently comparing <strong>All Cell Types</strong> — select
                    1 cell type in{" "}
                    <em>&ldquo;Restrict Both to Cell Type&rdquo;</em> above to
                    separate transcriptional changes from cell-abundance shifts.
                  </>
                )}
              </li>
            </ul>
          )}
        </div>
      </div>

      {deLoading && (
        <div className="bg-panel border border-borderLight rounded-lg p-8 text-center text-xs text-textMuted">
          Streaming gene columns from Zarr <code>/X</code> and running
          replicate-aware Welch&apos;s t-test (typically 2–15s depending on
          dataset size)...
        </div>
      )}

      {deError && (
        <div className="bg-danger/10 border border-danger text-danger text-xs rounded-lg p-3">
          {deError}
        </div>
      )}

      {deData && !deData.available && (
        <div className="bg-panel border border-borderLight rounded-lg p-6 text-center text-xs text-textMuted">
          {deData.reason}
        </div>
      )}

      {deData?.available && (
        <>
          {/* Dynamic Scientific Guardrail Warnings */}
          {deData.warnings?.composition && (
            <div className="bg-warning-light border border-warning text-warning-dark text-xs rounded-lg px-3.5 py-2">
              <strong>Composition Notice:</strong> {deData.warnings.composition}
            </div>
          )}
          {deData.warnings?.capture_depth && (
            <div className="bg-warning-light border border-warning text-warning-dark text-xs rounded-lg px-3.5 py-2">
              <strong>Capture-Depth / Batch Notice:</strong>{" "}
              {deData.warnings.capture_depth}
            </div>
          )}
          {deData.level_note && (
            <div className="bg-warning-light border border-warning text-warning-dark text-xs rounded-lg px-3.5 py-2">
              {deData.level_note}
            </div>
          )}

          {/* Plot Card (Volcano / MA) */}
          <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex rounded border border-borderMain overflow-hidden text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setPlotMode("volcano")}
                    className={`px-3 py-1 cursor-pointer ${
                      plotMode === "volcano"
                        ? "bg-primary text-textInverse"
                        : "bg-app text-textMuted hover:text-textMain"
                    }`}
                  >
                    Volcano Plot
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlotMode("ma")}
                    className={`px-3 py-1 border-l border-borderMain cursor-pointer ${
                      plotMode === "ma"
                        ? "bg-primary text-textInverse"
                        : "bg-app text-textMuted hover:text-textMain"
                    }`}
                  >
                    MA Plot
                  </button>
                </div>

                <label className="text-xs font-semibold text-textMain flex items-center gap-2">
                  Min |Log2FC|:{" "}
                  <span className="font-mono w-8">{lfcThresh.toFixed(2)}</span>
                  <input
                    type="range"
                    min="0.1"
                    max="2.0"
                    step="0.05"
                    value={lfcThresh}
                    onChange={(e) => setLfcThresh(Number(e.target.value))}
                    className="w-24 accent-primary"
                  />
                </label>

                <label className="text-xs font-semibold text-textMain flex items-center gap-1.5">
                  Max Adj. P:
                  <select
                    value={String(padjThresh)}
                    onChange={(e) => setPadjThresh(Number(e.target.value))}
                    className="border border-borderMain rounded px-2 h-7 text-xs bg-panel text-textMain"
                  >
                    <option value="0.1">0.10 (Exploratory)</option>
                    <option value="0.05">0.05</option>
                    <option value="0.01">0.01</option>
                    <option value="0.001">0.001</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="px-2 py-0.5 rounded bg-app border border-borderMain text-[11px] font-semibold text-textMain">
                  {deData.effective_test_level === "sample"
                    ? `Sample-level limma-trend eBayes (n=${deData.n_samples_a} vs ${deData.n_samples_b})`
                    : `Cell-level Welch t-test (n=${deData.n_a.toLocaleString()} vs ${deData.n_b.toLocaleString()})`}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#2563eb]/15 text-[#2563eb]">
                  Up in A: {classified.upA.length}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#dc2626]/15 text-[#dc2626]">
                  Up in B: {classified.upB.length}
                </span>
                <span className="text-[11px] font-normal text-textMuted">
                  ({deData.tested_genes.toLocaleString()} /{" "}
                  {deData.total_genes.toLocaleString()} genes tested)
                </span>
              </div>
            </div>

            {deData.effective_test_level === "sample" &&
              classified.upA.length === 0 &&
              classified.upB.length === 0 &&
              rows.length > 0 && (
                <div className="text-[11px] bg-app border border-borderLight rounded px-3 py-1.5 text-textMuted">
                  <strong>Note on small replicate counts:</strong> With n=
                  {deData.n_samples_a} vs {deData.n_samples_b} samples, BH FDR
                  across {deData.tested_genes.toLocaleString()} genes can be
                  conservative at {padjThresh}. Try{" "}
                  <strong>Max Adj. P = 0.10 (Exploratory)</strong> or inspect
                  top candidates by <strong>|Cohen&apos;s d|</strong> and{" "}
                  <strong>nominal p-val</strong> in the table below.
                </div>
              )}

            <Plot
              data={
                plotMode === "volcano"
                  ? [
                      {
                        type: "scattergl",
                        mode: "markers",
                        name: "Not Sig",
                        x: classified.ns.map((r) => r.log2fc),
                        y: classified.ns.map((r) => r.negLogP),
                        text: classified.ns.map(
                          (r) =>
                            `<b>${r.gene}</b><br>Log2FC: ${r.log2fc}<br>% Expr A/B: ${r.pct_a}% / ${r.pct_b}%<br>Cohen's d: ${r.effect_size}<br>p-val: ${fmtPval(r.pval)} • Adj. P: ${fmtPval(r.padj)}`,
                        ),
                        hoverinfo: "text",
                        marker: { color: "#cbd5e1", size: 5, opacity: 0.55 },
                      },
                      {
                        type: "scattergl",
                        mode: "markers",
                        name: `Up in ${nameB}`,
                        x: classified.upB.map((r) => r.log2fc),
                        y: classified.upB.map((r) => r.negLogP),
                        text: classified.upB.map(
                          (r) =>
                            `<b>${r.gene}</b><br>Log2FC: ${r.log2fc}<br>% Expr A/B: ${r.pct_a}% / ${r.pct_b}%<br>Cohen's d: ${r.effect_size}<br>p-val: ${fmtPval(r.pval)} • Adj. P: ${fmtPval(r.padj)}`,
                        ),
                        hoverinfo: "text",
                        marker: { color: COLOR_B, size: 6, opacity: 0.85 },
                      },
                      {
                        type: "scattergl",
                        mode: "markers",
                        name: `Up in ${nameA}`,
                        x: classified.upA.map((r) => r.log2fc),
                        y: classified.upA.map((r) => r.negLogP),
                        text: classified.upA.map(
                          (r) =>
                            `<b>${r.gene}</b><br>Log2FC: ${r.log2fc}<br>% Expr A/B: ${r.pct_a}% / ${r.pct_b}%<br>Cohen's d: ${r.effect_size}<br>p-val: ${fmtPval(r.pval)} • Adj. P: ${fmtPval(r.padj)}`,
                        ),
                        hoverinfo: "text",
                        marker: { color: COLOR_A, size: 6, opacity: 0.85 },
                      },
                    ]
                  : [
                      {
                        type: "scattergl",
                        mode: "markers",
                        name: "Not Sig",
                        x: classified.ns.map((r) =>
                          Math.log10((r.mean_expr ?? 0) + 1e-4),
                        ),
                        y: classified.ns.map((r) => r.log2fc),
                        text: classified.ns.map(
                          (r) =>
                            `<b>${r.gene}</b><br>Mean Expr: ${r.mean_expr}<br>Log2FC: ${r.log2fc}<br>% Expr A/B: ${r.pct_a}% / ${r.pct_b}%<br>Adj. P: ${fmtPval(r.padj)}`,
                        ),
                        hoverinfo: "text",
                        marker: { color: "#cbd5e1", size: 5, opacity: 0.55 },
                      },
                      {
                        type: "scattergl",
                        mode: "markers",
                        name: `Up in ${nameB}`,
                        x: classified.upB.map((r) =>
                          Math.log10((r.mean_expr ?? 0) + 1e-4),
                        ),
                        y: classified.upB.map((r) => r.log2fc),
                        text: classified.upB.map(
                          (r) =>
                            `<b>${r.gene}</b><br>Mean Expr: ${r.mean_expr}<br>Log2FC: ${r.log2fc}<br>% Expr A/B: ${r.pct_a}% / ${r.pct_b}%<br>Adj. P: ${fmtPval(r.padj)}`,
                        ),
                        hoverinfo: "text",
                        marker: { color: COLOR_B, size: 6, opacity: 0.85 },
                      },
                      {
                        type: "scattergl",
                        mode: "markers",
                        name: `Up in ${nameA}`,
                        x: classified.upA.map((r) =>
                          Math.log10((r.mean_expr ?? 0) + 1e-4),
                        ),
                        y: classified.upA.map((r) => r.log2fc),
                        text: classified.upA.map(
                          (r) =>
                            `<b>${r.gene}</b><br>Mean Expr: ${r.mean_expr}<br>Log2FC: ${r.log2fc}<br>% Expr A/B: ${r.pct_a}% / ${r.pct_b}%<br>Adj. P: ${fmtPval(r.padj)}`,
                        ),
                        hoverinfo: "text",
                        marker: { color: COLOR_A, size: 6, opacity: 0.85 },
                      },
                    ]
              }
              layout={{
                height: 410,
                margin: { l: 55, r: 20, t: 24, b: 48 },
                paper_bgcolor: "transparent",
                plot_bgcolor: "transparent",
                xaxis: {
                  title:
                    plotMode === "volcano"
                      ? `Log2 Fold Change (← Higher in ${nameB} | Higher in ${nameA} →)`
                      : "log10(Mean Linear Expression + 1e-4)",
                  zeroline: plotMode === "volcano",
                },
                yaxis: {
                  title:
                    plotMode === "volcano"
                      ? "-log10(Adjusted P-value)"
                      : "Log2 Fold Change (A / B)",
                  zeroline: plotMode === "ma",
                },
                annotations: topAnnotations.map((r) => ({
                  x:
                    plotMode === "volcano"
                      ? r.log2fc
                      : Math.log10((r.mean_expr ?? 0) + 1e-4),
                  y: plotMode === "volcano" ? r.negLogP : r.log2fc,
                  text: r.gene,
                  showarrow: true,
                  arrowhead: 0,
                  ax: 0,
                  ay: -18,
                  font: { size: 10, color: themeColors.label },
                })),
                legend: {
                  orientation: "h",
                  y: 1.09,
                  x: 0.5,
                  xanchor: "center",
                },
                font: { size: 11, color: themeColors.label },
              }}
              config={{ responsive: true, displayModeBar: true }}
              style={{ width: "100%" }}
            />
          </div>

          {/* Searchable DE Genes Table + CSV Download */}
          <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-textMain">
                Exploratory DE Genes (
                {filteredTableRows.length.toLocaleString()})
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search gene (e.g. SPP1, IL1B)..."
                  className="text-xs border border-borderMain rounded px-2.5 h-8 w-56 bg-panel text-textMain outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="px-3 h-8 text-xs font-semibold rounded border border-borderMain bg-app text-textMain hover:border-primary hover:text-primary cursor-pointer"
                >
                  Download CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-borderMain text-textMuted uppercase text-[11px]">
                    <th className="py-2 pr-3">Gene</th>
                    <th className="py-2 px-2 text-right">Log2FC</th>
                    <th className="py-2 px-2 text-right">Mean A (log)</th>
                    <th className="py-2 px-2 text-right">Mean B (log)</th>
                    <th className="py-2 px-2 text-right">% Expr A</th>
                    <th className="py-2 px-2 text-right">% Expr B</th>
                    <th className="py-2 px-2 text-right">Cohen&apos;s d</th>
                    <th className="py-2 px-2 text-right">t-stat</th>
                    <th className="py-2 px-2 text-right">p-val</th>
                    <th className="py-2 pl-2 text-right">Adj. P (FDR)</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTableRows.slice(0, 150).map((r) => (
                    <tr
                      key={r.gene}
                      className="border-b border-borderLight/70 hover:bg-app/60"
                    >
                      <td className="py-1.5 pr-3 font-bold text-textMain">
                        {r.gene}
                      </td>
                      <td
                        className={`py-1.5 px-2 text-right font-mono font-bold ${
                          (r.log2fc ?? 0) >= 0
                            ? "text-[#2563eb]"
                            : "text-[#dc2626]"
                        }`}
                      >
                        {(r.log2fc ?? 0) > 0 ? "+" : ""}
                        {fmtNum(r.log2fc, 3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">
                        {fmtNum(r.mean_a, 3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">
                        {fmtNum(r.mean_b, 3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">
                        {r.pct_a}%
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">
                        {r.pct_b}%
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold">
                        {fmtNum(r.effect_size, 3)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-textMuted">
                        {fmtNum(r.t_stat, 2)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-textMuted">
                        {fmtPval(r.pval)}
                      </td>
                      <td className="py-1.5 pl-2 text-right font-mono">
                        {fmtPval(r.padj)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="text-[11px] text-textMuted border-t border-borderLight pt-2">
              <strong>DE Methods:</strong> {deData.methods_text}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
