"use client";

import { useMemo } from "react";
import { Vitessce } from "vitessce";
import { API_BASE_URL } from "../../config/config";
import { resolveCategoryColor, hexToRgb } from "../../utils/colorUtils";
import { useDataset } from "../../providers/viewerContext";
import { useObsQuery, useGenesQuery } from "../../hooks/useDatasetQueries";
import {
  useSegmentationBudget,
  SegmentationBudgetBanner,
} from "../../hooks/useSegmentationBudget";

export default function VitessceTF({
  viewMode,
  selectedSlide,
  selectedSample,
  n,
  r,
  embedding,
  activeCategory,
  customColors = {},
  datasetConfig,
  syncedTf = null,
  syncedCluster = null,
  isolateCluster = false,
}) {
  const dynamicAnnotations = useMemo(
    () => datasetConfig?.dynamic_annotations || [],
    [datasetConfig],
  );
  const extraObsSets = useMemo(
    () => datasetConfig?.extra_obs_sets || [],
    [datasetConfig],
  );
  const spatialKey = datasetConfig?.spatial_key || "global";
  const dotSize = datasetConfig?.vitessce_dot_size || 2;

  const { dataUrl, configB64 } = useDataset();
  const zarrUrl = `${dataUrl}/${datasetConfig?.zarr_filename}`;

  const { data: obsData = null } = useObsQuery(dataUrl);
  const { data: genesData = null } = useGenesQuery(dataUrl);

  const tfZarrUrl = useMemo(() => {
    const tfFile = datasetConfig?.tf_zarr_filename;
    if (!tfFile) return zarrUrl;
    const useSeparate =
      Boolean(datasetConfig?.tf_in_separate_zarr) ||
      Boolean(
        genesData &&
        genesData.some((g) => g.source === "tf_zarr") &&
        !genesData.some(
          (g) =>
            g.source !== "tf_zarr" &&
            (g.type === "TF" || g.original.startsWith("TF_")),
        ),
      );
    return useSeparate ? `${dataUrl}/${tfFile}` : zarrUrl;
  }, [datasetConfig, genesData, dataUrl, zarrUrl]);

  const tfList = useMemo(() => {
    // When TFs live in a sibling TF Zarr (e.g. adata_*_tf_web.zarr), use the complete
    // tf_features list from /api/metadata so TFs also measured in the RNA panel (e.g. RUNX3)
    // are never dropped by /api/genes deduplication.
    if (
      datasetConfig?.tf_in_separate_zarr &&
      Array.isArray(datasetConfig?.tf_features) &&
      datasetConfig.tf_features.length > 0
    ) {
      return datasetConfig.tf_features;
    }
    if (!genesData) return null;
    return genesData
      .filter((g) => g.type === "TF" || g.original.startsWith("TF_"))
      .map((g) => g.original);
  }, [datasetConfig, genesData]);

  const internalColName = useMemo(() => {
    if (activeCategory === "MuSpAn ROI") return "muspan_region";
    const dynamicAnn = dynamicAnnotations.find(
      (a) => a.name === activeCategory,
    );
    if (dynamicAnn) return `${dynamicAnn.prefix}_n${n}_r${r}`;
    const extra = extraObsSets.find((e) => e.name === activeCategory);
    return extra ? extra.path.replace("obs/", "") : "";
  }, [activeCategory, n, r, dynamicAnnotations, extraObsSets]);

  const clusterLabels = useMemo(() => {
    if (activeCategory === "MuSpAn ROI") return ["In ROI", "Outside ROI"];
    if (!obsData || !internalColName || !obsData[internalColName]) return [];
    return Array.from(new Set(obsData[internalColName]))
      .filter((val) => val && val !== "nan" && val !== "None")
      .sort();
  }, [obsData, internalColName, activeCategory]);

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
    if (!datasetConfig || !dataUrl || !obsData || !tfList) return null;
    if (wantsPolygons && segBudget.isChecking) return null;

    const filterParams = new URLSearchParams({
      data_url: dataUrl,
      slide: slideVal,
      sample: sampleVal,
    });
    if (configB64) filterParams.set("config_b64", configB64);

    const embParams = new URLSearchParams(filterParams);
    embParams.set("embedding", embedding);

    const obsSetColor =
      clusterLabels.length > 0
        ? clusterLabels.map((label, i) => {
            if (activeCategory === "MuSpAn ROI") {
              if (label === "In ROI")
                return { path: [activeCategory, label], color: [255, 215, 0] };
              if (label === "Outside ROI")
                return { path: [activeCategory, label], color: [50, 50, 50] };
            }
            return {
              path: [activeCategory, label],
              color: hexToRgb(
                resolveCategoryColor(internalColName, label, customColors, i),
              ),
            };
          })
        : null;

    // Resolve optional cluster isolation
    let selectedLabels = clusterLabels;
    if (isolateCluster && syncedCluster && clusterLabels.length > 0) {
      const wanted = String(syncedCluster).trim().toLowerCase();
      const matched = clusterLabels.filter(
        (lbl) => String(lbl).trim().toLowerCase() === wanted,
      );
      if (matched.length > 0) selectedLabels = matched;
    }

    const obsSetSelection =
      selectedLabels.length > 0
        ? selectedLabels.map((label) => [activeCategory, label])
        : null;

    // Resolve syncedTf to exact feature name in tfList (e.g. "TF_ZNF740" or "ZNF740")
    let resolvedTf = null;
    if (syncedTf && tfList.length > 0) {
      const lower = String(syncedTf).trim().toLowerCase();
      resolvedTf =
        tfList.find(
          (t) => t.toLowerCase() === `tf_${lower}` || t.toLowerCase() === lower,
        ) || null;
    }

    const allObsSets = [
      ...dynamicAnnotations.map((ann) => {
        const pathSuffix =
          !n || n === "N/A" || !r || r === "N/A"
            ? ann.prefix
            : `${ann.prefix}_n${n}_r${r}`;
        return { name: ann.name, path: `obs/${pathSuffix}` };
      }),
      { name: "MuSpAn ROI", path: "obs/muspan_region" },
      ...extraObsSets,
    ];

    const activeObsSet = allObsSets.find((set) => set.name === activeCategory);
    const sortedObsSets = activeObsSet ? [activeObsSet] : [];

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
      {
        fileType: "obsSets.anndata.zarr",
        url: `${zarrUrl}/`,
        options: sortedObsSets,
        coordinationValues: { obsType: "cell" },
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
      {
        fileType: "obsFeatureMatrix.anndata.zarr",
        url: `${tfZarrUrl}/`,
        options: { path: "X" },
        coordinationValues: { obsType: "cell" },
      },
    ];

    const coordinationSpace = {
      embeddingType: {
        ET_MAIN: viewMode === "Spatial" ? "spatial_view" : "current_view",
      },

      // Auto-center cleanly on startup (null)
      spatialZoom: { SZ1: null },
      spatialTargetX: { STX1: null },
      spatialTargetY: { STY1: null },
      embeddingZoom: { EZ1: null },
      embeddingTargetX: { EX1: null },
      embeddingTargetY: { EY1: null },

      embeddingObsRadiusMode: { RM1: "manual" },
      embeddingObsRadius: { R1: dotSize },
      featureValueColormap: { CM1: "plasma" },
      featureSelection: { FS1: resolvedTf ? [resolvedTf] : null },

      obsColorEncoding: {
        OCE_LABELS: "cellSetSelection",
        OCE_TF: "geneSelection",
      },

      spatialSegmentationLayer: {
        SSL1: {
          visible: true,
          opacity: 0.9,
          radius: 1,
          stroked: false,
        },
      },
      featureFilter: { FF1: tfList },
    };

    if (obsSetColor) coordinationSpace.obsSetColor = { OSC1: obsSetColor };
    if (obsSetSelection) {
      coordinationSpace.obsSetSelection = { OSS1: obsSetSelection };
    }

    const sharedScopes = {
      embeddingType: "ET_MAIN",
      spatialZoom: "SZ1",
      spatialTargetX: "STX1",
      spatialTargetY: "STY1",
      embeddingZoom: "EZ1",
      embeddingTargetX: "EX1",
      embeddingTargetY: "EY1",
      spatialSegmentationLayer: "SSL1",
      embeddingObsRadiusMode: "RM1",
      embeddingObsRadius: "R1",
    };

    const scopesLabels = {
      ...sharedScopes,
      obsSetColor: "OSC1",
      obsSetSelection: "OSS1",
      obsColorEncoding: "OCE_LABELS",
    };

    const scopesTF = {
      ...sharedScopes,
      featureSelection: "FS1",
      featureValueColormap: "CM1",
      obsColorEncoding: "OCE_TF",
      ...(isolateCluster && obsSetSelection ? { obsSetSelection: "OSS1" } : {}),
    };

    const viewComponent =
      viewMode === "Spatial" && usePolygons ? "spatial" : "scatterplot";
    const syncUid = `tf-${resolvedTf || "none"}-${usePolygons ? "poly" : "pts"}-${isolateCluster ? selectedLabels.join(",") : "all"}`;

    return {
      version: "1.0.15",
      uid: syncUid,
      name: "TF Activity Viewer",
      initStrategy: "auto",
      datasets: [{ uid: "hybrid-tf-dataset", files }],
      coordinationSpace,
      layout: [
        {
          component: viewComponent,
          coordinationScopes: scopesLabels,
          x: 0,
          y: 6,
          w: 9,
          h: 6,
          props: { title: "Cell Labels" },
        },
        {
          component: "featureList",
          coordinationScopes: {
            featureSelection: "FS1",
            obsColorEncoding: "OCE_TF",
            featureFilter: "FF1",
          },
          x: 9,
          y: 0,
          w: 3,
          h: 6,
          props: { title: "TFs" },
        },
        {
          component: viewComponent,
          coordinationScopes: scopesTF,
          x: 0,
          y: 0,
          w: 9,
          h: 6,
          props: { title: "TF Activity" },
        },
        {
          component: "obsSets",
          coordinationScopes: {
            obsSetColor: "OSC1",
            obsSetSelection: "OSS1",
            obsColorEncoding: "OCE_LABELS",
          },
          x: 9,
          y: 6,
          w: 3,
          h: 6,
          props: { title: "Clusters" },
        },
      ],
    };
  }, [
    viewMode,
    n,
    r,
    embedding,
    clusterLabels,
    activeCategory,
    internalColName,
    datasetConfig,
    spatialKey,
    dataUrl,
    configB64,
    zarrUrl,
    tfZarrUrl,
    customColors,
    dotSize,
    dynamicAnnotations,
    extraObsSets,
    tfList,
    obsData,
    syncedTf,
    syncedCluster,
    isolateCluster,
    slideVal,
    sampleVal,
    isFiltered,
    apiOrigin,
    segmentationsFile,
    wantsPolygons,
    segBudget.isChecking,
    usePolygons,
  ]);

  if (!config)
    return (
      <div className="p-4 flex items-center justify-center h-full text-textMuted font-bold">
        Loading TF spatial data...
      </div>
    );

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
        {/* Allow config.uid (syncUid) changes to update Vitessce featureSelection & obsSetSelection */}
        <Vitessce
          key={`vitessce-tf-${viewMode}-${usePolygons ? "poly" : "pts"}-${selectedSlide}-${selectedSample}-${internalColName}`}
          config={config}
          theme="light"
        />
      </div>
    </div>
  );
}
