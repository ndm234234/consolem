import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useFieldText } from "../../../form/useFieldText";
import { plain } from "../model";
import { same } from "../rebase";
import { minutes } from "../../../form/work/launch";
import { isJump, isLoop, isTask, OUTCOMES } from "./flow";
import { useTasks } from "./tasks";

/** Чем задание или повтор отличается от прежнего — словами для плана. Не они — null. */
export function useWorkHint() {
  const t = useT();
  const { label } = useFieldText();
  // Только из кэша: карточка сценария задания уже прочитала
  const tasks = useTasks(false);
  const then = (list: RuleStep[] | undefined, absent: "go" | "fail") => {
    const [first] = list ?? [];
    if (!first) return t(`rules.work.${list ? "go" : absent}`);
    return list?.length === 1 && isJump(first) ? t(`rules.ctl.${first.control}`) : t("rules.work.steps");
  };
  const valueText = (v: unknown) => {
    if (v === undefined) return t("rules.work.noValue");
    if (typeof v === "boolean") return t(v ? "rules.change.yes" : "rules.change.no");
    return (Array.isArray(v) ? v.join(", ") : plain(v)) || JSON.stringify(v);
  };
  /** alone — шаг обычного правила: оно задание не ждёт */
  return (x: RuleStep, other: RuleStep, alone = false): string | null => {
    if (isLoop(x) && isLoop(other)) {
      const now = then(x.onExhausted, "fail");
      return now === then(other.onExhausted, "fail") ? "" : `${t("rules.work.exhausted")}: ${now}`;
    }
    if (!isTask(x) || !isTask(other)) return null;
    const fields = tasks?.get(x.kind)?.fields ?? [];
    const names = new Set([...Object.keys(x.params ?? {}), ...Object.keys(other.params ?? {})]);
    return [
      ...[...names]
        .filter((name) => !same(x.params?.[name], other.params?.[name]))
        .map((name) => {
          const schema = fields.find(([id]) => id === name)?.[1];
          const v = x.params?.[name];
          return `${schema ? label(name, schema) : name}: ${valueText(v)}`;
        }),
      ...(x.timeoutSec === other.timeoutSec
        ? []
        : [
            x.timeoutSec
              ? t(alone ? "rules.work.limitMin" : "rules.work.waitMin", { n: minutes(x.timeoutSec) })
              : t(alone ? "rules.work.limitSame" : "rules.work.waitSame"),
          ]),
      ...OUTCOMES.flatMap((o) => {
        const absent = o === "ok" ? "go" : "fail";
        const now = then(x.on?.[o], absent);
        return now === then(other.on?.[o], absent) ? [] : [`${t(`rules.outcome.${o}`)}: ${now}`];
      }),
    ].join(", ");
  };
}
