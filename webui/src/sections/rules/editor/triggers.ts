import type { RuleContent, RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { newTrigger, type EventOption } from "../catalog";
import { markedKinds, ptzOnly } from "../kindMarks";
import { withTriggers } from "../model";

/**
 * Новое событие берёт «Весь домен», который уже выбран у событий правила, как «Где» окна «Несколько событий…» (1d11cd74).
 * Событию поворотной камеры домен не ставим: есть ли в нём поворотные камеры, знает только сервер.
 */
export function sameDomain(c: RuleContent, o: EventOption): RuleTrigger {
  const made = newTrigger(o);
  const areas = new Set(
    c.triggers.map((x) => {
      const only = x.target?.include.length === 1 && !x.target.exclude.length ? x.target.include[0] : undefined;
      return only?.area === "domain" ? only.uid : "";
    }),
  );
  const [uid] = [...areas];
  if (areas.size !== 1 || !uid || ptzOnly(markedKinds(o.event.id, o.kinds))) return made;
  return { ...made, target: { include: [{ area: "domain", uid }], exclude: [], gone: [], fromEvent: false } };
}
/** Второе событие обычно значит «или». */
export function addTrigger(c: RuleContent, made: RuleTrigger, canAny: boolean): RuleContent {
  const both = c.triggers.length === 1 && !c.windowSec && canAny;
  return withTriggers({ ...c, ...(both && { whenLogic: "any" }) }, [...c.triggers, made]);
}
export function dropTrigger(c: RuleContent, i: number): RuleContent {
  const left = c.triggers.toSpliced(i, 1);
  // У одного события связки нет: поле уходит из правила, как в старой консоли (по умолчанию — all)
  const alone = { ...c };
  if (left.length < 2) Reflect.deleteProperty(alone, "whenLogic");
  return withTriggers(alone, left);
}
