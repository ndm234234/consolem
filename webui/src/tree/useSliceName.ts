import { useT } from "../core/i18n/I18n";
import type { MessageKey } from "../core/i18n/languages";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import type { KnownSlice } from "../core/kinds/system";

const LABEL: Record<KnownSlice, MessageKey> = {
  all: "tree.slice.all",
  cam: "tree.slice.cam",
  acfa: "tree.slice.acfa",
  srv: "tree.slice.srv",
  arch: "tree.slice.arch",
  det: "tree.slice.det",
};
const isKnown = (id: string): id is KnownSlice => id in LABEL;

/** Название среза: своё, а у раскладки системы — её подпись. */
export function useSliceName(): (id: string) => string {
  const t = useT();
  const text = useText();
  const { layouts } = useSystem();
  return (id) => (isKnown(id) ? t(LABEL[id]) : text(layouts.find((l) => `lay:${l.id}` === id)?.label));
}
