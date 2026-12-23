"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { Loader2, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Plot from "../components/ui/PlotlyChart";
import SlideSampleFilterBar from "../components/ui/SlideSampleFilterBar";
import DockedToolbar from "../components/ui/DockedToolbar";
import PanelCard from "../components/ui/PanelCard";
import SegmentedControl from "../components/ui/SegmentedControl";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import PinToReportButton from "../components/ui/PinToReportButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import { captureSpatialContainer } from "../utils/reportCapture";
import VitessceSpatialCCC from "../components/vitessce/VitessceSpatialCCC";
import { SPATIAL_CCC_PREFIXES, themeColors } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import { useDataset } from "../providers/viewerContext";
import {
  useAuxJsonQuery,
  useSpatialCccSummaryQuery,
} from "../hooks/useDatasetQueries";
import InfoTooltip from "../components/ui/InfoTooltip";
import SearchInput from "../components/ui/SearchInput";
import ExportImageModal, {
  CameraIcon,
} from "../components/ui/ExportImageModal";
import { downloadVitessceView } from "../utils/exportUtils";
import { buildMultiplexHref } from "../utils/deepLinks";
import { SPATIAL_CCC_TOOLTIPS } from "../constants/analysisTooltips";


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

  const initializedFilterRef = useRef(false);
  useEffect(() => {
    if (initializedFilterRef.current) return;
    const slides = Object.keys(hierarchy).filter((k) => k !== "All");
    if (slides.length === 0) return;
    const firstSlide = slides[0];
    const samplesInSlide = hierarchy[firstSlide] || [];
    const firstSample = samplesInSlide.length > 0 ? samplesInSlide[0] : "All";
    setSelectedSlide(firstSlide);
    setSelectedSample(firstSample);
    initializedFilterRef.current = true;
  }, [hierarchy]);

  const availableSamples = useMemo(() => {
    if (Object.keys(hierarchy).length === 0) return ["All"];
    if (selectedSlide === "All") {
      return ["All", ...Array.from(new Set(Object.values(hierarchy).flat()))];
    }
    return ["All", ...(hierarchy[selectedSlide] || [])];
  }, [selectedSlide, hierarchy]);

  const handleSlideChange = (nextSlide) => {
    setSelectedSlide(nextSlide);
    setSelectedSample("All");
  };

  // Cached ranked Spatial CCC summary from backend
  const {
    data: summaryData,
    isLoading: loadingSummary,
    isFetching: fetchingSummary,
  } = useSpatialCccSummaryQuery(
    dataUrl,
    selectedSlide,
    selectedSample,
    configB64,
  );

  // Fallback column discovery from obs/.zattrs if summary is still loading
  const { data: zattrsData, isLoading: loadingZattrs } = useAuxJsonQuery(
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

  const isDiscovering =
    (loadingSummary || fetchingSummary || loadingZattrs) &&
    allItems.length === 0;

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

  if (isDiscovering) {
    return (
      <TabLoadingScreen
        title="Loading Spatial Mapping"
        subtitle="Computing per-cell ligand–receptor rankings from Zarr…"
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Toolbar */}
      <DockedToolbar>
        <SlideSampleFilterBar
          slides={availableSlides}
          selectedSlide={selectedSlide}
          onSlideChange={handleSlideChange}
          samples={availableSamples}
          selectedSample={selectedSample}
          onSampleChange={setSelectedSample}
          slideAriaLabel="Select spatial mapping slide"
          sampleAriaLabel="Select spatial mapping sample"
        />

        <label className="flex items-center gap-2 text-xs font-semibold text-textMain border-l border-borderMain pl-4">
          <span className="flex items-center whitespace-nowrap text-textMuted">
            Target:
            <InfoTooltip {...SPATIAL_CCC_TOOLTIPS.target} />
          </span>
          <select
            value={selectedInteraction}
            onChange={(e) => setSelectedInteraction(e.target.value)}
            className="border border-borderMain bg-panel text-textMain px-2.5 h-8 rounded-md text-xs font-semibold w-60 outline-none focus:border-borderDark cursor-pointer"
          >
            {allItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.type === "LR" ? `Pair: ${item.label}` : item.label}
              </option>
            ))}
          </select>
        </label>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {isLR && ligand && receptor && (
            <Link
              href={buildMultiplexHref([ligand, receptor])}
              className="px-3 h-8 flex items-center text-xs font-semibold rounded-md bg-panel text-textMain border border-borderMain hover:border-borderDark hover:bg-app shadow-xs transition-colors whitespace-nowrap"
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
              className="px-2.5 h-8 text-xs font-semibold text-textMain bg-panel border border-borderMain rounded-md hover:border-borderDark hover:bg-app whitespace-nowrap cursor-pointer"
            >
              {layoutMode === "horizontal" ? "◫ Side-by-Side" : "⊟ Top-Bottom"}
            </button>
          )}

          <PinToReportButton
            disabled={!selectedInteraction}
            onCapture={async () => {
              const snap = await captureSpatialContainer(vitessceRef.current);
              const legend = isLR
                ? {
                    type: "multi",
                    title: "Color Scales",
                    subLegends: [
                      {
                        type: "colorbar",
                        title: `Interaction Score (${activeItem?.label || selectedInteraction.replace("LR_", "")})`,
                        min: "Low",
                        max: "High",
                        colormap: "plasma",
                      },
                      {
                        type: "colorbar",
                        title: `Ligand (${ligand}) & Receptor (${receptor}) RNA`,
                        min: "0",
                        max: "High",
                        colormap: "viridis",
                      },
                    ],
                  }
                : {
                    type: "colorbar",
                    title: activeItem?.label || selectedInteraction.replace("CCC_", "NMF "),
                    min: "Low",
                    max: "High",
                    colormap: "plasma",
                  };
              return {
                sourceTab: "Spatial Mapping (CCC)",
                title: isLR
                  ? `Spatial LR: ${activeItem?.label || selectedInteraction.replace("LR_", "")}`
                  : `Spatial NMF: ${activeItem?.label || selectedInteraction}`,
                imageDataUrl: snap.dataUrl,
                width: snap.width,
                height: snap.height,
                parameters: {
                  Target: activeItem?.label || selectedInteraction,
                  Slide: selectedSlide || "All",
                  Sample: selectedSample || "All",
                  Type: isLR ? "Ligand-Receptor Pair" : "NMF Factor",
                },
                stats: [
                  ...(activeItem
                    ? [
                        {
                          label: "Mean Score",
                          value: activeItem.mean_score.toFixed(3),
                        },
                        {
                          label: "% Active",
                          value: `${activeItem.pct_positive.toFixed(1)}%`,
                        },
                      ]
                    : []),
                ],
                legend,
              };
            }}
          />

          <ToolbarActionButton
            variant="primary"
            icon={CameraIcon}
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
          >
            Export Figure
          </ToolbarActionButton>
        </div>
      </DockedToolbar>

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

      {/* Main Workspace: Ranked Sidebar + Spatial Map */}
      <div className="p-4 flex gap-4 flex-1 min-h-0 overflow-hidden">
        {showSidebar ? (
          <div className="w-80 shrink-0 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden">
            <div className="bg-app border-b border-borderLight p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-xs text-textMain uppercase flex items-center min-w-0">
                  Ranked Interactions ({filteredItems.length})
                  <InfoTooltip {...SPATIAL_CCC_TOOLTIPS.ranking} />
                </h3>
                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    aria-label="Sort ranked interactions"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="border border-borderMain bg-panel px-1.5 py-0.5 rounded text-[11px] outline-none"
                  >
                    <option value="mean_score">Sort: Mean</option>
                    <option value="pct_positive">Sort: % Active</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowSidebar(false)}
                    title="Hide Ranked Interactions panel"
                    aria-label="Hide Ranked Interactions panel"
                    className="p-1 rounded border border-borderMain bg-panel text-textMuted hover:text-textMain hover:border-borderDark transition-colors cursor-pointer"
                  >
                    <PanelLeftClose size={14} />
                  </button>
                </div>
              </div>
              <div className="flex gap-1.5">
                <SearchInput
                  value={rankSearch}
                  onChange={setRankSearch}
                  placeholder="Search pair or factor…"
                  size="sm"
                  className="flex-1"
                />
                <SegmentedControl
                  size="sm"
                  value={typeFilter}
                  onChange={setTypeFilter}
                  ariaLabel="Interaction type filter"
                  options={[
                    { id: "ALL", label: "ALL" },
                    { id: "LR", label: "LR" },
                    { id: "CCC", label: "CCC" },
                  ]}
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-borderLight">
              {isDiscovering ? (
                <div className="flex items-center gap-2 p-4 text-xs text-textMuted">
                  <Loader2 size={14} className="animate-spin text-primary shrink-0" />
                  <span>Loading spatial interactions &amp; rankings…</span>
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="p-4 text-xs text-textMuted">
                  No matching interactions found.
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isActive = item.id === selectedInteraction;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedInteraction(item.id)}
                      className={`w-full text-left px-3 py-2 transition-colors hover:bg-app cursor-pointer ${
                        isActive
                          ? "bg-app border-l-[3px] border-ink"
                          : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-textMain truncate">
                          {item.label}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-textMain tabular-nums shrink-0">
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
        ) : (
          <button
            type="button"
            onClick={() => setShowSidebar(true)}
            title="Show Ranked Interactions panel"
            aria-label="Show Ranked Interactions panel"
            className="w-9 shrink-0 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col items-center justify-start pt-3 gap-2 text-textMuted hover:text-primary hover:border-primary transition-colors cursor-pointer"
          >
            <PanelLeftOpen size={15} />
            <span className="text-[10px] font-bold uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">
              Ranked Interactions
            </span>
          </button>
        )}

        {/* Vitessce Spatial Map */}
        <PanelCard
          className="flex-1 z-10"
          title={`Single-Cell Spatial Interaction Map — ${activeItem?.label || ""}`}
          headerRight={
            <span className="text-xs text-textMuted">
              {isLR ? "Ligand-Receptor Pair" : "NMF Communication Factor"}
            </span>
          }
        >
          <div className="flex-1 relative h-full" ref={vitessceRef}>
            {isDiscovering || (allItems.length > 0 && !selectedInteraction) ? (
              <div className="flex flex-col items-center justify-center gap-2.5 h-full text-textMuted text-sm bg-panel/60">
                <Loader2 size={24} className="animate-spin text-primary" />
                <span className="font-medium text-textMain">
                  Loading spatial cell–cell communication interactions…
                </span>
                <span className="text-xs text-textMuted">
                  Computing per-cell ligand–receptor rankings from Zarr
                </span>
              </div>
            ) : !selectedInteraction ? (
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
        </PanelCard>
      </div>
    </div>
  );
}
