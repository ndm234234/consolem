import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../core/api/gen/contract";
import type { Rule, RuleContent, RuleStep } from "../../core/api/gen/contract.schemas";
import { useDomains } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useWord } from "../../core/i18n/useWord";
import { useSystem } from "../../core/kinds/SystemProvider";
import { bare } from "./changes";
import { crossStep } from "./check/domains";
import { itemProblems, ruleProblem, type ItemProblems } from "./check/problem";
import type { Notifier, Tools } from "./check/tools";
import { allSteps, goneNames, isBroken, isSystemStep, lostTargets } from "./model";
import { ruleServersQuery } from "./homeServer";
import { useLists, useReference, useRoles } from "./queries";
import { useView } from "./view";
import { useStatusText, type RuleWords } from "./words";
import { isTask } from "./work/flow";
import { useTasks } from "./work/tasks";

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
/** Оповещатели вида: email ищет письмо, sms — SMS. */
function useNotifiers(kind: Notifier, needed: boolean): string[] | null {
  const { kinds } = useSystem();
  const { data } = useQuery({
    queryKey: ["units", "rules", "notifiers", kind],
    enabled: needed && kinds.has(kind),
    queryFn: async () => (await listUnits({ kind, limit: 1000 })).items.map((u) => u.uid),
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
  const sends = (action: Notifier) =>
    contents.some((c) => allSteps(c.steps).some((s) => isSystemStep(s) && s.source === "ntf" && s.action === action));
  const notifiers = { email: useNotifiers("email", sends("email")), sms: useNotifiers("sms", sends("sms")) };
  const tasks = useTasks(contents.some((c) => allSteps(c.steps).some(isTask)));
  const goneTexts = useGoneTexts(words);
  const serverDomain = (uid: string) => servers?.find((s) => s.uid === uid)?.domainId ?? undefined;
  const own = { t, text, word, kinds, reference, rules, schedules, groups, roles, words };
  const tools: Tools = { ...own, notifiers, tasks, serverDomain };
  return {
    of: (c: RuleContent, self: string | null): string[] =>
      loading ? [] : [...new Set([ruleProblem(c, self, tools), ...goneTexts(c)])].filter((x) => x !== ""),
    /** Ошибка самого правила: с ней не идёт и пробный запуск. Удалённое устройство ему не мешает */
    own: (c: RuleContent, self: string | null): string => (loading ? "" : ruleProblem(c, self, tools)),
    /** То же по пунктам, вместе с удалёнными целями самого пункта */
    items: (c: RuleContent, self: string | null): ItemProblems => {
      if (loading) return NO_PROBLEMS;
      const found = itemProblems(c, self, tools);
      const none = { ...c, triggers: [], conditions: [], steps: [] };
      const gone = (one: Partial<RuleContent>) => goneTexts({ ...none, ...one })[0] ?? "";
      const steps = allSteps(c.steps).flatMap((s): [RuleStep, string][] => {
        const problem = found.steps.get(s) || gone({ steps: [bare(s)] });
        return problem ? [[s, problem]] : [];
      });
      return {
        start: found.start,
        triggers: c.triggers.map((x, i) => found.triggers[i] || gone({ triggers: [x] })),
        conditions: c.conditions.map((x, i) => found.conditions[i] || gone({ conditions: [x] })),
        steps: new Map(steps),
      };
    },
    /** В правиле есть удалённое устройство или удалённая область */
    isGone: (c: RuleContent): boolean => goneTexts(c).length > 0,
    /** Цели из нескольких доменов, а шагу это нельзя */
    crosses: (c: RuleContent) => crossStep(c, tools) !== undefined,
  };
}
const NO_PROBLEMS: ItemProblems = { start: "", triggers: [], conditions: [], steps: new Map() };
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
