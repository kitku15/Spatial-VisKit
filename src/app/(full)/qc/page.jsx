"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../../providers/viewerContext";

const QualityControl = dynamic(() => import("../../../views/QualityControl"), {
  ssr: false,
});

export default function Page() {
  const { meta, customColors } = useViewer();
  return (
    <QualityControl
      n={meta.appliedN}
      r={meta.appliedR}
      embedding={meta.appliedEmbedding}
      customColors={customColors}
    />
  );
}
