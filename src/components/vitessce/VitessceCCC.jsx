"use client";

import { useMemo } from "react";
import { Vitessce } from "vitessce";
import { useDataset } from "../../providers/viewerContext";

const hexToRgb = (hex) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b];
};

export default function VitessceCCC({
  n,
  r,
  embedding = "",
  viewMode = "Spatial",
  selectedMicroenv,
  cellColorMap,
  isolatedCluster = null,
  datasetConfig,
}) {
  const spatialKey = datasetConfig?.spatial_key || "global";
  const dotSize = datasetConfig?.vitessce_dot_size || 2;
  const primaryAnnotation =
    datasetConfig?.primary_annotation || "Final_Annotation";
  const { dataUrl } = useDataset();
  const zarrUrl = `${dataUrl}/${datasetConfig?.zarr_filename}`;

  // Resolve a valid UMAP/embedding key from obsm_keys so datasets without plain obsm/X_umap work
  const resolvedEmbedding = useMemo(() => {
    const clean = embedding ? embedding.replace(/^obsm\//, "") : "";
    const obsmKeys = datasetConfig?.obsm_keys || [];
    if (clean && (obsmKeys.length === 0 || obsmKeys.includes(clean))) {
      return clean;
    }
    const umapFallback = obsmKeys.find((k) =>
      String(k).toLowerCase().includes("umap"),
    );
    return umapFallback || clean || "X_umap";
  }, [embedding, datasetConfig]);

  const config = useMemo(() => {
    if (!datasetConfig || !dataUrl || !cellColorMap?.length) return null;

    const spatialEmbeddingKey = `obsm/${spatialKey}`;
    const segmentationsFile =
      selectedMicroenv === "All"
        ? `${dataUrl}/aux_data/segmentations/segmentations.json`
        : `${dataUrl}/aux_data/segmentations/segmentations_microenv_${selectedMicroenv}.json`;

    const cellTypeName = "Cell Annotation";
    const cellTypePath = `obs/${primaryAnnotation}`;

    const obsSetColor = cellColorMap.map((c) => ({
      path: [cellTypeName, c.name],
      color: hexToRgb(c.color),
    }));
    const validIsolated =
      isolatedCluster && cellColorMap.some((c) => c.name === isolatedCluster)
        ? isolatedCluster
        : null;
    const obsSetSelection = validIsolated
      ? [[cellTypeName, validIsolated]]
      : cellColorMap.map((c) => [cellTypeName, c.name]);

    const files = [
      {
        fileType: "obsSets.anndata.zarr",
        url: `${zarrUrl}/`,
        options: [{ name: cellTypeName, path: cellTypePath }],
        coordinationValues: { obsType: "cell" },
      },
      {
        fileType: "obsLocations.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: spatialEmbeddingKey },
        coordinationValues: { obsType: "cell" },
      },
      {
        fileType: "obsEmbedding.anndata.zarr",
        url: `${zarrUrl}/`,
        options: { path: `obsm/${resolvedEmbedding}` },
        coordinationValues: { obsType: "cell", embeddingType: "UMAP" },
      },
      {
        fileType: "obsSegmentations.json",
        url: segmentationsFile,
        coordinationValues: { obsType: "cell" },
      },
    ];

    const obsSetsScopes = {
      obsSetColor: "OSC1",
      obsSetSelection: "OSS1",
      obsColorEncoding: "OCE1",
    };

    const spatialScopes = {
      spatialSegmentationLayer: "SSL1",
      ...obsSetsScopes,
    };

    const umapScopes = {
      embeddingType: "ET_UMAP",
      embeddingObsRadiusMode: "RM1",
      embeddingObsRadius: "R1",
      ...obsSetsScopes,
    };

    const layout =
      viewMode === "UMAP"
        ? [
            {
              component: "scatterplot",
              coordinationScopes: umapScopes,
              x: 0,
              y: 0,
              w: 9,
              h: 12,
              props: { title: "UMAP" },
            },
            {
              component: "obsSets",
              coordinationScopes: obsSetsScopes,
              x: 9,
              y: 0,
              w: 3,
              h: 12,
              props: { title: "Clusters" },
            },
          ]
        : viewMode === "Both"
          ? [
              {
                component: "scatterplot",
                coordinationScopes: umapScopes,
                x: 0,
                y: 0,
                w: 5,
                h: 12,
                props: { title: "UMAP" },
              },
              {
                component: "spatial",
                coordinationScopes: spatialScopes,
                x: 5,
                y: 0,
                w: 4,
                h: 12,
                props: { title: "Spatial" },
              },
              {
                component: "obsSets",
                coordinationScopes: obsSetsScopes,
                x: 9,
                y: 0,
                w: 3,
                h: 12,
                props: { title: "Clusters" },
              },
            ]
          : [
              {
                component: "spatial",
                coordinationScopes: spatialScopes,
                x: 0,
                y: 0,
                w: 9,
                h: 12,
                props: { title: "Spatial" },
              },
              {
                component: "obsSets",
                coordinationScopes: obsSetsScopes,
                x: 9,
                y: 0,
                w: 3,
                h: 12,
                props: { title: "Clusters" },
              },
            ];

    const colorSig = cellColorMap.map((c) => `${c.name}:${c.color}`).join("|");

    return {
      version: "1.0.15",
      uid: `ccc-${selectedMicroenv}-${viewMode}-${resolvedEmbedding}-${validIsolated || "all"}-${colorSig}`,
      name: "CCC Spatial & UMAP Focus",
      initStrategy: "auto",
      datasets: [{ uid: "ccc-dataset", files }],
      coordinationSpace: {
        embeddingType: { ET_UMAP: "UMAP" },
        embeddingObsRadiusMode: { RM1: "manual" },
        embeddingObsRadius: { R1: dotSize },
        obsSetColor: { OSC1: obsSetColor },
        obsSetSelection: {
          OSS1: obsSetSelection.length > 0 ? obsSetSelection : null,
        },
        spatialSegmentationLayer: {
          SSL1: {
            opacity: 0.9,
            radius: 1,
            visible: true,
            stroked: false,
          },
        },
        obsColorEncoding: { OCE1: "cellSetSelection" },
      },
      layout,
    };
  }, [
    selectedMicroenv,
    cellColorMap,
    datasetConfig,
    spatialKey,
    dotSize,
    resolvedEmbedding,
    isolatedCluster,
    viewMode,
    primaryAnnotation,
    dataUrl,
    zarrUrl,
  ]);

  if (!config)
    return <div className="p-4 text-textMuted">Loading visualization...</div>;

  return (
    <div className="w-full h-full relative border border-borderLight rounded overflow-hidden shadow-inner bg-panel">
      <Vitessce
        key={`vitessce-ccc-${n}-${r}-${selectedMicroenv}-${viewMode}-${resolvedEmbedding}`}
        config={config}
        theme="light"
      />
    </div>
  );
}
