"use client";

import { useState, useMemo } from "react";
import DockedToolbar from "../components/ui/DockedToolbar";
import SegmentedControl from "../components/ui/SegmentedControl";
import SlideSampleFilterBar from "../components/ui/SlideSampleFilterBar";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import { useDataset } from "../providers/viewerContext";
import {
  useAuxJsonQuery,
  useQcSummaryQuery,
  useQcGenesQuery,
  useQcInteractiveQuery,
} from "../hooks/useDatasetQueries";
import PreFilterTab from "../components/qc/PreFilterTab";
import DistributionsProbesTab from "../components/qc/DistributionsProbesTab";
import CountsPerGeneTab from "../components/qc/CountsPerGeneTab";
import AreaVsTranscriptsTab from "../components/qc/AreaVsTranscriptsTab";
import FovSpatialMapTab from "../components/qc/FovSpatialMapTab";
import InteractiveThresholdsTab from "../components/qc/InteractiveThresholdsTab";
import InfoTooltip from "../components/ui/InfoTooltip";
import KpiCard, { KpiStrip } from "../components/ui/KpiCard";
import { QC_TOOLTIPS } from "../constants/qcTooltips";

const SUB_TABS = [
  { id: "prefilter", label: "Pre-Filter Overview" },
  { id: "distributions", label: "Distributions & Probes" },
  { id: "genes", label: "Counts per Gene" },
  { id: "bivariate", label: "Area vs. Transcripts" },
  { id: "fov", label: "FOV Spatial Map" },
  { id: "interactive", label: "Interactive Thresholds" },
];

