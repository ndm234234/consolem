import { modelOf } from "../../../core/units/modelOf";
import type { OperationItemRequest, Unit } from "../../../core/api/gen/contract.schemas";
import { same } from "../../../core/draft/draft";
import { deniesField, denialOf } from "../../../core/kinds/rights";

/** Что копируют с камеры, по порядку в окне. */
export const GROUPS = ["archive", "record", "video", "overlay", "enabled", "folders", "login"] as const;
export type Group = (typeof GROUPS)[number];
/** Чего камера не получит: группа или встроенные детекторы */
export type Missed = Group | "detectors";

export interface Choice {
  source: Unit;
  /** Основное хранилище источника */
  archive: Unit | undefined;
  groups: ReadonlySet<Group>;
  detectors: Unit[];
}
/** Что изменится у одной камеры; детекторы — отдельно (detectorCopy.ts): их план читает сервер. */
interface Change {
  to: Unit;
  items: OperationItemRequest[];
  groups: Group[];
  missed: Missed[];
}

const DEFAULT_PRERECORD = 5;

// Свойство, по которому судят право на всю группу
const FIELD: Record<Exclude<Group, "folders">, string> = {
  archive: "archiveId",
  record: "recordMode",
  video: "res",
  overlay: "overlayTexts",
  enabled: "enabled",
  login: "login",
};
/** Группа, которую вошедший у этой камеры менять не может. */
export const isDenied = (to: Unit, group: Group) =>
  group === "folders" ? denialOf(to, "folders") !== undefined : deniesField(to, FIELD[group]);

/** Чего из выбранного камера получить не может. */
export function missedBy({ source, archive, groups, detectors }: Choice, to: Unit): Missed[] {
  const { serverId, archiveId } = to.properties;
  const sameModel = modelOf(to) === modelOf(source);
  // Хранилище сервера — только его камерам; сетевое сервера не имеет
  const foreign = !archive || (archive.parentId !== null && !!serverId && archive.parentId !== serverId);
  const mode = source.properties["recordMode"] ?? "none";
  const unfit: Record<Missed, boolean> = {
    archive: groups.has("archive") && foreign,
    record: groups.has("record") && mode !== "none" && !archiveId && !(groups.has("archive") && !foreign),
    video: groups.has("video") && !sameModel,
    detectors: !sameModel && detectors.some((d) => d.properties["builtin"] === true),
    folders: groups.has("folders") && to.domainId !== source.domainId,
    overlay: false,
    enabled: false,
    login: false,
  };
  return ([...GROUPS, "detectors"] as const).filter(
    (m) => unfit[m] || (m !== "detectors" && groups.has(m) && isDenied(to, m)),
  );
}

/** Камера получит хоть что-то из отмеченного; не отмечено ничего — подходит любая. */
export function getsAny(choice: Choice, to: Unit): boolean {
  const { groups, detectors } = choice;
  if (!groups.size && !detectors.length) return true;
  const missed = missedBy(choice, to);
  const taken = detectors.some((d) => !missed.includes("detectors") || d.properties["builtin"] !== true);
  return taken || [...groups].some((g) => !missed.includes(g));
}

/** Шаги операции для одной камеры: только то, что у неё другое. */
export function changeOf(choice: Choice, to: Unit): Change {
  const { source, groups } = choice;
  const missed = missedBy(choice, to);
  const from = source.properties;
  const takes = (g: Group) => groups.has(g) && !missed.includes(g);
  const mode = from["recordMode"] ?? "none";
  const wanted: Partial<Record<Group, Record<string, unknown>>> = {
    archive: {
      archiveId: from["archiveId"],
      // Камера без записи с новым хранилищем начинает писать
      ...(!takes("record") && (to.properties["recordMode"] ?? "none") === "none" && { recordMode: "always" }),
    },
    record: {
      recordMode: mode,
      ...(mode !== "replica" && { preRecordSec: from["preRecordSec"] ?? DEFAULT_PRERECORD }),
      ...(mode === "sched" && { recordScheduleId: from["recordScheduleId"] }),
    },
    video: { res: from["res"], fps: from["fps"] },
    overlay: { overlayTexts: from["overlayTexts"] },
    enabled: { enabled: from["enabled"] !== false },
    login: { login: from["login"] },
  };
  const defaults: Record<string, unknown> = { enabled: true, recordMode: "none", preRecordSec: DEFAULT_PRERECORD };
  const properties: Record<string, unknown> = {};
  const changed: Group[] = [];
  for (const group of GROUPS) {
    if (!takes(group)) continue;
    const other = Object.entries(wanted[group] ?? {}).filter(
      ([name, value]) => value !== undefined && !same(value, to.properties[name] ?? defaults[name]),
    );
    if (other.length) changed.push(group);
    Object.assign(properties, Object.fromEntries(other));
  }
  const mine = to.folders ?? [];
  const folders = takes("folders") ? [...new Set([...mine, ...(source.folders ?? [])])] : mine;
  if (folders.length > mine.length) changed.push("folders");

  const patch = {
    ...(Object.keys(properties).length > 0 && { properties }),
    ...(folders.length > mine.length && { folders }),
  };
  return {
    to,
    missed,
    groups: changed,
    items: Object.keys(patch).length ? [{ uid: to.uid, patch }] : [],
  };
}
