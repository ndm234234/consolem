import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { createSchedule, getMe, getRule, putRule } from "../core/api/gen/contract";
import type { AssistRuleEdit } from "../core/api/gen/contract.schemas";
import { makeRule } from "../core/api/newRule";
import { ApiError } from "../core/api/problem";
import { ifMatch } from "../core/api/request";
import { useSystem } from "../core/kinds/SystemProvider";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { closePlans, type ResultRow } from "./chat";
import { dayIn, refsIn, ruleAfter, scheduleOf, withIds } from "./rulesPlan";
import { editChat, keepChats } from "./store";
import { addEntries } from "./useTurn";

/** Правило, с которым план сравнили. Не перечитываем: изменили его потом — сервер откажет по версии. */
export const plannedRuleQuery = (planId: string, id: string) =>
  queryOptions({
    queryKey: ["assist", "rule", planId, id],
    queryFn: () => getRule(id),
    staleTime: "static",
    gcTime: Infinity,
  });
const todayQuery = queryOptions({
  queryKey: ["assist", "today"],
  staleTime: 60_000,
  queryFn: async () => {
    const { timezone, serverTime } = await getMe();
    return dayIn(timezone, serverTime);
  },
});
/** Дата по часам сервера. */
export const useToday = () => useQuery(todayQuery).data;

export function useEditName() {
  const t = useT();
  return (edit: AssistRuleEdit, was?: string) => {
    const own = edit.body["name"];
    const name = typeof own === "string" ? own : (was ?? "—");
    return t(edit.table === "schedules" ? "asst.rules.schedule" : "asst.rules.rule", { name, op: edit.op });
  };
}

/** Записать план правил по порядку. Отказ — у своей строки: записанное остаётся, зависимое от незаписанного не идёт. */
export function useApplyRules() {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  const nameOf = useEditName();

  const write = async (planId: string, edit: AssistRuleEdit, ids: Map<string, string>): Promise<string> => {
    if (edit.op === "update") {
      const before = await client.query(plannedRuleQuery(planId, edit.id));
      await putRule(edit.id, withIds(ruleAfter(edit, before, ""), ids), ifMatch(before.version));
      return t("asst.rules.applied");
    }
    if (edit.table === "schedules") {
      const { id } = await createSchedule(scheduleOf(edit));
      if (edit.ref !== undefined) ids.set(edit.ref, id);
      return t("asst.rules.applied");
    }
    const rule = withIds(ruleAfter(edit, null, await client.query(todayQuery)), ids);
    await makeRule(system, rule);
    return t(rule.enabled ? "asst.rules.watching" : "asst.rules.off");
  };
  const failure = (e: unknown): string => {
    const issue = e instanceof ApiError ? e.problem?.params?.["issue"] : null;
    const code = typeof issue === "object" && issue && "code" in issue ? String(issue.code) : "";
    return [problemText(e), code].filter(Boolean).join(": ");
  };

  return async (chatId: string, planId: string, edits: readonly AssistRuleEdit[]) => {
    editChat(chatId, { saving: true });
    const ids = new Map<string, string>();
    const rows: ResultRow[] = [];
    for (const edit of edits) {
      const was =
        edit.op === "update" ? client.getQueryData(plannedRuleQuery(planId, edit.id).queryKey)?.name : undefined;
      const name = nameOf(edit, was);
      const missing = refsIn(edit.body).find((ref) => !ids.has(ref));
      if (missing !== undefined) {
        rows.push({ name, ok: false, text: t("asst.rules.missing", { name: missing }) });
        continue;
      }
      try {
        rows.push({ name, ok: true, text: await write(planId, edit, ids) });
      } catch (e) {
        rows.push({ name, ok: false, text: failure(e) });
      }
    }
    await Promise.all(["rules", "schedules"].map((key) => client.invalidateQueries({ queryKey: [key] })));
    editChat(chatId, (c) => ({ saving: false, entries: closePlans(c.entries, nameOf) }));
    addEntries(chatId, { type: "result", rows });
    keepChats();
  };
}
