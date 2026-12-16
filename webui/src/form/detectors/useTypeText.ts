import type { Unit } from "../../core/api/gen/contract.schemas";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../schema";

/** Вид детектора словами. */
export function useTypeText() {
  const text = useText();
  const { kinds } = useSystem();
  return (unit: Pick<Unit, "kind" | "properties">, field = "detectorKind"): string => {
    const fields = asFields(kinds.get(unit.kind)?.schema).properties;
    const label = (name: string) => {
      const code = unit.properties[name];
      return typeof code === "string" ? text(fields?.[name]?.["x-enum-labels"]?.[code]) || code : "";
    };
    return (unit.properties[field] === "other" && label("analyticsKind")) || label(field);
  };
}
