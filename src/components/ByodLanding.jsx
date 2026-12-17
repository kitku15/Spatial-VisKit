"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Database,
  Globe,
  HardDrive,
  Layers,
  Sparkles,
} from "lucide-react";
import { API_BASE_URL } from "../config/config";

const SAMPLE_URL =
  "https://pub-e25e16386a87449cbfc5fb4e20e977f0.r2.dev/data_pCosMx_new";

const QUICK_PRESETS = [
  {
    id: "cosmx-full",
    title: "CosMx Full Pipeline",
    desc: "Raw CosMx data → QC, clustering, annotation & Spatial-VisKit export",
  },
  {
    id: "xenium-full",
    title: "Xenium Full Pipeline",
    desc: "Raw 10x Xenium data with Xenium QC thresholds & Spatial-VisKit export",
  },
  {
    id: "qc-only",
    title: "QC Only (Adaptive MAD)",
    desc: "Format & quality control only using per-sample MAD cutoffs",
  },
  {
    id: "downstream-byo",
    title: "Start from .h5ad",
    desc: "Skip QC/clustering and run downstream analysis on your own file",
  },
];

function DatasetSourcePanel({
  mode,
  localDatasets,
  onOpenLocal,
  onOpenRemote,
  defaultTitle,
  ctaLabel,
}) {
  const [sourceTab, setSourceTab] = useState("remote");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState(defaultTitle);

  const hasLocal = localDatasets.length > 0;
  const activeTab = sourceTab === "local" && !hasLocal ? "remote" : sourceTab;

  return (
    <div className="mt-4 pt-4 border-t border-borderLight">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div
          className="inline-flex rounded-lg bg-app p-0.5 border border-borderMain"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "remote"}
            onClick={() => setSourceTab("remote")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === "remote"
                ? "bg-panel text-primary shadow-sm"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            <Globe size={13} aria-hidden="true" />
            Remote URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "local"}
            disabled={!hasLocal}
            onClick={() => setSourceTab("local")}
            title={
              hasLocal
                ? `${localDatasets.length} local dataset(s) found`
                : "No local datasets detected on this device"
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              !hasLocal
                ? "text-textMuted/50 cursor-not-allowed"
                : activeTab === "local"
                  ? "bg-panel text-primary shadow-sm cursor-pointer"
                  : "text-textMuted hover:text-textMain cursor-pointer"
            }`}
          >
            <HardDrive size={13} aria-hidden="true" />
            Local Device
            {hasLocal && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-primary-light text-primary-dark text-[10px] font-bold tabular-nums">
                {localDatasets.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === "remote" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onOpenRemote(url.trim(), mode, title.trim() || defaultTitle);
          }}
          className="flex flex-col gap-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-textMain">
                Dataset URL
              </span>
              <input
                type="url"
                required
                className="w-full border border-borderMain rounded-md px-3 py-2 text-xs bg-app text-textMain outline-none focus:border-primary"
                placeholder="https://pub-xyz.r2.dev/my-dataset"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-textMain">
                Project Title
              </span>
              <input
                type="text"
                className="w-full border border-borderMain rounded-md px-3 py-2 text-xs bg-app text-textMain outline-none focus:border-primary"
                placeholder={defaultTitle}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto sm:self-start px-4 py-2 rounded-md bg-primary text-textInverse text-xs font-bold hover:bg-primary-dark transition-colors shadow-sm cursor-pointer"
          >
            {ctaLabel}
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </form>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
          {localDatasets.map((ds) => (
            <button
              key={ds.id}
              type="button"
              onClick={() => onOpenLocal(ds, mode)}
              className="group text-left p-3 rounded-lg border border-borderMain bg-app hover:border-primary hover:bg-primary-light/40 hover:shadow-sm transition-all flex flex-col gap-1 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-textMain truncate">
                  {ds.name}
                </span>
                <ArrowRight
                  size={13}
                  className="text-primary shrink-0 group-hover:translate-x-0.5 transition-transform"
                  aria-hidden="true"
                />
              </div>
              <span className="text-[11px] text-textMuted truncate font-mono">
                {ds.path_label}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// BYOD Landing Page: asymmetric 2-column 3-option chooser.
export default function ByodLanding() {
  const [localDatasets, setLocalDatasets] = useState([]);
  const [expandedCard, setExpandedCard] = useState("full");

  useEffect(() => {
    let active = true;
    const apiBase = API_BASE_URL || "";
    fetch(`${apiBase}/api/local-datasets`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.datasets)) {
          setLocalDatasets(data.datasets);
        }
      })
      .catch(() => {
        // Silently ignore on cloud deployments or when backend has no local datasets
      });
    return () => {
      active = false;
    };
  }, []);

  const openLocalDataset = (ds, mode) => {
    const origin =
      API_BASE_URL ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const localUrl = `${origin}${ds.relative_url}`;
    window.location.assign(
      `/?data=${encodeURIComponent(localUrl)}&mode=${encodeURIComponent(mode)}&title=${encodeURIComponent(ds.name)}`,
    );
  };

  const openRemoteDataset = (remoteUrl, mode, title) => {
    window.location.assign(
      `/?data=${encodeURIComponent(remoteUrl)}&mode=${encodeURIComponent(mode)}&title=${encodeURIComponent(title)}`,
    );
  };

  return (
    <div className="min-h-screen bg-app text-textMain flex flex-col">
      {/* Top Brand Strip with Actual Spatial-VisKit Logo */}
      <header className="bg-header text-textInverse px-6 py-3 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-3">
          <img
            src="/logo_hor.svg"
            alt="Spatial-VisKit"
            className="h-9 w-auto bg-white rounded-md px-2 py-1"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            openRemoteDataset(SAMPLE_URL, "full", "Sample Dataset (CosMx)")
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary hover:bg-primary-dark text-textInverse text-xs font-bold shadow-sm transition-colors cursor-pointer"
        >
          <Sparkles size={14} aria-hidden="true" />
          Try Sample Dataset
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-5xl">
          <div className="mb-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-textMain tracking-tight">
                How would you like to get started?
              </h1>
              <p className="text-sm text-textMuted mt-1">
                Configure a pipeline run or open a dataset to explore.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                openRemoteDataset(SAMPLE_URL, "full", "Sample Dataset (CosMx)")
              }
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border-2 border-primary bg-primary-light/60 text-primary-dark hover:bg-primary hover:text-textInverse text-xs font-bold transition-colors shadow-sm cursor-pointer shrink-0"
            >
              <Sparkles size={14} aria-hidden="true" />
              Try Sample Dataset
            </button>
          </div>

          {/* Asymmetric 2-Column Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* LEFT COLUMN: Standalone Configure scSpatial-Kit Card */}
            <section className="lg:col-span-5 bg-panel border border-borderMain rounded-xl shadow-sm p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <img
                    src="/scspatialkit_logo.svg"
                    alt="scSpatial-Kit"
                    className="h-10 w-10 rounded-lg border border-borderLight bg-app p-1 object-contain shrink-0"
                  />
                  <div>
                    <h2 className="text-xl font-bold text-textMain leading-tight">
                      Configure scSpatial-Kit
                    </h2>
                    <p className="text-xs text-textMuted mt-0.5">
                      Build a ready-to-run{" "}
                      <span className="font-mono text-[11px]">.toml</span>{" "}
                      config for CosMx or Xenium without hand-editing files.
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted mb-2">
                    Quick-Start Templates
                  </div>
                  <div className="flex flex-col gap-2">
                    {QUICK_PRESETS.map((p) => (
                      <Link
                        key={p.id}
                        href={`/configure?preset=${p.id}`}
                        className="group p-2.5 rounded-lg border border-borderLight bg-app hover:border-primary hover:bg-primary-light/40 transition-all flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-textMain group-hover:text-primary-dark">
                            {p.title}
                          </div>
                          <div className="text-[11px] text-textMuted leading-snug mt-0.5">
                            {p.desc}
                          </div>
                        </div>
                        <ArrowRight
                          size={14}
                          className="text-textMuted group-hover:text-primary shrink-0 group-hover:translate-x-0.5 transition-transform"
                          aria-hidden="true"
                        />
                      </Link>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-borderLight">
                <Link
                  href="/configure"
                  className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg bg-primary text-textInverse font-bold text-sm hover:bg-primary-dark transition-colors shadow-sm"
                >
                  Open Pipeline Configurator
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </section>

            {/* RIGHT COLUMN: Two Stacked Dataset Explorer Cards */}
            <div className="lg:col-span-7 flex flex-col gap-5">
              {/* Top Card: Explore My Own Dataset (Lite Mode) */}
              <section
                className={`bg-panel rounded-xl border transition-all p-5 shadow-sm ${
                  expandedCard === "lite"
                    ? "border-primary ring-1 ring-primary/20"
                    : "border-borderMain hover:border-primary/60"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-app text-textMuted text-[10px] font-bold uppercase tracking-wider border border-borderMain mb-2">
                      <Layers size={11} aria-hidden="true" />
                      Lite Mode
                    </div>
                    <h2 className="text-lg font-bold text-textMain">
                      Explore My Own Dataset
                    </h2>
                    <p className="text-xs text-textMuted mt-1">
                      Open a standalone AnnData Zarr dataset.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCard((c) => (c === "lite" ? "" : "lite"))
                    }
                    className={`shrink-0 px-3 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                      expandedCard === "lite"
                        ? "bg-primary-light text-primary-dark border-primary/30"
                        : "bg-app text-textMain border-borderMain hover:border-primary hover:text-primary"
                    }`}
                  >
                    {expandedCard === "lite" ? "Hide" : "Load Dataset"}
                  </button>
                </div>

                {expandedCard === "lite" && (
                  <DatasetSourcePanel
                    mode="lite"
                    localDatasets={localDatasets}
                    onOpenLocal={openLocalDataset}
                    onOpenRemote={openRemoteDataset}
                    defaultTitle="My Spatial Dataset"
                    ctaLabel="Open in Lite Mode"
                  />
                )}
              </section>

              {/* Bottom Card: Explore Pipeline Outputs (Full Mode) */}
              <section
                className={`bg-panel rounded-xl border transition-all p-5 shadow-sm flex-1 ${
                  expandedCard === "full"
                    ? "border-primary ring-1 ring-primary/20"
                    : "border-borderMain hover:border-primary/60"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-light text-success-dark text-[10px] font-bold uppercase tracking-wider border border-success/30 mb-2">
                      <Database size={11} aria-hidden="true" />
                      Full Mode
                    </div>
                    <h2 className="text-lg font-bold text-textMain">
                      Explore Pipeline Outputs
                    </h2>
                    <p className="text-xs text-textMuted mt-1">
                      Open a full scSpatial-Kit output bundle exported for
                      Spatial-VisKit.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCard((c) => (c === "full" ? "" : "full"))
                    }
                    className={`shrink-0 px-3 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                      expandedCard === "full"
                        ? "bg-primary-light text-primary-dark border-primary/30"
                        : "bg-app text-textMain border-borderMain hover:border-primary hover:text-primary"
                    }`}
                  >
                    {expandedCard === "full" ? "Hide" : "Load Outputs"}
                  </button>
                </div>

                {expandedCard === "full" && (
                  <DatasetSourcePanel
                    mode="full"
                    localDatasets={localDatasets}
                    onOpenLocal={openLocalDataset}
                    onOpenRemote={openRemoteDataset}
                    defaultTitle="Pipeline Analysis"
                    ctaLabel="Open in Full Mode"
                  />
                )}
              </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
