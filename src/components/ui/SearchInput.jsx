"use client";

import { Search, X } from "lucide-react";

/**
 * Canonical search/filter input with leading search icon and one-click clear button.
 */
export default function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  ariaLabel,
  size = "md",
  className = "w-44",
}) {
  const isSm = size === "sm";
  return (
    <div
      className={`relative inline-flex items-center border border-borderMain bg-panel rounded-md focus-within:border-primary transition-colors ${
        isSm ? "h-7" : "h-8"
      } ${className}`}
    >
      <Search
        size={isSm ? 12 : 13}
        aria-hidden="true"
        className="absolute left-2 text-textMuted pointer-events-none shrink-0"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className={`w-full h-full bg-transparent outline-none text-textMain placeholder:text-textMuted/70 ${
          isSm ? "pl-6 pr-6 text-[11px]" : "pl-7 pr-6 text-xs"
        }`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-1.5 w-4 h-4 inline-flex items-center justify-center rounded text-textMuted hover:text-textMain cursor-pointer"
        >
          <X size={11} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

