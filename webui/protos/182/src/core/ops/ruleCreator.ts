import type { Rule, RuleContent } from "../api/gen/contract.schemas";
import { ApiError } from "../api/problem";
import { same } from "../draft/draft";

/** Правило, которое уже есть на сервере или могло там появиться: запрос оборвался */
export interface LeftRule {
  content: RuleContent;
  /** Правила до запроса. null — не знаем: чужое правило за своё не примем */
  known: ReadonlySet<string> | null;
  /** Правило точно создано, но осталось без объекта */
  id?: string;
}

interface Api {
  create: (content: RuleContent) => Promise<Rule>;
  list: () => Promise<readonly Rule[]>;
  put: (rule: Rule, content: RuleContent) => Promise<Rule>;
  /** Помнит черновик: сбросили его — забыто и это */
  left: { get: () => LeftRule | null; set: (left: LeftRule | null) => void };
}
const idsOf = (rules: readonly Pick<Rule, "id">[]): ReadonlySet<string> => new Set(rules.map((r) => r.id));
// Чего в запросе не было, сервер дописывает сам: validForSec
const isMade = (rule: Rule, content: RuleContent) =>
  Object.entries(content).every(([key, v]) => same(rule[key as keyof RuleContent], v));
const refused = (e: unknown) => e instanceof ApiError && e.status > 0 && e.status < 500;

/**
 * Создать правило один раз. Ключа повтора у POST /rules нет: если ответ потерялся, правило ищем на сервере — новое и
 * с тем же содержимым. Повтор берёт прежнее правило, даже если черновик с тех пор изменили.
 * rules — правила, которые были до запроса; не прочитаны — прочитаем.
 */
export function ruleCreator({ create, list, put, left }: Api) {
  const find = async ({ content, known, id }: LeftRule) =>
    (await list()).find((r) => (id === undefined ? !!known && !known.has(r.id) && isMade(r, content) : r.id === id));
  return async (content: RuleContent, rules: readonly Pick<Rule, "id">[] | undefined): Promise<Rule> => {
    const before = left.get();
    const made = before && (await find(before));
    if (made) {
      const rule = isMade(made, content) ? made : await put(made, content);
      left.set(null);
      return rule;
    }
    const known = rules ? idsOf(rules) : await list().then(idsOf, () => null);
    try {
      const rule = await create(content);
      left.set(null);
      return rule;
    } catch (e) {
      // Сервер ответил отказом: правила нет
      left.set(refused(e) ? null : { content, known });
      if (refused(e)) throw e;
      const found = await find({ content, known }).catch(() => undefined);
      // Сети нет и сейчас: поищем перед повтором
      if (!found) throw e;
      left.set(null);
      return found;
    }
  };
}
