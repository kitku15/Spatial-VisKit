"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import { themeColors, largeColorPalette } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import CohortFilterSelect from "../components/ui/CohortFilterSelect";
import DifferentialAbundancePanel from "../components/composition/DifferentialAbundancePanel";
import LinkedSpatialPreview from "../components/composition/LinkedSpatialPreview";
import { tabInfo } from "../constants/infoHelper";
import { COMPOSITION_TOOLTIPS } from "../constants/compositionTooltips";
import { useDataset } from "../providers/viewerContext";
import { useCohorts } from "../providers/cohortContext";
import {
  useObsQuery,
  useCompositionExtraQuery,
} from "../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

function pickDefaultXAxis(cols) {
  for (const cand of ["DiseaseType", "Inflammation", "sample_id", "slide_id"]) {
    if (cols.includes(cand)) return cand;
  }
  return cols[0] || "";
}

function pickDefaultBreakdown(cols, xCol) {
  const preferred = [
    "Broad_CellType",
    "Final_Annotation",
    ...cols.filter((c) => c.startsWith("named_leiden")),
    ...cols.filter((c) => c.startsWith("leiden")),
    "spatial_microenvironment",
  ];
  for (const cand of preferred) {
    if (cols.includes(cand) && cand !== xCol) return cand;
  }
  return cols.find((c) => c !== xCol) || cols[0] || "";
}

function pickDefaultReplicate(cols, xCol) {
  for (const cand of ["sample_id", "fov", "slide_id"]) {
    if (cols.includes(cand) && cand !== xCol) return cand;
  }
  return cols.find((c) => c !== xCol) || cols[0] || "";
}

