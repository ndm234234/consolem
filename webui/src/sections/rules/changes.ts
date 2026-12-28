import type { RuleContent, RuleStep } from "../../core/api/gen/contract.schemas";
import type { MessageKey } from "../../core/i18n/languages";
import { allSteps, branchesOf, isControl, isScenario, type BranchKey } from "./model";
import { movedAt } from "./moves";
import { same, textOf } from "./rebase";

export interface Change {
  label: string;
  before: string;
  after: string;
}
/** Чем показать правило: слова даёт интерфейс. */
export interface Show {
  label: (key: MessageKey, n?: number) => string;
  content: (field: keyof RuleContent, c: RuleContent) => string;
  trigger: (x: RuleContent["triggers"][number]) => string;
  condition: (x: RuleContent["conditions"][number]) => string;
  step: (x: RuleStep, content: RuleContent) => string;
  branch: (x: RuleStep, branch: BranchKey) => string;
  moved: (from: number, to: number) => string;
  /** Чем пункт отличается от другого, когда слова одинаковые */
  hint: (x: object, other: object) => string;
}

const FIELDS: readonly [field: keyof RuleContent, label: MessageKey][] = [
  ["name", "rules.f.name"],
  ["start", "rules.c.start"],
  ["validForSec", "rules.c.valid"],
  ["enabled", "rules.f.state"],
  ["ratePerMinute", "rules.c.rate"],
  ["repeat", "rules.f.repeat"],
  ["windowSec", "rules.c.window"],
  ["whenLogic", "rules.f.whenLogic"],
  ["condLogic", "rules.f.condLogic"],
  ["runMode", "rules.c.byEvents"],
  ["operatorMenu", "rules.f.menu"],
  ["allowChain", "rules.f.chain"],
  ["runAt", "rules.c.runAt"],
];
const PASSPORT: typeof FIELDS = [
  ["owner", "rules.f.owner"],
  ["purpose", "rules.f.purpose"],
  ["serverId", "rules.c.domain"],
  ["runAsRoleId", "rules.f.role"],
  ["labels", "rules.f.labels"],
];
// Умолчания полей, которых может не быть
const DEFAULTS: Partial<Record<keyof RuleContent, unknown>> = {
  whenLogic: "all",
  condLogic: "all",
  validForSec: 30,
  labels: [],
};

/** Правило изменили: поле, которого нет, — то же, что его умолчание. */
export const differs = (a: RuleContent, b: RuleContent) => !same({ ...DEFAULTS, ...a }, { ...DEFAULTS, ...b });

/** Чем одно содержимое правила отличается от другого: строки плана и истории. */
export function changesOf(was: RuleContent, now: RuleContent, show: Show): Change[] {
  const value = (c: RuleContent, field: keyof RuleContent) =>
    field === "enabled" ? [c.enabled, c.enabled && c.logOnly] : (c[field] ?? DEFAULTS[field] ?? null);
  const fields = (list: typeof FIELDS) =>
    list
      .filter(([field]) => !same(value(was, field), value(now, field)))
      .map(([field, label]) => ({
        label: show.label(label),
        before: show.content(field, was),
        after: show.content(field, now),
      }));
  const items = <T extends object>(label: MessageKey, a: readonly T[], b: readonly T[], text: (x: T) => string) =>
    listOps(a, b, textOf).flatMap((op) => {
      const n = (op.to ?? op.from ?? 0) + 1;
      return change(show.label(label, n), op, at(a, op.from), at(b, op.to), text, show);
    });
  return [
    ...fields(FIELDS),
    ...items("rules.f.triggerN", was.triggers, now.triggers, show.trigger),
    ...items("rules.f.conditionN", was.conditions.filter(shown), now.conditions.filter(shown), show.condition),
    ...stepChanges(was.steps, now.steps, "", {
      ...show,
      // В ходе сценария всё — пункты: слова «шаг» там нет
      labelOf: (s) => (isScenario(now) ? "rules.work.item" : isControl(s) ? "rules.c.controlN" : "rules.f.stepN"),
      stepOf: (s) => show.step(s, allSteps(now.steps).includes(s) ? now : was),
    }),
    ...fields(PASSPORT),
  ];
}
/** Условие режима консоль больше не показывает: за него — вкладка «Режимы». */
const shown = (c: RuleContent["conditions"][number]) => c.kind !== "mode";

