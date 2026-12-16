"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { API_BASE_URL } from "../config/config";
import { useSelections } from "./selectionContext";

const CohortContext = createContext(null);

export const COHORT_PALETTE = [
  "#2563eb",
  "#dc2626",
  "#16a34a",
  "#d97706",
  "#9333ea",
  "#0891b2",
  "#db2777",
  "#4f46e5",
];

function storageKeyFor(dataUrl) {
  return `svk_cohorts_v1::${dataUrl || "default"}`;
}

function loadSavedCohorts(dataUrl) {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKeyFor(dataUrl));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function makeId(prefix = "cohort") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Convert a frontend Cohort object into the clean backend CohortSpec payload.
 */
export function toCohortSpec(cohort) {
  if (!cohort) return null;
  return {
    name: cohort.name || "Cohort",
    color: cohort.color || "#2563eb",
    filters: (cohort.filters || []).map((f) => ({
      col: f.col,
      op: f.op || "in",
      values: Array.isArray(f.values) ? f.values : [f.values],
    })),
    logic: cohort.logic || "AND",
    polygons: cohort.polygons || [],
    obsm_key: cohort.obsm_key || null,
    cell_ids: cohort.cell_ids || cohort.cellIds || [],
  };
}

/**
 * Parse an uploaded GeoJSON FeatureCollection (QuPath / Xenium / Pipeline Module 1)
 * into Spatial-VisKit polygon cohorts grouped by `properties.class`.
 */
function parseGeoJsonToCohorts(geojson, sampleCol, existingCount = 0) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  const grouped = new Map();

  for (let i = 0; i < features.length; i++) {
    const ft = features[i];
    const geom = ft?.geometry;
    if (!geom || !geom.coordinates) continue;

    const props = ft.properties || {};
    const clsName = String(
      props.class || props.name || props.roi_class || `Imported_ROI_${i + 1}`,
    );
    const regionMatch = props.region_folder || props.biopsy_id || null;
    const color =
      props.class_color ||
      COHORT_PALETTE[(existingCount + grouped.size) % COHORT_PALETTE.length];

    const rings = [];
    if (geom.type === "Polygon" && Array.isArray(geom.coordinates[0])) {
      rings.push(
        geom.coordinates[0].map((pt) => [Number(pt[0]), Number(pt[1])]),
      );
    } else if (geom.type === "MultiPolygon") {
      for (const poly of geom.coordinates) {
        if (Array.isArray(poly?.[0])) {
          rings.push(poly[0].map((pt) => [Number(pt[0]), Number(pt[1])]));
        }
      }
    }
    if (rings.length === 0) continue;

    const groupKey = `${clsName}::${regionMatch || ""}`;
    if (!grouped.has(groupKey)) {
      const filters = [];
      if (
        regionMatch &&
        regionMatch !== "All" &&
        regionMatch !== "NA" &&
        sampleCol
      ) {
        filters.push({
          col: sampleCol,
          op: "in",
          values: [String(regionMatch)],
        });
      }
      grouped.set(groupKey, {
        id: makeId("geojson"),
        name:
          regionMatch && regionMatch !== "All" && regionMatch !== "NA"
            ? `${clsName} (${regionMatch})`
            : clsName,
        color,
        kind: "polygon",
        filters,
        logic: "AND",
        polygons: [],
        obsm_key: null,
        cell_ids: [],
        count: null,
        createdAt: Date.now(),
      });
    }
    grouped.get(groupKey).polygons.push(...rings);
  }

  return Array.from(grouped.values());
}