export default function CompositionAnalysis({ customColors = {} }) {
  const { dataUrl, configB64 } = useDataset();
  const { activeCohortMask } = useCohorts();
  const activeRowSet = activeCohortMask?.rowSet || null;
  const { data: obsData = null, isLoading: loadingObs } = useObsQuery(
    dataUrl,
    configB64,
  );
  const { data: extraData = null } = useCompositionExtraQuery(
    dataUrl,
    configB64,
  );

  // Merge string categorical columns from /api/obs with integer spatial/niche columns
  const mergedObs = useMemo(() => {
    if (!obsData) return null;
    const extraCols = extraData?.extra_cols || {};
    return { ...obsData, ...extraCols };
  }, [obsData, extraData]);

  const areaUm2 = extraData?.area_um2 || null;
  const hasArea = Array.isArray(areaUm2) && areaUm2.length > 0;
  const areaUnitLabel =
    extraData?.area_unit === "px²"
      ? "cells / Mpx² (occupied cell area)"
      : "cells / mm² (occupied cell area)";

  const availableCols = useMemo(
    () => (mergedObs ? Object.keys(mergedObs).sort() : []),
    [mergedObs],
  );

  // Core Selections
  const [filterCol, setFilterCol] = useState("None");
  const [filterVal, setFilterVal] = useState("");
  const [xaxisCol, setXaxisCol] = useState("");
  const [breakdownCol, setBreakdownCol] = useState("");

  // Visualization Controls
  const [viewMode, setViewMode] = useState("stacked"); // "stacked" | "heatmap" | "replicates"
  const [metricMode, setMetricMode] = useState("proportion"); // "proportion" | "counts" | "density"
  const [sortMode, setSortMode] = useState("alpha"); // "alpha" | "total" | "cluster"
  const [sortCluster, setSortCluster] = useState("");
  const [replicateCol, setReplicateCol] = useState("");
  const [replicateCluster, setReplicateCluster] = useState("All");
  const [selectedCluster, setSelectedCluster] = useState("");

  // Smart initial column selection
  useEffect(() => {
    if (availableCols.length === 0) return;
    if (!xaxisCol) {
      const defX = pickDefaultXAxis(availableCols);
      setXaxisCol(defX);
      if (!breakdownCol) {
        setBreakdownCol(pickDefaultBreakdown(availableCols, defX));
      }
      if (!replicateCol) {
        setReplicateCol(pickDefaultReplicate(availableCols, defX));
      }
    } else if (!breakdownCol) {
      setBreakdownCol(pickDefaultBreakdown(availableCols, xaxisCol));
    }
  }, [availableCols, xaxisCol, breakdownCol, replicateCol]);

  // Fallback if density selected on a dataset without area
  const effectiveMetric =
    metricMode === "density" && !hasArea ? "proportion" : metricMode;

  const effectiveReplicateCol = useMemo(() => {
    if (replicateCol && availableCols.includes(replicateCol)) {
      return replicateCol;
    }
    return pickDefaultReplicate(availableCols, xaxisCol);
  }, [replicateCol, availableCols, xaxisCol]);

  // Filter values
  const availableFilterVals = useMemo(() => {
    if (!mergedObs || filterCol === "None" || !mergedObs[filterCol]) return [];
    return Array.from(new Set(mergedObs[filterCol])).sort();
  }, [mergedObs, filterCol]);

  const effectiveFilterVal = useMemo(() => {
    if (availableFilterVals.length === 0) return "";
    return availableFilterVals.includes(filterVal)
      ? filterVal
      : availableFilterVals[0];
  }, [availableFilterVals, filterVal]);

  // 1. Cross-Tabulation: counts, group totals, group occupied area (mm²)
  const crossTab = useMemo(() => {
    if (
      !mergedObs ||
      !xaxisCol ||
      !breakdownCol ||
      !mergedObs[xaxisCol] ||
      !mergedObs[breakdownCol]
    ) {
      return null;
    }

    const xArr = mergedObs[xaxisCol];
    const bArr = mergedObs[breakdownCol];
    const fArr =
      filterCol !== "None" && mergedObs[filterCol]
        ? mergedObs[filterCol]
        : null;

    const counts = {};
    const groupTotals = {};
    const groupAreaUm2 = {};
    const bSet = new Set();
    const xSet = new Set();

    const n = xArr.length;
    for (let i = 0; i < n; i++) {
      if (activeRowSet && !activeRowSet.has(i)) continue;
      if (fArr && fArr[i] !== effectiveFilterVal) continue;

      const xVal = xArr[i];
      const bVal = bArr[i];
      if (!xVal || xVal === "nan" || xVal === "None") continue;
      if (!bVal || bVal === "nan" || bVal === "None") continue;

      xSet.add(xVal);
      bSet.add(bVal);

      if (!counts[xVal]) {
        counts[xVal] = {};
        groupTotals[xVal] = 0;
        groupAreaUm2[xVal] = 0;
      }
      counts[xVal][bVal] = (counts[xVal][bVal] || 0) + 1;
      groupTotals[xVal] += 1;
      if (hasArea) {
        groupAreaUm2[xVal] += areaUm2[i] || 0;
      }
    }

    const bLabels = Array.from(bSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
    const rawXLabels = Array.from(xSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );

    const activeSortCluster = bLabels.includes(sortCluster)
      ? sortCluster
      : bLabels[0] || "";

    const getVal = (xVal, bVal) => {
      const c = counts[xVal]?.[bVal] || 0;
      if (effectiveMetric === "counts") return c;
      if (effectiveMetric === "density") {
        const mm2 = (groupAreaUm2[xVal] || 0) / 1e6;
        return mm2 > 0 ? c / mm2 : 0;
      }
      const tot = groupTotals[xVal] || 0;
      return tot > 0 ? (100 * c) / tot : 0;
    };

    const xLabels = [...rawXLabels].sort((a, b) => {
      if (sortMode === "total") {
        return (groupTotals[b] || 0) - (groupTotals[a] || 0);
      }
      if (sortMode === "cluster" && activeSortCluster) {
        return getVal(b, activeSortCluster) - getVal(a, activeSortCluster);
      }
      return a.localeCompare(b, undefined, { numeric: true });
    });

    const colorMap = {};
    bLabels.forEach((lbl, idx) => {
      colorMap[lbl] = resolveCategoryColor(
        breakdownCol,
        lbl,
        customColors,
        idx,
      );
    });

    return {
      xLabels,
      bLabels,
      counts,
      groupTotals,
      groupAreaUm2,
      colorMap,
      activeSortCluster,
      getVal,
    };
  }, [
    mergedObs,
    activeRowSet,
    xaxisCol,
    breakdownCol,
    filterCol,
    effectiveFilterVal,
    hasArea,
    areaUm2,
    effectiveMetric,
    sortMode,
    sortCluster,
    customColors,
  ]);

  // 2. Stacked Bar traces & n= annotations
  const stackedPlot = useMemo(() => {
    if (!crossTab) return null;
    const { xLabels, bLabels, groupTotals, groupAreaUm2, colorMap, getVal } =
      crossTab;

    const unitSuffix =
      effectiveMetric === "proportion"
        ? "%"
        : effectiveMetric === "density"
          ? ` ${areaUnitLabel}`
          : " cells";

    const traces = bLabels.map((bVal) => ({
      x: xLabels,
      y: xLabels.map((xVal) => Number(getVal(xVal, bVal).toFixed(2))),
      name: bVal,
      type: "bar",
      marker: { color: colorMap[bVal] },
      hovertemplate: `<b>${bVal}</b><br>${xaxisCol}: %{x}<br>Value: %{y:,.1f}${unitSuffix}<extra></extra>`,
    }));

    // Compute stacked bar tops for crisp `n=...` annotations above each bar
    const annotations = xLabels.map((xVal) => {
      let yTop = 100;
      if (effectiveMetric === "counts") {
        yTop = groupTotals[xVal] || 0;
      } else if (effectiveMetric === "density") {
        const mm2 = (groupAreaUm2[xVal] || 0) / 1e6;
        yTop = mm2 > 0 ? (groupTotals[xVal] || 0) / mm2 : 0;
      }
      return {
        x: xVal,
        y: yTop,
        text: `n=${(groupTotals[xVal] || 0).toLocaleString()}`,
        showarrow: false,
        yshift: 12,
        font: { size: 10, color: "#475569", family: "monospace" },
      };
    });

    const yTitle =
      effectiveMetric === "proportion"
        ? "Percentage of Cells (%)"
        : effectiveMetric === "density"
          ? `Cell Density (${areaUnitLabel})`
          : "Cell Count";

    return { traces, annotations, yTitle };
  }, [crossTab, effectiveMetric, areaUnitLabel, xaxisCol]);

  // 3. Heatmap traces (clusters on Y, sorted groups on X, inline numeric text)
  const heatmapPlot = useMemo(() => {
    if (!crossTab) return null;
    const { xLabels, bLabels, getVal } = crossTab;

    const z = bLabels.map((bVal) =>
      xLabels.map((xVal) => Number(getVal(xVal, bVal).toFixed(2))),
    );
    const text = z.map((row) =>
      row.map((v) =>
        effectiveMetric === "proportion"
          ? `${v.toFixed(1)}%`
          : effectiveMetric === "density"
            ? Math.round(v).toLocaleString()
            : v.toLocaleString(),
      ),
    );

    const colorbarTitle =
      effectiveMetric === "proportion"
        ? "%"
        : effectiveMetric === "density"
          ? areaUnitLabel
          : "Cells";

    const trace = {
      type: "heatmap",
      x: xLabels,
      y: bLabels,
      z,
      text,
      texttemplate: xLabels.length <= 16 ? "%{text}" : undefined,
      textfont: { size: 10 },
      colorscale: "YlGnBu",
      reversescale: false,
      colorbar: {
        title: { text: colorbarTitle, side: "right" },
        thickness: 14,
      },
      hovertemplate: `<b>%{y}</b><br>${xaxisCol}: %{x}<br>Value: %{text}<extra></extra>`,
    };

    return {
      traces: [trace],
      height: Math.max(440, Math.min(820, bLabels.length * 32 + 160)),
    };
  }, [crossTab, effectiveMetric, areaUnitLabel, xaxisCol]);

  // 4. Replicates Grouped Box & Strip Plot
  const replicatesPlot = useMemo(() => {
    if (
      viewMode !== "replicates" ||
      !crossTab ||
      !mergedObs ||
      !effectiveReplicateCol ||
      !mergedObs[effectiveReplicateCol]
    ) {
      return null;
    }

    const xArr = mergedObs[xaxisCol];
    const bArr = mergedObs[breakdownCol];
    const rArr = mergedObs[effectiveReplicateCol];
    const fArr =
      filterCol !== "None" && mergedObs[filterCol]
        ? mergedObs[filterCol]
        : null;

    // Aggregate per (xVal, repVal)
    const repData = {}; // key `${xVal}|||${repVal}` -> { xVal, repVal, total, areaUm2, counts: {} }
    const n = xArr.length;
    for (let i = 0; i < n; i++) {
      if (activeRowSet && !activeRowSet.has(i)) continue;
      if (fArr && fArr[i] !== effectiveFilterVal) continue;
      const xVal = xArr[i];
      const bVal = bArr[i];
      const rVal = rArr[i];
      if (!xVal || xVal === "nan" || xVal === "None") continue;
      if (!bVal || bVal === "nan" || bVal === "None") continue;
      if (!rVal || rVal === "nan" || rVal === "None") continue;

      const key = `${xVal}|||${rVal}`;
      if (!repData[key]) {
        repData[key] = { xVal, repVal: rVal, total: 0, areaUm2: 0, counts: {} };
      }
      repData[key].total += 1;
      repData[key].counts[bVal] = (repData[key].counts[bVal] || 0) + 1;
      if (hasArea) {
        repData[key].areaUm2 += areaUm2[i] || 0;
      }
    }

    const repList = Object.values(repData);
    const { xLabels, bLabels, colorMap } = crossTab;
    const activeClusters =
      replicateCluster !== "All" && bLabels.includes(replicateCluster)
        ? [replicateCluster]
        : bLabels;

    const unitSuffix =
      effectiveMetric === "proportion"
        ? "%"
        : effectiveMetric === "density"
          ? ` ${areaUnitLabel}`
          : " cells";

    // When a single cluster is selected, plot one box per X-axis group;
    // when "All" is selected, plot grouped boxes (X = clusters, color = X-axis group)
    let traces;
    let xTitle;

    if (activeClusters.length === 1) {
      const targetCluster = activeClusters[0];
      traces = xLabels.map((xVal, idx) => {
        const matching = repList.filter((r) => r.xVal === xVal);
        const yVals = matching.map((r) => {
          const c = r.counts[targetCluster] || 0;
          if (effectiveMetric === "counts") return c;
          if (effectiveMetric === "density") {
            const mm2 = r.areaUm2 / 1e6;
            return mm2 > 0 ? Number((c / mm2).toFixed(2)) : 0;
          }
          return r.total > 0 ? Number(((100 * c) / r.total).toFixed(2)) : 0;
        });
        return {
          type: "box",
          name: xVal,
          y: yVals,
          text: matching.map(
            (r) => `${effectiveReplicateCol}: ${r.repVal} (n=${r.total})`,
          ),
          boxpoints: "all",
          jitter: 0.35,
          pointpos: 0,
          marker: {
            size: 7,
            color: resolveCategoryColor(xaxisCol, xVal, customColors, idx),
            opacity: 0.85,
          },
          hovertemplate: `<b>${targetCluster}</b><br>${xaxisCol}: ${xVal}<br>%{text}<br>Value: %{y:,.1f}${unitSuffix}<extra></extra>`,
        };
      });
      xTitle = `${xaxisCol} — ${targetCluster}`;
    } else {
      traces = xLabels.map((xVal, idx) => {
        const matching = repList.filter((r) => r.xVal === xVal);
        const xPoints = [];
        const yPoints = [];
        const texts = [];
        for (const bVal of activeClusters) {
          for (const r of matching) {
            const c = r.counts[bVal] || 0;
            let val;
            if (effectiveMetric === "counts") val = c;
            else if (effectiveMetric === "density") {
              const mm2 = r.areaUm2 / 1e6;
              val = mm2 > 0 ? Number((c / mm2).toFixed(2)) : 0;
            } else {
              val = r.total > 0 ? Number(((100 * c) / r.total).toFixed(2)) : 0;
            }
            xPoints.push(bVal);
            yPoints.push(val);
            texts.push(`${effectiveReplicateCol}: ${r.repVal} (n=${r.total})`);
          }
        }
        return {
          type: "box",
          name: xVal,
          x: xPoints,
          y: yPoints,
          text: texts,
          boxpoints: "all",
          jitter: 0.35,
          pointpos: 0,
          marker: {
            size: 5,
            color:
              colorMap[xVal] ||
              largeColorPalette[idx % largeColorPalette.length],
            opacity: 0.8,
          },
          hovertemplate: `<b>%{x}</b><br>${xaxisCol}: ${xVal}<br>%{text}<br>Value: %{y:,.1f}${unitSuffix}<extra></extra>`,
        };
      });
      xTitle = breakdownCol;
    }

    const yTitle =
      effectiveMetric === "proportion"
        ? "Replicate Percentage (%)"
        : effectiveMetric === "density"
          ? `Replicate Density (${areaUnitLabel})`
          : "Replicate Cell Count";

    return {
      traces,
      xTitle,
      yTitle,
      nReplicates: repList.length,
    };
  }, [
    viewMode,
    crossTab,
    mergedObs,
    effectiveReplicateCol,
    xaxisCol,
    breakdownCol,
    filterCol,
    activeRowSet,
    effectiveFilterVal,
    hasArea,
    areaUm2,
    effectiveMetric,
    areaUnitLabel,
    replicateCluster,
    customColors,
  ]);

  // 5. CSV Export Handler
  const handleExportCsv = useCallback(() => {
    if (!crossTab) return;
    const { xLabels, bLabels, groupTotals, groupAreaUm2, getVal } = crossTab;

    const metricTag =
      effectiveMetric === "proportion"
        ? "pct"
        : effectiveMetric === "density"
          ? "cells_per_mm2"
          : "counts";

    const headers = [
      xaxisCol,
      "total_cells",
      ...(hasArea ? ["occupied_area_mm2"] : []),
      ...bLabels.map((b) => `${b}_${metricTag}`),
    ];

    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [headers.map(esc).join(",")];

    for (const xVal of xLabels) {
      const mm2 = ((groupAreaUm2[xVal] || 0) / 1e6).toFixed(4);
      const vals = bLabels.map((bVal) => getVal(xVal, bVal).toFixed(3));
      const row = [
        xVal,
        groupTotals[xVal] || 0,
        ...(hasArea ? [mm2] : []),
        ...vals,
      ];
      rows.push(row.map(esc).join(","));
    }

    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `composition_${xaxisCol}_by_${breakdownCol}_${metricTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [crossTab, effectiveMetric, xaxisCol, breakdownCol, hasArea]);

  const activeViewTooltip =
    viewMode === "heatmap"
      ? COMPOSITION_TOOLTIPS.view_heatmap
      : viewMode === "replicates"
        ? COMPOSITION_TOOLTIPS.view_replicates
        : COMPOSITION_TOOLTIPS.view_stacked;

  const formatCellVal = (v) => {
    if (effectiveMetric === "proportion") return `${v.toFixed(1)}%`;
    if (effectiveMetric === "density") return Math.round(v).toLocaleString();
    return Math.round(v).toLocaleString();
  };

  return (
    <div className="p-6 pb-24 flex flex-col gap-5 h-full bg-app overflow-y-auto">
      {/* Step 1–3 Selection Panel */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded flex flex-wrap gap-x-5 gap-y-3 items-end">
        {/* Filter */}
        <div className="flex flex-wrap items-end gap-3 border-r border-borderMain pr-5">
          <label className="text-sm font-semibold flex flex-col gap-1">
            <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
              Filter By (Subset)
              <InfoTooltip {...COMPOSITION_TOOLTIPS.filter_by} />
            </span>
            <select
              className="border border-borderMain px-2.5 h-9 rounded outline-none w-44 bg-panel text-textMain text-sm focus:border-primary"
              value={filterCol}
              onChange={(e) => setFilterCol(e.target.value)}
            >
              <option value="None">-- No Filter --</option>
              {availableCols.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {filterCol !== "None" && (
            <label className="text-sm font-semibold flex flex-col gap-1">
              <span className="text-primary-dark uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
                Filter Value
              </span>
              <select
                className="border border-primary bg-primary-light text-primary-dark px-2.5 h-9 rounded outline-none w-44 text-sm focus:ring-1 focus:ring-primary"
                value={effectiveFilterVal}
                onChange={(e) => setFilterVal(e.target.value)}
              >
                {availableFilterVals.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Saved Cohort / Lasso Isolation */}
        <div className="flex flex-col gap-1">
          <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
            Saved Cohort / ROI
          </span>
          <CohortFilterSelect label="" />
        </div>

        {/* X-Axis Group */}
        <label className="text-sm font-semibold flex flex-col gap-1">
          <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
            X-Axis Group
            <InfoTooltip {...COMPOSITION_TOOLTIPS.xaxis_group} />
          </span>
          <select
            className="border border-borderMain px-2.5 h-9 rounded outline-none w-48 bg-panel text-textMain text-sm focus:border-primary"
            value={xaxisCol}
            onChange={(e) => setXaxisCol(e.target.value)}
          >
            {availableCols.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        {/* Breakdown / Cell Types */}
        <label className="text-sm font-semibold flex flex-col gap-1">
          <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
            Breakdown / Colors
            <InfoTooltip {...COMPOSITION_TOOLTIPS.breakdown_col} />
          </span>
          <select
            className="border border-borderMain px-2.5 h-9 rounded outline-none w-52 bg-panel text-textMain text-sm focus:border-primary"
            value={breakdownCol}
            onChange={(e) => {
              setBreakdownCol(e.target.value);
              setSortCluster("");
              setReplicateCluster("All");
              setSelectedCluster("");
            }}
          >
            {availableCols.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <div className="ml-auto flex items-center h-9">
          <InfoModal
            title={tabInfo.composition.title}
            content={tabInfo.composition.content}
          />
        </div>
      </div>

      {/* View Mode, Metric Mode & Sorting Toolbar */}
      <div className="bg-panel px-4 py-3 border border-borderLight shadow-sm rounded flex flex-wrap items-center justify-between gap-4 text-xs">
        {/* View Mode Switcher */}
        <div className="flex items-center gap-1.5">
          <span className="font-bold uppercase tracking-wider text-textMuted mr-1">
            View:
          </span>
          <div className="inline-flex rounded border border-borderMain overflow-hidden">
            {[
              { id: "stacked", label: "Stacked Bar" },
              { id: "heatmap", label: "Heatmap" },
              { id: "replicates", label: "Replicates (Box/Strip)" },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`px-3 h-8 font-semibold transition-colors ${
                  viewMode === v.id
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMain hover:bg-app"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <InfoTooltip {...activeViewTooltip} />
        </div>

        {/* Metric Mode Toggle */}
        <div className="flex items-center gap-1.5">
          <span className="font-bold uppercase tracking-wider text-textMuted mr-1">
            Metric:
          </span>
          <div className="inline-flex rounded border border-borderMain overflow-hidden">
            <button
              type="button"
              onClick={() => setMetricMode("proportion")}
              className={`px-2.5 h-8 font-semibold transition-colors ${
                effectiveMetric === "proportion"
                  ? "bg-primary text-textInverse"
                  : "bg-panel text-textMain hover:bg-app"
              }`}
            >
              Proportions (%)
            </button>
            <button
              type="button"
              onClick={() => setMetricMode("counts")}
              className={`px-2.5 h-8 font-semibold transition-colors ${
                effectiveMetric === "counts"
                  ? "bg-primary text-textInverse"
                  : "bg-panel text-textMain hover:bg-app"
              }`}
            >
              Raw Counts
            </button>
            <button
              type="button"
              disabled={!hasArea}
              onClick={() => setMetricMode("density")}
              title={
                hasArea
                  ? "Cells divided by occupied cellular area (mm²)"
                  : "Cell area column not available for this dataset"
              }
              className={`px-2.5 h-8 font-semibold transition-colors ${
                !hasArea
                  ? "bg-app text-textMuted/50 cursor-not-allowed"
                  : effectiveMetric === "density"
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMain hover:bg-app"
              }`}
            >
              Cells / mm² (Occupied)
            </button>
          </div>
          <InfoTooltip {...COMPOSITION_TOOLTIPS.metric_mode} />
        </div>

        {/* Contextual Right Controls: Bar Sort OR Replicate Controls */}
        {viewMode !== "replicates" ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 font-semibold text-textMuted">
              Sort:
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value)}
                className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
              >
                <option value="alpha">Alphabetical</option>
                <option value="total">Total Cells (desc)</option>
                <option value="cluster">By Cluster Abundance</option>
              </select>
              <InfoTooltip {...COMPOSITION_TOOLTIPS.bar_sort} />
            </label>

            {sortMode === "cluster" && crossTab?.bLabels?.length > 0 && (
              <select
                value={crossTab.activeSortCluster}
                onChange={(e) => setSortCluster(e.target.value)}
                className="border border-primary bg-primary-light text-primary-dark rounded px-2 h-8 font-semibold outline-none"
                aria-label="Sort by cluster"
              >
                {crossTab.bLabels.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 font-semibold text-textMuted">
              Replicate:
              <select
                value={effectiveReplicateCol}
                onChange={(e) => setReplicateCol(e.target.value)}
                className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
              >
                {availableCols
                  .filter((c) => c !== xaxisCol)
                  .map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
              </select>
              <InfoTooltip {...COMPOSITION_TOOLTIPS.replicate_col} />
            </label>

            {crossTab?.bLabels?.length > 0 && (
              <label className="flex items-center gap-1.5 font-semibold text-textMuted">
                Cluster:
                <select
                  value={replicateCluster}
                  onChange={(e) => setReplicateCluster(e.target.value)}
                  className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
                >
                  <option value="All">All Clusters</option>
                  {crossTab.bLabels.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </div>

      {/* Main Plot Card */}
      <div className="bg-panel border border-borderLight shadow-sm rounded flex flex-col">
        <div className="bg-app border-b border-borderLight px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-textMain">
            {effectiveMetric === "proportion"
              ? "Proportions (%)"
              : effectiveMetric === "density"
                ? `Cell Density (${areaUnitLabel})`
                : "Raw Cell Counts"}{" "}
            of <span className="text-primary">{breakdownCol}</span> across{" "}
            <span className="text-primary">{xaxisCol}</span>
            {filterCol !== "None" &&
              ` (Filtered: ${filterCol} = ${effectiveFilterVal})`}
          </h3>
          {viewMode === "replicates" && replicatesPlot && (
            <span className="text-xs text-textMuted">
              {replicatesPlot.nReplicates} replicates ({effectiveReplicateCol})
            </span>
          )}
        </div>

        <div
          className="p-4 w-full"
          style={{
            height:
              viewMode === "heatmap" && heatmapPlot ? heatmapPlot.height : 500,
          }}
        >
          {loadingObs || !crossTab ? (
            <div className="flex h-full items-center justify-center text-textMuted text-sm">
              Loading composition data...
            </div>
          ) : viewMode === "stacked" && stackedPlot ? (
            <Plot
              data={stackedPlot.traces}
              layout={{
                autosize: true,
                barmode: "stack",
                xaxis: {
                  title: xaxisCol,
                  automargin: true,
                  tickangle: crossTab.xLabels.length > 6 ? 35 : 0,
                },
                yaxis: {
                  title: stackedPlot.yTitle,
                  range:
                    effectiveMetric === "proportion" ? [0, 112] : undefined,
                  automargin: true,
                },
                annotations: stackedPlot.annotations,
                margin: { l: 65, r: 160, t: 28, b: 75 },
                legend: { title: { text: breakdownCol }, font: { size: 11 } },
                paper_bgcolor: themeColors.paper,
                plot_bgcolor: themeColors.paper,
                font: { color: themeColors.label, size: 11 },
              }}
              config={{ displayModeBar: true, responsive: true }}
              onClick={(ev) => {
                const cl = ev?.points?.[0]?.data?.name;
                if (cl) setSelectedCluster(cl);
              }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          ) : viewMode === "heatmap" && heatmapPlot ? (
            <Plot
              data={heatmapPlot.traces}
              layout={{
                autosize: true,
                xaxis: {
                  title: xaxisCol,
                  automargin: true,
                  tickangle: crossTab.xLabels.length > 6 ? 35 : 0,
                },
                yaxis: {
                  title: breakdownCol,
                  automargin: true,
                  autorange: "reversed",
                },
                margin: { l: 140, r: 70, t: 20, b: 75 },
                paper_bgcolor: themeColors.paper,
                plot_bgcolor: themeColors.paper,
                font: { color: themeColors.label, size: 11 },
              }}
              config={{ displayModeBar: true, responsive: true }}
              onClick={(ev) => {
                const cl = ev?.points?.[0]?.y;
                if (cl) setSelectedCluster(cl);
              }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          ) : viewMode === "replicates" && replicatesPlot ? (
            <Plot
              data={replicatesPlot.traces}
              layout={{
                autosize: true,
                boxmode: "group",
                xaxis: {
                  title: replicatesPlot.xTitle,
                  automargin: true,
                  tickangle: replicateCluster === "All" ? 35 : 0,
                },
                yaxis: {
                  title: replicatesPlot.yTitle,
                  automargin: true,
                  rangemode: "tozero",
                },
                margin: { l: 65, r: 140, t: 20, b: 85 },
                legend: { title: { text: xaxisCol }, font: { size: 11 } },
                paper_bgcolor: themeColors.paper,
                plot_bgcolor: themeColors.paper,
                font: { color: themeColors.label, size: 11 },
              }}
              config={{ displayModeBar: true, responsive: true }}
              useResizeHandler={true}
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
        </div>
      </div>

      {/* Summary Table & One-Click CSV Export */}
      {crossTab && (
        <div className="bg-panel border border-borderLight shadow-sm rounded p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center">
              <h3 className="font-bold text-sm text-textMain">
                Composition Summary Table (
                {effectiveMetric === "proportion"
                  ? "Proportions %"
                  : effectiveMetric === "density"
                    ? areaUnitLabel
                    : "Raw Counts"}
                )
              </h3>
              <InfoTooltip {...COMPOSITION_TOOLTIPS.summary_table} />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded text-xs font-semibold bg-primary text-textInverse hover:bg-primary-dark transition-colors shadow-sm"
            >
              Export CSV
            </button>
          </div>

          <div className="overflow-x-auto max-h-[360px] overflow-y-auto border border-borderLight rounded">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-app text-textMuted uppercase tracking-wider border-b border-borderLight z-10">
                <tr>
                  <th className="py-2 px-3 whitespace-nowrap">{xaxisCol}</th>
                  <th className="py-2 px-3 text-right whitespace-nowrap">
                    Total Cells
                  </th>
                  {hasArea && (
                    <th className="py-2 px-3 text-right whitespace-nowrap">
                      Area (mm²)
                    </th>
                  )}
                  {crossTab.bLabels.map((bVal) => (
                    <th
                      key={bVal}
                      onClick={() => setSelectedCluster(bVal)}
                      title={`Click to highlight ${bVal} on Spatial Preview`}
                      className={`py-2 px-3 text-right whitespace-nowrap cursor-pointer transition-colors ${
                        selectedCluster === bVal
                          ? "bg-amber-100 text-textMain"
                          : "hover:text-textMain"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: crossTab.colorMap[bVal] }}
                        />
                        {bVal}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-borderLight">
                {crossTab.xLabels.map((xVal) => (
                  <tr key={xVal} className="hover:bg-hover transition-colors">
                    <td className="py-1.5 px-3 font-semibold text-textMain whitespace-nowrap">
                      {xVal}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono font-semibold text-textMain">
                      {(crossTab.groupTotals[xVal] || 0).toLocaleString()}
                    </td>
                    {hasArea && (
                      <td className="py-1.5 px-3 text-right font-mono text-textMuted">
                        {((crossTab.groupAreaUm2[xVal] || 0) / 1e6).toFixed(3)}
                      </td>
                    )}
                    {crossTab.bLabels.map((bVal) => (
                      <td
                        key={bVal}
                        className="py-1.5 px-3 text-right font-mono text-textMain"
                      >
                        {formatCellVal(crossTab.getVal(xVal, bVal))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Phase 2: Differential Abundance & Linked Spatial Preview */}
      {crossTab && (
        <>
          <DifferentialAbundancePanel
            dataUrl={dataUrl}
            configB64={configB64}
            groupCol={xaxisCol}
            xLabels={crossTab.xLabels}
            breakdownCol={breakdownCol}
            filterCol={filterCol}
            filterVal={effectiveFilterVal}
            availableCols={availableCols}
            colorMap={crossTab.colorMap}
            selectedCluster={selectedCluster}
            onSelectCluster={setSelectedCluster}
          />

          <LinkedSpatialPreview
            dataUrl={dataUrl}
            configB64={configB64}
            mergedObs={mergedObs}
            breakdownCol={breakdownCol}
            bLabels={crossTab.bLabels}
            colorMap={crossTab.colorMap}
            selectedCluster={selectedCluster}
            onSelectCluster={setSelectedCluster}
          />
        </>
      )}
    </div>
  );
}
