import type { RuleTarget, RuleTrigger, Unit } from "../../../core/api/gen/contract.schemas";
import { withMatch } from "../model";
import { mergedTemplates, type Template } from "./unitSpec";

type Match = RuleTrigger["match"];

/** Системы, чьи шаблоны предлагает событие: цель — система — только она, иначе все. */
export function systemsFor(systems: readonly Unit[], target: RuleTarget | null): readonly Unit[] {
  const chosen = new Set(target?.include.flatMap((i) => (i.area === undefined ? [i.uid] : [])));
  const own = systems.filter((u) => chosen.has(u.uid));
  return own.length > 0 ? own : systems;
}

/**
 * Другой шаблон события. Детали прежнего шаблона и слово, которых у нового нет, из правила уходят: сервер
 * сравнивает их точно, и правило молча перестало бы срабатывать. known — шаблоны всех систем: прежний бывает чужим.
 */
export function withTemplate(
  match: Match,
  next: string,
  offers: ReadonlyMap<string, Template>,
  known: ReadonlyMap<string, Template>,
): Match {
  const was = typeof match["model"] === "string" ? known.get(match["model"]) : undefined;
  const fresh = offers.get(next);
  const kept = new Set(fresh?.eventParams.map((p) => p.key));
  const words = fresh ? fresh.events : [...offers.values()].flatMap((x) => x.events);
  const word = match["word"];
  const gone = [
    ...(was?.eventParams.map((p) => p.key) ?? []).filter((k) => !kept.has(k)),
    ...(typeof word === "string" && !words.includes(word) ? ["word"] : []),
  ];
  const cleared = gone.reduce((m, k) => withMatch(m, k, undefined), match);
  return withMatch(cleared, "model", next || undefined);
}

/** Другая цель события: шаблон и слово, которых у неё нет, уходят. Системы не прочитаны — ничего не трогаем. */
export function matchForTarget(match: Match, target: RuleTarget | null, systems: readonly Unit[]): Match {
  if (systems.length === 0) return match;
  const offers = mergedTemplates(systemsFor(systems, target));
  const model = typeof match["model"] === "string" ? match["model"] : "";
  if (model && offers.has(model)) return match;
  if (!model && typeof match["word"] !== "string") return match;
  return withTemplate(match, "", offers, mergedTemplates(systems));
}
