import { useQuery } from "@tanstack/react-query";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { request } from "../../../core/api/send";
import { embedded, place } from "../../../core/place/place";
import { uuid } from "../../../core/uuid";
import rawDemo from "./demoDocuments.json";
import type {
  Document,
  DocumentCellValue,
  DocumentColumn,
  DocumentColumnType,
  DocumentCreateInput,
  DocumentPatch,
  DocumentRow,
  DocumentRowInput,
  DocumentRowUpsert,
  DocumentSummary,
  DocumentTable,
  DocumentTemplateKind,
  DocumentView,
  DocumentViewKind,
} from "./types";

const STORAGE_KEY = "consolem.proto184.documents.v1";

const VALID_COL_TYPES = new Set<DocumentColumnType>(["text", "number", "currency", "date", "status", "boolean"]);
const VALID_VIEW_KINDS = new Set<DocumentViewKind>(["table", "kpi", "bar", "line", "cards"]);

interface DemoDataShape {
  documents: Document[];
  templates: Record<DocumentTemplateKind, { markdown: string; tables: DocumentTable[]; views: DocumentView[] }>;
}

const DEMO_DATA = rawDemo as DemoDataShape;

type JsonObj = Record<string, unknown>;

function isObj(v: unknown): v is JsonObj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asNum(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asStrList(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v.filter((x): x is string => typeof x === "string");
}

function normalizeColumn(raw: unknown): DocumentColumn | null {
  if (!isObj(raw)) return null;
  const key = asStr(raw.key).trim();
  if (!key) return null;
  const rawType = asStr(raw.type).trim();
  const type: DocumentColumnType = VALID_COL_TYPES.has(rawType as DocumentColumnType)
    ? (rawType as DocumentColumnType)
    : "text";
  const unit = asStr(raw.unit).trim();
  return {
    key,
    label: asStr(raw.label).trim() || key,
    type,
    ...(unit ? { unit } : {}),
  };
}

function normalizeCellValue(v: unknown): DocumentCellValue {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v;
  if (v === null || v === undefined) return "";
  return JSON.stringify(v);
}

function normalizeRow(raw: unknown): DocumentRow | null {
  if (!isObj(raw)) return null;
  const rawVals = isObj(raw.values) ? raw.values : {};
  const values: Record<string, DocumentCellValue> = {};
  for (const [k, v] of Object.entries(rawVals)) {
    values[k] = normalizeCellValue(v);
  }
  const source = asStr(raw.source).trim();
  return {
    id: asStr(raw.id).trim() || `row-${uuid().slice(0, 8)}`,
    created_at: asNum(raw.created_at, Math.floor(Date.now() / 1000)),
    ...(source ? { source } : {}),
    values,
  };
}

function normalizeTable(raw: unknown): DocumentTable | null {
  if (!isObj(raw)) return null;
  const id = asStr(raw.id).trim();
  if (!id) return null;
  const columns = Array.isArray(raw.columns)
    ? raw.columns.map(normalizeColumn).filter((c): c is DocumentColumn => c !== null)
    : [];
  const rows = Array.isArray(raw.rows) ? raw.rows.map(normalizeRow).filter((r): r is DocumentRow => r !== null) : [];
  const description = asStr(raw.description).trim();
  return {
    id,
    name: asStr(raw.name).trim() || id,
    ...(description ? { description } : {}),
    columns,
    rows,
  };
}

function normalizeView(raw: unknown): DocumentView | null {
  if (!isObj(raw)) return null;
  const id = asStr(raw.id).trim();
  const tableId = asStr(raw.table_id).trim();
  if (!id || !tableId) return null;
  const rawKind = asStr(raw.kind).trim();
  const kind: DocumentViewKind = VALID_VIEW_KINDS.has(rawKind as DocumentViewKind)
    ? (rawKind as DocumentViewKind)
    : "table";
  const columns = asStrList(raw.columns);
  const xCol = asStr(raw.x_column).trim();
  const yCols = asStrList(raw.y_columns);
  const sortBy = asStr(raw.sort_by).trim();
  const sortDir = raw.sort_dir === "desc" ? "desc" : raw.sort_dir === "asc" ? "asc" : undefined;
  const limitVal = raw.limit !== undefined ? Math.max(0, Math.floor(asNum(raw.limit, 0))) : undefined;
  return {
    id,
    title: asStr(raw.title).trim() || id,
    table_id: tableId,
    kind,
    ...(columns ? { columns } : {}),
    ...(xCol ? { x_column: xCol } : {}),
    ...(yCols ? { y_columns: yCols } : {}),
    ...(sortBy ? { sort_by: sortBy } : {}),
    ...(sortDir ? { sort_dir: sortDir } : {}),
    ...(limitVal !== undefined && limitVal > 0 ? { limit: limitVal } : {}),
  };
}

export function normalizeDocument(raw: unknown): Document {
  const o = isObj(raw) ? raw : {};
  const id = asStr(o.id).trim() || `doc-${uuid().slice(0, 8)}`;
  const tables = Array.isArray(o.tables)
    ? o.tables.map(normalizeTable).filter((t): t is DocumentTable => t !== null)
    : [];
  const views = Array.isArray(o.views) ? o.views.map(normalizeView).filter((v): v is DocumentView => v !== null) : [];
  return {
    id,
    name: asStr(o.name).trim() || id,
    description: asStr(o.description),
    markdown: asStr(o.markdown),
    tables,
    views,
    updated_at: asNum(o.updated_at, Math.floor(Date.now() / 1000)),
    updated_by: asStr(o.updated_by) || "operator",
  };
}

export function toDocumentSummary(d: Document): DocumentSummary {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    tables_count: d.tables.length,
    views_count: d.views.length,
    updated_at: d.updated_at,
    updated_by: d.updated_by,
  };
}

