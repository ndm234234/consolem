import { afterEach, expect, test, vi } from "vitest";
import type { RuleCreate } from "./gen/contract.schemas";
import { makeRule } from "./newRule";

const { createRule } = vi.hoisted(() => ({ createRule: vi.fn<(body: RuleCreate) => Promise<unknown>>() }));
vi.mock("./gen/contract", () => ({ createRule }));
afterEach(() => createRule.mockReset());

const body = { name: "Ворота" } as RuleCreate;
const system = (known: boolean) => ({ feature: (code: string) => known && code === "ruleCreateKey" });
const keys = () => createRule.mock.calls.map(([sent]) => sent.idempotencyKey);

test("ответ потерялся: повтор уходит с тем же ключом, следующее правило — с новым", async () => {
  createRule.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({});
  await expect(makeRule(system(true), body)).rejects.toThrow();
  await makeRule(system(true), body);
  await makeRule(system(true), body);
  const [lost, again, next] = keys();
  expect(lost).toBeTruthy();
  expect(again).toBe(lost);
  expect(next).not.toBe(lost);
});
test("система ключ не объявила — его в запросе нет", async () => {
  createRule.mockResolvedValue({});
  await makeRule(system(false), body);
  expect(createRule).toHaveBeenCalledWith(body);
});
