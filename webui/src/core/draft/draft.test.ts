import { expect, test } from "vitest";
import type { Unit } from "../api/gen/contract.schemas";
import { edit, plan, pointerPath, sameAt, shown, toPatch, type Draft } from "./draft";
import { drafts, dropApplied, dropEdits, editUnit, startSending } from "./drafts";

const unit = (properties: Unit["properties"], version = "1"): Unit => ({
  uid: "u",
  kind: "k",
  name: "Имя",
  parentId: null,
  version,
  properties,
});
const must = (d: Draft | null): Draft => {
  if (!d) throw new Error("черновика нет");
  return d;
};
const port = ["properties", "port"];

test("правка видна на экране, объект сервера прежний", () => {
  const u = unit({ port: 80 });
  const d = must(edit(undefined, u, port, 81));
  expect(shown(u, d, port)).toBe(81);
  expect(u.properties["port"]).toBe(80);
});

test("вернули прежнее — черновика нет; порядок ключей и пустое значение правкой не считаются", () => {
  const u = unit({ port: 80, ptz: { a: 1, b: 2 } });
  expect(edit(must(edit(undefined, u, port, 81)), u, port, 80)).toBeNull();
  expect(edit(undefined, u, ["properties", "ptz"], { b: 2, a: 1 })).toBeNull();
  expect(edit(undefined, u, ["properties", "none"], null)).toBeNull();
  // Ключ внутри объекта сняли, а его и не было
  expect(edit(undefined, u, ["properties", "ptz"], { a: 1, b: 2, c: null })).toBeNull();
  expect(edit(undefined, u, ["properties", "ptz"], { a: 1, b: null })).not.toBeNull();
});

test("другой поменял соседнее поле — правка остаётся, спора нет", () => {
  const d = must(edit(undefined, unit({ port: 80, ip: "a" }), port, 81));
  expect(plan(d, unit({ port: 80, ip: "b" }, "2"))).toEqual([{ path: port, from: 80, to: 81 }]);
});

test("другой поменял то же поле — план говорит, что там теперь", () => {
  const d = must(edit(undefined, unit({ port: 80 }), port, 81));
  expect(plan(d, unit({ port: 90 }, "2"))).toEqual([{ path: port, from: 80, to: 81, theirs: { value: 90 } }]);
});

const extra = ["properties", "extraArchives"];
const row = (more: object) => ({ archiveId: "a", retentionDays: 60, ...more });

test("сервер сам обновил состояние и глубину строки хранилища — чужой правкой это не считается", () => {
  const was = unit({ extraArchives: [row({ state: "running", depthDays: 15 })] });
  const mine = [row({ retentionDays: 50 })];
  const d = must(edit(undefined, was, extra, mine));
  const later = unit({ extraArchives: [row({ state: "waiting", reason: "нет места", depthDays: 16 })] }, "2");
  expect(plan(d, later)[0]).not.toHaveProperty("theirs");
  // Сервер принял правку и дописал своё — менять нечего
  expect(plan(d, unit({ extraArchives: [row({ retentionDays: 50, depthDays: 16 })] }, "3"))).toEqual([]);
  // Настройку строки поменял другой — спор остаётся
  expect(plan(d, unit({ extraArchives: [row({ retentionDays: 7, depthDays: 16 })] }, "4"))[0]).toHaveProperty("theirs");
});

test("строку хранилища только для чтения ведёт сервер: в споре она не участвует", () => {
  const shared = { archiveId: "b", readOnly: true, recordMode: "always" };
  const d = must(edit(undefined, unit({ extraArchives: [row({}), shared] }), extra, [row({ retentionDays: 50 })]));
  expect(plan(d, unit({ extraArchives: [row({})] }, "2"))[0]).not.toHaveProperty("theirs");
  expect(edit(undefined, unit({ extraArchives: [row({}), shared] }), extra, [row({ depthDays: 1 })])).toBeNull();
});

test("те же ключи в другом поле — обычные данные", () => {
  expect(sameAt(["properties", "other"], [{ depthDays: 1 }], [{ depthDays: 2 }])).toBe(false);
  expect(sameAt(["properties", "ptz", "extraArchives"], [{ state: "a" }], [{ state: "b" }])).toBe(false);
  expect(sameAt(["properties", "depthDays"], 1, 2)).toBe(false);
});

test("поле правят, пока применяется прежняя правка, которая сняла ключ объекта: спора нет, а чужая правка видна", () => {
  const zone = ["properties", "zone"];
  const was = unit({ zone: { shape: "rect", name: "Въезд" } });
  const sent = { shape: "rect", name: null };
  editUnit(was, zone, sent);
  const end = startSending("u", [{ path: zone, from: was.properties["zone"], to: sent }]);
  editUnit(was, zone, { shape: "polygon", name: null });
  dropApplied("u", [{ path: zone, from: was.properties["zone"], to: sent }]);
  end();
  const d = must(drafts.getState().drafts["u"] ?? null);
  dropEdits("u");
  // Сервер ключ со значением null не хранит
  expect(plan(d, unit({ zone: { shape: "rect" } }, "2"))[0]).not.toHaveProperty("theirs");
  expect(plan(d, unit({ zone: { shape: "circle" } }, "3"))[0]).toHaveProperty("theirs");
});

test("другой поменял поле, которого ещё не правили, — правят то, что на экране", () => {
  const d = must(edit(undefined, unit({ port: 80, ip: "a" }), ["name"], "Новое"));
  const now = unit({ port: 90, ip: "a" }, "2");
  const back = must(edit(d, now, port, 80));
  expect(shown(now, back, port)).toBe(80);
  expect(plan(back, now).find((r) => r.path === port)).toEqual({ path: port, from: 90, to: 80 });
  expect(must(edit(back, now, port, 90)).edits).toHaveLength(1);
});

test("другой записал то же самое — менять нечего", () => {
  const d = must(edit(undefined, unit({ port: 80 }), port, 81));
  expect(plan(d, unit({ port: 81 }, "2"))).toEqual([]);
});

test("тело правки: вложенные поля вместе, снятое — null", () => {
  expect(
    toPatch([
      { path: ["name"], to: "Н" },
      { path: ["properties", "ptz", "a"], to: 1 },
      { path: ["properties", "ptz", "b"], to: undefined },
    ]),
  ).toEqual({ name: "Н", properties: { ptz: { a: 1, b: null } } });
});

test("указатель ошибки", () => {
  expect(pointerPath("/properties/a~1b")).toEqual(["properties", "a/b"]);
});

test("строки плана как в старой: имя и поля подключения — после правок объекта, ключи словаря — в его порядке", () => {
  const u = unit({ enabled: true, port: 80, keys: { a: "K1", b: "K2" } });
  let d = must(edit(undefined, u, ["name"], "Новое"));
  d = must(edit(d, u, port, 81));
  d = must(edit(d, u, ["properties", "enabled"], false));
  d = must(edit(d, u, ["properties", "keys", "c"], "K3"));
  d = must(edit(d, u, ["properties", "keys", "b"], undefined));
  const order = plan(d, u).map((r) => r.path.join("/"));
  expect(order).toEqual(["properties/enabled", "properties/keys/b", "properties/keys/c", "name", "properties/port"]);
});

test("поле-объект: ключ убрали — null, иначе сервер оставил бы его", () => {
  const path = ["properties", "schema"];
  const was = { a: { type: "string" }, b: { type: "string" } };
  const now = { a: { type: "string" } };
  expect(toPatch([{ path, from: was, to: now }])).toEqual({
    properties: { schema: { a: { type: "string" }, b: null } },
  });
});
