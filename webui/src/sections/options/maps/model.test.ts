import { expect, test } from "vitest";
import {
  changedPaths,
  draftFrom,
  editsOf,
  errorAt,
  errorsOf,
  isSupported,
  liveDraft,
  placeOf,
  textOf,
  withValue,
  zoomRange,
  type Provider,
} from "./model";

const at = ["properties", "mapProviders"];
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
  expect(editsOf([p], { mapOsmKey: "k" })).toEqual([
    { path: [...at, "osm", "center"], value: { lat: 55.75, lon: 0 } },
    { path: ["properties", "mapOsmKey"], value: "k" },
  ]);
  // Не число — только на экране: в план оно не идёт
  expect(editsOf([osm({ "center.lat": "5x", zoomMin: "", zoomMax: "16" })], {})).toEqual([
    { path: [...at, "osm", "zoomMax"], value: 16 },
  ]);
});

test("удаление — null без ключей поставщика; ключ того, кого в списке нет, не уходит", () => {
  const gone: Provider = { ...osm({ zoomMin: "5" }), edit: { removed: true, values: { zoomMin: "5" } } };
  const google: Provider = { id: "google", schema, saved: {}, edit: undefined };
  const keys = { mapOsmKey: "k", mapGoogleKey: null };
  // Стереть ключ — пустая строка: null в черновике значит «правки нет»
  expect(editsOf([gone, google], keys)).toEqual([
    { path: [...at, "osm"], value: null },
    { path: ["properties", "mapGoogleKey"], value: "" },
  ]);
  expect(editsOf([gone], keys)).toEqual([{ path: [...at, "osm"], value: null }]);
});

test("новый поставщик — одна правка; из правок получаются те же поля", () => {
  const added: Provider = { ...osm({}, undefined), edit: { added: true, values: { name: "Город", zoomMin: "4" } } };
  expect(editsOf([added], {})).toEqual([{ path: [...at, "osm"], value: { name: "Город", zoomMin: 4 } }]);
  const edits = [
    { path: [...at, "osm"], value: { name: "Город", zoomMin: 4 } },
    { path: [...at, "google", "layers", "hybrid", "center"], value: { lat: 1, lon: 2 } },
    { path: [...at, "yandex"], value: null },
    { path: ["properties", "mapGoogleKey"], value: "" },
  ];
  expect(draftFrom(edits)).toEqual({
    providers: {
      osm: { added: true, values: { name: "Город", zoomMin: "4" } },
      google: { values: { "layers.hybrid.center.lat": "1", "layers.hybrid.center.lon": "2" } },
      yandex: { removed: true, values: {} },
    },
    secrets: { mapGoogleKey: null },
  });
});

test("вернули прежнее значение — правки нет; у нового поставщика набранное остаётся", () => {
  const off = withValue(osm({}), "enabled", false);
  expect(off).toEqual({ values: { enabled: false } });
  expect(withValue({ ...osm({}), edit: off }, "enabled", true)).toBeUndefined();
  expect(withValue(osm({ zoomMin: "4" }), "zoomDefault", "9")).toEqual({ values: { zoomMin: "4" } });
  // Пробел в конце — ещё не конец слова: поле его держит
  expect(withValue(osm({}, { name: "Город" }), "name", "Город ")).toEqual({ values: { name: "Город " } });
  const added: Provider = { ...osm({}, undefined), edit: { added: true, values: {} } };
  expect(withValue(added, "zoomDefault", "9")).toEqual({ added: true, values: { zoomDefault: "9" } });
});

test("чужая правка: удалённый поставщик уходит из черновика с ключами, добавленный — уже не новый", () => {
  const edit = { values: { zoomMin: "4" } };
  const draft = { providers: { osm: edit, google: edit }, secrets: { mapOsmKey: "a", mapGoogleKey: "b" } };
  expect(liveDraft(draft, { osm: {} })).toEqual({ providers: { osm: edit }, secrets: { mapOsmKey: "a" } });
  const added = { providers: { osm: { added: true as const, ...edit } }, secrets: { mapOsmKey: "a" } };
  expect(liveDraft(added, {})).toEqual(added);
  expect(liveDraft(added, { osm: {} })).toEqual({ providers: { osm: edit }, secrets: { mapOsmKey: "a" } });
  // Система этого поставщика не объявила
  expect(liveDraft(added, {}, ["google"])).toEqual({ providers: {}, secrets: {} });
});

test("отказ сервера ведёт к полю", () => {
  expect(placeOf("/properties/mapProviders/google/layers/hybrid", "zoomOrder")).toEqual({
    id: "google",
    path: "layers.hybrid.zoomDefault",
  });
  expect(placeOf("/properties/mapProviders/osm/tileUrl", undefined)).toEqual({ id: "osm", path: "tileUrl" });
  expect(placeOf("/properties/mapYandexGeocodeKey", undefined)).toEqual({ id: "yandex", path: "mapYandexGeocodeKey" });
  expect(placeOf("/properties/map", undefined)).toBeNull();
});

test("поставщик, которого система не объявила: ошибок нет, правка — только удаление", () => {
  const alien: Provider = { id: "yandex", schema: undefined, saved: { name: "Город" }, edit: undefined };
  expect(isSupported(alien)).toBe(false);
  expect(errorsOf(alien)).toEqual([]);
  expect(editsOf([alien], {})).toEqual([]);
  expect(editsOf([{ ...alien, edit: { removed: true, values: {} } }], {})).toEqual([
    { path: [...at, "yandex"], value: null },
  ]);
});
