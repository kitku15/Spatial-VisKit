"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDataset } from "./viewerContext";

export const MAX_REPORT_PINS = 20;

export const DEFAULT_ENABLED_SECTIONS = {
  cover: true,
  methods: true,
  cohorts: false,
  qc: true,
  composition: true,
  markers: true,
  conditionsDe: true,
  gsea: true,
  ccc: true,
  pinned: true,
  reproAppendix: true,
};

const ReportContext = createContext(null);

export function ReportProvider({ children }) {
  const { dataUrl, appTitle } = useDataset();
  const activeDatasetKey = dataUrl || "__default__";

  // Keep pinned PNGs strictly in memory (never localStorage/sessionStorage)
  // and tag every pin with datasetUrl so switching datasets never mixes reports.
  const [allPins, setAllPins] = useState([]);
  const pinSeqRef = useRef(1);

  const [metaByDataset, setMetaByDataset] = useState({});

  const pinnedFigures = useMemo(
    () => allPins.filter((p) => p.datasetUrl === activeDatasetKey),
    [allPins, activeDatasetKey],
  );

  const currentMeta = useMemo(() => {
    const saved = metaByDataset[activeDatasetKey];
    return {
      reportTitle:
        saved?.reportTitle ??
        (appTitle
          ? `${appTitle} — Spatial Analysis Report`
          : "Spatial-VisKit Analysis Summary Report"),
      author: saved?.author ?? "",
      executiveNote: saved?.executiveNote ?? "",
      customMethodsSummary: saved?.customMethodsSummary ?? null,
      uploadedTomlProvenance: saved?.uploadedTomlProvenance ?? null,
      uploadedTomlName: saved?.uploadedTomlName ?? "",
      enabledSections: {
        ...DEFAULT_ENABLED_SECTIONS,
        ...(saved?.enabledSections || {}),
      },
      sectionNotes: saved?.sectionNotes || {},
    };
  }, [metaByDataset, activeDatasetKey, appTitle]);

  const updateReportMeta = useCallback(
    (updater) => {
      setMetaByDataset((prev) => {
        const existing = prev[activeDatasetKey] || {};
        const nextVal =
          typeof updater === "function" ? updater(existing) : { ...existing, ...updater };
        return {
          ...prev,
          [activeDatasetKey]: nextVal,
        };
      });
    },
    [activeDatasetKey],
  );

  const addPin = useCallback(
    (pinPayload) => {
      if (!pinPayload?.imageDataUrl) return null;
      const id = `pin_${Date.now()}_${pinSeqRef.current++}`;
      const newPin = {
        id,
        datasetUrl: activeDatasetKey,
        sourceTab: pinPayload.sourceTab || "Analysis",
        title: pinPayload.title || "Pinned Figure",
        caption: pinPayload.caption || "",
        imageDataUrl: pinPayload.imageDataUrl,
        width: pinPayload.width || 1200,
        height: pinPayload.height || 800,
        parameters: pinPayload.parameters || {},
        stats: Array.isArray(pinPayload.stats) ? pinPayload.stats : [],
        legend: pinPayload.legend || null,
        createdAt: Date.now(),
      };
      setAllPins((prev) => {
        const forThisDataset = prev.filter(
          (p) => p.datasetUrl === activeDatasetKey,
        );
        if (forThisDataset.length >= MAX_REPORT_PINS) {
          return prev;
        }
        return [...prev, newPin];
      });
      return newPin;
    },
    [activeDatasetKey],
  );

  const removePin = useCallback((id) => {
    setAllPins((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const movePin = useCallback(
    (id, direction) => {
      setAllPins((prev) => {
        const datasetIndices = [];
        prev.forEach((p, idx) => {
          if (p.datasetUrl === activeDatasetKey) datasetIndices.push(idx);
        });
        const pos = datasetIndices.findIndex((i) => prev[i].id === id);
        if (pos < 0) return prev;
        const swapPos = direction === "up" ? pos - 1 : pos + 1;
        if (swapPos < 0 || swapPos >= datasetIndices.length) return prev;
        const next = [...prev];
        const idxA = datasetIndices[pos];
        const idxB = datasetIndices[swapPos];
        const tmp = next[idxA];
        next[idxA] = next[idxB];
        next[idxB] = tmp;
        return next;
      });
    },
    [activeDatasetKey],
  );

  const updatePinCaption = useCallback((id, caption) => {
    setAllPins((prev) =>
      prev.map((p) => (p.id === id ? { ...p, caption } : p)),
    );
  }, []);

  const updatePinTitle = useCallback((id, title) => {
    setAllPins((prev) =>
      prev.map((p) => (p.id === id ? { ...p, title } : p)),
    );
  }, []);

  const clearPins = useCallback(() => {
    setAllPins((prev) => prev.filter((p) => p.datasetUrl !== activeDatasetKey));
  }, [activeDatasetKey]);

  const value = useMemo(
    () => ({
      pinnedFigures,
      maxPins: MAX_REPORT_PINS,
      reportMeta: currentMeta,
      updateReportMeta,
      addPin,
      removePin,
      movePin,
      updatePinCaption,
      updatePinTitle,
      clearPins,
    }),
    [
      pinnedFigures,
      currentMeta,
      updateReportMeta,
      addPin,
      removePin,
      movePin,
      updatePinCaption,
      updatePinTitle,
      clearPins,
    ],
  );

  return (
    <ReportContext.Provider value={value}>{children}</ReportContext.Provider>
  );
}

export function useReport() {
  const ctx = useContext(ReportContext);
  if (!ctx) {
    return {
      pinnedFigures: [],
      maxPins: MAX_REPORT_PINS,
      reportMeta: {
        reportTitle: "Spatial-VisKit Analysis Summary Report",
        author: "",
        executiveNote: "",
        customMethodsSummary: null,
        uploadedTomlProvenance: null,
        uploadedTomlName: "",
        enabledSections: DEFAULT_ENABLED_SECTIONS,
        sectionNotes: {},
      },
      updateReportMeta: () => {},
      addPin: () => null,
      removePin: () => {},
      movePin: () => {},
      updatePinCaption: () => {},
      updatePinTitle: () => {},
      clearPins: () => {},
    };
  }
  return ctx;
}
