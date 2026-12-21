import { Card } from "../../ui/Card";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useTypeText } from "../../form/detectors/useTypeText";
import { useFieldText } from "../../form/useFieldText";
import { useUnitSchema } from "../../form/useUnitSchema";
import { BaseName } from "../../form/BaseName";
import { schemaTabs } from "../../form/SchemaCard";
import { UnitField } from "../../form/SchemaFields";
import { asFields, entries, type FieldSchema } from "../../form/schema";
import { Button } from "../../ui/Button";
import { DetectorActions } from "./actions/DetectorActions";

// Вид детектора задаёт схему формы: его меняют в настройке
const KIND_FIELDS = new Set(["detectorKind", "analyticsKind"]);

interface Props {
  unit: Unit;
  schema: FieldSchema;
  tab: string;
  onBack: () => void;
}

/** «Все параметры» детектора, как в старой: свойства этого детектора по его схеме, имя и вид — только для просмотра. */
export function DetectorAll({ unit, schema, tab, onBack }: Props) {
  const t = useT();
  const text = useText();
  const { kinds, can } = useSystem();
  const fieldText = useFieldText();
  const type = useTypeText()(unit);
  const kind = kinds.get(unit.kind);
  const locked = !kind || !can("patchUnit");
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const tabs = schemaTabs(schema);
  const current = tabs.find((x) => x.id === tab) ?? tabs[0];
  const first = current === tabs[0];
  const shownFields = entries(schema);
  const all = Object.keys(asFields(kind?.schema).properties ?? {}).length;
  const empty = (v: unknown) =>
    v === undefined ||
    v === null ||
    v === "" ||
    (Array.isArray(v) && !v.length) ||
    (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
  const valueOf = (name: string) => shown(unit, draft, ["properties", name]);
  const missing = shownFields.filter(([name, p]) => p["x-ui-manual"] === true && empty(valueOf(name)));
  return (
    <>
      <div className="nt base-head">
        <span>
          {t("det.all.note")}
          {first && ` ${t("det.all.sheet")}`}
        </span>
        <Button small onClick={onBack}>
          {t("det.all.back")}
        </Button>
      </div>
      {first && (
        <p className="sub det-sheet-lead">
          {t("det.all.lead", { kind: type, n: shownFields.length, all })}
          {missing.length > 0 &&
            ` ${t("det.all.missing", { names: missing.map(([name, p]) => `«${fieldText.label(name, p)}»`).join(", ") })}`}
        </p>
      )}
      {current?.groups.map(({ label, fields }, i) => (
        <Card
          key={label?.key ?? label?.text ?? ""}
          id={label?.key ?? label?.text ?? "params"}
          title={text(label ?? undefined) || t("card.params")}
        >
          <div className="g g-form">
            {i === 0 && first && <BaseName unit={unit} />}
            {fields.map(([name, p]) => (
              <UnitField
                key={name}
                unit={unit}
                parent={schema}
                path={["properties", name]}
                schema={p}
                locked={locked || KIND_FIELDS.has(name)}
                described
                emptyIsUsual
                hint={
                  KIND_FIELDS.has(name) ? (
                    <small className="sub">{t("det.all.kindNote")}</small>
                  ) : (
                    p["x-ui-manual"] === true &&
                    empty(valueOf(name)) && <small className="sub sf-manual">{t("det.all.manual")}</small>
                  )
                }
              />
            ))}
          </div>
        </Card>
      ))}
    </>
  );
}

/** «Все параметры» детектора из меню «Ещё». */
export function DetectorAllCard({ unit, tab, onBack }: Omit<Props, "schema">) {
  const schema = useUnitSchema(unit);
  return (
    schema && (
      <>
        <DetectorAll unit={unit} schema={schema} tab={tab} onBack={onBack} />
        <DetectorActions key={unit.uid} unit={unit} />
      </>
    )
  );
}
