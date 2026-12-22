import { useLayoutEffect, useRef } from "react";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { Button } from "../ui/Button";
import { closePlans, isEmpty, lastTurn, type Chat, type Entry } from "./chat";
import { Flight } from "./Flight";
import { FoundEntry } from "./FoundEntry";
import { MarkdownText } from "./MarkdownText";
import { OrderEntry, PlanEntry } from "./PlanEntry";
import { useRuleParts } from "./ruleParts";
import { RulesEntry } from "./RulesEntry";
import { ServiceNote } from "./ServiceNote";
import { useAssist } from "./store";
import { useSize } from "../core/i18n/useSize";
import { useTurn } from "./useTurn";

const NEAR_END = 40;

/** Лента разговора. */
export function Thread({ chat }: { chat: Chat }) {
  const t = useT();
  const block = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const { entries, turn, lost } = chat;
  // Своя реплика и ответ видны сразу; кто читает выше, того лента не уводит
  useLayoutEffect(() => {
    if (entries.at(-1)?.type === "user") atEnd.current = true;
    if (block.current && atEnd.current) block.current.scrollTop = block.current.scrollHeight;
  }, [entries, turn]);
  const first = entries.length - lastTurn(chat).length;
  const past = closePlans(entries.slice(0, first));
  return (
    <div
      id="asstBlock"
      ref={block}
      onScroll={(e) => {
        const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
        atEnd.current = scrollHeight - scrollTop - clientHeight < NEAR_END;
      }}
    >
      <ServiceNote chat={chat} />
      {!entries.length && chat.secret && <div className="asst-line">{t("asst.notKept")}</div>}
      {(isEmpty(chat) || !entries.length) && !chat.secret && <Examples chat={chat} />}
      {[...past, ...entries.slice(first)].map((entry, i) => (
        <Line key={i} entry={entry} last={!turn && i === entries.length - 1} />
      ))}
      {turn && (
        <div className="asst-line">
          <i className="dev-spin" role="status" aria-label={t("asst.state.run")} />
          <span>{turn.line}</span>
        </div>
      )}
      {lost && !turn && <div className="asst-msg err">{t("asst.lost")}</div>}
    </div>
  );
}

const EXAMPLES = ["asst.example.1", "asst.example.2", "asst.example.3"] as const;
function Examples({ chat }: { chat: Chat }) {
  const t = useT();
  const send = useTurn();
  return (
    <div className="asst-empty">
      <div>{t("asst.empty")}</div>
      {EXAMPLES.map((key) => (
        <Button key={key} small onClick={() => void send(chat.id, t(key))}>
          {t(key)}
        </Button>
      ))}
    </div>
  );
}

function Line({ entry, last }: { entry: Entry; last: boolean }) {
  const t = useT();
  switch (entry.type) {
    case "user":
      return <Said {...entry} />;
    case "info":
      return <div className="asst-line">{entry.text}</div>;
    case "error":
      return (
        <>
          <div className="asst-msg err">
            <MarkdownText text={entry.text} />
          </div>
          {last && <LearnAlt />}
        </>
      );
    case "found":
      return <FoundEntry found={entry.found} />;
    case "learn":
      return <LearnEntry links={entry.links} />;
    case "result":
      return entry.rows.map(({ name, ok, text }, i) => (
        <div key={i}>
          <div className="asst-dev">{name}</div>
          <div className={ok ? "asst-chg" : "asst-chg bad"}>{text}</div>
        </div>
      ));
    case "plan": {
      const { plan } = entry;
      if (plan.rules) return <RulesEntry plan={plan} rules={plan.rules} />;
      if (plan.order) return <OrderEntry plan={plan} order={plan.order} />;
      return <PlanEntry plan={plan} items={plan.items ?? []} />;
    }
    default:
      return (
        <>
          {/* Ответ модели, а не данные системы: она бывает уверенно неправа */}
          <div className="asst-who">{t(entry.type === "answer" ? "asst.whoCheck" : "asst.title")}</div>
          <div className="asst-msg asst-answer">
            <MarkdownText text={entry.text} />
          </div>
        </>
      );
  }
}

/** Модель не ответила: готовые главы работают без неё. */
function LearnAlt() {
  const t = useT();
  const { apps } = useSystem();
  const go = useNav((s) => s.go);
  if (!apps.some((a) => a.id === "learn")) return null;
  return (
    <div className="asst-line">
      <span>{t("asst.learnAlt")}</span>
      <Button small onClick={() => go({ app: "learn" })}>
        {t("asst.learnOpen")}
      </Button>
    </div>
  );
}

function LearnEntry({ links }: Pick<Extract<Entry, { type: "learn" }>, "links">) {
  const { Learn } = useRuleParts();
  return <Learn links={links} />;
}

function Said({ text, files = [] }: Extract<Entry, { type: "user" }>) {
  const size = useSize();
  const line = useRef<HTMLDivElement>(null);
  const flight = useAssist((s) => s.flight);
  const flying = flight?.text === text;
  return (
    <>
      <div ref={line} className={flying ? "asst-u asst-u-fly" : "asst-u"}>
        {text}
      </div>
      {flying && <Flight {...flight} to={line} />}
      {files.length > 0 && (
        <div className="asst-u-files">
          {files.map((f) => (
            <div key={f.name} className="asst-file">
              <span title={f.name}>{f.name}</span>
              <small>{size(f.size)}</small>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
