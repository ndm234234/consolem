import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { Card, PageHead, PageTabs } from "../parts";
import {
  answeredInDemo,
  fetchOverview,
  interruptCliSession,
  isDemoMode,
  replyCliApproval,
  runWorkAction,
  sendCliTurn,
  takeoverCliSession,
  takeoverWork,
  useDemoSnapshot,
} from "./api";
import { AskRows, type Answer, type Other } from "./AskRows";
import { CliSessionView } from "./CliSessionView";
import {
  cliStateKey,
  cliStateTone,
  formatDuration,
  formatPct,
  formatTokens,
  isClosedWork,
  workStateKey,
} from "./format";
import { NowTab, useProblems } from "./NowTab";
import type { AgtCliSession, AgtKpiRow, AgtOverviewData, AgtQuestion, AgtWork } from "./types";
import { oldestFirst, useAgentWrites, useQuestions } from "./units";
import { useBusy } from "./useBusy";
import { WorkDetailView } from "./WorkDetailView";
import "./agt.css";

type TabId = "now" | "running" | "closed" | "cli" | "kpi" | "rules";
type OpenView = { kind: "work"; uid: string } | { kind: "cli"; id: string; draft?: string } | null;

const avg = <T,>(items: readonly T[], pick: (item: T) => number): number =>
  items.length ? items.reduce((sum, x) => sum + (pick(x) || 0), 0) / items.length : 0;

/** На что ответили, пока открыта консоль: сам вопрос система после ответа закрывает. */
const answeredStore = createStore<readonly string[]>(() => []);

const NO_WORKS: AgtOverviewData = { works: [], runs: [], kpis: [], cli_sessions: [], closed_window_hours: 24 };
/** Система не отдаёт ход работ: это не сбой, его вкладок просто нет */
const notServed = (e: unknown) => e instanceof ApiError && e.status === 404;

