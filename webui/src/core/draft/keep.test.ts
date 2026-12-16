import { expect, test } from "vitest";
import type { Unit, UnitKind } from "../api/gen/contract.schemas";
import { keptOf } from "./keep";

test("черновик для хранилища браузера: без паролей и имён пользователей", () => {
  const base = { uid: "c", kind: "camera", name: "Вход", properties: {} } as unknown as Unit;
  const kind = { kind: "camera", schema: { properties: { pin: { type: "string", writeOnly: true } } } };
  const kinds = new Map([["camera", kind as unknown as UnitKind]]);
  const at = (key: string, value: unknown) => ({ path: ["properties", key], value });
  const edits = [
    at("ip", "1.2.3.4"),
    at("password", "x"),
    at("login", "root"),
    at("pin", "1234"),
    at("port", undefined),
  ];
  const kept = keptOf({ kinds }, "u", { drafts: { c: { base, edits } }, errors: {}, steps: {}, sending: [] });
  expect(kept?.drafts["c"]?.edits).toEqual([at("ip", "1.2.3.4"), at("port", null)]);
  expect(kept?.lost).toBe(3);
  expect(keptOf({ kinds }, "u", { drafts: {}, errors: {}, steps: {}, sending: [] })).toBeNull();
});
