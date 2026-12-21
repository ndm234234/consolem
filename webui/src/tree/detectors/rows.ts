import type { Unit } from "../../core/api/gen/contract.schemas";

/** Чьи детекторы: все или те, что стоят на сервере и чьё видео он разбирает. Папку отбирает сам список. */
export type Scope = { of: "all" } | { of: "server"; uid: string };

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
  scope: Scope,
  isServer: (unit: Unit) => boolean = () => false,
): DetectorRow[] {
  return detectors.flatMap((unit) => {
    const owner = owners.get(unit.parentId ?? "");
    const onServer = owner !== undefined && isServer(owner);
    const serverId = onServer
      ? owner.uid
      : [unit.properties["serverId"], owner?.properties["serverId"]].find((v) => typeof v === "string");
    const fits = scope.of === "all" || serverId === scope.uid || unit.parentId === scope.uid;
    return fits ? [{ unit, owner, onServer, serverId: serverId ?? "" }] : [];
  });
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
