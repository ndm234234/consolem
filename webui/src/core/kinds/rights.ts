import type { MyRights, Unit, UnitDenial, UnitKind } from "../api/gen/contract.schemas";
import type { KnownApp, KnownSlice, System } from "./system";

// Права вошедшего в самой консоли: что скрыть и что закрыть. Отказывает сервер, консоль только не предлагает лишнего.

const LEVELS = ["NO", "DEV", "ALL"] as const;
/** Функция роли есть. Система прав не называет (Me.rights) — не ограничиваем. */
export const allowed = (rights: MyRights | undefined, feature: string) =>
  !rights || rights.admin || rights.feat.includes(feature);
/** Уровень «Настройки прав пользователей» не ниже названного. */
export const managesRights = (rights: MyRights | undefined, level: "DEV" | "ALL") =>
  !rights || rights.admin || LEVELS.indexOf(rights.ur) >= LEVELS.indexOf(level);

const OBJECTS = ["DEVICES_SETUP", "ARCHIVES_SETUP", "DETECTORS_SETUP"];
const APP_NEEDS: Partial<Record<KnownApp, readonly string[]>> = {
  hw: OBJECTS,
  rules: ["PROGRAMMING_SETUP"],
  exp: ["EXPORT"],
  log: ["SYSTEM_JOURNAL"],
};
const SLICE_NEEDS: Partial<Record<KnownSlice, string>> = { arch: "ARCHIVES_SETUP", det: "DETECTORS_SETUP" };

/** Раздел показываем: нужна любая из его функций. Без права входа в консоль разделов нет. */
export function showsApp(rights: MyRights | undefined, id: string): boolean {
  if (!allowed(rights, "WEB_UI_LOGIN")) return false;
  if (id === "acc") return managesRights(rights, "DEV");
  const needs = APP_NEEDS[id as KnownApp];
  return !needs || needs.some((f) => allowed(rights, f));
}
export const showsSlice = (rights: MyRights | undefined, id: string) =>
  allowed(rights, SLICE_NEEDS[id as KnownSlice] ?? "DEVICES_SETUP");

const SCHEDULE_WRITES = ["create", "put", "delete"].flatMap((x) => [`${x}Schedule`, `${x}DayGroup`]);
const RULE_WRITES = ["createRule", "putRule", "updateRules", "reorderRules"];
const UNIT_WRITES = ["createOperation", "createUnits", "patchUnit", "deleteUnit", "moveUnit", "deleteObjects"];
/** Операции, которые консоль не предлагает: у человека нет функции ни для одного их применения. */
export function closedOperations(rights: MyRights | undefined): ReadonlySet<string> {
  const none = (...features: string[]) => !features.some((f) => allowed(rights, f));
  return new Set([
    ...(none("PROGRAMMING_SETUP") ? RULE_WRITES : []),
    // Расписания общие для системы
    ...(none("SETTINGS_SETUP") ? SCHEDULE_WRITES : []),
    ...(managesRights(rights, "ALL") ? [] : ["patchAccessPolicy"]),
    ...(none("EXPORT") ? ["createExport"] : []),
    ...(none(...OBJECTS, "PROGRAMMING_SETUP", "SETTINGS_SETUP", "DOMAIN_MANAGING_OPS") ? UNIT_WRITES : []),
  ]);
}

