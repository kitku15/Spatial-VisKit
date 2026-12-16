"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";

import { API_BASE_URL, themeColors } from "../config/config";
import { useDataset, useViewer } from "../providers/viewerContext";
import { useSelections } from "../providers/selectionContext";
import { toCohortSpec, useCohorts } from "../providers/cohortContext";
import { resolveCategoryColor } from "../utils/colorUtils";
import CohortSelectorCard from "../components/compare/CohortSelectorCard";
import ExploratoryDEPanel from "../components/compare/ExploratoryDEPanel";
import InfoTooltip from "../components/ui/InfoTooltip";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

const COLOR_A = "#2563eb";
const COLOR_B = "#dc2626";

function fmtPval(p) {
  if (p == null || !Number.isFinite(p)) return "—";
  if (p < 1e-4) return p.toExponential(2);
  return p.toFixed(4);
}

function fmtNum(v, digits = 2) {
  if (v == null || !Number.isFinite(v)) return "—";
  return Number(v).toLocaleString(undefined, {
    maximumFractionDigits: digits,
  });
}

function sigBadge(padj) {
  if (padj == null || !Number.isFinite(padj)) return "";
  if (padj < 0.001) return "***";
  if (padj < 0.01) return "**";
  if (padj < 0.05) return "*";
  return "ns";
}

function effectMagnitude(val, label) {
  if (val == null || !Number.isFinite(val)) return "";
  const a = Math.abs(val);
  if (label === "r") {
    if (a >= 0.5) return "large";
    if (a >= 0.3) return "medium";
    if (a >= 0.1) return "small";
    return "negligible";
  }
  // Cohen's d
  if (a >= 0.8) return "large";
  if (a >= 0.5) return "medium";
  if (a >= 0.2) return "small";
  return "negligible";
}

function buildCohortSpecFromState(
  st,
  savedCohorts,
  unsavedLassos,
  fallbackName,
  fallbackColor,
) {
  if (st.mode === "rest") return null;
  if (st.mode === "saved") {
    if (!st.savedId) return null;
    if (st.savedId.startsWith("cohort::")) {
      const id = st.savedId.slice("cohort::".length);
      const found = savedCohorts.find((c) => c.id === id);
      return found ? toCohortSpec(found) : null;
    }
    if (st.savedId.startsWith("lasso::")) {
      const id = st.savedId.slice("lasso::".length);
      const sel = unsavedLassos.find((s) => s.id === id);
      if (!sel) return null;
      return {
        name: sel.name || fallbackName,
        color: fallbackColor,
        filters: [],
        logic: "AND",
        polygons: [],
        cell_ids: sel.cellIds || [],
      };
    }
    return null;
  }

  if (!st.filterCol || !st.filterValues || st.filterValues.length === 0) {
    return null;
  }
  const shortVals =
    st.filterValues.length <= 2
      ? st.filterValues.join(", ")
      : `${st.filterValues.slice(0, 2).join(", ")} +${st.filterValues.length - 2}`;
  return {
    name: `${st.filterCol}: ${shortVals}`,
    color: fallbackColor,
    filters: [{ col: st.filterCol, op: "in", values: st.filterValues }],
    logic: "AND",
    polygons: [],
    cell_ids: [],
  };
}

