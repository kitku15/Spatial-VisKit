# Spatial-VisKit

<img src="public/logo_hor.svg" alt="Logo" width="600">

An interactive, web-based visualization application for exploring single-cell spatial transcriptomics (ST) datasets (CosMx SMI & 10x Xenium). Built as the companion viewer to the **[scSpatial-Kit pipeline](https://github.com/kitku15/scST-pipeline/)**, with a **Bring-Your-Own-Data (BYOD)** HTTP(S) architecture that streams AnnData Zarr stores and precomputed analytics directly from Cloudflare R2 or any static HTTP(S) host.

- [Read the documentation on the pipeline (**scSpatial-Kit**)](https://kitku15.github.io/scSpatial-Kit/)
- [Read the documentation on the visualization tool (**Spatial-VisKit**)](https://kitku15.github.io/scSpatial-Kit/svk/home/)

<img src="assets/demo.gif" alt="Spatial-VisKit Demo" width="800">

---

## 🏗️ Architecture & BYOD Hosting

- **Frontend:** Next.js 14 (App Router), React 18, TanStack Query, Vitessce, Plotly, D3, and a dedicated High-DPI Canvas2D figure renderer.
- **Backend:** FastAPI (`backend/`) streaming Zarr stores over HTTP(S) via `fsspec` + `zarr.open_consolidated` (with automatic fallback to `zarr.open`), serving on-demand QC, differential abundance, gene expression, Vitessce proxies, fGSEA, and streaming CSV/TSV/Parquet exports.
- **BYOD URL Loading:** Pass any HTTP(S) Module 10 bundle URL via query parameters:
  ```text
  http://localhost:5173/interactive?data=https://<bucket-domain>/<dataset_prefix>
  ```
  Optional query parameters: `&mode=full|lite`, `&title=<Custom Title>`, and `&config=<base64-json>` (also configurable interactively via the **Dataset Settings** modal).

---

## 🚀 Quick Start

### Option 1: Docker Compose (Recommended — Zero-Upload Local Mode)

1. Drop any Module 10 `run_<6-char-md5>/` (or `data_*`) folder into `Spatial-VisKit/datasets/` _(or set `LOCAL_DATASETS_DIR` in `.env` using forward slashes, e.g. `LOCAL_DATASETS_DIR=C:/Users/me/10_WebVisPrep`)_.
2. Start the containers:

```bash
# Production standalone build (Frontend: http://localhost:5173, Backend: http://localhost:8000)
docker compose up --build

# Development mode with hot-reload
FRONTEND_TARGET=dev docker compose up --build
```

3. Open `http://localhost:5173` and click any auto-discovered dataset card under **Local Datasets on This Device** (or paste a remote Cloudflare R2 / S3 URL).

### Option 2: Local Development

```bash
# 1. Start the FastAPI backend (port 8000)
cd backend
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000

# 2. In a second terminal, start the Next.js frontend (port 5173)
npm install
npm run dev
```

Next.js proxies `/api/*` requests to `BACKEND_INTERNAL_URL` (default `http://127.0.0.1:8000`).

---

## 🎨 Features

### Explore (Lite & Full Mode)

<details>
<summary>Interactive Explorer (<code>/interactive</code>)</summary>
<img src="assets/interactive.png" alt="Interactive Explorer" width="600">

The main workspace for exploring your spatial transcriptomics dataset.

- **Side-by-Side Views:** Explore physical tissue coordinates (with cell segmentation polygons when `has_segmentations` is enabled) alongside UMAP/PCA embeddings.
- **Dynamic Clustering & Metadata:** Switch across Leiden/clustering `n_neighbors` and `resolution` sweeps, cell type annotations, spatial microenvironments, or GeoJSON ROI columns (`roi_class`, `roi_biopsy_id`).
- **Gene Expression:** Search any gene in `adata.X` to overlay expression on spatial and UMAP views.
- **Synced Composition Pie Chart:** Click any slice to isolate and highlight that category across both spatial and embedding maps.
- **Lasso Selection:** Select cells in either view and carry the selection into Data Export.
- **High-DPI Export:** Customize styling/backgrounds and export publication-grade PNG figures.
</details>

<details>
<summary>Cell Type Annotation (<code>/annotation</code>)</summary>
<img src="assets/annotation.png" alt="Cell Type Annotation" width="600">

Compare how cells map across clustering resolutions, automated annotators (CellTypist / ScType), or manual labels.

- **Interactive Sankey Diagram:** Build multi-step flows (e.g., _Slide ID_ → _Broad Lineage_ → _Final Annotation_) with a configurable min-flow slider.
- **Agreement Metrics & Matrices:** Inspect Confusion/Jaccard matrices alongside ARI, NMI, and Purity scores.
- **Bidirectional Flow Insights & Marker Genes:** Click any node or flow bridge to view linked Spatial/UMAP highlights and top cluster marker genes (LFC & adjusted p-values).
- **Relabel Sandbox:** Test and export custom cluster-to-cell-type relabeling tables interactively.
</details>

<details>
<summary>Composition Analysis (<code>/composition</code>)</summary>
<img src="assets/composition.png" alt="Composition Analysis" width="600">

Quantify tissue heterogeneity and cell-type abundance shifts across slides, samples, or experimental conditions.

- **Flexible Views:** Switch between Stacked Bar Charts (Proportions, Raw Counts, or Cells/mm²), Heatmaps, and Box/Strip plots with sorting and subset filtering.
- **Differential Abundance Statistics:** Compute Fisher's exact tests, replicate Mann-Whitney U tests, and Benjamini-Hochberg FDR directly in the backend.
- **Linked Spatial Preview:** Highlight selected categories directly on the tissue map.
</details>

<details>
<summary>Multiplex Overlay (<code>/multiplex</code>)</summary>
<img src="assets/multiplex.png" alt="Multiplex Overlay" width="600">

Visualize the spatial co-localization of up to 5 genes simultaneously.

- **Additive RGB Blending:** Assign color channels (including colorblind-friendly palettes), adjust Min/Max contrast or Auto-Contrast, and Mute/Solo individual channels.
- **Co-Expression & Proximity Analytics:** Inspect live co-expression statistics, 2-gene quadrant scatter plots, cluster filtering, and nearest-neighbor proximity.
- **Canvas Export:** Switch between light and dark backgrounds and export high-resolution PNGs.
</details>

<details>
<summary>Data Export &amp; High-DPI Figures (<code>/export</code>)</summary>
<img src="assets/data_export.png" alt="Data Export" width="600">

Export filtered single-cell tables, pseudobulk summaries, and publication-ready spatial figures.

- **Flexible Filtering:** Combine lasso cell selections with AND/OR metadata filters.
- **Cell-Level &amp; Pseudobulk Streaming:** Download CSV, TSV, or Parquet tables containing selected metadata columns and RAM-safe gene expression vectors.
- **High-DPI Canvas2D Renderer:** Render crisp, high-resolution spatial and UMAP figures directly from segmentation polygons and backend figure data.
</details>

<details>
<summary>Color Settings (<code>/colors</code>)</summary>
<img src="assets/color.png" alt="Color Settings" width="600">

Customize category color palettes once in the **Color Palette Studio** and synchronize them instantaneously across Vitessce, Plotly charts, legends, and High-DPI PNG exports throughout the entire app.

- **Per-Label Customization:** Pick colors via the native color picker, exact `#HEX` codes, or quick swatch chips, with cell counts and 1-click revert (`↺`) on every label.
- **Preset Palettes &amp; Shuffle:** Apply built-in palettes (including colorblind-friendly options) or shuffle assignments across a category.
- **Lab Sharing (JSON):** Export (`spatial_viskit_palette.json`) and re-import custom palettes so every figure in a study shares identical colors.

</details>

<br/>

### Analysis Outputs (Full Mode)

<details>
<summary>Quality Control (<code>/qc</code>)</summary>
<img src="assets/qc.png" alt="Quality Control" width="600">

A 6-tab Spatial QC dashboard combining pipeline pre-filter outputs with live post-filter Zarr diagnostics:

- **Pre-Filter Overview:** Inspect pre-filter histograms (`total_counts`, `n_genes_by_counts`, `area`, `nucleus_signal`) with pipeline cutoffs, bin-estimated Median/IQR/+3×/+5× MAD markers, multi-slide overlay, **per-sample MAD thresholds &amp; fallback notices** (including per-sample `by_sample` histogram switching), and an optional **GeoJSON Region / Biopsy QC Summary** table (`aux_data/qc/regions/`).
- **Distributions &amp; Probes:** Post-filter metric distributions, transcript density per 100 µm², and negative/blank control probe FDR diagnostics.
- **Counts per Gene:** Per-gene rank S-curve and panel/category breakdown.
- **Area vs. Transcripts:** Bivariate 2D density histogram comparing cell morphology against transcript capture.
- **FOV Spatial Map:** Per-FOV spatial footprints colored by QC metrics and spatial neighbor Z-scores.
- **Interactive Thresholds:** Experiment with live QC cutoffs, preview cluster retention impact, and export passing/failing cell IDs as CSV or JSON.
</details>

<details>
<summary>Spatial Statistics (<code>/stats</code>)</summary>
<img src="assets/stats.png" alt="Spatial Statistics" width="600">

Explore per-sample tissue organization synchronized with an interactive spatial map:

- **Neighborhood Enrichment:** Cell-type spatial proximity Z-scores (Squidpy).
- **Pair Correlation Function (Cross-PCF):** Multi-distance spatial clustering and repulsion curves (MuSpAn).
- **Cell Morphometrics:** Violin plots comparing physical cell shape metrics such as Area (µm²), Perimeter, Convexity, and Circularity (MuSpAn).
- **Spatial Autocorrelation &amp; Centrality:** Network centrality metrics and Moran's _I_ spatially variable genes (Squidpy).
</details>

<details>
<summary>Transcription Factor Enrichment (<code>/tf</code>)</summary>
<img src="assets/tf.png" alt="Transcription Factor Enrichment" width="600">

Visualize DecoupleR transcription factor activity results:

- **Enrichment Heatmap &amp; Cluster Bars:** Searchable, cluster-sortable Z-score heatmaps and focused TF bar charts.
- **Spatial/UMAP &amp; Single-Cell Violins:** Map TF activity onto tissue/UMAP views and inspect per-cluster violin plots. Automatically supports both `TF_*` features in the primary Zarr and sibling `adata_*_tf_web.zarr` stores.
</details>

<details>
<summary>Cell-Cell Communication — CellPhoneDB (<code>/ccc</code>)</summary>
<img src="assets/ccc.png" alt="Cell-Cell Communication" width="600">

Map microenvironment-level signaling between cell populations from CellPhoneDB:

- **Directed Chord Diagram:** Visualize sender (ligand) → receiver (receptor) interactions with SVG export.
- **Deep Filtering:** Filter by spatial microenvironment, focal cell type, or specific ligand-receptor pairs, synchronized with a microenvironment spatial viewer.
</details>

<details>
<summary>Spatial CCC — LIANA+ (<code>/spatial-ccc</code>)</summary>
<img src="assets/spatial-ccc.png" alt="Spatial CCC" width="600">

Explore single-cell spatial ligand-receptor colocalization and NMF communication factors from LIANA+:

- **Interaction &amp; Factor Mapping:** Overlay `LR_<Ligand>^<Receptor>` scores or `CCC_<Factor>` patterns directly on tissue segmentations.
- **Split Views:** Compare combined interaction scores alongside isolated Sender Ligand and Receiver Receptor expression.
</details>

<details>
<summary>Cell Type DE Analysis (<code>/de-analysis</code>)</summary>
<img src="assets/de-analysis.png" alt="Cell Type DE Analysis" width="600">

Identify marker genes defining each cluster or cell type:

- **Interactive Volcano Plots:** Filter by log2 fold-change and adjusted p-value cutoffs with hover tooltips and gene search.
- **Marker Tables &amp; Violin Plots:** Browse top marker genes per cluster and compare single-cell expression distributions across clusters.
</details>

<details>
<summary>Conditions DE Analysis (<code>/conditions-de</code>)</summary>
<img src="assets/conditions-de.png" alt="Conditions DE Analysis" width="600">

Inspect PyDESeq2 pseudobulk pairwise comparisons (e.g., Disease vs. Control) within individual cell types:

- **Volcano &amp; MA Plots:** Toggle between significance vs. fold-change and mean expression vs. fold-change.
- **Split Violins &amp; Zero-Filtering:** Compare up to 3 genes side-by-side across conditions, optionally hiding zero-expression cells.
</details>

<details>
<summary>Gene Set Enrichment Analysis (<code>/gsea</code>)</summary>
<img src="assets/gsea.png" alt="GSEA" width="600">

Run and explore fast preranked GSEA (fGSEA / GSEApy) across experimental conditions:

- **Precomputed &amp; Live Reruns:** View precomputed pathway enrichment results or trigger live backend computations with custom gene set sizes, NES cutoffs, and FDR thresholds.
- **Enrichment Maps:** Inspect pathway overlap networks and switch across MSigDB Hallmark, KEGG, and Reactome databases.
</details>

<details>
<summary>Signature Explorer (<code>/signatures</code>)</summary>
<img src="assets/signatures.png" alt="Signature Explorer" width="600">

Explore custom gene-set / pathway signature scores (`Sig_*`):

- **Spatial &amp; UMAP Overlay:** Color cells by signature score (automatically reading from `/obs` or `/X`) or by any individual constituent gene.
- **Cluster Bars, Heatmaps &amp; Violins:** Compare signature enrichment across cell types, copy gene lists, or jump directly into `/multiplex` with the signature's measured genes.
</details>

<details>
<summary>Condition Signaling — Causal (<code>/conditions-causal</code>)</summary>
<img src="assets/conditions-causal.png" alt="Condition Signaling (Causal)" width="600">

Visualize LIANA+ and Corneto causal signaling cascades linking extracellular signals to downstream transcription factors:

- **Condition-Altered LR &amp; TF Activity:** Inspect significantly shifted ligand-receptor pairs and receiver transcription factors.
- **Interactive Causal Network:** Explore a force-directed graph connecting active Receptors through intermediate Kinases/Proteins to target Transcription Factors.
</details>

---

## ⭐ Author

This application was developed as part of an MRes project in Bioinformatics and Theoretical Systems Biology at Imperial College London, supervised by Dr Tamas Korcsmaros and Dr Balazs Bohar.

- 😸 Author: Bunga Tiasyaira Hutasuhut (Syaii)
- 📮 Email: akbarah97@gmail.com
