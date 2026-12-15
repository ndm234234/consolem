import type { ArchivePass } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { Settings } from "../../../form/detectors/family";
import { detectorShapes } from "../../../form/detectors/shapes";
import { Button } from "../../../ui/Button";
import { useSpan } from "./CheckPanel";
import { ENOUGH, forecast } from "./forecast";
import { Hits } from "./Hits";
import { LIMIT, useReview, type Check, type Review } from "./useCheck";

const FEW_HOURS = 6 * 3600;
// Полные сутки — есть и день, и ночь: прогноз на сутки не смещён началом периода
const DAY = 24 * 3600;

interface Props {
  pass: ArchivePass;
  check: Check;
  settings: Settings;
  edits: number;
  onAgain: () => void;
}
/** Итог прогона: прогноз сверху, сработки под ним. */
export function ReviewPart({ pass, check, settings, edits, onAgain }: Props) {
  const t = useT();
  const span = useSpan();
  const review = useReview(pass);
  const found = pass.counts.hits ?? 0;
  const done = span(pass.coveredSec);
  const all = span((Date.parse(pass.to) - Date.parse(pass.from)) / 1000);
  // Зоны — те, с которыми шёл прогон, а не те, что сейчас в окне
  const { shapes } = detectorShapes({ ...settings, values: pass.detector?.settings ?? {} }, t);
  const capped = pass.stopReason === "max_events";
  const marked = review.hits.filter((h) => review.marks.has(h.id)).length;
  const complete = review.hits.length > 0 && marked === review.hits.length;
  return (
    <>
      {check.outdated && (
        <div className="nt ck-note">
          <span>{t("check.outdated")}</span>
          <Button small onClick={onAgain}>
            {t("check.again")}
          </Button>
        </div>
      )}
      {capped ? (
        <div className={pass.coveredSec < DAY ? "nt warn ck-note" : "nt ck-note"}>
          <span>{t(pass.coveredSec < DAY ? "check.capped" : "check.cappedDay", { limit: LIMIT, done, all })}</span>
          <Button small busy={check.busy} onClick={() => check.goOn(pass)}>
            {t("check.goOn")}
          </Button>
        </div>
      ) : pass.state === "cancelled" ? (
        <div className="nt warn ck-note">{t("check.cancelled", { done, all })}</div>
      ) : (
        found > 0 && pass.coveredSec < FEW_HOURS && <div className="nt warn ck-note">{t("check.short", { done })}</div>
      )}
      {found > 0 && <Summary pass={pass} review={review} marked={marked} />}
      {complete && !check.outdated && (
        <div className="nt ok ck-note" role="status">
          {t(edits ? "check.ready" : "check.readyApplied")}
        </div>
      )}
      {found === 0 && !review.rejected.length ? (
        <div className="ck-none">
          <b>{t("check.none")}</b>
          <p className="sub">{t("check.noneHint")}</p>
          <Button small onClick={onAgain}>
            {t("check.again")}
          </Button>
        </div>
      ) : review.failed ? (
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
      ) : (
        <Hits review={review} shapes={shapes} />
      )}
      {/* Пояснения — под сработками: вопрос и кнопки видны без прокрутки */}
      <p className="sub ck-sum">
        {t("check.sum", { n: found, done, all })}{" "}
        {found > review.hits.length && review.hits.length > 0 && t("check.sampled", { sample: review.hits.length })}
      </p>
      {found > 0 && <p className="sub ck-sum">{t("check.missed")}</p>}
    </>
  );
}

// Десятые нужны только там, где целое скрыло бы всё число
const round = (n: number) => (n >= 1 || n === 0 ? Math.round(n) : Math.round(n * 10) / 10);

/** Три числа. Высота плиток одна при любых подписях. */
function Summary({ pass, review, marked }: { pass: ArchivePass; review: Review; marked: number }) {
  const t = useT();
  const { yes, no, skip } = review.counts;
  const judged = yes + no;
  const total = review.hits.length;
  // Мало сработок — ждать десяти нельзя: хватит всех
  const need = Math.max(0, Math.min(ENOUGH, total) - judged);
  const enough = judged > 0 && (need === 0 || marked === total);
  const f = enough ? forecast({ yes, no }, pass.counts.hits ?? 0, pass.coveredSec) : null;
  const wait = t("check.k.wait", { n: need });
  return (
    <>
      <div className="dw-kpi ck-kpi">
        <div className="dw-k b0">
          <span className="dw-k-l">{t("check.k.marked", { all: total })}</span>
          <span className="dw-k-v">
            <b>{marked}</b>
          </span>
          <span className="dw-k-s">{t("check.k.markedSub", { yes, no, skip })}</span>
        </div>
        <div className={f ? "dw-k ck-good" : "dw-k ck-good off"}>
          <span className="dw-k-l">{t("check.k.right")}</span>
          <span className="dw-k-v">
            <b>{f ? `${Math.round(f.right * 100)} %` : "—"}</b>
          </span>
          <span className="dw-k-s">{f ? t("check.k.rightSub", { yes, all: judged }) : wait}</span>
        </div>
        <div className={f ? "dw-k b1" : "dw-k b1 off"} aria-live="polite">
          <span className="dw-k-l">{t("check.k.daily")}</span>
          <span className="dw-k-v">
            <b>
              {!f
                ? "—"
                : no
                  ? t("check.k.dailyAbout", { n: round(f.perDay) })
                  : t("check.k.dailyZero", { high: Math.max(1, Math.ceil(f.high)) })}
            </b>
          </span>
          <span className="dw-k-s">
            {!f
              ? wait
              : no
                ? t("check.k.dailySub", { low: round(f.low), high: round(f.high) })
                : t("check.k.dailyZeroSub")}
          </span>
        </div>
      </div>
    </>
  );
}
