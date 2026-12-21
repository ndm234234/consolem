import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { csv, saveCsv } from "../../ui/csv";
import { toast } from "../../ui/toasts";
import { useArchives, type Selected } from "./useSelected";

/** Выборка файлом CSV. */
export function useCsv({ units, items }: Selected) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const archives = new Map(useArchives().map((a) => [a.uid, a.name]));
  const byId = new Map(items.map((i) => [i.node.id, i]));
  const word = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
  const mode = ({ kind, properties }: Unit) => {
    const code = word(properties["recordMode"]);
    if (code === "none" && properties["archiveId"]) return t("scam.byRule");
    const labels = (kinds.get(kind)?.schema as { properties?: Record<string, { "x-enum-labels"?: object }> })
      .properties?.["recordMode"]?.["x-enum-labels"] as Record<string, Parameters<typeof text>[0]> | undefined;
    return text(labels?.[code]) || code;
  };
  return () => {
    const head = (
      ["name", "short", "kindName", "ip", "vendor", "model", "server", "archive", "mode", "enabled"] as const
    ).map((c) => t(`bulk.csv.${c}`));
    const rows = units.map((u) => {
      const p = u.properties;
      const item = byId.get(u.uid);
      return [
        u.name,
        word(p["short"]),
        item?.kindName ?? "",
        word(p["ip"]),
        word(p["vendor"]),
        word(p["model"]),
        item?.server ?? "",
        archives.get(word(p["archiveId"])) ?? "",
        mode(u),
        t(p["enabled"] === false ? "common.no" : "common.yes"),
      ];
    });
    saveCsv(`${t("bulk.csv.file")}-${units.length}.csv`, csv([head, ...rows], ";"));
    toast(t("bulk.csv.done", { n: units.length }));
  };
}