export default function CohortCompare({ customColors = {} }) {
  const { dataUrl, configB64 } = useDataset();
  const { meta } = useViewer();
  const { selections } = useSelections();
  const { cohorts, addCohort, setIsDrawerOpen } = useCohorts();

  const [schema, setSchema] = useState(null);
  const [schemaLoading, setSchemaLoading] = useState(false);

  const [stateA, setStateA] = useState({
    mode: "filter",
    filterCol: "",
    filterValues: [],
    savedId: "",
  });
  const [stateB, setStateB] = useState({
    mode: "filter",
    filterCol: "",
    filterValues: [],
    savedId: "",
    restScope: "dataset",
  });

  const [annotationCol, setAnnotationCol] = useState("");
  const [restrictCluster, setRestrictCluster] = useState("");
  const [activeSubtab, setActiveSubtab] = useState("overview");

  // Explicit, user-controllable statistical settings
  const [showStatsSettings, setShowStatsSettings] = useState(false);
  const [testLevel, setTestLevel] = useState("auto"); // "auto" | "sample" | "cell"
  const [continuousTest, setContinuousTest] = useState("mannwhitney"); // "mannwhitney" | "welch"
  const [overlapMode, setOverlapMode] = useState("exclude"); // "exclude" | "include"
  const [copiedMethods, setCopiedMethods] = useState(false);

  // Overview result (Tier A instant)
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState(null);

  // TF result (Tier A live)
  const [tfData, setTfData] = useState(null);
  const [tfLoading, setTfLoading] = useState(false);
  const [tfError, setTfError] = useState(null);
  const [tfSearch, setTfSearch] = useState("");

  // Exploratory DE result (On-demand Tier B)
  const [deData, setDeData] = useState(null);
  const [deLoading, setDeLoading] = useState(false);
  const [deError, setDeError] = useState(null);
  const [deGeneScope, setDeGeneScope] = useState("auto");
  const [deMinPct, setDeMinPct] = useState(5);

  // Active comparison request snapshot
  const [lastRequestBody, setLastRequestBody] = useState(null);

  const savedSelectionIds = useMemo(
    () => new Set(cohorts.map((c) => c.sourceSelectionId).filter(Boolean)),
    [cohorts],
  );
  const unsavedLassos = useMemo(
    () =>
      selections.filter(
        (s) => !savedSelectionIds.has(s.id) && s.cellIds?.length > 0,
      ),
    [selections, savedSelectionIds],
  );

  // Load /api/export/schema once per dataset
  useEffect(() => {
    if (!dataUrl) return;
    let cancelled = false;
    setSchemaLoading(true);
    const params = new URLSearchParams({ data_url: dataUrl });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/export/schema?${params.toString()}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (cancelled) return;
        setSchema(d);
        const catCols = d.categorical_cols || {};
        const colNames = Object.keys(catCols);

        const slideCol = meta?.datasetConfig?.slide_col;
        const sampleCol = meta?.datasetConfig?.sample_col;
        const primaryAnn = meta?.datasetConfig?.primary_annotation;

        let defaultFilterCol = "";
        if (slideCol && (catCols[slideCol]?.length || 0) >= 2) {
          defaultFilterCol = slideCol;
        } else if (sampleCol && (catCols[sampleCol]?.length || 0) >= 2) {
          defaultFilterCol = sampleCol;
        } else {
          defaultFilterCol =
            colNames.find((c) => (catCols[c]?.length || 0) >= 2) ||
            colNames[0] ||
            "";
        }

        const defaultVals = defaultFilterCol
          ? catCols[defaultFilterCol] || []
          : [];

        setStateA((prev) =>
          prev.filterCol || prev.savedId
            ? prev
            : {
                ...prev,
                mode: "filter",
                filterCol: defaultFilterCol,
                filterValues: defaultVals.length >= 1 ? [defaultVals[0]] : [],
              },
        );
        setStateB((prev) =>
          prev.filterCol || prev.savedId
            ? prev
            : {
                ...prev,
                mode: defaultVals.length >= 2 ? "filter" : "rest",
                filterCol: defaultFilterCol,
                filterValues: defaultVals.length >= 2 ? [defaultVals[1]] : [],
                restScope: "dataset",
              },
        );

        const activeClusterCol =
          meta?.appliedN && meta?.appliedR
            ? `${meta.datasetConfig?.dynamic_annotations?.[0]?.prefix || "leiden"}_n${meta.appliedN}_r${meta.appliedR}`
            : "";
        setAnnotationCol((prev) => {
          if (prev && catCols[prev]) return prev;
          if (primaryAnn && catCols[primaryAnn]) return primaryAnn;
          if (activeClusterCol && catCols[activeClusterCol])
            return activeClusterCol;
          return colNames[0] || "";
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSchemaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataUrl, configB64, meta?.datasetConfig, meta?.appliedN, meta?.appliedR]);

  const categoricalCols = useMemo(
    () => schema?.categorical_cols || {},
    [schema],
  );
  const annotationValues = useMemo(
    () => (annotationCol ? categoricalCols[annotationCol] || [] : []),
    [annotationCol, categoricalCols],
  );

  const buildRequestBody = useCallback(() => {
    const specA = buildCohortSpecFromState(
      stateA,
      cohorts,
      unsavedLassos,
      "Cohort A",
      COLOR_A,
    );
    const compareVsRest = stateB.mode === "rest";
    const specB = compareVsRest
      ? null
      : buildCohortSpecFromState(
          stateB,
          cohorts,
          unsavedLassos,
          "Cohort B",
          COLOR_B,
        );

    if (!specA) return null;
    if (!compareVsRest && !specB) return null;

    return {
      cohort_a: specA,
      cohort_b: specB,
      compare_vs_rest: compareVsRest,
      rest_scope: stateB.restScope || "dataset",
      restrict_filter:
        restrictCluster && annotationCol
          ? { col: annotationCol, op: "in", values: [restrictCluster] }
          : null,
      annotation_col: annotationCol || null,
      test_level: testLevel,
      continuous_test: continuousTest,
      overlap_mode: overlapMode,
    };
  }, [
    stateA,
    stateB,
    cohorts,
    unsavedLassos,
    restrictCluster,
    annotationCol,
    testLevel,
    continuousTest,
    overlapMode,
  ]);

  const runComparison = useCallback(
    async (explicitBody = null) => {
      const body = explicitBody || buildRequestBody();
      if (!body || !dataUrl) return;

      setLastRequestBody(body);
      setOverviewLoading(true);
      setOverviewError(null);
      setTfData(null);
      setTfError(null);
      setDeData(null);
      setDeError(null);

      try {
        const params = new URLSearchParams({ data_url: dataUrl });
        if (configB64) params.set("config_b64", configB64);
        const resp = await fetch(
          `${API_BASE_URL}/api/cohorts/compare/overview?${params.toString()}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        if (!resp.ok) {
          const txt = await resp.text();
          throw new Error(txt || `HTTP ${resp.status}`);
        }
        const data = await resp.json();
        setOverview(data);
      } catch (err) {
        setOverviewError(err.message || "Comparison failed");
      } finally {
        setOverviewLoading(false);
      }
    },
    [buildRequestBody, dataUrl, configB64],
  );

  // Auto-run once on initial load
  const [didAutoRun, setDidAutoRun] = useState(false);
  useEffect(() => {
    if (didAutoRun || !schema) return;
    const body = buildRequestBody();
    if (body) {
      setDidAutoRun(true);
      runComparison(body);
    }
  }, [didAutoRun, schema, buildRequestBody, runComparison]);

  const loadTfComparison = useCallback(async () => {
    if (!lastRequestBody || !dataUrl) return;
    setTfLoading(true);
    setTfError(null);
    try {
      const params = new URLSearchParams({ data_url: dataUrl });
      if (configB64) params.set("config_b64", configB64);
      const resp = await fetch(
        `${API_BASE_URL}/api/cohorts/compare/tf?${params.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(lastRequestBody),
        },
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const d = await resp.json();
      setTfData(d);
    } catch (err) {
      setTfError(err.message || "TF comparison failed");
    } finally {
      setTfLoading(false);
    }
  }, [lastRequestBody, dataUrl, configB64]);

  const loadDeComparison = useCallback(async () => {
    const baseBody = buildRequestBody() || lastRequestBody;
    if (!baseBody || !dataUrl) return;
    setDeLoading(true);
    setDeError(null);
    try {
      const params = new URLSearchParams({ data_url: dataUrl });
      if (configB64) params.set("config_b64", configB64);
      const resp = await fetch(
        `${API_BASE_URL}/api/cohorts/compare/de?${params.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...baseBody,
            gene_scope: deGeneScope,
            min_pct: deMinPct,
          }),
        },
      );
      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(txt || `HTTP ${resp.status}`);
      }
      const d = await resp.json();
      setDeData(d);
    } catch (err) {
      setDeError(err.message || "Exploratory DE failed");
    } finally {
      setDeLoading(false);
    }
  }, [
    buildRequestBody,
    lastRequestBody,
    dataUrl,
    configB64,
    deGeneScope,
    deMinPct,
  ]);

  useEffect(() => {
    if (
      activeSubtab === "tf" &&
      lastRequestBody &&
      !tfData &&
      !tfLoading &&
      !tfError
    ) {
      loadTfComparison();
    }
  }, [
    activeSubtab,
    lastRequestBody,
    tfData,
    tfLoading,
    tfError,
    loadTfComparison,
  ]);

  const handleSwap = () => {
    if (stateB.mode === "rest") return;
    const prevA = { ...stateA };
    const prevB = { ...stateB };
    setStateA({
      mode: prevB.mode,
      filterCol: prevB.filterCol,
      filterValues: prevB.filterValues,
      savedId: prevB.savedId,
    });
    setStateB({
      ...prevB,
      mode: prevA.mode,
      filterCol: prevA.filterCol,
      filterValues: prevA.filterValues,
      savedId: prevA.savedId,
    });
  };

  const handleQuickSave = (st, color) => {
    const spec = buildCohortSpecFromState(
      st,
      cohorts,
      unsavedLassos,
      "Saved Cohort",
      color,
    );
    if (!spec) return;
    addCohort({
      ...spec,
      kind: "filter",
    });
  };

  const handleCopyMethods = async () => {
    const text = overview?.methods?.summary_text;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMethods(true);
      setTimeout(() => setCopiedMethods(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const canCompare = useMemo(
    () => buildRequestBody() !== null,
    [buildRequestBody],
  );

  const nameA = overview?.summary?.cohort_a?.name || "Cohort A";
  const nameB = overview?.summary?.cohort_b?.name || "Cohort B";
  const isSampleLevel = overview?.summary?.effective_test_level === "sample";
  const effectColLabel =
    overview?.summary?.continuous_test === "welch"
      ? "Cohen's d"
      : "Rank-biserial r";

  const filteredTfRows = useMemo(() => {
    const rows = tfData?.rows || [];
    if (!tfSearch.trim()) return rows;
    const q = tfSearch.toLowerCase();
    return rows.filter((r) => String(r.tf).toLowerCase().includes(q));
  }, [tfData, tfSearch]);

  const topDivergingTfs = useMemo(() => {
    const rows = tfData?.rows || [];
    const upA = rows.filter((r) => (r.effect_size ?? 0) > 0).slice(0, 12);
    const upB = rows.filter((r) => (r.effect_size ?? 0) < 0).slice(0, 12);
    return [...upB, ...upA.reverse()];
  }, [tfData]);

  const subtabs = [
    { id: "overview", label: "Overview & Composition" },
    { id: "qc", label: "QC & Morphometrics" },
    {
      id: "signatures",
      label: "Signatures & Spatial LR",
      disabled:
        overview &&
        !overview.capabilities?.has_signatures &&
        !overview.capabilities?.has_spatial_lr,
    },
    {
      id: "tf",
      label: "TF Activity (Live)",
      disabled: overview && !overview.capabilities?.has_tf,
    },
    {
      id: "de",
      label: "Exploratory DE (Live)",
    },
  ];

  const altGroupCol = useMemo(() => {
    const sampleCol = meta?.datasetConfig?.sample_col;
    if (
      sampleCol &&
      categoricalCols[sampleCol] &&
      sampleCol !== annotationCol
    ) {
      return sampleCol;
    }
    if (
      categoricalCols.spatial_microenvironment &&
      annotationCol !== "spatial_microenvironment"
    ) {
      return "spatial_microenvironment";
    }
    return null;
  }, [meta?.datasetConfig?.sample_col, categoricalCols, annotationCol]);

  return (
    <div className="h-full overflow-y-auto p-5 flex flex-col gap-5 bg-app">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-extrabold text-textMain">
              Cohort &amp; ROI Compare
            </h1>
            <InfoTooltip
              title="Cohort & ROI Compare"
              what="Compare any two cell groups side-by-side — whether defined by drawn lasso ROIs, Slides, Samples, Conditions, GeoJSON regions, or any categorical metadata column."
              lookFor="Statistical tests automatically adapt to biological replicate count (sample-level when >= 3 samples/cohort, exploratory cell-level otherwise). Open Statistical Settings to inspect or override any parameter."
            />
          </div>
          <p className="text-xs text-textMuted mt-0.5">
            Replicate-aware statistical comparison across cell-type composition,
            QC, morphometrics, gene signatures, spatial LR, and TF activity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className="px-3 h-8 text-xs font-semibold rounded border border-borderMain bg-panel text-textMain hover:border-primary hover:text-primary cursor-pointer"
          >
            Manage Cohorts / Import GeoJSON ({cohorts.length})
          </button>
        </div>
      </div>

      {/* Cohort A vs Cohort B Builder Bar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap lg:flex-nowrap items-stretch gap-3">
          <CohortSelectorCard
            side="A"
            accentColor={COLOR_A}
            state={stateA}
            onChange={setStateA}
            categoricalCols={categoricalCols}
            savedCohorts={cohorts}
            unsavedLassos={unsavedLassos}
            onQuickSave={() => handleQuickSave(stateA, COLOR_A)}
          />

          <div className="flex lg:flex-col items-center justify-center gap-1.5 px-1">
            <span className="text-xs font-extrabold text-textMuted tracking-widest">
              VS
            </span>
            <button
              type="button"
              onClick={handleSwap}
              disabled={stateB.mode === "rest"}
              title="Swap Cohort A and Cohort B"
              className="px-2 py-1 text-xs font-bold rounded border border-borderMain bg-panel text-textMain hover:border-primary hover:text-primary disabled:opacity-40 cursor-pointer"
            >
              ⇄
            </button>
          </div>

          <CohortSelectorCard
            side="B"
            accentColor={COLOR_B}
            state={stateB}
            onChange={setStateB}
            categoricalCols={categoricalCols}
            savedCohorts={cohorts}
            unsavedLassos={unsavedLassos}
            onQuickSave={() => handleQuickSave(stateB, COLOR_B)}
          />
        </div>

        {/* Shared Controls + Statistical Settings Toggle Strip */}
        <div className="bg-panel border border-borderLight rounded-lg shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 flex flex-wrap items-center gap-4">
            <label className="text-xs font-semibold text-textMain flex items-center gap-2">
              Annotation Column:
              <select
                value={annotationCol}
                onChange={(e) => {
                  setAnnotationCol(e.target.value);
                  setRestrictCluster("");
                }}
                className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain outline-none focus:border-primary"
              >
                {Object.keys(categoricalCols).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-semibold text-textMain flex items-center gap-2">
              Restrict Both to Cell Type:
              <select
                value={restrictCluster}
                onChange={(e) => setRestrictCluster(e.target.value)}
                className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain outline-none focus:border-primary"
              >
                <option value="">All Cell Types</option>
                {annotationValues.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setShowStatsSettings((v) => !v)}
              className={`px-3 h-8 text-xs font-semibold rounded border transition-colors cursor-pointer flex items-center gap-1.5 ${
                showStatsSettings
                  ? "bg-primary-light text-primary-dark border-primary"
                  : "bg-app text-textMain border-borderMain hover:border-primary"
              }`}
            >
              <span>Statistical Settings</span>
              <span className="text-[10px] text-textMuted">
                ({testLevel === "auto" ? "Auto" : testLevel},{" "}
                {continuousTest === "mannwhitney" ? "MWU" : "Welch"})
              </span>
            </button>

            <div className="ml-auto flex items-center gap-2">
              {schemaLoading && (
                <span className="text-xs text-textMuted">
                  Loading schema...
                </span>
              )}
              <button
                type="button"
                onClick={() => runComparison()}
                disabled={!canCompare || overviewLoading}
                className="px-4 h-8 text-xs font-bold rounded bg-primary text-textInverse hover:bg-primary-dark disabled:opacity-40 disabled:cursor-not-allowed shadow-sm cursor-pointer"
              >
                {overviewLoading ? "Comparing..." : "Compare Cohorts"}
              </button>
            </div>
          </div>

          {/* Collapsible Statistical Settings Panel */}
          {showStatsSettings && (
            <div className="border-t border-borderLight bg-app/60 px-4 py-3 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wide text-textMain flex items-center">
                  Statistical Test Level
                  <InfoTooltip
                    title="Sample-Level vs. Cell-Level Testing"
                    what="In single-cell/spatial studies (Squair et al. 2021; propeller, Phipson et al. 2022; limma-trend, Law et al. 2014), treating cells as independent replicates across multi-sample cohorts causes severe pseudoreplication."
                    lookFor="Auto (recommended) uses sample-level testing (propeller for composition, limma-trend Empirical Bayes for DE, per-sample means for QC/TF) whenever both cohorts have >= 3 distinct samples, and exploratory cell-level testing for single-slide lassos."
                  />
                </label>
                <select
                  value={testLevel}
                  onChange={(e) => setTestLevel(e.target.value)}
                  className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain"
                >
                  <option value="auto">
                    Auto (Sample-level if ≥3 samples/cohort)
                  </option>
                  <option value="sample">
                    Sample-level Replicates (≥3 samples required)
                  </option>
                  <option value="cell">
                    Cell-level (Exploratory / Single-slide)
                  </option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wide text-textMain flex items-center">
                  Continuous Metric Test (QC / Sig / LR)
                  <InfoTooltip
                    title="Continuous Metric Test"
                    what="Mann-Whitney U (Wilcoxon rank-sum) with rank-biserial correlation (r) is non-parametric and robust for right-skewed counts, areas, and zero-inflated LR scores. Welch's t-test with Cohen's d compares means directly."
                    lookFor="Effect sizes (|r| >= 0.3 or |d| >= 0.5 = medium/large) matter more than tiny p-values when cell counts are large."
                  />
                </label>
                <select
                  value={continuousTest}
                  onChange={(e) => setContinuousTest(e.target.value)}
                  className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain"
                >
                  <option value="mannwhitney">
                    Mann-Whitney U + Rank-biserial r (Recommended)
                  </option>
                  <option value="welch">
                    Welch&apos;s t-test + Cohen&apos;s d
                  </option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wide text-textMain flex items-center">
                  Overlapping Cells Handling
                  <InfoTooltip
                    title="Overlapping Cells"
                    what="Two-sample tests require independent groups. If Cohort A and Cohort B share cells (e.g., overlapping lassos or filters), excluding overlap restores statistical independence."
                    lookFor="Keep 'Exclude overlap' enabled for valid hypothesis tests."
                  />
                </label>
                <select
                  value={overlapMode}
                  onChange={(e) => setOverlapMode(e.target.value)}
                  className="border border-borderMain rounded px-2 h-8 text-xs bg-panel text-textMain"
                >
                  <option value="exclude">
                    Exclude overlapping cells (Recommended)
                  </option>
                  <option value="include">
                    Keep overlapping cells in both groups
                  </option>
                </select>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Error banner */}
      {overviewError && (
        <div className="bg-danger/10 border border-danger text-danger text-xs rounded-lg p-3">
          {overviewError}
        </div>
      )}

      {/* Summary KPI Strip */}
      {overview && (
        <>
          {overview.summary.overlap_cells > 0 && (
            <div
              className={`text-xs rounded-lg px-3.5 py-2 font-medium border ${
                overview.summary.overlap_mode === "exclude"
                  ? "bg-primary-light/60 border-primary/30 text-primary-dark"
                  : "bg-warning-light border-warning text-warning-dark"
              }`}
            >
              {overview.summary.overlap_mode === "exclude" ? (
                <>
                  <strong>
                    {overview.summary.overlap_cells.toLocaleString()}{" "}
                    overlapping cells
                  </strong>{" "}
                  were excluded from both cohorts prior to testing to maintain
                  statistical independence.
                </>
              ) : (
                <>
                  Warning: Cohort A and Cohort B share{" "}
                  <strong>
                    {overview.summary.overlap_cells.toLocaleString()}{" "}
                    overlapping cells
                  </strong>{" "}
                  counted in both groups — p-values violate independent-group
                  assumptions. Switch &ldquo;Overlapping Cells&rdquo; to Exclude
                  in Statistical Settings for valid inference.
                </>
              )}
            </div>
          )}

          {overview.summary.level_note && (
            <div className="bg-warning-light border border-warning text-warning-dark text-xs rounded-lg px-3.5 py-2">
              {overview.summary.level_note}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="bg-panel border border-borderLight rounded-lg p-3.5 shadow-sm border-l-4 border-l-[#2563eb]">
              <div className="text-[11px] font-bold uppercase text-textMuted truncate">
                A: {nameA}
              </div>
              <div className="text-2xl font-extrabold text-textMain mt-0.5">
                {overview.summary.cohort_a.n_cells.toLocaleString()}
                <span className="text-xs font-normal text-textMuted ml-1.5">
                  ({overview.summary.cohort_a.pct_total}%)
                </span>
              </div>
              <div className="text-[11px] text-textMuted mt-1">
                {overview.summary.cohort_a.n_samples} sample
                {overview.summary.cohort_a.n_samples !== 1 ? "s" : ""}
                {overview.summary.cohort_a.area != null
                  ? ` • ${fmtNum(overview.summary.cohort_a.area, 2)} ${overview.summary.cohort_a.area_unit}`
                  : ""}
                {overview.summary.cohort_a.density != null
                  ? ` (${fmtNum(overview.summary.cohort_a.density, 0)}/${overview.summary.cohort_a.area_unit})`
                  : ""}
              </div>
            </div>

            <div className="bg-panel border border-borderLight rounded-lg p-3.5 shadow-sm border-l-4 border-l-[#dc2626]">
              <div className="text-[11px] font-bold uppercase text-textMuted truncate">
                B: {nameB}
              </div>
              <div className="text-2xl font-extrabold text-textMain mt-0.5">
                {overview.summary.cohort_b.n_cells.toLocaleString()}
                <span className="text-xs font-normal text-textMuted ml-1.5">
                  ({overview.summary.cohort_b.pct_total}%)
                </span>
              </div>
              <div className="text-[11px] text-textMuted mt-1">
                {overview.summary.cohort_b.n_samples} sample
                {overview.summary.cohort_b.n_samples !== 1 ? "s" : ""}
                {overview.summary.cohort_b.area != null
                  ? ` • ${fmtNum(overview.summary.cohort_b.area, 2)} ${overview.summary.cohort_b.area_unit}`
                  : ""}
                {overview.summary.cohort_b.density != null
                  ? ` (${fmtNum(overview.summary.cohort_b.density, 0)}/${overview.summary.cohort_b.area_unit})`
                  : ""}
              </div>
            </div>

            <div className="bg-panel border border-borderLight rounded-lg p-3.5 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-textMuted flex items-center">
                Active Statistical Mode
                <InfoTooltip
                  title="Active Statistical Mode"
                  what={overview.methods?.composition_test}
                  lookFor={
                    isSampleLevel
                      ? "Sample-level replicate testing controls false positives across biological replicates."
                      : "Exploratory cell-level mode: rely primarily on effect sizes (Δ%, Log2FC, r, Cohen's d) rather than raw p-values."
                  }
                />
              </div>
              <div className="text-sm font-extrabold text-textMain mt-1">
                {isSampleLevel
                  ? "Sample-Level Replicates"
                  : "Cell-Level (Exploratory)"}
              </div>
              <div className="text-[11px] text-textMuted mt-1">
                {isSampleLevel
                  ? `propeller arcsin-√p • n=${overview.summary.cohort_a.n_samples} vs ${overview.summary.cohort_b.n_samples}`
                  : "Fisher / MWU • BH FDR"}
              </div>
            </div>

            <div className="bg-panel border border-borderLight rounded-lg p-3.5 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-textMuted">
                Global Composition (χ²)
              </div>
              <div className="text-lg font-extrabold text-textMain mt-0.5">
                {overview.composition.chi2 != null
                  ? `χ² = ${fmtNum(overview.composition.chi2, 1)}`
                  : "—"}
              </div>
              <div className="text-[11px] text-textMuted mt-1">
                p = {fmtPval(overview.composition.chi2_pval)} •{" "}
                {restrictCluster
                  ? `Within: ${restrictCluster}`
                  : `${overview.composition.rows.length} groups`}
              </div>
            </div>
          </div>

          {/* Sub-tab Navigation */}
          <div className="flex flex-wrap gap-1 border-b border-borderMain">
            {subtabs.map((tab) => {
              const active = activeSubtab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={tab.disabled}
                  onClick={() => setActiveSubtab(tab.id)}
                  className={`px-4 py-2 text-xs font-bold rounded-t border-b-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? "border-primary text-primary bg-panel"
                      : "border-transparent text-textMuted hover:text-textMain hover:bg-panel/60"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* ==================== SUBTAB 1: OVERVIEW & COMPOSITION ==================== */}
          {activeSubtab === "overview" && (
            <div className="flex flex-col gap-4">
              {overview.summary.same_col_as_filter && (
                <div className="bg-primary-light/60 border border-primary/30 text-primary-dark text-xs rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    You are comparing categories of{" "}
                    <strong>{overview.annotation_col}</strong> directly, so
                    composition by {overview.annotation_col} is 100% vs 100%.
                    Switch <strong>Annotation Column</strong> (e.g., to sample
                    or microenvironment) to see where these groups localize — or
                    explore <strong>QC</strong>, <strong>Signatures/LR</strong>,
                    and <strong>TF Activity</strong>.
                  </span>
                  {altGroupCol && (
                    <button
                      type="button"
                      onClick={() => {
                        setAnnotationCol(altGroupCol);
                        const body = buildRequestBody();
                        if (body) {
                          runComparison({
                            ...body,
                            annotation_col: altGroupCol,
                          });
                        }
                      }}
                      className="px-2.5 py-1 text-[11px] font-bold rounded bg-primary text-textInverse hover:bg-primary-dark cursor-pointer shrink-0"
                    >
                      Group by {altGroupCol}
                    </button>
                  )}
                </div>
              )}

              {overview.composition.rows.length === 0 ? (
                <div className="bg-panel border border-borderLight rounded-lg p-6 text-center text-xs text-textMuted">
                  One of the cohorts has 0 cells matching the selected filters.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {/* Side-by-side proportion bar chart */}
                    <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-bold text-textMain">
                          Cell-Type Proportions ({overview.annotation_col})
                        </h3>
                        <InfoTooltip
                          title="Cell-Type Proportions & Compositional Closure"
                          what="Percentage of cells belonging to each cluster in Cohort A vs. Cohort B. Because proportions always sum to 100%, a large expansion in one cell type mechanically reduces the percentage of others."
                          lookFor="Cross-check large % shifts against the Density (cells/mm²) column in the table below to distinguish true expansion from compositional closure."
                        />
                      </div>
                      <Plot
                        data={[
                          {
                            type: "bar",
                            name: nameA,
                            x: overview.composition.rows.map((r) => r.cluster),
                            y: overview.composition.rows.map((r) => r.pct_a),
                            marker: { color: COLOR_A },
                          },
                          {
                            type: "bar",
                            name: nameB,
                            x: overview.composition.rows.map((r) => r.cluster),
                            y: overview.composition.rows.map((r) => r.pct_b),
                            marker: { color: COLOR_B },
                          },
                        ]}
                        layout={{
                          barmode: "group",
                          height: 340,
                          margin: { l: 48, r: 16, t: 16, b: 95 },
                          paper_bgcolor: "transparent",
                          plot_bgcolor: "transparent",
                          yaxis: { title: "% of Cohort" },
                          xaxis: { tickangle: -35 },
                          legend: {
                            orientation: "h",
                            y: 1.12,
                            x: 0.5,
                            xanchor: "center",
                          },
                          font: { size: 11, color: themeColors.label },
                        }}
                        config={{ responsive: true, displayModeBar: false }}
                        style={{ width: "100%" }}
                      />
                    </div>

                    {/* Diverging enrichment bar chart (Delta %) */}
                    <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-bold text-textMain">
                          Enrichment Shift (Δ% = A − B)
                        </h3>
                        <InfoTooltip
                          title="Enrichment Shift Significance"
                          what={
                            isSampleLevel
                              ? "Tested across biological sample replicates using propeller arcsin-sqrt transformed Welch's t-test with BH FDR."
                              : "Exploratory cell-level 2x2 Fisher's exact test with BH FDR. Stars: * <0.05, ** <0.01, *** <0.001."
                          }
                          lookFor="Positive blue bars are enriched in Cohort A; negative red bars are enriched in Cohort B."
                        />
                      </div>
                      <Plot
                        data={[
                          {
                            type: "bar",
                            orientation: "h",
                            y: [...overview.composition.rows]
                              .slice(0, 18)
                              .reverse()
                              .map((r) => r.cluster),
                            x: [...overview.composition.rows]
                              .slice(0, 18)
                              .reverse()
                              .map((r) => r.diff_pct),
                            text: [...overview.composition.rows]
                              .slice(0, 18)
                              .reverse()
                              .map(
                                (r) =>
                                  `${r.diff_pct > 0 ? "+" : ""}${r.diff_pct}% (${sigBadge(r.padj)})`,
                              ),
                            textposition: "outside",
                            marker: {
                              color: [...overview.composition.rows]
                                .slice(0, 18)
                                .reverse()
                                .map((r) =>
                                  r.diff_pct >= 0 ? COLOR_A : COLOR_B,
                                ),
                            },
                          },
                        ]}
                        layout={{
                          height: 340,
                          margin: { l: 130, r: 72, t: 16, b: 40 },
                          paper_bgcolor: "transparent",
                          plot_bgcolor: "transparent",
                          xaxis: {
                            title: `← Enriched in B | Enriched in A → (Δ%)`,
                            zeroline: true,
                            zerolinewidth: 1.5,
                          },
                          font: { size: 11, color: themeColors.label },
                        }}
                        config={{ responsive: true, displayModeBar: false }}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>

                  {/* Full Composition Table */}
                  <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm overflow-x-auto">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <h3 className="text-sm font-bold text-textMain">
                        Composition &amp; Density Table
                      </h3>
                      <span className="text-[11px] text-textMuted">
                        {isSampleLevel
                          ? `Test: propeller arcsin-√p Welch t-test (n=${overview.summary.cohort_a.n_samples} vs ${overview.summary.cohort_b.n_samples} samples) • BH FDR`
                          : "Test: Cell-level 2×2 Fisher's exact (exploratory) • BH FDR"}
                      </span>
                    </div>
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-borderMain text-textMuted uppercase text-[11px]">
                          <th className="py-2 pr-3">Cluster</th>
                          <th className="py-2 px-2 text-right">
                            {isSampleLevel
                              ? "A Pooled % (Sample Mean ± SD)"
                              : "A Cells (%)"}
                          </th>
                          <th className="py-2 px-2 text-right">
                            {isSampleLevel
                              ? "B Pooled % (Sample Mean ± SD)"
                              : "B Cells (%)"}
                          </th>
                          <th className="py-2 px-2 text-right">Δ% (A−B)</th>
                          <th className="py-2 px-2 text-right">Log2 FC</th>
                          <th className="py-2 px-2 text-right">
                            Density A / B (/
                            {overview.summary.cohort_a.area_unit})
                          </th>
                          <th className="py-2 px-2 text-right">
                            {isSampleLevel ? "t-stat" : "Odds Ratio"}
                          </th>
                          <th className="py-2 pl-2 text-right">Adj. P (FDR)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.composition.rows.map((r, idx) => (
                          <tr
                            key={r.cluster}
                            className="border-b border-borderLight/70 hover:bg-app/60"
                          >
                            <td className="py-1.5 pr-3 font-semibold text-textMain flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: resolveCategoryColor(
                                    overview.annotation_col,
                                    r.cluster,
                                    customColors,
                                    idx,
                                  ),
                                }}
                              />
                              {r.cluster}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {isSampleLevel && r.sample_mean_a != null
                                ? `${r.pct_a}% (${r.sample_mean_a}±${r.sample_sd_a}%)`
                                : `${r.count_a.toLocaleString()} (${r.pct_a}%)`}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {isSampleLevel && r.sample_mean_b != null
                                ? `${r.pct_b}% (${r.sample_mean_b}±${r.sample_sd_b}%)`
                                : `${r.count_b.toLocaleString()} (${r.pct_b}%)`}
                            </td>
                            <td
                              className={`py-1.5 px-2 text-right font-mono font-bold ${
                                r.diff_pct > 0
                                  ? "text-[#2563eb]"
                                  : r.diff_pct < 0
                                    ? "text-[#dc2626]"
                                    : "text-textMuted"
                              }`}
                            >
                              {r.diff_pct > 0 ? "+" : ""}
                              {r.diff_pct}%
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {r.log2_fc > 0 ? "+" : ""}
                              {r.log2_fc}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono text-textMuted">
                              {r.density_a != null && r.density_b != null
                                ? `${fmtNum(r.density_a, 1)} / ${fmtNum(r.density_b, 1)}`
                                : "—"}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {r.stat_or_odds != null ? r.stat_or_odds : "∞"}
                            </td>
                            <td className="py-1.5 pl-2 text-right font-mono">
                              {fmtPval(r.padj)}{" "}
                              <span className="font-bold text-primary">
                                {sigBadge(r.padj)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== SUBTAB 2: QC & MORPHOMETRICS ==================== */}
          {activeSubtab === "qc" && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {overview.qc.map((m) => (
                  <div
                    key={m.metric}
                    className="bg-panel border border-borderLight rounded-lg p-3.5 shadow-sm flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-textMain">
                        {m.metric}
                      </span>
                      <span className="text-[11px] font-mono text-textMuted">
                        {m.effect_label}={fmtNum(m.effect_size, 2)} (
                        {effectMagnitude(m.effect_size, m.effect_label)}) • FDR:{" "}
                        {fmtPval(m.padj)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#2563eb] font-semibold">
                        A med: {fmtNum(m.median_a, 2)} (IQR {fmtNum(m.iqr_a, 2)}
                        )
                      </span>
                      <span className="text-[#dc2626] font-semibold">
                        B med: {fmtNum(m.median_b, 2)} (IQR {fmtNum(m.iqr_b, 2)}
                        )
                      </span>
                    </div>
                    {m.hist && (
                      <Plot
                        data={[
                          {
                            type: "scatter",
                            mode: "lines",
                            fill: "tozeroy",
                            name: nameA,
                            x: m.hist.centers,
                            y: m.hist.pct_a,
                            line: { color: COLOR_A, width: 2 },
                            fillcolor: "rgba(37, 99, 235, 0.18)",
                          },
                          {
                            type: "scatter",
                            mode: "lines",
                            fill: "tozeroy",
                            name: nameB,
                            x: m.hist.centers,
                            y: m.hist.pct_b,
                            line: { color: COLOR_B, width: 2 },
                            fillcolor: "rgba(220, 38, 38, 0.16)",
                          },
                        ]}
                        layout={{
                          height: 185,
                          margin: { l: 38, r: 10, t: 8, b: 30 },
                          paper_bgcolor: "transparent",
                          plot_bgcolor: "transparent",
                          showlegend: false,
                          yaxis: { title: "% cells", tickfont: { size: 9 } },
                          xaxis: { tickfont: { size: 9 } },
                        }}
                        config={{ responsive: true, displayModeBar: false }}
                        style={{ width: "100%" }}
                      />
                    )}
                  </div>
                ))}
              </div>

              {overview.morphometrics?.length > 0 && (
                <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm overflow-x-auto">
                  <h3 className="text-sm font-bold text-textMain mb-2">
                    Cell Morphometrics (Filtered from MuSpAn)
                  </h3>
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-borderMain text-textMuted uppercase text-[11px]">
                        <th className="py-2 pr-3">Metric</th>
                        <th className="py-2 px-2 text-right">
                          A Median (Mean)
                        </th>
                        <th className="py-2 px-2 text-right">
                          B Median (Mean)
                        </th>
                        <th className="py-2 px-2 text-right">Diff (A−B)</th>
                        <th className="py-2 px-2 text-right">
                          {effectColLabel}
                        </th>
                        <th className="py-2 pl-2 text-right">Adj. P (FDR)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.morphometrics.map((r) => (
                        <tr
                          key={r.metric}
                          className="border-b border-borderLight/70"
                        >
                          <td className="py-1.5 pr-3 font-semibold text-textMain">
                            {r.metric}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">
                            {fmtNum(r.median_a, 3)} ({fmtNum(r.mean_a, 3)})
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">
                            {fmtNum(r.median_b, 3)} ({fmtNum(r.mean_b, 3)})
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold">
                            {r.diff > 0 ? "+" : ""}
                            {fmtNum(r.diff, 3)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">
                            {fmtNum(r.effect_size, 3)}
                          </td>
                          <td className="py-1.5 pl-2 text-right font-mono">
                            {fmtPval(r.padj)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ==================== SUBTAB 3: SIGNATURES & SPATIAL LR ==================== */}
          {activeSubtab === "signatures" && (
            <div className="flex flex-col gap-4">
              {overview.signatures?.length > 0 && (
                <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-textMain">
                      Gene Signatures (Sig_*) — Ranked by |{effectColLabel}|
                    </h3>
                    <InfoTooltip
                      title="Gene Signature Comparison"
                      what={`Compares per-cell signature scores using ${overview.methods?.continuous_test} with BH FDR.`}
                      lookFor="Larger absolute effect size indicates stronger biological separation between Cohort A and Cohort B."
                    />
                  </div>
                  <Plot
                    data={[
                      {
                        type: "bar",
                        orientation: "h",
                        y: [...overview.signatures]
                          .slice(0, 20)
                          .reverse()
                          .map((r) => r.label),
                        x: [...overview.signatures]
                          .slice(0, 20)
                          .reverse()
                          .map((r) => r.effect_size),
                        marker: {
                          color: [...overview.signatures]
                            .slice(0, 20)
                            .reverse()
                            .map((r) =>
                              (r.effect_size ?? 0) >= 0 ? COLOR_A : COLOR_B,
                            ),
                        },
                      },
                    ]}
                    layout={{
                      height: Math.max(
                        240,
                        Math.min(20, overview.signatures.length) * 24 + 60,
                      ),
                      margin: { l: 170, r: 24, t: 10, b: 42 },
                      paper_bgcolor: "transparent",
                      plot_bgcolor: "transparent",
                      xaxis: {
                        title: `← Higher in B | Higher in A → (${effectColLabel})`,
                        zeroline: true,
                      },
                      font: { size: 11, color: themeColors.label },
                    }}
                    config={{ responsive: true, displayModeBar: false }}
                    style={{ width: "100%" }}
                  />
                </div>
              )}

              {overview.spatial_lr?.length > 0 && (
                <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-textMain mb-2">
                    Top Differential Spatial Ligand-Receptor Scores (LIANA LR_*)
                  </h3>
                  <div className="overflow-x-auto max-h-96">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-borderMain text-textMuted uppercase text-[11px]">
                          <th className="py-2 pr-3">Ligand → Receptor</th>
                          <th className="py-2 px-2 text-right">Mean A</th>
                          <th className="py-2 px-2 text-right">Mean B</th>
                          <th className="py-2 px-2 text-right">Diff (A−B)</th>
                          <th className="py-2 px-2 text-right">
                            {effectColLabel}
                          </th>
                          <th className="py-2 pl-2 text-right">Adj. P (FDR)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.spatial_lr.map((r) => (
                          <tr
                            key={r.metric}
                            className="border-b border-borderLight/70"
                          >
                            <td className="py-1.5 pr-3 font-semibold text-textMain">
                              {r.label}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {fmtNum(r.mean_a, 4)}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {fmtNum(r.mean_b, 4)}
                            </td>
                            <td
                              className={`py-1.5 px-2 text-right font-mono font-bold ${
                                r.diff >= 0
                                  ? "text-[#2563eb]"
                                  : "text-[#dc2626]"
                              }`}
                            >
                              {r.diff > 0 ? "+" : ""}
                              {fmtNum(r.diff, 4)}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {fmtNum(r.effect_size, 3)}
                            </td>
                            <td className="py-1.5 pl-2 text-right font-mono">
                              {fmtPval(r.padj)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {overview.spatial_ccc?.length > 0 && (
                <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm">
                  <h3 className="text-sm font-bold text-textMain mb-2">
                    Spatial CCC NMF Factors (CCC_*)
                  </h3>
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-borderMain text-textMuted uppercase text-[11px]">
                        <th className="py-2 pr-3">Factor</th>
                        <th className="py-2 px-2 text-right">Mean A</th>
                        <th className="py-2 px-2 text-right">Mean B</th>
                        <th className="py-2 px-2 text-right">Diff (A−B)</th>
                        <th className="py-2 px-2 text-right">
                          {effectColLabel}
                        </th>
                        <th className="py-2 pl-2 text-right">Adj. P (FDR)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.spatial_ccc.map((r) => (
                        <tr
                          key={r.metric}
                          className="border-b border-borderLight/70"
                        >
                          <td className="py-1.5 pr-3 font-semibold text-textMain">
                            {r.label}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">
                            {fmtNum(r.mean_a, 4)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">
                            {fmtNum(r.mean_b, 4)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold">
                            {r.diff > 0 ? "+" : ""}
                            {fmtNum(r.diff, 4)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">
                            {fmtNum(r.effect_size, 3)}
                          </td>
                          <td className="py-1.5 pl-2 text-right font-mono">
                            {fmtPval(r.padj)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ==================== SUBTAB 4: LIVE TF ACTIVITY ==================== */}
          {activeSubtab === "tf" && (
            <div className="flex flex-col gap-4">
              {tfLoading && (
                <div className="bg-panel border border-borderLight rounded-lg p-8 text-center text-xs text-textMuted">
                  Computing Welch&apos;s t-test &amp; Cohen&apos;s d across all
                  TF activity scores...
                </div>
              )}
              {tfError && (
                <div className="bg-danger/10 border border-danger text-danger text-xs rounded-lg p-3">
                  {tfError}
                </div>
              )}
              {tfData && !tfData.available && (
                <div className="bg-panel border border-borderLight rounded-lg p-6 text-center text-xs text-textMuted">
                  {tfData.reason}
                </div>
              )}
              {tfData?.available && (
                <>
                  <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <h3 className="text-sm font-bold text-textMain">
                          Top Differential Transcription Factors (
                          {tfData.total_tfs} scored • Source: {tfData.source})
                        </h3>
                        <p className="text-[11px] text-textMuted">
                          Ranked by scale-free Cohen&apos;s d (
                          {tfData.effective_test_level === "sample"
                            ? `Sample-level means: n=${tfData.n_samples_a} vs ${tfData.n_samples_b} samples`
                            : `Cell-level Welch t-test: n=${tfData.n_a.toLocaleString()} vs ${tfData.n_b.toLocaleString()} cells`}
                          ). Positive = higher in {nameA}; Negative = higher in{" "}
                          {nameB}.
                        </p>
                      </div>
                      <InfoTooltip
                        title="Live TF Activity Comparison"
                        what="Welch's t-test + pooled Cohen's d with Benjamini-Hochberg FDR across DecoupleR ULM activity scores. Ranking by Cohen's d prevents huge cell counts from exaggerating tiny shifts."
                        lookFor="|d| >= 0.5 indicates a medium-to-large shift in TF activity; |d| >= 0.8 indicates a strong shift."
                      />
                    </div>
                    <Plot
                      data={[
                        {
                          type: "bar",
                          orientation: "h",
                          y: topDivergingTfs.map((r) => r.tf),
                          x: topDivergingTfs.map((r) => r.effect_size),
                          customdata: topDivergingTfs.map((r) => [
                            r.t_stat,
                            fmtPval(r.padj),
                          ]),
                          marker: {
                            color: topDivergingTfs.map((r) =>
                              (r.effect_size ?? 0) >= 0 ? COLOR_A : COLOR_B,
                            ),
                          },
                          hovertemplate:
                            "<b>%{y}</b><br>Cohen's d: %{x:.3f}<br>t-stat: %{customdata[0]:.2f}<br>Adj. P: %{customdata[1]}<extra></extra>",
                        },
                      ]}
                      layout={{
                        height: Math.max(320, topDivergingTfs.length * 22 + 60),
                        margin: { l: 110, r: 24, t: 10, b: 42 },
                        paper_bgcolor: "transparent",
                        plot_bgcolor: "transparent",
                        xaxis: {
                          title: `← Higher in ${nameB} | Higher in ${nameA} → (Cohen's d)`,
                          zeroline: true,
                          zerolinewidth: 1.5,
                        },
                        font: { size: 11, color: themeColors.label },
                      }}
                      config={{ responsive: true, displayModeBar: false }}
                      style={{ width: "100%" }}
                    />
                  </div>

                  <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-bold text-textMain">
                        All Transcription Factors ({filteredTfRows.length})
                      </h3>
                      <input
                        type="text"
                        value={tfSearch}
                        onChange={(e) => setTfSearch(e.target.value)}
                        placeholder="Filter TF name (e.g. STAT3, NFKB1)..."
                        className="text-xs border border-borderMain rounded px-2.5 h-8 w-64 bg-panel text-textMain outline-none focus:border-primary"
                      />
                    </div>
                    <div className="overflow-x-auto max-h-80">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="border-b border-borderMain text-textMuted uppercase text-[11px]">
                            <th className="py-2 pr-3">TF</th>
                            <th className="py-2 px-2 text-right">Mean A</th>
                            <th className="py-2 px-2 text-right">Mean B</th>
                            <th className="py-2 px-2 text-right">Diff (A−B)</th>
                            <th className="py-2 px-2 text-right">
                              Cohen&apos;s d
                            </th>
                            <th className="py-2 px-2 text-right">t-stat</th>
                            <th className="py-2 pl-2 text-right">
                              Adj. P (FDR)
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredTfRows.slice(0, 100).map((r) => (
                            <tr
                              key={r.tf}
                              className="border-b border-borderLight/70 hover:bg-app/60"
                            >
                              <td className="py-1.5 pr-3 font-bold text-textMain">
                                {r.tf}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono">
                                {fmtNum(r.mean_a, 3)}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono">
                                {fmtNum(r.mean_b, 3)}
                              </td>
                              <td
                                className={`py-1.5 px-2 text-right font-mono font-bold ${
                                  (r.diff ?? 0) >= 0
                                    ? "text-[#2563eb]"
                                    : "text-[#dc2626]"
                                }`}
                              >
                                {(r.diff ?? 0) > 0 ? "+" : ""}
                                {fmtNum(r.diff, 3)}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono font-semibold">
                                {fmtNum(r.effect_size, 3)}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono text-textMuted">
                                {fmtNum(r.t_stat, 2)}
                              </td>
                              <td className="py-1.5 pl-2 text-right font-mono">
                                {fmtPval(r.padj)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== SUBTAB 5: EXPLORATORY DE (ON-DEMAND) ==================== */}
          {activeSubtab === "de" && (
            <ExploratoryDEPanel
              nameA={nameA}
              nameB={nameB}
              deData={deData}
              deLoading={deLoading}
              deError={deError}
              geneScope={deGeneScope}
              setGeneScope={setDeGeneScope}
              minPct={deMinPct}
              setMinPct={setDeMinPct}
              onRunDe={loadDeComparison}
              restrictCluster={restrictCluster}
            />
          )}

          {/* ==================== METHODS & PARAMETERS SUMMARY CARD ==================== */}
          {overview.methods && (
            <div className="bg-panel border border-borderLight rounded-lg p-4 shadow-sm flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-textMain">
                    Methods &amp; Parameters Used (Full Reproducibility)
                  </h3>
                  <p className="text-[11px] text-textMuted">
                    Every statistical test, correction, and parameter active in
                    this comparison is listed explicitly below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyMethods}
                  className="px-3 py-1.5 text-xs font-semibold rounded border border-borderMain bg-app text-textMain hover:border-primary hover:text-primary cursor-pointer"
                >
                  {copiedMethods ? "✓ Copied!" : "Copy Methods Text"}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-[11px] border-t border-borderLight pt-2.5">
                <div>
                  <span className="font-bold text-textMain">Composition: </span>
                  <span className="text-textMuted">
                    {overview.methods.composition_test} (log2FC pseudocount:{" "}
                    {overview.methods.lfc_pseudocount_pct}%)
                  </span>
                </div>
                <div>
                  <span className="font-bold text-textMain">
                    QC / Signatures / LR / Morphometrics:{" "}
                  </span>
                  <span className="text-textMuted">
                    {overview.methods.continuous_test}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-textMain">TF Activity: </span>
                  <span className="text-textMuted">
                    {overview.methods.tf_test}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-textMain">
                    Multiple Testing:{" "}
                  </span>
                  <span className="text-textMuted">
                    {overview.methods.fdr_method}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-textMain">
                    Area &amp; Density:{" "}
                  </span>
                  <span className="text-textMuted">
                    {overview.methods.area_method}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-textMain">
                    Overlap &amp; Histograms:{" "}
                  </span>
                  <span className="text-textMuted">
                    {overview.methods.overlap_handling} •{" "}
                    {overview.methods.histogram_bins}
                  </span>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
