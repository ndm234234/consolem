import type { RuleStart } from "../../core/api/gen/contract.schemas";
import type { Rules, Target } from "./levels";

export interface TreeRow {
  target: Target;
  depth: number;
  /** Сам не найден: стоит здесь ради того, что под ним */
  context: boolean;
}
export interface TreeGroup {
  id: string;
  /** Сервер, объекты без сервера, плагины, правила, правила одного запуска */
  kind: "server" | "none" | "plug" | "macro" | "start";
  server?: Target["server"];
  start?: RuleStart;
  rows: readonly TreeRow[];
  kids: readonly TreeGroup[];
  /** Найденные в группе и ниже */
  found: readonly Target[];
}
const STARTS: readonly RuleStart[] = ["event", "schedule", "manual", "work"];
const compare = new Intl.Collator(undefined, { numeric: true }).compare;

/** Дерево «сервер → камера → микрофон»: найденное и те, под кем оно стоит. */
export function treeOf(rules: Rules, all: readonly Target[], found: ReadonlySet<string>): TreeGroup[] {
  const byId = new Map(all.map((x) => [x.id, x]));
  const shown = new Set<Target>();
  for (const x of all)
    if (found.has(x.id))
      for (let at: Target | undefined = x; at && !shown.has(at);) {
        shown.add(at);
        at = byId.get(at.parent ?? "");
      }
  const order = new Map([...rules.classes.keys()].map((c, i) => [c, i]));
  const place = (x: Target) => order.get(x.classes[0] ?? "") ?? 0;
  const list = [...shown].sort(
    (a, b) => place(a) - place(b) || compare(a.short ?? "", b.short ?? "") || compare(a.name, b.name),
  );
  const kids = new Map<string, Target[]>();
  const groups = new Map<string, { server: Target["server"]; roots: Target[] }>();
  const plugins: Target[] = [];
  const macros: Target[] = [];
  for (const x of list) {
    const [cls] = x.classes;
    const up = x.parent !== undefined && byId.has(x.parent) ? x.parent : undefined;
    if (cls === "macro") macros.push(x);
    else if (cls === "plug") plugins.push(x);
    else if (up !== undefined) kids.set(up, [...(kids.get(up) ?? []), x]);
    else {
      const key = x.server?.id ?? "";
      const group = groups.get(key) ?? { server: x.server, roots: [] };
      group.roots.push(x);
      groups.set(key, group);
    }
  }
  const row = (target: Target, depth: number): TreeRow[] => [
    { target, depth, context: !found.has(target.id) },
    ...(kids.get(target.id) ?? []).flatMap((k) => row(k, depth + 1)),
  ];
  const leaf = (head: Pick<TreeGroup, "id" | "kind" | "server" | "start">, roots: readonly Target[]): TreeGroup => {
    const rows = roots.flatMap((x) => row(x, 0));
    return { ...head, rows, kids: [], found: rows.flatMap((r) => (r.context ? [] : [r.target])) };
  };
  const servers = [...groups.values()]
    .flatMap(({ server, roots }) => (server ? [leaf({ id: `srv:${server.id}`, kind: "server", server }, roots)] : []))
    .sort((a, b) => compare(a.server?.name ?? "", b.server?.name ?? ""));
  const loose = groups.get("")?.roots ?? [];
  const starts = [...STARTS, undefined].flatMap((start) => {
    const some = macros.filter((x) => (start ? x.start === start : !x.start || !STARTS.includes(x.start)));
    return some.length ? [leaf({ id: `start:${start ?? ""}`, kind: "start", ...(start && { start }) }, some)] : [];
  });
  return [
    ...servers,
    ...(loose.length ? [leaf({ id: "none", kind: "none" }, loose)] : []),
    ...(plugins.length ? [leaf({ id: "plug", kind: "plug" }, plugins)] : []),
    ...(starts.length
      ? [{ id: "macro", kind: "macro" as const, rows: [], kids: starts, found: starts.flatMap((g) => g.found) }]
      : []),
  ];
}
/** Группы вместе с вложенными, сверху вниз. */
export const flat = (groups: readonly TreeGroup[]): TreeGroup[] => groups.flatMap((g) => [g, ...flat(g.kids)]);
/** От отмеченной строки до этой включительно, в порядке экрана. */
export function range(order: readonly string[], from: string | null, to: string): string[] {
  const a = from === null ? -1 : order.indexOf(from);
  const b = order.indexOf(to);
  return a < 0 || b < 0 ? [to] : order.slice(Math.min(a, b), Math.max(a, b) + 1);
}
