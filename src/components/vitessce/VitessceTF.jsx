"use client";

import { useMemo } from "react";
import { useDataset } from "../../providers/viewerContext";
import SpatialMapCanvas from "../spatial/SpatialMapCanvas";

export default function VitessceTF({
  viewMode = "Spatial",
  onViewModeChange,
  selectedSlide = "All",
  selectedSample = "All",
  n,
  r,
  embedding = "obsm/X_umap",
  activeCategory,
  customColors = {},
  datasetConfig,
  syncedTf = null,
  syncedCluster = null,
  isolateCluster = false,
}) {
  const { dataUrl, configB64 } = useDataset();

  const internalColName = useMemo(() => {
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
      syncedTf
        ? {
            type: "tf",
            name: syncedTf,
            label: syncedTf.replace(/^TF_/, ""),
          }
        : null,
    [syncedTf],
  );

  const isolatedClusters = useMemo(() => {
    if (syncedCluster && (isolateCluster || !syncedTf)) {
      return [syncedCluster];
    }
    return null;
  }, [syncedCluster, isolateCluster, syncedTf]);

  if (!dataUrl || !datasetConfig) {
    return (
      <div className="p-4 text-xs text-textMuted">
        Loading TF spatial map…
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
      embedding={embedding || "obsm/X_umap"}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      customColors={customColors}
      isolatedClusters={isolatedClusters}
      feature={feature}
      title={
        syncedTf
          ? `TF Activity: ${syncedTf.replace(/^TF_/, "")}`
          : activeCategory || "Cell Types"
      }
      defaultColormap={0}
    />
  );
}
