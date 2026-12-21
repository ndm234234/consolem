import { expect, test } from "vitest";
import type { TreeNode } from "../core/api/gen/contract.schemas";
import type { System } from "../core/kinds/system";
import { treeShape } from "./shape";

const kinds = new Map([["domain", { kind: "domain", implements: ["core.domain/1"], parents: [null] }]]);
const system = (features: string[]) =>
  ({ kinds, feature: (code: string) => features.includes(code) }) as unknown as Pick<System, "kinds" | "feature">;
const NAMES = { nofolder: "", unalloc: "", svcs: "", norec: "", asnet: "", asbare: "", unlinked: "" };
const DOMAIN: TreeNode = { id: "d", kind: "domain", name: "d", parentId: null, hasChildren: true };
const readsOf = (features: string[]) => {
  const domains = [{ uid: "d", name: "d" }];
  const servers = treeShape(system(features), "all", "server", NAMES);
  const stores = treeShape(system(features), "arch", "server", NAMES, null, { domains });
  return [
    servers.sectionsOf(DOMAIN, "servers").find((s) => s.group?.kind === "norec")?.ref.units,
    stores.tail?.sections[0]?.ref.units,
  ];
};

test("«Без записи» и «Камеры без архива»: отбор noArchive, если система его объявила, иначе noRecord", () => {
  const all = { domainId: "d", implements: "vms.camera/1" };
  expect(readsOf(["unitsNoArchive"])).toEqual([
    { domainId: "d", noArchive: true },
    { ...all, noArchive: true },
  ]);
  expect(readsOf([])).toEqual([
    { domainId: "d", noRecord: true },
    { ...all, noRecord: true },
  ]);
});
