"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../../providers/viewerContext";

const SignatureExplorer = dynamic(
  () => import("../../../views/SignatureExplorer"),
  { ssr: false },
);

export default function Page() {
  const { meta, customColors, isReady } = useViewer();
  if (!isReady) return <div className="p-6">Loading data from Zarr...</div>;
  return (
    <SignatureExplorer
      n={meta.appliedN}
      r={meta.appliedR}
      embedding={meta.appliedEmbedding}
      customColors={customColors}
      datasetConfig={meta.datasetConfig}
    />
  );
}
