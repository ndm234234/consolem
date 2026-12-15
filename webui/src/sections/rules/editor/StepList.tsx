import { Fragment, useState } from "react";
import type { RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";
import { DEPTH_MAX, FROM_EVENT, hasBranches, isControl, isUnitStep, moved, nestedCount, sourceFits } from "../model";
import { IconButton } from "../parts";
import { useReference } from "../queries";
import { Row } from "../scheme/Row";
import type { StepContext } from "./context";
import { StepFields } from "./StepFields";
import { GroupedSelect } from "./GroupedSelect";
import { StepKind, useStepOptions } from "./StepKind";

interface Props extends StepContext {
  steps: RuleStep[];
  /** Номер шага, в ветке которого этот список: «3Б.» */
  prefix?: string;
  depth?: number;
  onChange: (steps: RuleStep[]) => void;
}
interface Asking {
  what: "dropBranches" | "dropStep";
  n: number;
  run: () => void;
}
/** Куда встаёт фокус: к новому пункту и за пунктом, который двигают. take новый на каждый раз. */
interface Focus {
  index: number;
  part: "kind" | "up" | "down";
  take: (el: HTMLElement | null) => void;
}
/** Шаги правила или ветки, по порядку. */
export function StepList({ steps, prefix = "", depth = 0, onChange, ...ctx }: Props) {
  const t = useT();
  const depthMax = useReference()?.limits.ruleDepth ?? DEPTH_MAX;
  const options = useStepOptions(ctx.content, depth);
  // Пункт выбирают из списка «Добавить действие…», а не ставят запись наугад, как в старой
  const addStep = (id: string) => {
    const option = options.find((o) => o.id === id);
    const made = option?.make();
    if (!made) return;
    // Устройство из события — у любого действия, которому оно подходит
    const fromEvent =
      isUnitStep(made) &&
      made.target === null &&
      !!option?.kinds &&
      sourceFits(ctx.content, option.kinds, ctx.words.eventKinds);
    focusOn(steps.length, "kind");
    onChange([...steps, fromEvent ? { ...made, target: FROM_EVENT } : made]);
  };
  const [focus, setFocus] = useState<Focus | null>(null);
  const focusOn = (index: number, part: Focus["part"]) =>
    setFocus({ index, part, take: (el) => el?.focus({ preventScroll: part !== "kind" }) });
  const taker = (index: number, part: Focus["part"]) =>
    focus?.index === index && focus.part === part ? focus.take : undefined;
  // Куда встал пункт — для чтеца экрана, как в старой
  const [said, setSaid] = useState("");
  const move = (i: number, by: 1 | -1) => {
    const to = i + by;
    // Пункт встал с краю: на прежней кнопке фокусу места нет
    const edge = to === 0 || to === steps.length - 1;
    focusOn(to, by > 0 === edge ? "up" : "down");
    setSaid(t("rules.stepMoved", { n: `${prefix}${to + 1}` }));
    onChange(moved(steps, i, by));
  };
  // Шаг с ветками убирают или меняют с вопросом: вместе с ним пропадёт вложенное
  const [asking, setAsking] = useState<Asking | null>(null);
  const withQuestion = (what: Asking["what"], step: RuleStep, run: () => void) => {
    const n = nestedCount(step);
    if (n) setAsking({ what, n, run });
    else run();
  };
  return (
    <>
      <div className="rl-sr" role="status" aria-live="polite">
        {said}
      </div>
      {steps.map((step, i) => {
        const num = `${prefix}${i + 1}`;
        const set = (next: RuleStep) => onChange(steps.with(i, next));
        const checks = isControl(step) && step.control === "check" ? [...ctx.checks, step.what] : ctx.checks;
        return (
          <Fragment key={i}>
            <Row at={`then:${num}`} className="rl-row" role="group" aria-label={t("rules.stepN", { n: num })}>
              <div className="rl-n">{num}</div>
              <div className="rl-f">
                <StepKind
                  label={t("rules.aria.stepKind", { n: num })}
                  step={step}
                  words={ctx.words}
                  options={options}
                  ref={taker(i, "kind")}
                  onChange={(next, keeps) => {
                    if (keeps) set(next);
                    else withQuestion("dropBranches", step, () => set(next));
                  }}
                />
              </div>
              <StepFields
                step={step}
                onChange={set}
                onAdd={(next) => onChange(steps.toSpliced(i + 1, 0, next))}
                {...ctx}
              />
              <IconButton
                icon="arrow-up"
                label={t("rules.stepUp", { n: num })}
                tip={t("rules.up")}
                disabled={i === 0}
                ref={taker(i, "up")}
                onClick={() => move(i, -1)}
              />
              <IconButton
                icon="arrow-down"
                label={t("rules.stepDown", { n: num })}
                tip={t("rules.down")}
                disabled={i === steps.length - 1}
                ref={taker(i, "down")}
                onClick={() => move(i, 1)}
              />
              <IconButton
                icon="x"
                label={t("rules.stepRemove", { n: num, k: nestedCount(step) })}
                onClick={() => withQuestion("dropStep", step, () => onChange(steps.toSpliced(i, 1)))}
              />
            </Row>
            {hasBranches(step) &&
              (["yes", "no"] as const).map((b) => (
                <div className="rl-br" key={b} role="group" aria-label={t(`rules.branch.${step.control}.${b}`)}>
                  <div className="rl-brh">{t(`rules.branch.${step.control}.${b}`)}</div>
                  {!step[b].length && <p className="sub rl-nothing">{t("rules.doNothing")}</p>}
                  {depth < depthMax && (
                    <StepList
                      {...ctx}
                      checks={checks}
                      steps={step[b]}
                      prefix={`${num}${t(`rules.branch.letter.${b}`)}.`}
                      depth={depth + 1}
                      onChange={(next) => set({ ...step, [b]: next })}
                    />
                  )}
                </div>
              ))}
          </Fragment>
        );
      })}
      <div className="rl-foot">
        {options[0] && (
          <div className="rl-addev">
            <GroupedSelect
              label={t("rules.then.add")}
              value=""
              first={`${t("rules.then.add")}…`}
              unknown=""
              options={options}
              onChange={addStep}
            />
          </div>
        )}
      </div>
      {asking && (
        <Confirm
          title={t(`rules.${asking.what}`)}
          action={t("rules.remove")}
          cancel={t("common.cancel")}
          onConfirm={asking.run}
          onClose={() => setAsking(null)}
        >
          <p>{t(`rules.${asking.what}.text`, { n: asking.n })}</p>
          <p className="sub">{t("rules.canReset")}</p>
        </Confirm>
      )}
    </>
  );
}
