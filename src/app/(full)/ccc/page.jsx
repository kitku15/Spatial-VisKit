"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../../providers/viewerContext";

const CellCellCommunication = dynamic(
  () => import("../../../views/CellCellCommunication"),
  { ssr: false },
);

export default function Page() {
  const {
    meta,
    customColors,
    globalUpdateSignal,
    setHasUnappliedChildChanges,
    isReady,
  } = useViewer();
  if (!isReady) return <div className="p-6">Loading data from Zarr...</div>;
  return (
    <CellCellCommunication
      n={meta.appliedN}
      r={meta.appliedR}
      embedding={meta.appliedEmbedding}
      customColors={customColors}
      datasetConfig={meta.datasetConfig}
      globalUpdateSignal={globalUpdateSignal}
      setHasUnappliedChildChanges={setHasUnappliedChildChanges}
    />
  );
}
