"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../../providers/viewerContext";

const SpatialCCC = dynamic(() => import("../../../views/SpatialCCC"), {
  ssr: false,
});

export default function Page() {
  const { meta, customColors, isReady } = useViewer();
  if (!isReady) return <div className="p-6">Loading data from Zarr...</div>;
  return (
    <SpatialCCC
      n={meta.appliedN}
      r={meta.appliedR}
      customColors={customColors}
      datasetConfig={meta.datasetConfig}
    />
  );
}
