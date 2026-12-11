"use client";

import { useState, useMemo } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import { themeColors } from "../../config/config";
import InfoTooltip from "../ui/InfoTooltip";
import { ANNOTATION_TOOLTIPS } from "../../constants/annotationTooltips";
import {
  useCompositionSpatialQuery,
  useAuxJsonQuery,
} from "../../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

const CONTROL_PROBE_RE =
  /^(negative|negprb|negcontrol|neg_control|systemcontrol|system_control|falsecode|blank|deprecated|unassigned)/i;

function resolveDeMarkerPath(deMeta, colName, clusterLabel) {
  if (!deMeta || !colName || !clusterLabel) return null;
  // Support both "leidenpca_n15_r1.0" + "0" and "named_leidenpca_n15_r1.0" + "Cluster_0"
  const candidateCols = [colName];
  if (colName.startsWith("named_")) {
    candidateCols.push(colName.slice(6));
  }
  const candidateIds = [String(clusterLabel)];
  if (String(clusterLabel).startsWith("Cluster_")) {
    candidateIds.push(String(clusterLabel).slice(8));
  }

  for (const ann of candidateCols) {
    const clusterList = deMeta[ann];
    if (!Array.isArray(clusterList)) continue;
    for (const cid of candidateIds) {
      if (clusterList.includes(cid)) {
        const safeCluster = cid.replace(/[^a-zA-Z0-9._-]/g, "_");
        return `aux_data/de_analysis/${ann}_cluster_${safeCluster}.json`;
      }
    }
  }
  return null;
}

