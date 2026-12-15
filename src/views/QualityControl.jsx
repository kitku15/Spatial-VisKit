"use client";

import { useState, useMemo } from "react";
import InfoModal from "../components/ui/InfoModal";
import { tabInfo } from "../constants/infoHelper";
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
import QcInfoTooltip from "../components/qc/QcInfoTooltip";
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
  if (isLoadingPre && loadingSummary) {
    return (
      <div className="p-6 text-textMuted">Loading Spatial QC Dashboard...</div>
    );
  }

  const mCounts = qcSummary?.metrics?.total_counts;
  const mGenes = qcSummary?.metrics?.n_genes;
  const mDensity = qcSummary?.metrics?.transcript_density_100um2;
  const fdrPct = qcSummary?.probes?.estimated_fdr_pct;

  return (
    <div className="p-6 pb-24 flex flex-col gap-5 h-full overflow-y-auto bg-app">
      {/* Header + Slide Selector */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded flex flex-wrap gap-4 justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-textMain">
            Spatial Quality Control Dashboard
          </h2>
          <p className="text-sm text-textMuted">
            Pre-filter pipeline cutoffs alongside post-filter cell morphology,
            probe specificity, and per-FOV spatial diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {effectiveTab === "genes" ? (
            <span
              className="px-2.5 h-9 flex items-center rounded border border-borderMain bg-app text-xs font-semibold text-textMuted"
              title="Counts per Gene is computed across the entire dataset (all slides)"
            >
              Scope: All Slides (Dataset-wide)
            </span>
          ) : (
            <label className="text-sm font-semibold flex items-center gap-2">
              <span className="text-textMuted">Slide:</span>
              <select
                className="border border-borderMain rounded px-3 h-9 bg-panel text-textMain font-normal outline-none focus:border-primary"
                value={selectedSlide}
                onChange={(e) => setSelectedSlide(e.target.value)}
              >
                {availableSlides.map((s) => (
                  <option key={s} value={s}>
                    {s === "All" ? "All Slides (Aggregate)" : s}
                  </option>
                ))}
              </select>
            </label>
          )}

          <InfoModal title={tabInfo.qc.title} content={tabInfo.qc.content} />
        </div>
      </div>

      {/* Top KPI Banner */}
      <div
        className={`grid grid-cols-2 gap-3 ${
          qcSummary?.fov_summary ? "lg:grid-cols-6" : "lg:grid-cols-5"
        }`}
      >
        <div className="bg-panel p-3.5 border border-borderLight rounded shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
            <span>Pre → Post Cells</span>
            <QcInfoTooltip {...QC_TOOLTIPS.kpi_pre_post} />
          </div>
          <div className="text-lg font-bold text-textMain mt-0.5">
            {preFilterCells !== null ? preFilterCells.toLocaleString() : "—"}{" "}
            <span className="text-textMuted font-normal">→</span>{" "}
            {postFilterCells !== null ? postFilterCells.toLocaleString() : "—"}
          </div>
          {retentionPct !== null && (
            <div className="text-xs text-success-dark font-semibold mt-0.5">
              {retentionPct.toFixed(1)}% retained (
              {(preFilterCells - postFilterCells).toLocaleString()} removed)
            </div>
          )}
        </div>

        <div className="bg-panel p-3.5 border border-borderLight rounded shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
            <span>Median Transcripts</span>
            <QcInfoTooltip {...QC_TOOLTIPS.kpi_median_transcripts} />
          </div>
          <div className="text-lg font-bold text-textMain mt-0.5">
            {mCounts?.median != null ? mCounts.median.toLocaleString() : "—"}
          </div>
          {mCounts && (
            <div className="text-xs text-textMuted mt-0.5">
              IQR: {mCounts.q1} – {mCounts.q3}
            </div>
          )}
        </div>

        <div className="bg-panel p-3.5 border border-borderLight rounded shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
            <span>Median Unique Genes</span>
            <QcInfoTooltip {...QC_TOOLTIPS.kpi_median_genes} />
          </div>
          <div className="text-lg font-bold text-textMain mt-0.5">
            {mGenes?.median != null ? mGenes.median.toLocaleString() : "—"}
          </div>
          {mGenes && (
            <div className="text-xs text-textMuted mt-0.5">
              IQR: {mGenes.q1} – {mGenes.q3}
            </div>
          )}
        </div>

        <div className="bg-panel p-3.5 border border-borderLight rounded shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
            <span>Median Density</span>
            <QcInfoTooltip {...QC_TOOLTIPS.kpi_median_density} />
          </div>
          <div className="text-lg font-bold text-textMain mt-0.5">
            {mDensity?.median != null ? mDensity.median.toFixed(1) : "—"}{" "}
            <span className="text-xs font-normal text-textMuted">
              /100 {qcSummary?.area_unit || "µm²"}
            </span>
          </div>
          {mDensity && (
            <div className="text-xs text-textMuted mt-0.5">
              IQR: {mDensity.q1?.toFixed(1)} – {mDensity.q3?.toFixed(1)}
            </div>
          )}
        </div>

        <div className="bg-panel p-3.5 border border-borderLight rounded shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
            <span>Est. Neg-Probe FDR</span>
            <QcInfoTooltip {...QC_TOOLTIPS.kpi_est_fdr} />
          </div>
          <div className="text-lg font-bold text-textMain mt-0.5">
            {fdrPct !== null && fdrPct !== undefined
              ? `${fdrPct.toFixed(3)}%`
              : "—"}
          </div>
          <div className="text-xs text-textMuted mt-0.5">
            False-positive probe rate
          </div>
        </div>

        {qcSummary?.fov_summary && (
          <div className="bg-panel p-3.5 border border-borderLight rounded shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted flex items-center">
              <span>FOV Diagnostics</span>
            </div>
            <div className="text-lg font-bold text-textMain mt-0.5">
              {qcSummary.fov_summary.n_fovs.toLocaleString()} FOVs
            </div>
            <div className="text-xs text-textMuted mt-0.5">
              <span className="text-danger font-semibold">
                {qcSummary.fov_summary.n_outliers} outliers
              </span>{" "}
              flagged
            </div>
          </div>
        )}
      </div>

      {/* Sub-tab Navigation */}
      <div className="border-b border-borderMain flex flex-wrap gap-1">
        {visibleTabs.map((tab) => {
          const isActive = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 text-sm font-semibold rounded-t border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? "border-primary text-primary bg-panel"
                  : "border-transparent text-textMuted hover:text-textMain hover:bg-panel/60"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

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
            Pre-filter QC JSONs (<code>aux_data/qc/qc_histograms.json</code>)
            were not found for this dataset.
          </div>
        ))}

      {effectiveTab === "distributions" &&
        (loadingSummary ? (
          <div className="p-6 text-textMuted text-sm">
            Computing post-filter QC summary...
          </div>
        ) : summaryError || !qcSummary ? (
          <div className="bg-panel p-6 border border-borderLight rounded text-sm text-danger">
            Could not load post-filter QC summary from backend.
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
  );
}
