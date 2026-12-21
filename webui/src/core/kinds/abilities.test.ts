import { expect, test } from "vitest";
import type { UnitKind } from "../api/gen/contract.schemas";
import { canDelete, isDriverOwned, isFoldered } from "./abilities";

// Пробел D опыта 2 (docs/tests-reorg.md, 4.6, О22): «Удалить» — только когда система объявила операцию удаления
const kind = (capabilities: string[], implementsList: string[] = []) =>
  ({ kind: "k", capabilities, implements: implementsList }) as unknown as UnitKind;
const system = (ops: string[], k: UnitKind) => ({
  kinds: new Map([["k", k]]),
  can: (op: string) => ops.includes(op),
});

test("canDelete: нужна операция удаления и возможность вида", () => {
  const folder = kind(["delete"]);
  expect(canDelete(system(["deleteObjects"], folder), "k")).toBe(true);
  expect(canDelete(system(["deleteUnit"], folder), "k")).toBe(true);
  expect(canDelete(system(["createOperation", "patchUnit"], folder), "k")).toBe(false);
  expect(canDelete(system(["deleteObjects"], kind([])), "k")).toBe(false);
  expect(canDelete(system(["deleteObjects"], folder), "нет такого")).toBe(false);
});

test("canDelete: сервер и домен — своими окнами", () => {
  expect(canDelete(system(["deleteObjects"], kind(["delete"], ["vms.server/1"])), "k")).toBe(false);
  expect(canDelete(system(["deleteUnit"], kind(["delete"], ["core.domain/1"])), "k")).toBe(false);
});

test("isDriverOwned: вид создают только без родителя, а объект стоит под ним", () => {
  const of = (createParents: (string | null)[]) => ({
    kinds: new Map([["k", { ...kind([]), createParents }]]),
    can: () => true,
  });
  expect(isDriverOwned(of([null]), { kind: "k", parentId: "ip" })).toBe(true);
  expect(isDriverOwned(of([null]), { kind: "k", parentId: null })).toBe(false);
  expect(isDriverOwned(of([null, "x"]), { kind: "k", parentId: "ip" })).toBe(false);
  expect(isDriverOwned(of([]), { kind: "k", parentId: "ip" })).toBe(false);
});

test("isFoldered: в папках — объект вида с folders; под драйвером и под объектом СКУД — нет", () => {
  const of = (createParents: (string | null)[], abilities: string[], profile = "vms.pos/1") => ({
    kinds: new Map([["k", { ...kind(abilities, [profile]), createParents }]]),
    can: () => true,
  });
  const at = (parentId: string | null) => ({ kind: "k", parentId });
  expect(isFoldered(of([null], ["folders"]), at(null))).toBe(true);
  expect(isFoldered(of([null], ["folders"]), at("ip"))).toBe(false);
  expect(isFoldered(of([null, "x"], ["folders"]), at("ip"))).toBe(true);
  expect(isFoldered(of([null], []), at(null))).toBe(false);
  const acs = of([null, "x"], ["folders"], "vms.acs/1");
  expect(isFoldered(acs, at(null))).toBe(true);
  expect(isFoldered(acs, at("root"))).toBe(false);
  expect(isFoldered({ ...of([null], ["folders"]), can: () => false }, at(null))).toBe(false);
});
