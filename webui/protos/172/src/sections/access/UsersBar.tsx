import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { saveCsv } from "../../ui/csv";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { usersCsv } from "./csv";
import { startGroup } from "./GroupDialog";
import { addMembers, removeMembers } from "./edits";
import type { User, UserGroup } from "./model";
import { PickBar, type Selection } from "./Picks";
import { useCatalogs } from "./useCatalogs";
import { useUserChanges } from "./useUserChanges";

const NOTHING = () => undefined;

interface Props {
  found: readonly User[];
  /** Подпись «выбрать всех», если не «всех найденных» */
  all?: MessageKey;
  selection: Selection;
}
/** Действия над выбранными пользователями: всё идёт в черновик. */
export function UsersBar({ found, all, selection }: Props) {
  const t = useT();
  const { can, feature } = useSystem();
  const { state, change } = useAccess();
  const catalogs = useCatalogs() === true;
  const ids = [...selection.ids];
  const users = state.users.filter((u) => selection.ids.has(u.id));
  const total = ids.length;
  const { ask, turnOn, windows } = useUserChanges(ids);
  const ldap = users.filter((u) => u.catalogId).length;
  const picked: MessageKey = !catalogs
    ? "access.picked"
    : ldap === 0
      ? "lists.picked.local"
      : ldap === total
        ? "lists.picked.ldap"
        : "lists.picked.both";
  const save = () => {
    const list = total ? users : found;
    if (list.length) saveCsv("users.csv", usersCsv(state, list));
    toast(list.length ? t("access.exported", { n: list.length }) : t("access.exportNone"));
  };
  const entry = (x: { id: string; name: string }, note: string, onPick: () => void, disabled = false): MenuEntry => ({
    id: x.id,
    label: (
      <>
        {x.name}
        <small>{note}</small>
      </>
    ),
    disabled,
    onPick,
  });
  // Встроенного пользователя не удаляют: остальные выбранные удаляются
  const removable = users.filter((u) => !u.builtin);
  const groups = state.groups.map((g) => ({ g, inside: ids.filter((id) => g.memberIds.includes(id)) }));
  // Состав группы каталога ведёт каталог
  const locked = (g: UserGroup) => entry(g, t("access.byCatalog"), NOTHING, true);
  const toGroup = groups.map(({ g, inside: { length: n } }) => {
    if (g.source) return locked(g);
    const note = n ? t("access.alreadyIn", { n, total }) : t("access.nMembers", { n: g.memberIds.length });
    const onPick = () => {
      if (change(addMembers(g.id, ids))) toast(t("access.groupJoined", { name: g.name, n: total - n }));
    };
    return entry(g, note, onPick, n === total);
  });
  toGroup.push({ id: "gap", gap: true });
  toGroup.push({ id: "new", label: t("access.newGroupMenu"), onPick: () => startGroup(ids) });
  const fromGroup = groups
    .filter(({ inside }) => inside.length)
    .map(({ g, inside }) => {
      if (g.source) return locked(g);
      const onPick = () => {
        if (change(removeMembers(g.id, inside))) toast(t("access.groupLeft", { name: g.name, n: inside.length }));
      };
      return entry(g, t("access.inGroupOf", { n: inside.length, total }), onPick);
    });
  const menu = (label: string, items: MenuEntry[], empty?: ReactNode) => (
    <Menu
      look="wide"
      button={
        <Button small disabled={!total}>
          {label}
        </Button>
      }
      items={items.length ? items : [{ id: "none", gap: true, label: empty }]}
    />
  );
  const button = (label: string, onClick: () => void) => (
    <Button small disabled={!total} onClick={onClick}>
      {label}
    </Button>
  );
  return (
    <>
      <PickBar found={found} selection={selection} picked={picked} {...(all && { all })}>
        {button(t("access.giveRole"), () => ask("assign"))}
        {button(t("access.dropRoleMenu"), () => ask("drop"))}
        {button(t("access.move.menu"), () => ask("move"))}
        {feature("accessRoleUntil") && button(t("access.roleTerm"), () => ask("term"))}
        {button(t("access.turnOn"), turnOn)}
        {button(t("access.turnOff"), () => ask("off"))}
        {button(t("access.accountTerm"), () => ask("expires"))}
        {can("listAccessGroups") && (
          <>
            {menu(t("access.toGroup"), toGroup)}
            {menu(t("access.fromGroup"), fromGroup, t("access.pickedNoGroups"))}
          </>
        )}
        <Button
          small
          title={total ? t("access.exportPicked", { n: total }) : t("access.exportFound", { n: found.length })}
          onClick={save}
        >
          {t("access.exportCsv")}
        </Button>
        <Button
          small
          danger
          disabled={!removable.length}
          title={total && !removable.length ? t("access.builtin.keepUser") : undefined}
          onClick={() => ask("delete")}
        >
          {t("access.deleteMenu")}
        </Button>
      </PickBar>
      {windows}
    </>
  );
}
