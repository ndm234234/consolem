import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { isWritable } from "../core/kinds/abilities";
import { denialOf } from "../core/kinds/rights";
import { entries, isReadOnly, type FieldSchema } from "../form/schema";

/** Почему поля серые: сервер даёт менять у этого объекта не всё, что разрешает его вид (Unit.writable). */
export function ClosedNote({ unit, schema }: { unit: Unit; schema: FieldSchema | undefined }) {
  const t = useT();
  // О запрете на весь объект говорит DeniedNote
  if (!unit.writable || !schema || denialOf(unit, "edit")) return null;
  const names = entries(schema).flatMap(([name, p]) => (isReadOnly(p) ? [] : [name]));
  if (names.every((name) => isWritable(unit, name))) return null;
  const some = ["name", ...names].some((name) => isWritable(unit, name));
  return (
    <div className="nt" role="note">
      {t(some ? "card.closedSome" : "card.closedAll")}
    </div>
  );
}
