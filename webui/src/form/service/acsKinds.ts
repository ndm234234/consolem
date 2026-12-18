import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";

const KINDS = ["acfa", "acfa_sensor", "acfa_lock", "acfa_fence", "acfa_zone", "acfa_zonegroup", "relay"] as const;
const isKnown = (kind: string): kind is (typeof KINDS)[number] => KINDS.some((k) => k === kind);

/** Единицы СКУД: что создают и под чем. */
export function useAcsKinds() {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  return {
    list: KINDS.filter((k) => kinds.get(k)?.capabilities?.includes("create")),
    label: (kind: string) => (isKnown(kind) ? t(`acs.kind.${kind}`) : kind),
    about: (kind: string) => (isKnown(kind) ? t(`acs.about.${kind}`) : ""),
    /** Под чем создают единицу */
    parents: (kind: string) => (kinds.get(kind)?.createParents ?? []).filter((p) => p !== null),
    kindText: (kind: string) => text(kinds.get(kind)?.label) || kind,
  };
}
