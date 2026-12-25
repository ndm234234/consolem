import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useId } from "react";
import type { ActionDescriptor, Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useFieldText } from "../../form/useFieldText";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { ChildList } from "../../form/ChildList";
import { useRunAction } from "../../form/Commands";
import { RulesCard } from "../../form/rules/RulesCard";
import { RefMulti, RefSelect } from "../../form/service/RefPick";
import { READERS, rightDenial, ruleOf, useCandidates, ZONES } from "../../form/service/acsScope";
import { Cameras } from "./Cameras";
import { ReadOnly, UnitCard } from "../../form/UnitCard";
import { useChildren } from "../../form/useChildren";
import { useUnitSchema } from "../../form/useUnitSchema";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { asFields } from "../../form/schema";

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
  /** Подпись настройки */
  name?: string;
  /** Настройка выбирает объекты той же системы */
  ref?: unknown;
  multiple?: boolean;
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
      {(unit.kind === "acfa_zone" || unit.kind === "acfa_zonegroup") && <Members unit={unit} />}
      <Cameras unit={unit} />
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
  const system = useSystem();
  const fieldText = useFieldText();
  const { key, options } = option;
  const path = ["properties", "properties", key];
  const own = useDrafts((s) => shown(unit, s.drafts[unit.uid], path)) as TemplateOption["default"];
  if (option.ref) return <RefOption unit={unit} option={option} path={path} />;
  const common = {
    id,
    value: own ?? option.default ?? options?.[0] ?? "",
    disabled: !canEditField(system, unit, "properties"),
  };
  return (
    <div>
      <label htmlFor={id}>{option.name ?? fieldText.label(key, undefined)}</label>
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

/** Настройка шаблона, которая выбирает другие объекты системы: у шаблона двери — считыватели входа и выхода. */
function RefOption({ unit, option, path }: { unit: Unit; option: TemplateOption; path: string[] }) {
  const system = useSystem();
  const list = useCandidates(unit.parentId, ruleOf(option.ref), unit.uid);
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], path));
  const label = option.name ?? option.key;
  const client = useQueryClient();
  const chosen = typeof value === "string" ? value : uids(value).join(",");
  // План называет объекты по именам из кэша: выбранные читаются заранее
  useEffect(() => {
    for (const uid of chosen.split(",")) if (uid) void client.query(unitQuery(uid)).catch(() => undefined);
  }, [chosen, client]);
  const locked = !canEditField(system, unit, "properties") || rightDenial(unit) !== undefined;
  // У настройки шаблона предела нет: выбрать можно всех кандидатов
  const max = list?.length ?? 0;
  return option.multiple ? (
    <RefMulti
      label={label}
      value={uids(value)}
      list={list}
      max={Math.max(max, uids(value).length)}
      disabled={locked}
      onChange={(next) => editUnit(unit, path, next)}
    />
  ) : (
    <RefSelect
      label={label}
      value={typeof value === "string" ? value : ""}
      list={list}
      disabled={locked}
      onChange={(uid) => editUnit(unit, path, uid === "" ? undefined : uid)}
    />
  );
}

const uids = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);

/** Считыватели зоны и зоны группы: объекты той же системы СКУД. */
function Members({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { kinds } = system;
  const zone = unit.kind === "acfa_zone";
  const name = zone ? "readers" : "zones";
  const path = ["properties", name];
  const max = asFields(kinds.get(unit.kind)?.schema).properties?.[name]?.maxItems;
  const list = useCandidates(unit.parentId, zone ? READERS : ZONES, unit.uid);
  const value = uids(useDrafts((s) => shown(unit, s.drafts[unit.uid], path)));
  if (max === undefined) return null;
  return (
    <Card title={t(zone ? "acs.zone.title" : "acs.group.title")}>
      <RefMulti
        label={t(zone ? "acs.readers" : "acs.zones")}
        value={value}
        list={list}
        max={max}
        disabled={!canEditField(system, unit, name) || rightDenial(unit) !== undefined}
        onChange={(next) => editUnit(unit, path, next)}
      />
    </Card>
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
