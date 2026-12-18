import { keep, useKept } from "../../core/kept";
import { useEffect, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useDomainChoice } from "../../core/domain/domain";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Icon } from "../../ui/Icon";
import { useAccess } from "./AccessProvider";
import { History } from "./History";
import { useLanded } from "./landing";
import { Matrix, useFolderRows } from "./Matrix";
import { Members } from "./Members";
import { equal, roleOf, type AccessRole } from "./model";
import { Card, Page } from "./Page";
import { activeHolders, holders, roleEnd } from "./people";
import { isSupervised, supervision } from "./plan";
import { RoleCard } from "./RoleCard";
import { RoleDefaults } from "./RoleDefaults";
import { RoleExceptions } from "./RoleExceptions";
import { RoleFunctions } from "./RoleFunctions";
import { RoleTwoFactor } from "./RoleTwoFactor";
import { RoleActions } from "./RolesPage";
import { useExceptions } from "./targets";
import { useDomainName } from "./useDomainName";
import { useGo } from "./useGo";
import { useRich } from "./useRich";
import { useWords } from "./useWords";

const RIGHTS = [
  ["global", "access.functions"],
  ["defs", "access.byDefault"],
  ["groups", "access.folders"],
  ["objects", "access.exceptions"],
] as const;
const PARTS: readonly string[] = ["members", "history"];

