export type DocumentColumnType = "text" | "number" | "currency" | "date" | "status" | "boolean";

export interface DocumentColumn {
  key: string;
  label: string;
  type: DocumentColumnType;
  unit?: string;
}

export type DocumentCellValue = string | number | boolean;

export interface DocumentRow {
  id: string;
  created_at: number;
  source?: string;
  values: Record<string, DocumentCellValue>;
}

export interface DocumentTable {
  id: string;
  name: string;
  description?: string;
  columns: DocumentColumn[];
  rows: DocumentRow[];
}

export type DocumentViewKind = "table" | "kpi" | "bar" | "line" | "cards";

export interface DocumentView {
  id: string;
  title: string;
  table_id: string;
  kind: DocumentViewKind;
  columns?: string[];
  x_column?: string;
  y_columns?: string[];
  sort_by?: string;
  sort_dir?: "asc" | "desc";
  limit?: number;
}

export interface Document {
  id: string;
  name: string;
  description: string;
  markdown: string;
  tables: DocumentTable[];
  views: DocumentView[];
  updated_at: number;
  updated_by: string;
}

export interface DocumentSummary {
  id: string;
  name: string;
  description: string;
  tables_count: number;
  views_count: number;
  updated_at: number;
  updated_by: string;
}

export interface DocumentCreateInput {
  id?: string;
  name: string;
  description?: string;
  markdown?: string;
  tables?: DocumentTable[];
  views?: DocumentView[];
}

export interface DocumentRowInput {
  values: Record<string, DocumentCellValue>;
  source?: string;
}

export interface DocumentRowUpdate {
  id: string;
  values: Record<string, DocumentCellValue>;
  source?: string;
}

export interface DocumentRowUpsert {
  id?: string;
  key?: string;
  match?: Record<string, DocumentCellValue>;
  values: Record<string, DocumentCellValue>;
  source?: string;
}

export interface DocumentUpsertTableSpec {
  key?: string;
  rows: DocumentRowInput[];
}

export interface DocumentPatch {
  name?: string;
  description?: string;
  markdown?: string;
  append_markdown?: string;
  tables?: DocumentTable[];
  views?: DocumentView[];
  append_rows?: Record<string, DocumentRowInput[]>;
  upsert_rows?: Record<string, DocumentUpsertTableSpec | DocumentRowUpsert[]>;
  update_rows?: Record<string, DocumentRowUpdate[]>;
  delete_rows?: Record<string, string[]>;
}

export type DocumentTemplateKind = "blank" | "finance";
