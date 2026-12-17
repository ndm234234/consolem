import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { again, arrange, MAIN } from "../tools/test-map.mjs";

const main = MAIN[0] ?? "";
/** По 10 тестов в 9 файлах и в одном основном: всего 100. */
const files = [main, ...Array.from({ length: 9 }, (_, i) => `e2e/react/f${String(i)}.spec.ts`)];
const listed = new Map(
  files.flatMap((f) => Array.from({ length: 10 }, (_, i) => [`${f}:${String(i + 1)}`, [`t${String(i)}`]])),
);
const titles = {
  "e2e/react/f1.spec.ts:40": { title: "t4" },
  "e2e/react/f1.spec.ts:41": { title: "удалён" },
};
const plan = (part: { wide?: boolean; groups?: string[][]; own?: string[] }) =>
  arrange({ wide: part.wide ?? false, groups: part.groups ?? [], own: new Set(part.own ?? []) }, listed, titles);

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
test("тесты из цикла на одной строке считаются каждый, и находят их по любому имени", () => {
  const loop = new Map([
    ...listed,
    ["e2e/react/loop.spec.ts:7", Array.from({ length: 40 }, (_, i) => `глава ${String(i)}`)],
  ]);
  const of = (groups: string[][]) =>
    arrange({ wide: false, groups, own: new Set<string>() }, loop, {
      "e2e/react/loop.spec.ts:5": { title: "глава 3" },
    });
  expect(of([["e2e/react/loop.spec.ts:5"]])).toEqual({ run: ["e2e/react/loop.spec.ts:7"], n: 40, note: "" });
  // 40 и 10 из 140 — больше трети: вместо цикла — основные сценарии
  expect(of([["e2e/react/loop.spec.ts:7"], ["e2e/react/f2.spec.ts"]])).toMatchObject({
    run: [main, "e2e/react/f2.spec.ts"].sort(),
    n: 20,
  });
});
test("обход идёт, только когда файл больше ничем не проверен или обход — сама правка", () => {
  const walk = "e2e/react/walk.spec.ts";
  const all = new Map([...listed, [`${walk}:1`, ["обход"]]]);
  const of = (groups: string[][], own: string[] = []) =>
    arrange({ wide: false, groups, own: new Set(own) }, all, {}).run;
  expect(of([[`${walk}:1`, "e2e/react/f2.spec.ts:3"]])).toEqual(["e2e/react/f2.spec.ts:3"]);
  expect(of([[`${walk}:1`]])).toEqual([`${walk}:1`]);
  expect(of([["e2e/react/f2.spec.ts:3"]], [walk])).toEqual(["e2e/react/f2.spec.ts:3", walk]);
  // Другой обход вместо него ничего не утверждает
  const crawl = "e2e/react/crawl-diffs-x.spec.ts";
  all.set(`${crawl}:1`, ["обход различий"]);
  expect(of([[`${walk}:1`, `${crawl}:1`]])).toEqual([`${crawl}:1`, `${walk}:1`]);
});

test("повтор — только упавшие; упавший тест переименовали — весь его файл", () => {
  const ids = ["a-1", "a-2", "b-1", "b-2", "c-1", "c-2"];
  const last = (failedTests: string[], status = "failed") => again({ status, failedTests }, ids);
  expect(last(["a-2"])).toEqual({ run: ["a-2"] });
  expect(last(["a-2", "b-9"])).toEqual({ run: ["a-2", "b-1", "b-2"] });
});
test("повторять нечего или нельзя — причина, а не пустой прогон", () => {
  for (const last of [
    null,
    {},
    { status: "passed", failedTests: [] },
    { status: "failed", failedTests: [] },
    { status: "interrupted", failedTests: ["a-1"] },
    { status: "failed", failedTests: ["нет-1"] },
    // Больше половины набора: это полный прогон мимо защиты и очереди
    { status: "failed", failedTests: ["a-1", "a-2"] },
  ])
    expect(again(last, ["a-1", "a-2", "b-1"]), JSON.stringify(last)).toEqual({ why: expect.any(String) as string });
});

test("основные сценарии есть в наборе", () => {
  for (const f of MAIN) expect(fs.existsSync(path.resolve(import.meta.dirname, "..", f)), f).toBe(true);
});
