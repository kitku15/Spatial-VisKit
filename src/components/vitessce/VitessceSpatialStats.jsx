"use client";

import { useMemo } from "react";
import { Vitessce } from "vitessce";
import { API_BASE_URL } from "../../config/config";
import { resolveCategoryColor, hexToRgb } from "../../utils/colorUtils";
import { useDataset } from "../../providers/viewerContext";
import { useObsQuery } from "../../hooks/useDatasetQueries";

export default function VitessceSpatialStats({
  n,
  r,
  selectedSlide,
  selectedSample,
  activeCategory,
  customColors = {},
  datasetConfig,
  syncedClusters = null,
  syncedGene = null,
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

  const { dataUrl, configB64 } = useDataset();
  const zarrUrl = `${dataUrl}/${datasetConfig?.zarr_filename}`;

  const { data: obsData = null } = useObsQuery(dataUrl);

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

  const config = useMemo(() => {
    if (clusterLabels.length === 0 || !dataUrl) return null;

    const spatialEmbeddingKey = `obsm/${spatialKey}`;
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

    const segmentationsFile =
      sampleVal !== "All"
        ? `${dataUrl}/aux_data/segmentations/segmentations_${sampleVal}.json`
        : slideVal !== "All"
          ? `${apiOrigin}/api/vitessce/obs_segmentations.json?${filterParams.toString()}`
          : `${dataUrl}/aux_data/segmentations/segmentations.json`;

    const obsSetColor = clusterLabels.map((label, i) => {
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
    });

    // Resolve synced cluster subset (if any), falling back to all clusters
    let selectedLabels = clusterLabels;
    if (Array.isArray(syncedClusters) && syncedClusters.length > 0) {
      const wanted = new Set(
        syncedClusters.map((c) =>
          String(c)
            .replace(/^Cluster\s+/i, "")
            .replace(/^Cl\s+/i, "")
            .trim()
            .toLowerCase(),
        ),
      );
      const matched = clusterLabels.filter((lbl) =>
        wanted.has(String(lbl).trim().toLowerCase()),
      );
      if (matched.length > 0) selectedLabels = matched;
    }

    const obsSetSelection = selectedLabels.map((label) => [
      activeCategory,
      label,
    ]);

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
      {
        fileType: "obsSets.anndata.zarr",
        url: `${zarrUrl}/`,
        options: sortedObsSets,
        coordinationValues: { obsType: "cell" },
      },
      {
        fileType: "obsFeatureMatrix.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: "X" },
        coordinationValues: { obsType: "cell" },
      },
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
            options: { path: spatialEmbeddingKey },
            coordinationValues: { obsType: "cell" },
          },
      {
        fileType: "obsSegmentations.json",
        url: segmentationsFile,
        coordinationValues: { obsType: "cell" },
      },
    ];

    const syncUid = `stats-${syncedGene || "none"}-${selectedLabels.join(",")}`;

    return {
      version: "1.0.15",
      uid: syncUid,
      name: "Spatial Stats Focus",
      initStrategy: "auto",
      datasets: [{ uid: "spatial-stats-dataset", files }],
      coordinationSpace: {
        embeddingType: { ET1: "spatial_view" },
        obsSetColor: { OSC1: obsSetColor },
        obsSetSelection: { OSS1: obsSetSelection },
        obsColorEncoding: {
          OCE1: syncedGene ? "geneSelection" : "cellSetSelection",
        },
        featureSelection: { FS1: syncedGene ? [syncedGene] : null },
        spatialZoom: { SZ1: null },
        spatialTargetX: { STX1: null },
        spatialTargetY: { STY1: null },
        spatialSegmentationLayer: {
          SSL1: {
            visible: true,
            opacity: 0.9,
            radius: 1,
            stroked: false,
          },
        },
      },
      layout: [
        {
          component: "spatial",
          coordinationScopes: {
            spatialSegmentationLayer: "SSL1",
            spatialZoom: "SZ1",
            spatialTargetX: "STX1",
            spatialTargetY: "STY1",
            obsSetColor: "OSC1",
            obsColorEncoding: "OCE1",
            obsSetSelection: "OSS1",
            featureSelection: "FS1",
          },
          x: 0,
          y: 0,
          w: 9,
          h: 12,
        },
        {
          component: "obsSets",
          coordinationScopes: {
            obsSetColor: "OSC1",
            obsSetSelection: "OSS1",
            obsColorEncoding: "OCE1",
          },
          x: 9,
          y: 0,
          w: 3,
          h: 6,
        },
        {
          component: "featureList",
          coordinationScopes: {
            featureSelection: "FS1",
            obsColorEncoding: "OCE1",
          },
          x: 9,
          y: 6,
          w: 3,
          h: 6,
        },
      ],
    };
  }, [
    n,
    r,
    selectedSlide,
    selectedSample,
    clusterLabels,
    activeCategory,
    internalColName,
    customColors,
    dynamicAnnotations,
    extraObsSets,
    spatialKey,
    dataUrl,
    configB64,
    zarrUrl,
    syncedClusters,
    syncedGene,
  ]);

  if (!config)
    return (
      <div className="p-4 flex items-center justify-center h-full text-textMuted font-bold">
        Loading spatial data...
      </div>
    );

  return (
    <div className="w-full h-full relative border border-borderLight rounded overflow-hidden bg-panel">
      {/* Keep syncedClusters/syncedGene out of `key` + disable uid remount so plot clicks update WebGL in-place */}
      <Vitessce
        key={`vitessce-stats-${internalColName}-${selectedSlide}-${selectedSample}-${activeCategory}`}
        config={config}
        theme="light"
        remountOnUidChange={false}
      />
    </div>
  );
}
