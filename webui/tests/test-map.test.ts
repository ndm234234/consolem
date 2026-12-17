import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { arrange, MAIN } from "../tools/test-map.mjs";

const main = MAIN[0] ?? "";
/** По 10 тестов в 9 файлах и в одном основном: всего 100. */
const files = [main, ...Array.from({ length: 9 }, (_, i) => `e2e/react/f${String(i)}.spec.ts`)];
const listed = new Map(
  files.flatMap((f) => Array.from({ length: 10 }, (_, i) => [`${f}:${String(i + 1)}`, `t${String(i)}`])),
);
const plan = (part: { wide?: boolean; groups?: string[][]; own?: string[] }) =>
  arrange({ wide: part.wide ?? false, groups: part.groups ?? [], own: new Set(part.own ?? []) }, listed, {
    "e2e/react/f1.spec.ts:40": { title: "t4" },
    "e2e/react/f1.spec.ts:41": { title: "удалён" },
  });

test("задето несколько экранов — идут их тесты", () => {
  expect(plan({ groups: [["e2e/react/f2.spec.ts:3"]] })).toEqual({ run: ["e2e/react/f2.spec.ts:3"], n: 1, note: "" });
});
test("тест сдвинулся — его находят по имени; имени нет — берут его файл", () => {
  expect(plan({ groups: [["e2e/react/f1.spec.ts:40"]] }).run).toEqual(["e2e/react/f1.spec.ts:5"]);
  expect(plan({ groups: [["e2e/react/f1.spec.ts:40", "e2e/react/f1.spec.ts:41"]] }).run).toEqual([
    "e2e/react/f1.spec.ts",
  ]);
  expect(plan({ groups: [["e2e/react/нет.spec.ts:1"]] }).run).toEqual([]);
});
test("задето общее или больше трети набора — основные сценарии и сценарии из самой правки", () => {
  const most = files.slice(1, 5);
  for (const part of [{ wide: true }, { groups: [most] }]) {
    const { run, n, note } = plan({ ...part, own: ["e2e/react/f8.spec.ts"] });
    expect(run).toEqual([main, "e2e/react/f8.spec.ts"].sort());
    expect(n).toBe(20);
    expect(note).toContain("основные сценарии");
  }
  expect(plan({ own: most }).run).toEqual([main]);
});
test("узкое место не теряется рядом с общим", () => {
  const narrow = ["e2e/react/f7.spec.ts:3"];
  for (const part of [{ wide: true, groups: [narrow] }, { groups: [files.slice(1, 5), narrow] }])
    expect(plan(part).run).toEqual([main, ...narrow].sort());
});
test("основные сценарии есть в наборе", () => {
  for (const f of MAIN) expect(fs.existsSync(path.resolve(import.meta.dirname, "..", f)), f).toBe(true);
});
