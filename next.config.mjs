/** @type {import('next').NextConfig} */
const nextConfig = {
  // Produce a minimal standalone server bundle (.next/standalone/server.js)
  // for Docker builds; Vercel uses its native Next.js output pipeline.
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" } : {}),

  // Disabled because React 18 StrictMode double-invokes componentWillUnmount()
  // on Vitessce's class components (deleting this.contourLayers / cellSetsLayers)
  // before re-rendering the same instance, causing:
  //   "Uncaught TypeError: i is not iterable" in ScatterplotWrapper.
  reactStrictMode: false,

  // Ensure Vitessce and its underlying Deck.gl / Luma.gl ESM packages are
  // transpiled cleanly by Next.js's Webpack pipeline.
  transpilePackages: [
    "vitessce",
    "@vitessce/all",
    "@vitessce/gl",
    "@vitessce/scatterplot",
    "@vitessce/scatterplot-embedding",
    "@vitessce/spatial",
    "@vitessce/spatial-beta",
    "@vitessce/spatial-zarr",
    "@vitessce/spatial-three",
    "@vitessce/spatial-accelerated",
    "@deck.gl/core",
    "@deck.gl/layers",
    "@deck.gl/extensions",
    "@deck.gl/react",
    "@deck.gl/aggregation-layers",
    "@deck.gl/mesh-layers",
    "@luma.gl/core",
    "@luma.gl/engine",
    "@luma.gl/webgl",
    "@luma.gl/shadertools",
    "@luma.gl/gltools",
    "@luma.gl/constants",
  ],

  // Stub Vitessce v4's optional R3F/XR peer dependencies (only referenced by
  // Vitessce's unused 3D/XR chunks) so Turbopack builds cleanly without pulling
  // in @react-three/* alongside vanilla `three`.
  turbopack: {
    resolveAlias: {
      "@react-three/fiber": "./src/utils/emptyModule.js",
      "@react-three/drei": "./src/utils/emptyModule.js",
      "@react-three/xr": "./src/utils/emptyModule.js",
    },
  },

  // API proxying to BACKEND_INTERNAL_URL is handled at runtime by
  // src/app/api/[...path]/route.js so the same image works locally and in Docker.
};

export default nextConfig;
