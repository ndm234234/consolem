import type { PlanRow } from "../../core/draft/draft";
import { samePath, withValue } from "../../core/draft/draft";
import type { PlanLine, ProfileCard } from "../../core/kinds/card";
import { asFields } from "../../form/schema";
import { categoryLine } from "./bookmarks/planLines";
import { isCategory } from "./bookmarks/model";
import { isSecret } from "./maps/model";
import { mapLines } from "./maps/planLines";
import { pageLabel } from "./pages";
import { SETTINGS } from "./settings";
import { templateLine } from "./template/planLines";
import { settingText, type Words } from "./useSettingText";
import { declared, same, schemaOf, valueOf } from "./values";
import { knownPresets } from "./watermark";
import type { Unit } from "../../core/api/gen/contract.schemas";

/** Строки одной правки: флажки списка («Комментарий обязателен») — каждый своей строкой. */
function settingLines(unit: Unit, { path, from, to }: PlanRow, words: Words): PlanLine[] {
  const { t, kinds } = words;
  const schema = asFields(kinds.get(unit.kind)?.schema);
  const own = SETTINGS.filter((s) => s.property && samePath(s.property, path.slice(1)));
  return own.flatMap((setting): PlanLine[] => {
    const known = declared(setting, schema, undefined) ?? setting;
    const label = t("opt.planField", { page: t(pageLabel(setting.page)), field: t(setting.label) });
    if (setting.control.type === "secret") {
      const isSet = unit.secrets?.[path[1] ?? ""] === true;
      return [{ label, from: t(isSet ? "opt.secret.set" : "opt.secret.none"), to: t("opt.secret.new") }];
    }
    const at = (raw: unknown) =>
      valueOf(known, withValue(unit, path, raw ?? schemaOf(known, schema)?.default), undefined);
    const nullable = (raw: unknown) => (raw === null && known.nullable ? null : at(raw));
    const [was, will] = [nullable(from), nullable(to)];
    if (own.length > 1 && same(was, will)) return [];
    return [{ label, from: settingText(words, known, was), to: settingText(words, known, will) }];
  });
}

/** Правки «Опций» словами самих страниц. */
export const optionPlanLines: NonNullable<ProfileCard["planLines"]> = (unit, rows, t, _parent, _cached, words) => {
  if (!words) return new Map();
  const { text, system } = words;
  const say: Words = { t, text, presets: knownPresets([unit]), kinds: system.kinds };
  const schema = asFields(system.kinds.get(unit.kind)?.schema);
  return new Map(
    rows.flatMap((row): (readonly [string, readonly PlanLine[]])[] => {
      const [top, name = ""] = row.path;
      if (top !== "properties") return [];
      const lines =
        name === "export"
          ? templateLine(row, say, schema)
          : name === "mapProviders" || isSecret(name)
            ? mapLines(unit, row, say, schema)
            : isCategory(row.path)
              ? [categoryLine(row, t)]
              : settingLines(unit, row, say);
      return lines.length ? [[row.path.slice(1).join("/"), lines]] : [];
    }),
  );
};
