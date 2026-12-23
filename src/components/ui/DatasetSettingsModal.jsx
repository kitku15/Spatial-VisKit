"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Info,
  Layers,
  Plus,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import SlidingPillGroup from "./SlidingPillGroup";

const TABS = [
  { id: "general", label: "General & Spatial", icon: Settings },
  { id: "annotations", label: "Annotations & Sets", icon: Layers },
  { id: "display", label: "Display & Embeddings", icon: Sliders },
  { id: "advanced", label: "Advanced & JSON", icon: Code2 },
];

const SPATIAL_KEY_HINTS = new Set([
  "global",
  "spatial",
  "X_spatial",
  "X_global",
]);

const SUGGESTED_EXTRA_OBS = [
  "Manual_annotation",
  "Final_Annotation",
  "fov",
  "sample_id",
  "slide_id",
  "spatial_microenvironment",
  "DiseaseType",
  "Condition",
  "TreatmentResponse",
  "roi_class",
  "roi_biopsy_id",
  "muspan_region",
];

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function decodeBase64Utf8(b64) {
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function prettyLabel(col) {
  return String(col || "")
    .replace(/^obs\//, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function buildInitialForm(cfg) {
  if (!cfg) {
    return {
      zarr_filename: "",
      tf_zarr_filename: "",
      spatial_key: "global",
      slide_col: "",
      sample_col: "",
      primary_annotation: "",
      has_segmentations: true,
      dynamic_annotations: [],
      extra_obs_sets: [],
      available_embeddings: [],
    };
  }
  return {
    zarr_filename: cfg.zarr_filename || "",
    tf_zarr_filename: cfg.tf_zarr_filename || "",
    spatial_key: cfg.spatial_key || "global",
    slide_col: cfg.slide_col || "",
    sample_col: cfg.sample_col || "",
    primary_annotation: cfg.primary_annotation || "",
    has_segmentations: cfg.has_segmentations !== false,
    dynamic_annotations: Array.isArray(cfg.dynamic_annotations)
      ? cfg.dynamic_annotations.map((d) => ({
          name: d?.name || "",
          prefix: d?.prefix || "",
        }))
      : [],
    extra_obs_sets: Array.isArray(cfg.extra_obs_sets)
      ? cfg.extra_obs_sets.map((s) => ({
          name: s?.name || "",
          path: s?.path || "",
        }))
      : [],
    available_embeddings: Array.isArray(cfg.available_embeddings)
      ? cfg.available_embeddings.map((e) => ({
          name: e?.name || "",
          path: e?.path || "",
        }))
      : [],
  };
}

function buildCleanConfigJson(form) {
  const out = {
    zarr_filename: form.zarr_filename.trim(),
    ...(form.tf_zarr_filename.trim()
      ? { tf_zarr_filename: form.tf_zarr_filename.trim() }
      : {}),
    spatial_key: form.spatial_key.trim() || "global",
    slide_col: form.slide_col || null,
    sample_col: form.sample_col || null,
    primary_annotation: form.primary_annotation || "",
    has_segmentations: Boolean(form.has_segmentations),
    dynamic_annotations: form.dynamic_annotations
      .filter((d) => d.name.trim() && d.prefix.trim())
      .map((d) => ({ name: d.name.trim(), prefix: d.prefix.trim() })),
    extra_obs_sets: form.extra_obs_sets
      .filter((s) => s.name.trim() && s.path.trim())
      .map((s) => ({
        name: s.name.trim(),
        path: s.path.startsWith("obs/") ? s.path.trim() : `obs/${s.path.trim()}`,
      })),
  };
  const validEmbeddings = form.available_embeddings
    .filter((e) => e.name.trim() && e.path.trim())
    .map((e) => ({
      name: e.name.trim(),
      path: e.path.startsWith("obsm/")
        ? e.path.trim()
        : `obsm/${e.path.trim()}`,
    }));
  if (validEmbeddings.length > 0) {
    out.available_embeddings = validEmbeddings;
  }
  return out;
}

export default function DatasetSettingsModal({
  isOpen,
  onClose,
  datasetConfig,
  allColumns = [],
}) {
  const [activeTab, setActiveTab] = useState("general");
  const [form, setForm] = useState(() => buildInitialForm(datasetConfig));
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (datasetConfig && isOpen) {
      setForm(buildInitialForm(datasetConfig));
      setImportError("");
      setCopied(false);
    }
  }, [datasetConfig, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const obsColumns = useMemo(() => {
    const src =
      allColumns && allColumns.length > 0
        ? allColumns
        : datasetConfig?.obs_columns || [];
    return [...src]
      .filter((c) => typeof c === "string" && !c.startsWith("_"))
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [allColumns, datasetConfig]);

  const obsSet = useMemo(() => new Set(obsColumns), [obsColumns]);

  // Strictly categorical / discrete low-cardinality columns (< 100 unique values)
  // provided by /api/metadata so continuous numeric columns (e.g. Mean.DAPI, Area)
  // can never be selected as categorical obs sets.
  const categoricalObsColumns = useMemo(() => {
    const backendCats = datasetConfig?.categorical_obs_columns;
    if (Array.isArray(backendCats) && backendCats.length > 0) {
      return [...backendCats].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" }),
      );
    }
    return obsColumns;
  }, [datasetConfig, obsColumns]);

  const categoricalObsSet = useMemo(
    () => new Set(categoricalObsColumns),
    [categoricalObsColumns],
  );

  const categoricalObsCounts = useMemo(
    () => datasetConfig?.categorical_obs_counts || {},
    [datasetConfig],
  );

  const obsmKeys = useMemo(() => {
    const keys = datasetConfig?.obsm_keys || [];
    return [...keys].filter((k) => typeof k === "string" && !k.startsWith("_"));
  }, [datasetConfig]);

  const obsmSet = useMemo(() => new Set(obsmKeys), [obsmKeys]);

  // Auto-detect dynamic clustering prefixes ({prefix}_n{N}_r{R}) in obs_columns
  const detectedPrefixes = useMemo(() => {
    const counts = new Map();
    for (const col of obsColumns) {
      const m = col.match(/^(.+)_n(\d+)_r([\d.]+)$/);
      if (m) {
        const prefix = m[1];
        counts.set(prefix, (counts.get(prefix) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([prefix, count]) => ({ prefix, count }))
      .sort((a, b) => b.count - a.count || a.prefix.localeCompare(b.prefix));
  }, [obsColumns]);

  const prefixMatchCount = (prefix) => {
    const p = (prefix || "").trim();
    if (!p) return 0;
    const re = new RegExp(
      `^${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_n\\d+_r[\\d.]+$`,
    );
    return obsColumns.filter((c) => re.test(c)).length;
  };

  // Embedding candidates from obsm (excluding spatial coordinates)
  const embeddingObsmKeys = useMemo(
    () =>
      obsmKeys.filter(
        (k) => !SPATIAL_KEY_HINTS.has(k) && !k.startsWith("spatial_"),
      ),
    [obsmKeys],
  );

  // Quick-add suggestions for extra_obs_sets (only genuinely categorical columns)
  const suggestedExtraCols = useMemo(() => {
    const existing = new Set(
      form.extra_obs_sets.map((s) => (s.path || "").replace(/^obs\//, "")),
    );
    return SUGGESTED_EXTRA_OBS.filter(
      (c) => categoricalObsSet.has(c) && !existing.has(c),
    );
  }, [categoricalObsSet, form.extra_obs_sets]);

  // Validation checks grouped by tab
  const validation = useMemo(() => {
    const warnings = {
      general: [],
      annotations: [],
      display: [],
      advanced: [],
    };
    if (!form.spatial_key.trim()) {
      warnings.general.push("Spatial Coordinates Key is required.");
    } else if (obsmKeys.length > 0 && !obsmSet.has(form.spatial_key.trim())) {
      warnings.general.push(
        `Spatial key "${form.spatial_key}" was not found in obsm (${obsmKeys.join(", ")}).`,
      );
    }
    if (form.slide_col && obsColumns.length > 0 && !obsSet.has(form.slide_col)) {
      warnings.general.push(
        `Slide column "${form.slide_col}" is not in obs columns.`,
      );
    }
    if (
      form.sample_col &&
      obsColumns.length > 0 &&
      !obsSet.has(form.sample_col)
    ) {
      warnings.general.push(
        `Sample column "${form.sample_col}" is not in obs columns.`,
      );
    }
    if (
      form.primary_annotation &&
      obsColumns.length > 0 &&
      !obsSet.has(form.primary_annotation)
    ) {
      warnings.general.push(
        `Primary annotation "${form.primary_annotation}" is not in obs columns.`,
      );
    }

    form.dynamic_annotations.forEach((d, idx) => {
      if (!d.name.trim() || !d.prefix.trim()) {
        warnings.annotations.push(
          `Dynamic annotation #${idx + 1} needs both a display name and a prefix.`,
        );
      } else if (obsColumns.length > 0 && prefixMatchCount(d.prefix) === 0) {
        warnings.annotations.push(
          `Prefix "${d.prefix}" matches 0 columns of pattern ${d.prefix}_n{N}_r{R}.`,
        );
      }
    });

    form.extra_obs_sets.forEach((s, idx) => {
      const col = (s.path || "").replace(/^obs\//, "").trim();
      if (!s.name.trim() || !col) {
        warnings.annotations.push(
          `Extra obs set #${idx + 1} needs both a display name and an obs column.`,
        );
      } else if (obsColumns.length > 0 && !obsSet.has(col)) {
        warnings.annotations.push(
          `Extra obs set "${s.name}" references missing column "${col}".`,
        );
      } else if (
        Array.isArray(datasetConfig?.categorical_obs_columns) &&
        !categoricalObsSet.has(col)
      ) {
        warnings.annotations.push(
          `Extra obs set "${s.name}" uses "${col}", which is continuous or has ≥ 100 unique values and will break categorical views. Please remove or replace it.`,
        );
      }
    });

    form.available_embeddings.forEach((e, idx) => {
      const key = (e.path || "").replace(/^obsm\//, "").trim();
      if (!e.name.trim() || !key) {
        warnings.display.push(
          `Embedding #${idx + 1} needs both a display name and an obsm key.`,
        );
      } else if (obsmKeys.length > 0 && !obsmSet.has(key)) {
        warnings.display.push(
          `Embedding "${e.name}" references missing obsm key "${key}".`,
        );
      }
    });

    if (!form.zarr_filename.trim()) {
      warnings.advanced.push("Primary Zarr filename cannot be empty.");
    }

    return warnings;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, obsColumns, obsSet, obsmKeys, obsmSet]);

  const cleanJsonObj = useMemo(() => buildCleanConfigJson(form), [form]);
  const cleanJsonStr = useMemo(
    () => JSON.stringify(cleanJsonObj, null, 2),
    [cleanJsonObj],
  );

  // Detect changed fields relative to current datasetConfig
  const changedFields = useMemo(() => {
    const base = buildCleanConfigJson(buildInitialForm(datasetConfig));
    const diffs = {};
    for (const key of Object.keys(cleanJsonObj)) {
      if (JSON.stringify(cleanJsonObj[key]) !== JSON.stringify(base[key])) {
        diffs[key] = cleanJsonObj[key];
      }
    }
    // Also detect if tf_zarr_filename or available_embeddings were cleared
    if (base.tf_zarr_filename && !cleanJsonObj.tf_zarr_filename) {
      diffs.tf_zarr_filename = "";
    }
    if (
      base.available_embeddings?.length > 0 &&
      !cleanJsonObj.available_embeddings
    ) {
      diffs.available_embeddings = [];
    }
    return diffs;
  }, [cleanJsonObj, datasetConfig]);

  const hasUrlConfigOverride =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("config");

  if (!isOpen) return null;

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleApply = () => {
    const params = new URLSearchParams(window.location.search);
    const existingOverrides = params.get("config")
      ? (() => {
          try {
            return JSON.parse(decodeBase64Utf8(params.get("config")));
          } catch {
            return {};
          }
        })()
      : {};
    const merged = { ...existingOverrides, ...changedFields };
    if (Object.keys(merged).length > 0) {
      params.set("config", encodeBase64Utf8(JSON.stringify(merged)));
    } else {
      params.delete("config");
    }
    window.location.search = params.toString();
  };

  const handleResetAllOverrides = () => {
    const params = new URLSearchParams(window.location.search);
    params.delete("config");
    window.location.search = params.toString();
  };

  const handleDownload = () => {
    const blob = new Blob([cleanJsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dataset_config.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(cleanJsonStr);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("File must contain a JSON object.");
        }
        setForm((prev) => buildInitialForm({ ...prev, ...parsed }));
      } catch (err) {
        setImportError(
          `Could not parse JSON: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const totalWarnings =
    validation.general.length +
    validation.annotations.length +
    validation.display.length +
    validation.advanced.length;
  const changedCount = Object.keys(changedFields).length;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 svk-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dataset-settings-title"
        className="bg-panel text-textMain border border-borderMain rounded-xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[88vh] overflow-hidden svk-pop-in"
      >
        {/* Header */}
        <div className="flex justify-between items-start gap-4 px-6 py-4 border-b border-borderLight bg-panel shrink-0">
          <div>
            <h2
              id="dataset-settings-title"
              className="text-base font-bold text-textMain flex items-center gap-2"
            >
              <Settings size={18} className="text-primary" aria-hidden="true" />
              Dataset Configuration Editor
            </h2>
            <p className="text-xs text-textMuted mt-0.5">
              Customize every field in{" "}
              <code className="px-1 py-0.5 rounded bg-app text-textMain text-[11px]">
                dataset_config.json
              </code>{" "}
              with live Zarr schema guidance. Apply for this session or download
              to make permanent.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-textMuted hover:text-danger hover:bg-danger-light transition-colors cursor-pointer shrink-0"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <SlidingPillGroup
          value={activeTab}
          variant="underline"
          role="tablist"
          aria-label="Dataset settings sections"
          className="flex items-center gap-1 px-6 pt-2.5 border-b border-borderLight bg-app/50 shrink-0 overflow-x-auto"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const warnCount = validation[tab.id].length;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative z-10 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? "text-primary bg-panel rounded-t-md"
                    : "text-textMuted hover:text-textMain"
                }`}
              >
                <Icon size={13} aria-hidden="true" />
                {tab.label}
                {warnCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-warning-light text-warning-dark">
                    {warnCount}
                  </span>
                )}
              </button>
            );
          })}
        </SlidingPillGroup>

        {/* Tab Body */}
        <div className="p-6 flex-1 overflow-y-auto bg-panel text-xs space-y-5">
          {/* Active tab warnings banner */}
          {validation[activeTab].length > 0 && (
            <div className="rounded-lg border border-warning/40 bg-warning-light/60 px-3.5 py-2.5 text-warning-dark space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={14} />
                Check these settings before applying:
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {validation[activeTab].map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {/* TAB 1: GENERAL & SPATIAL */}
          {activeTab === "general" && (
            <div className="space-y-5">
              {/* Spatial Key */}
              <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-textMain text-xs">
                    Spatial Coordinates Key (<code>obsm</code>)
                  </label>
                  {obsmSet.has(form.spatial_key) ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-success-dark">
                      <CheckCircle2 size={12} /> Found in Zarr
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-warning-dark">
                      <AlertTriangle size={12} /> Not found in obsm
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-textMuted leading-relaxed">
                  The 2D coordinate matrix in <code>obsm/</code> used to draw
                  cells in tissue space. Usually <code>global</code> (CosMx) or{" "}
                  <code>spatial</code> (Xenium). Do <strong>not</strong> select
                  a UMAP/PCA embedding here.
                </p>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={obsmSet.has(form.spatial_key) ? form.spatial_key : "__custom__"}
                    onChange={(e) => {
                      if (e.target.value !== "__custom__") {
                        updateField("spatial_key", e.target.value);
                      }
                    }}
                    className="flex-1 min-w-[200px] border border-borderMain rounded-md px-3 py-2 bg-panel text-textMain outline-none focus:border-primary cursor-pointer"
                  >
                    {obsmKeys.map((k) => (
                      <option key={k} value={k}>
                        {k}
                        {SPATIAL_KEY_HINTS.has(k) ? " (Recommended)" : ""}
                      </option>
                    ))}
                    {!obsmSet.has(form.spatial_key) && (
                      <option value="__custom__">
                        Custom: {form.spatial_key || "(empty)"}
                      </option>
                    )}
                  </select>
                  <input
                    type="text"
                    value={form.spatial_key}
                    onChange={(e) => updateField("spatial_key", e.target.value)}
                    placeholder="e.g. global or spatial"
                    className="w-44 border border-borderMain rounded-md px-3 py-2 bg-panel text-textMain font-mono outline-none focus:border-primary"
                  />
                </div>
              </div>

              {/* Slide & Sample Hierarchy */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-2">
                  <label className="block font-bold text-textMain">
                    Slide Column (<code>slide_col</code>)
                  </label>
                  <p className="text-[11px] text-textMuted leading-relaxed">
                    Top-level grouping in Spatial Filters (e.g.{" "}
                    <code>slide_id</code>). Choose <em>None</em> if your dataset
                    has only one tissue slide.
                  </p>
                  <select
                    value={form.slide_col}
                    onChange={(e) => updateField("slide_col", e.target.value)}
                    className="w-full border border-borderMain rounded-md px-3 py-2 bg-panel text-textMain outline-none focus:border-primary cursor-pointer"
                  >
                    <option value="">-- None (Single Slide) --</option>
                    {categoricalObsColumns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                        {categoricalObsCounts[c]
                          ? ` (${categoricalObsCounts[c]})`
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-2">
                  <label className="block font-bold text-textMain">
                    Sample Column (<code>sample_col</code>)
                  </label>
                  <p className="text-[11px] text-textMuted leading-relaxed">
                    Second-level biopsy/region grouping inside each slide (e.g.{" "}
                    <code>sample_id</code>). Used for Spatial Stats, 3D sample
                    badges, and Composition.
                  </p>
                  <select
                    value={form.sample_col}
                    onChange={(e) => updateField("sample_col", e.target.value)}
                    className="w-full border border-borderMain rounded-md px-3 py-2 bg-panel text-textMain outline-none focus:border-primary cursor-pointer"
                  >
                    <option value="">-- None --</option>
                    {categoricalObsColumns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                        {categoricalObsCounts[c]
                          ? ` (${categoricalObsCounts[c]})`
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Primary Annotation */}
              <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-2">
                <label className="block font-bold text-textMain">
                  Primary Cell Type Annotation (<code>primary_annotation</code>)
                </label>
                <p className="text-[11px] text-textMuted leading-relaxed">
                  Default cell-type label column used across downstream analysis
                  tabs (e.g. <code>Manual_annotation</code>,{" "}
                  <code>Final_Annotation</code>, or a Leiden/CellTypist column).
                  Only categorical columns (&lt; 100 groups) are shown.
                </p>
                <select
                  value={form.primary_annotation}
                  onChange={(e) =>
                    updateField("primary_annotation", e.target.value)
                  }
                  className="w-full border border-borderMain rounded-md px-3 py-2 bg-panel text-textMain outline-none focus:border-primary cursor-pointer"
                >
                  <option value="">-- Not Set --</option>
                  {categoricalObsColumns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                      {categoricalObsCounts[c]
                        ? ` (${categoricalObsCounts[c]} groups)`
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* TAB 2: ANNOTATIONS & SETS */}
          {activeTab === "annotations" && (
            <div className="space-y-6">
              {/* Dynamic Annotations */}
              <section className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-textMain text-xs">
                      Dynamic Clustering Annotations (
                      <code>dynamic_annotations</code>)
                    </h3>
                    <p className="text-[11px] text-textMuted mt-0.5 leading-relaxed">
                      Prefix groups that respond to the sidebar{" "}
                      <strong>Neighbors (n)</strong> &amp;{" "}
                      <strong>Resolution (r)</strong> selectors. Each prefix
                      must match columns named{" "}
                      <code>{"{prefix}_n{N}_r{R}"}</code> in <code>obs</code>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateField("dynamic_annotations", [
                        ...form.dynamic_annotations,
                        { name: "", prefix: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-primary text-textInverse font-semibold hover:bg-primary-dark transition-colors shrink-0 cursor-pointer"
                  >
                    <Plus size={12} />
                    Add Prefix
                  </button>
                </div>

                {/* Auto-detected prefixes helper */}
                {detectedPrefixes.length > 0 && (
                  <div className="rounded-lg border border-borderLight bg-app/50 px-3 py-2.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-textMuted flex items-center gap-1.5">
                      <Sparkles size={12} className="text-primary" />
                      Detected clustering prefixes in this Zarr (click to add):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detectedPrefixes.map(({ prefix, count }) => {
                        const already = form.dynamic_annotations.some(
                          (d) => d.prefix === prefix,
                        );
                        return (
                          <button
                            key={prefix}
                            type="button"
                            disabled={already}
                            onClick={() =>
                              updateField("dynamic_annotations", [
                                ...form.dynamic_annotations,
                                {
                                  name: `Cell Clusters (${prefix})`,
                                  prefix,
                                },
                              ])
                            }
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                              already
                                ? "bg-panel text-textMuted border-borderLight opacity-50 cursor-default"
                                : "bg-panel text-textMain border-borderMain hover:border-primary hover:text-primary cursor-pointer"
                            }`}
                          >
                            {already ? <Check size={11} /> : <Plus size={11} />}
                            <code>{prefix}</code>
                            <span className="text-[10px] text-textMuted">
                              ({count})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {form.dynamic_annotations.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-borderMain p-4 text-center text-textMuted">
                    No dynamic clustering annotations configured. (Optional in
                    Lite Mode; recommended in Full Mode.)
                  </div>
                ) : (
                  <div className="space-y-2">
                    {form.dynamic_annotations.map((item, idx) => {
                      const matches = prefixMatchCount(item.prefix);
                      return (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-borderLight bg-app/40 p-2.5"
                        >
                          <input
                            type="text"
                            placeholder="Display Name (e.g. Cell Clusters (Leiden))"
                            value={item.name}
                            onChange={(e) => {
                              const next = [...form.dynamic_annotations];
                              next[idx] = { ...next[idx], name: e.target.value };
                              updateField("dynamic_annotations", next);
                            }}
                            className="flex-1 min-w-[170px] border border-borderMain rounded px-2.5 py-1.5 bg-panel text-textMain outline-none focus:border-primary"
                          />
                          <input
                            type="text"
                            placeholder="Prefix (e.g. leiden)"
                            value={item.prefix}
                            onChange={(e) => {
                              const next = [...form.dynamic_annotations];
                              next[idx] = {
                                ...next[idx],
                                prefix: e.target.value,
                              };
                              updateField("dynamic_annotations", next);
                            }}
                            className="w-44 border border-borderMain rounded px-2.5 py-1.5 bg-panel text-textMain font-mono outline-none focus:border-primary"
                          />
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${
                              matches > 0
                                ? "bg-success-light text-success-dark"
                                : "bg-warning-light text-warning-dark"
                            }`}
                          >
                            {matches} {matches === 1 ? "match" : "matches"}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                "dynamic_annotations",
                                form.dynamic_annotations.filter(
                                  (_, i) => i !== idx,
                                ),
                              )
                            }
                            className="p-1.5 rounded text-textMuted hover:text-danger hover:bg-danger-light/60 transition-colors cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Extra Obs Sets */}
              <section className="pt-5 border-t border-borderLight space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-textMain text-xs">
                      Extra Color-By Categories (<code>extra_obs_sets</code>)
                    </h3>
                    <p className="text-[11px] text-textMuted mt-0.5 leading-relaxed">
                      Static categorical <code>obs/</code> columns exposed in
                      the Interactive Explorer&rsquo;s <strong>Color By</strong>{" "}
                      dropdown (e.g., Manual Annotation, FOV, Sample ID, ROI
                      Class, Disease Type). Only categorical columns with fewer
                      than 100 unique values are listed (continuous numeric
                      columns like <code>Mean.DAPI</code> or <code>Area</code>{" "}
                      are filtered out automatically).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateField("extra_obs_sets", [
                        ...form.extra_obs_sets,
                        { name: "", path: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-primary text-textInverse font-semibold hover:bg-primary-dark transition-colors shrink-0 cursor-pointer"
                  >
                    <Plus size={12} />
                    Add Category
                  </button>
                </div>

                {suggestedExtraCols.length > 0 && (
                  <div className="rounded-lg border border-borderLight bg-app/50 px-3 py-2.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-textMuted flex items-center gap-1.5">
                      <Sparkles size={12} className="text-primary" />
                      Quick-add useful columns found in this dataset:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestedExtraCols.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() =>
                            updateField("extra_obs_sets", [
                              ...form.extra_obs_sets,
                              { name: prettyLabel(col), path: `obs/${col}` },
                            ])
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-panel text-textMain border border-borderMain hover:border-primary hover:text-primary transition-colors cursor-pointer"
                        >
                          <Plus size={11} />
                          {col}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {form.extra_obs_sets.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-borderMain p-4 text-center text-textMuted">
                    No extra obs categories added yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {form.extra_obs_sets.map((item, idx) => {
                      const col = (item.path || "").replace(/^obs\//, "");
                      return (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-borderLight bg-app/40 p-2.5"
                        >
                          <input
                            type="text"
                            placeholder="Display Label (e.g. Manual Annotation)"
                            value={item.name}
                            onChange={(e) => {
                              const next = [...form.extra_obs_sets];
                              next[idx] = { ...next[idx], name: e.target.value };
                              updateField("extra_obs_sets", next);
                            }}
                            className="flex-1 min-w-[160px] border border-borderMain rounded px-2.5 py-1.5 bg-panel text-textMain outline-none focus:border-primary"
                          />
                          <select
                            value={categoricalObsSet.has(col) ? col : ""}
                            onChange={(e) => {
                              const nextCol = e.target.value;
                              const next = [...form.extra_obs_sets];
                              next[idx] = {
                                name: next[idx].name || prettyLabel(nextCol),
                                path: nextCol ? `obs/${nextCol}` : "",
                              };
                              updateField("extra_obs_sets", next);
                            }}
                            className="w-60 border border-borderMain rounded px-2.5 py-1.5 bg-panel text-textMain font-mono outline-none focus:border-primary cursor-pointer"
                          >
                            <option value="">
                              -- Select categorical column --
                            </option>
                            {categoricalObsColumns.map((c) => (
                              <option key={c} value={c}>
                                obs/{c}
                                {categoricalObsCounts[c]
                                  ? ` (${categoricalObsCounts[c]})`
                                  : ""}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                "extra_obs_sets",
                                form.extra_obs_sets.filter((_, i) => i !== idx),
                              )
                            }
                            className="p-1.5 rounded text-textMuted hover:text-danger hover:bg-danger-light/60 transition-colors cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: DISPLAY & EMBEDDINGS */}
          {activeTab === "display" && (
            <div className="space-y-5">
              {/* Cell Segmentations Toggle */}
              <div className="rounded-lg border border-borderLight bg-app/40 p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="font-bold text-textMain">
                    Enable Cell Boundary Polygons (
                    <code>has_segmentations</code>)
                  </div>
                  <p className="text-[11px] text-textMuted leading-relaxed">
                    When enabled, tissue views load filled cell polygons from{" "}
                    <code>aux_data/segmentations/*.json</code>. Turn this{" "}
                    <strong>off</strong> if your bundle only contains cell
                    centroids or if you prefer fast point rendering everywhere.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 shrink-0 pt-0.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.has_segmentations}
                    onChange={(e) =>
                      updateField("has_segmentations", e.target.checked)
                    }
                    className="w-4 h-4 accent-primary cursor-pointer"
                  />
                  <span className="font-semibold text-textMain">
                    {form.has_segmentations ? "Enabled" : "Disabled"}
                  </span>
                </label>
              </div>

              {/* Available Embeddings */}
              <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-textMain">
                      Available Embeddings (<code>available_embeddings</code>)
                    </h3>
                    <p className="text-[11px] text-textMuted mt-0.5 leading-relaxed">
                      Optional explicit list of <code>obsm/</code> embeddings
                      (e.g. <code>obsm/X_umap</code>) shown in Lite Mode. Leave
                      empty in Full Mode to auto-discover all{" "}
                      <code>X_umap*</code> embeddings from Zarr.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateField("available_embeddings", [
                        ...form.available_embeddings,
                        { name: "", path: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-primary text-textInverse font-semibold hover:bg-primary-dark transition-colors shrink-0 cursor-pointer"
                  >
                    <Plus size={12} />
                    Add Embedding
                  </button>
                </div>

                {form.available_embeddings.length === 0 ? (
                  <div className="rounded-md border border-dashed border-borderMain bg-panel/60 px-3 py-2.5 text-[11px] text-textMuted flex items-center gap-2">
                    <Info size={13} className="shrink-0 text-primary" />
                    Using automatic discovery from Zarr{" "}
                    <code>obsm/</code> ({embeddingObsmKeys.length} detected:{" "}
                    {embeddingObsmKeys.slice(0, 4).join(", ") || "none"}).
                  </div>
                ) : (
                  <div className="space-y-2">
                    {form.available_embeddings.map((emb, idx) => {
                      const key = (emb.path || "").replace(/^obsm\//, "");
                      return (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-2 rounded-md border border-borderLight bg-panel p-2"
                        >
                          <input
                            type="text"
                            placeholder="Display Name (e.g. UMAP)"
                            value={emb.name}
                            onChange={(e) => {
                              const next = [...form.available_embeddings];
                              next[idx] = { ...next[idx], name: e.target.value };
                              updateField("available_embeddings", next);
                            }}
                            className="flex-1 min-w-[140px] border border-borderMain rounded px-2.5 py-1.5 bg-app text-textMain outline-none focus:border-primary"
                          />
                          <select
                            value={obsmSet.has(key) ? key : ""}
                            onChange={(e) => {
                              const nextKey = e.target.value;
                              const next = [...form.available_embeddings];
                              next[idx] = {
                                name: next[idx].name || nextKey,
                                path: nextKey ? `obsm/${nextKey}` : "",
                              };
                              updateField("available_embeddings", next);
                            }}
                            className="w-56 border border-borderMain rounded px-2.5 py-1.5 bg-app text-textMain font-mono outline-none focus:border-primary cursor-pointer"
                          >
                            <option value="">-- Select obsm key --</option>
                            {embeddingObsmKeys.map((k) => (
                              <option key={k} value={k}>
                                obsm/{k}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                "available_embeddings",
                                form.available_embeddings.filter(
                                  (_, i) => i !== idx,
                                ),
                              )
                            }
                            className="p-1.5 rounded text-textMuted hover:text-danger hover:bg-danger-light/60 transition-colors cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: ADVANCED & JSON */}
          {activeTab === "advanced" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-2">
                  <label className="block font-bold text-textMain">
                    Primary Zarr Store (<code>zarr_filename</code>)
                  </label>
                  <p className="text-[11px] text-textMuted leading-relaxed">
                    Folder name of the main AnnData Zarr store inside your
                    dataset root. Only edit if you renamed the{" "}
                    <code>.zarr</code> folder.
                  </p>
                  <input
                    type="text"
                    value={form.zarr_filename}
                    onChange={(e) =>
                      updateField("zarr_filename", e.target.value)
                    }
                    placeholder="adata_example_web.zarr"
                    className="w-full border border-borderMain rounded-md px-3 py-2 bg-panel text-textMain font-mono outline-none focus:border-primary"
                  />
                </div>

                <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-2">
                  <label className="block font-bold text-textMain">
                    TF Activity Zarr Store (<code>tf_zarr_filename</code>)
                  </label>
                  <p className="text-[11px] text-textMuted leading-relaxed">
                    Optional sibling Decoupler TF Zarr store (Module 7). Leave
                    blank if TF activity was not exported separately.
                  </p>
                  <input
                    type="text"
                    value={form.tf_zarr_filename}
                    onChange={(e) =>
                      updateField("tf_zarr_filename", e.target.value)
                    }
                    placeholder="Optional (e.g. adata_example_tf_web.zarr)"
                    className="w-full border border-borderMain rounded-md px-3 py-2 bg-panel text-textMain font-mono outline-none focus:border-primary"
                  />
                </div>
              </div>

              {/* Live JSON Preview + Import/Copy */}
              <div className="rounded-lg border border-borderLight bg-app/40 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-textMain flex items-center gap-1.5">
                    <Code2 size={14} className="text-primary" />
                    Live <code>dataset_config.json</code> Preview
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-borderMain bg-panel text-textMain hover:border-primary hover:text-primary font-semibold transition-colors cursor-pointer"
                    >
                      <Upload size={12} />
                      Load JSON…
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-borderMain bg-panel text-textMain hover:border-primary hover:text-primary font-semibold transition-colors cursor-pointer"
                    >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>

                {importError && (
                  <div className="rounded bg-danger-light text-danger-dark px-3 py-1.5 text-[11px]">
                    {importError}
                  </div>
                )}

                <pre className="rounded-md bg-[#111318] text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-64 leading-relaxed">
                  {cleanJsonStr}
                </pre>

                <p className="text-[11px] text-textMuted leading-relaxed">
                  To save permanently, click{" "}
                  <strong>Download dataset_config.json</strong> below and
                  replace the file in your local dataset folder or Cloudflare R2
                  bucket prefix.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-borderLight bg-app/60 flex flex-wrap justify-between items-center gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-primary font-bold border border-primary rounded-md bg-panel hover:bg-primary hover:text-textInverse transition-colors cursor-pointer"
            >
              <Download size={14} aria-hidden="true" />
              Download JSON
            </button>
            {(hasUrlConfigOverride || changedCount > 0) && (
              <button
                type="button"
                onClick={handleResetAllOverrides}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-textMuted hover:text-danger transition-colors cursor-pointer"
                title="Clear all session overrides and reload original dataset_config.json"
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset Overrides
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {totalWarnings > 0 && (
              <span className="text-[11px] font-semibold text-warning-dark flex items-center gap-1">
                <AlertTriangle size={12} />
                {totalWarnings} {totalWarnings === 1 ? "warning" : "warnings"}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-textMuted hover:text-textMain transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-5 py-2 text-xs bg-primary text-textInverse font-bold rounded-md hover:bg-primary-dark transition-colors shadow-sm cursor-pointer"
            >
              Apply to Session{changedCount > 0 ? ` (${changedCount})` : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
