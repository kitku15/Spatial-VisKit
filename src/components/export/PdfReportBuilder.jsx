"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { API_BASE_URL } from "../../config/config";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Maximize2,
  Pin,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import CardHeader from "../ui/CardHeader";
import ToolbarActionButton from "../ui/ToolbarActionButton";
import { useDataset, useViewer } from "../../providers/viewerContext";
import { useReport } from "../../providers/reportContext";
import { useCohorts } from "../../providers/cohortContext";
import { useSelections } from "../../providers/selectionContext";
import {
  useAuxCsvQuery,
  useAuxJsonQuery,
  useCompositionQuery,
  useQcSummaryQuery,
  useSpatialCccSummaryQuery,
} from "../../hooks/useDatasetQueries";
import { generateSummaryPdfReport } from "../../utils/reportPdfBuilder";
import {
  buildUnifiedProvenance,
  extractAllowedTomlProvenance,
} from "../../utils/pipelineProvenance";
import {
  generateMethodsSummary,
  getSectionFootnote,
} from "../../constants/methodCatalog";

const COLORMAP_CSS = {
  plasma: "linear-gradient(to right, #24293d, #8c1f8f, #e85770, #fce361)",
  viridis: "linear-gradient(to right, #24293d, #36618c, #29ad85, #f5e638)",
  magma: "linear-gradient(to right, #1f2433, #802475, #eb5c47, #fcf0b8)",
  diverging: "linear-gradient(to right, #56a8f5, #64748b, #ff8a3d)",
};

const PRESETS = [
  {
    id: "quick",
    label: "Quick Overview",
    desc: "Cover, Methods, QC, Composition & Pins",
    sections: {
      cover: true,
      methods: true,
      cohorts: false,
      qc: true,
      composition: true,
      markers: false,
      conditionsDe: false,
      gsea: false,
      ccc: false,
      pinned: true,
      reproAppendix: false,
    },
  },
  {
    id: "condition",
    label: "Condition Comparison",
    desc: "Methods, Composition, DE, GSEA, CCC & Pins",
    sections: {
      cover: true,
      methods: true,
      cohorts: false,
      qc: false,
      composition: true,
      markers: false,
      conditionsDe: true,
      gsea: true,
      ccc: true,
      pinned: true,
      reproAppendix: true,
    },
  },
  {
    id: "full",
    label: "Full Report",
    desc: "All sections, Methods & Appendix + Pins",
    sections: {
      cover: true,
      methods: true,
      cohorts: false,
      qc: true,
      composition: true,
      markers: true,
      conditionsDe: true,
      gsea: true,
      ccc: true,
      pinned: true,
      reproAppendix: true,
    },
  },
];

function PreviewLegend({ legend }) {
  if (!legend) return null;
  if (legend.type === "multi" && Array.isArray(legend.subLegends)) {
    return (
      <div className="space-y-1.5 mt-2">
        {legend.subLegends.map((sub, i) => (
          <PreviewLegend key={i} legend={sub} />
        ))}
      </div>
    );
  }
  if (legend.type === "colorbar") {
    return (
      <div className="mt-2 rounded-md border border-borderLight bg-app/70 px-3 py-2 flex flex-wrap items-center gap-3 text-[11px]">
        <span className="font-bold text-textMain">
          {legend.title || "Color Scale"}
        </span>
        <span className="text-textMuted font-mono text-[10px]">
          {legend.min ?? "0"}
        </span>
        <span
          className="h-2.5 w-28 rounded-full border border-borderMain inline-block"
          style={{
            background: COLORMAP_CSS[legend.colormap] || COLORMAP_CSS.plasma,
          }}
        />
        <span className="text-textMuted font-mono text-[10px]">
          {legend.max ?? "High"}
        </span>
      </div>
    );
  }
  if (
    (legend.type === "categorical" || legend.type === "channels") &&
    Array.isArray(legend.items) &&
    legend.items.length > 0
  ) {
    const shown = legend.items.slice(0, 36);
    return (
      <div className="mt-2 rounded-md border border-borderLight bg-app/70 px-3 py-2 space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-textMuted">
          {legend.title || "Legend"}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {shown.map((item, idx) => (
            <span
              key={`${item.label}_${idx}`}
              className="inline-flex items-center gap-1.5 text-[11px] text-textMain"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                style={{ backgroundColor: item.color || "#94a3b8" }}
              />
              <span className="font-medium">{item.label}</span>
              {item.detail && (
                <span className="text-[10px] font-mono text-textMuted">
                  {item.detail}
                </span>
              )}
            </span>
          ))}
          {legend.items.length > 36 && (
            <span className="text-[10px] italic text-textMuted">
              +{legend.items.length - 36} more
            </span>
          )}
        </div>
      </div>
    );
  }
  return null;
}

