import { matches } from "../../ui/pages";
import type { AccessState, Catalog, User } from "./model";
import { holders } from "./people";

/** Папка прав; вложенные стоят за своей. */
interface Folder {
  id: string;
  name: string;
  parent: string | null;
  depth: number;
}
type Section = "roles" | "users" | "ugroups" | "folders" | "check";
/** person — пользователь под своей ролью, more — «Ещё N». */
export type LineKind = Section | "role" | "person" | "user" | "more" | "group" | "cats" | "cat" | "keys" | "folder";
export interface Line {
  /** Пользователь стоит в дереве и под ролями, и в «Пользователях»: ключи у строк разные */
  key: string;
  kind: LineKind;
  /** Куда ведёт строка */
  node: string;
  id: string;
  level: number;
  /** Раскрыта ли ветка; нет — раскрывать нечего */
  open?: boolean;
  /** «Ещё N»: сколько не нарисовано и в какой ветке */
  rest?: number;
  branch?: string;
}
/** Строка, текст которой нашли: и та, что ещё не нарисована. */
export interface Hit {
  key: string;
  node: string;
  /** Ветки, в которых она стоит */
  path: string[];
  /** Ветка с порциями и место в ней */
  branch?: string;
  index: number;
}
interface Input {
  state: AccessState;
  /** Папки выбранного домена */
  folders: readonly Folder[];
  /** null — каталогов в системе нет */
  catalogs: readonly Catalog[] | null;
  groupsOn: boolean;
  keysOn: boolean;
  labels: { cats: string; keys: string };
  q: string;
  /** Открытое место: этот пользователь остаётся на виду */
  at: string;
  /** Раскрыта ли ветка без поиска */
  opened: (key: string) => boolean;
  /** Во время поиска: ветки, которые человек перевернул сам, и порции веток */
  flipped: ReadonlySet<string>;
  portions: Readonly<Record<string, number>>;
}

/** Сколько пользователей видно сразу: в разделе, под ролью и среди найденных. */
export const SHOWN = 12;
export const PORTION = 50;
export const found = (u: User, q: string) => matches(q, u.login, u.name);

