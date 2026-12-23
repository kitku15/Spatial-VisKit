"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import Plot from "../components/ui/PlotlyChart";
import {
  themeColors,
  largeColorPalette,
  DEFAULT_MORPH_METRIC,
} from "../config/config";
import VitessceSpatialStats from "../components/vitessce/VitessceSpatialStats";
import InfoTooltip from "../components/ui/InfoTooltip";
import DockedToolbar from "../components/ui/DockedToolbar";
import CardHeader from "../components/ui/CardHeader";
import PanelCard from "../components/ui/PanelCard";
import RangeSliderField from "../components/ui/RangeSliderField";
import SegmentedControl from "../components/ui/SegmentedControl";
import SearchInput from "../components/ui/SearchInput";
import PinToReportButton from "../components/ui/PinToReportButton";
import { captureSpatialContainer } from "../utils/reportCapture";
import SlideSampleFilterBar from "../components/ui/SlideSampleFilterBar";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import { SPATIAL_STATS_TOOLTIPS } from "../constants/analysisTooltips";
import { buildMultiplexHref } from "../utils/deepLinks";
import { resolveCategoryColor } from "../utils/colorUtils";
import { useDataset } from "../providers/viewerContext";
import { useAuxJsonQuery, useAuxCsvQuery } from "../hooks/useDatasetQueries";


const CONTROL_PROBE_RE = /^(negprb|systemcontrol|blank|negative|falsecode)/i;

