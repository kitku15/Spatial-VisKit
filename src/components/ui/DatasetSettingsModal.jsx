import { useState, useEffect } from "react";
import { Download, Settings, X } from "lucide-react";

export default function DatasetSettingsModal({
  isOpen,
  onClose,
  datasetConfig,
  allColumns,
}) {
  const [formData, setFormData] = useState({});

  useEffect(() => {
    if (datasetConfig && isOpen) {
      setFormData({
        slide_col: datasetConfig.slide_col || "",
        sample_col: datasetConfig.sample_col || "",
        spatial_key: datasetConfig.spatial_key || "",
        vitessce_dot_size: datasetConfig.vitessce_dot_size || 2,
        primary_annotation: datasetConfig.primary_annotation || "",
      });
    }
  }, [datasetConfig, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleApply = () => {
    const overrides = {};
    Object.keys(formData).forEach((k) => {
      if (formData[k] !== datasetConfig[k]) overrides[k] = formData[k];
    });

    const params = new URLSearchParams(window.location.search);

    // If there are overrides, encode them. If empty, remove the config param.
    if (Object.keys(overrides).length > 0) {
      const currentConfig = params.get("config")
        ? JSON.parse(atob(params.get("config")))
        : {};
      const mergedConfig = { ...currentConfig, ...overrides };
      params.set("config", btoa(JSON.stringify(mergedConfig)));
    }

    // Update the URL and trigger a reload to apply safely
    window.location.search = params.toString();
  };

  const handleDownload = () => {
    const fullConfig = { ...datasetConfig, ...formData };
    const blob = new Blob([JSON.stringify(fullConfig, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dataset_config.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const categoricalColumns = allColumns.filter((c) => !c.startsWith("_"));

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dataset-settings-title"
        className="bg-panel text-textMain border border-borderMain rounded-xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh] overflow-hidden"
      >
        <div className="flex justify-between items-center px-5 py-4 border-b border-borderLight bg-panel">
          <h2
            id="dataset-settings-title"
            className="text-base font-bold text-textMain flex items-center gap-2"
          >
            <Settings size={18} className="text-primary" aria-hidden="true" />
            Dataset Configuration
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1 rounded text-textMuted hover:text-danger hover:bg-danger-light transition-colors cursor-pointer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 flex-1 overflow-y-auto flex flex-col gap-5 text-sm bg-panel">
          <p className="text-textMuted text-xs leading-relaxed">
            Changes apply to your current session. Download the config file to
            make them permanent for this dataset.
          </p>

          <label className="flex flex-col gap-1.5">
            <span className="font-semibold text-textMain text-xs">
              Cell Point Size
            </span>
            <input
              type="number"
              step="0.5"
              className="border border-borderMain rounded-md px-3 py-2 bg-app text-textMain outline-none focus:border-primary"
              value={formData.vitessce_dot_size || 2}
              onChange={(e) =>
                handleChange("vitessce_dot_size", parseFloat(e.target.value))
              }
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-semibold text-textMain text-xs">
              Spatial Coordinates Field
            </span>
            <input
              type="text"
              className="border border-borderMain rounded-md px-3 py-2 bg-app text-textMain outline-none focus:border-primary"
              value={formData.spatial_key || ""}
              onChange={(e) => handleChange("spatial_key", e.target.value)}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-semibold text-textMain text-xs">
              Slide Column
            </span>
            <select
              className="border border-borderMain rounded-md px-3 py-2 bg-app text-textMain outline-none focus:border-primary cursor-pointer"
              value={formData.slide_col}
              onChange={(e) => handleChange("slide_col", e.target.value)}
            >
              <option value="">-- None --</option>
              {categoricalColumns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-semibold text-textMain text-xs">
              Sample Column
            </span>
            <select
              className="border border-borderMain rounded-md px-3 py-2 bg-app text-textMain outline-none focus:border-primary cursor-pointer"
              value={formData.sample_col}
              onChange={(e) => handleChange("sample_col", e.target.value)}
            >
              <option value="">-- None --</option>
              {categoricalColumns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="px-5 py-3.5 border-t border-borderLight bg-app flex justify-between items-center gap-3">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-primary font-bold border border-primary rounded-md bg-panel hover:bg-primary hover:text-textInverse transition-colors cursor-pointer"
          >
            <Download size={14} aria-hidden="true" />
            Download JSON
          </button>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-textMuted hover:text-textMain transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-5 py-2 text-xs bg-primary text-textInverse font-bold rounded-md hover:bg-primary-dark transition-colors shadow-sm cursor-pointer"
            >
              Apply Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
