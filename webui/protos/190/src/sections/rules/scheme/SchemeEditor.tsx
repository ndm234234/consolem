import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { dragStep } from "../../../ui/dragStep";
import type { StepContext } from "../editor/context";
import { useDropQuestion } from "../editor/useDropQuestion";
import { useNewStep } from "../editor/useNewStep";
import { isControl } from "../model";
import { checksAbove, depthOf, edited, landed, pathOf, stepAt, whyNot, type Slot } from "../stepTree";
import { SchemeEditContext, type SchemeEdit } from "./edit";
import { StepDialog } from "./StepDialog";
import { stepNumber } from "./types";

/** Ближе этого к месту — шаг встанет на него */
const NEAR = 36;
/** Место на линии — во всю ширину узла: целиться в сам «+» не нужно */
const NODE = 240;
/** Дольше вспышки: класс снимают, когда она кончилась */
const FLASH_MS = 2600;

const listOf = (path: string) => path.slice(0, path.lastIndexOf(".") + 1);
const slotOf = (path: string): Slot => ({ list: listOf(path), index: Number(path.slice(listOf(path).length)) });
const far = (at: number, from: number, to: number) => Math.max(from - at, at - to, 0);

type Opened = { slot: Slot; step: RuleStep; isNew: boolean };
interface Props extends StepContext {
  onChange: (content: RuleContent) => void;
  children: ReactNode;
}
/** Правка правила на схеме: «+» на линиях, перенос шага и окно с его полями. */
export function SchemeEditor({ onChange, children, ...ctx }: Props) {
  const t = useT();
  const { content, words } = ctx;
  const { steps } = content;
  const { optionsAt, deepest, pick, dialog } = useNewStep(ctx);
  const { ask, question } = useDropQuestion();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [moving, setMoving] = useState<SchemeEdit["moving"]>(null);
  const [over, setOver] = useState<string | null>(null);
  const [fresh, setFresh] = useState<SchemeEdit["fresh"]>(null);
  const [said, setSaid] = useState("");
  const spots = useRef(new Map<string, { slot: Slot; el: HTMLElement }>());
  const ghost = useRef<HTMLDivElement>(null);
  const mouse = useRef({ x: 0, y: 0 });

  const number = (path: string) => stepNumber(path, (b) => t(`rules.branch.letter.${b}`));
  const put = (next: RuleStep[]) => onChange({ ...content, steps: next });
  const show = (path: string) => {
    const next = { path, take: (el: HTMLElement | null) => el?.focus() };
    setFresh(next);
    setTimeout(() => setFresh((was) => (was === next ? null : was)), FLASH_MS);
  };
  const why = (slot: Slot) => (moving ? whyNot(steps, moving.path, slot, deepest) : null);

  const move = (path: string, slot: Slot) => {
    const step = stepAt(steps, path);
    if (!step || whyNot(steps, path, slot, deepest)) return;
    const to = landed(path, slot);
    put(edited(steps, { drop: path, put: { slot, steps: [step] } }));
    setSaid(t("rules.stepMoved", { n: number(to) }));
    show(to);
  };
  const remove = (path: string) => {
    const step = stepAt(steps, path);
    if (!step) return;
    ask("dropStep", step, () => {
      put(edited(steps, { drop: path }));
      const { list, index } = slotOf(path);
      // Фокус — на соседний шаг, а в пустой ветке — на шаг над ней
      const beside = [`${list}${String(index + 1)}`, `${list}${String(index - 1)}`].findIndex((x) => stepAt(steps, x));
      const above = list.split(".").slice(0, -2).join(".");
      if (beside === 0) show(path);
      else if (beside === 1) show(`${list}${String(index - 1)}`);
      else if (above) show(above);
    });
  };
  const add = (slot: Slot, option: string) =>
    pick(option, (step) => {
      // У «Прервать выполнение» полей нет: заполнять нечего
      if (isControl(step) && step.control === "abort") {
        put(edited(steps, { put: { slot, steps: [step] } }));
        show(pathOf(slot));
      } else setOpened({ slot, step, isNew: true });
    });

  /** Место, к которому мышь ближе всего, если шаг может на него встать */
  const nearest = (path: string, x: number, y: number) => {
    let best: { slot: Slot; d: number } | null = null;
    for (const { slot, el } of spots.current.values()) {
      if (whyNot(steps, path, slot, deepest)) continue;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(far(x, r.left - 24, r.left + NODE), far(y, r.top, r.bottom));
      if (d < NEAR && (!best || d < best.d)) best = { slot, d };
    }
    return best?.slot ?? null;
  };
  const grab = (path: string, e: PointerEvent<HTMLElement>) => {
    // Пальцем страницу прокручивают: там шаг переносят из его меню
    if (e.button !== 0 || e.pointerType === "touch") return;
    let to: Slot | null = null;
    dragStep(
      { x: e.clientX, y: e.clientY, el: e.currentTarget },
      {
        onStart: () => setMoving({ path, by: "mouse" }),
        onMove: (x, y) => {
          mouse.current = { x, y };
          if (ghost.current) ghost.current.style.translate = `${String(x + 12)}px ${String(y + 12)}px`;
          to = nearest(path, x, y);
          setOver(to && pathOf(to));
        },
        onEnd: (dropped) => {
          setMoving(null);
          setOver(null);
          if (dropped && to) move(path, to);
        },
      },
    );
  };
  const cancel = () => {
    if (moving) show(moving.path);
    setMoving(null);
  };
  const by = moving?.by;
  useLayoutEffect(() => {
    if (by === "mouse" && ghost.current)
      ghost.current.style.translate = `${String(mouse.current.x + 12)}px ${String(mouse.current.y + 12)}px`;
  }, [by]);

  const edit: SchemeEdit = {
    numberAt: (slot) => number(pathOf(slot)),
    options: (slot) => optionsAt(depthOf(slot.list)),
    add,
    open: (path) => {
      const step = stepAt(steps, path);
      if (step) setOpened({ slot: slotOf(path), step, isNew: false });
    },
    remove,
    carry: (path) => setMoving({ path, by: "choice" }),
    grab,
    moving,
    why,
    over,
    place: (slot) => {
      setMoving(null);
      if (moving) move(moving.path, slot);
    },
    spot: (slot) => (el) => {
      const key = pathOf(slot);
      if (el) spots.current.set(key, { slot, el });
      return () => spots.current.delete(key);
    },
    fresh,
  };
  const carried = moving && stepAt(steps, moving.path);
  const name = carried ? t("rules.move.name", { n: number(moving.path), name: words.step(carried, { content }) }) : "";
  const open = opened && { ...opened, path: pathOf(opened.slot) };
  const withSteps = (next: readonly RuleStep[]) =>
    open
      ? {
          ...content,
          steps: edited(steps, { ...(!open.isNew && { drop: open.path }), put: { slot: open.slot, steps: next } }),
        }
      : content;
  return (
    <SchemeEditContext value={edit}>
      <div className="rl-sr" role="status" aria-live="polite">
        {said}
      </div>
      <div className={by === "choice" ? "rch-hint pick" : "rch-hint"} {...(moving && { role: "status" })}>
        {by === "choice" ? (
          <>
            <span>{t("rules.move.pick", { n: moving ? number(moving.path) : "" })}</span>
            <Button small onClick={cancel}>
              {t("common.cancel")}
            </Button>
          </>
        ) : (
          <span className="sub">{t("rules.flow.editHint")}</span>
        )}
      </div>
      <div
        className={moving ? "rch-ed moving" : "rch-ed"}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || by !== "choice") return;
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }}
      >
        {children}
      </div>
      {by === "mouse" &&
        createPortal(
          <div className="rch-ghost" ref={ghost} aria-hidden="true">
            {name}
          </div>,
          document.body,
        )}
      {open && (
        <StepDialog
          {...ctx}
          key={open.path}
          checks={checksAbove(steps, open.slot.list)}
          num={number(open.path)}
          step={open.step}
          isNew={open.isNew}
          options={optionsAt(depthOf(open.slot.list)).filter((o) => o.id !== "new:task")}
          withSteps={withSteps}
          onSave={(next) => {
            onChange(withSteps(next));
            show(open.path);
          }}
          onRemove={() => remove(open.path)}
          onClose={() => setOpened(null)}
        />
      )}
      {dialog}
      {question}
    </SchemeEditContext>
  );
}
