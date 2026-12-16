from typing import Any
from pydantic import BaseModel, Field


class ExportFilter(BaseModel):
    column: str
    op: str = "=="
    value: Any = None
    value_max: float | None = None


class ExportPreviewRequest(BaseModel):
    filters: list[ExportFilter] = Field(default_factory=list)
    logic: str = "AND"
    lasso_cells: list[str] = Field(default_factory=list)
    slide: str = ""


class ExportRequest(BaseModel):
    filters: list[ExportFilter] = Field(default_factory=list)
    logic: str = "AND"
    obs_columns: list[str] = Field(default_factory=list)
    genes: list[str] = Field(default_factory=list)
    lasso_cells: list[str] = Field(default_factory=list)
    include_spatial: bool = False
    include_umap: bool = False
    embedding: str = "X_umap"
    format: str = "csv"  # "csv" | "tsv" | "parquet"
    pseudobulk_col: str | None = None
    pseudobulk_agg: str = "mean"  # "mean" | "sum"


class GSEARequest(BaseModel):
    celltype: str
    comparison: str
    database: str
    min_size: int = 5
    max_size: int = 1000
    padj_threshold: float = 0.05
    nes_threshold: float = 1.0


class QCExportIdsRequest(BaseModel):
    slide: str = "All"
    min_counts: float | None = None
    max_counts: float | None = None
    min_genes: float | None = None
    min_area: float | None = None
    max_area: float | None = None
    max_neg_probes: float | None = None
    min_density: float | None = None
    mode: str = "flagged"  # "flagged" | "kept"
    format: str = "csv"  # "csv" | "json"


class CohortFilterRule(BaseModel):
    col: str
    op: str = "in"  # "in" | "not_in" | "==" | "!=" | ">" | ">=" | "<" | "<="
    values: list[Any] = Field(default_factory=list)


class CohortSpec(BaseModel):
    name: str = "Cohort"
    color: str | None = None
    filters: list[CohortFilterRule] = Field(default_factory=list)
    logic: str = "AND"
    polygons: list[list[list[float]]] = Field(default_factory=list)
    obsm_key: str | None = None
    cell_ids: list[str] = Field(default_factory=list)


class CohortCountRequest(BaseModel):
    cohort: CohortSpec
    restrict_filter: CohortFilterRule | None = None


class CohortCompareRequest(BaseModel):
    cohort_a: CohortSpec
    cohort_b: CohortSpec | None = None
    compare_vs_rest: bool = False
    rest_scope: str = "dataset"  # "dataset" | "same_slide" | "same_sample"
    restrict_filter: CohortFilterRule | None = None
    annotation_col: str | None = None
    test_level: str = "auto"  # "auto" | "sample" | "cell"
    continuous_test: str = "mannwhitney"  # "mannwhitney" | "welch"
    overlap_mode: str = "exclude"  # "exclude" | "include"
    gene_scope: str = "auto"  # "auto" | "all" | "hvg" (for Exploratory DE)
    min_pct: float = 5.0  # minimum % cells expressed in A or B (for Exploratory DE)


class CohortMaskRequest(BaseModel):
    cohort: CohortSpec
    include_cell_ids: bool = False


class CohortGeoJSONExportRequest(BaseModel):
    cohorts: list[CohortSpec] = Field(default_factory=list)


class CohortMuSpAnExportRequest(BaseModel):
    cohort: CohortSpec
    annotation_col: str | None = None
