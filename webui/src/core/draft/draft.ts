import type { Unit, UnitPatch } from "../api/gen/contract.schemas";

/** Место правки в объекте: ["name"], ["properties", "port"], ["properties", "ptz", "idleSec"]. */
export type Path = readonly string[];
/** Место папки: папка над ней, null — корень домена. Отправляют отдельным шагом (apply.ts, moveOf) */
export const PARENT: Path = ["parentId"];
/** Блок карточки, в котором сделали правку. */
export interface BlockRef {
  /** uid объекта карточки */
  owner: string;
  tab: string;
  id: string;
}
export interface Edit {
  path: Path;
  /** undefined — значение снято */
  value: unknown;
  /** Где правили: блок отменяет свои правки сам; нет — не в блоке (дерево, таблица, ассистент) */
  block?: BlockRef;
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
/** Правка, которую сервер принял, но ещё не применил («принято, применится») */
export interface Accepted extends Pick<PlanRow, "path" | "from" | "to"> {
  /** Версия объекта, с которой правка ушла */
  version: string;
  /** Вид объекта: по нему видно, секрет ли поле */
  kind: string;
  /** Итог не прочитался: применит ли её сервер, точно не известно */
  unread?: true;
}

// Порядок ключей не важен: сервер может отдать объект с другим
function canonical(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    isRecord(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}
// null и отсутствие — одно и то же, и внутри объекта тоже: сервер хранит «не задано» отсутствием
export const same = (a: unknown, b: unknown) => canonical(stored(a) ?? null) === canonical(stored(b) ?? null);
/** Что в строках списка пишет сам сервер: состояние записи, глубина. Строка с readOnly — его целиком. */
const SERVER_KEYS: Readonly<Record<string, readonly string[]>> = {
  extraArchives: ["state", "reason", "replicaLagSec", "depthDays"],
};
function ownPart(path: Path, v: unknown): unknown {
  const keys = path.length === 2 && path[0] === "properties" ? SERVER_KEYS[path[1] ?? ""] : undefined;
  if (!keys || !Array.isArray(v)) return v;
  return v
    .filter((row) => !isRecord(row) || row["readOnly"] !== true)
    .map((row: unknown) =>
      isRecord(row) ? Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key))) : row,
    );
}
/** То же значение этого места: что сервер пишет сам, правкой не считается — ни своей, ни чужой. */
export const sameAt = (path: Path, a: unknown, b: unknown) => same(ownPart(path, a), ownPart(path, b));
/** Два пакета правок (Merge Patch): здесь null — «снять», отсутствие — «не трогать», это разное. */
export const samePatch = (a: unknown, b: unknown) => canonical(a) === canonical(b);
export const samePath = (a: Path, b: Path) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Значение, каким его хранит сервер: ключ, который правка сняла (null), в объекте не остаётся. Массив — как есть. */
export const stored = (v: unknown): unknown =>
  isRecord(v)
    ? Object.fromEntries(Object.entries(v).flatMap(([key, x]) => (x === null ? [] : [[key, stored(x)] as const])))
    : v;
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

/** База правки. Поле ещё не правили, а на сервере оно уже другое — правят то, что видят на экране. */
function baseOf(draft: Draft | undefined, unit: Unit, path: Path): Unit {
  if (!draft) return unit;
  const now = valueAt(unit, path);
  const near = draft.edits.some((e) => e.path.every((key, i) => i >= path.length || key === path[i]));
  return near || sameAt(path, valueAt(draft.base, path), now) ? draft.base : withValue(draft.base, path, now);
}

/** Правка поля. Вернули прежнее значение — правки нет; правок не осталось — черновика нет.
 * sending — прежнюю правку поля применяют или сервер её принял и применит: тогда и возврат — правка, против того, что применится. */
export function edit(
  draft: Draft | undefined,
  unit: Unit,
  path: Path,
  value: unknown,
  block: BlockRef | null = null,
  sending = false,
): Draft | null {
  const base = baseOf(draft, unit, path);
  const rest = draft?.edits.filter((e) => !samePath(e.path, path)) ?? [];
  const back = sameAt(path, valueAt(base, path), value) && !sending;
  const edits = back ? rest : [...rest, { path, value, ...(block && { block }) }];
  return edits.length ? { ...draft, base, edits } : null;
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

/** Принятая правка этого поля, которую изменили ещё раз: новая — против значения, которое применится. */
const overtaken = (accepted: readonly Accepted[], { path, value }: Edit) =>
  accepted.find((a) => samePath(a.path, path) && !sameAt(path, a.to, value));

/** Правки черновика строками плана. */
export const draftRows = (draft: Draft, accepted: readonly Accepted[] = []): PlanRow[] =>
  ordered(draft).map((e) => {
    const was = overtaken(accepted, e);
    return { path: e.path, from: was ? was.to : valueAt(draft.base, e.path), to: e.value };
  });

/** План против свежего объекта. Другой уже записал то же — строки нет. */
export function plan(draft: Draft, server: Unit, accepted: readonly Accepted[] = []): PlanRow[] {
  return ordered(draft).flatMap((e) => {
    const { path, value } = e;
    const was = overtaken(accepted, e);
    const from = was ? was.to : valueAt(draft.base, path);
    const read = valueAt(server, path);
    // Принятая правка ещё не применилась: сервер отдаёт прежнее значение, и чужим оно не считается
    const now = was && sameAt(path, read, was.from) ? was.to : read;
    if (sameAt(path, now, value)) return [];
    return [{ path, from, to: value, ...(!sameAt(path, now, from) && { theirs: { value: now } }) }];
  });
}

/**
 * Новое значение как Merge Patch: сервер сливает объекты, и ключ, которого в новом нет, без null остался бы.
 */
function merged(from: unknown, to: unknown): unknown {
  if (!isRecord(from) || !isRecord(to)) return to ?? null;
  const gone = Object.keys(from).filter((key) => !(key in to));
  return Object.fromEntries([
    ...Object.entries(to).map(([key, v]) => [key, key in from ? merged(from[key], v) : v]),
    ...gone.map((key) => [key, null]),
  ]);
}

/** Тело правки (JSON Merge Patch): снятое значение — null. */
export function toPatch(rows: readonly (Pick<PlanRow, "path" | "to"> & Partial<PlanRow>)[]): UnitPatch {
  const patch: Record<string, unknown> = {};
  for (const { path, to, from, theirs } of rows) {
    let at = patch;
    for (const key of path.slice(0, -1)) {
      const inner = isRecord(at[key]) ? at[key] : {};
      at[key] = inner;
      at = inner;
    }
    at[path.at(-1) ?? ""] = merged(theirs ? theirs.value : from, to);
  }
  return patch;
}

/** Правки из тела запроса: patch — JSON Merge Patch, вложенный объект меняет только названные ключи. */
export function editsOf(patch: UnitPatch): Edit[] {
  const walk = (v: unknown, path: Path): Edit[] =>
    isRecord(v) && (path.length === 0 || Object.keys(v).length > 0)
      ? Object.entries(v).flatMap(([key, x]) => walk(x, [...path, key]))
      : [{ path, value: v ?? undefined }];
  return walk(patch, []);
}

/** Указатель ошибки сервера (JSON Pointer) → место в объекте. */
export function pointerPath(pointer: string): Path {
  return pointer
    .split("/")
    .slice(1)
    .map((s) => s.replaceAll("~1", "/").replaceAll("~0", "~"));
}
