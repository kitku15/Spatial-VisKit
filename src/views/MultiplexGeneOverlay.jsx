"use client";

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  useDeferredValue,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import MultiplexCanvas from "../components/multiplex/MultiplexCanvas";
import { channelColorMap, defaultChannelColorNames } from "../config/config";
import InfoTooltip from "../components/ui/InfoTooltip";
import SearchableSelect from "../components/ui/SearchableSelect";
import PinToReportButton from "../components/ui/PinToReportButton";
import DockedToolbar from "../components/ui/DockedToolbar";
import SegmentedControl from "../components/ui/SegmentedControl";
import SlideSampleFilterBar from "../components/ui/SlideSampleFilterBar";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import { captureCanvasElement } from "../utils/reportCapture";
import CoExpressionPanel from "../components/multiplex/CoExpressionPanel";
import { MULTIPLEX_TOOLTIPS } from "../constants/multiplexTooltips";
import { computeCoExpressionAndProximity } from "../utils/multiplexAnalytics";
import { useDataset } from "../providers/viewerContext";
import {
  useMetadataQuery,
  useGenesQuery,
  useLocationsQuery,
  useObsQuery,
  useGeneExpressionsQueries,
} from "../hooks/useDatasetQueries";


// Richer publication-grade ink equivalents for Light (white) canvas background
const LIGHT_INK_MAP = {
  Cyan: [0, 175, 215],
  Magenta: [215, 20, 155],
  Yellow: [215, 155, 0],
  Orange: [234, 88, 12],
  White: [30, 41, 59],
  Blue: [29, 78, 216],
  Red: [220, 38, 38],
  Green: [22, 163, 74],
};

function getChannelRgb(colorName, theme) {
  if (theme === "light") {
    return (
      LIGHT_INK_MAP[colorName] || channelColorMap[colorName] || [30, 41, 59]
    );
  }
  return channelColorMap[colorName] || [255, 255, 255];
}

function blendTwoRgb(rgbA, rgbB, theme) {
  if (theme === "light") {
    return [
      Math.max(0, 255 - (255 - rgbA[0]) - (255 - rgbB[0])),
      Math.max(0, 255 - (255 - rgbA[1]) - (255 - rgbB[1])),
      Math.max(0, 255 - (255 - rgbA[2]) - (255 - rgbB[2])),
    ];
  }
  return [
    Math.min(255, rgbA[0] + rgbB[0]),
    Math.min(255, rgbA[1] + rgbB[1]),
    Math.min(255, rgbA[2] + rgbB[2]),
  ];
}

