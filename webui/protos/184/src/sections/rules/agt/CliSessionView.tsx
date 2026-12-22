import { useEffect, useRef, useState } from "react";
import { MarkdownText } from "../../../assistant/MarkdownText";
import { ApiError } from "../../../core/api/problem";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Card } from "../parts";
import { cliStateKey, cliStateTone, formatTokens } from "./format";
import type { AgtCliSession, AgtWork, CliFeedItem } from "./types";

interface Props {
  session: AgtCliSession | undefined;
  linkedWork: AgtWork | undefined;
  initialDraft?: string | undefined;
  backLabel?: string | undefined;
  onBack: () => void;
  onOpenWork: (workUid: string) => void;
  onSendTurn: (sessionId: string, text: string) => Promise<void>;
  onResume?: ((sessionId: string, text: string) => Promise<void>) | undefined;
  onInterrupt: (sessionId: string) => Promise<void>;
  onTakeover: (sessionId: string) => Promise<void>;
  onApproval: (sessionId: string, qid: string, allow: boolean) => Promise<void>;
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
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  const [resumingForId, setResumingForId] = useState<string | null>(null);
  const [resumeErrState, setResumeErrState] = useState<{ id: string; text: string } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sessionId = session?.id ?? null;
  const resuming = sessionId !== null && resumingForId === sessionId;
  const resumeErr = sessionId !== null && resumeErrState?.id === sessionId ? resumeErrState.text : "";

  useEffect(() => {
    if (resuming) {
      textareaRef.current?.focus();
    }
  }, [resuming]);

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

  const isFinished = session.state === "closed" || session.state === "failed";
  const canResume = isFinished && Boolean(onResume) && session.can_resume !== false;
  const canWrite = !session.auto && !isFinished;
  const isRunning = session.state === "running" || session.state === "interrupting";
  const [inTok, outTok, cacheTok] = session.usage;
  const tone = cliStateTone(session.state);

  const submit = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setResumeErrState(null);
    try {
      if (resuming && onResume) {
        await onResume(session.id, text);
        setResumingForId(null);
      } else {
        await onSendTurn(session.id, text);
      }
      setDraft("");
    } catch (err) {
      const msg =
        err instanceof ApiError && err.problem?.message
          ? err.problem.message
          : err instanceof Error && err.message && !(err instanceof ApiError)
            ? err.message
            : problemText(err);
      setResumeErrState({ id: session.id, text: msg });
    } finally {
      setBusy(false);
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
        actions={<span className={`agt-badge ${tone}`.trim()}>{t(cliStateKey(session.state))}</span>}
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
          {(isRunning || (session.auto && !isFinished) || (canResume && !resuming)) && (
            <div className="agt-row">
              {isRunning && (
                <Button small busy={busy} onClick={() => void onInterrupt(session.id)}>
                  {t("agt.cli.interrupt")}
                </Button>
              )}
              {session.auto && !isFinished && (
                <Button small primary busy={busy} onClick={() => void onTakeover(session.id)}>
                  {t("agt.cli.takeover")}
                </Button>
              )}
              {canResume && !resuming && (
                <Button
                  small
                  primary
                  busy={busy}
                  onClick={() => {
                    setResumeErrState(null);
                    setResumingForId(session.id);
                  }}
                >
                  {t("agt.cli.resume")}
                </Button>
              )}
            </div>
          )}

          <div className="agt-feed" data-testid="agt-cli-feed">
            {session.feed.map((item, idx) => (
              <FeedEntry
                key={item.id || `${session.id}-${idx}`}
                item={item}
                session={session}
                onApproval={(qid, allow) => void onApproval(session.id, qid, allow)}
              />
            ))}
          </div>

          {resumeErr && (
            <div className="nt err" role="alert">
              {resumeErr}
            </div>
          )}

          {canWrite || resuming ? (
            <div className="agt-composer">
              <textarea
                ref={textareaRef}
                aria-label={resuming ? t("agt.cli.resumePlaceholder") : t("agt.cli.placeholder")}
                placeholder={resuming ? t("agt.cli.resumePlaceholder") : t("agt.cli.placeholder")}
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
                  {resuming ? t("agt.cli.resumeSend") : t("agt.cli.send")}
                </Button>
                {resuming && (
                  <Button
                    small
                    disabled={busy}
                    onClick={() => {
                      setResumingForId(null);
                      setResumeErrState(null);
                    }}
                  >
                    {t("agt.common.cancel")}
                  </Button>
                )}
              </div>
            </div>
          ) : isFinished ? (
            <p className="sub">{t("agt.cli.readOnlyClosed")}</p>
          ) : (
            session.auto && <p className="sub">{t("agt.cli.readOnlyAuto")}</p>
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
          <div>{item.text}</div>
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
