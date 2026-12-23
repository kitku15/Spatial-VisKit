"use client";

import dynamic from "next/dynamic";

const PipelineConfigurator = dynamic(
  () => import("../../components/configure/PipelineConfigurator"),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-app flex items-center justify-center text-sm text-textMuted">
        Loading scSpatial-Kit Configurator...
      </div>
    ),
  },
);

export default function ConfigurePage() {
  return <PipelineConfigurator />;
}
