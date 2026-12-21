import { useT } from "../../../core/i18n/I18n";
import { useNames } from "../../../form/RefField";
import { modeName, rowsOf } from "./recording";

/** Дополнительные хранилища в плане: «NAS — Репликация, 60 дн.» */
export function ExtraArchivesValue({ value }: { value: unknown }) {
  const t = useT();
  const rows = rowsOf({ extraArchives: value }, { properties: {} });
  const names = useNames(rows.map((r) => r.archiveId));
  if (!rows.length) return "—";
  return rows.map((r) => (
    <div key={r.archiveId}>
      {[
        `${names.get(r.archiveId) ?? r.archiveId} — ${t(modeName(r.recordMode))}`,
        r.stream,
        r.replicaFrom && t("rec.plan.from", { name: names.get(r.replicaFrom) ?? r.replicaFrom }),
        r.replicaOnDemand && t("rec.when.demand"),
        r.retentionDays !== undefined && t("rec.plan.retention", { n: r.retentionDays }),
        r.minDepthDays !== undefined && t("rec.plan.minDepth", { n: r.minDepthDays }),
        r.preRecordSec !== undefined && t("rec.plan.preRecord", { n: r.preRecordSec }),
        r.labels?.join(", "),
      ]
        .filter(Boolean)
        .join(", ")}
    </div>
  ));
}
