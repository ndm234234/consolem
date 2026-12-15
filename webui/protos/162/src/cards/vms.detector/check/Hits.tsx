import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ArchivePassHit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useKept } from "../../../core/kept";
import type { Shape } from "../../../form/detectors/useFrame";
import { useTime } from "../../../form/frame/time";
import { Icon } from "../../../ui/Icon";
import { HitFrame } from "./HitFrame";
import type { Review, Verdict } from "./useCheck";

const FILTERS = ["all", "todo", "no", "rejected"] as const;
type Filter = (typeof FILTERS)[number];
const VERDICTS = [
  { id: "yes", icon: "check", key: "1" },
  { id: "no", icon: "x", key: "2" },
  { id: "skip", icon: "minus", key: "3" },
] as const;

interface Props {
  review: Review;
  shapes: readonly Shape[];
}
/** Сработки выборки: по одной крупно или плиткой. */
export function Hits({ review, shapes }: Props) {
  const t = useT();
  const [grid, setGrid] = useKept("det.check.grid", false);
  const [filter, setFilter] = useState<Filter>("all");
  const [at, setAt] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const { marks, hits, rejected } = review;
  const lists: Record<Filter, readonly ArchivePassHit[]> = {
    all: hits,
    todo: hits.filter((h) => !marks.has(h.id)),
    no: hits.filter((h) => marks.get(h.id)?.verdict === "no"),
    rejected,
  };
  const list = lists[filter];
  const free = (from: readonly ArchivePassHit[]) => from.find((h) => !marks.has(h.id));
  const current = list.find((h) => h.id === at) ?? free(list) ?? list[0];
  const index = current ? list.indexOf(current) : -1;
  const step = (by: number) => {
    const next = list[index + by];
    if (next) setAt(next.id);
  };
  const mark = async (hit: ArchivePassHit, verdict: Verdict) => {
    const i = list.indexOf(hit);
    const again = marks.get(hit.id)?.verdict === verdict;
    // Следующая без отметки: сначала дальше по времени, потом с начала
    const next = free([...list.slice(i + 1), ...list.slice(0, i)]);
    if ((await review.mark(hit.id, verdict)) && !again && next) setAt(next.id);
  };
  const onKey = (e: KeyboardEvent) => {
    if (grid || !current || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLSelectElement) return;
    const pressed = VERDICTS.find((v) => v.key === e.key);
    if (pressed && !review.saving) void mark(current, pressed.id);
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else if (!pressed) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const seg = (on: boolean, label: string, set: () => void, n?: number) => (
    <button key={label} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={set}>
      {label}
      {n !== undefined && <span className="ck-n">{n}</span>}
    </button>
  );
  return (
    <div className="ck-hits" ref={root} onKeyDown={onKey}>
      <div className="ck-bar">
        <span className="dw-seg" role="group" aria-label={t("check.show")}>
          {FILTERS.filter((f) => f !== "rejected" || rejected.length).map((f) =>
            seg(filter === f, t(`check.f.${f}`), () => setFilter(f), lists[f].length),
          )}
        </span>
        <span className="dw-seg" role="group" aria-label={t("check.view")}>
          {seg(!grid, t("check.view.one"), () => setGrid(false))}
          {seg(grid, t("check.view.grid"), () => setGrid(true))}
        </span>
      </div>
      {filter === "rejected" && <p className="sub ck-sum">{t("check.rejectedAbout")}</p>}
      {!current ? (
        <p className="sub">{t("check.f.empty")}</p>
      ) : grid ? (
        <ul className="ck-grid">
          {list.map((h) => (
            <Tile
              key={h.id}
              hit={h}
              review={review}
              shapes={shapes}
              onMark={(v) => void review.mark(h.id, v)}
              onOpen={() => {
                setAt(h.id);
                setGrid(false);
              }}
            />
          ))}
        </ul>
      ) : (
        <One
          hit={current}
          n={index + 1}
          list={list}
          review={review}
          shapes={shapes}
          onMark={(v) => void mark(current, v)}
          onStep={step}
          onPick={setAt}
        />
      )}
      <p className="sub">{t("check.stub")}</p>
    </div>
  );
}

function useHitWords() {
  const t = useT();
  return ({ objects, dwellSec, vlmVerdict, vlmReason }: ArchivePassHit) => {
    const score = objects?.[0]?.score;
    return [
      score !== undefined && t("check.score", { n: Math.round(score * 100) }),
      dwellSec !== undefined && t("check.dwell", { n: Math.round(dwellSec) }),
      vlmVerdict && `${t(`check.vlm.${vlmVerdict}`)}${vlmReason ? `: «${vlmReason}»` : ""}`,
    ].filter(Boolean);
  };
}

function Marks({
  hit,
  review,
  keys,
  onMark,
}: {
  hit: ArchivePassHit;
  review: Review;
  keys?: boolean;
  onMark: (v: Verdict) => void;
}) {
  const t = useT();
  const own = review.marks.get(hit.id)?.verdict;
  return (
    <span className={keys ? "ck-marks lg" : "ck-marks"} role="group" aria-label={t("check.q")}>
      {VERDICTS.map(({ id, icon, key }) => (
        <button
          key={id}
          type="button"
          className={`btn ${keys ? "" : "s"} ck-${id} ${own === id ? "on" : ""}`}
          aria-pressed={own === id}
          aria-busy={review.saving === hit.id}
          onClick={() => !review.saving && onMark(id)}
          {...(!keys && id === "skip" && { "aria-label": t("check.skip"), "data-tip": t("check.skip") })}
        >
          <Icon name={icon} />
          {(keys || id !== "skip") && t(`check.${id}`)}
          {keys && <kbd>{key}</kbd>}
        </button>
      ))}
    </span>
  );
}

interface TileProps {
  hit: ArchivePassHit;
  review: Review;
  shapes: readonly Shape[];
  onMark: (v: Verdict) => void;
  onOpen: () => void;
}
function Tile({ hit, review, shapes, onMark, onOpen }: TileProps) {
  const t = useT();
  const time = useTime();
  const own = review.marks.get(hit.id)?.verdict ?? "";
  const score = hit.objects?.[0]?.score;
  return (
    <li className={`ck-tile ${own}`}>
      <button
        type="button"
        className="ck-open"
        aria-label={`${t("check.openHit")}: ${time.full(Date.parse(hit.at))}`}
        data-tip={t("check.openHit")}
        onClick={onOpen}
      >
        <HitFrame hit={hit} link={review.frames?.get(hit.id)} shapes={shapes} />
      </button>
      <span className="ck-cap">
        <b>{time.short(Date.parse(hit.at))}</b>
        {score !== undefined && <span>{Math.round(score * 100)} %</span>}
      </span>
      <Marks hit={hit} review={review} onMark={onMark} />
    </li>
  );
}

interface OneProps {
  hit: ArchivePassHit;
  n: number;
  list: readonly ArchivePassHit[];
  review: Review;
  shapes: readonly Shape[];
  onMark: (v: Verdict) => void;
  onStep: (by: number) => void;
  onPick: (id: string) => void;
}
function One({ hit, n, list, review, shapes, onMark, onStep, onPick }: OneProps) {
  const t = useT();
  const time = useTime();
  const words = useHitWords();
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Лента держит открытую сработку на виду, страница не двигается
    const box = strip.current;
    const on = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2;
  }, [hit.id]);
  const title = t("check.hit", { n, all: list.length, time: time.full(Date.parse(hit.at)) });
  return (
    <div className="ck-one" tabIndex={0} role="group" aria-label={title}>
      <div className="ck-cap">
        <b aria-live="polite">{title}</b>
      </div>
      <div className="ck-stage">
        <HitFrame hit={hit} link={review.frames?.get(hit.id)} shapes={shapes} large />
        <button
          type="button"
          className="ck-nav prev"
          aria-label={t("check.prev")}
          data-tip={t("check.prev")}
          disabled={n <= 1}
          onClick={() => onStep(-1)}
        >
          <Icon name="chevron-left" size={20} />
        </button>
        <button
          type="button"
          className="ck-nav next"
          aria-label={t("check.next")}
          data-tip={t("check.next")}
          disabled={n >= list.length}
          onClick={() => onStep(1)}
        >
          <Icon name="chevron-right" size={20} />
        </button>
      </div>
      <div className="ck-ask">
        <b>{t("check.q")}</b>
        <Marks hit={hit} review={review} keys onMark={onMark} />
      </div>
      <p className="sub ck-words">{words(hit).join(" · ")}</p>
      <div className="ck-strip" ref={strip}>
        {list.map((h) => {
          const own = review.marks.get(h.id)?.verdict;
          const icon = VERDICTS.find((v) => v.id === own)?.icon;
          return (
            <button
              key={h.id}
              type="button"
              className={`ck-th ${own ?? ""}`}
              aria-current={h.id === hit.id ? "true" : undefined}
              aria-label={time.full(Date.parse(h.at))}
              onClick={() => onPick(h.id)}
            >
              <HitFrame hit={h} link={review.frames?.get(h.id)} shapes={[]} />
              {icon && (
                <i className={`ck-badge ${own}`}>
                  <Icon name={icon} size={12} />
                </i>
              )}
            </button>
          );
        })}
      </div>
      <p className="sub">{t("check.keys")}</p>
    </div>
  );
}
