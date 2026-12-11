"use client";

import dynamic from "next/dynamic";
import { useViewer } from "../../providers/viewerContext";

const ColorSettings = dynamic(() => import("../../views/ColorSettings"), {
  ssr: false,
});

export default function Page() {
  const { meta, customColors, setCustomColors } = useViewer();
  return (
    <ColorSettings
      customColors={customColors}
      setCustomColors={setCustomColors}
      datasetConfig={meta?.datasetConfig}
    />
  );
}
