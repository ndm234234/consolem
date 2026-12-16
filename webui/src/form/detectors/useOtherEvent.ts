import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useTypeText } from "./useTypeText";

/** Событие other словами — видом детектора: «Детектор: движение…», а не «Детектор: другой вид». */
export function useOtherEvent() {
  const t = useT();
  const typeText = useTypeText();
  /** Имя вида уже называет детектор («Составной детектор») — слово не повторяем */
  const named = (kind: string) =>
    kind.toLocaleLowerCase().includes(t("det.event.word"))
      ? kind
      : t("det.event.kind", { kind: kind.charAt(0).toLocaleLowerCase() + kind.slice(1) });
  return {
    named,
    /** Событие этого детектора; undefined — вид неизвестен */
    of: (detector: Pick<Unit, "kind" | "properties"> | undefined): string | undefined =>
      detector?.properties["detectorKind"] === "other" && typeof detector.properties["analyticsKind"] === "string"
        ? named(typeText(detector))
        : undefined,
  };
}
