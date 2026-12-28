import type { RuleContent, RuleTarget } from "../../core/api/gen/contract.schemas";

/** Объекты цели по uid; «из события» — объекты событий правила. Есть область или «любой объект» — неизвестны: пусто. */
export function namedUnits(target: RuleTarget | null, { triggers }: Pick<RuleContent, "triggers">): string[] {
  const targets = target?.fromEvent ? triggers.map((x) => x.target) : [target];
  if (targets.some((x) => !x?.include.length || x.include.some((i) => i.area))) return [];
  return [...new Set(targets.flatMap((x) => x?.include.map((i) => i.uid) ?? []))].sort();
}

type Values = Readonly<Record<string, unknown>>;
const archivesOf = (camera: Values): unknown[] => {
  const extra = Array.isArray(camera["extraArchives"]) ? (camera["extraArchives"] as Values[]) : [];
  return [camera["archiveId"], ...extra.map((x) => x["archiveId"])];
};
/** Архивы, куда пишут все эти камеры: в другом проверять у какой-то из них нечего. */
export function sharedArchives(cameras: readonly Values[]): string[] {
  const [first = [], ...rest] = cameras.map(archivesOf);
  return first.filter((id): id is string => typeof id === "string" && rest.every((list) => list.includes(id)));
}
