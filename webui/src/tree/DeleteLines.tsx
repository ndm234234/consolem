import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { isOf } from "../core/kinds/abilities";
import { hasProfile } from "../core/kinds/system";
import { useSystem } from "../core/kinds/SystemProvider";
import { rulesQuery, useNamedRules } from "../core/rules";
import { findUnits, unitsQuery } from "../core/units/lists";
import { isDetRule } from "../form/detectors/detRule";
import { useNames } from "../form/RefField";
import { folderNames } from "./folderMoves";
import { runsFile } from "./runsFile";

/** Регистратор: его камеры при удалении остаются, без родителя */
const RECORDER = "ipsrv";
/** Глубже и шире не читаем: на большой системе это тысячи запросов */
const DEPTH = 4;
const WIDTH = 100;
/** Виды оповещателей: через них уходят письма и SMS правил. Код действия — тот же */
const NOTIFIERS = ["email", "sms"];

/** В правиле есть письмо или SMS без своего оповещателя: идёт через первый объект этого вида. */
function sendsWithout(rule: unknown, kinds: readonly string[]): boolean {
  if (Array.isArray(rule)) return rule.some((x) => sendsWithout(x, kinds));
  if (typeof rule !== "object" || rule === null) return false;
  const step = rule as Record<string, unknown>;
  if (step["source"] === "ntf" && kinds.includes(String(step["action"])) && !step["notifier"]) return true;
  return Object.values(step).some((x) => sendsWithout(x, kinds));
}

/** Что уходит вместе с объектами: их потомки, кроме камер регистратора. Камер регистратора — сколько остаётся. */
async function goneWith(units: readonly Unit[], isCamera: (kind: string) => boolean, signal: AbortSignal) {
  const gone: Unit[] = [];
  let orphans = 0;
  let level = units;
  for (let depth = 0; depth < DEPTH && level.length; depth++) {
    const next: Unit[] = [];
    for (const parent of level.slice(0, WIDTH)) {
      const kids = await findUnits({ parentId: parent.uid }, 1000, signal);
      const stay = parent.kind === RECORDER ? kids.filter((k) => isCamera(k.kind)) : [];
      orphans += stay.length;
      next.push(...kids.filter((k) => !stay.includes(k)));
    }
    gone.push(...next);
    level = next;
  }
  return { gone, orphans };
}

/** Детекторы, которые уходят вместе с объектами: выбранные, на удаляемых камерах и глубже. */
function useGoneDetectors(units: readonly Unit[]) {
  const system = useSystem();
  const { data: all = [] } = useQuery({
    ...unitsQuery({ implements: "vms.detector/1" }),
    enabled: hasProfile(system.kinds, "vms.detector/1"),
  });
  const uids = new Set(units.map((u) => u.uid));
  const { data: withKids } = useQuery({
    queryKey: ["units", "delete", "kids", [...uids].sort()],
    staleTime: 0,
    gcTime: 0,
    queryFn: ({ signal }) => goneWith(units, (kind) => isOf(system, kind, "vms.camera/1"), signal),
  });
  const kids = new Set(withKids?.gone.map((u) => u.uid) ?? []);
  const own = units.filter((u) => isOf(system, u.kind, "vms.detector/1")).map((u) => u.uid);
  const inside = all.filter((d) => uids.has(d.parentId ?? "") || kids.has(d.uid)).map((d) => d.uid);
  return { all, withKids, own, inside };
}

/** Правила детекторов, которые консоль удалит вместе с ними (прототип 153): у выбранного детектора (own) и у детекторов
 * удаляемых камер, серверов (cascade). Правила по виду детектора и правила камеры не меняются. */
export function useGoneDetRules(units: readonly Unit[]) {
  const system = useSystem();
  const { data: rules = [] } = useQuery({ ...rulesQuery, enabled: system.can("listRules") });
  const { own, inside } = useGoneDetectors(units);
  const of = (uids: readonly string[]) =>
    rules.filter((r) => isDetRule(r) && uids.includes(String(r.triggers[0]?.match.detector)));
  const mine = of(own);
  return { own: mine, cascade: of(inside).filter((r) => !mine.includes(r)) };
}

