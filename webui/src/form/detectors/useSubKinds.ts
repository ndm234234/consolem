import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../schema";

/** Виды поддетекторов из схемы вида с профилем vms.subdetector/1: коды и имена. */
export function useSubKinds() {
  const text = useText();
  const { kinds } = useSystem();
  const kind = [...kinds.values()].find((k) => k.implements?.includes("vms.subdetector/1") === true);
  const field = asFields(kind?.schema).properties?.["subdetectorKind"];
  const all = (field?.enum ?? []).map(String);
  return { all, name: (code: string) => text(field?.["x-enum-labels"]?.[code]) || code };
}
