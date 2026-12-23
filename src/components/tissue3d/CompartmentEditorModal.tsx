"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { CompartmentDef } from "@/lib/tissue3d/types";

type Props = {
  cellTypeNames: string[];
  colorMap: Record<string, string>;
  compartments: CompartmentDef[];
  onChange: (next: CompartmentDef[]) => void;
  onReset: () => void;
  onClose: () => void;
};

export default function CompartmentEditorModal({
  cellTypeNames,
  colorMap,
  compartments,
  onChange,
  onReset,
  onClose,
}: Props) {
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");

  // Natural sort so clusters read 0, 1, 2, ..., 9, 10, 11 instead of 0, 1, 10, 11, 2
  const sortedCellTypes = useMemo(() => {
    const sorted = [...cellTypeNames].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
    );
    const q = search.trim().toLowerCase();
    return q ? sorted.filter((n) => n.toLowerCase().includes(q)) : sorted;
  }, [cellTypeNames, search]);

  const assignment = new Map<string, string>();
  for (const comp of compartments) {
    for (const m of comp.members) assignment.set(m, comp.id);
  }

  const assignedCount = cellTypeNames.filter((n) => assignment.has(n)).length;

  const assignCellType = (cellType: string, targetCompId: string) => {
    const next = compartments.map((c) => ({
      ...c,
      members: c.members.filter((m) => m !== cellType),
    }));
    const target = next.find((c) => c.id === targetCompId);
    if (target) {
      target.members = [...target.members, cellType];
    }
    onChange(next);
  };

  const addCompartment = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const id = `comp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    onChange([...compartments, { id, name: trimmed, members: [] }]);
    setNewName("");
  };

  const renameCompartment = (id: string, name: string) => {
    onChange(compartments.map((c) => (c.id === id ? { ...c, name } : c)));
  };

  const moveCompartment = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= compartments.length) return;
    const next = [...compartments];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange(next);
  };

  const deleteCompartment = (id: string) => {
    onChange(compartments.filter((c) => c.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl bg-panel text-textMain border border-borderMain shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-borderLight shrink-0">
          <div>
            <h3 className="text-base font-bold text-textMain">
              Configure Tissue Compartments
            </h3>
            <p className="text-xs text-textMuted mt-0.5">
              Organize compartments in 3D stack order (Layer 1 at bottom → top)
              and assign each cell type. Unassigned types sit in
              &ldquo;Other&rdquo;.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-textMuted hover:text-textMain hover:bg-app transition-colors cursor-pointer"
            aria-label="Close compartment editor"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Section 1: Compartment Stack */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
                1. Compartment Layers (Bottom → Top)
              </span>
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-textMuted hover:text-primary transition-colors cursor-pointer"
              >
                <RotateCcw size={12} />
                Reset Default
              </button>
            </div>

            <div className="space-y-2">
              {compartments.map((comp, idx) => (
                <div
                  key={comp.id}
                  className="flex items-center gap-2.5 rounded-lg border border-borderLight bg-app/50 px-3 py-2"
                >
                  <span className="text-[11px] font-mono font-semibold text-textMuted w-7 shrink-0">
                    L{idx + 1}
                  </span>
                  <input
                    type="text"
                    value={comp.name}
                    onChange={(e) => renameCompartment(comp.id, e.target.value)}
                    className="flex-1 bg-panel border border-borderMain rounded-md px-2.5 py-1 text-xs font-semibold text-textMain focus:outline-none focus:border-primary"
                  />
                  <span className="text-[11px] font-medium text-textMuted tabular-nums w-16 text-right shrink-0">
                    {comp.members.length}{" "}
                    {comp.members.length === 1 ? "type" : "types"}
                  </span>
                  <div className="flex items-center gap-0.5 border-l border-borderLight pl-2">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveCompartment(idx, -1)}
                      className="p-1 rounded text-textMuted hover:text-textMain hover:bg-panel disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      title="Move down (lower layer)"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === compartments.length - 1}
                      onClick={() => moveCompartment(idx, 1)}
                      className="p-1 rounded text-textMuted hover:text-textMain hover:bg-panel disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      title="Move up (higher layer)"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCompartment(comp.id)}
                      className="p-1 rounded text-textMuted hover:text-danger hover:bg-danger-light/50 transition-colors cursor-pointer ml-0.5"
                      title="Delete compartment"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                placeholder="Add a new compartment (e.g. Submucosa, Tumor Core)…"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addCompartment();
                }}
                className="flex-1 bg-panel border border-borderMain rounded-lg px-3 py-1.5 text-xs text-textMain placeholder:text-textMuted focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={addCompartment}
                disabled={!newName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-textInverse text-xs font-semibold hover:bg-primary-dark disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <Plus size={13} />
                Add Layer
              </button>
            </div>
          </section>

          {/* Section 2: Assign Cell Types */}
          <section className="pt-5 border-t border-borderLight space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
                2. Assign Cell Types ({assignedCount}/{cellTypeNames.length}{" "}
                assigned)
              </span>
              {cellTypeNames.length > 8 && (
                <div className="relative">
                  <Search
                    size={12}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder="Filter cell types…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-7 pr-2.5 py-1 rounded-md border border-borderMain bg-app/50 text-xs text-textMain placeholder:text-textMuted w-44 focus:outline-none focus:border-primary"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {sortedCellTypes.map((name) => {
                const currentId = assignment.get(name) ?? "";
                return (
                  <div
                    key={name}
                    className="flex items-center justify-between gap-2.5 rounded-lg border border-borderLight bg-panel px-3 py-2 hover:border-borderMain transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: colorMap[name] || "#94a3b8" }}
                      />
                      <span
                        className="text-xs font-medium text-textMain truncate"
                        title={name}
                      >
                        {name}
                      </span>
                    </div>
                    <select
                      value={currentId}
                      onChange={(e) => assignCellType(name, e.target.value)}
                      className="text-xs bg-app border border-borderMain rounded-md px-2 py-1 text-textMain w-36 shrink-0 focus:outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="">Other</option>
                      {compartments.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-borderLight bg-app/50 shrink-0">
          <span className="text-[11px] text-textMuted">
            Changes update the 3D stack immediately and save automatically.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-primary text-textInverse text-xs font-semibold hover:bg-primary-dark transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
