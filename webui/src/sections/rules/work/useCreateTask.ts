import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createAction } from "../../../core/api/action";
import { createUnits, validateUnits } from "../../../core/api/gen/contract";
import type {
  ProblemError,
  Unit,
  UnitCreate,
  UnitsCreateRequest,
  UnitsCreateResult,
} from "../../../core/api/gen/contract.schemas";
import { pointerPath, type Path } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allUnits } from "../../../core/units/lists";
import { useFieldError } from "../../../form/errorText";
import { toast } from "../../../ui/toasts";

const create = createAction<UnitsCreateRequest, UnitsCreateResult>((body) => createUnits(body));

/** Ответ о создании мог потеряться: задание с этим кодом на сервере уже есть */
const findMade = async (kind: string, code: unknown): Promise<Unit | undefined> => {
  if (code === undefined) return undefined;
  try {
    return (await allUnits({ kind })).find((u) => u.properties["code"] === code);
  } catch {
    return undefined;
  }
};

/** Создать задание. */
export function useCreateTask(label: (path: Path) => string) {
  const t = useT();
  const client = useQueryClient();
  const { can } = useSystem();
  const problemText = useProblemText();
  const errorText = useFieldError();
  const [errors, setErrors] = useState<readonly ProblemError[]>([]);

  /** Отказ сервера — у поля и словами */
  const refuse = (found: readonly ProblemError[]): string => {
    setErrors(found);
    const first = found.find((e) => e.field) ?? found[0];
    if (!first) return "";
    const why = errorText(first);
    return first.field ? t("plan.invalidAt", { field: label(pointerPath(first.field)), why }) : why;
  };
  /** Задание или причина; lost — ответа не было, и задание могло появиться */
  const makeUnit = async (item: UnitCreate): Promise<{ unit: Unit } | { why: string; lost: boolean }> => {
    try {
      const { done, failed } = await create({ items: [item] });
      const [bad] = failed;
      const unit = done[0]?.units[0];
      if (unit) return { unit };
      return { why: refuse(bad?.errors ?? []) || (bad ? problemText(bad) : t("plan.invalid")), lost: false };
    } catch (e) {
      return { why: problemText(e), lost: true };
    }
  };
  const run = async (item: UnitCreate): Promise<Unit | null> => {
    if (can("validateUnits")) {
      try {
        const [checked] = (await validateUnits({ items: [{ create: item }] })).items;
        if (checked && !checked.ok) {
          toast(refuse(checked.errors ?? []) || t("plan.invalid"));
          return null;
        }
      } catch (e) {
        toast(problemText(e));
        return null;
      }
    }
    const made = await makeUnit(item);
    if ("unit" in made) return made.unit;
    const found = made.lost ? await findMade(item.kind, item.properties["code"]) : undefined;
    if (!found) toast(made.why);
    return found ?? null;
  };
  return {
    /** Отказы сервера по полям */
    errors,
    clear: () => setErrors([]),
    /** null — не создано, причину сказали */
    run: async (item: UnitCreate) => {
      try {
        return await run(item);
      } finally {
        await client.invalidateQueries({ queryKey: ["units"] });
      }
    },
  };
}
