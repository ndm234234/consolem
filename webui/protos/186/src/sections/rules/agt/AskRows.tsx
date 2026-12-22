import { useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useNow } from "../../../core/now";
import { Button } from "../../../ui/Button";
import { useTill } from "../idle";
import type { AgtQuestion } from "./types";

export type Answer = "agree" | "other" | "allow" | "deny";
export interface Other {
  uid: string | null;
  text: string;
}
interface Props {
  /** Самый старый первым */
  questions: readonly AgtQuestion[];
  /** Вопрос, на который отвечают своими словами, и набранный текст: живут, пока открыт «Обзор» */
  other: Other;
  setOther: Dispatch<SetStateAction<Other>>;
  /** false — сервер ответ не принял */
  onAnswer: (q: AgtQuestion, answer: Answer, text?: string) => Promise<boolean>;
  /** Ответ уже в пути */
  busy: (uid: string) => boolean;
  mayAnswer: (uid: string) => boolean;
  /** Работа и сессия вопроса; нет — ссылки нет */
  workOf: (q: AgtQuestion) => { id: string; open: () => void } | null;
  sessionOf: (q: AgtQuestion) => (() => void) | null;
}
/** Что ждёт ответа человека: по строке на вопрос. Суть и ответ видны сразу, обоснование — в «Подробнее». */
export function AskRows(props: Props) {
  return (
    <ul className="now-list">
      {props.questions.map((q) =>
        q.type === "permission" ? (
          <Permission key={q.uid} q={q} {...props} />
        ) : (
          <Question key={q.uid} q={q} {...props} />
        ),
      )}
    </ul>
  );
}

const MINUTE = 60_000;
/** Сколько агент ждёт ответа. Система не сказала, когда он спросил, — ничего. */
function Waits({ since }: { since: number | null }) {
  const t = useT();
  const now = useNow(30_000);
  const till = useTill();
  if (since === null) return null;
  const min = Math.max(0, Math.floor((now - since) / MINUTE));
  const h = Math.floor(min / 60);
  const text =
    min < 1
      ? t("agt.now.waitsNow")
      : h < 1
        ? t("agt.now.waitsMin", { n: min })
        : h < 24
          ? t("agt.now.waitsHour", { h, n: min % 60 })
          : t("agt.now.waitsDay", { d: Math.floor(h / 24), h: h % 24 });
  return (
    <time
      className="now-wait"
      dateTime={new Date(since).toISOString()}
      title={t("agt.now.askedAt", { at: till(new Date(since).toISOString()) })}
    >
      {text}
    </time>
  );
}

function Permission({ q, onAnswer, busy, mayAnswer, sessionOf }: Props & { q: AgtQuestion }) {
  const t = useT();
  const session = sessionOf(q);
  return (
    <li>
      <div className="now-main">
        <div className="now-ti">
          <span className="st-dot st-license" aria-hidden="true" />
          <b>{t("agt.now.permTitle")}</b>
          {q.questioner && <span className="tag">{q.questioner}</span>}
          <Waits since={q.opened_at} />
        </div>
        <code className="agt-mono">{q.command || q.title}</code>
        <p className="sub">
          {q.why && `${q.why} `}
          {session && (
            <button type="button" className="lk" onClick={session}>
              {t("agt.now.openSession")}
            </button>
          )}
        </p>
      </div>
      {mayAnswer(q.uid) && (
        <div className="now-act">
          <Button small busy={busy(q.uid)} onClick={() => void onAnswer(q, "deny")}>
            {t("agt.waiting.deny")}
          </Button>
          <Button small primary busy={busy(q.uid)} onClick={() => void onAnswer(q, "allow")}>
            {t("agt.waiting.allow")}
          </Button>
        </div>
      )}
    </li>
  );
}

function Question({ q, other, setOther, onAnswer, busy, mayAnswer, workOf }: Props & { q: AgtQuestion }) {
  const t = useT();
  const [more, setMore] = useState(false);
  const answering = other.uid === q.uid;
  const work = workOf(q);
  const send = async () => {
    const text = other.text.trim();
    if (!text || busy(q.uid)) return;
    // Отказ — набранное остаётся в поле. Пока шёл ответ, человек мог открыть другой вопрос: его поле не трогаем
    if (await onAnswer(q, "other", text)) setOther((was) => (was.uid === q.uid ? { uid: null, text: "" } : was));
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
          {(work?.id || q.questioner) && <span className="tag">{work?.id || q.questioner}</span>}
          <Waits since={q.opened_at} />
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
            {q.refs.length > 0 && fact(t("agt.now.refs"), <code className="agt-mono">{q.refs.join(", ")}</code>)}
            {work && (
              <p>
                <button type="button" className="lk" onClick={work.open}>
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
                if (e.key === "Enter") void send();
              }}
            />
            <Button small primary busy={busy(q.uid)} disabled={!other.text.trim()} onClick={() => void send()}>
              {t("agt.waiting.sendAnswer")}
            </Button>
            <Button small onClick={() => setOther({ uid: null, text: "" })}>
              {t("agt.waiting.cancel")}
            </Button>
          </div>
        )}
      </div>
      {mayAnswer(q.uid) && (
        <div className="now-act">
          <Button
            small
            primary={!q.recommendation}
            disabled={answering}
            onClick={() => setOther({ uid: q.uid, text: "" })}
          >
            {t("agt.waiting.other")}
          </Button>
          {q.recommendation && (
            <Button small primary busy={busy(q.uid)} disabled={answering} onClick={() => void onAnswer(q, "agree")}>
              {t("agt.waiting.agree")}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
