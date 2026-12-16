"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import { themeColors } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import { tabInfo } from "../constants/infoHelper";
import { DE_TOOLTIPS } from "../constants/analysisTooltips";
import { buildMultiplexHref } from "../utils/deepLinks";
import { useDataset } from "../providers/viewerContext";
import {
  useAuxJsonQuery,
  useAuxCsvQuery,
  useObsQuery,
  useGenesQuery,
  useGeneExpressionsQueries,
} from "../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

function SearchableSelect({ options, value, onChange, placeholder }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const query = search.toLowerCase();
    return options.filter((opt) => opt.original.toLowerCase().includes(query));
  }, [options, search]);

  return (
    <div ref={wrapperRef} className="relative flex-1 max-w-[210px]">
      <div
        className="border border-borderMain bg-panel px-2 h-8 rounded flex items-center justify-between cursor-text"
        onClick={() => setIsOpen(true)}
      >
        <input
          type="text"
          className="outline-none w-full text-xs px-1 bg-transparent text-textMain"
          placeholder={value ? value.original : placeholder}
          value={isOpen ? search : value ? value.original : ""}
          onChange={(e) => {
            setSearch(e.target.value);
            setIsOpen(true);
          }}
        />
        <button
          type="button"
          className="text-textMuted px-1 text-xs cursor-pointer hover:text-textMain"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }}
        >
          ▼
        </button>
      </div>
      {isOpen && (
        <div className="absolute z-20 w-full mt-1 bg-panel border border-borderMain rounded shadow-lg max-h-48 overflow-y-auto">
          {filteredOptions.length > 0 ? (
            filteredOptions.slice(0, 200).map((opt) => (
              <div
                key={opt.safe}
                className="p-2 text-xs text-textMain hover:bg-primary-light cursor-pointer"
                onClick={() => {
                  onChange(opt);
                  setSearch("");
                  setIsOpen(false);
                }}
              >
                {opt.original}
              </div>
            ))
          ) : (
            <div className="p-2 text-xs text-textMuted italic">
              No genes found
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function pickDefaultGene(
  availableGenes,
  selectedCluster,
  topGenesTable,
  volcanoData,
) {
  if (!availableGenes.length) return null;
  const byName = new Map(availableGenes.map((g) => [g.original, g]));

  if (selectedCluster && topGenesTable.length > 0) {
    const clusterRow = topGenesTable.find(
      (r) => r["Cluster Name"] === selectedCluster,
    );
    if (clusterRow && clusterRow["Top Genes"]) {
      const topArr = clusterRow["Top Genes"]
        .replace(/[[\]']/g, "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const name of topArr) {
        if (byName.has(name)) return byName.get(name);
      }
    }
  }
  if (volcanoData?.names?.length) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < volcanoData.names.length; i++) {
      const fc = volcanoData.logfc[i] || 0;
      const p = Math.max(volcanoData.pvals[i] || 1, 1e-300);
      const score = fc > 0 ? fc * -Math.log10(p) : -Infinity;
      if (score > bestScore && byName.has(volcanoData.names[i])) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (byName.has(volcanoData.names[bestIdx])) {
      return byName.get(volcanoData.names[bestIdx]);
    }
  }
  return availableGenes[0] || null;
}

export default function DEAnalysis({ customColors = {} }) {
  const { dataUrl, configB64 } = useDataset();

  const [selectedAnnotation, setSelectedAnnotation] = useState("");
  const [selectedCluster, setSelectedCluster] = useState("");
  const [customGene1, setCustomGene1] = useState(null);

  // Interactive thresholds & UI state
  const [fcThreshold, setFcThreshold] = useState(1.0);
  const [padjThreshold, setPadjThreshold] = useState(0.05);
  const [hideZeros, setHideZeros] = useState(false);
  const [bottomTab, setBottomTab] = useState("table"); // "table" | "markers"
  const [tableSearch, setTableSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState("ALL"); // "ALL" | "UP" | "DOWN"
  const [sortConfig, setSortConfig] = useState({ key: "pvals", dir: "asc" });

  // Cached queries
  const { data: deMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/de_analysis/de_metadata.json",
  );
  const { data: clusterLabels = null } = useObsQuery(dataUrl, configB64);
  const { data: genesData } = useGenesQuery(dataUrl);
  const availableGenes = useMemo(() => genesData || [], [genesData]);

  const annotations = useMemo(
    () => (deMeta ? Object.keys(deMeta) : []),
    [deMeta],
  );

  useEffect(() => {
    if (annotations.length > 0 && !selectedAnnotation) {
      setSelectedAnnotation(annotations[0]);
    }
  }, [annotations, selectedAnnotation]);

  const { data: topGenesCsv } = useAuxCsvQuery(
    dataUrl,
    selectedAnnotation
      ? `aux_data/de_analysis/top_DEgenes_${selectedAnnotation}.csv`
      : "",
    { enabled: Boolean(selectedAnnotation) },
  );
  const topGenesTable = useMemo(() => topGenesCsv || [], [topGenesCsv]);

  useEffect(() => {
    if (topGenesTable.length > 0) {
      const names = topGenesTable.map((r) => r["Cluster Name"]);
      if (!selectedCluster || !names.includes(selectedCluster)) {
        setSelectedCluster(names[0]);
        setCustomGene1(null);
      }
    }
  }, [topGenesTable, selectedCluster]);

  const safeCluster = useMemo(
    () =>
      selectedCluster
        ? selectedCluster.replace(/[^\w\s-]/g, "").replace(/\s+/g, "_")
        : "",
    [selectedCluster],
  );

  const { data: volcanoData = null, isLoading: loadingVolcano } =
    useAuxJsonQuery(
      dataUrl,
      selectedAnnotation && safeCluster
        ? `aux_data/de_analysis/${selectedAnnotation}_cluster_${safeCluster}.json`
        : "",
      { enabled: Boolean(selectedAnnotation && safeCluster), retry: false },
    );

  // Choose default gene: top marker from CSV or top upregulated gene in volcanoData
  const topGene = useMemo(
    () =>
      pickDefaultGene(
        availableGenes,
        selectedCluster,
        topGenesTable,
        volcanoData,
      ),
    [availableGenes, selectedCluster, topGenesTable, volcanoData],
  );

  const gene1 = customGene1 || topGene;

  // Cached expression fetch via TanStack Query
  const exprQueries = useGeneExpressionsQueries(
    dataUrl,
    gene1 ? [gene1.safe] : [],
  );
  const expr1 = gene1 ? exprQueries[0]?.data?.[gene1.safe] || null : null;

  const selectGeneByName = (geneName) => {
    const clean = String(geneName || "").trim();
    const found = availableGenes.find(
      (g) => g.original.toLowerCase() === clean.toLowerCase(),
    );
    if (found) setCustomGene1(found);
  };

  // Parse all DEG rows once with dynamic significance classification
  const degRows = useMemo(() => {
    if (!volcanoData?.names) return [];
    const rows = [];
    for (let i = 0; i < volcanoData.names.length; i++) {
      const name = volcanoData.names[i];
      const logfc = Number(volcanoData.logfc[i]);
      const pval = Math.max(Number(volcanoData.pvals[i]), 1e-300);
      let status = "NS";
      if (pval <= padjThreshold && logfc >= fcThreshold) status = "UP";
      else if (pval <= padjThreshold && logfc <= -fcThreshold) status = "DOWN";
      rows.push({
        name,
        logfc,
        pval,
        negLog10P: -Math.log10(pval),
        status,
      });
    }
    return rows;
  }, [volcanoData, fcThreshold, padjThreshold]);

  const degCounts = useMemo(() => {
    let up = 0;
    let down = 0;
    for (const r of degRows) {
      if (r.status === "UP") up++;
      else if (r.status === "DOWN") down++;
    }
    return { up, down, ns: degRows.length - up - down };
  }, [degRows]);

  const filteredSortedTable = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const filtered = degRows.filter((r) => {
      if (directionFilter !== "ALL" && r.status !== directionFilter) {
        return false;
      }
      if (q && !r.name.toLowerCase().includes(q)) return false;
      return true;
    });
    const mult = sortConfig.dir === "asc" ? 1 : -1;
    filtered.sort((a, b) => {
      if (sortConfig.key === "name") return a.name.localeCompare(b.name) * mult;
      if (sortConfig.key === "logfc") return (a.logfc - b.logfc) * mult;
      return (a.pval - b.pval) * mult;
    });
    return filtered;
  }, [degRows, tableSearch, directionFilter, sortConfig]);

  const toggleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "logfc" ? "desc" : "asc" },
    );
  };

  const downloadCsv = (filteredOnly = false) => {
    const rows = filteredOnly ? filteredSortedTable : degRows;
    if (!rows.length) return;
    let csv = "Gene,Log2FC,Adj_PVal,Direction\n";
    for (const r of rows) {
      csv += `${r.name},${r.logfc},${r.pval},${r.status}\n`;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Cluster_DE_${selectedAnnotation}_${safeCluster}${filteredOnly ? "_filtered" : ""}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const clusterColorMap = useMemo(() => {
    if (
      !clusterLabels ||
      !selectedAnnotation ||
      !clusterLabels[selectedAnnotation]
    ) {
      return {};
    }
    const uniqueClusters = Array.from(
      new Set(clusterLabels[selectedAnnotation]),
    ).sort();
    const map = {};
    uniqueClusters.forEach(
      (c, i) =>
        (map[c] = resolveCategoryColor(selectedAnnotation, c, customColors, i)),
    );
    return map;
  }, [clusterLabels, selectedAnnotation, customColors]);

  // Volcano traces + top gene annotations
  const { volcanoTraces, volcanoAnnotations } = useMemo(() => {
    if (!degRows.length) return { volcanoTraces: null, volcanoAnnotations: [] };

    const colors = degRows.map((r) =>
      r.status === "UP"
        ? themeColors.danger
        : r.status === "DOWN"
          ? themeColors.primary
          : themeColors.neutral,
    );
    const hover = degRows.map(
      (r) =>
        `<b>${r.name}</b><br>Log2FC: ${r.logfc.toFixed(3)}<br>Adj P: ${r.pval.toExponential(2)}<br><i>Click to view violin</i>`,
    );

    // Top 8 Up & Top 4 Down labels
    const topUp = degRows
      .filter((r) => r.status === "UP")
      .sort((a, b) => b.logfc * b.negLog10P - a.logfc * a.negLog10P)
      .slice(0, 8);
    const topDown = degRows
      .filter((r) => r.status === "DOWN")
      .sort(
        (a, b) =>
          Math.abs(b.logfc) * b.negLog10P - Math.abs(a.logfc) * a.negLog10P,
      )
      .slice(0, 4);

    const annotations = [...topUp, ...topDown].map((r) => ({
      x: r.logfc,
      y: r.negLog10P,
      text: r.name,
      showarrow: true,
      arrowhead: 0,
      ax: r.logfc >= 0 ? 18 : -18,
      ay: -16,
      font: { size: 10, color: themeColors.label },
      bgcolor: "rgba(255,255,255,0.75)",
    }));

    return {
      volcanoTraces: [
        {
          x: degRows.map((r) => r.logfc),
          y: degRows.map((r) => r.negLog10P),
          customdata: degRows.map((r) => r.name),
          text: hover,
          mode: "markers",
          type: "scattergl",
          hoverinfo: "text",
          marker: { color: colors, size: 6, opacity: 0.78 },
        },
      ],
      volcanoAnnotations: annotations,
    };
  }, [degRows]);

  const violinSummary = useMemo(() => {
    if (!clusterLabels || !expr1 || !selectedAnnotation || !gene1) return null;
    const labelsArray = clusterLabels[selectedAnnotation];
    if (!labelsArray) return null;

    const clusters = {};
    const exprCounts = {};
    const totalCounts = {};
    const exprArray = new Float32Array(labelsArray.length);
    expr1.i.forEach((idx, k) => (exprArray[idx] = expr1.v[k]));

    for (let i = 0; i < labelsArray.length; i++) {
      const cluster = labelsArray[i];
      const val = exprArray[i];
      totalCounts[cluster] = (totalCounts[cluster] || 0) + 1;
      if (val > 0) exprCounts[cluster] = (exprCounts[cluster] || 0) + 1;
      if (hideZeros && val === 0) continue;
      if (!clusters[cluster]) clusters[cluster] = [];
      clusters[cluster].push(val);
    }

    const sortedLabels = Object.keys(totalCounts).sort();
    const traces = sortedLabels.map((label) => {
      const pct = totalCounts[label]
        ? (((exprCounts[label] || 0) / totalCounts[label]) * 100).toFixed(1)
        : "0.0";
      return {
        y: clusters[label] || [],
        name: `${label} (${pct}%)`,
        type: "violin",
        points: false,
        line: { color: clusterColorMap[label] || themeColors.label },
        box: { visible: true },
        meanline: { visible: true },
        spanmode: "hard",
      };
    });

    const targetTot = totalCounts[selectedCluster] || 0;
    const targetPct = targetTot
      ? (((exprCounts[selectedCluster] || 0) / targetTot) * 100).toFixed(1)
      : null;

    return { traces, targetPct };
  }, [
    clusterLabels,
    expr1,
    selectedAnnotation,
    gene1,
    hideZeros,
    clusterColorMap,
    selectedCluster,
  ]);

  const negLog10Cutoff = -Math.log10(Math.max(padjThreshold, 1e-300));

  return (
    <div className="p-6 flex flex-col gap-4 h-full bg-app overflow-y-auto">
      {/* Top Toolbar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap gap-x-4 gap-y-3 items-end">
        <label className="text-sm font-semibold flex flex-col gap-1">
          <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
            Annotation / Clustering
            <InfoTooltip {...DE_TOOLTIPS.oneVsRest} />
          </span>
          <select
            className="border border-borderMain px-3 h-9 rounded outline-none w-56 bg-panel text-textMain focus:border-primary text-sm"
            value={selectedAnnotation}
            onChange={(e) => setSelectedAnnotation(e.target.value)}
          >
            {annotations.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm font-semibold flex flex-col gap-1">
          <span className="text-primary-dark uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
            Target Cluster (vs Rest)
          </span>
          <select
            className="border border-primary bg-primary-light text-primary-dark px-3 h-9 rounded outline-none w-44 focus:ring-1 focus:ring-primary text-sm"
            value={selectedCluster}
            onChange={(e) => {
              setSelectedCluster(e.target.value);
              setCustomGene1(null);
            }}
          >
            {topGenesTable.map((r) => (
              <option key={r["Cluster Name"]} value={r["Cluster Name"]}>
                {r["Cluster Name"]}
              </option>
            ))}
          </select>
        </label>

        {/* Threshold Sliders */}
        <div className="flex flex-wrap items-end gap-4 border-l border-borderMain pl-4">
          <label className="flex flex-col gap-1">
            <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
              Min |Log2FC|:{" "}
              <b className="text-textMain ml-1">{fcThreshold.toFixed(1)}</b>
              <InfoTooltip {...DE_TOOLTIPS.thresholds} />
            </span>
            <div className="h-9 flex items-center">
              <input
                type="range"
                min="0"
                max="3"
                step="0.1"
                value={fcThreshold}
                onChange={(e) => setFcThreshold(Number(e.target.value))}
                className="w-28 accent-primary cursor-pointer"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
              Max Adj. P
            </span>
            <select
              value={padjThreshold}
              onChange={(e) => setPadjThreshold(Number(e.target.value))}
              className="border border-borderMain bg-panel text-textMain px-2.5 h-9 rounded text-xs font-semibold outline-none focus:border-primary"
            >
              <option value={0.1}>0.10</option>
              <option value={0.05}>0.05</option>
              <option value={0.01}>0.01</option>
              <option value={0.001}>0.001</option>
              <option value={1e-5}>1e-5</option>
            </select>
          </label>
        </div>

        {/* Live DEG KPI pills */}
        <div className="flex items-center gap-1.5 text-xs font-bold h-9">
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-danger-light text-danger-dark">
            Up: {degCounts.up}
          </span>
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-primary-light text-primary-dark">
            Down: {degCounts.down}
          </span>
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-app border border-borderLight text-textMuted">
            NS: {degCounts.ns}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2 min-h-[36px]">
          <button
            type="button"
            onClick={() => downloadCsv(false)}
            disabled={!degRows.length}
            className="flex items-center gap-1.5 px-3 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary transition-colors shadow-sm disabled:opacity-50"
          >
            Export Full CSV
          </button>
          <InfoModal
            title={tabInfo.deAnalysis.title}
            content={tabInfo.deAnalysis.content}
          />
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-[540px]">
        {/* Left: Interactive Volcano */}
        <div className="w-full lg:w-[38%] bg-panel border border-borderLight shadow-sm rounded-lg p-4 flex flex-col min-h-[420px]">
          <div className="flex items-center justify-between mb-1">
            <h3 className="font-bold text-sm text-textMain flex items-center">
              Volcano Plot
              <InfoTooltip {...DE_TOOLTIPS.volcano} />
            </h3>
            <span className="text-[11px] text-textMuted">
              Click any dot → inspect violin
            </span>
          </div>
          <p className="text-xs text-textMuted mb-2 truncate">
            Cluster <b className="text-textMain">{selectedCluster}</b> vs All
            Other Cells
          </p>
          <div className="flex-1 relative min-h-0">
            {volcanoTraces ? (
              <Plot
                data={volcanoTraces}
                layout={{
                  autosize: true,
                  xaxis: {
                    title: { text: "Log2 Fold Change", standoff: 12 },
                    zeroline: true,
                    zerolinecolor: themeColors.border,
                    automargin: true,
                  },
                  yaxis: {
                    title: { text: "-Log10(Adj. P-Value)", standoff: 12 },
                    zeroline: true,
                    automargin: true,
                  },
                  shapes: [
                    {
                      type: "line",
                      xref: "paper",
                      x0: 0,
                      x1: 1,
                      yref: "y",
                      y0: negLog10Cutoff,
                      y1: negLog10Cutoff,
                      line: { color: "#64748b", width: 1, dash: "dot" },
                    },
                    ...(fcThreshold > 0
                      ? [
                          {
                            type: "line",
                            x0: fcThreshold,
                            x1: fcThreshold,
                            yref: "paper",
                            y0: 0,
                            y1: 1,
                            line: { color: "#64748b", width: 1, dash: "dot" },
                          },
                          {
                            type: "line",
                            x0: -fcThreshold,
                            x1: -fcThreshold,
                            yref: "paper",
                            y0: 0,
                            y1: 1,
                            line: { color: "#64748b", width: 1, dash: "dot" },
                          },
                        ]
                      : []),
                  ],
                  annotations: volcanoAnnotations,
                  showlegend: false,
                  margin: { l: 55, r: 15, t: 15, b: 50 },
                  paper_bgcolor: themeColors.paper,
                  plot_bgcolor: themeColors.paper,
                  font: { color: themeColors.label },
                }}
                config={{ displayModeBar: true, responsive: true }}
                useResizeHandler
                style={{ width: "100%", height: "100%" }}
                onClick={(ev) => {
                  const pt = ev?.points?.[0];
                  if (pt?.customdata) selectGeneByName(pt.customdata);
                }}
              />
            ) : (
              <div className="flex items-center justify-center h-full text-textMuted text-sm">
                {loadingVolcano
                  ? "Loading Volcano Data..."
                  : "No Volcano data found for this cluster."}
              </div>
            )}
          </div>
        </div>

        {/* Right: Violin + Tabbed DEG Table / Top Markers */}
        <div className="w-full lg:w-[62%] flex flex-col gap-4 min-h-0">
          {/* Top: Gene Violin */}
          <div className="h-[48%] min-h-[240px] bg-panel border border-borderLight shadow-sm rounded-lg p-3 flex flex-col">
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h3 className="font-bold text-xs text-textMain flex items-center">
                Gene Expression:
                <InfoTooltip {...DE_TOOLTIPS.violin} />
              </h3>
              <SearchableSelect
                options={availableGenes}
                value={gene1}
                onChange={setCustomGene1}
                placeholder="Search gene..."
              />
              {violinSummary?.targetPct != null && (
                <span className="text-[11px] font-semibold text-textMuted bg-app border border-borderLight px-2 py-0.5 rounded">
                  Cluster {selectedCluster}:{" "}
                  <b className="text-textMain">{violinSummary.targetPct}%</b>{" "}
                  expr.
                </span>
              )}
              <label className="flex items-center gap-1.5 text-xs font-semibold text-textMuted cursor-pointer ml-auto">
                <input
                  type="checkbox"
                  checked={hideZeros}
                  onChange={(e) => setHideZeros(e.target.checked)}
                  className="accent-primary"
                />
                Hide Zeros
              </label>
              {gene1 && (
                <Link
                  href={buildMultiplexHref([gene1.original])}
                  className="px-2.5 py-1 text-xs font-bold rounded bg-primary-light text-primary-dark border border-primary/40 hover:bg-primary hover:text-textInverse transition"
                >
                  Inspect in Multiplex →
                </Link>
              )}
            </div>
            <div className="flex-1 relative min-h-0">
              {violinSummary ? (
                <Plot
                  data={violinSummary.traces}
                  layout={{
                    autosize: true,
                    showlegend: true,
                    xaxis: {
                      showticklabels: false,
                      title: { text: "Cell Clusters", standoff: 8 },
                      automargin: true,
                    },
                    yaxis: {
                      title: {
                        text: "Log Normalized Expression",
                        standoff: 8,
                      },
                      automargin: true,
                      zeroline: false,
                    },
                    margin: { l: 55, r: 120, t: 8, b: 36 },
                    paper_bgcolor: themeColors.paper,
                    plot_bgcolor: themeColors.paper,
                    font: { color: themeColors.label, size: 11 },
                  }}
                  useResizeHandler
                  style={{ width: "100%", height: "100%" }}
                />
              ) : (
                <div className="flex items-center justify-center h-full text-xs text-textMuted">
                  Loading expression violin...
                </div>
              )}
            </div>
          </div>

          {/* Bottom: Tabbed Full DEG Table vs Top Markers per Cluster */}
          <div className="h-[52%] min-h-[250px] bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden">
            <div className="bg-app border-b border-borderLight px-3 py-2 flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded border border-borderMain overflow-hidden text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setBottomTab("table")}
                  className={`px-3 py-1 transition ${
                    bottomTab === "table"
                      ? "bg-primary text-textInverse"
                      : "bg-panel text-textMuted hover:bg-borderLight"
                  }`}
                >
                  Full DEG Table ({filteredSortedTable.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab("markers")}
                  className={`px-3 py-1 transition ${
                    bottomTab === "markers"
                      ? "bg-primary text-textInverse"
                      : "bg-panel text-textMuted hover:bg-borderLight"
                  }`}
                >
                  Top Markers per Cluster
                </button>
              </div>

              {bottomTab === "table" && (
                <>
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Filter gene..."
                    className="border border-borderMain bg-panel px-2.5 h-7 rounded text-xs w-36 outline-none focus:border-primary"
                  />
                  <div className="inline-flex rounded border border-borderMain overflow-hidden text-[11px] font-bold">
                    {["ALL", "UP", "DOWN"].map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setDirectionFilter(dir)}
                        className={`px-2 py-0.5 transition ${
                          directionFilter === dir
                            ? "bg-primary text-textInverse"
                            : "bg-panel text-textMuted hover:bg-borderLight"
                        }`}
                      >
                        {dir}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadCsv(true)}
                    disabled={!filteredSortedTable.length}
                    className="ml-auto text-xs font-bold text-primary hover:underline disabled:opacity-40"
                  >
                    Export Filtered CSV
                  </button>
                </>
              )}
            </div>

            <div className="flex-1 overflow-auto">
              {bottomTab === "table" ? (
                <table className="w-full text-xs text-left">
                  <thead className="bg-app sticky top-0 border-b border-borderMain z-10">
                    <tr>
                      <th
                        className="px-3 py-2 cursor-pointer hover:text-primary"
                        onClick={() => toggleSort("name")}
                      >
                        Gene{" "}
                        {sortConfig.key === "name"
                          ? sortConfig.dir === "asc"
                            ? "▲"
                            : "▼"
                          : ""}
                      </th>
                      <th
                        className="px-3 py-2 cursor-pointer hover:text-primary text-right"
                        onClick={() => toggleSort("logfc")}
                      >
                        Log2FC{" "}
                        {sortConfig.key === "logfc"
                          ? sortConfig.dir === "asc"
                            ? "▲"
                            : "▼"
                          : ""}
                      </th>
                      <th
                        className="px-3 py-2 cursor-pointer hover:text-primary text-right"
                        onClick={() => toggleSort("pvals")}
                      >
                        Adj. P-Val{" "}
                        {sortConfig.key === "pvals"
                          ? sortConfig.dir === "asc"
                            ? "▲"
                            : "▼"
                          : ""}
                      </th>
                      <th className="px-3 py-2 text-center">Status</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSortedTable.slice(0, 250).map((row) => {
                      const isActive = gene1?.original === row.name;
                      return (
                        <tr
                          key={row.name}
                          onClick={() => selectGeneByName(row.name)}
                          className={`border-b border-borderLight cursor-pointer hover:bg-primary-light/50 ${
                            isActive ? "bg-primary-light/70 font-semibold" : ""
                          }`}
                        >
                          <td className="px-3 py-1.5 font-mono text-textMain">
                            {row.name}
                          </td>
                          <td
                            className={`px-3 py-1.5 text-right font-mono ${
                              row.logfc >= 0
                                ? "text-danger-dark"
                                : "text-primary-dark"
                            }`}
                          >
                            {row.logfc.toFixed(3)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-textMuted">
                            {row.pval.toExponential(2)}
                          </td>
                          <td className="px-3 py-1.5 text-center">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                row.status === "UP"
                                  ? "bg-danger-light text-danger-dark"
                                  : row.status === "DOWN"
                                    ? "bg-primary-light text-primary-dark"
                                    : "bg-app text-textMuted"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td
                            className="px-3 py-1.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Link
                              href={buildMultiplexHref([row.name])}
                              className="text-[11px] font-bold text-primary hover:underline"
                            >
                              Multiplex →
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredSortedTable.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="p-6 text-center text-textMuted italic"
                        >
                          No genes match the current filters.
                        </td>
                      </tr>
                    )}
                    {filteredSortedTable.length > 250 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-2 text-center text-[11px] text-textMuted bg-app"
                        >
                          Showing top <b>250</b> of{" "}
                          <b>{filteredSortedTable.length.toLocaleString()}</b>{" "}
                          genes — use Filter or <b>Export Filtered CSV</b> to
                          inspect all rows.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-app sticky top-0 border-b border-borderMain z-10">
                    <tr>
                      <th className="px-3 py-2 text-textMain font-bold w-40">
                        Cluster
                      </th>
                      <th className="px-3 py-2 text-textMain font-bold">
                        Top Marker Genes (click chip to plot)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {topGenesTable.map((row, i) => {
                      const clusterName = row["Cluster Name"];
                      const color =
                        clusterColorMap[clusterName] || themeColors.neutral;
                      const isSelected = clusterName === selectedCluster;
                      const genes = (row["Top Genes"] || "")
                        .replace(/[[\]']/g, "")
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);

                      return (
                        <tr
                          key={i}
                          onClick={() => {
                            setSelectedCluster(clusterName);
                            setCustomGene1(null);
                          }}
                          className={`border-b border-borderLight cursor-pointer hover:bg-primary-light/40 ${
                            isSelected ? "bg-primary-light/60" : ""
                          }`}
                        >
                          <td className="px-3 py-2 font-semibold">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-3 h-3 rounded-full shrink-0 border border-borderDark"
                                style={{ backgroundColor: color }}
                              />
                              <span className="truncate text-textMain">
                                {clusterName}
                              </span>
                            </div>
                          </td>
                          <td
                            className="px-3 py-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {genes.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {genes.map((g) => (
                                  <button
                                    key={g}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCluster(clusterName);
                                      selectGeneByName(g);
                                    }}
                                    className="px-2 py-0.5 rounded bg-primary-light text-primary-dark border border-primary/30 hover:bg-primary hover:text-textInverse font-mono text-[11px] transition"
                                  >
                                    {g}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[11px] italic text-textMuted">
                                No marker genes passed pipeline cutoff
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
