import { expect, test } from "vitest";
import type { Rule, Unit } from "../../core/api/gen/contract.schemas";
import { lineOf } from "./archiveCameras";
import { addRow, changeRow, rowsOf, toProps, withRule, type Context, type Props, type RecordMode } from "./recording";
import { recordArchives } from "./rules";
import {
  addHome,
  dropHome,
  homesNow,
  leftScope,
  moveHome,
  movesOf,
  onlyBackup,
  sortHomes,
  sourceOf,
} from "./serverCameras";

const cam = (properties: Props, name = "1"): Unit => ({
  uid: name,
  kind: "camera",
  name,
  parentId: null,
  version: "1",
  properties,
});
const line = (now: Props, draft: Props = now, name?: string) => lineOf(cam(now, name), draft, []);
const context = (modes: RecordMode[] = ["always", "motion", "replica"]): Context => ({
  hasEdge: true,
  mainStream: "main",
  isSource: () => true,
  modes: () => modes,
});
const A = { archiveId: "A", recordMode: "always", retentionDays: 45, stream: "sub", preRecordSec: 5 };
const B = { archiveId: "B", recordMode: "motion", retentionDays: 7 };

test("перенос меняет только хранилище: режим, срок, поток и предзапись остаются", () => {
  const x = line(A);
  expect(toProps(moveHome(x, "A", "C", context()), x.unit)).toMatchObject({ ...A, archiveId: "C" });
});
test("перенос одной записи не трогает другую", () => {
  const x = line({ ...A, extraArchives: [B] });
  expect(toProps(moveHome(x, "B", "C", context()), x.unit)).toMatchObject({
    ...A,
    extraArchives: [{ ...B, archiveId: "C" }],
  });
});
test("перенос в хранилище, куда камера уже пишет, ничего не меняет", () => {
  const x = line({ ...A, extraArchives: [B] });
  expect(moveHome(x, "A", "B", context())).toEqual(x.rows);
});
test("«Не пишет» и прежнее хранилище обратно — правки нет", () => {
  const x = line(A);
  const off = toProps(dropHome(x, "A", context()), x.unit);
  expect(off).toMatchObject({ archiveId: undefined, recordMode: "none" });
  const back = toProps(addHome(line(A, off), "A", context()), x.unit);
  for (const [key, value] of Object.entries(A)) expect(back[key]).toEqual(value);
});
test("дополнительное хранилище убрали и вернули — строки прежние", () => {
  const now = { ...A, extraArchives: [B] };
  const x = line(now);
  const off = toProps(dropHome(x, "B", context()), x.unit);
  expect(toProps(addHome(line(now, off), "B", context()), x.unit)["extraArchives"]).toEqual([B]);
});
test("новое хранилище берёт режим основного, а репликацию — нет", () => {
  expect(addHome(line({ ...A, recordMode: "motion" }), "C", context()).at(-1)).toMatchObject({
    archiveId: "C",
    recordMode: "motion",
    main: false,
  });
  expect(addHome(line({ ...A, recordMode: "replica" }), "C", context()).at(-1)?.recordMode).toBe("always");
});
test("хранилище «Только по правилу» остаётся основным, когда добавляют второе", () => {
  const unit = cam({ archiveId: "A", recordMode: "none" });
  const rows = addRow(rowsOf(unit.properties, unit), "B", context());
  expect(rows.map((r) => [r.archiveId, r.main])).toEqual([
    ["A", true],
    ["B", false],
  ]);
});
test("режим «Только по правилу» хранит хранилище и срок", () => {
  const x = line(A);
  expect(toProps(changeRow(x.rows, "A", { recordMode: "none" }, context()), x.unit)).toMatchObject({
    archiveId: "A",
    recordMode: "none",
    retentionDays: 45,
  });
  expect(homesNow(cam({ archiveId: "A", recordMode: "none" }))).toEqual(["A"]);
});
test("«Только по правилу» — последним и один раз; у хранилища с одним резервом его нет", () => {
  expect(withRule(["none", "always"])).toEqual(["always", "none"]);
  expect(withRule(["backup"])).toEqual(["backup"]);
});
test("черновик помнит, что было на месте нового хранилища", () => {
  const now = { ...A, extraArchives: [B] };
  expect(movesOf(line(now, { ...now, archiveId: "C" }))).toEqual({ was: new Map([["C", "A"]]), gone: [] });
  expect(movesOf(line(now, { ...now, extraArchives: [] }))).toEqual({ was: new Map(), gone: ["B"] });
});
test("сортировка: камеры без записи в конце, срок 0 — самый большой", () => {
  const lines = [
    line({}, {}, "нет"),
    line({ ...A, retentionDays: 0 }, undefined, "всегда"),
    line(A, A, "сорок пять"),
  ].map((x) => ({ ...x, row: x.rows[0] ?? null }));
  const words = { archive: String, mode: () => "", days: () => 30 };
  expect(sortHomes(lines, "ret", false, words).map((l) => l.unit.name)).toEqual(["сорок пять", "всегда", "нет"]);
  expect(sortHomes(lines, "ret", true, words).map((l) => l.unit.name)).toEqual(["всегда", "сорок пять", "нет"]);
});

