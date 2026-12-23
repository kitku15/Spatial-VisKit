"use client";

import SlideSelector from "./SlideSelector";

/**
 * Canonical inline Slide & Sample scope filter pair.
 * Uniform h-8 (or h-7 when size="sm" in compact sub-card headers),
 * clean inline "Slide:" / "Sample:" labels, and single-option disabling.
 */
export default function SlideSampleFilterBar({
  slides = [],
  selectedSlide,
  onSlideChange,
  samples = [],
  selectedSample,
  onSampleChange,
  showSample = true,
  allowAllSamples = true,
  allValue = "All",
  allSampleLabel = "All Samples",
  showLabels = true,
  size = "md",
  slideAriaLabel = "Select slide",
  sampleAriaLabel = "Select sample",
  className = "",
}) {
  const isSm = size === "sm";
  const heightCls = isSm ? "h-7" : "h-8";
  const textCls = isSm ? "text-[11px]" : "text-xs";

  const normalizedSlides = slides.map((s) => (s === allValue ? "All" : s));
  const normalizedSlideVal = selectedSlide === allValue ? "All" : selectedSlide;

  const filteredSamples = allowAllSamples
    ? samples
    : samples.filter((s) => s !== allValue && s !== "All");

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}
    >
      <div
        className={`${textCls} font-semibold flex items-center gap-1.5 text-textMain`}
      >
        {showLabels && <span className="text-textMuted">Slide:</span>}
        <SlideSelector
          slides={normalizedSlides}
          value={normalizedSlideVal}
          onChange={(next) =>
            onSlideChange(next === "All" ? allValue : next)
          }
          ariaLabel={slideAriaLabel}
          className={isSm ? "!h-7" : ""}
        />
      </div>

      {showSample && (
        <label
          className={`${textCls} font-semibold flex items-center gap-1.5 text-textMain`}
        >
          {showLabels && <span className="text-textMuted">Sample:</span>}
          <select
            aria-label={sampleAriaLabel}
            value={selectedSample}
            onChange={(e) => onSampleChange(e.target.value)}
            disabled={filteredSamples.length <= 1}
            className={`border border-borderMain rounded-md px-2.5 ${heightCls} ${textCls} min-w-[135px] max-w-[185px] bg-panel text-textMain font-normal outline-none focus:border-primary cursor-pointer disabled:opacity-55 disabled:bg-app disabled:cursor-not-allowed`}
          >
            {filteredSamples.map((s) => (
              <option key={s} value={s}>
                {s === allValue || s === "All" ? allSampleLabel : s}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
