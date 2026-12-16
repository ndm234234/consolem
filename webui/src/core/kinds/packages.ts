import type { Unit, UnitKind } from "../api/gen/contract.schemas";
import type { System } from "./system";

/** Команда вида «Установить пакет…»: по ней консоль узнаёт вид пакета, профиля у него нет. */
export const installOf = (kind: UnitKind | undefined) =>
  kind?.actions?.find((a) => a.id === "install" && a.scope?.includes("kind"));

export const packageKinds = ({ kinds }: Pick<System, "kinds">): readonly UnitKind[] =>
  [...kinds.values()].filter((k) => installOf(k) !== undefined);

export const versionOf = ({ properties: { version } }: Pick<Unit, "properties">) =>
  typeof version === "string" ? version : "";

/** Имя для выбора и подписи. У версий одного пакета имя одно, поэтому пакет называют с версией. */
export function fullName({ kinds }: Pick<System, "kinds">, unit: Pick<Unit, "kind" | "name" | "properties">): string {
  const version = installOf(kinds.get(unit.kind)) ? versionOf(unit) : "";
  return version ? `${unit.name} ${version}` : unit.name;
}
