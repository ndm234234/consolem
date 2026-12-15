import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Settings } from "../../../form/detectors/family";
import { useTime } from "../../../form/frame/time";
import { Labelled } from "../../../ui/Labelled";
import { asFields, solve } from "../../../form/schema";
import type { ArchivePass, Unit } from "../../../core/api/gen/contract.schemas";
import { Button } from "../../../ui/Button";
import { RowsTable } from "../actions/RowsTable";
import { useRows } from "../actions/useRows";
import { useSpan } from "./CheckPanel";
import { isRough } from "./forecast";
import { Tracks } from "./Tracks";
import { LIMIT, type Check, type Pair } from "./useCheck";
import { usePairReview, type Compared } from "./usePair";

/** Имя проверки: чьи настройки и когда. */
export function usePassName(check: Check) {
  const t = useT();
  const time = useTime();
  return (p: ArchivePass) =>
    !check.canCompare
      ? time.short(Date.parse(p.createdAt))
      : t("check.name", { who: t(`check.role.${check.roleOf(p)}`), time: time.short(Date.parse(p.createdAt)) });
}

/** Вывод словами: что принесут новые настройки. */
export function usePairText() {
  const t = useT();
  return ({ items, tallies: { gone, added }, need }: Compared): string => {
    if (!items.length) return t("cmp.nothing");
    if (!gone.found && !added.found) return t("cmp.v.equal");
    if (need) return t("cmp.need", { n: need });
    const good = gone.no > 0 || added.yes > 0;
    const bad = gone.yes > 0 || added.no > 0;
    if (!good && !bad) return t("cmp.need", { n: 1 });
    const what = good && bad ? "mixed" : good ? "good" : "bad";
    return t(`cmp.v.${!added.found ? "gone" : !gone.found ? "added" : "both"}.${what}`);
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
/** Стало ли лучше: сработки двух проверок на одной шкале и вопрос о тех, что изменятся. */
export function ComparePart({ pair, check, settings, edits, onAgain }: Props) {
  const t = useT();
  const span = useSpan();
  const review = usePairReview(pair);
  const { compared } = review;
  const { sec } = compared;
  const capped = [pair.before, pair.after].filter((p) => p.stopReason === "max_events");
  const halted = [pair.before, pair.after].some((p) => p.state === "cancelled");
  const rough = isRough({
    coveredSec: sec,
    state: halted ? "cancelled" : "done",
    ...(capped.length && { stopReason: "max_events" }),
  });
  if (compared.failed)
    return (
      <p className="sub" role="alert">
        {t("check.err")}{" "}
        <Button small onClick={compared.retry}>
          {t("check.retry")}
        </Button>
      </p>
    );
  if (compared.loading)
    return (
      <p className="sub" role="status">
        {t("check.loading")}
      </p>
    );
  if (sec === 0)
    return (
      <div className="nt warn ck-note">
        <span>{t(halted ? "cmp.stopped" : "cmp.noCommon")}</span>
        <Button small disabled={check.blocked} onClick={onAgain}>
          {t("check.again")}
        </Button>
      </div>
    );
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
      {rough && (
        <div className="nt warn ck-note">
          <span>
            {halted && `${t("cmp.halted")} `}
            {capped.length > 0 && `${t("cmp.capped", { limit: LIMIT })} `}
            {t("cmp.rough", { done: span(sec) })}
          </span>
          {capped.length > 0 && capped.every((p) => p.scanId) && check.canGoOn && (
            <Button small busy={check.busy} title={t("check.goOnHint")} onClick={() => capped.forEach(check.goOn)}>
              {t("check.goOn")}
            </Button>
          )}
        </div>
      )}
      {review.current ? (
        <Tracks pair={pair} check={check} review={review} settings={settings} edits={edits} />
      ) : (
        <div className="ck-none">
          <b>{t("cmp.nothing")}</b>
          <p className="sub">{t("check.noneHint")}</p>
        </div>
      )}
    </>
  );
}