export default function QualityControl({
  n = "",
  r = "",
  embedding = "",
  customColors = {},
}) {
  const { dataUrl, configB64 } = useDataset();
  const [selectedSlide, setSelectedSlide] = useState("All");
  const [activeTab, setActiveTab] = useState("prefilter");

  const { data: thresholds, isLoading: loadingThresh } = useAuxJsonQuery(
    dataUrl,
    "aux_data/qc/qc_thresholds.json",
  );
  const { data: histData, isLoading: loadingHist } = useAuxJsonQuery(
    dataUrl,
    "aux_data/qc/qc_histograms.json",
  );
  const {
    data: qcSummary,
    isLoading: loadingSummary,
    isError: summaryError,
  } = useQcSummaryQuery(dataUrl, selectedSlide, configB64);

  const {
    data: qcGenes,
    isLoading: loadingGenes,
    isError: genesError,
  } = useQcGenesQuery(dataUrl, configB64, {
    enabled: activeTab === "genes",
  });

  const {
    data: qcInteractive,
    isLoading: loadingInteractive,
    isError: interactiveError,
  } = useQcInteractiveQuery(
    dataUrl,
    selectedSlide,
    n,
    r,
    embedding,
    configB64,
    { enabled: activeTab === "interactive" },
  );

  const availableSlides = useMemo(() => {
    const set = new Set(["All"]);
    if (histData) {
      Object.keys(histData).forEach((s) => set.add(s));
    }
    if (qcSummary?.available_slides) {
      qcSummary.available_slides.forEach((s) => set.add(s));
    }
    return ["All", ...Array.from(set).filter((s) => s !== "All")];
  }, [histData, qcSummary]);

  // Compute Pre-Filter vs. Post-Filter retention KPIs
  const preFilterCells = useMemo(() => {
    const tc = histData?.[selectedSlide]?.total_counts?.counts;
    if (!tc?.length) return null;
    return tc.reduce((s, c) => s + c, 0);
  }, [histData, selectedSlide]);

  const postFilterCells = qcSummary?.n_cells ?? null;
  const retentionPct =
    preFilterCells && postFilterCells !== null
      ? (100 * postFilterCells) / preFilterCells
      : null;

  const visibleTabs = useMemo(() => {
    return SUB_TABS.filter((t) => {
      if (t.id === "bivariate" && qcSummary && !qcSummary.area_vs_counts)
        return false;
      if (t.id === "fov" && qcSummary && !qcSummary.fov_summary) return false;
      return true;
    });
  }, [qcSummary]);

  const effectiveTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : visibleTabs[0]?.id || "prefilter";

  const isLoadingPre = loadingThresh || loadingHist;
  if (isLoadingPre || loadingSummary) {
    return (
      <TabLoadingScreen
        title="Loading Quality Control"
        subtitle="Preparing pre-filter histograms, thresholds, and dataset metrics…"
      />
    );
  }

  const mCounts = qcSummary?.metrics?.total_counts;
  const mGenes = qcSummary?.metrics?.n_genes;
  const mDensity = qcSummary?.metrics?.transcript_density_100um2;
  const fdrPct = qcSummary?.probes?.estimated_fdr_pct;

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Slide Selector + Underline Sub-Tabs */}
      <DockedToolbar
        subtabs={
          <SegmentedControl
            value={effectiveTab}
            onChange={setActiveTab}
            options={visibleTabs}
            variant="underline"
            role="tablist"
            ariaLabel="Quality control views"
          />
        }
      >
        {effectiveTab === "genes" ? (
          <span
            className="px-2.5 h-8 inline-flex items-center rounded-md border border-borderLight bg-app text-xs font-semibold text-textMuted select-none"
            title="Counts per Gene is computed across the entire dataset (all slides)"
          >
            Scope: All Slides (Dataset-wide)
          </span>
        ) : (
          <SlideSampleFilterBar
            slides={availableSlides}
            selectedSlide={selectedSlide}
            onSlideChange={setSelectedSlide}
            showSample={false}
            slideAriaLabel="Select QC slide"
          />
        )}
      </DockedToolbar>

      {/* Scrollable Dashboard Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5 pb-20 flex flex-col gap-4">
      {/* KPI Strip */}
      <KpiStrip columns={qcSummary?.fov_summary ? 6 : 5}>
        <KpiCard
          label="Pre → Post Cells"
          tooltip={<InfoTooltip {...QC_TOOLTIPS.kpi_pre_post} />}
          value={
            <>
              {preFilterCells !== null ? preFilterCells.toLocaleString() : "—"}{" "}
              <span className="text-textMuted font-normal">→</span>{" "}
              {postFilterCells !== null ? postFilterCells.toLocaleString() : "—"}
            </>
          }
          subtext={
            retentionPct !== null
              ? `${retentionPct.toFixed(1)}% retained (${(preFilterCells - postFilterCells).toLocaleString()} removed)`
              : null
          }
          subtextTone="success"
        />
        <KpiCard
          label="Median Transcripts"
          tooltip={<InfoTooltip {...QC_TOOLTIPS.kpi_median_transcripts} />}
          value={mCounts?.median != null ? mCounts.median.toLocaleString() : "—"}
          subtext={mCounts ? `IQR: ${mCounts.q1} – ${mCounts.q3}` : null}
        />
        <KpiCard
          label="Median Unique Genes"
          tooltip={<InfoTooltip {...QC_TOOLTIPS.kpi_median_genes} />}
          value={mGenes?.median != null ? mGenes.median.toLocaleString() : "—"}
          subtext={mGenes ? `IQR: ${mGenes.q1} – ${mGenes.q3}` : null}
        />
        <KpiCard
          label="Median Density"
          tooltip={<InfoTooltip {...QC_TOOLTIPS.kpi_median_density} />}
          value={mDensity?.median != null ? mDensity.median.toFixed(1) : "—"}
          unit={`/100 ${qcSummary?.area_unit || "µm²"}`}
          subtext={
            mDensity
              ? `IQR: ${mDensity.q1?.toFixed(1)} – ${mDensity.q3?.toFixed(1)}`
              : null
          }
        />
        <KpiCard
          label="Est. Neg-Probe FDR"
          tooltip={<InfoTooltip {...QC_TOOLTIPS.kpi_est_fdr} />}
          value={
            fdrPct !== null && fdrPct !== undefined
              ? `${fdrPct.toFixed(3)}%`
              : "—"
          }
          subtext="False-positive probe rate"
        />
        {qcSummary?.fov_summary && (
          <KpiCard
            label="FOV Diagnostics"
            value={`${qcSummary.fov_summary.n_fovs.toLocaleString()} FOVs`}
            subtext={`${qcSummary.fov_summary.n_outliers} outliers flagged`}
            subtextTone={qcSummary.fov_summary.n_outliers > 0 ? "danger" : "muted"}
          />
        )}
      </KpiStrip>

      {/* Active Sub-tab Content */}
      {effectiveTab === "prefilter" &&
        (histData && thresholds ? (
          <PreFilterTab
            histData={histData}
            thresholds={thresholds}
            selectedSlide={selectedSlide}
            availableSlides={availableSlides}
          />
        ) : (
          <div className="bg-panel p-6 border border-borderLight rounded text-sm text-danger">
            Pre-filter QC data is not available for this dataset.
          </div>
        ))}

      {effectiveTab === "distributions" &&
        (loadingSummary ? (
          <div className="p-6 text-textMuted text-sm">
            Computing post-filter QC summary...
          </div>
        ) : summaryError || !qcSummary ? (
          <div className="bg-panel p-6 border border-borderLight rounded text-sm text-danger">
            Could not load post-filter QC summary.
          </div>
        ) : (
          <DistributionsProbesTab qcSummary={qcSummary} />
        ))}

      {effectiveTab === "genes" && (
        <CountsPerGeneTab
          qcGenes={qcGenes}
          isLoading={loadingGenes}
          isError={genesError}
        />
      )}

      {effectiveTab === "bivariate" &&
        (loadingSummary ? (
          <div className="p-6 text-textMuted text-sm">
            Loading 2D Area vs. Transcripts density grid...
          </div>
        ) : (
          <AreaVsTranscriptsTab areaVsCounts={qcSummary?.area_vs_counts} />
        ))}

      {effectiveTab === "fov" &&
        (loadingSummary ? (
          <div className="p-6 text-textMuted text-sm">
            Loading per-FOV spatial QC map...
          </div>
        ) : (
          <FovSpatialMapTab fovSummary={qcSummary?.fov_summary} />
        ))}

      {effectiveTab === "interactive" && (
        <InteractiveThresholdsTab
          key={`interactive-${selectedSlide}`}
          interactiveData={qcInteractive}
          isLoading={loadingInteractive}
          isError={interactiveError}
          dataUrl={dataUrl}
          configB64={configB64}
          selectedSlide={selectedSlide}
          customColors={customColors}
        />
      )}
      </div>
    </div>
  );
}
