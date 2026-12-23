import { describe, expect, test } from "vitest";
import type { UnitKind } from "../../core/api/gen/contract.schemas";
import { bulkRows, NO_BULK, NONE } from "./bulk";
import { modelFields, newDevice, vendorsOf, type Device } from "./device";
import { planIssues } from "./issues";
import type { PlanRow } from "./store";
import { toUnit } from "./toUnit";

const text = { type: "string" };
const hidden = { type: "integer", "x-hidden": true, "x-transient": true };
const schema = {
  type: "object",
  properties: {
    ...Object.fromEntries(
      ["ip", "login", "password", "model", "identifier", "short", "serverId", "archiveId", "recordMode", "rtspUrl"].map(
        (name) => [name, text],
      ),
    ),
    vendor: { type: "string", examples: ["Hikvision", "RTSP"] },
    port: { type: "integer" },
    enabled: { type: "boolean" },
    channels: hidden,
    wash: { type: "string", "x-hidden": true },
  },
  allOf: [
    {
      if: { properties: { vendor: { const: "RTSP" } }, required: ["vendor"] },
      then: { properties: { channels: { "x-hidden": false, default: 1 }, ip: { "x-hidden": true } } },
    },
    {
      if: { properties: { model: { const: "RTSP с омывателем" } }, required: ["model"] },
      then: {
        properties: { wash: { "x-hidden": false, "x-ui-tab": { key: "tab.camera.ptz", text: "PTZ", lang: "ru" } } },
      },
    },
  ],
};
const kind = (code: string, profile: string, parents: (string | null)[]): UnitKind => ({
  kind: code,
  label: { key: code, text: code, lang: "ru" },
  implements: [profile],
  capabilities: ["create"],
  parents: [],
  createParents: parents,
  schema,
});
const system = {
  can: () => true,
  kinds: new Map(
    [
      kind("camera", "vms.camera/1", [null, "ipsrv"]),
      kind("ipsrv", "", [null]),
      kind("det", "vms.detector/1", ["camera"]),
      kind("stream", "vms.stream/1", ["camera"]),
    ].map((k) => [k.kind, k]),
  ),
};
const camera = (some: Partial<Device> = {}) =>
  newDevice({ vendor: "Hikvision", model: "X", ip: "10.0.0.1", login: "a", password: "b", ...some });
const row = (id: string, some: Partial<Device> = {}): PlanRow => ({
  id,
  source: "hand",
  serverId: "s1",
  domainId: "d",
  device: camera(some),
});
const names = { channel: (n: number) => `К${n}`, input: (n: number) => `В${n}`, stream: (n: number) => `П${n}` };
const unit = (d: Device) => toUnit(system, d, { serverId: "s1", domainId: "d" }, names);

test("производители: список вида и те, чьи модели знает его схема", () => {
  const branch = (vendor: string) => ({ if: { properties: { vendor: { const: vendor } } }, then: {} });
  const acfa = {
    ...kind("acfa", "vms.acs/1", [null]),
    schema: { type: "object", properties: { vendor: { type: "string" } }, allOf: [branch("RISCO"), branch("MQTT")] },
  };
  const kinds = new Map([...system.kinds, ["acfa", acfa]]);
  expect(vendorsOf({ ...system, kinds }, "acfa")).toEqual(["RISCO", "MQTT"]);
  expect(vendorsOf(system, "camera")).toEqual(["Hikvision", "RTSP"]);
});

