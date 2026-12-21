import type { RuleContent, RuleRunWork, RuleTrigger } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useWord } from "../../core/i18n/useWord";
import { useSystem } from "../../core/kinds/SystemProvider";
import { eventOf, healthOf, stepCode, systemKey } from "./catalog";
import { allSteps, isControl, isEmptyTarget, isUnitStep, plain, type SystemStep, type UnitStep } from "./model";
import { useTemplates } from "./editor/useTemplates";
import { eventNameOf } from "./editor/unitSpec";
import { isTask } from "./work/flow";
import type { RuleWords } from "./words";

const LONG = 45;
/** Имя нового правила по тому, что в нём выбрано: «Дверь: вход → реле». */
export function useAutoName(words: RuleWords) {
  const t = useT();
  const word = useWord();
  const text = useText();
  const { kinds } = useSystem();
  const templates = useTemplates();
  /** Группа события для имени: подгруппы «Работоспособности» — одна группа */
  const groupOf = (x: RuleTrigger) => {
    const o = eventOf(words.events, x);
    if (!o) return x.event;
    return healthOf(o) ? t("rules.evg.health") : text(o.group);
  };
  return (c: RuleContent): string => {
    const acts = allSteps(c.steps).filter((s): s is UnitStep | SystemStep | RuleRunWork => !isControl(s) || isTask(s));
    const trigger = c.start === "event" ? c.triggers[0] : undefined;
    const [act] = acts;
    const unit = act && isUnitStep(act) && !isEmptyTarget(act.target) ? act : undefined;
    const actOn = unit ? words.target(unit.target, words.actionKinds(unit.action)) : "";
    const event = trigger && !isEmptyTarget(trigger.target) ? trigger : undefined;
    const eventOn = event ? words.target(event.target, words.eventKinds(event)) : "";
    // Событий несколько — имя по их группе и числу: «Работоспособность системы (10) → письмо»; область не пишется,
    // у каждого события она своя (прототип 151). Имя не берёт устройство первого события
    const many = !!trigger && c.triggers.length > 1;
    const anyOn = many && c.triggers.some((x) => !isEmptyTarget(x.target));
    if (c.start === "event" ? !(event || anyOn) : !actOn && !(act && !isUnitStep(act))) return t("rules.newName");
    const input = event?.match["value"];
    // Событие единицы СКУД: подпись выбранного слова, нет слова — имя шаблона, нет шаблона — «событие» (прототип 177)
    const unitWhat = (x: RuleTrigger) => {
      const template = templates.get(plain(x.match["model"]));
      const w = plain(x.match["word"]);
      const namer = template ?? [...templates.values()].find((o) => o.eventNames[w]);
      return w ? eventNameOf(namer, w) : (template?.name ?? t("rules.auto.unit"));
    };
    const what =
      event &&
      (event.event === "unit"
        ? unitWhat(event)
        : event.event === "io.input" && typeof input === "string"
          ? words.event(event).split(" · ").at(-1)
          : word(`rules.auto.${event.event}`, words.event({ ...event, match: {} })));
    const groups = new Set(many ? c.triggers.map((x) => groupOf(x)) : []);
    const head = many
      ? groups.size === 1
        ? `${[...groups][0]} (${c.triggers.length})`
        : t("rules.evp.count", { n: c.triggers.length })
      : event
        ? `${eventOn}: ${what}`
        : t(`rules.start.${c.start}`);
    const key = act && (isTask(act) ? "runWork" : isUnitStep(act) ? act.action : systemKey(act));
    // Команда единицы СКУД называет себя: «Открыть»; операция не выбрана — «команда»
    const unitCommand = !!act && isUnitStep(act) && act.action === "unit";
    const did =
      act && key
        ? isTask(act)
          ? words.step(act)
          : unitCommand
            ? plain(act.params["operation"])
              ? words.actionHead(act)
              : t("rules.auto.unitCommand")
            : word(`rules.auto.${stepCode(kinds, key)}`, words.actionHead(act))
        : "";
    const tail =
      key === "output"
        ? actOn || did
        : unitCommand && unit?.target?.fromEvent
          ? did
          : actOn && actOn !== eventOn
            ? `${did} ${actOn}`
            : did;
    const more = (many ? 0 : Math.max(0, c.triggers.length - 1)) + Math.max(0, acts.length - 1);
    const end = more ? ` +${more}` : "";
    const name = `${head} → ${tail}`;
    return (name.length + end.length > LONG ? `${name.slice(0, LONG - 1 - end.length)}…` : name) + end;
  };
}
