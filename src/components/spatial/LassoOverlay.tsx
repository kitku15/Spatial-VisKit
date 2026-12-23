"use client";

import { useRef, useState } from "react";

type Props = {
  active: boolean;
  onComplete: (screenPoints: [number, number][]) => void;
  onCancel: () => void;
};

export default function LassoOverlay({ active, onComplete, onCancel }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [points, setPoints] = useState<[number, number][]>([]);
  const drawingRef = useRef(false);

  if (!active) return null;

  const getLocal = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const rect = svgRef.current!.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drawingRef.current = true;
    setPoints([getLocal(e)]);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawingRef.current) return;
    e.stopPropagation();
    const pt = getLocal(e);
    setPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 4) {
        return prev;
      }
      return [...prev, pt];
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawingRef.current) return;
    e.stopPropagation();
    drawingRef.current = false;
    const finalPts = points;
    setPoints([]);
    if (finalPts.length >= 3) {
      onComplete(finalPts);
    } else {
      onCancel();
    }
  };

  const pathStr =
    points.length > 0
      ? `M ${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L ")} Z`
      : "";

  return (
    <svg
      ref={svgRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="absolute inset-0 z-30 w-full h-full cursor-crosshair touch-none"
    >
      <rect x={0} y={0} width="100%" height="100%" fill="rgba(0,0,0,0.06)" />
      {pathStr && (
        <path
          d={pathStr}
          fill="rgba(236, 72, 153, 0.18)"
          stroke="#ec4899"
          strokeWidth={2}
          strokeDasharray="5 3"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
