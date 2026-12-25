import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNamedRules } from "../../../core/rules";
import { unitsQuery } from "../../../core/units/lists";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { Card, PageHead, PageTabs } from "../parts";
import {
  answerQuestion,
  deleteClosedWork,
  fetchCliSession,
  fetchOverview,
  interruptCliSession,
  isDemoMode,
  replyCliApproval,
  resumeCliSession,
  runWorkAction,
  sendCliTurn,
  takeoverCliSession,
  takeoverWork,
  useDemoSnapshot,
} from "./api";
import { CliSessionView, type ResumeCliOpts } from "./CliSessionView";
import {
  cliStateKey,
  cliStateTone,
  formatDuration,
  formatPct,
  formatTokens,
  isClosedWork,
  workStateKey,
} from "./format";
import { buildScenarioProgress, type ScenarioProgress, type ScenarioStepLabels } from "./scenarioProgress";
import type { AgtCliSession, AgtKpiRow, AgtOverviewData, AgtQuestion, AgtWork } from "./types";
import { WorkDetailView } from "./WorkDetailView";
import "./agt.css";

type TabId = "waiting" | "running" | "closed" | "cli" | "kpi";
type OpenView =
  { kind: "work"; uid: string } | { kind: "cli"; id: string; draft?: string; backToWorkUid?: string } | null;

const avg = <T,>(items: readonly T[], pick: (item: T) => number): number =>
  items.length ? items.reduce((sum, x) => sum + (pick(x) || 0), 0) / items.length : 0;

