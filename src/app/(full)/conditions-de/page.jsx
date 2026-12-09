"use client";

import dynamic from "next/dynamic";

const ConditionsDE = dynamic(() => import("../../../views/ConditionsDE"), {
  ssr: false,
});

export default function Page() {
  return <ConditionsDE />;
}
