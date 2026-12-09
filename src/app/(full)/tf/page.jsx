"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../../providers/viewerContext";

const TranscriptionFactor = dynamic(
  () => import("../../../views/TranscriptionFactor"),
  { ssr: false },
);

export default function Page() {
  const { meta, customColors, isReady } = useViewer();
  if (!isReady) return <div className="p-6">Loading data from Zarr...</div>;
  return (
    <TranscriptionFactor
      n={meta.appliedN}
      r={meta.appliedR}
      embedding={meta.appliedEmbedding}
      customColors={customColors}
      datasetConfig={meta.datasetConfig}
    />
  );
}
