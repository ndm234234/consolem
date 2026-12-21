import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import { BaseName } from "./BaseName";
import { useBeyondProfile } from "./beyondProfile";
import { schemaTabs } from "./SchemaCard";
import type { FieldSchema } from "./schema";
import { UnitField } from "./SchemaFields";
import { Card } from "../ui/Card";

interface Props {
  unit: Unit;
  schema: FieldSchema;
  tab: string;
}

/**
 * «Все параметры» объекта со своей карточкой, как в старой: все свойства вида по схеме, имя только для просмотра,
 * свойства сверх профиля отмечены. Команд, состояния и вида над полями нет: они в настройке.
 */
export function BaseCard({ unit, schema, tab }: Props) {
  const t = useT();
  const text = useText();
  const { kinds, can } = useSystem();
  const beyond = useBeyondProfile(unit.kind);
  const locked = !kinds.get(unit.kind) || !can("patchUnit");
  const tabs = schemaTabs(schema);
  const current = tabs.find((x) => x.id === tab) ?? tabs[0];
  if (!current) return null;
  const first = current === tabs[0];
  return current.groups.map(({ label, fields }, i) => {
    const lead = i === 0 && first;
    return (
      <Card
        key={label?.key ?? label?.text ?? ""}
        id={label?.key ?? label?.text ?? "params"}
        title={text(label ?? undefined) || t("card.params")}
      >
        <div className="g g-form">
          {lead && <BaseName unit={unit} />}
          {fields.map(([name, p]) => (
            <UnitField
              key={name}
              unit={unit}
              parent={schema}
              path={["properties", name]}
              schema={p}
              locked={locked}
              emptyIsUsual
              hint={beyond.has(name) && <small className="sub">{t("page.beyond")}</small>}
            />
          ))}
          {!lead && !fields.length && <span className="sub">{t("card.noFields")}</span>}
        </div>
      </Card>
    );
  });
}
