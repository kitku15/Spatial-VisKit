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
