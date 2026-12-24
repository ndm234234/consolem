import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { RuleTarget } from "../../core/api/gen/contract.schemas";
import { useAreas, type AreaUnit, type Slot } from "./areas";
import { realKinds } from "./kindMarks";
import { isEventRef } from "./editor/eventRef";
import { isEmptyTarget } from "./model";

type Kinds = readonly string[] | null;
/** В событии цель — «любая из…», в действии — все вместе. */
export type TargetUse = "when" | "then";
interface Brief {
  name: string;
  kind: string;
  parentId: string | null;
}
const AREAS = ["domain", "server", "folder", "archive"] as const;
type AreaCode = (typeof AREAS)[number];
const areaCode = (area: string): AreaCode => AREAS.find((a) => a === area) ?? "folder";
// «Сервер — Офис» в подписи области — просто «Офис»: слово «сервер» там уже есть
const shortServer = (name: string) => name.replace(/^(Сервер|Server)\s*[—–-]\s*/i, "");

/** Несколько целей: области, набор или исключения. */
export const isGroup = (x: RuleTarget) =>
  x.exclude.length > 0 || x.include.length + x.gone.length > 1 || x.include.some((i) => i.area !== undefined);

/** «Офис / Входная группа» */
export function folderPath(uid: string, units: ReadonlyMap<string, Pick<Brief, "name" | "parentId">>): string {
  const unit = units.get(uid);
  if (!unit) return uid;
  return unit.parentId && units.has(unit.parentId) ? `${folderPath(unit.parentId, units)} / ${unit.name}` : unit.name;
}

