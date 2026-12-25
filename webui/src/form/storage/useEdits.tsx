import type { ProblemError, Unit } from "../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { shown } from "../../core/draft/draft";
import { canEditField, isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useFieldError } from "../errorText";

/** Свойства объекта с черновиком и правка их. */
export function useEdits(unit: Unit) {
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const system = useSystem();
  return {
    get: (name: string) => shown(unit, draft, ["properties", name]),
    set: (name: string, value: unknown) => editUnit(unit, ["properties", name], value),
    name: String(shown(unit, draft, ["name"])),
    rename: (name: string) => editUnit(unit, ["name"], name),
    can: (name: string) => canEditField(system, unit, name),
    /** Имя сервер не закрыл */
    canName: isWritable(unit, "name"),
  };
}

const NONE: readonly ProblemError[] = [];
/** Почему сервер не принял правку. */
export function Refusals({ unit }: { unit: Unit }) {
  const errors = useDrafts((s) => s.errors[unit.uid]) ?? NONE;
  const errorText = useFieldError();
  return errors.map((e, i) => (
    <div key={i} className="nt err" role="alert">
      {errorText(e)}
    </div>
  ));
}
