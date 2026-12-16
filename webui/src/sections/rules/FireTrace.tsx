import type { ReactNode } from "react";
import type { RuleFire, RuleFireStepsItem, RuleStep } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Icon, type IconName } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { WarnText } from "../../ui/WarnText";
import { useFill } from "./editor/useExample";
import { FireScheme } from "./scheme/FireScheme";
import { TraceLook } from "./scheme/Look";
import { STATE_ICON } from "./scheme/types";
import { useStamps } from "./stamps";
import { doneOf, shownSteps } from "./useFires";
import { goneName, isModeCheck, traceUnits, type TraceText } from "./useTraceText";
import { useView } from "./view";
import { isTaskStep } from "./work/runs";
import { useUnits, type RuleWords } from "./words";

const RESULT_ICON: Record<RuleFire["result"], IconName> = {
  ok: "check",
  part: "contrast",
  fail: "x",
  skip: "minus",
  watch: "eye",
  waiting: "clock",
  cancelled: "x",
};
/** Итог запуска словами. */
export function useResultText() {
  const t = useT();
  return (fire: RuleFire) => {
    const { ok, all } = doneOf(fire);
    if (fire.by === "work" && fire.result === "waiting") return t("rules.result.running");
    return t(`rules.result.${fire.result}`, {
      ok,
      all,
      part: ok < all ? "yes" : "no",
      watch: fire.logOnly ? "yes" : "no",
    });
  };
}
export function FireResult({ fire }: { fire: RuleFire }) {
  const text = useResultText();
  const look = fire.result === "waiting" ? "watch" : fire.result;
  return (
    <span className={`rl-res ${look}`}>
      <Icon name={RESULT_ICON[fire.result]} /> {text(fire)}
    </span>
  );
}

function Line(props: { icon: IconName; look?: string; label: string; depth?: number; children: ReactNode }) {
  const { icon, look = "", label, depth = 0, children } = props;
  return (
    <li style={depth ? { marginInlineStart: depth * 18 } : undefined}>
      <span className={`rl-sym ${look}`} role="img" aria-label={label} title={label}>
        <Icon name={icon} />
      </span>
      <span>{children}</span>
    </li>
  );
}
const Why = ({ text }: { text: string }) =>
  text ? (
    <>
      {" — "}
      <span className="rl-why">{text}</span>
    </>
  ) : null;

interface StepProps {
  step: RuleFireStepsItem;
  depth: number;
  fire: RuleFire;
  text: TraceText;
  /** Переменные в текстах шага — значениями */
  fill: (text: string) => string;
  onLeave?: (() => void) | undefined;
}
/** Шаг запуска строкой: что делал, с чем и почему так вышло. */
export function StepLine({ step: s, depth, fire, text, fill, onLeave }: StepProps) {
  const t = useT();
  const { clock } = useStamps();
  return (
    <Line icon={STATE_ICON[s.state]} look={s.state} label={t(`rules.trace.st.${s.state}`)} depth={depth}>
      {s.skip ? <span className="rl-why">{text.bare(s, fill)}</span> : text.bare(s, fill)}
      {/* Работу сценария ведёт его запуск. Работу обычного правила открывают отсюда: другого места у неё нет */}
      {isTaskStep(s) && fire.by === "work" ? null : s.deviceId ? (
        <>
          {" "}
          ·{" "}
          <Device
            uid={s.deviceId}
            at={clock(fire.at)}
            fire={fire}
            // Работа зовётся так же, как задание: второй раз имя не нужно
            label={isTaskStep(s) ? t("rules.trace.openWork") : undefined}
            onLeave={onLeave}
          />
        </>
      ) : (
        goneName(s) && (
          <>
            {" · "}
            <span className="rl-bad">
              <WarnText text={t("rules.target.gone", { name: goneName(s) })} />
            </span>
          </>
        )
      )}
      <Why text={text.message(s.reason)} />
      <Why text={text.message(s.note)} />
    </Line>
  );
}