function normalizeSummary(raw: unknown): DocumentSummary | null {
  if (!isObj(raw)) return null;
  const id = asStr(raw.id).trim();
  if (!id) return null;
  return {
    id,
    name: asStr(raw.name).trim() || id,
    description: asStr(raw.description),
    tables_count: Math.max(0, Math.floor(asNum(raw.tables_count, 0))),
    views_count: Math.max(0, Math.floor(asNum(raw.views_count, 0))),
    updated_at: asNum(raw.updated_at, 0),
    updated_by: asStr(raw.updated_by) || "operator",
  };
}

function defaultDemoDocuments(): Document[] {
  return structuredClone(DEMO_DATA.documents).map(normalizeDocument);
}

function loadDemoDocuments(): Document[] {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultDemoDocuments();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaultDemoDocuments();
    return parsed.map(normalizeDocument);
  } catch {
    return defaultDemoDocuments();
  }
}

function saveDemoDocuments(list: Document[]) {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

interface DemoDocumentsState {
  documents: Document[];
}

export const documentDemoStore = createStore<DemoDocumentsState>(() => ({
  documents: loadDemoDocuments(),
}));

function mutateDemo(fn: (list: Document[]) => Document[]): Document[] {
  const next = fn(documentDemoStore.getState().documents);
  documentDemoStore.setState({ documents: next }, true);
  saveDemoDocuments(next);
  return next;
}

export function resetDocumentDemoStore(): void {
  const fresh = defaultDemoDocuments();
  documentDemoStore.setState({ documents: fresh }, true);
  saveDemoDocuments(fresh);
}

export function useDocumentDemoSnapshot(): Document[] {
  return useStore(documentDemoStore, (s) => s.documents);
}

export function isDemoMode(): boolean {
  const search = "location" in globalThis ? location.search : "";
  if (embedded(place(), search)) return true;
  const params = new URLSearchParams(search);
  return params.has("demo") && !params.get("api");
}

export function slugifyId(raw: string, fallbackPrefix = "item"): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || `${fallbackPrefix}-${uuid().slice(0, 6)}`;
}

export function buildTemplateInput(
  template: DocumentTemplateKind,
  name: string,
  description: string,
): DocumentCreateInput {
  const tpl = structuredClone(DEMO_DATA.templates[template]);
  const trimmedName = name.trim();
  return {
    id: slugifyId(trimmedName, "doc"),
    name: trimmedName,
    description: description.trim(),
    markdown: tpl.markdown.replace("{name}", trimmedName),
    tables: tpl.tables,
    views: tpl.views,
  };
}

function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  if (isDemoMode()) {
    return documentDemoStore.getState().documents.map(toDocumentSummary);
  }
  const res = await request("GET", "/agt/documents");
  const body = res.body as { items?: unknown[] } | unknown[];
  const list = Array.isArray(body) ? body : (body.items ?? []);
  return list.map(normalizeSummary).filter((x): x is DocumentSummary => x !== null);
}

