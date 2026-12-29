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

/** Архив, который остаётся в поле после смены камер. Камеры заранее не известны (`null`) — прежний. */
export function keepArchive(values: Values, field: string, archives: readonly string[] | null) {
  const now = values[field];
  if (typeof now !== "string" || !now || !archives || archives.includes(now))
    return { values: { ...values }, lost: "" };
  return { values: Object.fromEntries(Object.entries(values).filter(([id]) => id !== field)), lost: now };
}

interface Known {
  kind: string;
  properties?: Values | undefined;
}
/**
 * Свойства камер шага. Хоть один объект ещё не прочитан — `null`: судить рано. Объекты других видов шаг не получит;
 * `strict` — они значат, что камера не известна: у вложения это камера, к которой относится датчик события.
 */
export function camerasOf(
  uids: readonly string[],
  read: (uid: string) => Known | undefined,
  isCamera: (kind: string) => boolean,
  strict = false,
): Values[] | null {
  const found = uids.map(read);
  const cameras = found.flatMap((u) => (u?.properties && isCamera(u.kind) ? [u.properties] : []));
  if (!cameras.length || found.some((u) => !u?.properties) || (strict && cameras.length < found.length)) return null;
  return cameras;
}

export interface Tour {
  id: string;
  name: string;
}
const toursOf = (camera: Values): Tour[] =>
  (Array.isArray(camera["tours"]) ? (camera["tours"] as Values[]) : []).flatMap(({ id, name }) =>
    typeof id === "string" ? [{ id, name: typeof name === "string" && name ? name : id }] : [],
  );
/** Обходы, которые есть у каждой камеры: правило называет обход кодом, а имя под ним у камер бывает разное. */
export function sharedTours(cameras: readonly Values[]): Tour[] {
  const [first = [], ...rest] = cameras.map(toursOf);
  return first.flatMap(({ id, name }) => {
    const others = rest.map((list) => list.find((x) => x.id === id)?.name);
    return others.includes(undefined) ? [] : [{ id, name: [...new Set([name, ...others])].join(" / ") }];
  });
}
