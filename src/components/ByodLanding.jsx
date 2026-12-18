"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Globe, HardDrive, Sparkles, X } from "lucide-react";
import { API_BASE_URL } from "../config/config";
import LightBeamScene from "./landing/LightBeamScene";
import { LOGO_CAT_PATH } from "./landing/catSilhouettePath";

const SAMPLE_URL =
  "https://pub-e25e16386a87449cbfc5fb4e20e977f0.r2.dev/data_pCosMx_new";

const MORPH_TRANSITION = "all 280ms cubic-bezier(0.22, 1, 0.36, 1)";

// Native dark-mode Spatial-VisKit brand lockup using the exact 1:1 logo.svg cat silhouette
function DarkSpatialVisKitBrand() {
  return (
    <div className="inline-flex items-center gap-2.5 mb-3 select-none">
      <svg
        width="40"
        height="36"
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
          fill="rgba(236, 72, 153, 0.12)"
          stroke="rgba(255, 255, 255, 0.35)"
          strokeWidth="4.5"
        />
        <circle cx="98" cy="36" r="6" fill="#f472b6" />
        <circle cx="122" cy="44" r="5" fill="#fbbf24" />
        <circle cx="104" cy="64" r="6.5" fill="#ec4899" />
        <circle cx="126" cy="72" r="5.5" fill="#e2e8f0" />
        <circle cx="100" cy="92" r="5" fill="#fbbf24" />
        <circle cx="120" cy="96" r="4.5" fill="#f9a8d4" />
        <g transform="translate(2, 4) scale(0.95)">
          <path d={LOGO_CAT_PATH} fill="#f4f4f5" />
        </g>
      </svg>
      <span className="text-xl sm:text-2xl font-bold tracking-tight text-white">
        Spatial-VisKit
      </span>
    </div>
  );
}

