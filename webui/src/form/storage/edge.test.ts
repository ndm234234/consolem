import { describe, expect, test } from "vitest";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { edgeState, gapsUnknown, overviewState, replicationOf, statusOf } from "./edge";

const edge = (replication: unknown, replicationStatus?: unknown): Unit => ({
  uid: "e",
  kind: "storage",
  name: "",
  parentId: "nvr",
  version: "1",
  properties: { replication },
  status: { link: "online", observed: { replicationStatus: replicationStatus as never } },
});

test("чего в настройке нет — по умолчанию", () => {
  expect(replicationOf(undefined)).toEqual({
    all: false,
    archiveId: null,
    speedLimitMbps: 0,
    frameSkip: "none",
    excluded: [],
  });
});

test("состояние камеры регистратора — своё, её пропуски — тоже", () => {
  const status = {
    state: "waiting",
    gaps: [{ cameraId: "b", from: "", to: "", result: "lost" }],
    cameras: [{ cameraId: "a", state: "ok", gaps: [] }],
  };
  expect(statusOf(edge({}, status), "a")).toMatchObject({ state: "ok", gaps: [] });
  expect(statusOf(edge({}, status))).toMatchObject({ state: "waiting", gaps: [{ result: "lost" }] });
  expect(statusOf(edge({}))).toBeNull();
});

test("репликация выключена, но правило забирает — ждёт запуска", () => {
  expect(edgeState({ state: "off", gaps: [] }, 1)).toBe("planned");
  expect(edgeState({ state: "off", gaps: [] }, 0)).toBeNull();
});

test("нет gaps — история пропусков неизвестна, [] — пропусков нет", () => {
  const all = { mode: "all" };
  expect(statusOf(edge(all, { state: "ok" }))?.gaps).toBeUndefined();
  expect(gapsUnknown(edge(all, { state: "ok" }), "a", false, 0)).toBe(true);
  expect(gapsUnknown(edge(all, { state: "ok", gaps: [] }), "a", false, 0)).toBe(false);
  expect(gapsUnknown(edge({}, { state: "off" }), "a", false, 0)).toBe(false);
  expect(overviewState(edge(all, { state: "ok" }), "a", false, 0)).toBe("ok");
  const nvr = { state: "ok", gaps: [], cameras: [{ cameraId: "a", state: "ok" }] };
  expect(gapsUnknown(edge(all, nvr), "a", true, 0)).toBe(true);
});

describe("общий список", () => {
  test("потерянные записи важнее состояния", () => {
    const lost = { state: "ok", gaps: [{ from: "", to: "", result: "lost" }] };
    expect(overviewState(edge({ mode: "all" }, lost), "a", false, 0)).toBe("lost");
  });
  test("исключённая камера регистратора", () => {
    const of = edge({ mode: "all", excludedCameras: ["a"] }, { state: "ok", gaps: [] });
    expect(overviewState(of, "a", true, 0)).toBe("out");
    expect(overviewState(of, "b", true, 0)).toBe("ok");
  });
});