export function CohortProvider({ dataUrl, configB64 = "", children }) {
  const { selections } = useSelections();
  const [cohorts, setCohorts] = useState(() => loadSavedCohorts(dataUrl));
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [storageWarning, setStorageWarning] = useState(null);
  const [activeCohortId, setActiveCohortId] = useState("");
  const [activeCohortMask, setActiveCohortMask] = useState(null);
  const maskCacheRef = useRef(new Map());

  // Resolve activeCohortId (either saved cohort id or `lasso::<sel.id>`) into an exact rowSet
  useEffect(() => {
    if (!activeCohortId || !dataUrl) {
      setActiveCohortMask(null);
      return;
    }

    let targetSpec = null;
    let targetMeta = null;
    if (activeCohortId.startsWith("lasso::")) {
      const selId = activeCohortId.slice("lasso::".length);
      const sel = selections.find((s) => s.id === selId);
      if (sel) {
        targetSpec = {
          name: sel.name || "Lasso ROI",
          filters: [],
          logic: "AND",
          polygons: [],
          cell_ids: sel.cellIds || [],
        };
        targetMeta = {
          id: activeCohortId,
          name: sel.name || "Lasso ROI",
          color: COHORT_PALETTE[0],
        };
      }
    } else {
      const found = cohorts.find((c) => c.id === activeCohortId);
      if (found) {
        targetSpec = toCohortSpec(found);
        targetMeta = {
          id: found.id,
          name: found.name,
          color: found.color || COHORT_PALETTE[0],
        };
      }
    }

    if (!targetSpec || !targetMeta) {
      setActiveCohortMask(null);
      return;
    }

    const cacheKey = `${dataUrl}::${activeCohortId}::${JSON.stringify(targetSpec.filters)}::${targetSpec.cell_ids?.length || 0}::${targetSpec.polygons?.length || 0}`;
    const cached = maskCacheRef.current.get(cacheKey);
    if (cached) {
      setActiveCohortMask({
        ...cached,
        name: targetMeta.name,
        color: targetMeta.color,
      });
      return;
    }

    let cancelled = false;
    setActiveCohortMask({
      ...targetMeta,
      nCells: null,
      totalCells: null,
      pctTotal: null,
      rowSet: null,
      loading: true,
    });

    const params = new URLSearchParams({ data_url: dataUrl });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/cohorts/mask?${params.toString()}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cohort: targetSpec, include_cell_ids: false }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        const resolved = {
          ...targetMeta,
          nCells: d.n_cells,
          totalCells: d.total_cells,
          pctTotal: d.pct_total,
          rowSet: new Set(d.indices || []),
          loading: false,
        };
        maskCacheRef.current.set(cacheKey, resolved);
        setActiveCohortMask(resolved);
      })
      .catch(() => {
        if (!cancelled) setActiveCohortMask(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCohortId, cohorts, selections, dataUrl, configB64]);

  const persist = useCallback(
    (next) => {
      if (typeof window === "undefined") return;
      try {
        localStorage.setItem(storageKeyFor(dataUrl), JSON.stringify(next));
        setStorageWarning(null);
      } catch {
        // If huge lasso cell_ids exceed localStorage quota (~5MB), keep in memory
        // and persist only compact (non-huge-cell-id) cohorts so rules survive reload.
        try {
          const compact = next.map((c) =>
            (c.cell_ids?.length || 0) > 15000
              ? { ...c, cell_ids: [], _truncatedInStorage: true }
              : c,
          );
          localStorage.setItem(storageKeyFor(dataUrl), JSON.stringify(compact));
          setStorageWarning(
            "Large lasso kept in active session memory (exceeds browser localStorage quota — use Export JSON/GeoJSON to save permanently).",
          );
        } catch {
          setStorageWarning(
            "Browser localStorage is full; cohorts are active in memory only.",
          );
        }
      }
    },
    [dataUrl],
  );

  const addCohort = useCallback(
    (cohortInput) => {
      const created = {
        id: cohortInput.id || makeId(cohortInput.kind || "cohort"),
        name: (cohortInput.name || "Untitled Cohort").trim(),
        color:
          cohortInput.color ||
          COHORT_PALETTE[cohorts.length % COHORT_PALETTE.length],
        kind: cohortInput.kind || "filter",
        filters: cohortInput.filters || [],
        logic: cohortInput.logic || "AND",
        polygons: cohortInput.polygons || [],
        obsm_key: cohortInput.obsm_key || null,
        cell_ids: cohortInput.cell_ids || cohortInput.cellIds || [],
        count: cohortInput.count ?? null,
        sourceSelectionId: cohortInput.sourceSelectionId || null,
        createdAt: Date.now(),
      };
      setCohorts((prev) => {
        const next = [...prev, created];
        persist(next);
        return next;
      });
      return created;
    },
    [cohorts.length, persist],
  );

  const updateCohort = useCallback(
    (id, patch) => {
      setCohorts((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, ...patch } : c));
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const removeCohort = useCallback(
    (id) => {
      setCohorts((prev) => {
        const next = prev.filter((c) => c.id !== id);
        persist(next);
        return next;
      });
      setActiveCohortId((curr) => (curr === id ? "" : curr));
    },
    [persist],
  );

  const promoteLassoSelection = useCallback(
    (selection, customName, customColor) => {
      if (!selection || !selection.cellIds?.length) return null;
      return addCohort({
        name: (customName || selection.name || "Lasso ROI").trim(),
        color:
          customColor || COHORT_PALETTE[cohorts.length % COHORT_PALETTE.length],
        kind: "lasso",
        filters: [],
        cell_ids: selection.cellIds,
        count: selection.cellIds.length,
        sourceSelectionId: selection.id,
      });
    },
    [addCohort, cohorts.length],
  );

  const exportCohortsJson = useCallback(() => {
    const payload = {
      format: "spatial-viskit-cohorts",
      version: 1,
      dataset: dataUrl || "",
      exportedAt: new Date().toISOString(),
      cohorts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "spatial_viskit_cohorts.json";
    a.click();
    URL.revokeObjectURL(url);
  }, [cohorts, dataUrl]);

  const importCohortsFromText = useCallback(
    (rawText, sampleCol = null) => {
      const parsed = JSON.parse(rawText);
      let imported = [];

      if (
        parsed?.type === "FeatureCollection" &&
        Array.isArray(parsed.features)
      ) {
        imported = parseGeoJsonToCohorts(parsed, sampleCol, cohorts.length);
      } else if (
        parsed?.format === "spatial-viskit-cohorts" &&
        Array.isArray(parsed.cohorts)
      ) {
        imported = parsed.cohorts.map((c, idx) => ({
          ...c,
          id: makeId("imp"),
          color:
            c.color ||
            COHORT_PALETTE[(cohorts.length + idx) % COHORT_PALETTE.length],
        }));
      } else if (Array.isArray(parsed)) {
        imported = parsed.map((c, idx) => ({
          ...c,
          id: makeId("imp"),
          color:
            c.color ||
            COHORT_PALETTE[(cohorts.length + idx) % COHORT_PALETTE.length],
        }));
      } else {
        throw new Error(
          "Unsupported file format. Expected Spatial-VisKit Cohorts JSON or GeoJSON FeatureCollection.",
        );
      }

      if (imported.length === 0) {
        throw new Error("No valid cohorts or polygon features found in file.");
      }

      setCohorts((prev) => {
        const next = [...prev, ...imported];
        persist(next);
        return next;
      });
      return imported.length;
    },
    [cohorts.length, persist],
  );

  const value = useMemo(
    () => ({
      cohorts,
      isDrawerOpen,
      setIsDrawerOpen,
      storageWarning,
      activeCohortId,
      setActiveCohortId,
      activeCohortMask,
      addCohort,
      updateCohort,
      removeCohort,
      promoteLassoSelection,
      exportCohortsJson,
      importCohortsFromText,
    }),
    [
      cohorts,
      isDrawerOpen,
      storageWarning,
      activeCohortId,
      activeCohortMask,
      addCohort,
      updateCohort,
      removeCohort,
      promoteLassoSelection,
      exportCohortsJson,
      importCohortsFromText,
    ],
  );

  return (
    <CohortContext.Provider value={value}>{children}</CohortContext.Provider>
  );
}

export function useCohorts() {
  const ctx = useContext(CohortContext);
  if (!ctx) {
    return {
      cohorts: [],
      isDrawerOpen: false,
      setIsDrawerOpen: () => {},
      storageWarning: null,
      activeCohortId: "",
      setActiveCohortId: () => {},
      activeCohortMask: null,
      addCohort: () => null,
      updateCohort: () => {},
      removeCohort: () => {},
      promoteLassoSelection: () => null,
      exportCohortsJson: () => {},
      importCohortsFromText: () => 0,
    };
  }
  return ctx;
}
