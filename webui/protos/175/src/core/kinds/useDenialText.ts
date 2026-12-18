import { useIntl } from "react-intl";
import type { UnitDenial } from "../api/gen/contract.schemas";
import { useT } from "../i18n/I18n";
import type { MessageKey } from "../i18n/languages";

/** Почему вошедшему нельзя: какой функции роли или какого уровня не хватает. */
export function useDenialText() {
  const t = useT();
  const { messages, formatMessage } = useIntl();
  const label = (key: string, code: string) => {
    const id = `access.${key}.${code}`;
    return id in messages ? formatMessage({ id }) : code;
  };
  return ({ feature, right }: UnitDenial, what: "object" | "record" = "object"): string => {
    const say = (feature: MessageKey, level: MessageKey, admin: MessageKey) =>
      featureText(feature) ?? levelText(level) ?? t(admin);
    const featureText = (key: MessageKey) => (feature ? t(key, { feature: label("feature", feature) }) : undefined);
    // У класса доступа может быть свой текст: у СКУД не «к камере»
    const levelText = (key: MessageKey) => {
      if (!right) return undefined;
      const own = `${key}.${right.class}`;
      const level = label(`level.${right.class}`, right.level);
      return own in messages ? formatMessage({ id: own }, { level }) : t(key, { level });
    };
    return what === "record"
      ? say("rights.record.feature", "rights.record.level", "rights.why.admin")
      : say("rights.why.feature", "rights.why.level", "rights.why.admin");
  };
}
