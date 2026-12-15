import type { RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useFieldText } from "../../../form/useFieldText";
import { minutes } from "../../../form/work/launch";
import { plain } from "../model";
import { same } from "../rebase";
import { useTasks } from "./tasks";
import { useSourceText } from "./useSourceText";

const isRun = (x: object): x is RuleRunWork => "control" in x && x.control === "runWork";
/** Чем задание отличается от прежнего — словами для плана. Не задание — null. */
export function useTaskHint() {
  const t = useT();
  const { label } = useFieldText();
  const source = useSourceText();
  // Только из кэша: карточка правила задания уже прочитала
  const tasks = useTasks(false);
  const valueText = (x: RuleRunWork, name: string) => {
    const from = x.paramsFrom?.[name];
    if (from !== undefined) return source(from);
    const v = x.params?.[name];
    if (v === undefined) return t("rules.work.noValue");
    if (typeof v === "boolean") return t(v ? "rules.change.yes" : "rules.change.no");
    return (Array.isArray(v) ? v.join(", ") : plain(v)) || JSON.stringify(v);
  };
  const namesOf = (x: RuleRunWork) => Object.keys({ ...x.params, ...x.paramsFrom });
  return (x: object, other: object): string | null => {
    if (!isRun(x) || !isRun(other)) return null;
    const fields = tasks?.get(x.kind)?.fields ?? [];
    return [
      ...[...new Set([...namesOf(x), ...namesOf(other)])]
        .filter(
          (name) => !same([x.params?.[name], x.paramsFrom?.[name]], [other.params?.[name], other.paramsFrom?.[name]]),
        )
        .map((name) => {
          const schema = fields.find(([id]) => id === name)?.[1];
          return `${schema ? label(name, schema) : name}: ${valueText(x, name)}`;
        }),
      ...(x.timeoutSec === other.timeoutSec
        ? []
        : [x.timeoutSec ? t("rules.work.waitMin", { n: minutes(x.timeoutSec) }) : t("rules.work.waitSame")]),
    ].join(", ");
  };
}
