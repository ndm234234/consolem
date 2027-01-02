import { expect, test } from "vitest";
import type { AppSection, KindsList, MyRights, TreeLayout, UnitKind } from "../api/gen/contract.schemas";
import { appPlace, buildSystem, treeAt } from "./system";

const layout = (id: string) => ({ id, label: { text: id }, place: [{ by: "area" }] }) as unknown as TreeLayout;
const LAYOUTS = ["folders", "servers", "x.models", "x.screens"].map(layout);
const kind = (code: string, profile: string) =>
  ({ kind: code, implements: [profile], parents: [], schema: {} }) as unknown as UnitKind;
const KINDS = [kind("domain", "core.domain/1"), kind("server", "vms.server/1")];

function build(sections: AppSection[], rights?: MyRights) {
  const operations = ["listKinds", "listUnits", "getTreeChildren", "listJournal", "openSectionSetupUi"];
  const reference = {
    capabilities: { operations, features: [], sections },
    limits: { selectMax: 10 },
    ruleControls: [],
  };
  const list = { items: KINDS, layouts: LAYOUTS } as unknown as KindsList;
  return buildSystem(reference as unknown as Parameters<typeof buildSystem>[0], list, false, rights);
}
const shown = (...args: Parameters<typeof build>) => {
  const { apps, trees } = build(...args);
  return { apps: apps.map((a) => a.id), trees: trees.map((t) => [t.id, ...t.slices]) };
};
const MODELS: AppSection = { id: "x.models", layouts: ["x.models"] };

test("раскладок не назвал никто: всё в «Оборудовании»", () => {
  expect(shown([{ id: "objects" }, { id: "journal" }])).toEqual({
    apps: ["hw", "log"],
    trees: [["hw", "all", "srv", "lay:x.models", "lay:x.screens"]],
  });
});

test("раздел с раскладками забирает их у «Оборудования»; порядок — системы", () => {
  expect(shown([MODELS, { id: "objects" }])).toEqual({
    apps: ["sec:x.models", "hw"],
    trees: [
      ["sec:x.models", "lay:x.models"],
      ["hw", "all", "srv", "lay:x.screens"],
    ],
  });
});

test("«Оборудование» со своим списком показывает только названное, в его порядке", () => {
  expect(shown([{ id: "objects", layouts: ["x.screens", "folders"] }]).trees).toEqual([["hw", "lay:x.screens", "all"]]);
});

test("ошибки объявления: дважды названа, незнакомая, вместе со страницей, у раздела со своим экраном", () => {
  const twice = shown([MODELS, { id: "x.again", layouts: ["x.models", "x.screens"] }]);
  expect(twice.trees).toEqual([
    ["sec:x.models", "lay:x.models"],
    ["sec:x.again", "lay:x.screens"],
  ]);
  expect(shown([{ id: "x.none", layouts: ["x.nothing"] }, { id: "journal" }]).apps).toEqual(["log"]);
  const page = shown([{ ...MODELS, setupUi: { mode: "iframe" } }, { id: "objects" }]);
  expect([page.apps, page.trees.length]).toEqual([["sec:x.models", "hw"], 1]);
  expect(page.trees[0]).toContain("lay:x.models");
  expect(shown([{ id: "journal", layouts: ["x.models"] }, { id: "objects" }]).trees[0]).toContain("lay:x.models");
});

test("«Оборудованию» ничего не осталось — его нет; разделов может не быть вовсе", () => {
  const all = { id: "x.all", layouts: LAYOUTS.map((l) => l.id) };
  expect(shown([all, { id: "objects" }]).apps).toEqual(["sec:x.all"]);
  expect(shown([])).toEqual({ apps: [], trees: [] });
});

test("права: раздел виден, если виден хотя бы один его срез", () => {
  const rights = (feat: string): MyRights => ({ admin: false, feat: ["WEB_UI_LOGIN", feat], ur: "NO" });
  expect(shown([MODELS, { id: "objects" }], rights("DETECTORS_SETUP")).apps).toEqual([]);
  expect(shown([MODELS, { id: "objects" }], rights("DEVICES_SETUP")).apps).toEqual(["sec:x.models", "hw"]);
});

test("раздел места называет раскладка: «Оборудование» по папкам и по серверам — в разных разделах", () => {
  const system = build([{ id: "x.f", layouts: ["folders"] }, { id: "x.s", layouts: ["servers"] }, MODELS]);
  const at = (place: Parameters<typeof treeAt>[1]) => treeAt(system, place)?.id;
  expect(at({ slice: "all", group: "server" })).toBe("sec:x.s");
  expect(at({ slice: "all", group: "folder", tree: "sec:x.s" })).toBe("sec:x.f");
  expect(at({ slice: "all", tree: "sec:x.s" })).toBe("sec:x.s");
  expect(at({ tree: "sec:x.models" })).toBe("sec:x.models");
  expect(at({})).toBe("sec:x.f");
});

test("место раздела: раздел называют, только если деревьев несколько", () => {
  expect(appPlace(build([{ id: "objects" }]), "hw")).toEqual({ app: "hw" });
  expect(appPlace(build([MODELS]), "sec:x.models")).toEqual({ app: "hw" });
  const two = build([MODELS, { id: "objects" }, { id: "journal" }]);
  expect(appPlace(two, "sec:x.models")).toEqual({ app: "hw", tree: "sec:x.models", slice: "lay:x.models" });
  expect(appPlace(two, "log")).toEqual({ app: "log" });
});
