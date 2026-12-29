import path from "node:path";
import { ESLint } from "eslint";
import { expect, test } from "vitest";

// Запреты работают: каждый файл guards/ — нарочное нарушение, и линтер обязан его назвать.
const root = path.resolve(import.meta.dirname, "..");
const cases: [file: string, rule: string][] = [
  ["core/any.ts", "@typescript-eslint/no-explicit-any"],
  ["core/cycle-a.ts", "import-x/no-cycle"],
  ["core/up.ts", "local/layers"],
  ["cards/vms.a/neighbour.ts", "local/layers"],
  ["core/mutable.ts", "no-restricted-syntax"],
  ["core/dom.ts", "no-restricted-syntax"],
  ["core/random-uuid.ts", "no-restricted-syntax"],
  ["ui/html.tsx", "no-restricted-syntax"],
  ["ui/text.tsx", "no-restricted-syntax"],
  ["ui/sides.tsx", "no-restricted-syntax"],
  ["ui/tip.tsx", "no-restricted-syntax"],
  ["ui/tip-spread.tsx", "no-restricted-syntax"],
];

const eslint = new ESLint({ cwd: root, ignore: false });

test.each(cases)("%s — отказ %s", { timeout: 60_000 }, async (file, rule) => {
  const [result] = await eslint.lintFiles([path.join("guards/src", file)]);
  expect(result?.messages.map((m) => m.ruleId)).toContain(rule);
});

test("образец без нарушений проходит", { timeout: 60_000 }, async () => {
  const [result] = await eslint.lintFiles(["guards/src/ui/button.ts"]);
  expect(result?.messages).toEqual([]);
});
