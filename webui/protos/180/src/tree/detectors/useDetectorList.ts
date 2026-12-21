import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { keep, useKept, useKeptQuery } from "../../core/kept";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { modelOf } from "../../core/units/modelOf";
import { useFolders } from "../../core/units/useFolders";
import { fits, type Facet, type Filter } from "../../form/Facets";
import { useNames } from "../../form/RefField";
import { matches } from "../../ui/pages";
import type { TableRow } from "./DetectorTable";
import { chooseKind, useKindChoice } from "./kindChoice";
import { stateOf, zoneOf, type DetectorRow, type DetectorState, type Scope, type ZoneWord } from "./rows";
import { useDetectorKind, useDetectors } from "./useDetectors";
import { useNoLicense } from "./useNoLicense";

interface Options {
  /** Чья это страница: у неё свой поиск и свой фильтр. Нет — общий список среза, его вид выбирают и в дереве */
  place?: string;
  /** Папка камеры — фильтром и столбцом */
  folders?: boolean;
}
/** Ключ, под которым консоль помнит папку, поставленную фильтром при переходе с другого среза. */
export const FOLDER_FROM = "dets.from";

/** Список детекторов: поиск, фильтр и строки таблицы. */
export function useDetectorList(scope: Scope, { place, folders = false }: Options = {}) {
  const t = useT();
  const system = useSystem();
  const { rows, error, retry } = useDetectors(scope);
  const kindOf = useDetectorKind();
  const noLicense = useNoLicense(rows?.map((r) => r.unit) ?? []);
  const name = place === undefined ? "dets" : `dets:${place}`;
  const [q, setQ] = useKeptQuery(name);
  const [rest, setRest] = useKept<Filter>("dets.filter", {}, place ?? "");
  const [from] = useKept(FOLDER_FROM, "");
  const inTree = useKindChoice();
  const kind = place === undefined ? inTree : (rest["kind"] ?? null);
  const filter: Filter = kind === null ? rest : { ...rest, kind };
  const servers = useNames([...new Set(rows?.flatMap((r) => r.serverId || []))].slice(0, system.limits.idsMax));
  const tree = useFolders(folders);
  const state = (u: Unit): DetectorState => (noLicense(u) ? "license" : stateOf(u));
  const byId = new Map(rows?.map((r) => [r.unit.uid, r]));
  const ofRow = (of: (r: DetectorRow) => string) => (u: Unit) => {
    const row = byId.get(u.uid);
    return row ? of(row) : "";
  };
  const standsAt = (r: DetectorRow | undefined) => (r?.unit.properties["builtin"] === true ? "camera" : "server");
  const model = (r: DetectorRow | undefined) => (r?.owner ? modelOf(r.owner) : "");
  const isDetector = (r: DetectorRow) => isOf(system, r.unit.kind, "vms.detector/1");
  const serverName = (uid: string) => servers.get(uid) ?? uid;
  const inFolders = (r: DetectorRow | undefined) => (r?.owner?.folders ?? []).map((uid) => tree.chain(uid));
  const facets: Facet[] = [
    { id: "kind", label: t("det.list.kinds"), of: ofRow(kindOf), text: (v) => v },
    ...(folders
      ? [
          {
            id: "folder",
            label: t("det.list.folders"),
            // Папка собирает и детекторы подпапок
            of: (u: Unit) => [...new Set(inFolders(byId.get(u.uid)).flatMap((c) => c.map((f) => f.uid)))],
            text: tree.path,
          },
        ]
      : []),
    {
      id: "place",
      label: t("det.list.place"),
      of: (u) => standsAt(byId.get(u.uid)),
      text: (v) => t(`det.place.${v as "camera" | "server"}`),
    },
    { id: "server", label: t("contents.dim.server"), of: (u) => byId.get(u.uid)?.serverId ?? "", text: serverName },
    { id: "model", label: t("contents.dim.model"), of: (u) => model(byId.get(u.uid)), text: (v) => v },
    { id: "state", label: t("contents.dim.state"), of: state, text: (v) => t(`det.list.state.${v as DetectorState}`) },
    {
      id: "zone",
      label: t("det.list.zone"),
      of: ofRow((r) => (isDetector(r) ? zoneOf(r.unit) : "")),
      text: (v) => t(`det.list.zone.${v as ZoneWord}`),
    },
  ];
  const found = rows?.filter((r) => matches(q, r.unit.name, kindOf(r), r.owner?.name ?? "", model(r))) ?? [];
  const shown = found
    .filter((r) => fits(r.unit, facets, filter))
    .map((r): TableRow => ({
      ...r,
      kind: kindOf(r),
      place: standsAt(r) === "camera" ? t("det.place.camera") : serverName(r.serverId) || t("det.place.server"),
      builtin: standsAt(r) === "camera",
      model: model(r),
      zone: isDetector(r) ? zoneOf(r.unit) : null,
      state: state(r.unit),
      ...(folders && {
        folder: inFolders(r)
          .flatMap((c) => c.at(-1)?.name ?? [])
          .join(", "),
        folderTip: (r.owner?.folders ?? []).map(tree.path).join("\n"),
      }),
    }));
  const first = () => keep(`${name}.page`, 1);
  return {
    name,
    rows,
    error,
    retry,
    kind,
    q,
    setQ: (value: string) => {
      setQ(value);
      first();
    },
    facets,
    filter,
    setFilter: ({ kind: next, ...others }: Filter) => {
      if (place === undefined) chooseKind(next ?? null);
      setRest(place === undefined || next === undefined ? others : { ...others, kind: next });
      first();
    },
    /** Папку поставила консоль: строка фильтра называет причину */
    why: folders && from !== "" && filter["folder"] === from ? ("det.list.fromFolder" as const) : undefined,
    found,
    shown,
  };
}
export type DetectorListState = ReturnType<typeof useDetectorList>;
