"use client";

import { useState } from "react";

// BYOD Landing Page: shown when no ?data= URL is present (or restorable).
export default function ByodLanding() {
  const [inputUrl, setInputUrl] = useState("");
  const [inputMode, setInputMode] = useState("full");
  const [inputTitle, setInputTitle] = useState("My Analysis");

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="bg-paper p-8 rounded-lg shadow-lg border border-stroke max-w-lg w-full text-center">
        <h1 className="text-2xl font-bold text-label mb-2">
          Spatial Transcriptomics Explorer
        </h1>
        <p className="text-selpanel text-sm mb-6">
          Enter the public URL of your dataset (Cloudflare R2, AWS S3) to begin
          visualization.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            window.location.href = `/?data=${encodeURIComponent(inputUrl.trim())}&mode=${encodeURIComponent(inputMode)}&title=${encodeURIComponent(inputTitle)}`;
          }}
          className="flex flex-col gap-4 text-left"
        >
          <label className="flex flex-col gap-1">
            <span className="font-bold text-sm text-label">
              Dataset URL (Cloudflare R2 / AWS S3)
            </span>
            <input
              type="url"
              required
              className="w-full border border-stroke rounded p-3 bg-background text-label outline-none focus:border-primary"
              placeholder="e.g., https://pub-xyz.r2.dev/my-dataset"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
            />
          </label>

          <div className="flex gap-4">
            <label className="flex flex-col gap-1 flex-1">
              <span className="font-bold text-sm text-label">App Mode</span>
              <select
                className="w-full border border-stroke rounded p-3 bg-background text-label outline-none focus:border-primary cursor-pointer"
                value={inputMode}
                onChange={(e) => setInputMode(e.target.value)}
              >
                <option value="full">Full (All Analytics)</option>
                <option value="lite">Lite (Viewer Only)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 flex-1">
              <span className="font-bold text-sm text-label">
                Project Title
              </span>
              <input
                type="text"
                required
                className="w-full border border-stroke rounded p-3 bg-background text-label outline-none focus:border-primary"
                placeholder="My Analysis"
                value={inputTitle}
                onChange={(e) => setInputTitle(e.target.value)}
              />
            </label>
          </div>

          <button
            type="submit"
            className="w-full bg-primary text-white font-bold py-3 px-4 rounded hover:opacity-90 transition-opacity mt-2 shadow-sm"
          >
            Load Dataset
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-4">
          <div className="h-px bg-stroke flex-1"></div>
          <span className="text-xs text-selpanel font-bold uppercase tracking-wider">
            Or
          </span>
          <div className="h-px bg-stroke flex-1"></div>
        </div>

        <button
          onClick={() => {
            const sampleUrl =
              "https://pub-e25e16386a87449cbfc5fb4e20e977f0.r2.dev/data_pCosMx_new";
            window.location.href = `/?data=${encodeURIComponent(sampleUrl)}&mode=full&title=${encodeURIComponent("Sample Dataset (CosMx)")}`;
          }}
          className="w-full mt-6 bg-background border-2 border-primary text-primary font-bold py-3 px-4 rounded hover:bg-primary hover:text-white transition-colors shadow-sm"
        >
          Explore Sample Dataset
        </button>
      </div>
    </div>
  );
}
