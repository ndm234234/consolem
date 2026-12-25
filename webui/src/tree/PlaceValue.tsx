import { useT } from "../core/i18n/I18n";
import type { PlanValueProps } from "../core/kinds/card";
import { useAllFolders } from "./useAllFolders";

/** Место папки в плане: путь папки, в которой она лежит, или корень домена. */
export function PlaceValue({ value }: PlanValueProps) {
  const t = useT();
  const { all } = useAllFolders();
  if (typeof value !== "string") return t("plan.place.root");
  return all?.find((f) => f.uid === value)?.name ?? value;
}
