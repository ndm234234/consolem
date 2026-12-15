import type { Unit, UnitKind } from "../api/gen/contract.schemas";
import type { System } from "./system";

/** Команда вида «Установить пакет…»: по ней консоль узнаёт вид пакета, профиля у него нет. */
const installOf = (kind: UnitKind | undefined) =>
  kind?.actions?.find((a) => a.id === "install" && a.scope?.includes("kind"));

const versionOf = ({ properties: { version } }: Pick<Unit, "properties">) =>
  typeof version === "string" ? version : "";

/** Имя для выбора и подписи. У версий одного пакета имя одно, поэтому пакет называют с версией. */
export function fullName({ kinds }: Pick<System, "kinds">, unit: Pick<Unit, "kind" | "name" | "properties">): string {
  const version = installOf(kinds.get(unit.kind)) ? versionOf(unit) : "";
  return version ? `${unit.name} ${version}` : unit.name;
}
