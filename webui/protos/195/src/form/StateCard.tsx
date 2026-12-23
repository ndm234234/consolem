import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import type { FieldSchema } from "./schema";
import { useFieldText } from "./useFieldText";
import { useValueText } from "./useValueText";

/** Наблюдаемое состояние: только просмотр. */
export function StateCard({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const { link, observed, conditions } = unit.status ?? {};
  const rows: [key: string, label: string, value: string][] = [];
  if (link) rows.push(["link", t("card.link"), t(`card.link.${link}`)]);
  for (const [key, value] of Object.entries(observed ?? {})) {
    const field = schema.properties?.[key] ?? {};
    rows.push([key, fieldText.label(key, field), valueText(field, value)]);
  }
  for (const { type, status, message } of conditions ?? []) {
    const label = type === "Applied" ? t("card.applied") : type;
    rows.push([
      `c:${type}`,
      label,
      message ?? (status === "unknown" ? "—" : t(status === "true" ? "common.yes" : "common.no")),
    ]);
  }
  if (!rows.length) return null;
  return (
    <section className="card">
      <div className="ch">{t("card.state")}</div>
      <div className="cb">
        {rows.map(([key, label, value]) => (
          <div className="ln" key={key}>
            <span className="sub">{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
    </section>
  );
}
