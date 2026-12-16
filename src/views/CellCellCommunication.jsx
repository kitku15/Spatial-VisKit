"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import * as d3 from "d3";
import { themeColors, largeColorPalette } from "../config/config";
import VitessceCCC from "../components/vitessce/VitessceCCC";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import ExportImageModal from "../components/ui/ExportImageModal";
import { downloadSvgAsPng } from "../utils/exportUtils";
import { resolveCategoryColor } from "../utils/colorUtils";
import { buildMultiplexHref } from "../utils/deepLinks";
import { tabInfo } from "../constants/infoHelper";
import { CCC_TOOLTIPS } from "../constants/analysisTooltips";
import { useDataset, useViewer } from "../providers/viewerContext";
import { useAuxJsonQuery, useGenesQuery } from "../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

function extractMeasuredGenes(interactionStr, geneSetLower) {
  if (!interactionStr || !geneSetLower?.size) return [];
  const tokens = String(interactionStr)
    .split(/[_\-^:+/ ]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const found = [];
  for (const tok of tokens) {
    const match = geneSetLower.get(tok.toLowerCase());
    if (match && !found.includes(match)) found.push(match);
  }
  return found.slice(0, 5);
}

export default function CellCellCommunication({
  n,
  r,
  embedding = "",
  customColors = {},
  datasetConfig,
}) {
  const { dataUrl } = useDataset();
  const { meta } = useViewer();
  const activeEmbedding = embedding || meta?.appliedEmbedding || "";
  const [vitessceViewMode, setVitessceViewMode] = useState("Spatial"); // "Spatial" | "UMAP" | "Both"
  const [isolatedCluster, setIsolatedCluster] = useState(null);
  const { data: edgesRaw } = useAuxJsonQuery(
    dataUrl,
    "aux_data/cpdb_edges.json",
  );
  const { data: microRaw } = useAuxJsonQuery(
    dataUrl,
    "aux_data/cpdb_microenvs.json",
  );
  const { data: genesData } = useGenesQuery(dataUrl);

  const rawData = useMemo(
    () => (Array.isArray(edgesRaw) ? edgesRaw : []),
    [edgesRaw],
  );
  const microenvsDict = useMemo(() => microRaw || {}, [microRaw]);

  const geneMapLower = useMemo(() => {
    const m = new Map();
    (genesData || []).forEach((g) =>
      m.set(g.original.toLowerCase(), g.original),
    );
    return m;
  }, [genesData]);

  // Global cell counts across microenvironments
  const globalCellCounts = useMemo(() => {
    const counts = {};
    Object.values(microenvsDict).forEach((envCounts) => {
      Object.entries(envCounts || {}).forEach(([cell, count]) => {
        counts[cell] = (counts[cell] || 0) + count;
      });
    });
    return counts;
  }, [microenvsDict]);

  const availableMicroenvs = useMemo(() => {
    const keys = Object.keys(microenvsDict).sort(
      (a, b) => Number(a) - Number(b),
    );
    return ["All", ...keys];
  }, [microenvsDict]);

  const availableCells = useMemo(() => {
    const cells = Array.from(
      new Set(rawData.flatMap((d) => [d.source, d.target])),
    ).sort();
    return ["All", ...cells];
  }, [rawData]);

  const maxStrength = useMemo(() => {
    if (!rawData.length) return 5;
    let m = 0;
    for (const d of rawData) {
      if (d.value > m) m = d.value;
    }
    return Math.max(1, Math.ceil(m * 10) / 10);
  }, [rawData]);

  // Deterministic, instant-update filter states
  const [viewMode, setViewMode] = useState("bubble"); // "bubble" | "chord" | "table"
  const [selectedMicroenv, setSelectedMicroenv] = useState("All");
  const [selectedSender, setSelectedSender] = useState("All");
  const [selectedReceiver, setSelectedReceiver] = useState("All");
  const [pairSearch, setPairSearch] = useState("");
  const [minCells, setMinCells] = useState(50);
  const [minStrength, setMinStrength] = useState(0);
  const [topN, setTopN] = useState(30);
  const [colorBy, setColorBy] = useState("Receiver");
  const [sortConfig, setSortConfig] = useState({ key: "value", dir: "desc" });
  const [selectedEdge, setSelectedEdge] = useState(null);

  const [exportModalState, setExportModalState] = useState({
    isOpen: false,
    defaultFilename: "chord_diagram",
    defaultBg: "#ffffff",
  });

  const d3Container = useRef(null);

  // Instant filtered & aggregated edges
  const filteredEdges = useMemo(() => {
    if (!rawData.length) return [];
    const q = pairSearch.trim().toLowerCase();

    const edgeMap = new Map();
    for (const d of rawData) {
      if (selectedSender !== "All" && d.source !== selectedSender) continue;
      if (selectedReceiver !== "All" && d.target !== selectedReceiver) continue;
      if (q && !d.interaction.toLowerCase().includes(q)) continue;

      const sCount =
        selectedMicroenv !== "All"
          ? microenvsDict[selectedMicroenv]?.[d.source] || 0
          : globalCellCounts[d.source] || 0;
      const tCount =
        selectedMicroenv !== "All"
          ? microenvsDict[selectedMicroenv]?.[d.target] || 0
          : globalCellCounts[d.target] || 0;

      if (sCount < minCells || tCount < minCells) continue;

      const key = `${d.source}|${d.target}|${d.interaction}`;
      if (!edgeMap.has(key)) {
        edgeMap.set(key, { ...d, value: 0 });
      }
      edgeMap.get(key).value += d.value;
    }

    let arr = Array.from(edgeMap.values()).filter(
      (e) => e.value >= minStrength,
    );
    arr.sort((a, b) => b.value - a.value);
    return arr;
  }, [
    rawData,
    selectedSender,
    selectedReceiver,
    selectedMicroenv,
    microenvsDict,
    globalCellCounts,
    minCells,
    minStrength,
    pairSearch,
  ]);

  const displayedEdges = useMemo(
    () => (topN === 0 ? filteredEdges : filteredEdges.slice(0, topN)),
    [filteredEdges, topN],
  );

  // Sync participating cell type colors with customColors across all filtered edges
  const cellColorMap = useMemo(() => {
    const names = Array.from(
      new Set(filteredEdges.flatMap((d) => [d.source, d.target])),
    ).sort();
    const primaryCat = datasetConfig?.primary_annotation || "";
    return names.map((name, i) => ({
      name,
      color: resolveCategoryColor(primaryCat, name, customColors, i),
    }));
  }, [filteredEdges, customColors, datasetConfig]);

  const cellColorLookup = useMemo(() => {
    const map = {};
    cellColorMap.forEach((c) => {
      map[c.name] = c.color;
    });
    return map;
  }, [cellColorMap]);

  const activeInteractions = useMemo(
    () => Array.from(new Set(displayedEdges.map((d) => d.interaction))).sort(),
    [displayedEdges],
  );

  const interactionColorScale = useMemo(
    () => d3.scaleOrdinal(largeColorPalette).domain(activeInteractions),
    [activeInteractions],
  );

  // Bubble Plot traces
  const bubblePlotConfig = useMemo(() => {
    if (!displayedEdges.length) return null;

    const pairs = displayedEdges.map((e) => `${e.source} → ${e.target}`);
    const interactions = displayedEdges.map((e) => e.interaction);
    const values = displayedEdges.map((e) => e.value);
    const maxV = Math.max(...values, 0.1);
    const sizes = values.map((v) => 8 + (v / maxV) * 16);
    const hover = displayedEdges.map(
      (e) =>
        `<b>${e.interaction}</b><br>${e.source} → ${e.target}<br>Strength: ${e.value.toFixed(3)}<br><i>Click to inspect</i>`,
    );

    return {
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: pairs,
          y: interactions,
          customdata: displayedEdges.map((_, i) => i),
          text: hover,
          hoverinfo: "text",
          marker: {
            size: sizes,
            color: values,
            colorscale: "Viridis",
            showscale: true,
            colorbar: { title: "Strength", thickness: 12, len: 0.75 },
            line: { color: "#1e293b", width: 1 },
          },
        },
      ],
      layout: {
        autosize: true,
        margin: { l: 190, r: 20, t: 15, b: 90 },
        paper_bgcolor: themeColors.paper,
        plot_bgcolor: themeColors.paper,
        font: { color: themeColors.label, size: 11 },
        xaxis: {
          title: "Sender → Receiver",
          tickangle: 40,
          automargin: true,
          gridcolor: themeColors.stroke,
        },
        yaxis: {
          automargin: true,
          autorange: "reversed",
          gridcolor: themeColors.stroke,
        },
      },
    };
  }, [displayedEdges]);

  // Sorted table rows
  const sortedTableEdges = useMemo(() => {
    const arr = [...filteredEdges];
    const mult = sortConfig.dir === "asc" ? 1 : -1;
    arr.sort((a, b) => {
      if (sortConfig.key === "source")
        return a.source.localeCompare(b.source) * mult;
      if (sortConfig.key === "target")
        return a.target.localeCompare(b.target) * mult;
      if (sortConfig.key === "interaction") {
        return a.interaction.localeCompare(b.interaction) * mult;
      }
      return (a.value - b.value) * mult;
    });
    return arr;
  }, [filteredEdges, sortConfig]);

  const toggleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "value" ? "desc" : "asc" },
    );
  };

  const exportCsv = () => {
    if (!sortedTableEdges.length) return;
    let csv = "Sender,Receiver,Ligand_Receptor,Strength\n";
    for (const e of sortedTableEdges) {
      csv += `"${e.source}","${e.target}","${e.interaction}",${e.value}\n`;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CCC_${selectedMicroenv}_${selectedSender}_to_${selectedReceiver}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Render D3 Chord when in Chord mode
  useEffect(() => {
    if (viewMode !== "chord" || !d3Container.current) return;

    const container = d3.select(d3Container.current);
    container.selectAll("*").remove();

    if (displayedEdges.length === 0) {
      container
        .append("div")
        .attr(
          "class",
          "flex h-full items-center justify-center text-textMuted text-sm",
        )
        .text("No interactions match the current filters.");
      return;
    }

    const width = 560;
    const height = 560;
    const innerRadius = Math.min(width, height) * 0.5 - 32;
    const outerRadius = innerRadius + 15;

    const names = cellColorMap.map((c) => c.name);
    const index = new Map(names.map((name, i) => [name, i]));
    const matrix = Array.from(index, () => new Array(names.length).fill(0));
    const interactionMap = new Map();

    for (const { source, target, interaction, value } of displayedEdges) {
      const sIdx = index.get(source);
      const tIdx = index.get(target);
      if (sIdx === undefined || tIdx === undefined) continue;
      matrix[sIdx][tIdx] += value;
      const key = `${sIdx}-${tIdx}`;
      if (!interactionMap.has(key)) interactionMap.set(key, []);
      interactionMap.get(key).push({ interaction, value, source, target });
    }

    interactionMap.forEach((arr) => arr.sort((a, b) => b.value - a.value));

    const chord = d3
      .chordDirected()
      .padAngle(12 / innerRadius)
      .sortSubgroups(d3.descending)
      .sortChords(d3.descending);
    const chords = chord(matrix);

    const splitChords = [];
    chords.forEach((d) => {
      const sIdx = d.source.index;
      const tIdx = d.target.index;
      const interactions = interactionMap.get(`${sIdx}-${tIdx}`) || [];
      let currS = d.source.startAngle;
      let currT = d.target.startAngle;
      const sRange = d.source.endAngle - d.source.startAngle;
      const tRange = d.target.endAngle - d.target.startAngle;

      interactions.forEach((intx) => {
        const prop = d.source.value > 0 ? intx.value / d.source.value : 0;
        const sStep = sRange * prop;
        const tStep = tRange * prop;
        splitChords.push({
          source: {
            index: sIdx,
            startAngle: currS,
            endAngle: currS + sStep,
            value: intx.value,
          },
          target: {
            index: tIdx,
            startAngle: currT,
            endAngle: currT + tStep,
            value: intx.value,
          },
          interaction: intx.interaction,
          sourceName: intx.source,
          targetName: intx.target,
        });
        currS += sStep;
        currT += tStep;
      });
    });

    const arc = d3.arc().innerRadius(innerRadius).outerRadius(outerRadius);
    const ribbon = d3
      .ribbonArrow()
      .radius(innerRadius - 0.5)
      .padAngle(1 / innerRadius);

    const colorForIdx = (idx) =>
      cellColorLookup[names[idx]] ||
      largeColorPalette[idx % largeColorPalette.length];

    const svg = container
      .append("svg")
      .attr("width", "100%")
      .attr("height", "100%")
      .attr("viewBox", [-width / 2, -height / 2, width, height])
      .attr(
        "style",
        "max-width: 100%; max-height: 100%; margin: auto; display: block;",
      );

    svg
      .append("g")
      .attr("fill-opacity", 0.8)
      .selectAll("path")
      .data(splitChords)
      .join("path")
      .attr("d", ribbon)
      .attr("fill", (d) => {
        if (colorBy === "Receiver") return colorForIdx(d.target.index);
        if (colorBy === "Sender") return colorForIdx(d.source.index);
        return interactionColorScale(d.interaction);
      })
      .attr("stroke", themeColors.stroke)
      .attr("stroke-width", 0.8)
      .style("mix-blend-mode", "multiply")
      .style("cursor", "pointer")
      .on("click", (_, d) => {
        setSelectedEdge({
          source: d.sourceName,
          target: d.targetName,
          interaction: d.interaction,
          value: d.source.value,
        });
      })
      .append("title")
      .text(
        (d) =>
          `${d.sourceName} → ${d.targetName}\nPair: ${d.interaction}\nStrength: ${d.source.value.toFixed(2)}\n(Click to inspect in Multiplex)`,
      );

    const g = svg.append("g").selectAll("g").data(chords.groups).join("g");
    g.append("path")
      .attr("d", arc)
      .attr("fill", (d) => colorForIdx(d.index))
      .attr("stroke", themeColors.stroke);

    g.append("title").text(
      (d) =>
        `${names[d.index]}\nOutgoing: ${d3.sum(matrix[d.index]).toFixed(2)}\nIncoming: ${d3.sum(matrix, (row) => row[d.index]).toFixed(2)}`,
    );

    return () => container.selectAll("*").remove();
  }, [
    viewMode,
    displayedEdges,
    colorBy,
    interactionColorScale,
    cellColorMap,
    cellColorLookup,
  ]);

  const swapSenderReceiver = () => {
    const s = selectedSender;
    setSelectedSender(selectedReceiver);
    setSelectedReceiver(s);
  };

  const selectedEdgeGenes = useMemo(
    () =>
      selectedEdge
        ? extractMeasuredGenes(selectedEdge.interaction, geneMapLower)
        : [],
    [selectedEdge, geneMapLower],
  );

  return (
    <div className="p-6 flex flex-col gap-4 h-full bg-app overflow-y-auto">
      {/* Top Filter Toolbar (Instant Updates) */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap items-end gap-x-3 gap-y-3">
        <label className="flex flex-col gap-1 min-w-[115px]">
          <span className="text-[11px] font-bold tracking-wide text-textMuted uppercase flex items-center h-4">
            Microenv
            <InfoTooltip {...CCC_TOOLTIPS.microenv} />
          </span>
          <select
            className="border border-borderMain px-2.5 h-9 rounded text-xs outline-none bg-panel text-textMain focus:border-primary"
            value={selectedMicroenv}
            onChange={(e) => setSelectedMicroenv(e.target.value)}
          >
            {availableMicroenvs.map((m) => (
              <option key={m} value={m}>
                {m === "All" ? "All Regions" : `Region ${m}`}
              </option>
            ))}
          </select>
        </label>

        {/* Directed Sender -> Receiver */}
        <div className="flex flex-wrap items-end gap-1.5 border-l border-borderMain pl-3">
          <label className="flex flex-col gap-1 min-w-[110px]">
            <span className="text-[11px] font-bold tracking-wide text-textMuted uppercase flex items-center h-4">
              Sender
              <InfoTooltip {...CCC_TOOLTIPS.senderReceiver} />
            </span>
            <select
              className="border border-borderMain px-2.5 h-9 rounded text-xs outline-none bg-panel text-textMain focus:border-primary"
              value={selectedSender}
              onChange={(e) => setSelectedSender(e.target.value)}
            >
              {availableCells.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={swapSenderReceiver}
            title="Swap Sender and Receiver"
            className="h-9 px-2 rounded border border-borderMain bg-app text-xs font-bold text-textMain hover:border-primary hover:text-primary"
          >
            ⇄
          </button>

          <label className="flex flex-col gap-1 min-w-[110px]">
            <span className="text-[11px] font-bold tracking-wide text-textMuted uppercase flex items-center h-4">
              Receiver
            </span>
            <select
              className="border border-borderMain px-2.5 h-9 rounded text-xs outline-none bg-panel text-textMain focus:border-primary"
              value={selectedReceiver}
              onChange={(e) => setSelectedReceiver(e.target.value)}
            >
              {availableCells.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Pair Search + Thresholds */}
        <label className="flex flex-col gap-1 min-w-[150px]">
          <span className="text-[11px] font-bold tracking-wide text-textMuted uppercase flex items-center h-4">
            Search L–R Pair
          </span>
          <input
            type="text"
            value={pairSearch}
            onChange={(e) => setPairSearch(e.target.value)}
            placeholder="e.g. COL1A1, CD44..."
            className="border border-borderMain px-2.5 h-9 rounded text-xs bg-panel text-textMain outline-none focus:border-primary"
          />
        </label>

        <div className="flex flex-wrap items-end gap-3 border-l border-borderMain pl-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold tracking-wide text-textMuted uppercase flex items-center h-4">
              Min Strength:{" "}
              <b className="text-textMain ml-1">{minStrength.toFixed(1)}</b>
              <InfoTooltip {...CCC_TOOLTIPS.strength} />
            </span>
            <div className="h-9 flex items-center">
              <input
                type="range"
                min="0"
                max={maxStrength}
                step="0.1"
                value={minStrength}
                onChange={(e) => setMinStrength(Number(e.target.value))}
                className="w-24 accent-primary cursor-pointer"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold tracking-wide text-textMuted uppercase flex items-center h-4">
              Min Cells
            </span>
            <input
              type="number"
              min="0"
              value={minCells}
              onChange={(e) => setMinCells(Number(e.target.value))}
              className="border border-borderMain px-2 h-9 w-16 rounded text-xs bg-panel text-textMain outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold tracking-wide text-textMuted uppercase flex items-center h-4">
              Top N
            </span>
            <select
              value={topN}
              onChange={(e) => setTopN(Number(e.target.value))}
              className="border border-borderMain px-2 h-9 rounded text-xs bg-panel text-textMain outline-none"
            >
              <option value={20}>Top 20</option>
              <option value={30}>Top 30</option>
              <option value={50}>Top 50</option>
              <option value={100}>Top 100</option>
              <option value={0}>All ({filteredEdges.length})</option>
            </select>
          </label>
        </div>

        <div className="ml-auto flex items-center gap-2 min-h-[36px]">
          <button
            type="button"
            onClick={exportCsv}
            disabled={!sortedTableEdges.length}
            className="px-3 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary transition disabled:opacity-40"
          >
            Export CSV
          </button>
          <InfoModal title={tabInfo.ccc.title} content={tabInfo.ccc.content} />
        </div>
      </div>

      {/* Main Split Container */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex-1 flex flex-col min-h-[560px]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded border border-borderMain overflow-hidden text-xs font-bold">
              {[
                { id: "bubble", label: "Bubble Plot" },
                { id: "chord", label: "Chord Diagram" },
                { id: "table", label: `Table (${filteredEdges.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`px-3 py-1.5 transition ${
                    viewMode === tab.id
                      ? "bg-primary text-textInverse"
                      : "bg-app text-textMuted hover:bg-borderLight"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <InfoTooltip {...CCC_TOOLTIPS.views} />
          </div>

          {viewMode === "chord" && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Chord color mode"
                value={colorBy}
                onChange={(e) => setColorBy(e.target.value)}
                className="border border-borderMain px-2 h-8 rounded text-xs bg-app text-textMain outline-none"
              >
                <option value="Receiver">Color by Receiver</option>
                <option value="Sender">Color by Sender</option>
                <option value="Interaction">Color by L–R Pair</option>
              </select>
              <button
                type="button"
                onClick={() => setExportModalState({ isOpen: true })}
                className="px-3 h-8 text-xs font-bold text-textMain bg-app border border-borderMain rounded hover:border-primary hover:text-primary"
              >
                Export PNG
              </button>
            </div>
          )}

          {selectedEdge && (
            <div className="flex items-center gap-2 bg-primary-light border border-primary/40 px-3 py-1 rounded text-xs">
              <span className="font-bold text-primary-dark">
                {selectedEdge.source} → {selectedEdge.target}:{" "}
                {selectedEdge.interaction} ({selectedEdge.value.toFixed(2)})
              </span>
              {selectedEdgeGenes.length > 0 && (
                <Link
                  href={buildMultiplexHref(selectedEdgeGenes)}
                  className="px-2 py-0.5 rounded bg-primary text-textInverse font-bold hover:bg-primary-dark"
                >
                  Inspect {selectedEdgeGenes.join(" + ")} in Multiplex →
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelectedEdge(null)}
                className="text-textMuted hover:text-danger font-bold"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 w-full flex flex-col lg:flex-row gap-4 min-h-0">
          {/* Left Panel: Bubble / Chord / Table */}
          <div className="flex-1 flex flex-col min-w-0 border border-borderLight rounded relative bg-panel overflow-hidden">
            {viewMode === "bubble" && (
              <div className="flex-1 p-2 min-h-[420px]">
                {bubblePlotConfig ? (
                  <Plot
                    data={bubblePlotConfig.traces}
                    layout={bubblePlotConfig.layout}
                    useResizeHandler
                    style={{ width: "100%", height: "100%" }}
                    config={{ displayModeBar: true, responsive: true }}
                    onClick={(ev) => {
                      const idx = ev?.points?.[0]?.customdata;
                      if (typeof idx === "number" && displayedEdges[idx]) {
                        setSelectedEdge(displayedEdges[idx]);
                      }
                    }}
                  />
                ) : (
                  <div className="flex flex-col h-full items-center justify-center text-textMuted text-sm gap-1.5 p-6 text-center">
                    <span>No interactions match the current filters.</span>
                    {minCells > 0 && rawData.length > 0 && (
                      <span className="text-xs text-warning-dark font-medium">
                        Tip: <b>Min Cells</b> is currently set to{" "}
                        <b>{minCells}</b> — try lowering it to inspect smaller
                        cell populations or microenvironments.
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {viewMode === "chord" && (
              <>
                <div className="flex-1 relative flex items-center justify-center p-3 min-h-[340px]">
                  <ExportImageModal
                    isOpen={exportModalState.isOpen}
                    onClose={() =>
                      setExportModalState((prev) => ({
                        ...prev,
                        isOpen: false,
                      }))
                    }
                    defaultFilename={`chord_diagram_${selectedSender}_${selectedReceiver}`}
                    defaultBg="#ffffff"
                    allowLegend={true}
                    onExport={(settings) => {
                      const cellMapObj = cellColorMap.reduce(
                        (acc, c) => ({ ...acc, [c.name]: c.color }),
                        {},
                      );
                      downloadSvgAsPng({
                        svgNode: d3Container.current?.querySelector("svg"),
                        filename: settings.filename,
                        bgColor: settings.bgColor,
                        scaleMultiplier: settings.scale,
                        includeLegend: settings.includeLegend,
                        legends: [
                          { title: `Cell Types (${colorBy})`, map: cellMapObj },
                        ],
                      });
                      setExportModalState((prev) => ({
                        ...prev,
                        isOpen: false,
                      }));
                    }}
                  />
                  <div
                    ref={d3Container}
                    className="w-full h-full flex items-center justify-center"
                  />
                </div>
              </>
            )}

            {viewMode === "table" && (
              <div className="flex-1 overflow-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-app sticky top-0 border-b border-borderMain z-10">
                    <tr>
                      <th
                        className="px-3 py-2 cursor-pointer hover:text-primary"
                        onClick={() => toggleSort("source")}
                      >
                        Sender
                      </th>
                      <th
                        className="px-3 py-2 cursor-pointer hover:text-primary"
                        onClick={() => toggleSort("target")}
                      >
                        Receiver
                      </th>
                      <th
                        className="px-3 py-2 cursor-pointer hover:text-primary"
                        onClick={() => toggleSort("interaction")}
                      >
                        Ligand–Receptor Pair
                      </th>
                      <th
                        className="px-3 py-2 cursor-pointer hover:text-primary text-right"
                        onClick={() => toggleSort("value")}
                      >
                        Strength
                      </th>
                      <th className="px-3 py-2 text-right">Spatial Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTableEdges.slice(0, 300).map((e, i) => {
                      const genes = extractMeasuredGenes(
                        e.interaction,
                        geneMapLower,
                      );
                      return (
                        <tr
                          key={`${e.source}-${e.target}-${e.interaction}-${i}`}
                          onClick={() => setSelectedEdge(e)}
                          className="border-b border-borderLight cursor-pointer hover:bg-primary-light/40"
                        >
                          <td className="px-3 py-1.5 font-semibold text-textMain">
                            {e.source}
                          </td>
                          <td className="px-3 py-1.5 font-semibold text-textMain">
                            {e.target}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-textMain">
                            {e.interaction}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono font-bold text-primary">
                            {e.value.toFixed(3)}
                          </td>
                          <td
                            className="px-3 py-1.5 text-right"
                            onClick={(ev) => ev.stopPropagation()}
                          >
                            {genes.length > 0 ? (
                              <Link
                                href={buildMultiplexHref(genes)}
                                className="text-[11px] font-bold text-primary hover:underline"
                              >
                                Multiplex →
                              </Link>
                            ) : (
                              <span className="text-[11px] text-textMuted">
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right Panel: Spatial / UMAP Context (VitessceCCC) */}
          <div className="flex-1 min-w-0 min-h-[420px] border border-borderLight rounded overflow-hidden flex flex-col">
            <div className="bg-app border-b border-borderLight px-3 py-1.5 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-bold text-textMain">
                Spatial &amp; UMAP Context
              </span>
              <div className="inline-flex rounded border border-borderMain overflow-hidden text-[11px] font-bold">
                {["Spatial", "UMAP", "Both"].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setVitessceViewMode(m)}
                    className={`px-2.5 py-0.5 transition ${
                      vitessceViewMode === m
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMuted hover:bg-borderLight"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1 min-h-0 relative">
              <VitessceCCC
                n={n}
                r={r}
                embedding={activeEmbedding}
                viewMode={vitessceViewMode}
                selectedMicroenv={selectedMicroenv}
                cellColorMap={cellColorMap}
                isolatedCluster={isolatedCluster}
                datasetConfig={datasetConfig}
              />
            </div>
          </div>
        </div>

        {/* Always-Visible Cluster Color Legend (clickable to isolate a cluster in Vitessce) */}
        {cellColorMap.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-borderLight flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide mr-1">
              Cluster Colors ({cellColorMap.length}) — click to isolate:
            </span>
            {isolatedCluster && (
              <button
                type="button"
                onClick={() => setIsolatedCluster(null)}
                className="text-[11px] font-bold px-2 py-0.5 rounded bg-primary text-textInverse hover:opacity-90 transition"
              >
                Show All
              </button>
            )}
            {cellColorMap.map((c) => {
              const isIso = isolatedCluster === c.name;
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setIsolatedCluster(isIso ? null : c.name)}
                  className={`flex items-center gap-1.5 text-xs px-2 py-0.5 rounded border transition cursor-pointer ${
                    isIso
                      ? "bg-primary/15 border-primary text-primary font-bold ring-1 ring-primary"
                      : isolatedCluster
                        ? "bg-app border-borderLight text-textMuted opacity-55 hover:opacity-100"
                        : "bg-app border-borderLight text-textMain hover:border-primary"
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="font-semibold">{c.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
