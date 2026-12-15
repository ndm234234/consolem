import { expect, test } from "vitest";
import type { RuleContent, RuleRunWork } from "../../../core/api/gen/contract.schemas";
import { emptyRule } from "../model";
import { ruleScheme, type SchemeTools } from "./fromRule";

const words = { step: () => "задание", isBroken: () => false } as unknown as SchemeTools["words"];
const t = ((key: string) => key) as SchemeTools["t"];
const tags = (c: RuleContent, was: RuleContent) =>
  ruleScheme(c, { t, words, was, time: () => "" }).map((x) => ("tag" in x ? x.tag : undefined));
const rule = (step: RuleRunWork): RuleContent => ({ ...emptyRule("manual", "Правило"), steps: [step] });

test("порядок полей шага — не изменение, значение — изменение", () => {
  const was = rule({ control: "runWork", kind: "fix", params: { a: 1, b: 2 }, timeoutSec: 60 });
  const moved = rule({ timeoutSec: 60, params: { b: 2, a: 1 }, kind: "fix", control: "runWork" });
  expect(tags(moved, was)).not.toContain("rules.flow.changed");
  expect(tags(rule({ control: "runWork", kind: "fix", params: { a: 1, b: 3 }, timeoutSec: 60 }), was)).toContain(
    "rules.flow.changed",
  );
});
