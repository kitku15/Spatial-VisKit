"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { Maximize2, Minimize2 } from "lucide-react";

import { downloadVitessceFigure } from "../../utils/exportUtils";
import { captureSpatialContainer } from "../../utils/reportCapture";
import ExportImageModal, { CameraIcon } from "../ui/ExportImageModal";
import DockedToolbar from "../ui/DockedToolbar";
import PinToReportButton from "../ui/PinToReportButton";
import SlideSampleFilterBar from "../ui/SlideSampleFilterBar";
import ProjectionToggle from "../ui/ProjectionToggle";
import ToolbarActionButton from "../ui/ToolbarActionButton";
import { resolveCategoryColor } from "../../utils/colorUtils";
import { useDataset } from "../../providers/viewerContext";
import { useCompositionQuery } from "../../hooks/useDatasetQueries";

const Tissue3DExplorer = dynamic(
  () => import("../tissue3d/Tissue3DExplorer"),
  { ssr: false },
);

export default function VitessceViewer({
  n,
  r,
  embedding,
  customColors = {},
  datasetConfig,
  globalUpdateSignal,
  setHasUnappliedChildChanges,
}) {
  const dynamicAnnotations = useMemo(
    () =>
      datasetConfig?.dynamic_annotations || [
        { name: "Cell Clusters (Leiden)", prefix: "leiden" },
      ],
    [datasetConfig],
  );
  const extraObsSets = useMemo(
    () => datasetConfig?.extra_obs_sets || [],
    [datasetConfig],
  );
  const dotSize = datasetConfig?.vitessce_dot_size || 2;
  const { dataUrl, configB64 } = useDataset();

  const [viewLayout, setViewLayout] = useState("Tissue"); // "Tissue" | "UMAP" | "Both"
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Exit fullscreen on Escape
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen]);

  const [selectedSlide, setSelectedSlide] = useState("");
  const [selectedSample, setSelectedSample] = useState("");
  const [activeCategory, setActiveCategory] = useState(
    dynamicAnnotations[0]?.name || extraObsSets[0]?.name || "Unknown",
  );
  const [appliedFilters, setAppliedFilters] = useState({
    slide: "",
    sample: "",
    category: dynamicAnnotations[0]?.name || extraObsSets[0]?.name || "Unknown",
  });

  const [hierarchy, setHierarchy] = useState({});
  const [availableSlides, setAvailableSlides] = useState(["All"]);
  const containerRef = useRef(null);

  const { data: compositionData = null } = useCompositionQuery(
    dataUrl,
    configB64,
  );

  const [exportModalState, setExportModalState] = useState({
    isOpen: false,
    layoutMode: "side-by-side",
    defaultFilename: "",
    defaultBg: "#ffffff",
  });

  const availableSamples = useMemo(() => {
    if (Object.keys(hierarchy).length === 0) return ["All"];
    if (selectedSlide === "All") {
      return Array.from(new Set(["All", ...Object.values(hierarchy).flat()]));
    }
    return Array.from(new Set(["All", ...(hierarchy[selectedSlide] || [])]));
  }, [selectedSlide, hierarchy]);

  const hasPendingFilterChanges =
    selectedSlide !== appliedFilters.slide ||
    selectedSample !== appliedFilters.sample;

  const categoryOptions = useMemo(
    () => [
      ...dynamicAnnotations.map((a) => a.name),
      ...extraObsSets.map((s) => s.name),
    ],
    [dynamicAnnotations, extraObsSets],
  );

  const handleImmediateCategoryChange = useCallback((nextCategory) => {
    setActiveCategory(nextCategory);
    setAppliedFilters((prev) => ({
      ...prev,
      category: nextCategory,
    }));
  }, []);

  const handleUnfilterUmap = useCallback(() => {
    setSelectedSlide("All");
    setSelectedSample("All");
    setAppliedFilters((prev) => ({
      ...prev,
      slide: "All",
      sample: "All",
    }));
  }, []);

  const handleSelectSampleFromBadge = useCallback(
    (sampleId) => {
      if (!sampleId) return;
      let targetSlide = selectedSlide;
      if (!targetSlide || targetSlide === "All") {
        const owner = Object.entries(hierarchy).find(
          ([, samples]) => Array.isArray(samples) && samples.includes(sampleId),
        );
        if (owner) targetSlide = owner[0];
      }
      setSelectedSlide(targetSlide || "All");
      setSelectedSample(sampleId);
      setAppliedFilters((prev) => ({
        ...prev,
        slide: targetSlide || "All",
        sample: sampleId,
      }));
    },
    [selectedSlide, hierarchy],
  );

  useEffect(() => {
    if (!setHasUnappliedChildChanges) return;
    setHasUnappliedChildChanges(hasPendingFilterChanges);
    return () => setHasUnappliedChildChanges(false);
  }, [hasPendingFilterChanges, setHasUnappliedChildChanges]);

  const handleApplyFilters = useCallback(() => {
    setAppliedFilters({
      slide: selectedSlide,
      sample: selectedSample,
      category: activeCategory,
    });
  }, [selectedSlide, selectedSample, activeCategory]);

  const prevSignalRef = useRef(globalUpdateSignal);
  useEffect(() => {
    if (globalUpdateSignal > prevSignalRef.current) {
      handleApplyFilters();
      prevSignalRef.current = globalUpdateSignal;
    }
  }, [globalUpdateSignal, handleApplyFilters]);

  useEffect(() => {
    const metaHierarchy = datasetConfig?.hierarchy;
    if (!metaHierarchy || typeof metaHierarchy !== "object") return;

    setHierarchy(metaHierarchy);
    const slides = Object.keys(metaHierarchy);
    setAvailableSlides(slides.includes("All") ? slides : ["All", ...slides]);

    if (slides.length > 0) {
      const initialSlide = slides[0];
      const samplesInSlide = metaHierarchy[initialSlide] || [];
      const initialSample =
        samplesInSlide.length > 0 ? samplesInSlide[0] : "All";
      setSelectedSlide(initialSlide);
      setSelectedSample(initialSample);
      const initialCategory =
        dynamicAnnotations[0]?.name || extraObsSets[0]?.name || "Unknown";
      setActiveCategory(initialCategory);
      setAppliedFilters({
        slide: initialSlide,
        sample: initialSample,
        category: initialCategory,
      });
    }
  }, [datasetConfig, dynamicAnnotations, extraObsSets]);

  const handleSlideChange = (nextSlide) => {
    setSelectedSlide(nextSlide);
    setSelectedSample("All");
    setAppliedFilters((prev) => ({
      ...prev,
      slide: nextSlide,
      sample: "All",
    }));
  };

  const handleSampleChange = (nextSample) => {
    setSelectedSample(nextSample);
    setAppliedFilters((prev) => ({
      ...prev,
      sample: nextSample,
    }));
  };

  const internalColName = useMemo(() => {
    const dynamicAnn = dynamicAnnotations.find(
      (a) => a.name === appliedFilters.category,
    );
    if (dynamicAnn) return `${dynamicAnn.prefix}_n${n}_r${r}`;
    const extra = extraObsSets.find((e) => e.name === appliedFilters.category);
    return extra
      ? extra.path.replace("obs/", "")
      : datasetConfig?.primary_annotation || "";
  }, [appliedFilters.category, n, r, dynamicAnnotations, extraObsSets, datasetConfig]);

  const currentDataCounts = useMemo(() => {
    if (!compositionData) return null;
    const dataKey = `${appliedFilters.slide}_${appliedFilters.sample}`;
    const targetData = compositionData[dataKey] || compositionData["All_All"];
    return targetData ? targetData[internalColName] || null : null;
  }, [
    compositionData,
    appliedFilters.slide,
    appliedFilters.sample,
    internalColName,
  ]);

  const colorMap = useMemo(() => {
    if (!currentDataCounts) return {};
    const labels = Object.keys(currentDataCounts).sort();
    const map = {};
    labels.forEach((label, i) => {
      map[label] = resolveCategoryColor(
        internalColName,
        label,
        customColors,
        i,
      );
    });
    return map;
  }, [currentDataCounts, customColors, internalColName]);

  return (
    <div
      ref={containerRef}
      className={
        isFullscreen
          ? "fixed inset-0 z-40 flex flex-col bg-panel overflow-hidden"
          : "flex flex-col w-full h-full min-w-0 relative overflow-hidden"
      }
    >
      {/* Docked Spatial Filters & View Layout Toolbar */}
      <DockedToolbar>
        <SlideSampleFilterBar
          slides={availableSlides}
          selectedSlide={selectedSlide}
          onSlideChange={handleSlideChange}
          samples={availableSamples}
          selectedSample={selectedSample}
          onSampleChange={handleSampleChange}
          slideAriaLabel="Select slide"
          sampleAriaLabel="Select sample"
        />

        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          {/* View Layout Switcher: Tissue | UMAP | Side-by-Side */}
          <ProjectionToggle
            value={viewLayout}
            onChange={setViewLayout}
            showBoth
            ariaLabel="Map layout"
          />

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-pressed={isFullscreen}
            className={`flex items-center gap-1.5 px-2.5 h-8 rounded border text-xs font-semibold transition-colors cursor-pointer ${
              isFullscreen
                ? "bg-ink text-white border-ink shadow-sm"
                : "bg-panel text-textMain border-borderMain hover:border-borderDark hover:bg-app"
            }`}
            title={isFullscreen ? "Exit Fullscreen (Esc)" : "Fullscreen"}
          >
            {isFullscreen ? (
              <>
                <Minimize2 size={12} aria-hidden="true" />
                Exit
              </>
            ) : (
              <>
                <Maximize2 size={12} aria-hidden="true" />
                Fullscreen
              </>
            )}
          </button>

          <PinToReportButton
            onCapture={async () => {
              const snap = await captureSpatialContainer(containerRef.current);
              const host = containerRef.current?.querySelector(
                '[data-spatial-canvas="true"]',
              );
              const meta = host?.__reportMeta || {};
              const depthLabels = {
                flat: "Flat 2D",
                measured: "Proseg Z",
                compartments: "Compartments 3D",
                cellTypes: "Cell Types 3D",
              };
              const resolvedLegendItems =
                Array.isArray(meta.legendItems) && meta.legendItems.length > 0
                  ? meta.legendItems
                  : Object.entries(colorMap).map(([label, color]) => ({
                      label,
                      color,
                    }));
              const legend = meta.activeGene
                ? {
                    type: "colorbar",
                    title: `${meta.activeGene} Expression`,
                    min: meta.geneMin || "0.0",
                    max: meta.geneMax || "1.0",
                    colormap: meta.geneColormap || "plasma",
                  }
                : {
                    type: "categorical",
                    title: appliedFilters.category,
                    items: resolvedLegendItems,
                  };
              const scopeTitle =
                appliedFilters.sample && appliedFilters.sample !== "All"
                  ? appliedFilters.sample
                  : appliedFilters.slide || "All Slides";
              return {
                sourceTab: "Spatial Explorer",
                title: meta.activeGene
                  ? `${meta.activeGene} — ${scopeTitle}`
                  : `${appliedFilters.category} — ${scopeTitle}`,
                imageDataUrl: snap.dataUrl,
                width: snap.width,
                height: snap.height,
                parameters: {
                  Slide: appliedFilters.slide || "All",
                  Sample: appliedFilters.sample || "All",
                  ...(meta.singleSampleCondition
                    ? { Condition: meta.singleSampleCondition }
                    : {}),
                  Layout: viewLayout === "Both" ? "Side-by-Side" : viewLayout,
                  Depth: depthLabels[meta.depthMode] || "Flat 2D",
                  "Color By": meta.activeGene
                    ? `Gene: ${meta.activeGene}`
                    : appliedFilters.category,
                },
                stats: [
                  ...(meta.totalCells
                    ? [
                        {
                          label: "Cells",
                          value: meta.totalCells.toLocaleString("en-US"),
                        },
                      ]
                    : []),
                  {
                    label: "Groups",
                    value: String(resolvedLegendItems.length || "-"),
                  },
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
                layoutMode: "side-by-side",
                defaultFilename: `Figure_${appliedFilters.sample || appliedFilters.slide}.png`,
                defaultBg: "#ffffff",
              })
            }
            title="Open High-DPI Publication Figure Builder"
          >
            Export Figure
          </ToolbarActionButton>
        </div>
      </DockedToolbar>

      {/* Native GPU Interactive Explorer (2D Polygons LOD + 3D Proseg Z + Compartments + Lasso + Genes + Donut) */}
      <Tissue3DExplorer
        dataUrl={dataUrl}
        configB64={configB64}
        slide={appliedFilters.slide || "All"}
        sample={appliedFilters.sample || "All"}
        categoryCol={internalColName}
        categoryLabel={appliedFilters.category}
        categoryOptions={categoryOptions}
        onCategoryChange={handleImmediateCategoryChange}
        embedding={embedding}
        viewLayout={viewLayout}
        onViewLayoutChange={setViewLayout}
        onUnfilterUmap={handleUnfilterUmap}
        onSelectSample={handleSelectSampleFromBadge}
        customColors={customColors}
        compositionCounts={currentDataCounts}
      />

      {/* High-DPI Publication Figure Export Modal */}
      <ExportImageModal
        isOpen={exportModalState.isOpen}
        onClose={() =>
          setExportModalState((prev) => ({ ...prev, isOpen: false }))
        }
        defaultLayoutMode={exportModalState.layoutMode}
        defaultFilename={exportModalState.defaultFilename}
        defaultBg={exportModalState.defaultBg}
        defaultTitle={`${appliedFilters.category} — ${appliedFilters.sample !== "All" ? appliedFilters.sample : appliedFilters.slide}`}
        defaultSubtitle={`Slide: ${appliedFilters.slide} · Sample: ${appliedFilters.sample}${
          n && n !== "N/A" && r && r !== "N/A"
            ? ` · n_neighbors=${n}, res=${r}`
            : ""
        }${
          currentDataCounts
            ? ` · n = ${Object.values(currentDataCounts)
                .reduce((a, b) => a + b, 0)
                .toLocaleString()} cells`
            : ""
        }`}
        onExport={async (settings) => {
          try {
            await downloadVitessceFigure({
              containerRef,
              layoutMode: settings.layoutMode,
              filename: settings.filename,
              bgColor: settings.bgColor,
              scaleMultiplier: settings.scale,
              includeHeader: settings.includeHeader,
              figureTitle: settings.figureTitle,
              figureSubtitle: settings.figureSubtitle,
              includeLegend: settings.includeLegend,
              legends: [{ title: appliedFilters.category, map: colorMap }],
              includeScaleBar: settings.includeScaleBar,
              scaleBarMicrons: settings.scaleBarMicrons,
              micronsPerUnit: settings.micronsPerUnit,
              spatialZoom: null,
              highDpiConfig: {
                dataUrl,
                configB64,
                slide: appliedFilters.slide,
                sample: appliedFilters.sample,
                embedding,
                labelCol: internalColName,
                categoryName: appliedFilters.category,
                colorMap,
                dotSize,
                liveState: {},
              },
            });
          } catch (err) {
            console.error("Export Error:", err);
            alert("Export failed. Check the console for details.");
          }
          setExportModalState((prev) => ({ ...prev, isOpen: false }));
        }}
      />
    </div>
  );
}