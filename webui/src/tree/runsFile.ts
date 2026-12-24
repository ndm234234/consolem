import type { Rule, RuleTarget, Unit } from "../core/api/gen/contract.schemas";

/** Путь в Windows не различает регистр и косую черту */
const samePath = (a: string, b: string) => {
  const windows = [a, b].every((x) => /^[a-z]:|^\\\\/i.test(x));
  const plain = (x: string) => (windows ? x.replaceAll("/", "\\").toLowerCase() : x);
  return plain(a) === plain(b);
};
/** Сервер — цель: он назван сам или весь его домен. В другие области (папка, хранилище) сервер не входит. */
const hits = (target: RuleTarget | null | undefined, { parentId, domainId }: Pick<Unit, "parentId" | "domainId">) =>
  !!target &&
  !target.exclude.includes(parentId ?? "") &&
  target.include.some((x) => (x.area === undefined ? x.uid === parentId : x.area === "domain" && x.uid === domainId));

/** Правило запускает этот файл на сервере скрипта действием «Запустить программу на сервере». */
export function runsFile(
  rule: Pick<Rule, "triggers" | "steps">,
  script: Pick<Unit, "parentId" | "domainId">,
  path: string,
) {
  // Шаги бывают вложены: в условие, в ожидание, в шаг «по очереди»
  const inside = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(inside);
    if (typeof x !== "object" || x === null) return false;
    const step = x as { action?: unknown; params?: { path?: unknown }; target?: RuleTarget | null };
    const file = step.action === "program" ? step.params?.path : undefined;
    if (typeof file === "string" && samePath(file, path))
      return step.target?.fromEvent ? rule.triggers.some((e) => hits(e.target, script)) : hits(step.target, script);
    return Object.values(step).some(inside);
  };
  return inside(rule.steps);
}
