// scSpatial-Kit TOML configuration schema, starter presets, serializer,
// parser (for loading existing .toml files), and validator.
// Source of truth: Spatial-Transcriptomics-CosMx-Xenium/Modules/config.py,
// Modules/QualityControl.py (incl. PR #13 MAD + GeoJSON ROI), and Modules/LIANA_Causal.py.

export const ALL_PIPELINE_MODULES = [
  { id: "0_format", key: null, label: "0 · Format Data", group: "core" },
  {
    id: "1_QualityControl",
    key: "QualityControl",
    label: "1 · Quality Control",
    group: "qc",
  },
  {
    id: "1b_MergeData",
    key: "MergeData",
    label: "1b · Merge Data",
    group: "qc",
  },
  {
    id: "2_DimensionReduction",
    key: "DimensionReduction",
    label: "2 · Dimension Reduction",
    group: "embed",
  },
  {
    id: "3_Annotate",
    key: "Annotate",
    label: "3 · Cell Type Annotation",
    group: "embed",
  },
  {
    id: "3b_Pseudobulk",
    key: "Pseudobulk",
    label: "3b · Pseudobulk",
    group: "embed",
  },
  {
    id: "4_ViewImages",
    key: "ViewImages",
    label: "4 · View Images",
    group: "spatial",
  },
  {
    id: "5_SpatialStat",
    key: "SpatialStat",
    label: "5 · Spatial Statistics",
    group: "spatial",
  },
  { id: "6_MuSpan", key: "MuSpan", label: "6 · MuSpan", group: "spatial" },
  {
    id: "7_Decoupler",
    key: "Decoupler",
    label: "7 · Decoupler (TF)",
    group: "ccc",
  },
  {
    id: "8_Cellphonedb",
    key: "Cellphonedb",
    label: "8 · CellPhoneDB",
    group: "ccc",
  },
  { id: "8b_LIANA", key: "LIANA", label: "8b · LIANA Spatial", group: "ccc" },
  {
    id: "8c_LIANA_Causal",
    key: "LIANA_Causal",
    label: "8c · LIANA Causal",
    group: "ccc",
  },
  {
    id: "9_DEAnalysis",
    key: "DEAnalysis",
    label: "9 · Conditions DE",
    group: "de",
  },
  { id: "9b_GSEA", key: "GSEA", label: "9b · GSEA", group: "de" },
  {
    id: "9c_SignatureScoring",
    key: "SignatureScoring",
    label: "9c · Signature Scoring",
    group: "de",
  },
  {
    id: "10_WebVisPrep",
    key: "WebVisPrep",
    label: "10 · Spatial-VisKit Export",
    group: "web",
  },
];

export const ENTRY_POINT_OPTIONS = [
  "0",
  "1",
  "1b",
  "2",
  "3",
  "3b",
  "4",
  "5",
  "6",
  "7",
  "8",
  "8b",
  "8c",
  "9",
  "9b",
  "9c",
  "10",
];

