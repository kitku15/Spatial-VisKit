"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import InfoTooltip from "../ui/InfoTooltip";
import {
  ALL_PIPELINE_MODULES,
  ENTRY_POINT_OPTIONS,
  PRESETS,
  parseTomlToConfig,
  serializeConfigToToml,
  validateConfig,
} from "../../utils/tomlConfig";

const DOCS_BASE = "https://kitku15.github.io/scSpatial-Kit";

const DOCS = {
  configuration: `${DOCS_BASE}/getting-started/configuration/`,
  inputs: `${DOCS_BASE}/getting-started/inputs/`,
  running: `${DOCS_BASE}/getting-started/running/`,
  format: `${DOCS_BASE}/modules/0_format/#parameters`,
  qc: `${DOCS_BASE}/modules/1_qc/#parameters`,
  dimreduc: `${DOCS_BASE}/modules/2_dimreduc/#parameters`,
  annotation: `${DOCS_BASE}/modules/3_annotation/#parameters`,
  viewImages: `${DOCS_BASE}/modules/4_view_images/#parameters`,
  spatialStats: `${DOCS_BASE}/modules/5_spatial_stats/#parameters`,
  muspan: `${DOCS_BASE}/modules/6_muspan/#parameters`,
  decoupler: `${DOCS_BASE}/modules/7_decoupler/#parameters`,
  ccc: `${DOCS_BASE}/modules/8_ccc/#parameters`,
  deAnalysis: `${DOCS_BASE}/modules/9_de_analysis/#parameters`,
  webvis: `${DOCS_BASE}/modules/10_webvis/#parameters`,
};

const SECTIONS = [
  {
    id: "project",
    label: "Project & IO",
    subtitle: "Platform (CosMx/Xenium), input folders & run name",
    guide:
      "Name your run, choose CosMx or Xenium, and point to your raw input folders or an existing .h5ad file.",
    docsUrl: DOCS.configuration,
  },
  {
    id: "pipeline",
    label: "Pipeline Modules",
    subtitle: "Choose which analysis stages to run",
    guide:
      "Toggle which scSpatial-Kit modules to execute. Only enabled modules are written to your .toml file.",
    docsUrl: DOCS.running,
  },
  {
    id: "qc",
    label: "1–1b · QC & Merge",
    subtitle: "Cell cutoffs, MAD thresholds, Proseg & ROIs",
    guide:
      "Set fixed or automatic per-sample cutoffs, optional Proseg Zarr integration, and GeoJSON ROI filtering.",
    docsUrl: DOCS.qc,
  },
  {
    id: "embed",
    label: "2–3b · DimRed & Annotate",
    subtitle: "PCA, UMAP, Leiden grids & CellTypist/ScType",
    guide:
      "Configure PCA/UMAP, Leiden clustering grids, optional scVIVA/scANVI, CellTypist/ScType, and Pseudobulk.",
    docsUrl: DOCS.dimreduc,
  },
  {
    id: "spatial",
    label: "4–6 · Images, Stats & MuSpan",
    subtitle: "Neighborhoods, Cross-PCF, Moran's I & MuSpan",
    guide:
      "Set spatial statistics subsampling, Moran's I permutations, image exports, and MuSpan cell-proximity settings.",
    docsUrl: DOCS.spatialStats,
  },
  {
    id: "ccc",
    label: "7–8c · Decoupler & CCC",
    subtitle: "TF activity, CellPhoneDB & LIANA+ signaling",
    guide:
      "Configure Decoupler transcription factor inference, CellPhoneDB, LIANA spatial NMF, and LIANA Causal networks.",
    docsUrl: DOCS.ccc,
  },
  {
    id: "de",
    label: "9–9c · DE, GSEA & Sigs",
    subtitle: "Condition DE (PyDESeq2), GSEA & gene signatures",
    guide:
      "Define condition comparisons for pseudobulk DE (PyDESeq2), GSEA pathway databases, and custom gene signatures.",
    docsUrl: DOCS.deAnalysis,
  },
  {
    id: "web",
    label: "10 · Spatial-VisKit Export",
    subtitle: "Web Zarr bundle, annotations & viewer config",
    guide:
      "Choose the primary annotation and extra metadata columns to bundle for interactive exploration in Spatial-VisKit.",
    docsUrl: DOCS.webvis,
  },
];

function getInitialPresetId() {
  if (typeof window === "undefined") return "cosmx-full";
  const p = new URLSearchParams(window.location.search).get("preset");
  return p && PRESETS[p] ? p : "cosmx-full";
}

function parseListStr(str, asNumbers = false) {
  const parts = String(str ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!asNumbers) return parts;
  return parts.map(Number).filter((n) => Number.isFinite(n));
}

function FieldLabel({
  label,
  tipTitle,
  what,
  lookFor,
  docsUrl,
  required = false,
}) {
  return (
    <span className="inline-flex items-center text-xs font-semibold text-textMain">
      {label}
      {required && <span className="text-danger ml-0.5">*</span>}
      {(what || lookFor || docsUrl) && (
        <InfoTooltip
          title={tipTitle || label}
          what={what}
          lookFor={lookFor}
          docsUrl={docsUrl}
        />
      )}
    </span>
  );
}

function FieldHint({ text }) {
  return (
    <span className="text-[11px] text-textMuted leading-snug">{text}</span>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  type = "text",
  step,
  min,
  max,
  disabled = false,
}) {
  return (
    <input
      type={type}
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary disabled:opacity-50"
    />
  );
}

function NumberInput({
  value,
  onChange,
  step = "1",
  min,
  max,
  placeholder,
  allowNull = false,
  disabled = false,
}) {
  return (
    <input
      type="number"
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      placeholder={placeholder}
      value={
        value === null || value === undefined || Number.isNaN(value)
          ? ""
          : value
      }
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === "") {
          onChange(allowNull ? null : 0);
        } else {
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) onChange(parsed);
        }
      }}
      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary disabled:opacity-50 tabular-nums"
    />
  );
}

function CheckboxField({ checked, onChange, label, what, lookFor }) {
  return (
    <label className="inline-flex items-center gap-2 text-xs font-semibold text-textMain cursor-pointer select-none">
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-primary cursor-pointer"
      />
      <span>{label}</span>
      {(what || lookFor) && (
        <InfoTooltip title={label} what={what} lookFor={lookFor} />
      )}
    </label>
  );
}

function SectionCard({ title, subtitle, disabledNotice, children }) {
  return (
    <div className="bg-panel border border-borderMain rounded-xl p-5 shadow-sm">
      <div className="mb-4 pb-3 border-b border-borderLight flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-textMain">{title}</h3>
          {subtitle && (
            <p className="text-xs text-textMuted mt-0.5">{subtitle}</p>
          )}
        </div>
        {disabledNotice && (
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-app border border-borderMain text-textMuted shrink-0">
            {disabledNotice}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

const DRAFT_STORAGE_KEY = "svk_configurator_draft_v1";

function loadSavedDraft() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("preset")) return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.config && parsed.config.project && parsed.config.modules) {
      return parsed;
    }
  } catch {
    // Ignore corrupt draft
  }
  return null;
}

