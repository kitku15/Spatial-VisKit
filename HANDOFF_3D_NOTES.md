# Spatial3DModelling → Spatial-VisKit Integration Handoff Notes

`Spatial-VisKit` has been aligned to **Next.js 16.5.2**, **React 19.3.0**, **TypeScript 5 (`allowJs: true`, `strict: true`)**, **Vitessce 4.3.4**, **Three.js `^0.187.0`**, **`lucide-react@^1.66.0`**, and **`@fontsource-variable/inter@^5.3.0`** so `Spatial3DModelling` components can be merged cleanly.

Keep these 4 integration rules in mind when porting 3D UI components into `Spatial-VisKit`:

1. **Path Alias (`@/*` → `./src/*`):**
   - `Spatial3DModelling` maps `@/*` to `./*`, whereas `Spatial-VisKit` maps `@/*` to `./src/*` in `tsconfig.json`.
   - Place ported `components/` and `lib/` modules under `src/` (e.g., `src/components/3d/...` or `src/lib/...`) so `@/` imports resolve without rewriting.

2. **Scope Dark 3D CSS (Do Not Import `globals.css` Globally):**
   - `Spatial-VisKit` uses Tailwind v3 with a light theme and scrollable layout (`src/index.css`).
   - `Spatial3DModelling/web/app/globals.css` defines unscoped `:root` dark variables, `* { margin: 0 }`, `html, body { overflow: hidden }`, and bare element selectors (`button`, `select`, `input`, `h1`, `h2`).
   - Scope 3D styles inside a dedicated wrapper class (e.g., `.spatial-3d-root`) or CSS Module so they do not clobber `Spatial-VisKit`'s light theme or layout.

3. **Opt Three.js Canvases Out of `preserveDrawingBuffer: true`:**
   - `src/providers/canvasPatch.js` forces `preserveDrawingBuffer: true` on WebGL contexts by default so Vitessce/Deck.gl PNG exports work.
   - To keep Three.js rendering at full FPS, add `data-no-preserve-buffer` to any 3D container element (or `canvas.dataset.noPreserveBuffer = "true"` before creating `THREE.WebGLRenderer`). Only omit the attribute when taking a snapshot/capture.

4. **Keep `cacheComponents: false` (and `reactStrictMode: false`) in `next.config.mjs`:**
   - `Spatial-VisKit` is a client-side BYOD app (`ClientRoot.jsx` loads `Providers` with `ssr: false`) with a dynamic runtime API proxy (`export const dynamic = "force-dynamic"` in `src/app/api/[...path]/route.js`).
   - Keep `cacheComponents` disabled; `reactStrictMode: false` should also remain off while Vitessce 4 is mounted.