/** Шаги — дерево: ветку сравниваем с веткой. «Шаг 2 › если не пришло › Действие 1». */
function stepChanges(
  was: readonly RuleStep[],
  now: readonly RuleStep[],
  path: string,
  show: Show & { stepOf: (s: RuleStep) => string; labelOf: (s: RuleStep) => MessageKey },
): Change[] {
  return listOps(was, now, (s) => textOf(bare(s)), movedAt).flatMap((op) => {
    const a = at(was, op.from);
    const b = at(now, op.to);
    const one = b ?? a;
    if (!one) return [];
    const label = path + show.label(show.labelOf(one), (op.to ?? op.from ?? 0) + 1);
    const own = change(label, op, a, b, show.stepOf, show);
    if (!a || !b) return own;
    const keys = new Set([b, a].flatMap((s) => branchesOf(s).map(([key]) => key)));
    const holder = branchesOf(b).length ? b : a;
    const inside = [...keys].flatMap((br) =>
      stepChanges(branchOf(a, br), branchOf(b, br), `${label} › ${show.branch(holder, br)} › `, show),
    );
    return [...own, ...inside];
  });
}
const branchOf = (s: RuleStep, b: BranchKey) => branchesOf(s).find(([key]) => key === b)?.[1] ?? [];
/** Шаг без вложенных шагов: остаётся, какие у него ветки */
export const bare = (s: RuleStep) => {
  const empty = Object.fromEntries(branchesOf(s).map(([key]) => [key, []]));
  return "on" in s ? { ...s, on: empty } : { ...s, ...empty };
};
const at = <T>(list: readonly T[], i: number | undefined) => (i === undefined ? undefined : list[i]);

function change<T extends object>(
  label: string,
  op: Op,
  a: T | undefined,
  b: T | undefined,
  text: (x: T) => string,
  show: Show,
): Change[] {
  if (op.kind === "same") return [];
  let before = a ? text(a) : "—";
  let after = b ? text(b) : "—";
  if (op.kind === "move") after = show.moved((op.from ?? 0) + 1, (op.to ?? 0) + 1);
  else if (a && b && before === after) {
    const [x, y] = [show.hint(a, b), show.hint(b, a)];
    if (x) before += ` (${x})`;
    if (y) after += ` (${y})`;
  }
  return [{ label, before, after }];
}

interface Op {
  kind: "same" | "move" | "edit";
  from?: number;
  to?: number;
}
/**
 * Пары двух списков: удалили первый из трёх — одна строка, переставили — «перемещено». time — когда пункт переносили:
 * на месте остаётся как можно больше пунктов, а при равном числе — те, которые не переносили.
 */
export function listOps<T>(
  was: readonly T[],
  now: readonly T[],
  key: (x: T) => string,
  time: (x: T) => number = () => 0,
): Op[] {
  const a = was.map(key);
  const b = now.map(key);
  const times = now.map(time);
  const order = times.filter((x) => x > 0).sort((x, y) => x - y);
  // Место 1, 2, 3… среди перенесённых. Целый пункт весит больше, чем все эти места вместе
  const whole = order.length * (order.length + 1) + 1;
  const weight = times.map((x) => whole - (order.indexOf(x) + 1));
  const kept = (i: number, j: number) => len(i + 1, j + 1) + (weight[j] ?? 0);
  // Вес общей подпоследовательности с мест i и j
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const len = (i: number, j: number) => common[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) {
      const row = common[i];
      if (row) row[j] = Math.max(len(i + 1, j), len(i, j + 1), a[i] === b[j] ? kept(i, j) : 0);
    }
  const ops: Op[] = [];
  let gone: number[] = [];
  let added: number[] = [];
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j] && len(i, j) === kept(i, j))
      ops.push({ kind: "same", from: i++, to: j++ });
    else if (i < a.length && (j >= b.length || len(i + 1, j) >= len(i, j + 1))) gone.push(i++);
    else added.push(j++);
  }
  for (const from of gone) {
    const to = added.find((j) => b[j] === a[from]);
    if (to === undefined) continue;
    ops.push({ kind: "move", from, to });
    gone = gone.filter((i) => i !== from);
    added = added.filter((j) => j !== to);
  }
  for (let k = 0; k < Math.max(gone.length, added.length); k++) {
    const [from, to] = [gone[k], added[k]];
    ops.push({ kind: "edit", ...(from !== undefined && { from }), ...(to !== undefined && { to }) });
  }
  return ops.sort((x, y) => (x.to ?? x.from ?? 0) - (y.to ?? y.from ?? 0));
}
