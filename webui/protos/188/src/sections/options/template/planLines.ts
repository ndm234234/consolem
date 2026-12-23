import type { PlanRow } from "../../../core/draft/draft";
import type { PlanLine } from "../../../core/kinds/card";
import type { FieldSchema } from "../../../form/schema";
import { pageLabel } from "../pages";
import type { Words } from "../useSettingText";
import { fileOf } from "./files";
import { BLOCKS, FILES, initialTemplate, type Box, type Template } from "./model";

/** Поле шаблона в плане: место блока — четырьмя числами, файл — именем. */
export function templateLine({ path, from, to }: PlanRow, { t, text }: Words, domain: FieldSchema) {
  const [, , field = "", id] = path;
  const schema = domain.properties?.["export"];
  const initial = initialTemplate(schema);
  const page = t(pageLabel("export"));
  const box = ({ left, top, right, bottom }: Box) => t("tpl.plan.box", { left, top, right, bottom });
  const block = BLOCKS.find((b) => field === "blocks" && b === id);
  if (block) {
    const own = initial.blocks[block];
    const label = t("opt.planField", { page, field: t("tpl.placeOf", { x: t(`tpl.box.${block}`) }) });
    return [{ label, from: box((from ?? own) as Box), to: box((to ?? own) as Box) }];
  }
  const name = (Object.keys(initial) as (keyof Template)[]).find((f) => f === field);
  if (!name || name === "blocks") return [];
  const isFile = FILES.some((f) => f === name);
  const say = (v: unknown): string => {
    if (isFile) return typeof v === "string" ? (fileOf(v)?.name ?? t("tpl.onServer")) : t("tpl.noFile");
    const value = v ?? initial[name];
    if (name === "watermarkArea") return box(value as Box);
    const plain = typeof value === "string" || typeof value === "number" ? String(value) : "";
    if (name === "watermarkOpacity") return `${plain} %`;
    return text(schema?.properties?.[name]?.["x-enum-labels"]?.[plain]) || plain;
  };
  const line: PlanLine = {
    label: t("opt.planField", { page, field: t(`tpl.${name}`) }),
    from: say(from),
    to: isFile && typeof to === "string" && !fileOf(to) ? t("tpl.newFile") : say(to),
  };
  // Файл на сервере и новый файл с тем же именем — разные
  if (isFile && line.from === line.to) line.to = t("tpl.newFile");
  return [line];
}
