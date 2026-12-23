import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

// Каждый сценарий цели записан: пункт ЦП-NN в api/ACCEPTANCE.md и строка в COVERAGE.md, «Цели». Без записи цель знает
// только тот, кто открыл e2e/goals/.
const root = path.resolve(import.meta.dirname, "..");
const text = (file: string) => readFileSync(path.join(root, file), "utf8");
const table = /^# Цели$([\s\S]*?)^# /m.exec(text("COVERAGE.md"))?.[1] ?? "";
const rows = table
  .split("\n")
  .filter((line) => line.includes("ЦП-"))
  .map((line) => ({
    goals: line.match(/ЦП-\d+/g) ?? [],
    files: [...line.matchAll(/`([\w-]+)`/g)].map((m) => m[1] ?? ""),
  }));

test("у каждого сценария цели есть строка в COVERAGE.md", () => {
  const files = readdirSync(path.join(root, "e2e/goals")).filter((f) => f.endsWith(".spec.ts"));
  expect(rows.flatMap((r) => r.files).toSorted()).toEqual(files.map((f) => f.replace(/\.spec\.ts$/, "")).toSorted());
});

test("у каждой цели приёмки есть сценарий", () => {
  const goals = [...text("../api/ACCEPTANCE.md").matchAll(/^\*\*(ЦП-\d+)\./gm)].map((m) => m[1]);
  expect(goals.length).toBeGreaterThan(0);
  expect(rows.flatMap((r) => r.goals)).toEqual(goals);
});
