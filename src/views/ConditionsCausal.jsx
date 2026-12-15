"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import * as d3 from "d3";
import { themeColors } from "../config/config";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import { downloadSvgAsPng } from "../utils/exportUtils";
import { buildMultiplexHref } from "../utils/deepLinks";
import { tabInfo } from "../constants/infoHelper";
import { CAUSAL_CCC_TOOLTIPS } from "../constants/analysisTooltips";
import { useDataset } from "../providers/viewerContext";
import { useAuxJsonQuery } from "../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

export default function ConditionsCausal() {
  const { dataUrl } = useDataset();
  const {
    data: metadata = null,
    isLoading: loadingMeta,
    isError: metaError,
  } = useAuxJsonQuery(dataUrl, "aux_data/causal_ccc/causal_metadata.json", {
    retry: false,
  });

  const [selectedComparison, setSelectedComparison] = useState("");
  const [selectedSource, setSelectedSource] = useState("");
  const [selectedTarget, setSelectedTarget] = useState("");

  // Statistical filters & interactive highlight state
  const [maxPval, setMaxPval] = useState(0.05);
  const [minAbsStat, setMinAbsStat] = useState(0);
  const [nodeSearch, setNodeSearch] = useState("");
  const [focusedNodeId, setFocusedNodeId] = useState(null);
  const [selectedLrPair, setSelectedLrPair] = useState(null);
  const [freezeLayout, setFreezeLayout] = useState(false);

  const d3Container = useRef(null);
  const zoomResetRef = useRef(null);
  const simulationRef = useRef(null);
  const freezeLayoutRef = useRef(freezeLayout);

  useEffect(() => {
    freezeLayoutRef.current = freezeLayout;
    const sim = simulationRef.current;
    if (!sim) return;
    if (freezeLayout) {
      sim.stop();
    } else {
      sim.alpha(0.3).restart();
    }
  }, [freezeLayout]);

  const availableComparisons = useMemo(
    () => (metadata ? Object.keys(metadata).sort() : []),
    [metadata],
  );

  useEffect(() => {
    if (!metadata || availableComparisons.length === 0 || selectedComparison) {
      return;
    }
    const firstComp = availableComparisons[0];
    setSelectedComparison(firstComp);
    const pairs = metadata[firstComp] || [];
    const sources = Array.from(new Set(pairs.map((p) => p.source))).sort();
    if (sources.length > 0) {
      setSelectedSource(sources[0]);
      const targets = Array.from(
        new Set(
          pairs.filter((p) => p.source === sources[0]).map((p) => p.target),
        ),
      ).sort();
      if (targets.length > 0) setSelectedTarget(targets[0]);
    }
  }, [metadata, availableComparisons, selectedComparison]);

  const availableSources = useMemo(() => {
    if (!metadata || !selectedComparison) return [];
    const pairsForComp = metadata[selectedComparison] || [];
    return Array.from(new Set(pairsForComp.map((p) => p.source))).sort();
  }, [metadata, selectedComparison]);

  const effectiveSource = availableSources.includes(selectedSource)
    ? selectedSource
    : availableSources[0] || "";

  const availableTargets = useMemo(() => {
    if (!metadata || !selectedComparison || !effectiveSource) return [];
    const pairsForComp = metadata[selectedComparison] || [];
    return Array.from(
      new Set(
        pairsForComp
          .filter((p) => p.source === effectiveSource)
          .map((p) => p.target),
      ),
    ).sort();
  }, [metadata, selectedComparison, effectiveSource]);

  const effectiveTarget = availableTargets.includes(selectedTarget)
    ? selectedTarget
    : availableTargets[0] || "";

  const pairInfo = useMemo(() => {
    if (
      !metadata ||
      !selectedComparison ||
      !effectiveSource ||
      !effectiveTarget
    ) {
      return null;
    }
    return metadata[selectedComparison]?.find(
      (p) => p.source === effectiveSource && p.target === effectiveTarget,
    );
  }, [metadata, selectedComparison, effectiveSource, effectiveTarget]);

  const { data: causalData = null } = useAuxJsonQuery(
    dataUrl,
    pairInfo?.file ? `aux_data/causal_ccc/${pairInfo.file}` : "",
    { enabled: Boolean(pairInfo?.file), retry: false },
  );

  const networkNodeIds = useMemo(() => {
    const ids = new Set();
    for (const n of causalData?.network?.nodes || []) {
      if (n?.id) ids.add(n.id);
    }
    return ids;
  }, [causalData]);

  const filteredLrs = useMemo(() => {
    if (!causalData?.lr_interactions?.length) return [];
    const q = nodeSearch.trim().toLowerCase();
    return causalData.lr_interactions.filter((d) => {
      if (d.pval > maxPval) return false;
      if (Math.abs(d.stat) < minAbsStat) return false;
      if (
        q &&
        !d.ligand.toLowerCase().includes(q) &&
        !d.receptor.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [causalData, maxPval, minAbsStat, nodeSearch]);

  const filteredTfs = useMemo(() => {
    if (!causalData?.tf_activities?.length) return [];
    const q = nodeSearch.trim().toLowerCase();
    return [...causalData.tf_activities]
      .filter((d) => {
        if (Math.abs(d.stat) < minAbsStat) return false;
        if (q && !d.tf.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Math.abs(b.stat) - Math.abs(a.stat))
      .slice(0, 20);
  }, [causalData, minAbsStat, nodeSearch]);

  const lrPlotData = useMemo(() => {
    if (!filteredLrs.length) return null;
    return [
      {
        x: filteredLrs.map((d) => d.ligand),
        y: filteredLrs.map((d) => d.receptor),
        customdata: filteredLrs.map((_, i) => i),
        mode: "markers",
        type: "scatter",
        text: filteredLrs.map(
          (d) =>
            `<b>${d.ligand} → ${d.receptor}</b><br>${d.source} → ${d.target}<br>Wald Stat: ${d.stat.toFixed(2)}<br>P-val: ${d.pval.toExponential(2)}<br><i>Click to highlight in network</i>`,
        ),
        hoverinfo: "text",
        marker: {
          size: filteredLrs.map((d) =>
            Math.min(Math.max(-Math.log10(Math.max(d.pval, 1e-10)) * 3, 6), 20),
          ),
          color: filteredLrs.map((d) => d.stat),
          colorscale: "RdBu",
          reversescale: true,
          showscale: true,
          colorbar: { title: "Wald", thickness: 12 },
          line: { width: 1, color: themeColors.stroke },
        },
      },
    ];
  }, [filteredLrs]);

  const tfPlotData = useMemo(() => {
    if (!filteredTfs.length) return null;
    const x = filteredTfs.map((d) => d.stat);
    const y = filteredTfs.map((d) => d.tf);
    return [
      {
        x,
        y,
        type: "bar",
        orientation: "h",
        marker: {
          color: x.map((val) =>
            val > 0 ? themeColors.danger : themeColors.primary,
          ),
        },
        text: x.map((val) => val.toFixed(2)),
        textposition: "auto",
        hoverinfo: "y+text",
      },
    ];
  }, [filteredTfs]);

  const exportCsv = () => {
    if (!causalData) return;
    let csv = "Category,Source_or_TF,Target_or_Receptor,Wald_Stat,P_Val\n";
    filteredLrs.forEach((d) => {
      csv += `LR,${d.ligand},${d.receptor},${d.stat},${d.pval}\n`;
    });
    filteredTfs.forEach((d) => {
      csv += `TF,${d.tf},,${d.stat},\n`;
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Causal_CCC_${selectedComparison}_${effectiveSource}_to_${effectiveTarget}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Render D3 Force-Directed Causal Graph
  useEffect(() => {
    if (!causalData || !d3Container.current) return;

    const container = d3.select(d3Container.current);
    container.selectAll("*").remove();

    if (!causalData.network?.nodes?.length) {
      container
        .append("div")
        .attr(
          "class",
          "flex h-full items-center justify-center text-textMuted text-sm",
        )
        .text("No intracellular network data available.");
      return;
    }

    const width = d3Container.current.clientWidth || 600;
    const height = d3Container.current.clientHeight || 500;

    const nodes = causalData.network.nodes.map((d) => ({ ...d }));
    const links = causalData.network.edges.map((d) => ({ ...d }));

    // Highlight neighbors of focusedNodeId or nodeSearch (only if node exists in network)
    const nodeIdSet = new Set(nodes.map((n) => n.id));
    const validFocused =
      focusedNodeId && nodeIdSet.has(focusedNodeId) ? focusedNodeId : null;
    const activeFocus =
      validFocused ||
      (nodeSearch.trim()
        ? nodes.find((n) =>
            n.id.toLowerCase().includes(nodeSearch.trim().toLowerCase()),
          )?.id || null
        : null);

    const connectedSet = new Set();
    if (activeFocus) {
      connectedSet.add(activeFocus);
      links.forEach((l) => {
        const s = typeof l.source === "object" ? l.source.id : l.source;
        const t = typeof l.target === "object" ? l.target.id : l.target;
        if (s === activeFocus || t === activeFocus) {
          connectedSet.add(s);
          connectedSet.add(t);
        }
      });
    }

    const svg = container
      .append("svg")
      .attr("width", "100%")
      .attr("height", "100%")
      .attr("viewBox", [0, 0, width, height]);

    const g = svg.append("g");
    const zoom = d3
      .zoom()
      .on("zoom", (event) => g.attr("transform", event.transform));
    svg.call(zoom);
    zoomResetRef.current = () =>
      svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity);

    svg
      .append("defs")
      .selectAll("marker")
      .data(["activation", "inhibition", "unknown"])
      .join("marker")
      .attr("id", (d) => `arrow-${d}`)
      .attr("viewBox", "0 -5 10 10")
      .attr("refX", 18)
      .attr("refY", 0)
      .attr("markerWidth", 6)
      .attr("markerHeight", 6)
      .attr("orient", "auto")
      .append("path")
      .attr("fill", (d) => {
        if (d === "activation") return themeColors.neutral;
        if (d === "inhibition") return themeColors.danger;
        return themeColors.textMuted;
      })
      .attr("d", (d) =>
        d === "inhibition" ? "M0,-5L2,-5L2,5L0,5" : "M0,-5L10,0L0,5",
      );

    const simulation = d3
      .forceSimulation(nodes)
      .force(
        "link",
        d3
          .forceLink(links)
          .id((d) => d.id)
          .distance(55),
      )
      .force("charge", d3.forceManyBody().strength(-210))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collide", d3.forceCollide().radius(22));

    if (freezeLayoutRef.current) {
      simulation.stop();
      for (let i = 0; i < 120; i++) simulation.tick();
    }
    simulationRef.current = simulation;

    const link = g
      .append("g")
      .selectAll("line")
      .data(links)
      .join("line")
      .attr("stroke", (d) =>
        d.sign > 0
          ? themeColors.neutral
          : d.sign < 0
            ? themeColors.danger
            : themeColors.textMuted,
      )
      .attr("stroke-width", (d) => {
        if (!activeFocus) return 2;
        const s = typeof d.source === "object" ? d.source.id : d.source;
        const t = typeof d.target === "object" ? d.target.id : d.target;
        return s === activeFocus || t === activeFocus ? 3 : 1;
      })
      .attr("stroke-opacity", (d) => {
        if (!activeFocus) return 0.85;
        const s = typeof d.source === "object" ? d.source.id : d.source;
        const t = typeof d.target === "object" ? d.target.id : d.target;
        return s === activeFocus || t === activeFocus ? 1 : 0.15;
      })
      .attr("stroke-dasharray", (d) => (d.sign < 0 ? "4,4" : "none"))
      .attr("marker-end", (d) =>
        d.sign > 0
          ? "url(#arrow-activation)"
          : d.sign < 0
            ? "url(#arrow-inhibition)"
            : "url(#arrow-unknown)",
      );

    const nodeColor = (type) => {
      if (type === "Receptor") return themeColors.success;
      if (type === "TF") return themeColors.info;
      return themeColors.neutral;
    };

    const node = g
      .append("g")
      .selectAll("g")
      .data(nodes)
      .join("g")
      .style("cursor", "pointer")
      .on("click", (_, d) => {
        setFocusedNodeId((prev) => (prev === d.id ? null : d.id));
      })
      .call(
        d3
          .drag()
          .on("start", (event, d) => {
            if (!event.active && !freezeLayoutRef.current)
              simulation.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on("drag", (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on("end", (event, d) => {
            if (!event.active && !freezeLayoutRef.current)
              simulation.alphaTarget(0);
            if (!freezeLayoutRef.current) {
              d.fx = null;
              d.fy = null;
            }
          }),
      );

    node
      .append("circle")
      .attr("r", (d) => (d.id === activeFocus ? 11 : 8))
      .attr("fill", (d) => nodeColor(d.type))
      .attr("fill-opacity", (d) =>
        !activeFocus || connectedSet.has(d.id) ? 1 : 0.2,
      )
      .attr("stroke", (d) =>
        d.id === activeFocus ? "#0f172a" : themeColors.paper,
      )
      .attr("stroke-width", (d) => (d.id === activeFocus ? 2.5 : 1.5));

    node
      .append("text")
      .text((d) => d.id)
      .attr("x", 12)
      .attr("y", 3)
      .attr("font-size", "10px")
      .attr("font-weight", (d) => (d.id === activeFocus ? "bold" : "normal"))
      .attr("fill", themeColors.label)
      .attr("fill-opacity", (d) =>
        !activeFocus || connectedSet.has(d.id) ? 1 : 0.25,
      )
      .style("pointer-events", "none");

    const updatePositions = () => {
      link
        .attr("x1", (d) => d.source.x)
        .attr("y1", (d) => d.source.y)
        .attr("x2", (d) => d.target.x)
        .attr("y2", (d) => d.target.y);
      node.attr("transform", (d) => `translate(${d.x},${d.y})`);
    };

    simulation.on("tick", updatePositions);
    if (freezeLayoutRef.current) updatePositions();

    return () => {
      simulation.stop();
      if (simulationRef.current === simulation) simulationRef.current = null;
    };
  }, [causalData, focusedNodeId, nodeSearch]);

  if (loadingMeta) {
    return (
      <div className="p-6 text-textMuted flex items-center justify-center h-full">
        Loading Causal Network Data...
      </div>
    );
  }

  // Graceful empty state when causal_metadata.json is missing or {}
  if (metaError || !metadata || availableComparisons.length === 0) {
    return (
      <div className="p-6 flex flex-col gap-4 h-full bg-app">
        <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex items-center justify-between">
          <h2 className="text-lg font-bold text-textMain flex items-center">
            Conditions CCC (Causal Signaling Networks)
            <InfoTooltip {...CAUSAL_CCC_TOOLTIPS.causalNetwork} />
          </h2>
          <InfoModal
            title={tabInfo.causal.title}
            content={tabInfo.causal.content}
          />
        </div>
        <div className="flex-1 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col items-center justify-center p-10 text-center gap-3">
          <div className="text-3xl">🧬</div>
          <h3 className="text-base font-bold text-textMain">
            No Significant Condition-Altered Causal Networks Found
          </h3>
          <p className="text-xs text-textMuted max-w-lg leading-relaxed">
            This dataset&apos;s <code>causal_metadata.json</code> contains{" "}
            <b>0</b> Sender → Receiver pairs that passed both differential
            Ligand–Receptor and downstream Transcription Factor significance
            criteria. This is common in smaller targeted spatial panels or
            comparisons with few condition-altered receptors.
          </p>
          <div className="flex gap-2 mt-2">
            <Link
              href={buildMultiplexHref([])}
              className="px-3.5 py-2 rounded bg-primary-light text-primary-dark border border-primary/30 text-xs font-bold hover:bg-primary hover:text-textInverse transition"
            >
              Explore Genes in Multiplex →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 flex flex-col gap-4 h-full bg-app overflow-y-auto">
      {/* Top Toolbar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold text-primary-dark uppercase tracking-wide flex items-center h-4">
            Comparison
          </span>
          <select
            className="border border-primary bg-primary-light text-primary-dark px-2.5 h-9 rounded outline-none w-44 text-xs font-bold"
            value={selectedComparison}
            onChange={(e) => {
              const comp = e.target.value;
              setSelectedComparison(comp);
              setFocusedNodeId(null);
              setSelectedLrPair(null);
            }}
          >
            {availableComparisons.map((c) => (
              <option key={c} value={c}>
                {c.replace("_vs_", " vs ")}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
            Sender
          </span>
          <select
            className="border border-borderMain px-2.5 h-9 rounded outline-none w-40 bg-panel text-textMain text-xs"
            value={effectiveSource}
            onChange={(e) => {
              setSelectedSource(e.target.value);
              setFocusedNodeId(null);
              setSelectedLrPair(null);
            }}
          >
            {availableSources.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
            Receiver
          </span>
          <select
            className="border border-borderMain px-2.5 h-9 rounded outline-none w-40 bg-panel text-textMain text-xs"
            value={effectiveTarget}
            onChange={(e) => {
              setSelectedTarget(e.target.value);
              setFocusedNodeId(null);
              setSelectedLrPair(null);
            }}
          >
            {availableTargets.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        {/* Stat Filters & Node Search */}
        <div className="flex flex-wrap items-end gap-2.5 border-l border-borderMain pl-4">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
              Max P-Val
            </span>
            <select
              value={maxPval}
              onChange={(e) => setMaxPval(Number(e.target.value))}
              className="border border-borderMain bg-panel px-2 h-9 rounded text-xs"
            >
              <option value={1}>All</option>
              <option value={0.1}>0.10</option>
              <option value={0.05}>0.05</option>
              <option value={0.01}>0.01</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
              Min |Wald|
            </span>
            <input
              type="number"
              step="0.5"
              min="0"
              value={minAbsStat}
              onChange={(e) => setMinAbsStat(Number(e.target.value))}
              className="border border-borderMain bg-panel px-2 h-9 w-16 rounded text-xs"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
              Search Node/Gene
            </span>
            <input
              type="text"
              value={nodeSearch}
              onChange={(e) => setNodeSearch(e.target.value)}
              placeholder="Filter LR / TF..."
              className="border border-borderMain bg-panel px-2.5 h-9 w-36 rounded text-xs outline-none focus:border-primary"
            />
          </label>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2 min-h-[36px]">
          <button
            type="button"
            onClick={exportCsv}
            disabled={!causalData}
            className="px-3 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary disabled:opacity-40"
          >
            Export CSV
          </button>
          <InfoModal
            title={tabInfo.causal.title}
            content={tabInfo.causal.content}
          />
        </div>
      </div>

      {/* Active LR Selection Banner */}
      {selectedLrPair && (
        <div className="bg-primary-light border border-primary/40 px-4 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-primary-dark flex flex-wrap items-center gap-2">
            <span>
              Selected Signal: {selectedLrPair.ligand} →{" "}
              {selectedLrPair.receptor} (Wald = {selectedLrPair.stat.toFixed(2)}
              , p = {selectedLrPair.pval.toExponential(2)})
            </span>
            {!networkNodeIds.has(selectedLrPair.receptor) && (
              <span className="px-2 py-0.5 rounded bg-warning-light text-warning-dark border border-warning/40 text-[11px] font-semibold">
                Receptor not in prior-knowledge network
              </span>
            )}
          </span>
          <div className="flex items-center gap-2">
            <Link
              href={buildMultiplexHref([
                selectedLrPair.ligand,
                selectedLrPair.receptor,
              ])}
              className="px-2.5 py-1 rounded bg-primary text-textInverse font-bold hover:bg-primary-dark"
            >
              Inspect {selectedLrPair.ligand} + {selectedLrPair.receptor} in
              Multiplex →
            </Link>
            <button
              type="button"
              onClick={() => {
                setSelectedLrPair(null);
                setFocusedNodeId(null);
              }}
              className="text-textMuted hover:text-danger font-bold"
            >
              ✕ Clear
            </button>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-[520px]">
        <div className="flex flex-col w-full lg:w-[38%] gap-4">
          {/* LR Dotplot */}
          <div className="bg-panel border border-borderLight shadow-sm rounded-lg p-3 flex-1 flex flex-col min-h-[240px]">
            <h3 className="font-bold text-sm text-textMain flex items-center justify-center mb-1">
              Condition-Altered Signals (LR)
              <InfoTooltip {...CAUSAL_CCC_TOOLTIPS.lrSignals} />
            </h3>
            <div className="flex-1 relative">
              {lrPlotData ? (
                <Plot
                  data={lrPlotData}
                  layout={{
                    autosize: true,
                    margin: { l: 75, r: 15, t: 10, b: 55 },
                    xaxis: { title: "Ligand", tickangle: 45, automargin: true },
                    yaxis: { title: "Receptor", automargin: true },
                    paper_bgcolor: themeColors.paper,
                    plot_bgcolor: themeColors.paper,
                    font: { color: themeColors.label, size: 11 },
                  }}
                  useResizeHandler
                  style={{ width: "100%", height: "100%" }}
                  onClick={(ev) => {
                    const idx = ev?.points?.[0]?.customdata;
                    if (typeof idx === "number" && filteredLrs[idx]) {
                      setSelectedLrPair(filteredLrs[idx]);
                      setFocusedNodeId(filteredLrs[idx].receptor);
                    }
                  }}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-textMuted text-xs">
                  No LR pairs met current filters.
                </div>
              )}
            </div>
          </div>

          {/* TF Activity Bar */}
          <div className="bg-panel border border-borderLight shadow-sm rounded-lg p-3 flex-1 flex flex-col min-h-[240px]">
            <h3 className="font-bold text-sm text-textMain flex items-center justify-center mb-1">
              Altered TF Activity (Receiver)
              <InfoTooltip {...CAUSAL_CCC_TOOLTIPS.tfShifts} />
            </h3>
            <div className="flex-1 relative">
              {tfPlotData ? (
                <Plot
                  data={tfPlotData}
                  layout={{
                    autosize: true,
                    margin: { l: 60, r: 15, t: 10, b: 36 },
                    xaxis: {
                      title: "Wald Stat",
                      zeroline: true,
                      zerolinecolor: themeColors.black,
                    },
                    yaxis: { autorange: "reversed", automargin: true },
                    paper_bgcolor: themeColors.paper,
                    plot_bgcolor: themeColors.paper,
                    font: { color: themeColors.label, size: 11 },
                  }}
                  useResizeHandler
                  style={{ width: "100%", height: "100%" }}
                  onClick={(ev) => {
                    const tfName = ev?.points?.[0]?.y;
                    if (tfName) setFocusedNodeId(String(tfName));
                  }}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-textMuted text-xs">
                  No TF shifts met current filters.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: D3 Causal Network */}
        <div className="w-full lg:w-[62%] bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden relative min-h-[480px]">
          <div className="bg-app border-b border-borderLight px-4 py-2 flex flex-wrap justify-between items-center gap-2 z-10">
            <h3 className="font-bold text-sm text-textMain flex items-center">
              Prior Knowledge Causal Network
              <InfoTooltip {...CAUSAL_CCC_TOOLTIPS.causalNetwork} />
            </h3>

            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-textMuted">
              <span className="flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: themeColors.success }}
                />
                Receptor
              </span>
              <span className="flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: themeColors.neutral }}
                />
                Kinase
              </span>
              <span className="flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: themeColors.info }}
                />
                TF
              </span>
              <span className="border-l border-borderMain pl-2">
                — Act · -- Inh
              </span>
              <button
                type="button"
                onClick={() => setFreezeLayout((v) => !v)}
                className="px-2 h-7 flex items-center rounded border border-borderMain bg-panel text-textMain hover:border-primary"
              >
                {freezeLayout ? "Unfreeze" : "Freeze"}
              </button>
              <button
                type="button"
                onClick={() => zoomResetRef.current?.()}
                className="px-2 h-7 flex items-center rounded border border-borderMain bg-panel text-textMain hover:border-primary"
              >
                Reset Zoom
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadSvgAsPng({
                    svgNode: d3Container.current?.querySelector("svg"),
                    filename: `CausalNetwork_${selectedComparison}_${effectiveSource}_to_${effectiveTarget}`,
                    bgColor: "#ffffff",
                    scaleMultiplier: 2,
                    includeLegend: false,
                  })
                }
                className="px-2 h-7 flex items-center rounded border border-borderMain bg-panel text-textMain hover:border-primary"
              >
                Export PNG
              </button>
            </div>
          </div>

          <div className="flex-1 relative bg-panel" ref={d3Container} />
        </div>
      </div>
    </div>
  );
}
