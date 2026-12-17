import type { Unit } from "../api/gen/contract.schemas";
import type { System } from "./system";

type Can = Pick<System, "kinds" | "can">;
export const hasAbility = ({ kinds }: Can, kind: string, ability: string) =>
  kinds.get(kind)?.capabilities?.includes(ability) === true;
export const isOf = ({ kinds }: Can, kind: string, profile: string) =>
  kinds.get(kind)?.implements?.includes(profile) === true;

/** Поле этого объекта правится: сервер может разрешить меньше, чем схема вида (Unit.writable). */
export const isWritable = ({ writable }: Pick<Unit, "writable">, name: string) => writable?.includes(name) ?? true;
/** Имя этого объекта меняется. */
export function canRename(system: Can, { kind, writable }: Pick<Unit, "kind" | "writable">): boolean {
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
/** Объект лежит в папках. */
export const inFolders = (system: Can, kind: string) =>
  system.can("createOperation") && hasAbility(system, kind, "folders");
export const isMovableFolder = (system: Can, kind: string) =>
  system.can("createOperation") && isOf(system, kind, "core.folder/1") && hasAbility(system, kind, "move");
