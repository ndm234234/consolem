import type { Unit, UnitPatch } from "../api/gen/contract.schemas";

/** Место правки в объекте: ["name"], ["properties", "port"], ["properties", "ptz", "idleSec"]. */
export type Path = readonly string[];
/** Блок карточки, в котором сделали правку. */
export interface BlockRef {
  /** uid объекта карточки */
  owner: string;
  tab: string;
  id: string;
  title: string;
}
export interface Edit {
  path: Path;
  /** undefined — значение снято */
  value: unknown;
  /** Где правили; нет — не в блоке (дерево, таблица, ассистент) */
  block?: BlockRef;
  /** Правка ещё не в плане; was — что по этому месту в плане уже есть */
  held?: { was?: { value?: unknown; block?: BlockRef } };
}
/** Черновик объекта: база, с которой начали, и правки. Данных сервера не меняет. */
export interface Draft {
  base: Unit;
  edits: readonly Edit[];
  /** Правки сделаны вслед за другим объектом (канал — за входом): их строки — в плане его карточки */
  follows?: string;
}
export interface PlanRow {
  path: Path;
  from: unknown;
  to: unknown;
  /** Пока правили, другой поменял это же: что теперь на сервере */
  theirs?: { value: unknown };
}

// Порядок ключей не важен: сервер может отдать объект с другим
function canonical(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    isRecord(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}
// null и отсутствие — одно и то же: сервер хранит «не задано» отсутствием
export const same = (a: unknown, b: unknown) => canonical(a ?? null) === canonical(b ?? null);
export const samePath = (a: Path, b: Path) => a.length === b.length && a.every((x, i) => x === b[i]);
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function valueAt(of: unknown, path: Path): unknown {
  return path.reduce((v, key) => (isRecord(v) ? v[key] : undefined), of);
}

/** Тот же объект, где в этом месте стоит value. */
export function withValue<T>(of: T, [key, ...rest]: Path, value: unknown): T {
  if (key === undefined) return value as T;
  const at: Record<string, unknown> = isRecord(of) ? of : {};
  return { ...at, [key]: withValue(at[key], rest, value) } as T;
}

/** Правка поля. Вернули прежнее значение — правки нет; правок не осталось — черновика нет.
 * block — правят в блоке карточки: правка ждёт в нём, пока её не добавят в план. */
export function edit(
  draft: Draft | undefined,
  unit: Unit,
  path: Path,
  value: unknown,
  block: BlockRef | null = null,
): Draft | null {
  const base = draft?.base ?? unit;
  const prev = draft?.edits.find((e) => samePath(e.path, path));
  const rest = draft?.edits.filter((e) => e !== prev) ?? [];
  const next = block
    ? heldEdit(base, prev, path, value, block)
    : same(valueAt(base, path), value)
      ? []
      : [{ path, value }];
  const edits = [...rest, ...next];
  return edits.length ? { ...draft, base, edits } : null;
}
function heldEdit(base: Unit, prev: Edit | undefined, path: Path, value: unknown, block: BlockRef): Edit[] {
  const [was] = prev ? inPlan(prev) : [];
  // Вернули то, что в плане, или то, что на сервере, — ждать нечему
  if (same(value, was ? was.value : valueAt(base, path))) return was ? [was] : [];
  return [
    { path, value, block, held: was ? { was: { value: was.value, ...(was.block && { block: was.block }) } } : {} },
  ];
}
/** Правка этого места, какая она в плане; в плане её нет — пусто. */
export function inPlan({ path, value, block, held }: Edit): Edit[] {
  if (!held) return [{ path, value, ...(block && { block }) }];
  const { was } = held;
  return was ? [{ path, value: was.value, ...(was.block && { block: was.block }) }] : [];
}
/** Черновик без правок, которые ждут в блоках; null — в плане ничего. */
export function plannedDraft(draft: Draft): Draft | null {
  if (!draft.edits.some((e) => e.held)) return draft;
  const edits = draft.edits.flatMap(inPlan);
  return edits.length ? { ...draft, edits } : null;
}

/** Значение на экране: правка поверх того, что на сервере. */
export function shown(unit: Unit, draft: Draft | undefined, path: Path): unknown {
  const own = draft?.edits.find((e) => samePath(e.path, path));
  return own ? own.value : valueAt(unit, path);
}

// Имя, адрес, учётные данные, модель и место — поля подключения: в полосе и плане они после остальных правок, как в старой
const LAST = new Set([
  "short",
  "user",
  "pass",
  "ip",
  "port",
  "vendor",
  "model",
  "modelDisplayName",
  "lat",
  "lon",
  "azimuth",
  "mac",
  "path",
  "smtp",
  "from",
  "to",
  "gateway",
]);
/** Код вида тома хранилища */
const VOLUME = "volume";
const last = ({ path }: Edit) =>
  path.length === 1 ? path[0] === "name" : path.length === 2 && path[0] === "properties" && LAST.has(path[1] ?? "");
/**
 * Правки в порядке строк плана: сначала правки объекта, потом поля подключения; внутри — по времени правки.
 * Правки внутри одного свойства-словаря (назначения кнопок) — в порядке его ключей, новые ключи — за ними, как в старой.
 */
function ordered({ base, edits }: Draft): Edit[] {
  const parent = (e: Edit) => e.path.slice(0, -1).join("/");
  const keys = (e: Edit) => {
    const at = valueAt(base, e.path.slice(0, -1));
    return isRecord(at) ? Object.keys(at) : [];
  };
  const rank = (e: Edit) => {
    const i = e.path.length > 2 ? keys(e).indexOf(e.path.at(-1) ?? "") : -1;
    return i < 0 ? Infinity : i;
  };
  const sorted: Edit[] = [];
  for (const e of edits) {
    if (sorted.includes(e)) continue;
    const kin = e.path.length > 2 ? edits.filter((x) => x.path.length > 2 && parent(x) === parent(e)) : [e];
    sorted.push(...kin.toSorted((a, b) => rank(a) - rank(b) || edits.indexOf(a) - edits.indexOf(b)));
  }
  // Имя тома — его место, не поле подключения: в старой оно среди правок объекта, по времени — «Имя, Объём»
  const late = (e: Edit) => last(e) && !(base.kind === VOLUME && e.path[0] === "name");
  return [...sorted.filter((e) => !late(e)), ...sorted.filter(late)];
}

/** Правки черновика строками плана. */
export const draftRows = (draft: Draft): PlanRow[] =>
  ordered(draft).map(({ path, value }) => ({ path, from: valueAt(draft.base, path), to: value }));

/** План против свежего объекта. Другой уже записал то же — строки нет. */
export function plan(draft: Draft, server: Unit): PlanRow[] {
  return ordered(draft).flatMap(({ path, value }) => {
    const from = valueAt(draft.base, path);
    const now = valueAt(server, path);
    if (same(now, value)) return [];
    return [{ path, from, to: value, ...(!same(now, from) && { theirs: { value: now } }) }];
  });
}

/** Тело правки (JSON Merge Patch): снятое значение — null. */
export function toPatch(rows: readonly Pick<PlanRow, "path" | "to">[]): UnitPatch {
  const patch: Record<string, unknown> = {};
  for (const { path, to } of rows) {
    let at = patch;
    for (const key of path.slice(0, -1)) {
      const inner = isRecord(at[key]) ? at[key] : {};
      at[key] = inner;
      at = inner;
    }
    at[path.at(-1) ?? ""] = to ?? null;
  }
  return patch;
}

/** Указатель ошибки сервера (JSON Pointer) → место в объекте. */
export function pointerPath(pointer: string): Path {
  return pointer
    .split("/")
    .slice(1)
    .map((s) => s.replaceAll("~1", "/").replaceAll("~0", "~"));
}
