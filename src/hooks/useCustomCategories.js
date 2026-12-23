"use client";

import { useState, useEffect, useCallback } from "react";

const STORAGE_KEY = "app_custom_categories_v1";

/**
 * Manages user-created merged "Color By" categories (e.g., Major Lineages)
 * built from existing obs columns inside Color Palette -> Lineage Shades.
 */
export function useCustomCategories() {
  const [customCategories, setCustomCategories] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customCategories));
    } catch {
      // Ignore storage quota errors
    }
  }, [customCategories]);

  const saveCustomCategory = useCallback(
    ({ name, sourceCol, groups, unmappedLabel = "Other" }) => {
      const cleanName = String(name || "").trim();
      if (!cleanName || !sourceCol || !Array.isArray(groups)) return null;

      const labelMap = {};
      const cleanGroups = groups
        .filter((g) => Array.isArray(g.members) && g.members.length > 0)
        .map((g) => {
          const gName = String(g.name || "Group").trim() || "Group";
          g.members.forEach((m) => {
            labelMap[String(m)] = gName;
          });
          return {
            name: gName,
            baseColor: g.baseColor || "#2563EB",
            members: g.members.map(String),
          };
        });

      if (cleanGroups.length === 0) return null;

      const entry = {
        id: `custom_${cleanName.replace(/[^a-zA-Z0-9_-]+/g, "_")}`,
        name: cleanName,
        colName: cleanName,
        sourceCol,
        groups: cleanGroups,
        labelMap,
        unmappedLabel,
      };

      setCustomCategories((prev) => {
        const idx = prev.findIndex((c) => c.colName === cleanName);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = entry;
          return next;
        }
        return [...prev, entry];
      });
      return entry;
    },
    [],
  );

  const deleteCustomCategory = useCallback((colName) => {
    setCustomCategories((prev) => prev.filter((c) => c.colName !== colName));
  }, []);

  return [customCategories, { saveCustomCategory, deleteCustomCategory }];
}

export function findCustomCategory(customCategories, colName) {
  if (!Array.isArray(customCategories) || !colName) return null;
  return (
    customCategories.find(
      (c) => c.colName === colName || c.name === colName,
    ) || null
  );
}

/**
 * Injects derived arrays for all applicable custom merged categories into an
 * obsData dictionary ({ [col]: string[] }) without mutating the source object.
 */
export function applyCustomCategoriesToObs(obsData, customCategories) {
  if (!obsData || !Array.isArray(customCategories) || customCategories.length === 0) {
    return obsData;
  }
  let changed = false;
  const merged = { ...obsData };

  for (const cat of customCategories) {
    const srcArr = obsData[cat.sourceCol];
    if (!Array.isArray(srcArr)) continue;
    const map = cat.labelMap || {};
    const fallback = cat.unmappedLabel || "Other";
    const derived = new Array(srcArr.length);
    for (let i = 0; i < srcArr.length; i++) {
      const v = srcArr[i];
      if (v === null || v === undefined || v === "" || v === "nan" || v === "None") {
        derived[i] = v;
      } else {
        derived[i] = map[String(v)] ?? fallback;
      }
    }
    merged[cat.colName] = derived;
    changed = true;
  }

  return changed ? merged : obsData;
}

/**
 * Remaps a decoded Tissue3D / SpatialMapCanvas slide payload from its source
 * obs column into a user-defined merged lineage category in O(N) time.
 */
export function remapTissue3DSlideCategory(decoded, customCat) {
  if (!decoded || !customCat) return decoded;
  const labelMap = customCat.labelMap || {};
  const fallback = customCat.unmappedLabel || "Other";

  // Build ordered unique merged group names
  const newNames = [];
  const nameToNewIdx = new Map();
  const ensureIdx = (label) => {
    let idx = nameToNewIdx.get(label);
    if (idx === undefined) {
      idx = newNames.length;
      newNames.push(label);
      nameToNewIdx.set(label, idx);
    }
    return idx;
  };

  // Preserve group declaration order first
  (customCat.groups || []).forEach((g) => ensureIdx(g.name));

  const oldToNew = new Uint8Array(decoded.cellTypeNames.length);
  for (let i = 0; i < decoded.cellTypeNames.length; i++) {
    const mapped = labelMap[decoded.cellTypeNames[i]] ?? fallback;
    oldToNew[i] = ensureIdx(mapped);
  }

  const nextTypes = new Uint8Array(decoded.cellTypes.length);
  const nextCounts = new Array(newNames.length).fill(0);
  for (let i = 0; i < decoded.cellTypes.length; i++) {
    const mappedIdx = oldToNew[decoded.cellTypes[i]] ?? 0;
    nextTypes[i] = mappedIdx;
    nextCounts[mappedIdx]++;
  }

  const nextSamples = (decoded.samples || []).map((s) => {
    const sCounts = new Array(newNames.length).fill(0);
    if (Array.isArray(s.countsByType)) {
      for (let i = 0; i < s.countsByType.length; i++) {
        const mappedIdx = oldToNew[i] ?? 0;
        sCounts[mappedIdx] += s.countsByType[i] || 0;
      }
    }
    return { ...s, countsByType: sCounts };
  });

  return {
    ...decoded,
    category: customCat.colName,
    cellTypeNames: newNames,
    cellTypeCounts: nextCounts,
    cellTypes: nextTypes,
    samples: nextSamples,
  };
}

/**
 * Remaps decoded polygon mesh vertex types to match a remapped slide's cellTypes.
 */
export function remapPolygonMeshTypes(mesh, remappedSlide) {
  if (!mesh || !remappedSlide?.cellTypes) return mesh;
  const nextTypes = new Uint8Array(mesh.types.length);
  const cellTypes = remappedSlide.cellTypes;
  const cellIndices = mesh.cellIndices;
  for (let i = 0; i < nextTypes.length; i++) {
    const ci = cellIndices[i];
    nextTypes[i] = ci < cellTypes.length ? cellTypes[ci] : 0;
  }
  return { ...mesh, types: nextTypes };
}
