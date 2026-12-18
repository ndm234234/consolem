import { useState, type ReactElement, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { ContextMenu, PlaceMenu } from "../../ui/ContextMenu";
import { Icon } from "../../ui/Icon";
import type { MenuEntry } from "../../ui/Menu";
import { useAccess } from "./AccessProvider";
import { useCatalogActions } from "./CatalogActions";
import { DeleteRole, useKeepReason } from "./Delete";
import { startGroup } from "./GroupDialog";
import { offeredName } from "./roleName";
import { NO_ONE } from "./roleWho";
import { useBaseRights } from "./useBaseRights";
import { useGroupActions } from "./GroupPage";
import { useRoleSync } from "./RoleSync";
import { catalogOf, groupOf, roleOf, userOf, type AccessRole, type Catalog, type User, type UserGroup } from "./model";
import { useCompare, useGo } from "./useGo";
import { useUserActions } from "./UserPage";
import { useAssignPeople } from "./useAssignPeople";
import { useStartUser } from "./useLoginRules";
import { useUserCommands } from "./useUserCommands";
import { startWizard } from "./wizardStore";

type Draw = (items: MenuEntry[], windows: ReactNode) => ReactNode;
interface Props {
  node: string;
  /** Что показать с пунктами меню */
  draw: Draw;
}
/** Меню роли, пользователя, группы или каталога. */
function NodeMenu({ node, draw }: Props) {
  const { can } = useSystem();
  const { state } = useAccess();
  const [what, id = ""] = node.split(/:(.*)/s);
  const role = what === "role" && roleOf(state, id);
  if (role) return <RoleMenu role={role} draw={draw} />;
  const user = can("applyAccess") && what === "user" && userOf(state, id);
  if (user) return <UserMenu user={user} draw={draw} />;
  const group = can("applyAccess") && can("listAccessGroups") && what === "ug" && groupOf(state, id);
  if (group) return <GroupMenu group={group} draw={draw} />;
  const catalog = can("listAccessGroups") && what === "cat" && catalogOf(state, id);
  if (catalog) return <CatalogMenu catalog={catalog} draw={draw} />;
  return draw([], null);
}
function RoleMenu({ role, draw }: { role: AccessRole; draw: Draw }) {
  const t = useT();
  const compare = useCompare();
  const { can } = useSystem();
  const [deleting, setDeleting] = useState(false);
  const { state, admin } = useAccess();
  const startUser = useStartUser();
  const rightsOf = useBaseRights();
  const keep = useKeepReason()(role);
  const sync = useRoleSync(role);
  const write = can("applyAccess");
  // Мастер с этой ролью-основой; начатый о другом сначала спросит
  const copy = () => {
    const base = `role:${role.id}`;
    const name = offeredName(state, base, t);
    startWizard(
      "role",
      { step: 0, base, role: { ...rightsOf(base), name }, offered: name, touched: false, who: NO_ONE },
      (f) => f.base === base,
    );
  };
  const people = useAssignPeople([role]);
  const give: MenuEntry[] = write
    ? [
        {
          id: "assign",
          label: people.label,
          disabled: people.off !== undefined,
          title: people.off,
          onPick: people.start,
        },
      ]
    : [];
  const create: MenuEntry[] =
    write && (admin || !role.global.unr)
      ? [{ id: "user", label: t("access.user.create"), onPick: () => startUser(role.id) }]
      : [];
  const clone: MenuEntry[] = write ? [{ id: "copy", label: t("access.role.copy"), onPick: copy }] : [];
  const ldap: MenuEntry[] = sync.can
    ? [{ id: "ldap", label: sync.label, disabled: !!sync.off, title: sync.off, onPick: sync.start }]
    : [];
  const remove: MenuEntry[] =
    role.global.unr || !write
      ? []
      : [
          { id: "gap", gap: true },
          {
            id: "delete",
            label: t("access.deleteRole"),
            danger: true,
            disabled: keep !== null,
            title: keep ?? undefined,
            onPick: () => setDeleting(true),
          },
        ];
  return draw(
    [
      { id: "compare", label: t("access.compare"), onPick: () => compare(role.id) },
      ...give,
      ...create,
      ...clone,
      ...ldap,
      ...remove,
    ],
    <>
      {deleting && <DeleteRole role={role} onClose={() => setDeleting(false)} />}
      {sync.window}
      {people.window}
    </>,
  );
}
function UserMenu({ user, draw }: { user: User; draw: Draw }) {
  const commands = useUserCommands(user);
  const { items, windows } = useUserActions(user);
  return draw(
    [...commands.items, ...items],
    <>
      {commands.windows}
      {windows}
    </>,
  );
}
function GroupMenu({ group, draw }: { group: UserGroup; draw: Draw }) {
  const { items, windows } = useGroupActions(group);
  return draw(items, windows);
}
function CatalogMenu({ catalog, draw }: { catalog: Catalog; draw: Draw }) {
  const { items, windows } = useCatalogActions(catalog);
  return draw(items, windows);
}

interface RowProps {
  node: string;
  area: ReactElement;
}
/** Меню правой кнопки у строки таблицы. */
export function RowMenu({ node, area }: RowProps) {
  return <AreaMenu node={node} area={area} none={area} />;
}
/** Меню правой кнопки у строки дерева. */
export function TreeMenu({ node, area }: RowProps) {
  // Меню пустого места дерева у строк без своего меню нет
  const none = (
    <div
      style={{ display: "contents" }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {area}
    </div>
  );
  return <AreaMenu node={node} area={area} none={none} />;
}
function AreaMenu({ node, area, none }: RowProps & { none: ReactElement }) {
  const t = useT();
  const go = useGo();
  const here = useNav((s) => s.place.node) === node;
  const open: MenuEntry[] = here
    ? []
    : [
        { id: "open", label: t("access.open"), main: true, onPick: () => go(node) },
        { id: "openGap", gap: true },
      ];
  return (
    <NodeMenu
      node={node}
      draw={(items, windows) =>
        items.length ? (
          <>
            <ContextMenu look="wide" items={[...open, ...items]} area={area} />
            {windows}
          </>
        ) : (
          none
        )
      }
    />
  );
}

/** Правая кнопка по пустому месту страницы: меню того, что открыто. */
export function PageMenu({ node, children }: { node: string; children: ReactElement }) {
  return (
    <NodeMenu
      node={node}
      draw={(items, windows) =>
        items.length ? (
          <>
            <PlaceMenu look="wide" items={items}>
              {children}
            </PlaceMenu>
            {windows}
          </>
        ) : (
          children
        )
      }
    />
  );
}

/** Правая кнопка по пустому месту дерева: что создать. */
export function CreateMenu({ area }: { area: ReactElement }) {
  const t = useT();
  const { can } = useSystem();
  const startUser = useStartUser();
  if (!can("applyAccess")) return area;
  const item = (id: string, label: string, onPick: () => void): MenuEntry => ({
    id,
    label: (
      <>
        <span className="tctx-ic tctx-plus">
          <Icon name="plus" />
        </span>
        <span className="tctx-lbl">{label}</span>
      </>
    ),
    onPick,
  });
  return (
    <ContextMenu
      items={[
        item("role", t("access.newRole"), () => startWizard("role")),
        item("user", t("access.newUser"), () => startUser()),
        ...(can("listAccessGroups") ? [item("group", t("access.newGroupShort"), () => startGroup())] : []),
      ]}
      area={area}
    />
  );
}
