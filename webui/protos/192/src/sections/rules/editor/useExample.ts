import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import type { Rule, RuleContent, RuleFire } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { firesQuery } from "../queries";
import { useUnits, type RuleWords } from "../words";

/** Подставить значения вместо {имён}; незнакомое имя остаётся. */
export const fillVars = (text: string, values: Readonly<Record<string, string | undefined>>) =>
  text.replace(/\{([^{}]+)\}/g, (whole, name: string) => values[name] ?? whole);

/** Пример текста с подстановками: как вышло бы в последнем запуске, а запусков нет — с выдуманными. */
export function useExample(rule: Rule | null, content: RuleContent, words: RuleWords) {
  const { can } = useSystem();
  const fires = useQuery({ ...firesQuery(rule?.id ?? ""), enabled: rule !== null && can("listRuleFires") }).data;
  return useFill(
    fires?.find((f) => f.by !== "test"),
    content.name,
    words,
  );
}

/** Подстановки текстов одного запуска — те же, что ставит сервер: {устройство} — идентификатор, {событие} — код. */
export function useFill(fire: RuleFire | undefined, ruleName: string, words: RuleWords) {
  const t = useT();
  const intl = useIntl();
  const { kinds } = useSystem();
  // Событий несколько — сервер берёт код последнего, а объект первого
  const event = fire?.events.at(-1);
  const source = fire?.sourceDeviceIds[0] ?? "";
  const device = useUnits(source ? [source] : []).get(source);
  const parent = useUnits(device?.parentId ? [device.parentId] : []).get(device?.parentId ?? "");
  const isCamera = (kind: string | undefined) =>
    kind !== undefined && !!kinds.get(kind)?.implements?.includes("vms.camera/1");
  const camera = [device, parent].find((u) => isCamera(u?.kind))?.name;
  const [cameraVar, deviceVar, eventVar, timeVar, ruleVar] = t("rules.vars").split(",");
  const values = fire
    ? [
        camera ?? t("rules.noCamera"),
        source,
        // У события СКУД (unit) слово называет его шаблон
        event?.event === "unit"
          ? words.event({ ...event, ...(device && { kinds: [device.kind] }) })
          : (event?.event ?? ""),
        intl.formatTime(fire.at),
        ruleName,
      ]
    : [...t("rules.vars.sample").split(","), ruleName];
  const named = Object.fromEntries(
    [cameraVar, deviceVar, eventVar, timeVar, ruleVar].map((name, i) => [name ?? "", values[i]]),
  );
  return (text: string) => fillVars(text, named);
}
