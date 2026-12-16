import { useState, useEffect } from "react";

export function useCustomColors() {
  const [customColors, setCustomColors] = useState(() => {
    if (typeof window === "undefined") return {};
    const savedColors = localStorage.getItem("app_custom_colors");
    if (savedColors) {
      try {
        return JSON.parse(savedColors);
      } catch (e) {
        console.warn("Failed to parse custom colors from local storage", e);
      }
    }
    return {};
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem("app_custom_colors", JSON.stringify(customColors));
    } catch {
      // Ignore storage quota errors
    }
  }, [customColors]);

  return [customColors, setCustomColors];
}