/** Проверки перед запуском: что прошло, что нет и почему. */
export function Checks({ checks, text }: { checks: RuleFire["checks"]; text: TraceText }) {
  const t = useT();
  if (!checks.length) return null;
  return (
    <>
      <div className="rl-th">{t("rules.trace.checks")}</div>
      <ul className="rl-tl">
        {checks.map((c, i) => {
          const why = text.message(c.reason);
          return (
            <Line
              key={i}
              icon={c.ok ? "check" : "x"}
              look={c.ok ? "ok" : "fail"}
              label={t(c.ok ? "rules.trace.passed" : "rules.trace.notPassed")}
            >
              {text.check(c) + (why && ` — ${why}`)}
            </Line>
          );
        })}
      </ul>
    </>
  );
}

interface Props {
  fire: RuleFire;
  text: TraceText;
  words: RuleWords;
  ruleName: string;
  /** Шаги правила, какими они есть сейчас */
  steps: readonly RuleStep[];
  /** Ушли по ссылке: окно надо закрыть */
  onLeave?: () => void;
}
/** Ход запуска: события, проверки, действия. */
export function FireTrace({ fire, text, words, ruleName, steps, onLeave }: Props) {
  const t = useT();
  const { clock } = useStamps();
  const fill = useFill(fire, ruleName, words);
  const look = useView((s) => s.traceLook);
  const checks = fire.checks.filter((c) => !(c.ok && isModeCheck(c)));
  const device = (uid: string, at: string) => <Device uid={uid} at={clock(at)} fire={fire} onLeave={onLeave} />;
  const list = () => (
    <>
      {fire.events.length > 0 && (
        <>
          <div className="rl-th">{t("rules.trace.event")}</div>
          <ul className="rl-tl">
            {fire.events.map((e, i) => (
              <Line key={i} icon="zap" label={t("rules.trace.event")}>
                {text.event(e)} · {e.deviceId ? device(e.deviceId, e.at) : "—"} ·{" "}
                <span className="sub">{clock(e.at)}</span>
              </Line>
            ))}
          </ul>
        </>
      )}
      <Checks checks={checks} text={text} />
      <div className="rl-th">{t("rules.trace.steps")}</div>
      {fire.steps.length ? (
        <ul className="rl-tl">
          {shownSteps(fire.steps).map((s, i) => (
            <StepLine key={i} step={s} depth={s.depth} {...{ fire, text, fill, onLeave }} />
          ))}
        </ul>
      ) : (
        <p className="sub">{t("rules.trace.noSteps")}</p>
      )}
    </>
  );
  return (
    <div className="rl-tr">
      {fire.logOnly && fire.by !== "test" && <p className="sub">{t("rules.trace.watched")}</p>}
      <TraceLook />
      {look === "scheme" ? <FireScheme fire={fire} text={text} fill={fill} steps={steps} /> : list()}
    </div>
  );
}

/** Устройство — ссылкой; у камеры ещё и архив на время запуска. */
function Device(props: {
  uid: string;
  at: string;
  fire: RuleFire;
  label?: string | undefined;
  onLeave: (() => void) | undefined;
}) {
  const { uid, at, fire, label, onLeave } = props;
  const t = useT();
  const go = useNav((s) => s.go);
  const { kinds } = useSystem();
  const unit = useUnits(traceUnits([fire])).get(uid);
  if (!unit) return <span className="rl-bad">{uid}</span>;
  const isCamera = kinds.get(unit.kind)?.implements?.includes("vms.camera/1");
  const open = (tab?: string) => {
    onLeave?.();
    go({ app: "hw", node: uid, ...(tab && { tab }) }, { link: true });
  };
  return (
    <>
      <button type="button" className="lk" onClick={() => open()}>
        {label ?? unit.name}
      </button>
      {isCamera && (
        <>
          {" "}
          <button
            type="button"
            className="lk"
            onClick={() => {
              open("rec");
              toast(t("rules.trace.archiveAt", { name: unit.name, time: at }));
            }}
          >
            {t("rules.trace.archive", { time: at })}
          </button>
        </>
      )}
    </>
  );
}
