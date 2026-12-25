import { Fragment } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { shown } from "../core/draft/draft";
import { editUnit, useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { canEditField } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { ChangedAt } from "./ChangedMark";
import { Chips } from "./Chips";
import { FieldList, pick } from "./FieldList";
import type { FieldSchema } from "./schema";
import { serverLabels, useAlarmKinds } from "./serverLabels";

/** «Размещение и тревоги»: метки серверов и что считать тревогой. */
interface Props {
  unit: Unit;
  schema: FieldSchema;
  editing: boolean;
  /** Только это поле */
  only?: string | undefined;
}
export function Placement({ unit, schema, editing, only }: Props) {
  const t = useT();
  const system = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const alarms = useAlarmKinds(system);
  const all = [
    { name: "labels", label: t("cam.place.labels"), options: serverLabels(system) },
    { name: "alarmKinds", label: t("cam.place.alarms"), options: alarms },
  ]
    .filter(({ name }) => (only ?? name) === name && pick(schema, [name]).length)
    .map((row) => {
      const v = shown(unit, draft, ["properties", row.name]);
      return { ...row, value: Array.isArray(v) ? v.map(String) : [] };
    });
  if (editing)
    return all.map(({ name, label, options, value }, i) => (
      <Fragment key={name}>
        <label className="sub" style={i ? { display: "block", marginBlockStart: 10 } : undefined}>
          {label}
          <ChangedAt unit={unit} path={["properties", name]} />
        </label>
        <Chips
          label={label}
          options={options}
          value={value}
          disabled={!canEditField(system, unit, name)}
          onChange={(next) => editUnit(unit, ["properties", name], next)}
        />
      </Fragment>
    ));
  return (
    <FieldList
      rows={all.map(({ name, label, options, value }) => ({
        id: name,
        label,
        value: value.length ? (
          <div className="cs-chips">
            {value.map((v) => (
              <span key={v} className="cs-tag">
                {options.find((o) => o.id === v)?.label ?? v}
              </span>
            ))}
          </div>
        ) : (
          <span className="cs-empty">{t("cam.place.none")}</span>
        ),
        changed: draft?.edits.some((e) => e.path[1] === name) ?? false,
      }))}
    />
  );
}
