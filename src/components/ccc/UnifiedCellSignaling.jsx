"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Box, Network, Sparkles } from "lucide-react";
import { useViewer } from "../../providers/viewerContext";
import DockedToolbar from "../ui/DockedToolbar";
import SegmentedControl from "../ui/SegmentedControl";

const CellCellCommunication = dynamic(
  () => import("../../views/CellCellCommunication"),
  { ssr: false },
);

const SpatialCCC = dynamic(() => import("../../views/SpatialCCC"), {
  ssr: false,
});

const ConditionSignallingHub = dynamic(
  () => import("../signalling3d/ConditionSignallingHub"),
  { ssr: false },
);

const SIGNALING_TABS = [
  { id: "cpdb", label: "1. Interactions Overview", icon: Network },
  { id: "liana", label: "2. Spatial Mapping", icon: Sparkles },
  { id: "signalling3d", label: "3. Condition & 3D Signalling", icon: Box },
];

export default function UnifiedCellSignaling({ initialTab = "cpdb" }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const {
    meta,
    customColors,
    globalUpdateSignal,
    setHasUnappliedChildChanges,
    isReady,
  } = useViewer();

  if (!isReady) return <div className="p-6">Loading data from Zarr...</div>;

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-app">
      {/* Canonical Docked Underline Sub-Page Navigation (Role 3) */}
      <DockedToolbar
        subtabs={
          <SegmentedControl
            value={activeTab}
            onChange={setActiveTab}
            variant="underline"
            role="tablist"
            ariaLabel="Cell-cell signaling workflow"
            options={SIGNALING_TABS}
          />
        }
      />

      {/* Active Signaling View */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === "cpdb" ? (
          <CellCellCommunication
            n={meta.appliedN}
            r={meta.appliedR}
            embedding={meta.appliedEmbedding}
            customColors={customColors}
            datasetConfig={meta.datasetConfig}
            globalUpdateSignal={globalUpdateSignal}
            setHasUnappliedChildChanges={setHasUnappliedChildChanges}
          />
        ) : activeTab === "liana" ? (
          <SpatialCCC
            n={meta.appliedN}
            r={meta.appliedR}
            customColors={customColors}
            datasetConfig={meta.datasetConfig}
          />
        ) : (
          <ConditionSignallingHub />
        )}
      </div>
    </div>
  );
}