describe("объект из строки плана", () => {
  test("запись по движению приносит детектор", () => {
    const made = unit(camera({ archive: "a1", record: "motion", password: " b " }));
    expect(made).toMatchObject({
      kind: "camera",
      domainId: "d",
      properties: { ip: "10.0.0.1", port: 80, password: " b ", serverId: "s1", archiveId: "a1", recordMode: "motion" },
      children: [{ kind: "det" }],
    });
  });
  test("без логина — выключена; лишних свойств нет", () => {
    const { properties } = unit(camera({ login: "", password: "", azimuth: "5" }));
    expect(properties).toMatchObject({ enabled: false });
    expect(properties).not.toHaveProperty("azimuth");
  });
  test("RTSP: первый адрес — камера, остальные — потоки", () => {
    const made = unit(camera({ vendor: "RTSP", rtsp: "rtsp://a; rtsp://b" }));
    expect(made.properties).toMatchObject({ rtspUrl: "rtsp://a" });
    expect(made.properties).not.toHaveProperty("ip");
    expect(made.children).toEqual([{ kind: "stream", name: "П2", properties: { rtspUrl: "rtsp://b" } }]);
  });
  test("RTSP с каналами — IP-сервер и камеры", () => {
    const made = unit(
      camera({ vendor: "RTSP", rtsp: "rtsp://x/{ch}", values: { channels: 2 }, channelUrls: { 2: "rtsp://y" } }),
    );
    expect(made).toMatchObject({ kind: "ipsrv", properties: { model: "2_channel_device" } });
    expect(made.children?.map((c) => [c.name, c.properties["rtspUrl"]])).toEqual([
      ["К1", "rtsp://x/1"],
      ["К2", "rtsp://y"],
    ]);
  });
});

test("ошибки и предупреждения плана", () => {
  const rows = [
    row("ok", { archive: "a" }),
    row("same", { ip: "10.0.0.1" }),
    row("taken", { ip: "10.0.0.2" }),
    row("noLogin", { ip: "10.0.0.3", login: "", password: "" }),
    row("vendor", { ip: "10.0.0.4", vendor: "Кто" }),
    row("bad", { ip: "10.0.0.400", identifier: "7" }),
    row("id", { ip: "10.0.0.6", identifier: "7", model: "" }),
    { ...row("offline", { ip: "10.0.0.7" }), serverId: "s2" },
  ];
  const found = planIssues(system, rows, {
    offline: new Set(["s2"]),
    schedules: new Set(),
    taken: new Set(["10.0.0.2:80"]),
    ids: new Set(),
    sips: [],
  });
  expect(Object.fromEntries([...found].map(([id, list]) => [id, list.map((i) => i.key)]))).toEqual({
    ok: [],
    same: ["add.err.addressTwice"],
    taken: ["add.err.addressTaken"],
    noLogin: ["add.warn.both", "add.warn.archive"],
    vendor: ["add.err.vendorUnknown"],
    bad: ["add.err.ip", "add.err.identifierTwice"],
    id: ["add.err.model", "add.err.identifierTwice"],
    offline: ["add.err.offline"],
  });
});

describe("задать отмеченным", () => {
  const world = { system, reaches: (s: string, a: string) => a === `${s}-a`, busy: new Set(["8"]), type: () => "" };
  test("адреса и ID идут по порядку, адрес найденного в сети не меняется", () => {
    const rows = [row("1"), { ...row("2"), source: "net" as const }, row("3")];
    const next = [...bulkRows(rows, { ...NO_BULK, firstIp: "10.5.0.9", firstId: "7" }, world).values()];
    expect(next.map((r) => [r.device?.ip, r.device?.identifier])).toEqual([
      ["10.5.0.9", "7"],
      ["10.0.0.1", "9"],
      ["10.5.0.10", "10"],
    ]);
  });
  test("хранилище, которого сервер не видит, не ставится", () => {
    const rows = [row("1", { archive: "s1-a", record: "always" })];
    const device = (bulk: object) => bulkRows(rows, { ...NO_BULK, ...bulk }, world).get("1")?.device;
    expect(device({ archive: "s9-a" })).toMatchObject({ archive: "s1-a", record: "always" });
    expect(device({ server: "s2" })).toMatchObject({ archive: "", record: "none" });
    expect(device({ archive: NONE })).toMatchObject({ archive: "", record: "none" });
  });
});

test("параметры модели: что создать — да, команды пресетов — нет: их задают у готовой камеры", () => {
  const device = camera({ vendor: "RTSP", model: "RTSP с омывателем" });
  expect(modelFields(system, device).map(([name]) => name)).toEqual(["channels"]);
});
