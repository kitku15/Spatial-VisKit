"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Database, FileText } from "lucide-react";
import Plot from "../components/ui/PlotlyChart";
import { API_BASE_URL } from "../config/config";
import SearchableStringSelect from "../components/ui/SearchableStringSelect";
import InfoTooltip from "../components/ui/InfoTooltip";
import SearchInput from "../components/ui/SearchInput";
import DockedToolbar from "../components/ui/DockedToolbar";
import SegmentedControl from "../components/ui/SegmentedControl";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import PdfReportBuilder from "../components/export/PdfReportBuilder";
import { EXPORT_TOOLTIPS } from "../constants/exportTooltips";
import { parseVitessceCsv } from "../utils/exportUtils";
import { useDataset, useViewer } from "../providers/viewerContext";
import { useSelections } from "../providers/selectionContext";
import { toCohortSpec, useCohorts } from "../providers/cohortContext";
import { useReport } from "../providers/reportContext";
import {
  useExportSchemaQuery,
  useGenesQuery,
} from "../hooks/useDatasetQueries";


function buildPythonSnippet({
  filters,
  logic,
  lassoSourceLabel,
  lassoCount,
  selectedColumns,
  includeSpatial,
  spatialKey = "global",
  includeUmap,
  embedding,
  selectedGenes,
  pseudobulkEnabled,
  pseudobulkCol,
  pseudobulkAgg,
  exportFormat,
}) {
  const lines = [
    "import numpy as np",
    "import pandas as pd",
    "import anndata as ad",
    "",
    "# Load your dataset (.zarr or .h5ad)",
    'adata = ad.read_zarr("adata.zarr")  # or ad.read_h5ad("adata.h5ad")',
    "obs = adata.obs",
    "",
  ];

  if (filters.length === 0) {
    lines.push("mask = np.ones(len(obs), dtype=bool)");
  } else {
    lines.push("rule_masks = []");
    for (const f of filters) {
      const col = JSON.stringify(f.column);
      const op = f.op || "==";
      if (op === "between") {
        const lo = Number(f.value);
        const hi = Number(f.value_max);
        lines.push(
          `rule_masks.append(pd.to_numeric(obs[${col}], errors="coerce").between(${lo}, ${hi}))`,
        );
      } else if ([">=", "<=", ">", "<"].includes(op)) {
        const num = Number(f.value);
        lines.push(
          `rule_masks.append(pd.to_numeric(obs[${col}], errors="coerce") ${op} ${num})`,
        );
      } else if (op === "in") {
        const vals = String(f.value || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        lines.push(
          `rule_masks.append(obs[${col}].astype(str).isin(${JSON.stringify(vals)}))`,
        );
      } else if (op === "!=") {
        lines.push(
          `rule_masks.append(obs[${col}].astype(str) != ${JSON.stringify(String(f.value))})`,
        );
      } else {
        lines.push(
          `rule_masks.append(obs[${col}].astype(str) == ${JSON.stringify(String(f.value))})`,
        );
      }
    }
    if (logic === "OR") {
      lines.push("mask = np.logical_or.reduce(rule_masks)");
    } else {
      lines.push("mask = np.logical_and.reduce(rule_masks)");
    }
  }

  if (lassoCount > 0) {
    lines.push(
      `# Intersect with spatial lasso ROI (${lassoSourceLabel}, ${lassoCount} cells)`,
    );
    lines.push(
      '# lasso_ids = pd.read_csv("lasso_cells.csv")["cell_id"].astype(str)',
    );
    lines.push("# mask &= obs.index.astype(str).isin(set(lasso_ids))");
  }

  lines.push("", "sub = adata[mask].copy()");

  if (pseudobulkEnabled && pseudobulkCol) {
    lines.push(
      `# Pseudobulk (${pseudobulkAgg}) grouped by ${pseudobulkCol}`,
      `group_col = ${JSON.stringify(pseudobulkCol)}`,
      `genes = ${JSON.stringify(selectedGenes)}`,
      "df = pd.DataFrame(sub[:, genes].X.toarray() if hasattr(sub.X, 'toarray') else sub[:, genes].X, columns=[f'Expr_{g}' for g in genes], index=sub.obs_names)",
      "df[group_col] = sub.obs[group_col].astype(str).values",
      `agg_df = df.groupby(group_col).agg(${JSON.stringify(pseudobulkAgg)})`,
      'agg_df.insert(0, "n_cells", df.groupby(group_col).size())',
    );
    const outName = `spatial_pseudobulk.${exportFormat}`;
    if (exportFormat === "parquet") {
      lines.push(`agg_df.to_parquet(${JSON.stringify(outName)})`);
    } else if (exportFormat === "tsv") {
      lines.push(`agg_df.to_csv(${JSON.stringify(outName)}, sep="\\t")`);
    } else {
      lines.push(`agg_df.to_csv(${JSON.stringify(outName)})`);
    }
  } else {
    const colsPreview =
      selectedColumns.length > 10
        ? `[${selectedColumns
            .slice(0, 8)
            .map((c) => JSON.stringify(c))
            .join(", ")}, ...]  # ${selectedColumns.length} columns`
        : JSON.stringify(selectedColumns);
    lines.push(`cols = ${colsPreview}`, "out = sub.obs[cols].copy()");
    if (includeSpatial) {
      lines.push(
        `out["spatial_x"] = sub.obsm[${JSON.stringify(spatialKey)}][:, 0]`,
        `out["spatial_y"] = sub.obsm[${JSON.stringify(spatialKey)}][:, 1]`,
      );
    }
    if (includeUmap) {
      lines.push(
        `out["UMAP_1"] = sub.obsm[${JSON.stringify(embedding || "X_umap")}][:, 0]`,
        `out["UMAP_2"] = sub.obsm[${JSON.stringify(embedding || "X_umap")}][:, 1]`,
      );
    }
    if (selectedGenes.length > 0) {
      lines.push(
        `genes = ${JSON.stringify(selectedGenes)}`,
        "expr = sub[:, genes].X",
        "expr = expr.toarray() if hasattr(expr, 'toarray') else np.asarray(expr)",
        "for i, g in enumerate(genes):",
        '    out[f"Expr_{g}"] = expr[:, i]',
      );
    }
    const outName = `spatial_export.${exportFormat}`;
    if (exportFormat === "parquet") {
      lines.push(`out.to_parquet(${JSON.stringify(outName)})`);
    } else if (exportFormat === "tsv") {
      lines.push(`out.to_csv(${JSON.stringify(outName)}, sep="\\t")`);
    } else {
      lines.push(`out.to_csv(${JSON.stringify(outName)})`);
    }
  }

  return lines.join("\n");
}

export default function DataExport() {
  const { dataUrl, configB64 } = useDataset();
  const { meta } = useViewer();
  const { selections: savedSelections } = useSelections();
  const { cohorts: savedCohorts } = useCohorts();
  const { pinnedFigures } = useReport();
  const [exportTab, setExportTab] = useState("data"); // "data" | "report"
  const spatialKey = meta?.datasetConfig?.spatial_key || "global";

  const { data: schema, isLoading: isSchemaLoading } = useExportSchemaQuery(
    dataUrl,
    configB64,
  );
  const { data: genesData } = useGenesQuery(dataUrl);

  const categoricalCols = useMemo(
    () => schema?.categorical_cols || {},
    [schema],
  );
  const numericCols = useMemo(() => schema?.numeric_cols || {}, [schema]);
  const allObsCols = useMemo(() => schema?.all_obs_cols || [], [schema]);
  const availableEmbeddings = useMemo(
    () => schema?.available_embeddings || [],
    [schema],
  );
  const availableGenes = useMemo(
    () => (genesData ? genesData.map((g) => g.original) : []),
    [genesData],
  );

  const categoricalNames = useMemo(
    () => Object.keys(categoricalCols).sort(),
    [categoricalCols],
  );
  const numericNames = useMemo(
    () => Object.keys(numericCols).sort(),
    [numericCols],
  );

  // Step 1: Lasso ROI
  const [selectedSavedId, setSelectedSavedId] = useState("");
  const [lassoCells, setLassoCells] = useState([]);
  const [lassoSourceLabel, setLassoSourceLabel] = useState("");

  // Step 2: Filters + AND/OR logic
  const [filterLogic, setFilterLogic] = useState("AND");
  const [filters, setFilters] = useState([]);

  // Step 3: Columns & Coordinates
  const [selectedColumns, setSelectedColumns] = useState([]);
  const [colSearch, setColSearch] = useState("");
  const [includeSpatial, setIncludeSpatial] = useState(true);
  const [includeUmap, setIncludeUmap] = useState(false);
  const [selectedEmbedding, setSelectedEmbedding] = useState("X_umap");

  // Step 4: Genes
  const [selectedGenes, setSelectedGenes] = useState([]);
  const [bulkGeneInput, setBulkGeneInput] = useState("");

  // Step 5: Format, Pseudobulk, Snippet
  const [exportFormat, setExportFormat] = useState("csv");
  const [pseudobulkEnabled, setPseudobulkEnabled] = useState(false);
  const [pseudobulkCol, setPseudobulkCol] = useState("");
  const [pseudobulkAgg, setPseudobulkAgg] = useState("mean");
  const [showSnippet, setShowSnippet] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Live preview state
  const [previewSlide, setPreviewSlide] = useState("");
  const [previewData, setPreviewData] = useState(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Download state
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState(null); // { type: "error" | "info", text: string }

  // Initialize default columns & embedding once schema arrives
  const initializedColsRef = useRef(false);
  useEffect(() => {
    if (!schema || initializedColsRef.current) return;
    initializedColsRef.current = true;
    const defaultCols = Object.keys(schema.categorical_cols || {}).sort();
    setSelectedColumns(defaultCols);
    if (defaultCols.length > 0 && !pseudobulkCol) {
      setPseudobulkCol(defaultCols[0]);
    }
    if (schema.available_embeddings?.length > 0) {
      setSelectedEmbedding(schema.available_embeddings[0]);
    }
  }, [schema, pseudobulkCol]);

  // Debounced live preview fetch
  useEffect(() => {
    if (!dataUrl || !schema) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsPreviewLoading(true);
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/export/preview?data_url=${encodeURIComponent(dataUrl)}&config_b64=${configB64 || ""}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              filters,
              logic: filterLogic,
              lasso_cells: lassoCells,
              slide: previewSlide || "",
            }),
          },
        );
        if (res.ok) {
          const json = await res.json();
          setPreviewData(json);
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error("Preview fetch error:", err);
        }
      } finally {
        setIsPreviewLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    dataUrl,
    configB64,
    schema,
    filters,
    filterLogic,
    lassoCells,
    previewSlide,
  ]);

  // Step 1 handlers (supports both Vitessce Lassos AND Saved Cohorts: filter/lasso/GeoJSON)
  const handleSelectSavedLasso = async (id) => {
    setSelectedSavedId(id);
    if (!id) {
      setLassoCells([]);
      setLassoSourceLabel("");
      return;
    }
    if (id.startsWith("cohort::")) {
      const cid = id.slice("cohort::".length);
      const cohort = savedCohorts.find((c) => c.id === cid);
      if (!cohort) return;
      if (cohort.kind === "lasso" && cohort.cell_ids?.length > 0) {
        setLassoCells(cohort.cell_ids);
        setLassoSourceLabel(cohort.name);
        return;
      }
      try {
        const params = new URLSearchParams({ data_url: dataUrl });
        if (configB64) params.set("config_b64", configB64);
        const resp = await fetch(
          `${API_BASE_URL}/api/cohorts/mask?${params.toString()}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cohort: toCohortSpec(cohort),
              include_cell_ids: true,
            }),
          },
        );
        if (resp.ok) {
          const d = await resp.json();
          setLassoCells(d.cell_ids || []);
          setLassoSourceLabel(cohort.name);
        }
      } catch (err) {
        setExportNotice({
          type: "error",
          text: `Failed to resolve cohort "${cohort.name}": ${err.message}`,
        });
      }
      return;
    }
    const found = savedSelections.find((s) => s.id === id);
    if (found) {
      setLassoCells(found.cellIds);
      setLassoSourceLabel(found.name);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setExportNotice({
        type: "error",
        text: "Please upload a .csv file exported from Vitessce Cell Sets.",
      });
      e.target.value = null;
      return;
    }

    try {
      const uniqueCells = await parseVitessceCsv(file);
      setSelectedSavedId("");
      setLassoCells(uniqueCells);
      setLassoSourceLabel(file.name);
      setExportNotice(null);
    } catch (err) {
      setExportNotice({ type: "error", text: err.message });
      console.error(err);
    } finally {
      e.target.value = null;
    }
  };

  const clearLasso = () => {
    setSelectedSavedId("");
    setLassoCells([]);
    setLassoSourceLabel("");
  };

  // Step 2 handlers
  const isNumericCol = (col) => Boolean(numericCols[col]);

  const addFilter = (preferNumeric = false) => {
    if (preferNumeric && numericNames.length > 0) {
      const col = numericNames[0];
      const stats = numericCols[col];
      setFilters((prev) => [
        ...prev,
        {
          column: col,
          op: ">=",
          value: String(stats.median),
          value_max: stats.max,
        },
      ]);
      return;
    }
    if (categoricalNames.length > 0) {
      const col = categoricalNames[0];
      setFilters((prev) => [
        ...prev,
        {
          column: col,
          op: "==",
          value: categoricalCols[col]?.[0] || "",
          value_max: null,
        },
      ]);
    } else if (numericNames.length > 0) {
      const col = numericNames[0];
      const stats = numericCols[col];
      setFilters((prev) => [
        ...prev,
        {
          column: col,
          op: ">=",
          value: String(stats.median),
          value_max: stats.max,
        },
      ]);
    }
  };

  const updateFilter = (index, field, val) => {
    setFilters((prev) => {
      const next = prev.map((item) => ({ ...item }));
      const row = next[index];
      row[field] = val;

      if (field === "column") {
        if (numericCols[val]) {
          const stats = numericCols[val];
          row.op = ">=";
          row.value = String(stats.median);
          row.value_max = stats.max;
        } else {
          row.op = "==";
          row.value = categoricalCols[val]?.[0] || "";
          row.value_max = null;
        }
      } else if (field === "op") {
        if (val === "between" && numericCols[row.column]) {
          const stats = numericCols[row.column];
          if (row.value === "" || row.value == null)
            row.value = String(stats.min);
          if (row.value_max == null) row.value_max = stats.max;
        } else if (val === "in") {
          row.value = row.value || categoricalCols[row.column]?.[0] || "";
        }
      }
      return next;
    });
  };

  const removeFilter = (index) =>
    setFilters((prev) => prev.filter((_, i) => i !== index));

  // Step 3 handlers
  const filteredObsCols = useMemo(() => {
    const q = colSearch.trim().toLowerCase();
    if (!q) return allObsCols;
    return allObsCols.filter((c) => c.toLowerCase().includes(q));
  }, [allObsCols, colSearch]);

  const toggleColumn = (col) => {
    setSelectedColumns((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col],
    );
  };

  // Step 4 handlers
  const addGene = (gene) => {
    if (!selectedGenes.includes(gene)) {
      setSelectedGenes((prev) => [...prev, gene]);
    }
  };
  const removeGene = (gene) =>
    setSelectedGenes((prev) => prev.filter((g) => g !== gene));

  const handleBulkGenes = () => {
    const parsed = bulkGeneInput
      .split(/[\n,\t\s]+/)
      .map((g) => g.trim())
      .filter(Boolean);
    const validGenes = parsed.filter(
      (g) => availableGenes.includes(g) && !selectedGenes.includes(g),
    );

    if (validGenes.length > 0) {
      setSelectedGenes((prev) => [...prev, ...validGenes]);
    }

    const invalidCount = parsed.length - validGenes.length;
    if (invalidCount > 0) {
      alert(
        `Added ${validGenes.length} genes.\nSkipped ${invalidCount} (invalid or already added).`,
      );
    }
    setBulkGeneInput("");
  };

  // Step 5: Python snippet
  const pythonSnippet = useMemo(
    () =>
      buildPythonSnippet({
        filters,
        logic: filterLogic,
        lassoSourceLabel,
        lassoCount: lassoCells.length,
        selectedColumns,
        includeSpatial,
        spatialKey,
        includeUmap,
        embedding: selectedEmbedding,
        selectedGenes,
        pseudobulkEnabled,
        pseudobulkCol,
        pseudobulkAgg,
        exportFormat,
      }),
    [
      filters,
      filterLogic,
      lassoSourceLabel,
      lassoCells.length,
      selectedColumns,
      includeSpatial,
      spatialKey,
      includeUmap,
      selectedEmbedding,
      selectedGenes,
      pseudobulkEnabled,
      pseudobulkCol,
      pseudobulkAgg,
      exportFormat,
    ],
  );

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(pythonSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      setExportNotice({
        type: "error",
        text: "Could not access clipboard in this browser context.",
      });
    }
  };

  // Download handler
  const handleExport = async () => {
    if (!dataUrl) return;
    setExportNotice(null);
    if (previewData && previewData.matched_cells === 0) {
      setExportNotice({
        type: "error",
        text: "No cells match your current filter rules.",
      });
      return;
    }
    if (pseudobulkEnabled && !pseudobulkCol) {
      setExportNotice({
        type: "error",
        text: "Pseudobulk aggregation requires a categorical grouping column.",
      });
      return;
    }
    if (pseudobulkEnabled && selectedGenes.length === 0) {
      setExportNotice({
        type: "error",
        text: "Pseudobulk aggregation requires at least one gene selected in Step 4.",
      });
      return;
    }

    setIsExporting(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/export?data_url=${encodeURIComponent(dataUrl)}&config_b64=${configB64 || ""}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filters: filters.map((f) => ({
              column: f.column,
              op: f.op || "==",
              value: f.value,
              value_max:
                f.op === "between" && f.value_max !== "" && f.value_max != null
                  ? Number(f.value_max)
                  : null,
            })),
            logic: filterLogic,
            obs_columns: selectedColumns,
            genes: selectedGenes,
            lasso_cells: lassoCells,
            include_spatial: includeSpatial,
            include_umap: includeUmap,
            embedding: selectedEmbedding || "X_umap",
            format: exportFormat,
            pseudobulk_col: pseudobulkEnabled ? pseudobulkCol || null : null,
            pseudobulk_agg: pseudobulkAgg,
          }),
        },
      );

      if (!response.ok) {
        let msg = "Export failed";
        try {
          const err = await response.json();
          msg = err.detail || msg;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const prefix =
        pseudobulkEnabled && pseudobulkCol
          ? `spatial_pseudobulk_${pseudobulkCol}`
          : "spatial_export";
      a.download = `${prefix}.${exportFormat}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportNotice({
        type: "error",
        text: `Export Error: ${error.message}`,
      });
    } finally {
      setIsExporting(false);
    }
  };

  // Plotly traces for compact WebGL spatial preview
  const previewTraces = useMemo(() => {
    if (!previewData) return [];
    const traces = [];
    if (previewData.bg_x?.length > 0) {
      traces.push({
        type: "scattergl",
        mode: "markers",
        name: "Excluded",
        x: previewData.bg_x,
        y: previewData.bg_y,
        marker: { size: 2, color: "#cbd5e1", opacity: 0.55 },
        hoverinfo: "skip",
      });
    }
    if (previewData.fg_x?.length > 0) {
      traces.push({
        type: "scattergl",
        mode: "markers",
        name: "Matched",
        x: previewData.fg_x,
        y: previewData.fg_y,
        marker: { size: 2.5, color: "#2563eb", opacity: 0.85 },
        hoverinfo: "skip",
      });
    }
    return traces;
  }, [previewData]);

  const totalCells = previewData?.total_cells ?? schema?.total_cells ?? 0;
  const matchedCells = previewData?.matched_cells ?? totalCells;
  const pctMatched = previewData?.pct_matched ?? (totalCells > 0 ? 100 : 0);

  if (isSchemaLoading && !schema) {
    return (
      <TabLoadingScreen
        title="Loading Data Export & Filtering"
        subtitle="Inspecting AnnData schema, obs columns, and embeddings…"
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Mode Switcher: Data & Matrix Export vs PDF Summary Report */}
      <DockedToolbar
        subtabs={
          <SegmentedControl
            value={exportTab}
            onChange={setExportTab}
            variant="underline"
            role="tablist"
            ariaLabel="Export workspace mode"
            options={[
              { id: "data", label: "Data & Matrix Export", icon: Database },
              {
                id: "report",
                label: "PDF Summary Report",
                icon: FileText,
                badge: pinnedFigures.length > 0 ? pinnedFigures.length : null,
              },
            ]}
          />
        }
      />

      {exportTab === "report" ? (
        <div className="flex-1 min-h-0 p-5 flex flex-col overflow-hidden">
          <PdfReportBuilder schema={schema} />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-5 pb-20">
        <div className="flex flex-col lg:flex-row gap-5">
      {/* LEFT COLUMN: Query Builder */}
      <div className="flex-1 min-w-0 flex flex-col gap-5">
        {/* STEP 1: SPATIAL LASSO ROI */}
        <div className="bg-panel border border-borderLight shadow-xs rounded-lg p-4">
          <div className="flex items-center gap-1.5 mb-1.5">
            <h2 className="text-sm font-bold text-textMain">
              1. Spatial Lasso ROI (Optional)
            </h2>
            <InfoTooltip {...EXPORT_TOOLTIPS.lassoRoi} />
          </div>

          <p className="text-xs text-textMuted mb-3">
            Pick a saved cohort or lasso ROI from <b>Spatial Explorer</b>, or
            upload a Cell Sets CSV.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Saved Spatial Lasso Selections and Cohorts"
              value={selectedSavedId}
              onChange={(e) => handleSelectSavedLasso(e.target.value)}
              className="border border-borderMain bg-panel text-textMain px-2.5 h-8 rounded-md text-xs min-w-[260px] outline-none focus:border-borderDark"
            >
              <option value="">
                {savedCohorts.length + savedSelections.length > 0
                  ? `-- Choose Saved Cohort / Lasso (${savedCohorts.length + savedSelections.length} available) --`
                  : "-- No Saved Cohorts or Lassos Yet --"}
              </option>
              {savedCohorts.length > 0 && (
                <optgroup label="Saved Cohorts (Filter / Lasso / GeoJSON)">
                  {savedCohorts.map((c) => (
                    <option key={c.id} value={`cohort::${c.id}`}>
                      {c.name}
                      {c.count != null
                        ? ` (${c.count.toLocaleString()} cells)`
                        : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {savedSelections.length > 0 && (
                <optgroup label="Lasso ROIs">
                  {savedSelections.map((sel) => (
                    <option key={sel.id} value={sel.id}>
                      {sel.name} ({sel.count.toLocaleString()} cells)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <span className="text-xs font-semibold text-textMuted uppercase">
              or
            </span>

            <label className="cursor-pointer inline-flex items-center justify-center px-3 h-8 bg-panel text-textMain border border-borderMain rounded-md text-xs font-semibold hover:border-borderDark hover:bg-app transition-colors shadow-xs">
              Upload Cell Sets CSV
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>

            {lassoCells.length > 0 && (
              <div className="flex items-center gap-2 bg-app border border-borderMain px-3 h-8 rounded-md text-xs">
                <span className="text-textMain font-semibold">
                  ROI: {lassoSourceLabel} ({lassoCells.length.toLocaleString()}{" "}
                  cells)
                </span>
                <button
                  type="button"
                  onClick={clearLasso}
                  className="text-danger font-bold hover:underline ml-1 cursor-pointer"
                >
                  ✕ Clear
                </button>
              </div>
            )}
          </div>
        </div>

        {/* STEP 2: NUMERIC & CATEGORICAL FILTERS */}
        <div className="bg-panel border border-borderLight shadow-xs rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold text-textMain">
                2. Filter Cells (Categorical &amp; Numeric QC)
              </h2>
              <InfoTooltip {...EXPORT_TOOLTIPS.filterOperators} />
            </div>

            {/* AND / OR logic toggle */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-textMuted">
                Combine rules:
              </span>
              <SegmentedControl
                size="sm"
                value={filterLogic}
                onChange={setFilterLogic}
                ariaLabel="Filter logic"
                options={[
                  { id: "AND", label: "AND" },
                  { id: "OR", label: "OR" },
                ]}
              />
              <InfoTooltip {...EXPORT_TOOLTIPS.filterLogic} />
            </div>
          </div>

          <div className="flex flex-col gap-2.5 mb-4">
            {filters.length === 0 && (
              <div className="text-xs italic text-textMuted p-2.5 bg-app border border-borderLight rounded">
                No filters applied — matching all {totalCells.toLocaleString()}{" "}
                cells
                {lassoCells.length > 0 ? " inside the active Lasso ROI" : ""}.
              </div>
            )}

            {filters.map((f, i) => {
              const numeric = isNumericCol(f.column);
              const stats = numeric ? numericCols[f.column] : null;
              return (
                <div
                  key={i}
                  className="flex flex-wrap gap-2 items-center bg-app p-2.5 border border-borderMain rounded"
                >
                  {i > 0 && (
                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-panel border border-borderMain text-textMain">
                      {filterLogic}
                    </span>
                  )}

                  {/* Column select */}
                  <select
                    aria-label={`Filter ${i + 1} column`}
                    className="border border-borderMain bg-panel px-2.5 h-8 rounded text-xs font-medium min-w-[180px] outline-none focus:border-primary"
                    value={f.column}
                    onChange={(e) => updateFilter(i, "column", e.target.value)}
                  >
                    {categoricalNames.length > 0 && (
                      <optgroup label="Categorical / Metadata">
                        {categoricalNames.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {numericNames.length > 0 && (
                      <optgroup label="Numeric / QC Metrics">
                        {numericNames.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>

                  {/* Operator select */}
                  <select
                    aria-label={`Filter ${i + 1} operator`}
                    className="border border-borderMain bg-panel px-2 h-8 rounded text-xs font-bold outline-none focus:border-primary"
                    value={f.op || (numeric ? ">=" : "==")}
                    onChange={(e) => updateFilter(i, "op", e.target.value)}
                  >
                    {numeric ? (
                      <>
                        <option value=">=">&gt;=</option>
                        <option value="<=">&lt;=</option>
                        <option value="between">between</option>
                      </>
                    ) : (
                      <>
                        <option value="==">is (==)</option>
                        <option value="!=">is not (!=)</option>
                        <option value="in">in (comma-sep)</option>
                      </>
                    )}
                  </select>

                  {/* Value input(s) */}
                  {numeric ? (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <input
                        type="number"
                        step="any"
                        aria-label={`Filter ${i + 1} value`}
                        value={f.value ?? ""}
                        onChange={(e) =>
                          updateFilter(i, "value", e.target.value)
                        }
                        className="border border-borderMain bg-panel px-2 h-8 w-24 rounded text-xs outline-none focus:border-primary"
                      />
                      {f.op === "between" && (
                        <>
                          <span className="text-xs text-textMuted font-bold">
                            to
                          </span>
                          <input
                            type="number"
                            step="any"
                            aria-label={`Filter ${i + 1} max value`}
                            value={f.value_max ?? ""}
                            onChange={(e) =>
                              updateFilter(i, "value_max", e.target.value)
                            }
                            className="border border-borderMain bg-panel px-2 h-8 w-24 rounded text-xs outline-none focus:border-primary"
                          />
                        </>
                      )}
                      {stats && (
                        <span className="text-[11px] text-textMuted">
                          (range {stats.min}–{stats.max}, med {stats.median})
                        </span>
                      )}
                    </div>
                  ) : f.op === "in" ? (
                    <input
                      type="text"
                      aria-label={`Filter ${i + 1} comma-separated values`}
                      value={f.value ?? ""}
                      onChange={(e) => updateFilter(i, "value", e.target.value)}
                      placeholder="e.g. 0, 1, 2"
                      className="border border-borderMain bg-panel px-2.5 h-8 rounded text-xs flex-1 min-w-[160px] outline-none focus:border-primary"
                    />
                  ) : (
                    <select
                      aria-label={`Filter ${i + 1} value`}
                      className="border border-borderMain bg-panel px-2.5 h-8 rounded text-xs min-w-[160px] outline-none focus:border-primary"
                      value={f.value ?? ""}
                      onChange={(e) => updateFilter(i, "value", e.target.value)}
                    >
                      {(categoricalCols[f.column] || []).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => removeFilter(i)}
                    className="ml-auto text-danger hover:text-danger-dark font-bold px-2 text-sm"
                    title="Remove rule"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2">
            <ToolbarActionButton
              onClick={() => addFilter(false)}
              disabled={isSchemaLoading || allObsCols.length === 0}
            >
              + Add Categorical Rule
            </ToolbarActionButton>
            <ToolbarActionButton
              onClick={() => addFilter(true)}
              disabled={isSchemaLoading || numericNames.length === 0}
            >
              + Add Numeric QC Rule
            </ToolbarActionButton>
            {filters.length > 0 && (
              <ToolbarActionButton
                variant="danger"
                onClick={() => setFilters([])}
                className="ml-auto"
              >
                Clear All Rules
              </ToolbarActionButton>
            )}
          </div>
        </div>

        {/* STEP 3: METADATA COLUMNS & COORDINATES */}
        <div className="bg-panel border border-borderLight shadow-xs rounded-lg p-4">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
            <div>
              <h2 className="text-sm font-bold text-textMain">
                3. Select Metadata Columns &amp; Coordinates
              </h2>
              <p className="text-xs text-textMuted">
                Choose cell metadata columns ({selectedColumns.length}/
                {allObsCols.length} selected) and optional coordinates.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <SearchInput
                value={colSearch}
                onChange={setColSearch}
                placeholder="Search columns…"
                size="sm"
                className="w-40"
              />
              <button
                type="button"
                onClick={() => setSelectedColumns(allObsCols)}
                className="text-xs font-semibold text-textMain hover:underline cursor-pointer"
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setSelectedColumns(categoricalNames)}
                className="text-xs font-semibold text-textMuted hover:text-textMain hover:underline cursor-pointer"
              >
                Categoricals
              </button>
              <button
                type="button"
                onClick={() => setSelectedColumns([])}
                className="text-xs font-semibold text-danger hover:underline cursor-pointer"
              >
                None
              </button>
            </div>
          </div>

          {/* Spatial & UMAP Coordinate toggles */}
          <div className="flex flex-wrap items-center gap-4 mb-3 p-2.5 bg-app border border-borderLight rounded">
            <div className="flex items-center gap-1">
              <span className="text-xs font-bold text-textMain">
                Coordinates:
              </span>
              <InfoTooltip {...EXPORT_TOOLTIPS.coordinates} />
            </div>

            <label className="flex items-center gap-1.5 text-xs font-medium text-textMain cursor-pointer">
              <input
                type="checkbox"
                checked={includeSpatial}
                disabled={!schema?.has_spatial || pseudobulkEnabled}
                onChange={(e) => setIncludeSpatial(e.target.checked)}
                className="accent-primary w-3.5 h-3.5"
              />
              Spatial (spatial_x, spatial_y)
            </label>

            <label className="flex items-center gap-1.5 text-xs font-medium text-textMain cursor-pointer">
              <input
                type="checkbox"
                checked={includeUmap}
                disabled={availableEmbeddings.length === 0 || pseudobulkEnabled}
                onChange={(e) => setIncludeUmap(e.target.checked)}
                className="accent-primary w-3.5 h-3.5"
              />
              UMAP (UMAP_1, UMAP_2)
            </label>

            {includeUmap && availableEmbeddings.length > 1 && (
              <select
                value={selectedEmbedding}
                onChange={(e) => setSelectedEmbedding(e.target.value)}
                className="border border-borderMain bg-panel px-2 h-7 rounded text-xs outline-none"
              >
                {availableEmbeddings.map((emb) => (
                  <option key={emb} value={emb}>
                    {emb}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1.5 max-h-48 overflow-y-auto p-2 border border-borderLight bg-app rounded">
            {filteredObsCols.map((col) => (
              <label
                key={col}
                className="flex items-center gap-1.5 cursor-pointer hover:bg-borderLight px-1.5 py-1 rounded transition"
              >
                <input
                  type="checkbox"
                  checked={selectedColumns.includes(col)}
                  onChange={() => toggleColumn(col)}
                  className="accent-primary cursor-pointer w-3.5 h-3.5 shrink-0"
                />
                <span className="text-xs text-textMain truncate" title={col}>
                  {col}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* STEP 4: GENE EXPRESSION */}
        <div className="bg-panel border border-borderLight shadow-xs rounded-lg p-4">
          <div className="flex justify-between items-center mb-3">
            <div>
              <h2 className="text-sm font-bold text-textMain">
                4. Append Gene Expression (Optional)
              </h2>
              <p className="text-xs text-textMuted">
                Include normalized expression values for selected genes.
              </p>
            </div>
            {selectedGenes.length > 0 && (
              <ToolbarActionButton
                variant="danger"
                size="sm"
                onClick={() => setSelectedGenes([])}
              >
                Clear Genes ({selectedGenes.length})
              </ToolbarActionButton>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div className="flex flex-col gap-2">
              <SearchableStringSelect
                options={availableGenes}
                onSelect={addGene}
                placeholder="Search for a single gene..."
              />
              <textarea
                className="border border-borderMain rounded p-2 text-xs bg-app text-textMain outline-none focus:border-primary resize-y h-20"
                placeholder="Bulk paste genes separated by commas, spaces, or newlines..."
                value={bulkGeneInput}
                onChange={(e) => setBulkGeneInput(e.target.value)}
              />
              <button
                type="button"
                onClick={handleBulkGenes}
                disabled={!bulkGeneInput.trim()}
                className="bg-borderDark text-textInverse font-bold text-xs h-8 rounded hover:bg-textMain transition disabled:opacity-50"
              >
                Add Parsed Genes
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 bg-app border border-borderLight rounded min-h-[116px] content-start">
              {selectedGenes.map((g) => (
                <div
                  key={g}
                  className="flex items-center gap-1.5 bg-panel border border-borderMain text-textMain px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold"
                >
                  {g}
                  <button
                    type="button"
                    onClick={() => removeGene(g)}
                    className="text-textMuted hover:text-danger cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
              {selectedGenes.length === 0 && (
                <span className="text-xs text-textMuted italic">
                  No genes selected.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* STEP 5: FORMAT, PSEUDOBULK & PYTHON SNIPPET */}
        <div className="bg-panel border border-borderLight shadow-xs rounded-lg p-4">
          <h2 className="text-sm font-bold text-textMain mb-3">
            5. Output Format, Pseudobulk &amp; Reproducibility
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            {/* Format selector */}
            <div className="p-3 bg-app border border-borderLight rounded-md">
              <div className="flex items-center gap-1 mb-2">
                <span className="text-xs font-bold text-textMain uppercase">
                  File Format
                </span>
                <InfoTooltip {...EXPORT_TOOLTIPS.exportFormat} />
              </div>
              <SegmentedControl
                variant="neutral"
                value={exportFormat}
                onChange={setExportFormat}
                ariaLabel="Export file format"
                options={[
                  { id: "csv", label: "CSV (.csv)" },
                  { id: "tsv", label: "TSV (.tsv)" },
                  { id: "parquet", label: "Parquet (.parquet)" },
                ]}
              />
            </div>

            {/* Pseudobulk toggle */}
            <div className="p-3 bg-app border border-borderLight rounded">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-textMain uppercase cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pseudobulkEnabled}
                      onChange={(e) => setPseudobulkEnabled(e.target.checked)}
                      className="accent-primary w-3.5 h-3.5"
                    />
                    Pseudobulk Aggregation
                  </label>
                  <InfoTooltip {...EXPORT_TOOLTIPS.pseudobulk} />
                </div>
              </div>

              {pseudobulkEnabled ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Pseudobulk group column"
                      value={pseudobulkCol}
                      onChange={(e) => setPseudobulkCol(e.target.value)}
                      className="flex-1 border border-borderMain bg-panel px-2 h-8 rounded text-xs outline-none"
                    >
                      {categoricalNames.map((c) => (
                        <option key={c} value={c}>
                          Group by: {c}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Pseudobulk aggregation function"
                      value={pseudobulkAgg}
                      onChange={(e) => setPseudobulkAgg(e.target.value)}
                      className="border border-borderMain bg-panel px-2 h-8 rounded text-xs font-bold outline-none"
                    >
                      <option value="mean">Mean</option>
                      <option value="sum">Sum</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-textMuted">
                    Cell-level coordinates (XY/UMAP) are omitted in Pseudobulk
                    mode. Select at least 1 gene in Step 4 to aggregate.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-textMuted">
                  Exporting individual cell rows. Enable to aggregate per
                  cluster or sample.
                </p>
              )}
            </div>
          </div>

          {/* Reproducible Python / Scanpy Snippet */}
          <div className="border border-borderLight rounded bg-app p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowSnippet((v) => !v)}
                  className="text-xs font-semibold text-textMain hover:underline cursor-pointer"
                >
                  {showSnippet
                    ? "▼ Hide Python / Scanpy Snippet"
                    : "▶ Show Reproducible Python / Scanpy Snippet"}
                </button>
                <InfoTooltip {...EXPORT_TOOLTIPS.pythonSnippet} />
              </div>
              {showSnippet && (
                <button
                  type="button"
                  onClick={handleCopySnippet}
                  className="text-xs font-bold px-2.5 py-1 rounded border border-borderMain bg-panel hover:bg-borderLight text-textMain"
                >
                  {copiedSnippet ? "Copied!" : "Copy Code"}
                </button>
              )}
            </div>
            {showSnippet && (
              <pre className="mt-2.5 p-3 rounded bg-slate-900 text-slate-100 text-[11px] leading-relaxed overflow-x-auto max-h-64">
                <code>{pythonSnippet}</code>
              </pre>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Live Match Preview & Download */}
      <div className="w-full lg:w-96 shrink-0 flex flex-col gap-4">
        <div className="bg-panel border border-borderLight shadow-lg rounded-lg p-5 flex flex-col sticky top-4">
          <div className="flex items-center justify-between border-b border-borderLight pb-2 mb-3">
            <div className="flex items-center gap-1">
              <h2 className="text-base font-bold text-textMain">
                Live Match & Export
              </h2>
              <InfoTooltip {...EXPORT_TOOLTIPS.livePreview} />
            </div>
            {isPreviewLoading && (
              <span className="text-[11px] text-primary font-semibold animate-pulse">
                Updating...
              </span>
            )}
          </div>

          {/* Matched KPI Banner */}
          <div className="bg-app border border-borderLight rounded-lg p-3 mb-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-textMuted uppercase">
                Matched Cells
              </span>
              <span className="text-xs font-bold text-textMain tabular-nums">
                {pctMatched.toFixed(1)}%
              </span>
            </div>
            <div className="text-xl font-bold tracking-tight text-textMain tabular-nums mt-0.5">
              {matchedCells.toLocaleString()}
              <span className="text-xs font-normal text-textMuted ml-1.5">
                / {totalCells.toLocaleString()}
              </span>
            </div>
            <div className="w-full h-1.5 bg-borderLight rounded-full overflow-hidden mt-2">
              <div
                className="h-full bg-ink transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, pctMatched))}%` }}
              />
            </div>
          </div>

          {/* Compact WebGL Spatial Preview */}
          {schema?.has_spatial && (
            <div className="mb-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-bold text-textMuted uppercase">
                  Spatial Preview
                </span>
                {previewData?.available_slides?.length > 1 && (
                  <select
                    aria-label="Preview slide selector"
                    value={previewSlide || previewData.active_slide || ""}
                    onChange={(e) => setPreviewSlide(e.target.value)}
                    className="border border-borderMain bg-app px-2 py-0.5 rounded text-[11px] text-textMain outline-none"
                  >
                    {previewData.available_slides.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="w-full h-48 bg-white border border-borderLight rounded overflow-hidden">
                {previewTraces.length > 0 ? (
                  <Plot
                    data={previewTraces}
                    layout={{
                      autosize: true,
                      margin: { l: 4, r: 4, t: 4, b: 4 },
                      showlegend: false,
                      paper_bgcolor: "#ffffff",
                      plot_bgcolor: "#ffffff",
                      xaxis: {
                        visible: false,
                        scaleanchor: "y",
                        scaleratio: 1,
                        constrain: "domain",
                      },
                      yaxis: {
                        visible: false,
                        constrain: "domain",
                      },
                      dragmode: false,
                    }}
                    config={{ displayModeBar: false, responsive: true }}
                    useResizeHandler
                    style={{ width: "100%", height: "100%" }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-textMuted">
                    {isPreviewLoading
                      ? "Loading spatial preview..."
                      : "No coordinates to preview"}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Compact Summary List */}
          <div className="space-y-1.5 text-xs border-t border-b border-borderLight py-3 mb-4">
            <div className="flex justify-between">
              <span className="text-textMuted font-semibold">Lasso ROI:</span>
              <span className="font-bold text-textMain">
                {lassoCells.length > 0
                  ? `${lassoSourceLabel} (${lassoCells.length.toLocaleString()})`
                  : "None"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-textMuted font-semibold">
                Filter Rules:
              </span>
              <span className="font-bold text-textMain tabular-nums">
                {filters.length} ({filterLogic})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-textMuted font-semibold">
                Metadata Cols:
              </span>
              <span className="font-bold text-textMain">
                {selectedColumns.length}
                {includeSpatial && !pseudobulkEnabled ? " + XY" : ""}
                {includeUmap && !pseudobulkEnabled ? " + UMAP" : ""}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-textMuted font-semibold">Genes:</span>
              <span className="font-bold text-success">
                {selectedGenes.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-textMuted font-semibold">Output Mode:</span>
              <span className="font-bold text-textMain uppercase">
                {pseudobulkEnabled && pseudobulkCol
                  ? `Pseudobulk (${pseudobulkAgg}) • ${exportFormat}`
                  : `Cell-Level • ${exportFormat}`}
              </span>
            </div>
          </div>

          {exportNotice && (
            <div className="mb-3 px-3 py-2 rounded border border-danger/40 bg-danger-light text-danger-dark text-xs font-semibold flex items-start justify-between gap-2">
              <span>{exportNotice.text}</span>
              <button
                type="button"
                onClick={() => setExportNotice(null)}
                className="text-danger hover:opacity-75 font-bold shrink-0"
                aria-label="Dismiss notice"
              >
                ✕
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting || matchedCells === 0}
            className={`w-full py-2.5 rounded text-sm font-bold text-textInverse shadow-md transition-colors ${
              isExporting || matchedCells === 0
                ? "bg-borderDark cursor-not-allowed"
                : "bg-primary hover:bg-primary-dark"
            }`}
          >
            {isExporting
              ? `Compiling ${exportFormat.toUpperCase()}...`
              : `Download ${exportFormat.toUpperCase()}`}
          </button>
        </div>
      </div>
      </div>
      </div>
      )}
    </div>
  );
}
