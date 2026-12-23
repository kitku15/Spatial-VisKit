"use client";

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Dna,
  Lasso,
  Layers,
  Loader2,
  Maximize,
  PanelRight,
  PieChart,
  Search,
  Settings2,
  Shuffle,
  X,
} from "lucide-react";
import { API_BASE_URL, themeColors } from "@/config/config";
import { resolveCategoryColor } from "@/utils/colorUtils";
import { useSelections } from "@/providers/selectionContext";
import { ViewerContext } from "@/providers/viewerContext";
import {
  findCustomCategory,
  remapPolygonMeshTypes,
  remapTissue3DSlideCategory,
} from "@/hooks/useCustomCategories";
import { useGenesQuery } from "@/hooks/useDatasetQueries";
import Plot from "@/components/ui/PlotlyChart";
import SlidingPillGroup from "@/components/ui/SlidingPillGroup";
import TabLoadingScreen from "@/components/ui/TabLoadingScreen";
import LassoOverlay from "@/components/spatial/LassoOverlay";
import {
  displayColor3D,
  NEIGHBOURHOOD_RADIUS_UM,
  Tissue3DScene,
  type LayerLabelAnchor,
  type SampleLabelAnchor,
} from "@/lib/tissue3d/Tissue3DScene";
import {
  decodeFeatureOverlay,
  decodePolygonMesh,
  decodeTissue3DPayload,
  type CompartmentDef,
  type DecodedFeatureOverlay,
  type DepthMode,
  type FeatureOverlayApiPayload,
  type PolygonMeshApiPayload,
  type Tissue3DApiPayload,
  type Tissue3DDecodedSlide,
  type Tissue3DNeighborResponse,
} from "@/lib/tissue3d/types";
import CellInspectorCard from "./CellInspectorCard";
import CompartmentEditorModal from "./CompartmentEditorModal";

type SavedLassoRegion = {
  id: string;
  name: string;
  count: number;
  viewerIndices: number[];
};

type Props = {
  dataUrl: string;
  configB64?: string;
  slide: string;
  sample: string;
  categoryCol: string;
  categoryLabel: string;
  categoryOptions?: string[];
  onCategoryChange?: (categoryName: string) => void;
  embedding: string;
  viewLayout?: "Tissue" | "UMAP" | "Both";
  onViewLayoutChange?: (layout: "Tissue" | "UMAP" | "Both") => void;
  onUnfilterUmap?: () => void;
  onSelectSample?: (sampleId: string) => void;
  customColors?: Record<string, Record<string, string>>;
  compositionCounts?: Record<string, number> | null;
};

const DEFAULT_COMPARTMENTS: CompartmentDef[] = [
  { id: "comp_epi", name: "Epithelium", members: [] },
  { id: "comp_stroma", name: "Stroma", members: [] },
  { id: "comp_immune", name: "Immune", members: [] },
];

const COLORMAP_GRADIENTS: Record<0 | 1 | 2, string> = {
  0: "linear-gradient(to right, #24293d, #8c1f8f, #e85770, #fce361)",
  1: "linear-gradient(to right, #24293d, #36618c, #29ad85, #f5e638)",
  2: "linear-gradient(to right, #1f2433, #802475, #eb5c47, #fcf0b8)",
};

function storageKeyForCompartments(dataUrl: string, categoryCol: string) {
  return `svk_tissue3d_compartments::${dataUrl}::${categoryCol}`;
}

function storageKeyForViewState(dataUrl: string) {
  return `svk_tissue3d_viewstate::${dataUrl}`;
}