export function RolePage({ role }: { role: AccessRole }) {
  const t = useT();
  const go = useGo();
  const words = useWords();
  const { can } = useSystem();
  const { state, server, today, admin, isMine, canApply } = useAccess();
  const domain = useDomainChoice();
  const landed = useLanded();
  const at = useNav((s) => s.place.tab) ?? "global";
  const tab = PARTS.includes(at) ? at : "perm";
  const part = RIGHTS.find(([id]) => id === at)?.[0] ?? "global";
  const [lastPart] = useKept<string>("acc:role.part", "global");
  useEffect(() => {
    if (tab === "perm") keep("acc:role.part", part);
  }, [tab, part]);
  const open = (id: string) => go(`role:${role.id}`, id, false);
  const was = roleOf(server, role.id);
  const own = isMine(role.id);
  const { unr } = role.global;
  const readOnly = !can("applyAccess");
  const locked = own || unr || readOnly;
  // Папки и исключения меняет и тот, кто ведёт только права на устройства
  const devicesLocked = own || unr || !canApply;
  const boss = role.supervision.roleId ? roleOf(state, role.supervision.roleId)?.name : undefined;
  const edited = {
    global: !equal(
      [
        was?.global,
        was?.name,
        was?.comment,
        was?.supervision,
        was?.loginSchedule,
        was?.scheduleId,
        !!was?.twoFactorRequired,
      ],
      [
        role.global,
        role.name,
        role.comment,
        role.supervision,
        role.loginSchedule,
        role.scheduleId,
        !!role.twoFactorRequired,
      ],
    ),
    defs: !was || !equal(was.kindAccess, role.kindAccess),
    groups: !equal(was?.folderAccess ?? {}, role.folderAccess),
    objects: !equal(was?.objectAccess ?? {}, role.objectAccess),
  };
  // Пары «кто — до какого дня»: `equal` выбросил бы пустой срок, а с ним и снятую роль
  const given = (s: typeof state) => JSON.stringify(holders(s, role.id).map((u) => [u.id, roleEnd(s, u, role.id)]));
  const membersEdited = given(server) !== given(state);
  const exceptions = (useExceptions() ?? []).filter(
    (x) => !unr && role.objectAccess[x.id] && (!domain || !x.domain || x.domain === domain),
  ).length;
  const mark = (
    <span className="acc-mod" title={t("access.draftMark")}>
      {" "}
      ●
    </span>
  );
  return (
    <Page
      crumbs={[
        ["", t("rail.access")],
        ["roles", t("access.roles")],
      ]}
      icon={<Icon name={unr ? "shield-check" : "user"} size={22} />}
      title={
        <>
          {t("access.roleTitle", { name: role.name })} {own && <span className="acc-own">{t("access.mineRole")}</span>}{" "}
          {!was && <span className="acc-own">{t("access.inDraft")}</span>}
        </>
      }
      sub={[
        role.comment,
        words.schedule && t("access.loginWhen", { when: words.schedule(role, true) }),
        isSupervised(role) && boss && supervision(role, boss, words),
      ]
        .filter(Boolean)
        .join(" · ")}
      tab={tab}
      onTab={(id) => open(id === "perm" ? lastPart : id)}
      tabs={[
        {
          id: "perm",
          label: (
            <>
              {t("access.rights")}
              {Object.values(edited).some(Boolean) && mark}
            </>
          ),
        },
        {
          id: "members",
          label: (
            <>
              {t("access.members")} <span className="acc-tabcnt">{activeHolders(state, role.id, today).length}</span>
              {membersEdited && mark}
            </>
          ),
        },
        ...(can("listAccessHistory") ? [{ id: "history", label: t("access.history") }] : []),
      ]}
      actions={<RoleActions roleId={role.id} />}
    >
      {unr && <div className="nt">{t("access.builtInNote")}</div>}
      {own && !unr && <div className="nt">{t("access.ownRoleNote")}</div>}
      {tab === "perm" && (
        <div className="acc-subnav" role="tablist" aria-label={t("access.roleRights")}>
          {RIGHTS.map(([id, label], i) => (
            <Step key={id} first={i === 1}>
              <button
                type="button"
                role="tab"
                aria-selected={id === part}
                className={id === part ? `acc-pill on ${landed}` : "acc-pill"}
                onClick={() => open(id)}
              >
                {i > 0 && <span className="acc-pill-n">{i}</span>}
                {t(label)}
                {id === "objects" && (
                  <>
                    {" "}
                    <span className="acc-tabcnt">{exceptions}</span>
                  </>
                )}
                {edited[id] && mark}
              </button>
              {i > 0 && i < RIGHTS.length - 1 && (
                <span className="acc-subnav-ar" aria-hidden="true">
                  →
                </span>
              )}
            </Step>
          ))}
        </div>
      )}
      {tab === "members" && <Members role={role} locked={own || readOnly || (unr && !admin)} />}
      {tab === "history" && can("listAccessHistory") && <History about={{ roleId: role.id }} />}
      {tab === "perm" && part === "global" && (
        <>
          <RoleCard role={role} locked={locked} />
          <RoleTwoFactor role={role} locked={locked} />
          <RoleFunctions role={role} locked={locked} />
        </>
      )}
      {tab === "perm" && part === "defs" && <RoleDefaults role={role} locked={locked} />}
      {tab === "perm" && part === "groups" && <RoleFolders role={role} locked={devicesLocked} />}
      {tab === "perm" && part === "objects" && <RoleExceptions role={role} locked={devicesLocked} />}
    </Page>
  );
}

function Step({ first, children }: { first: boolean; children: ReactNode }) {
  const t = useT();
  return (
    <>
      {first && (
        <>
          <span className="acc-subnav-sep" />
          <span className="acc-subnav-lb">{t("access.deviceAccess")}</span>
        </>
      )}
      {children}
    </>
  );
}

function RoleFolders({ role, locked }: { role: AccessRole; locked: boolean }) {
  const t = useT();
  const rich = useRich();
  const domain = useDomainName();
  const rows = useFolderRows(role, locked);
  const set = rows.filter((r) => role.folderAccess[r.folder]).length;
  return (
    <>
      {role.global.unr && <div className="nt">{t("access.adminFolders")}</div>}
      <Card
        title={t("access.titleIn", { title: t("access.roleFolders"), domain })}
        head={<span className="ch-cams-cnt">{rich("access.setFor", { n: set })}</span>}
      >
        <Matrix rows={rows} first={t("access.folder")} />
      </Card>
    </>
  );
}
