import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Settings } from "../../../form/detectors/family";
import { detectorShapes } from "../../../form/detectors/shapes";
import { useTime } from "../../../form/frame/time";
import { Labelled } from "../../../ui/Labelled";
import { asFields, solve } from "../../../form/schema";
import type { ArchivePass, Unit } from "../../../core/api/gen/contract.schemas";
import { Button } from "../../../ui/Button";
import { RowsTable } from "../actions/RowsTable";
import { useRows } from "../actions/useRows";
import { useSpan } from "./CheckPanel";
import { isRough, round } from "./forecast";
import { Hits } from "./Hits";
import { GROUPS, type Range } from "./pair";
import { LIMIT, type Check, type Pair } from "./useCheck";
import { usePairReview, type Compared } from "./usePair";

/** Имя проверки: чьи настройки и когда. */
export function usePassName(check: Check) {
  const t = useT();
  const time = useTime();
  return (p: ArchivePass) =>
    t("check.name", { who: t(`check.role.${check.roleOf(p)}`), time: time.short(Date.parse(p.createdAt)) });
}

/** Разница словами: «вероятно меньше на 18–44». */
export function useDiffText() {
  const t = useT();
  return ({ low, high }: Range) => {
    if (low === 0 && high === 0) return t("cmp.same");
    if (low <= 0 && high >= 0) return t("cmp.unclear");
    const [a, b] = low > 0 ? [low, high] : [-high, -low];
    const [from, to] = [round(a), round(b)];
    return t(low > 0 ? "cmp.more" : "cmp.less", { n: from === to ? String(from) : `${from}–${to}` });
  };
}

interface PairLineProps {
  unit: Unit;
  check: Check;
}
/** С чем сравнить и чем отличаются настройки двух проверок. */
export function PairLine({ unit, check }: PairLineProps) {
  const t = useT();
  const name = usePassName(check);
  const system = useSystem();
  const rowsOf = useRows();
  const { pair, rival, rivals } = check;
  if (!rivals.length) return null;
  const values = (p: ArchivePass) => ({ ...p.detector?.settings });
  const schema = solve(asFields(system.kinds.get(unit.kind)?.schema), unit.properties);
  const rows = pair
    ? rowsOf(
        { unit, schema, streams: [], server: null, names: new Map() },
        values(pair.before),
        values(pair.after),
        check.differs(pair),
      )
    : [];
  return (
    <div className="ck-pair">
      <Labelled label={t("cmp.with")} className="ck-show">
        {(id) => (
          <select id={id} value={rival?.id ?? ""} onChange={(e) => check.compareWith(e.target.value || null)}>
            {rivals.map((p) => (
              <option key={p.id} value={p.id}>
                {name(p)}
              </option>
            ))}
            <option value="">{t("cmp.none")}</option>
          </select>
        )}
      </Labelled>
      {rows.length > 0 && rows.length <= 2 && (
        <p className="ck-diff">
          {rows.map((r) => (
            <span key={r.label}>
              {r.label}: {r.from} → <b>{r.to}</b>
            </span>
          ))}
        </p>
      )}
      {rows.length > 2 && (
        <details className="ck-more">
          <summary>{t("cmp.differs", { n: rows.length })}</summary>
          <RowsTable rows={rows} />
        </details>
      )}
    </div>
  );
}

