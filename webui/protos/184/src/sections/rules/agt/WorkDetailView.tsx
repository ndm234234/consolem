import { Fragment, useState } from "react";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Card } from "../parts";
import { formatDuration, isClosedWork, workStateKey } from "./format";
import type { AgtCliSession, AgtKpiRow, AgtQuestion, AgtWork, AgtWorkRun, AgtWorkStep } from "./types";

interface Props {
  work: AgtWork | undefined;
  questions: readonly AgtQuestion[];
  runs: readonly AgtWorkRun[];
  kpi: AgtKpiRow | undefined;
  session: AgtCliSession | undefined;
  cliSessions: readonly AgtCliSession[];
  onBack: () => void;
  onOpenCli: (sessionId: string, draft?: string, backToWorkUid?: string) => void;
  onAnswerQuestion: (uid: string, choice: "agree" | "other", text?: string) => Promise<void>;
  onAction: (workId: string, action: "pause" | "resume" | "stop" | "message", text?: string) => Promise<void>;
  onTakeover: (workId: string) => Promise<void>;
}

export function WorkDetailView({
  work,
  questions,
  runs,
  kpi,
  session,
  cliSessions,
  onBack,
  onOpenCli,
  onAnswerQuestion,
  onAction,
  onTakeover,
}: Props) {
  const t = useT();
  const problemText = useProblemText();
  const [confirmTakeover, setConfirmTakeover] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const [msgText, setMsgText] = useState("");
  const [otherQ, setOtherQ] = useState<string | null>(null);
  const [otherText, setOtherText] = useState("");
  const [freeAnswers, setFreeAnswers] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  if (!work) {
    return (
      <div className="agt-stack">
        <div>
          <button type="button" className="lk" onClick={onBack}>
            {t("agt.work.back")}
          </button>
        </div>
        <p className="sub">{t("agt.work.notFound")}</p>
      </div>
    );
  }

  const closed = isClosedWork(work);
  const currentStep = work.steps.find((s) => s.state === "running");
  const isProtectedReview = currentStep ? /review|judge/.test(currentStep.kind) : false;
  const stepSession = (st: AgtWorkStep): AgtCliSession | undefined =>
    cliSessions.find((s) => s.id === st.id || s.id === st.uid || s.work_uid === st.uid || s.work_uid === st.id);
  const stepHasCli = (st: AgtWorkStep): boolean => Boolean(st.has_cli || stepSession(st));
  const showStepCliCol = work.steps.some(stepHasCli);

  const fireAction = async (action: "pause" | "resume" | "stop" | "message", text?: string) => {
    setActionError("");
    setNotice("");
    setActionBusy(true);
    try {
      await onAction(work.id, action, text);
      setNotice(t("agt.work.actionDone", { action }));
      if (action === "message") {
        setMsgOpen(false);
        setMsgText("");
      }
    } catch (e) {
      const msg =
        e instanceof ApiError && e.problem?.message
          ? e.problem.message
          : e instanceof Error && e.message && !(e instanceof ApiError)
            ? e.message
            : problemText(e);
      setActionError(msg);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="agt-stack">
      <div>
        <button type="button" className="lk" onClick={onBack}>
          {t("agt.work.back")}
        </button>
      </div>

      <Card title={work.name} actions={<span className="agt-badge accent">{t(workStateKey(work.state))}</span>}>
        <div className="agt-stack">
          <div className="agt-meta">{`${t(workStateKey(work.state))} · ${work.kind}`}</div>
          {work.subject && <p>{work.subject}</p>}

          {work.scenario && (
            <div className="agt-rec">
              <b>{t("agt.work.scenario", { name: work.scenario })}</b>
              <div>{work.scenario_step ?? ""}</div>
              {work.scenario_steps && work.scenario_steps.length > 0 && (
                <div>
                  {work.scenario_steps.map((stepName, idx) => {
                    const pos = idx + 1;
                    const at = work.scenario_at ?? 0;
                    const mark = !at || pos < at ? "✓ " : pos === at ? "▶ " : "";
                    return (
                      <Fragment key={stepName}>
                        {idx > 0 && " → "}
                        <span className={at && pos > at ? "agt-meta" : undefined}>
                          {pos === at ? <strong>{`${mark}${stepName}`}</strong> : `${mark}${stepName}`}
                        </span>
                      </Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {work.steps.length > 0 && (
            <div className="agt-steps-bar" aria-label={t("agt.work.stepsTitle")}>
              {work.steps.map((st) => (
                <span key={st.uid} className={st.state} title={`${st.name}: ${t(workStateKey(st.state))}`} />
              ))}
            </div>
          )}

          {work.now && <p>{work.now}</p>}
          <div className="agt-meta">{t("agt.work.next", { text: work.next || t("agt.common.none") })}</div>

          {!closed && (
            <div className="agt-row">
              {work.state === "running" && (
                <>
                  <Button small busy={actionBusy} onClick={() => void fireAction("pause")}>
                    {t("agt.work.pause")}
                  </Button>
                  <Button small disabled={actionBusy} onClick={() => setMsgOpen((v) => !v)}>
                    {t("agt.work.message")}
                  </Button>
                </>
              )}
              {work.state === "paused" && (
                <Button small busy={actionBusy} onClick={() => void fireAction("resume")}>
                  {t("agt.work.resume")}
                </Button>
              )}
              <Button small danger busy={actionBusy} onClick={() => void fireAction("stop")}>
                {t("agt.work.stop")}
              </Button>
            </div>
          )}

          {msgOpen && work.state === "running" && (
            <div className="agt-inline-answer">
              <input
                type="text"
                value={msgText}
                placeholder={t("agt.work.messagePlaceholder")}
                onChange={(e) => setMsgText(e.target.value)}
              />
              <Button
                small
                primary
                busy={actionBusy}
                disabled={!msgText.trim()}
                onClick={() => void fireAction("message", msgText.trim())}
              >
                {t("agt.work.sendMessage")}
              </Button>
              <Button small disabled={actionBusy} onClick={() => setMsgOpen(false)}>
                {t("agt.common.cancel")}
              </Button>
            </div>
          )}

          {!closed && (
            <div className="agt-row">
              {work.human_intervened ? (
                <>
                  <span className="agt-badge warn">{t("agt.closed.humanBadge")}</span>
                  {session && (
                    <Button small primary onClick={() => onOpenCli(session.id, undefined, work.uid)}>
                      {t("agt.work.openCli")}
                    </Button>
                  )}
                </>
              ) : session ? (
                <Button small primary onClick={() => onOpenCli(session.id, undefined, work.uid)}>
                  {t("agt.work.openCli")}
                </Button>
              ) : isProtectedReview && currentStep ? (
                <p className="sub">{t("agt.work.takeoverBlocked", { step: currentStep.name })}</p>
              ) : !confirmTakeover ? (
                <Button small onClick={() => setConfirmTakeover(true)}>
                  {t("agt.work.takeover")}
                </Button>
              ) : (
                <div className="agt-card-item ask">
                  <p>{t("agt.work.takeoverConfirm", { name: work.name })}</p>
                  <div className="agt-row">
                    <Button
                      small
                      primary
                      onClick={() => {
                        setConfirmTakeover(false);
                        void onTakeover(work.id);
                      }}
                    >
                      {t("agt.work.takeoverYes")}
                    </Button>
                    <Button small onClick={() => setConfirmTakeover(false)}>
                      {t("agt.common.cancel")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {actionError && (
            <div className="nt err" role="alert">
              {actionError}
            </div>
          )}
          {notice && <div className="nt ok">{notice}</div>}

          {kpi && (
            <div className="agt-rec">
              <b>{t("agt.work.kpiTitle")}</b>
              {t("agt.work.kpiLine", {
                stops: kpi.human_stops,
                wait: formatDuration(t, kpi.human_wait_s),
                wall: formatDuration(t, kpi.wall_s),
                active: formatDuration(t, kpi.active_s),
                waves: kpi.review_waves,
                defects: kpi.escaped_defects,
              })}
            </div>
          )}
        </div>
      </Card>

      {questions.map((q) => {
        const freeVal = freeAnswers[q.uid] ?? "";
        const submitFree = () => {
          const val = freeVal.trim();
          if (!val) return;
          setFreeAnswers((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== q.uid)));
          void onAnswerQuestion(q.uid, "other", val);
        };
        return (
          <div key={q.uid} className="agt-card-item ask">
            <div className="agt-card-title">{q.title}</div>
            <p>{q.body}</p>
            {q.recommendation ? (
              <>
                <div className="agt-rec">
                  <b>{t("agt.waiting.preliminary")}</b>
                  {q.recommendation}
                </div>
                <div className="agt-row">
                  <Button small primary onClick={() => void onAnswerQuestion(q.uid, "agree")}>
                    {t("agt.waiting.agree")}
                  </Button>
                  <Button small onClick={() => setOtherQ(otherQ === q.uid ? null : q.uid)}>
                    {t("agt.waiting.other")}
                  </Button>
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
                        void onAnswerQuestion(q.uid, "other", val);
                      }}
                    >
                      {t("agt.waiting.sendAnswer")}
                    </Button>
                  </div>
                )}
              </>
            ) : (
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
                </div>
              </div>
            )}
          </div>
        );
      })}

      {work.steps.length > 0 && (
        <Card title={t("agt.work.stepsTitle")}>
          <div className="agt-table-wrap">
            <table className="agt-table">
              <thead>
                <tr>
                  <th>{t("agt.work.colStep")}</th>
                  <th>{t("agt.work.colState")}</th>
                  <th>{t("agt.work.colOutcome")}</th>
                  <th>{t("agt.work.colChecker")}</th>
                  <th>{t("agt.work.colWriterSees")}</th>
                  {showStepCliCol && <th>{t("agt.work.colCli")}</th>}
                </tr>
              </thead>
              <tbody>
                {work.steps.map((st) => {
                  const stSession = stepSession(st);
                  const hasCli = Boolean(st.has_cli || stSession);
                  const cliTitle = [st.cli_engine, st.cli_model].filter(Boolean).join(" / ");
                  return (
                    <tr key={st.uid}>
                      <td>{st.name}</td>
                      <td>{t(workStateKey(st.state))}</td>
                      <td>{st.summary || st.now || t("agt.common.none")}</td>
                      <td>{st.checker || t("agt.common.none")}</td>
                      <td>{st.writer_sees || t("agt.common.none")}</td>
                      {showStepCliCol && (
                        <td>
                          {hasCli ? (
                            <Button
                              small
                              {...(cliTitle ? { title: cliTitle } : {})}
                              onClick={() => onOpenCli(stSession?.id ?? st.id, undefined, work.uid)}
                            >
                              {t("agt.work.openCli")}
                            </Button>
                          ) : (
                            t("agt.common.none")
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {runs.length > 0 && (
        <Card title={t("agt.work.runsTitle")}>
          <div className="agt-table-wrap">
            <table className="agt-table">
              <thead>
                <tr>
                  <th>{t("agt.work.colRun")}</th>
                  <th>{t("agt.work.colExecutor")}</th>
                  <th>{t("agt.work.colState")}</th>
                  <th className="num">{t("agt.work.colTokens")}</th>
                  <th className="num">{t("agt.work.colTurns")}</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.uid}>
                    <td>{run.name}</td>
                    <td>{run.executor || t("agt.common.none")}</td>
                    <td>{t(workStateKey(run.status))}</td>
                    <td className="num">{run.used_tokens}</td>
                    <td className="num">{run.turn_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <details className="agt-details">
        <summary>{t("agt.waiting.verifySummary")}</summary>
        <p className="sub">
          {t("agt.work.verifyLine", {
            id: work.id,
            by: work.created_by || t("agt.common.none"),
            attempts: work.ended_attempts ?? 0,
          })}
        </p>
      </details>
    </div>
  );
}
