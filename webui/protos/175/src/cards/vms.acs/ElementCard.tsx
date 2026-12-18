import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useId } from "react";
import type { ActionDescriptor, Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useFieldText } from "../../form/useFieldText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { ChildList } from "../../form/ChildList";
import { useRunAction } from "../../form/Commands";
import { RulesCard } from "../../form/rules/RulesCard";
import { ReadOnly, UnitCard } from "../../form/UnitCard";
import { useChildren } from "../../form/useChildren";
import { useUnitSchema } from "../../form/useUnitSchema";
import { Button } from "../../ui/Button";

/** Шаблон подобъекта: его знает контроллер. */
interface Template {
  model: string;
  type: string;
  name?: string;
  properties?: TemplateOption[];
}
interface TemplateOption {
  key: string;
  options?: string[];
  default?: string | number;
}

/** Датчик, замок, шлейф или реле СКУД. */
export function ElementCard({ unit }: { unit: Unit }) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const schema = useUnitSchema(unit);
  const kids = useChildren(unit.uid);
  const template = useTemplate(unit);
  if (!schema) return null;
  const { model } = unit.properties;
  return (
    <>
      <UnitCard
        unit={unit}
        schema={schema}
        title={text(kinds.get(unit.kind)?.label) || unit.kind}
        fields={["name", "path"]}
        labels={{ path: t("acs.address") }}
        more={
          <ReadOnly label={t("acs.template")} value={template?.name ?? (typeof model === "string" ? model : "—")} />
        }
      >
        {template?.properties?.length ? (
          <div className="g" style={{ marginBlockStart: 10 }}>
            {template.properties.map((p) => (
              <Option key={p.key} unit={unit} option={p} />
            ))}
          </div>
        ) : null}
        <Operations unit={unit} />
      </UnitCard>
      <ChildList title={t("kids.tab")} list={kids} empty={t("kids.none")} />
      {/* Правила — у входа и у реле: его включает действие правила, как в старой */}
      {(unit.kind === "relay" || kinds.get(unit.kind)?.events?.some((e) => e.id === "io.input")) && (
        <RulesCard unit={unit} />
      )}
    </>
  );
}

function useTemplate({ uid, kind, parentId, properties }: Unit): Template | undefined {
  const { data } = useQuery({
    queryKey: ["unit", uid, "templates"],
    queryFn: ({ client }) => templatesOf(client, parentId),
  });
  return data?.find((x) => x.model === properties["model"] && x.type === kind);
}
/** Список держит корневой контроллер, подобъект может лежать глубже. */
async function templatesOf(client: QueryClient, uid: string | null): Promise<Template[]> {
  if (uid === null) return [];
  const { properties, parentId } = await client.query(unitQuery(uid));
  const own = properties["unitOptions"];
  return Array.isArray(own) ? (own as Template[]) : templatesOf(client, parentId);
}

function Option({ unit, option }: { unit: Unit; option: TemplateOption }) {
  const id = useId();
  const { can } = useSystem();
  const fieldText = useFieldText();
  const { key, options } = option;
  const path = ["properties", "properties", key];
  const own = useDrafts((s) => shown(unit, s.drafts[unit.uid], path)) as TemplateOption["default"];
  const common = { id, value: own ?? option.default ?? options?.[0] ?? "", disabled: !can("patchUnit") };
  return (
    <div>
      <label htmlFor={id}>{fieldText.label(key, undefined)}</label>
      {options ? (
        <select {...common} onChange={(e) => editUnit(unit, path, e.target.value)}>
          {options.map((x) => (
            <option key={x} value={x}>
              {fieldText.value({}, x)}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...common}
          type="number"
          onChange={(e) => editUnit(unit, path, e.target.value === "" ? undefined : Number(e.target.value))}
        />
      )}
    </div>
  );
}

/** Команды подобъекта: проверить настройку. */
function Operations({ unit }: { unit: Unit }) {
  const t = useT();
  const text = useText();
  const { kinds, can } = useSystem();
  const run = useRunAction(unit);
  const codes = unit.properties["operations"];
  if (!can("runUnitAction") || !Array.isArray(codes) || !codes.length) return null;
  const actionOf = (id: string): ActionDescriptor =>
    kinds.get(unit.kind)?.actions?.find((a) => a.id === id) ?? {
      id,
      label: { text: id === "on" || id === "off" ? t(`acs.op.${id}`) : id },
      execution: "instant",
    };
  const offline = unit.status?.link === "offline";
  return (
    <>
      <p className="sub">{t("acs.ops")}</p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {codes.map(String).map((id) => {
          const action = actionOf(id);
          return (
            <Button
              key={id}
              small
              disabled={offline}
              title={offline ? t("acs.offline") : undefined}
              onClick={() => void run(action, {})}
            >
              {text(action.label)}
            </Button>
          );
        })}
      </div>
    </>
  );
}
