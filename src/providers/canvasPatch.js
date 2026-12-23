// HACK (moved from the old src/main.jsx): force all WebGL canvases to preserve
// their drawing buffer. Vitessce/Deck.gl defaults to preserveDrawingBuffer:
// false for performance, which makes canvas exports blank/white PNGs.
// Only imported from client-only code (Providers is loaded with ssr:false).
if (
  typeof window !== "undefined" &&
  !HTMLCanvasElement.prototype.__preserveBufferPatched
) {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    if (type === "webgl" || type === "webgl2") {
      // Allow high-FPS Three.js canvases to opt out explicitly without
      // bypassing Vitessce/Deck.gl (whose luma.gl context creation may pass
      // preserveDrawingBuffer: false by default).
      const optOut =
        this.dataset?.noPreserveBuffer === "true" ||
        Boolean(this.closest?.("[data-no-preserve-buffer]"));
      if (!optOut) {
        options = { ...(options || {}), preserveDrawingBuffer: true };
      }
    }
    return originalGetContext.call(this, type, options);
  };
  HTMLCanvasElement.prototype.__preserveBufferPatched = true;
}
