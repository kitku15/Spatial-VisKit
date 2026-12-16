"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../providers/viewerContext";

const CohortCompare = dynamic(() => import("../../views/CohortCompare"), {
  ssr: false,
});

export default function Page() {
  const { customColors } = useViewer();
  return <CohortCompare customColors={customColors} />;
}
