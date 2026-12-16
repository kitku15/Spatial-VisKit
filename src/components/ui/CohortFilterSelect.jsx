"use client";

import { useMemo } from "react";
import { useCohorts } from "../../providers/cohortContext";
import { useSelections } from "../../providers/selectionContext";

/**
 * Reusable compact toolbar selector that lets any row-aligned tab
 * isolate its charts/tables to an active Saved Cohort or Vitessce Lasso.
 */
export default function CohortFilterSelect({ label = "Isolate Cohort" }) {
  const {
    cohorts,
    activeCohortId,
    setActiveCohortId,
    activeCohortMask,
    setIsDrawerOpen,
  } = useCohorts();
  const { selections } = useSelections();

  const savedSelectionIds = useMemo(
    () => new Set(cohorts.map((c) => c.sourceSelectionId).filter(Boolean)),
    [cohorts],
  );
  const unsavedLassos = useMemo(
    () =>
      selections.filter(
        (s) => !savedSelectionIds.has(s.id) && s.cellIds?.length > 0,
      ),
    [selections, savedSelectionIds],
  );

  const hasOptions = cohorts.length > 0 || unsavedLassos.length > 0;

  return (
    <div className="flex items-center gap-1.5">
      <label className="text-xs font-semibold text-textMain flex items-center gap-1.5">
        {label ? <span>{label}:</span> : null}
        <select
          aria-label="Isolate to Saved Cohort or Lasso"
          value={activeCohortId}
          onChange={(e) => {
            if (e.target.value === "__manage__") {
              setIsDrawerOpen(true);
              return;
            }
            setActiveCohortId(e.target.value);
          }}
          className={`border rounded px-2 h-8 text-xs outline-none focus:border-primary ${
            activeCohortId
              ? "border-primary bg-primary-light/50 text-primary-dark font-bold"
              : "border-borderMain bg-panel text-textMain"
          }`}
        >
          <option value="">All Cells (No Cohort Filter)</option>
          {cohorts.length > 0 && (
            <optgroup label="Saved Cohorts">
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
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
          {!hasOptions && (
            <option value="__manage__">+ Create / Import Cohort...</option>
          )}
        </select>
      </label>

      {activeCohortMask && (
        <span className="inline-flex items-center gap-1 px-2 h-7 rounded bg-primary-light border border-primary/40 text-[11px] font-bold text-primary-dark">
          {activeCohortMask.loading
            ? "Resolving..."
            : `${(activeCohortMask.nCells ?? 0).toLocaleString()} cells (${activeCohortMask.pctTotal ?? 0}%)`}
          <button
            type="button"
            onClick={() => setActiveCohortId("")}
            title="Clear active Cohort filter"
            className="ml-0.5 text-danger hover:opacity-75 cursor-pointer"
          >
            ✕
          </button>
        </span>
      )}
    </div>
  );
}
