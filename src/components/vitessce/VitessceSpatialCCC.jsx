"use client";

import { useDataset } from "../../providers/viewerContext";
import SpatialMapCanvas from "../spatial/SpatialMapCanvas";

export default function VitessceSpatialCCC({
  selectedSlide = "All",
  selectedSample = "All",
  selectedInteraction,
  ligand,
  receptor,
  datasetConfig,
  layoutMode = "vertical",
}) {
  const { dataUrl, configB64 } = useDataset();
  const isLR = Boolean(ligand && receptor);

  if (!selectedInteraction || !datasetConfig || !dataUrl) {
    return (
      <div className="p-6 text-xs text-textMuted">
        Select an interaction or NMF factor from the sidebar to visualize.
      </div>
    );
  }

  const scoreTitle = isLR
    ? `Interaction Score: ${selectedInteraction.replace("LR_", "")}`
    : `NMF Factor Score: ${selectedInteraction.replace("CCC_", "")}`;

  if (!isLR) {
    return (
      <SpatialMapCanvas
        dataUrl={dataUrl}
        configB64={configB64}
        slide={selectedSlide || "All"}
        sample={selectedSample || "All"}
        categoryCol={datasetConfig?.primary_annotation || ""}
        viewMode="Spatial"
        feature={{
          type: "obs",
          name: selectedInteraction,
          label: selectedInteraction.replace("CCC_", ""),
        }}
        title={scoreTitle}
        defaultColormap={0}
      />
    );
  }

  // LR pair: 3 synchronized spatial views (Interaction Score + Ligand RNA + Receptor RNA)
  const isHorizontal = layoutMode === "horizontal";

  return (
    <div
      className={`w-full h-full min-h-0 grid gap-2 p-2 bg-app ${
        isHorizontal ? "grid-cols-3 grid-rows-1" : "grid-cols-2 grid-rows-2"
      }`}
    >
      <div
        data-report-panel-label={scoreTitle}
        className={`min-h-0 rounded-lg border border-borderLight overflow-hidden shadow-sm ${
          isHorizontal ? "col-span-1" : "col-span-2"
        }`}
      >
        <SpatialMapCanvas
          dataUrl={dataUrl}
          configB64={configB64}
          slide={selectedSlide || "All"}
          sample={selectedSample || "All"}
          categoryCol={datasetConfig?.primary_annotation || ""}
          viewMode="Spatial"
          feature={{
            type: "obs",
            name: selectedInteraction,
            label: selectedInteraction.replace("LR_", ""),
          }}
          title={scoreTitle}
          compact={isHorizontal}
          defaultColormap={0}
          syncGroup="spatial-ccc-lr"
        />
      </div>

      <div
        data-report-panel-label={`Ligand: ${ligand}`}
        className="min-h-0 rounded-lg border border-borderLight overflow-hidden shadow-sm"
      >
        <SpatialMapCanvas
          dataUrl={dataUrl}
          configB64={configB64}
          slide={selectedSlide || "All"}
          sample={selectedSample || "All"}
          categoryCol={datasetConfig?.primary_annotation || ""}
          viewMode="Spatial"
          feature={{ type: "gene", name: ligand, label: ligand }}
          title={`Ligand: ${ligand}`}
          compact={true}
          defaultColormap={1}
          syncGroup="spatial-ccc-lr"
        />
      </div>

      <div
        data-report-panel-label={`Receptor: ${receptor}`}
        className="min-h-0 rounded-lg border border-borderLight overflow-hidden shadow-sm"
      >
        <SpatialMapCanvas
          dataUrl={dataUrl}
          configB64={configB64}
          slide={selectedSlide || "All"}
          sample={selectedSample || "All"}
          categoryCol={datasetConfig?.primary_annotation || ""}
          viewMode="Spatial"
          feature={{ type: "gene", name: receptor, label: receptor }}
          title={`Receptor: ${receptor}`}
          compact={true}
          defaultColormap={1}
          syncGroup="spatial-ccc-lr"
        />
      </div>
    </div>
  );
}
