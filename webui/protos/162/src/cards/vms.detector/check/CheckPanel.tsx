import { useState } from "react";
import type { ArchivePass, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { inputMs, localInput } from "../../../core/zone";
import type { Settings } from "../../../form/detectors/family";
import { useTime } from "../../../form/frame/time";
import { useNames } from "../../../form/RefField";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Labelled } from "../../../ui/Labelled";
import { ComparePart, PairLine, usePassName } from "./ComparePart";
import { ReviewPart } from "./ReviewPart";
import { LIMIT, SAMPLE, type Check } from "./useCheck";
import "./check.css";

const HOUR = 3_600_000;
const PERIODS = { day: 24, days3: 72, week: 168 } as const;
type Period = keyof typeof PERIODS | "same" | "own";

/** Длительность словами: «3 ч 10 мин». */
export function useSpan() {
  const t = useT();
  return (sec: number) => {
    const all = Math.round(sec / 60);
    const [h, m] = [Math.floor(all / 60), all % 60];
    return h ? t(m ? "check.h" : "check.hOnly", { h, m }) : t("check.m", { m });
  };
}

interface Props {
  unit: Unit;
  check: Check;
  settings: Settings;
  /** Неприменённых изменений в окне */
  edits: number;
  hasSubs: boolean;
  /** Сразу к запуску новой проверки */
  startNew: boolean;
  onBack: () => void;
}
/** Проверка детектора на архиве: занимает всё окно, к настройкам возвращает кнопка. */
export function CheckPanel({ unit, check, settings, edits, hasSubs, startNew, onBack }: Props) {
  const t = useT();
  const name = usePassName(check);
  const [fresh, setFresh] = useState(startNew);
  const { pass, passes, pair } = check;
  const running = [pass, check.rival]
    .filter((p) => p?.state === "running")
    .filter((p) => p !== null && p !== undefined);
  const starting = fresh || !pass;
  return (
    <div className="ck">
      <div className="ck-head">
        <Button small onClick={onBack}>
          <Icon name="chevron-left" />
          {t("check.back")}
        </Button>
        <b>{t("check.title")}</b>
        {!starting && (
          <span className="ck-head-r">
            {passes.length > 1 && (
              <select aria-label={t("check.runs")} value={pass.id} onChange={(e) => check.choose(e.target.value)}>
                {passes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {name(p)}
                  </option>
                ))}
              </select>
            )}
            <Button
              small
              disabled={pass.state === "running" || check.blocked}
              title={check.refusal ? t(`check.no.${check.refusal}`) : undefined}
              onClick={() => setFresh(true)}
            >
              <Icon name="plus" />
              {t("check.new")}
            </Button>
          </span>
        )}
      </div>
      {!starting && !running.length && pass.state !== "failed" && <PairLine unit={unit} check={check} />}
      {check.failed ? (
        <p className="sub" role="alert">
          {t("check.err")}{" "}
          <Button small onClick={check.retry}>
            {t("check.retry")}
          </Button>
        </p>
      ) : check.loading ? (
        <p className="sub" role="status">
          {t("check.loading")}
        </p>
      ) : starting ? (
        <Start
          check={check}
          edits={edits}
          hasSubs={hasSubs}
          onDone={() => setFresh(false)}
          {...(pass && { onCancel: () => setFresh(false) })}
        />
      ) : running.length ? (
        <Running passes={running} check={check} />
      ) : pass.state === "failed" ? (
        <div className="nt err" role="alert">
          <p className="ck-nt">{pass.why ? t("check.failed", { why: pass.why }) : t("check.failedNoWhy")}</p>
          <Button small disabled={check.blocked} onClick={() => setFresh(true)}>
            {t("check.again")}
          </Button>
        </div>
      ) : pair ? (
        <ComparePart
          key={`${pair.before.id}/${pair.after.id}`}
          pair={pair}
          check={check}
          settings={settings}
          edits={edits}
          onAgain={() => setFresh(true)}
        />
      ) : (
        <>
          {check.lost && (
            <div className="nt err ck-note" role="alert">
              <span>
                {t(check.lost.why ? "cmp.lost" : "cmp.lostNoWhy", {
                  name: name(check.lost),
                  why: check.lost.why ?? "",
                })}
              </span>
              <Button small disabled={check.blocked} onClick={() => setFresh(true)}>
                {t("check.again")}
              </Button>
            </div>
          )}
          <ReviewPart
            key={pass.id}
            pass={pass}
            check={check}
            settings={settings}
            edits={edits}
            onAgain={() => setFresh(true)}
          />
        </>
      )}
    </div>
  );
}

