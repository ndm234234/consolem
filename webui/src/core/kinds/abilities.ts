import type { Unit } from "../api/gen/contract.schemas";
import { denialOf, deniesField } from "./rights";
import type { System } from "./system";

type Can = Pick<System, "kinds" | "can">;
export const hasAbility = ({ kinds }: Can, kind: string, ability: string) =>
  kinds.get(kind)?.capabilities?.includes(ability) === true;
export const isOf = ({ kinds }: Can, kind: string, profile: string) =>
  kinds.get(kind)?.implements?.includes(profile) === true;

/** Поле этого объекта правится: сервер может разрешить меньше, чем схема вида (Unit.writable, Unit.denied). */
export const isWritable = (unit: Pick<Unit, "writable" | "denied">, name: string) =>
  !deniesField(unit, name) && (unit.writable?.includes(name) ?? true);
/** Свойство этого объекта можно править: запись есть и сервер его не закрыл. */
export const canEditField = (system: Pick<System, "can">, unit: Pick<Unit, "writable" | "denied">, name: string) =>
  system.can("patchUnit") && isWritable(unit, name);
/** Имя этого объекта меняется. */
export function canRename(system: Can, unit: Pick<Unit, "kind" | "writable" | "denied">): boolean {
  const { kind, writable } = unit;
  if (denialOf(unit, "edit") || deniesField(unit, "name")) return false;
  if (!system.can("patchUnit") && !system.can("createOperation")) return false;
  return writable ? writable.includes("name") : hasAbility(system, kind, "rename");
}
// Сервер исключают из домена, домен удаляют по одному: у них свои окна
export const canDelete = (system: Can, kind: string) =>
  (system.can("deleteObjects") || system.can("deleteUnit")) &&
  hasAbility(system, kind, "delete") &&
  !isOf(system, kind, "vms.server/1") &&
  !isOf(system, kind, "core.domain/1");
/** Вид создают только сам по себе, а этот объект стоит под родителем: его завёл драйвер, и сервер его не удаляет. */
export const isDriverOwned = ({ kinds }: Can, { kind, parentId }: Pick<Unit, "kind" | "parentId">) =>
  parentId !== null && isStandalone({ kinds }, kind);
/** Вид создают только без родителя. */
export const isStandalone = ({ kinds }: Pick<System, "kinds">, kind: string) => {
  const parents = kinds.get(kind)?.createParents ?? [];
  return parents.length > 0 && parents.every((p) => p === null);
};
export const canExclude = (system: Can, kind: string) =>
  system.can("createOperation") && isOf(system, kind, "vms.server/1") && hasAbility(system, kind, "move");
export const canDeleteDomain = (system: Can, kind: string) =>
  system.can("deleteUnit") && isOf(system, kind, "core.domain/1") && hasAbility(system, kind, "delete");
/** Объекты вида лежат в папках. */
export const inFolders = (system: Can, kind: string) =>
  system.can("createOperation") && hasAbility(system, kind, "folders");
/** Объект лежит в папках. Источник событий под IP-сервером и контроллер под объектом СКУД в папки не входят: сервер
 * отказывает (api/BACKEND.md, «Единицы СКУД»). */
export const isFoldered = (system: Can, { kind, parentId }: Pick<Unit, "kind" | "parentId">) =>
  inFolders(system, kind) &&
  !isDriverOwned(system, { kind, parentId }) &&
  (parentId === null || !isOf(system, kind, "vms.acs/1"));
export const isMovableFolder = (system: Can, kind: string) =>
  system.can("createOperation") && isOf(system, kind, "core.folder/1") && hasAbility(system, kind, "move");
