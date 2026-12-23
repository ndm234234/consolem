import { useId } from "react";
import { useT } from "../../../core/i18n/I18n";
import { RefField } from "../../../form/RefField";
import type { FieldSchema } from "../../../form/schema";

interface Props {
  id?: string;
  label: string;
  schema: FieldSchema;
  value: string;
  /** Что будет, если ничего не выбрать */
  empty: string;
  /** Выбранного объекта больше нет */
  gone: boolean;
  onChange: (uid: string | undefined) => void;
}
/** Объект в параметре действия: вид или профиль называет x-ref. */
export function UnitPick({ id, label, schema, value, empty, gone, onChange }: Props) {
  const t = useT();
  const own = useId();
  return (
    <RefField
      id={id ?? own}
      schema={schema}
      value={value ? [value] : []}
      multiple={false}
      bad={gone}
      empty={empty}
      label={label}
      self={null}
      {...(gone && { gone: t("rules.goneShort") })}
      onChange={([uid]) => onChange(uid)}
    />
  );
}
