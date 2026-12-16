"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../../providers/viewerContext";

const DEAnalysis = dynamic(() => import("../../../views/DEAnalysis"), {
  ssr: false,
});

export default function Page() {
  const { customColors } = useViewer();
  return <DEAnalysis customColors={customColors} />;
}