export async function getDocument(id: string): Promise<Document> {
  if (isDemoMode()) {
    const found = documentDemoStore.getState().documents.find((d) => d.id === id);
    if (!found) throw new Error(`Document not found: ${id}`);
    return structuredClone(found);
  }
  const res = await request("GET", `/agt/documents/${encodeURIComponent(id)}`);
  return normalizeDocument(res.body);
}

export async function createDocument(input: DocumentCreateInput): Promise<Document> {
  if (isDemoMode()) {
    const existing = documentDemoStore.getState().documents;
    const baseId = input.id ? slugifyId(input.id, "doc") : slugifyId(input.name, "doc");
    let uniqueId = baseId;
    let suffix = 2;
    while (existing.some((d) => d.id === uniqueId)) {
      uniqueId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    const created: Document = normalizeDocument({
      id: uniqueId,
      name: input.name.trim() || uniqueId,
      description: input.description ?? "",
      markdown: input.markdown ?? `# ${input.name.trim() || uniqueId}\n`,
      tables: input.tables ?? [],
      views: input.views ?? [],
      updated_at: nowSec(),
      updated_by: "operator",
    });
    mutateDemo((list) => [...list, created]);
    return structuredClone(created);
  }
  const res = await request("POST", "/agt/documents", input);
  return normalizeDocument(res.body);
}

export async function updateDocument(id: string, document: Document): Promise<Document> {
  if (isDemoMode()) {
    const updated: Document = normalizeDocument({
      ...document,
      id,
      updated_at: nowSec(),
      updated_by: "operator",
    });
    mutateDemo((list) => {
      const has = list.some((d) => d.id === id);
      return has ? list.map((d) => (d.id === id ? updated : d)) : [...list, updated];
    });
    return structuredClone(updated);
  }
  const res = await request("PUT", `/agt/documents/${encodeURIComponent(id)}`, document);
  return normalizeDocument(res.body);
}

export async function deleteDocument(id: string): Promise<{ deleted: true; id: string }> {
  if (isDemoMode()) {
    mutateDemo((list) => list.filter((d) => d.id !== id));
    return { deleted: true, id };
  }
  await request("DELETE", `/agt/documents/${encodeURIComponent(id)}`);
  return { deleted: true, id };
}

export async function appendDocumentRow(id: string, tableId: string, payload: DocumentRowInput): Promise<Document> {
  if (isDemoMode()) {
    const current = documentDemoStore.getState().documents.find((d) => d.id === id);
    if (!current) throw new Error(`Document not found: ${id}`);
    const row: DocumentRow = {
      id: `row-${uuid().slice(0, 8)}`,
      created_at: nowSec(),
      ...(payload.source ? { source: payload.source } : {}),
      values: payload.values,
    };
    const next: Document = {
      ...current,
      updated_at: nowSec(),
      updated_by: payload.source || "operator",
      tables: current.tables.map((tbl) => (tbl.id === tableId ? { ...tbl, rows: [...tbl.rows, row] } : tbl)),
    };
    mutateDemo((list) => list.map((d) => (d.id === id ? next : d)));
    return structuredClone(next);
  }
  const res = await request(
    "POST",
    `/agt/documents/${encodeURIComponent(id)}/tables/${encodeURIComponent(tableId)}/rows`,
    payload,
  );
  return normalizeDocument(res.body);
}

export async function deleteDocumentRow(id: string, tableId: string, rowId: string): Promise<Document> {
  if (isDemoMode()) {
    const current = documentDemoStore.getState().documents.find((d) => d.id === id);
    if (!current) throw new Error(`Document not found: ${id}`);
    const next: Document = {
      ...current,
      updated_at: nowSec(),
      updated_by: "operator",
      tables: current.tables.map((tbl) =>
        tbl.id === tableId ? { ...tbl, rows: tbl.rows.filter((r) => r.id !== rowId) } : tbl,
      ),
    };
    mutateDemo((list) => list.map((d) => (d.id === id ? next : d)));
    return structuredClone(next);
  }
  const res = await request(
    "DELETE",
    `/agt/documents/${encodeURIComponent(id)}/tables/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowId)}`,
  );
  return normalizeDocument(res.body);
}

export async function applyDocumentPatch(id: string, patch: DocumentPatch): Promise<Document> {
  if (isDemoMode()) {
    const current = documentDemoStore.getState().documents.find((d) => d.id === id);
    if (!current) throw new Error(`Document not found: ${id}`);
    let tables = patch.tables ? structuredClone(patch.tables) : structuredClone(current.tables);
    if (patch.append_rows) {
      for (const [tableId, inputs] of Object.entries(patch.append_rows)) {
        tables = tables.map((tbl) => {
          if (tbl.id !== tableId) return tbl;
          const added: DocumentRow[] = inputs.map((inp) => ({
            id: `row-${uuid().slice(0, 8)}`,
            created_at: nowSec(),
            ...(inp.source ? { source: inp.source } : {}),
            values: inp.values,
          }));
          return { ...tbl, rows: [...tbl.rows, ...added] };
        });
      }
    }
    if (patch.upsert_rows) {
      for (const [tableId, spec] of Object.entries(patch.upsert_rows)) {
        tables = tables.map((tbl) => {
          if (tbl.id !== tableId) return tbl;
          const nextRows = [...tbl.rows];
          const entries: DocumentRowUpsert[] = Array.isArray(spec)
            ? spec
            : spec.rows.map((r) => ({
                ...(spec.key ? { key: spec.key } : {}),
                ...(r.source ? { source: r.source } : {}),
                values: r.values,
              }));
          for (const item of entries) {
            const idx = nextRows.findIndex((r) => {
              if (item.id && r.id === item.id) return true;
              if (item.key && item.key in item.values) return r.values[item.key] === item.values[item.key];
              if (item.match) {
                return Object.entries(item.match).every(([k, v]) => r.values[k] === v);
              }
              return false;
            });
            if (idx >= 0) {
              const prev = nextRows[idx];
              if (prev) {
                nextRows[idx] = {
                  ...prev,
                  ...(item.source ? { source: item.source } : {}),
                  values: { ...prev.values, ...item.values },
                };
              }
            } else {
              nextRows.push({
                id: item.id || `row-${uuid().slice(0, 8)}`,
                created_at: nowSec(),
                ...(item.source ? { source: item.source } : {}),
                values: item.values,
              });
            }
          }
          return { ...tbl, rows: nextRows };
        });
      }
    }
    if (patch.update_rows) {
      for (const [tableId, updates] of Object.entries(patch.update_rows)) {
        tables = tables.map((tbl) => {
          if (tbl.id !== tableId) return tbl;
          const byId = new Map(updates.map((u) => [u.id, u]));
          return {
            ...tbl,
            rows: tbl.rows.map((r) => {
              const upd = byId.get(r.id);
              if (!upd) return r;
              return {
                ...r,
                ...(upd.source ? { source: upd.source } : {}),
                values: { ...r.values, ...upd.values },
              };
            }),
          };
        });
      }
    }
    if (patch.delete_rows) {
      for (const [tableId, rowIds] of Object.entries(patch.delete_rows)) {
        const drop = new Set(rowIds);
        tables = tables.map((tbl) =>
          tbl.id !== tableId ? tbl : { ...tbl, rows: tbl.rows.filter((r) => !drop.has(r.id)) },
        );
      }
    }
    const markdown =
      patch.markdown !== undefined
        ? patch.markdown
        : patch.append_markdown
          ? `${current.markdown.trimEnd()}\n\n${patch.append_markdown}`
          : current.markdown;
    const next: Document = {
      ...current,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      markdown,
      tables,
      ...(patch.views ? { views: structuredClone(patch.views) } : {}),
      updated_at: nowSec(),
      updated_by: "operator",
    };
    mutateDemo((list) => list.map((d) => (d.id === id ? next : d)));
    return structuredClone(next);
  }
  const res = await request("PATCH", `/agt/documents/${encodeURIComponent(id)}/apply`, patch);
  return normalizeDocument(res.body);
}

export function useDocumentsList() {
  const demo = isDemoMode();
  const demoList = useDocumentDemoSnapshot();
  const query = useQuery({
    queryKey: ["agt", "documents"],
    queryFn: listDocuments,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  return {
    items: demo ? demoList.map(toDocumentSummary) : (query.data ?? []),
    isLoading: !demo && query.isPending,
    error: demo ? null : query.error,
    refetch: query.refetch,
  };
}

export function useDocument(id: string | null) {
  const demo = isDemoMode();
  const demoList = useDocumentDemoSnapshot();
  const query = useQuery({
    queryKey: ["agt", "documents", id],
    queryFn: () => getDocument(id ?? ""),
    enabled: !demo && id !== null && id !== "",
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const demoFound = id ? (demoList.find((d) => d.id === id) ?? null) : null;
  return {
    data: demo ? demoFound : query.data,
    isLoading: !demo && id !== null && query.isPending,
    error: demo ? null : query.error,
    refetch: query.refetch,
  };
}
