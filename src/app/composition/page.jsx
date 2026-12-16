"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../providers/viewerContext";

const CompositionAnalysis = dynamic(
  () => import("../../views/CompositionAnalysis"),
  { ssr: false },
);

export default function Page() {
  const { customColors } = useViewer();
  return <CompositionAnalysis customColors={customColors} />;
}
