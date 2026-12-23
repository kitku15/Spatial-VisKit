"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Plot from "../components/ui/PlotlyChart";
import VitessceSignature from "../components/vitessce/VitessceSignature";
import InfoTooltip from "../components/ui/InfoTooltip";
import CardHeader from "../components/ui/CardHeader";
import DockedToolbar from "../components/ui/DockedToolbar";
import PanelCard from "../components/ui/PanelCard";
import SegmentedControl from "../components/ui/SegmentedControl";
import SlideSampleFilterBar from "../components/ui/SlideSampleFilterBar";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import { themeColors } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import { SIGNATURE_TOOLTIPS } from "../constants/analysisTooltips";
import { buildMultiplexHref } from "../utils/deepLinks";
import { useDataset } from "../providers/viewerContext";
import {
  useAuxJsonQuery,
  useGenesQuery,
  useObsNumericColumnQuery,
} from "../hooks/useDatasetQueries";


export default function SignatureExplorer({
  n,
  r,
  embedding,
  customColors = {},
  datasetConfig,
}) {
  const { dataUrl, configB64 } = useDataset();

  const [viewMode, setViewMode] = useState("UMAP");
  const [selectedSlide, setSelectedSlide] = useState("All");
  const [selectedSample, setSelectedSample] = useState("All");

  const [activeSignature, setActiveSignature] = useState("");
  const [overlayFeature, setOverlayFeature] = useState({
    type: "signature",
    value: "",
  });
  const [chartTab, setChartTab] = useState("bar"); // "bar" | "heatmap" | "violin"
  const [violinGroupCol, setViolinGroupCol] = useState("");
  const [copiedGenes, setCopiedGenes] = useState(false);

  const { data: sigMeta, isLoading: loadingSigMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/signature_metadata.json",
  );
  const { data: genesData } = useGenesQuery(dataUrl);

  const availableSignatures = useMemo(() => sigMeta?.x || [], [sigMeta]);
  const signatureGenes = useMemo(
    () =>
      sigMeta?.genes && activeSignature
        ? sigMeta.genes[activeSignature] || []
        : [],
    [sigMeta, activeSignature],
  );

  const measuredGeneSet = useMemo(() => {
    const s = new Set();
    (genesData || []).forEach((g) => s.add(g.original.toLowerCase()));
    return s;
  }, [genesData]);

  const obsColumns = useMemo(() => {
    const set = new Set();
    const allObs = datasetConfig?.obs_columns || [];
    if (datasetConfig?.primary_annotation) {
      set.add(datasetConfig.primary_annotation);
    }
    for (const s of datasetConfig?.extra_obs_sets || []) {
      const col = (s?.path || "").replace(/^obs\//, "");
      if (col) set.add(col);
    }
    const prefixes = (datasetConfig?.dynamic_annotations || [])
      .map((a) => a?.prefix)
      .filter(Boolean);
    for (const c of allObs) {
      if (prefixes.some((p) => c.startsWith(`${p}_`) || c === p)) {
        set.add(c);
      }
    }
    if (datasetConfig?.slide_col) set.add(datasetConfig.slide_col);
    if (datasetConfig?.sample_col) set.add(datasetConfig.sample_col);
    return Array.from(set).sort();
  }, [datasetConfig]);

  useEffect(() => {
    if (availableSignatures.length > 0 && !activeSignature) {
      const first = availableSignatures[0];
      setActiveSignature(first);
      setOverlayFeature({ type: "signature", value: `Sig_${first}` });
      setChartTab(availableSignatures.length <= 4 ? "bar" : "heatmap");
    }
  }, [availableSignatures, activeSignature]);

  useEffect(() => {
    if (!violinGroupCol && obsColumns.length > 0) {
      const preferred =
        datasetConfig?.primary_annotation ||
        obsColumns.find((c) => c.toLowerCase().includes("leiden")) ||
        obsColumns[0];
      setViolinGroupCol(
        obsColumns.includes(preferred) ? preferred : obsColumns[0],
      );
    }
  }, [obsColumns, violinGroupCol, datasetConfig]);

  const hierarchy = useMemo(
    () => datasetConfig?.hierarchy || {},
    [datasetConfig],
  );
  const availableSlides = useMemo(() => {
    const keys = Object.keys(hierarchy);
    return keys.includes("All") ? keys : ["All", ...keys];
  }, [hierarchy]);

  const availableSamples = useMemo(() => {
    if (Object.keys(hierarchy).length === 0) return ["All"];
    if (selectedSlide === "All") {
      return ["All", ...Array.from(new Set(Object.values(hierarchy).flat()))];
    }
    return ["All", ...(hierarchy[selectedSlide] || [])];
  }, [selectedSlide, hierarchy]);

  const handleSlideChange = (e) => {
    setSelectedSlide(e.target.value);
    setSelectedSample("All");
  };

  const handleSignatureChange = (sigName) => {
    setActiveSignature(sigName);
    setOverlayFeature({ type: "signature", value: `Sig_${sigName}` });
  };

  const isSpatialFiltered = selectedSlide !== "All" || selectedSample !== "All";
  const filterScopeLabel =
    selectedSample !== "All"
      ? `Sample: ${selectedSample}`
      : selectedSlide !== "All"
        ? `Slide: ${selectedSlide}`
        : "All Slides";

  // Fetch single-cell Sig_* values when Violin tab is active OR when Cluster Bar is filtered
  const { data: sigViolinData, isLoading: loadingViolin } =
    useObsNumericColumnQuery(
      dataUrl,
      activeSignature ? `Sig_${activeSignature}` : "",
      violinGroupCol,
      selectedSlide,
      selectedSample,
      configB64,
      {
        enabled:
          Boolean(activeSignature) &&
          (chartTab === "violin" || (chartTab === "bar" && isSpatialFiltered)),
        retry: false,
      },
    );

  const isBarLiveFiltered = Boolean(isSpatialFiltered && sigViolinData?.groups);

  // Cluster Bar chart for the active signature (uses live filtered means when Slide/Sample is filtered)
  const clusterBarData = useMemo(() => {
    if (isBarLiveFiltered) {
      const pairs = Object.entries(sigViolinData.groups)
        .map(([ct, grp]) => {
          const vals = grp?.values || [];
          const mean = vals.length
            ? vals.reduce((acc, v) => acc + v, 0) / vals.length
            : 0;
          return { ct, val: mean };
        })
        .sort((a, b) => b.val - a.val);

      return [
        {
          type: "bar",
          x: pairs.map((p) => p.ct),
          y: pairs.map((p) => p.val),
          marker: {
            color: pairs.map((p, idx) =>
              resolveCategoryColor(violinGroupCol, p.ct, customColors, idx),
            ),
          },
        },
      ];
    }

    if (!sigMeta?.x || !sigMeta?.y || !activeSignature) return null;
    const colIdx = sigMeta.x.indexOf(activeSignature);
    if (colIdx === -1) return null;
    const pairs = sigMeta.y
      .map((ct, i) => ({ ct, val: Number(sigMeta.z[i]?.[colIdx] ?? 0) }))
      .sort((a, b) => b.val - a.val);

    return [
      {
        type: "bar",
        x: pairs.map((p) => p.ct),
        y: pairs.map((p) => p.val),
        marker: {
          color: pairs.map((p, idx) =>
            resolveCategoryColor(
              datasetConfig?.primary_annotation,
              p.ct,
              customColors,
              idx,
            ),
          ),
        },
      },
    ];
  }, [
    sigMeta,
    activeSignature,
    customColors,
    isBarLiveFiltered,
    sigViolinData,
    violinGroupCol,
    datasetConfig,
  ]);

  const heatmapPlotData = useMemo(() => {
    if (!sigMeta) return null;
    return [
      {
        type: "heatmap",
        x: sigMeta.x,
        y: sigMeta.y,
        z: sigMeta.z,
        colorscale: "Viridis",
        colorbar: { title: "Score", thickness: 12 },
      },
    ];
  }, [sigMeta]);

  const violinPlotData = useMemo(() => {
    if (!sigViolinData?.groups) return null;
    const keys = Object.keys(sigViolinData.groups).sort();
    return keys.map((g, idx) => ({
      y: sigViolinData.groups[g].values,
      name: `${g} (n=${sigViolinData.groups[g].n})`,
      type: "violin",
      points: false,
      box: { visible: true },
      meanline: { visible: true },
      line: {
        color: resolveCategoryColor(
          sigViolinData?.group_col || violinGroupCol,
          g,
          customColors,
          idx,
        ),
      },
    }));
  }, [sigViolinData, violinGroupCol, customColors]);

  const measuredSigGenes = useMemo(
    () => signatureGenes.filter((g) => measuredGeneSet.has(g.toLowerCase())),
    [signatureGenes, measuredGeneSet],
  );

  const exportCsv = () => {
    if (!sigMeta) return;
    let csv = ["Cluster", ...sigMeta.x].join(",") + "\n";
    sigMeta.y.forEach((ct, i) => {
      csv += [`"${ct}"`, ...sigMeta.z[i]].join(",") + "\n";
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gene_signatures_by_cluster.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const copyGeneList = async () => {
    if (!signatureGenes.length) return;
    try {
      await navigator.clipboard.writeText(signatureGenes.join(", "));
      setCopiedGenes(true);
      setTimeout(() => setCopiedGenes(false), 1600);
    } catch {
      // ignore
    }
  };

  if (loadingSigMeta && !sigMeta) {
    return (
      <TabLoadingScreen
        title="Loading Gene Signature Scoring"
        subtitle="Fetching signature metadata and cluster activity scores…"
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Toolbar */}
      <DockedToolbar>
        <SlideSampleFilterBar
          slides={availableSlides}
          selectedSlide={selectedSlide}
          onSlideChange={(nextSlide) =>
            handleSlideChange({ target: { value: nextSlide } })
          }
          samples={availableSamples}
          selectedSample={selectedSample}
          onSampleChange={setSelectedSample}
          slideAriaLabel="Select signature slide"
          sampleAriaLabel="Select signature sample"
        />

        <label className="text-xs font-semibold flex items-center gap-2 border-l border-borderMain pl-4 text-textMain">
          <span className="flex items-center text-textMuted">
            Signature:
            <InfoTooltip {...SIGNATURE_TOOLTIPS.score} />
          </span>
          <select
            className="border border-borderMain rounded-md px-2.5 h-8 bg-panel text-textMain font-semibold outline-none focus:border-borderDark cursor-pointer"
            value={activeSignature}
            onChange={(e) => handleSignatureChange(e.target.value)}
          >
            {availableSignatures.map((sig) => (
              <option key={sig} value={sig}>
                {sig}
              </option>
            ))}
          </select>
        </label>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <ToolbarActionButton onClick={exportCsv} disabled={!sigMeta}>
            Export CSV
          </ToolbarActionButton>
        </div>
      </DockedToolbar>

      {/* Main Split Workspace */}
      <div className="p-4 flex flex-col lg:flex-row gap-4 flex-1 min-h-0 overflow-hidden">
        {/* Left: VitessceSignature */}
        <div className="flex-1 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden min-h-[420px]">
          <CardHeader
            title={`Spatial Signature Distribution — ${
              overlayFeature.type === "gene"
                ? `Gene: ${overlayFeature.value}`
                : activeSignature
            }`}
          />
          <div className="flex-1 relative">
            <VitessceSignature
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              selectedSlide={selectedSlide}
              selectedSample={selectedSample}
              n={n}
              r={r}
              embedding={embedding}
              datasetConfig={datasetConfig}
              overlayFeature={overlayFeature}
            />
          </div>
        </div>

        {/* Right: Analytics + Gene Inspector */}
        <div className="w-full lg:w-[46%] flex flex-col gap-4 min-h-0">
          {/* Top: Bar / Heatmap / Single-Cell Violin */}
          <PanelCard
            className="flex-[2] min-h-[260px]"
            headerLeft={
              <SegmentedControl
                variant="neutral"
                size="sm"
                role="tablist"
                value={chartTab}
                onChange={setChartTab}
                ariaLabel="Signature chart view"
                options={[
                  { id: "bar", label: "Cluster Bar" },
                  { id: "heatmap", label: "Heatmap" },
                  { id: "violin", label: "Single-Cell Violins" },
                ]}
              />
            }
            headerRight={
              <>
                <span
                  className="px-2 py-0.5 rounded text-[11px] font-semibold border bg-panel border-borderMain text-textMuted"
                  title={
                    chartTab === "heatmap"
                      ? "Precomputed across the full dataset (all slides)"
                      : chartTab === "bar" &&
                          isSpatialFiltered &&
                          !isBarLiveFiltered
                        ? "Showing dataset-wide summary (per-cell scores unavailable for live filtering)"
                        : "Synced with the active Slide / Sample filter above"
                  }
                >
                  {chartTab === "heatmap"
                    ? "Cohort-wide (All Slides)"
                    : chartTab === "bar" && isSpatialFiltered && loadingViolin
                      ? "Loading filtered..."
                      : chartTab === "bar" && !isBarLiveFiltered
                        ? "Cohort-wide (All Slides)"
                        : `Showing: ${filterScopeLabel}`}
                </span>
                {(chartTab === "violin" ||
                  (chartTab === "bar" && isBarLiveFiltered)) && (
                  <select
                    aria-label="Group signature plot by"
                    value={violinGroupCol}
                    onChange={(e) => setViolinGroupCol(e.target.value)}
                    className="border border-borderMain bg-panel px-2 h-7 rounded-md text-xs outline-none focus:border-borderDark"
                  >
                    {obsColumns.map((c) => (
                      <option key={c} value={c}>
                        Group: {c}
                      </option>
                    ))}
                  </select>
                )}
              </>
            }
            bodyClassName="flex-1 p-2 flex items-center justify-center min-h-0"
          >
              {chartTab === "bar" &&
                (clusterBarData ? (
                  <Plot
                    data={clusterBarData}
                    layout={{
                      title: {
                        text: `${activeSignature} Mean Score per Cluster`,
                        font: { size: 12 },
                      },
                      autosize: true,
                      margin: { l: 50, r: 15, t: 32, b: 50 },
                      xaxis: { tickangle: 35, automargin: true },
                      yaxis: { title: "Scaled Score", automargin: true },
                      paper_bgcolor: themeColors.paper,
                      plot_bgcolor: themeColors.paper,
                      font: { color: themeColors.label, size: 11 },
                    }}
                    useResizeHandler
                    style={{ width: "100%", height: "100%" }}
                  />
                ) : (
                  <span className="text-textMuted text-xs">
                    Loading signature scores...
                  </span>
                ))}

              {chartTab === "heatmap" &&
                (heatmapPlotData ? (
                  <Plot
                    data={heatmapPlotData}
                    layout={{
                      autosize: true,
                      margin: { l: 80, r: 15, t: 15, b: 65 },
                      xaxis: { tickangle: 35, automargin: true },
                      yaxis: {
                        type: "category",
                        automargin: true,
                        autorange: "reversed",
                      },
                      paper_bgcolor: themeColors.paper,
                      plot_bgcolor: themeColors.paper,
                      font: { color: themeColors.label, size: 11 },
                    }}
                    useResizeHandler
                    style={{ width: "100%", height: "100%" }}
                    onClick={(data) => {
                      if (data.points?.[0]?.x) {
                        handleSignatureChange(data.points[0].x);
                      }
                    }}
                  />
                ) : (
                  <span className="text-textMuted text-xs">
                    Loading Heatmap...
                  </span>
                ))}

              {chartTab === "violin" &&
                (violinPlotData ? (
                  <Plot
                    data={violinPlotData}
                    layout={{
                      title: {
                        text: `${activeSignature} by ${sigViolinData?.group_col || violinGroupCol}`,
                        font: { size: 12 },
                      },
                      autosize: true,
                      showlegend: false,
                      margin: { l: 50, r: 15, t: 32, b: 65 },
                      xaxis: { tickangle: 35, automargin: true },
                      yaxis: { title: "Signature Score", automargin: true },
                      paper_bgcolor: themeColors.paper,
                      plot_bgcolor: themeColors.paper,
                      font: { color: themeColors.label, size: 11 },
                    }}
                    useResizeHandler
                    style={{ width: "100%", height: "100%" }}
                  />
                ) : (
                  <span className="text-textMuted text-xs">
                    {loadingViolin
                      ? "Loading single-cell signature distribution..."
                      : `Per-cell scores for '${activeSignature}' are not available.`}
                  </span>
                ))}
          </PanelCard>

          {/* Bottom: Signature Gene Inspector */}
          <PanelCard
            className="flex-1 min-h-[180px]"
            title={`Signature Genes: ${activeSignature} (${measuredSigGenes.length}/${signatureGenes.length} in panel)`}
            tooltip={<InfoTooltip {...SIGNATURE_TOOLTIPS.inspector} />}
            headerRight={
              <>
                {overlayFeature.type === "gene" && (
                  <ToolbarActionButton
                    size="sm"
                    onClick={() =>
                      setOverlayFeature({
                        type: "signature",
                        value: `Sig_${activeSignature}`,
                      })
                    }
                  >
                    ← Back to Score
                  </ToolbarActionButton>
                )}
                <ToolbarActionButton size="sm" onClick={copyGeneList}>
                  {copiedGenes ? "Copied!" : "Copy"}
                </ToolbarActionButton>
                {measuredSigGenes.length > 0 && (
                  <Link
                    href={buildMultiplexHref(measuredSigGenes.slice(0, 5))}
                    className="px-2.5 h-7 inline-flex items-center text-[11px] font-semibold rounded-md bg-primary text-textInverse hover:bg-primary-dark transition-colors"
                  >
                    Top {Math.min(5, measuredSigGenes.length)} in Multiplex →
                  </Link>
                )}
              </>
            }
            bodyClassName="flex-1 p-3 overflow-y-auto"
          >
              <div className="flex flex-wrap gap-1.5">
                {signatureGenes.map((gene) => {
                  const inPanel = measuredGeneSet.has(gene.toLowerCase());
                  const isActiveGene =
                    overlayFeature.type === "gene" &&
                    overlayFeature.value === gene;
                  return (
                    <button
                      key={gene}
                      type="button"
                      disabled={!inPanel}
                      onClick={() =>
                        setOverlayFeature({ type: "gene", value: gene })
                      }
                      title={
                        inPanel
                          ? `Overlay ${gene} on map`
                          : `${gene} is not measured in this panel`
                      }
                      className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold transition-colors ${
                        !inPanel
                          ? "bg-app text-textMuted border-borderLight opacity-50 cursor-not-allowed line-through"
                          : isActiveGene
                            ? "bg-ink text-white border-ink"
                            : "bg-app text-textMain border-borderMain hover:border-borderDark hover:bg-borderLight cursor-pointer"
                      }`}
                    >
                      {gene}
                    </button>
                  );
                })}
              </div>
          </PanelCard>
        </div>
      </div>
    </div>
  );
}
