import type { Unit } from "../../core/api/gen/contract.schemas";

/** Где ищут детекторы. */
export type Scope =
  | { of: "all" }
  | { of: "domain" | "nofolder"; domainId: string }
  | { of: "folder"; uid: string }
  | { of: "server"; uid: string };

/** Детектор и его камера или сервер, на котором он стоит. */
export interface DetectorRow {
  unit: Unit;
  owner: Unit | undefined;
  /** Стоит на сервере */
  onServer: boolean;
  /** Сервер, который разбирает видео; пусто — встроен в камеру */
  serverId: string;
}

export function rowsOf(
  detectors: readonly Unit[],
  owners: ReadonlyMap<string, Unit>,
  folders: readonly Unit[],
  scope: Scope,
  isServer: (unit: Unit) => boolean = () => false,
): DetectorRow[] {
  const inside = scope.of === "folder" ? withNested(scope.uid, folders) : null;
  return detectors.flatMap((unit) => {
    const owner = owners.get(unit.parentId ?? "");
    const at = owner?.folders ?? [];
    const onServer = owner !== undefined && isServer(owner);
    const serverId = onServer
      ? owner.uid
      : [unit.properties["serverId"], owner?.properties["serverId"]].find((v) => typeof v === "string");
    const fits =
      (!inside || at.some((f) => inside.has(f))) &&
      (scope.of !== "nofolder" || !at.length) &&
      (scope.of !== "server" || serverId === scope.uid || unit.parentId === scope.uid);
    return fits ? [{ unit, owner, onServer, serverId: serverId ?? "" }] : [];
  });
}
function withNested(uid: string, folders: readonly Unit[]): Set<string> {
  const out = new Set([uid]);
  for (let size = 0; size < out.size;) {
    size = out.size;
    for (const f of folders) if (f.parentId !== null && out.has(f.parentId)) out.add(f.uid);
  }
  return out;
}

export type ZoneWord = "noLine" | "line" | "area" | "whole";
/** Без зоны детектор смотрит всю картинку, а детектору линии без линии смотреть нечего. */
export function zoneOf({ properties: { detectorKind, zone } }: Unit): ZoneWord {
  const shape = typeof zone === "object" && zone !== null && "shape" in zone ? zone.shape : null;
  if (detectorKind === "linecross" && shape !== "line") return "noLine";
  return shape === "line" ? "line" : zone ? "area" : "whole";
}

export type DetectorState = "license" | "off" | "nosignal" | "run";
export function stateOf({ properties, status }: Unit): DetectorState {
  if (status?.observed?.["licenseExceeded"] === true) return "license";
  if (properties["enabled"] === false) return "off";
  return status?.link === "offline" ? "nosignal" : "run";
}
