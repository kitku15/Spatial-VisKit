"use client";

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Canonical searchable dropdown supporting both gene objects ({ original, safe })
 * and plain string options. Replaces duplicated local SearchableSelect copies.
 */
export default function SearchableSelect({
  options = [],
  value = null,
  onChange,
  placeholder = "Search…",
  ariaLabel,
  className = "flex-1 min-w-0 max-w-[210px]",
  maxItems = 200,
}) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  const getLabel = (opt) =>
    opt == null ? "" : typeof opt === "string" ? opt : String(opt.original ?? "");
  const getKey = (opt) =>
    opt == null ? "" : typeof opt === "string" ? opt : String(opt.safe ?? opt.original ?? "");

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => getLabel(opt).toLowerCase().includes(q));
  }, [options, search]);

  const valueLabel = getLabel(value);

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div
        className="border border-borderMain bg-panel px-2 h-8 rounded-md flex items-center justify-between cursor-text focus-within:border-primary transition-colors"
        onClick={() => setIsOpen(true)}
      >
        <input
          type="text"
          aria-label={ariaLabel || placeholder}
          className="outline-none flex-1 w-full text-xs px-1 bg-transparent truncate text-textMain placeholder:text-textMuted/70"
          placeholder={valueLabel || placeholder}
          value={isOpen ? search : valueLabel}
          onChange={(e) => {
            setSearch(e.target.value);
            setIsOpen(true);
          }}
        />
        <button
          type="button"
          aria-label="Toggle options"
          className="text-textMuted px-1.5 cursor-pointer hover:text-textMain shrink-0 text-[10px]"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen((v) => !v);
          }}
        >
          ▼
        </button>
      </div>

      {isOpen && (
        <div className="absolute z-50 w-full mt-1 bg-panel border border-borderMain rounded-md shadow-lg max-h-52 overflow-y-auto">
          {filteredOptions.length > 0 ? (
            filteredOptions.slice(0, maxItems).map((opt) => (
              <div
                key={getKey(opt)}
                className="px-2.5 py-1.5 text-xs text-textMain hover:bg-primary-light hover:text-primary-dark cursor-pointer truncate"
                onClick={() => {
                  onChange(opt);
                  setSearch("");
                  setIsOpen(false);
                }}
              >
                {getLabel(opt)}
              </div>
            ))
          ) : (
            <div className="px-2.5 py-2 text-xs text-textMuted italic">
              No matches found
            </div>
          )}
        </div>
      )}
    </div>
  );
}
