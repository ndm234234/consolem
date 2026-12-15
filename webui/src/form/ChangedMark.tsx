import type { Unit } from "../core/api/gen/contract.schemas";
import { same, shown, valueAt, type Path } from "../core/draft/draft";
import { useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";

/** «изменено» у подписи поля. */
export function ChangedMark() {
  const t = useT();
  return <span className="cs-chg blk-chg">{t("sections.changed")}</span>;
}

/** «изменено», если значение другое, чем на сервере. */
export function ChangedAt({ unit, path }: { unit: Unit; path: Path }) {
  const changed = useDrafts((s) => !same(shown(unit, s.drafts[unit.uid], path), valueAt(unit, path)));
  return changed && <ChangedMark />;
}
