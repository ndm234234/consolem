import { describe, expect, test } from "vitest";
import {
  addRow,
  changeRow,
  dropRow,
  EDGE,
  rowsOf,
  sourcesOf,
  toProps,
  type Context,
  type RecordMode,
  type Row,
} from "./recording";

const context: Context = {
  hasEdge: false,
  mainStream: "main",
  isSource: (id) => id !== "backup",
  modes: (id) => (id === "backup" ? ["backup"] : ["always", "motion", "sched", "replica"]),
};
const unit = {
  properties: {
    archiveId: "a",
    recordMode: "always",
    retentionDays: 30,
    preRecordSec: 5,
    extraArchives: [
      { archiveId: "b", recordMode: "replica", stream: "main", replicaFrom: "a", state: "running", replicaLagSec: 420 },
      { archiveId: "backup", recordMode: "backup", stream: "main", retentionDays: 7 },
      { archiveId: "card", recordMode: "always", readOnly: true },
    ],
  },
  status: { observed: { recordState: "running" } },
};
const rows = rowsOf(unit.properties, unit);
const ids = (list: Row[]) => list.map((r) => `${r.archiveId}${r.main ? "*" : ""}`);

test("строки камеры: основное, дополнительные, только для чтения — последними", () => {
  expect(ids(rows)).toEqual(["a*", "b", "backup", "card"]);
  expect(rows[0]?.now.state).toBe("running");
  expect(rows[1]?.now.replicaLagSec).toBe(420);
  expect(rows[3]?.readOnly).toBe(true);
});

test("без правок свойства те же, что на сервере", () => {
  expect(toProps(rows, unit)).toMatchObject({
    archiveId: "a",
    retentionDays: 30,
    extraArchives: unit.properties.extraArchives,
  });
});

test("правка строки: состояние и строки только для чтения не пишутся", () => {
  const { extraArchives } = toProps(changeRow(rows, "backup", { retentionDays: 9 }, context), unit);
  expect(extraArchives).toEqual([
    { archiveId: "b", recordMode: "replica", stream: "main", replicaFrom: "a" },
    { archiveId: "backup", recordMode: "backup", stream: "main", retentionDays: 9 },
  ]);
});

describe("репликация", () => {
  test("источник не замыкает круг; встроенное хранилище — первым", () => {
    const [a, b] = rows;
    if (!a || !b) throw new Error("строк нет");
    expect(sourcesOf(rows, b, context)).toEqual(["a", "card"]);
    expect(sourcesOf(rows, a, context)).toEqual(["card"]);
    expect(sourcesOf(rows, b, { ...context, hasEdge: true })).toEqual([EDGE, "a", "card"]);
  });
  test("ушли с репликации — источника нет; пришли — источник и поток выбраны", () => {
    const always = changeRow(rows, "b", { recordMode: "always" }, context);
    expect(always[1]).not.toHaveProperty("replicaFrom");
    const sub = changeRow(always, "a", { stream: "sub" }, context);
    expect(changeRow(sub, "b", { recordMode: "replica" }, context)[1]).toMatchObject({
      replicaFrom: "a",
      stream: "sub",
    });
  });
});

test("привязать: первое — основным, дальше — дополнительными; резерв основным не бывает", () => {
  const first = addRow([], "x", context);
  expect(ids(first)).toEqual(["x*"]);
  expect(ids(addRow(first, "y", context))).toEqual(["x*", "y"]);
  expect(ids(addRow([], "backup", context))).toEqual(["backup"]);
});

test("отвязать основное: основным станет следующее, но не резерв", () => {
  const left = dropRow(rows, "a", context);
  expect(ids(left)).toEqual(["b*", "backup", "card"]);
  expect(left[0]).toMatchObject({ recordMode: "replica", preRecordSec: 5 });
  expect(toProps(left, unit)["retentionDays"]).toBeUndefined();
  const none = dropRow(left, "b", context);
  expect(toProps(none, unit)).toMatchObject({ archiveId: undefined, recordMode: "none" });
});

test("сменили хранилище на то, что не умеет режим, — режим сменился", () => {
  expect(changeRow(rows, "b", { archiveId: "backup2" }, { ...context, modes: () => ["sched"] })[1]?.recordMode).toBe(
    "sched",
  );
});

test("режимы основной и дополнительной строки различаются — новое хранилище берёт свои", () => {
  const own = { ...context, modes: (_: string, main?: boolean): RecordMode[] => (main ? ["sched"] : ["motion"]) };
  const main = addRow([], "a", own);
  expect(main[0]).toMatchObject({ main: true, recordMode: "sched" });
  expect(addRow(main, "b", own)[1]).toMatchObject({ main: false, recordMode: "motion" });
});
