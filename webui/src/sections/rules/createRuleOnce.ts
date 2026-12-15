import { listRules, putRule } from "../../core/api/gen/contract";
import type { Rule, RuleContent } from "../../core/api/gen/contract.schemas";
import { makeRule } from "../../core/api/newRule";
import { ifMatch } from "../../core/api/request";
import type { System } from "../../core/kinds/system";
import { ruleCreator } from "./ruleCreator";
import { view, type LeftRule } from "./view";

export const leftRule = {
  get: () => view.getState().left,
  set: (left: LeftRule | null) => view.setState({ left }),
};
/** known — правила, которые были до запроса */
export const createRuleOnce = (
  system: Pick<System, "feature">,
  content: RuleContent,
  known: readonly Pick<Rule, "id">[] | undefined,
) =>
  ruleCreator({
    create: (body) => makeRule(system, body),
    list: async () => (await listRules()).items,
    put: ({ id, version }, content) => putRule(id, content, ifMatch(version)),
    left: leftRule,
  })(content, known);
