// ── Пределы вида до создания (прототип 158, старая dcNext): «Далее» с шага «Настройка» спрашивает сервер ──
import { useState } from "react";
import { pointerPath } from "../../../core/draft/draft";
import { validateUnits } from "../../../core/api/gen/contract";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { toast } from "../../../ui/toasts";
import { useFieldError } from "../../errorText";
import { useT } from "../../../core/i18n/I18n";
import { useFieldText } from "../../useFieldText";
import type { Values } from "../family";
import { setFieldErrors, wizard, type WizardDraft } from "./draft";
import { byDefault, formOf, isShown } from "./kindFields";
import type { Choice } from "./plan";
import type { WizardPlan } from "./usePlan";
import type { FieldSchema } from "../../schema";
import { fieldOf, firstOf, isPipeline, missingOf, pipelineOf, refusalOf } from "../pipeline/pipeline";

/** Поля формы вида, которые изменил человек и которые сейчас видны: они уходят серверу. */
export function formValues(schema: FieldSchema, choice: Choice, values: Values): Values {
  const form = formOf(schema, choice);
  if (!form) return {};
  const value = (name: string) => values[name] ?? byDefault(form.schema, name);
  return Object.fromEntries(
    form.list.flatMap(([name]) =>
      name in values && isShown(choice, name, value) ? [[name, values[name]] as const] : [],
    ),
  );
}

/** Без отказа — true: можно дальше. Отказ по полю формы встаёт под поле, шаг не меняется. Пределы вида судит сервер:
 * описание вида называет только общие границы поля. Камеру и место проверка не судит — их отказ покажет операция. */
export function useCheck() {
  const { can } = useSystem();
  const t = useT();
  const { label } = useFieldText();
  const errorText = useFieldError();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  const check = async (draft: WizardDraft, { choice, fit, kind, schema }: WizardPlan): Promise<boolean> => {
    const camera = fit[0];
    if (!choice || !camera) return true;
    const rule = isPipeline(choice.values) ? pipelineOf(draft.values["pipeline"]) : null;
    // Чего не хватает, форма уже пишет у поля: сервер не спрашиваем
    const missing = firstOf(missingOf(rule, null, t));
    if (missing !== null) {
      setFieldErrors({});
      toast(missing);
      return false;
    }
    if (!can("validateUnits")) return true;
    const own = { ...formValues(schema, choice, draft.values), ...(rule && { pipeline: rule }) };
    if (!Object.keys(own).length) return true;
    const solved = formOf(schema, choice)?.schema;
    setBusy(true);
    try {
      const { items } = await validateUnits({
        items: [{ create: { kind: kind.kind, parentId: camera.uid, properties: { ...choice.values, ...own } } }],
      });
      // За время проверки мастер закрыли или ушли с шага
      const now = wizard.getState().draft;
      if (now?.step !== draft.step || now.choice !== draft.choice) return false;
      const errors: Record<string, string> = {};
      for (const e of items[0]?.errors ?? []) {
        const at = pointerPath(e.field ?? "");
        const [, name] = at;
        if (name === "pipeline" && rule) {
          const why = (errors[fieldOf(at)] ??= refusalOf(e, t) ?? errorText(e));
          // Поле может быть прокручено или скрыто: причину говорим и здесь
          toast(t("field.error", { label: t(`pipe.f.${fieldOf(at)}`), why }));
          continue;
        }
        const p = name === undefined ? undefined : solved?.properties?.[name];
        if (name !== undefined && name in own && p)
          errors[name] ??= t("field.error", { label: label(name, p), why: errorText(e) });
      }
      setFieldErrors(errors);
      return !Object.keys(errors).length;
    } catch (e) {
      toast(problemText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, check };
}
