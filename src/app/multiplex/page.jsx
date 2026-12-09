"use client";

import dynamic from "next/dynamic";

const MultiplexGeneOverlay = dynamic(
  () => import("../../views/MultiplexGeneOverlay"),
  { ssr: false },
);

export default function Page() {
  return <MultiplexGeneOverlay />;
}
