export type DashboardColumnType = "text" | "number" | "currency" | "date" | "status" | "boolean";

export interface DashboardColumn {
  key: string;
  label: string;
  type: DashboardColumnType;
  unit?: string;
}

export type DashboardCellValue = string | number | boolean;

export interface DashboardRow {
  id: string;
  created_at: number;
  source?: string;
  values: Record<string, DashboardCellValue>;
}

export interface DashboardTable {
  id: string;
  name: string;
  description?: string;
  columns: DashboardColumn[];
  rows: DashboardRow[];
}

export type DashboardViewKind = "table" | "kpi" | "bar" | "line" | "cards";

export interface DashboardView {
  id: string;
  title: string;
  table_id: string;
  kind: DashboardViewKind;
  columns?: string[];
  x_column?: string;
  y_columns?: string[];
  sort_by?: string;
  sort_dir?: "asc" | "desc";
  limit?: number;
}

export interface Dashboard {
  id: string;
  name: string;
  description: string;
  markdown: string;
  tables: DashboardTable[];
  views: DashboardView[];
  updated_at: number;
  updated_by: string;
}

export interface DashboardSummary {
  id: string;
  name: string;
  description: string;
  tables_count: number;
  views_count: number;
  updated_at: number;
  updated_by: string;
}

export interface DashboardCreateInput {
  id?: string;
  name: string;
  description?: string;
  markdown?: string;
  tables?: DashboardTable[];
  views?: DashboardView[];
}

export interface DashboardRowInput {
  values: Record<string, DashboardCellValue>;
  source?: string;
}

export interface DashboardPatchApply {
  name?: string;
  description?: string;
  markdown?: string;
  append_markdown?: string;
  tables?: DashboardTable[];
  views?: DashboardView[];
  append_rows?: Record<string, DashboardRowInput[]>;
}

export type DashboardTemplateKind = "blank" | "finance";
