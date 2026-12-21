import { useUnitsOf } from "../useUnitsOf";
import { templatesOf, type Template } from "./unitSpec";

/** Шаблоны систем СКУД по коду модели: подписи шаблона и его событий (прототип 177) */
export function useTemplates(): Map<string, Template> {
  return new Map(
    useUnitsOf({ kinds: ["acfa"] }).units.flatMap((u) =>
      templatesOf(u.properties["unitOptions"]).map((x): [string, Template] => [x.model, x]),
    ),
  );
}
