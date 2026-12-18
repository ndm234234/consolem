import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../schema";
import { READERS, useCandidates, ZONES, type RefRule } from "./acsScope";

/** Поле нового объекта: имя в properties и кого предлагает. Кандидаты — из той же системы СКУД. */
const RULES: Readonly<Record<string, { name: string; rule: RefRule }>> = {
  acfa_zone: { name: "readers", rule: READERS },
  acfa_zonegroup: { name: "zones", rule: ZONES },
};

/** Поле «Считыватели» или «Зоны» нового объекта; у других видов — undefined. Предел берёт из схемы вида. */
export function useAcsMembers(kind: string, parent: string | null) {
  const t = useT();
  const { kinds } = useSystem();
  const own = RULES[kind];
  const list = useCandidates(parent, own?.rule, "");
  const max = asFields(kinds.get(kind)?.schema).properties?.[own?.name ?? ""]?.maxItems;
  if (!own || max === undefined) return undefined;
  return {
    name: own.name,
    label: t(own.name === "readers" ? "acs.readers" : "acs.zones"),
    list,
    max,
    value: (values: Readonly<Record<string, unknown>>): string[] => {
      const x = values[own.name];
      return Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : [];
    },
  };
}
