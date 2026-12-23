"use client";

import { useState, useEffect, useMemo, useDeferredValue } from "react";
import Link from "next/link";
import Plot from "../components/ui/PlotlyChart";
import { themeColors } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import InfoTooltip from "../components/ui/InfoTooltip";
import DockedToolbar from "../components/ui/DockedToolbar";
import PanelCard from "../components/ui/PanelCard";
import RangeSliderField from "../components/ui/RangeSliderField";
import SegmentedControl from "../components/ui/SegmentedControl";
import ToolbarField from "../components/ui/ToolbarField";
import SearchableSelect from "../components/ui/SearchableSelect";
import SearchInput from "../components/ui/SearchInput";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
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


const VOLCANO_PLOT_CONFIG = { displayModeBar: true, responsive: true };
const VOLCANO_PLOT_STYLE = { width: "100%", height: "100%" };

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
  const deferredFcThreshold = useDeferredValue(fcThreshold);
  const deferredPadjThreshold = useDeferredValue(padjThreshold);
  const [hideZeros, setHideZeros] = useState(false);
  const [bottomTab, setBottomTab] = useState("table"); // "table" | "markers"
  const [tableSearch, setTableSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState("ALL"); // "ALL" | "UP" | "DOWN"
  const [sortConfig, setSortConfig] = useState({ key: "pvals", dir: "asc" });

  // Cached queries
  const { data: deMeta, isLoading: loadingDeMeta } = useAuxJsonQuery(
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

  // Parse all DEG rows once with dynamic significance classification (deferred so sliders stay 60fps)
  const degRows = useMemo(() => {
    if (!volcanoData?.names) return [];
    const rows = [];
    for (let i = 0; i < volcanoData.names.length; i++) {
      const name = volcanoData.names[i];
      const logfc = Number(volcanoData.logfc[i]);
      const pval = Math.max(Number(volcanoData.pvals[i]), 1e-300);
      let status = "NS";
      if (pval <= deferredPadjThreshold && logfc >= deferredFcThreshold)
        status = "UP";
      else if (pval <= deferredPadjThreshold && logfc <= -deferredFcThreshold)
        status = "DOWN";
      rows.push({
        name,
        logfc,
        pval,
        negLog10P: -Math.log10(pval),
        status,
      });
    }
    return rows;
  }, [volcanoData, deferredFcThreshold, deferredPadjThreshold]);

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
        ? themeColors.success
        : r.status === "DOWN"
          ? themeColors.danger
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

  useEffect(() => {
    if (!selectedAnnotation) return;
    try {
      sessionStorage.setItem("svk_active_color_category", selectedAnnotation);
    } catch {
      // ignore storage errors
    }
  }, [selectedAnnotation]);

  const negLog10Cutoff = -Math.log10(Math.max(deferredPadjThreshold, 1e-300));

  const volcanoLayout = useMemo(
    () => ({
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
        ...(deferredFcThreshold > 0
          ? [
              {
                type: "line",
                x0: deferredFcThreshold,
                x1: deferredFcThreshold,
                yref: "paper",
                y0: 0,
                y1: 1,
                line: { color: "#64748b", width: 1, dash: "dot" },
              },
              {
                type: "line",
                x0: -deferredFcThreshold,
                x1: -deferredFcThreshold,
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
    }),
    [negLog10Cutoff, deferredFcThreshold, volcanoAnnotations],
  );

  if (loadingDeMeta && !deMeta) {
    return (
      <TabLoadingScreen
        title="Loading Cell Type DE Analysis"
        subtitle="Fetching differential expression metadata and marker tables…"
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Toolbar */}
      <DockedToolbar>
        <ToolbarField
          label="Annotation / Clustering"
          tooltip={<InfoTooltip {...DE_TOOLTIPS.oneVsRest} />}
        >
          <select
            disabled={annotations.length <= 1}
            className="border border-borderMain px-2.5 h-8 rounded-md outline-none w-56 bg-panel text-textMain focus:border-borderDark text-xs font-medium disabled:opacity-60 disabled:bg-app disabled:cursor-not-allowed"
            value={selectedAnnotation}
            onChange={(e) => setSelectedAnnotation(e.target.value)}
          >
            {annotations.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </ToolbarField>

        <ToolbarField label="Target Cluster (vs Rest)">
          <select
            disabled={topGenesTable.length <= 1}
            className="border border-borderMain bg-panel text-textMain px-2.5 h-8 rounded-md outline-none w-44 focus:border-borderDark text-xs font-semibold disabled:opacity-60 disabled:bg-app disabled:cursor-not-allowed"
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
        </ToolbarField>

        {/* Threshold Sliders */}
        <div className="flex flex-wrap items-end gap-4 border-l border-borderMain pl-4">
          <RangeSliderField
            layout="stacked"
            label="Min |Log2FC|"
            tooltip={<InfoTooltip {...DE_TOOLTIPS.thresholds} />}
            value={fcThreshold}
            onChange={setFcThreshold}
            min={0}
            max={3}
            step={0.1}
            format={(v) => v.toFixed(1)}
            trackClassName="w-24"
          />

          <ToolbarField label="Max Adj. P">
            <select
              value={padjThreshold}
              onChange={(e) => setPadjThreshold(Number(e.target.value))}
              className="border border-borderMain bg-panel text-textMain px-2.5 h-8 rounded-md text-xs font-semibold outline-none focus:border-borderDark tabular-nums"
            >
              <option value={0.1}>0.10</option>
              <option value={0.05}>0.05</option>
              <option value={0.01}>0.01</option>
              <option value={0.001}>0.001</option>
              <option value={1e-5}>1e-5</option>
            </select>
          </ToolbarField>
        </div>

        {/* Live DEG KPI pills */}
        <div className="flex items-center gap-1.5 text-xs font-bold h-8 tabular-nums">
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-success-light text-success-dark">
            Up: {degCounts.up}
          </span>
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-danger-light text-danger-dark">
            Down: {degCounts.down}
          </span>
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-app border border-borderLight text-textMuted">
            NS: {degCounts.ns}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2 min-h-[32px]">
          <ToolbarActionButton
            onClick={() => downloadCsv(false)}
            disabled={!degRows.length}
          >
            Export CSV
          </ToolbarActionButton>
        </div>
      </DockedToolbar>

      {/* Scrollable Analytical Dashboard */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5 pb-16 flex flex-col gap-4">
      {/* Main Split Grid */}
      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-[540px]">
        {/* Left: Interactive Volcano */}
        <PanelCard
          className="w-full lg:w-[38%] min-h-[420px]"
          title={`Volcano Plot — Cluster ${selectedCluster} vs Rest`}
          tooltip={<InfoTooltip {...DE_TOOLTIPS.volcano} />}
          headerRight={
            <span className="text-[11px] text-textMuted">
              Click any dot → violin
            </span>
          }
          bodyClassName="p-3 flex-1 relative min-h-0"
        >
            {volcanoTraces ? (
              <Plot
                data={volcanoTraces}
                layout={volcanoLayout}
                config={VOLCANO_PLOT_CONFIG}
                useResizeHandler
                style={VOLCANO_PLOT_STYLE}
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
        </PanelCard>

        {/* Right: Violin + Tabbed DEG Table / Top Markers */}
        <div className="w-full lg:w-[62%] flex flex-col gap-4 min-h-0">
          {/* Top: Gene Violin */}
          <PanelCard
            className="h-[48%] min-h-[240px]"
            title="Gene Expression"
            tooltip={<InfoTooltip {...DE_TOOLTIPS.violin} />}
            badge={
              <div className="flex items-center gap-2">
                <SearchableSelect
                  options={availableGenes}
                  value={gene1}
                  onChange={setCustomGene1}
                  placeholder="Search gene..."
                />
                {violinSummary?.targetPct != null && (
                  <span className="text-[11px] font-semibold text-textMuted bg-panel border border-borderLight px-2 py-0.5 rounded tabular-nums">
                    Cluster {selectedCluster}:{" "}
                    <b className="text-textMain">{violinSummary.targetPct}%</b>{" "}
                    expr.
                  </span>
                )}
              </div>
            }
            headerRight={
              <>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-textMuted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideZeros}
                    onChange={(e) => setHideZeros(e.target.checked)}
                  />
                  Hide Zeros
                </label>
                {gene1 && (
                  <Link
                    href={buildMultiplexHref([gene1.original])}
                    className="px-2.5 h-7 inline-flex items-center text-[11px] font-semibold rounded-md bg-panel text-textMain border border-borderMain hover:border-borderDark hover:bg-app transition-colors"
                  >
                    Inspect in Multiplex →
                  </Link>
                )}
              </>
            }
            bodyClassName="p-2 flex-1 relative min-h-0"
          >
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
          </PanelCard>

          {/* Bottom: Tabbed Full DEG Table vs Top Markers per Cluster */}
          <PanelCard
            className="h-[52%] min-h-[250px]"
            headerLeft={
              <SegmentedControl
                variant="neutral"
                size="sm"
                role="tablist"
                value={bottomTab}
                onChange={setBottomTab}
                ariaLabel="DE bottom table view"
                options={[
                  {
                    id: "table",
                    label: `Full DEG Table (${filteredSortedTable.length})`,
                  },
                  { id: "markers", label: "Top Markers per Cluster" },
                ]}
              />
            }
            headerRight={
              bottomTab === "table" ? (
                <>
                  <SearchInput
                    value={tableSearch}
                    onChange={setTableSearch}
                    placeholder="Filter gene…"
                    size="sm"
                    className="w-36"
                  />
                  <SegmentedControl
                    size="sm"
                    value={directionFilter}
                    onChange={setDirectionFilter}
                    ariaLabel="Direction filter"
                    options={[
                      { id: "ALL", label: "ALL" },
                      { id: "UP", label: "UP" },
                      { id: "DOWN", label: "DOWN" },
                    ]}
                  />
                  <ToolbarActionButton
                    size="sm"
                    onClick={() => downloadCsv(true)}
                    disabled={!filteredSortedTable.length}
                  >
                    Filtered CSV
                  </ToolbarActionButton>
                </>
              ) : null
            }
            bodyClassName="flex-1 overflow-auto"
          >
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
                          className={`border-b border-borderLight cursor-pointer hover:bg-app ${
                            isActive ? "bg-app font-semibold" : ""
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
                                  ? "bg-success-light text-success-dark"
                                  : row.status === "DOWN"
                                    ? "bg-danger-light text-danger-dark"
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
                              className="text-[11px] font-semibold text-textMuted hover:text-textMain hover:underline"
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
                          className={`border-b border-borderLight cursor-pointer hover:bg-app ${
                            isSelected ? "bg-app" : ""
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
                                    className="px-2 py-0.5 rounded bg-app text-textMain border border-borderMain hover:border-borderDark hover:bg-borderLight font-mono text-[11px] transition-colors cursor-pointer"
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
          </PanelCard>
        </div>
      </div>
      </div>
    </div>
  );
}
