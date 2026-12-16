"use client";

/**
 * Build a Next.js App Router path preserving current dataset query params
 * (`data`, `mode`, `title`, `config`, etc.) while merging extra deep-link params.
 */
export function buildCrossTabHref(pathname, extraParams = {}) {
  const params = new URLSearchParams();
  if (typeof window !== "undefined") {
    const current = new URLSearchParams(window.location.search);
    for (const key of ["data", "mode", "title", "config"]) {
      const val = current.get(key);
      if (val) params.set(key, val);
    }
  }
  Object.entries(extraParams).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function buildMultiplexHref(geneNames = []) {
  const clean = Array.from(
    new Set(
      (Array.isArray(geneNames) ? geneNames : [geneNames])
        .map((g) => String(g || "").trim())
        .filter(Boolean),
    ),
  ).slice(0, 5);
  return buildCrossTabHref(
    "/multiplex",
    clean.length ? { genes: clean.join(",") } : {},
  );
}

export function buildGseaHref(celltype, comparison) {
  return buildCrossTabHref("/gsea", { celltype, comparison });
}
