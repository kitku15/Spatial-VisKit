"use client";

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Layers, Loader2, Maximize } from "lucide-react";
import { API_BASE_URL } from "@/config/config";
import { resolveCategoryColor } from "@/utils/colorUtils";
import ProjectionToggle from "@/components/ui/ProjectionToggle";
import { ViewerContext } from "@/providers/viewerContext";
import {
  findCustomCategory,
  remapPolygonMeshTypes,
  remapTissue3DSlideCategory,
} from "@/hooks/useCustomCategories";
import {
  Tissue3DScene,
  type CameraSyncState,
  type SampleLabelAnchor,
} from "@/lib/tissue3d/Tissue3DScene";
import {
  decodeFeatureOverlay,
  decodePolygonMesh,
  decodeTissue3DPayload,
  type DecodedFeatureOverlay,
  type FeatureOverlayApiPayload,
  type PolygonMeshApiPayload,
  type Tissue3DApiPayload,
  type Tissue3DDecodedSlide,
} from "@/lib/tissue3d/types";

export type SpatialFeatureSpec = {
  type: "obs" | "gene" | "tf";
  name: string;
  label?: string;
};

type Props = {
  dataUrl: string;
  configB64?: string;
  slide?: string;
  sample?: string;
  microenv?: string;
  categoryCol?: string;
  embedding?: string;
  viewMode?: "Spatial" | "UMAP" | "Both";
  onViewModeChange?: (mode: "Spatial" | "UMAP" | "Both") => void;
  customColors?: Record<string, Record<string, string>>;
  explicitColorMap?: Record<string, string>;
  isolatedClusters?: string[] | null;
  feature?: SpatialFeatureSpec | null;
  title?: string;
  compact?: boolean;
  defaultColormap?: 0 | 1 | 2;
  syncGroup?: string;
};

type CameraSyncListener = (source: Tissue3DScene, state: CameraSyncState) => void;
const cameraSyncGroups = new Map<string, Set<CameraSyncListener>>();

function broadcastCameraSync(
  group: string,
  source: Tissue3DScene,
  state: CameraSyncState,
) {
  const listeners = cameraSyncGroups.get(group);
  if (!listeners) return;
  listeners.forEach((fn) => fn(source, state));
}

const COLORMAP_GRADIENTS: Record<0 | 1 | 2, { name: string; css: string }> = {
  0: {
    name: "Plasma",
    css: "linear-gradient(to right, #24293d, #8c1f8f, #e85770, #fce361)",
  },
  1: {
    name: "Viridis",
    css: "linear-gradient(to right, #24293d, #36618c, #29ad85, #f5e638)",
  },
  2: {
    name: "Magma",
    css: "linear-gradient(to right, #1f2433, #802475, #eb5c47, #fcf0b8)",
  },
};

