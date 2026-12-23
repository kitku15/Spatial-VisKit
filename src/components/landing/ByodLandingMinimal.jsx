"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  Layers,
  Loader2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wifi,
} from "lucide-react";
import { API_BASE_URL } from "../../config/config";
import { LOGO_CAT_PATH } from "./catSilhouettePath";
import SlidingPillGroup from "../ui/SlidingPillGroup";
import CloudLocalTunnelGuide from "../ui/CloudLocalTunnelGuide";
import {
  SAMPLE_DATASETS,
  buildDatasetHref,
  formatRelativeTime,
  getRecentDatasets,
  recordRecentDataset,
  removeRecentDataset,
} from "../../utils/recentDatasets";

function formatApproxCells(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "";
  if (n >= 1_000_000) return `${Math.floor(n / 1_000_000)}M+ cells`;
  if (n >= 1_000) return `${Math.floor(n / 1_000)}K+ cells`;
  return `${n.toLocaleString()} cells`;
}

function SpatialVisKitBrand() {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="34"
        height="30"
        viewBox="0 0 156 138"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="74"
          y="8"
          width="74"
          height="112"
          rx="12"
          fill="rgba(216, 27, 96, 0.1)"
          stroke="rgba(30, 41, 59, 0.25)"
          strokeWidth="4.5"
        />
        <circle cx="98" cy="36" r="6" fill="#ec4899" />
        <circle cx="122" cy="44" r="5" fill="#f59e0b" />
        <circle cx="104" cy="64" r="6.5" fill="#d81b60" />
        <circle cx="126" cy="72" r="5.5" fill="#94a3b8" />
        <circle cx="100" cy="92" r="5" fill="#f59e0b" />
        <circle cx="120" cy="96" r="4.5" fill="#f472b6" />
        <g transform="translate(2, 4) scale(0.95)">
          <path d={LOGO_CAT_PATH} fill="#18181b" />
        </g>
      </svg>
      <span className="text-xl font-extrabold tracking-tight text-textMain">
        Spatial-VisKit
      </span>
    </div>
  );
}

