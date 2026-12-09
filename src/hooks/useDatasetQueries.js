"use client";

import { useQuery, useQueries } from "@tanstack/react-query";
import { API_BASE_URL } from "../config/config";

export async function fetchJson(url) {
  const res = await fetch(url);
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
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/metadata?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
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
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/genes?data_url=${encodeURIComponent(cleanUrl)}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/obs */
export function useObsQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["obs", cleanUrl, configB64 || ""],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/obs?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
      ),
    enabled: Boolean(cleanUrl) && (options.enabled ?? true),
    ...options,
  });
}

/** GET /api/locations */
export function useLocationsQuery(dataUrl, configB64 = "", options = {}) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  return useQuery({
    queryKey: ["locations", cleanUrl, configB64 || ""],
    queryFn: () =>
      fetchJson(
        `${API_BASE_URL}/api/locations?data_url=${encodeURIComponent(cleanUrl)}&config_b64=${configB64 || ""}`,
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

/** GET /api/expression/{gene} for one or more genes, individually cached. */
export function useGeneExpressionsQueries(dataUrl, geneSafes = []) {
  const cleanUrl = normalizeDataUrl(dataUrl);
  const uniqueGenes = Array.from(new Set(geneSafes.filter(Boolean)));
  return useQueries({
    queries: uniqueGenes.map((geneSafe) => ({
      queryKey: ["expression", cleanUrl, geneSafe],
      queryFn: () =>
        fetchJson(
          `${API_BASE_URL}/api/expression/${encodeURIComponent(geneSafe)}?data_url=${encodeURIComponent(cleanUrl)}`,
        ),
      enabled: Boolean(cleanUrl) && Boolean(geneSafe),
    })),
  });
}
