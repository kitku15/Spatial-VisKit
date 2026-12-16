"use client";

import { useViewer } from "../../providers/viewerContext";

// These analysis pages need the full pipeline output (APP_MODE === "full").
export default function FullModeLayout({ children }) {
  const { isFullMode } = useViewer();
  if (!isFullMode) {
    return <div className="p-6">This page requires Full Pipeline Output.</div>;
  }
  return children;
}
