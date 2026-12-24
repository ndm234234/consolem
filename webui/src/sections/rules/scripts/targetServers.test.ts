import { expect, test } from "vitest";
import type { RuleTarget } from "../../../core/api/gen/contract.schemas";
import { targetServers } from "./targetServers";

const words = {
  units: new Map([
    ["s1", { kind: "server" }],
    ["s2", { kind: "server" }],
    ["c1", { kind: "camera" }],
  ]),
} as unknown as Parameters<typeof targetServers>[1];
const target = (over: Partial<RuleTarget>): RuleTarget => ({
  include: [],
  exclude: [],
  gone: [],
  fromEvent: false,
  ...over,
});

test("названные серверы — по порядку выбора; камера и удалённый объект — не серверы", () => {
  expect(
    targetServers(target({ include: [{ uid: "s2" }, { uid: "c1" }, { uid: "s1" }, { uid: "x" }] }), words),
  ).toEqual(["s2", "s1"]);
  expect(targetServers(null, words)).toEqual([]);
});

test("область или устройство из события: серверы заранее неизвестны", () => {
  expect(targetServers(target({ fromEvent: true }), words)).toBeNull();
  expect(
    targetServers(target({ include: [{ uid: "d1", area: "domain" }] as RuleTarget["include"] }), words),
  ).toBeNull();
});
