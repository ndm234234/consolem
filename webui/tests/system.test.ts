import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import type { KindsList, Reference } from "../src/core/api/gen/contract.schemas.ts";
import { buildSystem, groupsOf, type System } from "../src/core/kinds/system.ts";

// Настоящие наборы встроенного сервера: VMS целиком, VMS без части возможностей, система без VMS
interface Fixture {
  reference: Reference;
  kinds: KindsList["items"];
  layouts: KindsList["layouts"];
}
function load(name: string, edit?: (f: Fixture) => void): System {
  const file = path.resolve(import.meta.dirname, `../../api/fixtures/${name}.json`);
  const fixture = JSON.parse(fs.readFileSync(file, "utf8")) as Fixture;
  edit?.(fixture);
  return buildSystem(fixture.reference, { items: fixture.kinds, layouts: fixture.layouts });
}
const apps = (s: System) => s.apps.map((a) => a.id);

test("demo: все разделы и срезы", () => {
  const s = load("demo");
  expect(apps(s)).toEqual(["hw", "rules", "acc", "sys", "exp", "log", "learn"]);
  expect(s.slices).toEqual(["all", "cam", "acfa", "srv", "arch", "det"]);
  expect(s.can("patchUnit")).toBe(true);
  expect(groupsOf("det", s.layouts, s.kinds)).toEqual(["kind", "folder"]);
});

test("one-domain: только то, что объявлено", () => {
  const s = load("one-domain");
  const all = load("demo");
  expect(all.can("getExportGrant") && all.kinds.has("ipsrv")).toBe(true);
  expect(s.kinds.has("ipsrv")).toBe(false);
  expect(s.can("noSuchOperation")).toBe(false);
});

test("поле, которое живёт с возможностью: без неё его нет в схеме вида", () => {
  const has = (s: System, kind: string, name: string) =>
    Object.hasOwn(s.kinds.get(kind)?.schema["properties"] ?? {}, name);
  const without = (feature: string) =>
    load("demo", ({ reference }) => {
      reference.capabilities.features = reference.capabilities.features.filter((f) => f !== feature);
    });
  for (const [feature, kind, name] of [
    ["archiveEncryption", "archive.local", "encrypted"],
    ["serverRoles", "server", "role"],
    ["serverNetwork", "server", "gateway"],
  ] as const) {
    expect(has(load("demo"), kind, name), `${feature}: есть`).toBe(true);
    expect(has(without(feature), kind, name), `${feature}: нет`).toBe(false);
    expect(has(without(feature), kind, "enabled"), "остальные поля на месте").toBe(has(load("demo"), kind, "enabled"));
  }
  // Своё поле тома с тем же именем живёт без возможности хранилища
  expect(has(without("archiveEncryption"), "volume", "encrypted")).toBe(true);
});

describe("agents: система без VMS", () => {
  const s = load("agents");
  test("разделы — в порядке системы, со своей страницей", () => {
    expect(apps(s)).toEqual(["hw", "rules", "acc", "log", "sec:agent.queue"]);
    expect(s.apps[0]?.label?.text).toBe("Агенты");
  });
  test("срезы — её раскладки, срезов VMS нет", () => {
    expect(s.slices).toEqual(["all", "lay:agent.pipelines", "lay:agent.models"]);
    expect(groupsOf("all", s.layouts, s.kinds)).toEqual(["folder"]);
  });
});

test("незнакомый раздел без страницы пропущен, с незнакомым протоколом — тоже", () => {
  const s = load("agents", ({ reference }) => {
    const { sections } = reference.capabilities;
    sections.push({ id: "x.plain" }, { id: "x.next", setupUi: { mode: "iframe", protocol: "setup/9" } });
  });
  expect(apps(s)).not.toContain("sec:x.plain");
  expect(apps(s)).not.toContain("sec:x.next");
});

test("раздел без своих операций не виден", () => {
  const s = load("demo", ({ reference }) => {
    const c = reference.capabilities;
    c.operations = c.operations.filter((op) => op !== "listRules");
  });
  expect(apps(s)).not.toContain("rules");
});

test("раскладка servers без vms.server/1 — обычная раскладка", () => {
  const s = load("demo", (f) => {
    for (const k of f.kinds) k.implements = k.implements?.filter((p) => p !== "vms.server/1") ?? [];
  });
  expect(s.slices).not.toContain("srv");
  expect(s.slices).toContain("lay:servers");
});

test("предел выбора 0 не зацикливает деление на части", () => {
  const s = load("demo", ({ reference }) => {
    reference.limits.selectMax = 0;
  });
  expect(s.limits.selectMax).toBe(1);
});

describe("группы возможностей: целиком или никак", () => {
  const without = (...drop: string[]) =>
    load("demo", ({ reference: { capabilities: c } }) => {
      c.operations = c.operations.filter((op) => !drop.includes(op));
      c.features = c.features.filter((f) => !drop.includes(f));
    });
  const MODES = ["getModes", "getModeCurrent", "putModes", "setModeCurrent"];

  test("в наборе demo все группы есть", () => {
    const s = load("demo");
    expect([...MODES, "createSchedule", "createDayGroup", "assistTurn"].filter((op) => !s.can(op))).toEqual([]);
    expect(s.feature("assist")).toBe(true);
  });
  test.each(["listRules", "getModes", "getModeCurrent"])("режимов без %s нет", (op) => {
    const s = without(op);
    expect(MODES.filter(s.can)).toEqual([]);
    expect(s.can("listSchedules")).toBe(true);
  });
  test("режимы только для чтения", () => {
    const s = without("putModes", "setModeCurrent");
    expect(MODES.filter(s.can)).toEqual(["getModes", "getModeCurrent"]);
  });
  test("расписания и особые дни — без своего списка их нет, режимы остаются", () => {
    const s = without("listSchedules", "listDayGroups");
    expect(["createSchedule", "putSchedule", "createDayGroup", "putDayGroup"].filter(s.can)).toEqual([]);
    expect(s.can("getModes")).toBe(true);
  });
  // Группы 0.90.0: без одной операции нет всей группы, соседние остаются
  test.each([
    ["getExportReference", ["createExport", "listExports", "getExport", "checkExport"]],
    ["stopDiscovery", ["startDiscovery", "getDiscovery"]],
    ["deleteUnitPtz", ["putUnitPtz"]],
    ["getUnitTimeline", ["getUnitPlayback", "getUnitRecordingDays", "fetchUnitArchive"]],
    ["listAccessUsers", ["getAccess", "applyAccess", "listRoleObjects"]],
  ])("без %s группы нет", (op, gone) => {
    const s = without(op);
    expect(gone.filter(s.can)).toEqual([]);
    expect(s.can("listRules")).toBe(true);
  });
  test.each(["assist", "assistTurn"])("ассистента без %s нет", (code) => {
    const s = without(code);
    expect([s.feature("assist"), s.can("assistTurn")]).toEqual([false, false]);
  });
});

test("свойства правила: списка нет — есть все, есть список — только названные", () => {
  expect(load("demo").ruleField("logOnly")).toBe(true);
  const s = load("demo", ({ reference }) => {
    reference.ruleFields = ["mute"];
  });
  expect([s.ruleField("mute"), s.ruleField("logOnly")]).toEqual([true, false]);
});