// Что человек делает с объектами вида. «enable» и «rename» закрывает сам объект (Unit.denied)
const STRUCTURE = ["create", "delete", "move", "restore"];
/** Описание вида без действий, на которые нет функции: меню, мастера и кнопки их не предложат. */
export function kindFor(rights: MyRights | undefined, kind: UnitKind): UnitKind {
  if (!rights || rights.admin || !kind.capabilities) return kind;
  const is = (profile: string) => kind.implements?.includes(profile) === true;
  const folder = is("core.folder/1");
  const own =
    is("vms.archive/1") || is("vms.volume/1")
      ? "ARCHIVES_SETUP"
      : is("vms.detector/1") || is("vms.subdetector/1")
        ? "DETECTORS_SETUP"
        : is("core.domain/1")
          ? "SETTINGS_SETUP"
          : is("core.task/1") || is("core.step/1") || is("vms.script/1")
            ? "PROGRAMMING_SETUP"
            : "DEVICES_SETUP";
  const structure = is("vms.server/1") || is("core.domain/1") ? "DOMAIN_MANAGING_OPS" : own;
  const closed = new Set([
    // Папки и их состав ведёт администратор
    "folders",
    ...(folder || !allowed(rights, structure) ? STRUCTURE : []),
    ...(folder || !allowed(rights, own) ? ["rename", "bulkSet"] : []),
  ]);
  return { ...kind, capabilities: kind.capabilities.filter((c) => !closed.has(c)) };
}

/** Запрет на весь объект; правку отдельных полей судит deniesField. */
export const denialOf = ({ denied }: Pick<Unit, "denied">, ability: string): UnitDenial | undefined =>
  denied?.find((d) => d.ability === ability && !d.fields);
/** Запрет на часть свойств: у камеры — запись в хранилища. */
export const partDenial = ({ denied }: Pick<Unit, "denied">) => denied?.find((d) => d.ability === "edit" && d.fields);
export const deniesField = ({ denied }: Pick<Unit, "denied">, name: string) =>
  denied?.some((d) => d.ability === "edit" && (d.fields ? d.fields.includes(name) : !d.except?.includes(name))) ===
  true;

/** Запрет на правку по её месту в объекте: ["name"], ["folders"], ["parentId"], ["properties", "fps"]. */
export function pathDenial(unit: Pick<Unit, "denied">, [first = "", name = first]: readonly string[]) {
  if (first === "folders") return denialOf(unit, "folders");
  if (first === "parentId") return denialOf(unit, "move");
  return deniesField(unit, name)
    ? unit.denied?.find((d) => d.ability === "edit" && (d.fields ? d.fields.includes(name) : true))
    : undefined;
}

const CARD_WRITES = [
  "patchUnit",
  "putUnitPtz",
  "deleteUnitPtz",
  "putUnitPreset",
  "deleteUnitPreset",
  "putUnitRecordingTarget",
  ...["create", "patch", "delete"].map((x) => `${x}ArchiveWatch`),
  ...["create", "delete", "continue"].map((x) => `${x}ArchiveScan`),
  "fetchUnitArchive",
];
/**
 * Система для карточки и меню этого объекта: без того, что вошедшему с ним нельзя.
 * parts — вкладка с полями, которые запрет оставил открытыми (except): их судит isWritable.
 */
export function systemFor(system: System, unit: Pick<Unit, "kind" | "denied">, parts = false): System {
  const { denied } = unit;
  if (!denied?.length) return system;
  const no = new Set(denied.filter((d) => !d.fields).map((d) => d.ability));
  const closed = new Set<string>();
  if (no.has("edit")) {
    for (const op of CARD_WRITES) closed.add(op);
    if (parts && denialOf(unit, "edit")?.except) closed.delete("patchUnit");
    // Детектор камеры — свой объект: его добавляют и без права на саму камеру
    if (!system.allows("DETECTORS_SETUP")) for (const op of UNIT_WRITES) if (op !== "patchUnit") closed.add(op);
  }
  const was = system.kinds.get(unit.kind);
  const kinds = new Map(system.kinds);
  if (was)
    kinds.set(unit.kind, {
      ...was,
      ...(was.capabilities && {
        capabilities: was.capabilities.filter((c) => !no.has(c) && !(no.has("edit") && c === "rename")),
      }),
      ...(was.actions && { actions: was.actions.filter((a) => !no.has(`action:${a.id}`)) }),
    });
  return { ...system, kinds, can: (operation) => !closed.has(operation) && system.can(operation) };
}
