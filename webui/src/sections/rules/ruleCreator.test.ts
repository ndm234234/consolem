import { expect, test, vi } from "vitest";
import type { Rule, RuleContent } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { ruleCreator } from "./ruleCreator";
import { contentOf, emptyRule } from "./model";
import type { LeftRule } from "./view";

const content = contentOf({ ...emptyRule("manual", "Ворота"), owner: "admin" });
const ruleOf = (id: string, c: RuleContent = content) =>
  ({ ...c, id, version: "1", order: 1, validForSec: 30 }) as Rule;
const lost = () => Promise.reject(new TypeError("Failed to fetch"));
const refused = new ApiError(422, { code: "RULE_INVALID", message: "" });

/** Черновик: помнит правило между попытками */
function draft(api: { create?: () => Promise<Rule>; list: () => Promise<Rule[]> }, left: LeftRule | null = null) {
  const slot = { left };
  const create = vi.fn(api.create ?? lost);
  const put = vi.fn((rule: Rule, c: RuleContent) => Promise.resolve(ruleOf(rule.id, c)));
  const once = ruleCreator({
    create,
    put,
    list: api.list,
    left: { get: () => slot.left, set: (next) => (slot.left = next) },
  });
  return { slot, create, put, once };
}
const server = (...ids: string[]) => ids.map((id) => ruleOf(id));
const old = [{ id: "old" }];

test("ответ потерялся, а правило создано: второго нет", async () => {
  const { once, create, slot } = draft({ list: () => Promise.resolve(server("old", "new")) });
  expect((await once(content, old)).id).toBe("new");
  expect(create).toHaveBeenCalledTimes(1);
  expect(slot.left).toBeNull();
});
test("чужое правило за своё не принимает", async () => {
  const other = ruleOf("other", { ...content, name: "Другое" });
  const { once } = draft({ list: () => Promise.resolve([ruleOf("old"), other]) });
  await expect(once(content, old)).rejects.toThrow("Failed to fetch");
});
test("правила до запроса не прочитаны: одинаковое старое — не наше", async () => {
  const list = vi.fn<() => Promise<Rule[]>>().mockImplementationOnce(lost).mockResolvedValue(server("old"));
  await expect(draft({ list }).once(content, undefined)).rejects.toThrow("Failed to fetch");
});
test("сети нет и для списка: повтор сначала ищет прежнее правило", async () => {
  const list = vi.fn<() => Promise<Rule[]>>().mockImplementationOnce(lost).mockResolvedValue(server("new"));
  const { once, create, put } = draft({ list });
  await expect(once(content, [])).rejects.toThrow("Failed to fetch");
  // Список успел перечитаться и уже знает это правило
  expect((await once(content, [{ id: "new" }])).id).toBe("new");
  expect(create).toHaveBeenCalledTimes(1);
  expect(put).not.toHaveBeenCalled();
});
test("перед повтором черновик изменили: прежнее правило дописано, второго нет", async () => {
  const list = vi.fn<() => Promise<Rule[]>>().mockImplementationOnce(lost).mockResolvedValue(server("new"));
  const { once, create } = draft({ list });
  await expect(once(content, [])).rejects.toThrow("Failed to fetch");
  expect(await once({ ...content, name: "Ворота 2" }, [{ id: "new" }])).toMatchObject({ id: "new", name: "Ворота 2" });
  expect(create).toHaveBeenCalledTimes(1);
});
test("ход остался без объекта: повтор берёт его, а удалённый — создаёт заново", async () => {
  const left = { content, known: null, id: "new" };
  const kept = draft({ list: () => Promise.resolve(server("new")) }, left);
  expect((await kept.once(content, old)).id).toBe("new");
  expect(kept.create).not.toHaveBeenCalled();
  const made = () => Promise.resolve(ruleOf("again"));
  const gone = draft({ create: made, list: () => Promise.resolve(server("old")) }, left);
  expect((await gone.once(content, old)).id).toBe("again");
});
test("отказ сервера — правила нет, и искать нечего", async () => {
  const list = vi.fn(() => Promise.resolve(server("new")));
  const { once, slot } = draft({ create: () => Promise.reject(refused), list });
  await expect(once(content, [])).rejects.toBe(refused);
  expect(list).not.toHaveBeenCalled();
  expect(slot.left).toBeNull();
});
