"use client";

import { useState, useMemo } from "react";
import QcPlot from "./QcPlot";
import QcInfoTooltip from "./QcInfoTooltip";
import { QC_TOOLTIPS } from "../../constants/qcTooltips";
import { largeColorPalette, themeColors } from "../../config/config";
import { useDataset } from "../../providers/viewerContext";
import {
  useOptionalAuxJsonQuery,
  useAuxCsvQuery,
} from "../../hooks/useDatasetQueries";

const CARD_TOOLTIP_MAP = {
  total_counts: QC_TOOLTIPS.pre_total_counts,
  n_genes: QC_TOOLTIPS.pre_n_genes,
  area: QC_TOOLTIPS.pre_area,
  nucleus_signal: QC_TOOLTIPS.pre_neg_probes,
};

// Compute bin-interpolated quantiles, MAD, and % outside threshold from 1D binned histogram
function estimateBinStats(hist, minThresh = null, maxThresh = null) {
  if (!hist?.counts?.length || !hist?.edges?.length) return null;
  const counts = hist.counts;
  const edges = hist.edges;
  const total = counts.reduce((s, c) => s + c, 0);
  if (total === 0) return null;

  const quantile = (q) => {
    const target = total * q;
    let cum = 0;
    for (let i = 0; i < counts.length; i++) {
      const next = cum + counts[i];
      if (next >= target) {
        const frac = counts[i] > 0 ? (target - cum) / counts[i] : 0;
        return edges[i] + frac * (edges[i + 1] - edges[i]);
      }
      cum = next;
    }
    return edges[edges.length - 1];
  };

  const q1 = quantile(0.25);
  const median = quantile(0.5);
  const q3 = quantile(0.75);
  const iqr = q3 - q1;

  // Estimate MAD from bin midpoints weighted by counts
  const devs = counts.map((c, i) => ({
    dev: Math.abs((edges[i] + edges[i + 1]) / 2 - median),
    c,
  }));
  devs.sort((a, b) => a.dev - b.dev);
  let cumDev = 0;
  let mad = 0;
  const half = total * 0.5;
  for (const d of devs) {
    cumDev += d.c;
    if (cumDev >= half) {
      mad = d.dev;
      break;
    }
  }
  const madScaled = mad * 1.4826;

  // Estimate % removed by minThresh / maxThresh (linear interpolation inside split bin)
  let removed = 0;
  for (let i = 0; i < counts.length; i++) {
    const lo = edges[i];
    const hi = edges[i + 1];
    const width = hi - lo || 1;
    let removedFrac = 0;
    if (minThresh !== null && minThresh !== undefined) {
      if (hi <= minThresh) removedFrac += 1;
      else if (lo < minThresh && hi > minThresh)
        removedFrac += (minThresh - lo) / width;
    }
    if (maxThresh !== null && maxThresh !== undefined) {
      if (lo >= maxThresh) removedFrac += 1;
      else if (lo < maxThresh && hi > maxThresh)
        removedFrac += (hi - maxThresh) / width;
    }
    removed += counts[i] * Math.min(1, removedFrac);
  }

  return {
    total,
    median,
    q1,
    q3,
    iqr,
    mad,
    mad3High: median + 3 * madScaled,
    mad5High: median + 5 * madScaled,
    pctRemoved: (100 * removed) / total,
  };
}