export function createBaseConfig() {
  return {
    log_level: "INFO",
    seed: 15052004,
    project: {
      analysis_name: "my_spatial_analysis",
      data_type: "CosMx",
      slide_name: "Slide_1",
      batch_key: "slide_id",
      sample_key: "sample_id",
    },
    io: {
      base_raw_dir: "data/raw",
      base_zarr_dir: "data_zarrs",
      dataset_dir: "data/raw/dataset_1",
      zarr_dir: "data_zarrs/dataset_1.zarr",
      dataset_id: "CosMx_001",
      entry_point: "0",
      custom_input_adata: "",
      raw_data: [
        {
          sample: "Sample1",
          dataset_dir: "data/raw/Sample1",
          zarr_dir: "data_zarrs/Sample1.zarr",
        },
      ],
    },
    pipeline: {
      modules: ALL_PIPELINE_MODULES.map((m) => m.id),
    },
    modules: {
      QualityControl: {
        threshold_method: "hard",
        mad_multiplier: 3.0,
        min_sample_cells_for_mad: 10,
        min_counts: 50,
        min_cells: 5,
        min_genes: 40,
        min_area: 1500.0,
        max_area: 15000.0,
        min_dapi: 100.0,
        fov_metadata_path: "",
        metadata_join_col: "fov",
        proseg_zarr_path: "",
        proseg_cell_id_col: "original_cell_id",
        original_cell_id_col: "index",
        roi_geojson_path: "",
        roi_match_col: "region_folder",
        roi_sample_id: "",
        roi_class_col: "class",
        roi_priority_classes: ["Exclude"],
        roi_drop_classes: [],
      },
      MergeData: {
        input_files: [],
        slide_names: [],
      },
      DimensionReduction: {
        run_pca: true,
        n_comps: 50,
        n_neighbors: [15, 30],
        resolution: [0.5, 1.0],
        cluster_name: "leidenpca",
        umap_latent: "X_pca",
        dot_size: 5.0,
        exclude_genes_file: "",
        use_scviva: false,
        scviva_layer: "counts",
        scviva_batch_key: "slide_id",
        scvi_epochs: 400,
        scviva_epochs: 400,
        scviva_spatial_knn: 10,
        scviva_batch_size: 512,
        n_latent: 30,
        n_layers: 2,
        pre_cluster_res: 1.0,
        use_scanvi: false,
        scanvi_mode: "scarches",
        reference_adata_path: "",
        reference_label_key: "cell_type",
        reference_batch_key: "batch",
        scanvi_epochs: 200,
      },
      Annotate: {
        chosen_cluster: "leidenpca_n15_r1.0",
        plot: true,
        CellTypist_anno: true,
        CellTypist_mode: "All",
        CellTypist_model: "Cells_Intestinal_Tract",
        CellTypist_custom_model: "",
        CellTypist_train: false,
        CellTypist_train_data: "",
        CellTypist_train_labels: "",
        ScType_anno: true,
        ScType_mode: "All",
        ScType_tissue: "Intestine",
        ScType_custom_db: "",
        DE_params: {
          pval_adj: 0.05,
          logfoldchange: 1.0,
          min_expr_frac: 0.2,
          specificity_margin: 0.15,
          junk_prefixes: ["MT-", "RPS", "RPL", "MALAT1"],
        },
      },
      Pseudobulk: {
        groupby_key: "leidenpca_n15_r1.0",
        min_cells: 10,
        min_counts: 1000,
        min_prop: 0.2,
      },
      ViewImages: {
        chosen_cluster: "leidenpca_n15_r1.0",
        embedding_key: "X_umap_n15_X_pca",
        umap_color_columns: ["total_counts"],
        gene_list: ["EPCAM", "COL1A1", "CD68"],
        n_grid_x: 10,
        n_grid_y: 10,
      },
      SpatialStat: {
        chosen_cluster: "leidenpca_n15_r1.0",
        condition_key: "DiseaseType",
        reference_condition: "Healthy",
        sample_key: "sample_id",
        skip_compute: false,
        subsample_fraction: 1.0,
        n_perms_moran: 100,
        n_jobs: -1,
      },
      MuSpan: {
        selection_names: ["example_selection"],
        chosen_cluster: "leidenpca_n15_r1.0",
        cell_types: ["Epithelial", "Macrophage"],
        transcripts: ["KRT8", "HLA-DRA"],
        selected_celltypes: ["Epithelial"],
        cellboundary_label: "Cell boundaries",
        max_distance: 200.0,
        min_edge_distance: 0.0,
        max_edge_distance: 50.0,
        distance_list: [20.0, 50.0],
        min_edge_distance_shape: 0.0,
        max_edge_distance_shape: 10.0,
        k_list: [5, 10, 20],
        network_celltypes: ["Epithelial", "Macrophage", "Fibroblast"],
        condition_key: "DiseaseType",
        reference_condition: "Healthy",
        selected_fovs: [],
      },
      Decoupler: {
        organism: "human",
        grn: "collectri",
        dorothea_levels: ["A", "B", "C"],
        celltype_key: "leidenpca_n15_r1.0",
        active_tfs_file_name: "active_tf.txt",
      },
      Cellphonedb: {
        chosen_cluster: "leidenpca_n15_r1.0",
        cpdb_version: "v5.0.0",
        human: true,
        celltypes: [],
        target_genes: [],
        gene_family: "",
        microenv_resolution: 0.5,
        target_microenv: [],
        target_sample: [],
        use_cellsign: false,
      },
      LIANA: {
        bandwidth: 400,
        cutoff: 0.1,
        nz_prop: 0.05,
        n_nmf_components: 5,
        resource_name: "consensus",
      },
      LIANA_Causal: {
        celltype_col: "leidenpca_n15_r1.0",
        treatment_col: "DiseaseType",
        sample_key: "sample_id",
        organism: "human",
        solver: "HIGHS",
        expr_prop: 0.1,
        num_top_receptors: 10,
        num_top_tfs: 10,
        curation_effort: 5,
        node_cutoff: 0.1,
        max_runs: 20,
        stable_runs: 10,
        comparisons: [{ test: "Disease", ref: "Healthy" }],
        cell_type_pairs: [{ source: "Epithelial", target: "Macrophage" }],
      },
      DEAnalysis: {
        DEAnalysis: true,
        celltype_col: "leidenpca_n15_r1.0",
        treatment_col: "DiseaseType",
        comparisons: [{ test: "Disease", ref: "Healthy" }],
        pca_n_top_genes: 2000,
        pca_n_comps: 50,
        exclude_genes_file: "",
      },
      GSEA: {
        databases: ["MSigDB_Hallmark_2020", "KEGG_2021_Human", "Reactome_2022"],
        gene_col: "names",
        score_col: "logfoldchanges",
        nes_threshold: 2.0,
        padj_threshold: 0.05,
        min_size: 5,
        max_size: 1000,
        threads: 4,
      },
      SignatureScoring: {
        groupby_key: "leidenpca_n15_r1.0",
        signatures: [
          { name: "Inflammatory", value: "data/inflammatory_signature.txt" },
        ],
      },
      WebVisPrep: {
        primary_annotation: "leidenpca_n15_r1.0",
        microenv_col: "spatial_microenvironment",
        annotation_columns: ["leiden", "CellTypist", "sctype", "cluster"],
        extra_obs_sets: [
          { label: "Disease Type", column: "DiseaseType" },
          { label: "Sample ID", column: "sample_id" },
        ],
      },
    },
  };
}

export const PRESETS = {
  "cosmx-full": {
    id: "cosmx-full",
    label: "CosMx Full Pipeline",
    description: "End-to-end CosMx run from raw data to Spatial-VisKit export",
    build: () => {
      const cfg = createBaseConfig();
      cfg.project.analysis_name = "CosMx_full";
      cfg.project.data_type = "CosMx";
      return cfg;
    },
  },
  "xenium-full": {
    id: "xenium-full",
    label: "Xenium Full Pipeline",
    description: "End-to-end 10x Xenium run with Xenium QC thresholds",
    build: () => {
      const cfg = createBaseConfig();
      cfg.project.analysis_name = "Xenium_full";
      cfg.project.data_type = "Xenium";
      cfg.project.slide_name = "Slide_X1";
      cfg.io.base_raw_dir = "data/xenium_raw";
      cfg.io.base_zarr_dir = "data_zarrs_xenium";
      cfg.io.dataset_dir = "data/xenium_raw/dataset_x1";
      cfg.io.zarr_dir = "data_zarrs_xenium/dataset_x1.zarr";
      cfg.io.dataset_id = "Xenium_001";
      cfg.io.raw_data = [
        {
          sample: "Xenium_Sample1",
          dataset_dir: "data/xenium_raw/Sample1",
          zarr_dir: "data_zarrs_xenium/Sample1.zarr",
        },
      ];
      cfg.modules.QualityControl.min_counts = 30;
      cfg.modules.QualityControl.min_genes = 20;
      cfg.modules.QualityControl.min_area = 50.0;
      cfg.modules.QualityControl.max_area = 2000.0;
      cfg.modules.QualityControl.min_dapi = null;
      cfg.modules.QualityControl.metadata_join_col = "";
      return cfg;
    },
  },
  "qc-only": {
    id: "qc-only",
    label: "QC & Filtering Only",
    description:
      "Format data and run quality control with automatic per-sample cutoffs",
    build: () => {
      const cfg = createBaseConfig();
      cfg.project.analysis_name = "CosMx_QC_check";
      cfg.pipeline.modules = ["0_format", "1_QualityControl"];
      cfg.modules.QualityControl.threshold_method = "mad";
      cfg.modules.QualityControl.mad_multiplier = 3.0;
      cfg.modules.QualityControl.min_sample_cells_for_mad = 10;
      return cfg;
    },
  },
  "downstream-byo": {
    id: "downstream-byo",
    label: "Start from .h5ad (Downstream)",
    description: "Skip QC & clustering; run downstream stats on your own .h5ad",
    build: () => {
      const cfg = createBaseConfig();
      cfg.project.analysis_name = "custom_downstream";
      cfg.io.entry_point = "5";
      cfg.io.custom_input_adata = "data/my_annotated_dataset.h5ad";
      cfg.io.raw_data = [];
      cfg.pipeline.modules = [
        "5_SpatialStat",
        "7_Decoupler",
        "9_DEAnalysis",
        "9b_GSEA",
        "9c_SignatureScoring",
        "10_WebVisPrep",
      ];
      const ann = "Manual_annotation";
      cfg.modules.SpatialStat.chosen_cluster = ann;
      cfg.modules.Decoupler.celltype_key = ann;
      cfg.modules.DEAnalysis.celltype_col = ann;
      cfg.modules.SignatureScoring.groupby_key = ann;
      cfg.modules.WebVisPrep.primary_annotation = ann;
      cfg.modules.WebVisPrep.annotation_columns = [ann, "leiden"];
      return cfg;
    },
  },
};

