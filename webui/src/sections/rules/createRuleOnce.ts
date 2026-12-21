import { createRule, listRules, putRule } from "../../core/api/gen/contract";
import { ifMatch } from "../../core/api/request";
import { ruleCreator, type LeftRule } from "../../core/ops/ruleCreator";
import { view } from "./view";

export const leftRule = {
  get: () => view.getState().left,
  set: (left: LeftRule | null) => view.setState({ left }),
};
export const createRuleOnce = ruleCreator({
  create: createRule,
  list: async () => (await listRules()).items,
  put: ({ id, version }, content) => putRule(id, content, ifMatch(version)),
  left: leftRule,
});
