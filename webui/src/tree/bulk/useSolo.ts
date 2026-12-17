import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { canDelete, canExclude, isDriverOwned } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import type { MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { selection, useMark } from "../selection";
import { isAllocated } from "../servers/useServerMove";
import { bulk } from "./draft";
import type { World } from "./plan";
import { soloOf } from "./scopeOf";

/** Что можно сделать вместе с теми, кого настраивают по одному. */
export interface SoloActions {
  cameras: readonly string[];
  renamed: readonly Unit[];
  /** Серверы вне домена */
  found: readonly Unit[];
  excluded: readonly Unit[];
  removed: readonly Unit[];
  /** Домены, куда принять найденных */
  domains: MenuEntry[];
  markCameras: () => void;
  rename: () => void;
  exclude: () => void;
  remove: () => void;
}
export function useSolo(solo: readonly Unit[], world: World) {
  const t = useT();
  const mark = useMark();
  const client = useQueryClient();
  const system = useSystem();
  const holders = solo.flatMap(({ uid, kind }) => {
    const code = soloOf(system, kind);
    const by =
      code === "server"
        ? { serverId: uid }
        : code === "folder"
          ? { folderId: uid }
          : code === "archive"
            ? { archiveId: uid }
            : null;
    return by ? [{ uid, by }] : [];
  });
  const { data: cameras = [] } = useQuery({
    queryKey: ["units", "soloCameras", holders.map((h) => h.uid)],
    enabled: holders.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const lists = await Promise.all(
        holders.map(({ by }) => client.query(unitsQuery({ implements: "vms.camera/1", ...by }))),
      );
      return [...new Set(lists.flat().map((c) => c.uid))];
    },
  });
  const servers = solo.filter((u) => canExclude(system, u.kind));
  const own = holders.length ? cameras : [];
  return {
    cameras: own,
    renamed: solo.filter(world.canRename),
    found: servers.filter((s) => !isAllocated(s)),
    excluded: servers.filter(isAllocated),
    removed: solo.filter((u) => {
      const code = soloOf(system, u.kind);
      return code !== "server" && code !== "domain" && canDelete(system, u.kind) && !isDriverOwned(system, u);
    }),
    markCameras: () => {
      const was = [...selection.getState().ids];
      mark(own, true, { fresh: true });
      bulk.setState({ scope: {} });
      toast(t("bulk.camerasMarked", { n: own.length }), {
        label: t("common.undo"),
        run: () => mark(was, true, { fresh: true }),
      });
    },
  };
}
