import type { System } from "../kinds/system";
import { createAction } from "./action";
import { createRule } from "./gen/contract";
import type { Rule, RuleCreate } from "./gen/contract.schemas";

const once = createAction<RuleCreate, Rule>((body) => createRule(body));
/**
 * Создать правило. С ключом повтора (0.87.0) то же самое после обрыва второго правила не создаст. Бэкенд без
 * возможности ruleCreateKey ключ не знает и ответил бы отказом: ему — без ключа.
 */
export const makeRule = ({ feature }: Pick<System, "feature">, body: RuleCreate): Promise<Rule> =>
  feature("ruleCreateKey") ? once(body) : createRule(body);
