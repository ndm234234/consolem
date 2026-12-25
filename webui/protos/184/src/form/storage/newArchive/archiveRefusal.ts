import type { Problem, UnitCreate } from "../../../core/api/gen/contract.schemas";
import type { useT } from "../../../core/i18n/I18n";
import type { useSizeText } from "../size";

/** Берём только известные поля из отправленного запроса. В свойствах тома могут быть ключи и пароли. */
export function archiveRefusal(
  t: ReturnType<typeof useT>,
  size: ReturnType<typeof useSizeText>,
  item: UnitCreate,
  failure: Pick<Problem, "code" | "field" | "params" | "errors">,
) {
  const error = failure.errors?.[0] ?? failure;
  const field = (error.field ?? failure.field)?.replace(/^\/items\/0\//, "/");
  const reason = error.params?.["reason"] ?? failure.params?.["reason"];
  if (field === "/name" && error.code === "NAME_TAKEN") return t("anew.reject.taken", { name: item.name });
  if (error.code === "NOT_SUPPORTED" && field === "/properties/retentionDays" && item.properties["retentionDays"] === 0)
    return t("anew.reject.unlimited");
  if (error.code !== "VALIDATION_FAILED") return null;
  if (field === "/name") {
    if (reason === "reservedName") return t("anew.reject.reserved", { name: item.name });
    if (reason === "invalidName") return t("anew.reject.name", { name: item.name });
  }
  if (reason === "positiveInteger") {
    if (field === "/properties/retentionDays") {
      const days = item.properties["retentionDays"];
      return t("anew.reject.positive", { field: t("arc.days"), value: typeof days === "number" ? days : "—" });
    }
    if (field === "/children/0/properties/sizeBytes")
      return t("anew.reject.positive", {
        field: t("stor.size"),
        value: size(item.children?.[0]?.properties["sizeBytes"]),
      });
  }
  if (field === "/parentId" && reason === "visibleServer") return t("anew.reject.server");
  if (reason === "firstDisk") return t("anew.reject.firstDisk");
  if (reason === "diskLocation") {
    const disk = item.children?.[0]?.properties;
    const value =
      field === "/children/0/properties/file"
        ? disk?.["file"]
        : field === "/children/0/properties/dir"
          ? disk?.["dir"]
          : null;
    // URL может содержать имя пользователя, пароль и ключи в параметрах.
    if (typeof value === "string" && value.includes("://")) return t("anew.reject.url");
    return t("anew.reject.location");
  }
  if (reason === "localDisk" && field === "/properties/encrypted") return t("anew.reject.encrypted");
  if (reason === "localDisk" && field === "/properties/provider") return t("anew.reject.provider");
  if (reason === "enum" && field === "/properties/storage") return t("anew.reject.storage");
  if (reason === "enum" && field === "/children/0/properties/mode") return t("anew.reject.mode");
  return null;
}