/** rules — обзор правил: вкладка рядом с работами. Хода работ нет — вопросы агентов, сбои и правила остаются. */
export function AgtOverview({ rules }: { rules: ReactNode }) {
  const t = useT();
  const problemText = useProblemText();
  const queryClient = useQueryClient();
  const demo = isDemoMode();
  const demoSnap = useDemoSnapshot();

  const liveQuery = useQuery({
    queryKey: ["agt", "overview"],
    queryFn: fetchOverview,
    enabled: !demo,
    retry: (count, e) => !notServed(e) && count < 2,
    refetchInterval: (query) => (notServed(query.state.error) ? false : 15_000),
  });

  const [tab, setTab] = useState<TabId>("now");
  const [opened, setOpened] = useState<OpenView>(null);
  const [other, setOther] = useState<Other>({ uid: null, text: "" });

  const read: AgtOverviewData | undefined = demo ? demoSnap.overview : liveQuery.data;
  const hasWorks = read !== undefined;
  const data = read ?? NO_WORKS;
  const unread = !hasWorks && !notServed(liveQuery.error) ? liveQuery.error : null;
  const answeredLog = useStore(answeredStore);

  const problems = useProblems(data.cli_sessions);
  const questions = useQuestions();
  const writes = useAgentWrites();
  const sending = useBusy();

  const refresh = async () => {
    if (!demo) await queryClient.invalidateQueries({ queryKey: ["agt", "overview"] });
  };

  /** Команда работе или сессии. Отказ — в уведомлении; false — ничего не изменилось. */
  const attempt = async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      await work();
    } catch (e) {
      toast(t("agt.overview.refused", { reason: problemText(e) }));
      return false;
    }
    await refresh();
    return true;
  };

  if (!demo && liveQuery.isPending) {
    return (
      <>
        <PageHead title={t("rules.overview")} sub={t("agt.overview.loading")} />
        <div className="sc" aria-busy="true" />
      </>
    );
  }

  const asks = questions.items.filter((q) => q.to === "person").toSorted(oldestFirst);
  const personQuestions = asks.filter((q) => q.type === "question");
  const waitingCount = asks.length;
  const attention = waitingCount + problems.count;

  // Работа ждёт, а вопроса к человеку нет — она остаётся здесь: иначе её не видно ни на одной вкладке
  const asked = new Set(personQuestions.map((q) => q.work_uid));
  const runningWorks = data.works.filter((w) => !isClosedWork(w) && !(w.state === "waiting" && asked.has(w.uid)));
  const closedWorks = data.works.filter((w) => isClosedWork(w));
  const activeSessions = data.cli_sessions.filter((s) => s.state !== "closed");
  const assistantSession = data.cli_sessions.find((s) => s.id === "cli-assistant") ?? data.cli_sessions[0];

  const handleAnswer = async (q: AgtQuestion, answer: Answer, text?: string): Promise<boolean> => {
    try {
      await sending.run(q.uid, () => writes.answer(q.uid, answer, text));
    } catch (e) {
      toast(t("agt.now.answerFailed", { reason: problemText(e) }));
      return false;
    }
    const said = {
      agree: q.recommendation || t("agt.waiting.agree"),
      other: text ?? "",
      allow: t("agt.waiting.allowed"),
      deny: t("agt.waiting.denied"),
    }[answer];
    const asked = q.type === "permission" ? q.command || q.title : q.title;
    answeredStore.setState((was) => [t("agt.waiting.answeredLine", { asked, said }), ...was], true);
    if (demo) answeredInDemo(q, answer === "allow");
    await refresh();
    return true;
  };
  const answerByUid = async (uid: string, choice: "agree" | "other", text?: string) => {
    const q = asks.find((x) => x.uid === uid);
    return q ? handleAnswer(q, choice, text) : false;
  };

  const handleApproval = async (sessionId: string, qid: string, allow: boolean) => {
    // Тот же запрос — вопрос агента на складе: ответ закрывает оба
    const session = data.cli_sessions.find((s) => s.id === sessionId);
    const cmd = session?.feed.find((it) => it.t === "ask" && it.qid === qid);
    const q = asks.find((x) => x.questioner === session?.name && cmd?.t === "ask" && x.command === cmd.cmd);
    if (q) {
      await handleAnswer(q, allow ? "allow" : "deny");
      return;
    }
    await attempt(() => replyCliApproval(sessionId, qid, allow));
  };

  const handleWorkAction = async (workId: string, action: "pause" | "resume" | "stop" | "message", text?: string) => {
    return attempt(() => runWorkAction(workId, action, text));
  };

  const handleTakeoverWork = async (workId: string) => {
    await attempt(async () => {
      const res = await takeoverWork(workId);
      setOpened({ kind: "cli", id: res.session_id });
    });
  };

  const handleSendTurn = (sessionId: string, text: string) => attempt(() => sendCliTurn(sessionId, text));

  const handleInterrupt = async (sessionId: string) => {
    await attempt(() => interruptCliSession(sessionId));
  };

  const handleTakeoverCli = async (sessionId: string) => {
    await attempt(() => takeoverCliSession(sessionId));
  };

  const workTabs: { id: TabId; label: string }[] = [
    { id: "running", label: t("agt.tab.running", { n: runningWorks.length }) },
    { id: "closed", label: t("agt.tab.closed", { n: closedWorks.length }) },
    { id: "cli", label: t("agt.tab.cli", { n: activeSessions.length }) },
    { id: "kpi", label: t("agt.tab.kpi") },
  ];
  const tabs: { id: TabId; label: string }[] = [
    { id: "now", label: attention ? t("agt.tab.nowCount", { n: attention }) : t("agt.tab.now") },
    ...(hasWorks ? workTabs : []),
    { id: "rules", label: t("agt.tab.rules") },
  ];

  const headActions = (
    <div className="agt-row">
      {!demo && (
        <Button small onClick={() => void refresh()}>
          <Icon name="refresh-cw" size={14} /> {t("agt.overview.refresh")}
        </Button>
      )}
      {assistantSession && (
        <Button primary small onClick={() => setOpened({ kind: "cli", id: assistantSession.id })}>
          <Icon name="message-square" size={14} /> {t("agt.overview.writeAssistant")}
        </Button>
      )}
    </div>
  );

  return (
    <>
      <PageHead title={t("rules.overview")} actions={headActions}>
        {opened === null && <PageTabs tabs={tabs} value={tab} onChange={setTab} />}
      </PageHead>

      <div className="sc">
        {opened?.kind === "work" ? (
          <WorkDetailView
            work={data.works.find((w) => w.uid === opened.uid)}
            questions={personQuestions.filter((q) => q.work_uid === opened.uid)}
            runs={data.runs.filter((r) => {
              const w = data.works.find((x) => x.uid === opened.uid);
              if (!w) return false;
              const stepIds = new Set(w.steps.map((s) => s.id));
              return r.work_id === w.id || stepIds.has(r.work_id);
            })}
            kpi={data.kpis.find((k) => {
              const w = data.works.find((x) => x.uid === opened.uid);
              return w ? k.work_id === w.id : false;
            })}
            session={data.cli_sessions.find((s) => s.work_uid === opened.uid)}
            assistantSessionId={assistantSession?.id}
            onBack={() => setOpened(null)}
            onOpenCli={(id, draft) => setOpened({ kind: "cli", id, ...(draft ? { draft } : {}) })}
            onAnswerQuestion={answerByUid}
            onAction={handleWorkAction}
            onTakeover={handleTakeoverWork}
          />
        ) : opened?.kind === "cli" ? (
          <CliSessionView
            session={data.cli_sessions.find((s) => s.id === opened.id)}
            linkedWork={data.works.find((w) => {
              const s = data.cli_sessions.find((x) => x.id === opened.id);
              return s?.work_uid ? w.uid === s.work_uid : false;
            })}
            initialDraft={opened.draft}
            onBack={() => setOpened(null)}
            onOpenWork={(uid) => setOpened({ kind: "work", uid })}
            onSendTurn={handleSendTurn}
            onInterrupt={handleInterrupt}
            onTakeover={handleTakeoverCli}
            onApproval={handleApproval}
          />
        ) : tab === "rules" ? (
          rules
        ) : (
          <div className="agt-stack">
            {unread !== null && (
              <div className="nt err" role="alert">
                {t("agt.overview.loadError", { reason: problemText(unread) })}
              </div>
            )}
            {tab === "now" && (
              <NowTab
                hasWorks={hasWorks}
                problems={problems}
                askError={questions.error}
                worksUnread={unread !== null}
                loading={questions.loading || problems.loading}
                waitingCount={waitingCount}
                waiting={
                  <AskRows
                    questions={asks}
                    other={other}
                    setOther={setOther}
                    onAnswer={handleAnswer}
                    busy={sending.busy}
                    mayAnswer={(uid) => questions.rights(uid).act("answer")}
                    workOf={(q) => {
                      const w = data.works.find((x) => x.uid === q.work_uid);
                      return w ? { id: w.id, open: () => setOpened({ kind: "work", uid: w.uid }) } : null;
                    }}
                    sessionOf={(q) => {
                      const s = data.cli_sessions.find((x) => x.name === q.questioner);
                      return s ? () => setOpened({ kind: "cli", id: s.id }) : null;
                    }}
                  />
                }
                answered={answeredLog.length > 0 && <Answered log={answeredLog} />}
                running={runningWorks}
                closed={closedWorks}
                onOpenWork={(uid) => setOpened({ kind: "work", uid })}
                onOpenCli={(id) => setOpened({ kind: "cli", id })}
                onRestart={(id) => void handleSendTurn(id, "restart")}
                onAllClosed={() => setTab("closed")}
              />
            )}

            {tab === "running" && (
              <RunningTab
                works={runningWorks}
                runs={data.runs.filter(
                  (r) =>
                    r.status !== "done" &&
                    r.status !== "cancelled" &&
                    r.status !== "rejected" &&
                    r.status !== "closed" &&
                    r.status !== "final",
                )}
                onOpenWork={(uid) => setOpened({ kind: "work", uid })}
              />
            )}

            {tab === "closed" && (
              <ClosedTab works={closedWorks} kpis={data.kpis} onOpenWork={(uid) => setOpened({ kind: "work", uid })} />
            )}

            {tab === "cli" && (
              <CliTab sessions={data.cli_sessions} onOpenCli={(id) => setOpened({ kind: "cli", id })} />
            )}

            {tab === "kpi" && (
              <KpiTab kpis={data.kpis} works={data.works} onOpenWork={(uid) => setOpened({ kind: "work", uid })} />
            )}
          </div>
        )}
      </div>
    </>
  );
}

