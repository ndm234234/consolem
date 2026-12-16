import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Confirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { DeleteGroup } from "./Delete";
import { patchGroups, together, type Change } from "./edits";
import { RenameGroup } from "./GroupDialog";
import { GroupMembers } from "./GroupMembers";
import { GroupRolesTab } from "./GroupRolesTab";
import { History } from "./History";
import { catalogOf, groupOf, omit, type UserGroup } from "./model";
import { Page } from "./Page";
import { useSync } from "./SyncState";
import { useGo } from "./useGo";

const TABS = ["members", "roles", "history"] as const;

export function GroupPage({ group }: { group: UserGroup }) {
  const t = useT();
  const go = useGo();
  const { can } = useSystem();
  const { state, server } = useAccess();
  const at = useNav((s) => s.place.tab);
  const tabs = TABS.filter((x) => x !== "history" || can("listAccessHistory"));
  const tab = tabs.find((x) => x === at) ?? "members";
  const { source } = group;
  const count = { members: group.memberIds.length, roles: group.roleIds.length, history: null };
  return (
    <Page
      crumbs={[
        ["", t("rail.access")],
        ["ugroups", t("access.groups")],
      ]}
      icon={<Icon name={source ? "book-user" : "users"} size={22} />}
      title={
        <>
          {t("access.groupTitle", { name: group.name })}{" "}
          <span className="acc-own" title={source?.dn}>
            {source
              ? t("access.fromCatalog", { name: catalogOf(state, source.catalogId)?.name ?? source.catalogId })
              : t("access.manual")}
          </span>{" "}
          {!groupOf(server, group.id) && <span className="acc-own">{t("access.inDraft")}</span>}
        </>
      }
      sub={[group.comment, source && t("access.catalogGroup", { dn: source.dn })].filter(Boolean).join(" · ")}
      tab={tab}
      onTab={(id) => go(`ug:${group.id}`, id, false)}
      tabs={tabs.map((id) => ({
        id,
        label: (
          <>
            {t(`access.groupTab.${id}`)}{" "}
            {count[id] !== null && (
              <span className={id === "roles" && !count[id] ? "acc-tabcnt warn" : "acc-tabcnt"}>{count[id]}</span>
            )}
          </>
        ),
      }))}
      actions={can("applyAccess") && <GroupActions group={group} />}
    >
      {tab === "members" && <GroupMembers group={group} />}
      {tab === "roles" && <GroupRolesTab group={group} />}
      {tab === "history" && <History about={{ groupId: group.id }} />}
    </Page>
  );
}

/** Группа каталога становится ручной: состав и роли остаются. */
const detach = (id: string): Change =>
  together(
    patchGroups(id, () => ({ source: null })),
    (s) => ({ ...s, users: s.users.map((u) => (u.syncedGroupId === id ? omit(u, "syncedGroupId") : u)) }),
  );

/** «Действия» группы и их окна. */
export function useGroupActions(group: UserGroup) {
  const t = useT();
  const { change } = useAccess();
  const [open, setOpen] = useState<"rename" | "detach" | "delete" | null>(null);
  const close = () => setOpen(null);
  const { source } = group;
  const sync = useSync(source?.catalogId ?? "", group.id);
  const syncItem: MenuEntry[] = sync.can
    ? [
        {
          id: "sync",
          label: t("access.syncNow"),
          disabled: sync.busy || source?.status === "run",
          onPick: sync.run,
        },
      ]
    : [];
  const detachItem: MenuEntry = {
    id: "detach",
    label: (
      <>
        {t("access.detach")}
        <small>{t("access.detachTip")}</small>
      </>
    ),
    onPick: () => setOpen("detach"),
  };
  const items: MenuEntry[] = [
    { id: "rename", label: t("access.rename"), onPick: () => setOpen("rename") },
    ...(source ? [...syncItem, detachItem] : []),
    { id: "gap", gap: true },
    { id: "delete", label: t("access.deleteGroup"), danger: true, onPick: () => setOpen("delete") },
  ];
  const windows = (
    <>
      {open === "rename" && <RenameGroup group={group} onClose={close} />}
      {open === "delete" && <DeleteGroup group={group} onClose={close} />}
      {open === "detach" && (
        <Confirm
          title={t("access.detachAsk")}
          action={t("access.detachDo")}
          onClose={close}
          onConfirm={() => {
            if (change(detach(group.id))) toast(t("access.detached", { name: group.name }));
          }}
        >
          {t("access.detachNote", { name: group.name })}
        </Confirm>
      )}
    </>
  );
  return { items, windows };
}
function GroupActions({ group }: { group: UserGroup }) {
  const t = useT();
  const { items, windows } = useGroupActions(group);
  return (
    <>
      <Menu
        look="wide"
        button={
          <Button small>
            {t("access.actions")}
            <ButtonChevron />
          </Button>
        }
        items={items}
      />
      {windows}
    </>
  );
}
