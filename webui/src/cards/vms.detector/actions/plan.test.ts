import { expect, test } from "vitest";
import type { FieldChecks, Passing } from "../../../form/detectors/passField";
import type { FieldSchema } from "../../../form/schema";
import { copyChange, fieldsOf, firstGroups, groupsOf, mergeFor, ownOnly } from "./plan";

const neural = { detectorKind: "other", analyticsKind: "neural" };
const checks: FieldChecks = {
  file: () => Promise.resolve({ processors: ["cpu", "gpu"] }),
  recognizerServer: () => Promise.resolve(undefined),
  valueText: (_, v) => String(v),
  problemText: () => "ошибка",
};
const at = (devices: Passing["server"]): Passing => ({ server: devices, sameDomain: true, from: [], to: [] });
const gpu = at({ uid: "s1", name: "Цех", os: "linux", devices: [{ id: "g0", kind: "gpu" }] });
const bare = at({ uid: "s2", name: "Ангар", os: "linux", devices: [] });
const schema = (...names: string[]): FieldSchema => ({
  properties: Object.fromEntries(names.map((n) => [n, {}])),
});

test("группы — по виду детектора; зоны сразу не отмечены", () => {
  expect(groupsOf({ detectorKind: "motion" })).toEqual(["cond", "arch", "stream", "labels", "alarm", "visual"]);
  expect(groupsOf(neural)).toContain("nn");
  expect(groupsOf(neural)).not.toContain("faces");
  expect(groupsOf({ detectorKind: "lpr" })).toEqual(expect.arrayContaining(["nn", "faces"]));
  expect(groupsOf({ detectorKind: "privacy" })).toContain("mask");
  expect(firstGroups(neural).has("visual")).toBe(false);
  expect(fieldsOf(new Set(["visual"]))).toContain("zone");
});

test("вид, сервер и «Включён» не входят ни в одну группу", () => {
  const all = fieldsOf(new Set(groupsOf({ detectorKind: "lpr" })));
  for (const name of ["detectorKind", "analyticsKind", "builtin", "template", "serverId", "enabled"])
    expect(all).not.toContain(name);
});

test("JSON Merge Patch: ключ, которого у источника нет, уходит как null", () => {
  expect(mergeFor({ width: 800, height: 600, stepWidth: 100 }, { width: 960, height: 540 })).toEqual({
    stepWidth: null,
    width: 960,
    height: 540,
  });
  expect(mergeFor({ a: 1 }, undefined)).toBeNull();
  expect(mergeFor(undefined, { a: 1 })).toEqual({ a: 1 });
});

test("перенос: одинаковое не уходит, пустое у источника снимает значение, неподходящее названо", async () => {
  const from = { neuralNet: { file: "/m/a.ann", processor: "gpu" }, decoder: "gpu", sensitivity: 33, confidence: 60 };
  const to = { classes: ["person"], confidence: 60 };
  const fields = ["sensitivity", "confidence", "classes", "neuralNet", "decoder"];
  const all = schema(...fields);
  const ok = await copyChange(fields, { values: from, schema: all }, { values: to, schema: all }, gpu, checks);
  expect(ok.patch).toEqual({ sensitivity: 33, classes: null, neuralNet: from.neuralNet, decoder: "gpu" });
  expect(ok.skip).toEqual([]);
  const far = await copyChange(fields, { values: from, schema: all }, { values: to, schema: all }, bare, checks);
  expect(far.patch).toEqual({ sensitivity: 33, classes: null });
  expect(far.skip.map((s) => s.field)).toEqual(["neuralNet", "decoder"]);
});

test("поле чужого вида и поле, которого нет в схеме получателя, не переходят молча", async () => {
  const hidden: FieldSchema = { properties: { queueMax: { "x-hidden": true }, sensitivity: { "x-hidden": true } } };
  const r = await copyChange(
    ["queueMax", "sensitivity", "crowdMin"],
    { values: { queueMax: 3, sensitivity: 40, crowdMin: 5 }, schema: hidden },
    { values: {}, schema: hidden },
    gpu,
    checks,
  );
  // Чувствительность нейротрекера схема прячет, но сервер её принимает
  expect(r.patch).toEqual({ sensitivity: 40 });
  expect(r.skip).toEqual([]);
  expect(ownOnly("decoder")).toBe(false);
});
