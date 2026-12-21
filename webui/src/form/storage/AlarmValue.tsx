import { useT } from "../../core/i18n/I18n";
import type { PlanValueProps } from "../../core/kinds/card";
import { useNames } from "../RefField";

/** Архив тревог в плане: имя хранилища; значения нет — «Как основной», как в поле. */
export function AlarmValue({ value }: PlanValueProps) {
  const t = useT();
  const uid = typeof value === "string" && value !== "" ? value : null;
  const names = useNames(uid === null ? [] : [uid]);
  return uid === null ? t("rec.alarm.main") : (names.get(uid) ?? uid);
}
