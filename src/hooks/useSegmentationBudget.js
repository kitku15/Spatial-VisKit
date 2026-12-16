"use client";

import { useState, useEffect, useMemo } from "react";

// In-memory cache of URL -> Content-Length in bytes (avoids repeat HEAD calls)
const sizeCache = new Map();

/**
 * Compute a safe raw-JSON polygon budget (in MB) based on live browser heap
 * headroom (Chrome/Edge performance.memory) or device RAM (navigator.deviceMemory).
 *
 * Parsing & triangulating obsSegmentations.json peaks at ~10x raw JSON size in V8 heap,
 * so we cap polygons at ~30% of remaining heap headroom (clamped to [25 MB, 100 MB]).
 */
export function computeSafePolygonBudgetMB() {
  if (typeof window === "undefined") return 75;

  const mem = window.performance?.memory;
  if (mem && Number.isFinite(mem.jsHeapSizeLimit) && mem.jsHeapSizeLimit > 0) {
    const used = Number.isFinite(mem.usedJSHeapSize) ? mem.usedJSHeapSize : 0;
    const freeMB = Math.max(0, (mem.jsHeapSizeLimit - used) / (1024 * 1024));
    const budget = (freeMB * 0.3) / 10;
    return Math.round(Math.min(100, Math.max(25, budget)));
  }

  const devMem = window.navigator?.deviceMemory;
  if (Number.isFinite(devMem) && devMem > 0) {
    if (devMem >= 8) return 90;
    if (devMem >= 4) return 50;
    return 25;
  }

  return 75;
}

/**
 * Adaptive polygon guardrail hook.
 * Probes the target obsSegmentations.json via a lightweight HEAD request to measure
 * the exact vertex workload (cell_count * vertices_per_cell == Content-Length) and
 * compares it against the browser's live memory budget.
 */
export function useSegmentationBudget(
  segmentationUrl,
  { enabled = true, nCells = 0, isUnfiltered = false } = {},
) {
  const [probeState, setProbeState] = useState({
    url: "",
    status: "idle", // "idle" | "checking" | "done"
    bytes: null,
  });
  const [forceUrl, setForceUrl] = useState("");

  // Strip cache-busting query string for cache key stability
  const cleanUrl = useMemo(() => {
    if (!segmentationUrl) return "";
    return segmentationUrl.replace(/[?&]t=\d+/, "");
  }, [segmentationUrl]);

  useEffect(() => {
    if (!enabled || !cleanUrl) return;

    if (sizeCache.has(cleanUrl)) {
      setProbeState({
        url: cleanUrl,
        status: "done",
        bytes: sizeCache.get(cleanUrl),
      });
      return;
    }

    const controller = new AbortController();
    setProbeState({ url: cleanUrl, status: "checking", bytes: null });

    fetch(cleanUrl, { method: "HEAD", signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          sizeCache.set(cleanUrl, null);
          setProbeState({ url: cleanUrl, status: "done", bytes: null });
          return;
        }
        const cl = res.headers.get("content-length");
        const parsed = cl ? Number(cl) : null;
        const bytes = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
        sizeCache.set(cleanUrl, bytes);
        setProbeState({ url: cleanUrl, status: "done", bytes });
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setProbeState({ url: cleanUrl, status: "done", bytes: null });
      });

    return () => controller.abort();
  }, [cleanUrl, enabled]);

  if (!enabled || !cleanUrl) {
    return {
      isChecking: false,
      allowPolygons: false,
      exceedsBudget: false,
      fileSizeMB: null,
      budgetMB: null,
      forceLoad: false,
      triggerForceLoad: () => {},
    };
  }

  const isChecking =
    probeState.url !== cleanUrl || probeState.status === "checking";
  const budgetMB = computeSafePolygonBudgetMB();

  let fileSizeMB = null;
  if (probeState.url === cleanUrl && probeState.bytes != null) {
    fileSizeMB = Number((probeState.bytes / (1024 * 1024)).toFixed(1));
  } else if (probeState.url === cleanUrl && isUnfiltered && nCells > 0) {
    // Fallback estimate (~380 bytes/cell) when HEAD has no Content-Length
    fileSizeMB = Number(((nCells * 380) / (1024 * 1024)).toFixed(1));
  }

  const exceedsBudget = fileSizeMB !== null && fileSizeMB > budgetMB;
  const forceLoad = forceUrl === cleanUrl;
  const allowPolygons = !isChecking && (!exceedsBudget || forceLoad);

  return {
    isChecking,
    allowPolygons,
    exceedsBudget,
    fileSizeMB,
    budgetMB,
    forceLoad,
    triggerForceLoad: () => setForceUrl(cleanUrl),
  };
}

export function SegmentationBudgetBanner({
  fileSizeMB,
  budgetMB,
  onForceLoad,
  hint = "Select a specific Sample or Region for cell polygons",
}) {
  return (
    <div className="bg-warning-light border-b border-warning/40 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-warning-dark z-20 shrink-0">
      <span>
        <b>Fast Centroid Mode:</b> Polygon file ({fileSizeMB} MB) exceeds this
        browser&apos;s safe memory budget (~{budgetMB} MB). {hint}.
      </span>
      <button
        type="button"
        onClick={onForceLoad}
        className="px-2.5 py-0.5 rounded border border-warning-dark/40 bg-panel text-textMain font-bold text-[11px] hover:bg-warning hover:text-textInverse transition shrink-0"
      >
        Load Polygons Anyway
      </button>
    </div>
  );
}
