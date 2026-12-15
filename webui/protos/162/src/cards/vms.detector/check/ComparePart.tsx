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

/** Куда сдвинулось: разброс задел ноль — разницы не видно. */
const way = ({ low, high }: Range) => (low > 0 ? "more" : high < 0 ? "less" : "same");

/** Итог сравнения словами: главный вывод и разница в числах. */
export function usePairText() {
  const t = useT();
  const diff = ({ low, high }: Range) => {
    const [from, to] = low > 0 ? [round(low), round(high)] : [round(-high), round(-low)];
    return from === to ? String(from) : `${from}–${to}`;
  };
  return ({ forecast: f, tallies, need }: Compared) => {
    if (!tallies.gone.found && !tallies.added.found) return { head: t("cmp.v.equal"), sub: t("cmp.sameHits") };
    if (!f) return { head: t("cmp.v.wait"), sub: t("cmp.need", { n: need }) };
    const [no, yes] = [way(f.no.diff), way(f.yes.diff)];
    return {
      head: t(`cmp.v.${no}.${yes}`),
      sub: [
        no !== "same" && t(`cmp.no.${no}`, { n: diff(f.no.diff) }),
        yes !== "same" && t(`cmp.yes.${yes}`, { n: diff(f.yes.diff) }),
      ]
        .filter(Boolean)
        .join(" "),
    };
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
            <>
              <Summary compared={compared} />
              <Hits review={review} shapesOf={(h) => (groupOf(h.id) === "gone" ? was : now)} groupOf={groupOf}>
                <Progress compared={compared} marked={marked} total={review.hits.length} />
                {marked === review.hits.length && !check.outdated && (
                  <div className="nt ok ck-note" role="status">
                    {t(edits ? "check.ready" : "check.readyApplied")}
                  </div>
                )}
              </Hits>
            </>
          )}
        </>
      )}
    </>
  );
}

/** Ответ на главный вопрос — над кадром: что изменится за сутки. Высота не зависит от числа отметок. */
function Summary({ compared }: { compared: Compared }) {
  const t = useT();
  const text = usePairText()(compared);
  const { forecast: f, perDay } = compared;
  const about = (x: number | undefined) => (x === undefined ? "—" : x ? t("check.k.dailyAbout", { n: round(x) }) : "0");
  const line = (label: string, was: string, now: string) => (
    <tr>
      <th scope="row">{label}</th>
      <td>{was}</td>
      <td>
        <b>{now}</b>
      </td>
    </tr>
  );
  return (
    <section className="ck-sum" aria-label={t("cmp.title")}>
      <div aria-live="polite">
        <b className="ck-sum-h">{text.head}</b>
        <p>{text.sub}</p>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">{t("cmp.perDay")}</th>
            <th scope="col">{t("cmp.was")}</th>
            <th scope="col">{t("cmp.now")}</th>
          </tr>
        </thead>
        <tbody>
          {line(t("cmp.all"), String(round(perDay.was)), String(round(perDay.now)))}
          {line(t("cmp.false"), about(f?.no.was), about(f?.no.now))}
          {line(t("cmp.true"), about(f?.yes.was), about(f?.yes.now))}
        </tbody>
      </table>
    </section>
  );
}

/** Под вопросом: сколько отмечено и как посчитан итог. */
function Progress({ compared, marked, total }: { compared: Compared; marked: number; total: number }) {
  const t = useT();
  const span = useSpan();
  return (
    <section className="ck-fc" aria-label={t("check.k.marked")}>
      <dl>
        <dt>{t("check.k.marked")}</dt>
        <dd>{t("check.k.of", { n: marked, all: total })}</dd>
      </dl>
      <progress aria-label={t("check.k.marked")} max={total} value={marked} />
      {compared.carried > 0 && <p className="sub">{t("cmp.carried", { n: compared.carried })}</p>}
      <details>
        <summary>{t("check.how")}</summary>
        <p>{t("cmp.how", { time: span(compared.sec) })}</p>
      </details>
      <p className="sub">{t("check.missed")}</p>
    </section>
  );
}
