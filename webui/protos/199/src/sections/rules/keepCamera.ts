import type { RuleTarget } from "../../core/api/gen/contract.schemas";
import { keepArchive } from "./archives";
import { without } from "./model";

type Values = Readonly<Record<string, unknown>>;
/** Действия, где выбирают архив камеры цели */
const WITH_ARCHIVE = new Set(["record", "scan", "replicate", "export"]);
export const PLACE = ["lat", "lon", "zoom"] as const;

/** Параметры после выбора других камер: чужой архив и обход прежней камеры уходят (пункты F277 и F276). */
export function paramsForCameras(
  action: string,
  params: Values,
  archives: readonly string[] | null,
): { values: Record<string, unknown>; lost: string } {
  // Код обхода у другой камеры называет другой обход
  const { tour } = params;
  if (action === "ptz.tour") return { values: without(params, "tour"), lost: typeof tour === "string" ? tour : "" };
  return WITH_ARCHIVE.has(action) ? keepArchive(params, "archive", archives) : { values: { ...params }, lost: "" };
}
/** Та же цель, что и была */
export const sameTarget = (a: RuleTarget | null, b: RuleTarget | null) => JSON.stringify(a) === JSON.stringify(b);
/** Положение есть только у карты местности: у плана его задать нельзя. */
export const valuesForMap = (values: Record<string, unknown>, mapType: unknown) =>
  mapType === "plan" ? without(values, ...PLACE) : values;
