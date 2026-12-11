"use client";

import { useMemo } from "react";
import { Vitessce } from "vitessce";
import { API_BASE_URL } from "../../config/config";
import { useDataset } from "../../providers/viewerContext";

export default function VitessceSpatialCCC({
  selectedSlide,
  selectedSample,
  selectedInteraction,
  ligand,
  receptor,
  datasetConfig,
  layoutMode,
}) {
  const spatialKey = datasetConfig?.spatial_key || "global";
  const { dataUrl, configB64 } = useDataset();
  const zarrUrl = `${dataUrl}/${datasetConfig?.zarr_filename}`;
  const isLR = Boolean(ligand && receptor);

  const config = useMemo(() => {
    if (!selectedInteraction || !datasetConfig || !dataUrl) return null;

    const slideVal = selectedSlide || "All";
    const sampleVal = selectedSample || "All";
    const isFiltered = slideVal !== "All" || sampleVal !== "All";
    const apiOrigin =
      API_BASE_URL ||
      (typeof window !== "undefined" ? window.location.origin : "");

    const filterParams = new URLSearchParams({
      data_url: dataUrl,
      slide: slideVal,
      sample: sampleVal,
    });
    if (configB64) filterParams.set("config_b64", configB64);

    const embeddingKey = `obsm/${spatialKey}`;
    const segmentationsFile =
      sampleVal !== "All"
        ? `${dataUrl}/aux_data/segmentations/segmentations_${sampleVal}.json`
        : slideVal !== "All"
          ? `${apiOrigin}/api/vitessce/obs_segmentations.json?${filterParams.toString()}`
          : `${dataUrl}/aux_data/segmentations/segmentations.json`;

    const obsLocationsFile = isFiltered
      ? {
          fileType: "obsLocations.csv",
          url: `${apiOrigin}/api/vitessce/obs_locations.csv?${filterParams.toString()}`,
          options: {
            obsIndex: "obs_id",
            obsLocations: ["x", "y"],
          },
          coordinationValues: { obsType: "cell" },
        }
      : {
          fileType: "obsLocations.anndata.zarr",
          url: `${zarrUrl}/`,
          options: { path: embeddingKey },
          coordinationValues: { obsType: "cell" },
        };

    const filesScore = [
      obsLocationsFile,
      {
        fileType: "anndata.zarr",
        url: `${zarrUrl}/`,
        options: {
          obsFeatureColumns: [{ path: `obs/${selectedInteraction}` }],
        },
        coordinationValues: { obsType: "cell" },
      },
      {
        fileType: "obsSegmentations.json",
        url: segmentationsFile,
        coordinationValues: { obsType: "cell" },
      },
    ];

    const filesGene = [
      obsLocationsFile,
      {
        fileType: "obsFeatureMatrix.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: "X" },
        coordinationValues: { obsType: "cell" },
      },
      {
        fileType: "obsSegmentations.json",
        url: segmentationsFile,
        coordinationValues: { obsType: "cell" },
      },
    ];

    const coordinationSpace = {
      dataset: {
        DS_SCORE: "dataset-score",
        DS_GENE: "dataset-gene",
      },
      embeddingType: { ET1: "current_view" },
      featureSelection: {
        FS_SCORE: [selectedInteraction],
      },
      obsColorEncoding: {
        OCE_SCORE: "geneSelection",
        OCE_LIGAND: "geneSelection",
        OCE_RECEPTOR: "geneSelection",
      },
      featureValueColormap: {
        CM_SCORE: "plasma",
        CM_LIGAND: "viridis",
        CM_RECEPTOR: "viridis",
      },
      featureValueColormapRange: {
        FVR_SCORE: [0.0, 1.0],
        FVR_LIGAND: [0.0, 1.0],
        FVR_RECEPTOR: [0.0, 1.0],
      },
      spatialSegmentationLayer: {
        SSL_SCORE: {
          opacity: 0.9,
          radius: 1,
          visible: true,
          stroked: false,
        },
        SSL_LIGAND: {
          opacity: 0.9,
          radius: 1,
          visible: true,
          stroked: false,
        },
        SSL_RECEPTOR: {
          opacity: 0.9,
          radius: 1,
          visible: true,
          stroked: false,
        },
      },
      spatialZoom: { SZ1: null },
      spatialTargetX: { STX1: null },
      spatialTargetY: { STY1: null },
    };

    if (isLR) {
      coordinationSpace.featureSelection.FS_LIGAND = [ligand];
      coordinationSpace.featureSelection.FS_RECEPTOR = [receptor];
    }

    const scoreScopes = {
      dataset: "DS_SCORE",
      spatialSegmentationLayer: "SSL_SCORE",
      featureSelection: "FS_SCORE",
      obsColorEncoding: "OCE_SCORE",
      featureValueColormap: "CM_SCORE",
      featureValueColormapRange: "FVR_SCORE",
      spatialZoom: "SZ1",
      spatialTargetX: "STX1",
      spatialTargetY: "STY1",
    };

    const ligandScopes = isLR
      ? {
          dataset: "DS_GENE",
          spatialSegmentationLayer: "SSL_LIGAND",
          featureSelection: "FS_LIGAND",
          obsColorEncoding: "OCE_LIGAND",
          featureValueColormap: "CM_LIGAND",
          featureValueColormapRange: "FVR_LIGAND",
          spatialZoom: "SZ1",
          spatialTargetX: "STX1",
          spatialTargetY: "STY1",
        }
      : null;

    const receptorScopes = isLR
      ? {
          dataset: "DS_GENE",
          spatialSegmentationLayer: "SSL_RECEPTOR",
          featureSelection: "FS_RECEPTOR",
          obsColorEncoding: "OCE_RECEPTOR",
          featureValueColormap: "CM_RECEPTOR",
          featureValueColormapRange: "FVR_RECEPTOR",
          spatialZoom: "SZ1",
          spatialTargetX: "STX1",
          spatialTargetY: "STY1",
        }
      : null;

    const layout = [];

    // 2. BUILD THE GRID DYNAMICALLY BASED ON LAYOUT MODE
    if (isLR) {
      if (layoutMode === "horizontal") {
        // Original layout: Top Interaction, Bottom Left Ligand, Bottom Right Receptor
        layout.push({
          component: "spatial",
          coordinationScopes: scoreScopes,
          x: 0,
          y: 0,
          w: 12,
          h: 6,
          props: {
            title: `Interaction Score: ${selectedInteraction.replace("LR_", "")}`,
          },
        });
        layout.push({
          component: "spatial",
          coordinationScopes: ligandScopes,
          x: 0,
          y: 6,
          w: 6,
          h: 6,
          props: { title: `Ligand Expression: ${ligand}` },
        });
        layout.push({
          component: "spatial",
          coordinationScopes: receptorScopes,
          x: 6,
          y: 6,
          w: 6,
          h: 6,
          props: { title: `Receptor Expression: ${receptor}` },
        });
      } else {
        // New layout: Left Interaction, Top Right Ligand, Bottom Right Receptor
        layout.push({
          component: "spatial",
          coordinationScopes: scoreScopes,
          x: 0,
          y: 0,
          w: 6,
          h: 12,
          props: {
            title: `Interaction Score: ${selectedInteraction.replace("LR_", "")}`,
          },
        });
        layout.push({
          component: "spatial",
          coordinationScopes: ligandScopes,
          x: 6,
          y: 0,
          w: 6,
          h: 6,
          props: { title: `Ligand Expression: ${ligand}` },
        });
        layout.push({
          component: "spatial",
          coordinationScopes: receptorScopes,
          x: 6,
          y: 6,
          w: 6,
          h: 6,
          props: { title: `Receptor Expression: ${receptor}` },
        });
      }
    } else {
      // NMF condition (single big screen)
      layout.push({
        component: "spatial",
        coordinationScopes: scoreScopes,
        x: 0,
        y: 0,
        w: 12,
        h: 12,
        props: {
          title: `NMF Factor Score: ${selectedInteraction.replace("CCC_", "")}`,
        },
      });
    }

    return {
      version: "1.0.15",
      name: "Spatial CCC Viewer",
      initStrategy: "auto",
      datasets: [
        { uid: "dataset-score", files: filesScore },
        { uid: "dataset-gene", files: filesGene },
      ],
      coordinationSpace,
      layout,
    };
  }, [
    selectedSlide,
    selectedSample,
    selectedInteraction,
    ligand,
    receptor,
    datasetConfig,
    spatialKey,
    dataUrl,
    configB64,
    zarrUrl,
    layoutMode,
    isLR,
  ]);

  if (!config)
    return <div className="p-4 text-textMuted">Loading visualization...</div>;

  return (
    <div className="w-full h-full relative">
      <Vitessce
        key={`vitessce-spatial-ccc-${selectedSlide}-${selectedSample}-${selectedInteraction}`}
        config={config}
        theme="light"
      />
    </div>
  );
}
