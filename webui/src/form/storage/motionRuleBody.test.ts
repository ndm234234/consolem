import { expect, test } from "vitest";
import type { Unit, UnitKind } from "../../core/api/gen/contract.schemas";
import { motionRuleOf } from "./motionRuleBody";

/** Вид камеры, у которого «Записывать» знает duration и, если нужно, afterSec. */
const kindsWith = (afterSec: boolean) =>
  new Map([
    [
      "camera",
      {
        kind: "camera",
        actions: [
          {
            id: "record",
            ruleAction: true,
            params: {
              type: "object",
              properties: { duration: { enum: ["event", "min"] }, ...(afterSec && { afterSec: { type: "integer" } }) },
            },
          },
        ],
      } as unknown as UnitKind,
    ],
  ]);
const camera = (uid: string, serverId: string) =>
  ({ uid, kind: "camera", properties: { serverId } }) as unknown as Unit;

test("правило «движение — запись»: событие на камерах, запись на камере события, сервер камер", () => {
  const rule = motionRuleOf(
    { kinds: kindsWith(true) },
    { name: "Парковка — запись по движению", owner: "root", cameras: [camera("c1", "s1"), camera("c2", "s1")] },
  );
  expect(rule.triggers).toEqual([
    {
      source: "unit",
      kinds: ["camera"],
      event: "motion",
      target: { include: [{ uid: "c1" }, { uid: "c2" }], exclude: [], gone: [], fromEvent: false },
      match: {},
    },
  ]);
  expect(rule.steps).toEqual([
    {
      type: "unitAction",
      action: "record",
      target: { include: [], exclude: [], gone: [], fromEvent: true },
      params: { duration: "event", afterSec: 10 },
    },
  ]);
  expect(rule).toMatchObject({ enabled: true, start: "event", serverId: "s1", owner: "root" });
});

test("камеры разных серверов — правило без сервера; без afterSec в схеме — только duration", () => {
  const rule = motionRuleOf(
    { kinds: kindsWith(false) },
    { name: "Запись по движению: 2 камеры", owner: "root", cameras: [camera("c1", "s1"), camera("c2", "s2")] },
  );
  expect(rule.serverId).toBeNull();
  expect(rule.steps[0]).toMatchObject({ params: { duration: "event" } });
});