export default function Tissue3DExplorer({
  dataUrl,
  configB64,
  slide,
  sample,
  categoryCol,
  categoryLabel,
  categoryOptions = [],
  onCategoryChange,
  embedding,
  viewLayout = "Tissue",
  onViewLayoutChange,
  onUnfilterUmap,
  onSelectSample,
  customColors = {},
  compositionCounts = null,
}: Props) {
  const { syncVitessceSelections } = useSelections();
  const { data: genesList = [] } = useGenesQuery(dataUrl);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<Tissue3DScene | null>(null);
  const sampleLabelRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const layerLabelRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const polyAbortRef = useRef<AbortController | null>(null);

  const [slideData, setSlideData] = useState<Tissue3DDecodedSlide | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive 3D & 2D controls
  const [depthMode, setDepthMode] = useState<DepthMode>("flat");
  const [zScale, setZScale] = useState(450);
  const [layerGap, setLayerGap] = useState(260);
  const [dotScale, setDotScale] = useState(1.0);
  const [umapT, setUmapT] = useState(0);
  const [showSidePanel, setShowSidePanel] = useState(true);
  const [sideTab, setSideTab] = useState<"legend" | "genes" | "composition">(
    "legend",
  );
  const [showSampleLabels, setShowSampleLabels] = useState(true);
  const [labelCol, setLabelCol] = useState("");
  const [expandedSamples, setExpandedSamples] = useState<Set<string>>(
    () => new Set(),
  );
  const [dimmedTypes, setDimmedTypes] = useState<Set<number>>(() => new Set());
  const [renderPolygons, setRenderPolygons] = useState(true);
  const [polyStatus, setPolyStatus] = useState<
    "idle" | "loading" | "ready" | "tooLarge" | "unavailable"
  >("idle");
  const [polygonCount, setPolygonCount] = useState(0);

  // Gene Expression Overlay
  const [geneSearch, setGeneSearch] = useState("");
  const [activeGene, setActiveGene] = useState<string | null>(null);
  const [geneOverlay, setGeneOverlay] = useState<DecodedFeatureOverlay | null>(
    null,
  );
  const [geneLoading, setGeneLoading] = useState(false);
  const [geneThreshold, setGeneThreshold] = useState(0);
  const [geneColormap, setGeneColormap] = useState<0 | 1 | 2>(0);

  // Freehand Lasso -> CohortDrawer + live visual highlight on Tissue & UMAP
  const [lassoActive, setLassoActive] = useState(false);
  const [lassoToast, setLassoToast] = useState<string | null>(null);
  const [savedLassos, setSavedLassos] = useState<SavedLassoRegion[]>([]);
  const [activeLassoId, setActiveLassoId] = useState<string | null>(null);
  const lassoSeqRef = useRef(1);
  const sliderSyncRef = useRef(false);

  // Manual compartments
  const [compartments, setCompartments] =
    useState<CompartmentDef[]>(DEFAULT_COMPARTMENTS);
  const [showCompartmentModal, setShowCompartmentModal] = useState(false);

  // Single-cell inspector
  const [pickedCellIdx, setPickedCellIdx] = useState<number | null>(null);
  const [neighborData, setNeighborData] =
    useState<Tissue3DNeighborResponse | null>(null);
  const [neighborLoading, setNeighborLoading] = useState(false);
  const [neighborError, setNeighborError] = useState<string | null>(null);

  // Load saved manual compartments & persisted depthMode / layerGap
  const hasSavedLayerGapRef = useRef(false);

  useEffect(() => {
    if (!dataUrl) return;
    try {
      const saved = window.localStorage.getItem(storageKeyForViewState(dataUrl));
      if (saved) {
        const parsed = JSON.parse(saved) as {
          depthMode?: DepthMode;
          layerGap?: number;
        };
        if (
          parsed.depthMode === "flat" ||
          parsed.depthMode === "measured" ||
          parsed.depthMode === "compartments" ||
          parsed.depthMode === "cellTypes"
        ) {
          setDepthMode(parsed.depthMode);
        }
        if (typeof parsed.layerGap === "number" && parsed.layerGap >= 40) {
          setLayerGap(parsed.layerGap);
          hasSavedLayerGapRef.current = true;
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [dataUrl]);

  useEffect(() => {
    if (!dataUrl) return;
    try {
      window.localStorage.setItem(
        storageKeyForViewState(dataUrl),
        JSON.stringify({ depthMode, layerGap }),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [dataUrl, depthMode, layerGap]);

  useEffect(() => {
    if (!dataUrl || !categoryCol) return;
    try {
      const saved = window.localStorage.getItem(
        storageKeyForCompartments(dataUrl, categoryCol),
      );
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCompartments(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setCompartments(DEFAULT_COMPARTMENTS);
  }, [dataUrl, categoryCol]);

  const handleCompartmentsChange = useCallback(
    (next: CompartmentDef[]) => {
      setCompartments(next);
      try {
        window.localStorage.setItem(
          storageKeyForCompartments(dataUrl, categoryCol),
          JSON.stringify(next),
        );
      } catch {
        // ignore storage quota errors
      }
    },
    [dataUrl, categoryCol],
  );

  const viewerCtx = useContext(ViewerContext) as {
    customCategories?: unknown[];
  } | null;
  const activeCustomCategory = useMemo(
    () => findCustomCategory(viewerCtx?.customCategories, categoryCol),
    [viewerCtx?.customCategories, categoryCol],
  );
  const backendCategoryCol = activeCustomCategory?.sourceCol || categoryCol;

  // Fetch /api/tissue3d/slide whenever filters change
  useEffect(() => {
    if (!dataUrl || !backendCategoryCol) return;
    let cancelled = false;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    setPickedCellIdx(null);
    setNeighborData(null);
    setDimmedTypes(new Set());
    setPolygonCount(0);
    setSavedLassos([]);
    setActiveLassoId(null);

    const params = new URLSearchParams({
      data_url: dataUrl,
      slide: slide || "All",
      sample: sample || "All",
      category: backendCategoryCol,
      embedding: embedding || "obsm/X_umap",
      label_col: labelCol,
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/tissue3d/slide?${params.toString()}`, {
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || `HTTP ${res.status}`);
        }
        return (await res.json()) as Tissue3DApiPayload;
      })
      .then((raw) => {
        if (cancelled) return;
        const rawDecoded = decodeTissue3DPayload(raw);
        const decoded = activeCustomCategory
          ? (remapTissue3DSlideCategory(
              rawDecoded,
              activeCustomCategory,
            ) as Tissue3DDecodedSlide)
          : rawDecoded;
        setSlideData(decoded);
        if (!labelCol && decoded.activeLabelCol) {
          setLabelCol(decoded.activeLabelCol);
        }
        const span = Math.max(
          decoded.bounds.max[0] - decoded.bounds.min[0],
          decoded.bounds.max[1] - decoded.bounds.min[1],
          200,
        );
        setZScale(Math.round(Math.max(120, Math.min(span * 0.14, 1200))));
        if (!hasSavedLayerGapRef.current) {
          setLayerGap(Math.round(Math.max(100, Math.min(span * 0.08, 600))));
        }
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || ctrl.signal.aborted) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [
    dataUrl,
    configB64,
    slide,
    sample,
    backendCategoryCol,
    activeCustomCategory,
    embedding,
    labelCol,
  ]);

  // Fetch continuous gene expression overlay when activeGene is set
  useEffect(() => {
    if (!dataUrl || !activeGene) {
      setGeneOverlay(null);
      setGeneLoading(false);
      return;
    }
    let cancelled = false;
    setGeneLoading(true);
    const params = new URLSearchParams({
      data_url: dataUrl,
      slide: slide || "All",
      sample: sample || "All",
      feature_type: "gene",
      feature_name: activeGene,
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/tissue3d/feature?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return (await res.json()) as FeatureOverlayApiPayload;
      })
      .then((raw) => {
        if (cancelled) return;
        setGeneOverlay(decodeFeatureOverlay(raw));
        setGeneLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setGeneOverlay(null);
        setGeneLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dataUrl, configB64, slide, sample, activeGene]);

  // Color map synced with Spatial-VisKit's customColors
  const colorMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (!slideData) return map;
    slideData.cellTypeNames.forEach((name, idx) => {
      map[name] = resolveCategoryColor(categoryCol, name, customColors, idx);
    });
    return map;
  }, [slideData, categoryCol, customColors]);

  const hexPalette = useMemo(
    () =>
      slideData
        ? slideData.cellTypeNames.map((name) => colorMap[name] || "#94a3b8")
        : [],
    [slideData, colorMap],
  );

  // Natural-sorted legend entries
  const sortedLegendEntries = useMemo(() => {
    if (!slideData) return [];
    return slideData.cellTypeNames
      .map((name, idx) => ({
        name,
        idx,
        count: slideData.cellTypeCounts[idx] ?? 0,
      }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
  }, [slideData]);

  // Filtered gene list for Genes tab
  const filteredGenes = useMemo(() => {
    const rnaGenes = (genesList as { original: string; type?: string }[])
      .filter((g) => g.type !== "TF")
      .map((g) => g.original);
    const q = geneSearch.trim().toLowerCase();
    const list = q
      ? rnaGenes.filter((g) => g.toLowerCase().includes(q))
      : rnaGenes;
    return list.slice(0, 150);
  }, [genesList, geneSearch]);

  // Compute layer stack & offsets for Compartments / Cell Types
  const { activeLayers, layerOffsets } = useMemo(() => {
    if (!slideData) {
      return {
        activeLayers: [] as { name: string; offset: number }[],
        layerOffsets: [] as number[],
      };
    }
    const names = slideData.cellTypeNames;
    if (depthMode === "cellTypes") {
      const ordered = [...sortedLegendEntries];
      const mid = (ordered.length - 1) / 2;
      const offsets = new Array(names.length).fill(0);
      const layers = ordered.map((entry, i) => {
        const offset = i - mid;
        offsets[entry.idx] = offset;
        return { name: entry.name, offset };
      });
      return { activeLayers: layers, layerOffsets: offsets };
    }

    const assigned = new Map<string, number>();
    const nonEmpty: { name: string; members: number[] }[] = [];
    compartments.forEach((comp) => {
      const memberIndices = comp.members
        .map((m) => names.indexOf(m))
        .filter((i) => i >= 0);
      if (memberIndices.length > 0) {
        const layerIdx = nonEmpty.length;
        nonEmpty.push({ name: comp.name, members: memberIndices });
        memberIndices.forEach((mi) => assigned.set(names[mi], layerIdx));
      }
    });

    const unassignedIndices = names
      .map((_, i) => i)
      .filter((i) => !assigned.has(names[i]));
    if (unassignedIndices.length > 0) {
      nonEmpty.push({ name: "Other", members: unassignedIndices });
    }

    const mid = (nonEmpty.length - 1) / 2;
    const offsets = new Array(names.length).fill(0);
    const layers = nonEmpty.map((g, i) => {
      const offset = i - mid;
      g.members.forEach((mi) => {
        offsets[mi] = offset;
      });
      return { name: g.name, offset };
    });

    return { activeLayers: layers, layerOffsets: offsets };
  }, [slideData, depthMode, compartments, sortedLegendEntries]);

  // Mount Three.js scene once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const scene = new Tissue3DScene(host);
    scene.onCellPicked = (idx) => {
      setPickedCellIdx(idx);
      if (idx !== null) setShowSidePanel(true);
    };
    scene.onClearLasso = () => {
      setActiveLassoId(null);
    };
    sceneRef.current = scene;
    (host as unknown as Record<string, unknown>).__capturePng = () =>
      scene.capturePngDataUrl();
    return () => {
      polyAbortRef.current?.abort();
      delete (host as unknown as Record<string, unknown>).__capturePng;
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Push decoded slide into Three.js scene & load filled polygon mesh when enabled
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    scene.setSlide(slideData, hexPalette);
    scene.setDepthMode(depthMode, layerOffsets, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideData]);

  // Fetch binary triangulated filled-polygon mesh for the active slide/sample
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData || !dataUrl) return;
    scene.setRenderPolygons(renderPolygons);
    if (!renderPolygons) {
      return;
    }

    polyAbortRef.current?.abort();
    const ctrl = new AbortController();
    polyAbortRef.current = ctrl;
    setPolyStatus("loading");

    const params = new URLSearchParams({
      data_url: dataUrl,
      slide: slide || "All",
      sample: sample || "All",
      category: backendCategoryCol || "",
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/tissue3d/polygon_mesh?${params.toString()}`, {
      signal: ctrl.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(await r.text());
        return (await r.json()) as PolygonMeshApiPayload;
      })
      .then((raw) => {
        if (ctrl.signal.aborted) return;
        if (raw.tooLarge) {
          setPolyStatus("tooLarge");
          setPolygonCount(0);
          scene.setPolygonMesh(null);
          return;
        }
        const rawDecoded = decodePolygonMesh(raw);
        if (!rawDecoded) {
          setPolyStatus("unavailable");
          setPolygonCount(0);
          scene.setPolygonMesh(null);
          return;
        }
        const decoded = activeCustomCategory
          ? remapPolygonMeshTypes(rawDecoded, slideData)
          : rawDecoded;
        scene.setPolygonMesh(decoded);
        setPolygonCount(decoded.polygonCount);
        setPolyStatus("ready");
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setPolyStatus("unavailable");
        setPolygonCount(0);
      });

    return () => {
      ctrl.abort();
    };
  }, [
    slideData,
    renderPolygons,
    dataUrl,
    configB64,
    slide,
    sample,
    backendCategoryCol,
    activeCustomCategory,
  ]);

  // Sync active Lasso ROI visual highlight to GPU mask (highlights on BOTH Tissue & UMAP)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const region = savedLassos.find((r) => r.id === activeLassoId);
    scene.setLassoMask(region ? region.viewerIndices : null);
  }, [activeLassoId, savedLassos]);

  // Sync viewLayout ("Tissue" | "UMAP" | "Both") with Three.js scene & smart UMAP guards
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;

    if (viewLayout === "UMAP") {
      setDepthMode((cur) => (cur === "measured" ? "flat" : cur));
      setRenderPolygons(false);
    }

    if (sliderSyncRef.current) {
      sliderSyncRef.current = false;
      return;
    }

    if (viewLayout === "Both") {
      scene.setSplitUmapMode(true);
      scene.setUmapImmediate(0);
      setUmapT(0);
      scene.fitSlide(200);
    } else if (viewLayout === "UMAP") {
      scene.setSplitUmapMode(false);
      setUmapT(1);
      scene.animateUmap(1, 380);
    } else {
      scene.setSplitUmapMode(false);
      setUmapT(0);
      scene.animateUmap(0, 380);
    }
  }, [viewLayout, slideData]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const cmNames: Record<0 | 1 | 2, "plasma" | "viridis" | "magma"> = {
      0: "plasma",
      1: "viridis",
      2: "magma",
    };
    (host as unknown as Record<string, unknown>).__reportMeta = {
      activeGene,
      geneColormap: cmNames[geneColormap],
      geneMin: geneOverlay ? geneOverlay.min.toFixed(1) : "0.0",
      geneMax: geneOverlay ? geneOverlay.scaleMax.toFixed(1) : "1.0",
      depthMode,
      renderPolygons,
      totalCells: slideData?.cellCount ?? null,
      legendItems:
        sortedLegendEntries.length > 0
          ? sortedLegendEntries.map((entry) => ({
              label: entry.name,
              color: colorMap[entry.name] || "#94a3b8",
            }))
          : [],
      singleSampleCondition:
        slideData && slideData.samples.length === 1
          ? [
              slideData.samples[0].conditionLabel,
              slideData.samples[0].secondaryLabel,
            ]
              .filter(Boolean)
              .join(" · ")
          : "",
    };
  }, [
    activeGene,
    geneColormap,
    geneOverlay,
    depthMode,
    renderPolygons,
    slideData,
    sortedLegendEntries,
    colorMap,
  ]);

  // Sync palette, depth mode, gene overlay, dot scale, lasso controls lock
  useEffect(() => {
    if (sceneRef.current && hexPalette.length > 0) {
      sceneRef.current.setPalette(hexPalette);
    }
  }, [hexPalette]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    scene.setDepthMode(depthMode, layerOffsets, 450);
  }, [depthMode, layerOffsets, slideData]);

  useEffect(() => {
    sceneRef.current?.setZScale(zScale);
  }, [zScale]);

  useEffect(() => {
    sceneRef.current?.setLayerGap(layerGap);
  }, [layerGap]);

  useEffect(() => {
    sceneRef.current?.setPointSizeScale(dotScale);
  }, [dotScale]);

  useEffect(() => {
    sceneRef.current?.setDimmedTypes(dimmedTypes);
  }, [dimmedTypes]);

  useEffect(() => {
    sceneRef.current?.setControlsEnabled(!lassoActive);
  }, [lassoActive]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    if (geneOverlay && geneOverlay.cellCount === slideData.cellCount) {
      scene.setFeatureValues(
        geneOverlay.values,
        geneThreshold / 100,
        geneColormap,
      );
    } else {
      scene.setFeatureValues(null);
    }
  }, [geneOverlay, slideData, geneThreshold, geneColormap]);

  useEffect(() => {
    sceneRef.current?.setFeatureStyle(geneThreshold / 100, geneColormap);
  }, [geneThreshold, geneColormap]);

  // Wire floating sample & layer labels
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    const anchors: SampleLabelAnchor[] = [];
    if (showSampleLabels && viewLayout !== "UMAP" && slideData.samples.length > 0) {
      for (const s of slideData.samples) {
        const el = sampleLabelRefs.current.get(s.id);
        if (!el) continue;
        anchors.push({
          element: el,
          x: (s.bounds.min[0] + s.bounds.max[0]) / 2,
          y: s.bounds.max[1],
          side: "top",
        });
      }
    }
    scene.setSampleLabels(anchors);
  }, [slideData, showSampleLabels, expandedSamples, viewLayout]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const anchors: LayerLabelAnchor[] = [];
    for (const l of activeLayers) {
      const el = layerLabelRefs.current.get(l.name);
      if (el) anchors.push({ element: el, offset: l.offset });
    }
    scene.setLayerLabels(anchors, 20);
  }, [activeLayers]);

  // Fetch single-cell Delaunay contacts & 54 µm neighbourhood on click
  useEffect(() => {
    if (pickedCellIdx === null || !slideData) {
      setNeighborData(null);
      setNeighborError(null);
      setNeighborLoading(false);
      return;
    }
    let cancelled = false;
    setNeighborLoading(true);
    setNeighborError(null);

    const params = new URLSearchParams({
      data_url: dataUrl,
      slide: slide || "All",
      sample: sample || "All",
      category: backendCategoryCol,
      cell_idx: String(pickedCellIdx),
      radius_um: String(NEIGHBOURHOOD_RADIUS_UM),
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/tissue3d/neighbors?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return (await res.json()) as Tissue3DNeighborResponse;
      })
      .then((res) => {
        if (cancelled) return;
        setNeighborData(res);
        setNeighborLoading(false);
        sceneRef.current?.setDirectNeighbours(res.directNeighbours);
      })
      .catch((err) => {
        if (cancelled) return;
        setNeighborError(err instanceof Error ? err.message : String(err));
        setNeighborLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pickedCellIdx, slideData, dataUrl, configB64, slide, sample, backendCategoryCol]);

  // Keyboard shortcuts (U = Tissue/UMAP morph, H = side panel, L = Lasso ROI, Esc = cancel)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "h" || e.key === "H") {
        setShowSidePanel((v) => !v);
      } else if (e.key === "l" || e.key === "L") {
        setLassoActive((v) => !v);
      } else if (
        (e.key === "u" || e.key === "U") &&
        slideData?.hasUmap &&
        viewLayout !== "Both"
      ) {
        const next = umapT > 0.5 ? 0 : 1;
        setUmapT(next);
        sceneRef.current?.animateUmap(next);
        sliderSyncRef.current = true;
        onViewLayoutChange?.(next > 0.5 ? "UMAP" : "Tissue");
      } else if (e.key === "Escape") {
        if (lassoActive) setLassoActive(false);
        else if (pickedCellIdx !== null) sceneRef.current?.setPickedCell(null);
        else if (activeLassoId !== null) setActiveLassoId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    slideData,
    pickedCellIdx,
    lassoActive,
    viewLayout,
    umapT,
    activeLassoId,
    onViewLayoutChange,
  ]);

  const handleLassoComplete = useCallback(
    async (screenPts: [number, number][]) => {
      setLassoActive(false);
      const scene = sceneRef.current;
      if (!scene || !dataUrl) return;
      const viewerIndices = scene.selectCellsInScreenLasso(screenPts);
      if (viewerIndices.length === 0) {
        setLassoToast("No cells inside drawn region.");
        setTimeout(() => setLassoToast(null), 2600);
        return;
      }
      try {
        const params = new URLSearchParams({ data_url: dataUrl });
        if (configB64) params.set("config_b64", configB64);
        const res = await fetch(
          `${API_BASE_URL}/api/tissue3d/lasso_ids?${params.toString()}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              viewer_indices: viewerIndices,
              slide: slide || "All",
              sample: sample || "All",
            }),
          },
        );
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { count: number; cellIds: string[] };
        const seq = lassoSeqRef.current++;
        const name = `Selection ${seq}`;
        const id = `lasso_${Date.now()}_${seq}`;
        const newRegion: SavedLassoRegion = {
          id,
          name,
          count: data.count,
          viewerIndices,
        };
        setSavedLassos((prev) => [...prev, newRegion]);
        setActiveLassoId(id);
        setSideTab("legend");
        setShowSidePanel(true);
        (syncVitessceSelections as (arg: unknown) => void)({
          tree: [
            {
              name: "Lasso Selections",
              children: [
                { name, set: data.cellIds.map((cellId) => [cellId, null]) },
              ],
            },
          ],
        });
        setLassoToast(
          `Highlighted & saved "${name}" (${data.count.toLocaleString()} cells) to Cohorts`,
        );
        setTimeout(() => setLassoToast(null), 4000);
      } catch (err) {
        setLassoToast(
          `Lasso failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        setTimeout(() => setLassoToast(null), 3500);
      }
    },
    [dataUrl, configB64, slide, sample, syncVitessceSelections],
  );

  const toggleCellTypeDim = (typeIdx: number) => {
    setDimmedTypes((prev) => {
      if (!slideData) return prev;
      const totalTypes = slideData.cellTypeNames.length;
      if (prev.size === 0) {
        const next = new Set<number>();
        for (let i = 0; i < totalTypes; i++) {
          if (i !== typeIdx) next.add(i);
        }
        return next;
      }
      const next = new Set(prev);
      if (next.has(typeIdx)) next.delete(typeIdx);
      else next.add(typeIdx);
      if (next.size >= totalTypes) return new Set();
      return next;
    });
  };

  const toggleSampleExpand = (sampleId: string) => {
    setExpandedSamples((prev) => {
      const next = new Set(prev);
      if (next.has(sampleId)) next.delete(sampleId);
      else next.add(sampleId);
      return next;
    });
  };

  // Donut composition chart data
  const pieChartData = useMemo(() => {
    const countsObj =
      compositionCounts ||
      (slideData
        ? Object.fromEntries(
            slideData.cellTypeNames.map((n, i) => [
              n,
              slideData.cellTypeCounts[i] ?? 0,
            ]),
          )
        : null);
    if (!countsObj) return null;
    const labels = Object.keys(countsObj);
    const values = Object.values(countsObj);
    const colors = labels.map((l) => colorMap[l] || "#94a3b8");
    return [
      {
        type: "pie",
        hole: 0.42,
        labels,
        values,
        marker: { colors },
        textinfo: "percent",
        textposition: "inside",
        hoverinfo: "label+value+percent",
      },
    ];
  }, [compositionCounts, slideData, colorMap]);

  const isUmapOnly =
    viewLayout === "UMAP" || (viewLayout !== "Both" && umapT >= 0.5);

  const isFilteredSubset =
    (Boolean(slide) && slide !== "All") ||
    (Boolean(sample) && sample !== "All");
  const isUmapVisible =
    viewLayout === "UMAP" || viewLayout === "Both" || umapT > 0.05;
  const filterScopeLabel =
    slide && slide !== "All" && sample && sample !== "All"
      ? `${slide} · ${sample}`
      : slide && slide !== "All"
        ? slide
        : sample;

  const activeLassoRegion = useMemo(
    () => savedLassos.find((r) => r.id === activeLassoId) || null,
    [savedLassos, activeLassoId],
  );

  const handleDepthModeChange = (mode: DepthMode) => {
    if (mode === "measured" && (viewLayout === "UMAP" || umapT > 0)) {
      setUmapT(0);
      sceneRef.current?.setUmapImmediate(0);
      sliderSyncRef.current = true;
      onViewLayoutChange?.("Tissue");
    }
    setDepthMode(mode);
  };

  return (
    <div className="relative flex-1 flex flex-col w-full h-full min-h-0 overflow-hidden bg-app">
      {loading && !slideData && (
        <div className="absolute inset-0 z-40 flex bg-app">
          <TabLoadingScreen
            title="Loading Interactive Explorer"
            subtitle="Preparing spatial coordinates, UMAP embeddings, and cell annotations…"
          />
        </div>
      )}
      {/* Docked Explorer Controls Bar */}
      <div className="bg-app/75 border-b border-borderLight px-4 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-textMain shrink-0">
        {/* Cell Geometry Toggle: Filled Polygons vs Dots */}
        <SlidingPillGroup
          value={renderPolygons && !isUmapOnly ? "polygons" : "dots"}
          className="inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 h-7"
          pillClassName="rounded bg-ink shadow-sm"
          role="group"
          aria-label="Cell geometry"
          title={
            isUmapOnly
              ? "Cell polygons are available in Tissue or Side-by-Side view"
              : polyStatus === "tooLarge"
                ? "Slide has >95,000 cells — select a specific Sample to view filled cell polygons"
                : "Switch between solid-filled cell polygons and fast GPU dots"
          }
        >
          <button
            type="button"
            disabled={isUmapOnly}
            onClick={() => setRenderPolygons(true)}
            aria-pressed={renderPolygons && !isUmapOnly}
            className={`relative z-10 px-2 h-full rounded text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              renderPolygons && !isUmapOnly
                ? "text-white"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            Polygons
          </button>
          <button
            type="button"
            onClick={() => setRenderPolygons(false)}
            aria-pressed={!renderPolygons || isUmapOnly}
            className={`relative z-10 px-2 h-full rounded text-[11px] font-semibold transition-colors cursor-pointer ${
              !renderPolygons || isUmapOnly
                ? "text-white"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            Dots
          </button>
        </SlidingPillGroup>

        {/* 2D / 3D Depth Mode */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-textMuted flex items-center gap-1">
            <Layers size={12} />
            Depth:
          </span>
          <SlidingPillGroup
            value={isUmapOnly && depthMode === "measured" ? "flat" : depthMode}
            className="inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 h-7"
            pillClassName="rounded bg-ink shadow-sm"
            role="group"
            aria-label="Depth mode"
          >
            {(
              [
                {
                  id: "flat",
                  label: "Flat 2D",
                  disabled: false,
                  title: "Flat 2D view",
                },
                {
                  id: "measured",
                  label: "Proseg Z",
                  disabled: isUmapOnly || !slideData?.hasMeasuredZ,
                  title: isUmapOnly
                    ? "Proseg Z is available in Tissue or Side-by-Side view"
                    : !slideData?.hasMeasuredZ
                      ? "No Proseg Z coordinates in this dataset"
                      : "Measured 3D Proseg Z elevation",
                },
                {
                  id: "compartments",
                  label: "Compartments",
                  disabled: false,
                  title: "Stack tissue compartments in 3D (works on Tissue & UMAP)",
                },
                {
                  id: "cellTypes",
                  label: "Cell Types",
                  disabled: false,
                  title: "Stack individual cell types in 3D (works on Tissue & UMAP)",
                },
              ] as const
            ).map((m) => {
              const effectiveDepth =
                isUmapOnly && depthMode === "measured" ? "flat" : depthMode;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={m.disabled}
                  title={m.title}
                  onClick={() => handleDepthModeChange(m.id)}
                  aria-pressed={effectiveDepth === m.id}
                  className={`relative z-10 px-2 h-full rounded text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    effectiveDepth === m.id
                      ? "text-white"
                      : "text-textMuted hover:text-textMain"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </SlidingPillGroup>
        </div>

        {/* Contextual Z / Layer Sliders */}
        {depthMode === "measured" && slideData?.hasMeasuredZ && (
          <label className="flex items-center gap-1.5 border-l border-borderMain pl-3">
            <span className="text-[11px] font-semibold text-textMuted">
              Z Scale:
            </span>
            <input
              type="range"
              min={50}
              max={2000}
              step={25}
              value={zScale}
              onChange={(e) => setZScale(Number(e.target.value))}
              className="w-20 accent-primary cursor-pointer"
            />
          </label>
        )}

        {(depthMode === "compartments" || depthMode === "cellTypes") && (
          <div className="flex items-center gap-2 border-l border-borderMain pl-3">
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-textMuted">
                Gap:
              </span>
              <input
                type="range"
                min={40}
                max={1000}
                step={20}
                value={layerGap}
                onChange={(e) => setLayerGap(Number(e.target.value))}
                className="w-20 accent-primary cursor-pointer"
              />
            </label>
            {depthMode === "compartments" && (
              <button
                type="button"
                onClick={() => setShowCompartmentModal(true)}
                className="inline-flex items-center gap-1 px-2 h-7 rounded border border-borderMain bg-panel hover:border-borderDark hover:bg-app text-[11px] font-semibold text-textMain transition-colors cursor-pointer"
              >
                <Settings2 size={12} />
                Compartments
              </button>
            )}
          </div>
        )}

        {/* Tissue <-> UMAP Morph Slider (hidden in Side-by-Side mode) */}
        {viewLayout !== "Both" && (
          <div className="flex items-center gap-1.5 border-l border-borderMain pl-3">
            <span className="text-[11px] font-semibold text-textMain">
              Tissue
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={umapT}
              disabled={!slideData?.hasUmap}
              aria-label="Morph between Tissue coordinates and UMAP"
              onChange={(e) => {
                const v = Number(e.target.value);
                setUmapT(v);
                sceneRef.current?.setUmapImmediate(v);
                if (v >= 0.5 && viewLayout !== "UMAP") {
                  sliderSyncRef.current = true;
                  onViewLayoutChange?.("UMAP");
                } else if (v < 0.5 && viewLayout !== "Tissue") {
                  sliderSyncRef.current = true;
                  onViewLayoutChange?.("Tissue");
                }
              }}
              className="w-20 sm:w-24 accent-primary cursor-pointer disabled:opacity-35"
            />
            <span className="text-[11px] font-semibold text-textMain">
              UMAP
            </span>
            <button
              type="button"
              disabled={!slideData?.hasUmap}
              onClick={() => {
                const next = umapT > 0.5 ? 0 : 1;
                setUmapT(next);
                sceneRef.current?.animateUmap(next);
                sliderSyncRef.current = true;
                onViewLayoutChange?.(next > 0.5 ? "UMAP" : "Tissue");
              }}
              title="Animate between Tissue and UMAP (U)"
              className="p-1 rounded border border-borderMain bg-panel text-textMain hover:text-textMain hover:border-borderDark disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Shuffle size={12} />
            </button>
          </div>
        )}

        {/* Cell Dot Size Scale */}
        <label
          className="flex items-center gap-1.5 border-l border-borderMain pl-3"
          title="Scale cell dot radii (relative cell volume/area proportions preserved)"
        >
          <span className="text-[11px] font-semibold text-textMuted">
            Dot Size:
          </span>
          <input
            type="range"
            min={0.3}
            max={3.0}
            step={0.1}
            value={dotScale}
            onChange={(e) => setDotScale(Number(e.target.value))}
            className="w-16 accent-primary cursor-pointer"
          />
          <span className="font-mono text-[10px] tabular-nums text-textMuted w-7">
            {dotScale.toFixed(1)}×
          </span>
        </label>

        {/* Right Side: Lasso ROI, Sample Badges, Fit, Panel */}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLassoActive((v) => !v)}
            aria-pressed={lassoActive}
            title="Draw a freehand Lasso ROI to save into Cohorts (L)"
            className={`inline-flex items-center gap-1 px-2.5 h-7 rounded border text-[11px] font-semibold transition-colors cursor-pointer ${
              lassoActive
                ? "bg-ink text-white border-ink shadow-sm"
                : "bg-panel text-textMain border-borderMain hover:border-borderDark hover:bg-app"
            }`}
          >
            <Lasso size={12} />
            {lassoActive ? "Drawing ROI…" : "Lasso ROI"}
          </button>

          {slideData && slideData.samples.length > 0 && viewLayout !== "UMAP" && (
            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-textMuted cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSampleLabels}
                  onChange={(e) => setShowSampleLabels(e.target.checked)}
                  className="accent-primary"
                />
                Badges
              </label>
              {showSampleLabels && slideData.availableLabelCols.length > 0 && (
                <select
                  value={labelCol}
                  onChange={(e) => setLabelCol(e.target.value)}
                  className="border border-borderMain rounded px-1.5 h-7 text-[11px] bg-panel text-textMain outline-none focus:border-borderDark cursor-pointer"
                >
                  <option value="">ID only</option>
                  {slideData.availableLabelCols.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => sceneRef.current?.fitSlide()}
            title="Reset camera to fit slide"
            className="inline-flex items-center gap-1 px-2 h-7 rounded border border-borderMain bg-panel text-[11px] font-semibold text-textMain hover:border-borderDark hover:bg-app transition-colors cursor-pointer"
          >
            <Maximize size={12} />
            Fit
          </button>

          <button
            type="button"
            onClick={() => setShowSidePanel((v) => !v)}
            title="Toggle Right Panel (H)"
            aria-pressed={showSidePanel}
            className={`inline-flex items-center gap-1 px-2 h-7 rounded border text-[11px] font-semibold transition-colors cursor-pointer ${
              showSidePanel
                ? "bg-ink text-white border-ink"
                : "bg-panel text-textMain border-borderMain hover:border-borderDark hover:bg-app"
            }`}
          >
            <PanelRight size={12} />
            Panel
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* WebGL Canvas Host */}
        <div
          className="spatial-3d-root relative flex-1 min-w-0 min-h-[420px] bg-[#0b0e14] overflow-hidden select-none"
          data-no-preserve-buffer
        >
          <div
            ref={canvasHostRef}
            data-spatial-canvas="true"
            className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
            data-no-preserve-buffer
          />

          {/* Freehand Lasso ROI Overlay */}
          <LassoOverlay
            active={lassoActive}
            onComplete={handleLassoComplete}
            onCancel={() => setLassoActive(false)}
          />

          {/* Side-by-Side Divider */}
          {viewLayout === "Both" && (
            <>
              <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-white/15 z-10" />
              <div className="pointer-events-none absolute top-3 left-3 z-10 px-2.5 py-0.5 rounded bg-[#131722]/85 border border-white/15 text-[11px] font-bold text-slate-100">
                Tissue
              </div>
              <div className="pointer-events-none absolute top-3 left-[calc(50%+12px)] z-10 px-2.5 py-0.5 rounded bg-[#131722]/85 border border-white/15 text-[11px] font-bold text-slate-100">
                UMAP
              </div>
            </>
          )}

          {/* Orange UMAP Filter Warning Banner + Always-Available Unfilter Action */}
          {isFilteredSubset && isUmapVisible && (
            <div
              className={`absolute top-3 z-20 flex flex-wrap items-center gap-2 rounded-lg bg-orange-500/95 backdrop-blur-md border border-orange-300/80 px-3 py-1.5 text-[11px] text-white shadow-lg ${
                viewLayout === "Both" ? "left-[calc(50%+74px)] max-w-[calc(50%-86px)]" : "left-3 max-w-[calc(100%-24px)]"
              }`}
              role="status"
            >
              <AlertTriangle size={13} className="shrink-0 text-orange-100" />
              <span className="font-semibold leading-tight">
                UMAP filtered to{" "}
                <strong className="font-bold underline decoration-orange-200/80">
                  {filterScopeLabel}
                </strong>
              </span>
              {onUnfilterUmap && (
                <button
                  type="button"
                  onClick={onUnfilterUmap}
                  className="ml-1 px-2 py-0.5 rounded bg-white text-orange-700 hover:bg-orange-50 font-bold text-[10px] shadow-sm transition-colors cursor-pointer shrink-0"
                  title="Reset Slide and Sample to All so UMAP displays the entire dataset"
                >
                  Unfilter UMAP
                </button>
              )}
            </div>
          )}

          {/* Active Lasso ROI Highlight Pill */}
          {activeLassoRegion && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full bg-[#131722]/92 backdrop-blur-md border border-pink-400/50 px-3 py-1 text-[11px] text-slate-100 shadow-lg">
              <Lasso size={12} className="text-pink-400 shrink-0" />
              <span className="font-bold text-pink-200">
                {activeLassoRegion.name}
              </span>
              <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                ({activeLassoRegion.count.toLocaleString()} cells)
              </span>
              <button
                type="button"
                onClick={() => setActiveLassoId(null)}
                className="p-0.5 rounded-full hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
                title="Clear ROI highlight (or click empty canvas)"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {/* Active Gene Overlay Colorbar Pill */}
          {activeGene && (
            <div className="absolute top-3 right-3 z-20 flex items-center gap-2.5 rounded-full bg-[#131722]/92 backdrop-blur-md border border-white/15 px-3 py-1 text-[11px] text-slate-100 shadow-lg">
              <span className="font-bold text-pink-300">{activeGene}</span>
              <span className="font-mono text-[10px] text-slate-400">
                {geneOverlay ? geneOverlay.min.toFixed(1) : "0"}
              </span>
              <span
                className="w-16 h-2 rounded-full inline-block"
                style={{ background: COLORMAP_GRADIENTS[geneColormap] }}
              />
              <span className="font-mono text-[10px] text-slate-400">
                {geneOverlay ? geneOverlay.scaleMax.toFixed(1) : "1"}
              </span>
              <button
                type="button"
                onClick={() => setActiveGene(null)}
                className="p-0.5 rounded-full hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
                title="Clear gene overlay"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {/* Filled Polygon Mesh Status Pill */}
          {renderPolygons && polyStatus === "loading" && (
            <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#131722]/90 border border-white/15 text-[10px] font-semibold text-slate-200">
              <Loader2 size={11} className="animate-spin text-pink-400" />
              Loading filled cell polygons…
            </div>
          )}
          {renderPolygons && polyStatus === "ready" && polygonCount > 0 && (
            <div className="pointer-events-none absolute bottom-3 right-3 z-10 px-2.5 py-1 rounded-full bg-[#131722]/85 border border-emerald-400/35 text-[10px] font-semibold text-emerald-300">
              Filled Polygons ({polygonCount.toLocaleString()} cells)
            </div>
          )}
          {renderPolygons && polyStatus === "tooLarge" && (
            <div className="pointer-events-none absolute bottom-3 right-3 z-10 px-2.5 py-1 rounded-full bg-[#131722]/85 border border-amber-400/35 text-[10px] font-semibold text-amber-200">
              Showing Dots (&gt;95k cells) — select a Sample for filled polygons
            </div>
          )}

          {/* Lasso Confirmation Toast */}
          {lassoToast && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 rounded-full bg-ink text-white px-4 py-1.5 text-xs font-semibold shadow-xl">
              {lassoToast}
            </div>
          )}

          {/* Single-Sample Name & Condition Pill (always visible when viewing one specific sample) */}
          {slideData && slideData.samples.length === 1 && (
            <div
              className={`pointer-events-none absolute left-3 z-10 flex items-center gap-1.5 rounded-lg bg-[#131722]/90 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[11px] text-slate-100 shadow-lg ${
                viewLayout === "Both"
                  ? "top-11"
                  : isFilteredSubset && isUmapVisible
                    ? "top-12"
                    : "top-3"
              }`}
            >
              <strong className="font-semibold text-white">
                {slideData.samples[0].id}
              </strong>
              {(slideData.samples[0].conditionLabel ||
                slideData.samples[0].secondaryLabel) && (
                <span className="px-1.5 py-0.5 rounded bg-pink-500/25 border border-pink-400/40 text-pink-200 text-[10px] font-semibold">
                  {[
                    slideData.samples[0].conditionLabel,
                    slideData.samples[0].secondaryLabel,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </div>
          )}

          {/* Floating Sample Condition Badges (multi-sample views) */}
          {slideData &&
            showSampleLabels &&
            viewLayout !== "UMAP" &&
            slideData.samples.length > 1 && (
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              {slideData.samples.map((s) => {
                const isOpen = expandedSamples.has(s.id);
                const condition =
                  s.conditionLabel && s.secondaryLabel
                    ? `${s.conditionLabel} · ${s.secondaryLabel}`
                    : s.conditionLabel || "";
                const rows = isOpen
                  ? s.countsByType
                      .map((count, idx) => ({
                        count,
                        idx,
                        name: slideData.cellTypeNames[idx],
                      }))
                      .filter((r) => r.count > 0)
                      .sort((a, b) => b.count - a.count)
                  : [];
                return (
                  <div
                    key={s.id}
                    ref={(el) => {
                      if (el) sampleLabelRefs.current.set(s.id, el);
                      else sampleLabelRefs.current.delete(s.id);
                    }}
                    style={{ opacity: 0, willChange: "transform" }}
                    className="absolute top-0 left-0 transition-opacity duration-150"
                  >
                    <div className="rounded-lg bg-[#131722]/90 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[11px] text-slate-100 shadow-lg max-w-[240px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectSample) {
                            onSelectSample(s.id);
                          } else {
                            toggleSampleExpand(s.id);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          toggleSampleExpand(s.id);
                        }}
                        title={
                          onSelectSample
                            ? "Left-click to filter view to this sample · Right-click to toggle cell counts"
                            : "Click to toggle cell counts"
                        }
                        className="flex items-center gap-1.5 text-left w-full hover:text-pink-300 transition-colors cursor-pointer"
                      >
                        <span className="text-slate-400 text-[10px]">
                          {isOpen ? "▾" : "▸"}
                        </span>
                        <strong className="font-semibold text-white truncate">
                          {s.id}
                        </strong>
                        {condition && (
                          <span className="px-1.5 py-0.5 rounded bg-pink-500/20 border border-pink-400/30 text-pink-200 text-[10px] font-medium shrink-0">
                            {condition}
                          </span>
                        )}
                      </button>
                      {isOpen && (
                        <div className="mt-1.5 pt-1.5 border-t border-white/10 max-h-40 overflow-y-auto space-y-0.5">
                          <div className="text-[10px] text-slate-400 mb-1">
                            {s.count.toLocaleString("en-US")} cells
                          </div>
                          {rows.slice(0, 12).map((r) => (
                            <div
                              key={r.idx}
                              className="flex items-center justify-between gap-2 text-[10px]"
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: `#${displayColor3D(colorMap[r.name] || "#94a3b8").getHexString()}`,
                                  }}
                                />
                                <span className="truncate text-slate-200">
                                  {r.name}
                                </span>
                              </span>
                              <span className="font-mono tabular-nums text-slate-400">
                                {r.count.toLocaleString("en-US")}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Floating Compartment / Cell Type Layer Labels */}
          {(depthMode === "compartments" || depthMode === "cellTypes") && (
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              {activeLayers.map((l) => (
                <div
                  key={l.name}
                  ref={(el) => {
                    if (el) layerLabelRefs.current.set(l.name, el);
                    else layerLabelRefs.current.delete(l.name);
                  }}
                  style={{ opacity: 0, willChange: "transform" }}
                  className="absolute top-0 left-0 px-2 py-0.5 rounded bg-[#131722]/85 border border-white/15 text-[11px] font-semibold text-slate-100 shadow transition-opacity duration-150 whitespace-nowrap"
                >
                  {l.name}
                </div>
              ))}
            </div>
          )}

          {/* Clear Interaction Hint Pill */}
          {!loading && !error && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 text-[11px] text-slate-100 bg-[#131722]/85 backdrop-blur-sm px-3 py-1.5 rounded-full border border-white/15 shadow-lg">
              {lassoActive ? (
                <span className="text-pink-300 font-semibold">
                  Click &amp; drag to draw ROI · Release to save to Cohorts (Esc
                  to cancel)
                </span>
              ) : (
                <>
                  Drag to orbit · Scroll to zoom ·{" "}
                  <span className="text-pink-300 font-semibold">
                    Click any cell
                  </span>{" "}
                  for 54 µm neighbourhood &amp; contacts
                </>
              )}
            </div>
          )}

          {loading && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0b0e14]/75 backdrop-blur-sm">
              <div className="flex items-center gap-2.5 rounded-xl bg-[#131722] border border-white/15 px-4 py-3 text-xs text-slate-200 shadow-2xl">
                <Loader2 size={16} className="animate-spin text-pink-400" />
                <span>Loading spatial buffers from Zarr…</span>
              </div>
            </div>
          )}

          {error && !loading && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0b0e14]/85 p-6">
              <div className="max-w-md rounded-xl bg-[#131722] border border-red-400/30 p-4 text-xs text-red-200 shadow-2xl">
                <p className="font-bold text-red-300 mb-1">
                  Could not load Tissue View
                </p>
                <p className="text-slate-300 break-words">{error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Docked Right Panel: Cell Inspector OR [Legend | Genes | Composition] */}
        {showSidePanel && (
          <aside className="w-80 shrink-0 bg-panel border-l border-borderLight flex flex-col min-h-0 overflow-hidden">
            {pickedCellIdx !== null ? (
              <CellInspectorCard
                loading={neighborLoading}
                error={neighborError}
                data={neighborData}
                colorMap={colorMap}
                onZoomToCell={() => sceneRef.current?.zoomToCell(pickedCellIdx)}
                onClose={() => sceneRef.current?.setPickedCell(null)}
              />
            ) : (
              <div className="flex flex-col h-full min-h-0">
                {/* 3-Tab Right Panel Switcher */}
                <SlidingPillGroup
                  value={sideTab}
                  variant="underline"
                  pillClassName="bg-primary rounded-full"
                  className="flex items-center border-b border-borderLight bg-app/50 px-2 pt-2 gap-1 shrink-0"
                  role="tablist"
                >
                  {(
                    [
                      { id: "legend", label: "Legend", icon: Layers },
                      { id: "genes", label: "Genes", icon: Dna },
                      {
                        id: "composition",
                        label: "Composition",
                        icon: PieChart,
                      },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={sideTab === t.id}
                        onClick={() => {
                          setSideTab(t.id);
                          if (t.id === "legend" || t.id === "composition") {
                            setActiveGene(null);
                          }
                        }}
                        className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                          sideTab === t.id
                            ? "text-ink bg-panel rounded-t"
                            : "text-textMuted hover:text-textMain"
                        }`}
                      >
                        <Icon size={12} />
                        {t.label}
                      </button>
                    );
                  })}
                </SlidingPillGroup>

                {/* TAB A: LEGEND */}
                {sideTab === "legend" && (
                  <div className="flex-1 flex flex-col min-h-0">
                    {/* Color By Selector inside Legend */}
                    {categoryOptions.length > 0 && onCategoryChange && (
                      <div className="px-3.5 py-2.5 border-b border-borderLight bg-app/40 shrink-0">
                        <label className="block space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-textMuted">
                            Color By
                          </span>
                          <select
                            value={categoryLabel}
                            onChange={(e) => onCategoryChange(e.target.value)}
                            className="w-full border border-borderMain rounded-md px-2 py-1.5 text-xs bg-panel text-textMain font-semibold outline-none cursor-pointer focus:border-borderDark"
                          >
                            {categoryOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}

                    {/* Saved Lasso Regions (clickable to highlight on Tissue & UMAP) */}
                    {savedLassos.length > 0 && (
                      <div className="px-3.5 py-2 border-b border-borderLight bg-app/60 shrink-0 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-textMuted flex items-center gap-1">
                            <Lasso size={11} />
                            Lasso Regions ({savedLassos.length})
                          </span>
                          {activeLassoId && (
                            <button
                              type="button"
                              onClick={() => setActiveLassoId(null)}
                              className="text-[10px] font-semibold text-textMuted hover:text-textMain cursor-pointer"
                            >
                              Show All Cells
                            </button>
                          )}
                        </div>
                        <div className="space-y-1 max-h-28 overflow-y-auto">
                          {savedLassos.map((region) => {
                            const isActive = region.id === activeLassoId;
                            return (
                              <button
                                key={region.id}
                                type="button"
                                onClick={() =>
                                  setActiveLassoId(isActive ? null : region.id)
                                }
                                className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                                  isActive
                                    ? "bg-ink text-white shadow-sm"
                                    : "bg-panel text-textMain border border-borderLight hover:border-borderDark"
                                }`}
                              >
                                <span className="truncate">{region.name}</span>
                                <span
                                  className={`font-mono text-[10px] tabular-nums shrink-0 ${
                                    isActive ? "text-pink-100" : "text-textMuted"
                                  }`}
                                >
                                  {region.count.toLocaleString("en-US")}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-borderLight shrink-0">
                      <div className="min-w-0">
                        <div
                          className="text-xs font-bold text-textMain truncate"
                          title={categoryLabel}
                        >
                          {categoryLabel}
                        </div>
                        {slideData && (
                          <div className="text-[11px] text-textMuted tabular-nums">
                            {slideData.cellCount.toLocaleString("en-US")} cells
                            · {slideData.cellTypeNames.length} groups
                          </div>
                        )}
                      </div>
                      {dimmedTypes.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setDimmedTypes(new Set())}
                          className="text-[11px] font-semibold text-textMuted hover:text-textMain shrink-0 cursor-pointer"
                        >
                          Show All
                        </button>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
                      {sortedLegendEntries.map((entry) => {
                        const isDimmed = dimmedTypes.has(entry.idx);
                        return (
                          <button
                            key={entry.name}
                            type="button"
                            onClick={() => toggleCellTypeDim(entry.idx)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs transition-colors hover:bg-app cursor-pointer ${
                              isDimmed ? "opacity-35" : "opacity-100"
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor:
                                    colorMap[entry.name] || "#94a3b8",
                                }}
                              />
                              <span className="truncate text-textMain font-medium">
                                {entry.name}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-textMuted shrink-0">
                              {entry.count.toLocaleString("en-US")}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB B: GENE EXPRESSION OVERLAY */}
                {sideTab === "genes" && (
                  <div className="flex-1 flex flex-col min-h-0">
                    <div className="p-2.5 border-b border-borderLight space-y-2 shrink-0">
                      <div className="relative">
                        <Search
                          size={12}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none"
                        />
                        <input
                          type="text"
                          placeholder="Search genes to overlay…"
                          value={geneSearch}
                          onChange={(e) => setGeneSearch(e.target.value)}
                          className="w-full pl-7 pr-2.5 py-1.5 rounded-md border border-borderMain bg-app text-xs text-textMain outline-none focus:border-borderDark"
                        />
                      </div>
                      {activeGene && (
                        <div className="rounded-md bg-app/70 border border-borderLight p-2 space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-textMain">
                              {activeGene}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveGene(null)}
                              className="text-[10px] font-semibold text-textMuted hover:text-danger cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                          <label className="flex items-center gap-2">
                            <span className="text-[10px] text-textMuted">
                              Min:
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={90}
                              step={5}
                              value={geneThreshold}
                              onChange={(e) =>
                                setGeneThreshold(Number(e.target.value))
                              }
                              className="flex-1 accent-primary cursor-pointer"
                            />
                            <span className="font-mono text-[10px] w-7 text-right">
                              {geneThreshold}%
                            </span>
                          </label>
                          <select
                            value={geneColormap}
                            onChange={(e) =>
                              setGeneColormap(
                                Number(e.target.value) as 0 | 1 | 2,
                              )
                            }
                            className="w-full border border-borderMain rounded px-1.5 py-1 text-[11px] bg-panel text-textMain outline-none cursor-pointer"
                          >
                            <option value={0}>Colormap: Plasma</option>
                            <option value={1}>Colormap: Viridis</option>
                            <option value={2}>Colormap: Magma</option>
                          </select>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
                      {geneLoading && (
                        <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-textMuted">
                          <Loader2 size={12} className="animate-spin" />
                          Loading expression…
                        </div>
                      )}
                      {filteredGenes.map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() =>
                            setActiveGene((cur) => (cur === g ? null : g))
                          }
                          className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                            activeGene === g
                              ? "bg-ink text-white font-bold"
                              : "text-textMain hover:bg-app"
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB C: DONUT COMPOSITION CHART */}
                {sideTab === "composition" && (
                  <div className="flex-1 flex flex-col min-h-0 p-2">
                    {pieChartData ? (
                      <Plot
                        data={pieChartData}
                        layout={{
                          autosize: true,
                          margin: { l: 16, r: 16, t: 24, b: 16 },
                          showlegend: true,
                          legend: { orientation: "h", y: -0.15, font: { size: 10 } },
                          paper_bgcolor: themeColors.paper,
                          plot_bgcolor: themeColors.paper,
                          font: { color: themeColors.label },
                        }}
                        config={{ displayModeBar: false }}
                        className="w-full h-full"
                        useResizeHandler={true}
                        style={{ width: "100%", height: "100%" }}
                        onHover={undefined}
                        onUnhover={undefined}
                        onSelected={undefined}
                        onRelayout={undefined}
                        onClick={(ev: { points?: { label?: string }[] }) => {
                          const lbl = ev?.points?.[0]?.label;
                          if (!lbl || !slideData) return;
                          const idx = slideData.cellTypeNames.indexOf(lbl);
                          if (idx >= 0) toggleCellTypeDim(idx);
                        }}
                      />
                    ) : (
                      <div className="flex items-center justify-center h-full text-xs text-textMuted">
                        Loading composition…
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Manual Compartment Assignment Modal */}
      {showCompartmentModal && slideData && (
        <CompartmentEditorModal
          cellTypeNames={slideData.cellTypeNames}
          colorMap={colorMap}
          compartments={compartments}
          onChange={handleCompartmentsChange}
          onReset={() => handleCompartmentsChange(DEFAULT_COMPARTMENTS)}
          onClose={() => setShowCompartmentModal(false)}
        />
      )}
    </div>
  );
}
