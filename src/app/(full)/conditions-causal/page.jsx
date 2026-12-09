"use client";

import dynamic from "next/dynamic";

const ConditionsCausal = dynamic(
  () => import("../../../views/ConditionsCausal"),
  { ssr: false },
);

export default function Page() {
  return <ConditionsCausal />;
}
