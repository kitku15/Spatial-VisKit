"use client";

import { useContext, useMemo } from "react";
import { useQuery, useQueries } from "@tanstack/react-query";
import * as d3 from "d3";
import { API_BASE_URL } from "../config/config";
import { ViewerContext } from "../providers/viewerContext";
import { applyCustomCategoriesToObs } from "../hooks/useCustomCategories";

export async function fetchJson(url, signal) {
  const res = await fetch(url, signal ? { signal } : undefined);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

export function normalizeDataUrl(dataUrl) {
  return dataUrl ? dataUrl.replace(/\/$/, "") : "";
}

/** GET /api/metadata */
export function useMetadataQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["metadata", cleanUrl, configB64 || ""],
    queryFn: ({ signal }) =>
      fetchJson(
        `${API_BASE_URL}/api/metadata?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
        signal,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/genes */
export function useGenesQuery(dataUrl, options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["genes", cleanUrl],
    queryFn: ({ signal }) =>
      fetchJson(
        `${API_BASE_URL}/api/genes?data_url=${encodeURIComponent(cleanUrl)}`,
        signal,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/obs (pass options.cols = ["col1", ...] to fetch only specific columns) */
export function useObsQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const viewerCtx = useContext(ViewerContext);
  const customCategories = viewerCtx?.customCategories;
  const { cols, ...queryOptions } = options;
  const colsParam =
    Array.isArray(cols) && cols.length > 0 ? cols.join(",") : "";
  const query = useQuery({
    queryKey: ["obs", cleanUrl, configB64 || "", colsParam],
    queryFn: ({ signal }) => {
      const qs = new URLSearchParams({
        data_url: cleanUrl,
        config_b64: configB64 || "",
      });
      if (colsParam) qs.set("cols", colsParam);
      return fetchJson(`${API_BASE_URL}/api/obs?${qs.toString()}`, signal);
    },
    enabled: Boolean(cleanUrl) && (queryOptions.enabled ?? true),
    ...queryOptions,
  });

  const augmentedData = useMemo(
    () => applyCustomCategoriesToObs(query.data, customCategories),
    [query.data, customCategories],
  );

  return { ...query, data: augmentedData };
}

/** GET /api/locations */
export function useLocationsQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["locations", cleanUrl, configB64 || ""],
    queryFn: ({ signal }) =>
      fetchJson(
        `${API_BASE_URL}/api/locations?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
        signal,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/composition */
export function useCompositionQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["composition", cleanUrl, configB64 || ""],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/composition?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET ${dataUrl}/${relativePath} (e.g. "aux_data/qc/qc_thresholds.json") */
export function useAuxJsonQuery(dataUrl, relativePath, options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const cleanPath = relativePath ? relativePath.replace(/^\//, "") : "";
  return useQuery({
    queryKey: ["aux_json", cleanUrl, cleanPath],
    queryFn: () => fetchJson(`${cleanUrl}/${cleanPath}`),
    enabled:
      Boolean(cleanUrl) && Boolean(cleanPath) && (options.enabled ?? true),
    ...options,
  });
}

/** GET optional ${dataUrl}/${relativePath}; returns null cleanly on 404 without throwing or retrying */
export function useOptionalAuxJsonQuery(dataUrl, relativePath, options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const cleanPath = relativePath ? relativePath.replace(/^\//, "") : "";
  return useQuery({
    queryKey: ["aux_json_optional", cleanUrl, cleanPath],
    queryFn: async () => {
      try {
        const res = await fetch(`${cleanUrl}/${cleanPath}`);
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    },
    retry: false,
    enabled:
      Boolean(cleanUrl) && Boolean(cleanPath) && (options.enabled ?? true),
    ...options,
  });
}

/** GET ${dataUrl}/${relativePath} parsed as CSV (cached with TanStack Query) */
export function useAuxCsvQuery(dataUrl, relativePath, options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const cleanPath = relativePath ? relativePath.replace(/^\//, "") : "";
  return useQuery({
    queryKey: ["aux_csv", cleanUrl, cleanPath],
    queryFn: () => d3.csv(`${cleanUrl}/${cleanPath}`),
    enabled:
      Boolean(cleanUrl) && Boolean(cleanPath) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/qc/summary */
export function useQcSummaryQuery(
  dataUrl,
  slide = "All",
  configB64 = "",
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const slideKey = slide || "All";
  return useQuery({
    queryKey: ["qc_summary", cleanUrl, slideKey, configB64 || ""],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/qc/summary?data_url=${encodeURIComponent(cleanUrl)}&slide=${encodeURIComponent(slideKey)}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/composition/extra (cell areas for cells/mm² + integer spatial cols) */
export function useCompositionExtraQuery(
  dataUrl,
  configB64 = "",
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["composition_extra", cleanUrl, configB64 || ""],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/composition/extra?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/composition/diff_abundance */
export function useCompositionDiffAbundanceQuery(
  dataUrl,
  {
    groupCol,
    groupA,
    groupB,
    breakdownCol,
    filterCol = "None",
    filterVal = "",
    replicateCol = "",
    configB64 = "",
  },
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const ready =
    Boolean(cleanUrl) &&
    Boolean(groupCol) &&
    Boolean(groupA) &&
    Boolean(groupB) &&
    groupA !== groupB &&
    Boolean(breakdownCol);

  const params = new URLSearchParams({
    data_url: cleanUrl,
    group_col: groupCol || "",
    group_a: groupA || "",
    group_b: groupB || "",
    breakdown_col: breakdownCol || "",
    filter_col: filterCol || "None",
    filter_val: filterVal || "",
    replicate_col: replicateCol || "",
    config_b64: configB64 || "",
  });

  return useQuery({
    queryKey: [
      "composition_diff_abundance",
      cleanUrl,
      groupCol,
      groupA,
      groupB,
      breakdownCol,
      filterCol || "None",
      filterVal || "",
      replicateCol || "",
      configB64 || "",
    ],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/composition/diff_abundance?${params.toString()}`,
      ),
    enabled: ready && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/composition/spatial (compact per-slide x,y + optional UMAP coords) */
export function useCompositionSpatialQuery(
  dataUrl,
  slide = "",
  configB64 = "",
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const embedding = options.embedding || "";
  return useQuery({
    queryKey: [
      "composition_spatial",
      cleanUrl,
      slide || "",
      embedding,
      configB64 || "",
    ],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/composition/spatial?data_url=${encodeURIComponent(cleanUrl)}&slide=${encodeURIComponent(slide || "")}&embedding=${encodeURIComponent(embedding)}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/qc/genes */
export function useQcGenesQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["qc_genes", cleanUrl, configB64 || ""],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/qc/genes?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/qc/interactive */
export function useQcInteractiveQuery(
  dataUrl,
  slide = "All",
  n = "",
  r = "",
  embedding = "",
  configB64 = "",
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const slideKey = slide || "All";
  return useQuery({
    queryKey: [
      "qc_interactive",
      cleanUrl,
      slideKey,
      n || "",
      r || "",
      embedding || "",
      configB64 || "",
    ],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/qc/interactive?data_url=${encodeURIComponent(cleanUrl)}&slide=${encodeURIComponent(slideKey)}&n=${encodeURIComponent(n || "")}&r=${encodeURIComponent(r || "")}&embedding=${encodeURIComponent(embedding || "")}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/export/schema */
export function useExportSchemaQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["export_schema", cleanUrl, configB64 || ""],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/export/schema?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/obs/numeric_column (e.g. single-cell Sig_* distributions) */
export function useObsNumericColumnQuery(
  dataUrl,
  col,
  groupCol = "",
  slide = "All",
  sample = "All",
  configB64 = "",
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: [
      "obs_numeric_col",
      cleanUrl,
      col || "",
      groupCol || "",
      slide || "All",
      sample || "All",
      configB64 || "",
    ],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/obs/numeric_column?data_url=${encodeURIComponent(cleanUrl)}&col=${encodeURIComponent(col || "")}&group_col=${encodeURIComponent(groupCol || "")}&slide=${encodeURIComponent(slide || "All")}&sample=${encodeURIComponent(sample || "All")}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && Boolean(col) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/spatial_ccc/summary */
export function useSpatialCccSummaryQuery(
  dataUrl,
  slide = "All",
  sample = "All",
  configB64 = "",
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: [
      "spatial_ccc_summary",
      cleanUrl,
      slide || "All",
      sample || "All",
      configB64 || "",
    ],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/spatial_ccc/summary?data_url=${encodeURIComponent(cleanUrl)}&slide=${encodeURIComponent(slide || "All")}&sample=${encodeURIComponent(sample || "All")}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/expression/{gene} for one or more genes, individually cached. */
export function useGeneExpressionsQueries(
  dataUrl,
  geneSafes = [],
  options = {},
) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const source = options.source || "auto";
  const uniqueGenes = Array.from(new Set(geneSafes.filter(Boolean)));
  return useQueries({
    queries: uniqueGenes.map((geneSafe) => ({
      queryKey: ["expression", cleanUrl, geneSafe, source],
      queryFn: () =>
        fetchJson(
          `${API_BASE_URL}/api/expression/${encodeURIComponent(geneSafe)}?data_url=${encodeURIComponent(cleanUrl)}${source !== "auto" ? `&source=${encodeURIComponent(source)}` : ""}`,
        ),
      enabled: Boolean(cleanUrl) && Boolean(geneSafe),
    })),
  });
}
