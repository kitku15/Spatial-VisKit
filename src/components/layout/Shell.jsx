"use client";

import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, RefreshCw, X } from "lucide-react";
import { API_BASE_URL, APP_MODE, PROJECT_TITLE } from "../../config/config";
import Layout from "./Layout";
import DatasetSettingsModal from "../ui/DatasetSettingsModal";
import DatasetLoaderModal from "../ui/DatasetLoaderModal";
import CohortDrawer from "../ui/CohortDrawer";
import { useUI, useViewer } from "../../providers/viewerContext";
import {
  buildDatasetHref,
  recordRecentDataset,
} from "../../utils/recentDatasets";

function WorkspaceLoadingSkeleton({
  error,
  missingFullClusters = false,
  onSwitchToLite,
  onRetry,
  onCancel,
}) {
  return (
    <div className="relative h-full w-full p-5 flex flex-col gap-4 bg-app overflow-hidden">
      {/* Skeleton Toolbar */}
      <div className="h-12 rounded-xl bg-panel border border-borderMain px-4 flex items-center gap-3 animate-pulse">
        <div className="h-4 w-28 rounded bg-borderMain" />
        <div className="h-6 w-36 rounded bg-borderLight" />
        <div className="h-6 w-36 rounded bg-borderLight" />
        <div className="ml-auto h-7 w-24 rounded bg-borderMain" />
      </div>

      {/* Skeleton Main Split Canvas */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0 animate-pulse">
        <div className="lg:col-span-8 rounded-xl bg-panel border border-borderMain p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="h-4 w-40 rounded bg-borderMain" />
            <div className="h-4 w-20 rounded bg-borderLight" />
          </div>
          <div className="flex-1 rounded-lg bg-app border border-borderLight" />
        </div>
        <div className="lg:col-span-4 rounded-xl bg-panel border border-borderMain p-4 flex flex-col gap-3">
          <div className="h-4 w-36 rounded bg-borderMain" />
          <div className="h-44 rounded-lg bg-app border border-borderLight" />
          <div className="h-3 w-3/4 rounded bg-borderLight" />
          <div className="h-3 w-1/2 rounded bg-borderLight" />
        </div>
      </div>

      {/* Centered Staged Loading / Error Card */}
      <div className="absolute inset-0 flex items-center justify-center p-4 bg-app/55 backdrop-blur-[2px]">
        <div
          role="status"
          aria-live="polite"
          className="w-full max-w-md rounded-2xl bg-panel border border-borderMain shadow-xl p-6 text-center flex flex-col items-center gap-3"
        >
          {missingFullClusters ? (
            <>
              <div className="h-11 w-11 rounded-full bg-warning-light text-warning-dark flex items-center justify-center">
                <AlertTriangle size={20} aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-textMain">
                  Lite Mode Required for This Dataset
                </h2>
                <p className="text-xs text-textMuted mt-1 leading-relaxed">
                  This AnnData .zarr store does not contain scSpatial-Kit
                  clustering sweeps (n/r columns). Open it in Lite Mode to use
                  the 7 core Explorer tabs.
                </p>
              </div>
              <div className="flex items-center gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={onSwitchToLite}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-dark text-textInverse text-xs font-bold transition-colors cursor-pointer"
                >
                  Open in Lite Mode
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-borderMain bg-app hover:bg-borderLight text-textMain text-xs font-semibold transition-colors cursor-pointer"
                >
                  Back to Hub
                </button>
              </div>
            </>
          ) : error ? (
            <>
              <div className="h-11 w-11 rounded-full bg-danger-light text-danger-dark flex items-center justify-center">
                <AlertTriangle size={20} aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-textMain">
                  Unable to Load Dataset
                </h2>
                <p className="text-xs text-textMuted mt-1 leading-relaxed">
                  {error.message ||
                    "Failed to fetch dataset metadata from Zarr store."}
                </p>
              </div>
              <div className="flex items-center gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-dark text-textInverse text-xs font-bold transition-colors cursor-pointer"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-borderMain bg-app hover:bg-borderLight text-textMain text-xs font-semibold transition-colors cursor-pointer"
                >
                  Back to Hub
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="h-11 w-11 rounded-full bg-primary-light text-primary flex items-center justify-center">
                <Loader2
                  size={22}
                  aria-hidden="true"
                  className="animate-spin"
                />
              </div>
              <div>
                <h2 className="text-sm font-bold text-textMain">
                  Loading {PROJECT_TITLE}
                </h2>
                <p className="text-xs text-textMuted mt-1">
                  Reading Zarr metadata, embeddings, and cluster configuration…
                </p>
              </div>
              <div className="w-full h-1.5 rounded-full bg-borderLight overflow-hidden mt-1">
                <div className="h-full w-2/3 rounded-full bg-primary animate-pulse" />
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-borderMain bg-app hover:bg-borderLight text-textMain text-xs font-semibold transition-colors cursor-pointer"
              >
                <X size={13} aria-hidden="true" />
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Sidebar/header chrome + floating action buttons + settings & dataset switcher modals.
// UI toggle state comes from UIContext so toggling sidebar/modal does not
// re-render heavy data views subscribed only to ViewerContext.
export default function Shell({ children }) {
  const queryClient = useQueryClient();
  const { meta, needsUpdate, handleRefresh, isReady } = useViewer();
  const {
    sidebarOpen,
    setSidebarOpen,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
  } = useUI();

  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const [localDatasets, setLocalDatasets] = useState([]);
  const [localModeAvailable, setLocalModeAvailable] = useState(null);
  const [isLoadingLocal, setIsLoadingLocal] = useState(false);
  const [launchingKey, setLaunchingKey] = useState(null);

  // Lazily fetch local datasets when the Dataset Switcher modal opens
  useEffect(() => {
    if (!isSwitcherOpen) return undefined;
    let active = true;
    setIsLoadingLocal(true);
    const apiBase = API_BASE_URL || "";
    fetch(`${apiBase}/api/local-datasets`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setLocalModeAvailable(Boolean(data?.local_mode_available));
        if (Array.isArray(data?.datasets)) {
          setLocalDatasets(data.datasets);
        }
      })
      .catch(() => {
        if (active) setLocalModeAvailable(false);
      })
      .finally(() => {
        if (active) setIsLoadingLocal(false);
      });
    return () => {
      active = false;
    };
  }, [isSwitcherOpen]);

  const abortAndResetQueries = useCallback(() => {
    queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  const handleCloseDataset = useCallback(() => {
    abortAndResetQueries();
    sessionStorage.clear();
    window.location.href = "/";
  }, [abortAndResetQueries]);

  const handleSwitchToLite = useCallback(() => {
    abortAndResetQueries();
    const params = new URLSearchParams(window.location.search);
    params.set("mode", "lite");
    sessionStorage.setItem("byod_mode", "lite");
    window.location.assign(`${window.location.pathname}?${params.toString()}`);
  }, [abortAndResetQueries]);

  const missingFullClusters =
    APP_MODE === "full" &&
    meta.datasetConfig !== null &&
    meta.availableN.length === 0;

  const handleOpenLocal = useCallback(
    (ds, mode) => {
      setLaunchingKey(`local-${ds.id}`);
      abortAndResetQueries();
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
    },
    [abortAndResetQueries],
  );

  const handleOpenRemote = useCallback(
    (remoteUrl, mode, title, key = `remote-${mode}`, source = "remote") => {
      setLaunchingKey(key);
      abortAndResetQueries();
      recordRecentDataset({ url: remoteUrl, mode, title, source });
      window.location.assign(buildDatasetHref(remoteUrl, mode, title));
    },
    [abortAndResetQueries],
  );

  return (
    <Layout
      availableN={meta.availableN}
      availableR={meta.availableR}
      availableEmbeddings={meta.availableEmbeddings}
      selectedN={meta.selectedN}
      setSelectedN={meta.handleSelectN}
      selectedR={meta.selectedR}
      setSelectedR={meta.setSelectedR}
      selectedEmbedding={meta.selectedEmbedding}
      setSelectedEmbedding={meta.setSelectedEmbedding}
      handleRefresh={handleRefresh}
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
      needsUpdate={needsUpdate}
      isReady={isReady}
      onOpenSettings={() => setIsSettingsModalOpen(true)}
      onCloseDataset={handleCloseDataset}
      onOpenDatasetSwitcher={() => setIsSwitcherOpen(true)}
      onQuickSwitchDataset={handleOpenRemote}
    >
      {isReady ? (
        children
      ) : (
        <WorkspaceLoadingSkeleton
          error={meta.metadataError}
          missingFullClusters={missingFullClusters}
          onSwitchToLite={handleSwitchToLite}
          onRetry={() => meta.refetchMetadata?.()}
          onCancel={handleCloseDataset}
        />
      )}

      <DatasetSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        datasetConfig={meta.datasetConfig}
        allColumns={meta.allColumns}
      />
      <DatasetLoaderModal
        isOpen={isSwitcherOpen}
        onClose={() => setIsSwitcherOpen(false)}
        initialMode={APP_MODE === "lite" ? "lite" : "full"}
        localDatasets={localDatasets}
        localModeAvailable={localModeAvailable}
        isLoadingLocal={isLoadingLocal}
        launchingKey={launchingKey}
        onOpenLocal={handleOpenLocal}
        onOpenRemote={handleOpenRemote}
      />
      <CohortDrawer />
    </Layout>
  );
}
