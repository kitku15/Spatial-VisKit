// No-op stub for optional Vitessce 3D peer dependencies (@react-three/fiber,
// @react-three/drei, @react-three/xr) that are lazily imported by Vitessce v4's
// unused `spatial-three` / `spatial-accelerated` chunks. Spatial-VisKit only
// mounts 2D Vitessce views (`spatial`, `scatterplot`) and uses vanilla `three`
// for any future 3D views.
const noop = () => null;

export const Canvas = noop;
export const Bvh = noop;
export const Center = noop;
export const Text = noop;
export const Line = noop;
export const OrbitControls = noop;
export const useThree = () => ({});
export const useFrame = noop;
export default {};
