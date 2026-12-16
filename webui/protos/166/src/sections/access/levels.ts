import type { ReferenceAccess, RuleStart, Text, UnitKind } from "../../core/api/gen/contract.schemas";
import { activeRoles } from "./people";
import type { AccessRole, AccessState, User } from "./model";

interface AccessClass {
  id: string;
  /** Подпись вида; у классов из словаря интерфейса подпись своя */
  label?: Text | undefined;
  /** Уровни от меньшего к большему */
  levels: readonly string[];
  levelLabels: Readonly<Record<string, Text>>;
}
/** Правила расчёта доступа: справочник системы и описания видов. */
export interface Rules {
  classes: ReadonlyMap<string, AccessClass>;
  /** Строки «По умолчанию» */
  defaults: readonly string[];
  /** Столбцы прав на папки */
  folderClasses: readonly string[];
  visibleFrom: Readonly<Record<string, string>>;
  joins: readonly { kind: string; levels: readonly string[]; level: string }[];
}
const GENERIC = ["view", "edit", "admin"];

interface KindClass {
  class: string;
  label?: Text | undefined;
  levels: readonly string[];
  levelLabels?: Readonly<Record<string, Text>> | undefined;
}
// У этих видов VMS прав на объект в базе нет
const NO_RIGHTS = new Set(["ipsrv", "channel", "export", "email", "sms"]);
const OWN_PROFILE = "vms.subdetector/1";
/** Классы доступа вида, главный — первый. Незнакомый вид без класса — класс своим кодом. */
export function kindClasses(kind: UnitKind | undefined): KindClass[] {
  if (!kind) return [];
  const label = kind.labelPlural ?? kind.label;
  if (kind.access) return [{ ...kind.access, label: kind.access.label ?? label }, ...(kind.access.also ?? [])];
  const plain =
    !NO_RIGHTS.has(kind.kind) &&
    (kind.implements ?? []).every((p) => p === OWN_PROFILE) &&
    (kind.shape as string | undefined) !== "document";
  return plain && kind.parents.length ? [{ class: kind.kind, label, levels: GENERIC }] : [];
}

export function rulesOf(access: ReferenceAccess, kinds: ReadonlyMap<string, UnitKind>): Rules {
  const classes = new Map<string, AccessClass>(
    Object.entries(access.levels).map(([id, levels]) => [id, { id, levels, levelLabels: {} }]),
  );
  const add = (list: string[], id: string) => {
    if (!list.includes(id) && classes.has(id)) list.push(id);
  };
  const defaults = access.defaults.filter((d) => classes.has(d.key)).map((d) => d.key);
  const folderClasses = access.folderFields.filter((f) => classes.has(f));
  for (const kind of kinds.values())
    for (const { class: id, label, levels, levelLabels } of kindClasses(kind)) {
      const had = classes.get(id);
      // Вид с урезанным набором уровней ничего не убирает: уровни класса — объединение
      classes.set(id, {
        id,
        label: had?.label ?? label,
        levels: [...(had?.levels ?? []), ...levels.filter((x) => !had?.levels.includes(x))],
        levelLabels: { ...levelLabels, ...had?.levelLabels },
      });
      add(defaults, id);
      if (kind.capabilities?.includes("folders")) add(folderClasses, id);
    }
  return { classes, defaults, folderClasses, visibleFrom: access.visibleFrom, joins: access.joins ?? [] };
}

export const levelsOf = (rules: Rules, cls: string) => rules.classes.get(cls)?.levels ?? [];
export const rank = (rules: Rules, cls: string, level: string | undefined) =>
  level ? levelsOf(rules, cls).indexOf(level) : -1;
const lowest = (rules: Rules, cls: string) => levelsOf(rules, cls)[0] ?? "";
const highest = (rules: Rules, cls: string) => levelsOf(rules, cls).at(-1) ?? "";
export const isVisible = (rules: Rules, cls: string, level: string) =>
  rank(rules, cls, level) >= rank(rules, cls, rules.visibleFrom[cls]);

/** Что дают уровни вместе: наибольший; особые пары дают уровень выше обоих. */
export function join(rules: Rules, cls: string, levels: readonly string[]): string {
  const pairs = rules.joins.filter((j) => j.kind === cls && j.levels.every((x) => levels.includes(x)));
  return [...levels, ...pairs.map((j) => j.level)].reduce(
    (best, x) => (rank(rules, cls, x) > rank(rules, cls, best) ? x : best),
    "",
  );
}

export interface Folder {
  id: string;
  name: string;
  /** null — корневая папка: сам домен */
  parent: string | null;
  domain: string;
  depth: number;
}
export type Folders = ReadonlyMap<string, Folder>;
/** Папка и папки над ней, ближайшая первой. */
export function chain(folders: Folders, id: string): string[] {
  const list: string[] = [];
  for (let at = folders.get(id); at && !list.includes(at.id); at = folders.get(at.parent ?? "")) list.push(at.id);
  return list;
}

