"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import Plotly from "plotly.js-dist-min";
import ForceGraph2D from "react-force-graph-2d";
import factory from "react-plotly.js/factory";
import * as d3 from "d3";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import { GSEA_TOOLTIPS } from "../constants/analysisTooltips";
import { tabInfo } from "../constants/infoHelper";
import { themeColors, API_BASE_URL } from "../config/config";
import { buildMultiplexHref } from "../utils/deepLinks";
import { useDataset } from "../providers/viewerContext";
import { useAuxJsonQuery } from "../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

function formatPathwayName(name) {
  let t = String(name || "")
    .replace(/HALLMARK_|KEGG_|REACTOME_/gi, "")
    .replace(/_/g, " ")
    .toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function parseLeadGenes(row) {
  const raw = row?.Lead_genes || row?.lead_genes || row?.Genes || "";
  if (!raw) return [];
  return String(raw)
    .split(/[;,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseTagRatio(row) {
  const raw = String(row?.["Tag %"] || "");
  if (raw.includes("/")) {
    const [a, b] = raw.split("/").map(Number);
    if (b > 0 && Number.isFinite(a)) return a / b;
  }
  const num = parseFloat(raw);
  return Number.isFinite(num) ? num / 100 : 0.35;
}

export default function GSEAExplorer() {
  const [meta, setMeta] = useState(null);
  const [selectedCellType, setSelectedCellType] = useState("");
  const [selectedComparison, setSelectedComparison] = useState("");
  const [selectedDatabase, setSelectedDatabase] = useState("");

  const [minSize, setMinSize] = useState(5);
  const [maxSize, setMaxSize] = useState(1000);
  const [padjThreshold, setPadjThreshold] = useState(0.05);
  const [nesThreshold, setNesThreshold] = useState(1.5);

  const [plotData, setPlotData] = useState(null);
  const [isComputing, setIsComputing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [viewDirection, setViewDirection] = useState("BOTH");
  const [chartMode, setChartMode] = useState("dotplot"); // "dotplot" | "dual"
  const [topN, setTopN] = useState(15);
  const [pathwaySearch, setPathwaySearch] = useState("");
  const [rightTab, setRightTab] = useState("network"); // "network" | "table"
  const [nodeSizeMultiplier, setNodeSizeMultiplier] = useState(1.0);
  const [showNetworkLabels, setShowNetworkLabels] = useState(false);

  const [appliedParams, setAppliedParams] = useState(null);
  const [hoveredPathway, setHoveredPathway] = useState(null);
  const [selectedPathwayRow, setSelectedPathwayRow] = useState(null);
  const [copiedLead, setCopiedLead] = useState(false);

  const graphContainerRef = useRef(null);
  const fgRef = useRef(null);
  const leadingEdgeRef = useRef(null);

  useEffect(() => {
    if (selectedPathwayRow && leadingEdgeRef.current) {
      leadingEdgeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [selectedPathwayRow]);
  const [graphDim, setGraphDim] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!graphContainerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      setGraphDim({
        width: entries[0].contentRect.width,
        height: entries[0].contentRect.height,
      });
    });
    observer.observe(graphContainerRef.current);
    return () => observer.disconnect();
  }, [plotData, rightTab]);

  const { dataUrl } = useDataset();
  const { data: gseaMeta, isError: gseaMetaError } = useAuxJsonQuery(
    dataUrl,
    "aux_data/gsea/gsea_metadata.json",
    { retry: false },
  );

  // Initialize from URL deep-link (?celltype=...&comparison=...) or first available
  useEffect(() => {
    if (gseaMetaError) {
      setErrorMsg(
        "GSEA data is not available for this dataset. This usually means the DE Analysis module was skipped during pipeline execution.",
      );
      setMeta("EMPTY");
      return;
    }
    if (!gseaMeta) return;
    setMeta(gseaMeta);
    setErrorMsg("");

    if (gseaMeta.celltypes?.length > 0 && !selectedCellType) {
      let initCt = gseaMeta.celltypes[0];
      let initComp = gseaMeta.comparisons[initCt]?.[0] || "";

      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const qCt = params.get("celltype");
        const qComp = params.get("comparison");
        if (qCt && gseaMeta.celltypes.includes(qCt)) {
          initCt = qCt;
          const comps = gseaMeta.comparisons[qCt] || [];
          initComp = qComp && comps.includes(qComp) ? qComp : comps[0] || "";
        }
      }
      setSelectedCellType(initCt);
      setSelectedComparison(initComp);
    }
    if (gseaMeta.databases?.length > 0 && !selectedDatabase) {
      setSelectedDatabase(gseaMeta.databases[0]);
    }
  }, [gseaMeta, gseaMetaError, selectedCellType, selectedDatabase]);

  const precomputedPath =
    selectedCellType && selectedComparison && selectedDatabase
      ? `aux_data/gsea/precomputed/${selectedCellType}_${selectedComparison}_${selectedDatabase}.json`
      : "";
  const { data: precomputedData, isError: precomputedError } = useAuxJsonQuery(
    dataUrl,
    precomputedPath,
    { enabled: Boolean(precomputedPath), retry: false },
  );

  useEffect(() => {
    if (!precomputedPath) return;
    if (precomputedError) {
      setPlotData(null);
      setSelectedPathwayRow(null);
      return;
    }
    if (precomputedData) {
      setPlotData(precomputedData);
      setSelectedPathwayRow(null);
      setAppliedParams({
        celltype: selectedCellType,
        comparison: selectedComparison,
        database: selectedDatabase,
        minSize,
        maxSize,
        padjThreshold,
        nesThreshold,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [precomputedPath, precomputedData, precomputedError]);

  const runInteractiveGSEA = async () => {
    if (!selectedCellType || !selectedComparison || !selectedDatabase) return;
    if (!dataUrl) return;

    setIsComputing(true);
    setErrorMsg("");

    try {
      const payload = {
        celltype: selectedCellType,
        comparison: selectedComparison,
        database: selectedDatabase,
        min_size: Number(minSize),
        max_size: Number(maxSize),
        padj_threshold: Number(padjThreshold),
        nes_threshold: Number(nesThreshold),
      };

      const res = await fetch(
        `${API_BASE_URL}/api/gsea?data_url=${encodeURIComponent(dataUrl)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (!res.ok) throw new Error("GSEA computation failed on the backend.");
      const result = await res.json();
      const normalized = Array.isArray(result)
        ? { table: [], network: { nodes: [], edges: [] } }
        : result;
      setPlotData(normalized);
      setSelectedPathwayRow(null);
      setAppliedParams({
        celltype: selectedCellType,
        comparison: selectedComparison,
        database: selectedDatabase,
        minSize,
        maxSize,
        padjThreshold,
        nesThreshold,
      });
    } catch (err) {
      setErrorMsg(err.message);
      setPlotData(null);
    } finally {
      setIsComputing(false);
    }
  };

  // Filtered rows shared by Dotplot, Dual Bar, Table, and Network
  const filteredRows = useMemo(() => {
    if (!plotData?.table?.length) return [];
    const q = pathwaySearch.trim().toLowerCase();
    return plotData.table.filter((d) => {
      if (viewDirection === "UP" && d.NES <= 0) return false;
      if (viewDirection === "DOWN" && d.NES >= 0) return false;
      if (
        q &&
        !formatPathwayName(d.Term).toLowerCase().includes(q) &&
        !String(d.Term).toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [plotData, viewDirection, pathwaySearch]);

  const sortedByAbsNes = useMemo(
    () =>
      [...filteredRows].sort(
        (a, b) => Math.abs(b.NES || 0) - Math.abs(a.NES || 0),
      ),
    [filteredRows],
  );

  // Chart config (clean Dotplot/Lollipop OR legacy Dual-Axis Bar)
  const chartConfig = useMemo(() => {
    if (!sortedByAbsNes.length) return null;

    const topRows = sortedByAbsNes.slice(0, topN);
    topRows.sort((a, b) => a.NES - b.NES);

    const terms = topRows.map((d) => formatPathwayName(d.Term));
    const rawTerms = topRows.map((d) => d.Term);
    const nes = topRows.map((d) => d.NES);
    const fdrs = topRows.map((d) => Math.max(d["FDR q-val"] ?? 1, 1e-15));
    const negLogFdr = fdrs.map((p) => -Math.log10(p));
    const sizes = topRows.map((d) =>
      Math.max(9, Math.min(22, 8 + parseTagRatio(d) * 18)),
    );
    const hover = topRows.map((d, i) => {
      const leads = parseLeadGenes(d);
      return `<b>${terms[i]}</b><br>NES: ${d.NES.toFixed(3)}<br>FDR q-val: ${fdrs[i].toExponential(2)}<br>Tag %: ${d["Tag %"] || "N/A"}<br>Leading-edge genes: ${leads.length}<br><i>Click to inspect leading-edge genes</i>`;
    });

    const maxAbsNesBase = Math.max(...nes.map(Math.abs), 0.5);
    const maxAbsNes = maxAbsNesBase + 0.25;
    let xRange = [-maxAbsNes, maxAbsNes];
    if (viewDirection === "UP") xRange = [-0.15, maxAbsNes];
    if (viewDirection === "DOWN") xRange = [-maxAbsNes, 0.15];

    if (chartMode === "dotplot") {
      // Lollipop stems via shapes + colored scatter dots
      const stems = topRows.map((d, i) => ({
        type: "line",
        x0: 0,
        x1: d.NES,
        y0: terms[i],
        y1: terms[i],
        line: {
          color: d.NES >= 0 ? "rgba(215,48,39,0.45)" : "rgba(69,117,180,0.45)",
          width: 2.5,
        },
      }));

      return {
        traces: [
          {
            type: "scatter",
            mode: "markers",
            x: nes,
            y: terms,
            customdata: rawTerms,
            text: hover,
            hoverinfo: "text",
            marker: {
              size: sizes,
              color: negLogFdr,
              colorscale: "Viridis",
              showscale: true,
              colorbar: {
                title: "-log10(FDR)",
                thickness: 12,
                len: 0.75,
              },
              line: { color: "#1e293b", width: 1 },
            },
          },
        ],
        layout: {
          autosize: true,
          margin: { l: 230, r: 20, t: 20, b: 50 },
          paper_bgcolor: themeColors.paper,
          plot_bgcolor: themeColors.paper,
          showlegend: false,
          hovermode: "closest",
          shapes: [
            ...stems,
            {
              type: "line",
              x0: 0,
              x1: 0,
              yref: "paper",
              y0: 0,
              y1: 1,
              line: { color: "#334155", width: 1.5, dash: "dot" },
            },
          ],
          xaxis: {
            title: {
              text: "Normalized Enrichment Score (NES)",
              font: { size: 12 },
            },
            range: xRange,
            zeroline: false,
            gridcolor: themeColors.stroke,
          },
          yaxis: {
            automargin: true,
            tickfont: { size: 11 },
          },
        },
      };
    }

    // Legacy Dual-Axis Bar Mode
    const colorScale = d3
      .scaleLinear()
      .domain([-maxAbsNesBase, 0, maxAbsNesBase])
      .range(["#4575b4", "#f7f7f7", "#d73027"]);

    return {
      traces: [
        {
          type: "bar",
          x: nes,
          y: terms,
          customdata: rawTerms,
          text: hover,
          hoverinfo: "text",
          orientation: "h",
          marker: {
            color: nes.map((v) => colorScale(v)),
            line: { color: "#334155", width: 0.5 },
          },
          name: "NES",
          xaxis: "x1",
        },
        {
          type: "scatter",
          x: fdrs,
          y: terms,
          customdata: rawTerms,
          mode: "lines+markers",
          name: "Adjusted P-Value",
          xaxis: "x2",
          marker: {
            size: 10,
            color: "white",
            line: { color: "black", width: 1.5 },
          },
          line: { color: "black", width: 1.2 },
        },
      ],
      layout: {
        autosize: true,
        margin: { l: 230, r: 30, t: 55, b: 50 },
        paper_bgcolor: themeColors.paper,
        plot_bgcolor: themeColors.paper,
        showlegend: false,
        hovermode: "closest",
        xaxis: {
          title: {
            text: "Normalized Enrichment Score (NES)",
            font: { size: 12 },
          },
          range: xRange,
          side: "bottom",
          showgrid: false,
          zeroline: true,
          zerolinecolor: "black",
        },
        xaxis2: {
          title: { text: "FDR q-val (log, reversed)", font: { size: 11 } },
          type: "log",
          autorange: "reversed",
          overlaying: "x",
          side: "top",
          showgrid: false,
        },
        yaxis: { automargin: true, tickfont: { size: 11 } },
      },
    };
  }, [sortedByAbsNes, topN, viewDirection, chartMode]);

  const networkConfig = useMemo(() => {
    if (!filteredRows.length) return null;

    const idToName = {};
    if (plotData?.network?.nodes) {
      plotData.network.nodes.forEach((n) => {
        idToName[n.id] = n.name;
      });
    }

    const maxAbsNes = Math.max(...filteredRows.map((d) => Math.abs(d.NES)), 1);
    const colorScale = d3
      .scaleLinear()
      .domain([-maxAbsNes, 0, maxAbsNes])
      .range(["#4575b4", "#f7f7f7", "#d73027"]);

    const nodes = filteredRows.map((d) => ({
      id: d.Term,
      displayName: formatPathwayName(d.Term),
      nes: d.NES,
      row: d,
      color: colorScale(d.NES),
      val: 6,
    }));

    const validTerms = new Set(nodes.map((n) => n.id));
    const links = [];
    if (plotData?.network?.edges) {
      plotData.network.edges.forEach((e) => {
        const srcName = idToName[String(e.source)];
        const tgtName = idToName[String(e.target)];
        if (validTerms.has(srcName) && validTerms.has(tgtName)) {
          links.push({ source: srcName, target: tgtName, weight: e.weight });
        }
      });
    }
    return { nodes, links };
  }, [filteredRows, plotData]);

  useEffect(() => {
    if (fgRef.current) {
      fgRef.current.d3Force("charge").strength(-240);
      fgRef.current.d3Force("link").distance(60);
    }
  }, [networkConfig]);

  const selectPathwayByRawTerm = (rawTerm) => {
    const found = plotData?.table?.find((r) => r.Term === rawTerm);
    if (found) setSelectedPathwayRow(found);
  };

  const downloadGseaCsv = () => {
    if (!sortedByAbsNes.length) return;
    let csv = "Term,ES,NES,NOM_pval,FDR_qval,Tag_Pct,Gene_Pct,Lead_genes\n";
    for (const r of sortedByAbsNes) {
      const lead = String(r.Lead_genes || "").replace(/,/g, ";");
      csv += `"${r.Term}",${r.ES ?? ""},${r.NES ?? ""},${r["NOM p-val"] ?? ""},${r["FDR q-val"] ?? ""},"${r["Tag %"] || ""}","${r["Gene %"] || ""}","${lead}"\n`;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `GSEA_${selectedCellType}_${selectedComparison}_${selectedDatabase}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const selectedLeadGenes = useMemo(
    () => (selectedPathwayRow ? parseLeadGenes(selectedPathwayRow) : []),
    [selectedPathwayRow],
  );

  const handleCopyLeadGenes = async () => {
    if (!selectedLeadGenes.length) return;
    try {
      await navigator.clipboard.writeText(selectedLeadGenes.join(", "));
      setCopiedLead(true);
      setTimeout(() => setCopiedLead(false), 1600);
    } catch {
      // ignore
    }
  };

  const isDirty =
    appliedParams &&
    (selectedCellType !== appliedParams.celltype ||
      selectedComparison !== appliedParams.comparison ||
      selectedDatabase !== appliedParams.database ||
      Number(minSize) !== Number(appliedParams.minSize) ||
      Number(maxSize) !== Number(appliedParams.maxSize) ||
      Number(padjThreshold) !== Number(appliedParams.padjThreshold) ||
      Number(nesThreshold) !== Number(appliedParams.nesThreshold));

  const needsCompute = !plotData && !isComputing && Boolean(precomputedPath);

  return (
    <div className="p-6 pb-16 flex flex-col gap-4 h-full bg-app overflow-y-auto">
      {/* Top Toolbar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap gap-3 items-end">
        {meta === "EMPTY" ? (
          <div className="w-full text-center text-danger font-bold p-4">
            {errorMsg}
          </div>
        ) : meta ? (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                Cell Type
              </span>
              <select
                className="border border-borderMain px-2.5 rounded outline-none focus:border-primary w-36 bg-panel text-textMain h-9 text-sm"
                value={selectedCellType}
                onChange={(e) => {
                  const nextCt = e.target.value;
                  setSelectedCellType(nextCt);
                  const comps = meta.comparisons[nextCt] || [];
                  if (!comps.includes(selectedComparison)) {
                    setSelectedComparison(comps[0] || "");
                  }
                }}
              >
                {meta.celltypes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                Comparison
              </span>
              <select
                className="border border-borderMain px-2.5 rounded outline-none focus:border-primary w-40 bg-panel text-textMain h-9 text-sm"
                value={selectedComparison}
                onChange={(e) => setSelectedComparison(e.target.value)}
              >
                {(meta.comparisons[selectedCellType] || []).map((c) => (
                  <option key={c} value={c}>
                    {c.replace("_vs_", " vs ")}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                Database
              </span>
              <select
                className="border border-borderMain px-2.5 rounded outline-none focus:border-primary w-48 bg-panel text-textMain h-9 text-sm"
                value={selectedDatabase}
                onChange={(e) => setSelectedDatabase(e.target.value)}
              >
                {meta.databases.map((db) => (
                  <option key={db} value={db}>
                    {db}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                Direction
              </span>
              <div className="flex bg-panel border border-borderMain rounded overflow-hidden h-9">
                {["UP", "BOTH", "DOWN"].map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setViewDirection(dir)}
                    className={`px-2.5 text-xs font-bold transition-colors border-r last:border-r-0 border-borderMain ${
                      viewDirection === dir
                        ? dir === "UP"
                          ? "bg-danger-light text-danger-dark"
                          : dir === "DOWN"
                            ? "bg-primary-light text-primary-dark"
                            : "bg-textMuted text-textInverse"
                        : "text-textMain hover:bg-borderLight"
                    }`}
                  >
                    {dir}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2 bg-app/70 border border-borderLight rounded-md px-3 py-1.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                  Min Size
                  <InfoTooltip {...GSEA_TOOLTIPS.fdr} />
                </span>
                <input
                  type="number"
                  value={minSize}
                  onChange={(e) => setMinSize(e.target.value)}
                  className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-9 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                  Max Size
                </span>
                <input
                  type="number"
                  value={maxSize}
                  onChange={(e) => setMaxSize(e.target.value)}
                  className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-9 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                  Max FDR
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={padjThreshold}
                  onChange={(e) => setPadjThreshold(e.target.value)}
                  className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-9 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                  Min |NES|
                  <InfoTooltip {...GSEA_TOOLTIPS.nes} />
                </span>
                <input
                  type="number"
                  step="0.1"
                  value={nesThreshold}
                  onChange={(e) => setNesThreshold(e.target.value)}
                  className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-9 text-xs"
                />
              </label>

              <button
                type="button"
                onClick={runInteractiveGSEA}
                disabled={isComputing}
                className={`px-4 h-9 rounded text-xs font-bold shadow-sm transition-all disabled:opacity-50 ${
                  isDirty || needsCompute
                    ? "bg-warning text-textInverse border border-warning-dark hover:bg-warning-dark shadow-md"
                    : "bg-primary text-textInverse hover:bg-primary-dark"
                }`}
              >
                {isComputing
                  ? "Computing..."
                  : isDirty
                    ? "Update GSEA"
                    : "Run Interactive GSEA"}
              </button>
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2 min-h-[36px]">
              <button
                type="button"
                onClick={downloadGseaCsv}
                disabled={!sortedByAbsNes.length}
                className="px-3 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary transition disabled:opacity-40"
              >
                Export CSV
              </button>

              <InfoModal
                title={tabInfo.gsea.title}
                content={tabInfo.gsea.content}
              />
            </div>
          </>
        ) : (
          <div className="text-sm text-textMuted">Loading GSEA metadata...</div>
        )}
      </div>

      {/* Main Split Row */}
      <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-[460px]">
        {/* Left: NES Dotplot / Dual-Axis Bar */}
        <div className="w-full lg:w-1/2 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-textMain text-sm flex items-center">
              Pathway Enrichment Profile ({sortedByAbsNes.length})
              <InfoTooltip {...GSEA_TOOLTIPS.nes} />
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={pathwaySearch}
                onChange={(e) => setPathwaySearch(e.target.value)}
                placeholder="Filter pathway..."
                className="border border-borderMain bg-app px-2 h-7 rounded text-xs w-32 outline-none focus:border-primary"
              />
              <select
                aria-label="Top pathways count"
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value))}
                className="border border-borderMain bg-app px-1.5 h-7 rounded text-xs outline-none"
              >
                <option value={10}>Top 10</option>
                <option value={15}>Top 15</option>
                <option value={25}>Top 25</option>
              </select>
              <div className="inline-flex rounded border border-borderMain overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setChartMode("dotplot")}
                  className={`px-2 py-0.5 ${
                    chartMode === "dotplot"
                      ? "bg-primary text-textInverse"
                      : "bg-app text-textMuted"
                  }`}
                >
                  Dotplot
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("dual")}
                  className={`px-2 py-0.5 ${
                    chartMode === "dual"
                      ? "bg-primary text-textInverse"
                      : "bg-app text-textMuted"
                  }`}
                >
                  Dual Bar
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="bg-danger-light text-danger-dark p-3 rounded mb-3 text-xs font-bold border border-danger">
              Error: {errorMsg}
            </div>
          )}

          {isComputing ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-base font-semibold text-primary animate-pulse">
                Running Fast GSEA (gseapy prerank)...
              </div>
            </div>
          ) : needsCompute ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-6 bg-app rounded border border-dashed border-borderMain">
              <p className="text-sm font-semibold text-textMain">
                No precomputed GSEA file found for Cluster{" "}
                <b>{selectedCellType}</b> (
                {selectedComparison.replace("_vs_", " vs ")}, {selectedDatabase}
                ).
              </p>
              <p className="text-xs text-textMuted max-w-md">
                Click below to run live <code>gseapy.prerank</code> on the
                backend using your current thresholds (results are cached
                automatically).
              </p>
              <button
                type="button"
                onClick={runInteractiveGSEA}
                className="px-4 py-2 rounded bg-primary text-textInverse text-xs font-bold hover:bg-primary-dark shadow transition"
              >
                Compute Interactive GSEA Now
              </button>
            </div>
          ) : chartConfig ? (
            <div className="flex-1 min-h-0">
              <Plot
                data={chartConfig.traces}
                layout={chartConfig.layout}
                useResizeHandler
                style={{ width: "100%", height: "100%" }}
                config={{ displayModeBar: true, responsive: true }}
                onHover={(e) => {
                  if (e.points?.[0]) setHoveredPathway(e.points[0].y);
                }}
                onUnhover={() => setHoveredPathway(null)}
                onClick={(e) => {
                  const pt = e.points?.[0];
                  if (pt?.customdata) selectPathwayByRawTerm(pt.customdata);
                }}
              />
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-textMuted text-sm">
              No significant {viewDirection} pathways passed FDR ≤{" "}
              {padjThreshold} &amp; |NES| ≥ {nesThreshold}.
            </div>
          )}
        </div>

        {/* Right: Tabbed Network Map / Pathway Table */}
        <div className="w-full lg:w-1/2 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="inline-flex rounded border border-borderMain overflow-hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => setRightTab("network")}
                className={`px-3 py-1 transition ${
                  rightTab === "network"
                    ? "bg-primary text-textInverse"
                    : "bg-app text-textMuted hover:bg-borderLight"
                }`}
              >
                Enrichment Network
              </button>
              <button
                type="button"
                onClick={() => setRightTab("table")}
                className={`px-3 py-1 transition ${
                  rightTab === "table"
                    ? "bg-primary text-textInverse"
                    : "bg-app text-textMuted hover:bg-borderLight"
                }`}
              >
                Pathway Table ({sortedByAbsNes.length})
              </button>
            </div>

            {rightTab === "network" ? (
              <div className="flex items-center gap-2 text-xs">
                <InfoTooltip {...GSEA_TOOLTIPS.network} />
                <label className="flex items-center gap-1 text-textMuted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showNetworkLabels}
                    onChange={(e) => setShowNetworkLabels(e.target.checked)}
                    className="accent-primary"
                  />
                  Labels
                </label>
                <label className="flex items-center gap-1.5 text-textMuted font-semibold">
                  <span>Node Size:</span>
                  <input
                    type="range"
                    min="0.4"
                    max="4.0"
                    step="0.2"
                    value={nodeSizeMultiplier}
                    onChange={(e) =>
                      setNodeSizeMultiplier(Number(e.target.value))
                    }
                    className="w-16 accent-primary cursor-pointer"
                    title="Node Size"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => fgRef.current?.zoomToFit?.(300, 30)}
                  className="px-2 py-0.5 rounded border border-borderMain bg-app text-[11px] font-bold hover:border-primary"
                >
                  Reset Zoom
                </button>
              </div>
            ) : (
              <span className="text-[11px] text-textMuted">
                Click any row to inspect Leading-Edge genes
              </span>
            )}
          </div>

          <div className="flex-1 min-h-0 relative" ref={graphContainerRef}>
            {isComputing ? (
              <div className="flex h-full items-center justify-center text-base font-semibold text-primary animate-pulse">
                Building Network...
              </div>
            ) : rightTab === "table" ? (
              <div className="h-full overflow-auto border border-borderLight rounded">
                <table className="w-full text-xs text-left">
                  <thead className="bg-app sticky top-0 border-b border-borderMain z-10">
                    <tr>
                      <th className="px-2.5 py-2">Pathway</th>
                      <th className="px-2 py-2 text-right">NES</th>
                      <th className="px-2 py-2 text-right">FDR q-val</th>
                      <th className="px-2 py-2 text-right">Tag %</th>
                      <th className="px-2 py-2 text-right">Lead Genes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedByAbsNes.map((row) => {
                      const leads = parseLeadGenes(row);
                      const isSel = selectedPathwayRow?.Term === row.Term;
                      return (
                        <tr
                          key={row.Term}
                          onClick={() => setSelectedPathwayRow(row)}
                          className={`border-b border-borderLight cursor-pointer hover:bg-primary-light/40 ${
                            isSel ? "bg-primary-light/70 font-semibold" : ""
                          }`}
                        >
                          <td className="px-2.5 py-1.5 text-textMain">
                            {formatPathwayName(row.Term)}
                          </td>
                          <td
                            className={`px-2 py-1.5 text-right font-mono ${
                              row.NES >= 0
                                ? "text-danger-dark"
                                : "text-primary-dark"
                            }`}
                          >
                            {Number(row.NES).toFixed(2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-textMuted">
                            {Math.max(
                              row["FDR q-val"] ?? 1,
                              1e-15,
                            ).toExponential(1)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-textMuted">
                            {row["Tag %"] || "—"}
                          </td>
                          <td className="px-2 py-1.5 text-right font-bold text-primary">
                            {leads.length}
                          </td>
                        </tr>
                      );
                    })}
                    {sortedByAbsNes.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="p-6 text-center text-textMuted italic"
                        >
                          No pathways to display.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : networkConfig && networkConfig.nodes.length > 0 ? (
              <ForceGraph2D
                ref={fgRef}
                width={graphDim.width}
                height={graphDim.height}
                graphData={networkConfig}
                backgroundColor={themeColors.paper}
                d3VelocityDecay={0.3}
                linkColor={() => "#CDDBD4"}
                linkWidth={(link) => Math.max(1, (link.weight || 0.2) * 5)}
                onNodeHover={(node) => {
                  setHoveredPathway(node ? node.displayName : null);
                  document.body.style.cursor = node ? "pointer" : "default";
                }}
                onNodeClick={(node) => {
                  if (node?.row) setSelectedPathwayRow(node.row);
                }}
                nodeCanvasObject={(node, ctx, globalScale) => {
                  const isHovered = hoveredPathway === node.displayName;
                  const isSel = selectedPathwayRow?.Term === node.id;
                  const size = node.val * nodeSizeMultiplier;

                  ctx.beginPath();
                  ctx.arc(node.x, node.y, size, 0, 2 * Math.PI, false);
                  ctx.fillStyle = node.color;
                  ctx.fill();

                  if (isHovered || isSel) {
                    ctx.lineWidth = 3 / globalScale;
                    ctx.strokeStyle = isSel ? "#2563eb" : "#000000";
                    ctx.stroke();
                  } else {
                    ctx.lineWidth = 1 / globalScale;
                    ctx.strokeStyle = "#94a3b8";
                    ctx.stroke();
                  }

                  if (isHovered || isSel || showNetworkLabels) {
                    const fontSize = Math.max(9, 12 / globalScale);
                    ctx.font = `${isHovered || isSel ? "bold " : ""}${fontSize}px Sans-Serif`;
                    ctx.fillStyle = "#0f172a";
                    ctx.textAlign = "center";
                    ctx.fillText(
                      node.displayName,
                      node.x,
                      node.y + size + fontSize + 2,
                    );
                  }
                }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-textMuted text-sm text-center px-4">
                {needsCompute
                  ? "Click 'Compute Interactive GSEA Now' to generate the pathway network."
                  : `Not enough overlapping pathways to build a network map for ${viewDirection} pathways.`}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Leading-Edge Gene Inspector Drawer */}
      {selectedPathwayRow && (
        <div
          ref={leadingEdgeRef}
          className="bg-panel border border-primary/40 shadow-md rounded-lg p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-bold text-sm text-textMain flex items-center">
                Leading-Edge Genes:{" "}
                <span className="text-primary ml-1">
                  {formatPathwayName(selectedPathwayRow.Term)}
                </span>
                <InfoTooltip {...GSEA_TOOLTIPS.leadingEdge} />
              </h4>
              <span className="text-xs px-2 py-0.5 rounded bg-app border border-borderLight font-mono">
                NES: <b>{Number(selectedPathwayRow.NES).toFixed(3)}</b>
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-app border border-borderLight font-mono">
                FDR:{" "}
                <b>
                  {Math.max(
                    selectedPathwayRow["FDR q-val"] ?? 1,
                    1e-15,
                  ).toExponential(2)}
                </b>
              </span>
              {selectedPathwayRow["Tag %"] && (
                <span className="text-xs px-2 py-0.5 rounded bg-app border border-borderLight font-mono">
                  Tag %: <b>{selectedPathwayRow["Tag %"]}</b>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {selectedLeadGenes.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyLeadGenes}
                    className="px-2.5 py-1 text-xs font-bold rounded border border-borderMain bg-app hover:bg-borderLight text-textMain"
                  >
                    {copiedLead ? "Copied!" : "Copy Genes"}
                  </button>
                  <Link
                    href={buildMultiplexHref(selectedLeadGenes.slice(0, 5))}
                    className="px-2.5 py-1 text-xs font-bold rounded bg-primary text-textInverse hover:bg-primary-dark"
                  >
                    Inspect Top {Math.min(5, selectedLeadGenes.length)} in
                    Multiplex →
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedPathwayRow(null)}
                className="text-xs font-bold text-textMuted hover:text-danger px-2"
              >
                ✕ Close
              </button>
            </div>
          </div>

          {selectedLeadGenes.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
              {selectedLeadGenes.map((gene) => (
                <Link
                  key={gene}
                  href={buildMultiplexHref([gene])}
                  className="px-2 py-0.5 rounded bg-primary-light text-primary-dark border border-primary/30 hover:bg-primary hover:text-textInverse text-xs font-mono font-semibold transition"
                  title={`Inspect ${gene} in Multiplex Overlay`}
                >
                  {gene}
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-xs text-textMuted italic">
              No leading-edge gene list was returned for this pathway.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
