import { useT } from "../../core/i18n/I18n";
import { FILTERS, FilterValues } from "./fields";

/** Вид 2: фильтр — узкий столбец слева от списка. Прежняя панель раздела больше не нужна. */
export function Filters() {
  const t = useT();
  return (
    <aside className="jr-filters" aria-label={t("log.f.title")}>
      {FILTERS.map((f) => (
        <FilterValues key={f} filter={f} />
      ))}
    </aside>
  );
}
