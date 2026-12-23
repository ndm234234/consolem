import type { ComponentProps } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { GroupedSelect } from "./GroupedSelect";

interface Props extends Pick<ComponentProps<typeof GroupedSelect>, "options" | "onChange"> {
  label: string;
  className?: string;
}
/** «+» на месте нового шага: сам список действий с поиском, а не кнопка, которая ставит первый пункт. */
export function PlusSelect({ label, className, ...list }: Props) {
  const t = useT();
  return (
    <span className={["st-plus", className].filter(Boolean).join(" ")} title={label}>
      <Icon name="plus" />
      <GroupedSelect label={label} value="" first={`${t("rules.then.add")}…`} unknown="" {...list} />
    </span>
  );
}