interface StartProps {
  check: Check;
  edits: number;
  hasSubs: boolean;
  onDone: () => void;
  onCancel?: () => void;
}
function Start({ check, edits, hasSubs, onDone, onCancel }: StartProps) {
  const t = useT();
  const names = useNames(check.archives);
  const time = useTime();
  // Та же запись честнее для сравнения; давняя проверка уже не о нынешнем дне
  const last = check.passes.find(
    (p) => check.canCompare && p.state !== "failed" && check.archives.includes(p.archiveId ?? ""),
  );
  const [recent] = useState(() => last !== undefined && Date.now() - Date.parse(last.to) < 24 * HOUR);
  const [period, setPeriod] = useState<Period>(recent ? "same" : "day");
  const [archive, setArchive] = useState((recent && last?.archiveId) || check.archives[0] || "");
  const [both, setBoth] = useState(true);
  const [from, setFrom] = useState(() => localInput(Date.now() - 24 * HOUR));
  const [to, setTo] = useState(() => localInput(Date.now()));
  const own = period === "own";
  const same = period === "same" && last !== undefined;
  const bad = own && !(from && to && inputMs(from) < inputMs(to));
  const range = (): [number, number] => {
    const now = Math.floor(Date.now() / 60_000) * 60_000;
    if (period === "own") return [inputMs(from), inputMs(to)];
    if (period === "same" && last) return [Date.parse(last.from), Date.parse(last.to)];
    return [now - (period === "same" ? 24 : PERIODS[period]) * HOUR, now];
  };
  const ready = check.comparable && !bad ? check.ready(archive, ...range()) : null;
  const run = async () => {
    const [a, b] = range();
    const done = await check.start(archive, a, b, check.comparable && (both || ready !== null));
    if (done === "yes") onDone();
    // Нынешние настройки сервер уже проверяет: повтор — на той же записи, второй раз их не запустит
    if (done === "half") setPeriod("same");
  };
  return (
    <div className="ck-start">
      <p>{t("check.about")}</p>
      {edits > 0 && <p className="ck-draft">{t("check.draft", { n: edits })}</p>}
      {hasSubs && <p className="sub">{t("check.subs")}</p>}
      <div className="ck-form">
        <Labelled label={t("check.period")}>
          {(id) => (
            <select id={id} value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
              {last && <option value="same">{t("check.period.same")}</option>}
              {(["day", "days3", "week", "own"] as const).map((p) => (
                <option key={p} value={p}>
                  {t(`check.period.${p}`)}
                </option>
              ))}
            </select>
          )}
        </Labelled>
        {check.archives.length > 1 && (
          <Labelled label={t("check.archive")}>
            {(id) => (
              <select id={id} value={archive} onChange={(e) => setArchive(e.target.value)}>
                {check.archives.map((a) => (
                  <option key={a} value={a}>
                    {names.get(a) ?? a}
                  </option>
                ))}
              </select>
            )}
          </Labelled>
        )}
      </div>
      {/* Место занято заранее: поля своего периода не сдвигают кнопку */}
      <div className={own || same ? "ck-form" : "ck-form off"} aria-hidden={!own && !same}>
        <Labelled label={t("check.from")}>
          {(id) => (
            <input
              id={id}
              type="datetime-local"
              value={same ? localInput(Date.parse(last.from)) : from}
              disabled={!own}
              onChange={(e) => setFrom(e.target.value)}
            />
          )}
        </Labelled>
        <Labelled label={t("check.to")}>
          {(id) => (
            <input
              id={id}
              type="datetime-local"
              value={same ? localInput(Date.parse(last.to)) : to}
              disabled={!own}
              onChange={(e) => setTo(e.target.value)}
            />
          )}
        </Labelled>
      </div>
      {check.comparable &&
        (ready ? (
          <p>
            {t(ready.state === "running" ? "cmp.readyRun" : "cmp.ready", {
              time: time.short(Date.parse(ready.createdAt)),
            })}
          </p>
        ) : (
          <div className="ck-both">
            <label className="chk">
              <input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} /> {t("cmp.both")}
            </label>
            <p className="sub">
              {t(both ? "cmp.bothHint" : !bad && check.prior(...range()) ? "cmp.lastHint" : "cmp.aloneHint")}
            </p>
          </div>
        ))}
      <div className="ck-acts">
        <Button
          primary
          busy={check.busy}
          disabled={bad}
          title={bad ? t("check.badPeriod") : undefined}
          onClick={() => void run()}
        >
          {t("check.run")}
        </Button>
        {onCancel && <Button onClick={onCancel}>{t("common.cancel")}</Button>}
      </div>
      <p className="sub">{t("check.limit", { limit: LIMIT, sample: SAMPLE })}</p>
    </div>
  );
}

const askedOf = (p: ArchivePass) => (Date.parse(p.to) - Date.parse(p.from)) / 1000;

function Running({ passes, check }: { passes: readonly ArchivePass[]; check: Check }) {
  const t = useT();
  const span = useSpan();
  const name = usePassName(check);
  // Нынешние настройки стартуют первыми
  const list = passes.toReversed();
  return (
    <div className="ck-run">
      <b>{t(list.length > 1 ? "cmp.running" : "check.running")}</b>
      {list.map((pass) => (
        <div key={pass.id} className="ck-run-1">
          {list.length > 1 && <span>{name(pass)}</span>}
          <progress
            aria-label={list.length > 1 ? name(pass) : t("check.running")}
            max={askedOf(pass)}
            value={pass.coveredSec}
          />
          <p className="sub" role="status">
            {t("check.progress", { done: span(pass.coveredSec), all: span(askedOf(pass)) })} ·{" "}
            {t("check.found", { n: pass.counts.hits ?? 0 })}
          </p>
        </div>
      ))}
      {check.canStop && (
        <div className="ck-acts">
          <Button small busy={check.busy} title={t("check.stopHint")} onClick={() => list.forEach(check.stop)}>
            {t("check.stop")}
          </Button>
        </div>
      )}
    </div>
  );
}
