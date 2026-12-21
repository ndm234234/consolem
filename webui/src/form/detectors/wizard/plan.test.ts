import { describe, expect, test } from "vitest";
import type { Rule, Unit } from "../../../core/api/gen/contract.schemas";
import { copyZones, putField, type WizardDraft } from "./draft";
import { bodyOf, choicesOf, limitOf, refusalOf, ruleParamsOf, sameOn, worldOf } from "./plan";
import { lateRuleOf, ruleOf, withCameras } from "./rules";
import type { FieldSchema } from "../../schema";

const unit = (uid: string, properties: Record<string, unknown>, parentId: string | null = null) =>
  ({ uid, kind: "x", name: uid, parentId, domainId: "d", version: "1", properties }) as Unit;
const option = (template: string, conflicts: string[] = []) => ({
  template,
  name: `Имя ${template}`,
  kind: "motion",
  sensitivityMin: 5,
  sensitivityMax: 50,
  conflicts,
});
const gate = unit("gate", { serverId: "s1", detectorOptions: [option("a", ["b"]), option("b", ["a"])] });
const yard = unit("yard", { serverId: "s1" });
const far = unit("far", { serverId: "s2" });
const cameras = [gate, yard, far];
const choices = choicesOf(
  { properties: { detectorKind: { enum: ["motion", "other"] }, analyticsKind: { enum: ["faceTV", "faceVA"] } } },
  cameras,
  (_, code) => code,
);
const choice = (key: string) => {
  const found = choices.find((c) => c.key === key);
  if (!found) throw new Error(key);
  return found;
};
const draft: WizardDraft = {
  camera: null,
  step: "what",
  choice: null,
  cameras: [],
  values: {},
  zones: {},
  rule: { mode: "record", minutes: 10, pick: null },
  enabled: true,
};

describe("что можно создать", () => {
  test("виды сервера, аналитика и шаблоны камер", () => {
    expect(choices.map((c) => c.key)).toEqual(["s:motion", "a:faceTV", "a:faceVA", "t:a", "t:b"]);
    expect(choice("t:a").cameras).toBe(1);
  });

  test("чем камера не подходит", () => {
    const detectors = [
      unit("d1", { detectorKind: "motion", builtin: true, template: "b" }, "gate"),
      unit("d2", { detectorKind: "other", analyticsKind: "faceVA" }, "yard"),
    ];
    const servers = [{ ...unit("s2", {}), status: { link: "offline" } } as Unit];
    const world = worldOf(cameras, detectors, servers, { faceTV: ["faceVA"] });
    const ask = { again: false, stream: 0, enabled: true };
    const why = (key: string, camera: Unit) => refusalOf(choice(key), camera, world, ask)?.code ?? null;
    expect(why("s:motion", gate)).toBeNull();
    expect(why("t:a", gate)).toBe("clash");
    expect(why("t:b", gate)).toBe("exists");
    expect(why("t:a", yard)).toBe("unable");
    expect(why("a:faceVA", yard)).toBe("exists");
    // Несовместимый детектор стоит на другой камере того же сервера
    expect(why("a:faceTV", gate)).toBe("clash");
    expect(why("s:motion", far)).toBe("offline");
  });
});

test("тело: вид, своя чувствительность камеры, общие настройки и зоны камеры", () => {
  const zone = { shape: "line", points: [] };
  const body = bodyOf(choice("t:a"), "det", gate, {
    ...draft,
    values: { minDurationSec: 3 },
    zones: { gate: { values: { zone } } },
    enabled: false,
  });
  expect(body.name).toBe("Имя a");
  expect(body.properties).toEqual({
    detectorKind: "motion",
    builtin: true,
    template: "a",
    sensitivity: 5,
    minDurationSec: 3,
    zone,
    enabled: false,
  });
});

test("зоны: копия не заменяет нарисованное руками, правка копии делает её своей", () => {
  const drawn = { ...draft, ...putField(draft, "gate", "zone", "Z1") };
  const two = { ...drawn, ...putField(drawn, "yard", "zone", "Z2") };
  const copied = { ...two, ...copyZones(two, { uid: "gate", name: "Ворота" }, ["gate", "yard", "far"]) };
  expect(copied.zones["yard"]).toEqual({ values: { zone: "Z2" } });
  expect(copied.zones["far"]).toEqual({ values: { zone: "Z1" }, from: "Ворота" });
  expect(putField(copied, "far", "zone", "Z3").zones?.["far"]).toEqual({ values: { zone: "Z3" } });
  expect(putField(drawn, "gate", "zone", undefined).zones).toEqual({});
});

