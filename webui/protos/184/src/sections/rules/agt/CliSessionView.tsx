import { useEffect, useMemo, useRef, useState } from "react";
import { MarkdownText } from "../../../assistant/MarkdownText";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Card } from "../parts";
import { decodeUtf8Base64, fetchCliPty, sendCliPtyInput } from "./api";
import { CliTerminal, type CliTerminalHandle } from "./CliTerminal";
import { feedToOrcaAnsi } from "./feedToAnsi";
import { cliStateKey, cliStateTone, formatTokens } from "./format";
import { buildApiWsUrl, parsePtyWsMessage } from "./ptyWs";
import type { AgtCliSession, AgtWork, CliFeedItem } from "./types";

export interface ResumeCliOpts {
  pty?: boolean;
  cols?: number;
  rows?: number;
}

interface Props {
  session: AgtCliSession | undefined;
  linkedWork: AgtWork | undefined;
  initialDraft?: string | undefined;
  backLabel?: string | undefined;
  onBack: () => void;
  onOpenWork: (workUid: string) => void;
  onSendTurn: (sessionId: string, text: string) => Promise<void>;
  onResume?: ((sessionId: string, text: string, opts?: ResumeCliOpts) => Promise<string>) | undefined;
  onInterrupt: (sessionId: string) => Promise<void>;
  onTakeover: (sessionId: string) => Promise<void>;
  onApproval: (sessionId: string, qid: string, allow: boolean) => Promise<void>;
}

interface PtyStatusState {
  sessionId: string;
  hasStream: boolean;
  live: boolean;
  loaded: boolean;
  failed: boolean;
}

function formatErr(err: unknown, problemText: (e: unknown) => string): string {
  if (err instanceof ApiError && err.problem?.message) return err.problem.message;
  if (err instanceof Error && err.message && !(err instanceof ApiError)) return err.message;
  return problemText(err);
}

