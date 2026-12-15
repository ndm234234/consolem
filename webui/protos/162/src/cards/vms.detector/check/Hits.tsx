import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ArchivePassFrameLink, ArchivePassHit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { Shape } from "../../../form/detectors/useFrame";
import { useTime } from "../../../form/frame/time";
import { Icon } from "../../../ui/Icon";
import { Labelled } from "../../../ui/Labelled";
import { ENOUGH } from "./forecast";
import { HitFrame } from "./HitFrame";
import type { Group } from "./pair";
import type { Review, Verdict } from "./useCheck";

const FILTERS = ["all", "todo", "no", "gone", "added", "kept", "rejected"] as const;
type Filter = (typeof FILTERS)[number];
const VERDICTS = [
  { id: "yes", icon: "check", key: "1" },
  { id: "no", icon: "x", key: "2" },
  { id: "skip", icon: "minus", key: "3" },
] as const;

interface Props {
  review: Review;
  /** Зоны проверки, которая нашла сработку */
  shapesOf: (hit: ArchivePassHit) => readonly Shape[];
  /** Сравнение двух проверок: что станет со сработкой */
  groupOf?: (id: string) => Group | undefined;
  /** Прогноз: в столбце справа, под вопросом */
  children: ReactNode;
}
/** Сработки выборки: по одной крупно или плиткой. */
export function Hits({ review, shapesOf, groupOf, children }: Props) {
  const t = useT();
  const [grid, setGrid] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [at, setAt] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Клавиши работают сразу: фокус встаёт в блок, если он ничей
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, []);
  const { marks, hits, rejected } = review;
  const inGroup = (g: Group) => hits.filter((h) => groupOf?.(h.id) === g);
  const ofGroup = { gone: inGroup("gone"), added: inGroup("added"), kept: inGroup("kept") };
  const lists: Record<Filter, readonly ArchivePassHit[]> = {
    all: hits,
    todo: hits.filter((h) => !marks.has(h.id)),
    no: hits.filter((h) => marks.get(h.id)?.verdict === "no"),
    ...ofGroup,
    rejected,
  };
  const shown = FILTERS.filter((f) => f === "all" || f === "todo" || f === "no" || lists[f].length > 0);
  const list = lists[filter];
  // Сравнению нужны отметки в каждой группе: сначала те, без которых прогноза нет
  const free = (from: readonly ArchivePassHit[], now: Review["marks"] = marks) => {
    const judged = (g: Group | undefined) =>
      hits.filter((h) => groupOf?.(h.id) === g && ["yes", "no"].includes(now.get(h.id)?.verdict ?? "")).length;
    const left = from.filter((h) => !now.has(h.id));
    return (groupOf && left.find((h) => judged(groupOf(h.id)) < ENOUGH)) ?? left[0];
  };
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
    const next = free([...list.slice(i + 1), ...list.slice(0, i)], new Map(marks).set(hit.id, { verdict }));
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
  const seg = (on: boolean, label: string, set: () => void) => (
    <button key={label} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={set}>
      {label}
    </button>
  );
  return (
    <div className={grid ? "ck-hits tiles" : "ck-hits"} ref={root} tabIndex={-1} onKeyDown={onKey}>
      <div className="ck-main">
        <div className="ck-bar">
          <Labelled label={t("check.show")} className="ck-show">
            {(id) => (
              <select id={id} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                {shown.map((f) => (
                  <option key={f} value={f}>
                    {t(`check.f.${f}`)} · {lists[f].length}
                  </option>
                ))}
              </select>
            )}
          </Labelled>
          <span className="dw-seg" role="group" aria-label={t("check.view")}>
            {seg(!grid, t("check.view.one"), () => setGrid(false))}
            {seg(grid, t("check.view.grid"), () => setGrid(true))}
          </span>
        </div>
        {filter === "rejected" && <p className="sub">{t("check.rejectedAbout")}</p>}
        {!current ? (
          <p className="sub ck-empty">{t("check.f.empty")}</p>
        ) : grid ? (
          <ul className="ck-grid">
            {list.map((h) => (
              <Tile
                key={h.id}
                hit={h}
                review={review}
                shapes={shapesOf(h)}
                group={groupOf?.(h.id)}
                onMark={(v) => void review.mark(h.id, v)}
                onOpen={() => {
                  setAt(h.id);
                  setGrid(false);
                }}
              />
            ))}
          </ul>
        ) : (
          <Stage
            hit={current}
            n={index + 1}
            all={list.length}
            link={review.frames?.get(current.id)}
            shapes={shapesOf(current)}
            onStep={step}
          />
        )}
      </div>
      <div className="ck-rail">
        {!grid && current && (
          <Ask hit={current} review={review} group={groupOf?.(current.id)} onMark={(v) => void mark(current, v)} />
        )}
        {children}
      </div>
      {!grid && current && <Strip hit={current} list={list} review={review} onPick={setAt} />}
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
  group: Group | undefined;
  onMark: (v: Verdict) => void;
  onOpen: () => void;
}
function Tile({ hit, review, shapes, group, onMark, onOpen }: TileProps) {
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
      {group && <span className={`ck-group ${group}`}>{t(`cmp.g.${group}`)}</span>}
      <Marks hit={hit} review={review} onMark={onMark} />
    </li>
  );
}

