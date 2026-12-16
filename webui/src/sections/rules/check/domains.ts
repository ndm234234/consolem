import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { allSteps, isControl, targetsOf } from "../model";
import { stepName } from "./steps";
import type { Tools } from "./tools";

/** Домены целей правила. */
export function ruleDomains(c: RuleContent, units: Tools["words"]["units"]): Set<string> {
  const ids = targetsOf(c)
    .flatMap((x) => x?.include ?? [])
    .map((i) => (i.area === "domain" ? i.uid : units.get(i.uid)?.domainId));
  return new Set(ids.filter((id): id is string => !!id));
}
/** Первый шаг, которого не выполнить с целями из нескольких доменов. */
export function crossStep(c: RuleContent, { reference, words }: Pick<Tools, "reference" | "words">) {
  const able = reference?.ruleCrossDomainActions;
  if (!able || ruleDomains(c, words.units).size < 2) return undefined;
  return allSteps(c.steps).find((s) => isControl(s) || !able.includes(s.action));
}
export function domainProblem(c: RuleContent, tools: Tools): string {
  const { t, word, words } = tools;
  const home = c.enabled && c.serverId ? tools.serverDomain(c.serverId) : undefined;
  const domains = ruleDomains(c, words.units);
  if (home && domains.size === 1 && !domains.has(home)) return t("rules.bad.domain");
  const step = crossStep(c, tools);
  if (!step) return "";
  const name = isControl(step) ? t(`rules.ctl.${step.control}`) : stepName(step, { word, words, kinds: tools.kinds });
  return t("rules.bad.cross", { name });
}
