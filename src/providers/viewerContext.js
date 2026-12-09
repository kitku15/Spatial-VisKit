"use client";

import { createContext, useContext } from "react";

// Kept dependency-free on purpose: route wrappers import these hooks during
// server compilation, so this module must not touch window/config.

export const DatasetContext = createContext(null);
export const ViewerContext = createContext(null);
export const UIContext = createContext(null);

/** { dataUrl, configB64, appMode, appTitle } resolved from ?data=&config=&mode=&title= */
export function useDataset() {
  const ctx = useContext(DatasetContext);
  if (!ctx) throw new Error("useDataset must be used inside <Providers>");
  return ctx;
}

/** Metadata, applied/selected N/R/embedding, custom colors, refresh signals. */
export function useViewer() {
  const ctx = useContext(ViewerContext);
  if (!ctx) throw new Error("useViewer must be used inside <Providers>");
  return ctx;
}

/** Lightweight shell UI toggles (sidebar, settings modal) isolated from data views. */
export function useUI() {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error("useUI must be used inside <Providers>");
  return ctx;
}