interface StageProps {
  hit: ArchivePassHit;
  n: number;
  all: number;
  link: ArchivePassFrameLink | undefined;
  shapes: readonly Shape[];
  onStep: (by: number) => void;
}
/** Открытая сработка крупно. */
function Stage({ hit, n, all, link, shapes, onStep }: StageProps) {
  const t = useT();
  const time = useTime();
  const nav = (side: "prev" | "next", off: boolean, by: number) => (
    <button
      type="button"
      className={`ck-nav ${side}`}
      aria-label={t(`check.${side}`)}
      data-tip={t(`check.${side}`)}
      disabled={off}
      onClick={() => onStep(by)}
    >
      <Icon name={side === "prev" ? "chevron-left" : "chevron-right"} size={20} />
    </button>
  );
  return (
    <div className="ck-stage">
      <HitFrame hit={hit} link={link} shapes={shapes} large />
      {nav("prev", n <= 1, -1)}
      {nav("next", n >= all, 1)}
      <div className="ck-cap">
        <b aria-live="polite">{t("check.hit", { n, all, time: time.full(Date.parse(hit.at)) })}</b>
        <span className="sub">{t("check.stub")}</span>
      </div>
    </div>
  );
}

/** Вопрос, ответы и то, что сервер знает о сработке. */
interface AskProps {
  hit: ArchivePassHit;
  review: Review;
  group: Group | undefined;
  onMark: (v: Verdict) => void;
}
function Ask({ hit, review, group, onMark }: AskProps) {
  const t = useT();
  const words = useHitWords();
  return (
    <section className="ck-ask" aria-label={t("check.q")}>
      {group && (
        <p className={`ck-group ${group}`}>
          <b>{t(`cmp.g.${group}`)}.</b> {t(`cmp.why.${group}`)}
        </p>
      )}
      <b>{t("check.q")}</b>
      <Marks hit={hit} review={review} keys onMark={onMark} />
      <p className="sub">{words(hit).join(" · ")}</p>
    </section>
  );
}

interface StripProps {
  hit: ArchivePassHit;
  list: readonly ArchivePassHit[];
  review: Review;
  onPick: (id: string) => void;
}
/** Лента выборки: где открытая сработка и что уже отмечено. */
function Strip({ hit, list, review, onPick }: StripProps) {
  const time = useTime();
  const strip = useRef<HTMLDivElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Лента держит открытую сработку на виду, страница не двигается
    const box = strip.current;
    const on = open.current;
    if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2;
  }, [hit.id]);
  return (
    <div className="ck-strip" ref={strip}>
      {list.map((h) => {
        const own = review.marks.get(h.id)?.verdict;
        const icon = VERDICTS.find((v) => v.id === own)?.icon;
        return (
          <button
            key={h.id}
            type="button"
            className={`ck-th ${own ?? ""}`}
            ref={h.id === hit.id ? open : null}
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
  );
}