export default function PipelineConfigurator() {
  const initialPreset = useMemo(() => getInitialPresetId(), []);
  const initialDraft = useMemo(() => loadSavedDraft(), []);
  const [activePreset, setActivePreset] = useState(
    initialDraft?.preset || initialPreset,
  );
  const [config, setConfig] = useState(
    () => initialDraft?.config || PRESETS[initialPreset].build(),
  );
  const [activeSection, setActiveSection] = useState("project");
  const [copied, setCopied] = useState(false);
  const [uploadStatus, setUploadStatus] = useState(null);
  const [showPreview, setShowPreview] = useState(true);
  const [isDirty, setIsDirty] = useState(Boolean(initialDraft));
  const [draftSavedAt, setDraftSavedAt] = useState(
    initialDraft?.savedAt || null,
  );
  const fileInputRef = useRef(null);
  const isFirstRenderRef = useRef(true);

  // Auto-save draft to localStorage so edits survive accidental navigation
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return undefined;
    }
    setIsDirty(true);
    const timer = setTimeout(() => {
      try {
        const savedAt = Date.now();
        window.localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ preset: activePreset, config, savedAt }),
        );
        setDraftSavedAt(savedAt);
      } catch {
        // Ignore storage quota errors
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [config, activePreset]);

  const enabledModules = useMemo(
    () => new Set(config.pipeline.modules || []),
    [config.pipeline.modules],
  );
  const tomlOutput = useMemo(() => serializeConfigToToml(config), [config]);
  const issues = useMemo(() => validateConfig(config), [config]);
  const errorsOnly = useMemo(
    () => issues.filter((i) => i.severity !== "warning"),
    [issues],
  );

  const sectionErrorCounts = useMemo(() => {
    const counts = {};
    for (const iss of errorsOnly) {
      counts[iss.section] = (counts[iss.section] || 0) + 1;
    }
    return counts;
  }, [errorsOnly]);

  const applyPreset = (presetId) => {
    const preset = PRESETS[presetId];
    if (!preset) return;
    if (
      isDirty &&
      !window.confirm(
        `Load the "${preset.label}" preset? This will replace your current configuration edits.`,
      )
    ) {
      return;
    }
    setActivePreset(presetId);
    setConfig(preset.build());
    setUploadStatus(null);
    setIsDirty(false);
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      setDraftSavedAt(null);
    } catch {
      // Ignore storage errors
    }
  };

  const resetDraft = () => {
    const preset = PRESETS[activePreset] || PRESETS["cosmx-full"];
    if (
      !window.confirm(
        "Reset configuration to the default template and clear the saved draft?",
      )
    ) {
      return;
    }
    setConfig(preset.build());
    setUploadStatus(null);
    setIsDirty(false);
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      setDraftSavedAt(null);
    } catch {
      // Ignore storage errors
    }
  };

  const updateRoot = (key, val) =>
    setConfig((prev) => ({ ...prev, [key]: val }));

  const updateProject = (key, val) =>
    setConfig((prev) => ({
      ...prev,
      project: { ...prev.project, [key]: val },
    }));

  const updateIo = (key, val) =>
    setConfig((prev) => ({ ...prev, io: { ...prev.io, [key]: val } }));

  const updateModule = (modName, key, val) =>
    setConfig((prev) => ({
      ...prev,
      modules: {
        ...prev.modules,
        [modName]: { ...prev.modules[modName], [key]: val },
      },
    }));

  const updateAnnotateDe = (key, val) =>
    setConfig((prev) => ({
      ...prev,
      modules: {
        ...prev.modules,
        Annotate: {
          ...prev.modules.Annotate,
          DE_params: { ...prev.modules.Annotate.DE_params, [key]: val },
        },
      },
    }));

  const togglePipelineModule = (modId) => {
    setConfig((prev) => {
      const set = new Set(prev.pipeline.modules);
      if (set.has(modId)) set.delete(modId);
      else set.add(modId);
      // Preserve canonical pipeline execution order
      const ordered = ALL_PIPELINE_MODULES.map((m) => m.id).filter((id) =>
        set.has(id),
      );
      return { ...prev, pipeline: { ...prev.pipeline, modules: ordered } };
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(tomlOutput);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleDownload = () => {
    const safeName = (config.project.analysis_name || "pipeline")
      .trim()
      .replace(/[^A-Za-z0-9_-]+/g, "_");
    const blob = new Blob([tomlOutput], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `config_${safeName}.toml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseTomlToConfig(String(reader.result || ""));
        setConfig(parsed);
        setActivePreset("custom");
        setUploadStatus({
          ok: true,
          text: `Loaded ${file.name}`,
        });
      } catch (err) {
        setUploadStatus({
          ok: false,
          text: `Could not parse ${file.name}: ${err.message}`,
        });
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const activeStepIndex = SECTIONS.findIndex((s) => s.id === activeSection);
  const currentStep = SECTIONS[activeStepIndex] || SECTIONS[0];

  const isXenium = config.project.data_type === "Xenium";
  const qc = config.modules.QualityControl;
  const dr = config.modules.DimensionReduction;
  const ann = config.modules.Annotate;
  const pb = config.modules.Pseudobulk;
  const vi = config.modules.ViewImages;
  const ss = config.modules.SpatialStat;
  const mu = config.modules.MuSpan;
  const dec = config.modules.Decoupler;
  const cpdb = config.modules.Cellphonedb;
  const liana = config.modules.LIANA;
  const lc = config.modules.LIANA_Causal;
  const de = config.modules.DEAnalysis;
  const gsea = config.modules.GSEA;
  const sig = config.modules.SignatureScoring;
  const web = config.modules.WebVisPrep;

  return (
    <div className="min-h-screen bg-app text-textMain flex flex-col">
      {/* Top Bar — Navigation Top-Left, Document Actions Top-Right */}
      <header className="bg-header text-textInverse px-4 sm:px-6 py-3 flex flex-wrap items-center gap-3 shrink-0 border-b border-white/10">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/15 hover:bg-white/10 text-xs font-semibold text-zinc-200 hover:text-white transition-colors"
            title="Return to Spatial-VisKit Hub"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Hub</span>
          </Link>
          <div className="h-5 w-px bg-white/15" aria-hidden="true" />
          <div className="flex items-center gap-2">
            <img
              src="/scspatialkit_icon.png"
              alt="scSpatial-Kit"
              className="h-7 w-7 rounded-full bg-white p-0.5 ring-1 ring-white/80 object-contain"
            />
            <h1 className="text-sm sm:text-base font-bold tracking-tight">
              scSpatial-Kit Configurator
            </h1>
          </div>
          {draftSavedAt && (
            <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-medium text-zinc-300">
              <CheckCircle2 size={11} className="text-success" aria-hidden="true" />
              Draft saved
            </span>
          )}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {/* Compact Presets Dropdown (replaces full-width preset strip) */}
          <details className="svk-popover relative">
            <summary className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/20 hover:bg-white/15 text-xs font-semibold transition-colors cursor-pointer select-none">
              <span>Preset: {PRESETS[activePreset]?.label || "Custom"}</span>
              <ChevronDown size={13} aria-hidden="true" />
            </summary>
            <div className="absolute right-0 mt-2 w-64 rounded-xl bg-panel text-textMain border border-borderMain shadow-xl p-1.5 z-50">
              <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-textMuted">
                Load Starter Template
              </div>
              {Object.values(PRESETS).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={(e) => {
                    applyPreset(preset.id);
                    const details = e.currentTarget.closest("details");
                    if (details) details.open = false;
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    activePreset === preset.id
                      ? "bg-primary-light text-primary-dark font-bold"
                      : "hover:bg-app text-textMain"
                  }`}
                >
                  <div>{preset.label}</div>
                  {preset.description && (
                    <div className="text-[10px] text-textMuted font-normal mt-0.5 line-clamp-2">
                      {preset.description}
                    </div>
                  )}
                </button>
              ))}
              {draftSavedAt && (
                <div className="mt-1 pt-1 border-t border-borderLight">
                  <button
                    type="button"
                    onClick={(e) => {
                      resetDraft();
                      const details = e.currentTarget.closest("details");
                      if (details) details.open = false;
                    }}
                    className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-danger-dark hover:bg-danger-light transition-colors cursor-pointer"
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    Reset Saved Draft
                  </button>
                </div>
              )}
            </div>
          </details>

          <button
            type="button"
            onClick={() => setShowPreview((prev) => !prev)}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/20 hover:bg-white/15 text-xs font-semibold transition-colors cursor-pointer"
            title={showPreview ? "Hide live TOML preview" : "Show live TOML preview"}
          >
            {showPreview ? (
              <>
                <EyeOff size={14} aria-hidden="true" />
                Hide TOML
              </>
            ) : (
              <>
                <Eye size={14} aria-hidden="true" />
                Show TOML
              </>
            )}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".toml,text/plain"
            className="hidden"
            onChange={handleFileUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/20 hover:bg-white/15 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Upload size={14} aria-hidden="true" />
            Upload .toml
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/20 hover:bg-white/15 text-xs font-semibold transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check size={14} className="text-success" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <Copy size={14} aria-hidden="true" />
                Copy TOML
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-textInverse text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <Download size={14} aria-hidden="true" />
            Download .toml
          </button>
        </div>
      </header>

      {uploadStatus && (
        <div
          className={`px-4 sm:px-6 py-2 text-xs font-semibold border-b ${
            uploadStatus.ok
              ? "bg-success-light text-success-dark border-success/30"
              : "bg-danger-light text-danger-dark border-danger/30"
          }`}
        >
          {uploadStatus.text}
        </div>
      )}

      {/* Main 3-Pane Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left Section Navigation */}
        <aside className="lg:col-span-3 xl:col-span-2 bg-sidebar border-b lg:border-b-0 lg:border-r border-borderMain py-3 flex lg:flex-col gap-1 overflow-x-auto">
          {SECTIONS.map((sec) => {
            const errCount = sectionErrorCounts[sec.id] || 0;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => setActiveSection(sec.id)}
                className={`relative flex flex-col gap-0.5 pl-4 pr-3 py-2.5 text-left transition-colors duration-150 cursor-pointer shrink-0 before:content-[''] before:absolute before:left-0 before:inset-y-1 before:w-1 before:rounded-r before:bg-accent before:origin-center before:transition-[transform,opacity] before:duration-200 before:ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  active
                    ? "bg-accent-light text-accent-dark before:scale-y-100 before:opacity-100"
                    : "text-textMain hover:bg-borderLight before:scale-y-0 before:opacity-0 hover:before:scale-y-50 hover:before:opacity-40"
                }`}
              >
                <span className="flex items-center justify-between gap-2 w-full">
                  <span className="text-sm font-semibold leading-tight">
                    {sec.label}
                  </span>
                  {errCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-danger text-textInverse text-[10px] font-bold tabular-nums shrink-0">
                      {errCount}
                    </span>
                  )}
                </span>
                {sec.subtitle && (
                  <span className="text-[11px] font-normal text-textMuted leading-snug line-clamp-2">
                    {sec.subtitle}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Center Form Panel */}
        <main
          className={`${showPreview ? "lg:col-span-5 xl:col-span-6" : "lg:col-span-9 xl:col-span-10"} p-5 overflow-y-auto flex flex-col gap-5`}
        >
          {/* Section Guide Banner */}
          <div className="bg-accent-light/50 border border-accent/25 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-accent-dark">
                {currentStep.label}
              </div>
              <p className="text-xs text-textMain mt-0.5 leading-snug">
                {currentStep.guide}
              </p>
            </div>
            <a
              href={currentStep.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-panel border border-accent/40 text-accent-dark hover:bg-accent hover:text-textInverse text-xs font-bold transition-colors shrink-0"
            >
              Full Docs
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>

          {activeSection === "project" && (
            <>
              <SectionCard
                title="Project & Runtime Settings"
                subtitle="Core metadata written to [project] and root keys."
                docsUrl={DOCS.configuration}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="Analysis Name"
                      required
                      what="Unique run identifier. Pipeline outputs are written to analysis_<analysis_name>/."
                      lookFor="Use letters, numbers, and underscores without spaces."
                      docsUrl={DOCS.configuration}
                    />
                    <TextInput
                      value={config.project.analysis_name}
                      onChange={(v) => updateProject("analysis_name", v)}
                      placeholder="e.g., CosMx_IBD_v1"
                    />
                    <FieldHint
                      text="Outputs are saved under analysis_<name>/."
                      docsUrl={DOCS.configuration}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="Platform (data_type)"
                      required
                      what="Selects CosMx vs. 10x Xenium coordinate keys, area metrics, and DAPI handling."
                    />
                    <select
                      value={config.project.data_type}
                      onChange={(e) =>
                        updateProject("data_type", e.target.value)
                      }
                      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="CosMx">CosMx (NanoString / Bruker)</option>
                      <option value="Xenium">Xenium (10x Genomics)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="Slide Name (optional)"
                      what="Default single-slide label used when running single-slide formatting or QC."
                    />
                    <TextInput
                      value={config.project.slide_name}
                      onChange={(v) => updateProject("slide_name", v)}
                      placeholder="Slide_1"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="Sample Key"
                      what="Column in adata.obs identifying biological samples. Used by per-sample MAD QC and spatial stats."
                    />
                    <TextInput
                      value={config.project.sample_key}
                      onChange={(v) => updateProject("sample_key", v)}
                      placeholder="sample_id"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Batch Key" />
                    <TextInput
                      value={config.project.batch_key}
                      onChange={(v) => updateProject("batch_key", v)}
                      placeholder="slide_id"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="Log Level" />
                      <select
                        value={config.log_level}
                        onChange={(e) =>
                          updateRoot("log_level", e.target.value)
                        }
                        className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary cursor-pointer"
                      >
                        {["DEBUG", "INFO", "WARNING", "ERROR"].map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="Seed" />
                      <NumberInput
                        value={config.seed}
                        onChange={(v) => updateRoot("seed", v)}
                      />
                    </label>
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                title="Input / Output Paths ([io])"
                subtitle="Raw input folders, Zarr cache, or Bring-Your-Own preprocessed .h5ad."
                docsUrl={DOCS.inputs}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="Entry Point Module"
                      what="Module prefix to start execution from. Set > '0' with custom_input_adata to start downstream."
                      docsUrl={DOCS.inputs}
                    />
                    <select
                      value={config.io.entry_point}
                      onChange={(e) => updateIo("entry_point", e.target.value)}
                      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary cursor-pointer"
                    >
                      {ENTRY_POINT_OPTIONS.map((ep) => (
                        <option key={ep} value={ep}>
                          Module {ep}
                        </option>
                      ))}
                    </select>
                    <FieldHint
                      text="Use '0' for raw data, or '5'+ with your own .h5ad."
                      docsUrl={DOCS.inputs}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="Custom Input .h5ad (optional)"
                      what="Path to a preprocessed AnnData .h5ad file when starting downstream (BYO Data)."
                    />
                    <TextInput
                      value={config.io.custom_input_adata}
                      onChange={(v) => updateIo("custom_input_adata", v)}
                      placeholder="path/to/preprocessed.h5ad"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Base Raw Dir" />
                    <TextInput
                      value={config.io.base_raw_dir}
                      onChange={(v) => updateIo("base_raw_dir", v)}
                      placeholder="data/raw"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Base Zarr Dir" />
                    <TextInput
                      value={config.io.base_zarr_dir}
                      onChange={(v) => updateIo("base_zarr_dir", v)}
                      placeholder="data_zarrs"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Dataset Dir" />
                    <TextInput
                      value={config.io.dataset_dir}
                      onChange={(v) => updateIo("dataset_dir", v)}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Zarr Dir" />
                    <TextInput
                      value={config.io.zarr_dir}
                      onChange={(v) => updateIo("zarr_dir", v)}
                    />
                  </label>
                </div>

                {/* [io.raw_data] multi-sample table */}
                <div className="mt-5 pt-4 border-t border-borderLight">
                  <div className="flex items-center justify-between mb-2">
                    <FieldLabel
                      label="Multi-Sample Raw Data ([io.raw_data])"
                      what="Map each sample/slide name to its raw folder and target Zarr path."
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateIo("raw_data", [
                          ...(config.io.raw_data || []),
                          {
                            sample: `Sample${(config.io.raw_data?.length || 0) + 1}`,
                            dataset_dir: "",
                            zarr_dir: "",
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary-light text-primary-dark text-xs font-bold hover:bg-primary hover:text-textInverse transition-colors cursor-pointer"
                    >
                      <Plus size={12} /> Add Sample
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    {(config.io.raw_data || []).map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center"
                      >
                        <div className="col-span-3">
                          <TextInput
                            value={row.sample}
                            placeholder="Sample1"
                            onChange={(v) => {
                              const next = [...config.io.raw_data];
                              next[idx] = { ...next[idx], sample: v };
                              updateIo("raw_data", next);
                            }}
                          />
                        </div>
                        <div className="col-span-4">
                          <TextInput
                            value={row.dataset_dir}
                            placeholder="data/raw/Sample1"
                            onChange={(v) => {
                              const next = [...config.io.raw_data];
                              next[idx] = { ...next[idx], dataset_dir: v };
                              updateIo("raw_data", next);
                            }}
                          />
                        </div>
                        <div className="col-span-4">
                          <TextInput
                            value={row.zarr_dir}
                            placeholder="data_zarrs/Sample1.zarr"
                            onChange={(v) => {
                              const next = [...config.io.raw_data];
                              next[idx] = { ...next[idx], zarr_dir: v };
                              updateIo("raw_data", next);
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateIo(
                              "raw_data",
                              config.io.raw_data.filter((_, i) => i !== idx),
                            )
                          }
                          className="col-span-1 flex justify-center text-textMuted hover:text-danger cursor-pointer"
                          aria-label="Remove sample"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "pipeline" && (
            <SectionCard
              title="Active Pipeline Modules ([pipeline].modules)"
              subtitle="Only enabled modules are emitted into the generated .toml file."
              docsUrl={DOCS.running}
            >
              <div className="flex flex-wrap gap-2 mb-4">
                <button
                  type="button"
                  onClick={() =>
                    setConfig((p) => ({
                      ...p,
                      pipeline: {
                        modules: ALL_PIPELINE_MODULES.map((m) => m.id),
                      },
                    }))
                  }
                  className="px-2.5 py-1 rounded border border-borderMain bg-app hover:border-primary text-xs font-semibold cursor-pointer"
                >
                  Select All (17)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfig((p) => ({
                      ...p,
                      pipeline: { modules: ["0_format", "1_QualityControl"] },
                    }))
                  }
                  className="px-2.5 py-1 rounded border border-borderMain bg-app hover:border-primary text-xs font-semibold cursor-pointer"
                >
                  QC Only
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfig((p) => ({
                      ...p,
                      pipeline: {
                        modules: [
                          "5_SpatialStat",
                          "7_Decoupler",
                          "8b_LIANA",
                          "9_DEAnalysis",
                          "9b_GSEA",
                          "9c_SignatureScoring",
                          "10_WebVisPrep",
                        ],
                      },
                    }))
                  }
                  className="px-2.5 py-1 rounded border border-borderMain bg-app hover:border-primary text-xs font-semibold cursor-pointer"
                >
                  Downstream + Spatial-VisKit Export
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ALL_PIPELINE_MODULES.map((m) => {
                  const on = enabledModules.has(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        on
                          ? "bg-primary-light/60 border-primary/40 text-primary-dark"
                          : "bg-app border-borderLight text-textMuted hover:border-borderMain"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => togglePipelineModule(m.id)}
                        className="accent-primary cursor-pointer"
                      />
                      <span>{m.label}</span>
                    </label>
                  );
                })}
              </div>
            </SectionCard>
          )}

          {activeSection === "qc" && (
            <>
              <SectionCard
                title="Quality Control ([modules.QualityControl])"
                subtitle="Hard cutoffs or per-sample adaptive MAD thresholding + optional Proseg & GeoJSON ROIs."
                docsUrl={DOCS.qc}
                disabledNotice={
                  !enabledModules.has("1_QualityControl")
                    ? "Module Disabled"
                    : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="Threshold Method"
                      what="Choose 'hard' for fixed numeric cutoffs across all samples, or 'mad' for adaptive per-sample median ± k·MAD thresholds."
                      lookFor="'mad' uses the hard values below as fallbacks when a sample has too few cells."
                      docsUrl={DOCS.qc}
                    />
                    <select
                      value={qc.threshold_method}
                      onChange={(e) =>
                        updateModule(
                          "QualityControl",
                          "threshold_method",
                          e.target.value,
                        )
                      }
                      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="hard">Fixed Cutoffs (Hard)</option>
                      <option value="mad">
                        Automatic Per-Sample Cutoffs (MAD)
                      </option>
                    </select>
                    <FieldHint
                      text="Adaptive MAD adjusts per sample using median ± k·MAD."
                      docsUrl={DOCS.qc}
                    />
                  </label>
                  {qc.threshold_method === "mad" && (
                    <>
                      <label className="flex flex-col gap-1">
                        <FieldLabel
                          label="MAD Multiplier (k)"
                          what="Number of raw MADs from the sample median used to derive per-sample cutoffs."
                        />
                        <NumberInput
                          value={qc.mad_multiplier}
                          step="0.5"
                          min={0.1}
                          onChange={(v) =>
                            updateModule("QualityControl", "mad_multiplier", v)
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <FieldLabel
                          label="Min Sample Cells for MAD"
                          what="Samples with fewer cells than this fall back to the configured hard thresholds."
                        />
                        <NumberInput
                          value={qc.min_sample_cells_for_mad}
                          min={1}
                          onChange={(v) =>
                            updateModule(
                              "QualityControl",
                              "min_sample_cells_for_mad",
                              v,
                            )
                          }
                        />
                      </label>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="min_counts" />
                    <NumberInput
                      value={qc.min_counts}
                      min={0}
                      allowNull
                      onChange={(v) =>
                        updateModule("QualityControl", "min_counts", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="min_genes" />
                    <NumberInput
                      value={qc.min_genes}
                      min={0}
                      allowNull
                      onChange={(v) =>
                        updateModule("QualityControl", "min_genes", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="min_cells (per gene)" />
                    <NumberInput
                      value={qc.min_cells}
                      min={0}
                      allowNull
                      onChange={(v) =>
                        updateModule("QualityControl", "min_cells", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="min_area" />
                    <NumberInput
                      value={qc.min_area}
                      step="10"
                      allowNull
                      onChange={(v) =>
                        updateModule("QualityControl", "min_area", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="max_area" />
                    <NumberInput
                      value={qc.max_area}
                      step="100"
                      allowNull
                      onChange={(v) =>
                        updateModule("QualityControl", "max_area", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label={isXenium ? "min_dapi (CosMx only)" : "min_dapi"}
                      what="Minimum Mean.DAPI intensity. Ignored automatically on Xenium datasets."
                    />
                    <NumberInput
                      value={isXenium ? null : qc.min_dapi}
                      step="10"
                      allowNull
                      disabled={isXenium}
                      placeholder={isXenium ? "N/A for Xenium" : "100"}
                      onChange={(v) =>
                        updateModule("QualityControl", "min_dapi", v)
                      }
                    />
                  </label>
                </div>

                {/* Optional Metadata, Proseg, & GeoJSON ROI */}
                <div className="mt-5 pt-4 border-t border-borderLight grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="FOV Metadata CSV (optional)" />
                    <TextInput
                      value={qc.fov_metadata_path}
                      onChange={(v) =>
                        updateModule("QualityControl", "fov_metadata_path", v)
                      }
                      placeholder="data/raw/{slide_name}_fov_cohort.csv"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Metadata Join Col" />
                    <TextInput
                      value={qc.metadata_join_col}
                      onChange={(v) =>
                        updateModule("QualityControl", "metadata_join_col", v)
                      }
                      placeholder="fov"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Proseg Zarr Path (optional)" />
                    <TextInput
                      value={qc.proseg_zarr_path}
                      onChange={(v) =>
                        updateModule("QualityControl", "proseg_zarr_path", v)
                      }
                      placeholder="data/proseg_output.zarr"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="ROI GeoJSON Path (optional)"
                      what="QuPath/GeoJSON tissue region annotations for per-ROI QC summaries and optional exclusion."
                      docsUrl={DOCS.qc}
                    />
                    <TextInput
                      value={qc.roi_geojson_path}
                      onChange={(v) =>
                        updateModule("QualityControl", "roi_geojson_path", v)
                      }
                      placeholder="data/rois/slide_rois.geojson"
                    />
                    <FieldHint
                      text="Adds per-region QC metrics & optional exclusion."
                      docsUrl={DOCS.qc}
                    />
                  </label>
                  {qc.roi_geojson_path?.trim() && (
                    <>
                      <label className="flex flex-col gap-1">
                        <FieldLabel label="roi_match_col" />
                        <TextInput
                          value={qc.roi_match_col}
                          onChange={(v) =>
                            updateModule("QualityControl", "roi_match_col", v)
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <FieldLabel label="roi_class_col" />
                        <TextInput
                          value={qc.roi_class_col}
                          onChange={(v) =>
                            updateModule("QualityControl", "roi_class_col", v)
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <FieldLabel label="roi_priority_classes (comma-sep)" />
                        <TextInput
                          value={(qc.roi_priority_classes || []).join(", ")}
                          onChange={(v) =>
                            updateModule(
                              "QualityControl",
                              "roi_priority_classes",
                              parseListStr(v),
                            )
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <FieldLabel label="roi_drop_classes (comma-sep)" />
                        <TextInput
                          value={(qc.roi_drop_classes || []).join(", ")}
                          onChange={(v) =>
                            updateModule(
                              "QualityControl",
                              "roi_drop_classes",
                              parseListStr(v),
                            )
                          }
                        />
                      </label>
                    </>
                  )}
                </div>
              </SectionCard>

              <SectionCard
                title="Merge Data ([modules.MergeData])"
                docsUrl={DOCS.qc}
                disabledNotice={
                  !enabledModules.has("1b_MergeData") ? "Module Disabled" : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Input .h5ad Files (comma-separated)" />
                    <TextInput
                      value={(config.modules.MergeData.input_files || []).join(
                        ", ",
                      )}
                      onChange={(v) =>
                        updateModule(
                          "MergeData",
                          "input_files",
                          parseListStr(v),
                        )
                      }
                      placeholder="data/Slide1.h5ad, data/Slide2.h5ad"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Slide Names (comma-separated)" />
                    <TextInput
                      value={(config.modules.MergeData.slide_names || []).join(
                        ", ",
                      )}
                      onChange={(v) =>
                        updateModule(
                          "MergeData",
                          "slide_names",
                          parseListStr(v),
                        )
                      }
                      placeholder="Slide_1, Slide_2"
                    />
                  </label>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "embed" && (
            <>
              <SectionCard
                title="Dimension Reduction ([modules.DimensionReduction])"
                docsUrl={DOCS.dimreduc}
                disabledNotice={
                  !enabledModules.has("2_DimensionReduction")
                    ? "Module Disabled"
                    : null
                }
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="n_comps (PCA)" />
                    <NumberInput
                      value={dr.n_comps}
                      min={2}
                      onChange={(v) =>
                        updateModule("DimensionReduction", "n_comps", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="n_neighbors (comma-sep)" />
                    <TextInput
                      value={(dr.n_neighbors || []).join(", ")}
                      onChange={(v) =>
                        updateModule(
                          "DimensionReduction",
                          "n_neighbors",
                          parseListStr(v, true),
                        )
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="resolution (comma-sep)" />
                    <TextInput
                      value={(dr.resolution || []).join(", ")}
                      onChange={(v) =>
                        updateModule(
                          "DimensionReduction",
                          "resolution",
                          parseListStr(v, true),
                        )
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="cluster_name" />
                    <TextInput
                      value={dr.cluster_name}
                      onChange={(v) =>
                        updateModule("DimensionReduction", "cluster_name", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="umap_latent" />
                    <TextInput
                      value={dr.umap_latent}
                      onChange={(v) =>
                        updateModule("DimensionReduction", "umap_latent", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="exclude_genes_file" />
                    <TextInput
                      value={dr.exclude_genes_file}
                      onChange={(v) =>
                        updateModule(
                          "DimensionReduction",
                          "exclude_genes_file",
                          v,
                        )
                      }
                      placeholder="optional"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-5 pt-3 border-t border-borderLight">
                  <CheckboxField
                    checked={dr.run_pca}
                    onChange={(v) =>
                      updateModule("DimensionReduction", "run_pca", v)
                    }
                    label="run_pca"
                  />
                  <CheckboxField
                    checked={dr.use_scviva}
                    onChange={(v) =>
                      updateModule("DimensionReduction", "use_scviva", v)
                    }
                    label="Enable scVI / scVIVA"
                  />
                  <CheckboxField
                    checked={dr.use_scanvi}
                    onChange={(v) =>
                      updateModule("DimensionReduction", "use_scanvi", v)
                    }
                    label="Enable scANVI"
                  />
                </div>
                {dr.use_scviva && (
                  <div className="mt-4 pt-3 border-t border-borderLight grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="scvi_epochs" />
                      <NumberInput
                        value={dr.scvi_epochs}
                        onChange={(v) =>
                          updateModule("DimensionReduction", "scvi_epochs", v)
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="scviva_epochs" />
                      <NumberInput
                        value={dr.scviva_epochs}
                        onChange={(v) =>
                          updateModule("DimensionReduction", "scviva_epochs", v)
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="n_latent" />
                      <NumberInput
                        value={dr.n_latent}
                        onChange={(v) =>
                          updateModule("DimensionReduction", "n_latent", v)
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="scviva_spatial_knn" />
                      <NumberInput
                        value={dr.scviva_spatial_knn}
                        onChange={(v) =>
                          updateModule(
                            "DimensionReduction",
                            "scviva_spatial_knn",
                            v,
                          )
                        }
                      />
                    </label>
                  </div>
                )}
                {dr.use_scanvi && (
                  <div className="mt-4 pt-3 border-t border-borderLight grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="reference_adata_path" />
                      <TextInput
                        value={dr.reference_adata_path}
                        onChange={(v) =>
                          updateModule(
                            "DimensionReduction",
                            "reference_adata_path",
                            v,
                          )
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="reference_label_key" />
                      <TextInput
                        value={dr.reference_label_key}
                        onChange={(v) =>
                          updateModule(
                            "DimensionReduction",
                            "reference_label_key",
                            v,
                          )
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="scanvi_epochs" />
                      <NumberInput
                        value={dr.scanvi_epochs}
                        onChange={(v) =>
                          updateModule("DimensionReduction", "scanvi_epochs", v)
                        }
                      />
                    </label>
                  </div>
                )}
              </SectionCard>

              <SectionCard
                title="Cell Type Annotation ([modules.Annotate]) & Pseudobulk"
                docsUrl={DOCS.annotation}
                disabledNotice={
                  !enabledModules.has("3_Annotate") ? "Module Disabled" : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="chosen_cluster" required />
                    <TextInput
                      value={ann.chosen_cluster}
                      onChange={(v) =>
                        updateModule("Annotate", "chosen_cluster", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="Pseudobulk groupby_key" />
                    <TextInput
                      value={pb.groupby_key}
                      onChange={(v) =>
                        updateModule("Pseudobulk", "groupby_key", v)
                      }
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-5 mb-4">
                  <CheckboxField
                    checked={ann.CellTypist_anno}
                    onChange={(v) =>
                      updateModule("Annotate", "CellTypist_anno", v)
                    }
                    label="Run CellTypist"
                  />
                  <CheckboxField
                    checked={ann.ScType_anno}
                    onChange={(v) => updateModule("Annotate", "ScType_anno", v)}
                    label="Run ScType"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {ann.CellTypist_anno && (
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="CellTypist Model" />
                      <TextInput
                        value={ann.CellTypist_model}
                        onChange={(v) =>
                          updateModule("Annotate", "CellTypist_model", v)
                        }
                      />
                    </label>
                  )}
                  {ann.ScType_anno && (
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="ScType Tissue" />
                      <TextInput
                        value={ann.ScType_tissue}
                        onChange={(v) =>
                          updateModule("Annotate", "ScType_tissue", v)
                        }
                      />
                    </label>
                  )}
                </div>
                <div className="mt-4 pt-3 border-t border-borderLight grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="DE pval_adj" />
                    <NumberInput
                      value={ann.DE_params.pval_adj}
                      step="0.01"
                      onChange={(v) => updateAnnotateDe("pval_adj", v)}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="DE logFC" />
                    <NumberInput
                      value={ann.DE_params.logfoldchange}
                      step="0.1"
                      onChange={(v) => updateAnnotateDe("logfoldchange", v)}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="min_expr_frac" />
                    <NumberInput
                      value={ann.DE_params.min_expr_frac}
                      step="0.05"
                      onChange={(v) => updateAnnotateDe("min_expr_frac", v)}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="specificity_margin" />
                    <NumberInput
                      value={ann.DE_params.specificity_margin}
                      step="0.05"
                      onChange={(v) =>
                        updateAnnotateDe("specificity_margin", v)
                      }
                    />
                  </label>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "spatial" && (
            <>
              <SectionCard
                title="Spatial Statistics ([modules.SpatialStat])"
                docsUrl={DOCS.spatialStats}
                disabledNotice={
                  !enabledModules.has("5_SpatialStat")
                    ? "Module Disabled"
                    : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="chosen_cluster" required />
                    <TextInput
                      value={ss.chosen_cluster}
                      onChange={(v) =>
                        updateModule("SpatialStat", "chosen_cluster", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="sample_key" required />
                    <TextInput
                      value={ss.sample_key}
                      onChange={(v) =>
                        updateModule("SpatialStat", "sample_key", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="condition_key" />
                    <TextInput
                      value={ss.condition_key}
                      onChange={(v) =>
                        updateModule("SpatialStat", "condition_key", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="reference_condition" />
                    <TextInput
                      value={ss.reference_condition}
                      onChange={(v) =>
                        updateModule("SpatialStat", "reference_condition", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel
                      label="subsample_fraction (0.01–1.0)"
                      what="Fraction of cells used for heavy co-occurrence and Moran's I computations (1.0 = all cells)."
                    />
                    <NumberInput
                      value={ss.subsample_fraction}
                      step="0.05"
                      min={0.01}
                      max={1.0}
                      onChange={(v) =>
                        updateModule("SpatialStat", "subsample_fraction", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="n_perms_moran (>= 10)" />
                    <NumberInput
                      value={ss.n_perms_moran}
                      min={10}
                      onChange={(v) =>
                        updateModule("SpatialStat", "n_perms_moran", v)
                      }
                    />
                  </label>
                </div>
              </SectionCard>

              <SectionCard
                title="View Images (4) & MuSpan (6)"
                subtitle="Quick static image exports and MuSpan spatial proximity settings."
                docsUrl={DOCS.muspan}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="ViewImages gene_list (comma-sep)" />
                    <TextInput
                      value={(vi.gene_list || []).join(", ")}
                      onChange={(v) =>
                        updateModule("ViewImages", "gene_list", parseListStr(v))
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="ViewImages umap_color_columns" />
                    <TextInput
                      value={(vi.umap_color_columns || []).join(", ")}
                      onChange={(v) =>
                        updateModule(
                          "ViewImages",
                          "umap_color_columns",
                          parseListStr(v),
                        )
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="MuSpan cell_types (comma-sep)" />
                    <TextInput
                      value={(mu.cell_types || []).join(", ")}
                      onChange={(v) =>
                        updateModule("MuSpan", "cell_types", parseListStr(v))
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="MuSpan network_celltypes (comma-sep)" />
                    <TextInput
                      value={(mu.network_celltypes || []).join(", ")}
                      onChange={(v) =>
                        updateModule(
                          "MuSpan",
                          "network_celltypes",
                          parseListStr(v),
                        )
                      }
                    />
                  </label>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "ccc" && (
            <>
              <SectionCard
                title="Decoupler TF Activity ([modules.Decoupler])"
                docsUrl={DOCS.decoupler}
                disabledNotice={
                  !enabledModules.has("7_Decoupler") ? "Module Disabled" : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="organism" />
                    <select
                      value={dec.organism}
                      onChange={(e) =>
                        updateModule("Decoupler", "organism", e.target.value)
                      }
                      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="human">human</option>
                      <option value="mouse">mouse</option>
                      <option value="rat">rat</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="GRN Resource" />
                    <select
                      value={dec.grn}
                      onChange={(e) =>
                        updateModule("Decoupler", "grn", e.target.value)
                      }
                      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="collectri">collectri</option>
                      <option value="dorothea">dorothea</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="celltype_key" required />
                    <TextInput
                      value={dec.celltype_key}
                      onChange={(v) =>
                        updateModule("Decoupler", "celltype_key", v)
                      }
                    />
                  </label>
                  {dec.grn === "dorothea" && (
                    <label className="flex flex-col gap-1">
                      <FieldLabel label="dorothea_levels (comma-sep)" />
                      <TextInput
                        value={(dec.dorothea_levels || []).join(", ")}
                        onChange={(v) =>
                          updateModule(
                            "Decoupler",
                            "dorothea_levels",
                            parseListStr(v),
                          )
                        }
                      />
                    </label>
                  )}
                </div>
              </SectionCard>

              <SectionCard
                title="CellPhoneDB (8) & LIANA Spatial (8b)"
                subtitle="Microenvironment communication and local spatial ligand-receptor NMF."
                docsUrl={DOCS.ccc}
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="CPDB chosen_cluster" />
                    <TextInput
                      value={cpdb.chosen_cluster}
                      onChange={(v) =>
                        updateModule("Cellphonedb", "chosen_cluster", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="CPDB microenv_resolution" />
                    <NumberInput
                      value={cpdb.microenv_resolution}
                      step="0.1"
                      onChange={(v) =>
                        updateModule("Cellphonedb", "microenv_resolution", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="LIANA bandwidth (µm)" />
                    <NumberInput
                      value={liana.bandwidth}
                      step="50"
                      onChange={(v) => updateModule("LIANA", "bandwidth", v)}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="LIANA n_nmf_components" />
                    <NumberInput
                      value={liana.n_nmf_components}
                      min={2}
                      onChange={(v) =>
                        updateModule("LIANA", "n_nmf_components", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="LIANA resource_name" />
                    <TextInput
                      value={liana.resource_name}
                      onChange={(v) =>
                        updateModule("LIANA", "resource_name", v)
                      }
                    />
                  </label>
                </div>
              </SectionCard>

              <SectionCard
                title="LIANA Causal ([modules.LIANA_Causal])"
                docsUrl={DOCS.ccc}
                disabledNotice={
                  !enabledModules.has("8c_LIANA_Causal")
                    ? "Module Disabled"
                    : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="celltype_col" />
                    <TextInput
                      value={lc.celltype_col}
                      onChange={(v) =>
                        updateModule("LIANA_Causal", "celltype_col", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="treatment_col" />
                    <TextInput
                      value={lc.treatment_col}
                      onChange={(v) =>
                        updateModule("LIANA_Causal", "treatment_col", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="solver" />
                    <select
                      value={lc.solver}
                      onChange={(e) =>
                        updateModule("LIANA_Causal", "solver", e.target.value)
                      }
                      className="w-full border border-borderMain rounded-md px-2.5 py-1.5 text-xs bg-app text-textMain outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="HIGHS">HIGHS</option>
                      <option value="scipy">scipy</option>
                    </select>
                  </label>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "de" && (
            <>
              <SectionCard
                title="Conditions DE ([modules.DEAnalysis])"
                docsUrl={DOCS.deAnalysis}
                disabledNotice={
                  !enabledModules.has("9_DEAnalysis") ? "Module Disabled" : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="celltype_col" required />
                    <TextInput
                      value={de.celltype_col}
                      onChange={(v) =>
                        updateModule("DEAnalysis", "celltype_col", v)
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="treatment_col" required />
                    <TextInput
                      value={de.treatment_col}
                      onChange={(v) =>
                        updateModule("DEAnalysis", "treatment_col", v)
                      }
                    />
                  </label>
                </div>

                {/* Comparisons pair list */}
                <div className="mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <FieldLabel
                      label="Comparisons ([test, reference])"
                      required
                      what="Condition pairs passed to PyDESeq2 (e.g., Treated vs Control)."
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateModule("DEAnalysis", "comparisons", [
                          ...(de.comparisons || []),
                          { test: "", ref: "" },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary-light text-primary-dark text-xs font-bold hover:bg-primary hover:text-textInverse transition-colors cursor-pointer"
                    >
                      <Plus size={12} /> Add Comparison
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    {(de.comparisons || []).map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-11 gap-2 items-center"
                      >
                        <div className="col-span-5">
                          <TextInput
                            value={row.test}
                            placeholder="Test condition (e.g. Disease)"
                            onChange={(v) => {
                              const next = [...de.comparisons];
                              next[idx] = { ...next[idx], test: v };
                              updateModule("DEAnalysis", "comparisons", next);
                            }}
                          />
                        </div>
                        <div className="col-span-5">
                          <TextInput
                            value={row.ref}
                            placeholder="Reference (e.g. Healthy)"
                            onChange={(v) => {
                              const next = [...de.comparisons];
                              next[idx] = { ...next[idx], ref: v };
                              updateModule("DEAnalysis", "comparisons", next);
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateModule(
                              "DEAnalysis",
                              "comparisons",
                              de.comparisons.filter((_, i) => i !== idx),
                            )
                          }
                          className="col-span-1 flex justify-center text-textMuted hover:text-danger cursor-pointer"
                          aria-label="Remove comparison"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                title="GSEA (9b) & Signature Scoring (9c)"
                subtitle="Pathway enrichment databases and custom gene-signature modules."
                docsUrl={DOCS.deAnalysis}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <FieldLabel label="GSEA databases (comma-separated)" />
                    <TextInput
                      value={(gsea.databases || []).join(", ")}
                      onChange={(v) =>
                        updateModule("GSEA", "databases", parseListStr(v))
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="GSEA nes_threshold" />
                    <NumberInput
                      value={gsea.nes_threshold}
                      step="0.1"
                      onChange={(v) => updateModule("GSEA", "nes_threshold", v)}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <FieldLabel label="GSEA padj_threshold" />
                    <NumberInput
                      value={gsea.padj_threshold}
                      step="0.01"
                      onChange={(v) =>
                        updateModule("GSEA", "padj_threshold", v)
                      }
                    />
                  </label>
                </div>

                <div className="pt-4 border-t border-borderLight">
                  <div className="flex items-center justify-between mb-2">
                    <FieldLabel
                      label="Signature Scoring Signatures"
                      what="Provide either a .txt path per signature or a comma-separated gene list."
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateModule("SignatureScoring", "signatures", [
                          ...(sig.signatures || []),
                          { name: "", value: "" },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary-light text-primary-dark text-xs font-bold hover:bg-primary hover:text-textInverse transition-colors cursor-pointer"
                    >
                      <Plus size={12} /> Add Signature
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    {(sig.signatures || []).map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-11 gap-2 items-center"
                      >
                        <div className="col-span-4">
                          <TextInput
                            value={row.name}
                            placeholder="Signature Name"
                            onChange={(v) => {
                              const next = [...sig.signatures];
                              next[idx] = { ...next[idx], name: v };
                              updateModule(
                                "SignatureScoring",
                                "signatures",
                                next,
                              );
                            }}
                          />
                        </div>
                        <div className="col-span-6">
                          <TextInput
                            value={row.value}
                            placeholder="data/sig.txt OR EPCAM, KRT8, MUC2"
                            onChange={(v) => {
                              const next = [...sig.signatures];
                              next[idx] = { ...next[idx], value: v };
                              updateModule(
                                "SignatureScoring",
                                "signatures",
                                next,
                              );
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateModule(
                              "SignatureScoring",
                              "signatures",
                              sig.signatures.filter((_, i) => i !== idx),
                            )
                          }
                          className="col-span-1 flex justify-center text-textMuted hover:text-danger cursor-pointer"
                          aria-label="Remove signature"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "web" && (
            <SectionCard
              title="Spatial-VisKit Export ([modules.WebVisPrep])"
              subtitle="Prepares the Zarr bundle and dataset_config.json for Spatial-VisKit."
              docsUrl={DOCS.webvis}
              disabledNotice={
                !enabledModules.has("10_WebVisPrep") ? "Module Disabled" : null
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                <label className="flex flex-col gap-1">
                  <FieldLabel
                    label="primary_annotation"
                    required
                    what="Default cell-type column used across Spatial-VisKit views (DE, TF, CCC, Spatial Stats)."
                    docsUrl={DOCS.webvis}
                  />
                  <TextInput
                    value={web.primary_annotation}
                    onChange={(v) =>
                      updateModule("WebVisPrep", "primary_annotation", v)
                    }
                  />
                  <FieldHint
                    text="Default cell-type label shown across Spatial-VisKit."
                    docsUrl={DOCS.webvis}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <FieldLabel label="microenv_col" />
                  <TextInput
                    value={web.microenv_col}
                    onChange={(v) =>
                      updateModule("WebVisPrep", "microenv_col", v)
                    }
                  />
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1">
                  <FieldLabel
                    label="annotation_columns (comma-separated prefixes/names)"
                    what="Columns or prefixes exported for Interactive Explorer dynamic clustering and DE."
                  />
                  <TextInput
                    value={(web.annotation_columns || []).join(", ")}
                    onChange={(v) =>
                      updateModule(
                        "WebVisPrep",
                        "annotation_columns",
                        parseListStr(v),
                      )
                    }
                  />
                </label>
              </div>

              <div className="pt-4 border-t border-borderLight">
                <div className="flex items-center justify-between mb-2">
                  <FieldLabel
                    label="Extra Obs Sets ([modules.WebVisPrep.extra_obs_sets])"
                    what="Additional metadata columns (e.g. DiseaseType, TreatmentResponse) exposed in Spatial-VisKit's Color By dropdown."
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateModule("WebVisPrep", "extra_obs_sets", [
                        ...(web.extra_obs_sets || []),
                        { label: "", column: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary-light text-primary-dark text-xs font-bold hover:bg-primary hover:text-textInverse transition-colors cursor-pointer"
                  >
                    <Plus size={12} /> Add Obs Set
                  </button>
                </div>
                <div className="flex flex-col gap-2">
                  {(web.extra_obs_sets || []).map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-11 gap-2 items-center"
                    >
                      <div className="col-span-5">
                        <TextInput
                          value={row.label}
                          placeholder="Display Label (e.g. Disease Type)"
                          onChange={(v) => {
                            const next = [...web.extra_obs_sets];
                            next[idx] = { ...next[idx], label: v };
                            updateModule("WebVisPrep", "extra_obs_sets", next);
                          }}
                        />
                      </div>
                      <div className="col-span-5">
                        <TextInput
                          value={row.column}
                          placeholder="obs column (e.g. DiseaseType)"
                          onChange={(v) => {
                            const next = [...web.extra_obs_sets];
                            next[idx] = { ...next[idx], column: v };
                            updateModule("WebVisPrep", "extra_obs_sets", next);
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateModule(
                            "WebVisPrep",
                            "extra_obs_sets",
                            web.extra_obs_sets.filter((_, i) => i !== idx),
                          )
                        }
                        className="col-span-1 flex justify-center text-textMuted hover:text-danger cursor-pointer"
                        aria-label="Remove obs set"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </SectionCard>
          )}

          {/* Step-by-Step Footer Navigation */}
          <div className="mt-auto pt-3 border-t border-borderLight flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={activeStepIndex <= 0}
              onClick={() =>
                setActiveSection(SECTIONS[Math.max(0, activeStepIndex - 1)].id)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-borderMain bg-panel text-xs font-semibold text-textMain hover:border-primary hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Previous Step
            </button>
            <span className="text-xs text-textMuted font-medium tabular-nums">
              Step {activeStepIndex + 1} / {SECTIONS.length}
            </span>
            {activeStepIndex < SECTIONS.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setActiveSection(
                    SECTIONS[Math.min(SECTIONS.length - 1, activeStepIndex + 1)]
                      .id,
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary hover:bg-primary-dark text-textInverse text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                Next Step
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary hover:bg-primary-dark text-textInverse text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                <Download size={14} aria-hidden="true" />
                Download .toml
              </button>
            )}
          </div>
        </main>

        {/* Right Sticky Live TOML Preview + Validation (Collapsible) */}
        {showPreview && (
          <aside className="lg:col-span-4 bg-panel border-t lg:border-t-0 lg:border-l border-borderMain flex flex-col min-h-[360px] lg:max-h-[calc(100vh-64px)] lg:sticky lg:top-0">
            <div className="px-4 py-3 border-b border-borderLight flex items-center justify-between gap-2 bg-app">
              <div className="flex items-center gap-1.5 text-xs font-bold text-textMain">
                <FileCode2
                  size={15}
                  className="text-primary"
                  aria-hidden="true"
                />
                <span>
                  config_{(config.project.analysis_name || "pipeline").trim()}
                  .toml
                </span>
              </div>
              {errorsOnly.length === 0 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-light text-success-dark text-[11px] font-bold border border-success/30">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  Valid
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-danger-light text-danger-dark text-[11px] font-bold border border-danger/30 tabular-nums">
                  <AlertTriangle size={12} aria-hidden="true" />
                  {errorsOnly.length} issue{errorsOnly.length > 1 ? "s" : ""}
                </span>
              )}
            </div>

            {issues.length > 0 && (
              <div className="px-4 py-2.5 border-b border-borderLight bg-warning-light/50 flex flex-col gap-1 max-h-32 overflow-y-auto">
                {issues.map((iss, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveSection(iss.section)}
                    className={`text-left text-[11px] font-medium flex items-start gap-1.5 cursor-pointer hover:underline ${
                      iss.severity === "warning"
                        ? "text-warning-dark"
                        : "text-danger-dark"
                    }`}
                  >
                    <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                    <span>{iss.message}</span>
                  </button>
                ))}
              </div>
            )}

            <pre className="flex-1 p-4 overflow-auto text-[11px] leading-relaxed font-mono bg-[#0f172a] text-[#e2e8f0] select-all">
              {tomlOutput}
            </pre>
          </aside>
        )}
      </div>
    </div>
  );
}
