import { describe, expect, test } from "vitest";
import type { MyRights, Unit, UnitDenial, UnitKind } from "../api/gen/contract.schemas";
import {
  allowed,
  closedOperations,
  deniesField,
  kindFor,
  managesRights,
  pathDenial,
  showsApp,
  showsSlice,
  systemFor,
} from "./rights";
import type { System } from "./system";

const me = (feat: string[], ur: MyRights["ur"] = "NO", admin = false): MyRights => ({ admin, feat, ur });
const CAPS = ["create", "rename", "delete", "move", "folders", "bulkSet"];
const kind = (profile: string) => ({ kind: "k", implements: [profile], capabilities: CAPS }) as unknown as UnitKind;
const unit = (...denied: UnitDenial[]) => ({ kind: "k", denied }) as Pick<Unit, "kind" | "denied">;

test("система прав не называет или вошёл администратор — закрытого нет", () => {
  for (const rights of [undefined, me([], "NO", true)]) {
    expect(allowed(rights, "EXPORT")).toBe(true);
    expect(managesRights(rights, "ALL")).toBe(true);
    expect(["hw", "rules", "acc", "exp", "log", "opt"].every((id) => showsApp(rights, id))).toBe(true);
    expect([...closedOperations(rights)]).toEqual([]);
    expect(kindFor(rights, kind("core.folder/1")).capabilities).toEqual(CAPS);
  }
});

describe("разделы и операции", () => {
  test("раздел открывает любая из его функций, без входа в консоль разделов нет", () => {
    expect(showsApp(me(["WEB_UI_LOGIN", "DETECTORS_SETUP"]), "hw")).toBe(true);
    expect(showsApp(me(["WEB_UI_LOGIN"]), "hw")).toBe(false);
    expect(showsApp(me(["DETECTORS_SETUP"]), "hw")).toBe(false);
    expect(showsApp(me(["WEB_UI_LOGIN"], "DEV"), "acc")).toBe(true);
    expect(showsSlice(me(["DETECTORS_SETUP"]), "det")).toBe(true);
    expect(showsSlice(me(["DETECTORS_SETUP"]), "arch")).toBe(false);
  });
  test("расписания ведёт «Настройки системы», правила — «Настройка автоматизации»", () => {
    const rules = closedOperations(me(["PROGRAMMING_SETUP"], "DEV"));
    for (const op of ["createSchedule", "putSchedule", "deleteSchedule", "createDayGroup", "putDayGroup"])
      expect(rules.has(op)).toBe(true);
    expect(rules.has("createRule")).toBe(false);
    expect(rules.has("patchAccessPolicy")).toBe(true);
    const settings = closedOperations(me(["SETTINGS_SETUP"], "ALL"));
    expect([settings.has("createSchedule"), settings.has("createRule")]).toEqual([false, true]);
    expect(settings.has("patchAccessPolicy")).toBe(false);
  });
});

test("действия вида открывает его функция; сервер — две; папки ведёт администратор", () => {
  const left = (feat: string, profile: string) => kindFor(me([feat]), kind(profile)).capabilities;
  expect(left("DEVICES_SETUP", "vms.camera/1")).toEqual(["create", "rename", "delete", "move", "bulkSet"]);
  expect(left("DEVICES_SETUP", "vms.detector/1")).toEqual([]);
  expect(left("PROGRAMMING_SETUP", "core.task/1")).toContain("create");
  expect(left("DEVICES_SETUP", "core.task/1")).toEqual([]);
  expect(left("DEVICES_SETUP", "vms.server/1")).toEqual(["rename", "bulkSet"]);
  expect(left("DOMAIN_MANAGING_OPS", "vms.server/1")).toEqual(["create", "delete", "move"]);
  expect(left("DEVICES_SETUP", "core.folder/1")).toEqual([]);
});

describe("запрет объекта", () => {
  const whole: UnitDenial = { ability: "edit", feature: "DEVICES_SETUP" };
  const except: UnitDenial = { ...whole, except: ["recordMode"] };
  const part: UnitDenial = { ability: "edit", feature: "ARCHIVES_SETUP", fields: ["recordMode"] };

  test("поле: весь объект, всё кроме записи, только запись", () => {
    const denies = (d: UnitDenial) => [deniesField(unit(d), "fps"), deniesField(unit(d), "recordMode")];
    expect(denies(whole)).toEqual([true, true]);
    expect(denies(except)).toEqual([true, false]);
    expect(denies(part)).toEqual([false, true]);
    expect(deniesField({}, "fps")).toBe(false);
  });
  test("место правки: имя, свойство, папки — свой запрет", () => {
    expect(pathDenial(unit(except), ["name"])).toBe(except);
    expect(pathDenial(unit(except), ["properties", "recordMode"])).toBeUndefined();
    expect(pathDenial(unit(part), ["properties", "recordMode"])).toBe(part);
    expect(pathDenial(unit(part), ["name"])).toBeUndefined();
    const folders: UnitDenial = { ability: "folders" };
    expect(pathDenial(unit(folders), ["folders"])).toBe(folders);
    expect(pathDenial(unit(folders), ["name"])).toBeUndefined();
    expect(pathDenial({}, ["name"])).toBeUndefined();
  });
  test("карточка: правка закрыта, вкладку с записью except открывает, команды — по своему запрету", () => {
    const kinds = new Map([
      ["k", { ...kind("vms.camera/1"), actions: [{ id: "a" }, { id: "b" }] } as unknown as UnitKind],
    ]);
    const system = { kinds, can: () => true, allows: () => false } as unknown as System;
    const at = unit(except, { ability: "action:a" });
    const card = systemFor(system, at);
    expect([card.can("patchUnit"), systemFor(system, at, true).can("patchUnit")]).toEqual([false, true]);
    expect(card.kinds.get("k")?.actions?.map((a) => a.id)).toEqual(["b"]);
    expect(card.kinds.get("k")?.capabilities).not.toContain("rename");
    expect(systemFor(system, unit())).toBe(system);
  });
});
