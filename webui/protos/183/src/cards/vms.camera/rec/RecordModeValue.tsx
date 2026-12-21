import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { draftValues } from "../../../form/useUnitSchema";
import { isRecordMode, modeName } from "./recording";

interface Props {
  unit: Unit;
  value: unknown;
  /** Есть только у нового значения */
  was?: unknown;
}
/** Режим записи в плане: «none» с хранилищем — «Только по правилу», без хранилища записи нет. */
export function RecordModeValue({ unit, value, was }: Props) {
  const t = useT();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  if (!isRecordMode(value)) return "—";
  const props = was === undefined ? unit.properties : draftValues(unit, draft);
  return t(value === "none" && !props["archiveId"] ? "rec.mode.none" : modeName(value));
}
