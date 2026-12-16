"use client";

import Layout from "./Layout";
import DatasetSettingsModal from "../ui/DatasetSettingsModal";
import CohortDrawer from "../ui/CohortDrawer";
import { useUI, useViewer } from "../../providers/viewerContext";

// Sidebar/header chrome + floating action buttons + settings modal.
// UI toggle state comes from UIContext so toggling sidebar/modal does not
// re-render heavy data views subscribed only to ViewerContext.
export default function Shell({ children }) {
  const { meta, needsUpdate, handleRefresh } = useViewer();
  const {
    sidebarOpen,
    setSidebarOpen,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
  } = useUI();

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
    >
      {children}

      {/* Floating Action Buttons */}
      <div className="fixed bottom-4 right-4 flex flex-col gap-3 z-50">
        <button
          onClick={() => {
            sessionStorage.clear();
            window.location.href = "/";
          }}
          className="bg-danger text-white p-3 rounded-full shadow-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-2 group"
        >
          <span className="text-xl leading-none">✕</span>
          <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover:max-w-xs transition-all duration-300 ease-in-out font-bold text-sm">
            Close Dataset
          </span>
        </button>
        <button
          onClick={() => setIsSettingsModalOpen(true)}
          className="bg-primary text-white p-3 rounded-full shadow-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-2 group"
        >
          <span className="text-xl leading-none">⚙️</span>
          <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover:max-w-xs transition-all duration-300 ease-in-out font-bold text-sm">
            Dataset Settings
          </span>
        </button>
      </div>

      <DatasetSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        datasetConfig={meta.datasetConfig}
        allColumns={meta.allColumns}
      />
      <CohortDrawer />
    </Layout>
  );
}
