import { BaseName } from "./BaseName";
import { NameField } from "./NameField";
import type { ReactNode } from "react";
import type { Unit, UnitKind } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { isPlugin } from "../core/kinds/plugin";
import { useSystem } from "../core/kinds/SystemProvider";
import { PluginLink } from "../subsystem/PluginLink";
import { Commands } from "./Commands";
import { StopNote } from "./plugin/StopNote";
import { UnitBadge } from "./UnitBadge";
import { Discovery, discoverAction } from "./Discovery";
import { asFields, entries, tabsOf, type FieldSchema, type Tab } from "./schema";
import { SchemaFields } from "./SchemaFields";
import { StateCard } from "./StateCard";
import { Card } from "../ui/Card";

/** Вкладки карточки по схеме. */
export const schemaTabs = (schema: FieldSchema): Tab[] => tabsOf(entries(schema));
const ENABLED = "enabled";

interface Props {
  unit: Unit;
  schema: FieldSchema;
  tab: string;
  /** Поля, которые рисуют children */
  hide?: readonly string[];
  /** Под полями первой вкладки */
  children?: ReactNode;
  /** «Все параметры» объекта со своей карточкой: как в старой — только свойства, имя для просмотра, без команд и состояния */
  all?: boolean;
}

/** Карточка объекта по схеме вида: поля, команды, состояние. Вид незнакомый — только просмотр. */
export function SchemaCard({ unit, schema, tab, hide = [], children, all = false }: Props) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const { kinds, can } = system;
  const kind = kinds.get(unit.kind);
  const plugin = isPlugin(system, unit.kind);
  const locked = !kind || !can("patchUnit");
  const tabs = schemaTabs(schema);
  const current = tabs.find((x) => x.id === tab) ?? tabs[0];
  if (!current) return null;
  const first = current === tabs[0];
  const search = kind && discoverAction(kind);
  const canRename = first && !locked && !all && kind.capabilities?.includes("rename") === true;
  if (all)
    return current.groups.map(({ label, fields }, i) => (
      <Card
        key={label?.key ?? label?.text ?? ""}
        id={label?.key ?? label?.text ?? "params"}
        title={text(label ?? undefined) || t("card.params")}
      >
        <div className="g g-form">
          {i === 0 && first && <BaseName unit={unit} />}
          <SchemaFields unit={unit} schema={schema} fields={fields} locked={locked} />
        </div>
      </Card>
    ));
  return (
    <>
      {first && <KindNote unit={unit} kind={kind} />}
      {current.groups.map(({ label, fields }, i) => {
        // «Включён» — первым в первой карточке, до имени (docs/design-rules.md)
        const lead = i === 0 && canRename;
        const enabled = lead ? fields.filter(([name]) => name === ENABLED) : [];
        const rest = fields.filter((f) => !enabled.includes(f) && !hide.includes(f[0]));
        return (
          <Card
            key={label?.key ?? label?.text ?? ""}
            id={label?.key ?? label?.text ?? "params"}
            title={text(label ?? undefined) || t("card.params")}
          >
            {plugin && first && i === 0 && (
              <div style={{ marginBlockEnd: 8 }}>
                <UnitBadge unit={unit} />
              </div>
            )}
            <div className="g g-form">
              <SchemaFields unit={unit} schema={schema} fields={enabled} locked={locked} />
              {plugin && enabled.length > 0 && <StopNote unit={unit} />}
              {lead && <NameField unit={unit} />}
              <SchemaFields unit={unit} schema={schema} fields={rest} locked={locked} />
              {!lead && !fields.length && <span className="sub">{t("card.noFields")}</span>}
            </div>
          </Card>
        );
      })}
      {first && children}
      {first && kind && <Commands unit={unit} kind={kind} skip={search} />}
      {first && kind && search && can("runUnitAction") && <Discovery unit={unit} kind={kind} action={search} />}
      {first && <StateCard unit={unit} schema={asFields(kind?.statusSchema)} />}
    </>
  );
}

/** Что за вид и откуда он. */
export function KindNote({ unit, kind }: { unit: Unit; kind: UnitKind | undefined }) {
  const t = useT();
  const text = useText();
  const { plugin, pluginVersion } = kind?.origin ?? {};
  const name = [plugin, pluginVersion].filter(Boolean).join(" ");
  return (
    <div className="nt">
      {t("card.kind")}: <b>{text(kind?.label) || unit.kind}</b>
      {name && ` · ${t("plugins.module", { name })}`}
      {!kind && ` · ${t("card.noKind")}`} <span className="tfoot-gap" />
      <PluginLink unit={unit} />
    </div>
  );
}
