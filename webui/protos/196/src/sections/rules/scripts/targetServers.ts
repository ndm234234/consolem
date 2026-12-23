import type { RuleTarget } from "../../../core/api/gen/contract.schemas";
import type { RuleWords } from "../words";

/** Серверы, которые выбраны в действии. null — заранее неизвестны: область или устройство из события. */
export function targetServers(target: RuleTarget | null, words: Pick<RuleWords, "units">): readonly string[] | null {
  if (!target) return [];
  if (target.fromEvent || target.include.some((i) => i.area !== undefined)) return null;
  return target.include.map((i) => i.uid).filter((uid) => words.units.get(uid)?.kind === "server");
}
