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
    const levelText = (key: MessageKey) =>
      right ? t(key, { level: label(`level.${right.class}`, right.level) }) : undefined;
    return what === "record"
      ? say("rights.record.feature", "rights.record.level", "rights.why.admin")
      : say("rights.why.feature", "rights.why.level", "rights.why.admin");
  };
}
