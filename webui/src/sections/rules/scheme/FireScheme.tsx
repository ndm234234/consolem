import type { RuleFire, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useWord } from "../../../core/i18n/useWord";
import { branchesOf, isControl } from "../model";
import { useStamps } from "../stamps";
import { goneName, isModeCheck, traceUnits, type TraceText } from "../useTraceText";
import { shownSteps } from "../useFires";
import { useUnits, type RuleWords } from "../words";
import { fireTree } from "./fromFire";
import { Scheme } from "./Scheme";
import type { Item, Node } from "./types";

/** Шаг правила по пути записи. */
function stepAt(steps: readonly RuleStep[], path: string): RuleStep | undefined {
  const [first = "", key, ...rest] = path.split(".");
  const step = steps[Number(first)];
  if (key === undefined || !step) return step;
  const inner = branchesOf(step).find(([k]) => k === key)?.[1];
  return inner && stepAt(inner, rest.join("."));
}

interface Props {
  fire: RuleFire;
  text: TraceText;
  words: RuleWords;
  fill: (text: string) => string;
  /** Шаги правила, какими они есть сейчас: подпись ветки, о которой запись молчит */
  steps: readonly RuleStep[];
}
/** Разбор запуска схемой. */
export function FireScheme({ fire, text, words, fill, steps }: Props) {
  const t = useT();
  const word = useWord();
  const { clock } = useStamps();
  const units = useUnits(traceUnits([fire]));
  const nameOf = (uid: string) => units.get(uid)?.name ?? uid;

  const events = fire.events.map((e): Node => ({
    icon: "zap",
    text: [words.event(e), e.deviceId && nameOf(e.deviceId)].filter(Boolean).join(" · "),
    lines: [{ text: clock(e.at) }],
  }));
  const start: Item =
    events.length > 1
      ? { icon: "zap", head: t("rules.trace.event"), set: events }
      : (events[0] ?? {
          icon: fire.by === "sched" ? "calendar-days" : "circle-play",
          text: text.started(fire),
          lines: [{ text: clock(fire.at) }],
        });

  const checks = fire.checks
    .filter((c) => !(c.ok && isModeCheck(c)))
    .map((c): Node => {
      const why = text.message(c.reason);
      const look = c.ok ? ("ok" as const) : ("fail" as const);
      return {
        icon: "funnel",
        state: { look, label: t(c.ok ? "rules.trace.passed" : "rules.trace.notPassed") },
        look,
        text: text.check(c),
        ...(why && { lines: [{ text: why, bad: !c.ok }] }),
      };
    });
  const stopped = fire.checks.some((c) => !c.ok) && !fire.steps.length;
  const exits = stopped
    ? [{ label: t("rules.flow.ifNot"), text: t("rules.flow.runSkipped"), look: "fail" as const }]
    : undefined;
  const [only] = checks;
  const checked: Item[] = !only
    ? []
    : [
        checks.length === 1
          ? { ...only, exits }
          : { icon: "funnel", head: t("rules.trace.checks"), set: checks, exits },
      ];

  const tree = fireTree(shownSteps(fire.steps), {
    label: (s) => text.bare(s, fill),
    // Работа задания зовётся так же, как само задание: второй раз имя не нужно
    device: (s) => (s.label?.code === "ctl.runWork" ? "" : s.deviceId ? nameOf(s.deviceId) : goneName(s)),
    // Пропущенное задание не выполнялось: исход в записи — только предположение
    why: (s) =>
      [text.message(s.reason), s.state === "skip" && s.label?.code === "ctl.runWork" ? "" : text.message(s.note)]
        .filter(Boolean)
        .join(". "),
    state: (s) => t(`rules.trace.st.${s}`),
    letter: (b) => t(`rules.branch.letter.${b}`),
    branch: (path, control, key) => {
      const now = stepAt(steps, path);
      const kind = control ?? (now && isControl(now) ? now.control : "check");
      return word(`rules.branch.${kind}.${key}`, word(`rules.branch.check.${key}`, key));
    },
    round: (n) => t("rules.flow.round", { n }),
    words: { chain: t("rules.flow.chain"), skipped: t("rules.flow.skipped"), nothing: t("rules.doNothing") },
  });
  return (
    <div className="rch rch-run">
      <Scheme items={[start, ...checked, ...tree]} />
    </div>
  );
}
