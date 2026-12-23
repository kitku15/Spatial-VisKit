"use client";

import { useMemo } from "react";
import { useDataset } from "../../providers/viewerContext";
import SpatialMapCanvas from "../spatial/SpatialMapCanvas";

export default function VitessceSpatialStats({
  n,
  r,
  selectedSlide = "All",
  selectedSample = "All",
  activeCategory,
  customColors = {},
  datasetConfig,
  syncedClusters = null,
  syncedGene = null,
}) {
  const { dataUrl, configB64 } = useDataset();

  const internalColName = useMemo(() => {
    if (activeCategory === "MuSpAn ROI") return "muspan_region";
    const dynamicAnnotations = datasetConfig?.dynamic_annotations || [];
    const extraObsSets = datasetConfig?.extra_obs_sets || [];
    const dynamicAnn = dynamicAnnotations.find(
      (a) => a.name === activeCategory,
    );
    if (dynamicAnn) return `${dynamicAnn.prefix}_n${n}_r${r}`;
    const extra = extraObsSets.find((e) => e.name === activeCategory);
    return extra
      ? extra.path.replace("obs/", "")
      : datasetConfig?.primary_annotation || "";
  }, [activeCategory, n, r, datasetConfig]);

  const feature = useMemo(
    () =>
      syncedGene
        ? { type: "gene", name: syncedGene, label: syncedGene }
        : null,
    [syncedGene],
  );

  if (!dataUrl || !datasetConfig) {
    return (
      <div className="p-4 text-xs text-textMuted">
        Loading spatial verification map…
      </div>
    );
  }

  return (
    <SpatialMapCanvas
      dataUrl={dataUrl}
      configB64={configB64}
      slide={selectedSlide || "All"}
      sample={selectedSample || "All"}
      categoryCol={internalColName}
      viewMode="Spatial"
      customColors={customColors}
      isolatedClusters={
        Array.isArray(syncedClusters) && syncedClusters.length > 0
          ? syncedClusters
          : null
      }
      feature={feature}
      title={
        syncedGene
          ? `Moran's I Gene: ${syncedGene}`
          : activeCategory || "Tissue Map"
      }
    />
  );
}