export default function InsightSpatialAndMarkers({
  dataUrl,
  configB64,
  datasetConfig,
  mergedObs,
  activeInsight,
  activeSlideFilter,
}) {
  const [coordMode, setCoordMode] = useState("spatial"); // "spatial" | "umap"
  const [previewSlide, setPreviewSlide] = useState("");

  const defaultEmbedding = useMemo(() => {
    const firstEmb = datasetConfig?.available_embeddings?.[0]?.path || "X_umap";
    return firstEmb.startsWith("obsm/") ? firstEmb.slice(5) : firstEmb;
  }, [datasetConfig]);

  const effectiveSlide =
    activeSlideFilter && activeSlideFilter !== "All"
      ? activeSlideFilter
      : previewSlide;

  const { data: spatialData, isLoading: loadingSpatial } =
    useCompositionSpatialQuery(dataUrl, effectiveSlide, configB64, {
      embedding: defaultEmbedding,
      enabled: Boolean(activeInsight),
    });

  // Precomputed DE metadata + per-cluster marker genes (only for node insights)
  const { data: deMeta = null } = useAuxJsonQuery(
    dataUrl,
    "aux_data/de_analysis/de_metadata.json",
    { enabled: Boolean(activeInsight) },
  );

  const markerPath = useMemo(() => {
    if (!activeInsight || activeInsight.kind !== "node") return null;
    return resolveDeMarkerPath(
      deMeta,
      activeInsight.colName,
      activeInsight.label,
    );
  }, [deMeta, activeInsight]);

  const { data: clusterDe = null, isLoading: loadingMarkers } = useAuxJsonQuery(
    dataUrl,
    markerPath || "",
    { enabled: Boolean(markerPath) },
  );

  // Extract Top 10 biological marker genes (filtering out SystemControl / Negative probes)
  const topMarkers = useMemo(() => {
    if (!clusterDe?.names?.length) return [];
    const { names } = clusterDe;
    const lfcArr = clusterDe.logfc ?? clusterDe.logfoldchanges ?? [];
    const pvalArr = clusterDe.pvals ?? clusterDe.pvals_adj ?? [];
    const out = [];
    for (let i = 0; i < names.length && out.length < 10; i++) {
      const gene = String(names[i] || "");
      if (!gene || CONTROL_PROBE_RE.test(gene)) continue;
      const lfc = Number(lfcArr[i]);
      const padj = Number(pvalArr[i]);
      out.push({
        gene,
        lfc: Number.isFinite(lfc) ? lfc : null,
        padj: Number.isFinite(padj) ? padj : null,
      });
    }
    return out;
  }, [clusterDe]);

  const hasUmap =
    Array.isArray(spatialData?.umap_x) && spatialData.umap_x.length > 0;
  const effectiveCoordMode =
    coordMode === "umap" && hasUmap ? "umap" : "spatial";

  // Build WebGL scattergl traces for the selected Node OR Bridge (split flow!)
  const miniPlot = useMemo(() => {
    if (!spatialData?.x?.length || !mergedObs || !activeInsight) return null;

    const xs =
      effectiveCoordMode === "umap" ? spatialData.umap_x : spatialData.x;
    const ys =
      effectiveCoordMode === "umap" ? spatialData.umap_y : spatialData.y;
    const indices = spatialData.indices;

    const bgX = [];
    const bgY = [];
    const fgX = [];
    const fgY = [];

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const isNode = activeInsight.kind === "node";
    const colA = isNode ? activeInsight.colName : activeInsight.colA;
    const colB = isNode ? null : activeInsight.colB;
    const arrA = colA ? mergedObs[colA] : null;
    const arrB = colB ? mergedObs[colB] : null;

    if (!arrA) return null;

    for (let i = 0; i < xs.length; i++) {
      const xi = xs[i];
      const yi = ys[i];
      if (xi < minX) minX = xi;
      if (xi > maxX) maxX = xi;
      if (yi < minY) minY = yi;
      if (yi > maxY) maxY = yi;

      const origIdx = indices[i];
      const match = isNode
        ? arrA[origIdx] === activeInsight.label
        : arrA[origIdx] === activeInsight.sourceLabel &&
          arrB?.[origIdx] === activeInsight.targetLabel;

      if (match) {
        fgX.push(xi);
        fgY.push(yi);
      } else {
        bgX.push(xi);
        bgY.push(yi);
      }
    }

    const padX = Math.max(0.5, (maxX - minX) * 0.05);
    const padY = Math.max(0.5, (maxY - minY) * 0.05);
    const highlightColor = isNode
      ? activeInsight.color || "#2563eb"
      : "#dc2626";

    return {
      traces: [
        {
          type: "scattergl",
          mode: "markers",
          name: "Other",
          x: bgX,
          y: bgY,
          hoverinfo: "skip",
          marker: { size: 2, color: "#cbd5e1", opacity: 0.4 },
        },
        {
          type: "scattergl",
          mode: "markers",
          name: isNode
            ? activeInsight.label
            : `${activeInsight.sourceLabel} → ${activeInsight.targetLabel}`,
          x: fgX,
          y: fgY,
          hoverinfo: "skip",
          marker: { size: 3.8, color: highlightColor, opacity: 0.95 },
        },
      ],
      xRange: [minX - padX, maxX + padX],
      yRange: [minY - padY, maxY + padY],
      nHighlighted: fgX.length,
      nTotal: xs.length,
    };
  }, [spatialData, mergedObs, activeInsight, effectiveCoordMode]);

  if (!activeInsight) return null;

  const slides = spatialData?.available_slides || [];

  return (
    <div className="flex flex-col gap-3 pt-2 border-t border-borderLight">
      {/* Linked Spatial / UMAP Mini-Map */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
            {effectiveCoordMode === "umap" ? "UMAP Preview" : "Spatial Preview"}
            <InfoTooltip {...ANNOTATION_TOOLTIPS.spatial_umap_preview} />
          </span>

          <div className="flex items-center gap-1.5">
            {hasUmap && (
              <div className="inline-flex rounded border border-borderMain overflow-hidden text-[10px]">
                <button
                  type="button"
                  onClick={() => setCoordMode("spatial")}
                  className={`px-2 py-0.5 font-semibold ${
                    effectiveCoordMode === "spatial"
                      ? "bg-primary text-textInverse"
                      : "bg-panel text-textMain hover:bg-app"
                  }`}
                >
                  Spatial
                </button>
                <button
                  type="button"
                  onClick={() => setCoordMode("umap")}
                  className={`px-2 py-0.5 font-semibold ${
                    effectiveCoordMode === "umap"
                      ? "bg-primary text-textInverse"
                      : "bg-panel text-textMain hover:bg-app"
                  }`}
                >
                  UMAP
                </button>
              </div>
            )}

            {slides.length > 1 &&
              (!activeSlideFilter || activeSlideFilter === "All") && (
                <select
                  value={spatialData?.active_slide || ""}
                  onChange={(e) => setPreviewSlide(e.target.value)}
                  className="border border-borderMain rounded px-1.5 py-0.5 text-[10px] bg-panel text-textMain max-w-[120px] outline-none"
                  aria-label="Preview slide"
                >
                  {slides.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
          </div>
        </div>

        <div className="w-full h-[210px] border border-borderLight rounded overflow-hidden bg-app">
          {loadingSpatial || !miniPlot ? (
            <div className="h-full flex items-center justify-center text-[11px] text-textMuted">
              Loading coordinates...
            </div>
          ) : (
            <Plot
              data={miniPlot.traces}
              layout={{
                autosize: true,
                showlegend: false,
                margin: { l: 8, r: 8, t: 8, b: 8 },
                xaxis: {
                  range: miniPlot.xRange,
                  scaleanchor:
                    effectiveCoordMode === "spatial" ? "y" : undefined,
                  scaleratio: 1,
                  constrain: "domain",
                  visible: false,
                },
                yaxis: {
                  range: miniPlot.yRange,
                  constrain: "domain",
                  visible: false,
                },
                paper_bgcolor: "#f8fafc",
                plot_bgcolor: "#f8fafc",
                font: { color: themeColors.label, size: 10 },
              }}
              config={{ displayModeBar: false, responsive: true }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          )}
        </div>
        {miniPlot && (
          <div className="text-[10px] text-textMuted text-right">
            {miniPlot.nHighlighted.toLocaleString()} /{" "}
            {miniPlot.nTotal.toLocaleString()} cells highlighted on{" "}
            <b>{spatialData?.active_slide || "slide"}</b>
          </div>
        )}
      </div>

      {/* Automatic Top Marker Genes (when inspecting a Cluster Node with DE data) */}
      {activeInsight.kind === "node" && markerPath && (
        <div className="flex flex-col gap-1.5 pt-2 border-t border-borderLight">
          <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
            <span>Top Marker Genes</span>
            <InfoTooltip {...ANNOTATION_TOOLTIPS.top_markers} />
          </div>

          {loadingMarkers ? (
            <div className="text-[11px] text-textMuted">
              Loading marker genes...
            </div>
          ) : topMarkers.length === 0 ? (
            <div className="text-[11px] text-textMuted">
              No biological markers found for this cluster.
            </div>
          ) : (
            <div className="border border-borderLight rounded overflow-hidden">
              <table className="w-full text-[11px] text-left border-collapse">
                <thead className="bg-app text-textMuted border-b border-borderLight">
                  <tr>
                    <th className="py-1 px-2">Gene</th>
                    <th className="py-1 px-2 text-right">Log₂ FC</th>
                    <th className="py-1 px-2 text-right">Adj. p</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderLight">
                  {topMarkers.map((m) => (
                    <tr key={m.gene} className="hover:bg-hover">
                      <td className="py-1 px-2 font-semibold text-textMain">
                        {m.gene}
                      </td>
                      <td className="py-1 px-2 text-right font-mono text-primary font-semibold">
                        {m.lfc !== null ? m.lfc.toFixed(2) : "—"}
                      </td>
                      <td className="py-1 px-2 text-right font-mono text-textMuted">
                        {m.padj !== null
                          ? m.padj < 1e-3
                            ? m.padj.toExponential(1)
                            : m.padj.toFixed(3)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