export default function PdfReportBuilder({ schema }) {
  const { dataUrl, configB64, appTitle, appMode } = useDataset();
  const { meta } = useViewer();
  const { cohorts: savedCohorts } = useCohorts();
  const { selections: savedSelections } = useSelections();
  const {
    pinnedFigures,
    reportMeta,
    updateReportMeta,
    removePin,
    movePin,
    updatePinCaption,
    updatePinTitle,
    clearPins,
  } = useReport();

  const [isGenerating, setIsGenerating] = useState(false);
  const [genMessage, setGenMessage] = useState(null);
  const [tomlError, setTomlError] = useState("");
  const [openNoteKey, setOpenNoteKey] = useState(null);
  const [previewExpanded, setPreviewExpanded] = useState(false);

  const datasetConfig = useMemo(
    () => meta?.datasetConfig || {},
    [meta?.datasetConfig],
  );
  const enabled = reportMeta.enabledSections;

  // ── Auto-Fetched Cached Data & Provenance Queries ─────────────────────────
  const { data: pipelineManifest } = useAuxJsonQuery(
    dataUrl,
    "aux_data/pipeline_manifest.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: qcSummary, isLoading: loadingQc } = useQcSummaryQuery(
    dataUrl,
    "All",
    configB64,
    { enabled: Boolean(dataUrl) },
  );
  const { data: qcThresholds } = useAuxJsonQuery(
    dataUrl,
    "aux_data/qc/qc_thresholds.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: qcHistograms } = useAuxJsonQuery(
    dataUrl,
    "aux_data/qc/qc_histograms.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: tfHeatmap } = useAuxJsonQuery(
    dataUrl,
    "aux_data/tf_heatmap_data.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: sigMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/signature_metadata.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: causalMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/causal_ccc/causal_metadata.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: compositionData, isLoading: loadingComp } = useCompositionQuery(
    dataUrl,
    configB64,
  );
  const { data: deMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/de_analysis/de_metadata.json",
    { enabled: Boolean(dataUrl), retry: false },
  );

  const primaryDeAnn = useMemo(() => {
    if (!deMeta || typeof deMeta !== "object") return "";
    const keys = Object.keys(deMeta);
    const target = datasetConfig?.primary_annotation || "";
    if (target) {
      if (keys.includes(target)) return target;
      const lower = target.toLowerCase();
      const ciMatch = keys.find((k) => k.toLowerCase() === lower);
      if (ciMatch) return ciMatch;
      const norm = lower.replace(/[^a-z0-9]/g, "");
      const partial = keys.find((k) =>
        k.toLowerCase().replace(/[^a-z0-9]/g, "").includes(norm),
      );
      if (partial) return partial;
    }
    return keys[0] || "";
  }, [deMeta, datasetConfig]);

  const { data: topDeCsv } = useAuxCsvQuery(
    dataUrl,
    primaryDeAnn ? `aux_data/de_analysis/top_DEgenes_${primaryDeAnn}.csv` : "",
    { enabled: Boolean(dataUrl && primaryDeAnn), retry: false },
  );

  const { data: condDeMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/conditions_de_analysis/conditions_de_metadata.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: gseaMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/gsea/gsea_metadata.json",
    { enabled: Boolean(dataUrl), retry: false },
  );

  // Detect condition/treatment column for Study Design & Differential Abundance
  const treatmentCol = useMemo(() => {
    const allCounts = compositionData?.All_All;
    if (!allCounts || typeof allCounts !== "object") return "";
    const candidates = [
      condDeMeta?.config?.treatment_col,
      pipelineManifest?.parameters?.de_gsea?.treatment_col,
      "DiseaseType",
      "Condition",
      "condition",
      "Treatment",
      "treatment",
      "Status",
      "status",
      "Group",
      "group",
    ].filter(Boolean);
    for (const c of candidates) {
      if (allCounts[c] && Object.keys(allCounts[c]).length >= 2) return c;
    }
    return "";
  }, [compositionData, condDeMeta, pipelineManifest]);

  // Study Design / Condition Breakdown (Page 1)
  const studyDesignSection = useMemo(() => {
    const allCounts = compositionData?.All_All;
    if (!treatmentCol || !allCounts?.[treatmentCol]) return { available: false };
    const condMap = allCounts[treatmentCol];
    const total = Object.values(condMap).reduce((s, v) => s + (Number(v) || 0), 0);

    // Count samples per condition from per-sample composition keys (exclude All_All & *_All)
    const sampleSets = {};
    for (const [scopeKey, scopeObj] of Object.entries(compositionData || {})) {
      if (scopeKey === "All_All" || scopeKey.endsWith("_All")) continue;
      const condCounts = scopeObj?.[treatmentCol];
      if (!condCounts || typeof condCounts !== "object") continue;
      // Assign sample to its dominant condition
      let bestCond = null;
      let bestN = 0;
      for (const [k, v] of Object.entries(condCounts)) {
        const n = Number(v) || 0;
        if (n > bestN) {
          bestN = n;
          bestCond = k;
        }
      }
      if (bestCond) {
        if (!sampleSets[bestCond]) sampleSets[bestCond] = new Set();
        sampleSets[bestCond].add(scopeKey);
      }
    }

    const rows = Object.entries(condMap)
      .map(([condition, count]) => ({
        condition,
        samples: sampleSets[condition]?.size ?? null,
        cells: Number(count) || 0,
        pct: total > 0 ? (100 * (Number(count) || 0)) / total : 0,
      }))
      .filter((r) => r.cells > 0)
      .sort((a, b) => b.cells - a.cells);

    return {
      available: rows.length >= 2,
      col: treatmentCol,
      rows,
    };
  }, [compositionData, treatmentCol]);

  // Pick primary condition comparison (Ref vs Test) for Differential Abundance
  const primaryDiffPair = useMemo(() => {
    const rows = studyDesignSection?.rows;
    if (!studyDesignSection?.available || !Array.isArray(rows) || rows.length < 2) {
      return null;
    }
    const availableConds = new Set(rows.map((r) => r.condition));
    const compsObj = condDeMeta?.comparisons;
    const metaComps = compsObj
      ? Array.from(new Set(Object.values(compsObj).flat()))
      : [];
    for (const comp of metaComps) {
      const parts = String(comp).split(/_vs_|\s+vs\s+/i);
      if (
        parts.length === 2 &&
        availableConds.has(parts[0]) &&
        availableConds.has(parts[1])
      ) {
        return {
          test: parts[0],
          ref: parts[1],
          label: `${parts[0]} vs ${parts[1]}`,
        };
      }
    }
    const conds = rows.map((r) => r.condition);
    const refCond =
      conds.find((c) => /healthy|control|normal|ctrl/i.test(c)) || conds[1];
    const testCond = conds.find((c) => c !== refCond) || conds[0];
    if (!refCond || !testCond || refCond === testCond) return null;
    return { test: testCond, ref: refCond, label: `${testCond} vs ${refCond}` };
  }, [studyDesignSection, condDeMeta?.comparisons]);

  const activeCompAnnotation = useMemo(() => {
    const allCounts = compositionData?.All_All;
    if (!allCounts || typeof allCounts !== "object") return "";
    return (
      (datasetConfig?.primary_annotation &&
        allCounts[datasetConfig.primary_annotation] &&
        datasetConfig.primary_annotation) ||
      Object.keys(allCounts)[0] ||
      ""
    );
  }, [compositionData, datasetConfig]);

  // Fetch Top Differential Abundance Shifts (Page 2)
  const { data: diffAbundanceRaw } = useQuery({
    queryKey: [
      "reportDiffAbundance",
      dataUrl,
      treatmentCol,
      primaryDiffPair?.ref,
      primaryDiffPair?.test,
      activeCompAnnotation,
      datasetConfig?.sample_col || "",
      configB64 || "",
    ],
    enabled: Boolean(
      dataUrl &&
        treatmentCol &&
        primaryDiffPair &&
        activeCompAnnotation &&
        enabled.composition,
    ),
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const params = new URLSearchParams({
        data_url: dataUrl,
        group_col: treatmentCol,
        group_a: primaryDiffPair.ref,
        group_b: primaryDiffPair.test,
        breakdown_col: activeCompAnnotation,
        replicate_col: datasetConfig?.sample_col || "",
      });
      if (configB64) params.set("config_b64", configB64);
      const res = await fetch(`${API_BASE_URL}/api/composition/diff_abundance?${params}`);
      if (!res.ok) return null;
      return res.json();
    },
  });

  const diffAbundanceSection = useMemo(() => {
    const rawRows = Array.isArray(diffAbundanceRaw?.rows)
      ? diffAbundanceRaw.rows
      : [];
    if (rawRows.length === 0 || !primaryDiffPair) return { available: false };
    const topRows = rawRows
      .filter((r) => Number.isFinite(r.log2_fc))
      .slice(0, 6)
      .map((r) => ({
        cluster: r.cluster,
        comparison: primaryDiffPair.label,
        log2fc: Number(r.log2_fc),
        padj:
          r.rep_fdr != null && Number.isFinite(r.rep_fdr)
            ? Number(r.rep_fdr)
            : Number(r.fdr ?? 1),
        testType: r.rep_fdr != null ? "MWU" : "Fisher",
      }));
    return {
      available: topRows.length > 0,
      comparison: primaryDiffPair.label,
      totalCount: rawRows.length,
      rows: topRows,
    };
  }, [diffAbundanceRaw, primaryDiffPair]);

  // Fetch real Condition DE significant DEG counts (Page 3)
  const { data: condDeDetails } = useQuery({
    queryKey: ["reportCondDeDetails", dataUrl, condDeMeta?.comparisons],
    enabled: Boolean(dataUrl && condDeMeta?.comparisons && enabled.conditionsDe),
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const compsMap = condDeMeta.comparisons || {};
      const tasks = [];
      for (const [ct, compList] of Object.entries(compsMap)) {
        for (const comp of compList || []) {
          tasks.push({ ct, comp });
        }
      }
      // Sample up to 14 celltype-comparison pairs across distinct comparisons
      const byComp = new Map();
      for (const t of tasks) {
        if (!byComp.has(t.comp)) byComp.set(t.comp, []);
        byComp.get(t.comp).push(t);
      }
      const selected = [];
      let round = 0;
      while (selected.length < 14 && round < 10) {
        let added = false;
        for (const arr of byComp.values()) {
          if (arr[round] && selected.length < 14) {
            selected.push(arr[round]);
            added = true;
          }
        }
        if (!added) break;
        round++;
      }

      const base = dataUrl.replace(/\/$/, "");
      const results = await Promise.allSettled(
        selected.map(async ({ ct, comp }) => {
          const res = await fetch(
            `${base}/aux_data/conditions_de_analysis/${encodeURIComponent(ct)}_comparison_${encodeURIComponent(comp)}.json`,
          );
          if (!res.ok) return null;
          const json = await res.json();
          const names = json?.names || [];
          const logfc = json?.logfc || [];
          const pvals = json?.pvals || [];
          let up = 0;
          let down = 0;
          const sigGenes = [];
          for (let i = 0; i < names.length; i++) {
            const p = Number(pvals[i]);
            const fc = Number(logfc[i]);
            if (Number.isFinite(p) && p < 0.05 && Number.isFinite(fc)) {
              if (fc > 0) up++;
              else if (fc < 0) down++;
              sigGenes.push({ name: names[i], absFc: Math.abs(fc) });
            }
          }
          sigGenes.sort((a, b) => b.absFc - a.absFc);
          return {
            comparison: String(comp).replace(/_vs_/g, " vs "),
            cellType: ct,
            up,
            down,
            total: up + down,
            topGenes: sigGenes
              .slice(0, 3)
              .map((g) => g.name)
              .join(", "),
          };
        }),
      );
      return results
        .filter((r) => r.status === "fulfilled" && r.value)
        .map((r) => r.value)
        .sort((a, b) => b.total - a.total);
    },
  });

  // Fetch real Top Enriched GSEA Pathways across top cell types & comparisons (Page 3)
  const { data: gseaPooledRows } = useQuery({
    queryKey: ["reportGseaPooled", dataUrl, gseaMeta],
    enabled: Boolean(dataUrl && gseaMeta?.databases?.length && enabled.gsea),
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const db = gseaMeta.databases[0];
      const cts = (gseaMeta.celltypes || []).slice(0, 4);
      const compsByCt = gseaMeta.comparisons || {};
      const tasks = [];
      for (const ct of cts) {
        const compList = Array.isArray(compsByCt)
          ? compsByCt
          : compsByCt[ct] || [];
        for (const comp of compList.slice(0, 2)) {
          if (tasks.length < 8) tasks.push({ ct, comp, db });
        }
      }
      const base = dataUrl.replace(/\/$/, "");
      const results = await Promise.allSettled(
        tasks.map(async ({ ct, comp, db: dbName }) => {
          const res = await fetch(
            `${base}/aux_data/gsea/precomputed/${encodeURIComponent(ct)}_${encodeURIComponent(comp)}_${encodeURIComponent(dbName)}.json`,
          );
          if (!res.ok) return [];
          const json = await res.json();
          const table = Array.isArray(json?.table) ? json.table : [];
          return table.map((r) => ({
            comparison: String(comp).replace(/_vs_/g, " vs "),
            cellType: ct,
            term: r.Term || r.term || "",
            nes: Number(r.NES ?? 0),
            fdr: Number(r["FDR q-val"] ?? r.fdr ?? 1),
          }));
        }),
      );
      const pooled = results
        .filter((r) => r.status === "fulfilled")
        .flatMap((r) => r.value)
        .filter((r) => r.term && Number.isFinite(r.nes));
      pooled.sort((a, b) => Math.abs(b.nes) - Math.abs(a.nes));
      return pooled.slice(0, 8);
    },
  });

  const { data: cpdbEdges } = useAuxJsonQuery(
    dataUrl,
    "aux_data/cpdb_edges.json",
    { enabled: Boolean(dataUrl), retry: false },
  );
  const { data: spatialCccSummary } = useSpatialCccSummaryQuery(
    dataUrl,
    "All",
    "All",
    configB64,
  );

  // ── Assemble Structured Section Payloads ──────────────────────────────────
  const datasetInfo = useMemo(() => {
    const hierarchy = datasetConfig?.hierarchy || {};
    const slides = Object.keys(hierarchy).filter((k) => k !== "All");
    const samples = Array.from(
      new Set(Object.values(hierarchy).flat().filter((s) => s && s !== "All")),
    );
    const totalCells =
      schema?.total_cells ||
      qcSummary?.total_cells ||
      qcSummary?.metrics?.total_counts?.n ||
      null;
    const totalGenes =
      schema?.total_genes ||
      schema?.n_genes ||
      datasetConfig?.n_genes ||
      pipelineManifest?.attrition?.filtered_genes ||
      null;
    return {
      title:
        appTitle ||
        datasetConfig?.zarr_filename
          ?.replace(/^adata_/, "")
          .replace(/_web\.zarr$/, "") ||
        "Active Dataset",
      appMode: appMode || "full",
      totalCells,
      totalGenes,
      slideCount: slides.length || 1,
      sampleCount: samples.length || 1,
    };
  }, [datasetConfig, schema, qcSummary, pipelineManifest, appTitle, appMode]);

  const reproInfo = useMemo(
    () => ({
      primaryAnnotation: datasetConfig?.primary_annotation || "",
      n: meta?.appliedN || "",
      r: meta?.appliedR || "",
      embedding: (meta?.appliedEmbedding || "obsm/X_umap").replace(/^obsm\//, ""),
      spatialKey: datasetConfig?.spatial_key || "global",
    }),
    [datasetConfig, meta],
  );

  const combinedCohorts = useMemo(() => {
    const list = [
      ...(savedCohorts || []).map((c) => ({
        name: c.name,
        type: c.type || "Saved Cohort",
        count: c.count,
      })),
      ...(savedSelections || [])
        .filter((s) => s.cellIds?.length > 0)
        .map((s) => ({
          name: s.name,
          type: "Lasso ROI",
          count: s.cellIds.length,
        })),
    ];
    return list;
  }, [savedCohorts, savedSelections]);

  const qcSection = useMemo(() => {
    const m = qcSummary?.metrics;
    const tAll = qcThresholds?.All || qcThresholds || null;
    if (!m && !tAll) return { available: false, loading: loadingQc };
    const kpis = [];
    if (m?.total_counts?.median != null) {
      kpis.push({
        label: "Median Counts",
        value: Math.round(m.total_counts.median).toLocaleString("en-US"),
      });
    }
    if (m?.n_genes?.median != null) {
      kpis.push({
        label: "Median Genes",
        value: Math.round(m.n_genes.median).toLocaleString("en-US"),
      });
    }
    if (m?.pct_control?.mean != null) {
      kpis.push({
        label: "Mean Control %",
        value: `${Number(m.pct_control.mean).toFixed(2)}%`,
      });
    }
    if (m?.transcript_density_100um2?.median != null) {
      kpis.push({
        label: "Tx Density (/100 µm²)",
        value: Number(m.transcript_density_100um2.median).toFixed(1),
      });
    }
    const rows = [];
    if (tAll) {
      if (tAll.threshold_method) {
        rows.push(["Threshold Method", String(tAll.threshold_method).toUpperCase()]);
      }
      if (tAll.min_counts != null) rows.push(["Min Counts", String(tAll.min_counts)]);
      if (tAll.min_genes != null) rows.push(["Min Genes", String(tAll.min_genes)]);
      if (tAll.min_area != null) rows.push(["Min Cell Area", String(tAll.min_area)]);
      if (tAll.max_area != null) rows.push(["Max Cell Area", String(tAll.max_area)]);
      if (tAll.by_sample && typeof tAll.by_sample === "object") {
        rows.push([
          "Per-Sample MAD Profiles",
          `${Object.keys(tAll.by_sample).length} samples`,
        ]);
      }
    }
    return { available: kpis.length > 0 || rows.length > 0, kpis, rows };
  }, [qcSummary, qcThresholds, loadingQc]);

  const compositionSection = useMemo(() => {
    const allCounts = compositionData?.All_All;
    if (!allCounts || typeof allCounts !== "object") {
      return { available: false, loading: loadingComp };
    }
    const col =
      (datasetConfig?.primary_annotation &&
        allCounts[datasetConfig.primary_annotation] &&
        datasetConfig.primary_annotation) ||
      Object.keys(allCounts)[0];
    const countsObj = col ? allCounts[col] : null;
    if (!countsObj) return { available: false, loading: loadingComp };
    const entries = Object.entries(countsObj)
      .map(([name, count]) => ({ name, count: Number(count) || 0 }))
      .sort((a, b) => b.count - a.count);
    const total = entries.reduce((s, e) => s + e.count, 0);
    const rows = entries.map((e) => ({
      ...e,
      pct: total > 0 ? (100 * e.count) / total : 0,
    }));
    return {
      available: rows.length > 0,
      annotation: col,
      kpis: [
        { label: "Annotation", value: col },
        { label: "Total Cells", value: total.toLocaleString("en-US") },
        { label: "Cell Types", value: String(rows.length) },
        {
          label: "Largest Group",
          value: rows[0] ? `${rows[0].name} (${rows[0].pct.toFixed(1)}%)` : "-",
        },
      ],
      rows,
    };
  }, [compositionData, datasetConfig, loadingComp]);

  const markersSection = useMemo(() => {
    if (!Array.isArray(topDeCsv) || topDeCsv.length === 0) {
      return { available: false };
    }
    const cleanGeneList = (raw) => {
      if (Array.isArray(raw)) return raw.filter(Boolean).join(", ");
      const s = String(raw || "").trim();
      if (!s || s === "[]") return "";
      if (s.startsWith("[") && s.endsWith("]")) {
        return s
          .slice(1, -1)
          .split(",")
          .map((g) => g.trim().replace(/^['"]|['"]$/g, ""))
          .filter(Boolean)
          .join(", ");
      }
      return s;
    };
    const rows = topDeCsv
      .map((r) => ({
        cluster: r["Cluster Name"] || r.cluster || r.Cluster || "",
        genes: cleanGeneList(r["Top Genes"] || r.genes || r.Genes || ""),
      }))
      .filter((r) => r.cluster && r.genes);
    return {
      available: rows.length > 0,
      annotation: primaryDeAnn,
      matchesPrimary:
        Boolean(datasetConfig?.primary_annotation) &&
        primaryDeAnn === datasetConfig.primary_annotation,
      totalCount: rows.length,
      rows,
    };
  }, [topDeCsv, primaryDeAnn, datasetConfig]);

  const conditionsDeSection = useMemo(() => {
    const comps = condDeMeta?.comparisons;
    if (!comps || typeof comps !== "object") return { available: false };
    const cellTypes = Object.keys(comps);
    const compCountMap = new Map();
    for (const ct of cellTypes) {
      for (const comp of comps[ct] || []) {
        compCountMap.set(comp, (compCountMap.get(comp) || 0) + 1);
      }
    }
    const compRows = Array.from(compCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([comparison, count]) => ({
        comparison: String(comparison).replace(/_vs_/g, " vs "),
        cellTypeCount: count,
      }));
    return {
      available: cellTypes.length > 0,
      kpis: [
        { label: "DE Cell Types", value: cellTypes.length.toLocaleString("en-US") },
        { label: "Comparisons", value: compRows.length.toLocaleString("en-US") },
      ],
      rows: compRows,
      degRows: Array.isArray(condDeDetails) ? condDeDetails.slice(0, 8) : [],
    };
  }, [condDeMeta, condDeDetails]);

  const gseaSection = useMemo(() => {
    const rows = Array.isArray(gseaPooledRows) ? gseaPooledRows : [];
    if (!gseaMeta && rows.length === 0) return { available: false };
    return {
      available: rows.length > 0,
      database: gseaMeta?.databases?.[0] || "",
      kpis: [
        {
          label: "GSEA Databases",
          value: String(gseaMeta?.databases?.length || 1),
        },
        {
          label: "Top Enriched",
          value: rows.length.toLocaleString("en-US"),
        },
      ],
      rows,
    };
  }, [gseaMeta, gseaPooledRows]);

  const cccSection = useMemo(() => {
    const spatialRows = Array.isArray(spatialCccSummary?.items)
      ? spatialCccSummary.items.slice(0, 8)
      : [];
    const cpdbRows = Array.isArray(cpdbEdges)
      ? [...cpdbEdges]
          .sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0))
          .slice(0, 8)
      : [];
    if (spatialRows.length === 0 && cpdbRows.length === 0) {
      return { available: false };
    }
    return {
      available: true,
      kpis: [
        {
          label: "CPDB Interactions",
          value: Array.isArray(cpdbEdges)
            ? cpdbEdges.length.toLocaleString("en-US")
            : "-",
        },
        {
          label: "Spatial LIANA LRs",
          value: Array.isArray(spatialCccSummary?.items)
            ? spatialCccSummary.items.length.toLocaleString()
            : "-",
        },
      ],
      spatialRows,
      cpdbRows,
    };
  }, [cpdbEdges, spatialCccSummary]);

  const provenance = useMemo(() => {
    const obsCols = datasetConfig?.obs_columns || [];
    const hasLianaObs = obsCols.some(
      (c) => String(c).startsWith("LR_") || String(c).startsWith("CCC_"),
    );
    const detectedOutputs = {
      hasQc: Boolean(qcSection.available || qcHistograms),
      hasDimRed: Boolean(reproInfo.embedding || reproInfo.n),
      hasMarkers: Boolean(markersSection.available),
      hasSpatialStats: Boolean(
        datasetConfig?.hierarchy && Object.keys(datasetConfig.hierarchy).length > 0,
      ),
      hasDecoupler: Boolean(tfHeatmap),
      hasCpdb: Array.isArray(cpdbEdges) && cpdbEdges.length > 0,
      hasLiana: Boolean(
        hasLianaObs ||
          (Array.isArray(spatialCccSummary?.items) &&
            spatialCccSummary.items.length > 0),
      ),
      hasCausal: Boolean(causalMeta && Object.keys(causalMeta).length > 0),
      hasConditionsDe: Boolean(conditionsDeSection.available),
      hasGsea: Boolean(gseaSection.available),
      hasSignatures: Boolean(sigMeta?.x?.length),
    };
    return buildUnifiedProvenance({
      manifest: pipelineManifest || null,
      tomlProvenance: reportMeta.uploadedTomlProvenance || null,
      datasetConfig,
      qcThresholds,
      qcHistograms,
      datasetInfo,
      reproInfo,
      detectedOutputs,
    });
  }, [
    pipelineManifest,
    reportMeta.uploadedTomlProvenance,
    datasetConfig,
    qcThresholds,
    qcHistograms,
    datasetInfo,
    reproInfo,
    qcSection.available,
    markersSection.available,
    tfHeatmap,
    cpdbEdges,
    spatialCccSummary,
    causalMeta,
    conditionsDeSection.available,
    gseaSection.available,
    sigMeta,
  ]);

  const autoMethodsSummary = useMemo(
    () => generateMethodsSummary(provenance, datasetInfo),
    [provenance, datasetInfo],
  );
  const effectiveMethodsSummary =
    reportMeta.customMethodsSummary !== null &&
    reportMeta.customMethodsSummary !== undefined
      ? reportMeta.customMethodsSummary
      : autoMethodsSummary;

  const sectionFootnotes = useMemo(
    () => ({
      qc: getSectionFootnote("qc", provenance),
      composition: getSectionFootnote("composition", provenance),
      markers: getSectionFootnote("markers", provenance),
      conditionsDe: getSectionFootnote("conditionsDe", provenance),
      gsea: getSectionFootnote("gsea", provenance),
      ccc: getSectionFootnote("ccc", provenance),
      pinned: getSectionFootnote("pinned", provenance),
    }),
    [provenance],
  );

  const handleTomlFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTomlError("");
    try {
      const text = await file.text();
      const parsed = extractAllowedTomlProvenance(text);
      updateReportMeta({
        uploadedTomlProvenance: parsed,
        uploadedTomlName: file.name,
      });
    } catch (err) {
      setTomlError(
        err instanceof Error ? err.message : "Could not parse .toml file.",
      );
    } finally {
      e.target.value = "";
    }
  };

  const sectionDefs = [
    {
      key: "methods",
      label: "Pipeline Flow & Methods Summary",
      available: true,
      detail: `Provenance: ${provenance.sourceLabel}`,
    },
    {
      key: "cohorts",
      label: `Defined Cohorts & Lasso ROIs (${combinedCohorts.length})`,
      available: combinedCohorts.length > 0,
      detail:
        combinedCohorts.length > 0
          ? "Opt-in saved cohorts & lasso regions"
          : "No saved cohorts or lasso selections",
    },
    {
      key: "qc",
      label: "Quality Control Summary",
      available: qcSection.available,
      detail: qcSection.available
        ? "Dataset QC KPIs & cutoff thresholds"
        : "Not available in bundle",
    },
    {
      key: "composition",
      label: "Cell Composition Summary",
      available: compositionSection.available,
      detail: compositionSection.available
        ? `Top 10 groups (${compositionSection.annotation})`
        : "Not available",
    },
    {
      key: "markers",
      label: "Marker Genes (Cell Type DE)",
      available: markersSection.available,
      detail: markersSection.available
        ? `${markersSection.rows.length} clusters (${markersSection.annotation})`
        : "Not available in bundle",
    },
    {
      key: "conditionsDe",
      label: "Conditions DE Overview",
      available: conditionsDeSection.available,
      detail: conditionsDeSection.available
        ? "Condition comparisons summary"
        : "Not available in bundle",
    },
    {
      key: "gsea",
      label: "GSEA Pathway Highlights",
      available: gseaSection.available,
      detail: gseaSection.available
        ? `Top ${gseaSection.rows.length} enriched pathways`
        : "Not available in bundle",
    },
    {
      key: "ccc",
      label: "Cell-Cell Communication Summary",
      available: cccSection.available,
      detail: cccSection.available
        ? "Top LIANA spatial LRs & CPDB pairs"
        : "Not available in bundle",
    },
    {
      key: "pinned",
      label: `Pinned Analysis Figures (${pinnedFigures.length})`,
      available: pinnedFigures.length > 0,
      detail:
        pinnedFigures.length > 0
          ? "Snapshots with legends & parameters"
          : "Pin figures from Explorer, Multiplex, CCC, or Stats",
    },
    {
      key: "reproAppendix",
      label: "Reproducibility Appendix Table",
      available: provenance.reproAppendixRows.length > 0,
      detail: `${provenance.reproAppendixRows.length} Tier 1 & 2 scientific parameters`,
    },
  ];

  const handleToggleSection = (key) => {
    updateReportMeta((prev) => ({
      ...prev,
      enabledSections: {
        ...enabled,
        [key]: !enabled[key],
      },
    }));
  };

  const handleApplyPreset = (preset) => {
    updateReportMeta((prev) => ({
      ...prev,
      enabledSections: { ...preset.sections },
    }));
  };

  const handleDownloadPdf = async () => {
    setIsGenerating(true);
    setGenMessage(null);
    try {
      await generateSummaryPdfReport({
        reportMeta,
        datasetInfo,
        reproInfo,
        cohorts: combinedCohorts,
        studyDesignSection,
        diffAbundanceSection,
        provenance,
        methodsSummaryText: effectiveMethodsSummary,
        sectionFootnotes,
        qcSection,
        compositionSection,
        markersSection,
        conditionsDeSection,
        gseaSection,
        cccSection,
        pinnedFigures,
      });
      setGenMessage("PDF report generated and downloaded.");
      window.setTimeout(() => setGenMessage(null), 3500);
    } catch (err) {
      console.error("PDF generation failed:", err);
      setGenMessage(
        `PDF generation failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const renderDocumentPreview = (compact = false) => (
    <div className="bg-panel border border-borderMain rounded-lg shadow-sm overflow-hidden">
      {/* Cover Header */}
      <div
        className={`bg-[#0f172a] text-white border-b-4 border-primary ${
          compact ? "px-3.5 py-3" : "px-6 py-5"
        }`}
      >
        <div className="text-[9px] font-bold uppercase tracking-widest text-pink-300">
          Spatial-VisKit · Analysis Summary
        </div>
        <h2
          className={`font-extrabold tracking-tight mt-0.5 leading-snug ${
            compact ? "text-xs" : "text-lg"
          }`}
        >
          {reportMeta.reportTitle || "Spatial-VisKit Analysis Summary Report"}
        </h2>
        <div
          className={`text-slate-300 mt-1 flex flex-wrap gap-x-2 gap-y-0.5 ${
            compact ? "text-[10px]" : "text-[11px]"
          }`}
        >
          <span className="truncate">Dataset: {datasetInfo.title}</span>
          {reportMeta.author && <span>· {reportMeta.author}</span>}
          <span>
            · {datasetInfo.appMode === "lite" ? "Lite" : "Full"}
          </span>
        </div>
      </div>

      <div className={compact ? "p-3.5 space-y-4 text-[11px]" : "p-6 space-y-6 text-xs"}>
        {/* Reproducibility KPIs & Params */}
        <div className="space-y-2.5">
          <div
            className={`grid gap-2 ${
              compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"
            }`}
          >
            {[
              {
                label: "Total Cells",
                value: datasetInfo.totalCells
                  ? Number(datasetInfo.totalCells).toLocaleString()
                  : "—",
              },
              { label: "Slides", value: datasetInfo.slideCount },
              { label: "Samples", value: datasetInfo.sampleCount },
              {
                label: "Pinned",
                value: enabled.pinned ? pinnedFigures.length : 0,
              },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-md border border-borderLight bg-app/60 px-2.5 py-1.5"
              >
                <div className="text-[9px] font-bold uppercase text-textMuted">
                  {k.label}
                </div>
                <div
                  className={`font-extrabold text-textMain tabular-nums mt-0.5 ${
                    compact ? "text-xs" : "text-sm"
                  }`}
                >
                  {k.value}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1 text-[10px]">
            <span className="px-1.5 py-0.5 rounded bg-app border border-borderLight text-textMuted">
              Ann:{" "}
              <strong className="text-textMain">
                {reproInfo.primaryAnnotation || "—"}
              </strong>
            </span>
            {reproInfo.n && reproInfo.r && (
              <span className="px-1.5 py-0.5 rounded bg-app border border-borderLight text-textMuted">
                n={reproInfo.n}, r={reproInfo.r}
              </span>
            )}
            <span className="px-1.5 py-0.5 rounded bg-app border border-borderLight text-textMuted">
              {reproInfo.embedding}
            </span>
          </div>
          {reportMeta.executiveNote?.trim() && (
            <div className="rounded-md bg-primary-light/35 border border-primary/25 p-2.5 text-[11px] text-textMain">
              <div className="text-[9px] font-bold uppercase text-primary mb-0.5">
                Executive Summary
              </div>
              <p className="whitespace-pre-wrap leading-relaxed">
                {reportMeta.executiveNote}
              </p>
            </div>
          )}
        </div>

        {/* Preview: Pipeline Flow, QC Attrition & Methods Summary */}
        {enabled.methods !== false && (
          <section className="space-y-2 pt-3 border-t border-borderLight">
            <div className="flex items-center justify-between gap-2">
              <h3
                className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                  compact ? "text-xs" : "text-sm"
                }`}
              >
                Pipeline &amp; Methods
              </h3>
              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-app border border-borderLight text-textMuted truncate max-w-[130px]">
                {provenance.sourceLabel}
              </span>
            </div>
            <div
              className={`grid gap-1.5 ${
                compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-5"
              }`}
            >
              {provenance.pipelineStages.map((st, idx) => (
                <div
                  key={st.id}
                  className={`rounded border px-2 py-1.5 ${
                    st.active
                      ? "bg-primary-light/30 border-primary/30"
                      : "bg-app/50 border-borderLight opacity-60"
                  }`}
                >
                  <div
                    className={`text-[9px] font-bold truncate ${
                      st.active ? "text-primary-dark" : "text-textMuted"
                    }`}
                  >
                    {idx + 1}. {st.label}
                  </div>
                  <div className="text-[9px] text-textMain truncate mt-0.5">
                    {st.detail}
                  </div>
                </div>
              ))}
            </div>
            {provenance.attrition?.rawCells &&
              provenance.attrition?.filteredCells && (
                <div className="rounded bg-app border border-borderLight px-2.5 py-1.5 text-[10px] font-semibold text-textMain">
                  QC Attrition:{" "}
                  <span className="font-mono">
                    {provenance.attrition.isApprox ? "~" : ""}
                    {Number(provenance.attrition.rawCells).toLocaleString()}
                  </span>{" "}
                  →{" "}
                  <span className="font-mono text-primary-dark">
                    {Number(
                      provenance.attrition.filteredCells,
                    ).toLocaleString()}
                  </span>
                  {provenance.attrition.retainedPct != null && (
                    <span className="text-textMuted font-normal">
                      {" "}
                      ({provenance.attrition.retainedPct.toFixed(1)}%)
                    </span>
                  )}
                </div>
              )}
            {effectiveMethodsSummary && (
              <p
                className={`rounded bg-app/60 border border-borderLight p-2.5 leading-relaxed text-textMain ${
                  compact ? "text-[10px] line-clamp-5" : "text-[11px]"
                }`}
              >
                {effectiveMethodsSummary}
              </p>
            )}
          </section>
        )}

        {/* Preview: QC */}
        {enabled.qc && qcSection.available && (
          <section className="space-y-2 pt-3 border-t border-borderLight">
            <h3
              className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                compact ? "text-xs" : "text-sm"
              }`}
            >
              Quality Control Summary
            </h3>
            {!compact && (
              <p className="text-[11px] italic text-textMuted leading-relaxed">
                {sectionFootnotes.qc}
              </p>
            )}
            <div
              className={`grid gap-1.5 ${
                compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"
              }`}
            >
              {qcSection.kpis.map((k) => (
                <div
                  key={k.label}
                  className="rounded border border-borderLight bg-app/50 px-2 py-1"
                >
                  <div className="text-[9px] font-bold text-textMuted uppercase truncate">
                    {k.label}
                  </div>
                  <div className="text-[11px] font-bold text-textMain tabular-nums">
                    {k.value}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Preview: Composition */}
        {enabled.composition && compositionSection.available && (
          <section className="space-y-2 pt-3 border-t border-borderLight">
            <h3
              className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                compact ? "text-xs" : "text-sm"
              }`}
            >
              Cell Composition ({compositionSection.annotation})
            </h3>
            {!compact && (
              <p className="text-[11px] italic text-textMuted leading-relaxed">
                {sectionFootnotes.composition}
              </p>
            )}
            <div className="overflow-x-auto border border-borderLight rounded">
              <table className="w-full text-[10px] text-left">
                <thead className="bg-app text-textMuted uppercase text-[9px] border-b border-borderLight">
                  <tr>
                    <th className="py-1 px-2">Cell Type</th>
                    <th className="py-1 px-2 text-right">Cells</th>
                    <th className="py-1 px-2 text-right">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderLight">
                  {compositionSection.rows
                    .slice(0, compact ? 5 : 8)
                    .map((r) => (
                      <tr key={r.name}>
                        <td className="py-1 px-2 font-medium text-textMain truncate max-w-[120px]">
                          {r.name}
                        </td>
                        <td className="py-1 px-2 text-right font-mono tabular-nums">
                          {r.count.toLocaleString()}
                        </td>
                        <td className="py-1 px-2 text-right font-mono tabular-nums text-textMuted">
                          {r.pct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Preview: Markers */}
        {enabled.markers && markersSection.available && (
          <section className="space-y-2 pt-3 border-t border-borderLight">
            <h3
              className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                compact ? "text-xs" : "text-sm"
              }`}
            >
              Marker Genes ({markersSection.annotation})
            </h3>
            {!compact && (
              <p className="text-[11px] italic text-textMuted leading-relaxed">
                {sectionFootnotes.markers}
              </p>
            )}
            <div className="overflow-x-auto border border-borderLight rounded">
              <table className="w-full text-[10px] text-left">
                <thead className="bg-app text-textMuted uppercase text-[9px] border-b border-borderLight">
                  <tr>
                    <th className="py-1 px-2">Cluster</th>
                    <th className="py-1 px-2">Top Markers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderLight">
                  {markersSection.rows.slice(0, compact ? 5 : 8).map((r) => (
                    <tr key={r.cluster}>
                      <td className="py-1 px-2 font-semibold text-textMain whitespace-nowrap">
                        {r.cluster}
                      </td>
                      <td className="py-1 px-2 font-mono text-[9px] text-textMuted truncate max-w-[160px]">
                        {r.genes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Preview: GSEA */}
        {enabled.gsea && gseaSection.available && (
          <section className="space-y-2 pt-3 border-t border-borderLight">
            <h3
              className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                compact ? "text-xs" : "text-sm"
              }`}
            >
              GSEA Pathway Highlights
            </h3>
            <div className="overflow-x-auto border border-borderLight rounded">
              <table className="w-full text-[10px] text-left">
                <thead className="bg-app text-textMuted uppercase text-[9px] border-b border-borderLight">
                  <tr>
                    <th className="py-1 px-2">Pathway</th>
                    <th className="py-1 px-2 text-right">NES</th>
                    <th className="py-1 px-2 text-right">FDR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderLight">
                  {gseaSection.rows.slice(0, compact ? 4 : 6).map((r) => (
                    <tr key={r.term}>
                      <td className="py-1 px-2 text-textMain truncate max-w-[140px]">
                        {r.term}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums">
                        {r.nes.toFixed(2)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums text-textMuted">
                        {r.fdr.toExponential(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Preview: CCC */}
        {enabled.ccc && cccSection.available && (
          <section className="space-y-2 pt-3 border-t border-borderLight">
            <h3
              className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                compact ? "text-xs" : "text-sm"
              }`}
            >
              Cell-Cell Communication
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {cccSection.kpis.map((k) => (
                <div
                  key={k.label}
                  className="rounded border border-borderLight bg-app/50 px-2 py-1"
                >
                  <div className="text-[9px] font-bold text-textMuted uppercase truncate">
                    {k.label}
                  </div>
                  <div className="text-[11px] font-bold text-textMain tabular-nums">
                    {k.value}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Preview: Pinned Figures */}
        {enabled.pinned && pinnedFigures.length > 0 && (
          <section className="space-y-2.5 pt-3 border-t border-borderLight">
            <h3
              className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                compact ? "text-xs" : "text-sm"
              }`}
            >
              Pinned Figures ({pinnedFigures.length})
            </h3>
            {pinnedFigures.map((pin, idx) => (
              <div
                key={pin.id}
                className="rounded-md border border-borderLight bg-panel p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[11px] text-textMain truncate">
                    Fig {idx + 1}: {pin.title}
                  </span>
                  <span className="text-[9px] font-bold uppercase text-primary shrink-0">
                    {pin.sourceTab}
                  </span>
                </div>
                <div className="flex justify-center bg-app/30 rounded border border-borderMain p-1">
                  <img
                    src={pin.imageDataUrl}
                    alt={pin.title}
                    className={
                      compact
                        ? "max-h-36 w-auto object-contain rounded-sm"
                        : "max-h-72 w-auto object-contain rounded-sm"
                    }
                  />
                </div>
                {!compact && <PreviewLegend legend={pin.legend} />}
                {pin.caption?.trim() && (
                  <p className="text-[10px] italic text-textMuted">
                    {pin.caption}
                  </p>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Preview: Reproducibility Appendix */}
        {enabled.reproAppendix !== false &&
          provenance.reproAppendixRows.length > 0 && (
            <section className="space-y-2 pt-3 border-t border-borderLight">
              <h3
                className={`font-bold text-textMain border-l-3 border-primary pl-2 ${
                  compact ? "text-xs" : "text-sm"
                }`}
              >
                Reproducibility Parameters
              </h3>
              <div className="overflow-x-auto border border-borderLight rounded">
                <table className="w-full text-[10px] text-left">
                  <thead className="bg-app text-textMuted uppercase text-[9px] border-b border-borderLight">
                    <tr>
                      <th className="py-1 px-2">Stage</th>
                      <th className="py-1 px-2">Parameter</th>
                      <th className="py-1 px-2">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borderLight">
                    {provenance.reproAppendixRows
                      .slice(0, compact ? 6 : undefined)
                      .map((row, idx) => (
                        <tr key={`${row[0]}_${row[1]}_${idx}`}>
                          <td className="py-1 px-2 font-semibold text-textMain whitespace-nowrap">
                            {row[0]}
                          </td>
                          <td className="py-1 px-2 text-textMuted truncate max-w-[90px]">
                            {row[1]}
                          </td>
                          <td className="py-1 px-2 font-mono text-[9px] text-textMain truncate max-w-[90px]">
                            {row[2]}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0 overflow-hidden">
      {/* LEFT ~75%: Report Builder Settings & Controls (independently scrollable) */}
      <div className="flex-1 min-w-0 flex flex-col gap-4 min-h-0">
        {/* Top Compact Presets & Download Bar */}
        <div className="bg-panel border border-borderLight rounded-lg px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-textMuted mr-1">
              <Sparkles size={13} className="text-primary" />
              Presets:
            </span>
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyPreset(p)}
                title={p.desc}
                className="px-2.5 h-8 rounded-md border border-borderMain bg-app hover:border-primary hover:bg-primary-light/40 hover:text-primary-dark text-xs font-semibold text-textMain transition-colors cursor-pointer whitespace-nowrap"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            {genMessage && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-success-dark">
                <CheckCircle2 size={13} />
                {genMessage}
              </span>
            )}
            <ToolbarActionButton
              variant="primary"
              icon={Download}
              loading={isGenerating}
              onClick={handleDownloadPdf}
            >
              {isGenerating ? "Generating PDF…" : "Download PDF Report"}
            </ToolbarActionButton>
          </div>
        </div>

        {/* Scrollable 2-Column Settings Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
            {/* Sub-column 1: Cover, Narrative & Provenance */}
            <div className="bg-panel border border-borderLight rounded-lg shadow-sm overflow-hidden flex flex-col">
              <CardHeader title="Report Cover & Narrative" />
              <div className="p-4 space-y-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-textMain">
                    Report Title
                  </span>
                  <input
                    type="text"
                    value={reportMeta.reportTitle}
                    onChange={(e) =>
                      updateReportMeta({ reportTitle: e.target.value })
                    }
                    className="w-full border border-borderMain rounded-md px-2.5 h-8 text-xs bg-app text-textMain outline-none focus:border-primary"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-textMain">
                    Author / Lab (Optional)
                  </span>
                  <input
                    type="text"
                    placeholder="e.g., Spatial Biology Group"
                    value={reportMeta.author}
                    onChange={(e) =>
                      updateReportMeta({ author: e.target.value })
                    }
                    className="w-full border border-borderMain rounded-md px-2.5 h-8 text-xs bg-app text-textMain outline-none focus:border-primary"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-textMain">
                    Executive Summary Note (Optional)
                  </span>
                  <textarea
                    rows={3}
                    placeholder="Key biological takeaways for lab meeting or PI update…"
                    value={reportMeta.executiveNote}
                    onChange={(e) =>
                      updateReportMeta({ executiveNote: e.target.value })
                    }
                    className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary resize-y"
                  />
                </label>

                {/* Editable Methods Summary Paragraph + Reset to Auto */}
                <div className="pt-2 border-t border-borderLight space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-textMain">
                      Methods Summary Paragraph
                    </span>
                    {reportMeta.customMethodsSummary !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          updateReportMeta({ customMethodsSummary: null })
                        }
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-primary hover:text-primary-dark cursor-pointer"
                        title="Restore auto-generated methods narrative"
                      >
                        <RotateCcw size={10} />
                        Reset to Auto
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={5}
                    value={effectiveMethodsSummary}
                    onChange={(e) =>
                      updateReportMeta({ customMethodsSummary: e.target.value })
                    }
                    className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-[11px] leading-relaxed bg-app text-textMain outline-none focus:border-primary resize-y"
                  />
                </div>

                {/* Optional Legacy .toml Side-Load */}
                <div className="pt-2 border-t border-borderLight space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-textMain">
                      Pipeline Provenance Source
                    </span>
                    <span className="text-[10px] font-mono text-textMuted">
                      {provenance.sourceLabel}
                    </span>
                  </div>
                  {reportMeta.uploadedTomlName ? (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-success-light/60 border border-success/30 px-2.5 py-1.5 text-[11px] text-success-dark">
                      <span className="truncate font-semibold">
                        Loaded: {reportMeta.uploadedTomlName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateReportMeta({
                            uploadedTomlProvenance: null,
                            uploadedTomlName: "",
                          })
                        }
                        className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
                        title="Remove side-loaded TOML"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2.5 rounded-md border border-dashed border-borderMain bg-app/60 hover:border-primary hover:text-primary text-[11px] font-semibold text-textMuted transition-colors cursor-pointer">
                      <Upload size={12} />
                      <span>
                        Optional: Load scSpatial-Kit .toml (Legacy Datasets)
                      </span>
                      <input
                        type="file"
                        accept=".toml,text/plain"
                        onChange={handleTomlFileUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                  {tomlError && (
                    <div className="text-[10px] text-danger-dark">
                      {tomlError}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Sub-column 2: Included Sections + Pinned Figures */}
            <div className="flex flex-col gap-4">
              {/* Included Sections Checklist */}
              <div className="bg-panel border border-borderLight rounded-lg shadow-sm overflow-hidden flex flex-col">
                <CardHeader title="Included Sections" />
                <div className="p-3">
                  <div className="divide-y divide-borderLight border border-borderLight rounded-md overflow-hidden">
                    {sectionDefs.map((sec) => {
                      const checked =
                        Boolean(enabled[sec.key]) && sec.available;
                      const noteOpen = openNoteKey === sec.key;
                      const noteVal = reportMeta.sectionNotes?.[sec.key] || "";
                      return (
                        <div key={sec.key} className="bg-panel">
                          <div className="px-3 py-2 flex items-center justify-between gap-2">
                            <label
                              className={`flex items-start gap-2.5 min-w-0 flex-1 ${
                                sec.available
                                  ? "cursor-pointer"
                                  : "opacity-50 cursor-not-allowed"
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={!sec.available}
                                checked={checked}
                                onChange={() => handleToggleSection(sec.key)}
                                className="mt-0.5 accent-primary cursor-pointer"
                              />
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold text-textMain truncate">
                                  {sec.label}
                                </span>
                                <span className="block text-[10px] text-textMuted truncate">
                                  {sec.detail}
                                </span>
                              </span>
                            </label>
                            {sec.available &&
                              sec.key !== "pinned" &&
                              sec.key !== "methods" &&
                              sec.key !== "reproAppendix" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenNoteKey(noteOpen ? null : sec.key)
                                  }
                                  className="text-[10px] font-semibold text-textMuted hover:text-primary inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                                  title="Add optional analyst note to this section"
                                >
                                  {noteVal ? "Note *" : "Note"}
                                  {noteOpen ? (
                                    <ChevronUp size={11} />
                                  ) : (
                                    <ChevronDown size={11} />
                                  )}
                                </button>
                              )}
                          </div>
                          {noteOpen && (
                            <div className="px-3 pb-2.5">
                              <textarea
                                rows={2}
                                placeholder={`Add analyst note for ${sec.label}…`}
                                value={noteVal}
                                onChange={(e) =>
                                  updateReportMeta((prev) => ({
                                    ...prev,
                                    sectionNotes: {
                                      ...(prev.sectionNotes || {}),
                                      [sec.key]: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full border border-borderMain rounded px-2 py-1 text-[11px] bg-app text-textMain outline-none focus:border-primary"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Pinned Figures Tray */}
              <div className="bg-panel border border-borderLight rounded-lg shadow-sm overflow-hidden flex flex-col">
                <CardHeader
                  title={`Pinned Figures (${pinnedFigures.length})`}
                  left={<Pin size={13} className="text-primary shrink-0" />}
                  right={
                    pinnedFigures.length > 0 ? (
                      <button
                        type="button"
                        onClick={clearPins}
                        className="text-[11px] font-semibold text-textMuted hover:text-danger cursor-pointer"
                      >
                        Clear All
                      </button>
                    ) : null
                  }
                />
                <div className="p-3">
                  {pinnedFigures.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-borderMain bg-app/50 p-4 text-center text-xs text-textMuted">
                      No figures pinned yet. Click{" "}
                      <strong className="text-textMain">Pin to Report</strong>{" "}
                      in Spatial Explorer, Multiplex Overlay, Cell-Cell
                      Signaling, or Spatial Statistics to add snapshots here.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {pinnedFigures.map((pin, idx) => (
                        <div
                          key={pin.id}
                          className="rounded-lg border border-borderLight bg-app/50 p-2.5 space-y-2"
                        >
                          <div className="flex items-start gap-2.5">
                            <img
                              src={pin.imageDataUrl}
                              alt={pin.title}
                              className="w-16 h-12 object-contain rounded border border-borderMain bg-[#0b0e14] shrink-0"
                            />
                            <div className="flex-1 min-w-0 space-y-1">
                              <input
                                type="text"
                                value={pin.title}
                                onChange={(e) =>
                                  updatePinTitle(pin.id, e.target.value)
                                }
                                className="w-full text-xs font-bold text-textMain bg-panel border border-borderLight rounded px-1.5 py-0.5 outline-none focus:border-primary"
                              />
                              <div className="text-[10px] text-textMuted flex items-center gap-1.5">
                                <span className="font-semibold text-primary">
                                  {pin.sourceTab}
                                </span>
                                <span>·</span>
                                <span>
                                  {pin.legend
                                    ? "Legend included"
                                    : "No legend"}
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-col gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => movePin(pin.id, "up")}
                                className="p-0.5 rounded text-textMuted hover:text-textMain disabled:opacity-30 cursor-pointer"
                                title="Move up"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === pinnedFigures.length - 1}
                                onClick={() => movePin(pin.id, "down")}
                                className="p-0.5 rounded text-textMuted hover:text-textMain disabled:opacity-30 cursor-pointer"
                                title="Move down"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removePin(pin.id)}
                                className="p-0.5 rounded text-textMuted hover:text-danger cursor-pointer"
                                title="Remove pin"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            placeholder="Add figure caption / interpretation note…"
                            value={pin.caption || ""}
                            onChange={(e) =>
                              updatePinCaption(pin.id, e.target.value)
                            }
                            className="w-full text-[11px] text-textMain bg-panel border border-borderLight rounded px-2 py-1 outline-none focus:border-primary"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT ~25%: Compact Independently Scrollable Live Report Preview */}
      <div className="w-full lg:w-[320px] xl:w-[360px] shrink-0 bg-panel border border-borderLight rounded-lg shadow-sm flex flex-col overflow-hidden min-h-[320px] lg:min-h-0">
        <CardHeader
          title="Live Preview"
          badge={
            <span className="px-1.5 py-0.5 rounded bg-panel border border-borderLight text-[10px] font-semibold text-textMuted">
              A4
            </span>
          }
          right={
            <button
              type="button"
              onClick={() => setPreviewExpanded(true)}
              className="inline-flex items-center gap-1 px-2 h-6 rounded border border-borderMain bg-panel hover:border-primary hover:text-primary text-[10px] font-bold text-textMain transition-colors cursor-pointer whitespace-nowrap"
              title="Open full-size A4 report preview"
            >
              <Maximize2 size={11} aria-hidden="true" />
              Expand
            </button>
          }
        />
        <div className="flex-1 min-h-0 overflow-y-auto p-3 bg-app/50">
          {renderDocumentPreview(true)}
        </div>
      </div>

      {/* Optional Full-Size Preview Modal */}
      {previewExpanded && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 svk-fade-in"
          onClick={() => setPreviewExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Full-size PDF report preview"
        >
          <div
            className="bg-app border border-borderMain rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden svk-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader
              title="Full Report Preview (A4 Portrait)"
              right={
                <div className="flex items-center gap-2">
                  <ToolbarActionButton
                    variant="primary"
                    size="sm"
                    icon={Download}
                    loading={isGenerating}
                    onClick={handleDownloadPdf}
                  >
                    {isGenerating ? "Generating…" : "Download PDF"}
                  </ToolbarActionButton>
                  <button
                    type="button"
                    onClick={() => setPreviewExpanded(false)}
                    aria-label="Close preview"
                    className="w-7 h-7 inline-flex items-center justify-center rounded border border-borderMain bg-panel text-textMuted hover:text-textMain cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              }
            />
            <div className="flex-1 min-h-0 overflow-y-auto p-5">
              {renderDocumentPreview(false)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