export function AgtOverview() {
  const t = useT();
  const problemText = useProblemText();
  const queryClient = useQueryClient();
  const { can } = useSystem();
  const demo = isDemoMode();
  const demoSnap = useDemoSnapshot();
  const rulesQuery = useNamedRules();
  const tasksQuery = useQuery({
    ...unitsQuery({ kind: "job.task" }),
    enabled: !demo && can("listUnits"),
  });
  const stepDefsQuery = useQuery({
    ...unitsQuery({ kind: "job.step" }),
    enabled: !demo && can("listUnits"),
  });

  const liveQuery = useQuery({
    queryKey: ["agt", "overview"],
    queryFn: fetchOverview,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
  });

  const [tab, setTab] = useState<TabId>("waiting");
  const [opened, setOpened] = useState<OpenView>(null);
  const [otherQ, setOtherQ] = useState<string | null>(null);
  const [otherText, setOtherText] = useState("");
  const [liveAnswered, setLiveAnswered] = useState<string[]>([]);

  const data: AgtOverviewData | undefined = demo ? demoSnap.overview : liveQuery.data;
  const answeredLog = demo ? demoSnap.answeredLog : liveAnswered;
  const scenarioCatalogReady = demo || (!rulesQuery.isLoading && !tasksQuery.isLoading && !stepDefsQuery.isLoading);
  const stepLabels = useMemo<ScenarioStepLabels>(
    () => ({
      loop: (label, max) => t("agt.work.stepLoop", { label, max }),
      parallel: (label) => t("agt.work.stepParallel", { label }),
      generic: (n) => t("agt.work.stepGeneric", { n }),
    }),
    [t],
  );
  const progressByWorkUid = useMemo(() => {
    const map = new Map<string, ScenarioProgress>();
    if (!data) return map;
    const rulesList = demo || !scenarioCatalogReady ? [] : (rulesQuery.data ?? []);
    const tasksList = demo ? [] : (tasksQuery.data ?? []);
    const stepDefsList = demo ? [] : (stepDefsQuery.data ?? []);
    for (const w of data.works) {
      map.set(w.uid, buildScenarioProgress(w, rulesList, tasksList, stepDefsList, stepLabels));
    }
    return map;
  }, [data, demo, scenarioCatalogReady, rulesQuery.data, tasksQuery.data, stepDefsQuery.data, stepLabels]);

  const openedCliId = opened?.kind === "cli" ? opened.id : null;
  const inOverviewSession = openedCliId ? data?.cli_sessions.find((s) => s.id === openedCliId) : undefined;
  const cliSessionQuery = useQuery({
    queryKey: ["agt", "cli-session", openedCliId ?? ""],
    queryFn: () => fetchCliSession(openedCliId ?? ""),
    enabled: !demo && openedCliId !== null,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: false,
    refetchInterval: (q) => {
      const st = q.state.data?.state ?? inOverviewSession?.state;
      return st === "running" || st === "interrupting" ? 2_500 : false;
    },
  });

  const activeCliIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (demo || !openedCliId || cliSessionQuery.dataUpdatedAt === 0) return;
    const st = cliSessionQuery.data?.state;
    const active = st === "running" || st === "interrupting";
    if (active || activeCliIdRef.current === openedCliId) {
      activeCliIdRef.current = active ? openedCliId : null;
      void queryClient.invalidateQueries({ queryKey: ["agt", "overview"] });
    }
  }, [demo, openedCliId, cliSessionQuery.data?.state, cliSessionQuery.dataUpdatedAt, queryClient]);

  const refresh = async () => {
    if (!demo) {
      await queryClient.invalidateQueries({ queryKey: ["agt", "overview"] });
      if (openedCliId) {
        await queryClient.invalidateQueries({ queryKey: ["agt", "cli-session", openedCliId] });
      }
    }
  };

  if (!demo && liveQuery.isPending) {
    return (
      <>
        <PageHead title={t("rules.overview")} sub={t("agt.overview.loading")} />
        <div className="sc" aria-busy="true" />
      </>
    );
  }

  if (!data) {
    return (
      <>
        <PageHead title={t("rules.overview")} />
        <div className="sc">
          <div className="nt err" role="alert">
            {t("agt.overview.loadError", {
              reason: liveQuery.error ? problemText(liveQuery.error) : t("agt.common.none"),
            })}
          </div>
        </div>
      </>
    );
  }

  const personQuestions = data.questions.filter((q) => q.to === "person");
  const pendingPerms = data.cli_sessions.flatMap((s) =>
    s.feed
      .filter((it): it is Extract<typeof it, { t: "ask" }> => it.t === "ask" && !it.answer)
      .map((ask) => ({ session: s, ask })),
  );
  const waitingAccountSessions = data.cli_sessions.filter((s) => s.state === "waiting_account");
  const waitingCount = personQuestions.length + pendingPerms.length + waitingAccountSessions.length;

  const runningWorks = data.works.filter((w) => !isClosedWork(w) && w.state !== "waiting" && w.state !== "idle");
  const closedWorks = data.works.filter((w) => isClosedWork(w));
  const activeSessions = data.cli_sessions.filter((s) => s.state !== "closed");
  const assistantSession = data.cli_sessions.find((s) => s.id === "cli-assistant") ?? data.cli_sessions[0];
  const openedWork = opened?.kind === "work" ? data.works.find((w) => w.uid === opened.uid) : undefined;
  const resolvedCliSession = demo ? inOverviewSession : (cliSessionQuery.data ?? inOverviewSession);
  const cliSessionLoading = !demo && opened?.kind === "cli" && !resolvedCliSession && cliSessionQuery.isPending;
  const handleCliBack = () => {
    if (opened?.kind === "cli" && opened.backToWorkUid) {
      setOpened({ kind: "work", uid: opened.backToWorkUid });
    } else {
      setOpened(null);
    }
  };

  const handleAnswer = async (uid: string, choice: "agree" | "other", text?: string) => {
    await answerQuestion(uid, choice, text);
    if (!demo) {
      const q = data.questions.find((x) => x.uid === uid);
      if (q) setLiveAnswered((prev) => [q.title, ...prev]);
    }
    await refresh();
  };

  const handleApproval = async (sessionId: string, qid: string, allow: boolean) => {
    await replyCliApproval(sessionId, qid, allow);
    await refresh();
  };

  const handleWorkAction = async (workId: string, action: "pause" | "resume" | "stop" | "message", text?: string) => {
    await runWorkAction(workId, action, text);
    await refresh();
  };

  const handleDeleteWork = async (workId: string) => {
    await deleteClosedWork(workId);
    setOpened((cur) => {
      if (cur?.kind !== "work") return cur;
      const openWork = data.works.find((w) => w.uid === cur.uid);
      if (!openWork || openWork.id === workId || openWork.uid === workId) return null;
      return cur;
    });
    await refresh();
  };

  const handleTakeoverWork = async (workId: string) => {
    const res = await takeoverWork(workId);
    await refresh();
    const backUid = opened?.kind === "work" ? opened.uid : undefined;
    setOpened({ kind: "cli", id: res.session_id, ...(backUid ? { backToWorkUid: backUid } : {}) });
  };

  const handleSendTurn = async (sessionId: string, text: string) => {
    await sendCliTurn(sessionId, text);
    await refresh();
  };

  const handleResumeCli = async (sessionId: string, text: string, opts?: ResumeCliOpts): Promise<string> => {
    const res = await resumeCliSession(sessionId, text, opts);
    if (!demo) {
      const prev = resolvedCliSession;
      const optimistic: AgtCliSession = {
        id: res.sessionId,
        name: prev?.name || `CLI · ${res.sessionId}`,
        role: prev?.role || "resumed",
        engine: prev?.engine || "",
        ...(prev?.source_label ? { source_label: prev.source_label } : {}),
        state: "running",
        auto: false,
        human: true,
        ...(prev?.work_uid ? { work_uid: prev.work_uid } : {}),
        can_resume: true,
        resumed_from: sessionId,
        usage: prev?.usage ?? [0, 0, 0],
        feed: [],
      };
      queryClient.setQueryData(["agt", "cli-session", res.sessionId], optimistic);
    }
    setOpened((cur) => (cur?.kind === "cli" ? { ...cur, id: res.sessionId } : { kind: "cli", id: res.sessionId }));
    if (!demo) {
      void queryClient.invalidateQueries({ queryKey: ["agt", "overview"] });
      void queryClient.invalidateQueries({ queryKey: ["agt", "cli-session", res.sessionId] });
      if (res.sessionId !== sessionId) {
        void queryClient.invalidateQueries({ queryKey: ["agt", "cli-session", sessionId] });
      }
    }
    return res.sessionId;
  };

  const handleInterrupt = async (sessionId: string) => {
    await interruptCliSession(sessionId);
    await refresh();
  };

  const handleTakeoverCli = async (sessionId: string) => {
    await takeoverCliSession(sessionId);
    await refresh();
  };

  const tabs: { id: TabId; label: string }[] = [
    { id: "waiting", label: t("agt.tab.waiting", { n: waitingCount }) },
    { id: "running", label: t("agt.tab.running", { n: runningWorks.length }) },
    { id: "closed", label: t("agt.tab.closed", { n: closedWorks.length }) },
    { id: "cli", label: t("agt.tab.cli", { n: activeSessions.length }) },
    { id: "kpi", label: t("agt.tab.kpi") },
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
      <PageHead
        title={t("rules.overview")}
        sub={waitingCount > 0 ? t("agt.overview.subWaiting", { n: waitingCount }) : t("agt.overview.subClear")}
        actions={headActions}
      >
        {opened === null && <PageTabs tabs={tabs} value={tab} onChange={setTab} />}
      </PageHead>

      <div className="sc">
        {opened?.kind === "work" ? (
          <WorkDetailView
            work={openedWork}
            progress={openedWork ? progressByWorkUid.get(openedWork.uid) : undefined}
            questions={personQuestions.filter((q) => q.work_uid === opened.uid)}
            runs={data.runs.filter((r) => {
              if (!openedWork) return false;
              const stepIds = new Set(openedWork.steps.map((s) => s.id));
              return r.work_id === openedWork.id || stepIds.has(r.work_id);
            })}
            kpi={data.kpis.find((k) => (openedWork ? k.work_id === openedWork.id : false))}
            session={(() => {
              const direct = data.cli_sessions.find(
                (s) => s.work_uid === opened.uid || (openedWork ? s.id === openedWork.id : false),
              );
              if (direct || !openedWork) return direct;
              const stepIds = new Set(openedWork.steps.map((st) => st.id));
              const stepUids = new Set(openedWork.steps.map((st) => st.uid));
              return (
                data.cli_sessions.find(
                  (s) =>
                    s.state === "running" && (stepIds.has(s.id) || (s.work_uid ? stepUids.has(s.work_uid) : false)),
                ) ?? data.cli_sessions.find((s) => stepIds.has(s.id) || (s.work_uid ? stepUids.has(s.work_uid) : false))
              );
            })()}
            cliSessions={data.cli_sessions}
            onBack={() => setOpened(null)}
            onOpenCli={(id, draft, backToWorkUid) =>
              setOpened({
                kind: "cli",
                id,
                ...(draft ? { draft } : {}),
                ...(backToWorkUid ? { backToWorkUid } : {}),
              })
            }
            onAnswerQuestion={handleAnswer}
            onAction={handleWorkAction}
            onTakeover={handleTakeoverWork}
            onDelete={handleDeleteWork}
          />
        ) : opened?.kind === "cli" ? (
          cliSessionLoading ? (
            <div className="agt-stack">
              <div className="agt-row">
                <button type="button" className="lk" onClick={handleCliBack}>
                  {t("agt.work.back")}
                </button>
              </div>
              <Card title={opened.id}>
                <p className="sub" aria-busy="true">
                  {t("agt.cli.loading")}
                </p>
              </Card>
            </div>
          ) : (
            <CliSessionView
              session={resolvedCliSession}
              linkedWork={data.works.find((w) => {
                if (
                  resolvedCliSession?.work_uid &&
                  (w.uid === resolvedCliSession.work_uid ||
                    w.steps.some((st) => st.uid === resolvedCliSession.work_uid))
                ) {
                  return true;
                }
                return opened.backToWorkUid ? w.uid === opened.backToWorkUid : false;
              })}
              initialDraft={opened.draft}
              onBack={handleCliBack}
              onOpenWork={(uid) => setOpened({ kind: "work", uid })}
              onSendTurn={handleSendTurn}
              onResume={handleResumeCli}
              onInterrupt={handleInterrupt}
              onTakeover={handleTakeoverCli}
              onApproval={handleApproval}
            />
          )
        ) : (
          <div className="agt-stack">
            {tab === "waiting" && (
              <WaitingTab
                questions={personQuestions}
                pendingPerms={pendingPerms}
                waitingAccountSessions={waitingAccountSessions}
                answeredLog={answeredLog}
                otherQ={otherQ}
                otherText={otherText}
                setOtherQ={setOtherQ}
                setOtherText={setOtherText}
                onAgree={(uid) => void handleAnswer(uid, "agree")}
                onSendOther={(uid, text) => void handleAnswer(uid, "other", text)}
                onApproval={(sid, qid, allow) => void handleApproval(sid, qid, allow)}
                onOpenWork={(uid) => setOpened({ kind: "work", uid })}
                onOpenCli={(id) => setOpened({ kind: "cli", id })}
              />
            )}

            {tab === "running" && (
              <RunningTab
                works={runningWorks}
                progressByWorkUid={progressByWorkUid}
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
              <ClosedTab
                works={closedWorks}
                progressByWorkUid={progressByWorkUid}
                kpis={data.kpis}
                onOpenWork={(uid) => setOpened({ kind: "work", uid })}
                onDeleteWork={handleDeleteWork}
              />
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

function WaitingTab({
  questions,
  pendingPerms,
  waitingAccountSessions,
  answeredLog,
  otherQ,
  otherText,
  setOtherQ,
  setOtherText,
  onAgree,
  onSendOther,
  onApproval,
  onOpenWork,
  onOpenCli,
}: {
  questions: readonly AgtQuestion[];
  pendingPerms: readonly { session: AgtCliSession; ask: Extract<AgtCliSession["feed"][number], { t: "ask" }> }[];
  waitingAccountSessions: readonly AgtCliSession[];
  answeredLog: readonly string[];
  otherQ: string | null;
  otherText: string;
  setOtherQ: (uid: string | null) => void;
  setOtherText: (v: string) => void;
  onAgree: (uid: string) => void;
  onSendOther: (uid: string, text: string) => void;
  onApproval: (sid: string, qid: string, allow: boolean) => void;
  onOpenWork: (uid: string) => void;
  onOpenCli: (id: string) => void;
}) {
  const t = useT();
  const [freeAnswers, setFreeAnswers] = useState<Record<string, string>>({});
  const hasItems = questions.length + pendingPerms.length + waitingAccountSessions.length > 0;
  return (
    <div className="agt-stack">
      {!hasItems && <div className="nt ok">{t("agt.waiting.empty")}</div>}

      {pendingPerms.map(({ session, ask }) => (
        <div key={`${session.id}:${ask.qid}`} className="agt-card-item ask">
          <div className="agt-meta">{t("agt.waiting.permTitle", { name: session.name })}</div>
          <div className="agt-card-title">
            <span>{`${ask.tool}:`}</span>
            <code className="agt-mono">{ask.cmd}</code>
          </div>
          {ask.why && <p className="sub">{ask.why}</p>}
          <div className="agt-row">
            <Button small primary onClick={() => onApproval(session.id, ask.qid, true)}>
              {t("agt.waiting.allow")}
            </Button>
            <Button small onClick={() => onApproval(session.id, ask.qid, false)}>
              {t("agt.waiting.deny")}
            </Button>
            <button type="button" className="lk" onClick={() => onOpenCli(session.id)}>
              {t("agt.waiting.openCli")}
            </button>
          </div>
        </div>
      ))}

      {questions.map((q) => {
        const freeVal = freeAnswers[q.uid] ?? "";
        const submitFree = () => {
          const val = freeVal.trim();
          if (!val) return;
          setFreeAnswers((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== q.uid)));
          onSendOther(q.uid, val);
        };
        return (
          <div key={q.uid} className="agt-card-item ask">
            <div className="agt-meta">{`${q.work_id}${q.questioner ? ` · ${q.questioner}` : ""}`}</div>
            <div className="agt-card-title">{q.title}</div>
            <p>{q.body}</p>
            {q.recommendation ? (
              <>
                <div className="agt-rec">
                  <b>{t("agt.waiting.recommendation")}</b>
                  {q.recommendation}
                </div>
                {q.why && <p className="sub">{q.why}</p>}
                <div className="agt-row">
                  <Button small primary onClick={() => onAgree(q.uid)}>
                    {t("agt.waiting.agree")}
                  </Button>
                  <Button small onClick={() => setOtherQ(otherQ === q.uid ? null : q.uid)}>
                    {t("agt.waiting.other")}
                  </Button>
                  {q.work_uid && (
                    <button type="button" className="lk" onClick={() => onOpenWork(q.work_uid)}>
                      {t("agt.waiting.openWork")}
                    </button>
                  )}
                </div>
                {otherQ === q.uid && (
                  <div className="agt-inline-answer">
                    <input
                      type="text"
                      value={otherText}
                      placeholder={t("agt.waiting.otherPlaceholder")}
                      onChange={(e) => setOtherText(e.target.value)}
                    />
                    <Button
                      small
                      primary
                      disabled={!otherText.trim()}
                      onClick={() => {
                        const val = otherText.trim();
                        setOtherQ(null);
                        setOtherText("");
                        onSendOther(q.uid, val);
                      }}
                    >
                      {t("agt.waiting.sendAnswer")}
                    </Button>
                    <Button small onClick={() => setOtherQ(null)}>
                      {t("agt.waiting.cancel")}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <>
                {q.why && <p className="sub">{q.why}</p>}
                <div className="agt-free-answer">
                  <textarea
                    rows={3}
                    value={freeVal}
                    placeholder={t("agt.waiting.inputPlaceholder")}
                    onChange={(e) => setFreeAnswers((prev) => ({ ...prev, [q.uid]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        submitFree();
                      }
                    }}
                  />
                  <div className="agt-row">
                    <Button small primary disabled={!freeVal.trim()} onClick={submitFree}>
                      {t("agt.waiting.sendAnswer")}
                    </Button>
                    {q.work_uid && (
                      <button type="button" className="lk" onClick={() => onOpenWork(q.work_uid)}>
                        {t("agt.waiting.openWork")}
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
            <details className="agt-details">
              <summary>{t("agt.waiting.verifySummary")}</summary>
              <p className="sub">{[q.kind, q.questioner, q.refs].filter(Boolean).join(" · ")}</p>
            </details>
          </div>
        );
      })}

      {waitingAccountSessions.length > 0 && (
        <Card title={t("agt.waiting.blockedHead")}>
          <div className="agt-stack">
            {waitingAccountSessions.map((s) => (
              <div key={s.id} className="agt-row">
                <span>{s.name}</span>
                {s.why && <span className="agt-meta">{`· ${s.why}`}</span>}
                <button type="button" className="lk" onClick={() => onOpenCli(s.id)}>
                  {t("agt.waiting.openCli")}
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {answeredLog.length > 0 && (
        <Card title={t("agt.waiting.answeredHead")}>
          <div className="agt-stack">
            {answeredLog.map((line, i) => (
              <div key={`${line}-${i}`} className="agt-meta">
                {line}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function WorkCardSummary({
  work,
  progress,
  extra,
  onOpen,
}: {
  work: AgtWork;
  progress?: ScenarioProgress | undefined;
  extra?: React.ReactNode;
  onOpen: (uid: string) => void;
}) {
  const t = useT();
  const slots = progress?.slots ?? [];
  const stepSummary =
    progress && progress.total > 0
      ? progress.currentIndex !== null
        ? t("agt.work.stepProgress", { current: progress.currentIndex, total: progress.total })
        : t("agt.work.stepsTotal", { done: progress.completed, total: progress.total })
      : null;
  const metaParts = [work.id, t(workStateKey(work.state)), progress?.scenarioName || work.kind].filter(Boolean);
  return (
    <div className="agt-card-item">
      <div className="agt-meta">{metaParts.join(" · ")}</div>
      <div className="agt-card-title">
        <button type="button" className="lk" onClick={() => onOpen(work.uid)}>
          {work.name}
        </button>
      </div>
      {work.subject && <p className="sub">{work.subject}</p>}
      {slots.length > 0 && (
        <div className="agt-steps-row">
          <div className="agt-steps-bar" aria-label={stepSummary ?? t("agt.work.stepsTitle")}>
            {slots.map((slot) => (
              <span
                key={slot.key}
                className={slot.state}
                title={`${slot.index}. ${slot.name} — ${t(workStateKey(slot.state))}`}
              />
            ))}
          </div>
          {stepSummary && <span className="agt-steps-count">{stepSummary}</span>}
        </div>
      )}
      {work.now && <div>{work.now}</div>}
      {extra}
    </div>
  );
}

function RunningTab({
  works,
  progressByWorkUid,
  runs,
  onOpenWork,
}: {
  works: readonly AgtWork[];
  progressByWorkUid: ReadonlyMap<string, ScenarioProgress>;
  runs: readonly AgtOverviewData["runs"][number][];
  onOpenWork: (uid: string) => void;
}) {
  const t = useT();
  return (
    <div className="agt-stack">
      {works.length === 0 ? (
        <p className="sub">{t("agt.running.empty")}</p>
      ) : (
        works.map((w) => (
          <WorkCardSummary key={w.uid} work={w} progress={progressByWorkUid.get(w.uid)} onOpen={onOpenWork} />
        ))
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
  progressByWorkUid,
  kpis,
  onOpenWork,
  onDeleteWork,
}: {
  works: readonly AgtWork[];
  progressByWorkUid: ReadonlyMap<string, ScenarioProgress>;
  kpis: readonly AgtKpiRow[];
  onOpenWork: (uid: string) => void;
  onDeleteWork: (workId: string) => Promise<void>;
}) {
  const t = useT();
  const problemText = useProblemText();
  const [confirmWork, setConfirmWork] = useState<AgtWork | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const fireDelete = async (work: AgtWork) => {
    setDeleteError("");
    setDeletingId(work.id);
    try {
      await onDeleteWork(work.id);
    } catch (e) {
      const msg =
        e instanceof ApiError && e.problem?.message
          ? e.problem.message
          : e instanceof Error && e.message && !(e instanceof ApiError)
            ? e.message
            : problemText(e);
      setDeleteError(msg);
    } finally {
      setDeletingId(null);
    }
  };

  if (works.length === 0) return <p className="sub">{t("agt.closed.empty")}</p>;
  return (
    <div className="agt-stack">
      {deleteError && (
        <div className="nt err" role="alert">
          {deleteError}
        </div>
      )}
      {works.map((w) => {
        const kpi = kpis.find((k) => k.work_id === w.id);
        const human = Boolean(w.human_intervened || kpi?.human_intervened);
        return (
          <WorkCardSummary
            key={w.uid}
            work={w}
            progress={progressByWorkUid.get(w.uid)}
            onOpen={onOpenWork}
            extra={
              <div className="agt-row">
                {w.summary && <span className="agt-meta">{t("agt.closed.outcome", { text: w.summary })}</span>}
                {human && <span className="agt-badge warn">{t("agt.closed.humanBadge")}</span>}
                <Button
                  small
                  danger
                  busy={deletingId === w.id}
                  disabled={deletingId !== null && deletingId !== w.id}
                  onClick={() => setConfirmWork(w)}
                >
                  {t("agt.closed.delete")}
                </Button>
              </div>
            }
          />
        );
      })}
      {confirmWork && (
        <Confirm
          danger
          safe
          title={t("agt.closed.deleteAsk")}
          action={t("agt.closed.delete")}
          cancel={t("agt.common.cancel")}
          onConfirm={() => void fireDelete(confirmWork)}
          onClose={() => setConfirmWork(null)}
        >
          {t("agt.closed.deleteText", { name: confirmWork.name })}
        </Confirm>
      )}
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
