"use client";

import { useMemo, useState } from "react";

/**
 * Compact, versatile cohort selector for either Cohort A or Cohort B.
 * Supports:
 * - Ad-hoc /obs metadata filtering (any categorical column + 1..N values)
 * - Picking any Saved Cohort or live Vitessce Lasso selection
 * - (For Cohort B) "Rest of Dataset / Same Slide / Same Sample"
 */
export default function CohortSelectorCard({
  side = "A",
  accentColor = "#2563eb",
  state,
  onChange,
  categoricalCols = {},
  savedCohorts = [],
  unsavedLassos = [],
  onQuickSave,
}) {
  const [valueQuery, setValueQuery] = useState("");
  const colNames = useMemo(
    () => Object.keys(categoricalCols),
    [categoricalCols],
  );

  const selectedColValues = useMemo(() => {
    const raw = state.filterCol ? categoricalCols[state.filterCol] || [] : [];
    if (!valueQuery.trim()) return raw;
    const q = valueQuery.toLowerCase();
    return raw.filter((v) => String(v).toLowerCase().includes(q));
  }, [categoricalCols, state.filterCol, valueQuery]);

  const toggleVal = (val) => {
    const curr = state.filterValues || [];
    const next = curr.includes(val)
      ? curr.filter((v) => v !== val)
      : [...curr, val];
    onChange({ ...state, filterValues: next });
  };

  const hasSavedOptions = savedCohorts.length > 0 || unsavedLassos.length > 0;

  return (
    <div className="bg-panel border border-borderLight rounded-lg p-3.5 shadow-sm flex flex-col gap-2.5 flex-1 min-w-[280px]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
          />
          <span className="text-xs font-extrabold uppercase tracking-wider text-textMain">
            Cohort {side}
          </span>
        </div>

        {/* Source mode pills */}
        <div className="flex rounded border border-borderMain overflow-hidden text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onChange({ ...state, mode: "filter" })}
            className={`px-2 py-1 cursor-pointer transition-colors ${
              state.mode === "filter"
                ? "bg-primary text-textInverse"
                : "bg-app text-textMuted hover:text-textMain"
            }`}
          >
            Metadata
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...state, mode: "saved" })}
            className={`px-2 py-1 border-l border-borderMain cursor-pointer transition-colors ${
              state.mode === "saved"
                ? "bg-primary text-textInverse"
                : "bg-app text-textMuted hover:text-textMain"
            }`}
          >
            Saved / Lasso
            {hasSavedOptions
              ? ` (${savedCohorts.length + unsavedLassos.length})`
              : ""}
          </button>
          {side === "B" && (
            <button
              type="button"
              onClick={() => onChange({ ...state, mode: "rest" })}
              className={`px-2 py-1 border-l border-borderMain cursor-pointer transition-colors ${
                state.mode === "rest"
                  ? "bg-primary text-textInverse"
                  : "bg-app text-textMuted hover:text-textMain"
              }`}
            >
              Rest
            </button>
          )}
        </div>
      </div>

      {/* Mode 1: Ad-hoc /obs Metadata Filter */}
      {state.mode === "filter" && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2 items-center">
            <select
              value={state.filterCol || ""}
              onChange={(e) => {
                setValueQuery("");
                onChange({
                  ...state,
                  filterCol: e.target.value,
                  filterValues: [],
                });
              }}
              className="flex-1 text-xs border border-borderMain rounded px-2 h-8 bg-panel text-textMain outline-none focus:border-primary"
            >
              {colNames.length === 0 ? (
                <option value="">Loading columns...</option>
              ) : (
                colNames.map((c) => (
                  <option key={c} value={c}>
                    {c} ({categoricalCols[c].length})
                  </option>
                ))
              )}
            </select>
            {onQuickSave &&
              state.filterCol &&
              state.filterValues?.length > 0 && (
                <button
                  type="button"
                  onClick={onQuickSave}
                  className="px-2.5 h-8 text-[11px] font-semibold rounded border border-borderMain bg-app text-textMain hover:border-primary hover:text-primary cursor-pointer shrink-0"
                  title="Save this metadata selection as a reusable named Cohort"
                >
                  + Save
                </button>
              )}
          </div>

          {(categoricalCols[state.filterCol] || []).length > 10 && (
            <input
              type="text"
              value={valueQuery}
              onChange={(e) => setValueQuery(e.target.value)}
              placeholder={`Search ${state.filterCol} values...`}
              className="text-xs border border-borderLight rounded px-2 h-7 bg-app text-textMain outline-none focus:border-primary"
            />
          )}

          <div className="max-h-24 overflow-y-auto border border-borderLight rounded bg-app/60 p-1.5 flex flex-wrap gap-1">
            {selectedColValues.length === 0 ? (
              <span className="text-[11px] text-textMuted px-1">
                No matching values
              </span>
            ) : (
              selectedColValues.map((val) => {
                const active = (state.filterValues || []).includes(val);
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => toggleVal(val)}
                    className={`text-[11px] px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                      active
                        ? "text-white font-semibold border-transparent"
                        : "bg-panel text-textMain border-borderMain hover:border-primary"
                    }`}
                    style={
                      active ? { backgroundColor: accentColor } : undefined
                    }
                  >
                    {val}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Mode 2: Saved Cohort or Live Vitessce Lasso */}
      {state.mode === "saved" && (
        <div className="flex flex-col gap-2">
          {!hasSavedOptions ? (
            <div className="text-xs text-textMuted bg-app border border-dashed border-borderMain rounded p-3 text-center">
              No saved cohorts or lassos yet. Draw a lasso in{" "}
              <strong>Interactive Explorer</strong> or use the{" "}
              <strong>Cohorts</strong> button in the top bar.
            </div>
          ) : (
            <select
              value={state.savedId || ""}
              onChange={(e) => onChange({ ...state, savedId: e.target.value })}
              className="w-full text-xs border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain outline-none focus:border-primary"
            >
              <option value="">-- Select a saved cohort or lasso --</option>
              {savedCohorts.length > 0 && (
                <optgroup label="Saved Cohorts">
                  {savedCohorts.map((c) => (
                    <option key={c.id} value={`cohort::${c.id}`}>
                      {c.name}
                      {c.count != null
                        ? ` (${c.count.toLocaleString()} cells)`
                        : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {unsavedLassos.length > 0 && (
                <optgroup label="Active Vitessce Lassos">
                  {unsavedLassos.map((s) => (
                    <option key={s.id} value={`lasso::${s.id}`}>
                      [Lasso] {s.name} ({s.count.toLocaleString()} cells)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
        </div>
      )}

      {/* Mode 3: Rest of Dataset / Slide / Sample (Cohort B only) */}
      {side === "B" && state.mode === "rest" && (
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] text-textMuted">
            Compare Cohort A against all remaining cells in:
          </label>
          <select
            value={state.restScope || "dataset"}
            onChange={(e) => onChange({ ...state, restScope: e.target.value })}
            className="w-full text-xs border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain outline-none focus:border-primary"
          >
            <option value="dataset">Entire Dataset (all other cells)</option>
            <option value="same_slide">Same Slide(s) as Cohort A</option>
            <option value="same_sample">Same Sample(s) as Cohort A</option>
          </select>
        </div>
      )}
    </div>
  );
}
