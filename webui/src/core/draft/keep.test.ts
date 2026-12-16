import { expect, test } from "vitest";
import type { Unit, UnitKind } from "../api/gen/contract.schemas";
import { backOf, keptOf } from "./keep";

const kind = { kind: "camera", schema: { properties: { pin: { type: "string", writeOnly: true } } } };
const kinds = new Map([["camera", kind as unknown as UnitKind]]);

test("черновик для хранилища браузера: без паролей и имён пользователей", () => {
  const base = { uid: "c", kind: "camera", name: "Вход", properties: {} } as unknown as Unit;
  const at = (key: string, value: unknown) => ({ path: ["properties", key], value });
  const edits = [
    at("ip", "1.2.3.4"),
    at("password", "x"),
    at("login", "root"),
    at("pin", "1234"),
    at("port", undefined),
  ];
  const kept = keptOf({ kinds }, "u", {
    drafts: { c: { base, edits } },
    errors: {},
    steps: {},
    sending: [],
    accepted: {},
  });
  expect(kept?.drafts["c"]?.edits).toEqual([at("ip", "1.2.3.4"), at("port", null)]);
  expect(kept?.lost).toBe(3);
  expect(keptOf({ kinds }, "u", { drafts: {}, errors: {}, steps: {}, sending: [], accepted: {} })).toBeNull();
});

test("принятая, но не применённая правка переживает перезагрузку, секрет — нет", () => {
  const base = { uid: "c", kind: "camera", name: "К", parentId: null, version: "1", properties: {} } as Unit;
  const own = (name: string) => ({ path: ["properties", name], from: 1, to: 2, version: "1", kind: "camera" });
  const state = {
    drafts: { c: { base, edits: [{ path: ["properties", "port"], value: 1 }] } },
    errors: {},
    steps: {},
    sending: [],
    accepted: { c: [own("port"), own("pass")] },
  };
  expect(keptOf({ kinds }, "u", state)?.accepted).toEqual({ c: [own("port")] });
  // Сбросили черновик: принятая правка всё равно применится
  expect(keptOf({ kinds }, "u", { ...state, drafts: {} })?.accepted).toEqual({ c: [own("port")] });
});

test("применённый пароль в базе правки в хранилище браузера не попадает", () => {
  const properties = { port: 1, pass: "S3CRET", pin: "S3CRET", smtp: { host: "h", password: "S3CRET" } };
  const base = { uid: "c", kind: "camera", name: "К", parentId: null, version: "1", properties } as Unit;
  const edits = [{ path: ["properties", "port"], value: 2 }];
  const state = { drafts: { c: { base, edits } }, errors: {}, steps: {}, sending: [], accepted: {} };
  const kept = keptOf({ kinds }, "u", state);
  expect(JSON.stringify(kept)).not.toContain("S3CRET");
  expect(kept?.drafts["c"]?.base.properties).toEqual({ port: 1, smtp: { host: "h" } });
  // Что сервер отдаёт, после перезагрузки снова в базе; правку другого человека это не прячет
  const now = { ...base, properties: { port: 5, user: "root", smtp: { host: "h2", login: "l" } } };
  const back = kept && backOf({ kinds }, { drafts: kept.drafts }, [now]);
  expect(back?.drafts["c"]?.base.properties).toEqual({ port: 1, user: "root", smtp: { host: "h", login: "l" } });
  expect(back?.accepted).toEqual({});
  expect(kept && backOf({ kinds }, kept, []).drafts).toEqual({});
});
