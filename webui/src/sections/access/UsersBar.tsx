import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Menu, MenuAt, type MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { useExportUsers } from "./ExportUsers";
import { startGroup } from "./GroupDialog";
import { addMembers, removeMembers } from "./edits";
import type { User, UserGroup } from "./model";
import { PickBar, type Selection } from "./Picks";
import { useTwoFactorPicked } from "./useTwoFactorPicked";
import { useCatalogs } from "./useCatalogs";
import { useUserChanges, type UserChange } from "./useUserChanges";

const NOTHING = () => undefined;

interface Props {
  found: readonly User[];
  /** Подпись «выбрать всех», если не «всех найденных»; null — ссылки нет */
  all?: MessageKey | null;
  selection: Selection;
}
/** Действия над выбранными пользователями: всё идёт в черновик. */
export function UsersBar({ found, all, selection }: Props) {
  const t = useT();
  const { can, feature } = useSystem();
  const { state, change } = useAccess();
  const catalogs = useCatalogs() === true;
  const save = useExportUsers();
  const ids = [...selection.ids];
  const users = state.users.filter((u) => selection.ids.has(u.id));
  const total = ids.length;
  const { ask, turnOn, windows } = useUserChanges(ids);
  const [more, setMore] = useState<HTMLButtonElement | null>(null);
  const twoFactor = useTwoFactorPicked(ids);
  // Список групп и команды 2FA открываются вместо «Ещё», у той же кнопки
  const [picking, setPicking] = useState<"to" | "from" | "twoFactor" | null>(null);
  const ldap = users.filter((u) => u.catalogId).length;
  const from: MessageKey = ldap === 0 ? "lists.from.local" : ldap === total ? "lists.from.ldap" : "lists.from.both";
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
  const removable = users.some((u) => !u.builtin);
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
  const command = (id: UserChange, label: string): MenuEntry => ({ id, label, onPick: () => ask(id) });
  const commands: MenuEntry[] = [
    { id: "roles", gap: true, label: t("access.roles") },
    command("drop", t("access.dropRoleMenu")),
    command("move", t("access.move.menu")),
    ...(feature("accessRoleUntil") ? [command("term", t("access.roleTerm"))] : []),
    { id: "account", gap: true, label: t("access.account") },
    { id: "on", label: t("access.turnOn"), onPick: turnOn },
    command("off", t("access.turnOff")),
    command("expires", t("access.accountTerm")),
    ...(twoFactor.items
      ? [
          {
            id: "twoFactor",
            label: t("lists.more.twoFactor"),
            disabled: twoFactor.off !== undefined,
            title: twoFactor.off ?? t("twoFactor.bulk.hint"),
            onPick: () => setPicking("twoFactor"),
          },
        ]
      : []),
    ...(can("listAccessGroups")
      ? [
          { id: "groups", gap: true as const, label: t("lists.more.groups") },
          { id: "to", label: t("access.toGroup"), onPick: () => setPicking("to") },
          {
            id: "from",
            label: t("access.fromGroup"),
            disabled: !fromGroup.length,
            title: fromGroup.length ? undefined : t("access.pickedNoGroups"),
            onPick: () => setPicking("from"),
          },
        ]
      : []),
    { id: "exportGap", gap: true },
    { id: "export", label: t("lists.more.export", { n: total }), onPick: () => save(users) },
    { id: "deleteGap", gap: true },
    {
      ...command("delete", t("access.deleteMenu")),
      className: "acc-more-last",
      danger: true,
      disabled: !removable,
      title: removable ? undefined : t("access.builtin.keepUser"),
    },
  ];
  const lists = { to: toGroup, from: fromGroup, twoFactor: twoFactor.items ?? [] };
  return (
    <>
      <PickBar found={found} selection={selection} from={catalogs ? t(from) : undefined} all={all}>
        <Button small onClick={() => ask("assign")}>
          {t("access.giveRole")}
        </Button>
        <Menu
          look="wide"
          align="end"
          button={
            <Button small ref={setMore}>
              {t("common.more")}
              <ButtonChevron />
            </Button>
          }
          items={commands}
        />
      </PickBar>
      {picking && more && total > 0 && (
        <MenuAt look="wide" align="end" anchor={more} items={lists[picking]} onClose={() => setPicking(null)} />
      )}
      {windows}
      {twoFactor.windows}
    </>
  );
}
