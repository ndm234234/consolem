import { useState } from "react";
import { useDomains } from "../../core/domain/domain";
import { toggleFavorite, useFavorites } from "../../core/favorites";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { canDelete, isDriverOwned } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { IconName } from "../../ui/Icon";
import type { MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { RemoveDialog } from "../RemoveDialog";
import { clearSelection } from "../selection";
import { useAccept } from "../servers/AcceptDialog";
import { ExcludeDialog } from "../servers/ExcludeDialog";
import { useTreeView } from "../useTree";
import { bulk, setChange } from "./draft";
import { bulkFields, commonActions } from "./fields";
import { MenuLabel } from "./MenuLabel";
import { NO_CHANGE, type Change, type World } from "./plan";
import { RenameDialog } from "./RenameDialog";
import { useKeepOnly, useScopeText } from "./Scope";
import { soloOf } from "./scopeOf";
import { useCsv } from "./useCsv";
import type { Selected } from "./useSelected";
import { useSolo, type SoloActions } from "./useSolo";

interface Does {
  plan: (change: Change) => void;
  /** К полю «Имя пользователя» */
  access: () => void;
}
/** «Ещё» выборки: пункты и окна, которые они открывают. */
export function useMore(selected: Selected, world: World, does: Does) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const keep = useKeepOnly();
  const { slice } = useTreeView();
  const favorites = useFavorites();
  const save = useCsv(selected);
  const what = useScopeText();
  const [open, setOpen] = useState<"rename" | "exclude" | "remove" | "removeSolo" | null>(null);
  const { units, targets } = selected;
  const total = units.length;
  // Источники под IP-сервером ведёт драйвер: «Удалить» их не считает
  const driven = units.filter((u) => isDriverOwned(system, u)).length;
  const solo = useSolo(
    targets.filter((u) => soloOf(system, u.kind)),
    world,
  );
  const { accept, dialog } = useAccept("");
  const close = () => setOpen(null);

  const renamed = targets.filter(world.canRename);
  const keyed = targets.filter((u) => !soloOf(system, u.kind) && bulkFields(system, [u]).some(([f]) => f === "login"));
  const count = (label: string, n: number) => t(what ? "bulk.menu.of" : "bulk.menu.count", { label, n, total });
  const item = (id: string, label: string, onPick: () => void, icon?: IconName) => ({
    id,
    onPick,
    label: <MenuLabel icon={icon}>{label}</MenuLabel>,
  });
  const all = (label: string) => t("bulk.menu.count", { label, n: total });
  const domains = (useDomains().data ?? []).map((d) => ({
    ...item(`accept:${d.uid}`, count(t("bulk.menu.accept", { name: d.name }), solo.found.length), () =>
      accept(solo.found, d),
    ),
    disabled: d.status?.link === "offline",
  }));
  const star = () => {
    for (const { uid, name } of units)
      if (!favorites.some((f) => f.id === uid)) toggleFavorite({ id: uid, name, slice });
    toast(t("bulk.starred", { n: total }));
  };
  const ids = (list: readonly { uid: string }[]) => list.map((u) => u.uid);
  const cameras = t("bulk.menu.count", { label: t("bulk.menu.cameras"), n: solo.cameras.length });
  const items: MenuEntry[] = [
    { id: "to", gap: true, label: what ? t("bulk.menu.part", { what }) : t("bulk.menu.targets") },
    ...(keyed.length ? [item("access", count(t("bulk.menu.access"), keyed.length), does.access)] : []),
    ...(renamed.length ? [item("rename", count(t("bulk.menu.rename"), renamed.length), () => setOpen("rename"))] : []),
    ...commonActions(system, targets).map((a) =>
      item(`do:${a.id}`, text(a.label) || a.id, () => does.plan({ ...NO_CHANGE, action: a.id })),
    ),
    ...(solo.excluded.length
      ? [item("exclude", count(t("server.exclude.menu"), solo.excluded.length), () => setOpen("exclude"))]
      : []),
    ...(solo.found.length ? domains : []),
    ...(solo.cameras.length ? [item("cameras", cameras, solo.markCameras, "square-check")] : []),
    ...(what
      ? [item("only", t("bulk.menu.count", { label: t("bulk.only"), n: targets.length }), () => keep(ids(targets)))]
      : []),
    { id: "gap", gap: true },
    { id: "all", gap: true, label: t("bulk.menu.all", { n: total }) },
    item("star", all(t("bulk.menu.star")), star, "star"),
    item("csv", all(t("bulk.menu.csv")), save),
    item("clear", t("tree.menu.clear"), clearSelection),
    ...(units.some((u) => canDelete(system, u.kind) && !isDriverOwned(system, u))
      ? [
          { id: "gap2", gap: true as const },
          item("delete", t("bulk.menu.count", { label: t("tree.menu.delete"), n: total - driven }), () =>
            setOpen("remove"),
          ),
        ]
      : []),
  ];
  const actions: SoloActions = {
    ...solo,
    domains,
    rename: () => setOpen("rename"),
    exclude: () => setOpen("exclude"),
    remove: () => setOpen("removeSolo"),
  };
  const dialogs = (
    <>
      {dialog}
      {open === "rename" && (
        <RenameDialog
          units={renamed}
          total={total}
          world={world}
          onClose={close}
          onPlan={(template) => {
            close();
            setChange({ template });
            does.plan(bulk.getState().change);
          }}
        />
      )}
      {open === "exclude" && <ExcludeDialog servers={solo.excluded} onClose={close} />}
      {open === "remove" && <RemoveDialog ids={ids(units)} onClose={close} />}
      {open === "removeSolo" && <RemoveDialog ids={ids(solo.removed)} onClose={close} />}
    </>
  );
  return { items, actions, dialogs, save };
}
