import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { keep, useKept, useKeptQuery } from "../../core/kept";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { once } from "../../core/once";
import { modelOf } from "../../core/units/modelOf";
import { useFolders } from "../../core/units/useFolders";
import { fits, type Facet, type Filter } from "../../form/Facets";
import { useNames } from "../../form/RefField";
import { useFolderFacet } from "../../form/useFolderFacet";
import { matches } from "../../ui/pages";
import type { FolderCell, TableRow } from "./DetectorTable";
import { LIST, useListGo, useListPlace, useTakePlace } from "./listPlace";
import { stateOf, zoneOf, type DetectorRow, type DetectorState, type ZoneWord } from "./rows";
import { useDetectorKind } from "./useDetectors";
import { useNoLicense } from "./useNoLicense";

const NONE: Unit[] = [];

/** Поиск и фильтр списка детекторов. Вида здесь нет: его выбирает только дерево, и по этому же отбору оно видит, где пусто. */
export function useDetectorFilter(rows: readonly DetectorRow[] | undefined) {
  const t = useT();
  const system = useSystem();
  const kindOf = useDetectorKind();
  const noLicense = useNoLicense(rows?.map((r) => r.unit) ?? NONE);
  const [q, setQ] = useKeptQuery(LIST);
  const [rest, setRest] = useKept<Filter>(`${LIST}.filter`, {});
  const on = useNav((s) => s.place.slice) === "det";
  const at = useListPlace();
  const goList = useListGo();
  const takePlace = useTakePlace();
  const folders = useFolders(on);
  const servers = useNames([...new Set(rows?.flatMap((r) => r.serverId || []))].slice(0, system.limits.idsMax));
  const inFolder = useFolderFacet<DetectorRow>({
    on,
    // У детектора самого сервера камеры нет: в «Без папки» его не ищут
    unit: (r) => (r.onServer ? undefined : r.owner),
    opened: at?.opened,
    count: (n) => t("place.det.count", { n }),
  });
  const state = ({ unit }: DetectorRow): DetectorState => (noLicense(unit) ? "license" : stateOf(unit));
  const builtin = ({ unit }: DetectorRow) => unit.properties["builtin"] === true;
  const model = ({ owner }: DetectorRow) => (owner ? modelOf(owner) : "");
  const zone = ({ unit }: DetectorRow) => (isOf(system, unit.kind, "vms.detector/1") ? zoneOf(unit) : null);
  const serverName = (uid: string) => (at?.id === uid ? at.name : servers.get(uid)) ?? uid;
  const facets: Facet<DetectorRow>[] = [
    ...(inFolder ? [inFolder] : []),
    {
      id: "place",
      label: t("det.list.place"),
      of: (r) => (builtin(r) ? "camera" : "server"),
      text: (v) => t(`det.place.${v as "camera" | "server"}`),
    },
    {
      id: "server",
      label: t("contents.dim.server"),
      of: (r) => r.serverId,
      text: serverName,
      sum: (uid) =>
        at?.id === uid && at.opened ? t("place.det.sum.server", { name: serverName(uid) }) : serverName(uid),
    },
    { id: "model", label: t("contents.dim.model"), of: model, text: (v) => v },
    { id: "state", label: t("contents.dim.state"), of: state, text: (v) => t(`det.list.state.${v as DetectorState}`) },
    {
      id: "zone",
      label: t("det.list.zone"),
      of: (r) => zone(r) ?? "",
      text: (v) => t(`det.list.zone.${v as ZoneWord}`),
    },
  ];
  const here: Filter = at ? { [at.of]: at.id } : {};
  /** Стоит в месте списка, что бы ни убрали остальные признаки */
  const placed = (r: DetectorRow) => fits(r, facets, here);
  // Фильтр, который никого не скрывает, консоль не ставит: в открытом месте стоят все детекторы. Смотрим все виды,
  // а не выбранный: пока место прячет хоть один детектор, строка о нём объясняет бледные виды дерева
  const idle = at?.opened === true && rows?.every(placed) === true;
  const by = idle ? null : at;
  const filter: Filter = by ? { ...rest, ...here } : rest;
  /** Папка камеры: внутри выбранной, а без неё — самая глубокая: общие списки вроде «Приоритетные» лежат выше зданий */
  const folderOf = ({ owner }: DetectorRow): FolderCell | null => {
    const own = owner?.folders ?? [];
    const inside = by ? own.filter((uid) => folders.chain(uid).some((f) => f.uid === by.id)) : [];
    const [main] = (inside.length ? inside : own).toSorted(
      (a, b) => folders.chain(b).length - folders.chain(a).length || folders.order(a) - folders.order(b),
    );
    if (main === undefined) return null;
    const chain = folders.chain(main);
    return {
      name: chain.at(-1)?.name ?? "",
      above: chain.at(-2)?.name ?? "",
      more: own.length - 1,
      paths: own.toSorted((a, b) => folders.order(a) - folders.order(b)).map(folders.path),
      order: folders.order(main),
    };
  };
  const first = () => keep(`${LIST}.page`, 1);
  return {
    q,
    setQ: (value: string) => {
      setQ(value);
      first();
    },
    at,
    /** Место, до которого список сужен; null — его нет или оно никого не скрывает */
    by,
    /** Папки не прочитались: место списка назвать нечем */
    error: at === undefined ? folders.error : null,
    retry: folders.retry,
    hasFolders: inFolder !== null,
    facets,
    filter,
    setFilter: ({ folder = "", ...others }: Filter) => {
      if (idle && !folder) {
        // Места в фильтре нет: ни признаки, ни сброс его не меняют
        setRest(others);
        first();
        return;
      }
      // Сервер из адреса — место списка, пока его не сняли и не выбрали папку
      const stays = !folder && at?.of === "server" && others["server"] === at.id;
      const next = stays ? at.id : folder;
      setRest(stays ? Object.fromEntries(Object.entries(others).filter(([id]) => id !== "server")) : others);
      first();
      takePlace(next);
      if (next !== (at?.id ?? "")) goList(next);
    },
    kindOf,
    /** Слова поиска есть в строке */
    worded: (r: DetectorRow) => !q || matches(q, r.unit.name, kindOf(r), r.owner?.name ?? "", model(r)),
    fits: (r: DetectorRow) => fits(r, facets, filter),
    placed,
    /** Что написано в ячейках */
    row: (r: DetectorRow): TableRow => ({
      ...r,
      kind: kindOf(r),
      place: builtin(r) ? t("det.place.camera") : serverName(r.serverId) || t("det.place.server"),
      builtin: builtin(r),
      model: model(r),
      zone: zone(r),
      state: state(r),
      folder: once(() => folderOf(r)),
    }),
  };
}
