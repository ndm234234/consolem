import { isOf } from "./abilities";
import type { System } from "./system";

/** Слова плана о плагине: для чего карточка, если вид заранее не известен (ProfileCard.for). */
export const PLUGIN = "origin.plugin";

/** Плагин сервера: вид дал модуль, и объект стоит прямо под сервером. У СКУД и хранилищ свои места в карточке сервера. */
export function isPlugin(system: Pick<System, "kinds" | "can">, kind: string): boolean {
  const { origin, parents = [], createParents = [] } = system.kinds.get(kind) ?? {};
  return (
    !!origin?.plugin &&
    !isOf(system, kind, "vms.acs/1") &&
    !isOf(system, kind, "vms.archive/1") &&
    [...parents, ...createParents].some((p) => p !== null && isOf(system, p, "vms.server/1"))
  );
}
export const pluginKinds = (system: Pick<System, "kinds" | "can">): string[] =>
  [...system.kinds.keys()].filter((kind) => isPlugin(system, kind));
