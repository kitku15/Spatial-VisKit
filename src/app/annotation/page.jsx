"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../providers/viewerContext";

const CellTypeAnnotation = dynamic(
  () => import("../../views/CellTypeAnnotation"),
  { ssr: false },
);

export default function Page() {
  const { meta, customColors } = useViewer();
  if (!meta.datasetConfig)
    return <div className="p-6">Loading metadata...</div>;
  return (
    <CellTypeAnnotation
      availableColumns={meta.allColumns}
      datasetConfig={meta.datasetConfig}
      customColors={customColors}
    />
  );
}
