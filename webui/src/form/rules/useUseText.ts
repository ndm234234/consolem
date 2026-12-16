import { useQuery } from "@tanstack/react-query";
import type { Rule, RuleCondition, Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useWord } from "../../core/i18n/useWord";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsByIds } from "../../core/units/lists";
import { useOtherEvent } from "../detectors/useOtherEvent";
import { useNames } from "../RefField";
import { asFields } from "../schema";
import { useValueText } from "../useValueText";
import { containsOf, phraseOf } from "./contains";
import type { Use } from "./uses";

const isSet = (v: unknown) => v !== undefined && v !== null && v !== "" && v !== false;
const uidsOf = (v: unknown) => (typeof v === "string" ? [v] : []);

/** Участие камеры в правиле словами: «событие «Детектор: движение»». */
export function useUseText(unit: Unit, rules: readonly Rule[]) {
  const t = useT();
  const text = useText();
  const word = useWord();
  const valueText = useValueText();
  const { kinds, limits } = useSystem();
  const kind = kinds.get(unit.kind);
  const otherEvent = useOtherEvent();
  // Событие other одного детектора называют его видом
  const others = othersIn(rules);
  const detectors = useQuery({
    queryKey: ["names", "detectors", others],
    enabled: others.length > 0,
    staleTime: 60_000,
    queryFn: () => unitsByIds(others, limits.idsMax),
  }).data;
  const names = useNames(uidsIn(rules));
  const name = (uid: string) => names.get(uid) ?? uid;

  const eventLabel = (id: string) =>
    word(`cam.rules.ev.${id}`, text(kind?.events?.find((e) => e.id === id)?.label) || id);
  const event = (id: string, match: Readonly<Record<string, unknown>>) => {
    const fields = asFields(kind?.events?.find((e) => e.id === id)?.params).properties ?? {};
    const more = Object.entries(match).flatMap(([key, v]) => {
      if (!isSet(v)) return [];
      const words = containsOf(v);
      if (words !== null) return [t("rules.mf.contains", { field: "", words: phraseOf(words) }).trim()];
      if (fields[key]?.["x-ref"] && typeof v === "string") return [name(v)];
      return [id === "io.input" && v === "active" ? t("cam.rules.active") : valueText(fields[key] ?? {}, v)];
    });
    const own = id === "other" ? otherEvent.of(detectors?.find((d) => d.uid === match["detector"])) : undefined;
    return [own ?? eventLabel(id), more.join(" ")].filter(Boolean).join(" · ");
  };
  const action = (id: string, p: Readonly<Record<string, unknown>>, rule: Rule) => {
    const a = kind?.actions?.find((x) => x.id === id);
    const label = word(`cam.rules.do.${id}`, text(a?.label) || id);
    const shown = (key: string) => valueText(asFields(a?.params).properties?.[key] ?? {}, p[key]);
    const num = (key: string) => (typeof p[key] === "number" ? p[key] : 0);
    const { channel } = unit.properties;
    const port = typeof p["port"] === "number" ? p["port"] : typeof channel === "number" ? channel : null;
    const minutes = num("minutes") > 0 && t("cam.rules.min", { n: num("minutes") });
    const detector = isSet(p["detectorKind"]) && word(`rules.value.detectorKind.${String(p["detectorKind"])}`, "");
    const rest: Readonly<Record<string, readonly (string | false)[]>> = {
      record: [
        recordEnd(p, rule) ?? minutes,
        isSet(p["archive"]) && t("cam.rules.toArchive", { name: name(String(p["archive"])) }),
      ],
      disable: [minutes],
      detect: [detector, minutes],
      scan: [detector, t("cam.rules.around", { before: num("beforeSec"), after: num("afterSec") })],
      preset: [isSet(p["preset"]) && t("cam.rules.preset", { n: num("preset") })],
      alarm: [p["priority"] === "high" && t("cam.rules.high")],
      wall: [isSet(p["monitorId"]) && shown("monitorId")],
      // Включить и выключить — словом, импульс — длительностью, как в разделе правил
      output: [
        // Номер выхода — из записи реле (channel), port только повторяет его
        port !== null && t("rules.rest.output", { n: port }),
        p["state"] === false
          ? t("rules.value.state.off")
          : p["pulseMs"] === undefined
            ? t("rules.value.state.on")
            : num("pulseMs") > 0 && t("rules.rest.pulse", { n: num("pulseMs") }),
      ],
    };
    return [label, ...(rest[id] ?? [])].filter(Boolean).join(" · ");
  };
  /** Когда кончится запись по событию; null — по минутам. */
  const recordEnd = (p: Readonly<Record<string, unknown>>, rule: Rule): string | null => {
    const { duration } = p;
    if (duration !== "event" && duration !== "endEvent" && duration !== "minOrEvent") return null;
    const list = Array.isArray(p["endEvents"]) ? (p["endEvents"] as { event: string; uid?: string }[]) : [];
    const ends = list
      .map((e) =>
        e.uid
          ? t("cam.rules.endOf", { event: eventLabel(e.event), object: name(e.uid) })
          : t("cam.rules.endAny", { event: eventLabel(e.event) }),
      )
      .join(", ");
    const start = rule.triggers.find((x) => kind?.events?.find((e) => e.id === x.event)?.ends)?.event;
    const while_ = start ? word(`cam.rules.lasts.${start}`, eventLabel(start).toLowerCase()) : t("cam.rules.lasts");
    const until =
      ends && duration !== "event" ? t("cam.rules.until", { ends }) : t("cam.rules.while", { what: while_ });
    const base = duration === "minOrEvent" ? t("cam.rules.minOr", { n: Number(p["minutes"]) || 0, until }) : until;
    const after = Number(p["afterSec"]) || 0;
    return after ? t("cam.rules.after", { base, n: after }) : base;
  };
  const condition = ({ kind: code, value, target }: RuleCondition) => {
    const include = target?.include ?? [];
    const [first] = include;
    const many = include.length > 1 || first?.area !== undefined;
    const list = include.map((i) => name(i.uid));
    const shown =
      list.length > 2
        ? t("cam.rules.more", { names: list.slice(0, 2).join(", "), n: list.length - 2 })
        : list.join(", ");
    const who = !many
      ? t("cam.rules.one", { name: first ? name(first.uid) : unit.name })
      : include.length === 1 && first?.area
        ? word(`cam.rules.all.${first.area}`, name(first.uid), { name: name(first.uid) })
        : t("cam.rules.some", { n: include.length, names: shown });
    const state = code === "armed" && value === false ? "disarmed" : code;
    return `${who} ${word(`cam.rules.is.${state}${many ? ".many" : ""}`, code)}`;
  };
  return (use: Use, rule: Rule) => {
    const { what, code } = use;
    const said =
      what === "condition"
        ? condition(use.condition)
        : what === "action" || what === "fromEvent"
          ? action(code, use.values, rule)
          : event(code, use.values);
    return t(`cam.rules.${what}`, { name: said });
  };
}

/** Детекторы событий other. */
const othersIn = (rules: readonly Rule[]): string[] =>
  [
    ...new Set(
      rules.flatMap((r) => r.triggers.flatMap((x) => (x.event === "other" ? uidsOf(x.match["detector"]) : []))),
    ),
  ].sort();

/** Чьи имена нужны словам: цели условий, детекторы событий, хранилища. */
function uidsIn(rules: readonly Rule[]): string[] {
  const uids = rules.flatMap((r) => [
    ...r.conditions.flatMap((c) => c.target?.include.map((i) => i.uid) ?? []),
    ...r.triggers.flatMap((x) => uidsOf(x.match["detector"])),
    ...r.steps.flatMap((s) => ("params" in s ? uidsOf((s.params as Record<string, unknown>)["archive"]) : [])),
  ]);
  return [...new Set(uids)].sort();
}
