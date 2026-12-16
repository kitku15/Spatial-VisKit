"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import VitessceSpatialCCC from "../components/vitessce/VitessceSpatialCCC";
import { SPATIAL_CCC_PREFIXES, themeColors } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import { useDataset } from "../providers/viewerContext";
import {
  useAuxJsonQuery,
  useSpatialCccSummaryQuery,
} from "../hooks/useDatasetQueries";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import ExportImageModal, {
  CameraIcon,
} from "../components/ui/ExportImageModal";
import { downloadVitessceView } from "../utils/exportUtils";
import { buildMultiplexHref } from "../utils/deepLinks";
import { tabInfo } from "../constants/infoHelper";
import { SPATIAL_CCC_TOOLTIPS } from "../constants/analysisTooltips";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

export default function SpatialCCC({ datasetConfig, customColors = {} }) {
  const { dataUrl, configB64 } = useDataset();

  const [selectedSlide, setSelectedSlide] = useState("All");
  const [selectedSample, setSelectedSample] = useState("All");
  const [layoutMode, setLayoutMode] = useState("vertical");
  const [selectedInteraction, setSelectedInteraction] = useState("");
  const [showSidebar, setShowSidebar] = useState(true);
  const [typeFilter, setTypeFilter] = useState("ALL"); // "ALL" | "LR" | "CCC"
  const [rankSearch, setRankSearch] = useState("");
  const [sortBy, setSortBy] = useState("mean_score"); // "mean_score" | "pct_positive"

  const vitessceRef = useRef(null);
  const [exportModalState, setExportModalState] = useState({
    isOpen: false,
    viewTitle: "",
    defaultFilename: "",
    defaultBg: "#000000",
  });

  const hierarchy = useMemo(
    () => datasetConfig?.hierarchy || {},
    [datasetConfig],
  );
  const availableSlides = useMemo(() => {
    const keys = Object.keys(hierarchy);
    return keys.includes("All") ? keys : ["All", ...keys];
  }, [hierarchy]);

  const availableSamples = useMemo(() => {
    if (Object.keys(hierarchy).length === 0) return ["All"];
    if (selectedSlide === "All") {
      return ["All", ...Array.from(new Set(Object.values(hierarchy).flat()))];
    }
    return ["All", ...(hierarchy[selectedSlide] || [])];
  }, [selectedSlide, hierarchy]);

  const handleSlideChange = (e) => {
    setSelectedSlide(e.target.value);
    setSelectedSample("All");
  };

  // Cached ranked Spatial CCC summary from backend
  const { data: summaryData, isLoading: loadingSummary } =
    useSpatialCccSummaryQuery(
      dataUrl,
      selectedSlide,
      selectedSample,
      configB64,
    );

  // Fallback column discovery from obs/.zattrs if summary is still loading
  const { data: zattrsData } = useAuxJsonQuery(
    dataUrl,
    datasetConfig?.zarr_filename
      ? `${datasetConfig.zarr_filename}/obs/.zattrs`
      : "",
    { enabled: Boolean(datasetConfig?.zarr_filename) },
  );

  const allItems = useMemo(() => {
    if (summaryData?.items?.length) return summaryData.items;
    const cols = (zattrsData?.["column-order"] || []).filter(
      (c) =>
        c.startsWith(SPATIAL_CCC_PREFIXES.LR) ||
        c.startsWith(SPATIAL_CCC_PREFIXES.CCC),
    );
    return cols.map((col) => {
      const isLr = col.startsWith(SPATIAL_CCC_PREFIXES.LR);
      const parts = isLr ? col.slice(3).split("^") : [];
      return {
        id: col,
        type: isLr ? "LR" : "CCC",
        label: isLr
          ? col.slice(3).replace("^", " → ")
          : col.replace("CCC_", "NMF "),
        ligand: parts[0] || null,
        receptor: parts[1] || null,
        mean_score: 0,
        p95_score: 0,
        pct_positive: 0,
        top_cluster: "",
        cluster_means: {},
      };
    });
  }, [summaryData, zattrsData]);

  useEffect(() => {
    if (allItems.length > 0 && !selectedInteraction) {
      setSelectedInteraction(allItems[0].id);
    }
  }, [allItems, selectedInteraction]);

  const filteredItems = useMemo(() => {
    const q = rankSearch.trim().toLowerCase();
    const list = allItems.filter((item) => {
      if (typeFilter !== "ALL" && item.type !== typeFilter) return false;
      if (
        q &&
        !item.label.toLowerCase().includes(q) &&
        !item.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0));
  }, [allItems, typeFilter, rankSearch, sortBy]);

  const activeItem = useMemo(
    () => allItems.find((i) => i.id === selectedInteraction) || null,
    [allItems, selectedInteraction],
  );

  const isLR = selectedInteraction.startsWith(SPATIAL_CCC_PREFIXES.LR);
  const ligand = isLR
    ? selectedInteraction.replace(SPATIAL_CCC_PREFIXES.LR, "").split("^")[0]
    : null;
  const receptor = isLR
    ? selectedInteraction.replace(SPATIAL_CCC_PREFIXES.LR, "").split("^")[1]
    : null;

  const clusterBarConfig = useMemo(() => {
    const means = activeItem?.cluster_means;
    if (!means || Object.keys(means).length === 0) return null;
    const entries = Object.entries(means).sort((a, b) => b[1] - a[1]);
    return {
      traces: [
        {
          type: "bar",
          x: entries.map(([c]) => c),
          y: entries.map(([, v]) => v),
          marker: {
            color: entries.map(([c], idx) =>
              resolveCategoryColor(
                datasetConfig?.primary_annotation,
                c,
                customColors,
                idx,
              ),
            ),
          },
        },
      ],
      layout: {
        autosize: true,
        margin: { l: 35, r: 8, t: 10, b: 36 },
        paper_bgcolor: themeColors.paper,
        plot_bgcolor: themeColors.paper,
        font: { color: themeColors.label, size: 10 },
        xaxis: { tickangle: 40, automargin: true },
        yaxis: { title: "Mean", automargin: true },
      },
    };
  }, [activeItem, customColors, datasetConfig]);

  return (
    <div className="p-6 flex flex-col gap-4 h-full bg-app">
      {/* Top Toolbar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap items-end gap-4 z-20">
        <button
          type="button"
          onClick={() => setShowSidebar((v) => !v)}
          className="px-3 h-9 rounded border border-borderMain bg-app text-xs font-bold text-textMain hover:border-primary hover:text-primary"
        >
          {showSidebar ? "◀ Hide Ranking" : "▶ Ranked LR List"}
        </button>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold text-primary-dark uppercase tracking-wide flex items-center h-4">
            Active Spatial Target
            <InfoTooltip {...SPATIAL_CCC_TOOLTIPS.target} />
          </span>
          <select
            value={selectedInteraction}
            onChange={(e) => setSelectedInteraction(e.target.value)}
            className="border border-primary bg-primary-light text-primary-dark px-3 h-9 rounded text-xs font-bold w-60 outline-none"
          >
            {allItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.type === "LR" ? `Pair: ${item.label}` : item.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-3 border-l border-borderMain pl-4">
          <label className="flex flex-col gap-1 text-textMain">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
              Slide
            </span>
            <select
              className="border border-borderMain rounded px-2.5 h-9 bg-panel text-xs outline-none focus:border-primary"
              value={selectedSlide}
              onChange={handleSlideChange}
            >
              {availableSlides.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-textMain">
            <span className="text-[11px] font-bold text-textMuted uppercase tracking-wide flex items-center h-4">
              Sample
            </span>
            <select
              className="border border-borderMain rounded px-2.5 h-9 bg-panel text-xs disabled:opacity-50 outline-none focus:border-primary"
              value={selectedSample}
              onChange={(e) => setSelectedSample(e.target.value)}
              disabled={availableSamples.length <= 1}
            >
              {availableSamples.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2 min-h-[36px]">
          {isLR && ligand && receptor && (
            <Link
              href={buildMultiplexHref([ligand, receptor])}
              className="px-3 h-9 flex items-center text-xs font-bold rounded bg-primary text-textInverse hover:bg-primary-dark shadow-sm transition"
              title={`Open ${ligand} (Cyan) + ${receptor} (Magenta) in Multiplex Overlay`}
            >
              Open {ligand} + {receptor} in Multiplex →
            </Link>
          )}

          {isLR && (
            <button
              type="button"
              onClick={() =>
                setLayoutMode((prev) =>
                  prev === "horizontal" ? "vertical" : "horizontal",
                )
              }
              className="px-2.5 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary"
            >
              {layoutMode === "horizontal" ? "◫ Side-by-Side" : "⊟ Top-Bottom"}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setExportModalState({
                isOpen: true,
                viewTitle: isLR
                  ? `Interaction Score: ${selectedInteraction.replace("LR_", "")}`
                  : `NMF Factor Score: ${selectedInteraction.replace("CCC_", "")}`,
                defaultFilename: `SpatialCCC_${selectedInteraction}`,
                defaultBg: "#000000",
              })
            }
            className="flex items-center gap-1 px-2.5 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary"
          >
            <CameraIcon />
            Export
          </button>

          <InfoModal
            title={tabInfo.spatialCcc?.title}
            content={tabInfo.spatialCcc?.content}
          />
        </div>
      </div>

      <ExportImageModal
        isOpen={exportModalState.isOpen}
        onClose={() =>
          setExportModalState((prev) => ({ ...prev, isOpen: false }))
        }
        defaultFilename={exportModalState.defaultFilename}
        defaultBg={exportModalState.defaultBg}
        allowLegend={true}
        onExport={(settings) => {
          try {
            downloadVitessceView({
              containerRef: vitessceRef,
              viewTitle: exportModalState.viewTitle,
              filename: settings.filename,
              bgColor: settings.bgColor,
              scaleMultiplier: settings.scale,
              includeLegend: settings.includeLegend,
              legends: [],
            });
          } catch (err) {
            console.error("Export Error:", err);
            alert("Export failed. Check console for details.");
          }
          setExportModalState((prev) => ({ ...prev, isOpen: false }));
        }}
      />

      {/* Main Workspace: Ranked Sidebar + Vitessce */}
      <div className="flex gap-4 flex-1 min-h-0">
        {showSidebar && (
          <div className="w-80 shrink-0 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden">
            <div className="bg-app border-b border-borderLight p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-xs text-textMain uppercase flex items-center">
                  Ranked Interactions ({filteredItems.length})
                  <InfoTooltip {...SPATIAL_CCC_TOOLTIPS.ranking} />
                </h3>
                <select
                  aria-label="Sort ranked interactions"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="border border-borderMain bg-panel px-1.5 py-0.5 rounded text-[11px] outline-none"
                >
                  <option value="mean_score">Sort: Mean</option>
                  <option value="pct_positive">Sort: % Active</option>
                </select>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={rankSearch}
                  onChange={(e) => setRankSearch(e.target.value)}
                  placeholder="Search pair or factor..."
                  className="flex-1 border border-borderMain bg-panel px-2 h-7 rounded text-xs outline-none focus:border-primary"
                />
                <div className="inline-flex h-7 rounded border border-borderMain overflow-hidden text-[10px] font-bold">
                  {["ALL", "LR", "CCC"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`px-1.5 h-full flex items-center ${
                        typeFilter === t
                          ? "bg-primary text-textInverse"
                          : "bg-panel text-textMuted"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-borderLight">
              {loadingSummary && allItems.length === 0 ? (
                <div className="p-4 text-xs text-textMuted">
                  Computing spatial rankings...
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isActive = item.id === selectedInteraction;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedInteraction(item.id)}
                      className={`w-full text-left px-3 py-2 transition hover:bg-primary-light/40 ${
                        isActive
                          ? "bg-primary-light/80 border-l-4 border-primary"
                          : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-textMain truncate">
                          {item.label}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-primary shrink-0">
                          {item.mean_score.toFixed(3)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-textMuted mt-0.5">
                        <span>Active: {item.pct_positive.toFixed(1)}%</span>
                        {item.top_cluster && (
                          <span>Top: Cl {item.top_cluster}</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Per-Cluster Enrichment Bar for Active Target */}
            {clusterBarConfig && (
              <div className="h-44 border-t border-borderLight p-2 flex flex-col shrink-0">
                <span className="text-[11px] font-bold text-textMuted uppercase px-1">
                  Cluster Enrichment ({activeItem?.label})
                </span>
                <div className="flex-1 min-h-0">
                  <Plot
                    data={clusterBarConfig.traces}
                    layout={clusterBarConfig.layout}
                    config={{ displayModeBar: false, responsive: true }}
                    useResizeHandler
                    style={{ width: "100%", height: "100%" }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Vitessce Spatial Map */}
        <div className="flex-1 min-w-0 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden relative z-10">
          <div className="bg-app border-b border-borderLight px-4 py-2 flex justify-between items-center z-10">
            <h3 className="font-bold text-sm text-textMain">
              Single-Cell Spatial Interaction Map — {activeItem?.label || ""}
            </h3>
            <span className="text-xs text-textMuted">
              {isLR ? "Ligand-Receptor Pair" : "NMF Communication Factor"}
            </span>
          </div>
          <div className="flex-1 relative" ref={vitessceRef}>
            {!selectedInteraction ? (
              <div className="flex items-center justify-center h-full text-textMuted text-sm">
                No spatial cell–cell communication data available for this
                dataset.
              </div>
            ) : (
              <VitessceSpatialCCC
                selectedSlide={selectedSlide}
                selectedSample={selectedSample}
                selectedInteraction={selectedInteraction}
                ligand={ligand}
                receptor={receptor}
                datasetConfig={datasetConfig}
                layoutMode={layoutMode}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
