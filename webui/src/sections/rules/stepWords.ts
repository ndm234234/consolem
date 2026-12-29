import type { RuleContent } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useWord } from "../../core/i18n/useWord";
import { localInput } from "../../core/zone";
import { asFields } from "../../form/schema";
import { useSystem } from "../../core/kinds/SystemProvider";
import { actionFields, eventName, eventOf, stepCode, systemKey, type EventOption } from "./catalog";
import { useUnitParamNames } from "./editor/useUnitParamNames";
import { sharedTours, namedUnits } from "./archives";
import { isUnitStep, type SystemStep, type UnitStep } from "./model";
import { useReference } from "./queries";
import { isFromMic, isUntil, relayState, STEPS } from "./stepTable";

type Values = Readonly<Record<string, unknown>>;
export type Action = UnitStep | SystemStep;
interface Names {
  events: readonly EventOption[];
  unit: (uid: string) => string;
  role: (id: string | null | undefined) => string;
  rule: (id: string) => string;
  /** Название звука в списке динамика; пусто — названия нет */
  sound: (uid: string, path: string) => string;
  /** Прочитанные свойства объекта */
  properties?: (uid: string) => Values | undefined;
  /** Имя устройства, под которым стоит объект; пусто — его нет или он не прочитан */
  owner?: (uid: string) => string;
}
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
/** Ноль — тоже значение: пресет 0, выход 0 */
const isFilled = (v: unknown) => v !== undefined && v !== null && v !== "";
/** Имя звукового файла: путь в сводке не нужен */
export const soundName = (path: string) => path.split(/[\\/]/).findLast(Boolean) ?? path;
/** Код шага в таблице: команда объекта или действие системы. */
export const stepKey = (s: Action) => (isUnitStep(s) ? s.action : systemKey(s));

