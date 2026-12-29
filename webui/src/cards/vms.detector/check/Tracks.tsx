import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";
import { useT } from "../../../core/i18n/I18n";
import { wallDate } from "../../../core/zone";
import type { Settings } from "../../../form/detectors/family";
import { detectorShapes } from "../../../form/detectors/shapes";
import { useTime } from "../../../form/frame/time";
import { Icon } from "../../../ui/Icon";
import { Stage, useHitWords, VERDICTS } from "./Hits";
import { CHANGES, type Share } from "./pair";
import type { Check, Pair } from "./useCheck";
import type { Compared, Item, PairReview } from "./usePair";
import { usePairText } from "./usePairText";
import { useSpan } from "./useSpan";

interface Props {
  pair: Pair;
  check: Check;
  review: PairReview;
  settings: Settings;
  edits: number;
}
const ENDS = { prev: "cmp.noPrev", next: "cmp.noNext" } as const;
/** Две дорожки на одной шкале, под ними — кадр выбранной сработки и вопрос о ней. */
export function Tracks({ pair, check, review, settings, edits }: Props) {
  const t = useT();
  const time = useTime();
  const words = useHitWords();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Клавиши работают сразу: фокус встаёт в блок, если он ничей
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, []);
  const { compared, current, choose } = review;
  if (!current) return null;
  const { items, marks } = compared;
  const nameOf = (side: "before" | "after") => {
    const role = check.roleOf(pair[side]);
    return t(role === "current" ? "cmp.t.current" : role === "draft" ? "cmp.t.draft" : `cmp.t.${side}`);
  };
  const names = { before: nameOf("before"), after: nameOf("after") };
  // Стрелки ходят по тому, что изменится; общие открывает только щелчок
  const changes = items.filter((x) => x.group !== "kept");
  const list = changes.length ? changes : items;
  // В один момент сработок бывает две: по списку, а не по времени. Общей в списке нет — от её времени
  const at = list.indexOf(current);
  const earlier = at < 0 ? list.findLast((x) => x.at < current.at) : list[at - 1];
  const later = at < 0 ? list.find((x) => x.at > current.at) : list[at + 1];
  const step = (by: number) => {
    const next = by < 0 ? earlier : later;
    if (next) choose(next.id);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const pressed = VERDICTS.find((v) => v.key === e.key);
    if (pressed) void review.mark(pressed.id);
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const own = marks.get(current.id)?.verdict;
  const shapes = detectorShapes({ ...settings, values: pair[current.side].detector?.settings ?? {} }, t).shapes;
  const has = (side: "before" | "after") => current.group === "kept" || current.side === side;
  return (
    <div className="ck-tr" ref={root} tabIndex={-1} onKeyDown={onKey}>
      <Scale compared={compared} current={current} names={names} onPick={choose} />
      <div className="ck-hits">
        <div className="ck-main">
          <Stage
            title={time.full(current.at)}
            hit={current.hit}
            n={earlier ? 2 : 1}
            all={later ? Infinity : 1}
            link={review.link}
            shapes={shapes}
            {...(changes.length > 0 && { ends: ENDS })}
            onStep={step}
          />
          <p className="sub">{words(current.hit).join(" · ")}</p>
        </div>
        <div className="ck-rail">
          <section className="ck-ask" aria-label={t("cmp.q")}>
            <dl className="ck-who">
              {(["before", "after"] as const).map((side) => (
                <div key={side} className={has(side) ? "" : "off"}>
                  <dt>{names[side]}</dt>
                  <dd>
                    <Icon name={has(side) ? "check" : "x"} size={14} />
                    {t(has(side) ? "cmp.has" : "cmp.hasNo")}
                  </dd>
                </div>
              ))}
            </dl>
            {current.group === "kept" ? (
              <p className="ck-kept">{t("cmp.kept")}</p>
            ) : (
              <>
                <b>{t("cmp.q")}</b>
                <span className="ck-marks lg" role="group" aria-label={t("cmp.q")}>
                  {VERDICTS.map(({ id, icon, key }) => (
                    <button
                      key={id}
                      type="button"
                      className={`btn ck-${id} ${own === id ? "on" : ""}`}
                      aria-pressed={own === id}
                      aria-busy={review.saving}
                      onClick={() => void review.mark(id)}
                    >
                      <Icon name={icon} />
                      {t(`cmp.a.${id}`)}
                      <kbd>{key}</kbd>
                    </button>
                  ))}
                </span>
              </>
            )}
          </section>
          <Result compared={compared} />
          {changes.length > 0 && compared.need === 0 && !check.outdated && (
            <div className="nt ok ck-note" role="status">
              {t(edits ? "cmp.next" : "cmp.nextApplied")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const HOUR = 3_600_000;
/** Подписи шкалы: не больше семи, на ровных часах. */
function hoursOf(from: number, to: number): { at: number; day: boolean }[] {
  const step = [1, 2, 3, 4, 6, 12, 24].find((h) => (to - from) / (h * HOUR) <= 7) ?? 24;
  // Больше недели: не каждый день
  const days = step === 24 ? Math.ceil((to - from) / (7 * 24 * HOUR)) : 1;
  const first = Math.ceil(from / HOUR) * HOUR;
  return Array.from({ length: Math.ceil((to - first) / HOUR) }, (_, i) => first + i * HOUR)
    .filter((at) => wallDate(at).getHours() % step === 0)
    .filter((_, i) => i % days === 0)
    .map((at) => ({ at, day: wallDate(at).getHours() === 0 }));
}

interface ScaleProps {
  compared: Compared;
  current: Item;
  names: Record<"before" | "after", string>;
  onPick: (id: string) => void;
}
/** Шкала времени: сверху сработки нынешних настроек, снизу — новых. */
function Scale({ compared, current, names, onPick }: ScaleProps) {
  const t = useT();
  const time = useTime();
  const { items, marks, common, total, tallies } = compared;
  const from = Date.parse(common[0]?.[0] ?? "");
  const to = Date.parse(common.at(-1)?.[1] ?? "");
  const changed = tallies.gone.found + tallies.added.found > 0;
  const x = (at: number) => ((at - from) / (to - from)) * 100;
  const pick = (side: "before" | "after", e: MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    // Шкала идёт от начала строки: в письме справа налево — от правого края
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const at = from + ((rtl ? box.right - e.clientX : e.clientX - box.left) / box.width) * (to - from);
    // Из двух в один момент — та, что стоит на этой дорожке
    const far = (i: Item) => Math.abs(i.at - at) + (i.group === "kept" || i.side === side ? 0 : 1);
    const near = items.reduce((a, b) => (far(b) < far(a) ? b : a));
    onPick(near.id);
  };
  const track = (side: "before" | "after") => (
    <div className="ck-line" onClick={(e) => pick(side, e)}>
      {items.map((i) => {
        const here = i.group === "kept" || i.side === side;
        // Пустое место: другая проверка здесь сработку нашла
        const look = here ? (i.group === "kept" ? "kept" : (marks.get(i.id)?.verdict ?? "new")) : "gap";
        return <i key={i.id} className={look} style={{ insetInlineStart: `${String(x(i.at))}%` }} />;
      })}
      <span className="ck-now" style={{ insetInlineStart: `${String(x(current.at))}%` }} />
    </div>
  );
  const swatch = (look: string, label: string) => (
    <span>
      <i className={look} />
      {label}
    </span>
  );
  return (
    <section className="ck-scale" aria-label={t("cmp.scale")}>
      {(["before", "after"] as const).map((side) => (
        <div key={side} className="ck-track">
          <span>
            {names[side]}
            <b>{t("cmp.hits", { n: total[side] })}</b>
          </span>
          {track(side)}
        </div>
      ))}
      <div className="ck-track ck-hours" aria-hidden="true">
        <span />
        <div>
          {hoursOf(from, to).map(({ at, day }) => (
            <span key={at} style={{ insetInlineStart: `${String(x(at))}%` }}>
              {day ? time.day(at) : time.time(at)}
            </span>
          ))}
        </div>
      </div>
      <p className="ck-legend">
        {swatch("kept", t("cmp.l.kept"))}
        {changed && (
          <>
            {swatch("new", t("cmp.l.new"))}
            {swatch("gap", t("cmp.l.gap"))}
            {swatch("yes", t("cmp.l.yes"))}
            {swatch("no", t("cmp.l.no"))}
            {swatch("skip", t("cmp.a.skip"))}
          </>
        )}
      </p>
    </section>
  );
}

/** Итог: сколько нужных и лишних среди того, что изменится. */
function Result({ compared }: { compared: Compared }) {
  const t = useT();
  const span = useSpan();
  const text = usePairText()(compared);
  const { tallies, result, earlier, need, sec } = compared;
  const groups = CHANGES.filter((g) => tallies[g].found > 0);
  const marked = groups.reduce((n, g) => n + tallies[g].yes + tallies[g].no + tallies[g].skip + tallies[g].aside, 0);
  const all = groups.reduce((n, g) => n + tallies[g].found, 0);
  const aside = groups.reduce((n, g) => n + tallies[g].aside, 0);
  const line = (label: string, share: Share | undefined) => (
    <>
      <dt>{label}</dt>
      <dd>
        {!share ? "—" : share.low === share.high ? share.value : t("cmp.about", { n: share.value })}
        {share && share.low !== share.high && (
          <span className="sub">{t("cmp.range", { low: share.low, high: share.high })}</span>
        )}
      </dd>
    </>
  );
  return (
    <section className="ck-fc" aria-label={t("cmp.title")}>
      <b className="ck-res" aria-live="polite">
        {text}
      </b>
      {groups.map((g) => (
        <dl key={g}>
          <dt className="ck-res-h">{t(`cmp.r.${g}`, { n: tallies[g].found })}</dt>
          {line(t("cmp.r.no"), result[g].split?.no)}
          {line(t("cmp.r.yes"), result[g].split?.yes)}
        </dl>
      ))}
      {all > 0 && (
        <p className="sub">
          {t("cmp.marked", { n: marked, all })} {!need && marked < all && t("cmp.better")}
        </p>
      )}
      {aside > 0 && <p className="sub">{t("cmp.aside", { n: aside })}</p>}
      {earlier > 0 && <p className="sub">{t("cmp.carried", { n: earlier })}</p>}
      <details>
        <summary>{t("cmp.howTitle")}</summary>
        <p>{t("cmp.how", { time: span(sec) })}</p>
      </details>
    </section>
  );
}
