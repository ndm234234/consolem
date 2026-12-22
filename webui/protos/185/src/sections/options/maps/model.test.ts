import { expect, test } from "vitest";
import {
  changedPaths,
  errorAt,
  errorsOf,
  isSupported,
  patchOf,
  placeOf,
  textOf,
  zoomRange,
  type Provider,
} from "./model";

const zoom = (initial: number) => ({ type: "integer", minimum: 0, maximum: 19, default: initial });
const view = {
  zoomMin: zoom(3),
  zoomMax: zoom(17),
  zoomDefault: zoom(9),
  center: {
    type: "object",
    default: { lat: 0, lon: 0 },
    properties: {
      lat: { type: "number", minimum: -90, maximum: 90 },
      lon: { type: "number", minimum: -180, maximum: 180 },
    },
  },
};
const schema = { properties: { enabled: { type: "boolean", default: true }, name: { type: "string" }, ...view } };
const osm = (values: Record<string, string | boolean>, saved: unknown = {}): Provider => ({
  id: "osm",
  schema,
  saved,
  edit: { values },
});

test("пустое поле показывает умолчание системы, и у центра тоже", () => {
  expect(textOf(osm({}), "zoomDefault")).toBe("9");
  expect(textOf(osm({}), "center.lat")).toBe("0");
  expect(textOf(osm({}, { zoomDefault: 5 }), "zoomDefault")).toBe("5");
});

test("пределы масштаба идут за соседними полями; ошибка — у одного поля", () => {
  const p = osm({ zoomMin: "10", zoomDefault: "9" });
  expect(zoomRange(p, "zoomDefault")).toEqual({ min: 10, max: 17 });
  expect(errorsOf(p)).toEqual(["zoomDefault"]);
  expect(errorsOf(osm({ zoomMin: "18" }))).toEqual(["zoomMax"]);
  expect(errorsOf(osm({ zoomMin: "" }))).toEqual(["zoomMin"]);
  expect(errorAt(osm({ "center.lat": "91" }), "center.lat")).toEqual({ kind: "number", min: -90, max: 90 });
});

test("на сервер уходит только изменённое; точка — целиком", () => {
  const p = osm({ zoomDefault: "9", "center.lat": "55,75", enabled: true }, { zoomMin: 2 });
  expect(changedPaths(p)).toEqual(["center.lat"]);
  expect(patchOf([p], { mapOsmKey: "k" })).toEqual({
    mapProviders: { osm: { center: { lat: 55.75, lon: 0 } } },
    mapOsmKey: "k",
  });
});

test("удаление — null без ключей поставщика", () => {
  const gone: Provider = { ...osm({}), edit: { removed: true, values: {} } };
  expect(patchOf([gone], { mapOsmKey: "k", mapGoogleKey: null })).toEqual({
    mapProviders: { osm: null },
    mapGoogleKey: null,
  });
});

test("отказ сервера ведёт к полю", () => {
  expect(placeOf("/properties/mapProviders/google/layers/hybrid", "zoomOrder")).toEqual({
    id: "google",
    path: "layers.hybrid.zoomDefault",
  });
  expect(placeOf("/properties/mapProviders/osm/tileUrl", undefined)).toEqual({ id: "osm", path: "tileUrl" });
  expect(placeOf("/properties/map", undefined)).toBeNull();
});

test("поставщик, которого система не объявила: ошибок нет, правка — только удаление", () => {
  const alien: Provider = { id: "yandex", schema: undefined, saved: { name: "Город" }, edit: undefined };
  expect(isSupported(alien)).toBe(false);
  expect(errorsOf(alien)).toEqual([]);
  expect(patchOf([alien], {})).toEqual({});
  expect(patchOf([{ ...alien, edit: { removed: true, values: {} } }], {})).toEqual({ mapProviders: { yandex: null } });
});