const rgbToCss = (rgb) => `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;

function pickClusterColumn(obsData, metaData) {
  if (!obsData) return null;
  const cols = Object.keys(obsData);
  const preferred = [
    metaData?.primary_annotation,
    "Broad_CellType",
    "Final_Annotation",
    ...cols.filter((c) => c.startsWith("named_leiden")),
    ...cols.filter((c) => c.startsWith("leiden")),
  ].filter(Boolean);
  for (const c of preferred) {
    if (obsData[c]) return c;
  }
  return null;
}

export default function MultiplexGeneOverlay() {
  const { dataUrl, configB64 } = useDataset();
  const { data: metaData } = useMetadataQuery(dataUrl, configB64);
  const { data: geneList, isLoading: loadingGenes } = useGenesQuery(dataUrl);
  const { data: locData = null, isLoading: loadingLocs } = useLocationsQuery(
    dataUrl,
    configB64,
  );
  const { data: obsData = null } = useObsQuery(dataUrl, configB64);

  const hierarchy = useMemo(() => metaData?.hierarchy || {}, [metaData]);
  const availableSlides = useMemo(
    () => ["__ALL__", ...Object.keys(hierarchy)],
    [hierarchy],
  );
  const [selectedSlide, setSelectedSlide] = useState("__ALL__");
  const [selectedSample, setSelectedSample] = useState("__ALL__");

  const genes = useMemo(() => geneList || [], [geneList]);
  const isLoading = loadingGenes || loadingLocs;

  const [channels, setChannels] = useState([]);
  const [soloChannelId, setSoloChannelId] = useState(null);
  const deferredChannels = useDeferredValue(channels);
  const [showBackground, setShowBackground] = useState(true);
  const [canvasTheme, setCanvasTheme] = useState("dark"); // "dark" | "light"
  const [exportingPng, setExportingPng] = useState(false);
  const [coPositiveOnly, setCoPositiveOnly] = useState(false);
  const [clusterFilterVal, setClusterFilterVal] = useState("All");

  const plotContainerRef = useRef(null);
  const exportCanvasRef = useRef(null);

  const selectedGeneSafes = useMemo(
    () =>
      Array.from(new Set(channels.map((ch) => ch.gene?.safe).filter(Boolean))),
    [channels],
  );
  const exprQueries = useGeneExpressionsQueries(dataUrl, selectedGeneSafes);
  const exprData = useMemo(() => {
    const merged = {};
    exprQueries.forEach((q, idx) => {
      const geneSafe = selectedGeneSafes[idx];
      if (q.data) {
        Object.assign(merged, q.data);
      } else if (q.isLoading && geneSafe) {
        merged[geneSafe] = { loading: true };
      }
    });
    return merged;
  }, [exprQueries, selectedGeneSafes]);

  // Derive available samples based on hierarchy and selected slide
  const availableSamples = useMemo(() => {
    if (Object.keys(hierarchy).length === 0) return ["__ALL__"];
    if (selectedSlide === "__ALL__") {
      return [
        "__ALL__",
        ...Array.from(new Set(Object.values(hierarchy).flat())),
      ];
    }
    return ["__ALL__", ...(hierarchy[selectedSlide] || [])];
  }, [selectedSlide, hierarchy]);

  // Reset selectedSample to __ALL__ if it is no longer valid for the active slide
  useEffect(() => {
    if (
      selectedSample !== "__ALL__" &&
      !availableSamples.includes(selectedSample)
    ) {
      setSelectedSample("__ALL__");
    }
  }, [availableSamples, selectedSample]);

  // Default Ch1 & Ch2 to colorblind-safe Cyan + Magenta (or hydrate from ?genes=A,B deep-link)
  useEffect(() => {
    if (genes.length >= 1 && channels.length === 0) {
      let requestedGenes = [];
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const raw = params.get("genes") || "";
        if (raw.trim()) {
          const byLower = new Map(
            genes.map((g) => [g.original.toLowerCase(), g]),
          );
          requestedGenes = raw
            .split(",")
            .map((s) => byLower.get(s.trim().toLowerCase()))
            .filter(Boolean)
            .slice(0, 5);
        }
      }

      const initialGenes =
        requestedGenes.length > 0 ? requestedGenes : genes.slice(0, 2);

      setChannels(
        initialGenes.map((g, idx) => ({
          id: idx + 1,
          gene: g,
          color:
            defaultChannelColorNames[idx % defaultChannelColorNames.length],
          minCutoff: 0,
          maxContrast: null, // auto -> p99
          muted: false,
        })),
      );
    }
  }, [genes, channels.length]);

  const handleSlideChange = (nextSlide) => {
    setSelectedSlide(nextSlide);
    setSelectedSample("__ALL__");
  };

  const updateChannel = (id, field, value) => {
    setChannels((prev) =>
      prev.map((ch) => {
        if (ch.id !== id) return ch;
        if (field === "gene") {
          // Reset contrast to auto p99 when switching genes
          return { ...ch, gene: value, minCutoff: 0, maxContrast: null };
        }
        return { ...ch, [field]: value };
      }),
    );
  };

  const removeChannel = (id) => {
    setChannels((prev) => prev.filter((ch) => ch.id !== id));
    if (soloChannelId === id) setSoloChannelId(null);
  };

  const addChannel = () => {
    if (channels.length >= 5) return;
    const usedColors = channels.map((c) => c.color);
    const availColors = defaultChannelColorNames.filter(
      (c) => !usedColors.includes(c),
    );
    const nextColor =
      availColors.length > 0 ? availColors[0] : defaultChannelColorNames[0];

    setChannels((prev) => [
      ...prev,
      {
        id: Date.now(),
        gene: null,
        color: nextColor,
        minCutoff: 0,
        maxContrast: null,
        muted: false,
      },
    ]);
  };

  // 1. Pre-index cells belonging to selectedSlide / selectedSample (with stride cap at 250k for 1M+ datasets)
  const { sampleIndices, totalMatchingCells } = useMemo(() => {
    if (!locData?.x) return { sampleIndices: [], totalMatchingCells: 0 };
    const allMatching = [];
    const wantSlide = selectedSlide !== "__ALL__" ? String(selectedSlide) : null;
    const wantSample =
      selectedSample !== "__ALL__" ? String(selectedSample) : null;

    for (let i = 0; i < locData.x.length; i++) {
      const cellSlide =
        locData.slide && locData.slide[i] != null
          ? String(locData.slide[i])
          : "All";
      let cellSample =
        locData.sample && locData.sample[i] != null
          ? String(locData.sample[i])
          : "All";
      if (cellSample === "All" && cellSlide !== "All") cellSample = cellSlide;
      if (wantSlide && cellSlide !== wantSlide) continue;
      if (wantSample && cellSample !== wantSample) continue;
      allMatching.push(i);
    }

    const total = allMatching.length;
    const MAX_POINTS = 1500000;
    if (total <= MAX_POINTS) {
      return { sampleIndices: allMatching, totalMatchingCells: total };
    }
    const step = Math.ceil(total / MAX_POINTS);
    const sampled = [];
    for (let i = 0; i < total; i += step) {
      sampled.push(allMatching[i]);
    }
    return { sampleIndices: sampled, totalMatchingCells: total };
  }, [locData, selectedSlide, selectedSample]);

  // Tile slides side-by-side when viewing All Slides + All Samples to prevent cross-slide overlap
  const slideXOffsets = useMemo(() => {
    if (
      !locData?.x ||
      !locData?.slide ||
      selectedSlide !== "__ALL__" ||
      selectedSample !== "__ALL__"
    ) {
      return null;
    }
    const bounds = new Map();
    for (let s = 0; s < sampleIndices.length; s++) {
      const i = sampleIndices[s];
      const sl = String(locData.slide[i] ?? "All");
      const x = locData.x[i];
      if (!Number.isFinite(x)) continue;
      const b = bounds.get(sl);
      if (!b) bounds.set(sl, { minX: x, maxX: x });
      else {
        if (x < b.minX) b.minX = x;
        if (x > b.maxX) b.maxX = x;
      }
    }
    if (bounds.size <= 1) return null;
    const offsets = new Map();
    let cursor = 0;
    const sortedSlides = Array.from(bounds.keys()).sort();
    for (const sl of sortedSlides) {
      const { minX, maxX } = bounds.get(sl);
      const span = Math.max(maxX - minX, 1);
      offsets.set(sl, cursor - minX);
      cursor += span + Math.max(span * 0.08, 200);
    }
    return offsets;
  }, [locData, sampleIndices, selectedSlide, selectedSample]);

  // 2. Precompute dense Float32Array + sample-level min/max/p99 ONCE per gene load
  const channelStatsMap = useMemo(() => {
    const map = {};
    if (!locData?.x) return map;
    const totalLen = locData.x.length;

    for (const geneSafe of selectedGeneSafes) {
      const expr = exprData[geneSafe];
      if (!expr || !expr.i) continue;
      const dense = new Float32Array(totalLen);
      for (let k = 0; k < expr.i.length; k++) {
        dense[expr.i[k]] = expr.v[k];
      }

      const nonZero = [];
      let maxVal = 0;
      for (let s = 0; s < sampleIndices.length; s++) {
        const v = dense[sampleIndices[s]];
        if (v > 0) {
          nonZero.push(v);
          if (v > maxVal) maxVal = v;
        }
      }
      nonZero.sort((a, b) => a - b);
      const minVal = nonZero.length > 0 ? nonZero[0] : 0;
      const p95 =
        nonZero.length > 0
          ? nonZero[
              Math.min(nonZero.length - 1, Math.floor(nonZero.length * 0.95))
            ]
          : 1;
      const p99 =
        nonZero.length > 0
          ? nonZero[
              Math.min(nonZero.length - 1, Math.floor(nonZero.length * 0.99))
            ]
          : 1;

      map[geneSafe] = {
        dense,
        min: Number(minVal.toFixed(2)),
        max: Number(Math.max(0.1, maxVal).toFixed(2)),
        p95: Number(Math.max(0.1, p95).toFixed(2)),
        p99: Number(Math.max(0.1, p99).toFixed(2)),
        nExpressed: nonZero.length,
      };
    }
    return map;
  }, [locData, selectedGeneSafes, exprData, sampleIndices]);

  const handleAutoContrast = (id) => {
    setChannels((prev) =>
      prev.map((ch) => {
        if (ch.id !== id) return ch;
        const st = ch.gene ? channelStatsMap[ch.gene.safe] : null;
        return {
          ...ch,
          minCutoff: 0,
          maxContrast: st ? st.p99 : null,
        };
      }),
    );
  };

  const handleAutoContrastAll = () => {
    setChannels((prev) =>
      prev.map((ch) => {
        const st = ch.gene ? channelStatsMap[ch.gene.safe] : null;
        return {
          ...ch,
          minCutoff: 0,
          maxContrast: st ? st.p99 : null,
        };
      }),
    );
  };

  const clusterCol = useMemo(
    () => pickClusterColumn(obsData, metaData),
    [obsData, metaData],
  );

  const availableClusters = useMemo(() => {
    if (!clusterCol || !obsData?.[clusterCol]) return ["All"];
    const vals = Array.from(new Set(obsData[clusterCol]))
      .filter((v) => v && v !== "nan" && v !== "None")
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return ["All", ...vals];
  }, [clusterCol, obsData]);

  const effectiveClusterVal = availableClusters.includes(clusterFilterVal)
    ? clusterFilterVal
    : "All";

  // Active indices after optional Cluster / Cell-Type filter
  const filteredSampleIndices = useMemo(() => {
    if (
      effectiveClusterVal === "All" ||
      !clusterCol ||
      !obsData?.[clusterCol]
    ) {
      return sampleIndices;
    }
    const cArr = obsData[clusterCol];
    return sampleIndices.filter((i) => cArr[i] === effectiveClusterVal);
  }, [sampleIndices, effectiveClusterVal, clusterCol, obsData]);

  // Active (unmuted + respecting Solo) channels with resolved min/max contrast (deferred so sliders stay 60fps)
  const activeChannelSpecs = useMemo(() => {
    return deferredChannels
      .filter((ch) => {
        if (!ch.gene || !channelStatsMap[ch.gene.safe]) return false;
        if (soloChannelId !== null) return ch.id === soloChannelId;
        return !ch.muted;
      })
      .map((ch) => {
        const st = channelStatsMap[ch.gene.safe];
        const minC = ch.minCutoff ?? 0;
        const maxC = Math.max(
          minC + 0.05,
          ch.maxContrast !== null && ch.maxContrast !== undefined
            ? ch.maxContrast
            : st.p99,
        );
        return {
          id: ch.id,
          name: ch.gene.original,
          colorName: ch.color,
          rgb: getChannelRgb(ch.color, canvasTheme),
          dense: st.dense,
          minCutoff: minC,
          maxContrast: maxC,
        };
      });
  }, [deferredChannels, channelStatsMap, soloChannelId, canvasTheme]);

  // Compute overlap swatch for first two active channels
  const overlapLegendItem = useMemo(() => {
    if (activeChannelSpecs.length < 2) return null;
    const ch1 = activeChannelSpecs[0];
    const ch2 = activeChannelSpecs[1];
    return {
      label: `${ch1.name} + ${ch2.name}`,
      rgb: blendTwoRgb(ch1.rgb, ch2.rgb, canvasTheme),
    };
  }, [activeChannelSpecs, canvasTheme]);

  // Phase 2: Quantitative Co-Expression & 2D Spatial Proximity (Ch1 x Ch2)
  const coExprStats = useMemo(() => {
    if (
      !locData?.x ||
      filteredSampleIndices.length === 0 ||
      activeChannelSpecs.length < 2
    ) {
      return null;
    }
    return computeCoExpressionAndProximity(
      filteredSampleIndices,
      locData.x,
      locData.y,
      activeChannelSpecs[0],
      activeChannelSpecs[1],
    );
  }, [locData, filteredSampleIndices, activeChannelSpecs]);

  // Compute sample label anchors (above each biopsy top edge) when viewing All Samples
  const sampleLabels = useMemo(() => {
    if (
      !locData?.x ||
      !locData?.y ||
      selectedSample !== "__ALL__" ||
      sampleIndices.length === 0
    ) {
      return [];
    }

    let condArr = null;
    if (obsData) {
      for (const cand of [
        "Condition",
        "DiseaseType",
        "Inflammation",
        "TreatmentResponse",
      ]) {
        if (obsData[cand]) {
          condArr = obsData[cand];
          break;
        }
      }
    }

    const groups = new Map();
    for (let s = 0; s < sampleIndices.length; s++) {
      const i = sampleIndices[s];
      const cellSlide =
        locData.slide && locData.slide[i] != null
          ? String(locData.slide[i])
          : "All";
      let cellSample =
        locData.sample && locData.sample[i] != null
          ? String(locData.sample[i])
          : "All";
      if (cellSample === "All" && cellSlide !== "All") cellSample = cellSlide;
      if (!cellSample || cellSample === "All") continue;

      const px = slideXOffsets
        ? locData.x[i] + (slideXOffsets.get(cellSlide) || 0)
        : locData.x[i];
      const py = locData.y[i];
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

      let g = groups.get(cellSample);
      if (!g) {
        g = {
          sample: cellSample,
          minX: px,
          maxX: px,
          minY: py,
          maxY: py,
          nCells: 0,
          condCounts: new Map(),
        };
        groups.set(cellSample, g);
      } else {
        if (px < g.minX) g.minX = px;
        if (px > g.maxX) g.maxX = px;
        if (py < g.minY) g.minY = py;
        if (py > g.maxY) g.maxY = py;
      }
      g.nCells += 1;
      if (condArr && condArr[i] != null) {
        const cv = String(condArr[i]);
        if (cv && cv !== "nan" && cv !== "None" && cv !== "Unknown") {
          g.condCounts.set(cv, (g.condCounts.get(cv) || 0) + 1);
        }
      }
    }

    const out = [];
    for (const g of groups.values()) {
      let topCond = null;
      let topCnt = 0;
      for (const [k, cnt] of g.condCounts.entries()) {
        if (cnt > topCnt) {
          topCnt = cnt;
          topCond = k;
        }
      }
      out.push({
        sample: g.sample,
        x: (g.minX + g.maxX) * 0.5,
        y: (g.minY + g.maxY) * 0.5,
        minY: g.minY,
        spanX: Math.max(g.maxX - g.minX, 1),
        spanY: Math.max(g.maxY - g.minY, 1),
        nCells: g.nCells,
        condition: topCond,
      });
    }
    return out.sort((a, b) => a.sample.localeCompare(b.sample));
  }, [locData, obsData, sampleIndices, selectedSample, slideXOffsets]);

  // 3. Fast packed Float32/Uint8 WebGL buffer builder for 60fps MultiplexCanvas
  const canvasPayload = useMemo(() => {
    if (!locData?.x || sampleIndices.length === 0) return null;
    if (activeChannelSpecs.length === 0) return null;

    const nMax = sampleIndices.length;
    const posBuf = new Float32Array(nMax * 2);
    const colBuf = new Uint8Array(nMax * 4);
    let outCount = 0;

    const isLight = canvasTheme === "light";
    const bgR = isLight ? 226 : 32;
    const bgG = isLight ? 232 : 34;
    const bgB = isLight ? 240 : 40;
    const clusterArr = clusterCol && obsData ? obsData[clusterCol] : null;
    const filterActive = effectiveClusterVal !== "All" && Boolean(clusterArr);
    const useCoPosOnly = coPositiveOnly && activeChannelSpecs.length >= 2;
    const ovR = overlapLegendItem ? overlapLegendItem.rgb[0] : 255;
    const ovG = overlapLegendItem ? overlapLegendItem.rgb[1] : 255;
    const ovB = overlapLegendItem ? overlapLegendItem.rgb[2] : 255;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const pushPoint = (px, py, r, g, b, a = 235) => {
      const pIdx = outCount * 2;
      posBuf[pIdx] = px;
      posBuf[pIdx + 1] = py;
      const cIdx = outCount * 4;
      colBuf[cIdx] = r;
      colBuf[cIdx + 1] = g;
      colBuf[cIdx + 2] = b;
      colBuf[cIdx + 3] = a;
      outCount += 1;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    };

    for (let s = 0; s < sampleIndices.length; s++) {
      const i = sampleIndices[s];
      const px = slideXOffsets
        ? locData.x[i] +
          (slideXOffsets.get(String(locData.slide?.[i] ?? "All")) || 0)
        : locData.x[i];
      const py = locData.y[i];
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

      const inCluster = !filterActive || clusterArr[i] === effectiveClusterVal;

      if (!inCluster) {
        if (!showBackground) continue;
        pushPoint(px, py, bgR, bgG, bgB, 170);
        continue;
      }

      if (useCoPosOnly) {
        const s1 = activeChannelSpecs[0];
        const s2 = activeChannelSpecs[1];
        const v1 = s1.dense[i];
        const v2 = s2.dense[i];
        const isDoublePos = v1 > s1.minCutoff && v2 > s2.minCutoff;
        if (!isDoublePos) {
          if (!showBackground) continue;
          pushPoint(px, py, bgR, bgG, bgB, 170);
          continue;
        }
        pushPoint(px, py, ovR, ovG, ovB, 240);
        continue;
      }

      let r = isLight ? 255 : 0;
      let g = isLight ? 255 : 0;
      let b = isLight ? 255 : 0;
      let isExpressed = false;

      for (let c = 0; c < activeChannelSpecs.length; c++) {
        const spec = activeChannelSpecs[c];
        const v = spec.dense[i];
        if (v > spec.minCutoff) {
          isExpressed = true;
          const denom = spec.maxContrast - spec.minCutoff;
          const norm = Math.min(
            1.0,
            Math.max(0.0, (v - spec.minCutoff) / denom),
          );
          if (isLight) {
            r -= norm * (255 - spec.rgb[0]);
            g -= norm * (255 - spec.rgb[1]);
            b -= norm * (255 - spec.rgb[2]);
          } else {
            r += norm * spec.rgb[0];
            g += norm * spec.rgb[1];
            b += norm * spec.rgb[2];
          }
        }
      }

      if (!isExpressed) {
        if (!showBackground) continue;
        pushPoint(px, py, bgR, bgG, bgB, 170);
        continue;
      }

      pushPoint(
        px,
        py,
        Math.max(0, Math.min(255, Math.round(r))),
        Math.max(0, Math.min(255, Math.round(g))),
        Math.max(0, Math.min(255, Math.round(b))),
        238,
      );
    }

    if (outCount === 0) return "EMPTY";

    return {
      positions: posBuf.subarray(0, outCount * 2),
      colors: colBuf.subarray(0, outCount * 4),
      count: outCount,
      bounds: { minX, maxX, minY, maxY },
    };
  }, [
    locData,
    sampleIndices,
    activeChannelSpecs,
    canvasTheme,
    clusterCol,
    obsData,
    effectiveClusterVal,
    coPositiveOnly,
    overlapLegendItem,
    showBackground,
    slideXOffsets,
  ]);

  // Export PNG directly from WebGL canvas with composited legend bar
  const handleExportPng = useCallback(async () => {
    const srcCanvas = exportCanvasRef.current;
    if (!srcCanvas || activeChannelSpecs.length === 0) return;
    setExportingPng(true);
    try {
      const W = 1600;
      const H = 1050;
      const HEADER_H = 74;
      const dataUrlImg = srcCanvas.toDataURL("image/png");

      const img = new Image();
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
        img.src = dataUrlImg;
      });

      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H + HEADER_H;
      const ctx = canvas.getContext("2d");

      const isLight = canvasTheme === "light";
      ctx.fillStyle = isLight ? "#ffffff" : "#000000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Header bar with sample title & channel swatches
      ctx.fillStyle = isLight ? "#f8fafc" : "#0f172a";
      ctx.fillRect(0, 0, W, HEADER_H);
      ctx.strokeStyle = isLight ? "#cbd5e1" : "#334155";
      ctx.beginPath();
      ctx.moveTo(0, HEADER_H);
      ctx.lineTo(W, HEADER_H);
      ctx.stroke();

      ctx.font = "bold 20px sans-serif";
      ctx.fillStyle = isLight ? "#0f172a" : "#f8fafc";
      ctx.fillText(`Multiplex Overlay — ${selectedSample}`, 24, 30);

      let xCursor = 24;
      ctx.font = "15px sans-serif";
      for (const spec of activeChannelSpecs) {
        ctx.fillStyle = rgbToCss(spec.rgb);
        ctx.beginPath();
        ctx.arc(xCursor + 7, 54, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isLight ? "#334155" : "#e2e8f0";
        ctx.lineWidth = 1;
        ctx.stroke();

        const lbl = `${spec.name} [${spec.minCutoff.toFixed(1)}–${spec.maxContrast.toFixed(1)}]`;
        ctx.fillStyle = isLight ? "#334155" : "#e2e8f0";
        ctx.fillText(lbl, xCursor + 20, 59);
        xCursor += ctx.measureText(lbl).width + 44;
      }

      if (overlapLegendItem) {
        ctx.fillStyle = rgbToCss(overlapLegendItem.rgb);
        ctx.beginPath();
        ctx.arc(xCursor + 7, 54, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isLight ? "#334155" : "#e2e8f0";
        ctx.stroke();
        const oLbl = `Overlap (${overlapLegendItem.label})`;
        ctx.fillStyle = isLight ? "#0f172a" : "#ffffff";
        ctx.fillText(oLbl, xCursor + 20, 59);
      }

      ctx.drawImage(img, 0, HEADER_H);

      const link = document.createElement("a");
      link.download = `multiplex_${selectedSample}_${canvasTheme}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (err) {
      console.error("Failed to export Multiplex PNG:", err);
    } finally {
      setExportingPng(false);
    }
  }, [activeChannelSpecs, canvasTheme, overlapLegendItem, selectedSample]);

  if (isLoading) {
    return (
      <TabLoadingScreen
        title="Loading Multiplex Gene Overlay"
        subtitle="Preparing spatial coordinates and gene expression channels…"
      />
    );
  }

  const isLight = canvasTheme === "light";

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Controls & Channel Strip */}
      <DockedToolbar
        className="z-20"
        subRow={
          <div className="w-full flex flex-wrap gap-3 items-stretch">
            {channels.map((ch, idx) => {
              const st = ch.gene ? channelStatsMap[ch.gene.safe] : null;
              const sliderMax = st ? Math.max(0.5, st.max) : 10;
              const effMax =
                ch.maxContrast !== null && ch.maxContrast !== undefined
                  ? ch.maxContrast
                  : st
                    ? st.p99
                    : 5;
              const isSolo = soloChannelId === ch.id;
              const isDimmed =
                ch.muted || (soloChannelId !== null && soloChannelId !== ch.id);
              const swatchRgb = getChannelRgb(ch.color, canvasTheme);

              return (
                <div
                  key={ch.id}
                  className={`flex flex-col gap-2 flex-1 min-w-[250px] max-w-[320px] p-3 border rounded-lg relative shadow-xs transition-opacity ${
                    isDimmed
                      ? "bg-panel/50 border-borderLight opacity-60"
                      : "bg-panel border-borderMain"
                  }`}
                >
                  {/* Header: Channel # + Mute / Solo / Remove */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-full border border-slate-500 shrink-0"
                        style={{ backgroundColor: rgbToCss(swatchRgb) }}
                      />
                      <h3 className="text-xs font-bold text-textMain uppercase tracking-wide">
                        Channel {idx + 1}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateChannel(ch.id, "muted", !ch.muted)}
                        title={ch.muted ? "Unmute channel" : "Mute channel"}
                        aria-label={ch.muted ? "Unmute channel" : "Mute channel"}
                        className={`w-6 h-6 inline-flex items-center justify-center rounded border transition-colors cursor-pointer ${
                          ch.muted
                            ? "bg-borderLight text-textMuted border-borderMain"
                            : "bg-panel text-textMain border-borderMain hover:border-borderDark hover:bg-app"
                        }`}
                      >
                        {ch.muted ? (
                          <EyeOff size={12} aria-hidden="true" />
                        ) : (
                          <Eye size={12} aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setSoloChannelId((prev) =>
                            prev === ch.id ? null : ch.id,
                          )
                        }
                        title={isSolo ? "Exit Solo mode" : "Solo this channel"}
                        aria-label={`Solo Channel ${idx + 1}`}
                        className={`w-6 h-6 inline-flex items-center justify-center rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                          isSolo
                            ? "bg-amber-400 text-slate-950 border-amber-500"
                            : "bg-panel text-textMuted border-borderMain hover:text-textMain hover:border-borderDark"
                        }`}
                      >
                        S
                      </button>

                      {idx === 0 && (
                        <InfoTooltip {...MULTIPLEX_TOOLTIPS.mute_solo} />
                      )}

                      {channels.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeChannel(ch.id)}
                          className="ml-0.5 text-textMuted hover:text-danger font-bold text-xs leading-none px-1 cursor-pointer"
                          title="Remove Channel"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Gene Picker + Color Picker */}
                  <div className="flex gap-1.5 items-center">
                    <SearchableSelect
                      options={genes}
                      value={ch.gene}
                      onChange={(val) => updateChannel(ch.id, "gene", val)}
                      placeholder="Search gene..."
                    />

                    <select
                      className="border border-borderMain px-1.5 h-8 rounded-md outline-none text-[11px] font-bold uppercase tracking-wider bg-panel text-textMain focus:border-borderDark"
                      value={ch.color}
                      onChange={(e) =>
                        updateChannel(ch.id, "color", e.target.value)
                      }
                    >
                      {Object.keys(channelColorMap).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Gene Stats + Auto-Contrast button */}
                  <div className="flex items-center justify-between text-[10px] text-textMuted tabular-nums">
                    <span>
                      {st
                        ? `p99: ${st.p99} · max: ${st.max} (${st.nExpressed.toLocaleString()} pos)`
                        : "Select a gene"}
                    </span>
                    {st && (
                      <button
                        type="button"
                        onClick={() => handleAutoContrast(ch.id)}
                        className="text-textMain font-semibold hover:underline cursor-pointer"
                      >
                        Auto (p99)
                      </button>
                    )}
                  </div>

                  {/* Min Cutoff Slider */}
                  <label className="text-[11px] text-textMuted flex flex-col">
                    <span className="flex justify-between text-textMain items-center">
                      <span className="flex items-center">
                        Min Cutoff
                        {idx === 0 && (
                          <InfoTooltip {...MULTIPLEX_TOOLTIPS.min_cutoff} />
                        )}
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        {(ch.minCutoff ?? 0).toFixed(2)}
                      </span>
                    </span>
                    <input
                      type="range"
                      min="0"
                      max={sliderMax}
                      step="0.05"
                      value={ch.minCutoff ?? 0}
                      onChange={(e) =>
                        updateChannel(ch.id, "minCutoff", Number(e.target.value))
                      }
                    />
                  </label>

                  {/* Max Contrast Slider */}
                  <label className="text-[11px] text-textMuted flex flex-col">
                    <span className="flex justify-between text-textMain items-center">
                      <span className="flex items-center">
                        Max Contrast
                        {idx === 0 && (
                          <InfoTooltip {...MULTIPLEX_TOOLTIPS.max_contrast} />
                        )}
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        {effMax.toFixed(2)}
                      </span>
                    </span>
                    <input
                      type="range"
                      min="0.1"
                      max={sliderMax}
                      step="0.05"
                      value={Math.min(sliderMax, effMax)}
                      onChange={(e) =>
                        updateChannel(
                          ch.id,
                          "maxContrast",
                          Number(e.target.value),
                        )
                      }
                    />
                  </label>
                </div>
              );
            })}

            {channels.length < 5 && (
              <button
                type="button"
                onClick={addChannel}
                className="flex-1 min-w-[130px] max-w-[180px] border border-dashed border-borderDark rounded-lg flex flex-col items-center justify-center text-textMuted hover:text-textMain hover:border-ink hover:bg-panel transition-colors min-h-[130px] cursor-pointer"
              >
                <span className="text-xl font-bold leading-none mb-1">+</span>
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Add Channel
                </span>
              </button>
            )}
          </div>
        }
      >
        <SlideSampleFilterBar
          slides={availableSlides}
          selectedSlide={selectedSlide}
          onSlideChange={handleSlideChange}
          samples={availableSamples}
          selectedSample={selectedSample}
          onSampleChange={setSelectedSample}
          allValue="__ALL__"
          slideAriaLabel="Select multiplex slide"
          sampleAriaLabel="Select multiplex sample"
        />

        {/* Phase 2: Filter by Cluster / Cell Type */}
        {clusterCol && availableClusters.length > 1 && (
          <label className="text-xs font-semibold flex items-center gap-1.5 text-textMain border-l border-borderMain pl-4">
            <span className="text-textMuted">Cluster:</span>
            <select
              className="border border-borderMain rounded-md px-2 h-8 bg-panel font-normal outline-none focus:border-borderDark max-w-[160px]"
              value={effectiveClusterVal}
              onChange={(e) => setClusterFilterVal(e.target.value)}
              aria-label="Filter by Cluster"
            >
              {availableClusters.map((c) => (
                <option key={c} value={c}>
                  {c === "All" ? "All Clusters" : c}
                </option>
              ))}
            </select>
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.cluster_filter} />
          </label>
        )}

        {/* Dark / Light Theme Toggle */}
        <div className="flex items-center gap-1 text-xs border-l border-borderMain pl-4">
          <SegmentedControl
            variant="neutral"
            value={canvasTheme}
            onChange={setCanvasTheme}
            ariaLabel="Canvas theme"
            options={[
              { id: "dark", label: "Dark" },
              { id: "light", label: "Light" },
            ]}
          />
          <InfoTooltip {...MULTIPLEX_TOOLTIPS.canvas_theme} />
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2.5 text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-textMuted cursor-pointer hover:text-textMain mr-1">
            <input
              type="checkbox"
              checked={showBackground}
              onChange={(e) => setShowBackground(e.target.checked)}
              className="cursor-pointer"
            />
            Background
          </label>

          <ToolbarActionButton onClick={handleAutoContrastAll}>
            Auto-Contrast All
          </ToolbarActionButton>

          <PinToReportButton
            disabled={activeChannelSpecs.length === 0}
            onCapture={async () => {
              const snap = await captureCanvasElement(
                exportCanvasRef.current,
                { bgColor: isLight ? "#ffffff" : "#000000" },
              );
              const rgbToHex = (rgb) =>
                `#${rgb
                  .map((c) =>
                    Math.max(0, Math.min(255, Math.round(c)))
                      .toString(16)
                      .padStart(2, "0"),
                  )
                  .join("")}`;
              const channelItems = activeChannelSpecs.map((spec) => ({
                label: spec.name,
                color: rgbToHex(spec.rgb),
                detail: `[${spec.minCutoff.toFixed(1)}-${spec.maxContrast.toFixed(1)}]`,
              }));
              if (overlapLegendItem) {
                channelItems.push({
                  label: `Overlap (${overlapLegendItem.label})`,
                  color: rgbToHex(overlapLegendItem.rgb),
                });
              }
              const slideLabel =
                selectedSlide === "__ALL__" ? "All" : selectedSlide;
              const sampleLabel =
                selectedSample === "__ALL__" ? "All" : selectedSample;
              return {
                sourceTab: "Multiplex Overlay",
                title: `Multiplex: ${activeChannelSpecs.map((s) => s.name).join(" + ")}`,
                imageDataUrl: snap.dataUrl,
                width: snap.width,
                height: snap.height,
                parameters: {
                  Slide: slideLabel,
                  Sample: sampleLabel,
                  Channels: String(activeChannelSpecs.length),
                  Theme: isLight ? "Light" : "Dark",
                },
                stats: [
                  {
                    label: "Cells",
                    value: totalMatchingCells.toLocaleString(),
                  },
                  {
                    label: "Genes",
                    value: activeChannelSpecs.map((s) => s.name).join(", "),
                  },
                ],
                legend: {
                  type: "channels",
                  title: "Multiplex Channels (Gene & Contrast)",
                  items: channelItems,
                },
              };
            }}
          />

          <ToolbarActionButton
            variant="primary"
            onClick={handleExportPng}
            loading={exportingPng}
            disabled={activeChannelSpecs.length === 0}
          >
            {exportingPng ? "Exporting..." : "Export PNG"}
          </ToolbarActionButton>
        </div>
      </DockedToolbar>

      {/* Scrollable Canvas + Co-Expression Analytics */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-16 flex flex-col gap-4">
      {/* Main WebGL Microscopy Canvas + Floating In-Plot Legend */}
      <div
        ref={plotContainerRef}
        className={`flex-1 min-h-[520px] border border-borderLight shadow-sm rounded overflow-hidden relative z-0 ${
          isLight ? "bg-white" : "bg-black"
        }`}
      >
        {/* Floating In-Plot Legend */}
        {activeChannelSpecs.length > 0 && sampleIndices.length > 0 && (
          <div
            className={`absolute top-3 left-3 z-10 rounded-lg px-3 py-2.5 border shadow-lg text-xs backdrop-blur-sm max-w-[260px] ${
              isLight
                ? "bg-white/90 border-slate-300 text-slate-900"
                : "bg-slate-950/85 border-slate-700 text-slate-100"
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-75 mb-1.5 flex items-center justify-between">
              <span className="flex items-center">
                Active Channels
                <InfoTooltip {...MULTIPLEX_TOOLTIPS.overlap_legend} />
              </span>
              {soloChannelId !== null && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold">
                  SOLO
                </span>
              )}
            </div>
            <div className="flex flex-col gap-1">
              {activeChannelSpecs.map((spec) => (
                <div
                  key={spec.id}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="flex items-center gap-1.5 font-semibold truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-400"
                      style={{ backgroundColor: rgbToCss(spec.rgb) }}
                    />
                    {spec.name}
                  </span>
                  <span className="font-mono text-[10px] opacity-75 shrink-0">
                    [{spec.minCutoff.toFixed(1)}–{spec.maxContrast.toFixed(1)}]
                  </span>
                </div>
              ))}
              {overlapLegendItem && (
                <div
                  className={`flex items-center gap-1.5 pt-1 mt-1 border-t font-semibold ${
                    isLight ? "border-slate-200" : "border-slate-700"
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-400"
                    style={{
                      backgroundColor: rgbToCss(overlapLegendItem.rgb),
                    }}
                  />
                  <span className="truncate text-[11px]">
                    {activeChannelSpecs.length > 2
                      ? `Overlap (Ch 1+2): ${overlapLegendItem.label}`
                      : `Overlap: ${overlapLegendItem.label}`}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {canvasPayload && canvasPayload !== "EMPTY" ? (
          <MultiplexCanvas
            positions={canvasPayload.positions}
            colors={canvasPayload.colors}
            count={canvasPayload.count}
            bounds={canvasPayload.bounds}
            isLight={isLight}
            sampleLabels={sampleLabels}
            showSampleLabels={
              selectedSample === "__ALL__" && sampleLabels.length > 1
            }
            cellCountLabel={
              totalMatchingCells > 0
                ? totalMatchingCells > sampleIndices.length
                  ? `Showing ${sampleIndices.length.toLocaleString()} of ${totalMatchingCells.toLocaleString()} cells`
                  : `${totalMatchingCells.toLocaleString()} cells`
                : ""
            }
            cellCountTitle={
              totalMatchingCells > sampleIndices.length
                ? "Deterministic stride sampling keeps WebGL responsive on >1.5M cell views"
                : "Total cells rendered in the current slide/sample selection"
            }
            viewKey={`${selectedSlide}-${selectedSample}`}
            exportCanvasRef={exportCanvasRef}
          />
        ) : (
          <div className="h-full flex items-center justify-center text-textMuted p-6 text-sm">
            {canvasPayload === "EMPTY"
              ? "No cells pass the current Min Cutoff thresholds (enable Background or lower Min Cutoff)."
              : "No active channels to display. Unmute a channel or select a gene."}
          </div>
        )}
      </div>

      {/* Phase 2: Quantitative Co-Expression, FACS Quadrant & Spatial Proximity */}
      {coExprStats && activeChannelSpecs.length >= 2 && (
        <div className="flex flex-col gap-1.5">
          {activeChannelSpecs.length > 2 && (
            <div className="text-[11px] text-textMuted px-1">
              Pairwise co-expression statistics compare the first two active
              channels:{" "}
              <b className="text-textMain">{activeChannelSpecs[0].name}</b> vs{" "}
              <b className="text-textMain">{activeChannelSpecs[1].name}</b>.
            </div>
          )}
          <CoExpressionPanel
            stats={coExprStats}
            spec1={activeChannelSpecs[0]}
            spec2={activeChannelSpecs[1]}
            indices={filteredSampleIndices}
            overlapRgb={overlapLegendItem?.rgb}
            coPositiveOnly={coPositiveOnly}
            onToggleCoPositiveOnly={setCoPositiveOnly}
          />
        </div>
      )}
      </div>
    </div>
  );
}