export default function PreFilterTab({
  histData,
  thresholds,
  selectedSlide,
  availableSlides,
}) {
  const { dataUrl } = useDataset();
  const [logY, setLogY] = useState(false);
  const [logX, setLogX] = useState(false);
  const [showMadMarkers, setShowMadMarkers] = useState(true);
  const [overlaySlides, setOverlaySlides] = useState(false);
  const [selectedMadSample, setSelectedMadSample] = useState("__default__");
  const [showMadTable, setShowMadTable] = useState(true);
  const [regionGrouping, setRegionGrouping] = useState("class");
  const [selectedRegionSlide, setSelectedRegionSlide] = useState("");

  const activeThresholds = thresholds?.[selectedSlide];

  const isMadMode = Boolean(
    activeThresholds?.threshold_method === "mad" &&
    activeThresholds?.by_sample &&
    typeof activeThresholds.by_sample === "object" &&
    Object.keys(activeThresholds.by_sample).length > 0,
  );

  const madSamples = useMemo(
    () => (isMadMode ? Object.keys(activeThresholds.by_sample).sort() : []),
    [isMadMode, activeThresholds],
  );

  const effectiveMadSample =
    isMadMode &&
    selectedMadSample !== "__default__" &&
    madSamples.includes(selectedMadSample)
      ? selectedMadSample
      : "__default__";

  // Switch pre-filter histograms to exact per-sample distributions when by_sample exists
  const sampleHistData = useMemo(() => {
    if (!isMadMode || effectiveMadSample === "__default__") return null;
    return (
      histData?.[selectedSlide]?.by_sample?.[effectiveMadSample] ??
      histData?.All?.by_sample?.[effectiveMadSample] ??
      null
    );
  }, [isMadMode, effectiveMadSample, histData, selectedSlide]);

  const activeHistData = sampleHistData || histData?.[selectedSlide];
  const isSampleLevelHist = Boolean(sampleHistData);

  // Optional PR #13 GeoJSON ROI region QC summary (silently null on older datasets)
  const { data: regionsMeta = null } = useOptionalAuxJsonQuery(
    dataUrl,
    "aux_data/qc/regions/regions_metadata.json",
  );

  const regionSlides = useMemo(
    () =>
      regionsMeta?.slides && typeof regionsMeta.slides === "object"
        ? Object.keys(regionsMeta.slides).sort()
        : [],
    [regionsMeta],
  );

  const activeRegionSlide = useMemo(() => {
    if (regionSlides.length === 0) return null;
    if (selectedSlide !== "All") {
      return regionsMeta?.slides?.[selectedSlide]?.length
        ? selectedSlide
        : null;
    }
    if (selectedRegionSlide && regionSlides.includes(selectedRegionSlide)) {
      return selectedRegionSlide;
    }
    return regionSlides[0];
  }, [regionSlides, selectedSlide, regionsMeta, selectedRegionSlide]);

  const regionAvailableFiles = useMemo(
    () =>
      activeRegionSlide ? regionsMeta?.slides?.[activeRegionSlide] || [] : [],
    [activeRegionSlide, regionsMeta],
  );

  const hasRegionClassCsv = regionAvailableFiles.includes(
    "region_qc_summary_by_class.csv",
  );
  const hasRegionBiopsyCsv = regionAvailableFiles.includes(
    "region_qc_summary_by_biopsy_class.csv",
  );

  const effectiveRegionGrouping = useMemo(() => {
    if (regionGrouping === "biopsy" && hasRegionBiopsyCsv) return "biopsy";
    if (regionGrouping === "class" && hasRegionClassCsv) return "class";
    if (hasRegionClassCsv) return "class";
    if (hasRegionBiopsyCsv) return "biopsy";
    return null;
  }, [regionGrouping, hasRegionClassCsv, hasRegionBiopsyCsv]);

  const regionCsvPath = useMemo(() => {
    if (!activeRegionSlide || !effectiveRegionGrouping) return "";
    const fname =
      effectiveRegionGrouping === "biopsy"
        ? "region_qc_summary_by_biopsy_class.csv"
        : "region_qc_summary_by_class.csv";
    return `aux_data/qc/regions/${activeRegionSlide}/${fname}`;
  }, [activeRegionSlide, effectiveRegionGrouping]);

  const { data: regionRows = null } = useAuxCsvQuery(dataUrl, regionCsvPath, {
    enabled: Boolean(regionCsvPath),
    retry: false,
  });

  const formatNum = (v, digits = 0) => {
    const num = Number(v);
    if (v === null || v === undefined || v === "" || !Number.isFinite(num))
      return "—";
    return digits === 0
      ? Math.round(num).toLocaleString()
      : num.toLocaleString(undefined, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        });
  };

  const activeSampleEntry =
    isMadMode && effectiveMadSample !== "__default__"
      ? activeThresholds.by_sample[effectiveMadSample]
      : null;

  const effectiveThresholds = useMemo(() => {
    if (!activeThresholds) return null;
    if (!activeSampleEntry?.thresholds) return activeThresholds;
    return {
      ...activeThresholds,
      ...activeSampleEntry.thresholds,
    };
  }, [activeThresholds, activeSampleEntry]);

  const activeFallbacks = useMemo(() => {
    const fb = activeSampleEntry?.fallbacks;
    if (!fb || typeof fb !== "object") return [];
    return Object.entries(fb);
  }, [activeSampleEntry]);

  const anySampleHasMaxCounts = useMemo(() => {
    if (activeThresholds?.max_counts != null) return true;
    if (!isMadMode) return false;
    return madSamples.some(
      (s) => activeThresholds.by_sample[s]?.thresholds?.max_counts != null,
    );
  }, [activeThresholds, isMadMode, madSamples]);

  const formatThresh = (v) => {
    if (v === null || v === undefined || !Number.isFinite(Number(v)))
      return "—";
    const num = Number(v);
    return Number.isInteger(num) ? String(num) : num.toFixed(1);
  };

  const slideList = useMemo(
    () => (availableSlides || []).filter((s) => s !== "All"),
    [availableSlides],
  );

  const cards = useMemo(
    () => [
      {
        key: "total_counts",
        title: "Total Transcripts per Cell",
        xLabel: "Transcript Counts",
        color: themeColors.primary,
        minThresh: effectiveThresholds?.min_counts,
        maxThresh: effectiveThresholds?.max_counts ?? null,
      },
      {
        key: "n_genes_by_counts",
        title: "Unique Genes per Cell",
        xLabel: "Unique Genes",
        color: themeColors.success,
        minThresh: effectiveThresholds?.min_genes,
        maxThresh: effectiveThresholds?.max_genes ?? null,
      },
      {
        key: "area",
        title: `Cell Area (${effectiveThresholds?.area_col || "Area"})`,
        xLabel: effectiveThresholds?.area_col || "Area",
        color: themeColors.warning,
        minThresh: effectiveThresholds?.min_area,
        maxThresh: effectiveThresholds?.max_area,
      },
      {
        key: "nucleus_signal",
        title: effectiveThresholds?.has_dapi
          ? "Mean DAPI Signal"
          : "Nucleus Ratio",
        xLabel: effectiveThresholds?.nucleus_col || "Signal",
        color: themeColors.info,
        minThresh: effectiveThresholds?.min_dapi,
        maxThresh: null,
      },
    ],
    [effectiveThresholds],
  );

  const renderCard = (card) => {
    const d = activeHistData?.[card.key];
    const stats = estimateBinStats(d, card.minThresh, card.maxThresh);

    if (!d) {
      return (
        <div
          key={card.key}
          className="bg-panel p-4 border border-borderLight shadow-sm rounded h-[410px] flex flex-col"
        >
          <h3 className="font-bold text-textMain text-center mb-2">
            {card.title}
          </h3>
          <div className="flex-1 flex items-center justify-center text-textMuted text-sm">
            No pre-filter histogram available for this metric.
          </div>
        </div>
      );
    }

    const traces = [];
    if (overlaySlides && slideList.length > 1) {
      slideList.forEach((s, idx) => {
        const sd = histData?.[s]?.[card.key];
        if (!sd?.counts?.length) return;
        const sum = sd.counts.reduce((acc, v) => acc + v, 0) || 1;
        const xMids = sd.edges
          .slice(0, -1)
          .map((e, i) => (e + sd.edges[i + 1]) / 2);
        traces.push({
          x: xMids,
          y: sd.counts.map((c) => (100 * c) / sum),
          type: "scatter",
          mode: "lines",
          name: s,
          line: {
            color: largeColorPalette[idx % largeColorPalette.length],
            width: 2,
          },
          fill: "tozeroy",
          opacity: 0.45,
        });
      });
    } else {
      const xMids = d.edges
        .slice(0, -1)
        .map((e, i) => (e + d.edges[i + 1]) / 2);
      traces.push({
        x: xMids,
        y: d.counts,
        type: "bar",
        name: isSampleLevelHist ? effectiveMadSample : selectedSlide,
        marker: { color: card.color },
      });
    }

    const shapes = [];
    const pushLine = (val, color, dash = "dash", width = 2) => {
      if (val === null || val === undefined || !Number.isFinite(val)) return;
      if (logX && val <= 0) return;
      shapes.push({
        type: "line",
        x0: val,
        x1: val,
        y0: 0,
        y1: 1,
        yref: "paper",
        line: { color, width, dash },
      });
    };

    pushLine(card.minThresh, themeColors.danger, "dash", 2);
    pushLine(card.maxThresh, themeColors.danger, "dash", 2);

    if (showMadMarkers && stats) {
      pushLine(stats.median, themeColors.label, "solid", 1.5);
      pushLine(stats.mad3High, themeColors.selpanel, "dot", 1.5);
      pushLine(stats.mad5High, themeColors.neutral, "dot", 1.2);
    }

    return (
      <div
        key={card.key}
        className="bg-panel p-4 border border-borderLight shadow-sm rounded h-[420px] flex flex-col"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className="font-bold text-textMain text-sm flex items-center">
            <span>{card.title}</span>
            {CARD_TOOLTIP_MAP[card.key] && (
              <QcInfoTooltip {...CARD_TOOLTIP_MAP[card.key]} />
            )}
          </h3>
          {stats && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-app border border-borderLight text-textMain font-medium">
                Med: <b>{stats.median.toFixed(0)}</b>
              </span>
              <span className="px-2 py-0.5 rounded bg-app border border-borderLight text-textMuted">
                IQR: {stats.q1.toFixed(0)}–{stats.q3.toFixed(0)}
              </span>
              {(card.minThresh != null || card.maxThresh != null) && (
                <span className="px-2 py-0.5 rounded bg-danger-light text-danger-dark font-semibold inline-flex items-center">
                  ~{stats.pctRemoved.toFixed(1)}% cut
                  <QcInfoTooltip {...QC_TOOLTIPS.pre_pct_cut} />
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0">
          <QcPlot
            data={traces}
            layout={{
              autosize: true,
              bargap: 0.02,
              margin: { l: 55, r: 16, t: 8, b: 42 },
              showlegend: overlaySlides && slideList.length > 1,
              legend: {
                orientation: "h",
                y: 1.12,
                x: 0.5,
                xanchor: "center",
                font: { size: 10 },
              },
              xaxis: {
                title: { text: card.xLabel, standoff: 8 },
                type: logX ? "log" : "linear",
              },
              yaxis: {
                title: {
                  text:
                    overlaySlides && slideList.length > 1
                      ? "% of Slide Cells"
                      : "Cells",
                  standoff: 8,
                },
                type: logY ? "log" : "linear",
              },
              shapes,
              paper_bgcolor: themeColors.paper,
              plot_bgcolor: themeColors.paper,
              font: { color: themeColors.label, size: 11 },
            }}
            config={{ displayModeBar: false, responsive: true }}
            useResizeHandler={true}
            style={{ width: "100%", height: "100%" }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="bg-panel px-4 py-3 border border-borderLight rounded shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-textMuted">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed border-danger" />
            Pipeline cutoff
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-textMain" />
            Bin-est. Median
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dotted border-textMuted" />
            +3× / +5× MAD
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 cursor-pointer text-textMain font-medium">
            <input
              type="checkbox"
              checked={logX}
              onChange={(e) => setLogX(e.target.checked)}
              className="accent-primary"
            />
            Log X
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer text-textMain font-medium">
            <input
              type="checkbox"
              checked={logY}
              onChange={(e) => setLogY(e.target.checked)}
              className="accent-primary"
            />
            Log Y
            <QcInfoTooltip {...QC_TOOLTIPS.pre_log_scale} />
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer text-textMain font-medium">
            <input
              type="checkbox"
              checked={showMadMarkers}
              onChange={(e) => setShowMadMarkers(e.target.checked)}
              className="accent-primary"
            />
            Median &amp; MAD lines
            <QcInfoTooltip {...QC_TOOLTIPS.pre_mad_lines} />
          </label>
          {slideList.length > 1 && (
            <label className="flex items-center gap-1.5 cursor-pointer text-primary font-semibold">
              <input
                type="checkbox"
                checked={overlaySlides}
                onChange={(e) => setOverlaySlides(e.target.checked)}
                className="accent-primary"
              />
              Multi-Slide Overlay
              <QcInfoTooltip {...QC_TOOLTIPS.pre_multi_slide} />
            </label>
          )}
        </div>
      </div>

      {/* PR #13 Per-Sample MAD Thresholds Inspector (only shown when threshold_method === "mad" && by_sample exists) */}
      {isMadMode && (
        <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold">
                Per-Sample MAD QC ({activeThresholds.mad_multiplier ?? 3}× raw
                MAD)
              </span>
              <span className="text-textMuted">
                Min cells/sample:{" "}
                <b>{activeThresholds.min_sample_cells_for_mad ?? 10}</b>
                {activeThresholds.sample_key && (
                  <>
                    {" "}
                    · Grouping: <code>{activeThresholds.sample_key}</code>
                  </>
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {effectiveMadSample !== "__default__" && (
                <span
                  className={`px-2 py-0.5 rounded font-medium ${
                    isSampleLevelHist
                      ? "bg-success/15 text-success-dark"
                      : "bg-warning/15 text-warning-dark"
                  }`}
                >
                  {isSampleLevelHist
                    ? "Sample-level histogram"
                    : "Slide-level fallback"}
                </span>
              )}

              <label className="flex items-center gap-1.5 font-medium text-textMain">
                <span className="text-textMuted">Cutoff overlay:</span>
                <select
                  value={effectiveMadSample}
                  onChange={(e) => setSelectedMadSample(e.target.value)}
                  className="border border-borderMain rounded px-2 py-1 bg-panel text-textMain text-xs outline-none focus:border-primary"
                >
                  <option value="__default__">Configured Hard Defaults</option>
                  {madSamples.map((s) => {
                    const hasFb =
                      activeThresholds.by_sample[s]?.fallbacks &&
                      Object.keys(activeThresholds.by_sample[s].fallbacks)
                        .length > 0;
                    return (
                      <option key={s} value={s}>
                        {s}
                        {hasFb ? " (fallback)" : ""}
                      </option>
                    );
                  })}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setShowMadTable((prev) => !prev)}
                className="px-2.5 py-1 rounded border border-borderMain text-textMain hover:bg-app transition font-medium"
              >
                {showMadTable ? "Hide" : "Show"} Sample Table (
                {madSamples.length})
              </button>
            </div>
          </div>

          {activeFallbacks.length > 0 && (
            <div className="px-3 py-2 rounded border border-warning/40 bg-warning/10 text-textMain flex flex-col gap-1">
              <div className="font-semibold text-warning-dark">
                Fallback notice for {effectiveMadSample}:
              </div>
              <ul className="list-disc list-inside text-textMuted">
                {activeFallbacks.map(([metric, reason]) => (
                  <li key={metric}>
                    <code className="text-textMain font-semibold">
                      {metric}
                    </code>
                    : {String(reason)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {showMadTable && (
            <div className="overflow-x-auto max-h-52 border border-borderLight rounded">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-app text-textMuted sticky top-0 border-b border-borderLight">
                  <tr>
                    <th className="py-1.5 px-2.5 font-semibold">Sample</th>
                    <th className="py-1.5 px-2 font-semibold text-right">
                      Min Counts
                    </th>
                    {anySampleHasMaxCounts && (
                      <th className="py-1.5 px-2 font-semibold text-right">
                        Max Counts
                      </th>
                    )}
                    <th className="py-1.5 px-2 font-semibold text-right">
                      Min Genes
                    </th>
                    <th className="py-1.5 px-2 font-semibold text-right">
                      Min Area
                    </th>
                    <th className="py-1.5 px-2 font-semibold text-right">
                      Max Area
                    </th>
                    {activeThresholds?.has_dapi && (
                      <th className="py-1.5 px-2 font-semibold text-right">
                        Min DAPI
                      </th>
                    )}
                    <th className="py-1.5 px-2.5 font-semibold">Fallbacks</th>
                  </tr>
                </thead>
                <tbody>
                  {madSamples.map((s) => {
                    const entry = activeThresholds.by_sample[s] || {};
                    const t = entry.thresholds || {};
                    const fbs = entry.fallbacks
                      ? Object.entries(entry.fallbacks)
                      : [];
                    const isSelected = effectiveMadSample === s;
                    return (
                      <tr
                        key={s}
                        onClick={() =>
                          setSelectedMadSample(isSelected ? "__default__" : s)
                        }
                        className={`border-b border-borderLight cursor-pointer transition ${
                          isSelected
                            ? "bg-primary/10 font-semibold"
                            : "hover:bg-app/70"
                        }`}
                      >
                        <td className="py-1.5 px-2.5 text-textMain">{s}</td>
                        <td className="py-1.5 px-2 text-right font-mono">
                          {formatThresh(t.min_counts)}
                        </td>
                        {anySampleHasMaxCounts && (
                          <td className="py-1.5 px-2 text-right font-mono">
                            {formatThresh(t.max_counts)}
                          </td>
                        )}
                        <td className="py-1.5 px-2 text-right font-mono">
                          {formatThresh(t.min_genes)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono">
                          {formatThresh(t.min_area)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono">
                          {formatThresh(t.max_area)}
                        </td>
                        {activeThresholds?.has_dapi && (
                          <td className="py-1.5 px-2 text-right font-mono">
                            {formatThresh(t.min_dapi)}
                          </td>
                        )}
                        <td className="py-1.5 px-2.5 text-textMuted">
                          {fbs.length > 0 ? (
                            <span
                              className="px-1.5 py-0.5 rounded bg-warning/15 text-warning-dark font-medium"
                              title={fbs
                                .map(([k, v]) => `${k}: ${v}`)
                                .join("; ")}
                            >
                              {fbs.map(([k]) => k).join(", ")}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {cards.map(renderCard)}
      </div>

      {/* Optional PR #13 GeoJSON Region / Biopsy QC Summary Card */}
      {activeRegionSlide && regionRows?.length > 0 && (
        <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col gap-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <h3 className="font-bold text-textMain text-sm">
                GeoJSON Region / Biopsy QC Summary
              </h3>
              <QcInfoTooltip
                title="GeoJSON Region QC Summary"
                description="Pre-filter vs. post-filter quality metrics aggregated per annotated tissue region (ROI class and optional biopsy ID) exported by pipeline Module 1."
                good="Consistent pass rates (% Pass QC), median transcripts, and cell density across target regions; low control probe %."
                bad="Large drops in % Pass QC or elevated control % in a specific biopsy or ROI class."
              />
              <span className="ml-1 px-2 py-0.5 rounded bg-app border border-borderLight text-textMuted text-[11px]">
                {activeRegionSlide}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {selectedSlide === "All" && regionSlides.length > 1 && (
                <label className="flex items-center gap-1.5 text-textMuted font-medium">
                  Slide:
                  <select
                    value={activeRegionSlide}
                    onChange={(e) => setSelectedRegionSlide(e.target.value)}
                    className="border border-borderMain rounded px-2 py-1 bg-panel text-textMain text-xs outline-none focus:border-primary"
                  >
                    {regionSlides.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {hasRegionClassCsv && hasRegionBiopsyCsv && (
                <div className="flex items-center bg-app border border-borderLight rounded p-0.5">
                  <button
                    type="button"
                    onClick={() => setRegionGrouping("class")}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition ${
                      effectiveRegionGrouping === "class"
                        ? "bg-panel text-primary shadow-sm"
                        : "text-textMuted hover:text-textMain"
                    }`}
                  >
                    By Class
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegionGrouping("biopsy")}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition ${
                      effectiveRegionGrouping === "biopsy"
                        ? "bg-panel text-primary shadow-sm"
                        : "text-textMuted hover:text-textMain"
                    }`}
                  >
                    By Biopsy × Class
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-64 border border-borderLight rounded">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="bg-app text-textMuted sticky top-0 border-b border-borderLight">
                <tr>
                  <th className="py-1.5 px-2.5 font-semibold">ROI Class</th>
                  {effectiveRegionGrouping === "biopsy" && (
                    <th className="py-1.5 px-2 font-semibold">Biopsy ID</th>
                  )}
                  <th className="py-1.5 px-2 font-semibold text-right">
                    Cells
                  </th>
                  <th className="py-1.5 px-2 font-semibold text-right">
                    Pass QC
                  </th>
                  <th className="py-1.5 px-2 font-semibold text-right">
                    <span className="inline-flex items-center justify-end gap-0.5">
                      % Pass QC
                      <QcInfoTooltip
                        title="Region QC Pass Rate"
                        description="Percentage of cells inside this ROI that passed Module 1 QC filtering (n_pass_qc / n_cells)."
                      />
                    </span>
                  </th>
                  <th className="py-1.5 px-2 font-semibold text-right">
                    Med. Transcripts
                  </th>
                  <th className="py-1.5 px-2 font-semibold text-right">
                    Control %
                  </th>
                  <th className="py-1.5 px-2.5 font-semibold text-right">
                    <span className="inline-flex items-center justify-end gap-0.5">
                      Cells / mm²
                      <QcInfoTooltip
                        title="Regional Cell Density"
                        description="Number of cells divided by the annotated GeoJSON polygon area in mm²."
                      />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {regionRows.map((row, idx) => (
                  <tr
                    key={`${row.roi_class || "roi"}-${row.roi_biopsy_id || idx}-${idx}`}
                    className="border-b border-borderLight hover:bg-app/60"
                  >
                    <td className="py-1.5 px-2.5 font-medium text-textMain">
                      {row.roi_class || "—"}
                    </td>
                    {effectiveRegionGrouping === "biopsy" && (
                      <td className="py-1.5 px-2 text-textMuted">
                        {row.roi_biopsy_id || "—"}
                      </td>
                    )}
                    <td className="py-1.5 px-2 text-right font-mono">
                      {formatNum(row.n_cells, 0)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono">
                      {formatNum(row.n_pass_qc, 0)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-textMain">
                      {row.pct_pass_qc != null && row.pct_pass_qc !== ""
                        ? `${formatNum(row.pct_pass_qc, 1)}%`
                        : "—"}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono">
                      {formatNum(row.median_total_counts, 0)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono">
                      {row.control_pct != null && row.control_pct !== ""
                        ? `${formatNum(row.control_pct, 2)}%`
                        : "—"}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono">
                      {formatNum(row.cells_per_mm2, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
