"use client";

import "./canvasPatch";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { APP_MODE } from "../config/config";
import { useMetadata } from "../hooks/useMetadata";
import { useCustomColors } from "../hooks/useCustomColors";
import { useCustomCategories } from "../hooks/useCustomCategories";
import ByodLanding from "../components/ByodLanding";
import Shell from "../components/layout/Shell";
import {
  DatasetContext,
  UIContext,
  ViewerContext,
  useDataset,
} from "./viewerContext";
import { SelectionProvider } from "./selectionContext";
import { CohortProvider } from "./cohortContext";
import { ReportProvider } from "./reportContext";

// Resolve ?data=&config=&mode=&title= (the "BYOD" model), persisting to
// sessionStorage so the params survive navigation that drops the query string.
function resolveDatasetParams() {
  const params = new URLSearchParams(window.location.search);
  let dataUrl = params.get("data");
  let configB64 = params.get("config") || "";
  let appMode = params.get("mode");
  let appTitle = params.get("title");
  let restored = false;

  if (dataUrl) {
    sessionStorage.setItem("byod_dataUrl", dataUrl);
    if (configB64) sessionStorage.setItem("byod_config", configB64);
    else sessionStorage.removeItem("byod_config");
    if (appMode) sessionStorage.setItem("byod_mode", appMode);
    if (appTitle) sessionStorage.setItem("byod_title", appTitle);
  } else {
    dataUrl = sessionStorage.getItem("byod_dataUrl");
    configB64 = sessionStorage.getItem("byod_config") || "";
    appMode = sessionStorage.getItem("byod_mode");
    appTitle = sessionStorage.getItem("byod_title");
    restored = !!dataUrl;
  }

  return {
    dataUrl: dataUrl ? dataUrl.replace(/\/$/, "") : null,
    configB64,
    appMode,
    appTitle,
    restored,
  };
}

function DatasetProvider({ children }) {
  const [dataset] = useState(resolveDatasetParams);

  // If the query string was stripped, silently put the parameters back.
  useEffect(() => {
    if (!dataset.restored) return;
    const params = new URLSearchParams(window.location.search);
    params.set("data", dataset.dataUrl);
    if (dataset.configB64) params.set("config", dataset.configB64);
    if (dataset.appMode) params.set("mode", dataset.appMode);
    if (dataset.appTitle) params.set("title", dataset.appTitle);
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}?${params.toString()}`,
    );
  }, [dataset]);

  const value = useMemo(() => dataset, [dataset]);

  return (
    <DatasetContext.Provider value={value}>{children}</DatasetContext.Provider>
  );
}

// Isolated UI toggle state so opening/closing the sidebar or settings modal
// does not trigger re-renders in heavy Plotly / D3 / Vitessce views.
function UIProvider({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  const value = useMemo(
    () => ({
      sidebarOpen,
      setSidebarOpen,
      isSettingsModalOpen,
      setIsSettingsModalOpen,
    }),
    [sidebarOpen, isSettingsModalOpen],
  );

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

// Data & visualization coordination state shared via ViewerContext.
function ViewerStateProvider({ dataUrl, configB64, children }) {
  const rawMeta = useMetadata(dataUrl, configB64);
  const [customColors, setCustomColors] = useCustomColors();
  const [customCategories, { saveCustomCategory, deleteCustomCategory }] =
    useCustomCategories();

  // Inject user-defined merged categories into datasetConfig.extra_obs_sets
  // so Spatial Explorer, TF Activity, Spatial Stats, etc. list them in Color By.
  const meta = useMemo(() => {
    if (!rawMeta.datasetConfig || customCategories.length === 0) return rawMeta;
    const existingExtra = rawMeta.datasetConfig.extra_obs_sets || [];
    const existingNames = new Set(existingExtra.map((e) => e.name));
    const injected = customCategories
      .filter((c) => !existingNames.has(c.name))
      .map((c) => ({
        name: c.name,
        path: `obs/${c.colName}`,
        isCustomMerged: true,
        sourceCol: c.sourceCol,
      }));
    if (injected.length === 0) return rawMeta;
    return {
      ...rawMeta,
      datasetConfig: {
        ...rawMeta.datasetConfig,
        extra_obs_sets: [...injected, ...existingExtra],
      },
    };
  }, [rawMeta, customCategories]);

  const [globalUpdateSignal, setGlobalUpdateSignal] = useState(0);
  const [hasUnappliedChildChanges, setHasUnappliedChildChanges] =
    useState(false);

  const isFullMode = APP_MODE === "full";
  const globalChanged =
    meta.selectedN !== meta.appliedN ||
    meta.selectedR !== meta.appliedR ||
    meta.selectedEmbedding !== meta.appliedEmbedding;
  const needsUpdate = globalChanged || hasUnappliedChildChanges;

  const {
    selectedN,
    selectedR,
    selectedEmbedding,
    setAppliedN,
    setAppliedR,
    setAppliedEmbedding,
  } = meta;

  const handleRefresh = useCallback(() => {
    if (!needsUpdate) return;
    setAppliedN(selectedN);
    setAppliedR(selectedR);
    setAppliedEmbedding(selectedEmbedding);
    setGlobalUpdateSignal((prev) => prev + 1);
    setHasUnappliedChildChanges(false);
  }, [
    needsUpdate,
    selectedN,
    selectedR,
    selectedEmbedding,
    setAppliedN,
    setAppliedR,
    setAppliedEmbedding,
  ]);

  const isReady =
    (isFullMode ? meta.appliedN !== "" && meta.appliedR !== "" : true) &&
    meta.appliedEmbedding !== "" &&
    meta.datasetConfig !== null;

  const value = useMemo(
    () => ({
      meta,
      customColors,
      setCustomColors,
      customCategories,
      saveCustomCategory,
      deleteCustomCategory,
      globalUpdateSignal,
      setHasUnappliedChildChanges,
      isFullMode,
      needsUpdate,
      handleRefresh,
      isReady,
    }),
    [
      meta,
      customColors,
      setCustomColors,
      customCategories,
      saveCustomCategory,
      deleteCustomCategory,
      globalUpdateSignal,
      isFullMode,
      needsUpdate,
      handleRefresh,
      isReady,
    ],
  );

  return (
    <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>
  );
}

function DatasetGate({ children }) {
  const pathname = usePathname();
  const { dataUrl, configB64 } = useDataset();
  // Standalone utility routes (like /configure) do not require a ?data= URL.
  if (pathname?.startsWith("/configure")) {
    return children;
  }
  // No data URL in the address bar or session: show the BYOD landing page.
  if (!dataUrl) return <ByodLanding />;
  return (
    <UIProvider>
      <SelectionProvider dataUrl={dataUrl}>
        <CohortProvider dataUrl={dataUrl} configB64={configB64}>
          <ReportProvider>
            <ViewerStateProvider dataUrl={dataUrl} configB64={configB64}>
              <Shell>{children}</Shell>
            </ViewerStateProvider>
          </ReportProvider>
        </CohortProvider>
      </SelectionProvider>
    </UIProvider>
  );
}

export default function Providers({ children }) {
  // Single QueryClient per browser session, tuned for immutable spatial datasets.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: Infinity,
            gcTime: 30 * 60 * 1000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <DatasetProvider>
        <DatasetGate>{children}</DatasetGate>
      </DatasetProvider>
    </QueryClientProvider>
  );
}