test("правило: новое и с добавленными камерами", () => {
  const event = { event: "motion", match: {} };
  const made = ruleOf({ name: "Движение", owner: "me", kind: "camera", event, cameras: ["gate"] }, draft.rule);
  expect(made.steps).toHaveLength(1);
  const rule = { ...made, id: "r", version: "7", order: 1 } as Rule;
  const more = withCameras(rule, [event], ["gate", "yard"]);
  expect(more?.triggers[0]?.target?.include).toEqual([{ uid: "gate" }, { uid: "yard" }]);
  expect(more).not.toHaveProperty("id");
  expect(withCameras(rule, [event], ["gate"])).toBeNull();
});

describe("правило новых детекторов", () => {
  const event = { event: "other", match: {} };
  const base = { name: "Остановка", owner: "me", kind: "camera", event, cameras: ["gate", "yard"] };
  const made = [
    { camera: "gate", detector: "d1" },
    { camera: "yard", detector: "d2" },
  ];
  const heard = ({ triggers }: ReturnType<typeof lateRuleOf>) =>
    triggers.map((x) => ({ event: x.event, on: x.target?.include, match: x.match }));

  test("один детектор — одно событие, связки нет", () => {
    const rule = lateRuleOf(base, draft.rule, made.slice(0, 1));
    expect(heard(rule)).toEqual([{ event: "other", on: [{ uid: "gate" }], match: { detector: "d1" } }]);
    expect(rule).not.toHaveProperty("whenLogic");
    expect(rule.windowSec).toBe(0);
  });

  test("два детектора — хватает события любого из них, окна нет", () => {
    const rule = lateRuleOf(base, draft.rule, made);
    expect(heard(rule)).toEqual([
      { event: "other", on: [{ uid: "gate" }], match: { detector: "d1" } },
      { event: "other", on: [{ uid: "yard" }], match: { detector: "d2" } },
    ]);
    expect(rule.whenLogic).toBe("any");
    expect(rule.windowSec).toBe(0);
  });
});

describe("поток, повтор и предел", () => {
  const cam = unit("cam", {
    serverId: "s1",
    detectorLimits: [
      { detectorKind: "motion", max: 2 },
      { detectorKind: "other", analyticsKind: "faceVA", max: 1 },
    ],
  });
  const streams = new Map([
    [
      "cam",
      [
        { id: "main", name: "Основной" },
        { id: "sub", name: "Второй" },
      ],
    ],
  ]);
  const detectors = [
    unit("m1", { detectorKind: "motion" }, "cam"),
    unit("m2", { detectorKind: "motion", stream: "sub" }, "cam"),
    unit("m3", { detectorKind: "motion", stream: "main" }, "cam"),
  ];
  const world = worldOf([cam], detectors, [], undefined, streams);

  test("предел — по виду камеры, нет строки — без предела", () => {
    expect(limitOf(choice("s:motion"), cam)).toBe(2);
    expect(limitOf(choice("a:faceVA"), cam)).toBe(1);
    expect(limitOf(choice("a:faceTV"), cam)).toBe(0);
  });

  test("без потока детектор на основном; any — на всех потоках", () => {
    expect(sameOn(choice("s:motion"), cam, world, 0)).toBe(2);
    expect(sameOn(choice("s:motion"), cam, world, 1)).toBe(1);
    expect(sameOn(choice("s:motion"), cam, world, 0, true)).toBe(3);
  });

  test("повтор упирается в предел потока", () => {
    const why = (stream: number) =>
      refusalOf(choice("s:motion"), cam, world, { again: true, stream, enabled: true })?.code ?? null;
    expect(why(0)).toBe("limit");
    expect(why(1)).toBeNull();
    expect(refusalOf(choice("s:motion"), cam, world, { again: false, stream: 1, enabled: true })?.code).toBe("exists");
  });
});

test("правило Profile M: умолчания схемы, значение вне схемы — умолчание", () => {
  const schema: FieldSchema = {
    type: "object",
    properties: {
      MinCount: { type: "integer", minimum: 1, maximum: 10, default: 5 },
      Mode: { type: "string", enum: ["a", "b"], default: "a" },
      Note: { type: "string" },
    },
  };
  expect(ruleParamsOf(schema, { MinCount: 9 })).toEqual({ MinCount: 9, Mode: "a" });
  expect(ruleParamsOf(schema, { MinCount: 99, Mode: "c", Extra: 1 })).toEqual({ MinCount: 5, Mode: "a" });
  expect(ruleParamsOf(schema, null)).toEqual({ MinCount: 5, Mode: "a" });
});
