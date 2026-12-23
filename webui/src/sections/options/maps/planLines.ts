import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord, type PlanRow } from "../../../core/draft/draft";
import type { PlanLine } from "../../../core/kinds/card";
import type { FieldSchema } from "../../../form/schema";
import { pageLabel } from "../pages";
import type { Words } from "../useSettingText";
import { defaultAt, isLayer, isSecret, PROVIDERS, providerOf, schemaAt } from "./model";

/** Правка поставщика карт в плане: «Карты: Google, слой «Гибрид»: Масштаб при открытии». */
export function mapLines(unit: Unit, { path, from, to }: PlanRow, { t, text }: Words, domain: FieldSchema): PlanLine[] {
  const [, top = "", key = "", ...rest] = path;
  const page = t(pageLabel("maps"));
  const nameOf = (id: string) => {
    const known = PROVIDERS.find((p) => p === id);
    const saved = unit.properties["mapProviders"];
    const own = isRecord(saved) ? saved[id] : undefined;
    const name = isRecord(own) && typeof own["name"] === "string" ? own["name"] : "";
    return name || (known ? t(`opt.provider.${known}`) : id);
  };
  if (isSecret(top)) {
    const isSet = unit.secrets?.[top] === true;
    const label = t("maps.plan.field", { page, name: nameOf(providerOf(top) ?? ""), field: t(`maps.key.${top}`) });
    return [
      {
        label,
        from: t(isSet ? "opt.secret.set" : "opt.secret.none"),
        to: t(to ? "opt.secret.new" : "opt.secret.drop"),
      },
    ];
  }
  const schema = domain.properties?.["mapProviders"]?.properties?.[key];
  if (!rest.length) {
    const label = t("opt.planField", { page, field: nameOf(key) });
    return isRecord(to)
      ? [{ label, from: t("maps.plan.none"), to: t("maps.plan.added") }]
      : [{ label, from: t("maps.plan.there"), to: t("maps.plan.removed") }];
  }
  const at = rest.join(".");
  const layer = rest[1] ?? "";
  const field = rest.at(-1) === "center" ? t("maps.plan.center") : text(schemaAt(schema, at)?.["x-label"]) || at;
  const name = nameOf(key);
  const label =
    rest[0] === "layers" && isLayer(layer)
      ? t("maps.plan.layer", { page, name, layer: t(`maps.layer.${layer}`), field })
      : t("maps.plan.field", { page, name, field });
  const say = (v: unknown): string => {
    const value = v ?? defaultAt(schema, at);
    if (typeof value === "boolean") return t(value ? "common.on" : "common.off");
    if (isRecord(value)) return `${String(value["lat"])}, ${String(value["lon"])}`;
    return typeof value === "number" || (typeof value === "string" && value) ? String(value) : t("opt.none");
  };
  return [{ label, from: say(from), to: say(to) }];
}
