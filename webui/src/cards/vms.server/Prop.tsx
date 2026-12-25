import type { ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../../form/schema";
import { UnitField } from "../../form/SchemaFields";

/** Это свойство сервера не правят: нет записи или он его закрыл. */
export const useLocked = (unit: Unit, name: string) => !canEditField(useSystem(), unit, name);

interface Props {
  unit: Unit;
  name: string;
  /** Внутри свойства-объекта */
  within?: string;
  locked?: boolean;
  label?: string | undefined;
  /** Предлагать только эти значения перечня */
  only?: readonly unknown[];
  children?: ReactNode;
}
/** Поле сервера, без звёздочки обязательного; нет его в описании вида — нет и поля. children — подсказка под полем. */
export function Prop({ unit, name, within, locked = false, label, only, children }: Props) {
  const { kinds } = useSystem();
  const closed = useLocked(unit, within ?? name);
  const root = asFields(kinds.get(unit.kind)?.schema);
  const parent = within === undefined ? root : root.properties?.[within];
  const schema = parent?.properties?.[name];
  if (!parent || !schema) return null;
  const path = ["properties", ...(within === undefined ? [] : [within]), name];
  return (
    <UnitField
      unit={unit}
      parent={{ ...parent, required: [] }}
      path={path}
      schema={only && schema.enum ? { ...schema, enum: schema.enum.filter((x) => only.includes(x)) } : schema}
      locked={locked || closed}
      label={label}
      hint={children}
    />
  );
}
