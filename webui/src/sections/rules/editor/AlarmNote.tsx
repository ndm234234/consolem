import type { RuleContent, RuleTarget } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { systemKey } from "../catalog";
import { isEmptyTarget } from "../model";
import { useReference } from "../queries";
import type { RuleWords } from "../words";

const NOTIFY = ["ntf.email", "ntf.push", "ntf.sms", "ntf.tg"] as const;
interface Props {
  content: RuleContent;
  words: RuleWords;
  /** Над чем тревога */
  target: RuleTarget | null;
}
/**
 * Тревога в правиле с событием сервера: их будет по одной на камеру.
 * Ни одно событие не от камеры (реле, источник, хранилище), а камеру не выбрали: тревогу поднимает камера, как в Axxon One.
 */
export function AlarmNote({ content, words, target }: Props) {
  const t = useT();
  const declared = useReference()?.ruleActions.map(systemKey) ?? [];
  const nouns = content.triggers.map((x) => words.noun(words.eventKinds(x)));
  const list = NOTIFY.filter((key) => declared.includes(key)).map((key) => `«${t(`rules.step.${key}`)}»`);
  if (nouns.includes("server"))
    return (
      <div className="sub rl-cond-sub">
        {[t("rules.alarmEach"), list.length > 0 && t("rules.alarmOne", { list: list.join(", ") })]
          .filter(Boolean)
          .join(" ")}
      </div>
    );
  const noCamera =
    content.triggers.length > 0 &&
    content.triggers.every((x) => {
      const kinds = words.eventKinds(x);
      return kinds.length > 0 && words.noun(kinds) !== "camera" && !kinds.some((k) => words.noun([k]) === "camera");
    });
  if (!noCamera || !(isEmptyTarget(target) || target?.fromEvent)) return null;
  return (
    <div className="sub rl-cond-sub">
      {[t("rules.alarmCamera"), list.length > 0 && t("rules.alarmNoCamera", { list: list.join(", ") })]
        .filter(Boolean)
        .join(" ")}
    </div>
  );
}
