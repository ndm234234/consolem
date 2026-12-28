import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Rule, RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { openDialogs } from "../../../ui/Dialog";
import { dragStep } from "../../../ui/dragStep";
import type { MenuEntry } from "../../../ui/Menu";
import type { StepContext } from "../editor/context";
import { GroupedSelect } from "../editor/GroupedSelect";
import type { StepOption } from "../editor/StepKind";
import { useDropQuestion } from "../editor/useDropQuestion";
import { useNewStep } from "../editor/useNewStep";
import { isControl, isScenario, nestedCount } from "../model";
import { keepMark, markMoved } from "../moves";
import { same } from "../rebase";
import {
  checksAbove,
  depthOf,
  edited,
  inLoop,
  landed,
  listAt,
  pathOf,
  slotOf,
  stepAt,
  whyNot,
  within,
  type Slot,
} from "../stepTree";
import { usePage } from "../view";
import {
  canRepeat,
  intoLoop,
  isJump,
  isLoop,
  isTask,
  loopBeside,
  outOfLoop,
  withoutRounds,
  worksIn,
  worksUnder,
} from "../work/flow";
import { useTasks } from "../work/tasks";
import { useNewItem } from "../work/useNewItem";
import { isStepPath, SchemeEditContext, type Fresh, type From, type SchemeEdit } from "./edit";
import { SlotView } from "./Slot";
import { StepDialog } from "./StepDialog";
import { stepNumber } from "./types";
import { useItems } from "./useItems";

/** Ближе этого к месту — шаг встанет на него */
const NEAR = 36;
/** Место на линии — во всю ширину узла: целиться в сам «+» не нужно */
const NODE = 240;
/** Дольше вспышки: класс снимают, когда она кончилась */
const FLASH_MS = 2600;

const far = (at: number, from: number, to: number) => Math.max(from - at, at - to, 0);

/** Чем может быть шаг и как его создать: у правила и у сценария списки свои */
interface Maker {
  deepest: number;
  /** Что добавить в этот список */
  optionsAt: (list: string) => readonly StepOption[];
  /** Чем заменить шаг этого списка */
  kindsAt: (list: string) => readonly StepOption[];
  pick: (id: string, put: (step: RuleStep) => void) => void;
  dialog: ReactNode;
}
type Opened = { from: From; slot: Slot; step: RuleStep; isNew: boolean };
interface Props extends StepContext {
  /** null — правила на сервере ещё нет */
  rule: Rule | null;
  onChange: (content: RuleContent) => void;
  children: ReactNode;
}
/** Правка правила или сценария на схеме: «+» на линиях, перенос и окно у каждого узла. */
export const SchemeEditor = (props: Props) =>
  isScenario(props.content) ? <ScenarioEditor {...props} /> : <RuleEditor {...props} />;

function RuleEditor(props: Props) {
  const { optionsAt, ...maker } = useNewStep(props);
  const at = (list: string) => optionsAt(depthOf(list));
  return (
    <Editor {...props} {...maker} optionsAt={at} kindsAt={(list) => at(list).filter((o) => o.id !== "new:task")} />
  );
}
function ScenarioEditor(props: Props) {
  const { optionsAt, kindsAt, ...maker } = useNewItem(props.content, useTasks());
  return (
    <Editor
      {...props}
      {...maker}
      optionsAt={(list) => optionsAt(depthOf(list), inLoop(list))}
      kindsAt={(list) => kindsAt(depthOf(list), inLoop(list))}
    />
  );
}