export default function ByodLandingMinimal() {
  const [selectedMode, setSelectedMode] = useState("full"); // "full" | "lite"
  // Default to "remote" while /api/local-datasets resolves so cloud (Vercel) never flashes an empty Local tab
  const [activeTab, setActiveTab] = useState("remote"); // "local" | "remote" | "sample"
  const [userPickedTab, setUserPickedTab] = useState(false);

  const [localDatasets, setLocalDatasets] = useState([]);
  const [localModeAvailable, setLocalModeAvailable] = useState(null); // null = loading, true = local fs, false = cloud
  const [isLoadingLocal, setIsLoadingLocal] = useState(true);
  const [recentDatasets, setRecentDatasets] = useState([]);
  const [launchingKey, setLaunchingKey] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [remoteTitle, setRemoteTitle] = useState("");
  const [urlError, setUrlError] = useState("");
  const [connStatus, setConnStatus] = useState(null);
  const testAbortRef = useRef(null);

  const isFull = selectedMode === "full";
  const isLaunching = Boolean(launchingKey);
  const defaultTitle = isFull ? "Pipeline Analysis" : "My Spatial Dataset";

  useEffect(() => {
    setRecentDatasets(getRecentDatasets());
  }, []);

  useEffect(() => {
    let active = true;
    const apiBase = API_BASE_URL || "";
    fetch(`${apiBase}/api/local-datasets`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        const available = Boolean(data?.local_mode_available);
        const list = Array.isArray(data?.datasets) ? data.datasets : [];
        setLocalModeAvailable(available);
        setLocalDatasets(list);
        if (available && list.length > 0 && !userPickedTab) {
          setActiveTab("local");
        }
      })
      .catch(() => {
        if (active) {
          setLocalModeAvailable(false);
        }
      })
      .finally(() => {
        if (active) setIsLoadingLocal(false);
      });
    return () => {
      active = false;
      if (testAbortRef.current) {
        testAbortRef.current.abort();
        testAbortRef.current = null;
      }
    };
  }, [userPickedTab]);

  // If user switches to LITE while on Sample Dataset tab, move cleanly to Local or Remote
  const handleSelectMode = useCallback(
    (nextMode) => {
      setSelectedMode(nextMode);
      if (nextMode === "lite" && activeTab === "sample") {
        setActiveTab(localDatasets.length > 0 ? "local" : "remote");
      }
    },
    [activeTab, localDatasets.length],
  );

  // Deduplicate local datasets with recent timestamps (never repeat local entries or expose /api/local-data/)
  const enrichedLocalDatasets = useMemo(() => {
    const localRecents = recentDatasets.filter(
      (item) =>
        item.source === "local" || item.url?.includes("/api/local-data/"),
    );
    return localDatasets.map((ds) => {
      const matching = localRecents
        .filter(
          (item) =>
            (ds.relative_url && item.url?.endsWith(ds.relative_url)) ||
            item.title === ds.name,
        )
        .sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0));
      return {
        ...ds,
        lastOpenedAt: matching[0]?.lastOpenedAt || null,
      };
    });
  }, [localDatasets, recentDatasets]);

  const filteredLocalDatasets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return enrichedLocalDatasets;
    return enrichedLocalDatasets.filter(
      (ds) =>
        ds.name?.toLowerCase().includes(q) ||
        ds.path_label?.toLowerCase().includes(q) ||
        ds.zarr_filename?.toLowerCase().includes(q),
    );
  }, [enrichedLocalDatasets, searchQuery]);

  // Remote-only recent URLs (strictly excludes local /api/local-data/ and sample URLs)
  const remoteRecentDatasets = useMemo(() => {
    const sampleUrls = new Set(SAMPLE_DATASETS.map((s) => s.url));
    return recentDatasets.filter(
      (item) =>
        item.source !== "local" &&
        !item.url?.includes("/api/local-data/") &&
        !sampleUrls.has(item.url),
    );
  }, [recentDatasets]);

  const openLocalDataset = useCallback((ds, mode) => {
    setLaunchingKey(`local-${ds.id}`);
    const origin =
      API_BASE_URL ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const localUrl = `${origin}${ds.relative_url}`;
    recordRecentDataset({
      url: localUrl,
      mode,
      title: ds.name,
      source: "local",
    });
    window.location.assign(buildDatasetHref(localUrl, mode, ds.name));
  }, []);

  const openRemoteDataset = useCallback(
    (url, mode, title, key = `remote-${mode}`, source = "remote") => {
      setLaunchingKey(key);
      recordRecentDataset({ url, mode, title, source });
      window.location.assign(buildDatasetHref(url, mode, title));
    },
    [],
  );

  const handleRemoveRecent = useCallback((url, mode) => {
    setRecentDatasets(removeRecentDataset(url, mode));
  }, []);

  const handleTestConnection = async () => {
    const trimmed = remoteUrl.trim().replace(/\/$/, "");
    if (!trimmed || !/^https?:\/\/.+/i.test(trimmed)) {
      setUrlError("Enter a valid http:// or https:// dataset base URL first.");
      return;
    }
    setUrlError("");
    if (testAbortRef.current) testAbortRef.current.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    setConnStatus({
      state: "testing",
      message: "Checking dataset_config.json...",
    });

    try {
      const res = await fetch(`${trimmed}/dataset_config.json`, {
        method: "GET",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (!res.ok) {
        setConnStatus({
          state: "error",
          message: `Server responded ${res.status}. Ensure dataset_config.json exists at this base URL.`,
        });
        return;
      }
      const cfg = await res.json();
      const zarrName = cfg?.zarr_filename || "Zarr store";
      const spatialKey = cfg?.spatial_key
        ? ` · spatial: ${cfg.spatial_key}`
        : "";
      setConnStatus({
        state: "ok",
        message: `Connected — found ${zarrName}${spatialKey}`,
      });
      if (!remoteTitle.trim() && cfg?.zarr_filename) {
        setRemoteTitle(
          cfg.zarr_filename
            .replace(/^adata_/, "")
            .replace(/_web\.zarr$/, "")
            .replace(/\.zarr$/, ""),
        );
      }
    } catch (err) {
      clearTimeout(timeoutId);
      if (err?.name === "AbortError") {
        setConnStatus({
          state: "error",
          message:
            "Connection timed out after 8s. Verify the URL is publicly reachable.",
        });
      } else {
        setConnStatus({
          state: "error",
          message:
            "Could not reach URL (possible CORS restriction). Ensure your R2/S3 bucket allows GET/HEAD requests.",
        });
      }
    }
  };

  return (
    <div className="min-h-screen bg-app text-textMain flex flex-col">
      <div className="w-full max-w-5xl mx-auto px-5 sm:px-8 py-7 sm:py-9 flex-1 flex flex-col gap-6">
        {/* Clean Stacked Header */}
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SpatialVisKitBrand />
            <div className="flex items-center gap-2">
              <a
                href="https://kitku15.github.io/scSpatial-Kit/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-borderMain bg-panel hover:border-primary hover:text-primary text-xs font-semibold text-textMain shadow-sm transition-colors"
              >
                <BookOpen size={13} aria-hidden="true" />
                <span>Read Full Documentation</span>
                <ExternalLink
                  size={11}
                  aria-hidden="true"
                  className="opacity-60"
                />
              </a>
              <a
                href="https://github.com/kitku15/Spatial-VisKit"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-borderMain bg-panel hover:border-primary hover:text-primary text-xs font-semibold text-textMain shadow-sm transition-colors"
              >
                <Code2 size={13} aria-hidden="true" />
                <span>Open Source Code</span>
                <ExternalLink
                  size={11}
                  aria-hidden="true"
                  className="opacity-60"
                />
              </a>
            </div>
          </div>
          <div className="pt-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-textMain tracking-tight">
              How would you like to get started?
            </h1>
          </div>
        </header>

        {/* 3 Top Cards: 1 Direct Route + 2 Smooth Active-Mode Selector Cards */}
        <section aria-label="Workflow selection">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card 1: Configure Pipeline -> Direct Route */}
            <Link
              href="/configure"
              className="group rounded-2xl bg-panel border border-borderMain hover:border-borderDark hover:shadow-md transition-all duration-200 p-5 flex flex-col justify-between gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-app border border-borderMain flex items-center justify-center shrink-0">
                      <img
                        src="/scspatialkit_icon.png"
                        alt=""
                        aria-hidden="true"
                        className="h-6 w-6 rounded-full object-contain"
                      />
                    </div>
                    <h2 className="text-base font-bold text-textMain tracking-tight">
                      Configure Pipeline
                    </h2>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-app border border-borderMain text-[10px] font-bold uppercase tracking-wider text-textMuted">
                    TOML
                  </span>
                </div>
                <p className="text-xs text-textMuted mt-3 leading-relaxed">
                  Set pipeline parameters and export a configuration file.
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-textMain group-hover:text-primary transition-colors">
                <SlidersHorizontal size={13} aria-hidden="true" />
                <span>Open Pipeline Configurator</span>
                <ArrowRight
                  size={13}
                  aria-hidden="true"
                  className="transition-transform duration-150 group-hover:translate-x-0.5"
                />
              </div>
            </Link>

            {/* Card 2: Explore Dataset [LITE] — Mode Selector */}
            <button
              type="button"
              aria-pressed={!isFull}
              onClick={() => handleSelectMode("lite")}
              className={`text-left rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                !isFull
                  ? "bg-primary-light/35 border-primary ring-2 ring-primary/20 shadow-sm"
                  : "bg-panel border-borderMain hover:border-borderDark hover:shadow-sm"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors duration-200 ${
                        !isFull
                          ? "bg-primary-light border-primary/30 text-primary"
                          : "bg-app border-borderMain text-textMain"
                      }`}
                    >
                      <Layers size={17} aria-hidden="true" />
                    </div>
                    <h2 className="text-base font-bold text-textMain tracking-tight">
                      Bring Your Own .zarr
                    </h2>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider transition-colors duration-200 ${
                      !isFull
                        ? "bg-primary text-textInverse"
                        : "bg-app border border-borderMain text-textMuted"
                    }`}
                  >
                    LITE
                  </span>
                </div>
                <p className="text-xs text-textMuted mt-3 leading-relaxed">
                  Works with any AnnData .zarr (Scanpy, Seurat, Squidpy) without
                  running scSpatial-Kit.
                </p>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-bold transition-colors duration-200 ${
                  !isFull ? "text-primary-dark" : "text-textMuted"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full transition-colors duration-200 ${
                    !isFull ? "bg-primary" : "bg-borderDark"
                  }`}
                />
                <span>{!isFull ? "Selected Mode" : "Select Lite Mode"}</span>
              </div>
            </button>

            {/* Card 3: Explore Analysis [FULL] — Mode Selector (Default Active) */}
            <button
              type="button"
              aria-pressed={isFull}
              onClick={() => handleSelectMode("full")}
              className={`text-left rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                isFull
                  ? "bg-primary-light/35 border-primary ring-2 ring-primary/20 shadow-sm"
                  : "bg-panel border-borderMain hover:border-borderDark hover:shadow-sm"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors duration-200 ${
                        isFull
                          ? "bg-primary-light border-primary/30 text-primary"
                          : "bg-app border-borderMain text-textMain"
                      }`}
                    >
                      <Sparkles size={17} aria-hidden="true" />
                    </div>
                    <h2 className="text-base font-bold text-textMain tracking-tight">
                      scSpatial-Kit Output
                    </h2>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider transition-colors duration-200 ${
                      isFull
                        ? "bg-primary text-textInverse"
                        : "bg-app border border-borderMain text-textMuted"
                    }`}
                  >
                    FULL
                  </span>
                </div>
                <p className="text-xs text-textMuted mt-3 leading-relaxed">
                  For datasets processed by the scSpatial-Kit pipeline.
                </p>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-bold transition-colors duration-200 ${
                  isFull ? "text-primary-dark" : "text-textMuted"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full transition-colors duration-200 ${
                    isFull ? "bg-primary" : "bg-borderDark"
                  }`}
                />
                <span>{isFull ? "Selected Mode" : "Select Full Mode"}</span>
              </div>
            </button>
          </div>
        </section>

        {/* One Unified Inline Dataset Panel (Zero Modals, Zero Duplication) */}
        <section
          aria-label="Open dataset"
          className="rounded-2xl bg-panel border border-borderMain shadow-sm overflow-hidden transition-all duration-200"
        >
          {/* Unified Panel Header: Active Mode Badge + Clean Source Tabs */}
          <div className="px-5 py-4 border-b border-borderLight flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-sm font-bold text-textMain">
                Select a Dataset
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-colors duration-200 ${
                  isFull
                    ? "bg-primary-light text-primary-dark border border-primary/25"
                    : "bg-app text-textMain border border-borderMain"
                }`}
              >
                Launching in {isFull ? "FULL" : "LITE"} Mode
              </span>
            </div>

            <SlidingPillGroup
              value={activeTab}
              className="inline-flex self-start sm:self-auto rounded-xl bg-borderLight p-1 border border-borderMain"
              pillClassName="rounded-lg bg-panel shadow-sm ring-1 ring-black/[0.07]"
              role="tablist"
              aria-label="Dataset source"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "local"}
                onClick={() => {
                  setUserPickedTab(true);
                  setActiveTab("local");
                }}
                className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  activeTab === "local"
                    ? "text-textMain"
                    : "text-textMuted hover:text-textMain"
                }`}
              >
                <HardDrive size={13} aria-hidden="true" />
                {localModeAvailable === false
                  ? "Local Folder"
                  : "Local Datasets"}
                {isLoadingLocal ? (
                  <Loader2
                    size={11}
                    aria-hidden="true"
                    className="animate-spin text-textMuted"
                  />
                ) : localModeAvailable ? (
                  <span className="px-1.5 py-0.2 rounded-full bg-primary-light text-primary-dark text-[10px] font-bold tabular-nums">
                    {localDatasets.length}
                  </span>
                ) : (
                  <span className="px-1.5 py-0.2 rounded-full bg-panel border border-borderMain text-textMuted text-[10px] font-semibold">
                    Tunnel
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "remote"}
                onClick={() => {
                  setUserPickedTab(true);
                  setActiveTab("remote");
                }}
                className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  activeTab === "remote"
                    ? "text-textMain"
                    : "text-textMuted hover:text-textMain"
                }`}
              >
                <Globe size={13} aria-hidden="true" />
                Remote URL
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "sample"}
                disabled={!isFull}
                title={
                  isFull
                    ? "Explore pre-hosted CosMx pipeline outputs"
                    : "Sample dataset is available in Full Mode"
                }
                onClick={() => {
                  setUserPickedTab(true);
                  setActiveTab("sample");
                }}
                className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  !isFull
                    ? "text-textMuted/45 cursor-not-allowed"
                    : activeTab === "sample"
                      ? "text-textMain cursor-pointer"
                      : "text-textMuted hover:text-textMain cursor-pointer"
                }`}
              >
                <Sparkles
                  size={13}
                  aria-hidden="true"
                  className={isFull ? "text-primary" : "text-textMuted/45"}
                />
                Sample Dataset
              </button>
            </SlidingPillGroup>
          </div>

          {/* Unified Panel Content */}
          <div className="p-5 transition-opacity duration-200">
            {/* TAB 1: LOCAL DATASETS (Deduplicated, Single Mode-Matched CTA) */}
            {activeTab === "local" && (
              <div className="flex flex-col gap-3">
                {isLoadingLocal ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-textMuted">
                    <Loader2 size={18} className="animate-spin text-primary" />
                    <span>Scanning local datasets folder…</span>
                  </div>
                ) : enrichedLocalDatasets.length > 0 ? (
                  <>
                    {enrichedLocalDatasets.length > 3 && (
                      <div className="relative max-w-sm">
                        <Search
                          size={14}
                          aria-hidden="true"
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted"
                        />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Filter local datasets…"
                          className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-borderMain bg-app text-xs text-textMain placeholder-textMuted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                      </div>
                    )}

                    <div className="divide-y divide-borderLight rounded-xl border border-borderMain overflow-hidden">
                      {filteredLocalDatasets.length === 0 ? (
                        <div className="py-8 text-center text-xs text-textMuted">
                          No local datasets match &ldquo;{searchQuery}&rdquo;.
                        </div>
                      ) : (
                        filteredLocalDatasets.map((ds) => {
                          const isOpening = launchingKey === `local-${ds.id}`;
                          const isLiteOnly = ds.recommended_mode === "lite";
                          const launchMode = isLiteOnly ? "lite" : selectedMode;
                          return (
                            <div
                              key={ds.id}
                              className="px-4 py-3.5 bg-panel hover:bg-app/60 transition-colors duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-textMain truncate">
                                    {ds.name}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-app border border-borderMain text-[10px] font-medium text-textMuted">
                                    {isLiteOnly
                                      ? "AnnData .zarr · Lite only"
                                      : "scSpatial-Kit Output"}
                                  </span>
                                  {ds.platform && (
                                    <span className="px-2 py-0.5 rounded-md bg-app border border-borderMain text-[10px] font-medium text-textMuted">
                                      {ds.platform}
                                    </span>
                                  )}
                                  {typeof ds.n_cells === "number" && (
                                    <span
                                      className="px-2 py-0.5 rounded-md bg-app border border-borderMain text-[10px] font-medium text-textMuted tabular-nums"
                                      title={`${ds.n_cells.toLocaleString()} cells`}
                                    >
                                      {formatApproxCells(ds.n_cells)}
                                    </span>
                                  )}
                                  {typeof ds.n_genes === "number" && (
                                    <span className="px-2 py-0.5 rounded-md bg-app border border-borderMain text-[10px] font-medium text-textMuted tabular-nums">
                                      {ds.n_genes.toLocaleString()} genes
                                    </span>
                                  )}
                                  {ds.lastOpenedAt && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-app border border-borderMain text-[10px] font-medium text-textMuted">
                                      <Clock size={10} aria-hidden="true" />
                                      Last opened{" "}
                                      {formatRelativeTime(ds.lastOpenedAt)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-textMuted truncate mt-0.5">
                                  {ds.zarr_filename}
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={isLaunching}
                                onClick={() => openLocalDataset(ds, launchMode)}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-60 disabled:cursor-wait text-textInverse text-xs font-bold shrink-0 shadow-sm transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                              >
                                {isOpening && (
                                  <Loader2
                                    size={12}
                                    aria-hidden="true"
                                    className="animate-spin"
                                  />
                                )}
                                {isOpening
                                  ? "Opening…"
                                  : launchMode === "full"
                                    ? "Open in Full"
                                    : "Open in Lite"}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                ) : localModeAvailable === false ? (
                  <CloudLocalTunnelGuide
                    onSwitchToRemote={() => {
                      setUserPickedTab(true);
                      setActiveTab("remote");
                    }}
                  />
                ) : (
                  <div className="py-8 px-6 rounded-xl border border-dashed border-borderDark bg-app text-center flex flex-col items-center">
                    <FolderOpen
                      size={26}
                      aria-hidden="true"
                      className="text-textMuted mb-2"
                    />
                    <h3 className="text-sm font-bold text-textMain">
                      No Local Datasets Detected
                    </h3>
                    <p className="text-xs text-textMuted mt-1 max-w-md leading-relaxed">
                      Place any scSpatial-Kit output folder containing{" "}
                      <span className="font-semibold text-textMain">
                        dataset_config.json
                      </span>{" "}
                      inside{" "}
                      <span className="font-semibold text-textMain">
                        Spatial-VisKit/datasets/
                      </span>{" "}
                      or configure{" "}
                      <span className="font-semibold text-textMain">
                        LOCAL_DATASETS_DIR
                      </span>{" "}
                      in your environment file.
                    </p>
                    <div className="flex items-center gap-2.5 mt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setUserPickedTab(true);
                          setActiveTab("remote");
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-panel hover:bg-borderLight border border-borderMain text-xs font-semibold text-textMain transition-colors cursor-pointer"
                      >
                        Load Remote URL
                      </button>
                      {isFull && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserPickedTab(true);
                            setActiveTab("sample");
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-primary-light hover:bg-primary border border-primary/30 text-xs font-bold text-primary-dark hover:text-textInverse transition-colors cursor-pointer"
                        >
                          Try Sample Dataset
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: REMOTE URL */}
            {activeTab === "remote" && (
              <div className="flex flex-col gap-5">
                <form
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = remoteUrl.trim().replace(/\/$/, "");
                    if (!trimmed || !/^https?:\/\/.+/i.test(trimmed)) {
                      setUrlError(
                        "Enter a valid http:// or https:// dataset base URL.",
                      );
                      return;
                    }
                    setUrlError("");
                    openRemoteDataset(
                      trimmed,
                      selectedMode,
                      remoteTitle.trim() || defaultTitle,
                    );
                  }}
                  className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
                >
                  <div className="md:col-span-6">
                    <label
                      htmlFor="svk-inline-remote-url"
                      className="block text-xs font-semibold text-textMain mb-1.5"
                    >
                      Dataset Base URL{" "}
                      <span className="font-normal text-textMuted">
                        (R2, S3, or static HTTPS)
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="svk-inline-remote-url"
                        type="url"
                        value={remoteUrl}
                        onChange={(e) => {
                          setRemoteUrl(e.target.value);
                          if (urlError) setUrlError("");
                          if (connStatus) setConnStatus(null);
                        }}
                        aria-invalid={Boolean(urlError)}
                        placeholder="https://pub-xxx.r2.dev/my_dataset_bundle"
                        className={`flex-1 px-3.5 py-2 rounded-xl border bg-app text-textMain text-xs focus:outline-none focus:ring-2 placeholder-textMuted ${
                          urlError
                            ? "border-danger focus:border-danger focus:ring-danger/20"
                            : "border-borderMain focus:border-primary focus:ring-primary/15"
                        }`}
                      />
                      <button
                        type="button"
                        disabled={
                          connStatus?.state === "testing" || isLaunching
                        }
                        onClick={handleTestConnection}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-borderMain bg-app hover:bg-borderLight disabled:opacity-50 text-xs font-semibold text-textMain transition-colors cursor-pointer shrink-0"
                      >
                        {connStatus?.state === "testing" ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Wifi size={13} />
                        )}
                        Test
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <label
                      htmlFor="svk-inline-remote-title"
                      className="block text-xs font-semibold text-textMain mb-1.5"
                    >
                      Display Title
                    </label>
                    <input
                      id="svk-inline-remote-title"
                      type="text"
                      value={remoteTitle}
                      onChange={(e) => setRemoteTitle(e.target.value)}
                      placeholder={defaultTitle}
                      className="w-full px-3.5 py-2 rounded-xl border border-borderMain bg-app text-textMain text-xs focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 placeholder-textMuted"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      disabled={isLaunching}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-65 disabled:cursor-wait text-textInverse font-bold text-xs shadow-sm transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {launchingKey === `remote-${selectedMode}` && (
                        <Loader2 size={13} className="animate-spin" />
                      )}
                      {launchingKey === `remote-${selectedMode}`
                        ? "Opening…"
                        : isFull
                          ? "Open in Full"
                          : "Open in Lite"}
                    </button>
                  </div>

                  {(urlError || connStatus) && (
                    <div className="md:col-span-12">
                      {urlError && (
                        <p role="alert" className="text-xs text-danger-dark">
                          {urlError}
                        </p>
                      )}
                      {connStatus && (
                        <div
                          role="status"
                          className={`flex items-start gap-2 px-3 py-2 rounded-lg text-xs border ${
                            connStatus.state === "ok"
                              ? "bg-success-light border-success/30 text-success-dark"
                              : connStatus.state === "error"
                                ? "bg-danger-light border-danger/30 text-danger-dark"
                                : "bg-app border-borderMain text-textMuted"
                          }`}
                        >
                          {connStatus.state === "ok" ? (
                            <CheckCircle2
                              size={14}
                              className="shrink-0 mt-0.5"
                            />
                          ) : connStatus.state === "error" ? (
                            <AlertCircle
                              size={14}
                              className="shrink-0 mt-0.5"
                            />
                          ) : (
                            <Loader2
                              size={14}
                              className="shrink-0 mt-0.5 animate-spin"
                            />
                          )}
                          <span>{connStatus.message}</span>
                        </div>
                      )}
                    </div>
                  )}
                </form>

                {remoteRecentDatasets.length > 0 && (
                  <div className="pt-4 border-t border-borderLight">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted mb-2">
                      Recent Remote URLs
                    </div>
                    <div className="divide-y divide-borderLight rounded-xl border border-borderMain overflow-hidden">
                      {remoteRecentDatasets.map((item) => {
                        const key = `recent-remote-${selectedMode}-${item.url}`;
                        const isOpening = launchingKey === key;
                        return (
                          <div
                            key={`${item.mode}-${item.url}`}
                            className="px-4 py-2.5 bg-panel hover:bg-app/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-textMain truncate">
                                  {item.title}
                                </span>
                                <span className="text-[11px] text-textMuted">
                                  {formatRelativeTime(item.lastOpenedAt)}
                                </span>
                              </div>
                              <div className="text-[11px] text-textMuted truncate">
                                {item.url}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isLaunching}
                                onClick={() =>
                                  openRemoteDataset(
                                    item.url,
                                    selectedMode,
                                    item.title,
                                    key,
                                    "remote",
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-app hover:bg-borderLight border border-borderMain text-xs font-semibold text-textMain transition-colors cursor-pointer"
                              >
                                {isOpening && (
                                  <Loader2 size={12} className="animate-spin" />
                                )}
                                {isFull ? "Open in Full" : "Open in Lite"}
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove ${item.title}`}
                                onClick={() =>
                                  handleRemoveRecent(item.url, item.mode)
                                }
                                className="p-1.5 rounded-lg text-textMuted hover:text-danger hover:bg-danger-light transition-colors cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: SAMPLE DATASET (Full Mode) */}
            {activeTab === "sample" && (
              <div className="flex flex-col gap-3">
                {SAMPLE_DATASETS.map((sample) => {
                  const key = `sample-${sample.id}`;
                  const isOpening = launchingKey === key;
                  return (
                    <div
                      key={sample.id}
                      className="p-4 rounded-xl border border-primary/25 bg-app flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-textMain">
                            {sample.name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-panel border border-borderMain text-[10px] font-semibold text-textMuted">
                            {sample.platform}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-primary text-[10px] font-extrabold uppercase tracking-wider text-textInverse">
                            FULL MODE
                          </span>
                        </div>
                        <p className="text-xs text-textMuted mt-1.5 leading-relaxed">
                          {sample.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isLaunching}
                        onClick={() =>
                          openRemoteDataset(
                            sample.url,
                            "full",
                            sample.name,
                            key,
                            "sample",
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-65 disabled:cursor-wait text-textInverse text-xs font-bold shrink-0 shadow-sm transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {isOpening ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Sparkles size={13} />
                        )}
                        {isOpening ? "Opening Sample…" : "Open in Full"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
