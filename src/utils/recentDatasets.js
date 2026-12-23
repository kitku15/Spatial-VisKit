const STORAGE_KEY = "svk_recent_datasets_v1";
const MAX_RECENTS = 8;

export const SAMPLE_DATASETS = [
  {
    id: "sample-cosmx-full",
    name: "Sample Dataset (CosMx)",
    platform: "CosMx SMI",
    mode: "full",
    description:
      "Pre-hosted scSpatial-Kit pipeline analysis outputs with cell segmentations, QC, spatial stats, DE, GSEA, and cell-cell communication.",
    url: "https://pub-e25e16386a87449cbfc5fb4e20e977f0.r2.dev/data_pCosMx_new",
  },
];

export function buildDatasetHref(url, mode, title) {
  return `/?data=${encodeURIComponent(url)}&mode=${encodeURIComponent(mode)}&title=${encodeURIComponent(title)}`;
}

export function getRecentDatasets() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.url === "string" &&
        typeof item.title === "string" &&
        (item.mode === "full" || item.mode === "lite"),
    );
  } catch {
    return [];
  }
}

export function recordRecentDataset({ url, mode, title, source = "remote" }) {
  if (typeof window === "undefined" || !url) return;
  try {
    const cleanUrl = url.replace(/\/$/, "");
    const existing = getRecentDatasets().filter(
      (item) => !(item.url === cleanUrl && item.mode === mode),
    );
    const next = [
      {
        url: cleanUrl,
        mode: mode === "lite" ? "lite" : "full",
        title: title || "Spatial Dataset",
        source,
        lastOpenedAt: Date.now(),
      },
      ...existing,
    ].slice(0, MAX_RECENTS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function removeRecentDataset(url, mode) {
  if (typeof window === "undefined") return [];
  try {
    const next = getRecentDatasets().filter(
      (item) => !(item.url === url && item.mode === mode),
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function formatRelativeTime(timestamp) {
  if (!timestamp) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString();
}
