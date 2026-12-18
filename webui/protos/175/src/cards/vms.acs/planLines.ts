import type { Unit } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import type { PlanLine, ProfileCard } from "../../core/kinds/card";

type Lines = NonNullable<ProfileCard["planLines"]>;

interface Setting {
  key: string;
  name?: string;
  ref?: unknown;
}

/** Настройки шаблона подобъекта: список держит ближайший объект выше с unitOptions. */
function settingsOf(unit: Unit, cached: (uid: string) => Unit | undefined): Setting[] {
  for (
    let at = unit.parentId ? cached(unit.parentId) : undefined;
    at;
    at = at.parentId ? cached(at.parentId) : undefined
  ) {
    const list = at.properties["unitOptions"];
    if (!Array.isArray(list)) continue;
    const template = (list as unknown[]).find(
      (x) => isRecord(x) && x["model"] === unit.properties["model"] && x["type"] === unit.kind,
    );
    const settings = isRecord(template) ? template["properties"] : undefined;
    return Array.isArray(settings) ? (settings as Setting[]) : [];
  }
  return [];
}

/** Строка плана на каждую настройку шаблона: подпись из шаблона, объекты — названиями. */
export const planLines: Lines = (unit, rows, t, _parent, cached) => {
  const own = rows.filter((r) => r.path[0] === "properties" && r.path[1] === "properties" && r.path.length === 3);
  const out = new Map<string, readonly PlanLine[]>();
  if (!cached || !own.length) return out;
  const settings = settingsOf(unit, cached);
  for (const row of own) {
    const key = row.path[2] ?? "";
    const setting = settings.find((s) => s.key === key);
    const word = (v: unknown): string => {
      if (Array.isArray(v))
        return v.length ? v.map(word).join(", ") : t(setting?.ref ? "acs.ref.none" : "acs.plan.none");
      if (typeof v === "string" && v !== "") return setting?.ref ? (cached(v)?.name ?? v) : v;
      return typeof v === "number" || typeof v === "boolean"
        ? String(v)
        : t(setting?.ref ? "acs.ref.none" : "acs.plan.none");
    };
    out.set(`properties/${key}`, [{ label: setting?.name ?? key, from: word(row.from), to: word(row.to) }]);
  }
  return out;
};
