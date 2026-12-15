"use client";

import { useState, useMemo } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import InsightSpatialAndMarkers from "../components/annotation/InsightSpatialAndMarkers";
import RelabelSandbox from "../components/annotation/RelabelSandbox";
import { tabInfo } from "../constants/infoHelper";
import { ANNOTATION_TOOLTIPS } from "../constants/annotationTooltips";
import { themeColors } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import { useDataset } from "../providers/viewerContext";
import {
  useObsQuery,
  useCompositionExtraQuery,
} from "../hooks/useDatasetQueries";
import { computePairMetrics } from "../utils/annotationMetrics";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

const hexToRgba = (hex, alpha) => {
  if (!hex || !hex.startsWith("#") || hex.length < 7) {
    return `rgba(100, 116, 139, ${alpha})`;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

function pickSmartDefaultSteps(options) {
  const vals = options.map((o) => o.value);
  const namedLeiden = vals.filter((v) => v.startsWith("named_leiden"));
  if (namedLeiden.length >= 2) return [namedLeiden[0], namedLeiden[1]];
  const leiden = vals.filter((v) => v.startsWith("leiden"));
  if (leiden.length >= 2) return [leiden[0], leiden[1]];
  if (namedLeiden.length === 1 && vals.includes("DiseaseType")) {
    return [namedLeiden[0], "DiseaseType"];
  }
  if (vals.length >= 2) return [vals[0], vals[1]];
  return ["", ""];
}

export default function CellTypeAnnotation({
  datasetConfig,
  customColors = {},
}) {
  const { dataUrl, configB64 } = useDataset();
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

  const availableCols = useMemo(
    () => (mergedObs ? Object.keys(mergedObs).sort() : []),
    [mergedObs],
  );

  const allowedOptions = useMemo(() => {
    const extraObsSets = datasetConfig?.extra_obs_sets || [];
    return availableCols.map((col) => {
      const extraMatch = extraObsSets.find((e) => e.path === `obs/${col}`);
      return { value: col, label: extraMatch ? extraMatch.name : col };
    });
  }, [availableCols, datasetConfig]);

  const colLabelMap = useMemo(() => {
    const m = {};
    allowedOptions.forEach((o) => {
      m[o.value] = o.label;
    });
    return m;
  }, [allowedOptions]);

  // Step selections (smart-defaulted & auto-rendered)
  const [userSelectedCols, setUserSelectedCols] = useState([]);
  const selectedCols = useMemo(() => {
    if (userSelectedCols.length >= 2) return userSelectedCols;
    return pickSmartDefaultSteps(allowedOptions);
  }, [userSelectedCols, allowedOptions]);

  // Slide / Sample filtering
  const slideCol = datasetConfig?.slide_col || "slide_id";
  const sampleCol = datasetConfig?.sample_col || "sample_id";
  const [selectedSlide, setSelectedSlide] = useState("All");
  const [selectedSample, setSelectedSample] = useState("All");

  const availableSlides = useMemo(() => {
    if (!mergedObs || !mergedObs[slideCol]) return ["All"];
    const vals = Array.from(new Set(mergedObs[slideCol]))
      .filter((v) => v && v !== "nan" && v !== "None")
      .sort();
    return ["All", ...vals];
  }, [mergedObs, slideCol]);

  const availableSamples = useMemo(() => {
    if (!mergedObs || !mergedObs[sampleCol]) return ["All"];
    const sArr = mergedObs[sampleCol];
    const slArr = mergedObs[slideCol];
    const set = new Set();
    for (let i = 0; i < sArr.length; i++) {
      if (selectedSlide !== "All" && slArr && slArr[i] !== selectedSlide) {
        continue;
      }
      if (sArr[i] && sArr[i] !== "nan" && sArr[i] !== "None") {
        set.add(sArr[i]);
      }
    }
    return ["All", ...Array.from(set).sort()];
  }, [mergedObs, sampleCol, slideCol, selectedSlide]);

  const effectiveSample = availableSamples.includes(selectedSample)
    ? selectedSample
    : "All";

  // View & threshold controls
  const [viewMode, setViewMode] = useState("sankey"); // "sankey" | "matrix"
  const [matrixMode, setMatrixMode] = useState("row_pct"); // "row_pct" | "col_pct" | "jaccard" | "counts"
  const [activePairIdx, setActivePairIdx] = useState(0);
  const [minFlowPct, setMinFlowPct] = useState(0); // 0..5%
  const [pinnedInsight, setPinnedInsight] = useState(null);
  const [hoveredInsight, setHoveredInsight] = useState(null);
  const [relabelState, setRelabelState] = useState({
    sourceCol: "",
    applyToSankey: false,
    mapping: {},
  });

  // Apply live relabeling / merging to the active source column when preview toggle is on
  const effectiveObs = useMemo(() => {
    if (!mergedObs) return null;
    const { sourceCol, applyToSankey, mapping } = relabelState;
    if (!applyToSankey || !sourceCol || !mergedObs[sourceCol]) {
      return mergedObs;
    }
    const origArr = mergedObs[sourceCol];
    const mappedArr = new Array(origArr.length);
    for (let i = 0; i < origArr.length; i++) {
      const v = origArr[i];
      const custom = mapping?.[v]?.trim();
      mappedArr[i] = custom || v;
    }
    return { ...mergedObs, [sourceCol]: mappedArr };
  }, [mergedObs, relabelState]);

  const effectivePairIdx = Math.min(
    activePairIdx,
    Math.max(0, selectedCols.length - 2),
  );

  // Validate adjacent duplicates
  const validationError = useMemo(() => {
    if (selectedCols.some((c) => !c)) return "";
    for (let i = 0; i < selectedCols.length - 1; i++) {
      if (selectedCols[i] === selectedCols[i + 1]) {
        return `Adjacent steps (${i + 1} and ${i + 2}) cannot be the same column.`;
      }
    }
    return "";
  }, [selectedCols]);

  // 1. Compute filtered row indices once
  const filteredIndices = useMemo(() => {
    if (!mergedObs) return [];
    const firstCol = availableCols[0];
    if (!firstCol || !mergedObs[firstCol]) return [];
    const n = mergedObs[firstCol].length;
    const slArr = mergedObs[slideCol];
    const spArr = mergedObs[sampleCol];
    const idx = [];
    for (let i = 0; i < n; i++) {
      if (selectedSlide !== "All" && slArr && slArr[i] !== selectedSlide) {
        continue;
      }
      if (effectiveSample !== "All" && spArr && spArr[i] !== effectiveSample) {
        continue;
      }
      idx.push(i);
    }
    return idx;
  }, [
    mergedObs,
    availableCols,
    slideCol,
    sampleCol,
    selectedSlide,
    effectiveSample,
  ]);

  // 2. Compute pairwise contingency tables + ARI / NMI / Purity / Entropy for every step pair
  const pairMetricsList = useMemo(() => {
    if (
      !effectiveObs ||
      validationError ||
      selectedCols.some((c) => !c || !effectiveObs[c]) ||
      filteredIndices.length === 0
    ) {
      return [];
    }

    const pairs = [];
    for (let s = 0; s < selectedCols.length - 1; s++) {
      const colA = selectedCols[s];
      const colB = selectedCols[s + 1];
      const rawA = effectiveObs[colA];
      const rawB = effectiveObs[colB];
      const arrA = new Array(filteredIndices.length);
      const arrB = new Array(filteredIndices.length);
      for (let i = 0; i < filteredIndices.length; i++) {
        const k = filteredIndices[i];
        arrA[i] = rawA[k];
        arrB[i] = rawB[k];
      }
      pairs.push({
        stepIdx: s,
        colA,
        colB,
        labelA: colLabelMap[colA] || colA,
        labelB: colLabelMap[colB] || colB,
        metrics: computePairMetrics(arrA, arrB),
      });
    }
    return pairs;
  }, [
    effectiveObs,
    validationError,
    selectedCols,
    filteredIndices,
    colLabelMap,
  ]);

  // 3. Build multi-step Sankey model (with customColors + Min-Flow threshold)
  const sankeyModel = useMemo(() => {
    if (pairMetricsList.length === 0) return null;

    const totalCells = filteredIndices.length;
    const minCellThreshold = Math.floor((minFlowPct / 100) * totalCells);

    const nodes = [];
    const nodeKeyToIdx = new Map();
    const links = [];
    let hiddenLinks = 0;
    let hiddenCells = 0;

    const getOrAddNode = (stepIdx, colName, rawLabel) => {
      const key = `${stepIdx}:::${colName}:::${rawLabel}`;
      if (nodeKeyToIdx.has(key)) return nodeKeyToIdx.get(key);
      const idx = nodes.length;
      nodeKeyToIdx.set(key, idx);
      const color = resolveCategoryColor(colName, rawLabel, customColors, idx);
      nodes.push({
        idx,
        key,
        stepIdx,
        colName,
        stepLabel: colLabelMap[colName] || colName,
        label: rawLabel,
        color,
      });
      return idx;
    };

    pairMetricsList.forEach(({ stepIdx, colA, colB, metrics }) => {
      for (const [pairKey, value] of metrics.counts.entries()) {
        if (value <= 0) continue;
        if (minCellThreshold > 0 && value < minCellThreshold) {
          hiddenLinks += 1;
          hiddenCells += value;
          continue;
        }
        const [a, b] = pairKey.split("|||");
        const srcIdx = getOrAddNode(stepIdx, colA, a);
        const tgtIdx = getOrAddNode(stepIdx + 1, colB, b);
        const srcTotal = metrics.rowTotals.get(a) || value;
        const tgtTotal = metrics.colTotals.get(b) || value;
        const union = srcTotal + tgtTotal - value;
        const jaccard = union > 0 ? value / union : 0;

        links.push({
          source: srcIdx,
          target: tgtIdx,
          value,
          srcTotal,
          tgtTotal,
          jaccard,
          color: hexToRgba(nodes[srcIdx].color, 0.38),
        });
      }
    });

    const trace = {
      type: "sankey",
      orientation: "h",
      arrangement: "snap",
      node: {
        pad: 14,
        thickness: 20,
        line: { color: "#1e293b", width: 0.6 },
        label: nodes.map((n) => n.label),
        color: nodes.map((n) => n.color),
        hovertemplate: "<b>%{label}</b><br>Cells: %{value:,}<extra></extra>",
      },
      link: {
        source: links.map((l) => l.source),
        target: links.map((l) => l.target),
        value: links.map((l) => l.value),
        color: links.map((l) => l.color),
        hovertemplate:
          "<b>%{source.label} → %{target.label}</b><br>Cells: %{value:,}<extra></extra>",
      },
    };

    return { trace, nodes, links, hiddenLinks, hiddenCells, totalCells };
  }, [
    pairMetricsList,
    filteredIndices.length,
    minFlowPct,
    customColors,
    colLabelMap,
  ]);

  // 4. Build Overlap / Confusion Matrix Heatmap for active pair
  const activePair = pairMetricsList[effectivePairIdx] || null;
  const matrixModel = useMemo(() => {
    if (!activePair) return null;
    const { metrics, labelA, labelB } = activePair;
    const { rowLabels, colLabels, counts, rowTotals, colTotals } = metrics;

    const z = [];
    const text = [];
    const hoverText = [];

    for (const r of rowLabels) {
      const zRow = [];
      const tRow = [];
      const hRow = [];
      const rTot = rowTotals.get(r) || 0;
      for (const c of colLabels) {
        const nij = counts.get(`${r}|||${c}`) || 0;
        const cTot = colTotals.get(c) || 0;
        const rowPct = rTot > 0 ? (100 * nij) / rTot : 0;
        const colPct = cTot > 0 ? (100 * nij) / cTot : 0;
        const union = rTot + cTot - nij;
        const jaccard = union > 0 ? nij / union : 0;

        let val = rowPct;
        let lbl = nij > 0 ? `${rowPct.toFixed(1)}%` : "";
        if (matrixMode === "col_pct") {
          val = colPct;
          lbl = nij > 0 ? `${colPct.toFixed(1)}%` : "";
        } else if (matrixMode === "jaccard") {
          val = jaccard;
          lbl = nij > 0 ? jaccard.toFixed(2) : "";
        } else if (matrixMode === "counts") {
          val = nij;
          lbl = nij > 0 ? nij.toLocaleString() : "";
        }

        zRow.push(val);
        tRow.push(lbl);
        hRow.push(
          `<b>${r} → ${c}</b><br>` +
            `Cells: ${nij.toLocaleString()}<br>` +
            `% of ${r}: ${rowPct.toFixed(1)}%<br>` +
            `% of ${c}: ${colPct.toFixed(1)}%<br>` +
            `Jaccard: ${jaccard.toFixed(3)}`,
        );
      }
      z.push(zRow);
      text.push(tRow);
      hoverText.push(hRow);
    }

    const cbTitle =
      matrixMode === "row_pct"
        ? "Row %"
        : matrixMode === "col_pct"
          ? "Col %"
          : matrixMode === "jaccard"
            ? "Jaccard"
            : "Cells";

    return {
      trace: {
        type: "heatmap",
        x: colLabels,
        y: rowLabels,
        z,
        text,
        texttemplate:
          rowLabels.length <= 18 && colLabels.length <= 18
            ? "%{text}"
            : undefined,
        textfont: { size: 10 },
        hovertext: hoverText,
        hovertemplate: "%{hovertext}<extra></extra>",
        colorscale: "YlGnBu",
        colorbar: { title: { text: cbTitle, side: "right" }, thickness: 14 },
      },
      labelA,
      labelB,
      height: Math.max(460, Math.min(780, rowLabels.length * 32 + 150)),
    };
  }, [activePair, matrixMode]);

  // 5. Build Insight object from a Sankey node or link (or matrix cell)
  const buildNodeInsight = (nodeIdx) => {
    if (!sankeyModel || !sankeyModel.nodes[nodeIdx]) return null;
    const node = sankeyModel.nodes[nodeIdx];

    // Full (unfiltered by minFlow) incoming & outgoing from pairMetricsList
    const outgoing = [];
    const incoming = [];
    let outTotal = 0;
    let inTotal = 0;
    let purity = null;
    let normEntropy = null;

    const nextPair = pairMetricsList[node.stepIdx];
    if (nextPair) {
      const { metrics } = nextPair;
      const stats = metrics.rowStats.get(node.label);
      if (stats) {
        outTotal = stats.total;
        purity = stats.purity;
        normEntropy = stats.normEntropy;
      }
      for (const b of metrics.colLabels) {
        const val = metrics.counts.get(`${node.label}|||${b}`) || 0;
        if (val > 0) {
          outgoing.push({
            label: b,
            value: val,
            pct: outTotal > 0 ? (100 * val) / outTotal : 0,
          });
        }
      }
      outgoing.sort((x, y) => y.value - x.value);
    }

    const prevPair = pairMetricsList[node.stepIdx - 1];
    if (prevPair) {
      const { metrics } = prevPair;
      const stats = metrics.colStats.get(node.label);
      if (stats) {
        inTotal = stats.total;
        if (purity === null) {
          purity = stats.purity;
          normEntropy = stats.normEntropy;
        }
      }
      for (const a of metrics.rowLabels) {
        const val = metrics.counts.get(`${a}|||${node.label}`) || 0;
        if (val > 0) {
          incoming.push({
            label: a,
            value: val,
            pct: inTotal > 0 ? (100 * val) / inTotal : 0,
          });
        }
      }
      incoming.sort((x, y) => y.value - x.value);
    }

    const total = Math.max(outTotal, inTotal);
    return {
      kind: "node",
      colName: node.colName,
      label: node.label,
      stepLabel: node.stepLabel,
      color: node.color,
      total,
      pctDataset:
        sankeyModel.totalCells > 0 ? (100 * total) / sankeyModel.totalCells : 0,
      purity,
      normEntropy,
      incoming,
      outgoing,
    };
  };

  const buildBridgeInsight = (
    colA,
    colB,
    sourceLabel,
    targetLabel,
    stepLabelA,
    stepLabelB,
    value,
    srcTotal,
    tgtTotal,
  ) => {
    const union = srcTotal + tgtTotal - value;
    const jaccard = union > 0 ? value / union : 0;
    return {
      kind: "bridge",
      colA,
      colB,
      sourceLabel,
      targetLabel,
      stepLabelA,
      stepLabelB,
      value,
      pctSource: srcTotal > 0 ? (100 * value) / srcTotal : 0,
      pctTarget: tgtTotal > 0 ? (100 * value) / tgtTotal : 0,
      jaccard,
    };
  };

  const handleSankeyInteraction = (ev, isClick) => {
    if (!ev?.points?.length || !sankeyModel) return;
    const pt = ev.points[0];
    let insight = null;

    if ("source" in pt && "target" in pt) {
      const link = sankeyModel.links[pt.pointNumber];
      if (link) {
        const srcNode = sankeyModel.nodes[link.source];
        const tgtNode = sankeyModel.nodes[link.target];
        insight = buildBridgeInsight(
          srcNode.colName,
          tgtNode.colName,
          srcNode.label,
          tgtNode.label,
          srcNode.stepLabel,
          tgtNode.stepLabel,
          link.value,
          link.srcTotal,
          link.tgtTotal,
        );
      }
    } else {
      insight = buildNodeInsight(pt.pointNumber);
    }

    if (!insight) return;
    if (isClick) {
      setPinnedInsight(insight);
    } else if (!pinnedInsight) {
      setHoveredInsight(insight);
    }
  };

  const handleMatrixClick = (ev) => {
    if (!ev?.points?.length || !activePair) return;
    const pt = ev.points[0];
    const src = pt.y;
    const tgt = pt.x;
    const { metrics, colA, colB, labelA, labelB } = activePair;
    const value = metrics.counts.get(`${src}|||${tgt}`) || 0;
    const srcTotal = metrics.rowTotals.get(src) || 0;
    const tgtTotal = metrics.colTotals.get(tgt) || 0;
    setPinnedInsight(
      buildBridgeInsight(
        colA,
        colB,
        src,
        tgt,
        labelA,
        labelB,
        value,
        srcTotal,
        tgtTotal,
      ),
    );
  };

  const activeInsight = pinnedInsight || hoveredInsight;

  const handleColumnChange = (index, value) => {
    const next = [...selectedCols];
    next[index] = value;
    setUserSelectedCols(next);
    setPinnedInsight(null);
    setHoveredInsight(null);
  };

  const addColumn = () => {
    const unused =
      allowedOptions.find((o) => !selectedCols.includes(o.value))?.value ||
      allowedOptions[0]?.value ||
      "";
    setUserSelectedCols([...selectedCols, unused]);
  };

  const removeColumn = (index) => {
    if (selectedCols.length <= 2) return;
    setUserSelectedCols(selectedCols.filter((_, i) => i !== index));
    setPinnedInsight(null);
  };

  return (
    <div className="p-6 pb-24 flex flex-col gap-5 h-full bg-app overflow-y-auto">
      {/* Top Step Builder Card */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded flex flex-col gap-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="text-xl font-bold text-textMain flex items-center">
              <span>Annotation Flow &amp; Agreement Workbench</span>
              <InfoTooltip {...ANNOTATION_TOOLTIPS.flow_steps} />
            </h2>
            <p className="text-xs text-textMuted mt-0.5">
              Compare clustering resolutions, cell-type annotations, and
              metadata with live ARI/NMI agreement scores, Sankey flows, and
              Jaccard overlap matrices.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={addColumn}
              className="bg-success-light text-success-dark border border-success px-3.5 h-9 rounded text-xs hover:bg-success hover:text-textInverse transition flex items-center justify-center font-bold"
            >
              + Add Flow Step
            </button>
            <div className="pl-3 border-l border-borderMain flex items-center h-9">
              <InfoModal
                title={tabInfo.annotation.title}
                content={tabInfo.annotation.content}
              />
            </div>
          </div>
        </div>

        {/* Step Dropdowns */}
        <div className="flex flex-wrap gap-3 items-end">
          {selectedCols.map((col, index) => (
            <div
              key={`col-select-${index}`}
              className="flex-1 min-w-[190px] flex items-end gap-1.5"
            >
              <div className="flex-1">
                <label className="block text-[11px] font-bold text-textMuted mb-1 uppercase tracking-wider">
                  Step {index + 1}
                </label>
                <select
                  className="w-full border border-borderMain px-2.5 h-9 rounded text-sm bg-panel text-textMain outline-none focus:border-primary"
                  value={col}
                  onChange={(e) => handleColumnChange(index, e.target.value)}
                >
                  {allowedOptions.map((opt) => (
                    <option key={`opt-${index}-${opt.value}`} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {selectedCols.length > 2 && (
                <button
                  type="button"
                  onClick={() => removeColumn(index)}
                  className="bg-danger-light text-danger w-9 h-9 flex items-center justify-center rounded hover:bg-danger hover:text-textInverse border border-danger-light transition-colors shrink-0"
                  title="Remove this step"
                >
                  ✕
                </button>
              )}
              {index < selectedCols.length - 1 && (
                <div className="text-textMuted font-bold px-1.5 h-9 flex items-center">
                  →
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Controls Toolbar: View Mode, Slide/Sample Filter, Min-Flow Slider / Matrix Mode */}
      <div className="bg-panel px-4 py-3 border border-borderLight shadow-sm rounded flex flex-wrap items-center justify-between gap-4 text-xs">
        {/* View Mode Switcher */}
        <div className="flex items-center gap-1.5">
          <span className="font-bold uppercase tracking-wider text-textMuted mr-1">
            View:
          </span>
          <div className="inline-flex rounded border border-borderMain overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode("sankey")}
              className={`px-3 h-8 font-semibold transition-colors ${
                viewMode === "sankey"
                  ? "bg-primary text-textInverse"
                  : "bg-panel text-textMain hover:bg-app"
              }`}
            >
              Sankey Flow
            </button>
            <button
              type="button"
              onClick={() => setViewMode("matrix")}
              className={`px-3 h-8 font-semibold transition-colors ${
                viewMode === "matrix"
                  ? "bg-primary text-textInverse"
                  : "bg-panel text-textMain hover:bg-app"
              }`}
            >
              Overlap Matrix
            </button>
          </div>
          <InfoTooltip
            {...(viewMode === "matrix"
              ? ANNOTATION_TOOLTIPS.view_matrix
              : ANNOTATION_TOOLTIPS.view_sankey)}
          />
        </div>

        {/* Slide / Sample Filter */}
        <div className="flex flex-wrap items-center gap-2.5">
          {availableSlides.length > 1 && (
            <label className="flex items-center gap-1.5 font-semibold text-textMuted">
              Slide:
              <select
                value={selectedSlide}
                onChange={(e) => {
                  setSelectedSlide(e.target.value);
                  setSelectedSample("All");
                }}
                className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary max-w-[180px]"
              >
                {availableSlides.map((s) => (
                  <option key={s} value={s}>
                    {s === "All" ? "All Slides" : s}
                  </option>
                ))}
              </select>
            </label>
          )}
          {availableSamples.length > 1 && (
            <label className="flex items-center gap-1.5 font-semibold text-textMuted">
              Sample:
              <select
                value={effectiveSample}
                onChange={(e) => setSelectedSample(e.target.value)}
                className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary max-w-[180px]"
              >
                {availableSamples.map((s) => (
                  <option key={s} value={s}>
                    {s === "All" ? "All Samples" : s}
                  </option>
                ))}
              </select>
            </label>
          )}
          <InfoTooltip {...ANNOTATION_TOOLTIPS.slide_sample_filter} />
        </div>

        {/* Contextual Controls: Min-Flow Slider (Sankey) OR Matrix Mode (Heatmap) */}
        {viewMode === "sankey" ? (
          <div className="flex flex-wrap items-center gap-2 min-h-[32px]">
            <label className="flex items-center gap-2 h-8 font-semibold text-textMuted">
              <span>Min Flow:</span>
              <input
                type="range"
                min={0}
                max={5}
                step={0.1}
                value={minFlowPct}
                onChange={(e) => setMinFlowPct(parseFloat(e.target.value))}
                className="w-28 accent-primary"
                aria-label="Minimum flow percentage"
              />
              <span className="font-mono text-textMain w-10">
                {minFlowPct.toFixed(1)}%
              </span>
            </label>
            <InfoTooltip {...ANNOTATION_TOOLTIPS.min_flow} />
            {sankeyModel && sankeyModel.hiddenLinks > 0 && (
              <span className="text-[11px] bg-app border border-borderLight text-textMuted px-2 py-0.5 rounded">
                {sankeyModel.hiddenLinks} tiny links hidden
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded border border-borderMain overflow-hidden">
              {[
                { id: "row_pct", label: "Row %" },
                { id: "col_pct", label: "Col %" },
                { id: "jaccard", label: "Jaccard" },
                { id: "counts", label: "Counts" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMatrixMode(m.id)}
                  className={`px-2.5 h-8 font-semibold transition-colors ${
                    matrixMode === m.id
                      ? "bg-primary text-textInverse"
                      : "bg-panel text-textMain hover:bg-app"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <InfoTooltip {...ANNOTATION_TOOLTIPS.matrix_mode} />
          </div>
        )}
      </div>

      {/* Quantitative Agreement KPI Banner */}
      {activePair && (
        <div className="flex flex-col gap-2">
          {pairMetricsList.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-bold text-textMuted uppercase tracking-wider mr-1">
                Step Pair:
              </span>
              {pairMetricsList.map((p, idx) => (
                <button
                  key={`pair-${idx}`}
                  type="button"
                  onClick={() => setActivePairIdx(idx)}
                  className={`px-2.5 py-1 rounded border font-semibold transition-colors ${
                    effectivePairIdx === idx
                      ? "bg-primary text-textInverse border-primary"
                      : "bg-panel text-textMain border-borderLight hover:bg-hover"
                  }`}
                >
                  {p.labelA} → {p.labelB}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-panel p-3 border border-borderLight rounded shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Adjusted Rand Index (ARI)</span>
                <InfoTooltip {...ANNOTATION_TOOLTIPS.metric_ari} />
              </div>
              <div className="text-xl font-bold text-textMain mt-0.5 font-mono">
                {activePair.metrics.ari.toFixed(3)}
              </div>
              <div className="text-[11px] text-textMuted">
                {activePair.labelA} ↔ {activePair.labelB}
              </div>
            </div>

            <div className="bg-panel p-3 border border-borderLight rounded shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Normalized Mutual Info (NMI)</span>
                <InfoTooltip {...ANNOTATION_TOOLTIPS.metric_nmi} />
              </div>
              <div className="text-xl font-bold text-textMain mt-0.5 font-mono">
                {activePair.metrics.nmi.toFixed(3)}
              </div>
              <div className="text-[11px] text-textMuted">
                0 (independent) → 1 (identical)
              </div>
            </div>

            <div className="bg-panel p-3 border border-borderLight rounded shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Weighted Mean Purity</span>
                <InfoTooltip {...ANNOTATION_TOOLTIPS.metric_purity} />
              </div>
              <div className="text-xl font-bold text-textMain mt-0.5 font-mono">
                {(activePair.metrics.weightedPurity * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-textMuted">
                Dominant-match cohesion
              </div>
            </div>

            <div className="bg-panel p-3 border border-borderLight rounded shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
                <span>Mean Norm. Entropy</span>
                <InfoTooltip {...ANNOTATION_TOOLTIPS.metric_entropy} />
              </div>
              <div className="text-xl font-bold text-textMain mt-0.5 font-mono">
                {activePair.metrics.meanNormEntropy.toFixed(3)}
              </div>
              <div className="text-[11px] text-textMuted">
                Lower = cleaner transitions
              </div>
            </div>

            <div className="bg-panel p-3 border border-borderLight rounded shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
                Cells Compared
              </div>
              <div className="text-xl font-bold text-textMain mt-0.5 font-mono">
                {activePair.metrics.total.toLocaleString()}
              </div>
              <div className="text-[11px] text-textMuted">
                {activePair.metrics.rowLabels.length} →{" "}
                {activePair.metrics.colLabels.length} groups
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Visualization (Left) + Bidirectional Insights (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Sankey OR Matrix (8/12) */}
        <div className="xl:col-span-8 bg-panel p-4 border border-borderLight shadow-sm rounded flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-sm text-textMain">
              {viewMode === "sankey"
                ? `Multi-Step Annotation Flow (${selectedCols
                    .map((c) => colLabelMap[c] || c)
                    .join(" → ")})`
                : `Overlap Matrix: ${activePair?.labelA || ""} vs. ${
                    activePair?.labelB || ""
                  }`}
            </h3>
            <span className="text-[11px] text-textMuted">
              Click any{" "}
              {viewMode === "sankey" ? "node or ribbon" : "matrix cell"} to pin
              in Insights
            </span>
          </div>

          <div
            className="w-full bg-app border border-borderLight rounded flex items-center justify-center"
            style={{
              height:
                viewMode === "matrix" && matrixModel ? matrixModel.height : 540,
            }}
          >
            {validationError ? (
              <p className="text-danger text-sm font-semibold p-4">
                {validationError}
              </p>
            ) : loadingObs || !sankeyModel ? (
              <p className="text-textMuted text-sm">
                Loading annotation flow data...
              </p>
            ) : viewMode === "sankey" ? (
              <Plot
                data={[sankeyModel.trace]}
                layout={{
                  autosize: true,
                  margin: { l: 20, r: 20, t: 24, b: 20 },
                  paper_bgcolor: themeColors.paper,
                  plot_bgcolor: themeColors.paper,
                  font: { color: themeColors.label, size: 11 },
                }}
                config={{ displayModeBar: true, responsive: true }}
                useResizeHandler={true}
                style={{ width: "100%", height: "100%" }}
                onHover={(e) => handleSankeyInteraction(e, false)}
                onClick={(e) => handleSankeyInteraction(e, true)}
              />
            ) : matrixModel ? (
              <Plot
                data={[matrixModel.trace]}
                layout={{
                  autosize: true,
                  margin: { l: 130, r: 70, t: 20, b: 95 },
                  xaxis: {
                    title: matrixModel.labelB,
                    automargin: true,
                    tickangle: 35,
                  },
                  yaxis: {
                    title: matrixModel.labelA,
                    automargin: true,
                    autorange: "reversed",
                  },
                  paper_bgcolor: themeColors.paper,
                  plot_bgcolor: themeColors.paper,
                  font: { color: themeColors.label, size: 11 },
                }}
                config={{ displayModeBar: true, responsive: true }}
                useResizeHandler={true}
                style={{ width: "100%", height: "100%" }}
                onClick={handleMatrixClick}
              />
            ) : null}
          </div>
        </div>

        {/* Right: Bidirectional Node & Bridge Insights (4/12) */}
        <div className="xl:col-span-4 bg-panel p-4 border border-borderLight shadow-sm rounded flex flex-col max-h-[600px] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-borderLight pb-2 mb-3">
            <h3 className="font-bold text-sm text-textMain flex items-center">
              <span>Insights</span>
              <InfoTooltip {...ANNOTATION_TOOLTIPS.insight_panel} />
            </h3>
            {pinnedInsight && (
              <button
                type="button"
                onClick={() => setPinnedInsight(null)}
                className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100"
              >
                Pinned ✕
              </button>
            )}
          </div>

          {!activeInsight ? (
            <p className="text-xs text-textMuted leading-relaxed">
              Hover or click any cluster <b>node</b> or individual{" "}
              <b>flow ribbon</b> (or any <b>Overlap Matrix cell</b>) to inspect
              bidirectional transitions, Purity, Entropy, and Jaccard overlap.
            </p>
          ) : activeInsight.kind === "bridge" ? (
            <div className="flex flex-col gap-3 text-xs">
              <div className="bg-primary-light/60 border border-primary/30 p-3 rounded">
                <div className="text-[10px] font-bold uppercase tracking-wider text-primary-dark mb-1">
                  Selected Bridge / Flow
                </div>
                <div className="text-sm font-bold text-textMain">
                  {activeInsight.sourceLabel}{" "}
                  <span className="text-textMuted">→</span>{" "}
                  {activeInsight.targetLabel}
                </div>
                <div className="text-[11px] text-textMuted mt-0.5">
                  {activeInsight.stepLabelA} → {activeInsight.stepLabelB}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-app border border-borderLight p-2.5 rounded">
                  <div className="text-[10px] uppercase font-bold text-textMuted">
                    Bridge Cells
                  </div>
                  <div className="text-base font-bold font-mono text-textMain">
                    {activeInsight.value.toLocaleString()}
                  </div>
                </div>
                <div className="bg-app border border-borderLight p-2.5 rounded">
                  <div className="text-[10px] uppercase font-bold text-textMuted">
                    Jaccard Overlap
                  </div>
                  <div className="text-base font-bold font-mono text-primary">
                    {activeInsight.jaccard.toFixed(3)}
                  </div>
                </div>
                <div className="bg-app border border-borderLight p-2.5 rounded">
                  <div className="text-[10px] uppercase font-bold text-textMuted">
                    % of {activeInsight.sourceLabel}
                  </div>
                  <div className="text-sm font-bold font-mono text-textMain">
                    {activeInsight.pctSource.toFixed(1)}%
                  </div>
                </div>
                <div className="bg-app border border-borderLight p-2.5 rounded">
                  <div className="text-[10px] uppercase font-bold text-textMuted">
                    % of {activeInsight.targetLabel}
                  </div>
                  <div className="text-sm font-bold font-mono text-textMain">
                    {activeInsight.pctTarget.toFixed(1)}%
                  </div>
                </div>
              </div>
              {/* Linked Spatial/UMAP Preview & Auto Top Marker Genes */}
              <InsightSpatialAndMarkers
                dataUrl={dataUrl}
                configB64={configB64}
                datasetConfig={datasetConfig}
                mergedObs={effectiveObs}
                activeInsight={activeInsight}
                activeSlideFilter={selectedSlide}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-3 text-xs">
              <div className="bg-app border border-borderLight p-3 rounded flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-textMuted">
                    {activeInsight.stepLabel}
                  </div>
                  <div className="text-sm font-bold text-textMain flex items-center gap-1.5 mt-0.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeInsight.color }}
                    />
                    {activeInsight.label}
                  </div>
                  <div className="text-[11px] text-textMuted mt-0.5">
                    <b>{activeInsight.total.toLocaleString()}</b> cells (
                    {activeInsight.pctDataset.toFixed(1)}% of view)
                  </div>
                </div>
              </div>

              {/* Per-node Purity & Entropy */}
              {activeInsight.purity !== null && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-app border border-borderLight p-2.5 rounded">
                    <div className="text-[10px] font-bold uppercase text-textMuted">
                      Node Purity
                    </div>
                    <div className="text-base font-bold font-mono text-textMain">
                      {(activeInsight.purity * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-app border border-borderLight p-2.5 rounded">
                    <div className="text-[10px] font-bold uppercase text-textMuted">
                      Norm. Entropy
                    </div>
                    <div className="text-base font-bold font-mono text-textMain">
                      {activeInsight.normEntropy.toFixed(3)}
                    </div>
                  </div>
                </div>
              )}

              {/* COMES FROM (Prev Step) */}
              {activeInsight.incoming.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted mb-1.5">
                    Comes From (Prev Step)
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {activeInsight.incoming.slice(0, 10).map((item) => (
                      <div
                        key={`in-${item.label}`}
                        className="flex items-center justify-between gap-2 bg-app px-2.5 py-1.5 rounded border border-borderLight"
                      >
                        <span className="font-medium text-textMain truncate">
                          {item.label}
                        </span>
                        <span className="font-mono text-textMuted shrink-0">
                          <b className="text-textMain">
                            {item.pct.toFixed(1)}%
                          </b>{" "}
                          ({item.value.toLocaleString()})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* BECOMES (Next Step) */}
              {activeInsight.outgoing.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted mb-1.5">
                    Becomes (Next Step)
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {activeInsight.outgoing.slice(0, 10).map((item) => (
                      <div
                        key={`out-${item.label}`}
                        className="flex items-center justify-between gap-2 bg-app px-2.5 py-1.5 rounded border border-borderLight"
                      >
                        <span className="font-medium text-textMain truncate">
                          {item.label}
                        </span>
                        <span className="font-mono text-textMuted shrink-0">
                          <b className="text-textMain">
                            {item.pct.toFixed(1)}%
                          </b>{" "}
                          ({item.value.toLocaleString()})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* Linked Spatial/UMAP Preview & Auto Top Marker Genes */}
              <InsightSpatialAndMarkers
                dataUrl={dataUrl}
                configB64={configB64}
                datasetConfig={datasetConfig}
                mergedObs={effectiveObs}
                activeInsight={activeInsight}
                activeSlideFilter={selectedSlide}
              />
            </div>
          )}
        </div>
      </div>

      {/* Phase 2: Interactive Cluster Relabeling & Export Sandbox */}
      {mergedObs && (
        <RelabelSandbox
          dataUrl={dataUrl}
          mergedObs={mergedObs}
          selectedCols={selectedCols}
          colLabelMap={colLabelMap}
          relabelState={relabelState}
          onChangeRelabelState={setRelabelState}
        />
      )}
    </div>
  );
}
