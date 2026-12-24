import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createAction } from "../../../core/api/action";
import { createUnits, deleteObjects, validateUnits } from "../../../core/api/gen/contract";
import type {
  ObjectsDeleteRequest,
  ObjectsDeleteResult,
  ProblemError,
  Rule,
  RuleContent,
  Unit,
  UnitCreate,
  UnitsCreateRequest,
  UnitsCreateResult,
} from "../../../core/api/gen/contract.schemas";
import { pointerPath, type Path } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { flowOf, rulesQuery } from "../../../core/rules";
import { allUnits } from "../../../core/units/lists";
import { useFieldError } from "../../../form/errorText";
import { toast } from "../../../ui/toasts";
import { createRuleOnce, leftRule } from "../createRuleOnce";
import { useSave } from "../editor/useSave";

const create = createAction<UnitsCreateRequest, UnitsCreateResult>((body) => createUnits(body));
const remove = createAction<ObjectsDeleteRequest, ObjectsDeleteResult>((body) => deleteObjects(body));

const dropRule = async ({ id, version }: Rule): Promise<boolean> => {
  try {
    return !(await remove({ items: [{ id, version }] })).failed.length;
  } catch {
    return false;
  }
};
type IsMade = (unit: Unit) => boolean;
/** Ответ о создании мог потеряться: объект с этим ходом, а у задания — с этим кодом, на сервере уже есть */
const findMade = async (kind: string, isMade: IsMade | undefined): Promise<Unit | undefined> => {
  if (!isMade) return undefined;
  try {
    return (await allUnits({ kind })).find(isMade);
  } catch {
    return undefined;
  }
};

/**
 * Создать задание или сценарий. Сценарий — правило с ходом и объект, который на него ссылается: сначала правило, без
 * него объекту не на что сослаться. Объект не создан — правила тоже не остаётся.
 */
export function useCreateWork(label: (path: Path) => string) {
  const t = useT();
  const client = useQueryClient();
  const { can } = useSystem();
  const problemText = useProblemText();
  const errorText = useFieldError();
  const { save, error, clearError } = useSave();
  const [errors, setErrors] = useState<readonly ProblemError[]>([]);

  /** Отказ сервера — у поля и словами */
  const refuse = (found: readonly ProblemError[]): string => {
    setErrors(found);
    const first = found.find((e) => e.field) ?? found[0];
    if (!first) return "";
    const why = errorText(first);
    return first.field ? t("plan.invalidAt", { field: label(pointerPath(first.field)), why }) : why;
  };
  /** Объект или причина; lost — ответа не было, и объект мог появиться */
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
  const run = async (
    item: UnitCreate,
    content: RuleContent | null,
    isMade?: IsMade,
  ): Promise<{ id: string } | null> => {
    if (can("validateUnits")) {
      try {
        // Отказ по полю объекта — до записи хода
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
    const rule = content && (await save(() => createRuleOnce(content, client.getQueryData(rulesQuery.queryKey))));
    if (content && !rule) return null;
    const made = await makeUnit(rule ? { ...item, properties: { ...item.properties, scenarioId: rule.id } } : item);
    if ("unit" in made) return { id: rule?.id ?? made.unit.uid };
    const code = item.properties["code"];
    const byCode: IsMade | undefined = code === undefined ? undefined : (u) => u.properties["code"] === code;
    const find = () => findMade(item.kind, rule ? (u) => flowOf(u) === rule.id : (isMade ?? byCode));
    const found = made.lost ? await find() : undefined;
    if (found) return { id: rule?.id ?? found.uid };
    const clean = !rule || (await dropRule(rule));
    // Правило не удалилось, потому что объект всё же есть
    if (!clean && (await find())) return { id: rule.id };
    // Ход остался без объекта: повтор возьмёт его же
    if (!clean) leftRule.set({ content, known: null, id: rule.id });
    toast(clean ? made.why : t("work.createdHalf", { name: rule.name, why: made.why }));
    return null;
  };
  return {
    /** Отказы сервера по полям объекта */
    errors,
    /** Отказ сервера о ходе */
    error,
    clear: () => {
      clearError();
      setErrors([]);
    },
    /** Что открыть: правило сценария или задание. null — не создано, причину сказали. isMade — чем узнать объект без кода,
     * когда ответ о создании потерялся */
    run: async (item: UnitCreate, content: RuleContent | null, isMade?: IsMade) => {
      try {
        return await run(item, content, isMade);
      } finally {
        await Promise.all(["rules", "units"].map((key) => client.invalidateQueries({ queryKey: [key] })));
      }
    },
  };
}
