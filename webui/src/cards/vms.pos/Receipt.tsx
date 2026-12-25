import { useId, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { UnitFields } from "../../form/UnitCard";
import { Card } from "../../ui/Card";
import { Grow } from "../../ui/Grow";
import { NumberDone } from "../../ui/NumberDone";
import { OneOf } from "../../ui/OneOf";
import { toast } from "../../ui/toasts";
import { bounds } from "./receiptText";
import type { Pos } from "./usePos";
import type { Parsed } from "./usePosParse";

export const MAX_WORDS = 32;
export const MAX_LENGTH = 128;
const FLAGS = ["ignoreCase", "billsOnly", "eraseOnEnd"] as const;

interface FoundProps {
  pos: Pos;
  lines: readonly string[];
  /** Ответ сервера на разбор строк; нет — сервер разбор не показывает */
  parsed: Parsed | undefined;
}
/** «Чек»: по каким словам сервер делит строки. */
export function Receipt({ pos, lines, parsed }: FoundProps) {
  const t = useT();
  const { value, set, open, rules } = pos;
  return (
    <Card title={t("pos.receipt")}>
      <UnitFields unit={pos.unit} schema={pos.schema} fields={["receiptSplit"]} grid="pos-wide" top={0} />
      <Grow>
        <div className="pos-two">
          <WordList
            label={t("pos.f.receiptStartWords")}
            field="receiptStartWords"
            list={rules.start}
            disabled={!open("receiptStartWords")}
            set={(l) => set("receiptStartWords", l)}
          />
          <WordList
            label={t("pos.f.receiptEndWords")}
            field="receiptEndWords"
            disabled={!open("receiptEndWords")}
            list={rules.end}
            off={rules.byStart}
            set={(l) => set("receiptEndWords", l)}
          />
        </div>
        <OneOf
          show={rules.byStart ? "start" : "words"}
          of={{
            start: <p className="sub">{t("pos.byStart")}</p>,
            words: <p className="sub">{t("pos.byWords")}</p>,
          }}
        />
        <Found pos={pos} lines={lines} parsed={parsed} />
      </Grow>
      <div className="pos-chks">
        {FLAGS.map((name) => (
          <label key={name} className="chk pos-chk" data-field={name}>
            <input
              type="checkbox"
              checked={value(name) === true}
              disabled={!open(name)}
              onChange={(e) => set(name, e.target.checked)}
            />{" "}
            {t(`pos.f.${name}`)}
            {name === "billsOnly" && <span className="sub">{t("pos.billsOnly")}</span>}
          </label>
        ))}
      </div>
    </Card>
  );
}

/** Нашёлся ли чек в последних строках. */
function Found({ pos: { rules }, lines, parsed }: FoundProps) {
  const t = useT();
  const { first, last } = bounds(lines, rules);
  const warn = () => {
    if (rules.byStart && !rules.start.length) return "pos.warn.noStart";
    if (!rules.start.length || (!rules.byStart && !rules.end.length)) return "pos.warn.noWords";
    if (!lines.length) return null;
    if (first < 0) return "pos.warn.startNotFound";
    return last < 0 && !rules.byStart ? "pos.warn.endNotFound" : null;
  };
  const saved = parsed && <p className="sub">{t("pos.receiptSaved", { n: parsed.receiptLinesMax })}</p>;
  if (rules.marked) {
    const { start = [], end = [] } = parsed?.parser ?? {};
    return (
      <>
        <p className="sub pos-ok">
          {start.length
            ? t("pos.byParser", { start: start.join(", "), end: end.join(", ") })
            : t("pos.byParser.end", { end: end.join(", ") })}
        </p>
        {saved}
      </>
    );
  }
  const why = warn();
  if (why && parsed && (why === "pos.warn.noStart" || why === "pos.warn.noWords"))
    return (
      <OneOf
        show={why}
        of={{
          "pos.warn.noStart": <div className="nt">{t("pos.warn.noStart.limit", { n: parsed.receiptLinesMax })}</div>,
          "pos.warn.noWords": <div className="nt">{t("pos.warn.noWords.limit", { n: parsed.receiptLinesMax })}</div>,
        }}
      />
    );
  return (
    <>
      {why && <div className="nt">{t(why)}</div>}
      {!why && lines.length > 0 && (
        <p className="sub pos-ok">
          {t("pos.found", { from: first + 1, to: last < 0 ? lines.length : last + 1, total: lines.length })}
        </p>
      )}
      {saved}
    </>
  );
}

interface WordListProps {
  label: string;
  /** Свойство объекта: сюда приводит отказ сервера (ui/reachField.ts) */
  field: string;
  list: readonly string[];
  /** Этих слов чеку не нужно */
  off?: boolean;
  /** Сервер поле закрыл */
  disabled: boolean;
  set: (list: string[]) => void;
}
function WordList({ label, field, list, off = false, disabled, set }: WordListProps) {
  const t = useT();
  const id = useId();
  const [typed, setTyped] = useState("");
  const add = () => {
    const word = typed.trim();
    if (!word) return;
    if (list.length >= MAX_WORDS && !list.includes(word)) {
      toast(t("pos.full", { n: MAX_WORDS }));
      return;
    }
    if (!list.includes(word)) set([...list, word]);
    setTyped("");
  };
  return (
    <div>
      <label className="sub" htmlFor={id}>
        {label}
      </label>
      <div className={off ? "pos-list is-off" : "pos-list"}>
        {list.map((word) => (
          <span key={word} className="chip on">
            {word}
            {!off && !disabled && (
              <button
                type="button"
                className="pos-chip-x"
                aria-label={t("pos.dropWord", { word })}
                onClick={() => set(list.filter((w) => w !== word))}
              >
                ×
              </button>
            )}
          </span>
        ))}
        <input
          id={id}
          // Метка — у ввода: первой кнопкой списка фокус встал бы на «убрать слово»
          data-field={field}
          className="pos-list-in"
          placeholder={t(off ? "pos.notNeeded" : "pos.typeWord")}
          disabled={off || disabled}
          maxLength={MAX_LENGTH}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
        />
      </div>
    </div>
  );
}

const START_SEC = 10;
/** «Показ чека»: задержка и когда убрать титры. */
export function ShowTime({ pos }: { pos: Pos }) {
  const t = useT();
  const { value, set, open } = pos;
  const name = "overlayDurationSec";
  const closed = !open(name);
  const sec = Number(value(name) ?? 0);
  const was = Number(pos.unit.properties[name] ?? 0);
  return (
    <Card title={t("pos.show")}>
      <UnitFields unit={pos.unit} schema={pos.schema} fields={["overlayDelayMs"]} top={0} />
      <div className="pos-dur" data-field={sec > 0 ? undefined : name} role="radiogroup" aria-label={t("pos.hide")}>
        <label className="sub">{t("pos.hide")}</label>
        <label className="pos-opt">
          <input type="radio" checked={sec > 0} disabled={closed} onChange={() => set(name, was || START_SEC)} />
          <span>{t("pos.hideAfter")}</span>
          {/* Отказ сервера ведёт в число, а когда титры не убирают — к выбору */}
          <span data-field={sec > 0 ? name : undefined}>
            <NumberDone
              min={1}
              className="pos-dur-n"
              aria-label={t("pos.f.overlayDurationSec")}
              value={sec || was || START_SEC}
              disabled={closed || sec === 0}
              onDone={(v) => set(name, Math.max(1, Number(v)))}
            />
          </span>
          <span>{t("pos.hideSec")}</span>
        </label>
        <label className="pos-opt">
          <input type="radio" checked={sec === 0} disabled={closed} onChange={() => set(name, 0)} />
          <span>{t("pos.hold")}</span>
        </label>
        <p className="sub pos-opt-hint">{t("pos.holdHint")}</p>
      </div>
    </Card>
  );
}
