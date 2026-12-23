import { expect, test } from "vitest";
import type { Unit, UnitKind } from "../api/gen/contract.schemas";
import { backOf, comesBack, keptOf } from "./keep";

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

test("после нового входа вернутся правки, кроме паролей, имён пользователей и принятого сервером", () => {
  const base = { uid: "c", kind: "camera", name: "К", parentId: null, version: "1", properties: { port: 1 } } as Unit;
  const at = (key: string, value: unknown) => ({ path: ["properties", key], value });
  const of = (...edits: { path: string[]; value: unknown }[]) => ({ c: { base, edits } });
  expect(comesBack({ kinds }, { drafts: {}, accepted: {} })).toBe(false);
  expect(comesBack({ kinds }, { drafts: of(at("login", "root"), at("pin", "1")), accepted: {} })).toBe(false);
  expect(comesBack({ kinds }, { drafts: of(at("login", "root"), at("port", 2)), accepted: {} })).toBe(true);
  const accepted = { c: [{ path: ["properties", "port"], from: 1, to: 2, version: "1", kind: "camera" }] };
  expect(comesBack({ kinds }, { drafts: of(at("port", 2)), accepted })).toBe(false);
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

test("правка, которую сервер уже записал, после перезагрузки черновиком не возвращается", () => {
  const base = { uid: "c", kind: "camera", name: "К", parentId: null, version: "1", properties: { on: true } } as Unit;
  const at = (key: string, value: unknown) => ({ path: ["properties", key], value });
  const kept = { drafts: { c: { base, edits: [at("on", false), at("port", 2)] } } };
  // Операция записала «Выключен», а порт — нет: вкладку перезагрузили до того, как консоль сняла правки
  const now = { ...base, version: "2", properties: { on: false } };
  expect(backOf({ kinds }, kept, [now]).drafts["c"]?.edits).toEqual([at("port", 2)]);
  // Записал всё — черновика нет, и это не потеря
  const all = { ...now, properties: { on: false, port: 2 } };
  expect(backOf({ kinds }, kept, [all])).toEqual({ drafts: {}, accepted: {}, gone: [] });
  // Объекта нет — его правки потеряны
  expect(backOf({ kinds }, kept, []).gone).toHaveLength(2);
  // Принятая правка ещё не применилась: правка поверх неё ждёт дальше
  const accepted = { c: [{ path: ["properties", "on"], from: true, to: false, version: "1", kind: "camera" }] };
  const again = { drafts: { c: { base, edits: [at("on", true)] } }, accepted };
  expect(backOf({ kinds }, again, [base]).drafts["c"]?.edits).toEqual([at("on", true)]);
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

test("сервер записал объект без снятого ключа — после перезагрузки его правка черновиком не возвращается", () => {
  const size = { width: 640, height: 480, stepWidth: 64 };
  const base = {
    uid: "c",
    kind: "det",
    name: "Д",
    parentId: null,
    version: "1",
    properties: { size },
  } as unknown as Unit;
  const value = { width: 320, height: 480, stepWidth: null };
  const kept = { drafts: { c: { base, edits: [{ path: ["properties", "size"], value }] } } };
  // «Шаг» сняли: в правке он null, а в объекте сервера его нет
  const now = { ...base, version: "2", properties: { size: { width: 320, height: 480 } } };
  expect(backOf({ kinds }, kept, [now])).toEqual({ drafts: {}, accepted: {}, gone: [] });
  // Другую ширину сервер не записал: правка остаётся
  const other = { ...now, properties: { size: { width: 640, height: 480 } } };
  expect(backOf({ kinds }, kept, [other]).drafts["c"]?.edits).toHaveLength(1);
});
