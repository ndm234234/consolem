import { expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import type { FieldSchema } from "../../form/schema";
import type { Setting } from "./settings";
import { declared, nextOf, parsePoint, parseRanges, rangeText, unitOf, valueOf } from "./values";

const base = { id: "x", page: "keep", card: "opt.card.meta", label: "opt.metaDays" } as const;
const days: Setting = {
  ...base,
  control: { type: "number", off: "opt.metaDays.off" },
  property: ["keep", "metaDays"],
};
const suspicious: Setting = {
  ...base,
  control: { type: "bool" },
  property: ["alarm", "commentRequired"],
  item: "suspicious",
};
const schema = {
  properties: {
    keep: { properties: { metaDays: { type: "integer", minimum: 0, maximum: 1000, default: 30 } } },
    alarm: { properties: { commentRequired: { type: "array", default: ["suspicious"] } } },
  },
};
const domain = (properties: Unit["properties"]): Unit => ({
  uid: "d",
  kind: "domain",
  name: "D",
  parentId: null,
  domainId: null,
  version: "1",
  properties,
});

test("пределы и умолчание — из схемы; нет поля — нет опции", () => {
  expect(declared(days, schema, undefined)).toMatchObject({ min: 0, max: 1000, initial: 30 });
  expect(declared(suspicious, schema, undefined)).toMatchObject({ initial: true });
  expect(declared(days, {}, undefined)).toBeNull();
});

test("список показывает только значения, которые объявила система", () => {
  const provider: Setting = {
    ...base,
    control: {
      type: "select",
      options: [
        ["osm", "opt.provider.osm"],
        ["yandex", "opt.provider.yandex"],
      ],
    },
    property: ["map", "provider"],
  };
  const of = (known: object) => ({ properties: { map: { properties: { provider: { type: "string", ...known } } } } });
  const shown = (known: object) => {
    const control = declared(provider, of(known), undefined)?.control;
    return control?.type === "select" ? control.options.map(([v]) => v) : null;
  };
  expect(shown({ enum: ["osm", "google"] })).toEqual(["osm"]);
  expect(shown({})).toEqual(["osm", "yandex"]);
});

test("значение и правка", () => {
  const known = declared(days, schema, undefined);
  expect(known && valueOf(known, domain({}), undefined)).toBe(30);
  const next = (saved: Unit["properties"], value: unknown) =>
    nextOf(days, domain(saved), domain(saved), { default: 30 }, value);
  expect(next({}, 5)).toBe(5);
  // Вернули то, что действует, — правки нет: у домена остаётся прежнее, даже если это «значения нет»
  expect(next({}, 30)).toBeUndefined();
  expect(next({ keep: { metaDays: 7 } }, 7)).toBe(7);
});

test("«не задано» — значение, если его объявила система", () => {
  const react: Setting = {
    ...base,
    control: { type: "number", unset: "common.notSet" },
    property: ["alarm", "reactMin"],
  };
  const of = (type: unknown) =>
    ({ properties: { alarm: { properties: { reactMin: { type, minimum: 2, default: 5 } } } } }) as FieldSchema;
  const known = declared(react, of(["integer", "null"]), undefined);
  expect(known).toMatchObject({ nullable: true, min: 2, initial: 5, control: { unset: "common.notSet" } });
  expect(known && valueOf(known, domain({ alarm: { reactMin: null } }), undefined)).toBeNull();
  expect(known && valueOf(known, domain({}), undefined)).toBe(5);
  // Система такого значения не знает: флажка нет, null читается как умолчание
  const old = declared(react, of("integer"), undefined);
  expect(old?.control).toEqual({ type: "number" });
  expect(old && valueOf(old, domain({ alarm: { reactMin: null } }), undefined)).toBe(5);
});

test("флажок — элемент списка", () => {
  const unit = domain({ alarm: { commentRequired: ["false"] } });
  expect(valueOf(suspicious, unit, undefined)).toBe(false);
  expect(nextOf(suspicious, unit, unit, undefined, true)).toEqual(["false", "suspicious"]);
  // Значения нет — список начинается с умолчания
  const both = { default: ["suspicious", "false"] };
  expect(nextOf(suspicious, domain({}), domain({}), both, false)).toEqual(["false"]);
  // Сняли и вернули — тот же список, порядок не важен
  const drafted = domain({ alarm: { commentRequired: ["false"] } });
  expect(nextOf(suspicious, domain({}), drafted, both, true)).toBeUndefined();
});

test("единица времени и точка", () => {
  expect([unitOf(7200), unitOf(90), unitOf(120)]).toEqual([3600, 1, 60]);
  expect(parsePoint("55.75, 37.61")).toEqual({ lat: 55.75, lon: 37.61 });
  expect(parsePoint("95, 37")).toBeNull();
});

test("адреса клиентов — диапазоны контракта", () => {
  expect(parseRanges("10.0.0.0/8, 192.168.1.5")).toEqual([
    { address: "10.0.0.0", prefix: 8 },
    { address: "192.168.1.5", prefix: 32 },
  ]);
  expect(parseRanges("")).toEqual([]);
  expect(parseRanges("Проверка 1")).toBeNull();
  expect(parseRanges("10.0.0.0/33")).toBeNull();
  expect(rangeText({ address: "10.0.0.0", prefix: 8 })).toBe("10.0.0.0/8");
  expect(rangeText({ address: "192.168.1.5", prefix: 32 })).toBe("192.168.1.5");
});
