import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { schedulesQuery } from "../../core/schedules";
import { useMovedFolders, withParents } from "../../core/units/folderParents";
import { unitsQuery } from "../../core/units/lists";
import type { ComboOption } from "../../ui/Combo";
import { takesNew, useArchiveWords } from "../storage/archive";
import { useNames } from "../RefField";
import { isRecordMode, type RecordMode } from "./device";

/** Домен, в который добавляют: серверы, хранилища, расписания. */
export interface Facts {
  domainId: string;
  servers: readonly Unit[];
  /** Сервер, на который встаёт устройство, если человек его не выбрал */
  firstServer: string;
  offline: ReadonlySet<string>;
  /** Хранилища, куда камеры сервера пишут сами */
  archives: (serverId: string) => readonly Unit[];
  /** Они же для списка, с видом и владельцем. Сервер не выбран — хранилища всего домена */
  archiveOptions: (serverId: string) => readonly ComboOption[];
  /** Сервер хранилища; у сетевого — "" */
  archiveServer: (archiveId: string) => string;
  /** Папки домена с путём */
  folders: readonly ComboOption[];
  modes: (archiveId: string) => readonly RecordMode[];
  schedules: readonly { id: string; name: string }[];
}

export function useFacts(domainId: string): Facts {
  const { kinds, can, allows } = useSystem();
  const words = useArchiveWords();
  const on = domainId !== "";
  const servers = useQuery({
    ...unitsQuery({ implements: "vms.server/1", domainId }),
    enabled: on && hasProfile(kinds, "vms.server/1"),
  }).data?.filter((s) => s.properties["allocated"] !== false);
  const archives = useQuery({
    ...unitsQuery({ implements: "vms.archive/1", domainId }),
    // Запись в архив назначает тот, кто настраивает архивы
    enabled: on && allows("ARCHIVES_SETUP") && hasProfile(kinds, "vms.archive/1"),
  }).data?.filter((a) => {
    const spec = kinds.get(a.kind)?.["x-archive"];
    const main = !spec || spec.recordModes.some((m) => m !== "backup");
    return main && takesNew(a) && spec?.admits !== false;
  });
  const folders = useQuery({
    ...unitsQuery({ implements: "core.folder/1", domainId }),
    enabled: on && hasProfile(kinds, "core.folder/1"),
  }).data;
  const moved = useMovedFolders();
  const domainName = useNames(on ? [domainId] : []).get(domainId) ?? "";
  const schedules = useQuery({ ...schedulesQuery, enabled: on && can("listSchedules"), staleTime: 60_000 }).data;
  const list = servers ?? [];
  const alive = list.find((s) => s.status?.link !== "offline") ?? list[0];
  // Своё хранилище сервера — раньше сетевого
  const archivesOf = (serverId: string) => [
    ...(archives ?? []).filter((a) => a.parentId === serverId),
    ...(archives ?? []).filter((a) => a.parentId === null),
  ];
  return {
    domainId,
    servers: list,
    firstServer: alive?.uid ?? "",
    offline: new Set(list.filter((s) => s.status?.link === "offline").map((s) => s.uid)),
    archives: archivesOf,
    archiveOptions: (serverId) =>
      (serverId ? archivesOf(serverId) : (archives ?? [])).map(({ uid, name, kind, parentId }) => ({
        value: uid,
        label: name,
        sub: [words.kind(kind), list.find((x) => x.uid === parentId)?.name ?? domainName].filter(Boolean).join(" · "),
      })),
    archiveServer: (archiveId) => archives?.find((a) => a.uid === archiveId)?.parentId ?? "",
    folders: folderOptions(withParents(folders ?? [], moved)),
    modes: (archiveId) => {
      const kind = archives?.find((a) => a.uid === archiveId)?.kind ?? "";
      const named = kinds.get(kind)?.["x-archive"]?.recordModes.filter(isRecordMode);
      return [
        "none",
        ...(named?.length ? named : (["always", "motion", "sched"] as const)).filter((m) => m !== "none"),
      ];
    },
    // Расписание, которое живёт внутри правила или камеры, другим не предлагают
    schedules: schedules?.filter((s) => !s.owner) ?? [],
  };
}

/** Папки с путём от верхней, по порядку дерева. */
function folderOptions(folders: readonly Unit[]): ComboOption[] {
  const under = (parent: string | null, path: string): ComboOption[] =>
    folders
      .filter((f) => f.parentId === parent)
      .flatMap((f) => [{ value: f.uid, label: path + f.name }, ...under(f.uid, `${path}${f.name} / `)]);
  const known = new Set(folders.map((f) => f.uid));
  const roots = [...new Set(folders.map((f) => f.parentId).filter((p) => p === null || !known.has(p)))];
  return roots.flatMap((p) => under(p, ""));
}
