import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStore } from "zustand";
import { answerRulePrompt } from "../../../core/api/gen/contract";
import type { RulePrompt } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allRulesQuery } from "../../../core/rules";
import { Button } from "../../../ui/Button";
import { useRoles } from "../queries";
import { addNote, dropPrompt, prompts } from "./usePrompts";

type Answer = "yes" | "no" | "ack";

interface Props {
  list: RulePrompt[];
  now: number;
  onClose: () => void;
}
/** Окно под колокольчиком: вопросы, которые ждут ответа. */
export function PromptPanel({ list, now, onClose }: Props) {
  const t = useT();
  const { data: rules } = useQuery({ ...allRulesQuery, enabled: useSystem().can("listRules") });
  const notes = useStore(prompts, (s) => s.notes);
  const ruleName = (p: RulePrompt) => rules?.find((r) => r.id === p.ruleId)?.name ?? "";
  const title = (p: RulePrompt) => (ruleName(p) ? `«${ruleName(p)}»` : t("rules.ask.one"));
  return (
    <div className="pr-pop open" id="promptPop" role="dialog" aria-label={t("rules.ask")}>
      <div className="pr-head">{t("rules.ask")}</div>
      {notes.map(({ prompt, text }, i) => (
        <div key={i} className="pr-note" role="status">
          {`${title(prompt)}: ${text}`}
        </div>
      ))}
      {list.map((p) => (
        <Row key={p.id} prompt={p} now={now} rule={ruleName(p)} />
      ))}
      {!list.length && <div className="pr-note">{t("rules.ask.none")}</div>}
      <div className="asst-act">
        <span className="asst-gap" />
        <Button small onClick={onClose}>
          {t("common.close")}
        </Button>
      </div>
    </div>
  );
}

function Row({ prompt: p, now, rule }: { prompt: RulePrompt; now: number; rule: string }) {
  const t = useT();
  const { can } = useSystem();
  const role = useRoles().find((r) => r.id === p.roleId)?.name;
  const sent = useStore(prompts, (s) => s.sent.has(p.id));
  const answer = useAnswer(p);
  const left = Math.max(0, Math.ceil((Date.parse(p.until) - now) / 1000));
  const button = (value: Answer) => (
    <Button small disabled={sent} onClick={() => void answer(value)}>
      {t(`rules.prompt.${value}`)}
    </Button>
  );
  return (
    <div className="pr-row">
      <div className="pr-text">{p.kind === "ask" ? p.text : t("rules.ask.escalate", { n: p.level ?? 1 })}</div>
      {rule && <div className="pr-rule">{t("rules.ask.rule", { name: rule })}</div>}
      <div className="pr-left">
        {t("rules.ask.left", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}
      </div>
      {p.canAnswer && can("answerRulePrompt") ? (
        <div className="pr-act">
          {p.kind === "ask" ? (
            <>
              {button("yes")}
              {button("no")}
            </>
          ) : (
            button("ack")
          )}
          {sent && <span className="pr-who">{t("rules.ask.sent")}</span>}
        </div>
      ) : (
        <div className="pr-who">{t("rules.ask.other", { has: role ? "yes" : "no", role: role ?? "" })}</div>
      )}
    </div>
  );
}

/** Ответ на вопрос; отказ — заметкой. */
function useAnswer(p: RulePrompt) {
  const t = useT();
  const client = useQueryClient();
  const problemText = useProblemText();
  // Ответ уже ничего не решает: вопрос снимаем
  const useless = (e: unknown) => {
    if (!(e instanceof ApiError)) return "";
    if (e.status === 404) return t("rules.ask.gone");
    if (e.status === 409 && e.problem?.code === "BUSY") return t("rules.ask.busy");
    if (e.status === 409 && e.problem?.code === "NOT_RUNNABLE") return t("rules.ask.late");
    return "";
  };
  return async (value: Answer) => {
    prompts.setState((s) => ({ sent: new Set(s.sent).add(p.id) }));
    try {
      await answerRulePrompt(p.id, { answer: value });
    } catch (e) {
      // Поток успел раньше: вопрос уже снят своими словами
      if (prompts.getState().gone.has(p.id)) return;
      const word = useless(e);
      const denied = e instanceof ApiError && e.status === 403;
      addNote({ prompt: p, text: word || (denied ? t("rules.ask.denied") : problemText(e)) });
      if (word) dropPrompt(p.id);
      prompts.setState((s) => ({ sent: new Set([...s.sent].filter((id) => id !== p.id)) }));
      if (denied) void client.invalidateQueries({ queryKey: ["rulePrompts"] });
    }
  };
}
