"use client";

import dynamic from "next/dynamic";

const GSEAExplorer = dynamic(() => import("../../../views/GSEAExplorer"), {
  ssr: false,
});

export default function Page() {
  return <GSEAExplorer />;
}
