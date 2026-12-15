import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../core/api/gen/contract";
import type { Rule, RuleContent } from "../../core/api/gen/contract.schemas";
import { useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useWord } from "../../core/i18n/useWord";
import { useSystem } from "../../core/kinds/SystemProvider";
import { crossStep } from "./check/domains";
import { ruleProblem } from "./check/problem";
import type { Tools } from "./check/tools";
import { allSteps, goneNames, isBroken, isSystemStep, lostTargets } from "./model";
import { ruleServersQuery } from "./PassportTab";
import { useLists, useReference, useRoles } from "./queries";
import { useView } from "./view";
import { callProblem, SCENARIO_DEPTH, useWork } from "./work/data";
import { useStatusText, type RuleWords } from "./words";

/** Правило ссылается на то, чего больше нет. */
function useGoneTexts(words?: RuleWords) {
  const t = useT();
  // Домен без связи: его объекты не пришли, но они не удалены
  const cut = useDomains().data?.some((d) => d.status?.link === "offline");
  return (c: RuleContent): string[] => {
    const lost = lostTargets(c, cut || !words ? new Set() : words.missing);
    const names = [...goneNames(c), ...(lost.device ? [t("rules.unknownUnit")] : [])];
    const [name] = names;
    const out: string[] = [];
    if (name !== undefined)
      out.push(
        names.length === 1
          ? t("rules.goneOne", { name })
          : t("rules.goneMany", { names: names.map((x) => `«${x}»`).join(", ") }),
      );
    if (lost.areas.length) out.push(t(lost.areas.every((a) => a === "folder") ? "rules.goneFolder" : "rules.goneArea"));
    return out;
  };
}
/** Оповещатели почты: их ищет письмо. */
function useNotifiers(needed: boolean): string[] | null {
  const { kinds } = useSystem();
  const { data } = useQuery({
    queryKey: ["units", "rules", "notifiers"],
    enabled: needed && kinds.has("email"),
    queryFn: async () => (await listUnits({ kind: "email", limit: 1000 })).items.map((u) => u.uid),
    staleTime: 60_000,
  });
  return data ?? null;
}

/** Всё, что не так с правилом, как оно сейчас на экране. */
export function useProblems(words: RuleWords, contents: readonly RuleContent[]) {
  const t = useT();
  const text = useText();
  const word = useWord();
  const { kinds } = useSystem();
  const { rules, schedules, groups, loading } = useLists();
  const reference = useReference();
  const roles = useRoles();
  const servers = useQuery(ruleServersQuery).data;
  const mails = contents.some((c) => allSteps(c.steps).some((s) => isSystemStep(s) && s.action === "email"));
  const notifiers = useNotifiers(mails);
  const goneTexts = useGoneTexts(words);
  const { ready } = useWork();
  const serverDomain = (uid: string) => servers?.find((s) => s.uid === uid)?.domainId ?? undefined;
  const own = { t, text, word, kinds, reference, rules, schedules, groups, roles, words };
  const tools: Tools = { ...own, notifiers, serverDomain };
  // Сценарий: поля запуска — тоже подстановки, а задание система исполняет и без действия rule.runtask
  const toolsOf = (fields: readonly string[] | undefined): Tools => {
    if (!fields || !reference) return tools;
    const { templateVars, ruleActions } = reference;
    const task = {
      source: "rule",
      action: "runtask",
      fields: [{ id: "task" }, { id: "params", optional: true }, { id: "timeoutMin", optional: true }],
    };
    return {
      ...tools,
      reference: {
        ...reference,
        limits: { ...reference.limits, ruleDepth: reference.limits.ruleDepth ?? SCENARIO_DEPTH },
        ...(templateVars && {
          templateVars: [...templateVars, ...fields.map((name) => ({ name }) as (typeof templateVars)[number])],
        }),
        ruleActions: ruleActions.some((a) => a.action === task.action)
          ? ruleActions
          : [...ruleActions, task as (typeof ruleActions)[number]],
      },
    };
  };
  return {
    /** fields — поля запуска: так проверяют сценарий, а не правило */
    of: (c: RuleContent, self: string | null, fields?: readonly string[]): string[] =>
      loading
        ? []
        : [...new Set([ruleProblem(c, self, toolsOf(fields)), callProblem(c.steps, ready), ...goneTexts(c)])].filter(
            (x) => x !== "",
          ),
    /** Цели из нескольких доменов, а шагу это нельзя */
    crosses: (c: RuleContent) => crossStep(c, tools) !== undefined,
  };
}
/** Что не так с каждым правилом списка, вместе с неприменённой правкой. */
export function useIssues(words: RuleWords, rules: readonly Rule[]) {
  const problems = useProblems(words, rules);
  const serverWord = useServerWord();
  const kept = useView((s) => s.kept);
  return (rule: Rule): string[] => {
    const edited = kept?.base && kept.base.id === rule.id ? kept.content : undefined;
    const seen = problems.of(edited ?? rule, rule.id || null);
    return seen.length || edited ? seen : serverWord(rule);
  };
}
/** Сервер знает больше: его слово о правиле, которое он не исполняет. */
export function useServerWord() {
  const statusText = useStatusText();
  const goneTexts = useGoneTexts();
  return (rule: Rule): string[] => {
    const status = rule.status;
    if (!status || !isBroken(rule) || !(status.reason || status.code)) return [];
    const gone = status.reason === "rule.targetGone" ? goneTexts(rule) : [];
    return gone.length ? gone : [statusText(status)];
  };
}
