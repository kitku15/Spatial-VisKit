"use client";

import { useState, useMemo } from "react";
import QcPlot from "./QcPlot";
import QcInfoTooltip from "./QcInfoTooltip";
import { QC_TOOLTIPS } from "../../constants/qcTooltips";
import { themeColors } from "../../config/config";

export default function AreaVsTranscriptsTab({ areaVsCounts }) {
  const [scaleMode, setScaleMode] = useState("log10");
  const [showSlopes, setShowSlopes] = useState(true);
  const [showQuadrants, setShowQuadrants] = useState(true);

  const grid = areaVsCounts?.[scaleMode];
  const areaUnit = areaVsCounts?.area_unit || "µm²";

  const { traces, shapes, annotations } = useMemo(() => {
    if (!areaVsCounts || !grid) {
      return { traces: [], shapes: [], annotations: [] };
    }

    const xEdges = grid.x_edges;
    const yEdges = grid.y_edges;
    const xMids = xEdges.slice(0, -1).map((v, i) => (v + xEdges[i + 1]) / 2);
    const yMids = yEdges.slice(0, -1).map((v, i) => (v + yEdges[i + 1]) / 2);

    // Log-transform bin counts (log10(1 + count)) for crisp visual contrast
    const zLog = grid.z.map((row) =>
      row.map((v) => (v > 0 ? Math.log10(v + 1) : null)),
    );
    const customCounts = grid.z;

    const plotTraces = [
      {
        type: "heatmap",
        x: xMids,
        y: yMids,
        z: zLog,
        customdata: customCounts,
        colorscale: "Viridis",
        colorbar: {
          title: { text: "log10(Cells+1)", side: "right" },
          thickness: 14,
        },
        hovertemplate:
          scaleMode === "log10"
            ? `log10(Area): %{x:.2f}<br>log10(Transcripts): %{y:.2f}<br>Cells: %{customdata}<extra></extra>`
            : `Area (${areaUnit}): %{x:.1f}<br>Transcripts: %{y:.0f}<br>Cells: %{customdata}<extra></extra>`,
      },
    ];

    const xMin = xEdges[0];
    const xMax = xEdges[xEdges.length - 1];
    const yMin = yEdges[0];
    const yMax = yEdges[yEdges.length - 1];

    // Constant Transcript Density slope reference lines (counts per 100 area units)
    const medDens = areaVsCounts.median_density_100 || 50;
    const slopeLevels = [
      {
        label: `${(medDens * 0.25).toFixed(0)} /100${areaUnit}`,
        rate: medDens * 0.25,
        dash: "dot",
      },
      {
        label: `${medDens.toFixed(0)} /100${areaUnit} (Med)`,
        rate: medDens,
        dash: "dash",
      },
      {
        label: `${(medDens * 3).toFixed(0)} /100${areaUnit}`,
        rate: medDens * 3,
        dash: "dot",
      },
    ];

    const plotShapes = [];
    const plotAnnotations = [];

    if (showSlopes) {
      slopeLevels.forEach((lvl) => {
        if (lvl.rate <= 0) return;
        const slope = lvl.rate / 100.0;
        let lx0;
        let ly0;
        let lx1;
        let ly1;
        if (scaleMode === "log10") {
          const offset = Math.log10(slope);
          lx0 = xMin;
          ly0 = lx0 + offset;
          lx1 = xMax;
          ly1 = lx1 + offset;
        } else {
          lx0 = xMin;
          ly0 = lx0 * slope;
          lx1 = xMax;
          ly1 = lx1 * slope;
        }
        plotTraces.push({
          type: "scatter",
          mode: "lines",
          x: [lx0, lx1],
          y: [ly0, ly1],
          name: lvl.label,
          line: { color: "rgba(255,255,255,0.85)", width: 1.5, dash: lvl.dash },
          hoverinfo: "name",
        });
      });
    }

    if (showQuadrants) {
      const midX =
        scaleMode === "log10"
          ? Math.log10(Math.max(1e-3, areaVsCounts.median_area))
          : areaVsCounts.median_area;
      const midY =
        scaleMode === "log10"
          ? Math.log10(Math.max(1e-3, areaVsCounts.median_counts))
          : areaVsCounts.median_counts;

      plotShapes.push(
        {
          type: "line",
          x0: midX,
          x1: midX,
          y0: yMin,
          y1: yMax,
          line: { color: "rgba(239,68,68,0.55)", width: 1, dash: "dash" },
        },
        {
          type: "line",
          x0: xMin,
          x1: xMax,
          y0: midY,
          y1: midY,
          line: { color: "rgba(239,68,68,0.55)", width: 1, dash: "dash" },
        },
      );

      const qStyle = {
        showarrow: false,
        font: { size: 11, color: "#ffffff" },
        bgcolor: "rgba(15, 23, 42, 0.72)",
        borderpad: 4,
      };
      plotAnnotations.push(
        {
          x: xMin + (xMax - xMin) * 0.14,
          y: yMin + (yMax - yMin) * 0.1,
          text: "Debris / Fragments",
          ...qStyle,
        },
        {
          x: xMin + (xMax - xMin) * 0.18,
          y: yMax - (yMax - yMin) * 0.08,
          text: "Compact / High-Density Cells",
          ...qStyle,
        },
        {
          x: xMax - (xMax - xMin) * 0.16,
          y: yMax - (yMax - yMin) * 0.08,
          text: "Large / Merged Doublets",
          ...qStyle,
        },
        {
          x: xMax - (xMax - xMin) * 0.16,
          y: yMin + (yMax - yMin) * 0.1,
          text: "Empty / Low-RNA Polygons",
          ...qStyle,
        },
      );
    }

    return {
      traces: plotTraces,
      shapes: plotShapes,
      annotations: plotAnnotations,
    };
  }, [areaVsCounts, grid, scaleMode, areaUnit, showSlopes, showQuadrants]);

  if (!areaVsCounts) {
    return (
      <div className="bg-panel p-8 border border-borderLight rounded text-center text-textMuted text-sm">
        Cell area and transcript count columns were not both detected for this
        dataset.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-panel px-4 py-3 border border-borderLight rounded shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-textMain text-base flex items-center">
            <span>
              Cell Area vs. Total Transcripts (Server-Binned 2D Density)
            </span>
            <QcInfoTooltip {...QC_TOOLTIPS.biv_heatmap} />
          </h3>
          <p className="text-xs text-textMuted">
            {areaVsCounts.n_cells.toLocaleString()} post-filter cells • Median
            Area: <b>{areaVsCounts.median_area}</b> {areaUnit} • Median
            Transcripts: <b>{areaVsCounts.median_counts}</b> • Median Density:{" "}
            <b>{areaVsCounts.median_density_100}</b> / 100 {areaUnit}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1">
            <div className="inline-flex rounded border border-borderMain overflow-hidden">
              <button
                type="button"
                onClick={() => setScaleMode("log10")}
                className={`px-2.5 h-8 font-semibold transition-colors ${
                  scaleMode === "log10"
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMain hover:bg-app"
                }`}
              >
                Log10 Scale
              </button>
              <button
                type="button"
                onClick={() => setScaleMode("linear")}
                className={`px-2.5 h-8 font-semibold transition-colors ${
                  scaleMode === "linear"
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMain hover:bg-app"
                }`}
              >
                Linear (p99)
              </button>
            </div>
            <QcInfoTooltip {...QC_TOOLTIPS.biv_scale} />
          </div>

          <label className="flex items-center gap-1.5 cursor-pointer font-medium text-textMain">
            <input
              type="checkbox"
              checked={showSlopes}
              onChange={(e) => setShowSlopes(e.target.checked)}
              className="accent-primary"
            />
            Density Slope Lines
            <QcInfoTooltip {...QC_TOOLTIPS.biv_slopes} />
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer font-medium text-textMain">
            <input
              type="checkbox"
              checked={showQuadrants}
              onChange={(e) => setShowQuadrants(e.target.checked)}
              className="accent-primary"
            />
            Quadrant Guides
            <QcInfoTooltip {...QC_TOOLTIPS.biv_quadrants} />
          </label>
        </div>
      </div>

      <div className="bg-panel p-4 border border-borderLight rounded shadow-sm h-[520px]">
        <QcPlot
          data={traces}
          layout={{
            autosize: true,
            margin: { l: 65, r: 20, t: 20, b: 55 },
            legend: {
              orientation: "h",
              y: 1.07,
              x: 0.5,
              xanchor: "center",
              font: { size: 11 },
            },
            xaxis: {
              title: {
                text:
                  scaleMode === "log10"
                    ? `log10(Cell Area [${areaUnit}])`
                    : `Cell Area (${areaUnit})`,
                standoff: 10,
              },
              range: [grid.x_edges[0], grid.x_edges[grid.x_edges.length - 1]],
            },
            yaxis: {
              title: {
                text:
                  scaleMode === "log10"
                    ? "log10(Total Transcripts)"
                    : "Total Transcripts per Cell",
                standoff: 10,
              },
              range: [grid.y_edges[0], grid.y_edges[grid.y_edges.length - 1]],
            },
            shapes,
            annotations,
            paper_bgcolor: themeColors.paper,
            plot_bgcolor: "#1e1b4b",
            font: { color: themeColors.label, size: 11 },
          }}
          config={{ displayModeBar: true, responsive: true }}
          useResizeHandler={true}
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    </div>
  );
}
