import { useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useNow } from "../../../core/now";
import { Button } from "../../../ui/Button";
import { brokenRules, type BrokenRule } from "../broken";
import { useTill } from "../idle";
import { Card } from "../parts";
import { useLists } from "../queries";
import { useFires } from "../useFires";
import { goneName, traceUnits, useTraceText } from "../useTraceText";
import { usePage, view } from "../view";
import { useRuleWords, useUnits } from "../words";
import { workStateKey } from "./format";
import type { AgtCliSession, AgtWork, AiAccount, GitAccount } from "./types";
import { useAiAccounts, useGitAccounts } from "./units";

interface Accounts {
  ai: readonly AiAccount[];
  git: readonly GitAccount[];
  error: unknown;
}
/** Учётные записи, с которыми работают агенты: их сбой останавливает работу. */
function useAccounts(): Accounts {
  const ai = useAiAccounts();
  const git = useGitAccounts();
  return { ai: ai.items, git: git.items, error: ai.error ?? git.error };
}

/** Исчерпанная квота вернётся сама: сбоем она станет, только когда её ждёт сессия. */
const aiBroken = (a: AiAccount) =>
  a.enabled && !a.drain && a.state !== "cooldown" && (a.state === "auth_error" || a.last_error !== "");
const gitBroken = (a: GitAccount) => a.enabled && a.last_probe_ok === false;

function useBrokenRules(): BrokenRule[] {
  const { rules } = useLists();
  const now = useNow(30_000);
  const fires = useFires(rules.map((r) => r.id));
  return brokenRules(rules, fires, now);
}

/** Что не работает сейчас: сессии, учётные записи, правила. */
export function useProblems(sessions: readonly AgtCliSession[]) {
  const accounts = useAccounts();
  const rules = useBrokenRules();
  const failed = sessions.filter((s) => s.state === "failed");
  const blocked = sessions.filter((s) => s.state === "waiting_account");
  const ai = accounts.ai.filter(aiBroken);
  const git = accounts.git.filter(gitBroken);
  return {
    failed,
    blocked,
    ai,
    git,
    rules,
    error: accounts.error,
    count: failed.length + blocked.length + ai.length + git.length + rules.length,
  };
}
type Problems = ReturnType<typeof useProblems>;

