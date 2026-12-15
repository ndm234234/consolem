import { isRecord } from "../../core/draft/draft";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../../form/schema";

/** Вид детектора словами; вид вне перечня называет аналитика или шаблон камеры. */
export function useDetectorType(camera: Unit) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  return ({ kind, properties }: Unit): string => {
    const fields = asFields(kinds.get(kind)?.schema).properties;
    const label = (name: string) => {
      const code = properties[name];
      return typeof code === "string" ? text(fields?.[name]?.["x-enum-labels"]?.[code]) || code : "";
    };
    if (properties["detectorKind"] !== "other") return label("detectorKind");
    const options = camera.properties["detectorOptions"];
    const option: unknown = Array.isArray(options)
      ? options.find((o: unknown) => isRecord(o) && o["template"] === properties["template"])
      : null;
    const byTemplate = isRecord(option) && typeof option["name"] === "string" ? option["name"] : "";
    return label("analyticsKind") || byTemplate || t("cam.det.other");
  };
}
