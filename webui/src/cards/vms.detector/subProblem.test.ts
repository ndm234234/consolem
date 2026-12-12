import { expect, test } from "vitest";
import { subProblem } from "./subProblem";

const t = ((key: string, p?: { n: number }) => (p ? `${key}:${p.n}` : key)) as Parameters<typeof subProblem>[2];
const multi = (minObjects: number, maxObjects?: number) => ({
  values: { subdetectorKind: "multi", minObjects, ...(maxObjects !== undefined && { maxObjects }) },
});

test("ошибки поддетекторов: диапазон, затем предел детектора", () => {
  expect(subProblem([multi(3, 8)], 10, t)).toBeNull();
  expect(subProblem([multi(8, 3)], 10, t)).toBe("det.sub.rangeBad");
  expect(subProblem([multi(3, 12)], 10, t)).toBe("det.sub.capFix:10");
  expect(subProblem([multi(3, 12)], undefined, t)).toBeNull();
  expect(subProblem([{ values: { subdetectorKind: "line", minObjects: 9, maxObjects: 1 } }], 10, t)).toBeNull();
});
