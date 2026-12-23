import type { ComponentProps, ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { GroupedSelect } from "./GroupedSelect";

interface Props extends Pick<ComponentProps<typeof GroupedSelect>, "options" | "onChange"> {
  label: string;
  /** Что добавляют: «Добавить задание» */
  first?: string;
  className?: string;
}
/** «+» на месте нового шага: сам список действий с поиском, а не кнопка, которая ставит первый пункт. */
export function PlusSelect({ label, first, className, ...list }: Props) {
  const t = useT();
  return (
    <span className={["st-plus", className].filter(Boolean).join(" ")} title={label}>
      <Icon name="plus" />
      <GroupedSelect label={label} value="" first={`${first ?? t("rules.then.add")}…`} unknown="" {...list} />
    </span>
  );
}
/** «+» между строками списка. Стоит над своей строкой, а не в ней: в группе «Действие 2» — только поля этого действия. */
export const InsertSelect = (props: Omit<Props, "className">) => (
  <span className="rl-gap">
    <PlusSelect {...props} className="rl-ins" />
  </span>
);
/** Кнопка «+ Событие»: прозрачный список children лежит поверх неё и открывается с поиском. */
export function AddPill({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="st-add">
      <Icon name="plus" /> {text}
      {children}
    </span>
  );
}
