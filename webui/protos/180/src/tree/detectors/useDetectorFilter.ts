import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { keep, useKept, useKeptQuery } from "../../core/kept";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { modelOf } from "../../core/units/modelOf";
import { useFolders } from "../../core/units/useFolders";
import { fits, type Facet, type Filter } from "../../form/Facets";
import { useNames } from "../../form/RefField";
import { useFolderFacet } from "../../form/useFolderFacet";
import { matches } from "../../ui/pages";
import type { FolderCell, TableRow } from "./DetectorTable";
import { forgetOpened, LIST, useListFolder, useListGo } from "./listFolder";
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
  const folder = useListFolder();
  const goList = useListGo();
  const folders = useFolders();
  const servers = useNames([...new Set(rows?.flatMap((r) => r.serverId || []))].slice(0, system.limits.idsMax));
  const inFolder = useFolderFacet<DetectorRow>({
    unit: (r) => r.owner,
    opened: folder?.opened,
    count: (n) => t("place.det.count", { n }),
  });
  const state = ({ unit }: DetectorRow): DetectorState => (noLicense(unit) ? "license" : stateOf(unit));
  const builtin = ({ unit }: DetectorRow) => unit.properties["builtin"] === true;
  const model = ({ owner }: DetectorRow) => (owner ? modelOf(owner) : "");
  const zone = ({ unit }: DetectorRow) => (isOf(system, unit.kind, "vms.detector/1") ? zoneOf(unit) : null);
  const serverName = (uid: string) => servers.get(uid) ?? uid;
  const facets: Facet<DetectorRow>[] = [
    ...(inFolder ? [inFolder] : []),
    {
      id: "place",
      label: t("det.list.place"),
      of: (r) => (builtin(r) ? "camera" : "server"),
      text: (v) => t(`det.place.${v as "camera" | "server"}`),
    },
    { id: "server", label: t("contents.dim.server"), of: (r) => r.serverId, text: serverName },
    { id: "model", label: t("contents.dim.model"), of: model, text: (v) => v },
    { id: "state", label: t("contents.dim.state"), of: state, text: (v) => t(`det.list.state.${v as DetectorState}`) },
    {
      id: "zone",
      label: t("det.list.zone"),
      of: (r) => zone(r) ?? "",
      text: (v) => t(`det.list.zone.${v as ZoneWord}`),
    },
  ];
  const filter: Filter = folder ? { ...rest, folder: folder.id } : rest;
  /** Папка камеры: внутри выбранной, а без неё — самая глубокая: общие списки вроде «Приоритетные» лежат выше зданий */
  const folderOf = ({ owner }: DetectorRow): FolderCell | null => {
    const own = owner?.folders ?? [];
    const inside = folder ? own.filter((uid) => folders.chain(uid).some((f) => f.uid === folder.id)) : [];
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
    folder,
    hasFolders: inFolder !== null,
    facets,
    filter,
    setFilter: ({ folder: next = "", ...others }: Filter) => {
      setRest(others);
      first();
      if (next === (folder?.id ?? "")) return;
      forgetOpened();
      goList(next);
    },
    kindOf,
    /** Слова поиска есть в строке */
    worded: (r: DetectorRow) => matches(q, r.unit.name, kindOf(r), r.owner?.name ?? "", model(r)),
    fits: (r: DetectorRow) => fits(r, facets, filter),
    inFolder: (r: DetectorRow) => !folder || !inFolder || [inFolder.of(r)].flat().includes(folder.id),
    /** Что написано в ячейках */
    row: (r: DetectorRow): TableRow => ({
      ...r,
      kind: kindOf(r),
      place: builtin(r) ? t("det.place.camera") : serverName(r.serverId) || t("det.place.server"),
      builtin: builtin(r),
      model: model(r),
      zone: zone(r),
      state: state(r),
      folder: folderOf(r),
    }),
  };
}