const rule = (steps: unknown[]) => ({ triggers: [], steps }) as unknown as Rule;
const record = (uid: string, params: object) => ({
  action: "record",
  target: { include: [{ uid }], exclude: [] },
  params,
});
test("в какие хранилища пишет правило: названное и основное, по своей камере", () => {
  const all = rule([record("1", { archive: "B" }), record("1", {}), record("2", { archive: "C" })]);
  expect(recordArchives(all, "1", new Set(["1"]))).toEqual(["B", ""]);
});

const REPLICA = { archiveId: "B", recordMode: "replica", replicaFrom: "A", replicaOnDemand: true, stream: "sub" };
test("репликация из перенесённого хранилища идёт из нового, а вернули — правки нет", () => {
  const now = { ...A, extraArchives: [REPLICA] };
  const x = line(now);
  const moved = toProps(moveHome(x, "A", "C", context()), x.unit);
  expect(moved["extraArchives"]).toEqual([{ ...REPLICA, replicaFrom: "C" }]);
  expect(toProps(moveHome(line(now, moved), "C", "A", context()), x.unit)["extraArchives"]).toEqual([REPLICA]);
});
test("источник репликации убрали и вернули — правки нет", () => {
  const now = { ...A, extraArchives: [REPLICA] };
  const x = line(now);
  const off = toProps(dropHome(x, "A", context()), x.unit);
  const back = toProps(addHome(line(now, off), "A", context()), x.unit);
  expect(back).toMatchObject(A);
  expect(back["extraArchives"]).toEqual([REPLICA]);
});
test("действие под фильтром не задевает другое хранилище камеры", () => {
  const now = { ...A, extraArchives: [B] };
  const x = line(now);
  const dropped = line(now, toProps(dropHome(x, "A", context()), x.unit));
  expect(sourceOf(dropped, "A")).toBeNull();
  expect(leftScope(dropped, "A")).toBe(true);
  const moved = line(now, toProps(moveHome(x, "A", "C", context()), x.unit));
  expect(sourceOf(moved, "A")?.archiveId).toBe("C");
  expect(sourceOf(line(A), "Z")?.archiveId).toBe("A");
});
test("остался один резерв: запись остановится; новое хранилище — основное, с прежним сроком", () => {
  const K = { archiveId: "K", recordMode: "backup" };
  const now = { ...A, extraArchives: [K] };
  const x = line(now);
  const left = line(now, toProps(dropHome(x, "A", context()), x.unit));
  expect(onlyBackup(left)).toBe(true);
  expect(onlyBackup(x)).toBe(false);
  expect(toProps(addHome(left, "C", context()), x.unit)).toMatchObject({ ...A, archiveId: "C", extraArchives: [K] });
  expect(toProps(moveHome(left, "K", "C", context()), x.unit)).toMatchObject({
    ...A,
    archiveId: "C",
    extraArchives: [],
  });
});
