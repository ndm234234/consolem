import { describe, expect, it } from "vitest";
import type { Unit, UnitKind } from "../../core/api/gen/contract.schemas";
import type { System } from "../../core/kinds/system";
import type { NodeRow, Row } from "../rows";
import { nextFolders, pickMovable, placeRefusal, sourcesOf, targetRow } from "./place";

const kind = (name: string, profile: string, capabilities: string[] = []) =>
  [name, { kind: name, implements: [profile], capabilities, createParents: [] }] as const;
const system = {
  kinds: new Map([
    kind("domain", "core.domain/1"),
    kind("folder", "core.folder/1", ["move"]),
    kind("camera", "vms.camera/1", ["folders"]),
    kind("server", "vms.server/1"),
  ]) as unknown as ReadonlyMap<string, UnitKind>,
  can: () => true,
} as unknown as Pick<System, "kinds" | "can">;

const row = (key: string, nodeKind: string): NodeRow => {
  const parts = key.split("/");
  const parent = parts.slice(0, -1).join("/");
  return {
    type: "node",
    key,
    level: parts.length - 2,
    parentKey: parent || null,
    expandable: false,
    open: false,
    count: undefined,
    node: { id: parts.at(-1) ?? "", kind: nodeKind, name: key, parentId: null, hasChildren: false },
  };
};
// Домен: папка А (камеры c1, c2), папка Б (камера c1), камера вне папок
const rows: Row[] = [
  row("/d", "domain"),
  row("/d/a", "folder"),
  row("/d/a/c1", "camera"),
  row("/d/a/c2", "camera"),
  row("/d/b", "folder"),
  row("/d/b/c1", "camera"),
  row("/d/nofolder:d", "nofolder"),
  row("/d/nofolder:d/c3", "camera"),
];
const at = (key: string) => rows.find((r) => r.key === key) as NodeRow;
const unit = { uid: "c1", kind: "camera", parentId: null, domainId: "d" } as Unit;
const folder = { uid: "a", kind: "folder", parentId: null, domainId: "d" } as Unit;

/** Папка sub лежит в папке a */
const PATHS: Record<string, string[]> = { sub: ["a", "sub"] };

describe("перенос мышью", () => {
  it("объект внутри папки отдаёт перенос своей папке, домен и папка — принимают сами", () => {
    const to = (key: string) => targetRow(system, rows, at(key))?.key;
    expect(to("/d/a/c2")).toBe("/d/a");
    expect(to("/d/nofolder:d/c3")).toBe("/d/nofolder:d");
    expect(to("/d/b")).toBe("/d/b");
    expect(to("/d")).toBe("/d");
  });

  it("убирает из папки строки, которую тянут", () => {
    const from = sourcesOf(system, rows, at("/d/b/c1"), [{ uid: "c1", folders: ["a", "b"] }]);
    expect(from.get("c1")).toBe("b");
  });

  it("другие отмеченные: та же папка, иначе папка видимой строки, иначе единственная, иначе ни из какой", () => {
    const from = sourcesOf(system, rows, at("/d/b/c1"), [
      { uid: "c1", folders: ["a", "b"] },
      { uid: "both", folders: ["x", "b"] },
      { uid: "c2", folders: ["a", "x"] },
      { uid: "one", folders: ["x"] },
      { uid: "hidden", folders: ["x", "y"] },
    ]);
    expect([...from]).toEqual([
      ["c1", "b"],
      ["both", "b"],
      ["c2", "a"],
      ["one", "x"],
      ["hidden", null],
    ]);
  });

  it("список папок после переноса", () => {
    expect(nextFolders(["a", "c"], "a", "b", false)).toEqual(["c", "b"]);
    expect(nextFolders(["a", "c"], "a", "b", true)).toEqual(["a", "c", "b"]);
    expect(nextFolders(["a", "b"], "a", "b", false)).toEqual(["b"]);
    expect(nextFolders(["a", "c"], null, "b", false)).toEqual(["a", "c", "b"]);
    expect(nextFolders(["a", "c"], "a", null, false)).toEqual([]);
  });

  it("куда нельзя — то же, что у «Вставить сюда»", () => {
    const place = (id: string, nodeKind: string, domainId = "d") => ({ id, kind: nodeKind, domainId });
    expect(placeRefusal(system, unit, place("b", "folder"))).toBeNull();
    expect(placeRefusal(system, unit, place("d", "domain"))).toBe("tree.menu.onlyFolder");
    expect(placeRefusal(system, unit, place("b", "folder", "e"))).toBe("tree.cut.other");
    expect(placeRefusal(system, folder, place("a", "folder"))).toBe("tree.cut.self");
    expect(placeRefusal(system, folder, place("d", "domain"))).toBe("tree.cut.root");
    expect(placeRefusal(system, folder, place("e", "domain", "e"))).toBe("tree.cut.other");
    expect(placeRefusal(system, folder, place("s", "server"))).toBe("tree.cut.onlyPlace");
  });

  it("папку нельзя положить в себя: по плану и на сервере — разные причины", () => {
    const place = (path: string[], onServer: string[]) => ({
      id: "sub",
      kind: "folder",
      domainId: "d",
      path,
      onServer,
    });
    expect(placeRefusal(system, folder, place(["x", "sub"], ["x", "sub"]))).toBeNull();
    expect(placeRefusal(system, folder, place(["a", "sub"], ["a", "sub"]))).toBe("tree.cut.self");
    expect(placeRefusal(system, folder, place(["a", "sub"], ["x", "sub"]))).toBe("tree.cut.self");
    expect(placeRefusal(system, folder, place(["x", "sub"], ["a", "sub"]))).toBe("tree.move.applyFirst");
  });

  it("папку переносят одну и отдельно от объектов", () => {
    const pick = (units: Unit[], grabbed: string) => pickMovable(system, units, grabbed, (id) => PATHS[id] ?? [id]);
    expect(pick([folder], "a")).toMatchObject({ folder: true });
    expect(pick([folder, unit], "c1")).toEqual({ refusal: "tree.drag.mixed" });
    expect(pick([unit], "c1")).toMatchObject({ folder: false });
    expect(pick([{ ...unit, kind: "server" }], "c1")).toEqual({ refusal: "tree.drag.what" });
    // Тянут то, что в папки не входит, а отмечены и объекты папок
    expect(pick([{ ...unit, uid: "s", kind: "server" }, unit], "s")).toEqual({ refusal: "tree.drag.what" });
  });

  it("отмеченная папка везёт своё содержимое, лишнее в выборе — отказ", () => {
    const pick = (units: Unit[], grabbed: string) => pickMovable(system, units, grabbed, (id) => PATHS[id] ?? [id]);
    const inside = { ...unit, folders: ["sub"] };
    const sub = { ...folder, uid: "sub" };
    expect(pick([folder, sub, inside], "a")).toEqual({ list: [folder], folder: true });
    expect(pick([folder, sub, inside], "sub")).toEqual({ refusal: "tree.drag.mixed" });
    expect(pick([folder, { ...unit, folders: ["b"] }], "a")).toEqual({ refusal: "tree.drag.mixed" });
  });
});
