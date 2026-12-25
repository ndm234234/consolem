import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { FieldSchema } from "../../form/schema";
import { bindingPath, catalogOf, functionsOf, ownClash, padOf, type Bindings, type Clash } from "./bindings";

/** Назначения пульта: черновик, выбор кнопки и показ её действий. */
export function usePad(unit: Unit, schema: FieldSchema) {
  const system = useSystem();
  const { kinds } = system;
  const catalog = catalogOf(kinds.get(unit.kind));
  const pad = padOf(schema);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const errors = useDrafts((s) => s.errors[unit.uid]) ?? [];
  const functions = functionsOf(catalog);
  const [fn, setFn] = useState(functions[0] ?? "");
  // Действие, которому выбирают кнопку
  const [picking, setPicking] = useState<string | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const now: Bindings = Object.fromEntries(
    catalog.map(({ id }) => [id, (shown(unit, draft, bindingPath(id)) as string | undefined) ?? undefined]),
  );
  const set = (action: string, button: string | undefined) => editUnit(unit, bindingPath(action), button);
  const assign = (action: string, button: string | undefined) => {
    set(action, button);
    setEdited(action);
    setPicking(null);
  };

  const clash = (id: string): Clash | null => {
    const action = catalog.find((a) => a.id === id);
    if (!action || pad.fixed) return null;
    // Ответ сервера главнее своей подсказки
    if (errors.length) {
      const refused = errors.find((e) => e.field === `/${bindingPath(id).join("/")}`);
      const { reason, button, other } = (refused?.params ?? {}) as Partial<Clash>;
      return refused ? { reason: reason ?? "", button: button ?? "", other: other ?? "" } : null;
    }
    return ownClash(action, catalog, now, edited);
  };

  const press = (button: string) => {
    if (picking) {
      assign(picking, button);
      return;
    }
    setPressed(button);
    const actions = catalog.filter((a) => now[a.id] === button);
    const [first] = actions;
    if (first && !actions.some((a) => a.function === fn)) setFn(first.function);
  };

  return {
    ...pad,
    catalog,
    functions,
    fn,
    now,
    picking,
    pressed,
    canEdit: canEditField(system, unit, "bindings") && !pad.fixed,
    /** Значение на сервере другое */
    isDirty: (id: string) => draft?.edits.some((e) => e.path[1] === "bindings" && e.path[2] === id) === true,
    changed: catalog.filter(({ id }) => pad.byDefault[id] !== now[id]),
    clash,
    assign,
    press,
    pick: (id: string | null) => {
      setPicking(id);
      setPressed(null);
    },
    show: (next: string) => {
      setFn(next);
      setPicking(null);
      setPressed(null);
    },
    revert: (id: string) => set(id, (unit.properties["bindings"] as Bindings | undefined)?.[id]),
    clear: (id: string) => set(id, undefined),
    resetAll: () => {
      setPicking(null);
      for (const { id } of catalog) set(id, pad.byDefault[id]);
    },
  };
}
export type PadState = ReturnType<typeof usePad>;