interface Props {
  pair: Pair;
  check: Check;
  settings: Settings;
  edits: number;
  onAgain: () => void;
}
/** Стало ли лучше: сработки двух проверок по группам и числа «было → станет». */
export function ComparePart({ pair, check, settings, edits, onAgain }: Props) {
  const t = useT();
  const span = useSpan();
  const { review, compared, groupOf } = usePairReview(pair);
  const { sec, tallies } = compared;
  const capped = [pair.before, pair.after].filter((p) => p.stopReason === "max_events");
  const rough = isRough({ coveredSec: sec, state: "done", ...(capped.length && { stopReason: "max_events" }) });
  const zones = (p: ArchivePass) => detectorShapes({ ...settings, values: p.detector?.settings ?? {} }, t).shapes;
  const [was, now] = [zones(pair.before), zones(pair.after)];
  const marked = review.hits.filter((h) => review.marks.has(h.id)).length;
  const found = GROUPS.reduce((n, g) => n + tallies[g].found, 0);
  return (
    <>
      {check.outdated && (
        <div className="nt ck-note">
          <span>{t("check.outdated")}</span>
          <Button small disabled={check.blocked} onClick={onAgain}>
            {t("check.again")}
          </Button>
        </div>
      )}
      {review.failed ? (
        <p className="sub" role="alert">
          {t("check.err")}{" "}
          <Button small onClick={review.retry}>
            {t("check.retry")}
          </Button>
        </p>
      ) : review.loading ? (
        <p className="sub" role="status">
          {t("check.loading")}
        </p>
      ) : sec === 0 ? (
        <div className="nt warn ck-note">{t("cmp.noCommon")}</div>
      ) : (
        <>
          {rough && (
            <div className="nt warn ck-note">
              <span>
                {capped.length > 0 && `${t("cmp.capped", { limit: LIMIT })} `}
                {t("cmp.rough", { done: span(sec) })}
              </span>
              {capped.length > 0 && check.canGoOn && (
                <Button small busy={check.busy} title={t("check.goOnHint")} onClick={() => capped.forEach(check.goOn)}>
                  {t("check.goOn")}
                </Button>
              )}
            </div>
          )}
          {found === 0 ? (
            <div className="ck-none">
              <b>{t("cmp.nothing")}</b>
              <p className="sub">{t("check.noneHint")}</p>
            </div>
          ) : (
            <Hits review={review} shapesOf={(h) => (groupOf(h.id) === "gone" ? was : now)} groupOf={groupOf}>
              <Change compared={compared} marked={marked} total={review.hits.length} />
              {marked === review.hits.length && !check.outdated && (
                <div className="nt ok ck-note" role="status">
                  {t(edits ? "check.ready" : "check.readyApplied")}
                </div>
              )}
            </Hits>
          )}
        </>
      )}
    </>
  );
}

/** Число «было → станет»; прогноза ещё нет — прочерк того же размера. */
function Was({ was, now }: { was: number; now: number }) {
  const t = useT();
  const n = (x: number) => t("check.k.dailyAbout", { n: round(x) });
  return (
    <>
      <span className="ck-was">{n(was)}</span>
      <span className="ck-was">→</span>
      {n(now)}
    </>
  );
}

/** Итог сравнения. Высота не зависит от числа отметок. */
function Change({ compared, marked, total }: { compared: Compared; marked: number; total: number }) {
  const t = useT();
  const span = useSpan();
  const diff = useDiffText();
  const { forecast: f, need, tallies, carried, sec } = compared;
  const same = !tallies.gone.found && !tallies.added.found;
  return (
    <section className="ck-fc" aria-label={t("cmp.title")}>
      <span className="ck-fc-l">{t("check.k.daily")}</span>
      <b className={f ? "ck-fc-v pair" : "ck-fc-v pair off"} aria-live="polite">
        {f ? <Was was={f.no.was} now={f.no.now} /> : "—"}
      </b>
      <span className="sub">{f ? diff(f.no.diff) : t("check.k.wait", { n: need })}</span>
      <span className="ck-fc-l two">{t("check.k.right")}</span>
      <b className={f ? "ck-fc-v pair" : "ck-fc-v pair off"}>{f ? <Was was={f.yes.was} now={f.yes.now} /> : "—"}</b>
      <span className="sub">{f ? diff(f.yes.diff) : " "}</span>
      <dl>
        {GROUPS.map((g) => (
          <div key={g} className="ck-dl">
            <dt>{t(`cmp.n.${g}`)}</dt>
            <dd>{tallies[g].found}</dd>
          </div>
        ))}
        <div className="ck-dl">
          <dt>{t("check.k.marked")}</dt>
          <dd>{t("check.k.of", { n: marked, all: total })}</dd>
        </div>
      </dl>
      <progress aria-label={t("check.k.marked")} max={total} value={marked} />
      {same && <p className="sub">{t("cmp.sameHits")}</p>}
      {carried > 0 && <p className="sub">{t("cmp.carried", { n: carried })}</p>}
      <details>
        <summary>{t("check.how")}</summary>
        <p>{t("cmp.how", { time: span(sec) })}</p>
      </details>
      <p className="sub">{t("check.missed")}</p>
    </section>
  );
}
