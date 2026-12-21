import type { useT } from "../../../core/i18n/I18n";
import type { EventCameras } from "./useEventCameras";

/** Фраза о камерах объектов события; null — камера есть у всех, действует прежняя подсказка (прототип 177) */
export function eventCameraText(t: ReturnType<typeof useT>, cams: EventCameras | null): string | null {
  if (!cams || cams.withCamera >= cams.all) return null;
  return cams.withCamera === 0
    ? t("rules.target.eventCamerasNone")
    : t("rules.target.eventCamerasSome", { n: cams.withCamera, all: cams.all });
}
