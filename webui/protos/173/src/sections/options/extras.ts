import type { ComponentType } from "react";
import { TwoFactorUsersButton } from "./TwoFactorUsersButton";
import { WatermarkPreviewButton } from "./WatermarkPreviewButton";

/** Кнопка рядом с полем опции: id опции → кнопка со своим окном. */
export const EXTRAS: Readonly<Record<string, ComponentType>> = {
  "sec.2fa": TwoFactorUsersButton,
  "sec.watermark": WatermarkPreviewButton,
};
