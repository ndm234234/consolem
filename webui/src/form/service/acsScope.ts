import { useQuery, type QueryClient } from "@tanstack/react-query";
import type { Unit, UnitDenial } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { compareText } from "../../core/i18n/compare";
import { unitsQuery } from "../../core/units/lists";
import { unitQuery } from "../../core/units/queries";

/** Кого предлагает настройка шаблона единицы СКУД: ref из unitOptions[].properties[]. */
export interface RefRule {
  kinds?: readonly string[];
  models?: readonly string[];
  under?: string;
}

/** Считыватели зоны — датчики шаблона tmpl.reader; зоны группы — зоны. */
export const READERS: RefRule = { kinds: ["acfa_sensor"], models: ["tmpl.reader"] };
export const ZONES: RefRule = { kinds: ["acfa_zone"] };

const strings = (x: unknown): string[] | undefined =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : undefined;

/** ref настройки шаблона; у настройки без ссылки — undefined. */
export function ruleOf(x: unknown): RefRule | undefined {
  if (!isRecord(x)) return undefined;
  const { kinds, models, under } = x;
  const [k, m] = [strings(kinds), strings(models)];
  return { ...(k && { kinds: k }), ...(m && { models: m }), ...(typeof under === "string" && { under }) };
}

/** Объект СКУД: виды acfa и реле с шаблоном. */
const isAcs = ({ kind, properties }: Unit) =>
  kind.startsWith("acfa") || (kind === "relay" && properties["model"] !== undefined);
const is = (unit: Unit, name: string) => unit.kind === name || unit.properties["model"] === name;

/** Предки от parentId вверх, ближний первым. */
async function ancestors(client: QueryClient, parentId: string | null): Promise<Unit[]> {
  const out: Unit[] = [];
  let id = parentId;
  while (id !== null) {
    const unit = await client.query(unitQuery(id));
    out.push(unit);
    id = unit.parentId;
  }
  return out;
}

/** Система без under: цепочка объектов СКУД над родителем, до первого чужого предка; её верх — корень системы. */
function acsRoot(up: readonly Unit[]): Unit | undefined {
  const run = up.findIndex((u) => !isAcs(u));
  const chain = run < 0 ? up : up.slice(0, run);
  return chain.at(-1) ?? up[0];
}

/**
 * Объекты, которые предлагает ссылка: от родителя вверх до ближнего предка вида или шаблона under (нет under — до корня
 * системы СКУД), вниз по уровням; остаются виды kinds и шаблоны models, сам объект — нет.
 */
export async function candidatesOf(
  client: QueryClient,
  from: string | null,
  rule: RefRule,
  self: string,
): Promise<Unit[]> {
  const up = await ancestors(client, from);
  const top = rule.under ? up.find((u) => is(u, rule.under ?? "")) : acsRoot(up);
  if (!top) return [];
  const out: Unit[] = [];
  let level = [top.uid];
  while (level.length) {
    const next = (await Promise.all(level.map((uid) => client.query(unitsQuery({ parentId: uid }))))).flat();
    out.push(...next);
    level = next.filter((u) => u.hasChildren !== false).map((u) => u.uid);
  }
  return out
    .filter(
      (u) =>
        u.uid !== self &&
        (!rule.kinds || rule.kinds.includes(u.kind)) &&
        (!rule.models || rule.models.some((m) => m === u.properties["model"])),
    )
    .toSorted((a, b) => compareText(a.name, b.name, true));
}

/** Кандидаты ссылки; пока читаются — undefined. */
export function useCandidates(from: string | null, rule: RefRule | undefined, self: string): Unit[] | undefined {
  return useQuery({
    queryKey: ["units", "acsCandidates", from, rule ?? null, self],
    enabled: rule !== undefined && from !== null,
    staleTime: 0,
    queryFn: ({ client }) => candidatesOf(client, from, rule ?? {}, self),
  }).data;
}

/** Правка запрещена из-за права на объекты СКУД: вход «Пусконаладчик». Отказ на часть полей (камеры) не в счёт. */
export const rightDenial = ({ denied }: Pick<Unit, "denied">): UnitDenial | undefined =>
  denied?.find((d) => d.ability === "edit" && d.right !== undefined && d.fields === undefined);
