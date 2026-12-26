import {
  createContext,
  use,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "../agt/agt.css";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { WarnText } from "../../../ui/WarnText";
import { Menu } from "../../../ui/Menu";
import { slotOf } from "../stepTree";
import { goRow, usePage } from "../view";
import { isStepPath, SchemeEditContext } from "./edit";
import { SlotView } from "./Slot";
import {
  STATE_ICON,
  type Box,
  type Exit,
  type Item,
  type Jump,
  type Line,
  type Node,
  type SchemeLinkKind,
} from "./types";

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

const Num = ({ n }: { n: string | undefined }) =>
  n ? (
    <>
      <span className="rch-n">{n}</span>{" "}
    </>
  ) : null;
const Tag = ({ text }: { text: string | undefined }) =>
  text ? (
    <>
      {" "}
      <span className="draft-chip rch-tag">{text}</span>
    </>
  ) : null;
const Lines = ({ lines }: { lines: readonly Line[] | undefined }) =>
  lines?.map((l, i) => (
    <small key={i} className={l.bad ? "rl-bad" : undefined}>
      {l.text}
    </small>
  ));

const pathOfItem = (x: Item | undefined) => (x && "path" in x ? x.path : undefined);
const intoOf = (x: Item | undefined) => (x && "text" in x ? x.into : undefined);
/** Место после узла: перед следующим шагом или в конце списка. Между условием и событием места нет, после перехода тоже: туда ход не дойдёт. */
function slotAfter(x: Item, next: Item | undefined) {
  if ("jump" in x && !next) return null;
  if (intoOf(next) !== undefined) return null;
  const into = intoOf(x);
  if (into !== undefined) return { list: into, index: 0 };
  const path = pathOfItem(next ?? x);
  if (path === undefined) return null;
  const at = slotOf(path);
  return next ? at : { ...at, index: at.index + 1 };
}

export interface ResumeArrow {
  id: string;
  d: string;
  title: string;
  kind: SchemeLinkKind;
}

export interface ResumeSourceEntry {
  el: HTMLElement;
  to: string;
  title: string;
  kind: SchemeLinkKind;
}

interface ResumeRegistry {
  setTarget: (stepId: string, el: HTMLElement | null) => void;
  setSource: (key: string, entry: ResumeSourceEntry | null) => void;
}

const ResumeRegistryContext = createContext<ResumeRegistry | null>(null);

function countResumeItems(items: readonly Item[]): number {
  let total = 0;
  for (const it of items) {
    if ("plus" in it || "jump" in it) continue;
    if (it.resumeTo) total += 1;
    if ("head" in it) {
      if (it.list) total += countResumeItems(it.list);
      if (it.foot) {
        for (const f of it.foot) {
          if (f.list) total += countResumeItems(f.list);
        }
      }
    }
    if (it.exits) {
      for (const e of it.exits) {
        if (e.list) total += countResumeItems(e.list);
      }
    }
  }
  return total;
}

export function measureResumeArrows(
  wrap: HTMLElement,
  targets: ReadonlyMap<string, HTMLElement>,
  sources: ReadonlyMap<string, ResumeSourceEntry>,
): { width: number; height: number; arrows: ResumeArrow[] } {
  const wrapRect = wrap.getBoundingClientRect();
  if (wrapRect.width <= 0 || wrapRect.height <= 0) {
    return { width: 0, height: 0, arrows: [] };
  }
  const rtl = getComputedStyle(wrap).direction === "rtl";
  const arrows: ResumeArrow[] = [];
  let idx = 0;
  for (const [key, src] of sources) {
    const dst = targets.get(src.to);
    if (!dst || dst === src.el) continue;
    const sRect = src.el.getBoundingClientRect();
    const dRect = dst.getBoundingClientRect();
    const y1 = sRect.top - wrapRect.top + sRect.height / 2;
    const y2 = dRect.top - wrapRect.top + dRect.height / 2;
    const r = Math.min(10, Math.abs(y1 - y2) / 2);
    const laneOffset = 14 + idx * 12;
    let d: string;
    if (!rtl) {
      const x1 = sRect.left - wrapRect.left;
      const x2 = dRect.left - wrapRect.left - 3;
      const gx = Math.max(6, Math.min(x1, x2) - laneOffset);
      const dirY = y2 < y1 ? -1 : 1;
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${(gx + r).toFixed(1)} ${y1.toFixed(1)} Q ${gx.toFixed(1)} ${y1.toFixed(1)} ${gx.toFixed(1)} ${(y1 + dirY * r).toFixed(1)} L ${gx.toFixed(1)} ${(y2 - dirY * r).toFixed(1)} Q ${gx.toFixed(1)} ${y2.toFixed(1)} ${(gx + r).toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    } else {
      const x1 = sRect.right - wrapRect.left;
      const x2 = dRect.right - wrapRect.left + 3;
      const gx = Math.min(wrapRect.width - 6, Math.max(x1, x2) + laneOffset);
      const dirY = y2 < y1 ? -1 : 1;
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${(gx - r).toFixed(1)} ${y1.toFixed(1)} Q ${gx.toFixed(1)} ${y1.toFixed(1)} ${gx.toFixed(1)} ${(y1 + dirY * r).toFixed(1)} L ${gx.toFixed(1)} ${(y2 - dirY * r).toFixed(1)} Q ${gx.toFixed(1)} ${y2.toFixed(1)} ${(gx - r).toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    arrows.push({ id: `${key}-${idx}`, d, title: src.title, kind: src.kind });
    idx += 1;
  }
  return { width: wrapRect.width, height: wrapRect.height, arrows };
}

/** Ход правила или запуска: узлы сверху вниз, ветки вбок. Описание готовят fromRule.ts и fromFire.ts. */
export function Scheme({ items, nested = false }: { items: readonly Item[]; nested?: boolean }) {
  const t = useT();
  const { open } = usePage();
  const edit = use(SchemeEditContext);
  const markerId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const targetsRef = useRef<Map<string, HTMLElement>>(new Map());
  const sourcesRef = useRef<Map<string, ResumeSourceEntry>>(new Map());
  const resumeCount = nested ? 0 : countResumeItems(items);
  const [overlay, setOverlay] = useState<{ width: number; height: number; arrows: ResumeArrow[] }>({
    width: 0,
    height: 0,
    arrows: [],
  });

  const recompute = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const next = measureResumeArrows(el, targetsRef.current, sourcesRef.current);
    setOverlay((prev) =>
      prev.width === next.width &&
      prev.height === next.height &&
      prev.arrows.length === next.arrows.length &&
      prev.arrows.every((a, i) => {
        const b = next.arrows[i];
        return b !== undefined && a.d === b.d && a.kind === b.kind;
      })
        ? prev
        : next,
    );
  }, []);

  const registry = useMemo<ResumeRegistry>(
    () => ({
      setTarget: (stepId, el) => {
        if (el) targetsRef.current.set(stepId, el);
        else targetsRef.current.delete(stepId);
      },
      setSource: (key, entry) => {
        if (entry) sourcesRef.current.set(key, entry);
        else sourcesRef.current.delete(key);
      },
    }),
    [],
  );

  useLayoutEffect(() => {
    if (nested || resumeCount === 0) return;
    const el = wrapRef.current;
    if (!el) return;
    recompute();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(recompute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [nested, resumeCount, items, recompute]);

  const list = (
    <ol className="rch-sch">
      {items.map((x, i) => {
        const slot = edit && slotAfter(x, items[i + 1]);
        const place = slot && <SlotView slot={slot} look={!items[i + 1] && !slot.list ? "end" : "line"} />;
        const className = slot ? "ed" : undefined;
        if ("jump" in x)
          return (
            <li key={i} className={className}>
              <JumpView jump={x} />
              {place}
            </li>
          );
        if ("plus" in x)
          return (
            <li key={i} className={className}>
              {edit?.adders[x.plus]}
              {place}
            </li>
          );
        const { runs } = x;
        return (
          <li key={i} className={className}>
            <div className="rch-row">
              {"head" in x ? <BoxView box={x} /> : <NodeView node={x} />}
              {runs !== undefined && (
                <button type="button" className="lk rch-link" onClick={() => open({ type: "rule", id: runs })}>
                  {t("rules.flow.openRule")}
                </button>
              )}
              {!!x.exits?.length && (
                <ul className="rch-exits">
                  {x.exits.map((e, k) => (
                    <ExitView key={k} exit={e} />
                  ))}
                </ul>
              )}
            </div>
            {place}
          </li>
        );
      })}
    </ol>
  );

  if (nested || resumeCount === 0) return list;

  const gutterPx = 28 + Math.max(0, resumeCount - 1) * 12;
  return (
    <div
      ref={wrapRef}
      className="rch-sch-wrap has-resume"
      data-resume-links={resumeCount}
      style={{ paddingInlineStart: gutterPx }}
    >
      {overlay.arrows.length > 0 && (
        <ResumeArrowsOverlay
          width={overlay.width}
          height={overlay.height}
          arrows={overlay.arrows}
          markerId={markerId}
        />
      )}
      <ResumeRegistryContext value={registry}>{list}</ResumeRegistryContext>
    </div>
  );
}

export function ResumeArrowsOverlay({
  width,
  height,
  arrows,
  markerId,
}: {
  width: number;
  height: number;
  arrows: readonly ResumeArrow[];
  markerId: string;
}) {
  const returnMarkerId = `${markerId}-return`;
  return (
    <svg className="rch-resume-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto"
        >
          <path d="M 1 1.5 L 9 5 L 1 8.5 z" className="rch-resume-arrow-head" />
        </marker>
        <marker
          id={returnMarkerId}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <path d="M 1 1.5 L 9 5 L 1 8.5 z" className="rch-resume-arrow-head solid" />
        </marker>
      </defs>
      {arrows.map((a) => (
        <path
          key={a.id}
          d={a.d}
          className={a.kind === "return" ? "rch-resume-path solid" : "rch-resume-path"}
          markerEnd={`url(#${a.kind === "return" ? returnMarkerId : markerId})`}
        >
          <title>{a.title}</title>
        </path>
      ))}
    </svg>
  );
}

function JumpView({ jump: x }: { jump: Jump }) {
  const edit = use(SchemeEditContext);
  const body = (
    <>
      <Icon name={x.icon} />{" "}
      <span>
        <Num n={x.num} />
        {x.jump}
        <Tag text={x.tag} />
      </span>
    </>
  );
  return edit && x.path !== undefined ? (
    <EditNode at={x.path} className="rch-jump">
      {body}
    </EditNode>
  ) : (
    <span className="rch-jump">{body}</span>
  );
}

/** Узел, который правят на схеме: щелчок открывает его окно, остальное — в меню «⋮». Шаг ещё и переносят мышью. */
function EditNode({
  at,
  className,
  dataAttrs,
  nodeRef,
  children,
}: {
  at: string;
  className: string;
  dataAttrs?: Record<string, string | undefined>;
  nodeRef?: (el: HTMLElement | null) => void;
  children: ReactNode;
}) {
  const t = useT();
  const edit = use(SchemeEditContext);
  const [menu, setMenu] = useState(false);
  if (!edit) return null;
  const { moving, fresh } = edit;
  const { edit: title, more } = edit.words(at);
  const isFresh = fresh?.at === at;
  return (
    <span
      className={classes("rch-cell", moving?.path === at && "carried", more === undefined && "plain")}
      {...(more !== undefined && {
        onContextMenu: (e) => {
          e.preventDefault();
          setMenu(true);
        },
      })}
    >
      <button
        type="button"
        className={classes(className, isFresh && "acc-flash")}
        {...dataAttrs}
        title={title}
        ref={(el) => {
          if (isFresh) fresh.take(el);
          nodeRef?.(el);
        }}
        {...(isStepPath(at) && { onPointerDown: (e) => edit.grab(at, e) })}
        onKeyDown={(e) => {
          if (e.key === "Delete" && more !== undefined) edit.remove(at);
        }}
        onClick={() => edit.open(at)}
      >
        {children}
      </button>
      {more !== undefined && (
        <Menu
          open={menu}
          onOpenChange={setMenu}
          align="end"
          items={() => edit.menu(at)}
          button={
            <button type="button" className="rch-more" aria-label={more} title={t("common.more")}>
              <Icon name="ellipsis-vertical" />
            </button>
          }
        />
      )}
    </span>
  );
}

function NodeView({ node: x }: { node: Node }) {
  const t = useT();
  const edit = use(SchemeEditContext);
  const registry = use(ResumeRegistryContext);
  const sourceKey = useId();
  const { row, path } = x;
  const body = (
    <>
      {x.state ? (
        <span className={`rl-sym ${x.state.look}`} role="img" aria-label={x.state.label}>
          <Icon name={STATE_ICON[x.state.look]} />
        </span>
      ) : (
        <Icon name={x.icon} />
      )}
      <span className="rch-t">
        <Num n={x.num} />
        <WarnText text={x.text} />
        <Tag text={x.tag} />
        <Lines lines={x.lines} />
      </span>
    </>
  );
  const className = classes("rch-node", x.look);
  const linkKind: SchemeLinkKind = x.linkKind ?? "resume";
  const resumeTitle = x.resumeTo
    ? x.resumeTo === "start" && linkKind === "return"
      ? t("agt.work.schemeReturnStartArrow")
      : t(linkKind === "return" ? "agt.work.schemeReturnArrow" : "agt.work.schemeResumeArrow", {
          target: x.resumeLabel ?? x.resumeTo,
        })
    : undefined;
  const dataAttrs: Record<string, string | undefined> = {
    ...(x.stepId ? { "data-scheme-step-id": x.stepId } : {}),
    ...(x.extraTargetIds?.includes("start") ? { "data-scheme-start": "true" } : {}),
    ...(x.resumeTo
      ? {
          "data-scheme-resume-to": x.resumeTo,
          "data-scheme-link-kind": linkKind,
          "data-scheme-resume-title": resumeTitle,
        }
      : {}),
  };
  const bindRef = useCallback(
    (el: HTMLElement | null) => {
      if (!registry) return;
      if (x.stepId) registry.setTarget(x.stepId, el);
      if (x.extraTargetIds) {
        for (const tid of x.extraTargetIds) registry.setTarget(tid, el);
      }
      if (x.resumeTo) {
        registry.setSource(
          sourceKey,
          el ? { el, to: x.resumeTo, title: resumeTitle ?? x.resumeTo, kind: linkKind } : null,
        );
      }
    },
    [registry, sourceKey, x.stepId, x.extraTargetIds, x.resumeTo, resumeTitle, linkKind],
  );
  const at = path ?? row;
  if (edit && x.fill)
    return (
      <span ref={bindRef} className={classes(className, "st-over")} {...dataAttrs}>
        {body}
        {edit.fill[x.fill](x.text)}
      </span>
    );
  if (at === undefined)
    return (
      <span ref={bindRef} className={className} {...dataAttrs}>
        {body}
      </span>
    );
  if (edit)
    return (
      <EditNode at={at} className={className} dataAttrs={dataAttrs} nodeRef={bindRef}>
        {body}
      </EditNode>
    );
  return row === undefined ? (
    <span ref={bindRef} className={className} {...dataAttrs}>
      {body}
    </span>
  ) : (
    <button
      ref={bindRef}
      type="button"
      className={className}
      title={t("rules.flow.open")}
      onClick={() => goRow(row)}
      {...dataAttrs}
    >
      {body}
    </button>
  );
}

function BoxView({ box: x }: { box: Box }) {
  const t = useT();
  const edit = use(SchemeEditContext);
  const registry = use(ResumeRegistryContext);
  const { row } = x;
  const isFresh = edit?.fresh?.at === row;
  const bindTargetRef = useCallback(
    (el: HTMLElement | null) => {
      if (!registry) return;
      if (x.stepId) registry.setTarget(x.stepId, el);
      if (x.extraTargetIds) {
        for (const tid of x.extraTargetIds) registry.setTarget(tid, el);
      }
    },
    [registry, x.stepId, x.extraTargetIds],
  );
  const headDataAttrs: Record<string, string | undefined> = {
    ...(x.stepId ? { "data-scheme-step-id": x.stepId } : {}),
    ...(x.extraTargetIds?.includes("start") ? { "data-scheme-start": "true" } : {}),
  };
  const head = (
    <>
      <Icon name={x.icon} />
      <span className="rch-t">
        <Num n={x.num} />
        {x.head}
        <Tag text={x.tag} />
        {edit && <Lines lines={x.lines} />}
      </span>
    </>
  );
  return (
    <div className={classes("rch-box", x.part && `p-${x.part}`, x.look)}>
      <div ref={bindTargetRef} className="rch-head" {...headDataAttrs}>
        {edit && x.path !== undefined ? (
          <EditNode at={x.path} className="rch-headb">
            {head}
          </EditNode>
        ) : (
          head
        )}
        {row !== undefined && !(edit && x.path !== undefined) && (
          <button
            type="button"
            className={classes("lk lk-act", isFresh && "acc-flash")}
            ref={isFresh ? edit?.fresh?.take : undefined}
            onClick={() => (edit ? edit.open(row) : goRow(row))}
          >
            {edit ? edit.words(row).edit : t("rules.flow.open")}
          </button>
        )}
      </div>
      {x.note !== undefined && (
        <p className="rch-warn" role="note">
          <Icon name="triangle-alert" /> {x.note}
        </p>
      )}
      {!!x.set?.length && (
        <div className="rch-set">
          {x.set.map((n, i) => (
            <NodeView key={i} node={n} />
          ))}
        </div>
      )}
      {x.add && edit?.adders[x.add]}
      {edit && x.into !== undefined && <SlotView slot={{ list: x.into, index: 0 }} look="first" />}
      {x.list && <Scheme items={x.list} nested />}
      {x.foot?.map((f, i) => (
        <div className="rch-foot" key={i}>
          {f.list?.length || (edit && f.row !== undefined) ? (
            <ul className="rch-exits">
              <ExitView exit={f} />
            </ul>
          ) : (
            <>
              <span className="rch-badge">{f.label}</span>
              <Icon name="chevron-right" />
              <span className="rch-go">{f.text}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function ExitView({ exit: e }: { exit: Exit }) {
  const edit = use(SchemeEditContext);
  const { row, into } = e;
  const badge = classes("rch-badge", e.look);
  return (
    <li className={e.look}>
      {edit && row !== undefined ? (
        <button type="button" className={badge} title={edit.words(row).edit} onClick={() => edit.open(row)}>
          {e.label}
        </button>
      ) : (
        <span className={badge}>{e.label}</span>
      )}
      {edit && into !== undefined ? (
        <SlotView slot={{ list: into, index: 0 }} look="branch" />
      ) : (
        <Icon name="chevron-right" />
      )}
      {e.list?.length ? (
        <Scheme items={e.list} nested />
      ) : (
        <span className={classes("rch-go", e.bad && "rl-bad")}>{e.text}</span>
      )}
    </li>
  );
}
