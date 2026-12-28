import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { listUnits } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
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
  /** Назвать каждый объект вместе с устройством, на котором он стоит */
  owners?: boolean;
  /** Сам объект приходит, если он уже прочитан */
  onChange: (uid: string | undefined, unit?: Unit) => void;
}
/** Объект в параметре действия: вид или профиль называет x-ref. */
export function UnitPick({ id, label, schema, value, empty, gone, quiet = false, owners = false, onChange }: Props) {
  const t = useT();
  const own = useId();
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
      {...(owners && { owners: "all" as const })}
      {...(gone && { gone: t("rules.goneShort") })}
      onChange={([uid], [unit]) => onChange(uid, unit)}
    />
  );
  return (
    <>
      {field}
      <UnitDown uid={gone || quiet ? "" : value} />
    </>
  );
}
/** С выбранным объектом нет связи: действие может не выполниться. */
export function UnitDown({ uid }: { uid: string }) {
  const t = useT();
  const { data } = useQuery({
    queryKey: ["units", "rules", "pick", uid],
    enabled: uid !== "",
    queryFn: async () => (await listUnits({ ids: uid, limit: 1 })).items[0] ?? null,
    staleTime: 60_000,
  });
  if (!uid || data?.uid !== uid || data.status?.link !== "offline") return null;
  return <div className="sub rl-via bad">{t("rules.unitDown", { name: data.name })}</div>;
}
