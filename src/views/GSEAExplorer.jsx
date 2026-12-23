"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import ForceGraph2D from "react-force-graph-2d";
import Plot from "../components/ui/PlotlyChart";
import { Workflow } from "lucide-react";
import * as d3 from "d3";
import InfoTooltip from "../components/ui/InfoTooltip";
import ComparisonSelector from "../components/ui/ComparisonSelector";
import DockedToolbar from "../components/ui/DockedToolbar";
import PanelCard from "../components/ui/PanelCard";
import RangeSliderField from "../components/ui/RangeSliderField";
import SearchInput from "../components/ui/SearchInput";
import SegmentedControl from "../components/ui/SegmentedControl";
import ToolbarField from "../components/ui/ToolbarField";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import TabEmptyState from "../components/ui/TabEmptyState";
import { GSEA_TOOLTIPS } from "../constants/analysisTooltips";
import { themeColors, API_BASE_URL } from "../config/config";
import { buildMultiplexHref } from "../utils/deepLinks";
import { useDataset } from "../providers/viewerContext";
import { useAuxJsonQuery } from "../hooks/useDatasetQueries";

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
  const {
    data: gseaMeta,
    isLoading: loadingGseaMeta,
    isError: gseaMetaError,
  } = useAuxJsonQuery(
    dataUrl,
    "aux_data/gsea/gsea_metadata.json",
    { retry: false },
  );

  // Initialize from URL deep-link (?celltype=...&comparison=...) or first available
  useEffect(() => {
    if (gseaMetaError) {
      setErrorMsg("GSEA results are not available for this dataset.");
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

      if (!res.ok)
        throw new Error("GSEA computation failed. Please try again.");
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

  if (loadingGseaMeta && !gseaMeta) {
    return (
      <TabLoadingScreen
        title="Loading Gene Set Enrichment (GSEA)"
        subtitle="Fetching pathway databases, rankings, and enrichment results…"
      />
    );
  }

  if (meta === "EMPTY") {
    return (
      <TabEmptyState
        icon={Workflow}
        title="Pathway Enrichment (GSEA) Not Available"
        description={
          errorMsg ||
          "Precomputed GSEA results and ranked gene tables were not found in this dataset."
        }
        moduleHint="Requires pipeline DEAnalysis=true + Module 10 WebVisPrep"
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Toolbar */}
      <DockedToolbar>
        {meta ? (
          <>
            <ToolbarField label="Cell Type">
              <select
                className="border border-borderMain bg-panel text-textMain font-semibold px-2.5 rounded-md outline-none focus:border-borderDark w-36 h-8 text-xs"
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
            </ToolbarField>

            <ToolbarField label="Comparison">
              <ComparisonSelector
                comparisons={meta.comparisons[selectedCellType] || []}
                value={selectedComparison}
                onChange={setSelectedComparison}
                ariaLabel="GSEA comparison"
              />
            </ToolbarField>

            <ToolbarField label="Database">
              <select
                className="border border-borderMain px-2.5 rounded-md outline-none focus:border-borderDark w-48 bg-panel text-textMain h-8 text-xs font-medium"
                value={selectedDatabase}
                onChange={(e) => setSelectedDatabase(e.target.value)}
              >
                {meta.databases.map((db) => (
                  <option key={db} value={db}>
                    {db}
                  </option>
                ))}
              </select>
            </ToolbarField>

            <ToolbarField label="Direction">
              <SegmentedControl
                value={viewDirection}
                onChange={setViewDirection}
                ariaLabel="GSEA enrichment direction"
                options={[
                  { id: "UP", label: "UP" },
                  { id: "BOTH", label: "BOTH" },
                  { id: "DOWN", label: "DOWN" },
                ]}
              />
            </ToolbarField>

            <div
              className="hidden xl:block h-8 border-l border-borderMain mx-0.5"
              aria-hidden="true"
            />

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
                Min Size
                <InfoTooltip {...GSEA_TOOLTIPS.fdr} />
              </span>
              <input
                type="number"
                value={minSize}
                onChange={(e) => setMinSize(e.target.value)}
                className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-8 text-xs tabular-nums"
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
                className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-8 text-xs tabular-nums"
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
                className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-8 text-xs tabular-nums"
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
                className="border border-borderMain px-2 rounded w-16 bg-panel text-textMain h-8 text-xs tabular-nums"
              />
            </label>

            <button
              type="button"
              onClick={runInteractiveGSEA}
              disabled={isComputing}
              className="px-3.5 h-8 rounded-md text-xs font-bold shadow-sm transition-colors disabled:opacity-50 bg-primary text-textInverse hover:bg-primary-dark cursor-pointer whitespace-nowrap"
            >
              {isComputing
                ? "Computing..."
                : isDirty
                  ? "Update GSEA"
                  : "Run Interactive GSEA"}
            </button>

            <div className="ml-auto flex items-center gap-2 h-8">
              <ToolbarActionButton
                onClick={downloadGseaCsv}
                disabled={!sortedByAbsNes.length}
              >
                Export CSV
              </ToolbarActionButton>
            </div>
          </>
        ) : (
          <div className="text-sm text-textMuted">Loading GSEA metadata...</div>
        )}
      </DockedToolbar>

      {/* Scrollable Analytical Dashboard */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5 pb-16 flex flex-col gap-4">
      {/* Main Split Row */}
      <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-[460px]">
        {/* Left: NES Dotplot / Dual-Axis Bar */}
        <PanelCard
          className="w-full lg:w-1/2"
          title={`Pathway Enrichment Profile (${sortedByAbsNes.length})`}
          tooltip={<InfoTooltip {...GSEA_TOOLTIPS.nes} />}
          headerRight={
            <div className="flex items-center gap-2">
              <SearchInput
                value={pathwaySearch}
                onChange={setPathwaySearch}
                placeholder="Filter pathway…"
                size="sm"
                className="w-32"
              />
              <select
                aria-label="Top pathways count"
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value))}
                className="border border-borderMain bg-panel px-1.5 h-7 rounded-md text-xs outline-none focus:border-borderDark tabular-nums"
              >
                <option value={10}>Top 10</option>
                <option value={15}>Top 15</option>
                <option value={25}>Top 25</option>
              </select>
              <SegmentedControl
                size="sm"
                value={chartMode}
                onChange={setChartMode}
                ariaLabel="GSEA chart mode"
                options={[
                  { id: "dotplot", label: "Dotplot" },
                  { id: "dual", label: "Dual Bar" },
                ]}
              />
            </div>
          }
          bodyClassName="p-3 flex-1 flex flex-col min-h-0"
        >

          {errorMsg && (
            <div className="bg-danger-light text-danger-dark p-3 rounded mb-3 text-xs font-bold border border-danger">
              Error: {errorMsg}
            </div>
          )}

          {isComputing ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-base font-semibold text-primary animate-pulse">
                Running GSEA...
              </div>
            </div>
          ) : needsCompute ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-6 bg-app rounded border border-dashed border-borderMain">
              <p className="text-sm font-semibold text-textMain">
                No precomputed GSEA results for <b>{selectedCellType}</b> (
                {selectedComparison.replace("_vs_", " vs ")}, {selectedDatabase}
                ).
              </p>
              <p className="text-xs text-textMuted max-w-md">
                Run live enrichment with your current thresholds.
              </p>
              <button
                type="button"
                onClick={runInteractiveGSEA}
                className="px-4 py-2 rounded bg-primary text-textInverse text-xs font-bold hover:bg-primary-dark shadow transition"
              >
                Run GSEA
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
        </PanelCard>

        {/* Right: Tabbed Network Map / Pathway Table */}
        <PanelCard
          className="w-full lg:w-1/2"
          headerLeft={
            <SegmentedControl
              variant="neutral"
              size="sm"
              role="tablist"
              value={rightTab}
              onChange={setRightTab}
              ariaLabel="GSEA right panel view"
              options={[
                { id: "network", label: "Enrichment Network" },
                {
                  id: "table",
                  label: `Pathway Table (${sortedByAbsNes.length})`,
                },
              ]}
            />
          }
          headerRight={
            rightTab === "network" ? (
              <div className="flex items-center gap-2 text-xs">
                <InfoTooltip {...GSEA_TOOLTIPS.network} />
                <label className="flex items-center gap-1 text-textMuted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showNetworkLabels}
                    onChange={(e) => setShowNetworkLabels(e.target.checked)}
                  />
                  Labels
                </label>
                <RangeSliderField
                  label="Node Size"
                  value={nodeSizeMultiplier}
                  onChange={setNodeSizeMultiplier}
                  min={0.4}
                  max={4.0}
                  step={0.2}
                  format={(v) => `${v.toFixed(1)}×`}
                  trackClassName="w-16"
                  title="Node Size"
                />
                <ToolbarActionButton
                  size="sm"
                  onClick={() => fgRef.current?.zoomToFit?.(300, 30)}
                >
                  Reset Zoom
                </ToolbarActionButton>
              </div>
            ) : (
              <span className="text-[11px] text-textMuted">
                Click any row to inspect Leading-Edge genes
              </span>
            )
          }
          bodyClassName="p-3 flex-1 flex flex-col min-h-0"
        >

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
                          className={`border-b border-borderLight cursor-pointer hover:bg-app ${
                            isSel ? "bg-app font-semibold" : ""
                          }`}
                        >
                          <td className="px-2.5 py-1.5 text-textMain">
                            {formatPathwayName(row.Term)}
                          </td>
                          <td
                            className={`px-2 py-1.5 text-right font-mono tabular-nums ${
                              row.NES >= 0
                                ? "text-danger-dark"
                                : "text-primary-dark"
                            }`}
                          >
                            {Number(row.NES).toFixed(2)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-textMuted tabular-nums">
                            {Math.max(
                              row["FDR q-val"] ?? 1,
                              1e-15,
                            ).toExponential(1)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-textMuted tabular-nums">
                            {row["Tag %"] || "—"}
                          </td>
                          <td className="px-2 py-1.5 text-right font-bold text-textMain tabular-nums">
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
        </PanelCard>
      </div>

      {/* Leading-Edge Gene Inspector Drawer */}
      {selectedPathwayRow && (
        <div
          ref={leadingEdgeRef}
          className="bg-panel border border-borderMain shadow-xs rounded-lg p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-bold text-sm text-textMain flex items-center">
                Leading-Edge Genes:{" "}
                <span className="ml-1">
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
                  className="px-2 py-0.5 rounded bg-app text-textMain border border-borderMain hover:border-borderDark hover:bg-borderLight text-xs font-mono font-semibold transition-colors"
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
    </div>
  );
}
