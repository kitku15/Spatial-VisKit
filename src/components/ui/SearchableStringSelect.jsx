"use client";

import { useState, useEffect, useRef, useMemo } from "react";

function rankMatches(options, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return options;
  const starts = [];
  const contains = [];
  for (const opt of options) {
    const lower = opt.toLowerCase();
    if (lower.startsWith(needle)) starts.push(opt);
    else if (lower.includes(needle)) contains.push(opt);
  }
  const closest = (a, b) => a.length - b.length || a.localeCompare(b);
  return [...starts.sort(closest), ...contains.sort(closest)];
}

export default function SearchableStringSelect({
  options = [],
  onSelect,
  placeholder,
  presets = [],
  selected = null,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = useMemo(
    () => rankMatches(options, search),
    [options, search],
  );

  const safeActive =
    filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  const choose = (opt) => {
    onSelect(opt);
    setSearch("");
    setIsOpen(false);
    setActiveIndex(0);
  };

  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setIsOpen(true);
      if (filtered.length > 0) {
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((safeActive + step + filtered.length) % filtered.length);
      }
    } else if (e.key === "Enter" && isOpen && filtered.length > 0) {
      e.preventDefault();
      const needle = search.trim().toLowerCase();
      const exact = needle
        ? filtered.find((m) => m.toLowerCase() === needle)
        : null;
      choose(exact ?? filtered[safeActive]);
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <input
        type="text"
        className="border border-borderMain p-2 rounded w-full bg-panel text-textMain text-sm focus:border-primary outline-none"
        placeholder={placeholder}
        value={search}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => {
          setSearch(e.target.value);
          setIsOpen(true);
          setActiveIndex(0);
        }}
        onFocus={() => setIsOpen(true)}
        onClick={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
      />
      {isOpen && (
        <div
          role="listbox"
          className="absolute z-20 w-full mt-1 bg-panel border border-borderMain rounded shadow-lg max-h-48 overflow-y-auto"
        >
          {filtered.length === 0 ? (
            <div className="p-2 text-xs text-textMuted">No matches</div>
          ) : (
            filtered.map((opt, idx) => (
              <div
                key={opt}
                role="option"
                aria-selected={idx === safeActive}
                className={`p-2 text-sm cursor-pointer transition-colors ${
                  idx === safeActive
                    ? "bg-primary-light text-primary-dark font-semibold"
                    : "hover:bg-primary-light/60 text-textMain"
                }`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(opt)}
              >
                {opt}
              </div>
            ))
          )}
        </div>
      )}
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => choose(preset)}
              className={`px-2 py-0.5 text-xs rounded border transition-colors cursor-pointer ${
                preset === selected
                  ? "bg-primary-light text-primary-dark border-primary font-semibold"
                  : "bg-app text-textMain border-borderMain hover:border-primary hover:text-primary"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
