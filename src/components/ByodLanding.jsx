"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Globe, HardDrive, Sparkles, X } from "lucide-react";
import { API_BASE_URL } from "../config/config";
import LightBeamScene from "./landing/LightBeamScene";

const SAMPLE_URL =
  "https://pub-e25e16386a87449cbfc5fb4e20e977f0.r2.dev/data_pCosMx_new";

function DatasetLoaderModal({
  mode,
  localDatasets,
  onClose,
  onOpenLocal,
  onOpenRemote,
}) {
  const isFull = mode === "full";
  const hasLocal = localDatasets.length > 0;
  const [sourceTab, setSourceTab] = useState(hasLocal ? "local" : "remote");
  const [url, setUrl] = useState("");
  const defaultTitle = isFull ? "Pipeline Analysis" : "My Spatial Dataset";
  const [title, setTitle] = useState(defaultTitle);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const activeTab = sourceTab === "local" && !hasLocal ? "remote" : sourceTab;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/25 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="loader-modal-title"
        className="bg-white/95 backdrop-blur-xl text-textMain border border-black/[0.08] rounded-2xl shadow-[0_24px_60px_rgba(15,23,42,0.16)] w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-borderLight flex items-start justify-between gap-3">
          <div>
            <h2
              id="loader-modal-title"
              className="text-base font-bold text-textMain"
            >
              {isFull ? "Explore Pipeline Outputs" : "Explore My Own Dataset"}
            </h2>
            <p className="text-xs text-textMuted mt-0.5">
              {isFull
                ? "Open a complete scSpatial-Kit output bundle exported for Spatial-VisKit."
                : "Open a standalone AnnData Zarr dataset in Lite Mode."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded text-textMuted hover:text-danger hover:bg-danger-light transition-colors cursor-pointer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex flex-col gap-4">
          {/* Source Switcher */}
          <div
            className="inline-flex self-start rounded-lg bg-app p-0.5 border border-borderMain"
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

          {activeTab === "remote" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onOpenRemote(url.trim(), mode, title.trim() || defaultTitle);
              }}
              className="flex flex-col gap-3.5"
            >
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-textMain">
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
                <span className="text-xs font-semibold text-textMain">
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
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 px-4 rounded-md bg-primary text-textInverse text-xs font-bold hover:bg-primary-dark transition-colors shadow-sm cursor-pointer"
              >
                {isFull ? "Open in Full Mode" : "Open in Lite Mode"}
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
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

          {isFull && (
            <div className="pt-3.5 border-t border-borderLight flex items-center justify-between gap-3">
              <span className="text-xs text-textMuted">
                Explore a pre-hosted CosMx dataset
              </span>
              <button
                type="button"
                onClick={() =>
                  onOpenRemote(SAMPLE_URL, "full", "Sample Dataset (CosMx)")
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-accent bg-accent-light/60 text-accent-dark hover:bg-accent hover:text-textInverse text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                <Sparkles size={13} aria-hidden="true" />
                Explore Sample Dataset
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Editorial light-and-shadow BYOD Landing Page
const CALLOUT_TRANSITION =
  "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease";

export default function ByodLanding() {
  const [localDatasets, setLocalDatasets] = useState([]);
  const [modalMode, setModalMode] = useState(null); // "lite" | "full" | null
  const [hoveredStage, setHoveredStage] = useState(null); // "configure" | "lite" | "full" | null
  const [pinnedStage, setPinnedStage] = useState(null); // "configure" | "lite" | "full" | null
  const closeTimerRef = useRef(null);

  const activeStage = pinnedStage || hoveredStage;

  const cancelCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const enterStage = useCallback(
    (stage) => {
      cancelCloseTimer();
      setHoveredStage(stage);
    },
    [cancelCloseTimer],
  );

  const leaveStage = useCallback(() => {
    cancelCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setHoveredStage(null);
      closeTimerRef.current = null;
    }, 160);
  }, [cancelCloseTimer]);

  const pinStage = useCallback(
    (stage) => {
      cancelCloseTimer();
      setPinnedStage((prev) => {
        if (prev === stage) {
          setHoveredStage(null);
          return null;
        }
        return stage;
      });
    },
    [cancelCloseTimer],
  );

  const dismissCallout = useCallback(() => {
    cancelCloseTimer();
    setPinnedStage(null);
    setHoveredStage(null);
  }, [cancelCloseTimer]);

  useEffect(() => () => cancelCloseTimer(), [cancelCloseTimer]);

  // Dismiss active callout on Escape
  useEffect(() => {
    if (!activeStage || modalMode) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") dismissCallout();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeStage, modalMode, dismissCallout]);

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
    <div
      onClick={() => activeStage && dismissCallout()}
      className="min-h-screen bg-app text-textMain flex flex-col px-5 sm:px-8 py-4 lg:py-5 overflow-x-hidden"
    >
      {/* Top-Left Editorial Header with Relocated Sample Dataset Pill */}
      <header className="w-full max-w-[1360px] mx-auto z-20 relative">
        <img
          src="/logo_hor.svg"
          alt="Spatial-VisKit"
          className="h-9 sm:h-10 w-auto mb-1.5"
        />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-textMain tracking-tight">
          How would you like to get started?
        </h1>
        <p className="text-sm text-textMuted mt-1">
          Configure a pipeline run or open a dataset to explore.
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openRemoteDataset(SAMPLE_URL, "full", "Sample Dataset (CosMx)");
          }}
          className="inline-flex items-center gap-1.5 mt-2.5 px-3 py-1 rounded-full border border-borderMain bg-panel/80 hover:border-primary hover:text-primary text-xs font-semibold text-textMuted transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <Sparkles size={12} aria-hidden="true" className="text-primary" />
          Try Sample Dataset
          <ArrowRight size={12} aria-hidden="true" />
        </button>
      </header>

      {/* ================================================================
          DESKTOP (lg+): CLEAN INTERACTIVE LIGHT-AND-SHADOW CANVAS
          ================================================================ */}
      <main className="hidden lg:flex flex-1 items-center justify-center w-full max-w-[1360px] mx-auto -mt-2">
        <div className="relative w-full aspect-[1200/500] max-h-[calc(100vh-170px)] min-h-[410px]">
          {/* Interactive SVG Scene (all 3 stages hoverable & clickable) */}
          <div className="absolute inset-0 z-0">
            <LightBeamScene
              activeStage={activeStage}
              onEnterStage={enterStage}
              onLeaveStage={leaveStage}
              onPinStage={pinStage}
            />
          </div>

          {/* Stage 1 Frosted Callout — Anchored directly above Flashlight */}
          <div
            onMouseEnter={() => enterStage("configure")}
            onMouseLeave={leaveStage}
            onClick={(e) => e.stopPropagation()}
            aria-hidden={activeStage !== "configure"}
            className={`absolute left-[3.5%] bottom-[38%] pb-4 z-20 ${
              activeStage === "configure"
                ? "pointer-events-auto"
                : "pointer-events-none"
            }`}
            style={{
              transformOrigin: "28% 100%",
              opacity: activeStage === "configure" ? 1 : 0,
              transform:
                activeStage === "configure"
                  ? "translateY(0) scale(1)"
                  : "translateY(8px) scale(0.95)",
              transition: CALLOUT_TRANSITION,
            }}
          >
            <section
              role="dialog"
              aria-label="Configure scSpatial-Kit"
              className="relative w-[290px] bg-white/90 backdrop-blur-xl border border-black/[0.06] rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.12)] p-4 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/scspatialkit_icon.png"
                    alt="scSpatial-Kit"
                    className="h-9 w-9 rounded-full bg-white p-0.5 ring-2 ring-white border border-black/[0.06] shadow-sm object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-textMain leading-snug">
                      Configure scSpatial-Kit
                    </h2>
                    <p className="text-[11px] text-textMuted mt-0.5 leading-snug">
                      Build a ready-to-run{" "}
                      <span className="font-mono text-[10px]">.toml</span>{" "}
                      config visually.
                    </p>
                  </div>
                </div>
                {pinnedStage === "configure" && (
                  <button
                    type="button"
                    onClick={dismissCallout}
                    aria-label="Close"
                    className="p-1 rounded-md text-textMuted hover:text-textMain hover:bg-black/[0.04] transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <Link
                href="/configure"
                className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-primary text-textInverse font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                Open Pipeline Configurator
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
              {/* Subtle directional caret pointing down toward the flashlight */}
              <span
                aria-hidden="true"
                className="absolute left-16 -bottom-1.5 w-3 h-3 rotate-45 bg-white/90 border-r border-b border-black/[0.06]"
              />
            </section>
          </div>

          {/* Stage 2 Frosted Callout — Anchored cleanly below Small Black Cat */}
          <div
            onMouseEnter={() => enterStage("lite")}
            onMouseLeave={leaveStage}
            onClick={(e) => e.stopPropagation()}
            aria-hidden={activeStage !== "lite"}
            className={`absolute left-[45.5%] -translate-x-1/2 top-[79%] pt-3 z-20 ${
              activeStage === "lite"
                ? "pointer-events-auto"
                : "pointer-events-none"
            }`}
            style={{
              transformOrigin: "50% 0%",
              opacity: activeStage === "lite" ? 1 : 0,
              transform:
                activeStage === "lite"
                  ? "translateX(-50%) translateY(0) scale(1)"
                  : "translateX(-50%) translateY(-6px) scale(0.95)",
              transition: CALLOUT_TRANSITION,
            }}
          >
            <section
              role="dialog"
              aria-label="Explore My Own Dataset (Lite Mode)"
              className="relative w-[295px] bg-white/90 backdrop-blur-xl border border-black/[0.06] rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.12)] p-4 flex flex-col gap-2.5"
            >
              {/* Subtle directional caret pointing up toward the small black cat */}
              <span
                aria-hidden="true"
                className="absolute left-1/2 -translate-x-1/2 -top-1.5 w-3 h-3 rotate-45 bg-white/90 border-l border-t border-black/[0.06]"
              />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-textMuted">
                    Lite Mode
                  </span>
                  <h2 className="text-sm font-bold text-textMain leading-snug">
                    Explore My Own Dataset
                  </h2>
                  <p className="text-[11px] text-textMuted mt-0.5 leading-snug">
                    Open a standalone AnnData Zarr dataset.
                  </p>
                </div>
                {pinnedStage === "lite" && (
                  <button
                    type="button"
                    onClick={dismissCallout}
                    aria-label="Close"
                    className="p-1 rounded-md text-textMuted hover:text-textMain hover:bg-black/[0.04] transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissCallout();
                  setModalMode("lite");
                }}
                className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-primary text-textInverse hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                Load Raw Dataset
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </section>
          </div>

          {/* Stage 3 Frosted Callout — Anchored cleanly beside Large Shadow Cat */}
          <div
            onMouseEnter={() => enterStage("full")}
            onMouseLeave={leaveStage}
            onClick={(e) => e.stopPropagation()}
            aria-hidden={activeStage !== "full"}
            className={`absolute right-[1%] top-[2%] pb-4 pl-4 z-20 ${
              activeStage === "full"
                ? "pointer-events-auto"
                : "pointer-events-none"
            }`}
            style={{
              transformOrigin: "15% 100%",
              opacity: activeStage === "full" ? 1 : 0,
              transform:
                activeStage === "full"
                  ? "translateY(0) scale(1)"
                  : "translateY(8px) scale(0.95)",
              transition: CALLOUT_TRANSITION,
            }}
          >
            <section
              role="dialog"
              aria-label="Explore Pipeline Outputs (Full Mode)"
              className="relative w-[290px] bg-white/90 backdrop-blur-xl border border-black/[0.06] rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.12)] p-4 flex flex-col gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-accent-dark">
                    Full Mode
                  </span>
                  <h2 className="text-sm font-bold text-textMain leading-snug">
                    Explore Pipeline Outputs
                  </h2>
                  <p className="text-[11px] text-textMuted mt-0.5 leading-snug">
                    Open a complete scSpatial-Kit output bundle.
                  </p>
                </div>
                {pinnedStage === "full" && (
                  <button
                    type="button"
                    onClick={dismissCallout}
                    aria-label="Close"
                    className="p-1 rounded-md text-textMuted hover:text-textMain hover:bg-black/[0.04] transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissCallout();
                  setModalMode("full");
                }}
                className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-primary text-textInverse hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                Load Pipeline Outputs
                <ArrowRight size={13} aria-hidden="true" />
              </button>
              {/* Subtle directional caret pointing down-left toward the shadow cat & label */}
              <span
                aria-hidden="true"
                className="absolute left-10 -bottom-1.5 w-3 h-3 rotate-45 bg-white/90 border-r border-b border-black/[0.06]"
              />
            </section>
          </div>
        </div>
      </main>

      {/* ================================================================
          MOBILE / TABLET (< lg): CLEAN VERTICAL STACK
          ================================================================ */}
      <main className="lg:hidden flex-1 flex flex-col gap-4 mt-6 w-full max-w-xl mx-auto">
        <section className="bg-panel border border-borderMain rounded-xl shadow-sm p-5 flex flex-col gap-3.5">
          <div className="flex items-center gap-3">
            <img
              src="/scspatialkit_icon.png"
              alt="scSpatial-Kit"
              className="h-11 w-11 rounded-full bg-white p-0.5 ring-2 ring-white border border-borderLight shadow-sm object-contain shrink-0"
            />
            <div>
              <h2 className="text-base font-bold text-textMain">
                Configure scSpatial-Kit
              </h2>
              <p className="text-xs text-textMuted mt-0.5">
                Build a ready-to-run{" "}
                <span className="font-mono text-[11px]">.toml</span> config for
                CosMx or Xenium without hand-editing files.
              </p>
            </div>
          </div>
          <Link
            href="/configure"
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg bg-primary text-textInverse font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm"
          >
            Open Pipeline Configurator
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </section>

        <section className="bg-panel border border-borderMain rounded-xl shadow-sm p-5 flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-textMuted">
              Lite Mode
            </span>
            <h2 className="text-base font-bold text-textMain">
              Explore My Own Dataset
            </h2>
            <p className="text-xs text-textMuted mt-0.5">
              Open a standalone AnnData Zarr dataset.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalMode("lite")}
            className="shrink-0 px-3.5 py-2 rounded-lg bg-primary text-textInverse hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            Load Dataset
          </button>
        </section>

        <section className="bg-panel border border-borderMain rounded-xl shadow-sm p-5 flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-accent-dark">
              Full Mode
            </span>
            <h2 className="text-base font-bold text-textMain">
              Explore Pipeline Outputs
            </h2>
            <p className="text-xs text-textMuted mt-0.5">
              Open a full scSpatial-Kit output bundle exported for
              Spatial-VisKit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalMode("full")}
            className="shrink-0 px-3.5 py-2 rounded-lg bg-primary text-textInverse hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            Load Outputs
          </button>
        </section>
      </main>

      {/* Clean Centered Dataset Loader Modal */}
      {modalMode && (
        <DatasetLoaderModal
          mode={modalMode}
          localDatasets={localDatasets}
          onClose={() => setModalMode(null)}
          onOpenLocal={openLocalDataset}
          onOpenRemote={openRemoteDataset}
        />
      )}
    </div>
  );
}