function quoteStr(str) {
  return JSON.stringify(String(str ?? ""));
}

function formatScalar(val) {
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "0";
  return quoteStr(val);
}

function formatArray(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return "[]";
  return `[${arr.map(formatScalar).join(", ")}]`;
}

function formatPairArray(pairs, k1, k2) {
  const valid = (pairs || []).filter((p) => p[k1]?.trim() && p[k2]?.trim());
  if (valid.length === 0) return "[]";
  return `[${valid.map((p) => `[${quoteStr(p[k1].trim())}, ${quoteStr(p[k2].trim())}]`).join(", ")}]`;
}

function isNonEmptyStr(v) {
  return typeof v === "string" && v.trim() !== "";
}

function isNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

export function serializeConfigToToml(cfg) {
  const lines = [];
  const enabled = new Set(cfg.pipeline?.modules || []);
  const isXenium = cfg.project?.data_type === "Xenium";

  lines.push("# Generated by Spatial-VisKit — scSpatial-Kit Configurator");
  lines.push(`log_level = ${quoteStr(cfg.log_level || "INFO")}`);
  lines.push(`seed = ${isNum(cfg.seed) ? Math.trunc(cfg.seed) : 15052004}`);
  lines.push("");

  // [project]
  lines.push("[project]");
  lines.push(`analysis_name = ${quoteStr(cfg.project.analysis_name)}`);
  lines.push(`data_type = ${quoteStr(cfg.project.data_type)}`);
  if (isNonEmptyStr(cfg.project.slide_name)) {
    lines.push(`slide_name = ${quoteStr(cfg.project.slide_name)}`);
  }
  lines.push(`batch_key = ${quoteStr(cfg.project.batch_key || "slide_id")}`);
  lines.push(`sample_key = ${quoteStr(cfg.project.sample_key || "sample_id")}`);
  lines.push("");

  // [io]
  lines.push("[io]");
  lines.push(`entry_point = ${quoteStr(cfg.io.entry_point || "0")}`);
  if (isNonEmptyStr(cfg.io.custom_input_adata)) {
    lines.push(`custom_input_adata = ${quoteStr(cfg.io.custom_input_adata)}`);
  }
  if (isNonEmptyStr(cfg.io.base_raw_dir)) {
    lines.push(`base_raw_dir = ${quoteStr(cfg.io.base_raw_dir)}`);
  }
  if (isNonEmptyStr(cfg.io.base_zarr_dir)) {
    lines.push(`base_zarr_dir = ${quoteStr(cfg.io.base_zarr_dir)}`);
  }
  if (isNonEmptyStr(cfg.io.dataset_dir)) {
    lines.push(`dataset_dir = ${quoteStr(cfg.io.dataset_dir)}`);
  }
  if (isNonEmptyStr(cfg.io.zarr_dir)) {
    lines.push(`zarr_dir = ${quoteStr(cfg.io.zarr_dir)}`);
  }
  if (isNonEmptyStr(cfg.io.dataset_id)) {
    lines.push(`dataset_id = ${quoteStr(cfg.io.dataset_id)}`);
  }
  lines.push("");

  const rawRows = (cfg.io.raw_data || []).filter((r) =>
    isNonEmptyStr(r.sample),
  );
  if (rawRows.length > 0) {
    lines.push("[io.raw_data]");
    for (const r of rawRows) {
      lines.push(
        `${quoteStr(r.sample.trim())} = { dataset_dir = ${quoteStr(r.dataset_dir)}, zarr_dir = ${quoteStr(r.zarr_dir)} }`,
      );
    }
    lines.push("");
  }

  // [pipeline]
  lines.push("[pipeline]");
  if ((cfg.pipeline.modules || []).length === 0) {
    lines.push("modules = []");
  } else {
    lines.push("modules = [");
    for (const mod of cfg.pipeline.modules) {
      lines.push(`    ${quoteStr(mod)},`);
    }
    lines.push("]");
  }
  lines.push("");

  // [modules.QualityControl]
  if (enabled.has("1_QualityControl")) {
    const q = cfg.modules.QualityControl;
    lines.push("[modules.QualityControl]");
    lines.push(`threshold_method = ${quoteStr(q.threshold_method || "hard")}`);
    if (q.threshold_method === "mad") {
      lines.push(`mad_multiplier = ${formatScalar(q.mad_multiplier ?? 3.0)}`);
      lines.push(
        `min_sample_cells_for_mad = ${Math.trunc(q.min_sample_cells_for_mad ?? 10)}`,
      );
    }
    if (isNum(q.min_counts))
      lines.push(`min_counts = ${Math.trunc(q.min_counts)}`);
    if (isNum(q.min_cells))
      lines.push(`min_cells = ${Math.trunc(q.min_cells)}`);
    if (isNum(q.min_genes))
      lines.push(`min_genes = ${Math.trunc(q.min_genes)}`);
    if (isNum(q.min_area)) lines.push(`min_area = ${q.min_area}`);
    if (isNum(q.max_area)) lines.push(`max_area = ${q.max_area}`);
    if (!isXenium && isNum(q.min_dapi)) lines.push(`min_dapi = ${q.min_dapi}`);
    if (isNonEmptyStr(q.fov_metadata_path)) {
      lines.push(`fov_metadata_path = ${quoteStr(q.fov_metadata_path)}`);
    }
    if (isNonEmptyStr(q.metadata_join_col)) {
      lines.push(`metadata_join_col = ${quoteStr(q.metadata_join_col)}`);
    }
    if (isNonEmptyStr(q.proseg_zarr_path)) {
      lines.push(`proseg_zarr_path = ${quoteStr(q.proseg_zarr_path)}`);
      lines.push(
        `proseg_cell_id_col = ${quoteStr(q.proseg_cell_id_col || "original_cell_id")}`,
      );
      lines.push(
        `original_cell_id_col = ${quoteStr(q.original_cell_id_col || "index")}`,
      );
    }
    if (isNonEmptyStr(q.roi_geojson_path)) {
      lines.push(`roi_geojson_path = ${quoteStr(q.roi_geojson_path)}`);
      lines.push(
        `roi_match_col = ${quoteStr(q.roi_match_col || "region_folder")}`,
      );
      if (isNonEmptyStr(q.roi_sample_id)) {
        lines.push(`roi_sample_id = ${quoteStr(q.roi_sample_id)}`);
      }
      lines.push(`roi_class_col = ${quoteStr(q.roi_class_col || "class")}`);
      lines.push(
        `roi_priority_classes = ${formatArray(q.roi_priority_classes)}`,
      );
      lines.push(`roi_drop_classes = ${formatArray(q.roi_drop_classes)}`);
    }
    lines.push("");
  }

  // [modules.MergeData]
  if (enabled.has("1b_MergeData")) {
    const m = cfg.modules.MergeData;
    lines.push("[modules.MergeData]");
    lines.push(`input_files = ${formatArray(m.input_files)}`);
    lines.push(`slide_names = ${formatArray(m.slide_names)}`);
    lines.push("");
  }

  // [modules.DimensionReduction]
  if (enabled.has("2_DimensionReduction")) {
    const d = cfg.modules.DimensionReduction;
    lines.push("[modules.DimensionReduction]");
    lines.push(`run_pca = ${formatScalar(Boolean(d.run_pca))}`);
    if (isNum(d.n_comps)) lines.push(`n_comps = ${Math.trunc(d.n_comps)}`);
    lines.push(`n_neighbors = ${formatArray(d.n_neighbors)}`);
    lines.push(`resolution = ${formatArray(d.resolution)}`);
    lines.push(`cluster_name = ${quoteStr(d.cluster_name || "leiden")}`);
    lines.push(`umap_latent = ${quoteStr(d.umap_latent || "X_pca")}`);
    lines.push(`dot_size = ${formatScalar(d.dot_size ?? 5.0)}`);
    if (isNonEmptyStr(d.exclude_genes_file)) {
      lines.push(`exclude_genes_file = ${quoteStr(d.exclude_genes_file)}`);
    }
    lines.push(`use_scviva = ${formatScalar(Boolean(d.use_scviva))}`);
    if (d.use_scviva) {
      lines.push(`scviva_layer = ${quoteStr(d.scviva_layer || "counts")}`);
      lines.push(
        `scviva_batch_key = ${quoteStr(d.scviva_batch_key || "slide_id")}`,
      );
      lines.push(`scvi_epochs = ${Math.trunc(d.scvi_epochs ?? 400)}`);
      lines.push(`scviva_epochs = ${Math.trunc(d.scviva_epochs ?? 400)}`);
      lines.push(
        `scviva_spatial_knn = ${Math.trunc(d.scviva_spatial_knn ?? 10)}`,
      );
      lines.push(
        `scviva_batch_size = ${Math.trunc(d.scviva_batch_size ?? 512)}`,
      );
      lines.push(`n_latent = ${Math.trunc(d.n_latent ?? 30)}`);
      lines.push(`n_layers = ${Math.trunc(d.n_layers ?? 2)}`);
      lines.push(`pre_cluster_res = ${formatScalar(d.pre_cluster_res ?? 1.0)}`);
    }
    lines.push(`use_scanvi = ${formatScalar(Boolean(d.use_scanvi))}`);
    if (d.use_scanvi) {
      lines.push(`scanvi_mode = ${quoteStr(d.scanvi_mode || "scarches")}`);
      lines.push(
        `reference_adata_path = ${quoteStr(d.reference_adata_path || "")}`,
      );
      lines.push(
        `reference_label_key = ${quoteStr(d.reference_label_key || "cell_type")}`,
      );
      lines.push(
        `reference_batch_key = ${quoteStr(d.reference_batch_key || "batch")}`,
      );
      lines.push(`scanvi_epochs = ${Math.trunc(d.scanvi_epochs ?? 200)}`);
    }
    lines.push("");
  }

  // [modules.Annotate]
  if (enabled.has("3_Annotate")) {
    const a = cfg.modules.Annotate;
    lines.push("[modules.Annotate]");
    lines.push(`chosen_cluster = ${quoteStr(a.chosen_cluster)}`);
    lines.push(`plot = ${formatScalar(Boolean(a.plot))}`);
    lines.push(`CellTypist_anno = ${formatScalar(Boolean(a.CellTypist_anno))}`);
    if (a.CellTypist_anno) {
      lines.push(`CellTypist_mode = ${quoteStr(a.CellTypist_mode || "All")}`);
      lines.push(`CellTypist_model = ${quoteStr(a.CellTypist_model || "")}`);
      if (isNonEmptyStr(a.CellTypist_custom_model)) {
        lines.push(
          `CellTypist_custom_model = ${quoteStr(a.CellTypist_custom_model)}`,
        );
      }
      lines.push(
        `CellTypist_train = ${formatScalar(Boolean(a.CellTypist_train))}`,
      );
      if (a.CellTypist_train) {
        lines.push(
          `CellTypist_train_data = ${quoteStr(a.CellTypist_train_data || "")}`,
        );
        lines.push(
          `CellTypist_train_labels = ${quoteStr(a.CellTypist_train_labels || "")}`,
        );
      }
    }
    lines.push(`ScType_anno = ${formatScalar(Boolean(a.ScType_anno))}`);
    if (a.ScType_anno) {
      lines.push(`ScType_mode = ${quoteStr(a.ScType_mode || "All")}`);
      lines.push(`ScType_tissue = ${quoteStr(a.ScType_tissue || "")}`);
      if (isNonEmptyStr(a.ScType_custom_db)) {
        lines.push(`ScType_custom_db = ${quoteStr(a.ScType_custom_db)}`);
      }
    }
    lines.push("");
    lines.push("[modules.Annotate.DE_params]");
    lines.push(`pval_adj = ${formatScalar(a.DE_params.pval_adj ?? 0.05)}`);
    lines.push(
      `logfoldchange = ${formatScalar(a.DE_params.logfoldchange ?? 0.5)}`,
    );
    lines.push(
      `min_expr_frac = ${formatScalar(a.DE_params.min_expr_frac ?? 0.25)}`,
    );
    lines.push(
      `specificity_margin = ${formatScalar(a.DE_params.specificity_margin ?? 0.1)}`,
    );
    lines.push(`junk_prefixes = ${formatArray(a.DE_params.junk_prefixes)}`);
    lines.push("");
  }

  // [modules.Pseudobulk]
  if (enabled.has("3b_Pseudobulk")) {
    const p = cfg.modules.Pseudobulk;
    lines.push("[modules.Pseudobulk]");
    lines.push(`groupby_key = ${quoteStr(p.groupby_key)}`);
    lines.push(`min_cells = ${Math.trunc(p.min_cells ?? 10)}`);
    lines.push(`min_counts = ${Math.trunc(p.min_counts ?? 1000)}`);
    lines.push(`min_prop = ${formatScalar(p.min_prop ?? 0.2)}`);
    lines.push("");
  }

  // [modules.ViewImages]
  if (enabled.has("4_ViewImages")) {
    const v = cfg.modules.ViewImages;
    lines.push("[modules.ViewImages]");
    lines.push(`chosen_cluster = ${quoteStr(v.chosen_cluster)}`);
    lines.push(`embedding_key = ${quoteStr(v.embedding_key || "X_umap")}`);
    lines.push(`umap_color_columns = ${formatArray(v.umap_color_columns)}`);
    lines.push(`gene_list = ${formatArray(v.gene_list)}`);
    lines.push(`n_grid_x = ${Math.trunc(v.n_grid_x ?? 10)}`);
    lines.push(`n_grid_y = ${Math.trunc(v.n_grid_y ?? 10)}`);
    lines.push("");
  }

  // [modules.SpatialStat]
  if (enabled.has("5_SpatialStat")) {
    const s = cfg.modules.SpatialStat;
    lines.push("[modules.SpatialStat]");
    lines.push(`chosen_cluster = ${quoteStr(s.chosen_cluster)}`);
    if (isNonEmptyStr(s.condition_key)) {
      lines.push(`condition_key = ${quoteStr(s.condition_key)}`);
    }
    if (isNonEmptyStr(s.reference_condition)) {
      lines.push(`reference_condition = ${quoteStr(s.reference_condition)}`);
    }
    lines.push(`sample_key = ${quoteStr(s.sample_key || "sample_id")}`);
    lines.push(`skip_compute = ${formatScalar(Boolean(s.skip_compute))}`);
    lines.push(
      `subsample_fraction = ${formatScalar(s.subsample_fraction ?? 1.0)}`,
    );
    lines.push(`n_perms_moran = ${Math.trunc(s.n_perms_moran ?? 100)}`);
    lines.push(`n_jobs = ${Math.trunc(s.n_jobs ?? -1)}`);
    lines.push("");
  }

  // [modules.MuSpan]
  if (enabled.has("6_MuSpan")) {
    const mu = cfg.modules.MuSpan;
    lines.push("[modules.MuSpan]");
    lines.push(`selection_names = ${formatArray(mu.selection_names)}`);
    lines.push(`chosen_cluster = ${quoteStr(mu.chosen_cluster)}`);
    lines.push(`cell_types = ${formatArray(mu.cell_types)}`);
    lines.push(`transcripts = ${formatArray(mu.transcripts)}`);
    if ((mu.selected_celltypes || []).length > 0) {
      lines.push(`selected_celltypes = ${formatArray(mu.selected_celltypes)}`);
    }
    lines.push(
      `cellboundary_label = ${quoteStr(mu.cellboundary_label || "Cell boundaries")}`,
    );
    lines.push(`max_distance = ${formatScalar(mu.max_distance ?? 200.0)}`);
    lines.push(
      `min_edge_distance = ${formatScalar(mu.min_edge_distance ?? 0.0)}`,
    );
    lines.push(
      `max_edge_distance = ${formatScalar(mu.max_edge_distance ?? 50.0)}`,
    );
    lines.push(`distance_list = ${formatArray(mu.distance_list)}`);
    lines.push(
      `min_edge_distance_shape = ${formatScalar(mu.min_edge_distance_shape ?? 0.0)}`,
    );
    lines.push(
      `max_edge_distance_shape = ${formatScalar(mu.max_edge_distance_shape ?? 10.0)}`,
    );
    lines.push(`k_list = ${formatArray(mu.k_list)}`);
    lines.push(`network_celltypes = ${formatArray(mu.network_celltypes)}`);
    if (isNonEmptyStr(mu.condition_key)) {
      lines.push(`condition_key = ${quoteStr(mu.condition_key)}`);
    }
    if (isNonEmptyStr(mu.reference_condition)) {
      lines.push(`reference_condition = ${quoteStr(mu.reference_condition)}`);
    }
    lines.push("");
  }

  // [modules.Decoupler]
  if (enabled.has("7_Decoupler")) {
    const dec = cfg.modules.Decoupler;
    lines.push("[modules.Decoupler]");
    lines.push(`organism = ${quoteStr(dec.organism || "human")}`);
    lines.push(`grn = ${quoteStr(dec.grn || "collectri")}`);
    if (dec.grn === "dorothea") {
      lines.push(`dorothea_levels = ${formatArray(dec.dorothea_levels)}`);
    }
    lines.push(`celltype_key = ${quoteStr(dec.celltype_key)}`);
    lines.push(
      `active_tfs_file_name = ${quoteStr(dec.active_tfs_file_name || "active_tf.txt")}`,
    );
    lines.push("");
  }

  // [modules.Cellphonedb]
  if (enabled.has("8_Cellphonedb")) {
    const c = cfg.modules.Cellphonedb;
    lines.push("[modules.Cellphonedb]");
    lines.push(`chosen_cluster = ${quoteStr(c.chosen_cluster)}`);
    lines.push(`cpdb_version = ${quoteStr(c.cpdb_version || "v5.0.0")}`);
    lines.push(`human = ${formatScalar(Boolean(c.human))}`);
    if ((c.celltypes || []).length > 0)
      lines.push(`celltypes = ${formatArray(c.celltypes)}`);
    if ((c.target_genes || []).length > 0)
      lines.push(`target_genes = ${formatArray(c.target_genes)}`);
    if (isNonEmptyStr(c.gene_family))
      lines.push(`gene_family = ${quoteStr(c.gene_family)}`);
    lines.push(
      `microenv_resolution = ${formatScalar(c.microenv_resolution ?? 0.5)}`,
    );
    if ((c.target_microenv || []).length > 0)
      lines.push(`target_microenv = ${formatArray(c.target_microenv)}`);
    if ((c.target_sample || []).length > 0)
      lines.push(`target_sample = ${formatArray(c.target_sample)}`);
    lines.push(`use_cellsign = ${formatScalar(Boolean(c.use_cellsign))}`);
    lines.push("");
  }

  // [modules.LIANA]
  if (enabled.has("8b_LIANA")) {
    const l = cfg.modules.LIANA;
    lines.push("[modules.LIANA]");
    lines.push(`bandwidth = ${Math.trunc(l.bandwidth ?? 400)}`);
    lines.push(`cutoff = ${formatScalar(l.cutoff ?? 0.1)}`);
    lines.push(`nz_prop = ${formatScalar(l.nz_prop ?? 0.05)}`);
    lines.push(`n_nmf_components = ${Math.trunc(l.n_nmf_components ?? 5)}`);
    lines.push(`resource_name = ${quoteStr(l.resource_name || "consensus")}`);
    lines.push("");
  }

  // [modules.LIANA_Causal]
  if (enabled.has("8c_LIANA_Causal")) {
    const lc = cfg.modules.LIANA_Causal;
    lines.push("[modules.LIANA_Causal]");
    lines.push(`celltype_col = ${quoteStr(lc.celltype_col)}`);
    lines.push(`treatment_col = ${quoteStr(lc.treatment_col)}`);
    lines.push(`sample_key = ${quoteStr(lc.sample_key || "sample_id")}`);
    lines.push(`organism = ${quoteStr(lc.organism || "human")}`);
    lines.push(`solver = ${quoteStr(lc.solver || "HIGHS")}`);
    lines.push(`expr_prop = ${formatScalar(lc.expr_prop ?? 0.1)}`);
    lines.push(`num_top_receptors = ${Math.trunc(lc.num_top_receptors ?? 10)}`);
    lines.push(`num_top_tfs = ${Math.trunc(lc.num_top_tfs ?? 10)}`);
    lines.push(`curation_effort = ${Math.trunc(lc.curation_effort ?? 5)}`);
    lines.push(`node_cutoff = ${formatScalar(lc.node_cutoff ?? 0.1)}`);
    lines.push(`max_runs = ${Math.trunc(lc.max_runs ?? 20)}`);
    lines.push(`stable_runs = ${Math.trunc(lc.stable_runs ?? 10)}`);
    lines.push(
      `comparisons = ${formatPairArray(lc.comparisons, "test", "ref")}`,
    );
    lines.push(
      `cell_type_pairs = ${formatPairArray(lc.cell_type_pairs, "source", "target")}`,
    );
    lines.push("");
  }

  // [modules.DEAnalysis]
  if (enabled.has("9_DEAnalysis")) {
    const de = cfg.modules.DEAnalysis;
    lines.push("[modules.DEAnalysis]");
    lines.push(`DEAnalysis = ${formatScalar(Boolean(de.DEAnalysis))}`);
    lines.push(`celltype_col = ${quoteStr(de.celltype_col)}`);
    lines.push(`treatment_col = ${quoteStr(de.treatment_col)}`);
    lines.push(
      `comparisons = ${formatPairArray(de.comparisons, "test", "ref")}`,
    );
    lines.push(`pca_n_top_genes = ${Math.trunc(de.pca_n_top_genes ?? 2000)}`);
    lines.push(`pca_n_comps = ${Math.trunc(de.pca_n_comps ?? 50)}`);
    if (isNonEmptyStr(de.exclude_genes_file)) {
      lines.push(`exclude_genes_file = ${quoteStr(de.exclude_genes_file)}`);
    }
    lines.push("");
  }

  // [modules.GSEA]
  if (enabled.has("9b_GSEA")) {
    const g = cfg.modules.GSEA;
    lines.push("[modules.GSEA]");
    lines.push(`databases = ${formatArray(g.databases)}`);
    lines.push(`gene_col = ${quoteStr(g.gene_col || "names")}`);
    lines.push(`score_col = ${quoteStr(g.score_col || "logfoldchanges")}`);
    lines.push(`nes_threshold = ${formatScalar(g.nes_threshold ?? 2.0)}`);
    lines.push(`padj_threshold = ${formatScalar(g.padj_threshold ?? 0.05)}`);
    lines.push(`min_size = ${Math.trunc(g.min_size ?? 5)}`);
    lines.push(`max_size = ${Math.trunc(g.max_size ?? 1000)}`);
    lines.push(`threads = ${Math.trunc(g.threads ?? 4)}`);
    lines.push("");
  }

  // [modules.SignatureScoring]
  if (enabled.has("9c_SignatureScoring")) {
    const sig = cfg.modules.SignatureScoring;
    lines.push("[modules.SignatureScoring]");
    lines.push(`groupby_key = ${quoteStr(sig.groupby_key)}`);
    const sigRows = (sig.signatures || []).filter(
      (s) => isNonEmptyStr(s.name) && isNonEmptyStr(s.value),
    );
    if (sigRows.length > 0) {
      lines.push("");
      lines.push("[modules.SignatureScoring.signatures]");
      for (const row of sigRows) {
        const trimmed = row.value.trim();
        if (
          trimmed.includes(",") &&
          !trimmed.includes("/") &&
          !trimmed.includes("\\")
        ) {
          const genes = trimmed
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean);
          lines.push(`${quoteStr(row.name.trim())} = ${formatArray(genes)}`);
        } else {
          lines.push(`${quoteStr(row.name.trim())} = ${quoteStr(trimmed)}`);
        }
      }
    }
    lines.push("");
  }

  // [modules.WebVisPrep]
  if (enabled.has("10_WebVisPrep")) {
    const w = cfg.modules.WebVisPrep;
    lines.push("[modules.WebVisPrep]");
    lines.push(`primary_annotation = ${quoteStr(w.primary_annotation)}`);
    lines.push(
      `microenv_col = ${quoteStr(w.microenv_col || "spatial_microenvironment")}`,
    );
    lines.push(`annotation_columns = ${formatArray(w.annotation_columns)}`);
    const extras = (w.extra_obs_sets || []).filter(
      (e) => isNonEmptyStr(e.label) && isNonEmptyStr(e.column),
    );
    if (extras.length > 0) {
      lines.push("");
      lines.push("[modules.WebVisPrep.extra_obs_sets]");
      for (const e of extras) {
        lines.push(
          `${quoteStr(e.label.trim())} = ${quoteStr(e.column.trim())}`,
        );
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function validateConfig(cfg) {
  const issues = [];
  const enabled = new Set(cfg.pipeline?.modules || []);

  if (!isNonEmptyStr(cfg.project?.analysis_name)) {
    issues.push({ section: "project", message: "Analysis name is required." });
  } else if (/\s/.test(cfg.project.analysis_name)) {
    issues.push({
      section: "project",
      message: "Analysis name should not contain spaces (use underscores).",
    });
  }

  if (!["CosMx", "Xenium"].includes(cfg.project?.data_type)) {
    issues.push({
      section: "project",
      message: "Data type must be CosMx or Xenium.",
    });
  }

  if ((cfg.pipeline?.modules || []).length === 0) {
    issues.push({
      section: "pipeline",
      message: "Select at least one pipeline module.",
    });
  }

  if (
    cfg.io?.entry_point &&
    cfg.io.entry_point !== "0" &&
    !isNonEmptyStr(cfg.io.custom_input_adata)
  ) {
    issues.push({
      section: "project",
      severity: "warning",
      message:
        "Entry point is not '0' and custom_input_adata is blank — ensure prior module outputs exist in analysis_<name>/.",
    });
  }

  if (enabled.has("1_QualityControl")) {
    const q = cfg.modules.QualityControl;
    if (q.threshold_method === "mad") {
      if (!isNum(q.mad_multiplier) || q.mad_multiplier <= 0) {
        issues.push({
          section: "qc",
          message: "MAD multiplier must be > 0.",
        });
      }
      if (
        !isNum(q.min_sample_cells_for_mad) ||
        q.min_sample_cells_for_mad < 1
      ) {
        issues.push({
          section: "qc",
          message: "Min sample cells for MAD must be >= 1.",
        });
      }
    }
    if (isNum(q.min_area) && isNum(q.max_area) && q.min_area >= q.max_area) {
      issues.push({
        section: "qc",
        message: "min_area must be less than max_area.",
      });
    }
  }

  if (
    enabled.has("3_Annotate") &&
    !isNonEmptyStr(cfg.modules.Annotate.chosen_cluster)
  ) {
    issues.push({
      section: "embed",
      message: "Annotate requires chosen_cluster.",
    });
  }

  if (enabled.has("5_SpatialStat")) {
    const s = cfg.modules.SpatialStat;
    if (!isNonEmptyStr(s.chosen_cluster)) {
      issues.push({
        section: "spatial",
        message: "SpatialStat requires chosen_cluster.",
      });
    }
    if (
      !isNum(s.subsample_fraction) ||
      s.subsample_fraction < 0.01 ||
      s.subsample_fraction > 1.0
    ) {
      issues.push({
        section: "spatial",
        message: "SpatialStat subsample_fraction must be between 0.01 and 1.0.",
      });
    }
    if (!isNum(s.n_perms_moran) || s.n_perms_moran < 10) {
      issues.push({
        section: "spatial",
        message: "SpatialStat n_perms_moran must be >= 10.",
      });
    }
  }

  if (
    enabled.has("7_Decoupler") &&
    !isNonEmptyStr(cfg.modules.Decoupler.celltype_key)
  ) {
    issues.push({
      section: "ccc",
      message: "Decoupler requires celltype_key.",
    });
  }

  if (enabled.has("9_DEAnalysis")) {
    const de = cfg.modules.DEAnalysis;
    if (!isNonEmptyStr(de.celltype_col) || !isNonEmptyStr(de.treatment_col)) {
      issues.push({
        section: "de",
        message: "DEAnalysis requires celltype_col and treatment_col.",
      });
    }
    const validComps = (de.comparisons || []).filter(
      (c) => isNonEmptyStr(c.test) && isNonEmptyStr(c.ref),
    );
    if (validComps.length === 0) {
      issues.push({
        section: "de",
        message:
          "DEAnalysis requires at least one [test, reference] comparison.",
      });
    }
  }

  if (
    enabled.has("10_WebVisPrep") &&
    !isNonEmptyStr(cfg.modules.WebVisPrep.primary_annotation)
  ) {
    issues.push({
      section: "web",
      message: "Spatial-VisKit Export requires primary_annotation.",
    });
  }

  return issues;
}

// Lightweight TOML parser for loading existing scSpatial-Kit .toml files back into the UI.
function stripComment(line) {
  let inStr = false;
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (ch === "\\" && i + 1 < line.length) {
        i++;
        continue;
      }
      if (ch === quote) inStr = false;
    } else {
      if (ch === '"' || ch === "'") {
        inStr = true;
        quote = ch;
      } else if (ch === "#") {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function splitTopLevel(str, sep = ",") {
  const parts = [];
  let cur = "";
  let depth = 0;
  let inStr = false;
  let quote = "";
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      cur += ch;
      if (ch === "\\" && i + 1 < str.length) {
        cur += str[++i];
      } else if (ch === quote) {
        inStr = false;
      }
    } else {
      if (ch === '"' || ch === "'") {
        inStr = true;
        quote = ch;
        cur += ch;
      } else if (ch === "[" || ch === "{") {
        depth++;
        cur += ch;
      } else if (ch === "]" || ch === "}") {
        depth--;
        cur += ch;
      } else if (ch === sep && depth === 0) {
        if (cur.trim()) parts.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function parseTomlValue(raw) {
  const s = raw.trim();
  if (s === "true") return true;
  if (s === "false") return false;
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    try {
      if (s.startsWith('"')) return JSON.parse(s);
    } catch {
      // fallback
    }
    return s.slice(1, -1);
  }
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner, ",").map(parseTomlValue);
  }
  if (s.startsWith("{") && s.endsWith("}")) {
    const inner = s.slice(1, -1).trim();
    const obj = {};
    if (!inner) return obj;
    for (const pair of splitTopLevel(inner, ",")) {
      const eq = pair.indexOf("=");
      if (eq === -1) continue;
      const k = parseTomlValue(pair.slice(0, eq).trim());
      const v = parseTomlValue(pair.slice(eq + 1).trim());
      obj[String(k)] = v;
    }
    return obj;
  }
  const num = Number(s);
  if (s !== "" && Number.isFinite(num)) return num;
  return s;
}

export function parseTomlToConfig(tomlText) {
  const rawLines = tomlText.replace(/\r\n/g, "\n").split("\n");
  const root = {};
  let current = root;

  let i = 0;
  while (i < rawLines.length) {
    let line = stripComment(rawLines[i]).trim();
    i++;
    if (!line) continue;

    // Join multi-line arrays
    while (
      (line.split("[").length - 1 > line.split("]").length - 1 ||
        line.split("{").length - 1 > line.split("}").length - 1) &&
      i < rawLines.length
    ) {
      line += " " + stripComment(rawLines[i]).trim();
      i++;
    }

    if (line.startsWith("[") && line.endsWith("]")) {
      const sectionPath = line
        .slice(1, -1)
        .split(".")
        .map((p) => p.trim().replace(/^["']|["']$/g, ""));
      current = root;
      for (const seg of sectionPath) {
        if (!current[seg] || typeof current[seg] !== "object") {
          current[seg] = {};
        }
        current = current[seg];
      }
      continue;
    }

    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const rawKey = line.slice(0, eqIdx).trim();
    const key = rawKey.replace(/^["']|["']$/g, "");
    const val = parseTomlValue(line.slice(eqIdx + 1));
    current[key] = val;
  }

  // Merge parsed TOML cleanly into a fresh base config
  const cfg = createBaseConfig();
  if (typeof root.log_level === "string") cfg.log_level = root.log_level;
  if (typeof root.seed === "number") cfg.seed = root.seed;
  if (root.project) Object.assign(cfg.project, root.project);
  if (root.io) {
    const { raw_data, ...restIo } = root.io;
    Object.assign(cfg.io, restIo);
    if (raw_data && typeof raw_data === "object") {
      cfg.io.raw_data = Object.entries(raw_data).map(([sample, obj]) => ({
        sample,
        dataset_dir: obj?.dataset_dir ?? "",
        zarr_dir: obj?.zarr_dir ?? "",
      }));
    }
  }
  if (Array.isArray(root.pipeline?.modules)) {
    cfg.pipeline.modules = root.pipeline.modules;
  }

  if (root.modules && typeof root.modules === "object") {
    for (const [modKey, modVals] of Object.entries(root.modules)) {
      if (!cfg.modules[modKey] || !modVals || typeof modVals !== "object")
        continue;
      if (modKey === "Annotate") {
        const { DE_params, ...rest } = modVals;
        Object.assign(cfg.modules.Annotate, rest);
        if (DE_params && typeof DE_params === "object") {
          Object.assign(cfg.modules.Annotate.DE_params, DE_params);
        }
      } else if (modKey === "DEAnalysis") {
        const { comparisons, ...rest } = modVals;
        Object.assign(cfg.modules.DEAnalysis, rest);
        if (Array.isArray(comparisons)) {
          cfg.modules.DEAnalysis.comparisons = comparisons.map((p) => ({
            test: String(p?.[0] ?? ""),
            ref: String(p?.[1] ?? ""),
          }));
        }
      } else if (modKey === "LIANA_Causal") {
        const { comparisons, cell_type_pairs, ...rest } = modVals;
        Object.assign(cfg.modules.LIANA_Causal, rest);
        if (Array.isArray(comparisons)) {
          cfg.modules.LIANA_Causal.comparisons = comparisons.map((p) => ({
            test: String(p?.[0] ?? ""),
            ref: String(p?.[1] ?? ""),
          }));
        }
        if (Array.isArray(cell_type_pairs)) {
          cfg.modules.LIANA_Causal.cell_type_pairs = cell_type_pairs.map(
            (p) => ({
              source: String(p?.[0] ?? ""),
              target: String(p?.[1] ?? ""),
            }),
          );
        }
      } else if (modKey === "SignatureScoring") {
        const { signatures, ...rest } = modVals;
        Object.assign(cfg.modules.SignatureScoring, rest);
        if (signatures && typeof signatures === "object") {
          cfg.modules.SignatureScoring.signatures = Object.entries(
            signatures,
          ).map(([name, val]) => ({
            name,
            value: Array.isArray(val) ? val.join(", ") : String(val ?? ""),
          }));
        }
      } else if (modKey === "WebVisPrep") {
        const { extra_obs_sets, ...rest } = modVals;
        Object.assign(cfg.modules.WebVisPrep, rest);
        if (extra_obs_sets && typeof extra_obs_sets === "object") {
          cfg.modules.WebVisPrep.extra_obs_sets = Object.entries(
            extra_obs_sets,
          ).map(([label, column]) => ({ label, column: String(column ?? "") }));
        }
      } else {
        Object.assign(cfg.modules[modKey], modVals);
      }
    }
  }

  return cfg;
}
