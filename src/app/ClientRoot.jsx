"use client";

// Install the WebGL preserveDrawingBuffer monkey-patch synchronously in the
// root client bundle before any dynamic route chunk (Vitessce/Deck.gl) loads.
import "../providers/canvasPatch";
import dynamic from "next/dynamic";

// The whole viewer is browser-only (window/sessionStorage at module scope,
// WebGL, Plotly, Vitessce), so Providers + shell are loaded with ssr:false.
const Providers = dynamic(() => import("../providers/Providers"), {
  ssr: false,
  loading: () => <div className="p-6">Loading...</div>,
});
const TempThemePlayground = dynamic(
  () => import("../components/ui/TempThemePlayground"),
  { ssr: false },
);

export default function ClientRoot({ children }) {
  return (
    <>
      <Providers>{children}</Providers>
      <TempThemePlayground />
    </>
  );
}
