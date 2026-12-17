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

  const handleCloseDataset = () => {
    sessionStorage.clear();
    window.location.href = "/";
  };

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
      onOpenSettings={() => setIsSettingsModalOpen(true)}
      onCloseDataset={handleCloseDataset}
    >
      {children}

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
