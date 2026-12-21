import type { OperationItemRequest, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { modelOf } from "../../../core/units/modelOf";
import { useNames } from "../../../form/RefField";
import { asFields } from "../../../form/schema";
import { useValueText } from "../../../form/useValueText";
import { useFolderNames } from "./useOwners";

/** Шаг плана словами и что ещё произойдёт. */
export interface CopyStep {
  text: string;
  after: string;
  /** Объект этот шаг не получит: причина. План считает его в «из», отчёт — пропущенным */
  skip?: string;
  /** Детекторы этого вида с другим именем у объекта */
  also?: string;
  /** Шаг только из пропусков («Не перейдут настройки детектора»): примечание — кому и почему */
  cut?: true;
}
/** Шаги копирования словами, как в плане выборки: «Режим записи «Всегда»», «Видео: разрешение, к/с». */
export function useCopySteps(source: Unit) {
  const t = useT();
  const { kinds } = useSystem();
  const valueText = useValueText();
  const folderName = useFolderNames();
  const { archiveId, replicaFrom } = source.properties;
  const names = useNames([archiveId, replicaFrom].filter((x) => typeof x === "string"));
  const fields = asFields(kinds.get(source.kind)?.schema).properties ?? {};
  const model = modelOf(source);
  return (items: readonly OperationItemRequest[], mine: readonly string[]): CopyStep[] => {
    const out: CopyStep[] = [];
    const step = (text: string, after = "") => out.push({ text, after });
    // Детекторы — шаги useDetectorCopy
    for (const { patch } of items) {
      if (!patch) continue;
      const p = patch.properties ?? {};
      if (p["archiveId"] !== undefined)
        step(
          typeof p["archiveId"] === "string"
            ? t("bulk.step.archive", { name: names.get(p["archiveId"]) ?? "" })
            : t("bulk.step.noArchive"),
          p["recordMode"] === "always" && !("preRecordSec" in p) ? t("bulk.after.archive") : "",
        );
      if (p["recordMode"] !== undefined)
        step(
          t("bulk.step.mode", {
            name:
              p["recordMode"] === "none" && p["archiveId"] !== null
                ? t("scam.byRule")
                : valueText(fields["recordMode"] ?? {}, p["recordMode"]),
          }),
        );
      // Вместе с режимом обычный источник не называем: встроенное хранилище, забирать всегда
      const usual = p["recordMode"] !== undefined;
      if (p["replicaFrom"] !== undefined && !(usual && p["replicaFrom"] === null))
        step(
          t("copy.step.from", {
            name: typeof p["replicaFrom"] === "string" ? (names.get(p["replicaFrom"]) ?? "") : t("cam.edge"),
          }),
        );
      if (p["replicaOnDemand"] !== undefined && !(usual && p["replicaOnDemand"] === false))
        step(t("copy.step.when", { when: t(p["replicaOnDemand"] ? "rec.when.demand" : "rec.when.always") }));
      if (typeof p["stream"] === "string")
        step(t("copy.step.stream", { name: p["stream"] === "main" ? t("cam.stream.main") : p["stream"] }));
      if (p["preRecordSec"] !== undefined) step(t("bulk.step.pre", { n: Number(p["preRecordSec"]) }));
      const video = (["res", "fps"] as const).filter((f) => f in p).map((f) => t(`bulk.step.${f}`));
      if (video.length)
        step(
          t("bulk.step.video", { list: video.join(", ") }),
          `${t("bulk.after.reopen")}; ${t("copy.after.model", { model })}`,
        );
      if (Array.isArray(p["overlayTexts"]))
        step(
          p["overlayTexts"].length ? t("copy.step.overlay", { n: p["overlayTexts"].length }) : t("copy.step.noOverlay"),
          t("copy.after.overlay"),
        );
      if (p["enabled"] !== undefined) step(t(p["enabled"] === false ? "bulk.disable" : "bulk.enable"));
      for (const folder of (patch.folders ?? []).filter((f) => !mine.includes(f)))
        step(t("bulk.step.addTo", { name: folderName(folder) }));
      if (p["login"] !== undefined) step(t("bulk.access"), t("bulk.after.reconnect"));
    }
    return out;
  };
}
