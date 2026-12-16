"use client";

import { useMemo } from "react";
import { Vitessce } from "vitessce";
import { API_BASE_URL } from "../../config/config";
import { useDataset } from "../../providers/viewerContext";
import { useGenesQuery } from "../../hooks/useDatasetQueries";
import {
  useSegmentationBudget,
  SegmentationBudgetBanner,
} from "../../hooks/useSegmentationBudget";

export default function VitessceSignature({
  viewMode,
  selectedSlide,
  selectedSample,
  embedding,
  datasetConfig,
  overlayFeature, // { type: "signature" | "gene", value: "Sig_Inflammatory" | "IL6" }
}) {
  const spatialKey = datasetConfig?.spatial_key || "global";
  const dotSize = datasetConfig?.vitessce_dot_size || 2;

  const { dataUrl, configB64 } = useDataset();
  const zarrUrl = `${dataUrl}/${datasetConfig?.zarr_filename}`;
  const { data: genesData = null } = useGenesQuery(dataUrl);

  const geneNameSet = useMemo(() => {
    const s = new Set();
    (genesData || []).forEach((g) => s.add(g.original));
    return s;
  }, [genesData]);

  const obsColSet = useMemo(
    () => new Set(datasetConfig?.obs_columns || []),
    [datasetConfig],
  );

  const slideVal = selectedSlide || "All";
  const sampleVal = selectedSample || "All";
  const isFiltered = slideVal !== "All" || sampleVal !== "All";
  const apiOrigin =
    API_BASE_URL ||
    (typeof window !== "undefined" ? window.location.origin : "");

  const segmentationsFile = useMemo(() => {
    if (!dataUrl) return "";
    const fp = new URLSearchParams({
      data_url: dataUrl,
      slide: slideVal,
      sample: sampleVal,
    });
    if (configB64) fp.set("config_b64", configB64);
    return sampleVal !== "All"
      ? `${dataUrl}/aux_data/segmentations/segmentations_${sampleVal}.json`
      : slideVal !== "All"
        ? `${apiOrigin}/api/vitessce/obs_segmentations.json?${fp.toString()}`
        : `${dataUrl}/aux_data/segmentations/segmentations.json`;
  }, [dataUrl, slideVal, sampleVal, configB64, apiOrigin]);

  const wantsPolygons =
    viewMode === "Spatial" && (datasetConfig?.has_segmentations ?? true);
  const segBudget = useSegmentationBudget(segmentationsFile, {
    enabled: wantsPolygons,
    nCells: datasetConfig?.n_cells || 0,
    isUnfiltered: !isFiltered,
  });
  const usePolygons = wantsPolygons && segBudget.allowPolygons;

  const config = useMemo(() => {
    if (!datasetConfig || !dataUrl || !overlayFeature?.value) return null;
    if (wantsPolygons && segBudget.isChecking) return null;

    const filterParams = new URLSearchParams({
      data_url: dataUrl,
      slide: slideVal,
      sample: sampleVal,
    });
    if (configB64) filterParams.set("config_b64", configB64);

    const embParams = new URLSearchParams(filterParams);
    embParams.set("embedding", embedding);

    const coordinationSpace = {
      embeddingType: {
        ET_MAIN: viewMode === "Spatial" ? "spatial_view" : "current_view",
      },
      embeddingObsRadiusMode: { RM1: "manual" },
      embeddingObsRadius: { R1: dotSize },
      featureValueColormap: { CM1: "viridis" },

      // Force Vitessce to color by the selected feature
      obsColorEncoding: { OCE1: "geneSelection" },
      featureSelection: { FS1: [overlayFeature.value] },

      spatialSegmentationLayer: {
        SSL1: {
          visible: true,
          opacity: 0.9,
          radius: 1,
          stroked: false,
        },
      },
    };

    const sharedScopes = {
      embeddingType: "ET_MAIN",
      embeddingObsRadiusMode: "RM1",
      embeddingObsRadius: "R1",
      featureValueColormap: "CM1",
      obsColorEncoding: "OCE1",
      featureSelection: "FS1",
      spatialSegmentationLayer: "SSL1",
    };

    const files = [
      isFiltered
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
            options: { path: `obsm/${spatialKey}` },
            coordinationValues: { obsType: "cell" },
          },
      isFiltered
        ? {
            fileType: "obsEmbedding.csv",
            url: `${apiOrigin}/api/vitessce/obs_embedding.csv?${embParams.toString()}`,
            options: {
              obsIndex: "obs_id",
              obsEmbedding: ["umap_x", "umap_y"],
            },
            coordinationValues: {
              obsType: "cell",
              embeddingType: "current_view",
            },
          }
        : {
            fileType: "obsEmbedding.anndata.zarr",
            url: `${zarrUrl}/`,
            options: { path: `obsm/${embedding}` },
            coordinationValues: {
              obsType: "cell",
              embeddingType: "current_view",
            },
          },
      ...(usePolygons
        ? [
            {
              fileType: "obsSegmentations.json",
              url: segmentationsFile,
              coordinationValues: { obsType: "cell" },
            },
          ]
        : viewMode === "Spatial"
          ? [
              isFiltered
                ? {
                    fileType: "obsEmbedding.csv",
                    url: `${apiOrigin}/api/vitessce/obs_locations.csv?${filterParams.toString()}`,
                    options: {
                      obsIndex: "obs_id",
                      obsEmbedding: ["x", "y"],
                    },
                    coordinationValues: {
                      obsType: "cell",
                      embeddingType: "spatial_view",
                    },
                  }
                : {
                    fileType: "obsEmbedding.anndata.zarr",
                    url: `${zarrUrl}/`,
                    options: { path: `obsm/${spatialKey}` },
                    coordinationValues: {
                      obsType: "cell",
                      embeddingType: "spatial_view",
                    },
                  },
            ]
          : []),
      overlayFeature.type === "signature" &&
      !geneNameSet.has(overlayFeature.value) &&
      obsColSet.has(overlayFeature.value)
        ? {
            fileType: "anndata.zarr",
            url: `${zarrUrl}/`,
            options: {
              obsFeatureColumns: [{ path: `obs/${overlayFeature.value}` }],
            },
            coordinationValues: { obsType: "cell" },
          }
        : {
            fileType: "obsFeatureMatrix.anndata.zarr",
            url: `${zarrUrl}/`,
            options: { path: "X" },
            coordinationValues: { obsType: "cell" },
          },
    ];

    const layout = [];

    // Clean, isolated layout tailored for UMAP vs Spatial.
    // Removed Vitessce featureList because we built the React Signature Inspector!
    if (viewMode === "UMAP") {
      layout.push({
        component: "scatterplot",
        coordinationScopes: sharedScopes,
        x: 0,
        y: 0,
        w: 12,
        h: 12,
        props: { title: "UMAP" },
      });
    } else if (usePolygons) {
      layout.push({
        component: "spatial",
        coordinationScopes: sharedScopes,
        x: 0,
        y: 0,
        w: 9,
        h: 12,
        props: { title: "Spatial (Segmentations)" },
      });
      layout.push({
        component: "layerController",
        coordinationScopes: sharedScopes,
        x: 9,
        y: 0,
        w: 3,
        h: 12,
        props: { title: "Layers" },
      });
    } else {
      layout.push({
        component: "scatterplot",
        coordinationScopes: sharedScopes,
        x: 0,
        y: 0,
        w: 12,
        h: 12,
        props: { title: "Spatial (Centroids)" },
      });
    }

    return {
      version: "1.0.15",
      name: "Signature Viewer",
      initStrategy: "auto",
      datasets: [{ uid: "signature-dataset", files }],
      coordinationSpace,
      layout,
    };
  }, [
    viewMode,
    slideVal,
    sampleVal,
    isFiltered,
    apiOrigin,
    segmentationsFile,
    wantsPolygons,
    segBudget.isChecking,
    usePolygons,
    embedding,
    spatialKey,
    dataUrl,
    configB64,
    zarrUrl,
    dotSize,
    overlayFeature,
    datasetConfig,
    geneNameSet,
    obsColSet,
  ]);

  if (!config) {
    return (
      <div className="p-4 flex items-center justify-center h-full text-textMuted font-bold">
        Loading spatial data...
      </div>
    );
  }

  return (
    <div className="w-full h-full relative border border-borderLight rounded overflow-hidden bg-panel flex flex-col">
      {wantsPolygons && segBudget.exceedsBudget && !segBudget.forceLoad && (
        <SegmentationBudgetBanner
          fileSizeMB={segBudget.fileSizeMB}
          budgetMB={segBudget.budgetMB}
          onForceLoad={segBudget.triggerForceLoad}
          hint="Select a specific Sample for cell polygons"
        />
      )}
      <div className="flex-1 relative min-h-0">
        {/* The Key prop forces a clean Vitessce reboot when swapping from Signatures (obs) to Genes (X) */}
        <Vitessce
          key={`vitessce-sig-${viewMode}-${usePolygons ? "poly" : "pts"}-${selectedSlide}-${selectedSample}-${overlayFeature.type}-${overlayFeature.value}`}
          config={config}
          theme="light"
        />
      </div>
    </div>
  );
}
