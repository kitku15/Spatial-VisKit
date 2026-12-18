"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Globe, HardDrive, Sparkles, X } from "lucide-react";
import { API_BASE_URL } from "../config/config";
import LightBeamScene from "./landing/LightBeamScene";

const SAMPLE_URL =
  "https://pub-e25e16386a87449cbfc5fb4e20e977f0.r2.dev/data_pCosMx_new";

const CALLOUT_TRANSITION =
  "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease";

// Native dark-mode Spatial-VisKit brand lockup (no white rectangular box)
function DarkSpatialVisKitBrand() {
  return (
    <div className="inline-flex items-center gap-2.5 mb-3 select-none">
      <svg
        width="36"
        height="34"
        viewBox="0 0 116 108"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Subtle spatial slide frame echoing logo_hor.svg */}
        <rect
          x="52"
          y="10"
          width="56"
          height="84"
          rx="10"
          fill="rgba(236, 72, 153, 0.12)"
          stroke="rgba(255, 255, 255, 0.35)"
          strokeWidth="3.5"
        />
        {/* Spatial tissue dots inside slide frame */}
        <circle cx="72" cy="34" r="4.5" fill="#f472b6" />
        <circle cx="88" cy="40" r="3.5" fill="#fbbf24" />
        <circle cx="76" cy="54" r="5" fill="#ec4899" />
        <circle cx="91" cy="60" r="4" fill="#e2e8f0" />
        <circle cx="74" cy="74" r="3.8" fill="#fbbf24" />
        <circle cx="88" cy="76" r="3.2" fill="#f9a8d4" />
        {/* Crisp white sitting cat silhouette beside the slide */}
        <path
          d="M 16 94 C 10 93, 6 88, 6 80 C 6 72, 11 66, 15 66 C 17 66, 18 69, 16 71 C 13 73, 12 77, 13 82 C 14 86, 17 89, 21 89 C 20 78, 23 64, 30 53 C 35 45, 38 38, 39 31 C 37 26, 37 21, 39 17 L 41 10 C 41.5 8, 44 8, 45 10 L 49 16 C 50.5 16, 52 16, 53.5 16 L 56.5 11 C 58 9, 60 9, 60 12 L 60 19 C 63 21, 64.5 24, 65 26 C 68 27.5, 69 29, 68.5 31 C 68 32.5, 65 33, 63 34 C 62 36, 60 37.5, 57 38 C 59 44, 60 53, 59.5 64 C 59.5 74, 59 83, 60 90 C 62 90.5, 64 92, 64 94 L 50 94 C 48.5 94, 48 92.5, 48 91 L 48 84 C 44 87, 40 89, 36 90.5 L 41 91 C 43 91, 44 92.5, 44 94 Z"
          fill="#f4f4f5"
        />
      </svg>
      <span className="text-xl sm:text-2xl font-bold tracking-tight text-white">
        Spatial-VisKit
      </span>
    </div>
  );
}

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
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="loader-modal-title"
        className="bg-zinc-900/92 backdrop-blur-xl text-white border border-white/15 rounded-2xl shadow-[0_28px_70px_rgba(0,0,0,0.65)] w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-start justify-between gap-3">
          <div>
            <h2
              id="loader-modal-title"
              className="text-base font-bold text-white"
            >
              {isFull ? "Explore Pipeline Outputs" : "Explore My Own Dataset"}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {isFull
                ? "Open a complete scSpatial-Kit output bundle exported for Spatial-VisKit."
                : "Open a standalone AnnData Zarr dataset in Lite Mode."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex flex-col gap-4">
          {/* Source Switcher */}
          <div
            className="inline-flex self-start rounded-lg bg-zinc-950/70 p-0.5 border border-white/10"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "remote"}
              onClick={() => setSourceTab("remote")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50 ${
                activeTab === "remote"
                  ? "bg-white/15 text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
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
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50 ${
                !hasLocal
                  ? "text-zinc-600 cursor-not-allowed"
                  : activeTab === "local"
                    ? "bg-white/15 text-white shadow-sm cursor-pointer"
                    : "text-zinc-400 hover:text-zinc-200 cursor-pointer"
              }`}
            >
              <HardDrive size={13} aria-hidden="true" />
              Local Device
              {hasLocal && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-pink-500/25 text-pink-300 text-[10px] font-bold tabular-nums">
                  {localDatasets.length}
                </span>
              )}
            </button>
          </div>

          {activeTab === "remote" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = url.trim();
                if (!trimmed) return;
                onOpenRemote(trimmed, mode, title.trim() || defaultTitle);
              }}
              className="flex flex-col gap-3"
            >
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Dataset Base URL{" "}
                  <span className="font-normal text-zinc-500">
                    (Cloudflare R2, S3, or static HTTP folder)
                  </span>
                </label>
                <input
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://pub-xxx.r2.dev/my_dataset_bundle"
                  className="w-full px-3 py-2 rounded-lg border border-white/15 bg-zinc-950/75 text-white text-xs focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/20 placeholder-zinc-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Display Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={defaultTitle}
                  className="w-full px-3 py-2 rounded-lg border border-white/15 bg-zinc-950/75 text-white text-xs focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/20 placeholder-zinc-500"
                />
              </div>

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-primary text-white font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm cursor-pointer mt-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
              >
                {isFull ? "Launch Full Mode" : "Launch Lite Mode"}
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
                {localDatasets.map((ds) => (
                  <button
                    key={ds.id}
                    type="button"
                    onClick={() => onOpenLocal(ds, mode)}
                    className="group flex items-center justify-between gap-2 text-left px-3 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] hover:border-pink-400/60 hover:bg-white/[0.08] transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {ds.name}
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate font-mono">
                        {ds.id}
                      </div>
                    </div>
                    <ArrowRight
                      size={13}
                      className="text-pink-400 shrink-0 group-hover:translate-x-0.5 transition-transform"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {isFull && (
            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
              <span className="text-[11px] text-zinc-400">
                Explore a pre-hosted CosMx dataset
              </span>
              <button
                type="button"
                onClick={() =>
                  onOpenRemote(SAMPLE_URL, "full", "Sample Dataset (CosMx)")
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-pink-400/40 bg-pink-500/15 hover:bg-pink-500/25 text-pink-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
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

// Dark-Room Editorial Light-and-Shadow BYOD Landing Page (Dark Mode Strictly Scoped Here)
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
      className="min-h-screen bg-[#141519] text-white relative overflow-x-hidden flex flex-col"
    >
      {/* ================================================================
          DESKTOP (lg+): FULL-VIEWPORT DARK-ROOM SPOTLIGHT SCENE
          ================================================================ */}
      <div className="hidden lg:block fixed inset-0 z-0">
        <LightBeamScene
          activeStage={activeStage}
          onEnterStage={enterStage}
          onLeaveStage={leaveStage}
          onPinStage={pinStage}
        />
      </div>

      {/* Top-Left Native Dark-Mode Header */}
      <header className="w-full max-w-[1440px] mx-auto px-6 sm:px-9 pt-6 sm:pt-7 z-20 relative pointer-events-none">
        <div className="inline-flex flex-col items-start pointer-events-auto">
          <DarkSpatialVisKitBrand />
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            How would you like to get started?
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Configure a pipeline run or open a dataset to explore.
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openRemoteDataset(SAMPLE_URL, "full", "Sample Dataset (CosMx)");
            }}
            className="inline-flex items-center gap-1.5 mt-3 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 hover:border-pink-400/50 text-xs font-semibold text-zinc-200 hover:text-white backdrop-blur-md transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
          >
            <Sparkles size={12} aria-hidden="true" className="text-pink-400" />
            Try Sample Dataset
            <ArrowRight size={12} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* ================================================================
          DESKTOP (lg+): ANCHORED DARK FROSTED-GLASS CALLOUT POPOVERS
          ================================================================ */}
      <div className="hidden lg:block fixed inset-0 z-30 pointer-events-none">
        {/* Stage 1 Callout — Emerging above the White Flashlight (Bottom-Left) */}
        <div
          onMouseEnter={() => enterStage("configure")}
          onMouseLeave={leaveStage}
          onClick={(e) => e.stopPropagation()}
          aria-hidden={activeStage !== "configure"}
          className={`absolute left-[4.5%] bottom-[21%] pb-5 ${
            activeStage === "configure"
              ? "pointer-events-auto"
              : "pointer-events-none"
          }`}
          style={{
            transformOrigin: "26% 100%",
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
            className="relative w-[295px] bg-zinc-900/85 backdrop-blur-xl border border-white/15 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.55)] p-4 flex flex-col gap-3 text-white"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/scspatialkit_icon.png"
                  alt="scSpatial-Kit"
                  className="h-9 w-9 rounded-full bg-white p-0.5 ring-2 ring-white/90 shadow-sm object-contain shrink-0"
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-white leading-snug">
                    Configure scSpatial-Kit
                  </h2>
                  <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                    Build a ready-to-run{" "}
                    <span className="font-mono text-[10px] text-pink-300">
                      .toml
                    </span>{" "}
                    config visually.
                  </p>
                </div>
              </div>
              {pinnedStage === "configure" && (
                <button
                  type="button"
                  onClick={dismissCallout}
                  aria-label="Close"
                  className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <Link
              href="/configure"
              className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-primary text-white font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
            >
              Open Pipeline Configurator
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
            {/* Subtle directional caret pointing down toward the flashlight */}
            <span
              aria-hidden="true"
              className="absolute left-16 -bottom-1.5 w-3 h-3 rotate-45 bg-zinc-900/90 border-r border-b border-white/15"
            />
          </section>
        </div>

        {/* Stage 2 Callout — Emerging cleanly above the Small Black Cat */}
        <div
          onMouseEnter={() => enterStage("lite")}
          onMouseLeave={leaveStage}
          onClick={(e) => e.stopPropagation()}
          aria-hidden={activeStage !== "lite"}
          className={`absolute left-[31%] bottom-[41%] pb-5 ${
            activeStage === "lite"
              ? "pointer-events-auto"
              : "pointer-events-none"
          }`}
          style={{
            transformOrigin: "50% 100%",
            opacity: activeStage === "lite" ? 1 : 0,
            transform:
              activeStage === "lite"
                ? "translateX(-50%) translateY(0) scale(1)"
                : "translateX(-50%) translateY(8px) scale(0.95)",
            transition: CALLOUT_TRANSITION,
          }}
        >
          <section
            role="dialog"
            aria-label="Explore My Own Dataset (Lite Mode)"
            className="relative w-[295px] bg-zinc-900/85 backdrop-blur-xl border border-white/15 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.55)] p-4 flex flex-col gap-2.5 text-white"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-pink-300">
                  Lite Mode
                </span>
                <h2 className="text-sm font-bold text-white leading-snug">
                  Explore My Own Dataset
                </h2>
                <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                  Open a standalone AnnData Zarr dataset.
                </p>
              </div>
              {pinnedStage === "lite" && (
                <button
                  type="button"
                  onClick={dismissCallout}
                  aria-label="Close"
                  className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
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
              className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
            >
              Load Raw Dataset
              <ArrowRight size={13} aria-hidden="true" />
            </button>
            {/* Subtle directional caret pointing down toward the small black cat */}
            <span
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-3 h-3 rotate-45 bg-zinc-900/90 border-r border-b border-white/15"
            />
          </section>
        </div>

        {/* Stage 3 Callout — Emerging beside the Large Wall Shadow Cat (Upper-Right) */}
        <div
          onMouseEnter={() => enterStage("full")}
          onMouseLeave={leaveStage}
          onClick={(e) => e.stopPropagation()}
          aria-hidden={activeStage !== "full"}
          className={`absolute left-[46%] top-[36%] pr-5 ${
            activeStage === "full"
              ? "pointer-events-auto"
              : "pointer-events-none"
          }`}
          style={{
            transformOrigin: "100% 45%",
            opacity: activeStage === "full" ? 1 : 0,
            transform:
              activeStage === "full"
                ? "translateX(-100%) translateY(0) scale(1)"
                : "translateX(-96%) translateY(4px) scale(0.95)",
            transition: CALLOUT_TRANSITION,
          }}
        >
          <section
            role="dialog"
            aria-label="Explore Pipeline Outputs (Full Mode)"
            className="relative w-[295px] bg-zinc-900/85 backdrop-blur-xl border border-white/15 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.55)] p-4 flex flex-col gap-2.5 text-white"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-pink-300">
                  Full Mode
                </span>
                <h2 className="text-sm font-bold text-white leading-snug">
                  Explore Pipeline Outputs
                </h2>
                <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                  Open a complete scSpatial-Kit output bundle.
                </p>
              </div>
              {pinnedStage === "full" && (
                <button
                  type="button"
                  onClick={dismissCallout}
                  aria-label="Close"
                  className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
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
              className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
            >
              Load Pipeline Outputs
              <ArrowRight size={13} aria-hidden="true" />
            </button>
            {/* Subtle directional caret pointing right toward the wall spotlight & shadow cat */}
            <span
              aria-hidden="true"
              className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-zinc-900/90 border-r border-t border-white/15"
            />
          </section>
        </div>
      </div>

      {/* ================================================================
          MOBILE / TABLET (< lg): SLEEK DARK-MODE VERTICAL STACK
          ================================================================ */}
      <main className="lg:hidden relative z-10 flex-1 flex flex-col gap-4 mt-6 px-6 pb-8 w-full max-w-xl mx-auto">
        {/* Subtle ambient pink spotlight glow behind mobile cards */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -top-24 -right-24 w-72 h-72 rounded-full bg-pink-600/20 blur-3xl -z-10"
        />

        <section className="bg-zinc-900/80 backdrop-blur-md border border-white/10 rounded-2xl shadow-lg p-5 flex flex-col gap-3.5">
          <div className="flex items-center gap-3">
            <img
              src="/scspatialkit_icon.png"
              alt="scSpatial-Kit"
              className="h-11 w-11 rounded-full bg-white p-0.5 ring-2 ring-white/90 shadow-sm object-contain shrink-0"
            />
            <div>
              <h2 className="text-base font-bold text-white">
                Configure scSpatial-Kit
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Build a ready-to-run{" "}
                <span className="font-mono text-[11px] text-pink-300">
                  .toml
                </span>{" "}
                config visually.
              </p>
            </div>
          </div>
          <Link
            href="/configure"
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-primary text-white font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm"
          >
            Open Pipeline Configurator
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </section>

        <section className="bg-zinc-900/80 backdrop-blur-md border border-white/10 rounded-2xl shadow-lg p-5 flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-pink-300">
              Lite Mode
            </span>
            <h2 className="text-base font-bold text-white">
              Explore My Own Dataset
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Open a standalone AnnData Zarr dataset.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalMode("lite")}
            className="shrink-0 px-3.5 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            Load Raw Dataset
          </button>
        </section>

        <section className="bg-zinc-900/80 backdrop-blur-md border border-white/10 rounded-2xl shadow-lg p-5 flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-pink-300">
              Full Mode
            </span>
            <h2 className="text-base font-bold text-white">
              Explore Pipeline Outputs
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Open a complete scSpatial-Kit output bundle.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalMode("full")}
            className="shrink-0 px-3.5 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            Load Outputs
          </button>
        </section>
      </main>

      {/* Clean Centered Dark Frosted-Glass Dataset Loader Modal */}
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
