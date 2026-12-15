import { describe, expect, it } from "vitest";
import type { Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { fullName, packageKinds } from "../../../core/kinds/packages";
import { byPack, packOf, takesPack, type Pack } from "./packages";

const kind = (id: string, more: object) => [id, { kind: id, ...more }] as unknown as [string, UnitKind];
const install = { id: "install", scope: ["kind"] };
const kinds = new Map([
  kind("pack", { actions: [install] }),
  kind("agent", { actions: [{ ...install, scope: ["unit"] }] }),
  kind("step", { schema: { properties: { name: {}, tool: { type: "string", "x-ref": { kinds: ["pack"] } } } } }),
  kind("bare", { schema: { properties: { host: { type: "string", "x-ref": { kinds: ["agent"] } } } } }),
]);
const unit = (of: string, name: string, properties: object) => ({ uid: name, kind: of, name, properties }) as Unit;

describe("пакеты", () => {
  it("вид пакета — тот, у которого есть команда вида install", () => {
    expect(packageKinds({ kinds }).map((k) => k.kind)).toEqual(["pack"]);
  });
  it("с версией называют только пакет", () => {
    expect(fullName({ kinds }, unit("pack", "codegen", { version: "1.0" }))).toBe("codegen 1.0");
    expect(fullName({ kinds }, unit("pack", "codegen", {}))).toBe("codegen");
    expect(fullName({ kinds }, unit("agent", "Узел", { version: "1.0" }))).toBe("Узел");
  });
  it("поле с пакетом находит по схеме вида", () => {
    expect(packOf({ kinds }, unit("step", "a", { tool: "p1" }))).toBe("p1");
    expect(packOf({ kinds }, unit("step", "a", { tool: null }))).toBe("");
    expect(packOf({ kinds }, unit("bare", "a", { host: "p1" }))).toBe("");
    // Без команды install вид пакета не узнать: поле — по имени из контракта
    expect(packOf({ kinds }, unit("bare", "a", { packageId: "p1" }))).toBe("p1");
    expect([takesPack({ kinds }, "step"), takesPack({ kinds }, "bare")]).toEqual([true, false]);
  });
  it("новая версия — первой, 10 больше 9", () => {
    const packs = ["1.9", "1.10", "1.2"].map((version) => ({ unit: { name: "a" }, version }) as Pack);
    expect(packs.sort(byPack).map((p) => p.version)).toEqual(["1.10", "1.9", "1.2"]);
  });
});