interface Props {
  units: readonly Unit[];
  /** Папки внутри выбранных: сервер удалит их тоже */
  inner: readonly Unit[];
  /** Правок черновика, которые пропадут */
  lost: number;
  /** Отмечены, но не удаляются: серверы и домены */
  skipped: number;
  /** Отмечены, но не удаляются: остальные, по именам */
  kept: readonly string[];
}
/** Что пропадёт вместе с удалёнными. */
export function DeleteLines({ units, inner, lost, skipped, kept }: Props) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const { all, withKids } = useGoneDetectors(units);
  const detRules = useGoneDetRules(units);
  const dropped = new Set([...detRules.own, ...detRules.cascade].map((r) => r.id));
  const { data: read, error: unread } = useNamedRules();
  const rules = read ?? [];
  // Письмо и SMS без notifier уходят через первый оповещатель: правило ломается, только когда уходят все этого вида
  // (контракт, RuleAction.notifier)
  const sending = NOTIFIERS.filter((kind) => units.some((u) => u.kind === kind));
  const { data: notifiers = [] } = useQuery({
    ...unitsQuery({ kind: sending.join(",") }),
    enabled: sending.length > 0,
  });
  const lastKinds = sending.filter((kind) => {
    const own = notifiers.filter((n) => n.kind === kind);
    return own.length > 0 && own.every((n) => units.some((u) => u.uid === n.uid));
  });
  const of = (profile: string) => units.filter((u) => isOf(system, u.kind, profile));
  const cameras = of("vms.camera/1");
  const uids = new Set(units.map((u) => u.uid));
  // Правило ломает и ссылка на то, что уходит вместе с объектом: реле замка, канал регистратора
  const kids = withKids?.gone.map((u) => u.uid) ?? [];
  const inside = all.filter((d) => uids.has(d.parentId ?? "")).map((d) => d.uid);
  const [first] = units;
  const one = units.length === 1 ? first : undefined;
  // Правило ломает только явная ссылка: область, куда объект входит сам, остаётся
  const broken = rules
    // Правила детекторов консоль удалит вместе с ними: они не «перестанут работать»
    .filter((r) => !dropped.has(r.id))
    .filter((r) => {
      const said = JSON.stringify(r);
      if (lastKinds.length && sendsWithout(r, lastKinds)) return true;
      return [...uids, ...inside, ...kids].some((uid) => said.includes(uid));
    })
    .map((r) => `«${r.name}»`);
  // Скрипт из файла: файл остаётся, и правило «Запустить программу на сервере» запускает его дальше
  const script = one && isOf(system, one.kind, "vms.script/1") ? one : undefined;
  const file = script?.properties["path"];
  const running = typeof file === "string" && file ? rules.filter((r) => runsFile(r, script, file)) : undefined;
  const home = useNames(script?.parentId ? [script.parentId] : []).get(script?.parentId ?? "");
  const folders = new Set(units.flatMap((u) => u.folders ?? [])).size;
  const count = {
    detectors: cameras.length ? inside.length : 0,
    ownDetectors: one ? 0 : of("vms.detector/1").length,
    archives: of("vms.archive/1").length,
    volumes: one ? 0 : of("vms.volume/1").length,
  };
  const picked = one ? [] : of("core.folder/1");
  const rec = cameras.filter(({ properties: p }) => p["archiveId"]).length;
  const lines = [
    one
      ? t(one.kind === RECORDER && withKids?.orphans ? "delete.oneOrphans" : "delete.one", {
          kind: text(system.kinds.get(one.kind)?.label) || one.kind,
          name: one.name,
        })
      : t("delete.count", { n: units.length + inner.length }),
    cameras.length > 0 && t("delete.cameras", { n: cameras.length, rec }),
    count.detectors > 0 && t("delete.detectors", { n: count.detectors }),
    count.ownDetectors > 0 && t("delete.ownDetectors", { n: count.ownDetectors }),
    ...detRules.own.map((r) => t("delete.detRule", { name: r.name })),
    detRules.cascade.length > 0 &&
      t("delete.detRules", {
        n: detRules.cascade.length,
        names: detRules.cascade
          .slice(0, 3)
          .map((r) => `«${r.name}»`)
          .join(", "),
        more: Math.max(0, detRules.cascade.length - 3),
      }),
    script?.properties["enabled"] === true && home !== undefined && t("script.delete.stop", { server: home }),
    typeof file === "string" && file !== "" && t("script.delete.file", { path: file }),
    // Молчание не отличить от «консоль не проверяла»
    running?.length === 0 && read !== undefined && t("script.delete.noRules"),
    running !== undefined && read === undefined && unread !== null && t("script.delete.unread"),
    running !== undefined &&
      running.length > 0 &&
      t("script.delete.rules", {
        n: running.length,
        names: running
          .slice(0, 3)
          .map((r) => `«${r.name}»`)
          .join(", "),
        more: Math.max(0, running.length - 3),
      }),
    broken.length > 0 &&
      t("delete.rules", {
        n: broken.length,
        names: broken.slice(0, 3).join(", "),
        more: Math.max(0, broken.length - 3),
      }),
    folders > 0 && t("delete.placed", { n: folders }),
    lost > 0 && t("delete.drafts", { n: lost }),
    picked.length > 0 && t("delete.folders", folderNames(picked)),
    inner.length > 0 && t("delete.folders.inner", folderNames(inner)),
    // Отмеченные вместе с папкой устройства консоль удаляет: останутся только неотмеченные
    picked.length > 0 &&
      (picked.length === units.length
        ? t("delete.folders.stay")
        : t("delete.folders.stayRest", { n: picked.length + inner.length })),
    count.archives > 0 && t("delete.archives", { n: count.archives }),
    count.volumes > 0 && t("delete.volumes", { n: count.volumes }),
  ].filter((x) => x !== false);
  return (
    <ul className="bk-del">
      {lines.map((x) => (
        <li key={x}>{x}</li>
      ))}
      {skipped > 0 && (
        <li>
          <span className="sub">{t("delete.skipped", { n: skipped })}</span>
        </li>
      )}
      {kept.length > 0 && (
        <li>
          <span className="sub">
            {t("delete.kept", {
              n: kept.length,
              names: kept
                .slice(0, 3)
                .map((name) => `«${name}»`)
                .join(", "),
              more: Math.max(0, kept.length - 3),
            })}
          </span>
        </li>
      )}
    </ul>
  );
}