export default function SpatialStats({
  n,
  r,
  customColors = {},
  datasetConfig,
}) {
  const dynamicAnnotations = useMemo(
    () => datasetConfig?.dynamic_annotations || [],
    [datasetConfig],
  );
  const extraObsSets = useMemo(
    () => datasetConfig?.extra_obs_sets || [],
    [datasetConfig],
  );
  const { dataUrl } = useDataset();

  const primaryAnnCol = datasetConfig?.primary_annotation || "";
  const primaryAnnOptionName = useMemo(() => {
    if (!primaryAnnCol) return "";
    const match = extraObsSets.find(
      (s) => s.path === `obs/${primaryAnnCol}` || s.name === primaryAnnCol,
    );
    return match ? match.name : primaryAnnCol;
  }, [primaryAnnCol, extraObsSets]);

  const [activeTab, setActiveTab] = useState("nhood");
  const mapWrapRef = useRef(null);
  const [activeCategory, setActiveCategory] = useState(
    primaryAnnOptionName ||
      dynamicAnnotations[0]?.name ||
      "Cell Clusters (Leiden)",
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

  const { data: nhoodData = null, isLoading: loadingNhood } = useAuxJsonQuery(
    dataUrl,
    hasSample ? `${sampleBase}/nhood_enrichment_${selectedSample}.json` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: centralityData = null, isLoading: loadingCentrality } = useAuxJsonQuery(
    dataUrl,
    hasSample ? `${sampleBase}/centrality_scores_${selectedSample}.json` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: pcfData = null, isLoading: loadingPcf } = useAuxJsonQuery(
    dataUrl,
    hasSample ? `${sampleBase}/cross_pcf_all.json` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: moranCsv, isLoading: loadingMoran } = useAuxCsvQuery(
    dataUrl,
    hasSample ? `${sampleBase}/moranI_results_${selectedSample}.csv` : "",
    { enabled: hasSample, retry: false },
  );
  const { data: morphCsv, isLoading: loadingMorph } = useAuxCsvQuery(
    dataUrl,
    hasSample ? `${sampleBase}/morphometrics.csv` : "",
    { enabled: hasSample, retry: false },
  );

  const moranData = useMemo(() => moranCsv || null, [moranCsv]);
  const morphData = useMemo(() => morphCsv || null, [morphCsv]);

  // Automatically align Tissue Map "Color By" with the exact clustering/annotation
  // used to compute Spatial Statistics so clicking heatmap/PCF/morph elements always matches.
  useEffect(() => {
    const statClusters =
      (Array.isArray(nhoodData?.clusters) && nhoodData.clusters.length > 0
        ? nhoodData.clusters
        : null) ||
      (centralityData && Object.keys(centralityData).length > 0
        ? Object.keys(centralityData)
        : null);
    if (!statClusters || statClusters.length === 0) return;

    const allNumeric = statClusters.every((c) => /^\d+$/.test(String(c).trim()));
    if (allNumeric && dynamicAnnotations[0]?.name) {
      setActiveCategory(dynamicAnnotations[0].name);
    } else if (!allNumeric && primaryAnnOptionName) {
      setActiveCategory(primaryAnnOptionName);
    }
  }, [nhoodData, centralityData, dynamicAnnotations, primaryAnnOptionName]);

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
        <CardHeader
          title="Neighborhood Z-Scores"
          tooltip={<InfoTooltip {...SPATIAL_STATS_TOOLTIPS.nhood} />}
          right={
            <>
              <RangeSliderField
                label="Min |Z|"
                value={zThreshold}
                onChange={setZThreshold}
                min={0}
                max={5}
                step={0.5}
                format={(v) => v.toFixed(1)}
                trackClassName="w-20"
              />
              <SegmentedControl
                size="sm"
                value={nhoodMode}
                onChange={setNhoodMode}
                ariaLabel="Neighborhood enrichment filter"
                options={[
                  { id: "ALL", label: "All" },
                  { id: "CLUSTERED", label: "Clustered (Z>0)" },
                  { id: "DISPERSED", label: "Dispersed (Z<0)" },
                ]}
              />
            </>
          }
        />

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
            className="px-2.5 h-8 rounded-md bg-ink text-white font-semibold hover:opacity-90 cursor-pointer"
          >
            + Overlay Pair (max 4)
          </button>
          <div className="flex flex-wrap gap-1 ml-auto">
            {pcfOverlayPairs.map((pk) => (
              <span
                key={pk}
                onClick={() => syncClustersToMap(pk.split("|"))}
                title="Click to isolate this pair on the spatial map"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-borderMain bg-panel text-textMain font-semibold cursor-pointer hover:border-borderDark hover:bg-app transition-colors"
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
              <SearchInput
                value={moranSearch}
                onChange={setMoranSearch}
                placeholder="Search gene…"
                size="sm"
                className="w-32"
              />
              <ToolbarActionButton
                size="sm"
                onClick={exportMoranCsv}
                className="ml-auto"
              >
                Export CSV
              </ToolbarActionButton>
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
                      className={`border-b border-borderLight cursor-pointer hover:bg-app ${
                        syncedGene === row.gene
                          ? "bg-app font-bold"
                          : ""
                      }`}
                    >
                      <td className="px-3 py-1 font-mono font-semibold text-textMain">
                        {row.gene}
                      </td>
                      <td className="px-3 py-1 text-right font-mono text-textMain font-bold tabular-nums">
                        {row.I.toFixed(4)}
                      </td>
                      <td className="px-3 py-1 text-right font-mono text-textMuted tabular-nums">
                        {row.pval.toExponential(2)}
                      </td>
                      <td
                        className="px-3 py-1 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          href={buildMultiplexHref([row.gene])}
                          className="text-[11px] font-semibold text-textMuted hover:text-textMain hover:underline"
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

  const isInitialLoading =
    hasSample &&
    (loadingNhood || loadingCentrality || loadingPcf || loadingMoran || loadingMorph) &&
    !nhoodData &&
    !centralityData &&
    !pcfData &&
    !moranData &&
    !morphData;

  if (isInitialLoading) {
    return (
      <TabLoadingScreen
        title="Loading Spatial Statistics"
        subtitle={`Fetching neighborhood enrichment, PCF, morphometrics, and Moran's I for ${selectedSample}…`}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Toolbar + Underline Section Sub-Tabs */}
      <DockedToolbar
        subtabs={
          <SegmentedControl
            value={activeTab}
            onChange={setActiveTab}
            variant="underline"
            role="tablist"
            ariaLabel="Spatial statistics tabs"
            options={[
              { id: "nhood", label: "Neighborhoods" },
              { id: "pcf", label: "Distances (PCF)" },
              { id: "morph", label: "Morphology" },
              { id: "centrality", label: "Autocorrelation" },
            ]}
          />
        }
      >
        <SlideSampleFilterBar
          slides={availableSlides}
          selectedSlide={selectedSlide}
          onSlideChange={(nextSlide) =>
            handleSlideChange({ target: { value: nextSlide } })
          }
          samples={availableSamples}
          selectedSample={selectedSample}
          onSampleChange={setSelectedSample}
          allowAllSamples={false}
          slideAriaLabel="Select spatial stats slide"
          sampleAriaLabel="Select spatial stats sample"
        />

        <div className="flex items-center gap-2 border-l border-borderMain pl-4 ml-auto">
          <span className="text-xs font-semibold text-textMuted flex items-center whitespace-nowrap">
            Tissue Map:
            <InfoTooltip
              title="Tissue Map Coloring"
              what="Changes the category used to color cells on the tissue map."
              lookFor="Spatial statistics are precomputed per sample on the primary clustering."
            />
          </span>
          <select
            className="border border-borderMain rounded-md px-2.5 h-8 text-xs bg-panel text-textMain font-semibold outline-none focus:border-borderDark cursor-pointer"
            value={activeCategory}
            onChange={(e) => setActiveCategory(e.target.value)}
          >
            {primaryAnnOptionName &&
              !extraObsSets.some((s) => s.name === primaryAnnOptionName) &&
              !dynamicAnnotations.some(
                (a) => a.name === primaryAnnOptionName,
              ) && (
                <option value={primaryAnnOptionName}>
                  {primaryAnnOptionName}
                </option>
              )}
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
      </DockedToolbar>

      <div className="flex-1 min-h-0 p-4 flex flex-col overflow-hidden">
      {!hasSample ? (
        <div className="flex items-center justify-center h-full text-textMuted bg-panel border border-borderLight shadow-sm rounded-lg flex-1">
          <p className="p-6 text-center text-sm">
            Please select a specific <b>Sample</b> above to view spatial
            statistics.
          </p>
        </div>
      ) : (
        <div className="flex-1 w-full flex flex-col lg:flex-row gap-4 overflow-hidden min-h-0">
          {/* Left: Tissue Map */}
          <PanelCard
            className="flex-1"
            title="Tissue Map"
            badge={
              syncedGene ? (
                <span className="px-2 py-0.5 rounded bg-panel border border-borderMain text-textMain text-[11px] font-semibold truncate">
                  Synced Gene: <span className="font-mono">{syncedGene}</span>
                </span>
              ) : syncedClusters ? (
                <span className="px-2 py-0.5 rounded bg-panel border border-borderMain text-textMain text-[11px] font-semibold truncate">
                  Synced: Cluster{syncedClusters.length > 1 ? "s" : ""}{" "}
                  {syncedClusters.join(" & ")}
                </span>
              ) : (
                <span className="text-textMuted text-[11px] truncate">
                  Click any plot element on the right to sync
                </span>
              )
            }
            headerRight={
              <>
                {(syncedGene || syncedClusters) && (
                  <ToolbarActionButton size="sm" onClick={resetMapSync}>
                    Show All / Reset
                  </ToolbarActionButton>
                )}
                <PinToReportButton
                  size="sm"
                  label="Pin"
                  onCapture={async () => {
                    const snap = await captureSpatialContainer(
                      mapWrapRef.current,
                    );
                    const tabLabels = {
                      nhood: "Neighborhood Enrichment",
                      pcf: "Cross-PCF Distances",
                      morph: "Morphometrics",
                      centrality: "Autocorrelation / Moran's I",
                    };
                    const clustersList = Array.isArray(nhoodData?.clusters)
                      ? nhoodData.clusters
                      : Object.keys(centralityData || {});
                    const legend = syncedGene
                      ? {
                          type: "colorbar",
                          title: `Moran's I Gene: ${syncedGene}`,
                          min: "Low",
                          max: "High",
                          colormap: "plasma",
                        }
                      : {
                          type: "categorical",
                          title: activeCategory || "Clusters",
                          items: clustersList.map((cl, idx) => ({
                            label: String(cl),
                            color: resolveCategoryColor(
                              primaryAnnCol || activeCategory,
                              String(cl),
                              customColors,
                              idx,
                            ),
                          })),
                        };
                    return {
                      sourceTab: "Spatial Statistics",
                      title: syncedGene
                        ? `Spatial Stats (${syncedGene}) — ${selectedSample}`
                        : syncedClusters
                          ? `Spatial Stats (${syncedClusters.join(" & ")}) — ${selectedSample}`
                          : `Spatial Stats (${tabLabels[activeTab] || activeTab}) — ${selectedSample}`,
                      imageDataUrl: snap.dataUrl,
                      width: snap.width,
                      height: snap.height,
                      parameters: {
                        Sample: selectedSample,
                        Slide: selectedSlide || "All",
                        Analysis: tabLabels[activeTab] || activeTab,
                        ColorBy: activeCategory,
                        ...(syncedGene ? { SyncedGene: syncedGene } : {}),
                        ...(syncedClusters
                          ? { SyncedClusters: syncedClusters.join(", ") }
                          : {}),
                      },
                      stats: [
                        { label: "Sample", value: selectedSample },
                        {
                          label: "Clusters",
                          value: String(clustersList.length || "-"),
                        },
                      ],
                      legend,
                    };
                  }}
                />
              </>
            }
          >
            <div className="flex-1 min-h-0 relative h-full" ref={mapWrapRef}>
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
          </PanelCard>

          {/* Right: Spatial Statistics Plots */}
          <PanelCard className="flex-1">
            {activeTab === "nhood" && renderNeighborhoods()}
            {activeTab === "pcf" && renderDistances()}
            {activeTab === "morph" && renderMorphometrics()}
            {activeTab === "centrality" && renderAutocorrelation()}
          </PanelCard>
        </div>
      )}
      </div>
    </div>
  );
}
