"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import SlidingPillGroup from "../ui/SlidingPillGroup";
import {
  MAJOR_GROUP_PALETTES,
  generateLineageShades,
} from "../../utils/colorUtils";

const STORAGE_KEY = "svk_lineage_groups_v1";

function loadSavedGroups(col) {
  if (typeof window === "undefined" || !col) return null;
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return Array.isArray(raw?.[col]) ? raw[col] : null;
  } catch {
    return null;
  }
}

function saveGroupsToStorage(col, groups) {
  if (typeof window === "undefined" || !col) return;
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    raw[col] = groups;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
  } catch {
    // ignore storage errors
  }
}

function defaultGroups() {
  const palette = MAJOR_GROUP_PALETTES[0].colors;
  return [
    { id: "grp-1", name: "Lineage 1", baseColor: palette[0], members: [] },
    { id: "grp-2", name: "Lineage 2", baseColor: palette[1], members: [] },
    { id: "grp-3", name: "Lineage 3", baseColor: palette[2], members: [] },
  ];
}

export default function LineageShadeBuilder({
  categoryCol,
  uniqueLabels = [],
  labelCounts = {},
  obsData = null,
  availableOtherCols = [],
  onApplyShades,
  onSaveMergedCategory = null,
}) {
  const [groups, setGroups] = useState(() => {
    const saved = loadSavedGroups(categoryCol);
    if (!saved || saved.length === 0) return defaultGroups();
    // Filter out any members that no longer exist in uniqueLabels
    const labelSet = new Set(uniqueLabels);
    return saved.map((g) => ({
      ...g,
      members: (g.members || []).filter((m) => labelSet.has(m)),
    }));
  });

  const [activeGroupId, setActiveGroupId] = useState(
    () => groups[0]?.id || null,
  );
  const [spread, setSpread] = useState("balanced"); // "subtle" | "balanced" | "vivid"
  const [reverseOrder, setReverseOrder] = useState(false);
  const [dragLabel, setDragLabel] = useState(null);
  const [dragOverGroupId, setDragOverGroupId] = useState(null);
  const [autoGroupCol, setAutoGroupCol] = useState("");
  const [appliedFlash, setAppliedFlash] = useState("");
  const [mergedName, setMergedName] = useState("");
  const [savedCategoryFlash, setSavedCategoryFlash] = useState("");

  const updateGroups = (updater) => {
    setGroups((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      saveGroupsToStorage(categoryCol, next);
      return next;
    });
  };

  const assignedSet = useMemo(() => {
    const set = new Set();
    groups.forEach((g) => g.members.forEach((m) => set.add(m)));
    return set;
  }, [groups]);

  const unassignedLabels = useMemo(
    () => uniqueLabels.filter((lbl) => !assignedSet.has(lbl)),
    [uniqueLabels, assignedSet],
  );

  // Live computed shade map: { label: "#RRGGBB" }
  const shadeMap = useMemo(() => {
    const out = {};
    groups.forEach((g) => {
      const shades = generateLineageShades(
        g.baseColor,
        g.members.length,
        spread,
        reverseOrder,
      );
      g.members.forEach((lbl, idx) => {
        out[lbl] = shades[idx];
      });
    });
    return out;
  }, [groups, spread, reverseOrder]);

  const totalAssigned = assignedSet.size;

  const handleAddGroup = () => {
    const palette = MAJOR_GROUP_PALETTES[0].colors;
    const nextIdx = groups.length;
    const newId = `grp-${Date.now()}-${nextIdx}`;
    const newGroup = {
      id: newId,
      name: `Lineage ${nextIdx + 1}`,
      baseColor: palette[nextIdx % palette.length],
      members: [],
    };
    updateGroups((prev) => [...prev, newGroup]);
    setActiveGroupId(newId);
  };

  const handleDeleteGroup = (groupId) => {
    updateGroups((prev) => {
      const next = prev.filter((g) => g.id !== groupId);
      if (activeGroupId === groupId) {
        setActiveGroupId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleAssignLabel = (label, targetGroupId) => {
    if (!label || !targetGroupId) return;
    updateGroups((prev) =>
      prev.map((g) => {
        const cleaned = g.members.filter((m) => m !== label);
        if (g.id === targetGroupId) {
          return { ...g, members: [...cleaned, label] };
        }
        return { ...g, members: cleaned };
      }),
    );
  };

  const handleUnassignLabel = (label) => {
    updateGroups((prev) =>
      prev.map((g) => ({
        ...g,
        members: g.members.filter((m) => m !== label),
      })),
    );
  };

  const handleMoveMember = (groupId, memberIdx, delta) => {
    updateGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        const targetIdx = memberIdx + delta;
        if (targetIdx < 0 || targetIdx >= g.members.length) return g;
        const nextMembers = [...g.members];
        const [item] = nextMembers.splice(memberIdx, 1);
        nextMembers.splice(targetIdx, 0, item);
        return { ...g, members: nextMembers };
      }),
    );
  };

  const handleApplyMajorPalette = (paletteColors) => {
    updateGroups((prev) =>
      prev.map((g, idx) => ({
        ...g,
        baseColor: paletteColors[idx % paletteColors.length],
      })),
    );
  };

  // Auto-group subtypes using majority vote from another metadata column
  const handleAutoGroup = (otherCol) => {
    setAutoGroupCol(otherCol);
    if (!otherCol || !obsData?.[categoryCol] || !obsData?.[otherCol]) return;
    const srcArr = obsData[categoryCol];
    const refArr = obsData[otherCol];
    const votes = {}; // { subtype: { refVal: count } }
    for (let i = 0; i < srcArr.length; i++) {
      const s = srcArr[i];
      const r = refArr[i];
      if (!s || s === "nan" || s === "None" || !r || r === "nan" || r === "None")
        continue;
      if (!votes[s]) votes[s] = {};
      votes[s][r] = (votes[s][r] || 0) + 1;
    }

    const grouped = new Map();
    uniqueLabels.forEach((lbl) => {
      const counts = votes[lbl];
      if (!counts) return;
      let bestRef = null;
      let bestCnt = -1;
      Object.entries(counts).forEach(([refVal, cnt]) => {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestRef = refVal;
        }
      });
      if (bestRef) {
        if (!grouped.has(bestRef)) grouped.set(bestRef, []);
        grouped.get(bestRef).push(lbl);
      }
    });

    const palette = MAJOR_GROUP_PALETTES[0].colors;
    const nextGroups = Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([name, members], idx) => ({
        id: `auto-${idx}-${name}`,
        name,
        baseColor: palette[idx % palette.length],
        members,
      }));

    if (nextGroups.length > 0) {
      updateGroups(nextGroups);
      setActiveGroupId(nextGroups[0].id);
    }
  };

  const handleApplyAllShades = () => {
    if (totalAssigned === 0) return;
    onApplyShades(shadeMap);
    setAppliedFlash(`Applied shades to ${totalAssigned} labels!`);
    setTimeout(() => setAppliedFlash(""), 3000);
  };

  const handleSaveMerged = () => {
    if (!onSaveMergedCategory || totalAssigned === 0) return;
    const cleanName = (mergedName || `${categoryCol} (Lineages)`).trim();
    if (!cleanName) return;
    const nonEmptyGroups = groups.filter((g) => g.members.length > 0);
    if (nonEmptyGroups.length === 0) return;
    onSaveMergedCategory({
      name: cleanName,
      sourceCol: categoryCol,
      groups: nonEmptyGroups.map((g) => ({
        name: g.name.trim() || "Group",
        baseColor: g.baseColor,
        members: g.members,
      })),
    });
    setSavedCategoryFlash(`Saved "${cleanName}" as Color By category!`);
    setTimeout(() => setSavedCategoryFlash(""), 3500);
  };

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Top Lineage Studio Controls */}
      <div className="bg-app border border-borderLight rounded-lg p-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleAddGroup}
          className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md bg-primary text-textInverse hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus size={14} aria-hidden="true" />
          Add Lineage Group
        </button>

        {/* Major Group Palettes */}
        <div className="flex items-center gap-1.5 flex-wrap border-l border-borderMain pl-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
            Group Colors:
          </span>
          {MAJOR_GROUP_PALETTES.map((pal) => (
            <button
              key={pal.id}
              type="button"
              onClick={() => handleApplyMajorPalette(pal.colors)}
              className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded border border-borderMain bg-panel text-[11px] font-semibold text-textMain hover:border-primary hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
              title={`Assign ${pal.name} base hues to all groups`}
            >
              <span className="inline-flex gap-0.5">
                {pal.colors.slice(0, 4).map((hex) => (
                  <span
                    key={hex}
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
              {pal.name.split(" (")[0]}
            </button>
          ))}
        </div>

        {/* Auto-group from another column */}
        {availableOtherCols.length > 0 && (
          <div className="flex items-center gap-1.5 border-l border-borderMain pl-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted whitespace-nowrap">
              Auto-group:
            </span>
            <select
              aria-label="Auto-group subtypes from another column"
              value={autoGroupCol}
              onChange={(e) => handleAutoGroup(e.target.value)}
              className="border border-borderMain bg-panel px-2 h-7 rounded text-[11px] font-medium text-textMain outline-none focus:border-primary max-w-[160px]"
            >
              <option value="">From column…</option>
              {availableOtherCols.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Spread + Reverse */}
        <div className="flex items-center gap-2 ml-auto flex-wrap">
          <SlidingPillGroup
            value={spread}
            className="inline-flex h-7 rounded-md border border-borderMain bg-borderLight p-0.5 text-[11px] font-bold"
            pillClassName="rounded bg-panel shadow-sm"
            role="group"
            aria-label="Shade spread"
          >
            {[
              { id: "subtle", label: "Subtle" },
              { id: "balanced", label: "Balanced" },
              { id: "vivid", label: "Vivid" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={spread === opt.id}
                onClick={() => setSpread(opt.id)}
                className={`relative z-10 px-2 h-full rounded transition-colors cursor-pointer ${
                  spread === opt.id
                    ? "text-primary-dark"
                    : "text-textMuted hover:text-textMain"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </SlidingPillGroup>

          <button
            type="button"
            onClick={() => setReverseOrder((v) => !v)}
            className={`px-2.5 h-7 rounded border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              reverseOrder
                ? "border-primary bg-primary-light text-primary-dark"
                : "border-borderMain bg-panel text-textMuted hover:text-textMain"
            }`}
            title="Flip shade gradient direction (Light→Dark vs Dark→Light)"
          >
            {reverseOrder ? "Dark → Light" : "Light → Dark"}
          </button>

          <button
            type="button"
            disabled={totalAssigned === 0}
            onClick={handleApplyAllShades}
            className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-md bg-primary text-textInverse hover:bg-primary-dark text-xs font-bold shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <Sparkles size={13} aria-hidden="true" />
            Apply Shades ({totalAssigned})
          </button>
        </div>
      </div>

      {/* Status Toasts + Optional Phase 2 Save-as-Category Bar */}
      {(appliedFlash || savedCategoryFlash || onSaveMergedCategory) && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-panel border border-borderLight rounded-lg px-3.5 py-2.5">
          {onSaveMergedCategory ? (
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <Layers size={14} className="text-primary shrink-0" />
              <span className="text-xs font-bold text-textMain whitespace-nowrap">
                Save as &ldquo;Color By&rdquo; Category:
              </span>
              <input
                type="text"
                value={mergedName}
                onChange={(e) => setMergedName(e.target.value)}
                placeholder={`${categoryCol} (Lineages)`}
                aria-label="New merged category name"
                className="border border-borderMain bg-app px-2.5 h-7 rounded text-xs w-52 outline-none focus:border-primary text-textMain"
              />
              <button
                type="button"
                disabled={totalAssigned === 0}
                onClick={handleSaveMerged}
                className="px-3 h-7 rounded border border-primary bg-primary-light text-primary-dark hover:bg-primary hover:text-textInverse text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                Save Merged Category
              </button>
            </div>
          ) : (
            <div />
          )}

          {(appliedFlash || savedCategoryFlash) && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-success-dark bg-success-light px-2.5 py-1 rounded">
              <Check size={13} aria-hidden="true" />
              {savedCategoryFlash || appliedFlash}
            </span>
          )}
        </div>
      )}

      {/* Unassigned Labels Pool */}
      <div className="bg-app border border-dashed border-borderMain rounded-lg p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
            Unassigned Labels ({unassignedLabels.length})
          </span>
          <span className="text-[11px] text-textMuted">
            Drag into a lineage card, or select a lineage card and click labels
            to assign quickly.
          </span>
        </div>

        {unassignedLabels.length === 0 ? (
          <div className="text-xs text-success-dark font-semibold py-1">
            All {uniqueLabels.length} labels assigned to lineage groups!
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
            {unassignedLabels.map((lbl) => (
              <button
                key={lbl}
                type="button"
                draggable
                onDragStart={(e) => {
                  setDragLabel(lbl);
                  e.dataTransfer.setData("text/plain", lbl);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => {
                  setDragLabel(null);
                  setDragOverGroupId(null);
                }}
                onClick={() => {
                  if (activeGroupId) handleAssignLabel(lbl, activeGroupId);
                }}
                title={
                  activeGroupId
                    ? `Click to add to "${groups.find((g) => g.id === activeGroupId)?.name || "selected group"}" or drag to any group`
                    : "Drag to a lineage group"
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-borderMain bg-panel hover:border-primary hover:bg-primary-light/50 text-xs font-medium text-textMain transition-colors cursor-grab active:cursor-grabbing"
              >
                <GripVertical
                  size={11}
                  className="text-textMuted shrink-0"
                  aria-hidden="true"
                />
                <span>{lbl}</span>
                <span className="text-[10px] text-textMuted tabular-nums">
                  ({(labelCounts[lbl] || 0).toLocaleString()})
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Lineage Group Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pb-4">
        {groups.map((grp) => {
          const isSelected = activeGroupId === grp.id;
          const isDropTarget = dragOverGroupId === grp.id;
          const shades = generateLineageShades(
            grp.baseColor,
            Math.max(grp.members.length, 4),
            spread,
            reverseOrder,
          );

          return (
            <div
              key={grp.id}
              onClick={() => setActiveGroupId(grp.id)}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOverGroupId !== grp.id) setDragOverGroupId(grp.id);
              }}
              onDragLeave={() => {
                if (dragOverGroupId === grp.id) setDragOverGroupId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const dropped =
                  e.dataTransfer.getData("text/plain") || dragLabel;
                if (dropped) handleAssignLabel(dropped, grp.id);
                setDragLabel(null);
                setDragOverGroupId(null);
                setActiveGroupId(grp.id);
              }}
              className={`bg-panel rounded-lg border flex flex-col overflow-hidden transition-all ${
                isDropTarget
                  ? "border-primary ring-2 ring-primary/30 shadow-md"
                  : isSelected
                    ? "border-primary/70 ring-1 ring-primary/20 shadow-sm"
                    : "border-borderLight shadow-sm hover:border-borderMain"
              }`}
            >
              {/* Live Shade Preview Strip */}
              <div className="h-2 flex w-full">
                {shades.map((hex, i) => (
                  <div
                    key={`${grp.id}-strip-${i}`}
                    className="flex-1 h-full"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>

              {/* Group Header */}
              <div className="px-3 py-2 bg-app border-b border-borderLight flex items-center gap-2">
                <label
                  className="relative w-6 h-6 rounded border border-borderMain overflow-hidden shrink-0 cursor-pointer shadow-inner"
                  style={{ backgroundColor: grp.baseColor }}
                  title="Pick major lineage base color"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="color"
                    value={grp.baseColor}
                    onChange={(e) => {
                      const nextHex = e.target.value.toUpperCase();
                      updateGroups((prev) =>
                        prev.map((item) =>
                          item.id === grp.id
                            ? { ...item, baseColor: nextHex }
                            : item,
                        ),
                      );
                    }}
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  />
                </label>

                <input
                  type="text"
                  value={grp.name}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    updateGroups((prev) =>
                      prev.map((item) =>
                        item.id === grp.id ? { ...item, name: nextName } : item,
                      ),
                    );
                  }}
                  aria-label="Lineage group name"
                  className="flex-1 min-w-0 bg-transparent text-xs font-bold text-textMain outline-none border-b border-transparent focus:border-primary px-0.5"
                />

                <span className="text-[10px] font-semibold text-textMuted tabular-nums shrink-0">
                  {grp.members.length}
                </span>

                {groups.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteGroup(grp.id);
                    }}
                    title="Delete group (returns labels to Unassigned)"
                    aria-label={`Delete ${grp.name}`}
                    className="w-6 h-6 inline-flex items-center justify-center rounded text-textMuted hover:text-danger hover:bg-danger-light/40 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Quick Base Color Swatches */}
              <div
                className="px-3 py-1.5 border-b border-borderLight/60 flex items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                {MAJOR_GROUP_PALETTES[0].colors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      updateGroups((prev) =>
                        prev.map((item) =>
                          item.id === grp.id
                            ? { ...item, baseColor: hex }
                            : item,
                        ),
                      )
                    }
                    className={`w-4 h-4 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                      grp.baseColor.toUpperCase() === hex
                        ? "border-textMain ring-1 ring-textMain/40 scale-110"
                        : "border-black/15"
                    }`}
                    style={{ backgroundColor: hex }}
                    title={`Set base color to ${hex}`}
                  />
                ))}
              </div>

              {/* Assigned Subtypes List */}
              <div className="p-2.5 flex-1 flex flex-col gap-1.5 min-h-[96px]">
                {grp.members.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-[11px] text-textMuted text-center px-2 py-4 border border-dashed border-borderLight rounded">
                    {isSelected
                      ? "Drop labels here or click any Unassigned label above"
                      : "Drop labels here"}
                  </div>
                ) : (
                  grp.members.map((lbl, idx) => {
                    const shadeHex = shadeMap[lbl] || grp.baseColor;
                    return (
                      <div
                        key={lbl}
                        draggable
                        onDragStart={(e) => {
                          e.stopPropagation();
                          setDragLabel(lbl);
                          e.dataTransfer.setData("text/plain", lbl);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          setDragLabel(null);
                          setDragOverGroupId(null);
                        }}
                        className="flex items-center gap-2 px-2 py-1 rounded border border-borderLight bg-app/70 hover:bg-app text-xs group cursor-grab active:cursor-grabbing"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-black/15 shrink-0"
                          style={{ backgroundColor: shadeHex }}
                          title={shadeHex}
                        />
                        <span className="font-medium text-textMain truncate flex-1">
                          {lbl}
                        </span>
                        <span className="font-mono text-[10px] text-textMuted hidden sm:inline">
                          {shadeHex}
                        </span>
                        <div className="inline-flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveMember(grp.id, idx, -1);
                            }}
                            title="Move up (lighter shade)"
                            aria-label={`Move ${lbl} up`}
                            className="w-5 h-5 inline-flex items-center justify-center rounded text-textMuted hover:text-textMain disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === grp.members.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveMember(grp.id, idx, 1);
                            }}
                            title="Move down (darker shade)"
                            aria-label={`Move ${lbl} down`}
                            className="w-5 h-5 inline-flex items-center justify-center rounded text-textMuted hover:text-textMain disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUnassignLabel(lbl);
                            }}
                            title="Remove from group"
                            aria-label={`Remove ${lbl}`}
                            className="w-5 h-5 inline-flex items-center justify-center rounded text-textMuted hover:text-danger cursor-pointer"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
