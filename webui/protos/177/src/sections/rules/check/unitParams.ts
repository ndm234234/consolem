import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import type { FieldSchema } from "../../../form/schema";
import { commandsOf, sameParams, templatesOf, type Command, type Param } from "../editor/unitSpec";
import { limitError, limitValues } from "../limits";
import type { UnitStep } from "../model";
import { first } from "./catalog";
import { isBlank, type Tools } from "./tools";

/** Описание команд у каждой известной единицы цели: выбрана сама или её шаблон назван в событии системы. */
function described(c: RuleContent, s: UnitStep, { words }: Tools): Command[][] {
  const { target } = s;
  if (!target?.fromEvent)
    return (target?.include ?? []).flatMap((i) => {
      const unit = i.area === undefined ? words.units.get(i.uid) : undefined;
      return unit?.properties ? [commandsOf(unit.properties["commands"])] : [];
    });
  if (target.eventRef || c.start !== "event") return [];
  return c.triggers.flatMap((x) =>
    x.event !== "unit"
      ? []
      : (x.target?.include ?? []).flatMap((i) => {
          const options = templatesOf(words.units.get(i.uid)?.properties?.["unitOptions"]);
          return options.filter((o) => o.model === x.match["model"]).map((o) => o.commands);
        }),
  );
}
export const schemaOf = ({ min, max }: Pick<Param, "min" | "max">): FieldSchema => ({
  type: "number",
  ...(min !== undefined && { minimum: min }),
  ...(max !== undefined && { maximum: max }),
});

/**
 * Параметры команды единицы: пустой обязательный и число вне пределов (прототип 177, F251). Сервер обязательность
 * пустых параметров не судит, а объект команду без них отклонит. Описания разные — полей в форме нет, судить нечего.
 */
export function unitParamsProblem(c: RuleContent, s: UnitStep, name: string, tools: Tools): string {
  const { t } = tools;
  const lists = described(c, s, tools).map((x) => x.find((o) => o.id === s.params["operation"])?.params ?? []);
  const [params = []] = lists;
  if (!lists.every((p) => sameParams(p, params))) return "";
  const values = isRecord(s.params["parameters"]) ? s.params["parameters"] : {};
  return first(params, (p) => {
    const v = values[p.key];
    if (isBlank(v)) return p.required ? t("rules.bad.field", { name, field: p.name }) : "";
    const schema = schemaOf(p);
    const code = p.type === "number" ? limitError(schema, v) : null;
    return code ? t(`rules.bad.${code}`, { name, field: p.name, ...limitValues(schema) }) : "";
  });
}
