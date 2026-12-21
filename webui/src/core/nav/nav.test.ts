import { describe, expect, test } from "vitest";
import { forget, jump, visit, type Trail } from "./history";
import { nodeLink, parseLink, type Place } from "./link";

describe("прямые ссылки", () => {
  const id = "0b1c2d3e-0000-4000-8000-000000000001";
  test.each<[string, Place | null]>([
    ["", null],
    ["#node=c1", { app: "hw", node: "c1", tab: "gen" }],
    ["#node=c1&slice=cam&group=server&tab=ptz", { app: "hw", node: "c1", tab: "ptz", slice: "cam", group: "server" }],
    ["#node=c1&form=all", { app: "hw", node: "c1", tab: "gen", form: "all" }],
    ["#app=dev&node=c1", { app: "hw", node: "c1", tab: "gen", slice: "cam" }],
    ["#app=srvs&node=s1", { app: "hw", node: "s1", tab: "gen", slice: "srv" }],
    ["#node=s1&view=sys", { app: "hw", node: "s1", tab: "gen", slice: "srv" }],
    ["#opt=ntp", { app: "sys", option: "ntp" }],
    ["#log", { app: "log" }],
    [`#log=ev:${id}`, { app: "log", event: id }],
    ["#learn=rules.first", { app: "learn", topic: "rules.first" }],
    ["#rule=r1", { app: "rules", option: "rule|r1" }],
    ["#rule=r1&view=scheme&tab=runs", { app: "rules", option: "rule|r1", tab: "runs", look: "scheme" }],
  ])("%s", (hash, place) => {
    expect(parseLink(hash)).toEqual(place);
  });
  test("своя ссылка читается обратно, в том числе со знаками в uid и раскладке", () => {
    const place = { node: "agent-1_x", slice: "lay:agent.models", group: "layout", tab: "gen" };
    expect(parseLink(nodeLink(place))).toEqual({ app: "hw", ...place });
  });
});

describe("история", () => {
  const go = (...places: Place[]) => places.reduce<Trail>((t, p) => visit(t, p), { steps: [], pos: -1 });
  const a: Place = { app: "hw", node: "a" };
  const b: Place = { app: "hw", node: "b" };
  test("вкладка — не шаг, но «Назад» возвращает на неё", () => {
    const t = jump(go(a, { ...a, tab: "ptz" }, b), 0);
    expect(t.steps).toHaveLength(2);
    expect(t.steps[0]?.place.tab).toBe("ptz");
  });
  test("переход по ссылке — всегда шаг", () => {
    expect(visit(go(a), { ...a, tab: "ptz" }, true).steps).toHaveLength(2);
  });
  test("переход из прошлого отрезает будущее", () => {
    expect(visit(jump(go(a, b), 0), { app: "log" }).steps.map((s) => s.place.app)).toEqual(["hw", "log"]);
  });
  test("не больше ста шагов", () => {
    const t = go(...Array.from({ length: 150 }, (_, i): Place => ({ app: "hw", node: String(i) })));
    expect([t.steps.length, t.pos, t.steps[99]?.place.node]).toEqual([100, 99, "149"]);
  });
  test("домен удалили: в его шагах — все домены, остальные на месте", () => {
    const t = ["d1", "d2", "d1"].reduce<Trail>((was, d) => visit(was, a, true, d), { steps: [], pos: -1 });
    const left = forget(t, "d1");
    expect(left.steps.map((s) => s.domain)).toEqual([null, "d2", null]);
    expect(left.pos).toBe(2);
  });
  test("шага нет — остаёмся на месте", () => {
    expect(jump(go(a, b), 7).pos).toBe(1);
  });
});