/** Действие словами: что делает и с какими значениями, без устройства. */
export function useStepWords({
  events,
  unit,
  role,
  rule,
  sound,
  properties = () => undefined,
  owner = () => "",
}: Names) {
  const t = useT();
  const text = useText();
  const word = useWord();
  const { kinds } = useSystem();
  const reference = useReference();
  const paramNames = useUnitParamNames();

  /** Подпись значения поля: у шагов, которые консоль знает, — своя, иначе из схемы */
  const valueOf = (s: Action, name: string, v: string): string => {
    const own = isUnitStep(s)
      ? actionFields(kinds, s.action, undefined, {}).fields.find(([id]) => id === name)?.[1]
      : asFields(
          reference?.ruleActions.find((a) => systemKey(a) === systemKey(s))?.fields.find((f) => f.id === name)
            ?.schema ?? {},
        );
    const label = own?.["x-enum-labels"]?.[v];
    const mine = STEPS[stepKey(s)]?.fields.some((f) => f.id === name && f.options);
    const said = mine ? word(`rules.value.${name}.${v}`, "") : "";
    if (said) return said;
    return label ? text(label) : word(`rules.value.${name}.${v}`, word(`rules.value.${v}`, v));
  };

  const head = (s: Action): string => {
    const key = stepKey(s);
    if (key === "client.layout") {
      const id = str((s as Values)["layoutId"]);
      return t("rules.short.client.layout", { name: id ? valueOf(s, "layoutId", id) : "—" });
    }
    if (!isUnitStep(s) && key === "rule.runrule")
      return t("rules.short.rule.runrule", { name: s.ruleId ? rule(s.ruleId) : "—" });
    // Команда единицы: называем её саму — «Открыть», а не «Команда» (прототип 177)
    const operation = key === "unit" && isUnitStep(s) ? str(s.params["operation"]) : "";
    if (operation) return word(`unit.op.${operation}`, operation);
    const code = stepCode(kinds, key);
    const label = word(`rules.short.${code}`, word(`rules.step.${code}`, ""));
    if (label && STEPS[key]) return label;
    const own = [...kinds.values()].flatMap((k) => k.actions ?? []).find((a) => a.id === s.action && a.ruleAction);
    return own ? text(own.label) : `${"source" in s ? s.source : "unit"}/${s.action}`;
  };

  /** Что идёт, пока длится запись: «движение» */
  const endsWord = (c: RuleContent | undefined) => {
    const trigger = c?.start === "event" ? c.triggers.find((x) => eventOf(events, x)?.event.ends) : undefined;
    const option = trigger && eventOf(events, trigger);
    return option
      ? word(`rules.ends.${option.event.id}`, eventName(option, text).toLowerCase())
      : t("rules.ends.other");
  };
  const endEvents = (v: unknown) =>
    (Array.isArray(v) ? (v as { event: string; deviceId?: string }[]) : [])
      .map((e) => {
        const own = eventOf(events, e);
        const label = own ? eventName(own, text) : e.event;
        return e.deviceId
          ? t("rules.rest.endOf", { event: label, name: unit(e.deviceId) })
          : t("rules.rest.end", { event: label });
      })
      .join(", ");

  const record = (p: Values, c: RuleContent | undefined): string[] => {
    const n = num(p["afterSec"]);
    const m = num(p["minutes"]);
    const out: string[] = [];
    if (p["duration"] === "event") out.push(t("rules.rest.while", { w: endsWord(c), n }));
    else if (isUntil(p["duration"])) {
      const ev = endEvents(p["endEvents"]);
      if (p["duration"] === "endEvent") out.push(t("rules.rest.until", { ev, n }));
      else out.push(ev ? t("rules.rest.minUntil", { m, ev, n }) : t("rules.rest.minWhile", { m, w: endsWord(c), n }));
    } else if (m) out.push(t("rules.rest.min", { n: m }));
    if (p["archive"]) out.push(t("rules.rest.archive", { name: unit(str(p["archive"])) }));
    return out;
  };
  const replicateFrom = (p: Values): string[] => {
    const when = (v: unknown) => (v ? localInput(Date.parse(str(v))).replace("T", " ") : "…");
    const cams = Array.isArray(p["cameraIds"]) ? p["cameraIds"].map(str) : null;
    return [
      ...(p["sourceId"] ? [t("rules.rest.from", { name: unit(str(p["sourceId"])) })] : []),
      ...(cams
        ? [
            cams.length && cams.length <= 3
              ? t("rules.rest.cams", { names: cams.map(unit).join(", ") })
              : t("rules.rest.camsN", { n: cams.length }),
          ]
        : p["sourceId"]
          ? [t("rules.rest.allCams")]
          : []),
      ...(p["heldOnly"] ? [t("rules.rest.held")] : []),
      ...(p["depthSec"]
        ? [t("rules.rest.depth", { n: Math.round(num(p["depthSec"]) / 60) })]
        : p["from"] || p["to"]
          ? [t("rules.rest.period", { from: when(p["from"]), to: when(p["to"]) })]
          : []),
    ];
  };
  const minutes = (p: Values) => (isFilled(p["minutes"]) ? [t("rules.rest.min", { n: num(p["minutes"]) })] : []);
  const tour = (s: UnitStep, c: RuleContent | undefined): string[] => {
    const id = str(s.params["tour"]);
    const uids = c ? namedUnits(s.target, c) : (s.target?.include ?? []).map((i) => i.uid);
    const named = sharedTours(uids.map((uid) => properties(uid) ?? {})).find((x) => x.id === id)?.name;
    return id ? [t("rules.rest.tour", { name: named ?? id })] : [];
  };
  const quoted = (v: unknown, fill: (s: string) => string) => (v ? [`«${fill(str(v))}»`] : []);
  const said = (v: unknown) => (v ? [str(v)] : []);
  // Получатель push: роль — «роль «…»», пользователь — логин
  const recipient = (v: string) => (v.startsWith("role:") ? t("rules.recip.role", { n: role(v.slice(5)) }) : v);

  const attached = (s: Action, p: Values) =>
    p["attach"] && p["attach"] !== "none"
      ? [t("rules.rest.param", { label: t("rules.param.attach"), value: valueOf(s, "attach", str(p["attach"])) })]
      : [];

  /** Значения действия, которые стоит назвать */
  const rest = (s: Action, c?: RuleContent, fill: (s: string) => string = (x) => x): string[] => {
    const p: Values = isUnitStep(s) ? s.params : s;
    const detector = () => (p["detectorKind"] ? [valueOf(s, "detectorKind", str(p["detectorKind"]))] : []);
    switch (stepKey(s)) {
      case "record":
        return record(p, c);
      case "disable":
        // Нет поля или ноль — без срока; число стёрли — сказать нечего
        return p["minutes"] === "" || num(p["minutes"]) ? minutes(p) : [t("rules.rest.forGood")];
      case "ptz.tour":
        return isUnitStep(s) ? [...said(p["command"] && valueOf(s, "command", str(p["command"]))), ...tour(s, c)] : [];
      case "detect":
        return [...detector(), ...minutes(p)];
      case "scan":
        return [
          ...detector(),
          t("rules.rest.scan", { before: num(p["beforeSec"] ?? 60), after: num(p["afterSec"] ?? 60) }),
        ];
      case "output":
        return [
          ...(isFilled(p["port"]) ? [t("rules.rest.output", { n: num(p["port"]) })] : []),
          // Включить и выключить — без импульса: иначе две разные команды читаются одинаково
          // Пустой импульс — без слов, как в старой: поле подсвечено замечанием
          ...(relayState(p) !== "pulse"
            ? [t(`rules.value.state.${relayState(p)}`)]
            : p["pulseMs"]
              ? [t("rules.rest.pulse", { n: num(p["pulseMs"]) })]
              : []),
        ];
      case "preset":
        return isFilled(p["preset"]) ? [t("rules.rest.preset", { n: num(p["preset"]) })] : [];
      case "alarm":
        return [
          ...(p["priority"] === "high" ? [t("rules.rest.high")] : []),
          ...(p["randomCamera"] === true ? [t("rules.rest.randomCamera")] : []),
          ...(p["recordToArchive"] === true ? [t("rules.rest.alarmArchive")] : []),
        ];
      case "wall":
        return p["monitorId"] ? [valueOf(s, "monitorId", str(p["monitorId"]))] : [];
      case "client.view":
        return [
          ...(p["view"] ? [valueOf(s, "view", str(p["view"]))] : []),
          ...(p["mapId"] ? [`«${unit(str(p["mapId"]))}»`] : []),
        ];
      case "client.program":
        return p["path"] ? [`«${str(p["path"])}»`] : [];
      case "client.layout":
        return p["roleId"] ? [t("rules.rest.role", { name: role(str(p["roleId"])) })] : [];
      case "ntf.email":
        return [...said(p["to"]), ...quoted(p["subject"], fill), ...attached(s, p)];
      case "ntf.push":
        return [
          ...(p["to"] ? [t("rules.rest.pushTo", { who: recipient(str(p["to"])) })] : []),
          ...quoted(p["subject"], fill),
          ...attached(s, p),
        ];
      case "ntf.sms":
        return [...said(p["to"]), ...quoted(p["text"], fill)];
      case "play": {
        if (isFromMic(p)) {
          const mic = str(p["micId"]);
          // Микрофоны разных камер зовутся одинаково
          return mic ? [t("rules.rest.mic", { name: [unit(mic), owner(mic)].filter(Boolean).join(" · ") })] : [];
        }
        const path = str(p["file"]);
        const named = isUnitStep(s) ? s.target?.include.map((i) => sound(i.uid, path)).find(Boolean) : "";
        return path ? [`«${named || soundName(path)}»`] : [];
      }
      case "export": {
        const label = actionFields(kinds, "export", undefined, {}).fields.find(([id]) => id === "fileName")?.[1][
          "x-label"
        ];
        return quoted(p["fileName"], fill).map((value) =>
          label ? t("rules.rest.param", { label: text(label), value }) : value,
        );
      }
      case "ntf.tg":
        return [...said(p["chat"]), ...quoted(p["text"], fill)];
      case "journal.write":
        return [
          ...quoted(p["text"], fill),
          ...(p["level"]
            ? [t("rules.rest.param", { label: t("rules.journal.level"), value: valueOf(s, "level", str(p["level"])) })]
            : []),
        ];
      case "unit": {
        // Параметры команды: «Время открытия, с: 5»
        const op = str(p["operation"]);
        const values = isRecord(p["parameters"]) ? p["parameters"] : {};
        return Object.entries(values).map(([k, x]) =>
          t("rules.unit.sumParam", { name: paramNames.get(`${op}/${k}`) ?? k, value: String(x) }),
        );
      }
      case "net.http":
        return [str(p["method"]) || "GET", ...said(p["url"]).map(fill)];
      case "replicateFrom":
        return replicateFrom(p);
      default:
        return [];
    }
  };
  return { head, rest, valueOf, endEvents };
}