export function CliSessionView({
  session,
  linkedWork,
  initialDraft = "",
  backLabel,
  onBack,
  onOpenWork,
  onSendTurn,
  onResume,
  onInterrupt,
  onTakeover,
  onApproval,
}: Props) {
  const t = useT();
  const problemText = useProblemText();
  const backText = backLabel ?? t("agt.work.back");
  const [resumedPtySessionId, setResumedPtySessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  const [resumeErrState, setResumeErrState] = useState<{ id: string; text: string } | null>(null);
  const [ptyState, setPtyState] = useState<PtyStatusState | null>(null);
  const [ptyPollNonce, setPtyPollNonce] = useState(0);
  const [viewMode, setViewMode] = useState<"terminal" | "feed">("terminal");
  const [feedExpanded, setFeedExpanded] = useState(false);
  const termRef = useRef<CliTerminalHandle | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const termDimsRef = useRef<{ cols: number; rows: number }>({ cols: 100, rows: 28 });

  const sessionId = session?.id ?? null;
  const sessionState = session?.state ?? null;
  const resumeErr = sessionId !== null && resumeErrState?.id === sessionId ? resumeErrState.text : "";
  const activePtyForHook = sessionId !== null && ptyState && ptyState.sessionId === sessionId ? ptyState : null;
  const ptyLiveForHook = activePtyForHook?.live ?? false;
  const hasFeedForHook = (session?.feed.length ?? 0) > 0;
  const isResumingPty = sessionId !== null && resumedPtySessionId === sessionId;
  const isActiveState = sessionState === "running" || sessionState === "waking" || sessionState === "interrupting";
  const isPtySession = session?.pty === true || session?.live === true;
  const showTerminal = ptyLiveForHook || isResumingPty || (isPtySession && (isActiveState || !hasFeedForHook));
  const orcaAnsi = useMemo(() => {
    if (!session || showTerminal) return "";
    return feedToOrcaAnsi(session, isActiveState, {
      awaitingDecision: t("agt.cli.awaitingDecision"),
      waitingOutput: t("agt.cli.waitingOutput"),
      runningProgress: t("agt.cli.runningProgress"),
      noOutput: t("agt.cli.noTerminalOutput"),
    });
  }, [session, showTerminal, isActiveState, t]);

  useEffect(() => {
    if (!sessionId || !showTerminal) return;
    let cancelled = false;
    let ended = false;
    let offset = 0;
    let hasStream = false;
    let isCurrentlyLive = false;
    let reconnectAttempts = 0;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;

    const pushChunk = (decoded: string, live: boolean) => {
      if (decoded) {
        if (!hasStream) {
          hasStream = true;
          termRef.current?.reset();
        }
        termRef.current?.write(decoded);
      } else if (live && !hasStream) {
        hasStream = true;
        termRef.current?.reset();
      }
      isCurrentlyLive = live;
      setPtyState({
        sessionId,
        hasStream,
        live,
        loaded: true,
        failed: false,
      });
    };

    const startHttpPoll = () => {
      if (cancelled || ended) return;
      const poll = async () => {
        try {
          const chunk = await fetchCliPty(sessionId, offset);
          if (cancelled) return;
          const decoded = decodeUtf8Base64(chunk.data_b64);
          offset = chunk.next_offset;
          pushChunk(decoded, chunk.live);
          const activeState =
            chunk.state === "running" ||
            chunk.state === "waking" ||
            chunk.state === "interrupting" ||
            sessionState === "running" ||
            sessionState === "waking" ||
            sessionState === "interrupting";
          if (chunk.live || activeState) {
            timer = globalThis.setTimeout(() => {
              void poll();
            }, 300);
          }
        } catch {
          if (cancelled) return;
          setPtyState((prev) =>
            prev && prev.sessionId === sessionId
              ? { ...prev, live: false, loaded: true, failed: true }
              : { sessionId, hasStream, live: false, loaded: true, failed: true },
          );
        }
      };
      void poll();
    };

    const connectWs = () => {
      if (cancelled || ended) return;
      const wsUrl = buildApiWsUrl(`/agt/cli-sessions/${encodeURIComponent(sessionId)}/pty/ws`, { offset });
      if (!wsUrl) {
        startHttpPoll();
        return;
      }
      let opened = false;
      let ws: WebSocket;
      try {
        ws = new globalThis.WebSocket(wsUrl);
      } catch {
        startHttpPoll();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        opened = true;
        reconnectAttempts = 0;
        const { cols, rows } = termDimsRef.current;
        try {
          ws.send(JSON.stringify({ type: "resize", cols, rows }));
        } catch {
          // Ignore send errors on closing socket
        }
      };

      ws.onmessage = (ev) => {
        if (cancelled) return;
        const msg = parsePtyWsMessage(ev.data);
        if (!msg) return;
        if (msg.offset !== undefined && msg.offset >= offset) {
          offset = msg.offset;
        }
        if (msg.type === "data") {
          const decoded = msg.data_b64 ? decodeUtf8Base64(msg.data_b64) : "";
          pushChunk(decoded, msg.live ?? isCurrentlyLive);
        } else if (msg.type === "meta") {
          const live = msg.live ?? isCurrentlyLive;
          isCurrentlyLive = live;
          setPtyState({ sessionId, hasStream, live, loaded: true, failed: false });
        } else {
          ended = true;
          isCurrentlyLive = false;
          setPtyState({ sessionId, hasStream, live: false, loaded: true, failed: false });
          ws.close();
        }
      };

      ws.onerror = () => {
        // Handled in onclose
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (cancelled || ended) return;
        if (!opened) {
          startHttpPoll();
          return;
        }
        const shouldReconnect =
          isCurrentlyLive || sessionState === "running" || sessionState === "waking" || sessionState === "interrupting";
        if (shouldReconnect && reconnectAttempts < 5) {
          reconnectAttempts += 1;
          const backoffMs = Math.min(3000, 500 * reconnectAttempts);
          timer = globalThis.setTimeout(connectWs, backoffMs);
        } else if (shouldReconnect) {
          startHttpPoll();
        }
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      if (timer !== undefined) globalThis.clearTimeout(timer);
      const activeWs = wsRef.current;
      if (activeWs) {
        wsRef.current = null;
        try {
          activeWs.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  }, [sessionId, sessionState, showTerminal, ptyPollNonce]);

  if (!session) {
    return (
      <div className="agt-stack">
        <div>
          <button type="button" className="lk" onClick={onBack}>
            {backText}
          </button>
        </div>
        <p className="sub">{t("agt.cli.notFound")}</p>
      </div>
    );
  }

  const activePty = ptyState && ptyState.sessionId === session.id ? ptyState : null;
  const ptyLive = activePty?.live ?? false;
  const isFinished = (session.state === "closed" || session.state === "failed") && !ptyLive;
  const canResume = isFinished && Boolean(onResume) && session.can_resume !== false;
  const canWrite = !session.auto && !isFinished;
  const isRunning = session.state === "running" || session.state === "interrupting" || ptyLive;
  const [inTok, outTok, cacheTok] = session.usage;
  const tone = cliStateTone(ptyLive ? "running" : session.state);
  const pendingAsks = session.feed.filter(
    (item): item is Extract<CliFeedItem, { t: "ask" }> => item.t === "ask" && !item.answer,
  );

  const submit = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setResumeErrState(null);
    try {
      await onSendTurn(session.id, text);
      setDraft("");
      setPtyPollNonce((n) => n + 1);
    } catch (err) {
      setResumeErrState({ id: session.id, text: formatErr(err, problemText) });
    } finally {
      setBusy(false);
    }
  };

  const handlePtyResume = async () => {
    if (!onResume || busy) return;
    setBusy(true);
    setResumeErrState(null);
    try {
      const { cols, rows } = termDimsRef.current;
      const nextId = (await onResume(session.id, "", { pty: true, cols, rows })) || session.id;
      setResumedPtySessionId(nextId);
      setPtyPollNonce((n) => n + 1);
    } catch (err) {
      setResumeErrState({ id: session.id, text: formatErr(err, problemText) });
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    if (busy) return;
    setBusy(true);
    setResumeErrState(null);
    try {
      await onInterrupt(session.id);
      setResumedPtySessionId(null);
      setPtyState((prev) => (prev && prev.sessionId === session.id ? { ...prev, live: false } : prev));
    } catch (err) {
      setResumeErrState({ id: session.id, text: formatErr(err, problemText) });
    } finally {
      setBusy(false);
    }
  };

  const handleTerminalInput = (raw: string) => {
    if (!ptyLive) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === globalThis.WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "input", data: raw }));
      return;
    }
    void sendCliPtyInput(session.id, { data: raw });
  };

  const handleTerminalResize = (cols: number, rows: number) => {
    termDimsRef.current = { cols, rows };
    const ws = wsRef.current;
    if (ws && ws.readyState === globalThis.WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "resize", cols, rows }));
      return;
    }
    if (ptyLive) {
      void sendCliPtyInput(session.id, { cols, rows });
    }
  };

  return (
    <div className="agt-stack">
      <div className="agt-row">
        <button type="button" className="lk" onClick={onBack}>
          {backText}
        </button>
        {linkedWork && (
          <button type="button" className="lk" onClick={() => onOpenWork(linkedWork.uid)}>
            {t("agt.cli.openLinkedWork")}
          </button>
        )}
      </div>

      <Card
        title={session.name}
        actions={
          isRunning ? (
            <Button small danger busy={busy} onClick={() => void handleStop()}>
              {t("agt.work.stop")}
            </Button>
          ) : isFinished && canResume ? (
            <Button small primary busy={busy} onClick={() => void handlePtyResume()}>
              {t("agt.cli.resume")}
            </Button>
          ) : (
            <span className={`agt-badge ${tone}`.trim()}>{t(cliStateKey(session.state))}</span>
          )
        }
      >
        <div className="agt-stack">
          <div className="agt-meta">
            {t("agt.cli.headSub", { role: session.role })}
            {session.source_label ? ` · ${session.source_label}` : ` · ${session.engine}`}
            {session.human && (
              <>
                {" "}
                <span className="agt-badge warn">{t("agt.closed.humanBadge")}</span>
              </>
            )}
          </div>
          <div className="agt-meta">
            {t("agt.cli.usage", {
              inTok: formatTokens(t, inTok),
              outTok: formatTokens(t, outTok),
              cacheTok: formatTokens(t, cacheTok),
            })}
            {session.why ? ` · ${session.why}` : ""}
          </div>
          {session.auto && !isFinished && (
            <div className="agt-row">
              <Button small primary busy={busy} onClick={() => void onTakeover(session.id)}>
                {t("agt.cli.takeover")}
              </Button>
            </div>
          )}

          {showTerminal ? (
            <>
              <CliTerminal
                terminalRef={termRef}
                sessionKey={session.id}
                data={undefined}
                rawPty
                height={520}
                title={session.source_label || session.engine}
                live={ptyLive}
                readOnly={!ptyLive}
                onInput={ptyLive ? handleTerminalInput : undefined}
                onResize={handleTerminalResize}
              />
              {pendingAsks.length > 0 && (
                <div className="agt-feed">
                  {pendingAsks.map((item) => (
                    <FeedEntry
                      key={item.id}
                      item={item}
                      session={session}
                      onApproval={(qid, allow) => void onApproval(session.id, qid, allow)}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="agt-row">
                <Button small primary={viewMode === "terminal"} onClick={() => setViewMode("terminal")}>
                  {t("agt.cli.viewTerminal")}
                </Button>
                <Button small primary={viewMode === "feed"} onClick={() => setViewMode("feed")}>
                  {t("agt.cli.viewFeed")}
                </Button>
              </div>
              {viewMode === "terminal" ? (
                <>
                  <CliTerminal
                    sessionKey={`ansi:${session.id}`}
                    data={orcaAnsi}
                    rawPty
                    readOnly
                    live={isRunning}
                    height={520}
                    title={session.source_label || session.engine}
                  />
                  {pendingAsks.length > 0 && (
                    <div className="agt-feed">
                      {pendingAsks.map((item) => (
                        <FeedEntry
                          key={item.id}
                          item={item}
                          session={session}
                          onApproval={(qid, allow) => void onApproval(session.id, qid, allow)}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className={`agt-feed-frame${feedExpanded ? " expanded" : ""}`}>
                  <div className="agt-feed-frame-bar">
                    <div className="agt-term-bar-start">
                      <span
                        className={`agt-term-dot ${isRunning ? "live" : "idle"}`}
                        title={isRunning ? t("agt.term.live") : t("agt.term.finished")}
                      />
                      <span className="agt-term-title">{session.source_label || session.engine}</span>
                    </div>
                    <div className="agt-term-bar-end">
                      <button type="button" className="lk" onClick={() => setFeedExpanded((v) => !v)}>
                        {feedExpanded ? t("agt.term.collapse") : t("agt.term.expand")}
                      </button>
                    </div>
                  </div>
                  <div className="agt-feed-frame-body">
                    <div className="agt-feed" data-testid="agt-cli-feed">
                      {session.feed.length === 0 && isRunning && (
                        <p className="sub" aria-busy="true">
                          {t("agt.cli.waitingOutput")}
                        </p>
                      )}
                      {session.feed.map((item, idx) => (
                        <FeedEntry
                          key={item.id || `${session.id}-${idx}`}
                          item={item}
                          session={session}
                          onApproval={(qid, allow) => void onApproval(session.id, qid, allow)}
                        />
                      ))}
                      {session.feed.length > 0 && isRunning && (
                        <p className="sub" aria-busy="true">
                          {t("agt.cli.runningProgress")}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {resumeErr && (
            <div className="nt err" role="alert">
              {resumeErr}
            </div>
          )}

          {!ptyLive && canWrite ? (
            <div className="agt-composer">
              <textarea
                aria-label={t("agt.cli.placeholder")}
                placeholder={t("agt.cli.placeholder")}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <div className="agt-row">
                <Button primary busy={busy} disabled={!draft.trim()} onClick={() => void submit()}>
                  {t("agt.cli.send")}
                </Button>
              </div>
            </div>
          ) : isFinished && !canResume ? (
            <p className="sub">{t("agt.cli.readOnlyClosed")}</p>
          ) : (
            !ptyLive && session.auto && <p className="sub">{t("agt.cli.readOnlyAuto")}</p>
          )}
        </div>
      </Card>
    </div>
  );
}

function FeedEntry({
  item,
  session,
  onApproval,
}: {
  item: CliFeedItem;
  session: AgtCliSession;
  onApproval: (qid: string, allow: boolean) => void;
}) {
  const t = useT();
  switch (item.t) {
    case "user":
      return (
        <div className="agt-say me">
          <div className="agt-meta">{t("agt.cli.you")}</div>
          <MarkdownText text={item.text} />
        </div>
      );
    case "agent":
      return (
        <div className="agt-say">
          <div className="agt-meta">{session.engine}</div>
          <MarkdownText text={item.text} />
        </div>
      );
    case "think":
      return (
        <details className="agt-fi">
          <summary>{t("agt.cli.think")}</summary>
          <MarkdownText text={item.text} className="agt-think-md" />
        </details>
      );
    case "tool": {
      const status = item.run
        ? t("agt.cli.toolRunning")
        : item.stop
          ? t("agt.cli.toolStopped")
          : item.ok
            ? t("agt.cli.toolDone", { sec: item.sec ?? 0 })
            : t("agt.cli.toolFail", { sec: item.sec ?? 0 });
      return (
        <details className="agt-fi">
          <summary>
            {item.name}
            {item.arg ? (
              <>
                {" · "}
                <code className="agt-mono">{item.arg}</code>
              </>
            ) : null}
            {` · ${status}`}
          </summary>
          {item.out ? <pre>{item.out}</pre> : <p className="sub">{t("agt.cli.toolNoOutput")}</p>}
        </details>
      );
    }
    case "diff":
      return (
        <div className="agt-fi">
          <div className="agt-meta">{t("agt.cli.diffTitle", { n: item.files.length })}</div>
          {item.files.map(([file, plus, minus]) => (
            <div key={file}>
              <code className="agt-mono">{file}</code> <span className="agt-plus">{`+${plus}`}</span>{" "}
              <span className="agt-minus">{`−${minus}`}</span>
            </div>
          ))}
        </div>
      );
    case "steps":
      return (
        <div className="agt-fi">
          <div className="agt-meta">{t("agt.cli.stepsTitle")}</div>
          {item.items.map(([label, done]) => (
            <div key={label}>{`${done ? "✓" : "○"} ${label}`}</div>
          ))}
        </div>
      );
    case "ask":
      if (item.answer) {
        return (
          <div className="agt-sys">
            {`${item.tool}: `}
            <code className="agt-mono">{item.cmd}</code>
            {` — ${t(item.answer === "allow" ? "agt.waiting.allowed" : "agt.waiting.denied")}`}
          </div>
        );
      }
      return (
        <div className="agt-card-item ask">
          <div className="agt-meta">{t("agt.waiting.permTitle", { name: session.name })}</div>
          <div className="agt-card-title">
            <span>{`${item.tool}:`}</span>
            <code className="agt-mono">{item.cmd}</code>
          </div>
          {item.why && <p className="sub">{item.why}</p>}
          <div className="agt-row">
            <Button small primary onClick={() => onApproval(item.qid, true)}>
              {t("agt.waiting.allow")}
            </Button>
            <Button small onClick={() => onApproval(item.qid, false)}>
              {t("agt.waiting.deny")}
            </Button>
          </div>
        </div>
      );
    case "sys":
      return <div className="agt-sys">{item.text}</div>;
  }
}
