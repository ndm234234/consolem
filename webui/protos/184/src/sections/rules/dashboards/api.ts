import { useQuery } from "@tanstack/react-query";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { request } from "../../../core/api/send";
import { embedded, place } from "../../../core/place/place";
import { uuid } from "../../../core/uuid";
import rawDemo from "./demoDashboards.json";
import type {
  Dashboard,
  DashboardCellValue,
  DashboardColumn,
  DashboardColumnType,
  DashboardCreateInput,
  DashboardPatchApply,
  DashboardRow,
  DashboardRowInput,
  DashboardSummary,
  DashboardTable,
  DashboardTemplateKind,
  DashboardView,
  DashboardViewKind,
} from "./types";

const STORAGE_KEY = "consolem.proto184.dashboards.v1";

const VALID_COL_TYPES = new Set<DashboardColumnType>(["text", "number", "currency", "date", "status", "boolean"]);
const VALID_VIEW_KINDS = new Set<DashboardViewKind>(["table", "kpi", "bar", "line", "cards"]);

interface DemoDataShape {
  dashboards: Dashboard[];
  templates: Record<DashboardTemplateKind, { markdown: string; tables: DashboardTable[]; views: DashboardView[] }>;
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

function normalizeColumn(raw: unknown): DashboardColumn | null {
  if (!isObj(raw)) return null;
  const key = asStr(raw.key).trim();
  if (!key) return null;
  const rawType = asStr(raw.type).trim();
  const type: DashboardColumnType = VALID_COL_TYPES.has(rawType as DashboardColumnType)
    ? (rawType as DashboardColumnType)
    : "text";
  const unit = asStr(raw.unit).trim();
  return {
    key,
    label: asStr(raw.label).trim() || key,
    type,
    ...(unit ? { unit } : {}),
  };
}

function normalizeCellValue(v: unknown): DashboardCellValue {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v;
  if (v === null || v === undefined) return "";
  return JSON.stringify(v);
}

function normalizeRow(raw: unknown): DashboardRow | null {
  if (!isObj(raw)) return null;
  const rawVals = isObj(raw.values) ? raw.values : {};
  const values: Record<string, DashboardCellValue> = {};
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

function normalizeTable(raw: unknown): DashboardTable | null {
  if (!isObj(raw)) return null;
  const id = asStr(raw.id).trim();
  if (!id) return null;
  const columns = Array.isArray(raw.columns)
    ? raw.columns.map(normalizeColumn).filter((c): c is DashboardColumn => c !== null)
    : [];
  const rows = Array.isArray(raw.rows) ? raw.rows.map(normalizeRow).filter((r): r is DashboardRow => r !== null) : [];
  const description = asStr(raw.description).trim();
  return {
    id,
    name: asStr(raw.name).trim() || id,
    ...(description ? { description } : {}),
    columns,
    rows,
  };
}

function normalizeView(raw: unknown): DashboardView | null {
  if (!isObj(raw)) return null;
  const id = asStr(raw.id).trim();
  const tableId = asStr(raw.table_id).trim();
  if (!id || !tableId) return null;
  const rawKind = asStr(raw.kind).trim();
  const kind: DashboardViewKind = VALID_VIEW_KINDS.has(rawKind as DashboardViewKind)
    ? (rawKind as DashboardViewKind)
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

export function normalizeDashboard(raw: unknown): Dashboard {
  const o = isObj(raw) ? raw : {};
  const id = asStr(o.id).trim() || `dash-${uuid().slice(0, 8)}`;
  const tables = Array.isArray(o.tables)
    ? o.tables.map(normalizeTable).filter((t): t is DashboardTable => t !== null)
    : [];
  const views = Array.isArray(o.views) ? o.views.map(normalizeView).filter((v): v is DashboardView => v !== null) : [];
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

export function toDashboardSummary(d: Dashboard): DashboardSummary {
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

function normalizeSummary(raw: unknown): DashboardSummary | null {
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

function defaultDemoDashboards(): Dashboard[] {
  return structuredClone(DEMO_DATA.dashboards).map(normalizeDashboard);
}

function loadDemoDashboards(): Dashboard[] {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultDemoDashboards();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaultDemoDashboards();
    return parsed.map(normalizeDashboard);
  } catch {
    return defaultDemoDashboards();
  }
}

function saveDemoDashboards(list: Dashboard[]) {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

interface DemoDashboardsState {
  dashboards: Dashboard[];
}

export const dashboardDemoStore = createStore<DemoDashboardsState>(() => ({
  dashboards: loadDemoDashboards(),
}));

function mutateDemo(fn: (list: Dashboard[]) => Dashboard[]): Dashboard[] {
  const next = fn(dashboardDemoStore.getState().dashboards);
  dashboardDemoStore.setState({ dashboards: next }, true);
  saveDemoDashboards(next);
  return next;
}

export function resetDashboardDemoStore(): void {
  const fresh = defaultDemoDashboards();
  dashboardDemoStore.setState({ dashboards: fresh }, true);
  saveDemoDashboards(fresh);
}

export function useDashboardDemoSnapshot(): Dashboard[] {
  return useStore(dashboardDemoStore, (s) => s.dashboards);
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
  template: DashboardTemplateKind,
  name: string,
  description: string,
): DashboardCreateInput {
  const tpl = structuredClone(DEMO_DATA.templates[template]);
  const trimmedName = name.trim();
  return {
    id: slugifyId(trimmedName, "dash"),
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

export async function listDashboards(): Promise<DashboardSummary[]> {
  if (isDemoMode()) {
    return dashboardDemoStore.getState().dashboards.map(toDashboardSummary);
  }
  const res = await request("GET", "/agt/dashboards");
  const body = res.body as { items?: unknown[] } | unknown[];
  const list = Array.isArray(body) ? body : (body.items ?? []);
  return list.map(normalizeSummary).filter((x): x is DashboardSummary => x !== null);
}

export async function getDashboard(id: string): Promise<Dashboard> {
  if (isDemoMode()) {
    const found = dashboardDemoStore.getState().dashboards.find((d) => d.id === id);
    if (!found) throw new Error(`Dashboard not found: ${id}`);
    return structuredClone(found);
  }
  const res = await request("GET", `/agt/dashboards/${encodeURIComponent(id)}`);
  return normalizeDashboard(res.body);
}

export async function createDashboard(input: DashboardCreateInput): Promise<Dashboard> {
  if (isDemoMode()) {
    const existing = dashboardDemoStore.getState().dashboards;
    const baseId = input.id ? slugifyId(input.id, "dash") : slugifyId(input.name, "dash");
    let uniqueId = baseId;
    let suffix = 2;
    while (existing.some((d) => d.id === uniqueId)) {
      uniqueId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    const created: Dashboard = normalizeDashboard({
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
  const res = await request("POST", "/agt/dashboards", input);
  return normalizeDashboard(res.body);
}

export async function updateDashboard(id: string, dashboard: Dashboard): Promise<Dashboard> {
  if (isDemoMode()) {
    const updated: Dashboard = normalizeDashboard({
      ...dashboard,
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
  const res = await request("PUT", `/agt/dashboards/${encodeURIComponent(id)}`, dashboard);
  return normalizeDashboard(res.body);
}

export async function deleteDashboard(id: string): Promise<{ deleted: true; id: string }> {
  if (isDemoMode()) {
    mutateDemo((list) => list.filter((d) => d.id !== id));
    return { deleted: true, id };
  }
  await request("DELETE", `/agt/dashboards/${encodeURIComponent(id)}`);
  return { deleted: true, id };
}

export async function appendDashboardRow(id: string, tableId: string, payload: DashboardRowInput): Promise<Dashboard> {
  if (isDemoMode()) {
    const current = dashboardDemoStore.getState().dashboards.find((d) => d.id === id);
    if (!current) throw new Error(`Dashboard not found: ${id}`);
    const row: DashboardRow = {
      id: `row-${uuid().slice(0, 8)}`,
      created_at: nowSec(),
      ...(payload.source ? { source: payload.source } : {}),
      values: payload.values,
    };
    const next: Dashboard = {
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
    `/agt/dashboards/${encodeURIComponent(id)}/tables/${encodeURIComponent(tableId)}/rows`,
    payload,
  );
  return normalizeDashboard(res.body);
}

export async function deleteDashboardRow(id: string, tableId: string, rowId: string): Promise<Dashboard> {
  if (isDemoMode()) {
    const current = dashboardDemoStore.getState().dashboards.find((d) => d.id === id);
    if (!current) throw new Error(`Dashboard not found: ${id}`);
    const next: Dashboard = {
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
    `/agt/dashboards/${encodeURIComponent(id)}/tables/${encodeURIComponent(tableId)}/rows/${encodeURIComponent(rowId)}`,
  );
  return normalizeDashboard(res.body);
}

export async function applyDashboardPatch(id: string, patch: DashboardPatchApply): Promise<Dashboard> {
  if (isDemoMode()) {
    const current = dashboardDemoStore.getState().dashboards.find((d) => d.id === id);
    if (!current) throw new Error(`Dashboard not found: ${id}`);
    let tables = patch.tables ? structuredClone(patch.tables) : structuredClone(current.tables);
    if (patch.append_rows) {
      for (const [tableId, inputs] of Object.entries(patch.append_rows)) {
        tables = tables.map((tbl) => {
          if (tbl.id !== tableId) return tbl;
          const added: DashboardRow[] = inputs.map((inp) => ({
            id: `row-${uuid().slice(0, 8)}`,
            created_at: nowSec(),
            ...(inp.source ? { source: inp.source } : {}),
            values: inp.values,
          }));
          return { ...tbl, rows: [...tbl.rows, ...added] };
        });
      }
    }
    const markdown =
      patch.markdown !== undefined
        ? patch.markdown
        : patch.append_markdown
          ? `${current.markdown.trimEnd()}\n\n${patch.append_markdown}`
          : current.markdown;
    const next: Dashboard = {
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
  const res = await request("PATCH", `/agt/dashboards/${encodeURIComponent(id)}/apply`, patch);
  return normalizeDashboard(res.body);
}

export function useDashboardsList() {
  const demo = isDemoMode();
  const demoList = useDashboardDemoSnapshot();
  const query = useQuery({
    queryKey: ["agt", "dashboards"],
    queryFn: listDashboards,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  return {
    items: demo ? demoList.map(toDashboardSummary) : (query.data ?? []),
    isLoading: !demo && query.isPending,
    error: demo ? null : query.error,
    refetch: query.refetch,
  };
}

export function useDashboard(id: string | null) {
  const demo = isDemoMode();
  const demoList = useDashboardDemoSnapshot();
  const query = useQuery({
    queryKey: ["agt", "dashboards", id],
    queryFn: () => getDashboard(id ?? ""),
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
