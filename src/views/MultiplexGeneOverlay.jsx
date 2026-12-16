"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import { channelColorMap, defaultChannelColorNames } from "../config/config";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import CoExpressionPanel from "../components/multiplex/CoExpressionPanel";
import { tabInfo } from "../constants/infoHelper";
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

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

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

function SearchableSelect({ options, value, onChange, placeholder }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const query = search.toLowerCase();
    return options.filter((opt) => opt.original.toLowerCase().includes(query));
  }, [options, search]);

  return (
    <div ref={wrapperRef} className="relative flex-1 min-w-0">
      <div
        className="border border-borderMain bg-panel px-2 h-8 rounded flex items-center justify-between cursor-text"
        onClick={() => setIsOpen(true)}
      >
        <input
          type="text"
          className="outline-none flex-1 w-full text-xs px-1 bg-transparent truncate text-textMain"
          placeholder={value ? value.original : placeholder}
          value={isOpen ? search : value ? value.original : ""}
          onChange={(e) => {
            setSearch(e.target.value);
            setIsOpen(true);
          }}
        />
        <button
          type="button"
          className="text-textMuted px-1.5 cursor-pointer hover:text-textMain flex-shrink-0 text-[10px]"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }}
        >
          ▼
        </button>
      </div>

      {isOpen && (
        <div className="absolute z-50 w-full mt-1 bg-panel border border-borderMain rounded shadow-lg max-h-48 overflow-y-auto">
          {filteredOptions.length > 0 ? (
            filteredOptions.slice(0, 200).map((opt) => (
              <div
                key={opt.safe}
                className="p-2 text-xs text-textMain hover:bg-primary-light cursor-pointer"
                onClick={() => {
                  onChange(opt);
                  setSearch("");
                  setIsOpen(false);
                }}
              >
                {opt.original}
              </div>
            ))
          ) : (
            <div className="p-2 text-xs text-textMuted italic">
              No genes found
            </div>
          )}
        </div>
      )}
    </div>
  );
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
  const [pointSize, setPointSize] = useState(3.5);
  const [showBackground, setShowBackground] = useState(true);
  const [canvasTheme, setCanvasTheme] = useState("dark"); // "dark" | "light"
  const [exportingPng, setExportingPng] = useState(false);
  const [coPositiveOnly, setCoPositiveOnly] = useState(false);
  const [clusterFilterVal, setClusterFilterVal] = useState("All");

  const plotContainerRef = useRef(null);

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

  // Auto-select the first real sample once hierarchy loads (or if selectedSample is no longer valid)
  useEffect(() => {
    const realSamples = availableSamples.filter((s) => s !== "__ALL__");
    if (realSamples.length === 0) return;
    if (selectedSample === "__ALL__" || !realSamples.includes(selectedSample)) {
      setSelectedSample(realSamples[0]);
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

  const handleSlideChange = (e) => {
    const nextSlide = e.target.value;
    setSelectedSlide(nextSlide);
    const nextSamples =
      nextSlide === "__ALL__"
        ? Array.from(new Set(Object.values(hierarchy).flat()))
        : hierarchy[nextSlide] || [];
    setSelectedSample(nextSamples[0] || "__ALL__");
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

  // 1. Pre-index cells belonging to selectedSample ONCE per sample change (~20k indices)
  const sampleIndices = useMemo(() => {
    if (!locData?.x || selectedSample === "__ALL__") return [];
    const indices = [];
    const target = String(selectedSample);
    for (let i = 0; i < locData.x.length; i++) {
      let cellSample =
        locData.sample && locData.sample[i] != null
          ? String(locData.sample[i])
          : "All";
      const cellSlide =
        locData.slide && locData.slide[i] != null
          ? String(locData.slide[i])
          : "All";
      if (cellSample === "All" && cellSlide !== "All") cellSample = cellSlide;
      if (cellSample === target) indices.push(i);
    }
    return indices;
  }, [locData, selectedSample]);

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

  // Active (unmuted + respecting Solo) channels with resolved min/max contrast
  const activeChannelSpecs = useMemo(() => {
    return channels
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
  }, [channels, channelStatsMap, soloChannelId, canvasTheme]);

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

  // 3. Fast per-sample RGB blending loop (iterates only ~20k sample cells!)
  const plotData = useMemo(() => {
    if (!locData?.x || sampleIndices.length === 0) return null;
    if (activeChannelSpecs.length === 0) return null;

    const xCoords = [];
    const yCoords = [];
    const colors = [];
    const hoverTexts = [];
    const isLight = canvasTheme === "light";
    const bgColorCss = isLight ? "rgb(226,232,240)" : "rgb(32,34,40)";
    const clusterArr = clusterCol && obsData ? obsData[clusterCol] : null;
    const filterActive = effectiveClusterVal !== "All" && Boolean(clusterArr);
    const useCoPosOnly = coPositiveOnly && activeChannelSpecs.length >= 2;
    const overlapCss = overlapLegendItem
      ? rgbToCss(overlapLegendItem.rgb)
      : "rgb(255,255,255)";

    for (let s = 0; s < sampleIndices.length; s++) {
      const i = sampleIndices[s];
      const inCluster = !filterActive || clusterArr[i] === effectiveClusterVal;

      let hoverStr = `<b>${locData.id ? locData.id[i] : i}</b>`;
      if (clusterArr) {
        hoverStr += `<br>${clusterCol}: ${clusterArr[i]}`;
      }

      if (!inCluster) {
        if (!showBackground) continue;
        xCoords.push(locData.x[i]);
        yCoords.push(locData.y[i]);
        colors.push(bgColorCss);
        hoverTexts.push(hoverStr);
        continue;
      }

      if (useCoPosOnly) {
        const s1 = activeChannelSpecs[0];
        const s2 = activeChannelSpecs[1];
        const v1 = s1.dense[i];
        const v2 = s2.dense[i];
        hoverStr += `<br>${s1.name}: ${v1.toFixed(2)}<br>${s2.name}: ${v2.toFixed(2)}`;
        const isDoublePos = v1 > s1.minCutoff && v2 > s2.minCutoff;
        if (!isDoublePos) {
          if (!showBackground) continue;
          xCoords.push(locData.x[i]);
          yCoords.push(locData.y[i]);
          colors.push(bgColorCss);
          hoverTexts.push(hoverStr);
          continue;
        }
        xCoords.push(locData.x[i]);
        yCoords.push(locData.y[i]);
        colors.push(overlapCss);
        hoverTexts.push(`${hoverStr}<br><b>Double+</b>`);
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
        hoverStr += `<br>${spec.name}: ${v.toFixed(2)}`;
      }

      if (!isExpressed) {
        if (!showBackground) continue;
        xCoords.push(locData.x[i]);
        yCoords.push(locData.y[i]);
        colors.push(bgColorCss);
        hoverTexts.push(hoverStr);
        continue;
      }

      xCoords.push(locData.x[i]);
      yCoords.push(locData.y[i]);
      colors.push(
        `rgb(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(
          0,
          Math.min(255, Math.round(g)),
        )},${Math.max(0, Math.min(255, Math.round(b)))})`,
      );
      hoverTexts.push(hoverStr);
    }

    if (xCoords.length === 0) return "EMPTY";

    return [
      {
        x: xCoords,
        y: yCoords,
        text: hoverTexts,
        mode: "markers",
        type: "scattergl",
        hoverinfo: "text",
        marker: { color: colors, size: pointSize, opacity: 0.92 },
      },
    ];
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
    pointSize,
  ]);

  // Export PNG with composited legend bar
  const handleExportPng = useCallback(async () => {
    const graphDiv = plotContainerRef.current?.querySelector(".js-plotly-plot");
    if (!graphDiv || activeChannelSpecs.length === 0) return;
    setExportingPng(true);
    try {
      const W = 1600;
      const H = 1050;
      const HEADER_H = 74;
      const dataUrlImg = await Plotly.toImage(graphDiv, {
        format: "png",
        width: W,
        height: H,
        scale: 1,
      });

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
      <div className="p-6 text-textMuted">
        Loading spatial coordinates and expression matrix...
      </div>
    );
  }

  const isLight = canvasTheme === "light";

  return (
    <div className="p-6 pb-20 flex flex-col gap-4 h-full bg-app overflow-y-auto">
      {/* Top Controls & Channels Panel */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded flex flex-col gap-4 z-20">
        <div className="flex flex-wrap gap-4 items-center border-b border-borderLight pb-3">
          <span className="font-bold text-xs text-textMain uppercase tracking-wide">
            Spatial Context:
          </span>

          <label className="text-xs font-semibold flex items-center gap-1.5 text-textMain">
            Slide:
            <select
              className="border border-borderMain rounded px-2.5 h-8 bg-panel font-normal outline-none focus:border-primary"
              value={selectedSlide}
              onChange={handleSlideChange}
            >
              <option value="__ALL__">All Slides</option>
              {availableSlides
                .filter((s) => s !== "__ALL__")
                .map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
            </select>
          </label>

          <label className="text-xs font-semibold flex items-center gap-1.5 text-textMain">
            Sample:
            <select
              className="border border-borderMain rounded px-2.5 h-8 bg-panel font-normal outline-none disabled:opacity-50 focus:border-primary"
              value={selectedSample}
              onChange={(e) => setSelectedSample(e.target.value)}
              disabled={availableSamples.length <= 1}
            >
              {selectedSample === "__ALL__" && (
                <option value="__ALL__">-- Select a Sample --</option>
              )}
              {availableSamples
                .filter((s) => s !== "__ALL__")
                .map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
            </select>
          </label>

          {/* Phase 2: Filter by Cluster / Cell Type */}
          {clusterCol && availableClusters.length > 1 && (
            <label className="text-xs font-semibold flex items-center gap-1.5 text-textMain">
              Cluster:
              <select
                className="border border-borderMain rounded px-2 h-8 bg-panel font-normal outline-none focus:border-primary max-w-[160px]"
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
          <div className="flex items-center gap-1 text-xs">
            <div className="inline-flex rounded border border-borderMain overflow-hidden">
              <button
                type="button"
                onClick={() => setCanvasTheme("dark")}
                className={`px-2.5 h-8 font-semibold transition-colors ${
                  canvasTheme === "dark"
                    ? "bg-slate-900 text-white"
                    : "bg-panel text-textMain hover:bg-app"
                }`}
              >
                Dark
              </button>
              <button
                type="button"
                onClick={() => setCanvasTheme("light")}
                className={`px-2.5 h-8 font-semibold transition-colors ${
                  canvasTheme === "light"
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMain hover:bg-app"
                }`}
              >
                Light
              </button>
            </div>
            <InfoTooltip {...MULTIPLEX_TOOLTIPS.canvas_theme} />
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 font-semibold text-textMuted">
              <span>Size: {pointSize}</span>
              <input
                type="range"
                min="1"
                max="12"
                step="0.5"
                value={pointSize}
                onChange={(e) => setPointSize(Number(e.target.value))}
                className="w-20 cursor-pointer accent-primary"
              />
            </label>

            <label className="flex items-center gap-1.5 font-semibold text-textMuted cursor-pointer hover:text-textMain">
              <input
                type="checkbox"
                checked={showBackground}
                onChange={(e) => setShowBackground(e.target.checked)}
                className="cursor-pointer accent-primary"
              />
              Background
            </label>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleAutoContrastAll}
                className="px-2.5 h-8 rounded border border-borderMain bg-app text-textMain hover:bg-hover font-semibold flex items-center"
              >
                Auto-Contrast All
              </button>
              <InfoTooltip {...MULTIPLEX_TOOLTIPS.auto_contrast} />
            </div>

            <button
              type="button"
              onClick={handleExportPng}
              disabled={exportingPng || activeChannelSpecs.length === 0}
              className="px-3 h-8 rounded bg-primary text-textInverse hover:bg-primary-dark font-semibold disabled:opacity-50"
            >
              {exportingPng ? "Exporting..." : "Export PNG"}
            </button>

            <div className="border-l border-borderMain h-6" />

            <InfoModal
              title={tabInfo.multiplex.title}
              content={tabInfo.multiplex.content}
            />
          </div>
        </div>

        {/* Channel Cards */}
        <div className="flex flex-wrap gap-3 items-stretch">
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
                className={`flex flex-col gap-2 flex-1 min-w-[250px] max-w-[320px] p-3 border rounded relative shadow-sm transition-opacity ${
                  isDimmed
                    ? "bg-app/50 border-borderLight opacity-60"
                    : "bg-app border-borderMain"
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
                      className={`px-1.5 py-0.5 rounded text-[11px] font-bold border transition-colors ${
                        ch.muted
                          ? "bg-slate-200 text-slate-500 border-slate-300"
                          : "bg-panel text-textMain border-borderMain hover:bg-hover"
                      }`}
                    >
                      {ch.muted ? "🚫" : "👁"}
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
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                        isSolo
                          ? "bg-amber-400 text-slate-950 border-amber-500"
                          : "bg-panel text-textMuted border-borderMain hover:text-textMain"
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
                        className="ml-1 text-textMuted hover:text-danger font-bold text-xs leading-none px-1"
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
                    className="border border-borderMain px-1.5 h-8 rounded outline-none text-[11px] font-bold uppercase tracking-wider bg-panel text-textMain"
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
                <div className="flex items-center justify-between text-[10px] text-textMuted">
                  <span>
                    {st
                      ? `p99: ${st.p99} · max: ${st.max} (${st.nExpressed.toLocaleString()} pos)`
                      : "Select a gene"}
                  </span>
                  {st && (
                    <button
                      type="button"
                      onClick={() => handleAutoContrast(ch.id)}
                      className="text-primary font-semibold hover:underline"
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
                    <span className="font-mono font-bold">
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
                    className="accent-primary"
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
                    <span className="font-mono font-bold">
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
                    className="accent-primary"
                  />
                </label>
              </div>
            );
          })}

          {channels.length < 5 && (
            <button
              type="button"
              onClick={addChannel}
              className="flex-1 min-w-[130px] max-w-[180px] border-2 border-dashed border-borderMain rounded flex flex-col items-center justify-center text-textMuted hover:text-primary hover:border-primary hover:bg-primary-light transition min-h-[130px]"
            >
              <span className="text-2xl font-bold leading-none mb-1">+</span>
              <span className="text-xs font-bold uppercase tracking-wide">
                Add Channel
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main WebGL Microscopy Canvas + Floating In-Plot Legend */}
      <div
        ref={plotContainerRef}
        className={`flex-1 min-h-[520px] border border-borderLight shadow-sm rounded overflow-hidden relative z-0 ${
          isLight ? "bg-white" : "bg-black"
        }`}
      >
        {/* Floating In-Plot Legend */}
        {activeChannelSpecs.length > 0 && selectedSample !== "__ALL__" && (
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

        {selectedSample === "__ALL__" ? (
          <div className="flex items-center justify-center h-full text-textMuted bg-app">
            <p className="p-6 text-center">
              <span className="text-2xl block mb-2">⚠️</span>
              Multiplex Overlay requires a specific sample to prevent coordinate
              overlap.
              <br />
              Please select a specific <b>Sample</b> from the dropdown above.
            </p>
          </div>
        ) : plotData && plotData !== "EMPTY" ? (
          <Plot
            data={plotData}
            layout={{
              autosize: true,
              margin: { l: 0, r: 0, t: 0, b: 0 },
              paper_bgcolor: isLight ? "#ffffff" : "#000000",
              plot_bgcolor: isLight ? "#ffffff" : "#000000",
              xaxis: { showgrid: false, zeroline: false, visible: false },
              yaxis: {
                showgrid: false,
                zeroline: false,
                visible: false,
                scaleanchor: "x",
                autorange: "reversed",
              },
              uirevision: `${selectedSample}-${canvasTheme}`,
            }}
            config={{ displayModeBar: true, responsive: true }}
            useResizeHandler={true}
            style={{ width: "100%", height: "100%" }}
          />
        ) : (
          <div className="h-full flex items-center justify-center text-textMuted p-6 text-sm">
            {plotData === "EMPTY"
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
  );
}