/** Строки дерева сверху вниз и всё, что нашёл поиск. Поиск раскрывает ветки сам. */
export function treeLines(input: Input): { lines: Line[]; hits: Hit[] } {
  const { state, folders, catalogs, groupsOn, keysOn, labels, q, at, opened, flipped, portions } = input;
  const lines: Line[] = [];
  const hits: Hit[] = [];
  const isOpen = (key: string, has: boolean) => (q ? flipped.has(key) !== has : opened(key));
  const hit = (key: string, node: string, path: string[], branch?: string, index = 0) => {
    if (q) hits.push({ key, node, path, index, ...(branch !== undefined && { branch }) });
  };
  const section = (key: Section, has: boolean) => {
    const open = isOpen(key, has);
    lines.push({ key, kind: key, node: key, id: key, level: 0, open });
    return open;
  };
  /** Пользователи ветки: первые, дальше — «Ещё N». all — искать не нашло никого из них: показать всех */
  const people = (branch: string, kind: "person" | "user", list: readonly User[], all: boolean, drawn: boolean) => {
    const start = q && kind === "user" ? PORTION : SHOWN;
    const limit = q ? (portions[branch] ?? start) : start;
    const keyOf = (u: User) => (kind === "user" ? `user:${u.id}` : `${branch}/user:${u.id}`);
    const shown = list.filter((u, i) => i < limit || (!q && kind === "user" && at === `user:${u.id}`));
    if (!all)
      list.forEach((u, i) => hit(keyOf(u), `user:${u.id}`, kind === "user" ? [branch] : ["roles", branch], branch, i));
    if (!drawn) return;
    const level = kind === "user" ? 1 : 2;
    for (const u of shown) lines.push({ key: keyOf(u), kind, node: `user:${u.id}`, id: u.id, level });
    if (list.length > shown.length)
      lines.push({
        key: `${branch}/more`,
        kind: "more",
        node: branch,
        id: branch,
        level,
        rest: list.length - shown.length,
        branch,
      });
  };

  const roles = state.roles.flatMap((r) => {
    const all = holders(state, r.id);
    const named = matches(q, r.name);
    const hitsOf = q ? all.filter((u) => found(u, q)) : [];
    return named || hitsOf.length ? [{ r, all, named, hitsOf }] : [];
  });
  const rolesOpen = section("roles", roles.length > 0);
  for (const { r, all, named, hitsOf } of roles) {
    const key = `role:${r.id}`;
    const open = isOpen(key, hitsOf.length > 0);
    if (named) hit(key, key, ["roles"]);
    if (rolesOpen) lines.push({ key, kind: "role", node: key, id: r.id, level: 1, ...(all.length > 0 && { open }) });
    people(key, "person", hitsOf.length ? hitsOf : all, !hitsOf.length, rolesOpen && open);
  }

  const users = state.users.filter((u) => found(u, q));
  const usersOpen = section("users", users.length > 0);
  people("users", "user", users, false, usersOpen);

  const keys = keysOn && matches(q, labels.keys);
  if (groupsOn) {
    const groups = state.groups.filter((g) => matches(q, g.name));
    const inside = (catalogs ?? []).filter((c) => matches(q, c.name, c.host));
    const named = catalogs !== null && matches(q, labels.cats);
    const withCats = named || inside.length > 0;
    const open = section("ugroups", groups.length > 0 || withCats || keys);
    for (const g of groups) {
      const key = `ug:${g.id}`;
      hit(key, key, ["ugroups"]);
      if (open) lines.push({ key, kind: "group", node: key, id: g.id, level: 1 });
    }
    if (withCats) {
      const catsOpen = isOpen("cats", inside.length > 0);
      if (named) hit("cats", "cats", ["ugroups"]);
      if (open)
        lines.push({
          key: "cats",
          kind: "cats",
          node: "cats",
          id: "cats",
          level: 1,
          ...(inside.length > 0 && { open: catsOpen }),
        });
      for (const c of inside) {
        const key = `cat:${c.id}`;
        hit(key, key, ["ugroups", "cats"]);
        if (open && catsOpen) lines.push({ key, kind: "cat", node: key, id: c.id, level: 2 });
      }
    }
    if (keys) {
      hit("keys", "keys", ["ugroups"]);
      if (open) lines.push({ key: "keys", kind: "keys", node: "keys", id: "keys", level: 1 });
    }
  } else if (keys) {
    hit("keys", "keys", []);
    lines.push({ key: "keys", kind: "keys", node: "keys", id: "keys", level: 0 });
  }

  folderLines();
  lines.push({ key: "check", kind: "check", node: "check", id: "check", level: 0 });
  return { lines, hits };

  function folderLines() {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const parents = (f: Folder) => {
      const list: string[] = [];
      for (let p = f.parent; p !== null && byId.has(p); p = byId.get(p)?.parent ?? null) list.push(p);
      return list;
    };
    const named = folders.filter((f) => matches(q, f.name));
    /** Внутри папки что-то нашли */
    const holding = new Set(q ? named.flatMap(parents) : []);
    const open = section("folders", named.length > 0);
    /** Раскрытые папки, которые видны */
    const unfolded = new Set<string>();
    for (const f of folders) {
      const self = matches(q, f.name);
      if (self) hit(`grp:${f.id}`, `grp:${f.id}`, ["folders", ...parents(f)]);
      const top = f.parent === null || !byId.has(f.parent);
      if (!open || (!top && !unfolded.has(f.parent ?? ""))) continue;
      // Папку раскрыли сами, а внутри не нашли ничего: видно всё, что в ней
      if (!self && !holding.has(f.id) && (top || holding.has(f.parent ?? ""))) continue;
      const nested = folders.some((x) => x.parent === f.id);
      const shown = nested && isOpen(f.id, holding.has(f.id));
      if (shown) unfolded.add(f.id);
      lines.push({
        key: `grp:${f.id}`,
        kind: "folder",
        node: `grp:${f.id}`,
        id: f.id,
        level: f.depth + 1,
        ...(nested && { open: shown }),
      });
    }
  }
}
