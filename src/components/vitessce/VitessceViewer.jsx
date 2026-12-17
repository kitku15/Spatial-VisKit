"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { Vitessce } from "vitessce";
import Plot from "../ui/PlotlyChart";

import { downloadVitessceFigure } from "../../utils/exportUtils";
import ExportImageModal, { CameraIcon } from "../ui/ExportImageModal";
import InfoModal from "../ui/InfoModal";
import { tabInfo } from "../../constants/infoHelper";
import { API_BASE_URL, themeColors } from "../../config/config";
import { resolveCategoryColor, hexToRgb } from "../../utils/colorUtils";
import { useDataset } from "../../providers/viewerContext";
import { useSelections } from "../../providers/selectionContext";
import { useCohorts } from "../../providers/cohortContext";
import { useCompositionQuery } from "../../hooks/useDatasetQueries";
import {
  useSegmentationBudget,
  SegmentationBudgetBanner,
} from "../../hooks/useSegmentationBudget";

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
  const spatialKey = datasetConfig?.spatial_key || "global";
  const dotSize = datasetConfig?.vitessce_dot_size || 2;

  const { dataUrl, configB64 } = useDataset();
  const { selections, syncVitessceSelections } = useSelections();
  const { cohorts, setIsDrawerOpen } = useCohorts();
  const unsavedLassoCount = useMemo(() => {
    const savedIds = new Set(
      cohorts.map((c) => c.sourceSelectionId).filter(Boolean),
    );
    return selections.filter(
      (s) => !savedIds.has(s.id) && s.cellIds?.length > 0,
    ).length;
  }, [cohorts, selections]);
  const zarrUrl = `${dataUrl}/${datasetConfig?.zarr_filename}`;
  const liveVitessceStateRef = useRef({});
  const [showClusterLabels, setShowClusterLabels] = useState(false);
  const [filterUmap, setFilterUmap] = useState(true);
  // "split" = default dashboard, "spatial" | "umap" | "maps" = viewport fullscreen
  const [fullscreenMode, setFullscreenMode] = useState("split");
  const isFullscreen = fullscreenMode !== "split";

  // Exit fullscreen on Escape
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setFullscreenMode("split");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen]);

  // Force Vitessce's react-grid-layout & Deck.gl to re-measure container width
  // after entering or exiting fullscreen (container flips between w-screen and w-full).
  useEffect(() => {
    const fireResize = () => window.dispatchEvent(new Event("resize"));
    const rafId = requestAnimationFrame(fireResize);
    const t1 = setTimeout(fireResize, 120);
    const t2 = setTimeout(fireResize, 320);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [fullscreenMode]);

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

  // Reset captured Vitessce camera/selection state whenever Vitessce remounts
  useEffect(() => {
    liveVitessceStateRef.current = {};
  }, [
    n,
    r,
    appliedFilters.category,
    appliedFilters.slide,
    appliedFilters.sample,
  ]);

  const [hierarchy, setHierarchy] = useState({});
  const [availableSlides, setAvailableSlides] = useState(["All"]);

  const { data: compositionData = null } = useCompositionQuery(
    dataUrl,
    configB64,
  );
  const [hoveredSlice, setHoveredSlice] = useState(null);
  const [clickedSlice, setClickedSlice] = useState(null);

  const vitessceRef = useRef(null);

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

  const [prevFilterKey, setPrevFilterKey] = useState(`${n}-${r}`);
  const currentFilterKey = `${n}-${r}`;
  if (currentFilterKey !== prevFilterKey) {
    setPrevFilterKey(currentFilterKey);
    setClickedSlice(null);
  }

  const hasPendingFilterChanges =
    selectedSlide !== appliedFilters.slide ||
    selectedSample !== appliedFilters.sample ||
    activeCategory !== appliedFilters.category;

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
    setClickedSlice(null);
  }, [selectedSlide, selectedSample, activeCategory]);

  const prevSignalRef = useRef(globalUpdateSignal);
  useEffect(() => {
    if (globalUpdateSignal > prevSignalRef.current) {
      handleApplyFilters();
      prevSignalRef.current = globalUpdateSignal;
    }
  }, [globalUpdateSignal, handleApplyFilters]);

  // Reuse hierarchy already fetched by useMetadata() instead of firing a
  // duplicate /api/metadata request on mount.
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

  const handleSlideChange = (e) => {
    setSelectedSlide(e.target.value);
    setSelectedSample("All");
  };

  const internalColName = useMemo(() => {
    const dynamicAnn = dynamicAnnotations.find(
      (a) => a.name === appliedFilters.category,
    );
    if (dynamicAnn) return `${dynamicAnn.prefix}_n${n}_r${r}`;
    const extra = extraObsSets.find((e) => e.name === appliedFilters.category);
    return extra ? extra.path.replace("obs/", "") : "";
  }, [appliedFilters.category, n, r, dynamicAnnotations, extraObsSets]);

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

  const pieChartData = useMemo(() => {
    if (!currentDataCounts) return null;
    const labels = Object.keys(currentDataCounts);
    const values = Object.values(currentDataCounts);
    const colors = labels.map((label) => {
      if (hoveredSlice)
        return label === hoveredSlice
          ? colorMap[label]
          : themeColors.background;
      if (clickedSlice)
        return label === clickedSlice
          ? colorMap[label]
          : themeColors.background;
      return colorMap[label];
    });

    return [
      {
        values,
        labels,
        type: "pie",
        textinfo: "label+percent",
        textposition: "inside",
        hoverinfo: "label+value+percent",
        marker: { colors },
        sort: false,
        hole: 0.3,
      },
    ];
  }, [currentDataCounts, colorMap, hoveredSlice, clickedSlice]);

  const baseHasSegmentations = datasetConfig?.has_segmentations ?? true;
  const isAppliedFiltered =
    appliedFilters.slide !== "All" || appliedFilters.sample !== "All";
  const apiOrigin =
    API_BASE_URL ||
    (typeof window !== "undefined" ? window.location.origin : "");

  const segmentationsFile = useMemo(() => {
    if (!dataUrl || !appliedFilters.slide || !appliedFilters.sample) return "";
    const fp = new URLSearchParams({
      data_url: dataUrl,
      slide: appliedFilters.slide,
      sample: appliedFilters.sample,
    });
    if (configB64) fp.set("config_b64", configB64);
    return appliedFilters.sample !== "All"
      ? `${dataUrl}/aux_data/segmentations/segmentations_${appliedFilters.sample}.json`
      : appliedFilters.slide !== "All"
        ? `${apiOrigin}/api/vitessce/obs_segmentations.json?${fp.toString()}`
        : `${dataUrl}/aux_data/segmentations/segmentations.json`;
  }, [
    dataUrl,
    appliedFilters.slide,
    appliedFilters.sample,
    configB64,
    apiOrigin,
  ]);

  const segBudget = useSegmentationBudget(segmentationsFile, {
    enabled: Boolean(baseHasSegmentations && segmentationsFile),
    nCells: datasetConfig?.n_cells || 0,
    isUnfiltered: !isAppliedFiltered,
  });
  const usePolygons = baseHasSegmentations && segBudget.allowPolygons;

  const config = useMemo(() => {
    if (!dataUrl || !appliedFilters.slide || !appliedFilters.sample)
      return null;
    if (baseHasSegmentations && segBudget.isChecking) return null;

    const hasSegmentations = usePolygons;
    const spatialEmbeddingKey = `obsm/${spatialKey}`;
    const isFiltered = isAppliedFiltered;

    const filterParams = new URLSearchParams({
      data_url: dataUrl,
      slide: appliedFilters.slide,
      sample: appliedFilters.sample,
    });
    if (configB64) filterParams.set("config_b64", configB64);

    const embParams = new URLSearchParams(filterParams);
    embParams.set("embedding", embedding);

    const obsSetColor = Object.keys(colorMap).map((label) => ({
      path: [appliedFilters.category, label],
      color: hexToRgb(colorMap[label]),
    }));

    const allObsSets = [
      ...dynamicAnnotations.map((ann) => {
        const pathSuffix =
          !n || n === "N/A" || !r || r === "N/A"
            ? ann.prefix
            : `${ann.prefix}_n${n}_r${r}`;
        return { name: ann.name, path: `obs/${pathSuffix}` };
      }),
      ...extraObsSets,
    ];

    // STRICTLY use appliedFilters.category so Cell Sets stays synced with Color By (+ My Selections)
    const activeObsSet = allObsSets.find(
      (set) => set.name === appliedFilters.category,
    );
    const sortedObsSets = activeObsSet ? [activeObsSet] : [];

    // Explicitly define the default selection. Fallback to [] instead of null so it NEVER "selects all"
    const allLabelsForCategory = Object.keys(colorMap);
    const defaultSelection =
      allLabelsForCategory.length > 0
        ? allLabelsForCategory.map((label) => [appliedFilters.category, label])
        : [];

    const coordinationSpace = {
      embeddingType: { ET_UMAP: "UMAP", ET_SPATIAL: "SPATIAL_VIEW" },
      embeddingZoom: { EZ_UMAP: 0, EZ_SPATIAL: 0 },
      embeddingTargetX: { EX_UMAP: 0, EX_SPATIAL: 0 },
      embeddingTargetY: { EY_UMAP: 0, EY_SPATIAL: 0 },
      embeddingObsRadiusMode: { RM1: "manual", RM_SPATIAL: "manual" },
      embeddingObsRadius: { R1: dotSize, R_SPATIAL: dotSize },
      embeddingObsSetLabelsVisible: { LBL1: showClusterLabels },
      obsSetColor: { OSC1: obsSetColor },
      featureSelection: { FS1: null },
      featureValueColormap: { CVM1: "viridis" },

      spatialZoom: { SZ1: null },
      spatialTargetX: { SX1: null },
      spatialTargetY: { SY1: null },
      spatialSegmentationLayer: {
        SSL1: {
          visible: true,
          opacity: 0.9,
          radius: 1,
          stroked: false,
        },
      },
      obsSetSelection: {
        OSS1: clickedSlice
          ? [[appliedFilters.category, clickedSlice]]
          : defaultSelection,
      },
      obsColorEncoding: { OCE1: "cellSetSelection" },
      obsSelection: { OBS_SEL: [] },
    };

    const umapScopes = {
      embeddingType: "ET_UMAP",
      embeddingObsRadiusMode: "RM1",
      embeddingObsRadius: "R1",
      embeddingObsSetLabelsVisible: "LBL1",
      obsSetColor: "OSC1",
      obsSetSelection: "OSS1",
      obsColorEncoding: "OCE1",
      featureSelection: "FS1",
      featureValueColormap: "CVM1",
      obsSelection: "OBS_SEL",
    };

    const spatialScatterplotScopes = {
      embeddingType: "ET_SPATIAL",
      embeddingZoom: "EZ_SPATIAL",
      embeddingTargetX: "EX_SPATIAL",
      embeddingTargetY: "EY_SPATIAL",
      embeddingObsRadiusMode: "RM_SPATIAL",
      embeddingObsRadius: "R_SPATIAL",
      obsSetColor: "OSC1",
      obsSetSelection: "OSS1",
      obsColorEncoding: "OCE1",
      featureSelection: "FS1",
      featureValueColormap: "CVM1",
      obsSelection: "OBS_SEL",
    };

    const spatialScopes = {
      spatialZoom: "SZ1",
      spatialTargetX: "SX1",
      spatialTargetY: "SY1",
      spatialSegmentationLayer: "SSL1",
      obsSetColor: "OSC1",
      obsSetSelection: "OSS1",
      obsColorEncoding: "OCE1",
      featureSelection: "FS1",
      featureValueColormap: "CVM1",
      obsSelection: "OBS_SEL",
    };

    const obsSetsScopes = {
      obsSetColor: "OSC1",
      obsSetSelection: "OSS1",
      obsColorEncoding: "OCE1",
    };

    const files = [
      isFiltered
        ? filterUmap
          ? {
              fileType: "obsEmbedding.csv",
              url: `${apiOrigin}/api/vitessce/obs_embedding.csv?${embParams.toString()}`,
              options: {
                obsIndex: "obs_id",
                obsEmbedding: ["umap_x", "umap_y"],
              },
              coordinationValues: { obsType: "cell", embeddingType: "UMAP" },
            }
          : {
              fileType: "obsEmbedding.anndata.zarr",
              url: `${zarrUrl}/`,
              options: { path: `obsm/${embedding}` },
              coordinationValues: { obsType: "cell", embeddingType: "UMAP" },
            }
        : {
            fileType: "anndata-cells.zarr",
            url: `${zarrUrl}/`,
            options: {
              mappings: {
                UMAP: { key: `obsm/${embedding}`, dims: [0, 1] },
                SPATIAL_VIEW: { key: spatialEmbeddingKey, dims: [0, 1] },
              },
            },
            coordinationValues: { obsType: "cell" },
          },
      {
        fileType: "obsSets.anndata.zarr",
        url: `${zarrUrl}/`,
        options: sortedObsSets,
        coordinationValues: { obsType: "cell" },
      },
      {
        fileType: "obsFeatureMatrix.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: "X" },
        coordinationValues: { obsType: "cell" },
      },
    ];

    if (hasSegmentations) {
      files.push({
        fileType: "obsSegmentations.json",
        url:
          appliedFilters.sample === "All" && appliedFilters.slide !== "All"
            ? segmentationsFile
            : `${segmentationsFile}?t=${globalUpdateSignal}`,
        coordinationValues: { obsType: "cell" },
      });
      files.push(
        isFiltered
          ? {
              fileType: "obsLocations.csv",
              url: `${apiOrigin}/api/vitessce/obs_locations.csv?${filterParams.toString()}`,
              options: {
                obsIndex: "obs_id",
                obsLocations: ["x", "y"],
              },
              coordinationValues: { obsType: "cell" },
            }
          : {
              fileType: "obsLocations.anndata.zarr",
              url: `${zarrUrl}/`,
              options: { path: spatialEmbeddingKey },
              coordinationValues: { obsType: "cell" },
            },
      );
    } else if (isFiltered) {
      files.push({
        fileType: "obsEmbedding.csv",
        url: `${apiOrigin}/api/vitessce/obs_locations.csv?${filterParams.toString()}`,
        options: {
          obsIndex: "obs_id",
          obsEmbedding: ["x", "y"],
        },
        coordinationValues: { obsType: "cell", embeddingType: "SPATIAL_VIEW" },
      });
    }

    const spatialViewConfig = hasSegmentations
      ? {
          component: "spatial",
          coordinationScopes: spatialScopes,
          props: { title: "Spatial (Segmentations)" },
        }
      : {
          component: "scatterplot",
          coordinationScopes: spatialScatterplotScopes,
          props: { title: "Spatial (Coordinates)" },
        };

    let layout;
    if (fullscreenMode === "spatial") {
      layout = [{ ...spatialViewConfig, x: 0, y: 0, w: 12, h: 12 }];
    } else if (fullscreenMode === "umap") {
      layout = [
        {
          component: "scatterplot",
          coordinationScopes: umapScopes,
          x: 0,
          y: 0,
          w: 12,
          h: 12,
          props: { title: "UMAP" },
        },
      ];
    } else if (fullscreenMode === "maps") {
      layout = [
        {
          component: "scatterplot",
          coordinationScopes: umapScopes,
          x: 0,
          y: 0,
          w: 6,
          h: 12,
          props: { title: "UMAP" },
        },
        { ...spatialViewConfig, x: 6, y: 0, w: 6, h: 12 },
      ];
    } else {
      layout = [
        {
          component: "scatterplot",
          coordinationScopes: umapScopes,
          x: 0,
          y: 0,
          w: 4,
          h: 12,
          props: { title: "UMAP" },
        },
        { ...spatialViewConfig, x: 4, y: 0, w: 4, h: 12 },
      ];

      if (hasSegmentations) {
        layout.push({
          component: "layerController",
          coordinationScopes: spatialScopes,
          x: 8,
          y: 0,
          w: 4,
          h: 2,
          props: { title: "Spatial Layers" },
        });
        layout.push({
          component: "obsSets",
          coordinationScopes: obsSetsScopes,
          x: 8,
          y: 2,
          w: 2,
          h: 4,
        });
        layout.push({
          component: "featureList",
          coordinationScopes: {
            featureSelection: "FS1",
            obsColorEncoding: "OCE1",
          },
          x: 10,
          y: 2,
          w: 2,
          h: 4,
        });
      } else {
        layout.push({
          component: "obsSets",
          coordinationScopes: obsSetsScopes,
          x: 8,
          y: 0,
          w: 2,
          h: 6,
        });
        layout.push({
          component: "featureList",
          coordinationScopes: {
            featureSelection: "FS1",
            obsColorEncoding: "OCE1",
          },
          x: 10,
          y: 0,
          w: 2,
          h: 6,
        });
      }
    }

    return {
      version: "1.0.15",
      name: "Interactive Explorer",
      initStrategy: "auto",
      datasets: [{ uid: "my-dataset", files }],
      coordinationSpace,
      layout,
    };
  }, [
    n,
    r,
    appliedFilters,
    clickedSlice,
    colorMap,
    embedding,
    dotSize,
    dynamicAnnotations,
    extraObsSets,
    spatialKey,
    zarrUrl,
    dataUrl,
    configB64,
    showClusterLabels,
    filterUmap,
    globalUpdateSignal,
    baseHasSegmentations,
    isAppliedFiltered,
    apiOrigin,
    segmentationsFile,
    segBudget.isChecking,
    usePolygons,
    fullscreenMode,
  ]);

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-40 flex flex-col bg-panel overflow-hidden"
          : "flex flex-col w-full h-full min-w-0 relative overflow-hidden"
      }
    >
      <div className="bg-panel border-b border-borderLight px-4 py-2 flex flex-wrap gap-x-5 gap-y-2 items-center z-10 shadow-sm">
        <span className="font-bold text-xs text-textMain uppercase tracking-wide">
          Spatial Filters:
        </span>
        <label className="text-xs font-semibold flex items-center gap-2 text-textMain">
          Slide:
          <select
            className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain outline-none focus:border-primary"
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
        <label className="text-xs font-semibold flex items-center gap-2 text-textMain">
          Sample:
          <select
            className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain outline-none disabled:opacity-50 focus:border-primary"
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
        <label className="text-xs font-semibold flex items-center gap-2 border-l border-borderMain pl-5 text-textMain">
          Color By:
          <select
            className="border border-primary rounded px-2 h-8 text-xs bg-primary-light text-primary-dark font-bold outline-none cursor-pointer focus:ring-1 focus:ring-primary"
            value={activeCategory}
            onChange={(e) => setActiveCategory(e.target.value)}
          >
            {dynamicAnnotations.map((ann) => (
              <option key={ann.name} value={ann.name}>
                {ann.name}
              </option>
            ))}
            {extraObsSets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {hasPendingFilterChanges && (
          <button
            type="button"
            onClick={handleApplyFilters}
            className="px-3 h-8 rounded bg-warning text-textInverse border border-warning-dark hover:bg-warning-dark text-xs font-bold shadow-sm transition-colors animate-pulse"
            title="Apply selected Slide, Sample, and Color By filters"
          >
            Apply Filters
          </button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <label
            className={`text-xs font-semibold flex items-center gap-1.5 ${
              selectedSlide === "All" && selectedSample === "All"
                ? "text-textMuted/50 cursor-not-allowed"
                : "text-textMuted cursor-pointer"
            }`}
            title="When unchecked, keeps the full-cohort UMAP visible while filtering only the Spatial view to the selected Slide/Sample"
          >
            <input
              type="checkbox"
              checked={filterUmap}
              disabled={selectedSlide === "All" && selectedSample === "All"}
              onChange={(e) => setFilterUmap(e.target.checked)}
              className="accent-primary"
            />
            Filter UMAP
          </label>
          <label className="text-xs font-semibold text-textMuted flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showClusterLabels}
              onChange={(e) => setShowClusterLabels(e.target.checked)}
              className="accent-primary"
            />
            Cluster Labels
          </label>
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className={`flex items-center gap-1.5 px-3 h-8 text-xs font-bold rounded border transition-colors shadow-sm cursor-pointer ${
              unsavedLassoCount > 0
                ? "bg-warning text-textInverse border-warning-dark hover:bg-warning-dark animate-pulse"
                : "bg-panel text-textMain border-borderMain hover:border-primary hover:text-primary"
            }`}
            title="Save lasso ROIs or manage cohorts"
          >
            {unsavedLassoCount > 0
              ? `Save Lasso (${unsavedLassoCount})`
              : `Cohorts (${cohorts.length})`}
          </button>
          <div
            className="inline-flex items-center rounded border border-borderMain bg-app p-0.5 h-8"
            role="group"
            aria-label="Fullscreen map view"
          >
            <button
              type="button"
              onClick={() =>
                setFullscreenMode((m) =>
                  m === "spatial" ? "split" : "spatial",
                )
              }
              aria-pressed={fullscreenMode === "spatial"}
              className={`flex items-center gap-1 px-2 h-full rounded text-xs font-semibold transition-colors cursor-pointer ${
                fullscreenMode === "spatial"
                  ? "bg-primary text-textInverse shadow-sm"
                  : "text-textMain hover:text-primary"
              }`}
              title="Fullscreen Spatial Map"
            >
              <Maximize2 size={12} aria-hidden="true" />
              Spatial
            </button>
            <button
              type="button"
              onClick={() =>
                setFullscreenMode((m) => (m === "umap" ? "split" : "umap"))
              }
              aria-pressed={fullscreenMode === "umap"}
              className={`flex items-center gap-1 px-2 h-full rounded text-xs font-semibold transition-colors cursor-pointer ${
                fullscreenMode === "umap"
                  ? "bg-primary text-textInverse shadow-sm"
                  : "text-textMain hover:text-primary"
              }`}
              title="Fullscreen UMAP"
            >
              <Maximize2 size={12} aria-hidden="true" />
              UMAP
            </button>
            <button
              type="button"
              onClick={() =>
                setFullscreenMode((m) => (m === "maps" ? "split" : "maps"))
              }
              aria-pressed={fullscreenMode === "maps"}
              className={`flex items-center gap-1 px-2 h-full rounded text-xs font-semibold transition-colors cursor-pointer ${
                fullscreenMode === "maps"
                  ? "bg-primary text-textInverse shadow-sm"
                  : "text-textMain hover:text-primary"
              }`}
              title="Fullscreen UMAP + Spatial Side-by-Side"
            >
              Both
            </button>
            {isFullscreen && (
              <button
                type="button"
                onClick={() => setFullscreenMode("split")}
                className="flex items-center gap-1 px-2 h-full rounded text-xs font-bold text-danger-dark hover:bg-danger-light transition-colors cursor-pointer ml-0.5"
                title="Exit Fullscreen (Esc)"
              >
                <Minimize2 size={12} aria-hidden="true" />
                Exit
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              setExportModalState({
                isOpen: true,
                layoutMode: "side-by-side",
                defaultFilename: `Figure_${appliedFilters.sample || appliedFilters.slide}.png`,
                defaultBg: "#ffffff",
              })
            }
            className="flex items-center gap-1.5 px-3 h-8 text-xs font-bold text-textInverse bg-primary border border-primary rounded hover:bg-primary-dark transition-colors shadow-sm"
            title="Open Publication Figure Builder (Side-by-Side, UMAP, or Spatial)"
          >
            <CameraIcon />
            Export Figure
          </button>
          <div className="border-l border-borderMain h-6 mx-0.5"></div>
          <InfoModal
            title={tabInfo.interactive.title}
            content={tabInfo.interactive.content}
          />
        </div>
      </div>

      {baseHasSegmentations &&
        segBudget.exceedsBudget &&
        !segBudget.forceLoad && (
          <SegmentationBudgetBanner
            fileSizeMB={segBudget.fileSizeMB}
            budgetMB={segBudget.budgetMB}
            onForceLoad={segBudget.triggerForceLoad}
            hint="Select a specific Sample for cell polygons"
          />
        )}
      <div
        ref={vitessceRef}
        className="flex-1 w-full h-full min-h-0 relative overflow-hidden"
      >
        {appliedFilters.slide && compositionData && config ? (
          <Vitessce
            key={`vitessce-${n}-${r}-${appliedFilters.category}-${appliedFilters.slide}-${appliedFilters.sample}-${usePolygons ? "poly" : "pts"}-${appliedFilters.slide !== "All" || appliedFilters.sample !== "All" ? (filterUmap ? "uf" : "ug") : "all"}-${fullscreenMode}`}
            config={config}
            theme="light"
            onConfigChange={(nextCfg) => {
              const cs = nextCfg?.coordinationSpace || {};
              const addSets = cs.additionalObsSets;
              if (addSets) {
                Object.values(addSets).forEach((s) => {
                  if (s?.tree) syncVitessceSelections(s);
                });
              }

              const firstNum = (obj) =>
                obj
                  ? Object.values(obj).find(
                      (v) => typeof v === "number" && Number.isFinite(v),
                    )
                  : undefined;
              const firstVal = (obj) =>
                obj ? Object.values(obj).find((v) => v != null) : undefined;

              const numOrUndef = (v) =>
                typeof v === "number" && Number.isFinite(v) ? v : undefined;

              // Look up each view's explicit coordinationScopes rather than taking
              // Object.values(...)[0]: Vitessce's initStrategy="auto" injects default
              // "A" scope keys that sort alphabetically before our active scopes
              // (e.g. OCE1, FS1, CVM1, OSS1, SSL1, or auto-assigned UMAP camera scopes).
              const umapView = nextCfg?.layout?.find(
                (v) =>
                  v.component === "scatterplot" && v.props?.title === "UMAP",
              );
              const spatialView = nextCfg?.layout?.find(
                (v) => v.component === "spatial",
              );

              const nextLive = { ...liveVitessceStateRef.current };
              const szScope = spatialView?.coordinationScopes?.spatialZoom;
              const sxScope = spatialView?.coordinationScopes?.spatialTargetX;
              const syScope = spatialView?.coordinationScopes?.spatialTargetY;
              const sZoom =
                (szScope ? numOrUndef(cs.spatialZoom?.[szScope]) : undefined) ??
                firstNum(cs.spatialZoom);
              if (sZoom !== undefined) nextLive.spatialZoom = sZoom;
              const sTx =
                (sxScope
                  ? numOrUndef(cs.spatialTargetX?.[sxScope])
                  : undefined) ?? firstNum(cs.spatialTargetX);
              if (sTx !== undefined) nextLive.spatialTargetX = sTx;
              const sTy =
                (syScope
                  ? numOrUndef(cs.spatialTargetY?.[syScope])
                  : undefined) ?? firstNum(cs.spatialTargetY);
              if (sTy !== undefined) nextLive.spatialTargetY = sTy;

              const ezScope = umapView?.coordinationScopes?.embeddingZoom;
              const exScope = umapView?.coordinationScopes?.embeddingTargetX;
              const eyScope = umapView?.coordinationScopes?.embeddingTargetY;
              const eZoom = ezScope
                ? numOrUndef(cs.embeddingZoom?.[ezScope])
                : undefined;
              if (eZoom !== undefined) nextLive.embeddingZoom = eZoom;
              const eTx = exScope
                ? numOrUndef(cs.embeddingTargetX?.[exScope])
                : undefined;
              if (eTx !== undefined) nextLive.embeddingTargetX = eTx;
              const eTy = eyScope
                ? numOrUndef(cs.embeddingTargetY?.[eyScope])
                : undefined;
              if (eTy !== undefined) nextLive.embeddingTargetY = eTy;

              const oceScope =
                spatialView?.coordinationScopes?.obsColorEncoding || "OCE1";
              const colorEnc =
                cs.obsColorEncoding?.[oceScope] ??
                firstVal(cs.obsColorEncoding);
              if (typeof colorEnc === "string")
                nextLive.obsColorEncoding = colorEnc;

              const fsScope =
                spatialView?.coordinationScopes?.featureSelection || "FS1";
              const featSel =
                cs.featureSelection?.[fsScope] ?? firstVal(cs.featureSelection);
              if (Array.isArray(featSel)) {
                nextLive.activeGene = featSel[0] || null;
              } else if (featSel === null) {
                nextLive.activeGene = null;
              }

              const cvmScope =
                spatialView?.coordinationScopes?.featureValueColormap || "CVM1";
              const cmap =
                cs.featureValueColormap?.[cvmScope] ??
                firstVal(cs.featureValueColormap);
              if (typeof cmap === "string")
                nextLive.featureValueColormap = cmap;

              const cvmrScope =
                spatialView?.coordinationScopes?.featureValueColormapRange;
              const cmapRange =
                (cvmrScope
                  ? cs.featureValueColormapRange?.[cvmrScope]
                  : undefined) ?? firstVal(cs.featureValueColormapRange);
              if (Array.isArray(cmapRange) && cmapRange.length === 2) {
                nextLive.featureValueColormapRange = cmapRange;
              }

              const ossScope =
                spatialView?.coordinationScopes?.obsSetSelection || "OSS1";
              const obsSel =
                cs.obsSetSelection?.[ossScope] ?? firstVal(cs.obsSetSelection);
              if (obsSel !== undefined) nextLive.obsSetSelection = obsSel;

              const addSetScope =
                spatialView?.coordinationScopes?.additionalObsSets;
              const addSetObj =
                (addSetScope
                  ? cs.additionalObsSets?.[addSetScope]
                  : undefined) ?? firstVal(cs.additionalObsSets);
              if (addSetObj !== undefined)
                nextLive.additionalObsSets = addSetObj;

              const sslScope =
                spatialView?.coordinationScopes?.spatialSegmentationLayer ||
                "SSL1";
              const segLayer =
                cs.spatialSegmentationLayer?.[sslScope] ??
                firstVal(cs.spatialSegmentationLayer);
              if (segLayer && typeof segLayer === "object") {
                if (typeof segLayer.opacity === "number")
                  nextLive.segOpacity = segLayer.opacity;
                if (typeof segLayer.stroked === "boolean")
                  nextLive.segStroked = segLayer.stroked;
              }

              liveVitessceStateRef.current = nextLive;
            }}
          />
        ) : (
          <div className="flex items-center justify-center w-full h-full text-textMuted font-bold">
            Loading spatial data...
          </div>
        )}

        <ExportImageModal
          isOpen={exportModalState.isOpen}
          onClose={() =>
            setExportModalState((prev) => ({ ...prev, isOpen: false }))
          }
          enableFigureBuilder={true}
          defaultLayoutMode={exportModalState.layoutMode}
          defaultFilename={exportModalState.defaultFilename}
          defaultBg={exportModalState.defaultBg}
          defaultTitle={`${appliedFilters.category} — ${appliedFilters.sample !== "All" ? appliedFilters.sample : appliedFilters.slide}`}
          defaultSubtitle={`Slide: ${appliedFilters.slide} · Sample: ${appliedFilters.sample}${n && n !== "N/A" && r && r !== "N/A" ? ` · n_neighbors=${n}, res=${r}` : ""}${
            currentDataCounts
              ? ` · n = ${Object.values(currentDataCounts)
                  .reduce((a, b) => a + b, 0)
                  .toLocaleString()} cells`
              : ""
          }`}
          onExport={async (settings) => {
            try {
              await downloadVitessceFigure({
                containerRef: vitessceRef,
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
                spatialZoom: liveVitessceStateRef.current?.spatialZoom ?? null,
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
                  liveState: { ...liveVitessceStateRef.current },
                },
              });
            } catch (err) {
              console.error("Export Error:", err);
              alert("Export failed. Check the console for details.");
            }
            setExportModalState((prev) => ({ ...prev, isOpen: false }));
          }}
        />

        {!isFullscreen && (
          <div className="absolute bottom-0 right-0 w-1/3 h-[48%] bg-panel z-10 border-t border-l border-borderLight p-3 flex flex-col shadow-[-4px_-4px_8px_-1px_rgba(0,0,0,0.05)]">
            <div className="flex justify-between items-center mb-2 pb-2 border-b border-borderLight">
              <span className="text-sm font-bold text-textMain uppercase tracking-wide">
                Composition:{" "}
                <span className="text-primary">{appliedFilters.category}</span>
              </span>
              {clickedSlice && (
                <button
                  onClick={() => setClickedSlice(null)}
                  className="text-xs font-semibold bg-danger-light border border-danger-light text-danger-dark px-3 py-1 rounded shadow-sm hover:bg-danger hover:text-textInverse transition cursor-pointer"
                >
                  ✕ Clear Plot Filter: <b>{clickedSlice}</b>
                </button>
              )}
            </div>
            <div className="flex-1 min-h-0 relative">
              {pieChartData ? (
                <Plot
                  data={pieChartData}
                  layout={{
                    autosize: true,
                    margin: { l: 60, r: 60, t: 40, b: 40 },
                    showlegend: true,
                    paper_bgcolor: themeColors.paper,
                    plot_bgcolor: themeColors.paper,
                    font: { color: themeColors.label },
                  }}
                  config={{
                    displayModeBar: true,
                    toImageButtonOptions: {
                      format: "svg",
                      filename: `composition_${appliedFilters.slide}_${appliedFilters.sample}`,
                    },
                  }}
                  useResizeHandler={true}
                  style={{ width: "100%", height: "100%" }}
                  onHover={(data) => setHoveredSlice(data.points[0].label)}
                  onUnhover={() => setHoveredSlice(null)}
                  onClick={(data) =>
                    setClickedSlice(
                      data.points[0].label === clickedSlice
                        ? null
                        : data.points[0].label,
                    )
                  }
                />
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-textMuted">
                  Loading composition data...
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
