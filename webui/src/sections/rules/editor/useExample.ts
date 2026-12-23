import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import type { Rule, RuleContent, RuleFire } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { referenceQuery } from "../../../core/kinds/queries";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { firesQuery } from "../queries";
import { useUnits, type RuleWords } from "../words";
import { fillLabels } from "./vars";

const str = (v: unknown) => (typeof v === "string" ? v : "");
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

/**
 * Подстановки текстов одного запуска — те же, что ставит сервер: {устройство} — идентификатор, {событие} — код. Значения
 * остальных переменных знает только сервер: вместо них — их пояснения, «‹Распознанный номер автомобиля›».
 */
export function useFill(fire: RuleFire | undefined, ruleName: string, words: RuleWords) {
  const t = useT();
  const intl = useIntl();
  const text = useText();
  const { kinds } = useSystem();
  const vars = useQuery(referenceQuery).data?.templateVars ?? [];
  // Событий несколько — сервер берёт код последнего, а объект первого
  const event = fire?.events.at(-1);
  const source = fire?.sourceDeviceIds[0] ?? "";
  const device = useUnits(source ? [source] : []).get(source);
  const parent = useUnits(device?.parentId ? [device.parentId] : []).get(device?.parentId ?? "");
  const isCamera = (kind: string | undefined) =>
    kind !== undefined && !!kinds.get(kind)?.implements?.includes("vms.camera/1");
  const unit = [device, parent].find((u) => isCamera(u?.kind));
  const camera = unit?.name;
  const of = (name: string) => str((unit ?? device)?.properties?.[name]);
  const serverId = of("serverId");
  const server = useUnits(serverId ? [serverId] : []).get(serverId)?.name;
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
  const short = of("short");
  const ofUnit = unit
    ? {
        cameraNode: server,
        cameraLabel: camera,
        cameraName: short ? `${unit.name} ${short}` : camera,
        cameraId: unit === device ? source : (device?.parentId ?? undefined),
        cameraIpAddress: of("ip") || undefined,
      }
    : { eventNode: server };
  return (value: string) => fillLabels(fillVars(value, { ...ofUnit, ...named }), vars, (v) => text(v.label));
}
