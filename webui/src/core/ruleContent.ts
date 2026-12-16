import type { System } from "./kinds/system";
import type { Rule, RuleContent } from "./api/gen/contract.schemas";

/** Содержимое правила без служебных полей: его правят, сохраняют и сравнивают. */
export function contentOf(r: Rule | RuleContent): RuleContent {
  return {
    name: r.name,
    enabled: r.enabled,
    logOnly: r.logOnly,
    logOnlySince: r.logOnlySince,
    start: r.start,
    runMode: r.runMode,
    operatorMenu: r.operatorMenu,
    ratePerMinute: r.ratePerMinute,
    windowSec: r.windowSec,
    ...(r.whenLogic && { whenLogic: r.whenLogic }),
    ...(r.condLogic && { condLogic: r.condLogic }),
    runAt: r.runAt,
    repeat: r.repeat,
    triggers: r.triggers,
    conditions: r.conditions,
    steps: r.steps,
    owner: r.owner,
    purpose: r.purpose,
    serverId: r.serverId,
    runAsRoleId: r.runAsRoleId,
    allowChain: r.allowChain,
    ...(r.labels && { labels: r.labels }),
    ...(r.validForSec !== undefined && { validForSec: r.validForSec }),
  };
}

/** Правило без свойств, которых система не исполняет. «Только журнал» ей не сказать — правило остаётся выключенным. */
export function fitRule(r: RuleContent, has: System["ruleField"]): RuleContent {
  const watch = r.logOnly && !has("logOnly");
  const { labels, validForSec, ...rest } = r;
  return {
    ...rest,
    ...(watch && { enabled: false, logOnly: false, logOnlySince: null }),
    ...(!has("operatorMenu") && { operatorMenu: false }),
    ...(!has("runAsRoleId") && { runAsRoleId: null }),
    ...(labels && has("labels") && { labels }),
    ...(validForSec !== undefined && has("validForSec") && { validForSec }),
  };
}

export function emptyRule(start: RuleContent["start"], name: string): RuleContent {
  return {
    name,
    enabled: false,
    logOnly: false,
    logOnlySince: null,
    start,
    runMode: start === "manual" ? "manual" : "always",
    operatorMenu: false,
    ratePerMinute: 6,
    windowSec: 0,
    runAt: start === "schedule" ? { days: [1, 2, 3, 4, 5, 6, 7], time: "10:00" } : null,
    repeat: "skip",
    triggers: [],
    conditions: [],
    steps: [],
    owner: "",
    purpose: "",
    serverId: null,
    runAsRoleId: null,
    allowChain: true,
  };
}
