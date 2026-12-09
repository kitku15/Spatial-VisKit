"use client";

import { useState, useEffect, useMemo } from "react";
import { Vitessce } from "vitessce";
import { API_BASE_URL, largeColorPalette } from "../../config/config";

const hexToRgb = (hex) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b];
};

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

  const dataUrl = new URLSearchParams(window.location.search)
    .get("data")
    ?.replace(/\/$/, "");

  const zarrUrl = `${dataUrl}/${datasetConfig?.zarr_filename}`;

  const [obsData, setObsData] = useState(null);
  const [tfList, setTfList] = useState(null);

  useEffect(() => {
    if (!dataUrl) return;
    const params = new URLSearchParams(window.location.search);
    const configB64 = params.get("config") || "";
    Promise.all([
      fetch(
        `${API_BASE_URL}/api/metadata?data_url=${encodeURIComponent(dataUrl)}&config_b64=${configB64}`,
      ).then((res) => (res.ok ? res.json() : Promise.reject(res))),
      fetch(
        `${API_BASE_URL}/api/obs?data_url=${encodeURIComponent(dataUrl)}`,
      ).then((res) => (res.ok ? res.json() : Promise.reject(res))),
      fetch(
        `${API_BASE_URL}/api/genes?data_url=${encodeURIComponent(dataUrl)}`,
      ).then((res) => (res.ok ? res.json() : Promise.reject(res))),
    ])
      .then(([, obs, genes]) => {
        setObsData(obs);
        // Extract only the TFs from the unified matrix to filter the list widget
        const tfs = genes
          .filter((g) => g.type === "TF" || g.original.startsWith("TF_"))
          .map((g) => g.original);
        setTfList(tfs);
      })
      .catch((err) =>
        console.warn("Failed to load TF metadata/obs/genes:", err),
      );
  }, [dataUrl]);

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
    if (!datasetConfig || !dataUrl || !obsData || !tfList) return null;

    const segmentationsFile =
      selectedSample !== "All"
        ? `${dataUrl}/aux_data/segmentations/segmentations_${selectedSample}.json`
        : selectedSlide !== "All"
          ? `${dataUrl}/aux_data/segmentations/segmentations_Slide_${selectedSlide}.json`
          : `${dataUrl}/aux_data/segmentations/segmentations.json`;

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
                customColors[label] ||
                  largeColorPalette[i % largeColorPalette.length],
              ),
            };
          })
        : null;

    const obsSetSelection =
      clusterLabels.length > 0
        ? clusterLabels.map((label) => [activeCategory, label])
        : null;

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

    const sampleSetName =
      extraObsSets.find((e) => e.path.toLowerCase().includes("sample"))?.name ||
      "Sample ID";
    const slideSetName =
      extraObsSets.find((e) => e.path.toLowerCase().includes("slide"))?.name ||
      "Slide ID";

    // EXPLICIT LOADERS: Maps exact pieces to exact Zarrs, preventing 'obs' errors in TF zarr
    const files = [
      // 1. Locations from Main Zarr
      {
        fileType: "obsLocations.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: `obsm/${spatialKey}` },
        coordinationValues: { obsType: "cell" },
      },
      // 2. Spatial Embedding from Main Zarr
      {
        fileType: "obsEmbedding.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: `obsm/${spatialKey}` },
        coordinationValues: { obsType: "cell", embeddingType: "spatial_view" },
      },
      // 3. UMAP Embedding from Main Zarr
      {
        fileType: "obsEmbedding.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: `obsm/${embedding}` },
        coordinationValues: { obsType: "cell", embeddingType: "current_view" },
      },
      // 4. Labels from Main Zarr
      {
        fileType: "obsSets.anndata.zarr",
        url: `${zarrUrl}/`,
        options: sortedObsSets,
        coordinationValues: { obsType: "cell" },
      },
      // 5. Segmentations from JSON
      {
        fileType: "obsSegmentations.json",
        url: segmentationsFile,
        coordinationValues: { obsType: "cell" },
      },
      // 6. TF Matrix from Main Zarr (Unified)
      {
        fileType: "obsFeatureMatrix.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: "X" },
        coordinationValues: { obsType: "cell" },
      },
    ];

    const coordinationSpace = {
      embeddingType: {
        ET_MAIN: viewMode === "Spatial" ? "spatial_view" : "current_view",
      },

      // Enforce sync between the two views by defining shared zoom/target scopes
      spatialZoom: { SZ1: -2 },
      spatialTargetX: { STX1: 0 },
      spatialTargetY: { STY1: 0 },
      embeddingZoom: { EZ1: 0 },
      embeddingTargetX: { EX1: 0 },
      embeddingTargetY: { EY1: 0 },

      embeddingObsRadiusMode: { RM1: "manual" },
      embeddingObsRadius: { R1: dotSize },
      featureValueColormap: { CM1: "plasma" },

      // Tells the Left Panel to color by Labels, and the Right Panel to color by TFs
      obsColorEncoding: {
        OCE_LABELS: "cellSetSelection",
        OCE_TF: "geneSelection",
      },

      spatialPointLayer: { SPL1: { visible: true, opacity: 0, radius: 0 } },
      spatialSegmentationLayer: {
        SSL1: {
          visible: true,
          opacity: 0.8,
          radius: 1,
          stroked: true,
          strokedColor: [100, 100, 100],
        },
      },
      obsSetFilter: {
        OSF1:
          selectedSample !== "All"
            ? [[sampleSetName, selectedSample]]
            : selectedSlide !== "All"
              ? [[slideSetName, selectedSlide]]
              : null,
      },
      featureFilter: { FF1: tfList }, // Tell Vitessce to hide everything but TFs
    };

    if (obsSetColor) coordinationSpace.obsSetColor = { OSC1: obsSetColor };
    if (obsSetSelection)
      coordinationSpace.obsSetSelection = { OSS1: obsSetSelection };

    const sharedScopes = {
      embeddingType: "ET_MAIN",
      spatialZoom: "SZ1",
      spatialTargetX: "STX1",
      spatialTargetY: "STY1",
      embeddingZoom: "EZ1",
      embeddingTargetX: "EX1",
      embeddingTargetY: "EY1",
      spatialPointLayer: "SPL1",
      spatialSegmentationLayer: "SSL1",
      embeddingObsRadiusMode: "RM1",
      embeddingObsRadius: "R1",
      obsSetFilter: "OSF1",
    };

    // Scopes for the Left Panel (Labels)
    const scopesLabels = {
      ...sharedScopes,
      obsSetColor: "OSC1",
      obsSetSelection: "OSS1",
      obsColorEncoding: "OCE_LABELS",
    };

    // Scopes for the Right Panel (TF Matrix)
    const scopesTF = {
      ...sharedScopes,
      featureValueColormap: "CM1",
      obsColorEncoding: "OCE_TF",
    };

    const viewComponent = viewMode === "Spatial" ? "spatial" : "scatterplot";

    return {
      version: "1.0.15",
      name: "TF Activity Viewer",
      initStrategy: "auto",
      datasets: [{ uid: "hybrid-tf-dataset", files: files }],
      coordinationSpace,
      layout: [
        // Top Left: Cell Labels Plot
        {
          component: viewComponent,
          coordinationScopes: scopesLabels,
          x: 0,
          y: 6,
          w: 9,
          h: 6,
          props: { title: "Cell Labels" },
        },
        // Top Right: TFs Search List (Filtered to only show TFs!)
        {
          component: "featureList",
          coordinationScopes: {
            obsColorEncoding: "OCE_TF",
            featureFilter: "FF1",
          },
          x: 9,
          y: 0,
          w: 3,
          h: 6,
          props: { title: "TFs" },
        },
        // Bottom Left: TF Activity Plot
        {
          component: viewComponent,
          coordinationScopes: scopesTF,
          x: 0,
          y: 0,
          w: 9,
          h: 6,
          props: { title: "TF Activity" },
        },
        // Bottom Right: Clusters List
        {
          component: "obsSets",
          coordinationScopes: {
            obsSetColor: "OSC1",
            obsSetSelection: "OSS1",
            obsColorEncoding: "OCE_LABELS",
            obsSetFilter: "OSF1",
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
    selectedSlide,
    selectedSample,
    n,
    r,
    embedding,
    clusterLabels,
    activeCategory,
    datasetConfig,
    spatialKey,
    dataUrl,
    zarrUrl,
    customColors,
    dotSize,
    dynamicAnnotations,
    extraObsSets,
    tfList,
    obsData,
  ]);

  if (!config)
    return (
      <div className="p-4 flex items-center justify-center h-full text-textMuted font-bold">
        Loading TF spatial data...
      </div>
    );

  return (
    <div className="w-full h-full relative border border-borderLight rounded overflow-hidden bg-panel">
      <Vitessce
        key={`vitessce-tf-${viewMode}-${selectedSlide}-${selectedSample}-${internalColName}`}
        config={config}
        theme="light"
      />
    </div>
  );
}
