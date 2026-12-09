"use client";

import dynamic from "next/dynamic";

const DataExport = dynamic(() => import("../../views/DataExport"), {
  ssr: false,
});

export default function Page() {
  return <DataExport />;
}
