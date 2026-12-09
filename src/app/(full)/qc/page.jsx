"use client";

import dynamic from "next/dynamic";

const QualityControl = dynamic(() => import("../../../views/QualityControl"), {
  ssr: false,
});

export default function Page() {
  return <QualityControl />;
}
