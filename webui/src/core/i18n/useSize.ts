import { useIntl } from "react-intl";
import { useT } from "./I18n";

const MB = 1024 * 1024;

/** Размер файла словами. */
export function useSize() {
  const t = useT();
  const intl = useIntl();
  return (bytes: number) =>
    bytes < MB
      ? t("files.kb", { n: Math.max(1, Math.round(bytes / 1024)) })
      : intl.formatNumber(bytes / MB, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 });
}
