import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { saveCsv } from "../../ui/csv";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { BulkAssign, BulkExpires, BulkTerm } from "./BulkDialogs";
import { usersCsv } from "./csv";
import { DeleteUsers } from "./Delete";
import { startGroup } from "./GroupDialog";
import { addMembers, patchUsers, removeMembers, unassign } from "./edits";
import type { User, UserGroup } from "./model";
import { allRoleIds } from "./people";
import { PickBar, type Selection } from "./Picks";
import { useWords } from "./useWords";

type Open = { do: "assign"; roleId: string } | { do: "term" | "expires" | "off" | "delete" } | null;
const NOTHING = () => undefined;

/** Действия над выбранными пользователями: всё идёт в черновик. */
export function UsersBar({ found, selection }: { found: readonly User[]; selection: Selection }) {
  const t = useT();
  const words = useWords();
  const { can, feature } = useSystem();
  const { state, change } = useAccess();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const ids = [...selection.ids];
  const users = state.users.filter((u) => selection.ids.has(u.id));
  const total = ids.length;
  const turn = (enabled: boolean) => {
    if (change(patchUsers(ids, () => ({ enabled }))))
      toast(t(enabled ? "access.turnedOn" : "access.turnedOff", { n: total }));
  };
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
  const assign = state.roles.map((r) => entry(r, words.rights(r), () => setOpen({ do: "assign", roleId: r.id })));
  const drop = state.roles.flatMap((r) => {
    const n = users.filter((u) => u.roleIds.includes(r.id)).length;
    const via = users.filter((u) => allRoleIds(state, u).includes(r.id)).length - n;
    if (!n && !via) return [];
    const note = [t("access.heldOf", { n, total }), via && t("access.heldVia", { n: via })].filter(Boolean).join(" ");
    const onPick = () => {
      if (change(unassign(ids, r.id))) toast(t("access.roleDropped", { name: r.name, n }));
    };
    return [entry(r, note, onPick, !n)];
  });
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
      <PickBar found={found} selection={selection}>
        {menu(t("access.giveRole"), assign)}
        {menu(t("access.dropRoleMenu"), drop, t("access.pickedNoRoles"))}
        {feature("accessRoleUntil") && button(t("access.roleTerm"), () => setOpen({ do: "term" }))}
        {button(t("access.turnOn"), () => turn(true))}
        {button(t("access.turnOff"), () => setOpen({ do: "off" }))}
        {button(t("access.accountTerm"), () => setOpen({ do: "expires" }))}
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
        <Button small danger disabled={!total} onClick={() => setOpen({ do: "delete" })}>
          {t("access.deleteMenu")}
        </Button>
      </PickBar>
      {open?.do === "assign" && <BulkAssign ids={ids} roleId={open.roleId} onClose={close} />}
      {open?.do === "term" && <BulkTerm ids={ids} onClose={close} />}
      {open?.do === "expires" && <BulkExpires ids={ids} onClose={close} />}
      {open?.do === "delete" && <DeleteUsers users={users} onClose={close} />}
      {open?.do === "off" && (
        <Confirm
          title={t("access.turnOffAsk", { n: total })}
          action={t("access.turnOff")}
          onClose={close}
          onConfirm={() => turn(false)}
        >
          {t("access.turnOffNote")}
        </Confirm>
      )}
    </>
  );
}