export default function SpatialMapCanvas({
  dataUrl,
  configB64,
  slide = "All",
  sample = "All",
  microenv = "All",
  categoryCol = "",
  embedding = "obsm/X_umap",
  viewMode = "Spatial",
  onViewModeChange,
  customColors = {},
  explicitColorMap,
  isolatedClusters = null,
  feature = null,
  title,
  compact = false,
  defaultColormap = 0,
  syncGroup,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<Tissue3DScene | null>(null);
  const sampleLabelRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [slideData, setSlideData] = useState<Tissue3DDecodedSlide | null>(null);
  const [slideLoading, setSlideLoading] = useState(true);
  const [slideError, setSlideError] = useState<string | null>(null);

  const [featData, setFeatData] = useState<DecodedFeatureOverlay | null>(null);
  const [featLoading, setFeatLoading] = useState(false);
  const [featError, setFeatError] = useState<string | null>(null);

  const [thresholdPct, setThresholdPct] = useState(0);
  const [colormap, setColormap] = useState<0 | 1 | 2>(defaultColormap);
  const [dotScale, setDotScale] = useState(1.0);
  const [enable3DZ, setEnable3DZ] = useState(false);
  const [renderPolygons, setRenderPolygons] = useState(true);
  const [showBadges, setShowBadges] = useState(!compact);
  const [unfilterOverride, setUnfilterOverride] = useState(false);

  // Reset local unfilter override whenever upstream slide/sample props change
  useEffect(() => {
    setUnfilterOverride(false);
  }, [slide, sample, microenv]);

  const effectiveSlide = unfilterOverride ? "All" : slide || "All";
  const effectiveSample = unfilterOverride ? "All" : sample || "All";
  const effectiveMicroenv = unfilterOverride ? "All" : microenv || "All";
  const isFilteredSubset =
    effectiveSlide !== "All" ||
    effectiveSample !== "All" ||
    effectiveMicroenv !== "All";
  const isUmapVisible = viewMode === "UMAP" || viewMode === "Both";
  const filterScopeLabel = [
    effectiveSlide !== "All" ? effectiveSlide : null,
    effectiveSample !== "All" ? effectiveSample : null,
    effectiveMicroenv !== "All" ? `Microenv ${effectiveMicroenv}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const viewerCtx = useContext(ViewerContext) as {
    customCategories?: unknown[];
  } | null;
  const activeCustomCategory = useMemo(
    () => findCustomCategory(viewerCtx?.customCategories, categoryCol),
    [viewerCtx?.customCategories, categoryCol],
  );
  const backendCategoryCol = activeCustomCategory?.sourceCol || categoryCol;

  // 1. Fetch slide geometry + categories
  useEffect(() => {
    if (!dataUrl) return;
    let cancelled = false;
    setSlideLoading(true);
    setSlideError(null);

    const params = new URLSearchParams({
      data_url: dataUrl,
      slide: effectiveSlide,
      sample: effectiveSample,
      microenv: effectiveMicroenv,
      category: backendCategoryCol || "",
      embedding: embedding || "obsm/X_umap",
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/tissue3d/slide?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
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
        setSlideLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setSlideError(err instanceof Error ? err.message : String(err));
        setSlideLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    dataUrl,
    configB64,
    effectiveSlide,
    effectiveSample,
    effectiveMicroenv,
    backendCategoryCol,
    activeCustomCategory,
    embedding,
  ]);

  // 2. Fetch continuous feature overlay (if requested) — zero canvas remount!
  useEffect(() => {
    if (!dataUrl || !feature?.name) {
      setFeatData(null);
      setFeatError(null);
      setFeatLoading(false);
      return;
    }
    let cancelled = false;
    setFeatLoading(true);
    setFeatError(null);

    const params = new URLSearchParams({
      data_url: dataUrl,
      slide: effectiveSlide,
      sample: effectiveSample,
      microenv: effectiveMicroenv,
      feature_type: feature.type,
      feature_name: feature.name,
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/tissue3d/feature?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return (await res.json()) as FeatureOverlayApiPayload;
      })
      .then((raw) => {
        if (cancelled) return;
        setFeatData(decodeFeatureOverlay(raw));
        setFeatLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setFeatError(err instanceof Error ? err.message : String(err));
        setFeatData(null);
        setFeatLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    dataUrl,
    configB64,
    effectiveSlide,
    effectiveSample,
    effectiveMicroenv,
    feature?.type,
    feature?.name,
  ]);

  // 3. Build color palette synced with customColors or explicitColorMap
  const hexPalette = useMemo(() => {
    if (!slideData) return [];
    const col = categoryCol || slideData.category;
    return slideData.cellTypeNames.map((name, idx) => {
      if (explicitColorMap && explicitColorMap[name]) {
        return explicitColorMap[name];
      }
      return resolveCategoryColor(col, name, customColors, idx);
    });
  }, [slideData, categoryCol, customColors, explicitColorMap]);

  // 4. Mount Three.js scene once
  const polyAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new Tissue3DScene(host);
    sceneRef.current = scene;
    // Expose PNG snapshot helper for Export buttons
    (host as unknown as Record<string, unknown>).__capturePng = () =>
      scene.capturePngDataUrl();
    return () => {
      polyAbortRef.current?.abort();
      delete (host as unknown as Record<string, unknown>).__capturePng;
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // 4b. Link camera pan/zoom/orbit with any sibling SpatialMapCanvas sharing syncGroup
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !syncGroup) return;
    let groupSet = cameraSyncGroups.get(syncGroup);
    if (!groupSet) {
      groupSet = new Set();
      cameraSyncGroups.set(syncGroup, groupSet);
    }
    const listener: CameraSyncListener = (source, state) => {
      if (source !== scene) {
        scene.setCameraSyncState(state);
      }
    };
    groupSet.add(listener);
    scene.onCameraChange = (state) => broadcastCameraSync(syncGroup, scene, state);
    return () => {
      scene.onCameraChange = null;
      groupSet?.delete(listener);
      if (groupSet && groupSet.size === 0) {
        cameraSyncGroups.delete(syncGroup);
      }
    };
  }, [syncGroup]);

  // 5. Push slide buffers into GPU
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    scene.setSlide(slideData, hexPalette);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideData]);

  // 5b. Load binary filled-polygon mesh when sample/slide is within cell budget
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData || !dataUrl) return;
    scene.setRenderPolygons(renderPolygons);
    if (!renderPolygons) return;

    polyAbortRef.current?.abort();
    const ctrl = new AbortController();
    polyAbortRef.current = ctrl;
    const params = new URLSearchParams({
      data_url: dataUrl,
      slide: effectiveSlide,
      sample: effectiveSample,
      microenv: effectiveMicroenv,
      category: backendCategoryCol || "",
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/tissue3d/polygon_mesh?${params.toString()}`, {
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<PolygonMeshApiPayload>) : null))
      .then((raw) => {
        if (ctrl.signal.aborted || !raw) return;
        const rawDecoded = decodePolygonMesh(raw);
        if (!rawDecoded) return;
        const decoded = activeCustomCategory
          ? remapPolygonMeshTypes(rawDecoded, slideData)
          : rawDecoded;
        scene.setPolygonMesh(decoded);
      })
      .catch(() => {
        // ignore aborted fetches
      });

    return () => ctrl.abort();
  }, [
    slideData,
    renderPolygons,
    dataUrl,
    configB64,
    effectiveSlide,
    effectiveSample,
    effectiveMicroenv,
    backendCategoryCol,
    activeCustomCategory,
  ]);

  // 6. Sync palette, viewMode, feature overlay, cluster isolation, dot scale, 3D Z
  useEffect(() => {
    if (sceneRef.current && hexPalette.length > 0) {
      sceneRef.current.setPalette(hexPalette);
    }
  }, [hexPalette]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    if (viewMode === "Both") {
      scene.setSplitUmapMode(true);
      scene.setUmapImmediate(0);
    } else if (viewMode === "UMAP") {
      scene.setSplitUmapMode(false);
      scene.setUmapImmediate(1);
    } else {
      scene.setSplitUmapMode(false);
      scene.setUmapImmediate(0);
    }
    scene.fitSlide(0);
  }, [viewMode, slideData]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    if (!isolatedClusters || isolatedClusters.length === 0) {
      scene.setDimmedTypes(new Set());
      return;
    }
    const keep = new Set(isolatedClusters.map((c) => String(c)));
    const dimmed = new Set<number>();
    slideData.cellTypeNames.forEach((name, idx) => {
      if (!keep.has(name)) dimmed.add(idx);
    });
    scene.setDimmedTypes(dimmed);
  }, [isolatedClusters, slideData]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    if (featData && featData.cellCount === slideData.cellCount) {
      scene.setFeatureValues(featData.values, thresholdPct / 100, colormap);
    } else {
      scene.setFeatureValues(null);
    }
  }, [featData, slideData, thresholdPct, colormap]);

  useEffect(() => {
    sceneRef.current?.setFeatureStyle(thresholdPct / 100, colormap);
  }, [thresholdPct, colormap]);

  useEffect(() => {
    sceneRef.current?.setPointSizeScale(dotScale);
  }, [dotScale]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    scene.setDepthMode(
      enable3DZ && slideData.hasMeasuredZ ? "measured" : "flat",
      [],
      350,
    );
  }, [enable3DZ, slideData]);

  // 7. Floating sample badges (when viewing multiple samples in Spatial mode)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !slideData) return;
    const anchors: SampleLabelAnchor[] = [];
    if (
      showBadges &&
      viewMode === "Spatial" &&
      slideData.samples.length > 1
    ) {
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
  }, [slideData, showBadges, viewMode]);

  return (
    <div className="flex flex-col w-full h-full min-h-0 overflow-hidden bg-app">
      {/* Compact Light-Theme Control Bar */}
      <div
        className={`bg-panel border-b border-borderLight px-3 ${compact ? "py-1" : "py-1.5"} flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-textMain shrink-0`}
      >
        {title && (
          <span className="font-bold text-textMain truncate max-w-[220px]">
            {title}
          </span>
        )}

        {/* Continuous Feature Colorbar + Threshold */}
        {feature?.name && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] text-textMuted">
                {featData ? featData.min.toFixed(2) : "0"}
              </span>
              <span
                className="w-20 h-2 rounded-full inline-block border border-borderLight"
                style={{ background: COLORMAP_GRADIENTS[colormap].css }}
              />
              <span className="font-mono text-[10px] text-textMuted">
                {featData ? featData.scaleMax.toFixed(2) : "1"}
              </span>
            </div>

            <label
              className="flex items-center gap-1.5"
              title="Hide cells below this intensity threshold"
            >
              <span className="text-textMuted font-semibold">Min:</span>
              <input
                type="range"
                min={0}
                max={90}
                step={5}
                value={thresholdPct}
                onChange={(e) => setThresholdPct(Number(e.target.value))}
                className="w-16 accent-primary cursor-pointer"
              />
              <span className="font-mono text-[10px] tabular-nums text-textMuted w-6">
                {thresholdPct}%
              </span>
            </label>

            {!compact && (
              <select
                value={colormap}
                onChange={(e) =>
                  setColormap(Number(e.target.value) as 0 | 1 | 2)
                }
                className="border border-borderMain rounded px-1.5 h-6 text-[11px] bg-app text-textMain outline-none cursor-pointer"
                aria-label="Colormap"
              >
                <option value={0}>Plasma</option>
                <option value={1}>Viridis</option>
                <option value={2}>Magma</option>
              </select>
            )}
          </div>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          {onViewModeChange && (
            <ProjectionToggle
              value={viewMode}
              onChange={onViewModeChange}
              showBoth
              tissueValue="Spatial"
              umapValue="UMAP"
              bothValue="Both"
              size="sm"
              ariaLabel="Map view projection"
            />
          )}
          {!compact && viewMode !== "UMAP" && (
            <button
              type="button"
              onClick={() => setRenderPolygons((v) => !v)}
              aria-pressed={renderPolygons}
              className={`px-2 h-6 rounded border text-[10px] font-semibold transition-colors cursor-pointer ${
                renderPolygons
                  ? "bg-ink text-white border-ink"
                  : "bg-panel text-textMain border-borderMain hover:border-borderDark"
              }`}
              title="Toggle filled cell polygons vs GPU dots (auto-falls back to dots above 95k cells)"
            >
              {renderPolygons ? "Polygons" : "Dots"}
            </button>
          )}
          {!compact && (
            <label
              className="flex items-center gap-1.5"
              title="Scale cell dot radius"
            >
              <span className="text-textMuted font-semibold">Dots:</span>
              <input
                type="range"
                min={0.4}
                max={2.5}
                step={0.1}
                value={dotScale}
                onChange={(e) => setDotScale(Number(e.target.value))}
                className="w-14 accent-primary cursor-pointer"
              />
            </label>
          )}

          {slideData?.hasMeasuredZ && viewMode === "Spatial" && !compact && (
            <button
              type="button"
              onClick={() => setEnable3DZ((v) => !v)}
              aria-pressed={enable3DZ}
              className={`inline-flex items-center gap-1 px-2 h-6 rounded border text-[10px] font-semibold transition-colors cursor-pointer ${
                enable3DZ
                  ? "bg-ink text-white border-ink"
                  : "bg-panel text-textMain border-borderMain hover:border-borderDark"
              }`}
              title="Toggle 3D Proseg Z-depth relief"
            >
              <Layers size={11} />
              3D Z
            </button>
          )}

          {slideData &&
            slideData.samples.length > 1 &&
            viewMode === "Spatial" &&
            !compact && (
              <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-textMuted cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBadges}
                  onChange={(e) => setShowBadges(e.target.checked)}
                  className="accent-primary"
                />
                Badges
              </label>
            )}

          <button
            type="button"
            onClick={() => sceneRef.current?.fitSlide()}
            title="Reset camera to fit view"
            className="inline-flex items-center gap-1 px-1.5 h-6 rounded border border-borderMain bg-panel text-[10px] font-semibold text-textMain hover:border-borderDark hover:bg-app transition-colors cursor-pointer"
          >
            <Maximize size={11} />
            Fit
          </button>
        </div>
      </div>

      {/* WebGL Canvas Area */}
      <div
        className="spatial-3d-root relative flex-1 min-h-[180px] bg-[#0b0e14] overflow-hidden select-none"
        data-no-preserve-buffer
      >
        <div
          ref={hostRef}
          data-spatial-canvas="true"
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
          data-no-preserve-buffer
        />

        {/* Split-view divider & labels when viewMode === "Both" */}
        {viewMode === "Both" && (
          <>
            <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-white/15 z-10" />
            <div className="pointer-events-none absolute top-2 left-3 z-10 px-2 py-0.5 rounded bg-[#131722]/85 border border-white/15 text-[10px] font-bold text-slate-200">
              Tissue
            </div>
            <div className="pointer-events-none absolute top-2 left-[calc(50%+12px)] z-10 px-2 py-0.5 rounded bg-[#131722]/85 border border-white/15 text-[10px] font-bold text-slate-200">
              UMAP
            </div>
          </>
        )}

        {/* Orange UMAP Filter Warning Banner + Unfilter Button */}
        {isFilteredSubset && isUmapVisible && (
          <div
            className={`absolute top-2 z-20 flex flex-wrap items-center gap-1.5 rounded-md bg-orange-500/95 backdrop-blur-md border border-orange-300/80 px-2.5 py-1 text-[10px] text-white shadow-lg ${
              viewMode === "Both"
                ? "left-[calc(50%+68px)] max-w-[calc(50%-78px)]"
                : "left-2.5 max-w-[calc(100%-20px)]"
            }`}
            role="status"
          >
            <AlertTriangle size={12} className="shrink-0 text-orange-100" />
            <span className="font-semibold leading-tight">
              UMAP filtered to{" "}
              <strong className="font-bold underline decoration-orange-200/80">
                {filterScopeLabel}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => setUnfilterOverride(true)}
              className="ml-0.5 px-1.5 py-0.5 rounded bg-white text-orange-700 hover:bg-orange-50 font-bold text-[10px] shadow-sm transition-colors cursor-pointer shrink-0"
              title="Show all cells across the full dataset on UMAP"
            >
              Unfilter UMAP
            </button>
          </div>
        )}

        {/* Single-Sample Name & Condition Pill (always visible when viewing a specific sample) */}
        {slideData && slideData.samples.length === 1 && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-1.5 rounded-md bg-[#131722]/90 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[10px] text-slate-100 shadow-lg max-w-[calc(100%-16px)]">
            <strong className="font-semibold text-white truncate">
              {slideData.samples[0].id}
            </strong>
            {(slideData.samples[0].conditionLabel ||
              slideData.samples[0].secondaryLabel) && (
              <span className="px-1.5 py-0.5 rounded bg-pink-500/25 border border-pink-400/40 text-pink-200 font-semibold shrink-0">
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

        {/* Sample Badges */}
        {slideData && showBadges && viewMode === "Spatial" && slideData.samples.length > 1 && (
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {slideData.samples.map((s) => (
              <div
                key={s.id}
                ref={(el) => {
                  if (el) sampleLabelRefs.current.set(s.id, el);
                  else sampleLabelRefs.current.delete(s.id);
                }}
                style={{ opacity: 0, willChange: "transform" }}
                className="absolute top-0 left-0 px-2 py-0.5 rounded bg-[#131722]/85 border border-white/15 text-[10px] font-semibold text-slate-100 shadow whitespace-nowrap"
              >
                {s.id}
                {s.conditionLabel ? ` · ${s.conditionLabel}` : ""}
              </div>
            ))}
          </div>
        )}

        {/* Clear feature-switch loading overlay so stale TF/gene patterns are never mistaken for the new selection */}
        {featLoading && !slideLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0e14]/65 backdrop-blur-[2px]">
            <div className="flex items-center gap-2 rounded-xl bg-[#131722]/95 border border-white/15 px-4 py-2.5 text-xs font-semibold text-slate-100 shadow-2xl">
              <Loader2 size={15} className="animate-spin text-pink-400" />
              <span>Loading {feature?.label || feature?.name}…</span>
            </div>
          </div>
        )}

        {featError && !featLoading && (
          <div className="absolute top-2 right-2 z-20 rounded-lg bg-red-950/90 border border-red-400/40 px-2.5 py-1 text-[10px] text-red-200 max-w-xs">
            {featError}
          </div>
        )}

        {/* Initial slide loading */}
        {slideLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0e14]/75">
            <div className="flex items-center gap-2 rounded-lg bg-[#131722] border border-white/15 px-3.5 py-2 text-xs text-slate-200">
              <Loader2 size={14} className="animate-spin text-pink-400" />
              Loading tissue map…
            </div>
          </div>
        )}

        {slideError && !slideLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0e14]/85 p-4">
            <div className="max-w-sm rounded-lg bg-[#131722] border border-red-400/30 p-3 text-xs text-red-200">
              {slideError}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
