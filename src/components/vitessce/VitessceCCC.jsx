"use client";

import { useMemo } from "react";
import { useDataset } from "../../providers/viewerContext";
import SpatialMapCanvas from "../spatial/SpatialMapCanvas";

export default function VitessceCCC({
  embedding = "",
  viewMode = "Spatial",
  selectedSlide = "All",
  selectedSample = "All",
  selectedMicroenv = "All",
  cellColorMap = [],
  isolatedCluster = null,
  datasetConfig,
}) {
  const { dataUrl, configB64 } = useDataset();
  const primaryAnnotation =
    datasetConfig?.primary_annotation || "Final_Annotation";

  const explicitColorMap = useMemo(() => {
    const map = {};
    (cellColorMap || []).forEach((c) => {
      if (c?.name && c?.color) map[c.name] = c.color;
    });
    return map;
  }, [cellColorMap]);

  const isolatedClusters = useMemo(() => {
    if (
      isolatedCluster &&
      (cellColorMap || []).some((c) => c.name === isolatedCluster)
    ) {
      return [isolatedCluster];
    }
    return null;
  }, [isolatedCluster, cellColorMap]);

  if (!datasetConfig || !dataUrl) {
    return (
      <div className="p-4 text-xs text-textMuted">Loading spatial context…</div>
    );
  }

  return (
    <SpatialMapCanvas
      dataUrl={dataUrl}
      configB64={configB64}
      slide={selectedSlide || "All"}
      sample={selectedSample || "All"}
      microenv={selectedMicroenv || "All"}
      categoryCol={primaryAnnotation}
      embedding={embedding || "obsm/X_umap"}
      viewMode={viewMode}
      explicitColorMap={explicitColorMap}
      isolatedClusters={isolatedClusters}
      title={
        selectedMicroenv && selectedMicroenv !== "All"
          ? `Microenvironment ${selectedMicroenv}`
          : "Tissue Context"
      }
    />
  );
}
