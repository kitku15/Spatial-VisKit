"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

const SelectionContext = createContext(null);

function storageKeyFor(dataUrl) {
  return `svk_lasso_selections::${dataUrl || "default"}`;
}

function loadSavedSelections(dataUrl) {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(storageKeyFor(dataUrl));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function SelectionProvider({ dataUrl, children }) {
  const [selections, setSelections] = useState(() =>
    loadSavedSelections(dataUrl),
  );

  const persist = useCallback(
    (next) => {
      if (typeof window === "undefined") return;
      try {
        sessionStorage.setItem(storageKeyFor(dataUrl), JSON.stringify(next));
      } catch {
        // Ignore sessionStorage quota errors for huge selections; in-memory state still works
      }
    },
    [dataUrl],
  );

  // Sync Vitessce's additionalObsSets ("My Selections") into saved selections
  const syncVitessceSelections = useCallback(
    (additionalObsSets) => {
      const tree = additionalObsSets?.tree;
      if (!Array.isArray(tree)) return;

      const extracted = [];
      for (const root of tree) {
        const children = Array.isArray(root?.children) ? root.children : [];
        for (const child of children) {
          if (
            !child?.name ||
            !Array.isArray(child.set) ||
            child.set.length === 0
          ) {
            continue;
          }
          const cellIds = child.set
            .map((entry) =>
              Array.isArray(entry) ? String(entry[0]) : String(entry),
            )
            .filter(Boolean);
          if (cellIds.length > 0) {
            extracted.push({
              id: `${root.name || "My Selections"}::${child.name}`,
              name: child.name,
              count: cellIds.length,
              cellIds,
              savedAt: Date.now(),
            });
          }
        }
      }

      if (extracted.length === 0) return;

      setSelections((prev) => {
        const byId = new Map(prev.map((s) => [s.id, s]));
        let changed = false;
        for (const item of extracted) {
          const existing = byId.get(item.id);
          if (!existing || existing.count !== item.count) {
            byId.set(item.id, item);
            changed = true;
          }
        }
        if (!changed) return prev;
        const next = Array.from(byId.values());
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const removeSelection = useCallback(
    (id) => {
      setSelections((prev) => {
        const next = prev.filter((s) => s.id !== id);
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const value = useMemo(
    () => ({
      selections,
      syncVitessceSelections,
      removeSelection,
    }),
    [selections, syncVitessceSelections, removeSelection],
  );

  return (
    <SelectionContext.Provider value={value}>
      {children}
    </SelectionContext.Provider>
  );
}

export function useSelections() {
  const ctx = useContext(SelectionContext);
  if (!ctx) {
    return {
      selections: [],
      syncVitessceSelections: () => {},
      removeSelection: () => {},
    };
  }
  return ctx;
}
