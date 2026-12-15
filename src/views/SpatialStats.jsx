"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import {
  themeColors,
  largeColorPalette,
  DEFAULT_MORPH_METRIC,
} from "../config/config";
import VitessceSpatialStats from "../components/vitessce/VitessceSpatialStats";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import { tabInfo } from "../constants/infoHelper";
import { SPATIAL_STATS_TOOLTIPS } from "../constants/analysisTooltips";
import { buildMultiplexHref } from "../utils/deepLinks";
import { resolveCategoryColor } from "../utils/colorUtils";
import { useDataset } from "../providers/viewerContext";
import { useAuxJsonQuery, useAuxCsvQuery } from "../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

const CONTROL_PROBE_RE = /^(negprb|systemcontrol|blank|negative|falsecode)/i;

export default function SpatialStats({
  n,
  r,
  customColors = {},
  datasetConfig,
}) {
  const dynamicAnnotations = datasetConfig?.dynamic_annotations || [];
  const extraObsSets = useMemo(
    () => datasetConfig?.extra_obs_sets || [],
    [datasetConfig],
  );
  const { dataUrl } = useDataset();

  const [activeTab, setActiveTab] = useState("nhood");
  const [activeCategory, setActiveCategory] = useState(
    dynamicAnnotations[0]?.name || "Cell Clusters (Leiden)",
  );

  const hierarchy = useMemo(
    () => datasetConfig?.hierarchy || {},
    [datasetConfig],
  );
  const availableSlides = useMemo(() => {
    const keys = Object.keys(hierarchy);
    return keys.includes("All") ? keys : ["All", ...keys];
  }, [hierarchy]);

  const [selectedSlide, setSelectedSlide] = useState("All");
  const [selectedSample, setSelectedSample] = useState("All");

  const hasMuspanRoi = useMemo(() => {
    const obsCols = datasetConfig?.obs_columns || [];
    return (
      obsCols.includes("muspan_region") ||
      extraObsSets.some((s) => s.path === "obs/muspan_region")
    );
  }, [datasetConfig, extraObsSets]);

  const availableSamples = useMemo(() => {
    if (Object.keys(hierarchy).length === 0) return [];
    const list =
      selectedSlide === "All"
        ? Object.values(hierarchy).flat()
        : hierarchy[selectedSlide] || [];
    return Array.from(new Set(list)).filter((s) => s && s !== "All");
  }, [selectedSlide, hierarchy]);

  // Auto-select the first real sample on mount or when slide changes
  useEffect(() => {
    if (
      availableSamples.length > 0 &&
      (!selectedSample ||
        selectedSample === "All" ||
        !availableSamples.includes(selectedSample))
    ) {
      setSelectedSample(availableSamples[0]);
    }
  }, [availableSamples, selectedSample]);

  const handleSlideChange = (e) => {
    const nextSlide = e.target.value;
    setSelectedSlide(nextSlide);
    const rawList =
      nextSlide === "All"
        ? Object.values(hierarchy).flat()
        : hierarchy[nextSlide] || [];
    const nextSamples = Array.from(new Set(rawList)).filter(
      (s) => s && s !== "All",
    );
    setSelectedSample(nextSamples[0] || "");
  };

  const hasSample = Boolean(selectedSample && selectedSample !== "All");
  const sampleBase = hasSample
    ? `aux_data/spatial_stats/${selectedSample}`
    : "";

  const { data: nhoodData = null } = useAuxJsonQuery(
    dataUrl,
    hasSample ? `${sampleBase}/nhood_enrichment_${selectedSample}.json` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: centralityData = null } = useAuxJsonQuery(
    dataUrl,
    hasSample ? `${sampleBase}/centrality_scores_${selectedSample}.json` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: pcfData = null } = useAuxJsonQuery(
    dataUrl,
    hasSample ? `${sampleBase}/cross_pcf_all.json` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: moranCsv } = useAuxCsvQuery(
    dataUrl,
    hasSample ? `${sampleBase}/moranI_results_${selectedSample}.csv` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: morphCsv } = useAuxCsvQuery(
    dataUrl,
    hasSample ? `${sampleBase}/morphometrics.csv` : "",
    { enabled: hasSample, retry: false },
  );

  const moranData = useMemo(() => moranCsv || null, [moranCsv]);
  const morphData = useMemo(() => morphCsv || null, [morphCsv]);

  // Neighborhood controls
  const [zThreshold, setZThreshold] = useState(0);
  const [nhoodMode, setNhoodMode] = useState("ALL"); // "ALL" | "CLUSTERED" | "DISPERSED"

  // Cross-PCF multi-pair overlay (up to 4 pairs)
  const [pcfClusterA, setPcfClusterA] = useState("");
  const [pcfClusterB, setPcfClusterB] = useState("");
  const [pcfOverlayPairs, setPcfOverlayPairs] = useState([]);

  // Morphology metric
  const [activeMorphMetric, setActiveMorphMetric] =
    useState(DEFAULT_MORPH_METRIC);

  // Moran's I controls
  const [hideControlProbes, setHideControlProbes] = useState(true);
  const [moranPCol, setMoranPCol] = useState("pval_norm_fdr_bh");
  const [moranSearch, setMoranSearch] = useState("");

  // Live in-place sync state -> VitessceSpatialStats
  const [syncedClusters, setSyncedClusters] = useState(null);
  const [syncedGene, setSyncedGene] = useState(null);

  const syncClustersToMap = (clustersArr) => {
    const clean = Array.from(
      new Set(
        (clustersArr || [])
          .map((c) =>
            String(c || "")
              .replace(/^Cluster\s+/i, "")
              .replace(/^Cl\s+/i, "")
              .trim(),
          )
          .filter(Boolean),
      ),
    );
    if (clean.length === 0) return;
    setSyncedGene(null);
    setSyncedClusters(clean);
  };

  const syncGeneToMap = (geneName) => {
    const clean = String(geneName || "").trim();
    if (!clean) return;
    setSyncedClusters(null);
    setSyncedGene(clean);
  };

  const resetMapSync = () => {
    setSyncedClusters(null);
    setSyncedGene(null);
  };

  useEffect(() => {
    if (pcfData && Object.keys(pcfData.pairs || {}).length > 0) {
      const firstKey = Object.keys(pcfData.pairs)[0];
      const [a, b] = firstKey.split("|");
      setPcfClusterA(a);
      setPcfClusterB(b);
      setPcfOverlayPairs([firstKey]);
    }
  }, [pcfData]);

  // Ranked neighborhood pairs
  const nhoodComputed = useMemo(() => {
    if (!nhoodData?.clusters || !nhoodData?.zscores) return null;
    const { clusters, zscores } = nhoodData;
    const maskedZ = zscores.map((row) =>
      row.map((val) => {
        const v = Number(val);
        if (!Number.isFinite(v)) return null;
        if (Math.abs(v) < zThreshold) return null;
        if (nhoodMode === "CLUSTERED" && v <= 0) return null;
        if (nhoodMode === "DISPERSED" && v >= 0) return null;
        return v;
      }),
    );

    const pairs = [];
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i; j < clusters.length; j++) {
        const z = Number(zscores[i]?.[j]);
        if (!Number.isFinite(z)) continue;
        if (Math.abs(z) < zThreshold) continue;
        if (nhoodMode === "CLUSTERED" && z <= 0) continue;
        if (nhoodMode === "DISPERSED" && z >= 0) continue;
        pairs.push({ a: clusters[i], b: clusters[j], z });
      }
    }
    pairs.sort((x, y) => Math.abs(y.z) - Math.abs(x.z));
    return { clusters, maskedZ, topPairs: pairs.slice(0, 12) };
  }, [nhoodData, zThreshold, nhoodMode]);

  // Processed Moran's I rows
  const moranRows = useMemo(() => {
    if (!moranData?.length) return [];
    const firstRow = moranData[0];
    const geneKey = "" in firstRow ? "" : Object.keys(firstRow)[0];
    const availablePCols = [
      "pval_norm_fdr_bh",
      "pval_z_sim_fdr_bh",
      "pval_sim_fdr_bh",
      "pval_sim",
      "pval_norm",
    ].filter((c) => c in firstRow);
    const activePCol = availablePCols.includes(moranPCol)
      ? moranPCol
      : availablePCols[0] || "pval_sim";

    const q = moranSearch.trim().toLowerCase();
    const rows = [];
    for (const d of moranData) {
      const gene = String(d[geneKey] || "").trim();
      if (!gene) continue;
      if (hideControlProbes && CONTROL_PROBE_RE.test(gene)) continue;
      const I = parseFloat(d.I);
      if (!Number.isFinite(I)) continue;
      const rawP = parseFloat(d[activePCol]);
      const pval = Number.isFinite(rawP) ? Math.max(rawP, 1e-300) : 1;
      if (q && !gene.toLowerCase().includes(q)) continue;
      rows.push({
        gene,
        I,
        pval,
        negLog10P: Math.min(300, -Math.log10(pval)),
      });
    }
    rows.sort((a, b) => b.I - a.I);
    return rows;
  }, [moranData, hideControlProbes, moranPCol, moranSearch]);

  const exportMoranCsv = () => {
    if (!moranRows.length) return;
    let csv = `Gene,Moran_I,${moranPCol}\n`;
    for (const row of moranRows) {
      csv += `"${row.gene}",${row.I},${row.pval}\n`;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MoranI_${selectedSample}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderNeighborhoods = () => {
    if (!nhoodComputed) {
      return (
        <div className="p-6 text-textMuted text-sm">
          Loading or no Neighborhood Enrichment data found for {selectedSample}.
        </div>
      );
    }

    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-app border-b border-borderLight text-xs">
          <span className="font-bold text-textMain flex items-center">
            Neighborhood Z-Scores
            <InfoTooltip {...SPATIAL_STATS_TOOLTIPS.nhood} />
          </span>

          <label className="flex items-center gap-1.5 text-textMuted font-semibold">
            Min |Z|: <b className="text-textMain">{zThreshold.toFixed(1)}</b>
            <input
              type="range"
              min="0"
              max="5"
              step="0.5"
              value={zThreshold}
              onChange={(e) => setZThreshold(Number(e.target.value))}
              className="w-20 accent-primary cursor-pointer"
            />
          </label>

          <div className="inline-flex rounded border border-borderMain overflow-hidden text-[11px] font-bold">
            {[
              { id: "ALL", label: "All" },
              { id: "CLUSTERED", label: "Clustered (Z>0)" },
              { id: "DISPERSED", label: "Dispersed (Z<0)" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setNhoodMode(m.id)}
                className={`px-2 py-0.5 ${
                  nhoodMode === m.id
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMuted"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 p-2">
          <Plot
            data={[
              {
                z: nhoodComputed.maskedZ,
                x: nhoodComputed.clusters,
                y: nhoodComputed.clusters,
                type: "heatmap",
                colorscale: "RdBu",
                reversescale: true,
                zmid: 0,
                hoverongaps: false,
              },
            ]}
            layout={{
              autosize: true,
              xaxis: {
                title: { text: "Cell Type", standoff: 10 },
                tickangle: 45,
                automargin: true,
                color: themeColors.label,
              },
              yaxis: {
                title: { text: "Cell Type", standoff: 10 },
                autorange: "reversed",
                automargin: true,
                color: themeColors.label,
              },
              margin: { l: 80, b: 80, t: 15, r: 20 },
              paper_bgcolor: themeColors.paper,
              plot_bgcolor: themeColors.paper,
              font: { color: themeColors.label, size: 11 },
            }}
            useResizeHandler
            style={{ width: "100%", height: "100%" }}
            onClick={(ev) => {
              const pt = ev?.points?.[0];
              if (pt && pt.x !== undefined && pt.y !== undefined) {
                syncClustersToMap([pt.x, pt.y]);
              }
            }}
          />
        </div>

        {/* Top Colocalized / Dispersed Pairs */}
        <div className="h-32 border-t border-borderLight bg-app px-3 py-2 overflow-y-auto shrink-0">
          <div className="text-[11px] font-bold text-textMuted uppercase mb-1.5">
            Strongest Spatial Pairs (click any pair or heatmap cell to isolate
            on map)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {nhoodComputed.topPairs.map((p, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => syncClustersToMap([p.a, p.b])}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer transition hover:opacity-80 ${
                  p.z >= 0
                    ? "bg-danger-light text-danger-dark border-danger/30"
                    : "bg-primary-light text-primary-dark border-primary/30"
                }`}
              >
                {p.a} ↔ {p.b}:{" "}
                <b>{p.z > 0 ? `+${p.z.toFixed(1)}` : p.z.toFixed(1)}</b>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderDistances = () => {
    if (!pcfData) {
      return (
        <div className="p-6 text-textMuted text-sm">
          Loading or no Cross-PCF data found.
        </div>
      );
    }
    const clusters = Array.from(
      new Set(Object.keys(pcfData.pairs || {}).flatMap((k) => k.split("|"))),
    ).sort();

    const addPairToOverlay = () => {
      if (!pcfClusterA || !pcfClusterB) return;
      const k1 = `${pcfClusterA}|${pcfClusterB}`;
      const k2 = `${pcfClusterB}|${pcfClusterA}`;
      const resolved = pcfData.pairs[k1] ? k1 : pcfData.pairs[k2] ? k2 : null;
      syncClustersToMap([pcfClusterA, pcfClusterB]);
      if (!resolved || pcfOverlayPairs.includes(resolved)) return;
      setPcfOverlayPairs((prev) => [...prev.slice(-3), resolved]);
    };

    const pcfTraces = pcfOverlayPairs.map((pairKey, i) => {
      const yValues = pcfData.pairs[pairKey] || [];
      return {
        x: pcfData.r_distances,
        y: yValues,
        type: "scatter",
        mode: "lines",
        name: pairKey.replace("|", " ↔ "),
        line: {
          color: largeColorPalette[i % largeColorPalette.length],
          width: 2.5,
        },
      };
    });

    return (
      <div className="flex flex-col h-full">
        <div className="flex flex-wrap gap-2 px-4 py-2.5 bg-app border-b border-borderLight items-center text-xs">
          <span className="font-bold text-textMain flex items-center">
            Cross-PCF Overlay
            <InfoTooltip {...SPATIAL_STATS_TOOLTIPS.pcf} />
          </span>
          <select
            className="border border-borderMain bg-panel text-textMain px-2 h-8 rounded outline-none"
            value={pcfClusterA}
            onChange={(e) => setPcfClusterA(e.target.value)}
          >
            {clusters.map((c) => (
              <option key={c} value={c}>
                Cluster {c}
              </option>
            ))}
          </select>
          <span className="font-bold text-textMuted">↔</span>
          <select
            className="border border-borderMain bg-panel text-textMain px-2 h-8 rounded outline-none"
            value={pcfClusterB}
            onChange={(e) => setPcfClusterB(e.target.value)}
          >
            {clusters.map((c) => (
              <option key={c} value={c}>
                Cluster {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addPairToOverlay}
            className="px-2.5 h-8 rounded bg-primary text-textInverse font-bold hover:bg-primary-dark"
          >
            + Overlay Pair (max 4)
          </button>
          <div className="flex flex-wrap gap-1 ml-auto">
            {pcfOverlayPairs.map((pk) => (
              <span
                key={pk}
                onClick={() => syncClustersToMap(pk.split("|"))}
                title="Click to isolate this pair on the spatial map"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-light text-primary-dark font-semibold cursor-pointer hover:bg-primary hover:text-textInverse transition"
              >
                {pk.replace("|", "↔")}
                {pcfOverlayPairs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPcfOverlayPairs((prev) =>
                        prev.filter((x) => x !== pk),
                      );
                    }}
                    className="hover:text-danger"
                  >
                    ✕
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>

        <div className="flex-1 p-3 min-h-0">
          <Plot
            data={pcfTraces}
            layout={{
              autosize: true,
              xaxis: {
                title: { text: "Distance / Radius r (µm)", standoff: 12 },
                automargin: true,
                color: themeColors.label,
                gridcolor: themeColors.stroke,
              },
              yaxis: {
                title: { text: "Pair Correlation g(r)", standoff: 12 },
                rangemode: "tozero",
                automargin: true,
                color: themeColors.label,
                gridcolor: themeColors.stroke,
              },
              margin: { l: 65, b: 55, t: 20, r: 20 },
              shapes: [
                {
                  type: "line",
                  x0: 0,
                  x1: Math.max(...(pcfData.r_distances || [1])),
                  y0: 1,
                  y1: 1,
                  line: { color: themeColors.danger, dash: "dash", width: 2 },
                },
              ],
              annotations: [
                {
                  xref: "paper",
                  x: 0.98,
                  y: 1.05,
                  text: "CSR g(r)=1 (>1 attraction, <1 repulsion)",
                  showarrow: false,
                  xanchor: "right",
                  font: { size: 10, color: themeColors.danger },
                },
              ],
              legend: { orientation: "h", y: -0.22 },
              paper_bgcolor: themeColors.paper,
              plot_bgcolor: themeColors.paper,
              font: { color: themeColors.label, size: 11 },
            }}
            useResizeHandler
            style={{ width: "100%", height: "100%" }}
          />
        </div>
      </div>
    );
  };

  const renderMorphometrics = () => {
    if (!morphData || morphData.length === 0) {
      return (
        <div className="p-6 text-textMuted text-sm">
          Loading or no Morphometrics data found.
        </div>
      );
    }
    const metrics = Object.keys(morphData[0]).filter(
      (k) => k !== "Cell_ID" && k !== "Cluster",
    );
    const effectiveMetric = metrics.includes(activeMorphMetric)
      ? activeMorphMetric
      : metrics[0];

    const uniqueClusters = Array.from(new Set(morphData.map((d) => d.Cluster)))
      .filter(Boolean)
      .sort();
    const violinTraces = uniqueClusters.map((clusterName, i) => ({
      y: morphData
        .filter((d) => d.Cluster === clusterName)
        .map((d) => parseFloat(d[effectiveMetric]))
        .filter((v) => !isNaN(v)),
      type: "violin",
      name: `Cl ${clusterName}`,
      box: { visible: true },
      meanline: { visible: true },
      marker: {
        color: resolveCategoryColor(
          datasetConfig?.primary_annotation,
          clusterName,
          customColors,
          i,
        ),
      },
    }));

    return (
      <div className="flex flex-col h-full">
        <div className="flex gap-3 px-4 py-2.5 bg-app border-b border-borderLight items-center text-xs">
          <span className="font-bold text-textMain flex items-center">
            Shape Metric:
            <InfoTooltip {...SPATIAL_STATS_TOOLTIPS.morph} />
          </span>
          <select
            className="border border-borderMain bg-panel text-textMain px-2.5 h-8 rounded outline-none"
            value={effectiveMetric}
            onChange={(e) => setActiveMorphMetric(e.target.value)}
          >
            {metrics.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1 p-3 min-h-0">
          <Plot
            data={violinTraces}
            layout={{
              title: {
                text: `${effectiveMetric} by Cluster`,
                font: { size: 13 },
              },
              autosize: true,
              xaxis: { tickangle: 40, automargin: true },
              yaxis: {
                title: effectiveMetric,
                zeroline: false,
                automargin: true,
              },
              margin: { l: 60, b: 70, t: 35, r: 15 },
              showlegend: false,
              paper_bgcolor: themeColors.paper,
              plot_bgcolor: themeColors.paper,
              font: { color: themeColors.label, size: 11 },
            }}
            useResizeHandler
            style={{ width: "100%", height: "100%" }}
            onClick={(ev) => {
              const name = ev?.points?.[0]?.data?.name;
              if (name) syncClustersToMap([name]);
            }}
          />
        </div>
      </div>
    );
  };

  const renderAutocorrelation = () => {
    if (!centralityData && !moranData) {
      return (
        <div className="p-6 text-textMuted text-sm">
          Loading or no Autocorrelation/Centrality data found.
        </div>
      );
    }

    const centralityTraces = centralityData
      ? Object.keys(centralityData)
          .sort()
          .map((cluster, i) => ({
            x: ["Degree", "Closeness", "Avg Clustering"],
            y: [
              centralityData[cluster]["degree_centrality"],
              centralityData[cluster]["closeness_centrality"],
              centralityData[cluster]["average_clustering"] ?? 0,
            ],
            name: `Cl ${cluster}`,
            type: "bar",
            marker: {
              color: resolveCategoryColor(
                datasetConfig?.primary_annotation,
                cluster,
                customColors,
                i,
              ),
            },
          }))
      : [];

    const topMoranLabels = moranRows.slice(0, 10).map((r) => ({
      x: r.I,
      y: r.negLog10P,
      text: r.gene,
      showarrow: true,
      arrowhead: 0,
      ax: 14,
      ay: -14,
      font: { size: 9.5, color: themeColors.label },
      bgcolor: "rgba(255,255,255,0.75)",
    }));

    const moranTraces = moranRows.length
      ? [
          {
            x: moranRows.map((r) => r.I),
            y: moranRows.map((r) => r.negLog10P),
            customdata: moranRows.map((r) => r.gene),
            text: moranRows.map(
              (r) =>
                `<b>${r.gene}</b><br>Moran's I: ${r.I.toFixed(4)}<br>${moranPCol}: ${r.pval.toExponential(2)}<br><i>Click to paint on spatial map</i>`,
            ),
            hoverinfo: "text",
            mode: "markers",
            type: "scattergl",
            marker: {
              color: moranRows.map((r) => r.I),
              colorscale: "Viridis",
              showscale: true,
              colorbar: { title: "I", thickness: 10 },
              size: 7,
            },
          },
        ]
      : [];

    return (
      <div className="flex flex-col h-full gap-3 overflow-y-auto p-3">
        {centralityData && (
          <div className="h-52 border border-borderLight rounded bg-panel p-2 flex flex-col shrink-0">
            <div className="text-xs font-bold text-textMain flex items-center px-2">
              Network Centrality (Degree, Closeness &amp; Average Clustering)
              <InfoTooltip {...SPATIAL_STATS_TOOLTIPS.centrality} />
            </div>
            <div className="flex-1 min-h-0">
              <Plot
                data={centralityTraces}
                layout={{
                  barmode: "group",
                  autosize: true,
                  margin: { l: 45, b: 35, t: 10, r: 10 },
                  yaxis: { title: "Score", automargin: true },
                  paper_bgcolor: themeColors.paper,
                  plot_bgcolor: themeColors.paper,
                  font: { color: themeColors.label, size: 10 },
                }}
                useResizeHandler
                style={{ width: "100%", height: "100%" }}
                onClick={(ev) => {
                  const name = ev?.points?.[0]?.data?.name;
                  if (name) syncClustersToMap([name]);
                }}
              />
            </div>
          </div>
        )}

        {moranData && (
          <div className="flex-1 min-h-[380px] border border-borderLight rounded bg-panel flex flex-col overflow-hidden">
            <div className="bg-app border-b border-borderLight px-3 py-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-textMain flex items-center">
                Moran&apos;s I Spatial Genes ({moranRows.length})
                <InfoTooltip {...SPATIAL_STATS_TOOLTIPS.moran} />
              </span>
              <label className="flex items-center gap-1 text-textMuted cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideControlProbes}
                  onChange={(e) => setHideControlProbes(e.target.checked)}
                  className="accent-primary"
                />
                Hide Control Probes
              </label>
              <select
                aria-label="Moran p-value column"
                value={moranPCol}
                onChange={(e) => setMoranPCol(e.target.value)}
                className="border border-borderMain bg-panel px-1.5 h-7 rounded text-[11px]"
              >
                <option value="pval_norm_fdr_bh">FDR (norm BH)</option>
                <option value="pval_z_sim_fdr_bh">FDR (z-sim BH)</option>
                <option value="pval_sim">Raw pval_sim</option>
              </select>
              <input
                type="text"
                value={moranSearch}
                onChange={(e) => setMoranSearch(e.target.value)}
                placeholder="Search gene..."
                className="border border-borderMain bg-panel px-2 h-7 rounded text-[11px] w-28 outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={exportMoranCsv}
                className="ml-auto text-[11px] font-bold text-primary hover:underline"
              >
                Export CSV
              </button>
            </div>

            <div className="h-52 p-2 shrink-0">
              <Plot
                data={moranTraces}
                layout={{
                  autosize: true,
                  annotations: topMoranLabels,
                  xaxis: { title: "Moran's I Statistic", automargin: true },
                  yaxis: { title: `-log10(${moranPCol})`, automargin: true },
                  margin: { l: 55, b: 42, t: 10, r: 15 },
                  paper_bgcolor: themeColors.paper,
                  plot_bgcolor: themeColors.paper,
                  font: { color: themeColors.label, size: 10 },
                }}
                useResizeHandler
                style={{ width: "100%", height: "100%" }}
                onClick={(ev) => {
                  const gene = ev?.points?.[0]?.customdata;
                  if (gene) syncGeneToMap(gene);
                }}
              />
            </div>

            <div className="flex-1 overflow-auto border-t border-borderLight">
              <table className="w-full text-xs text-left">
                <thead className="bg-app sticky top-0 border-b border-borderMain">
                  <tr>
                    <th className="px-3 py-1.5">Gene</th>
                    <th className="px-3 py-1.5 text-right">Moran&apos;s I</th>
                    <th className="px-3 py-1.5 text-right">Adj. P</th>
                    <th className="px-3 py-1.5 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {moranRows.slice(0, 150).map((row) => (
                    <tr
                      key={row.gene}
                      onClick={() => syncGeneToMap(row.gene)}
                      className={`border-b border-borderLight cursor-pointer hover:bg-primary-light/50 ${
                        syncedGene === row.gene
                          ? "bg-primary-light/80 font-bold"
                          : ""
                      }`}
                    >
                      <td className="px-3 py-1 font-mono font-semibold text-textMain">
                        {row.gene}
                      </td>
                      <td className="px-3 py-1 text-right font-mono text-primary font-bold">
                        {row.I.toFixed(4)}
                      </td>
                      <td className="px-3 py-1 text-right font-mono text-textMuted">
                        {row.pval.toExponential(2)}
                      </td>
                      <td
                        className="px-3 py-1 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          href={buildMultiplexHref([row.gene])}
                          className="text-[11px] font-bold text-primary hover:underline"
                        >
                          Multiplex →
                        </Link>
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
  };

  return (
    <div className="p-6 flex flex-col gap-4 h-full bg-app">
      {/* Top Toolbar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-col xl:flex-row justify-between xl:items-center gap-4">
        <div className="flex flex-wrap gap-4 items-center">
          <h2 className="text-lg font-bold text-textMain border-r border-borderMain pr-4">
            Spatial Analytics
          </h2>
          <label className="text-xs font-bold uppercase tracking-wide flex items-center gap-2 text-textMuted">
            Slide:
            <select
              className="border border-borderMain rounded px-2.5 h-9 bg-panel text-textMain font-normal normal-case tracking-normal outline-none focus:border-primary"
              value={selectedSlide}
              onChange={handleSlideChange}
            >
              {availableSlides.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold uppercase tracking-wide flex items-center gap-2 text-textMuted">
            Sample:
            <select
              className="border border-borderMain rounded px-2.5 h-9 bg-panel text-textMain font-normal normal-case tracking-normal disabled:opacity-50 outline-none focus:border-primary"
              value={selectedSample}
              onChange={(e) => setSelectedSample(e.target.value)}
              disabled={availableSamples.length <= 1}
            >
              {availableSamples.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-3 xl:ml-auto flex-wrap">
          <div className="flex items-center gap-2 border-r border-borderMain pr-3">
            <span className="text-xs font-bold text-textMuted uppercase tracking-wide flex items-center">
              Spatial Map:
              <InfoTooltip
                title="Spatial Map Coloring"
                what="Changes the category used to color cells on the right-hand spatial map."
                lookFor="Left-hand spatial statistics (Neighborhoods, PCF, Morphology, Autocorrelation) are precomputed per sample by the pipeline and remain fixed to the primary clustering."
              />
            </span>
            <select
              className="border border-primary rounded px-2.5 h-9 text-xs bg-primary-light text-primary-dark font-semibold outline-none"
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value)}
            >
              {dynamicAnnotations.map((ann) => (
                <option key={ann.name} value={ann.name}>
                  {ann.name}
                </option>
              ))}
              {hasMuspanRoi &&
                !extraObsSets.some((s) => s.name === "MuSpAn ROI") && (
                  <option value="MuSpAn ROI">MuSpAn ROI</option>
                )}
              {extraObsSets.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center h-9 gap-1 bg-borderLight p-1 rounded">
            {[
              { id: "nhood", label: "Neighborhoods" },
              { id: "pcf", label: "Distances (PCF)" },
              { id: "morph", label: "Morphology" },
              { id: "centrality", label: "Autocorrelation" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 h-full flex items-center justify-center rounded text-xs font-bold transition ${
                  activeTab === tab.id
                    ? "bg-panel shadow text-primary"
                    : "text-textMuted hover:bg-borderMain hover:text-textMain"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <InfoModal
            title={tabInfo.stats.title}
            content={tabInfo.stats.content}
          />
        </div>
      </div>

      {!hasSample ? (
        <div className="flex items-center justify-center h-full text-textMuted bg-panel border border-borderLight shadow-sm rounded-lg flex-1">
          <p className="p-6 text-center text-sm">
            Please select a specific <b>Sample</b> above to view spatial
            statistics.
          </p>
        </div>
      ) : (
        <div className="flex-1 w-full flex flex-col lg:flex-row gap-4 overflow-hidden min-h-0">
          <div className="flex-1 min-w-0 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden relative">
            {activeTab === "nhood" && renderNeighborhoods()}
            {activeTab === "pcf" && renderDistances()}
            {activeTab === "morph" && renderMorphometrics()}
            {activeTab === "centrality" && renderAutocorrelation()}
          </div>
          <div className="flex-1 min-w-0 border border-borderLight rounded-lg relative bg-panel overflow-hidden flex flex-col">
            <div className="bg-app border-b border-borderLight px-3 py-1.5 flex items-center justify-between gap-2 shrink-0 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-textMain shrink-0">
                  Spatial Map
                </span>
                {syncedGene ? (
                  <span className="px-2 py-0.5 rounded bg-primary-light text-primary-dark font-bold truncate">
                    Synced Gene: {syncedGene}
                  </span>
                ) : syncedClusters ? (
                  <span className="px-2 py-0.5 rounded bg-primary-light text-primary-dark font-bold truncate">
                    Synced: Cluster{syncedClusters.length > 1 ? "s" : ""}{" "}
                    {syncedClusters.join(" & ")}
                  </span>
                ) : (
                  <span className="text-textMuted text-[11px] truncate">
                    Click any plot element on the left to sync
                  </span>
                )}
              </div>
              {(syncedGene || syncedClusters) && (
                <button
                  type="button"
                  onClick={resetMapSync}
                  className="px-2.5 py-0.5 rounded bg-panel border border-borderMain text-[11px] font-bold text-textMain hover:border-primary hover:text-primary shrink-0"
                >
                  Show All Clusters / Reset
                </button>
              )}
            </div>
            <div className="flex-1 min-h-0 relative">
              <VitessceSpatialStats
                n={n}
                r={r}
                selectedSlide={selectedSlide}
                selectedSample={selectedSample}
                activeCategory={activeCategory}
                customColors={customColors}
                datasetConfig={datasetConfig}
                syncedClusters={syncedClusters}
                syncedGene={syncedGene}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