function Answered({ log }: { log: readonly string[] }) {
  const t = useT();
  return (
    <Card title={t("agt.waiting.answeredHead")}>
      <div className="agt-stack">
        {log.map((line, i) => (
          <div key={`${line}-${i}`} className="agt-meta">
            {line}
          </div>
        ))}
      </div>
    </Card>
  );
}

function WorkCardSummary({
  work,
  extra,
  onOpen,
}: {
  work: AgtWork;
  extra?: React.ReactNode;
  onOpen: (uid: string) => void;
}) {
  const t = useT();
  return (
    <div className="agt-card-item">
      <div className="agt-meta">{`${work.id} · ${t(workStateKey(work.state))} · ${work.kind}`}</div>
      <div className="agt-card-title">
        <button type="button" className="lk" onClick={() => onOpen(work.uid)}>
          {work.name}
        </button>
      </div>
      {work.subject && <p className="sub">{work.subject}</p>}
      {work.steps.length > 0 && (
        <div className="agt-steps-bar">
          {work.steps.map((st) => (
            <span key={st.uid} className={st.state} title={st.name} />
          ))}
        </div>
      )}
      {work.now && <div>{work.now}</div>}
      {extra}
    </div>
  );
}

function RunningTab({
  works,
  runs,
  onOpenWork,
}: {
  works: readonly AgtWork[];
  runs: readonly AgtOverviewData["runs"][number][];
  onOpenWork: (uid: string) => void;
}) {
  const t = useT();
  return (
    <div className="agt-stack">
      {works.length === 0 ? (
        <p className="sub">{t("agt.running.empty")}</p>
      ) : (
        works.map((w) => <WorkCardSummary key={w.uid} work={w} onOpen={onOpenWork} />)
      )}

      {runs.length > 0 && (
        <Card title={t("agt.running.liveRuns")}>
          <div className="agt-stack">
            {runs.map((run) => (
              <div key={run.uid}>
                <strong>{run.doing || run.name}</strong>{" "}
                <span className="agt-meta">
                  {[run.task, run.model, t("agt.running.budget", { budget: run.budget || t("agt.common.none") })]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function ClosedTab({
  works,
  kpis,
  onOpenWork,
}: {
  works: readonly AgtWork[];
  kpis: readonly AgtKpiRow[];
  onOpenWork: (uid: string) => void;
}) {
  const t = useT();
  if (works.length === 0) return <p className="sub">{t("agt.closed.empty")}</p>;
  return (
    <div className="agt-stack">
      {works.map((w) => {
        const kpi = kpis.find((k) => k.work_id === w.id);
        const human = Boolean(w.human_intervened || kpi?.human_intervened);
        return (
          <WorkCardSummary
            key={w.uid}
            work={w}
            onOpen={onOpenWork}
            extra={
              <div className="agt-row">
                {w.summary && <span className="agt-meta">{t("agt.closed.outcome", { text: w.summary })}</span>}
                {human && <span className="agt-badge warn">{t("agt.closed.humanBadge")}</span>}
              </div>
            }
          />
        );
      })}
    </div>
  );
}

function CliTab({ sessions, onOpenCli }: { sessions: readonly AgtCliSession[]; onOpenCli: (id: string) => void }) {
  const t = useT();
  if (sessions.length === 0) return <p className="sub">{t("agt.cli.empty")}</p>;
  return (
    <Card title={t("agt.tab.cli", { n: sessions.length })}>
      <div className="agt-table-wrap">
        <table className="agt-table">
          <thead>
            <tr>
              <th>{t("agt.cli.colSession")}</th>
              <th>{t("agt.cli.colRole")}</th>
              <th>{t("agt.cli.colEngine")}</th>
              <th>{t("agt.cli.colState")}</th>
              <th className="num">{t("agt.cli.colUsage")}</th>
              <th>{t("agt.cli.colAction")}</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => {
              const total = s.usage[0] + s.usage[1];
              return (
                <tr key={s.id}>
                  <td>
                    <button type="button" className="lk" onClick={() => onOpenCli(s.id)}>
                      {s.name}
                    </button>
                  </td>
                  <td>{s.role}</td>
                  <td>{s.source_label || s.engine}</td>
                  <td>
                    <span className={`agt-badge ${cliStateTone(s.state)}`.trim()}>{t(cliStateKey(s.state))}</span>
                  </td>
                  <td className="num">{formatTokens(t, total)}</td>
                  <td>
                    <Button small onClick={() => onOpenCli(s.id)}>
                      {t("agt.cli.openBtn")}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function KpiTab({
  kpis,
  works,
  onOpenWork,
}: {
  kpis: readonly AgtKpiRow[];
  works: readonly AgtWork[];
  onOpenWork: (uid: string) => void;
}) {
  const t = useT();
  const autonomous = kpis.filter((k) => !k.human_intervened);
  const intervened = kpis.length - autonomous.length;
  if (autonomous.length === 0) return <p className="sub">{t("agt.kpi.empty")}</p>;

  const asked = autonomous.reduce((sum, x) => sum + (x.human_stops || 0), 0);
  const overrideRatio = asked
    ? autonomous.reduce((sum, x) => sum + (x.override_rate || 0) * (x.human_stops || 0), 0) / asked
    : null;
  const reviewed = autonomous.filter((x) => x.review_waves > 0);
  const totalDefects = autonomous.reduce((sum, x) => sum + (x.escaped_defects || 0), 0);

  const cards = [
    { label: t("agt.kpi.asked"), value: String(asked), hint: t("agt.kpi.askedHint", { n: autonomous.length }) },
    {
      label: t("agt.kpi.wait"),
      value: formatDuration(
        t,
        avg(autonomous, (x) => x.human_wait_s),
      ),
      hint: t("agt.kpi.waitHint"),
    },
    {
      label: t("agt.kpi.override"),
      value: overrideRatio === null ? t("agt.common.none") : formatPct(overrideRatio),
      hint: t("agt.kpi.overrideHint"),
    },
    {
      label: t("agt.kpi.wall"),
      value: formatDuration(
        t,
        avg(autonomous, (x) => x.wall_s),
      ),
      hint: t("agt.kpi.wallHint"),
    },
    {
      label: t("agt.kpi.active"),
      value: formatDuration(
        t,
        avg(autonomous, (x) => x.active_s),
      ),
      hint: t("agt.kpi.activeHint"),
    },
    {
      label: t("agt.kpi.waves"),
      value: avg(autonomous, (x) => x.review_waves)
        .toFixed(1)
        .replace(".", ","),
      hint: t("agt.kpi.wavesHint"),
    },
    {
      label: t("agt.kpi.rejected"),
      value: formatPct(avg(reviewed, (x) => x.rejected_findings_rate)),
      hint: t("agt.kpi.rejectedHint"),
    },
    { label: t("agt.kpi.defects"), value: String(totalDefects), hint: t("agt.kpi.defectsHint") },
  ];

  return (
    <div className="agt-stack">
      <p className="sub">{t("agt.kpi.summary", { autonomous: autonomous.length, intervened })}</p>
      <div className="agt-kpis">
        {cards.map((c) => (
          <div key={c.label} className="agt-kpi">
            <span className="agt-meta">{c.label}</span>
            <b>{c.value}</b>
            <span className="agt-meta">{c.hint}</span>
          </div>
        ))}
      </div>

      <Card title={t("agt.kpi.byWorks")}>
        <div className="agt-table-wrap">
          <table className="agt-table">
            <thead>
              <tr>
                <th>{t("agt.kpi.colWork")}</th>
                <th>{t("agt.kpi.colRoute")}</th>
                <th className="num">{t("agt.kpi.colAsked")}</th>
                <th className="num">{t("agt.kpi.colWait")}</th>
                <th className="num">{t("agt.kpi.colWall")}</th>
                <th className="num">{t("agt.kpi.colDefects")}</th>
                <th>{t("agt.kpi.colOrigin")}</th>
                <th>{t("agt.kpi.colLead")}</th>
                <th>{t("agt.kpi.colTokens")}</th>
              </tr>
            </thead>
            <tbody>
              {kpis.map((row) => {
                const linked = works.find((w) => w.id === row.work_id);
                return (
                  <tr key={row.uid}>
                    <td>
                      <div>
                        {linked ? (
                          <button type="button" className="lk" onClick={() => onOpenWork(linked.uid)}>
                            {row.name}
                          </button>
                        ) : (
                          row.name
                        )}
                      </div>
                      {row.work_id && <div className="agt-meta">{row.work_id}</div>}
                    </td>
                    <td>{row.route || t("agt.common.none")}</td>
                    <td className="num">{row.human_stops}</td>
                    <td className="num">{formatDuration(t, row.human_wait_s)}</td>
                    <td className="num">{formatDuration(t, row.wall_s)}</td>
                    <td className="num">{row.escaped_defects}</td>
                    <td>{row.defect_origin || t("agt.common.none")}</td>
                    <td>{row.human_intervened ? t("agt.kpi.leadHuman") : t("agt.kpi.leadAuto")}</td>
                    <td>{row.tokens_by_stage || t("agt.common.none")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