interface NowProps {
  problems: Problems;
  /** Почему вопросы агентов не прочитаны */
  askError: unknown;
  waitingCount: number;
  /** Вопросы и запросы разрешений: на них отвечают на месте */
  waiting: ReactNode;
  /** Система отдаёт ход работ: без него «Идёт сейчас» и «Закрыто» нет */
  hasWorks: boolean;
  running: readonly AgtWork[];
  closed: readonly AgtWork[];
  answered: ReactNode;
  onOpenWork: (uid: string) => void;
  onOpenCli: (id: string) => void;
  onRestart: (id: string) => void;
  onAllClosed: () => void;
}
/** «Важное»: сначала то, что ждёт человека, потом сбои, потом ход работ и итоги за сутки. */
export function NowTab(props: NowProps) {
  const { problems, askError, waitingCount, waiting, hasWorks, running, closed, answered, onOpenWork, onAllClosed } =
    props;
  const t = useT();
  const problemText = useProblemText();
  const calm = waitingCount + problems.count === 0;
  const askUnread = askError !== null && askError !== undefined;
  const unread = askUnread || (problems.error !== null && problems.error !== undefined);
  return (
    <div className="now-box">
      {askUnread && (
        <div className="nt err" role="alert">
          {t("agt.now.questionsUnread", { reason: problemText(askError) })}
        </div>
      )}
      {unread && !askUnread && (
        <div className="nt err" role="alert">
          {t("agt.now.unread", { reason: problemText(problems.error) })}
        </div>
      )}
      {calm && !unread && <div className="nt ok">{t("agt.now.calm")}</div>}
      <div className={calm ? "now calm" : "now"}>
        {!calm && (
          <div className="now-col">
            {waitingCount > 0 && <Card title={t("agt.now.answer", { n: waitingCount })}>{waiting}</Card>}
            {problems.count > 0 && (
              <Card title={t("agt.now.broken", { n: problems.count })}>
                <ProblemRows {...props} />
              </Card>
            )}
            {answered}
          </div>
        )}
        {hasWorks && (
          <div className="now-col">
            <Card title={t("agt.now.running", { n: running.length })}>
              {running.length ? (
                <Rows>
                  {running.map((w) => (
                    <WorkRow key={w.uid} work={w} onOpen={onOpenWork} />
                  ))}
                </Rows>
              ) : (
                <p className="sub">{t("agt.now.noRunning")}</p>
              )}
            </Card>
            <Card
              title={t("agt.now.closed", { n: closed.length })}
              actions={
                closed.length > 0 && (
                  <button type="button" className="lk lk-act" onClick={onAllClosed}>
                    {t("agt.now.allClosed")}
                  </button>
                )
              }
            >
              {closed.length ? (
                <ul className="now-list">
                  {closed.slice(0, SHOWN_CLOSED).map((w) => (
                    <ClosedRow key={w.uid} work={w} onOpen={onOpenWork} />
                  ))}
                </ul>
              ) : (
                <p className="sub">{t("agt.now.noClosed")}</p>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

const SHOWN = 5;
const SHOWN_CLOSED = 3;
/** Первые строки; остальные открывает кнопка. */
function Rows({ children }: { children: ReactNode[] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="now-list">{all ? children : children.slice(0, SHOWN)}</ul>
      {!all && children.length > SHOWN && (
        <button type="button" className="lk lk-act" onClick={() => setAll(true)}>
          {t("agt.now.showAll", { n: children.length })}
        </button>
      )}
    </>
  );
}

interface RowProps {
  tag: string;
  title: ReactNode;
  text: string;
  action: ReactNode;
}
function ProblemRow({ tag, title, text, action }: RowProps) {
  return (
    <li>
      <div className="now-main">
        <div className="now-ti">
          <span className="st-dot st-nosignal" aria-hidden="true" />
          {title}
          <span className="tag">{tag}</span>
        </div>
        <p className="sub">{text}</p>
      </div>
      <div className="now-act">{action}</div>
    </li>
  );
}

function ProblemRows({ problems, onOpenCli, onRestart }: NowProps) {
  const t = useT();
  const { open } = usePage();
  const till = useTill();
  const words = useRuleWords(problems.rules.map((b) => b.rule));
  const units = useUnits(traceUnits(problems.rules.map((b) => b.last)));
  const trace = useTraceText(words, units);
  const why = (reason: string | undefined) => reason || t("agt.now.noReason");
  const accounts = (
    <Button small onClick={() => open({ type: "credentials" })}>
      {t("agt.now.openAccounts")}
    </Button>
  );
  const session = (s: AgtCliSession) => (
    <button type="button" className="lk" onClick={() => onOpenCli(s.id)}>
      {s.name}
    </button>
  );
  const showRuns = (id: string) => {
    view.setState({ trace: "fail" });
    open({ type: "rule", id }, "runs");
  };
  const reasonOf = ({ last }: BrokenRule) => {
    const step = last.steps.find((s) => s.state === "fail" && s.reason);
    if (!step) return "";
    const gone = goneName(step);
    const text = gone ? t("agt.now.gone", { name: gone }) : trace.message(step.reason);
    return text.charAt(0).toLocaleUpperCase() + text.slice(1);
  };
  return (
    <Rows>
      {[
        ...problems.failed.map((s) => (
          <ProblemRow
            key={s.id}
            tag={t("agt.now.tagSession")}
            title={session(s)}
            text={t("agt.now.sessionFailed", { reason: why(s.why) })}
            action={
              <Button small onClick={() => onRestart(s.id)}>
                {t("agt.waiting.restart")}
              </Button>
            }
          />
        )),
        ...problems.blocked.map((s) => (
          <ProblemRow
            key={s.id}
            tag={t("agt.now.tagSession")}
            title={session(s)}
            text={t("agt.now.sessionBlocked", { reason: why(s.why) })}
            action={accounts}
          />
        )),
        ...problems.ai.map((a) => (
          <ProblemRow
            key={a.uid}
            tag={t("agt.now.tagAi")}
            title={<b>{a.name}</b>}
            text={t("agt.now.aiFailed", { reason: why(a.last_error) })}
            action={accounts}
          />
        )),
        ...problems.git.map((a) => (
          <ProblemRow
            key={a.uid}
            tag={t("agt.now.tagGit")}
            title={<b>{a.name}</b>}
            text={t("agt.now.gitFailed", { reason: why(a.last_error) })}
            action={accounts}
          />
        )),
        ...problems.rules.map((b) => (
          <ProblemRow
            key={b.rule.id}
            tag={t("agt.now.tagRule")}
            title={
              <button type="button" className="lk" onClick={() => open({ type: "rule", id: b.rule.id })}>
                {b.rule.name}
              </button>
            }
            text={t("agt.now.ruleFailed", { reason: why(reasonOf(b)), n: b.bad, at: till(b.last.at) })}
            action={
              <Button small onClick={() => showRuns(b.rule.id)}>
                {t("rules.over.show")}
              </Button>
            }
          />
        )),
      ]}
    </Rows>
  );
}

interface WorkRowProps {
  work: AgtWork;
  onOpen: (uid: string) => void;
}
function WorkRow({ work: w, onOpen }: WorkRowProps) {
  const t = useT();
  // У сценария свой список заданий; у отдельного задания полоса показывает его части
  const plan = w.scenario_steps ?? [];
  const at = w.scenario_at ?? 0;
  const inScenario = at > 0 && at <= plan.length;
  const bar = inScenario
    ? plan.map((name, i) => ({ key: name, state: i + 1 < at ? "done" : i + 1 === at ? "running" : "queued" }))
    : w.steps.map((st) => ({ key: st.uid, state: st.state }));
  const where = inScenario ? t("agt.now.taskOf", { at, n: plan.length, name: plan[at - 1] ?? "" }) : "";
  return (
    <li>
      <div className="now-main">
        <div className="now-ti">
          <button type="button" className="lk" onClick={() => onOpen(w.uid)}>
            {w.name}
          </button>
          {w.state !== "running" && <span className="tag">{t(workStateKey(w.state))}</span>}
        </div>
        {bar.length > 0 && (
          <div className="agt-steps-bar" aria-hidden="true">
            {bar.map((s) => (
              <span key={s.key} className={s.state} />
            ))}
          </div>
        )}
        <p className="sub">{[where, w.now].filter(Boolean).join(". ")}</p>
      </div>
    </li>
  );
}

function ClosedRow({ work: w, onOpen }: WorkRowProps) {
  const t = useT();
  const bad = w.state === "rejected" || w.state === "cancelled";
  return (
    <li>
      <div className="now-main">
        <div className="now-ti">
          <button type="button" className="lk" onClick={() => onOpen(w.uid)}>
            {w.name}
          </button>
          {bad && <span className="tag">{t(workStateKey(w.state))}</span>}
        </div>
        {w.summary && <p className="sub">{w.summary}</p>}
      </div>
    </li>
  );
}