function Editor(props: Props & Maker) {
  const { rule, onChange, children, deepest, optionsAt, kindsAt, pick, dialog, ...ctx } = props;
  const t = useT();
  const { control } = useSystem();
  const { open: openPage } = usePage();
  const { content, words } = ctx;
  const { steps } = content;
  const of = isScenario(content) ? "work" : "rule";
  const { ask, question } = useDropQuestion();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [moving, setMoving] = useState<SchemeEdit["moving"]>(null);
  const [over, setOver] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [said, setSaid] = useState("");
  const spots = useRef(new Map<string, { slot: Slot; el: HTMLElement }>());
  const ghost = useRef<HTMLDivElement>(null);
  const mouse = useRef({ x: 0, y: 0 });
  const drag = useRef<(() => void) | null>(null);
  useEffect(() => () => drag.current?.(), []);
  const from: From = { content, onChange };
  // Шаг убрали, или ход стал другим: по этому пути стоит уже не тот шаг, который переносили
  if (moving?.by === "choice" && !same(stepAt(steps, moving.path), moving.step)) setMoving(null);

  const number = (path: string) => stepNumber(path, (b) => t(`rules.branch.letter.${b}`));
  const put = (next: RuleStep[]) => onChange({ ...content, steps: next });
  const show = (at: string) => {
    const next: Fresh = { at, take: (el) => el?.focus() };
    setFresh(next);
    setTimeout(() => setFresh((was) => (was === next ? null : was)), FLASH_MS);
  };
  const items = useItems({ content, rule, words, onChange, fresh, show });
  const why = (slot: Slot) => (moving ? whyNot(steps, moving.path, slot, deepest) : null);

  const move = (path: string, slot: Slot) => {
    const step = stepAt(steps, path);
    if (!step || whyNot(steps, path, slot, deepest)) return;
    const to = landed(path, slot);
    // Вне повтора раундов нет: переходы внутри пункта уходят, как у «Из повтора»
    const moved = inLoop(path) && !inLoop(slot.list) ? withoutRounds(step) : step;
    markMoved(moved);
    put(edited(steps, { drop: path, put: { slot, steps: [moved] } }));
    setSaid(t("rules.stepMoved", { n: number(to) }));
    show(to);
  };
  const removeStep = (path: string, { content, onChange }: From = from) => {
    const { steps } = content;
    const step = stepAt(steps, path);
    if (!step) return;
    ask(of === "work" ? "work.drop" : "dropStep", of === "work" ? worksUnder(step) : nestedCount(step), () => {
      onChange({ ...content, steps: edited(steps, { drop: path }) });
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
      // У «Прервать выполнение» и у переходов повтора полей нет: заполнять нечего
      if (isJump(step) || (isControl(step) && step.control === "abort")) {
        put(edited(steps, { put: { slot, steps: [step] } }));
        show(pathOf(slot));
      } else setOpened({ from, slot, step, isNew: true });
    });
  /** «В повтор»: в соседний, а без него — в новый */
  const repeat = (path: string) => {
    const { list, index } = slotOf(path);
    const above = listAt(steps, list)[index - 1];
    put(within(steps, list, (inner) => intoLoop(inner, index)));
    setSaid(t("rules.work.intoSaid", { n: number(path) }));
    show(
      above && isLoop(above)
        ? `${list}${String(index - 1)}.steps.${String(above.steps.length)}`
        : `${list}${String(index)}.steps.0`,
    );
  };
  /** «Из повтора»: первый пункт встаёт перед повтором, остальные — после */
  const release = (path: string) => {
    const { list: body, index: k } = slotOf(path);
    const loopPath = body.slice(0, -".steps.".length);
    const loop = stepAt(steps, loopPath);
    if (!loop || !isLoop(loop)) return;
    const { list, index } = slotOf(loopPath);
    // С последним пунктом уходит и повтор, а с ним — ветка «раунды кончились»
    ask("work.drop", loop.steps.length === 1 ? worksIn(loop.onExhausted ?? []) : 0, () => {
      put(within(steps, list, (inner) => outOfLoop(inner, index, k)));
      setSaid(t("rules.work.outSaid", { n: number(path) }));
      show(`${list}${String(k ? index + 1 : index)}`);
    });
  };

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
    const step = stepAt(steps, path);
    if (e.button !== 0 || e.pointerType === "touch" || !step) return;
    let to: Slot | null = null;
    drag.current = dragStep(
      { x: e.clientX, y: e.clientY, el: e.currentTarget },
      {
        onStart: () => setMoving({ path, step, by: "mouse" }),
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
  // Фокус после щелчка по пустому месту — не на схеме: Esc слушает вся страница
  const onEsc = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || openDialogs.getState().count) return;
    e.preventDefault();
    cancel();
  });
  useEffect(() => {
    if (by !== "choice") return;
    const listen = (e: KeyboardEvent) => onEsc(e);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, [by]);
  useLayoutEffect(() => {
    if (by === "mouse" && ghost.current)
      ghost.current.style.translate = `${String(mouse.current.x + 12)}px ${String(mouse.current.y + 12)}px`;
  }, [by]);

  const openStep = (path: string) => {
    const step = stepAt(steps, path);
    if (step) setOpened({ from, slot: slotOf(path), step, isNew: false });
  };
  const stepMenu = (path: string): MenuEntry[] => {
    const step = stepAt(steps, path);
    if (!step) return [];
    const { list, index } = slotOf(path);
    const looped = inLoop(list);
    return [
      { id: "open", label: t("rules.flow.edit", { of }), main: true, onPick: () => openStep(path) },
      ...(of === "work" && isTask(step)
        ? [{ id: "task", label: t("rules.work.openTask"), onPick: () => openPage({ type: "task", id: step.kind }) }]
        : []),
      { id: "move", label: t("rules.move"), onPick: () => setMoving({ path, step, by: "choice" as const }) },
      ...(of === "work" && control("loop") && !looped && canRepeat(step, depthOf(list), deepest)
        ? [
            {
              id: "into",
              label: t(`rules.work.into.${loopBeside(listAt(steps, list), index)}`),
              onPick: () => repeat(path),
            },
          ]
        : []),
      ...(list.endsWith(".steps.") && !isJump(step)
        ? [{ id: "out", label: t("rules.work.out"), title: t("rules.work.outTip"), onPick: () => release(path) }]
        : []),
      { id: "gap", gap: true },
      {
        id: "remove",
        label: t("rules.stepDlg.remove", { of }),
        onPick: () => removeStep(path),
      },
    ];
  };

  const edit: SchemeEdit = {
    of,
    numberAt: (slot) => number(pathOf(slot)),
    options: (slot) => optionsAt(slot.list),
    add,
    fill: {
      event: items.eventSelect,
      step: (label) => {
        const slot = { list: "", index: 0 };
        const first = `${t(of === "work" ? "rules.work.add" : "rules.then.add")}…`;
        return (
          <GroupedSelect
            {...{ label, first }}
            value=""
            unknown=""
            options={optionsAt("")}
            onChange={(id) => add(slot, id)}
          />
        );
      },
    },
    adders: { ...items.adders, step: <SlotView slot={{ list: "", index: steps.length }} look="end" /> },
    words: (at) =>
      isStepPath(at)
        ? { edit: t("rules.flow.edit", { of }), more: t("rules.flow.more", { n: number(at), of }) }
        : items.words(at),
    menu: (at) => (isStepPath(at) ? stepMenu(at) : items.menu(at)),
    open: (at) => (isStepPath(at) ? openStep : items.open)(at),
    remove: (at) => (isStepPath(at) ? removeStep(at) : items.remove(at)),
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
      return () => {
        spots.current.delete(key);
      };
    },
    fresh,
  };
  const carried = moving && stepAt(steps, moving.path);
  const name = carried ? t("rules.move.name", { n: number(moving.path), name: words.step(carried, { content }) }) : "";
  const open = opened && { ...opened, path: pathOf(opened.slot) };
  const withSteps = (next: readonly RuleStep[]) =>
    open
      ? {
          ...open.from.content,
          steps: edited(open.from.content.steps, {
            ...(!open.isNew && { drop: open.path }),
            put: { slot: open.slot, steps: next },
          }),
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
            <span>{t("rules.move.pick", { n: moving ? number(moving.path) : "", of })}</span>
            <Button small onClick={cancel}>
              {t("common.cancel")}
            </Button>
          </>
        ) : (
          <span className="sub">{t("rules.flow.editHint", { of })}</span>
        )}
      </div>
      <div className={moving ? "rch-ed moving" : "rch-ed"}>{children}</div>
      {by === "mouse" &&
        createPortal(
          <div className="rch-ghost" ref={ghost} aria-hidden="true">
            {name}
          </div>,
          document.body,
        )}
      {open && (
        <StepDialog
          key={open.path}
          content={open.from.content}
          selfId={ctx.selfId}
          example={ctx.example}
          checks={checksAbove(open.from.content.steps, open.slot.list)}
          num={number(open.path)}
          step={open.step}
          isNew={open.isNew}
          options={kindsAt(open.slot.list)}
          inLoop={inLoop(open.slot.list)}
          canNest={depthOf(open.slot.list) < deepest}
          withSteps={withSteps}
          onSave={(next) => {
            if (next[0]) keepMark(open.step, next[0]);
            open.from.onChange(withSteps(next));
            show(open.path);
          }}
          onRemove={() => removeStep(open.path, open.from)}
          onClose={() => setOpened(null)}
        />
      )}
      {items.dialog}
      {dialog}
      {question}
    </SchemeEditContext>
  );
}