/** Цели словами: «2 камеры: Вход, Склад», «папка «Склад» (6 камер)». */
export function useTargetWords(units: ReadonlyMap<string, Brief>, slots: readonly Slot[]) {
  const t = useT();
  const { kinds: known } = useSystem();
  const { inside, ready } = useAreas(slots);
  const unit = (uid: string) => units.get(uid)?.name ?? uid;

  const noun = (marked: Kinds) => {
    const kinds = marked && realKinds(marked);
    if (!kinds?.length) return "dev";
    if (kinds.every((k) => known.get(k)?.implements?.includes("vms.camera/1"))) return "camera";
    if (kinds.every((k) => k === "relay")) return "relay";
    if (kinds.every((k) => /sensor/.test(k))) return "sensor";
    if (kinds.every((k) => k === "server")) return "server";
    // Тома: события тома (хранилище целиком — их область)
    if (kinds.every((k) => k === "volume")) return "vol";
    // Хранилища: события копирования записей
    return kinds.every((k) => /^archive(\.|$)/.test(k) || k === "storage") ? "archive" : "dev";
  };
  const count = (n: number, kinds: Kinds) => t(`rules.noun.n.${noun(kinds)}`, { n });
  const countOf = (n: number, kinds: Kinds) => t(`rules.noun.of.${noun(kinds)}`, { n });

  /** Имя области; области больше нет — null */
  const areaName = (uid: string, area: string) => {
    const unit = units.get(uid);
    if (!unit) return null;
    return area === "server" ? shortServer(unit.name) : area === "folder" ? folderPath(uid, units) : unit.name;
  };
  const area = (code: string, uid: string) => {
    const name = areaName(uid, code);
    return name === null ? t(`rules.areaGone.${areaCode(code)}`) : t(`rules.area.${areaCode(code)}`, { name });
  };
  const areaOf = (code: string, uid: string) => {
    const name = areaName(uid, code);
    return name === null ? t(`rules.areaGone.${areaCode(code)}`) : t(`rules.areaOf.${areaCode(code)}`, { name });
  };

  /** Все устройства цели: области раскрыты, исключения убраны */
  const devices = (x: RuleTarget, kinds: Kinds): AreaUnit[] => {
    const out = new Map<string, AreaUnit>();
    for (const i of x.include)
      if (i.area !== undefined) for (const u of inside(i.area, i.uid, kinds) ?? []) out.set(u.uid, u);
      else {
        const u = units.get(i.uid);
        if (u) out.set(i.uid, { uid: i.uid, name: u.name, kind: u.kind, link: undefined, under: null });
      }
    for (const uid of x.exclude) out.delete(uid);
    return [...out.values()];
  };
  const isBroken = (x: RuleTarget) => x.gone.length > 0 || x.include.some((i) => units.size > 0 && !units.has(i.uid));

  const names = (list: readonly string[]) =>
    list.length > 2
      ? t("rules.target.more", { names: list.slice(0, 2).join(", "), n: list.length - 2 })
      : list.join(", ");
  const group = (x: RuleTarget, kinds: Kinds, use: TargetUse): string => {
    const areas = x.include.flatMap((i) => (i.area === undefined ? [] : [{ area: i.area, uid: i.uid }]));
    const single = x.include.filter((i) => i.area === undefined);
    const except = x.exclude.length ? t("rules.target.exceptN", { what: countOf(x.exclude.length, kinds) }) : "";
    const gone = x.gone.map((name) => t("rules.target.gone", { name }));
    const [first] = areas;
    if (!first) {
      const n = single.length + gone.length;
      const list = names([...single.map((i) => unit(i.uid)), ...gone]);
      const head = use === "when" ? `${t(`rules.noun.anyOf.${noun(kinds)}`)} ${countOf(n, kinds)}` : count(n, kinds);
      return `${head}: ${list}${except}`;
    }
    const n = devices(x, kinds).length;
    const one = areas.length === 1 && !single.length;
    if (use === "when" && one && !gone.length)
      return `${t(`rules.noun.any.${noun(kinds)}`)} ${areaOf(first.area, first.uid)}${except} (${n})`;
    const what = one ? area(first.area, first.uid) : counts(areas, single.length, kinds);
    return `${[what, ...gone].join(", ")}${except} (${count(n, kinds)})`;
  };
  /** «2 папки и 1 камера» */
  const counts = (areas: readonly { area: string }[], single: number, kinds: Kinds) => {
    const parts = AREAS.flatMap((code) => {
      const n = areas.filter((a) => a.area === code).length;
      return n ? [t(`rules.areaN.${code}`, { n })] : [];
    });
    if (single) parts.push(count(single, kinds));
    const last = parts.at(-1) ?? "";
    return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ${t("rules.sum.and")} ${last}` : last;
  };

  /** Цель одной строкой; не выбрана — пусто */
  const target = (x: RuleTarget | null | undefined, kinds: Kinds, use: TargetUse = "then"): string => {
    if (!x || isEmptyTarget(x)) return "";
    if (x.fromEvent)
      return t(
        isEventRef(x) ? "rules.target.eventCameras" : x.eventRef ? "rules.target.eventOther" : "rules.target.fromEvent",
      );
    const [only] = x.include;
    if (isGroup(x)) {
      const bad = isBroken(x) ? "⚠ " : "";
      if (bad && only?.area !== undefined && x.include.length === 1 && !x.exclude.length)
        return bad + area(only.area, only.uid);
      return bad + group(x, kinds, use);
    }
    return only ? unit(only.uid) : t("rules.target.gone", { name: x.gone[0] ?? "" });
  };
  /** Полный состав — для подсказки */
  const title = (x: RuleTarget, kinds: Kinds, use: TargetUse = "then"): string => {
    if (x.fromEvent || !isGroup(x)) return target(x, kinds, use);
    const lines = x.include.map((i) => {
      if (i.area === undefined) return unit(i.uid);
      const name = area(i.area, i.uid);
      return areaName(i.uid, i.area) === null
        ? `⚠ ${name}`
        : `${name} — ${count(inside(i.area, i.uid, kinds)?.length ?? 0, kinds)}`;
    });
    lines.push(...x.gone.map((name) => t("rules.target.gone", { name })));
    if (x.exclude.length) lines.push(t("rules.target.exceptList", { names: x.exclude.map(unit).join(", ") }));
    if (x.include.some((i) => i.area !== undefined)) lines.push(t(`rules.noun.join.${noun(kinds)}`));
    return lines.join("\n");
  };
  /** Область, чьё имя уже прочитано в другом месте */
  const areaNamed = (code: string, name: string) =>
    t(`rules.area.${areaCode(code)}`, { name: code === "server" ? shortServer(name) : name });
  return {
    ready,
    unit,
    noun,
    count,
    countOf,
    counts,
    area,
    areaNamed,
    areaOf,
    devices,
    inside,
    isBroken,
    target,
    title,
  };
}
export type TargetWords = ReturnType<typeof useTargetWords>;
