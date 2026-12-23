"use client";

import { useMemo } from "react";
import { useDataset } from "../../providers/viewerContext";
import SpatialMapCanvas from "../spatial/SpatialMapCanvas";

export default function VitessceSignature({
  viewMode = "Spatial",
  onViewModeChange,
  selectedSlide = "All",
  selectedSample = "All",
  embedding = "obsm/X_umap",
  datasetConfig,
  overlayFeature, // { type: "signature" | "gene", value: "Sig_Inflammatory" | "IL6" }
}) {
  const { dataUrl, configB64 } = useDataset();

  const feature = useMemo(() => {
    if (!overlayFeature?.value) return null;
    const isSig = overlayFeature.type === "signature";
    return {
      type: isSig ? "obs" : "gene",
      name: overlayFeature.value,
      label: overlayFeature.value.replace(/^Sig_/, ""),
    };
  }, [overlayFeature]);

  if (!dataUrl || !datasetConfig || !feature) {
    return (
      <div className="p-4 text-xs text-textMuted">
        Select a gene signature or marker gene to visualize.
      </div>
    );
  }

  return (
    <SpatialMapCanvas
      dataUrl={dataUrl}
      configB64={configB64}
      slide={selectedSlide || "All"}
      sample={selectedSample || "All"}
      categoryCol={datasetConfig?.primary_annotation || ""}
      embedding={embedding || "obsm/X_umap"}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      feature={feature}
      title={
        overlayFeature.type === "signature"
          ? `Signature: ${feature.label}`
          : `Gene: ${feature.label}`
      }
      defaultColormap={0}
    />
  );
}
