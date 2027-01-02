import { expect, test } from "vitest";
import type { TreeLayout, UnitKind } from "../core/api/gen/contract.schemas";
import { isLaid } from "./laid";

const kind = (code: string, ...profiles: string[]) => ({ kind: code, implements: profiles }) as unknown as UnitKind;
const laid = (layout: Partial<TreeLayout>, k: UnitKind) => isLaid({ place: [{ by: "parent" }], ...layout }, k);

test("виды раскладки: первое подходящее правило, show и hide", () => {
  expect(laid({ place: [{ what: { kinds: ["a"] }, by: "area" }] }, kind("a"))).toBe(true);
  expect(laid({ place: [{ what: { kinds: ["a"] }, by: "area" }] }, kind("b"))).toBe(false);
  expect(laid({ place: [{ what: { implements: ["p/1"] }, by: "none" }, { by: "parent" }] }, kind("a", "p/1"))).toBe(
    false,
  );
  expect(laid({ place: [{ root: true, by: "none" }, { by: "parent" }] }, kind("a"))).toBe(true);
  expect(laid({ show: { kinds: ["a"] } }, kind("b"))).toBe(false);
  expect(laid({ hide: { implements: ["p/1"] } }, kind("a", "p/1"))).toBe(false);
});
