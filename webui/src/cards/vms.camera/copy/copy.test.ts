import { expect, test } from "vitest";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { changeOf, missedBy, type Choice, type Group } from "./copy";

const unit = (uid: string, properties: Record<string, unknown>, more: Partial<Unit> = {}) =>
  ({ uid, kind: "camera", name: uid, parentId: null, domainId: "dom", version: "1", properties, ...more }) as Unit;

const source = unit(
  "src",
  { vendor: "A", model: "1", serverId: "s1", archiveId: "a1", recordMode: "motion", res: "x", fps: 25 },
  { folders: ["f1"] },
);
const archive = unit("a1", {}, { parentId: "s1" });
const choice = (groups: Group[], detectors: Unit[] = []): Choice => ({
  source,
  archive,
  groups: new Set(groups),
  detectors,
});

test("в план идёт только то, что у камеры другое", () => {
  const to = unit("to", { vendor: "A", model: "1", serverId: "s1", archiveId: "a1", recordMode: "always", fps: 25 });
  const all = changeOf(choice(["archive", "record", "video", "enabled", "folders"]), to);
  expect(all.groups).toEqual(["record", "video", "folders"]);
  expect(all.items).toEqual([
    { uid: "to", patch: { properties: { recordMode: "motion", res: "x" }, folders: ["f1"] } },
  ]);
  expect(changeOf(choice(["enabled"]), to).items).toEqual([]);
});

test("другая модель, чужой сервер, нет хранилища", () => {
  const to = unit("to", { vendor: "A", model: "2", serverId: "s2" }, { domainId: "other" });
  expect(missedBy(choice(["archive", "record", "video", "folders", "enabled"]), to)).toEqual([
    "archive",
    "record",
    "video",
    "folders",
  ]);
  const network = { ...choice(["archive"]), archive: unit("a1", {}) };
  expect(changeOf(network, to).items).toEqual([
    { uid: "to", patch: { properties: { archiveId: "a1", recordMode: "always" } } },
  ]);
});