/** Объект, на который дают права. */
export interface Target {
  id: string;
  name: string;
  /** Короткий номер; нет — пусто */
  short?: string;
  kind: string;
  /** Классы доступа, главный первым */
  classes: readonly string[];
  /** Папки, где он лежит; вне папок — домен; в папки не кладут — пусто */
  folders: readonly string[];
  domain: string | null;
  /** Сервер объекта; нет — объект без сервера */
  server?: { id: string; name: string; offline: boolean } | undefined;
  /** Объект прав, под которым он стоит: у микрофона — камера */
  parent?: string | undefined;
  /** Чем запускают правило автоматизации */
  start?: RuleStart | undefined;
}

export type Source =
  | { from: "admin" }
  | { from: "object" }
  | { from: "folder"; folders: readonly string[]; via: string }
  | { from: "default" };
export type Level = { level: string } & Source;

/** Значение по умолчанию у роли. */
export const byDefault = (rules: Rules, role: AccessRole, cls: string) => role.kindAccess[cls] ?? lowest(rules, cls);

/** Что действует в папке, если своего значения нет (own — считать и своё). */
export function folderLevel(
  rules: Rules,
  folders: Folders,
  role: AccessRole,
  id: string,
  cls: string,
  own = true,
): Level {
  if (role.global.unr) return { level: highest(rules, cls), from: "admin" };
  const at = chain(folders, id)
    .slice(own ? 0 : 1)
    .find((f) => role.folderAccess[f]?.[cls]);
  const level = at && role.folderAccess[at]?.[cls];
  return level
    ? { level, from: "folder", folders: [at], via: id }
    : { level: byDefault(rules, role, cls), from: "default" };
}

/**
 * Уровень роли на объект: исключение → ближайшая папка с заданным значением (из нескольких папок — вместе) → умолчание.
 * plain — без исключения.
 */
export function roleLevel(
  rules: Rules,
  folders: Folders,
  role: AccessRole,
  target: Target,
  cls: string,
  plain = false,
): Level {
  if (role.global.unr) return { level: highest(rules, cls), from: "admin" };
  const own = role.objectAccess[target.id]?.[cls];
  if (own && !plain) return { level: own, from: "object" };
  const found = target.folders.flatMap((id) => {
    const l = folderLevel(rules, folders, role, id, cls);
    return l.from === "folder" ? [l] : [];
  });
  if (!found.length) return { level: byDefault(rules, role, cls), from: "default" };
  const level = join(
    rules,
    cls,
    found.map((x) => x.level),
  );
  const whole = found.find((x) => x.level === level);
  const first = found[0];
  return whole ?? { level, from: "folder", folders: found.flatMap((x) => x.folders), via: first?.via ?? "" };
}

export interface Effective {
  level: string;
  /** Что решило: администратор, наибольшее, сложение двух уровней, ролей нет */
  by: "admin" | "max" | "join" | "none";
  parts: readonly ({ role: AccessRole } & Level)[];
}
export interface World {
  rules: Rules;
  folders: Folders;
  today: string;
}
/** Итог человека на объект: наибольшее по действующим ролям. plainRole — роль, чьё исключение не считать. */
export function effective(
  { rules, folders, today }: World,
  state: AccessState,
  user: User,
  target: Target,
  cls: string,
  plainRole?: string,
): Effective {
  return combine(
    rules,
    cls,
    activeRoles(state, user, today).map((role) => ({
      role,
      ...roleLevel(rules, folders, role, target, cls, role.id === plainRole),
    })),
  );
}
export function combine(rules: Rules, cls: string, parts: Effective["parts"]): Effective {
  const admin = parts.find((p) => p.from === "admin");
  if (admin) return { level: admin.level, by: "admin", parts };
  if (!parts.length) return { level: lowest(rules, cls), by: "none", parts };
  const level = join(
    rules,
    cls,
    parts.map((p) => p.level),
  );
  return { level, by: parts.some((p) => p.level === level) ? "max" : "join", parts };
}
/** Роль повлияла на итог. */
export const matters = (rules: Rules, cls: string, { by, level }: Effective, part: Effective["parts"][number]) =>
  by === "admin" ? part.from === "admin" : by === "join" || rank(rules, cls, part.level) >= rank(rules, cls, level);

/** Папки внутри этой, у которых своё, другое значение. */
export function nestedOwn(folders: Folders, role: AccessRole, folder: string, cls: string): Folder[] {
  const value = role.folderAccess[folder]?.[cls] ?? "";
  return [...folders.values()].filter((f) => {
    const own = role.folderAccess[f.id]?.[cls];
    return f.id !== folder && own && own !== value && chain(folders, f.id).includes(folder);
  });
}
