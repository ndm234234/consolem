import { modelOf } from "../../../core/units/modelOf";
import type { OperationItemRequest, Unit } from "../../../core/api/gen/contract.schemas";
import { same } from "../../../core/draft/draft";
import { deniesField, denialOf } from "../../../core/kinds/rights";
import { changeRow, EDGE, replicaStream, rowsOf, sourcesOf, toProps } from "../../../form/storage/recording";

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
  /** У камеры или её регистратора есть встроенное хранилище */
  hasEdge: (unit: Unit) => boolean;
  /** Вид объекта объявил это свойство */
  knows: (unit: Unit, name: string) => boolean;
}
/** Что изменится у одной камеры; детекторы — отдельно (detectorCopy.ts): их план читает сервер. */
interface Change {
  to: Unit;
  items: OperationItemRequest[];
  groups: Group[];
  missed: Missed[];
}

const DEFAULT_PRERECORD = 5;
const MAIN_STREAM = "main";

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

// Хранилище сервера — только его камерам; сетевое сервера не имеет
export const isForeign = ({ archive }: Pick<Choice, "archive">, { properties: { serverId } }: Unit) =>
  !archive || (archive.parentId !== null && !!serverId && archive.parentId !== serverId);

/** Репликация камеры с этим основным хранилищем и источником: есть ли откуда забирать и что меняется у строк записи. */
function replicaAt(to: Unit, archiveId: unknown, replicaFrom: unknown, hasEdge: boolean) {
  const rows = rowsOf({ ...to.properties, archiveId, recordMode: "replica", replicaFrom }, to);
  const main = rows.find((r) => r.main);
  if (!main) return null;
  // Источник камеры-образца сервер уже принял: вид хранилища годится
  const context = { hasEdge, mainStream: MAIN_STREAM, isSource: () => true, modes: () => [] };
  const next = toProps(changeRow(rows, main.archiveId, { stream: replicaStream(rows, main, context) }, context), to);
  return {
    found: sourcesOf(rows, main, context).includes(main.replicaFrom ?? EDGE),
    stream: next["stream"] ?? MAIN_STREAM,
    // Дополнительные хранилища, которые забирают записи у основного, идут за его потоком
    extraArchives: next["extraArchives"],
  };
}
/** Репликация источника у этой камеры. Своего хранилища нет — null. */
function replicaOf(choice: Choice, to: Unit) {
  const { source, archive, groups, hasEdge } = choice;
  const archiveId = groups.has("archive") && !isForeign(choice, to) ? archive?.uid : to.properties["archiveId"];
  return replicaAt(to, archiveId, source.properties["replicaFrom"], hasEdge(to));
}

/** Почему камера не получит настройки записи: нет архива, встроенного хранилища, хранилища-источника. */
export function recordGap(choice: Choice, to: Unit): "archive" | "edge" | "source" | undefined {
  const { recordMode = "none", replicaFrom } = choice.source.properties;
  // «Только по правилу» без хранилища не бывает
  if (recordMode === "none" && !choice.source.properties["archiveId"]) return undefined;
  if (!to.properties["archiveId"] && !(choice.groups.has("archive") && !isForeign(choice, to))) return "archive";
  if (recordMode !== "replica" || replicaOf(choice, to)?.found) return undefined;
  return replicaFrom ? "source" : "edge";
}

/** Камера остаётся на своей репликации, а новое основное хранилище для неё не годится: из него она забирает записи. */
export function isOwnSource(choice: Choice, to: Unit): boolean {
  const { recordMode, replicaFrom } = to.properties;
  const { groups, archive } = choice;
  if (!groups.has("archive") || recordMode !== "replica" || !replicaFrom) return false;
  if (groups.has("record") && !isDenied(to, "record") && !recordGap(choice, to)) return false;
  return replicaAt(to, archive?.uid, replicaFrom, true)?.found === false;
}

/** Чего из выбранного камера получить не может. */
export function missedBy(choice: Choice, to: Unit): Missed[] {
  const { source, groups, detectors } = choice;
  const sameModel = modelOf(to) === modelOf(source);
  const unfit: Record<Missed, boolean> = {
    archive: groups.has("archive") && (isForeign(choice, to) || isOwnSource(choice, to)),
    record: groups.has("record") && recordGap(choice, to) !== undefined,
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
  const replica = takes("record") && mode === "replica" ? replicaOf(choice, to) : null;
  // У камеры с другим режимом сервер прежний источник хранит, но не показывает: называем его всегда
  const hidden = (name: string) =>
    (name === "replicaFrom" || name === "replicaOnDemand") &&
    to.properties["recordMode"] !== "replica" &&
    choice.knows(to, name);
  const wanted: Partial<Record<Group, Record<string, unknown>>> = {
    archive: {
      archiveId: from["archiveId"],
      // Камера без хранилища начинает писать; с хранилищем «none» — «Только по правилу», режим остаётся
      ...(!takes("record") &&
        !to.properties["archiveId"] &&
        (to.properties["recordMode"] ?? "none") === "none" && { recordMode: "always" }),
    },
    record: {
      recordMode: mode,
      ...(mode !== "replica" && { preRecordSec: from["preRecordSec"] ?? DEFAULT_PRERECORD }),
      // Источник и поток репликации — вместе с режимом: без них камера забирала бы записи из другого места
      ...(mode === "replica" && {
        replicaFrom: from["replicaFrom"] ?? null,
        replicaOnDemand: !!from["replicaFrom"] && from["replicaOnDemand"] === true,
        stream: replica?.stream,
        extraArchives: replica?.extraArchives,
      }),
      ...(mode === "sched" && { recordScheduleId: from["recordScheduleId"] }),
    },
    video: { res: from["res"], fps: from["fps"] },
    overlay: { overlayTexts: from["overlayTexts"] },
    enabled: { enabled: from["enabled"] !== false },
    login: { login: from["login"] },
  };
  const defaults: Record<string, unknown> = {
    enabled: true,
    recordMode: "none",
    preRecordSec: DEFAULT_PRERECORD,
    replicaFrom: null,
    replicaOnDemand: false,
    stream: MAIN_STREAM,
  };
  const properties: Record<string, unknown> = {};
  const changed: Group[] = [];
  for (const group of GROUPS) {
    if (!takes(group)) continue;
    const other = Object.entries(wanted[group] ?? {}).filter(
      ([name, value]) => value !== undefined && (hidden(name) || !same(value, to.properties[name] ?? defaults[name])),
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
