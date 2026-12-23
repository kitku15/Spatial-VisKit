"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import Plot from "../components/ui/PlotlyChart";
import * as d3 from "d3";
import { Network } from "lucide-react";
import { themeColors } from "../config/config";
import InfoTooltip from "../components/ui/InfoTooltip";
import ComparisonSelector from "../components/ui/ComparisonSelector";
import DockedToolbar from "../components/ui/DockedToolbar";
import PanelCard from "../components/ui/PanelCard";
import SearchInput from "../components/ui/SearchInput";
import ToolbarField from "../components/ui/ToolbarField";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import TabEmptyState from "../components/ui/TabEmptyState";
import { downloadSvgAsPng } from "../utils/exportUtils";
import { buildMultiplexHref } from "../utils/deepLinks";
import { CAUSAL_CCC_TOOLTIPS } from "../constants/analysisTooltips";
import { useDataset } from "../providers/viewerContext";
import { useAuxJsonQuery } from "../hooks/useDatasetQueries";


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
      <TabLoadingScreen
        title="Loading Causal Signaling Networks"
        subtitle="Fetching condition-altered ligand-receptor and transcription factor networks…"
      />
    );
  }

  // Graceful empty state when causal_metadata.json is missing or {}
  if (metaError || !metadata || availableComparisons.length === 0) {
    return (
      <TabEmptyState
        icon={Network}
        title="No Significant Condition-Altered Causal Networks Found"
        description="No Sender → Receiver pairs passed both differential Ligand–Receptor and downstream TF significance criteria—common in smaller targeted panels."
        moduleHint="Requires Module 8 (Cell-Cell Communication) + DEAnalysis=true"
        action={
          <Link
            href={buildMultiplexHref([])}
            className="inline-flex items-center px-3.5 h-8 rounded-md bg-primary-light text-primary-dark border border-primary/30 text-xs font-bold hover:bg-primary hover:text-textInverse transition"
          >
            Explore Genes in Multiplex →
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Toolbar */}
      <DockedToolbar>
        <ToolbarField label="Comparison" primary>
          <ComparisonSelector
            comparisons={availableComparisons}
            value={selectedComparison}
            onChange={(nextComp) => {
              setSelectedComparison(nextComp);
              setFocusedNodeId(null);
              setSelectedLrPair(null);
            }}
            ariaLabel="Causal signaling comparison"
          />
        </ToolbarField>

        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
            Signaling Pair (Sender → Receiver)
          </span>
          {(() => {
            const pairs = [...(metadata?.[selectedComparison] || [])].sort(
              (a, b) =>
                String(a.source).localeCompare(String(b.source)) ||
                String(a.target).localeCompare(String(b.target)),
            );
            const activePairKey = `${effectiveSource}:::${effectiveTarget}`;
            if (pairs.length <= 1) {
              return (
                <span
                  className="px-3 h-9 inline-flex items-center gap-1.5 rounded-md border border-borderLight bg-app text-xs font-semibold text-textMuted select-none"
                  title="Only one signaling pair available"
                >
                  {pairs[0] ? (
                    <>
                      <span>{String(pairs[0].source).replace(/_/g, " ")}</span>
                      <span className="opacity-60">→</span>
                      <span>{String(pairs[0].target).replace(/_/g, " ")}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
              );
            }
            if (pairs.length <= 12) {
              return (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Signaling pair"
                >
                  {pairs.map((p) => {
                    const key = `${p.source}:::${p.target}`;
                    const active = key === activePairKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedSource(p.source);
                          setSelectedTarget(p.target);
                          setFocusedNodeId(null);
                          setSelectedLrPair(null);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-ink text-white border-ink shadow-xs"
                            : "bg-panel text-textMain border-borderMain hover:border-borderDark hover:bg-app"
                        }`}
                      >
                        <span>{String(p.source).replace(/_/g, " ")}</span>
                        <span className={active ? "opacity-80" : "text-textMuted"}>
                          →
                        </span>
                        <span>{String(p.target).replace(/_/g, " ")}</span>
                      </button>
                    );
                  })}
                </div>
              );
            }
            return (
              <select
                aria-label="Signaling pair"
                className="border border-borderMain px-2.5 h-8 rounded outline-none min-w-[220px] bg-panel text-textMain text-xs font-semibold"
                value={activePairKey}
                onChange={(e) => {
                  const [src, tgt] = e.target.value.split(":::");
                  setSelectedSource(src);
                  setSelectedTarget(tgt);
                  setFocusedNodeId(null);
                  setSelectedLrPair(null);
                }}
              >
                {pairs.map((p) => {
                  const key = `${p.source}:::${p.target}`;
                  return (
                    <option key={key} value={key}>
                      {String(p.source).replace(/_/g, " ")} →{" "}
                      {String(p.target).replace(/_/g, " ")}
                    </option>
                  );
                })}
              </select>
            );
          })()}
        </div>

        {/* Stat Filters & Node Search */}
        <div className="flex flex-wrap items-end gap-2.5 border-l border-borderMain pl-4">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
              Max P-Val
            </span>
            <select
              value={maxPval}
              onChange={(e) => setMaxPval(Number(e.target.value))}
              className="border border-borderMain bg-panel px-2 h-8 rounded text-xs"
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
              className="border border-borderMain bg-panel px-2 h-8 w-16 rounded text-xs tabular-nums"
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
              Search Node/Gene
            </span>
            <SearchInput
              value={nodeSearch}
              onChange={setNodeSearch}
              placeholder="Filter LR / TF…"
              className="w-40"
            />
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2 min-h-[32px]">
          <ToolbarActionButton onClick={exportCsv} disabled={!causalData}>
            Export CSV
          </ToolbarActionButton>
        </div>
      </DockedToolbar>

      {/* Scrollable Analytical Dashboard */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5 pb-16 flex flex-col gap-4">
      {/* Active LR Selection Banner */}
      {selectedLrPair && (
        <div className="bg-panel border border-borderMain px-4 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
          <span className="font-semibold text-textMain flex flex-wrap items-center gap-2">
            <span>
              Selected Signal: <b className="font-mono">{selectedLrPair.ligand}</b> →{" "}
              <b className="font-mono">{selectedLrPair.receptor}</b> (Wald ={" "}
              {selectedLrPair.stat.toFixed(2)}, p ={" "}
              {selectedLrPair.pval.toExponential(2)})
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
          <PanelCard
            className="flex-1 min-h-[240px]"
            title="Condition-Altered Signals (LR)"
            tooltip={<InfoTooltip {...CAUSAL_CCC_TOOLTIPS.lrSignals} />}
            bodyClassName="p-2 flex-1 relative"
          >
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
          </PanelCard>

          {/* TF Activity Bar */}
          <PanelCard
            className="flex-1 min-h-[240px]"
            title="Altered TF Activity (Receiver)"
            tooltip={<InfoTooltip {...CAUSAL_CCC_TOOLTIPS.tfShifts} />}
            bodyClassName="p-2 flex-1 relative"
          >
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
          </PanelCard>
        </div>

        {/* Right: D3 Causal Network */}
        <PanelCard
          className="w-full lg:w-[62%] min-h-[480px]"
          title="Prior Knowledge Causal Network"
          tooltip={<InfoTooltip {...CAUSAL_CCC_TOOLTIPS.causalNetwork} />}
          headerRight={
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold text-textMuted">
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
              <ToolbarActionButton
                size="sm"
                active={freezeLayout}
                onClick={() => setFreezeLayout((v) => !v)}
              >
                {freezeLayout ? "Unfreeze" : "Freeze"}
              </ToolbarActionButton>
              <ToolbarActionButton
                size="sm"
                onClick={() => zoomResetRef.current?.()}
              >
                Reset Zoom
              </ToolbarActionButton>
              <ToolbarActionButton
                size="sm"
                onClick={() =>
                  downloadSvgAsPng({
                    svgNode: d3Container.current?.querySelector("svg"),
                    filename: `CausalNetwork_${selectedComparison}_${effectiveSource}_to_${effectiveTarget}`,
                    bgColor: "#ffffff",
                    scaleMultiplier: 2,
                    includeLegend: false,
                  })
                }
              >
                Export PNG
              </ToolbarActionButton>
            </div>
          }
          bodyClassName="flex-1 relative bg-panel"
        >
          <div className="w-full h-full" ref={d3Container} />
        </PanelCard>
      </div>
      </div>
    </div>
  );
}