// In-place expandable dataset loader styled for solid opaque #18191f dark cards (zero scrollbars)
function InlineDatasetLoader({
  mode,
  localDatasets,
  onOpenLocal,
  onOpenRemote,
}) {
  const isFull = mode === "full";
  const hasLocal = localDatasets.length > 0;
  const [sourceTab, setSourceTab] = useState(hasLocal ? "local" : "remote");
  const [url, setUrl] = useState("");
  const defaultTitle = isFull ? "Pipeline Analysis" : "My Spatial Dataset";
  const [title, setTitle] = useState(defaultTitle);

  const activeTab = sourceTab === "local" && !hasLocal ? "remote" : sourceTab;

  return (
    <div className="flex flex-col gap-3 pt-3 mt-1 border-t border-white/10 overflow-x-hidden">
      {/* Source Switcher */}
      <div
        className="inline-flex self-start rounded-lg bg-[#101116] p-0.5 border border-white/10"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "remote"}
          onClick={() => setSourceTab("remote")}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50 ${
            activeTab === "remote"
              ? "bg-white/15 text-white shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Globe size={12} aria-hidden="true" />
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
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50 ${
            !hasLocal
              ? "text-zinc-600 cursor-not-allowed"
              : activeTab === "local"
                ? "bg-white/15 text-white shadow-sm cursor-pointer"
                : "text-zinc-400 hover:text-zinc-200 cursor-pointer"
          }`}
        >
          <HardDrive size={12} aria-hidden="true" />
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
          className="flex flex-col gap-2.5"
        >
          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Dataset Base URL{" "}
              <span className="font-normal text-zinc-500">
                (R2, S3, or HTTP folder)
              </span>
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://pub-xxx.r2.dev/my_dataset_bundle"
              className="w-full px-3 py-1.5 rounded-lg border border-white/15 bg-[#101116] text-white text-xs focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/20 placeholder-zinc-500"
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
              className="w-full px-3 py-1.5 rounded-lg border border-white/15 bg-[#101116] text-white text-xs focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/20 placeholder-zinc-500"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center py-2 px-3 rounded-xl bg-primary text-white font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm cursor-pointer mt-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
          >
            {isFull ? "Launch Full Mode" : "Launch Lite Mode"}
          </button>
        </form>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto overflow-x-hidden pr-0.5">
          {localDatasets.map((ds) => (
            <button
              key={ds.id}
              type="button"
              onClick={() => onOpenLocal(ds, mode)}
              className="group flex items-center justify-between gap-2 text-left px-3 py-2 rounded-xl border border-white/10 bg-[#111218] hover:border-pink-400/60 hover:bg-white/[0.06] transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {ds.name}
                </div>
                <div className="text-[10px] text-zinc-400 truncate font-mono">
                  {ds.id}
                </div>
              </div>
              <span className="text-[10px] font-bold text-pink-400 shrink-0">
                Open
              </span>
            </button>
          ))}
        </div>
      )}

      {isFull && (
        <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400">
            Pre-hosted CosMx dataset
          </span>
          <button
            type="button"
            onClick={() =>
              onOpenRemote(SAMPLE_URL, "full", "Sample Dataset (CosMx)")
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-pink-400/40 bg-pink-500/15 hover:bg-pink-500/25 text-pink-200 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
          >
            <Sparkles size={12} aria-hidden="true" />
            Explore Sample Dataset
          </button>
        </div>
      )}
    </div>
  );
}

// Dark-Room Editorial Light-and-Shadow BYOD Landing Page (Dark Room Strictly Scoped Here)
export default function ByodLanding() {
  const [localDatasets, setLocalDatasets] = useState([]);
  const [hoveredStage, setHoveredStage] = useState(null); // "configure" | "lite" | "full" | null
  const [pinnedStage, setPinnedStage] = useState(null); // "configure" | "lite" | "full" | null
  const [expandedStage, setExpandedStage] = useState(null); // "lite" | "full" | null
  const [mobileExpanded, setMobileExpanded] = useState(null); // "lite" | "full" | null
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
          setExpandedStage(null);
          return null;
        }
        if (expandedStage && expandedStage !== stage) {
          setExpandedStage(null);
        }
        return stage;
      });
    },
    [cancelCloseTimer, expandedStage],
  );

  const expandStageInPlace = useCallback(
    (stage) => {
      cancelCloseTimer();
      setPinnedStage(stage);
      setExpandedStage(stage);
    },
    [cancelCloseTimer],
  );

  const dismissCallout = useCallback(() => {
    cancelCloseTimer();
    setPinnedStage(null);
    setHoveredStage(null);
    setExpandedStage(null);
  }, [cancelCloseTimer]);

  useEffect(() => () => cancelCloseTimer(), [cancelCloseTimer]);

  // Dismiss active/expanded card on Escape
  useEffect(() => {
    if (!activeStage) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") dismissCallout();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeStage, dismissCallout]);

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

  const isConfigureActive = activeStage === "configure";
  const isLiteActive = activeStage === "lite";
  const isFullActive = activeStage === "full";
  const isLiteExpanded = expandedStage === "lite" && isLiteActive;
  const isFullExpanded = expandedStage === "full" && isFullActive;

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
          </button>
        </div>
      </header>

      {/* ================================================================
          DESKTOP (lg+): SINGLE-SOURCE-OF-TRUTH IN-PLACE MORPHING LABELS
          Resting = crisp floating label; Hover = morphs into opaque #18191f card
          + unfolds CTA; Click = expands in-place for dataset loader (zero bubbles!)
          ================================================================ */}
      <div className="hidden lg:block fixed inset-0 z-30 pointer-events-none">
        {/* Stage 1 — Bottom-Left (Configure Pipeline): expands upward cleanly */}
        <section
          role="region"
          aria-label="Configure Pipeline"
          onMouseEnter={() => enterStage("configure")}
          onMouseLeave={leaveStage}
          onClick={(e) => {
            e.stopPropagation();
            pinStage("configure");
          }}
          className={`pointer-events-auto absolute left-[4.5%] bottom-[6%] rounded-2xl border overflow-x-hidden cursor-pointer ${
            isConfigureActive
              ? "w-[275px] bg-[#18191f] border-pink-400/40 shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-4"
              : "w-[235px] bg-transparent border-transparent shadow-none p-2"
          }`}
          style={{ transition: MORPH_TRANSITION }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {isConfigureActive && (
                <img
                  src="/scspatialkit_icon.png"
                  alt="scSpatial-Kit"
                  className="h-8 w-8 rounded-full bg-white p-0.5 ring-2 ring-white/90 shadow-sm object-contain shrink-0"
                />
              )}
              <div className="min-w-0">
                <h2
                  className={`text-base font-bold leading-snug tracking-tight transition-colors ${
                    isConfigureActive ? "text-pink-300" : "text-white"
                  }`}
                >
                  Configure Pipeline
                </h2>
                <p className="text-[11.5px] text-zinc-400 mt-0.5 leading-snug">
                  Set up &amp; run analysis
                </p>
              </div>
            </div>
            {pinnedStage === "configure" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissCallout();
                }}
                aria-label="Close"
                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Smoothly unfolded CTA button */}
          <div
            className="grid"
            style={{
              gridTemplateRows: isConfigureActive ? "1fr" : "0fr",
              opacity: isConfigureActive ? 1 : 0,
              marginTop: isConfigureActive ? "12px" : "0px",
              transition: MORPH_TRANSITION,
            }}
          >
            <div className="overflow-hidden">
              <Link
                href="/configure"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center justify-center w-full py-2 px-3 rounded-xl bg-primary text-white font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
              >
                Open Pipeline Configurator
              </Link>
            </div>
          </div>
        </section>

        {/* Stage 2 — Middle Floor (Explore Dataset LITE): expands upward cleanly */}
        <section
          role="region"
          aria-label="Explore Dataset (Lite Mode)"
          onMouseEnter={() => enterStage("lite")}
          onMouseLeave={leaveStage}
          onClick={(e) => {
            e.stopPropagation();
            if (!isLiteExpanded) pinStage("lite");
          }}
          className={`pointer-events-auto absolute left-[31.5%] -translate-x-1/2 bottom-[11%] max-w-[calc(100vw-32px)] rounded-2xl border overflow-x-hidden ${
            isLiteExpanded
              ? "w-[410px] bg-[#18191f] border-pink-400/40 shadow-[0_24px_60px_rgba(0,0,0,0.72)] p-4 cursor-default"
              : isLiteActive
                ? "w-[285px] bg-[#18191f] border-pink-400/35 shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-4 cursor-pointer"
                : "w-[270px] bg-transparent border-transparent shadow-none p-2 cursor-pointer text-center"
          }`}
          style={{ transition: MORPH_TRANSITION }}
        >
          <div
            className={`flex items-start gap-2 ${
              isLiteActive ? "justify-between" : "justify-center"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {isLiteExpanded && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedStage(null);
                  }}
                  aria-label="Back to summary"
                  className="mt-0.5 p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
                >
                  <ArrowLeft size={14} />
                </button>
              )}
              <div className={isLiteActive ? "text-left" : "text-center"}>
                <div
                  className={`flex items-center gap-1.5 ${
                    isLiteActive ? "justify-start" : "justify-center"
                  }`}
                >
                  <h2
                    className={`text-[15px] font-bold leading-snug tracking-tight transition-colors ${
                      isLiteActive ? "text-pink-300" : "text-white"
                    }`}
                  >
                    Explore Dataset
                  </h2>
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border transition-colors ${
                      isLiteActive
                        ? "bg-pink-500/20 border-pink-400/40 text-pink-200"
                        : "bg-white/10 border-white/20 text-zinc-200"
                    }`}
                  >
                    LITE
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                  Inspect raw data without running a pipeline
                </p>
              </div>
            </div>
            {pinnedStage === "lite" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissCallout();
                }}
                aria-label="Close"
                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Smoothly unfolded CTA button or expanded in-place dataset loader */}
          <div
            className="grid"
            style={{
              gridTemplateRows: isLiteActive ? "1fr" : "0fr",
              opacity: isLiteActive ? 1 : 0,
              marginTop: isLiteActive ? "12px" : "0px",
              transition: MORPH_TRANSITION,
            }}
          >
            <div className="overflow-hidden">
              {isLiteExpanded ? (
                <InlineDatasetLoader
                  mode="lite"
                  localDatasets={localDatasets}
                  onOpenLocal={openLocalDataset}
                  onOpenRemote={openRemoteDataset}
                />
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    expandStageInPlace("lite");
                  }}
                  className="inline-flex items-center justify-center w-full py-2 px-3 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
                >
                  Load Raw Dataset
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Stage 3 — Right Wall (Explore Analysis FULL): largest & boldest emphasis */}
        <section
          role="region"
          aria-label="Explore Analysis (Full Mode)"
          onMouseEnter={() => enterStage("full")}
          onMouseLeave={leaveStage}
          onClick={(e) => {
            e.stopPropagation();
            if (!isFullExpanded) pinStage("full");
          }}
          className={`pointer-events-auto absolute left-[41.5%] top-[28%] max-w-[calc(100vw-32px)] rounded-2xl border overflow-x-hidden ${
            isFullExpanded
              ? "w-[415px] bg-[#18191f] border-pink-400/45 shadow-[0_24px_60px_rgba(0,0,0,0.72)] p-4 cursor-default"
              : isFullActive
                ? "w-[310px] bg-[#18191f] border-pink-400/40 shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-4 cursor-pointer"
                : "w-[300px] bg-transparent border-transparent shadow-none p-2 cursor-pointer"
          }`}
          style={{
            transition: MORPH_TRANSITION,
            opacity: isLiteActive ? 0.3 : 1,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              {isFullExpanded && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedStage(null);
                  }}
                  aria-label="Back to summary"
                  className="mt-1 p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
                >
                  <ArrowLeft size={14} />
                </button>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h2
                    className="text-xl font-extrabold text-white leading-snug tracking-tight"
                    style={
                      !isFullActive
                        ? { textShadow: "0 2px 10px rgba(59, 8, 34, 0.55)" }
                        : undefined
                    }
                  >
                    Explore Analysis
                  </h2>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
                      isFullActive
                        ? "bg-primary text-white"
                        : "bg-white text-[#831843] shadow-sm"
                    }`}
                  >
                    FULL
                  </span>
                </div>
                <p
                  className={`text-xs mt-1 leading-snug transition-colors ${
                    isFullActive ? "text-zinc-300" : "text-pink-50/95"
                  }`}
                  style={
                    !isFullActive
                      ? { textShadow: "0 1px 6px rgba(59, 8, 34, 0.45)" }
                      : undefined
                  }
                >
                  Interactive visualization of pipeline outputs
                </p>
              </div>
            </div>
            {pinnedStage === "full" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissCallout();
                }}
                aria-label="Close"
                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Smoothly unfolded CTA button or expanded in-place dataset loader */}
          <div
            className="grid"
            style={{
              gridTemplateRows: isFullActive ? "1fr" : "0fr",
              opacity: isFullActive ? 1 : 0,
              marginTop: isFullActive ? "14px" : "0px",
              transition: MORPH_TRANSITION,
            }}
          >
            <div className="overflow-hidden">
              {isFullExpanded ? (
                <InlineDatasetLoader
                  mode="full"
                  localDatasets={localDatasets}
                  onOpenLocal={openLocalDataset}
                  onOpenRemote={openRemoteDataset}
                />
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    expandStageInPlace("full");
                  }}
                  className="inline-flex items-center justify-center w-full py-2 px-3 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50"
                >
                  Load Pipeline Outputs
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* ================================================================
          MOBILE / TABLET (< lg): OPAQUE DARK #18191f STACK (IN-PLACE EXPAND)
          ================================================================ */}
      <main className="lg:hidden relative z-10 flex-1 flex flex-col gap-4 mt-6 px-6 pb-8 w-full max-w-xl mx-auto">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -top-24 -right-24 w-72 h-72 rounded-full bg-pink-600/20 blur-3xl -z-10"
        />

        <section className="bg-[#18191f] text-white border border-white/10 rounded-2xl shadow-xl p-5 flex flex-col gap-3.5">
          <div className="flex items-center gap-3">
            <img
              src="/scspatialkit_icon.png"
              alt="scSpatial-Kit"
              className="h-10 w-10 rounded-full bg-white p-0.5 ring-2 ring-white/90 shadow-sm object-contain shrink-0"
            />
            <div>
              <h2 className="text-base font-bold text-white">
                Configure Pipeline
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Set up &amp; run analysis
              </p>
            </div>
          </div>
          <Link
            href="/configure"
            className="inline-flex items-center justify-center w-full py-2.5 px-4 rounded-xl bg-primary text-white font-bold text-xs hover:bg-primary-dark transition-colors shadow-sm"
          >
            Open Pipeline Configurator
          </Link>
        </section>

        <section className="bg-[#18191f] text-white border border-white/10 rounded-2xl shadow-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-bold text-white">
                  Explore Dataset
                </h2>
                <span className="px-1.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[9px] font-bold uppercase tracking-wider text-zinc-200">
                  LITE
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Inspect raw data without running a pipeline
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setMobileExpanded((prev) => (prev === "lite" ? null : "lite"))
              }
              className="shrink-0 px-3.5 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              {mobileExpanded === "lite" ? "Close" : "Load Raw Dataset"}
            </button>
          </div>
          {mobileExpanded === "lite" && (
            <InlineDatasetLoader
              mode="lite"
              localDatasets={localDatasets}
              onOpenLocal={openLocalDataset}
              onOpenRemote={openRemoteDataset}
            />
          )}
        </section>

        <section className="bg-[#18191f] text-white border border-white/10 rounded-2xl shadow-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-bold text-white">
                  Explore Analysis
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-primary text-[9px] font-extrabold uppercase tracking-wider text-white">
                  FULL
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Interactive visualization of pipeline outputs
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setMobileExpanded((prev) => (prev === "full" ? null : "full"))
              }
              className="shrink-0 px-3.5 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              {mobileExpanded === "full" ? "Close" : "Load Pipeline Outputs"}
            </button>
          </div>
          {mobileExpanded === "full" && (
            <InlineDatasetLoader
              mode="full"
              localDatasets={localDatasets}
              onOpenLocal={openLocalDataset}
              onOpenRemote={openRemoteDataset}
            />
          )}
        </section>
      </main>
    </div>
  );
}
