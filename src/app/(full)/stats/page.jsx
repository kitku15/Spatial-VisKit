"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../../providers/viewerContext";

const SpatialStats = dynamic(() => import("../../../views/SpatialStats"), {
  ssr: false,
});

export default function Page() {
  const { meta, customColors, isReady } = useViewer();
  if (!isReady) return <div className="p-6">Loading data from Zarr...</div>;
  return (
    <SpatialStats
      n={meta.appliedN}
      r={meta.appliedR}
      customColors={customColors}
      datasetConfig={meta.datasetConfig}
    />
  );
}
