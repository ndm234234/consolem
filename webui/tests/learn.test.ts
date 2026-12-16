import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import type { KindsList, Reference } from "../src/core/api/gen/contract.schemas.ts";
import { buildSystem } from "../src/core/kinds/system.ts";
import { CHAPTERS } from "../src/sections/learn/chapters.ts";
import { findPlace, topicsOf } from "../src/sections/learn/topicsOf.ts";
import { learnCatalog } from "../tools/learn-catalog.ts";

interface Fixture {
  reference: Reference;
  kinds: KindsList["items"];
  layouts: KindsList["layouts"];
}
const file = path.resolve(import.meta.dirname, "../../api/fixtures/demo.json");
const demo = JSON.parse(fs.readFileSync(file, "utf8")) as Fixture;
const load = (kinds = demo.kinds) => buildSystem(demo.reference, { items: kinds, layouts: demo.layouts });

test("в полной системе видны все главы", () => {
  expect(topicsOf(load()).flatMap((t) => t.chapters)).toEqual([...CHAPTERS]);
});

test("темы карточки, которой в системе нет, скрыты", () => {
  const without = load(demo.kinds.filter((k) => !k.implements?.includes("vms.detector/1")));
  expect(topicsOf(without).map((t) => t.id)).not.toContain("detectors");
  const noRules = { ...load(), apps: load().apps.filter((a) => a.id !== "rules") };
  const topics = topicsOf(noRules);
  expect(topics.map((t) => t.id)).not.toContain("rules");
  expect(topics.find((t) => t.id === "edge-rep")?.chapters).toEqual(["edge-rep.overview", "edge-rep.camera"]);
});

test("без режимов нет глав о режимах, остальные главы о правилах есть", () => {
  const system = load();
  const topics = topicsOf({ ...system, can: (op) => op !== "getModes" && system.can(op) });
  const chapters = topics.flatMap((t) => t.chapters);
  expect(chapters.filter((c) => c.startsWith("rules.modes"))).toEqual([]);
  expect(chapters.some((c) => c.startsWith("rules."))).toBe(true);
});

test("адрес темы, главы и незнакомый", () => {
  const topics = topicsOf(load());
  expect(findPlace(topics, "tree").topic?.id).toBe("tree");
  expect(findPlace(topics, "assistant-panel.turn")).toMatchObject({
    topic: { id: "assistant-panel" },
    chapter: "assistant-panel.turn",
  });
  expect(findPlace(topics, "tree.none").chapter).toBeUndefined();
  expect(findPlace(topics, "none")).toEqual({});
});

test("каталог для w2c", () => {
  const { format, version, available, topics } = learnCatalog(true);
  expect(format).toBe("consolem-learn-catalog/1");
  expect(version).toMatch(/^sha256:[0-9a-f]{64}$/);
  expect(available).toBe(true);
  expect(topics.flatMap((t) => t.chapters.map((c) => c.id))).toEqual([...CHAPTERS]);
  expect(topics[0]).toMatchObject({ id: "tree", lang: "ru", fixture: "demo" });
  expect(learnCatalog(false)).toMatchObject({ version: null, available: false, topics: [] });
});
