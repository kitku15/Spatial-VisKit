"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Globe,
  HardDrive,
  Loader2,
  Search,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import { SAMPLE_DATASETS } from "../../utils/recentDatasets";
import SlidingPillGroup from "./SlidingPillGroup";
import CloudLocalTunnelGuide from "./CloudLocalTunnelGuide";

function formatApproxCells(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "";
  if (n >= 1_000_000) return `${Math.floor(n / 1_000_000)}M+ cells`;
  if (n >= 1_000) return `${Math.floor(n / 1_000)}K+ cells`;
  return `${n.toLocaleString()} cells`;
}

export default function DatasetLoaderModal({
  isOpen,
  onClose,
  initialMode = "full",
  initialTab = null,
  localDatasets = [],
  localModeAvailable = null,
  isLoadingLocal = false,
  launchingKey = null,
  onOpenLocal,
  onOpenRemote,
}) {
  const [mode, setMode] = useState(initialMode);
  const [activeTab, setActiveTab] = useState("remote");
  const [searchQuery, setSearchQuery] = useState("");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [urlError, setUrlError] = useState("");
  const [connStatus, setConnStatus] = useState(null);
  const dialogRef = useRef(null);
  const testAbortRef = useRef(null);

  const isFull = mode === "full";
  const isLaunching = Boolean(launchingKey);
  const defaultTitle = isFull ? "Pipeline Analysis" : "My Spatial Dataset";

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setUrlError("");
    setConnStatus(null);
    setSearchQuery("");
    if (initialTab) {
      setActiveTab(initialTab);
    } else if (localModeAvailable === true && localDatasets.length > 0) {
      setActiveTab("local");
    } else {
      setActiveTab("remote");
    }
  }, [
    isOpen,
    initialMode,
    initialTab,
    localModeAvailable,
    localDatasets.length,
  ]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevFocused = document.activeElement;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (testAbortRef.current) {
        testAbortRef.current.abort();
        testAbortRef.current = null;
      }
      if (prevFocused && typeof prevFocused.focus === "function") {
        prevFocused.focus();
      }
    };
  }, [isOpen, onClose]);

  const filteredLocal = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return localDatasets;
    return localDatasets.filter(
      (ds) =>
        ds.name?.toLowerCase().includes(q) ||
        ds.path_label?.toLowerCase().includes(q) ||
        ds.zarr_filename?.toLowerCase().includes(q),
    );
  }, [localDatasets, searchQuery]);

  if (!isOpen) return null;

  const handleTestConnection = async () => {
    const trimmed = url.trim().replace(/\/$/, "");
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
          message: `Server responded ${res.status}. Ensure dataset_config.json exists at the root of this URL.`,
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
      if (!title.trim() && cfg?.zarr_filename) {
        setTitle(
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
            "Could not reach URL (possible CORS restriction). Ensure your R2/S3 bucket allows GET/HEAD from this origin.",
        });
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm svk-fade-in"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="svk-loader-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-panel text-textMain border border-borderMain shadow-2xl overflow-hidden flex flex-col svk-pop-in"
      >
        {/* Modal Header (matches global dark app header) */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 bg-header text-textInverse border-b border-white/10">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2
                id="svk-loader-modal-title"
                className="text-base font-bold text-white tracking-tight"
              >
                {isFull
                  ? "Open scSpatial-Kit Output"
                  : "Open Bring-Your-Own .zarr"}
              </h2>
              <SlidingPillGroup
                value={mode}
                className="inline-flex rounded-lg bg-white/10 p-0.5 border border-white/15"
                pillClassName={`rounded-md shadow-sm ${
                  isFull ? "bg-primary" : "bg-white"
                }`}
                role="group"
                aria-label="Viewer mode"
              >
                <button
                  type="button"
                  aria-pressed={isFull}
                  onClick={() => setMode("full")}
                  className={`relative z-10 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    isFull ? "text-white" : "text-zinc-300 hover:text-white"
                  }`}
                >
                  Full Mode
                </button>
                <button
                  type="button"
                  aria-pressed={!isFull}
                  onClick={() => setMode("lite")}
                  className={`relative z-10 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    !isFull ? "text-header" : "text-zinc-300 hover:text-white"
                  }`}
                >
                  Lite Mode
                </button>
              </SlidingPillGroup>
            </div>
            <p className="text-xs text-zinc-300 mt-1">
              {isFull
                ? "For datasets processed by scSpatial-Kit—unlocks all 17 tabs, clustering sweeps (n/r), QC, DE, GSEA, and CCC."
                : "Works with any AnnData .zarr (Scanpy, Seurat, Squidpy) without running scSpatial-Kit—opens the 7 core Explorer tabs."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dataset loader"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-zinc-300 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/60"
          >
            <X size={16} />
          </button>
        </div>

        {/* Source Tabs */}
        <div className="px-6 pt-4">
          <SlidingPillGroup
            value={activeTab}
            className="inline-flex rounded-xl bg-borderLight p-1 border border-borderMain"
            pillClassName="rounded-lg bg-panel shadow-sm ring-1 ring-black/[0.07]"
            role="tablist"
            aria-label="Dataset source"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "local"}
              onClick={() => setActiveTab("local")}
              className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeTab === "local"
                  ? "text-textMain"
                  : "text-textMuted hover:text-textMain"
              }`}
            >
              <HardDrive size={13} aria-hidden="true" />
              Local Folder
              {isLoadingLocal ? (
                <Loader2
                  size={11}
                  aria-hidden="true"
                  className="animate-spin text-textMuted"
                />
              ) : localModeAvailable ? (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-primary-light text-primary-dark text-[10px] font-bold tabular-nums">
                  {localDatasets.length}
                </span>
              ) : localModeAvailable === false ? (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-panel border border-borderMain text-textMuted text-[10px] font-semibold">
                  Tunnel
                </span>
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "remote"}
              onClick={() => setActiveTab("remote")}
              className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
              onClick={() => setActiveTab("sample")}
              className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeTab === "sample"
                  ? "text-textMain"
                  : "text-textMuted hover:text-textMain"
              }`}
            >
              <Sparkles size={13} aria-hidden="true" className="text-primary" />
              Sample Datasets
            </button>
          </SlidingPillGroup>
        </div>

        {/* Fixed-height Body (zero vertical layout jump across tabs) */}
        <div className="px-6 py-5 h-[360px] flex flex-col overflow-hidden">
          {activeTab === "local" && (
            <div className="flex flex-col h-full gap-3">
              {localDatasets.length > 0 ? (
                <>
                  <div className="relative">
                    <Search
                      size={14}
                      aria-hidden="true"
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter local datasets by name or Zarr file..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-borderMain bg-app text-xs text-textMain placeholder-textMuted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto flex flex-col gap-2 pr-1">
                    {filteredLocal.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-textMuted text-xs">
                        No local datasets match &ldquo;{searchQuery}&rdquo;.
                      </div>
                    ) : (
                      filteredLocal.map((ds) => {
                        const isOpening = launchingKey === `local-${ds.id}`;
                        return (
                          <div
                            key={ds.id}
                            className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl border border-borderMain bg-app hover:border-primary/50 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-textMain truncate">
                                  {ds.name}
                                </span>
                                {ds.platform && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                                      ds.platform === "CosMx"
                                        ? "bg-primary-light/70 border-primary/25 text-primary-dark"
                                        : "bg-info-light border-info/25 text-info-dark"
                                    }`}
                                  >
                                    {ds.platform}
                                  </span>
                                )}
                                {typeof ds.n_cells === "number" && (
                                  <span
                                    className="px-1.5 py-0.5 rounded-md bg-panel border border-borderMain text-[10px] font-medium text-textMain tabular-nums shrink-0"
                                    title={`${ds.n_cells.toLocaleString()} cells`}
                                  >
                                    {formatApproxCells(ds.n_cells)}
                                  </span>
                                )}
                                {typeof ds.n_genes === "number" && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-panel border border-borderMain text-[10px] font-medium text-textMain tabular-nums shrink-0">
                                    {ds.n_genes.toLocaleString()} genes
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-textMuted font-mono truncate mt-0.5">
                                {ds.path_label || ds.id} · {ds.zarr_filename}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isLaunching}
                              aria-busy={isOpening}
                              onClick={() => onOpenLocal(ds, mode)}
                              className="min-w-[96px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-dark disabled:opacity-60 disabled:cursor-wait text-textInverse text-xs font-bold shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              {isOpening && (
                                <Loader2
                                  size={12}
                                  aria-hidden="true"
                                  className="animate-spin"
                                />
                              )}
                              {isOpening ? "Opening..." : "Open"}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : isLoadingLocal ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 text-textMuted text-xs">
                  <Loader2 size={20} className="animate-spin text-primary" />
                  <span>Scanning local datasets directory...</span>
                </div>
              ) : localModeAvailable === false ? (
                <CloudLocalTunnelGuide
                  compact
                  onSwitchToRemote={() => setActiveTab("remote")}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center px-6 rounded-xl border border-dashed border-borderDark bg-app">
                  <FolderOpen
                    size={28}
                    aria-hidden="true"
                    className="text-textMuted mb-2.5"
                  />
                  <h3 className="text-sm font-bold text-textMain">
                    No Local Datasets Detected
                  </h3>
                  <p className="text-xs text-textMuted mt-1.5 max-w-md leading-relaxed">
                    Drop any scSpatial-Kit pipeline output folder (containing{" "}
                    <code className="px-1 py-0.5 rounded bg-panel border border-borderMain text-textMain">
                      dataset_config.json
                    </code>{" "}
                    and{" "}
                    <code className="px-1 py-0.5 rounded bg-panel border border-borderMain text-textMain">
                      *.zarr/
                    </code>
                    ) into{" "}
                    <code className="px-1 py-0.5 rounded bg-panel border border-borderMain text-textMain">
                      Spatial-VisKit/datasets/
                    </code>{" "}
                    or set{" "}
                    <code className="px-1 py-0.5 rounded bg-panel border border-borderMain text-textMain">
                      LOCAL_DATASETS_DIR
                    </code>{" "}
                    in <code className="text-textMain">.env</code>.
                  </p>
                  <div className="flex items-center gap-2.5 mt-4">
                    <button
                      type="button"
                      onClick={() => setActiveTab("remote")}
                      className="px-3.5 py-1.5 rounded-lg bg-panel hover:bg-borderLight border border-borderMain text-xs font-semibold text-textMain transition-colors cursor-pointer"
                    >
                      Use Remote URL
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("sample")}
                      className="px-3.5 py-1.5 rounded-lg bg-primary-light hover:bg-primary border border-primary/30 text-xs font-bold text-primary-dark hover:text-textInverse transition-colors cursor-pointer"
                    >
                      Try Sample Dataset
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "remote" && (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = url.trim().replace(/\/$/, "");
                if (!trimmed || !/^https?:\/\/.+/i.test(trimmed)) {
                  setUrlError(
                    "Enter a valid http:// or https:// dataset base URL.",
                  );
                  return;
                }
                setUrlError("");
                onOpenRemote(trimmed, mode, title.trim() || defaultTitle);
              }}
              className="flex flex-col h-full justify-between"
            >
              <div className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="svk-remote-url-input"
                    className="block text-xs font-semibold text-textMain mb-1.5"
                  >
                    Dataset Base URL{" "}
                    <span className="font-normal text-textMuted">
                      (Cloudflare R2, AWS S3, or static HTTPS folder)
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="svk-remote-url-input"
                      type="url"
                      autoFocus
                      value={url}
                      onChange={(e) => {
                        setUrl(e.target.value);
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
                      disabled={connStatus?.state === "testing" || isLaunching}
                      onClick={handleTestConnection}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-borderMain bg-app hover:bg-borderLight disabled:opacity-50 text-xs font-semibold text-textMain transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {connStatus?.state === "testing" ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Wifi size={13} />
                      )}
                      Test
                    </button>
                  </div>
                  {urlError && (
                    <p role="alert" className="text-xs text-danger-dark mt-1.5">
                      {urlError}
                    </p>
                  )}
                  {connStatus && (
                    <div
                      role="status"
                      className={`flex items-start gap-2 mt-2 px-3 py-2 rounded-lg text-xs border ${
                        connStatus.state === "ok"
                          ? "bg-success-light border-success/30 text-success-dark"
                          : connStatus.state === "error"
                            ? "bg-danger-light border-danger/30 text-danger-dark"
                            : "bg-app border-borderMain text-textMuted"
                      }`}
                    >
                      {connStatus.state === "ok" ? (
                        <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
                      ) : connStatus.state === "error" ? (
                        <AlertCircle size={14} className="shrink-0 mt-0.5" />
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

                <div>
                  <label
                    htmlFor="svk-remote-title-input"
                    className="block text-xs font-semibold text-textMain mb-1.5"
                  >
                    Display Title
                  </label>
                  <input
                    id="svk-remote-title-input"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={defaultTitle}
                    className="w-full px-3.5 py-2 rounded-xl border border-borderMain bg-app text-textMain text-xs focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 placeholder-textMuted"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-borderLight">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-textMuted hover:text-textMain hover:bg-app transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLaunching}
                  aria-busy={launchingKey === `remote-${mode}`}
                  className="min-w-[144px] inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-65 disabled:cursor-wait text-textInverse font-bold text-xs shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {launchingKey === `remote-${mode}` && (
                    <Loader2 size={13} className="animate-spin" />
                  )}
                  {launchingKey === `remote-${mode}`
                    ? "Opening..."
                    : isFull
                      ? "Launch Full Mode"
                      : "Launch Lite Mode"}
                </button>
              </div>
            </form>
          )}

          {activeTab === "sample" && (
            <div className="flex flex-col gap-3 h-full overflow-y-auto">
              {SAMPLE_DATASETS.map((sample) => {
                const isOpening = launchingKey === sample.id;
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
                          {sample.mode}
                        </span>
                      </div>
                      <p className="text-xs text-textMuted mt-1.5 leading-relaxed">
                        {sample.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isLaunching}
                      aria-busy={isOpening}
                      onClick={() =>
                        onOpenRemote(
                          sample.url,
                          sample.mode,
                          sample.name,
                          sample.id,
                          "sample",
                        )
                      }
                      className="min-w-[126px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-65 disabled:cursor-wait text-textInverse text-xs font-bold shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {isOpening ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Sparkles size={13} />
                      )}
                      {isOpening ? "Opening..." : "Open Sample"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
