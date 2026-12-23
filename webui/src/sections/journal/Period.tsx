import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { inputMs, localInput } from "../../core/zone";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Popover, PopoverClose } from "../../ui/Popover";
import { RANGES, START, type Range } from "./conditions";
import { refine, useJournal } from "./state";
import { useTime } from "./useTime";

/** Год — четыре цифры: за ним поле само переходит к часам. */
const LAST = "9999-12-31T23:59";
const RANGE_IDS = Object.keys(RANGES) as Range[];

/** Период: готовый или свой «с — по». */
export function Period() {
  const t = useT();
  const time = useTime();
  const { span, range } = useJournal((s) => s.conditions);
  const usual = !span && range === START.range;
  const shown = span ? time.span(span.from, span.to) : t(`log.p.${range}`);
  return (
    <Popover
      className="jr-pop jr-period"
      gap={4}
      button={
        <button
          type="button"
          className={usual ? "jr-f jr-f-p" : "jr-f jr-f-p on"}
          aria-label={t("log.f.one", { title: t("log.period"), x: shown })}
        >
          <Icon name="clock" />
          <span>{shown}</span>
          <Icon name="chevron-down" />
        </button>
      }
    >
      {RANGE_IDS.map((id) => (
        <PopoverClose
          key={id}
          button={
            <button
              type="button"
              className={!span && id === range ? "jr-it on" : "jr-it"}
              aria-pressed={!span && id === range}
              onClick={() => refine((c) => ({ ...c, range: id, span: null }))}
            >
              {t(`log.p.${id}`)}
            </button>
          }
        />
      ))}
      <Own />
    </Popover>
  );
}

function Own() {
  const t = useT();
  const { span, range } = useJournal((s) => s.conditions);
  const now = useJournal((s) => s.now);
  const [from, setFrom] = useState(() => localInput(span?.from ?? now - RANGES[range]));
  const [to, setTo] = useState(() => localInput(span?.to ?? now));
  const a = inputMs(from);
  const b = inputMs(to);
  const wrong = a >= b;
  return (
    <div className="jr-own" role="group" aria-label={t("log.p.own")}>
      <b>{t("log.p.own")}</b>
      <label>
        <span>{t("log.p.from")}</span>
        <input
          type="datetime-local"
          className="acc-date"
          max={LAST}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label>
        <span>{t("log.p.to")}</span>
        <input
          type="datetime-local"
          className="acc-date"
          max={LAST}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      {wrong && (
        <p className="jr-bad" role="alert">
          {t("log.p.wrong")}
        </p>
      )}
      <PopoverClose
        button={
          <Button
            small
            primary
            disabled={wrong || Number.isNaN(a) || Number.isNaN(b)}
            onClick={() => refine((c) => ({ ...c, span: { from: a, to: b } }))}
          >
            {t("log.p.show")}
          </Button>
        }
      />
    </div>
  );
}
