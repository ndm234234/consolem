import { useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import type { AgtCliSession, AgtQuestion } from "./types";

export interface PendingPerm {
  session: AgtCliSession;
  ask: Extract<AgtCliSession["feed"][number], { t: "ask" }>;
}
interface Props {
  questions: readonly AgtQuestion[];
  perms: readonly PendingPerm[];
  /** Вопрос, на который отвечают своими словами, и набранный текст: живут, пока открыт «Обзор» */
  other: { uid: string | null; text: string };
  setOther: (other: { uid: string | null; text: string }) => void;
  onAgree: (uid: string) => void;
  onSendOther: (uid: string, text: string) => void;
  onApproval: (sid: string, qid: string, allow: boolean) => void;
  onOpenWork: (uid: string) => void;
  onOpenCli: (id: string) => void;
}
/** Что ждёт ответа человека: по строке на вопрос. Суть и ответ видны сразу, обоснование — в «Подробнее». */
export function AskRows(props: Props) {
  const { questions, perms, onApproval, onOpenCli } = props;
  const t = useT();
  return (
    <ul className="now-list">
      {perms.map(({ session, ask }) => (
        <li key={`${session.id}:${ask.qid}`}>
          <div className="now-main">
            <div className="now-ti">
              <span className="st-dot st-license" aria-hidden="true" />
              <b>{t("agt.now.permTitle")}</b>
              <span className="tag">{session.name}</span>
            </div>
            <code className="agt-mono">{ask.cmd}</code>
            <p className="sub">
              {ask.why && `${ask.why} `}
              <button type="button" className="lk" onClick={() => onOpenCli(session.id)}>
                {t("agt.now.openSession")}
              </button>
            </p>
          </div>
          <div className="now-act">
            <Button small onClick={() => onApproval(session.id, ask.qid, false)}>
              {t("agt.waiting.deny")}
            </Button>
            <Button small primary onClick={() => onApproval(session.id, ask.qid, true)}>
              {t("agt.waiting.allow")}
            </Button>
          </div>
        </li>
      ))}
      {questions.map((q) => (
        <Question key={q.uid} q={q} {...props} />
      ))}
    </ul>
  );
}

function Question({ q, other, setOther, onAgree, onSendOther, onOpenWork }: Props & { q: AgtQuestion }) {
  const t = useT();
  const [more, setMore] = useState(false);
  const answering = other.uid === q.uid;
  const send = () => {
    const text = other.text.trim();
    if (!text) return;
    setOther({ uid: null, text: "" });
    onSendOther(q.uid, text);
  };
  const fact = (label: string, text: ReactNode) => (
    <p>
      <b>{label}</b> {text}
    </p>
  );
  return (
    <li className={more || answering ? "now-tall" : undefined}>
      <div className="now-main">
        <div className="now-ti">
          <span className="st-dot st-license" aria-hidden="true" />
          <b>{q.title}</b>
          <span className="tag">{q.work_id}</span>
        </div>
        <p className="sub">
          {q.recommendation ? t("agt.now.advice", { text: q.recommendation }) : q.body}{" "}
          <button type="button" className="lk" aria-expanded={more} onClick={() => setMore(!more)}>
            {t(more ? "agt.now.less" : "agt.now.more")}
          </button>
        </p>
        {more && (
          <div className="now-more">
            {q.recommendation && <p>{q.body}</p>}
            {q.why && fact(t("agt.now.whyAsk"), q.why)}
            {q.questioner && fact(t("agt.now.whoAsks"), q.questioner)}
            {q.refs && fact(t("agt.now.refs"), <code className="agt-mono">{q.refs}</code>)}
            {q.work_uid && (
              <p>
                <button type="button" className="lk" onClick={() => onOpenWork(q.work_uid)}>
                  {t("agt.now.openTask")}
                </button>
              </p>
            )}
          </div>
        )}
        {answering && (
          <div className="agt-inline-answer">
            <input
              type="text"
              autoFocus
              value={other.text}
              aria-label={t("agt.waiting.otherPlaceholder")}
              placeholder={t("agt.waiting.otherPlaceholder")}
              onChange={(e) => setOther({ uid: q.uid, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") send();
              }}
            />
            <Button small primary disabled={!other.text.trim()} onClick={send}>
              {t("agt.waiting.sendAnswer")}
            </Button>
            <Button small onClick={() => setOther({ uid: null, text: "" })}>
              {t("agt.waiting.cancel")}
            </Button>
          </div>
        )}
      </div>
      <div className="now-act">
        <Button small disabled={answering} onClick={() => setOther({ uid: q.uid, text: "" })}>
          {t("agt.waiting.other")}
        </Button>
        <Button small primary disabled={answering} onClick={() => onAgree(q.uid)}>
          {t("agt.waiting.agree")}
        </Button>
      </div>
    </li>
  );
}
