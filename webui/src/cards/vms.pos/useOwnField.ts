import { same, valueAt } from "../../core/draft/draft";
import { covers, useDrafts } from "../../core/draft/drafts";
import { useSystem } from "../../core/kinds/SystemProvider";
import { isWritable } from "../../core/kinds/abilities";
import { useFieldError } from "../../form/errorText";
import { isReadOnly } from "../../form/schema";
import type { Pos } from "./usePos";

/** Запрет, ошибка сервера и отметка правки у поля, которое карточка рисует сама: те же правила, что у UnitField. */
export function useOwnField({ unit, schema, own }: Pos) {
  const { can } = useSystem();
  const errorText = useFieldError();
  const errors = useDrafts((s) => s.errors[unit.uid]);
  return (name: string) => {
    const path = ["properties", name] as const;
    const error = errors?.find((e) => covers(e, path));
    return {
      readOnly: !can("patchUnit") || isReadOnly(schema.properties?.[name] ?? {}) || !isWritable(unit, name),
      required: schema.required?.includes(name) ?? false,
      error: error && errorText(error),
      changed: !same(own(name), valueAt(unit, path)),
    };
  };
}
