import { useRef, useState } from "react";
import { useIntl } from "react-intl";
import type { PosRawLines } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { OneOf } from "../../ui/OneOf";
import { toast } from "../../ui/toasts";
import { bounds } from "./receiptText";
import { MAX_LENGTH, MAX_WORDS } from "./Receipt";
import type { Pos, useRawLines } from "./usePos";
import type { PosParse } from "./usePosParse";
import { NEW_WORD } from "./Words";

type Use = "start" | "end" | "word";
const VIEWS = ["parsed", "raw"] as const;

/** «Строки от кассы»: слова чека и подсветки берут прямо из них. */
export function RawLines({ pos, raw, parse }: { pos: Pos; raw: ReturnType<typeof useRawLines>; parse: PosParse }) {
  const t = useT();
  const { rules, words, set } = pos;
  const problemText = useProblemText();
  const { can } = useSystem();
  const [view, setView] = useState<(typeof VIEWS)[number]>("parsed");
  const came = raw.data?.items ?? [];
  const answer = parse.data;
  const parsed = view === "parsed" ? answer : undefined;
  // Пока ответа нет, строки «как пришли» за разобранные не выдаём
  const waiting = parse.able && view === "parsed" && !parse.data && parse.busy && !parse.error;
  const items = waiting ? [] : (parsed?.items ?? came);
  const rows = Math.max(came.length, answer?.items.length ?? 0);
  const byParser = rules.marked !== undefined;
  const clock = useClock();
  const last = came.at(-1);
  const { first, last: end } = bounds(
    items.map((x) => x.text),
    parsed ? rules : { ...rules, marked: byParser ? { first: -1, last: -1 } : undefined },
  );
  const uses: readonly Use[] = !can("patchUnit")
    ? []
    : byParser
      ? ["word"]
      : rules.byStart
        ? ["start", "word"]
        : ["start", "end", "word"];
  const use = (what: Use, text: string) => {
    const name = what === "start" ? "receiptStartWords" : "receiptEndWords";
    const list = what === "word" ? words.map((w) => w.msg) : rules[what];
    if (!text) return;
    if (list.includes(text)) toast(t("pos.raw.taken", { word: text }));
    else if (what !== "word" && text.length > MAX_LENGTH) toast(t("pos.raw.long", { n: MAX_LENGTH }));
    else if (what !== "word" && list.length >= MAX_WORDS) toast(t("pos.full", { n: MAX_WORDS }));
    else {
      if (what === "word") set("words", [...words, { msg: text, ...NEW_WORD }]);
      else set(name, [...list, text]);
      toast(t(`pos.raw.added.${what}`, { word: text }));
    }
  };
  const head = raw.isError
    ? t("pos.raw.failed")
    : !raw.data
      ? t("pos.raw.reading")
      : last
        ? t("pos.raw.last", { time: clock(last.at) })
        : t("pos.raw.none");
  return (
    <Card title={t("pos.raw")}>
      <p className="sub" role="status">
        {head}{" "}
        <Button small busy={raw.isFetching} onClick={() => void raw.refetch()}>
          {t("pos.raw.refresh")}
        </Button>
      </p>
      {parse.able && (
        <div className="rl-seg" role="radiogroup" aria-label={t("pos.raw.view")}>
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={v === view}
              className={v === view ? "on" : ""}
              onClick={() => setView(v)}
            >
              {t(`pos.raw.view.${v}`)}
            </button>
          ))}
        </div>
      )}
      {parse.able && (
        <OneOf
          show={view}
          of={{
            parsed: (
              <p className="sub" role="status">
                {parse.error
                  ? t("pos.raw.parseFailed", { reason: problemText(parse.error) })
                  : [
                      waiting && t("pos.raw.parsing"),
                      answer && t("pos.raw.parsed"),
                      answer && parse.otherServer && t("pos.parser.otherServer"),
                      answer?.problem && !parse.otherServer && t("pos.raw.noParser"),
                      answer && answer.skipped > 0 && t("pos.raw.skipped", { n: answer.skipped }),
                      came.length > 0 &&
                        answer?.items.length === 0 &&
                        pos.value("processing") === "json" &&
                        t("pos.raw.noJson"),
                    ]
                      .filter(Boolean)
                      .join(" ")}
              </p>
            ),
            raw: <p className="sub">{t("pos.raw.asIs")}</p>,
          }}
        />
      )}
      {/* Место — по длинному из двух списков: переключатель не меняет высоту */}
      <div className="pos-raw" style={{ minHeight: `min(300px, calc(${rows} * (1lh + 4px) + 2px))` }}>
        {items.map((line, i) => (
          <Line
            key={i}
            line={line}
            time={clock(line.at)}
            className={["pos-raw-ln", i === first && "is-s", i === end && "is-e"].filter(Boolean).join(" ")}
            uses={uses}
            onUse={use}
          />
        ))}
      </div>
      <p className="sub">{t("pos.raw.about")}</p>
    </Card>
  );
}

interface LineProps {
  line: PosRawLines["items"][number];
  time: string;
  className: string;
  uses: readonly Use[];
  onUse: (what: Use, text: string) => void;
}
function Line({ line, time, className, uses, onUse }: LineProps) {
  const t = useT();
  const text = useRef<HTMLSpanElement>(null);
  // Выделили в строке слово — берём его, иначе всю строку
  const picked = () => {
    const selection = window.getSelection();
    const own = text.current?.contains(selection?.anchorNode ?? null) === true;
    return (own && selection?.toString().trim()) || line.text.trim();
  };
  return (
    <div className={className}>
      <time>{time}</time>
      <span className="pos-raw-t" ref={text}>
        {line.text}
      </span>
      <span className="pos-raw-acts">
        {uses.map((what) => (
          <Button
            key={what}
            small
            // Нажатие не должно снять выделение
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onUse(what, picked())}
          >
            {t(`pos.raw.use.${what}`)}
          </Button>
        ))}
      </span>
    </div>
  );
}

function useClock() {
  const intl = useIntl();
  return (at: string) =>
    intl.formatTime(at, { hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
