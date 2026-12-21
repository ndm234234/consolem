import type { Ref } from "react";

interface Option {
  id: string;
  label: string;
  group: string;
  /** Слова, по которым пункт ещё находит поиск, через | */
  find?: string;
  /** Слова, по которым пункт находит поиск без подсказки «есть значение», через | */
  alias?: string;
  /** Пояснение рядом с именем: видно всегда, вместо подсказки «есть значение» (прототип 177) */
  note?: string;
}
interface Props {
  label: string;
  className?: string;
  value: string;
  /** Чем назвать значение, которого нет в списке */
  unknown: string;
  /** Пустой первый пункт: «Добавить действие…»; выбор пункта значение не меняет */
  first?: string;
  options: readonly Option[];
  ref?: Ref<HTMLSelectElement> | undefined;
  onChange: (id: string) => void;
}
/** Список с группами и поиском, сколько бы пунктов в нём ни было (LongSelect). Значение, которого система больше не объявляет, остаётся видно. */
export function GroupedSelect({ label, className, value, unknown, first, options, ref, onChange }: Props) {
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <select
      ref={ref}
      data-finder
      aria-label={label}
      className={className}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {first !== undefined && <option value="">{first}</option>}
      {first === undefined && !options.some((o) => o.id === value) && <option value={value}>{unknown}</option>}
      {groups.map((group) => (
        <optgroup key={group} label={group}>
          {options
            .filter((o) => o.group === group)
            .map((o) => (
              <option
                key={o.id}
                value={o.id}
                data-find={o.find || undefined}
                data-find-alias={o.alias || undefined}
                data-note={o.note || undefined}
              >
                {o.label}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
