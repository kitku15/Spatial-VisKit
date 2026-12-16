"use client";

import { useState, useMemo } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import { themeColors } from "../../config/config";
import InfoTooltip from "../ui/InfoTooltip";
import { COMPOSITION_TOOLTIPS } from "../../constants/compositionTooltips";
import { useCompositionSpatialQuery } from "../../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

export default function LinkedSpatialPreview({
  dataUrl,
  configB64,
  mergedObs,
  breakdownCol,
  bLabels,
  colorMap,
  selectedCluster,
  onSelectCluster,
}) {
  const [selectedSlide, setSelectedSlide] = useState("");
  const { data: spatialData, isLoading } = useCompositionSpatialQuery(
    dataUrl,
    selectedSlide,
    configB64,
  );

  const activeCluster = useMemo(() => {
    if (selectedCluster && bLabels.includes(selectedCluster)) {
      return selectedCluster;
    }
    return bLabels[0] || "";
  }, [selectedCluster, bLabels]);

  const plotModel = useMemo(() => {
    if (
      !spatialData?.x?.length ||
      !mergedObs ||
      !breakdownCol ||
      !mergedObs[breakdownCol] ||
      !activeCluster
    ) {
      return null;
    }

    const { x, y, indices } = spatialData;
    const bArr = mergedObs[breakdownCol];

    const bgX = [];
    const bgY = [];
    const fgX = [];
    const fgY = [];

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < x.length; i++) {
      const xi = x[i];
      const yi = y[i];
      if (xi < minX) minX = xi;
      if (xi > maxX) maxX = xi;
      if (yi < minY) minY = yi;
      if (yi > maxY) maxY = yi;

      const origIdx = indices[i];
      if (bArr[origIdx] === activeCluster) {
        fgX.push(xi);
        fgY.push(yi);
      } else {
        bgX.push(xi);
        bgY.push(yi);
      }
    }

    const padX = Math.max(1, (maxX - minX) * 0.04);
    const padY = Math.max(1, (maxY - minY) * 0.04);
    const clusterColor = colorMap?.[activeCluster] || "#2563eb";

    return {
      traces: [
        {
          type: "scattergl",
          mode: "markers",
          name: "Other cells",
          x: bgX,
          y: bgY,
          hoverinfo: "skip",
          marker: { size: 2.5, color: "#cbd5e1", opacity: 0.45 },
        },
        {
          type: "scattergl",
          mode: "markers",
          name: activeCluster,
          x: fgX,
          y: fgY,
          hovertemplate: `<b>${activeCluster}</b><br>x: %{x:.0f}, y: %{y:.0f}<extra></extra>`,
          marker: { size: 4, color: clusterColor, opacity: 0.92 },
        },
      ],
      xRange: [minX - padX, maxX + padX],
      yRange: [minY - padY, maxY + padY],
      nHighlighted: fgX.length,
      nSlideCells: x.length,
      pctSlide: x.length > 0 ? (100 * fgX.length) / x.length : 0,
      clusterColor,
    };
  }, [spatialData, mergedObs, breakdownCol, activeCluster, colorMap]);

  const slides = spatialData?.available_slides || [];

  return (
    <div className="bg-panel border border-borderLight shadow-sm rounded p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borderLight pb-2.5">
        <div>
          <h3 className="font-bold text-sm text-textMain flex items-center">
            <span>Linked Spatial Tissue Preview (WebGL)</span>
            <InfoTooltip {...COMPOSITION_TOOLTIPS.spatial_preview} />
          </h3>
          {plotModel && (
            <p className="text-[11px] text-textMuted mt-0.5">
              Highlighting{" "}
              <span
                className="font-bold"
                style={{ color: plotModel.clusterColor }}
              >
                {activeCluster}
              </span>
              : {plotModel.nHighlighted.toLocaleString()} /{" "}
              {plotModel.nSlideCells.toLocaleString()} cells on this slide (
              {plotModel.pctSlide.toFixed(1)}%)
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {slides.length > 1 && (
            <label className="flex items-center gap-1.5 font-semibold text-textMuted">
              Slide:
              <select
                value={spatialData?.active_slide || ""}
                onChange={(e) => setSelectedSlide(e.target.value)}
                className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
              >
                {slides.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex items-center gap-1.5 font-semibold text-textMuted">
            Highlight Cluster:
            <select
              value={activeCluster}
              onChange={(e) =>
                onSelectCluster && onSelectCluster(e.target.value)
              }
              className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
            >
              {bLabels.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="w-full h-[420px]">
        {isLoading || !plotModel ? (
          <div className="h-full flex items-center justify-center text-xs text-textMuted">
            Loading spatial coordinates...
          </div>
        ) : (
          <Plot
            data={plotModel.traces}
            layout={{
              autosize: true,
              margin: { l: 48, r: 20, t: 10, b: 42 },
              legend: { orientation: "h", y: 1.07, x: 0, font: { size: 11 } },
              xaxis: {
                range: plotModel.xRange,
                scaleanchor: "y",
                scaleratio: 1,
                constrain: "domain",
                showgrid: false,
                zeroline: false,
                tickfont: { size: 10 },
              },
              yaxis: {
                range: plotModel.yRange,
                constrain: "domain",
                showgrid: false,
                zeroline: false,
                tickfont: { size: 10 },
              },
              paper_bgcolor: themeColors.paper,
              plot_bgcolor: "#f8fafc",
              font: { color: themeColors.label, size: 10 },
            }}
            config={{ displayModeBar: true, responsive: true }}
            useResizeHandler={true}
            style={{ width: "100%", height: "100%" }}
          />
        )}
      </div>
    </div>
  );
}
