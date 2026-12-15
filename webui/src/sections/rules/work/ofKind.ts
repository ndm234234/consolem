import type { UnitKind } from "../../../core/api/gen/contract.schemas";
import { same } from "../../../core/draft/draft";
import { asFields, defaults } from "../../../form/schema";

interface Work {
  kind: string;
  properties: Readonly<Record<string, unknown>>;
}
/** Другой вид: его умолчания. Своё значение остаётся, умолчание прежнего вида — нет. */
export function ofKind(kinds: readonly UnitKind[], { kind, properties }: Work, next: string) {
  const usual = (id: string) => defaults(asFields(kinds.find((k) => k.kind === id)?.schema));
  const was = usual(kind);
  // Пустое поле форма пишет как undefined: это не своё значение, если умолчания у него не было
  const own = Object.entries(properties).filter(([key, v]) => (key in was ? !same(v, was[key]) : v !== undefined));
  return { kind: next, properties: { ...usual(next), ...Object.fromEntries(own) } };
}
