"use client";

import SlidingPillGroup from "./SlidingPillGroup";

const SIMPLE_SLIDE_RE = /^(?:slide[_\-\s]*)?(\d+)$/i;

function formatSlidePillLabel(slide, allLabel = "All") {
  if (slide === "All") return allLabel;
  const m = String(slide).match(SIMPLE_SLIDE_RE);
  return m ? m[1] : String(slide);
}

function sortSlidesNaturally(slides = []) {
  return [...slides].sort((a, b) => {
    if (a === "All" && b !== "All") return -1;
    if (b === "All" && a !== "All") return 1;
    return String(a).localeCompare(String(b), undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
}

/**
 * Smart slide selector:
 * - Always natural-sorts slide IDs ("All" first, then numeric/natural order).
 * - 1 option: renders a non-interactive static badge (no misleading dropdown).
 * - Simple numbered slides (e.g. Slide_1, Slide_2) or <= 5 slides: iOS sliding pills
 *   showing just the slide numbers ("All", "1", "2", ...).
 * - Many custom-named slides: falls back to a standard <select>.
 */
export default function SlideSelector({
  slides = [],
  value,
  onChange,
  allLabel = "All",
  ariaLabel = "Select slide",
  className = "",
}) {
  const sortedSlides = sortSlidesNaturally(slides);

  if (sortedSlides.length <= 1) {
    const only = sortedSlides[0] || value || allLabel;
    return (
      <span
        className={`px-2.5 h-8 inline-flex items-center rounded-md border border-borderLight bg-app text-xs font-semibold text-textMuted select-none ${className}`}
        title="Only one slide available"
      >
        {only === "All" ? allLabel : only}
      </span>
    );
  }

  const nonAll = sortedSlides.filter((s) => s !== "All");
  const allSimpleNumbered =
    nonAll.length > 0 && nonAll.every((s) => SIMPLE_SLIDE_RE.test(String(s)));

  if ((allSimpleNumbered && sortedSlides.length <= 8) || sortedSlides.length <= 5) {
    return (
      <SlidingPillGroup
        value={value}
        className={`inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 h-8 ${className}`}
        pillClassName="rounded bg-panel shadow-sm ring-1 ring-black/[0.08]"
        role="group"
        aria-label={ariaLabel}
      >
        {sortedSlides.map((s) => {
          const active = value === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(s)}
              title={s === "All" ? "All Slides" : String(s)}
              className={`relative z-10 px-2.5 h-full rounded text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                active
                  ? "text-ink"
                  : "text-textMuted hover:text-textMain"
              }`}
            >
              {formatSlidePillLabel(s, allLabel)}
            </button>
          );
        })}
      </SlidingPillGroup>
    );
  }

  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`border border-borderMain rounded-md px-2.5 h-8 text-xs font-medium bg-panel text-textMain outline-none focus:border-borderDark cursor-pointer ${className}`}
    >
      {sortedSlides.map((s) => (
        <option key={s} value={s}>
          {s === "All" ? allLabel : s}
        </option>
      ))}
    </select>
  );
}

