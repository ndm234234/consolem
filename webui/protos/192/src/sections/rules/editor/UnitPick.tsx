import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { listUnits } from "../../../core/api/gen/contract";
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
  /** О связи объекта уже сказано рядом */
  quiet?: boolean;
  onChange: (uid: string | undefined) => void;
}
/** Объект в параметре действия: вид или профиль называет x-ref. */
export function UnitPick({ id, label, schema, value, empty, gone, quiet = false, onChange }: Props) {
  const t = useT();
  const own = useId();
  const { data } = useQuery({
    queryKey: ["units", "rules", "pick", value],
    enabled: !!value && !gone && !quiet,
    queryFn: async () => (await listUnits({ ids: value, limit: 1 })).items[0] ?? null,
    staleTime: 60_000,
  });
  const down = !gone && !quiet && data?.uid === value && data.status?.link === "offline" ? data.name : "";
  const field = (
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
  return (
    <>
      {field}
      {down && <div className="sub rl-via bad">{t("rules.unitDown", { name: down })}</div>}
    </>
  );
}
