import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { useDomainChoice, useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { groupsOf, treeAt, type Grouping, type SliceId } from "../core/kinds/system";
import { useNav } from "../core/nav/nav";
import { gpuId } from "../core/units/group";
import { createBranchReader } from "./branchReader";
import { kindRows } from "./detectors/kindRows";
import { useDetectorFilter } from "./detectors/useDetectorFilter";
import { ALL, useDetectorKind, useDetectors, useInputs } from "./detectors/useDetectors";
import { isOf } from "../core/kinds/abilities";
import { gpuModel, useGpuCameras } from "./gpu";
import { useFolderPlan } from "./folderMoves";
import { fillWith, moveNodes, useMoved } from "./movedUnits";
import { buildRows, type Pinned } from "./rows";
import { treeShape } from "./shape";
import { ALL_SLICES, isOpen, treeState } from "./treeState";
import { useWait } from "../ui/useWait";
import { useServerList, useArchiveList } from "./useSliceCounts";
import { sliceUnits } from "./sliceUnits";
import { useAllFolders } from "./useAllFolders";
import { useSliceFill, useSliceFilling } from "./useSliceFill";

const NO_TREE = { slices: [], layouts: [] };

/** Раздел с деревом, срез и группировка: из места, затем прежний выбор, затем первая из возможных. */
export function useTreeView() {
  const system = useSystem();
  const { kinds } = system;
  const place = useNav((s) => s.place);
  const section = treeAt(system, place);
  const { slices, layouts } = section ?? NO_TREE;
  const groupOf = useStore(treeState, (s) => s.groupOf);
  const slice: SliceId = slices.find((s) => s === place.slice) ?? slices[0] ?? "all";
  const groups = useMemo(() => groupsOf(slice, layouts, kinds), [slice, layouts, kinds]);
  // «Папки» — одно положение на все срезы
  const folders = groupOf[ALL_SLICES] !== "off";
  const group: Grouping =
    groups.find((g) => place.slice === slice && g === place.group) ??
    groups.find((g) => (g === "folder") === folders) ??
    groups[0] ??
    "layout";
  return { section, slices, slice, group, groups, folders, view: `${slice}|${group}` };
}

/** Строки дерева среза. */
export function useTreeRows({ slice, group, view }: ReturnType<typeof useTreeView>, pinned: Pinned) {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const [reader] = useState(() => createBranchReader(client));
  const read = useSyncExternalStore(reader.subscribe, reader.get);
  const moved = useMoved();
  const folders = useFolderPlan()?.moves;
  const branches = useMemo(() => moveNodes(read, moved, folders), [read, moved, folders]);
  const saved = useStore(treeState, (s) => s.open[view]);
  const domain = useDomainChoice();
  const areas = useDomains().data;
  const servers = useServerList();
  const archives = useArchiveList();
  const served = useSliceFill(slice, group);
  const { all } = useAllFolders();
  const fill = useMemo(() => {
    const own = sliceUnits(system.kinds, slice)?.kinds;
    const pathOf = (uid: string) => all?.find((f) => f.uid === uid)?.path ?? [uid];
    return fillWith(served, moved, folders ?? [], pathOf, (kind) => own?.includes(kind) === true);
  }, [served, moved, folders, all, system, slice]);
  const filling = useWait(useSliceFilling(slice, group));
  const gpuCameras = useGpuCameras(saved?.some((id) => id.startsWith(gpuId(""))) === true);
  const gpus = useMemo(() => new Map(servers?.flatMap((s) => gpuModel(s))), [servers]);
  const shape = useMemo(
    () =>
      treeShape(
        system,
        slice,
        group,
        {
          nofolder: t("tree.group.nofolder"),
          unalloc: t("server.unallocated"),
          svcs: t("tree.group.svcs"),
          norec: t("tree.group.norec"),
          asnet: t("tree.group.asnet"),
          asbare: t("tree.group.asbare"),
          unlinked: t("tree.group.unlinked"),
        },
        domain,
        { servers: servers?.map((s) => s.uid), archives, domains: areas ?? [], fill, filling, gpus, gpuCameras },
      ),
    [system, slice, group, t, domain, servers, archives, areas, fill, filling, gpus, gpuCameras],
  );
  // Область по умолчанию раскрыта
  const domains = useMemo(
    () => new Set([...branches].flatMap(([key, b]) => (key.endsWith("|") ? b.nodes.map((n) => n.id) : []))),
    [branches],
  );
  const opened = useMemo(() => new Set(saved), [saved]);
  const usual = useMemo(
    () => buildRows(shape, branches, (id) => opened.has(id) || (domains.has(id) && isOpen(saved, id, true)), pinned),
    [shape, branches, opened, domains, saved, pinned],
  );
  const node = useNav((s) => s.place.node);
  const byKind = slice === "det" && group !== "folder";
  const detectors = useDetectors(byKind ? ALL : undefined).rows;
  const kindOf = useDetectorKind();
  // Дерево и список смотрят на один фильтр: чего нет в списке, то в дереве бледное
  const list = useDetectorFilter(detectors);
  const inputs = useInputs(byKind);
  const { rows, wanted } = byKind
    ? kindRows(
        detectors ?? [],
        kindOf,
        t("det.list.all"),
        branches,
        (id) => opened.has(id),
        node ?? null,
        {
          rows: inputs,
          name: t("det.inputs"),
          isCamera: (owner) => isOf(system, owner.kind, "vms.camera/1"),
        },
        { fits: (r) => list.worded(r) && list.fits(r), tip: t("place.det.noneFit") },
      )
    : usual;
  useEffect(() => {
    reader.want(wanted);
  }, [reader, wanted]);
  useEffect(
    () => () => {
      reader.want([]);
    },
    [reader],
  );
  // Видам ветки не нужны: дерево готово, когда прочитаны детекторы
  const loaded = byKind ? detectors !== undefined : branches.size > 0;
  return { rows, shape, loaded, more: reader.more };
}
