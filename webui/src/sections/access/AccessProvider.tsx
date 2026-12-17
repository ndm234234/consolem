import { todayIso } from "../../core/zone";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { ApiError } from "../../core/api/problem";
import { accessDeniedQuery, meQuery, referenceQuery } from "../../core/kinds/queries";
import { SystemPart, useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { isChanged } from "./changes";
import { ACCESS, accessQuery, useFolders, type Snapshot } from "./data";
import { accessDraft, settleDraft } from "./draftStore";
import type { Change } from "./edits";
import { lockout } from "./guard";
import { rulesOf, type World } from "./levels";
import { rebase } from "./merge";
import { userOf, type AccessState, type User } from "./model";
import { allRoleIds, isAdmin, managesUsers } from "./people";
import { useCatalogs } from "./useCatalogs";

interface AccessContext extends Snapshot {
  /** Что на сервере */
  server: AccessState;
  /** Что на экране: черновик поверх сервера */
  state: AccessState;
  changed: boolean;
  world: World;
  today: string;
  myId: string;
  me: User | undefined;
  /** Вошёл администратор */
  admin: boolean;
  /** Изменения прав уходят на сервер. Роли, людей и группы меняют по `can("applyAccess")`: он закрыт тому, кто
   * ведёт только права на папки и объекты */
  canApply: boolean;
  /** Управляет людьми и их ключами */
  manager: boolean;
  /** Своя роль: её права менять нельзя */
  isMine: (roleId: string) => boolean;
  /** Правка в черновик. false — она заперла бы систему, и её нет */
  change: (change: Change) => boolean;
}
// Этого уровень «Права на папки и объекты» не даёт
const WRITES = new Set(["applyAccess", "syncCatalog", "testCatalog", "unlockAccessUser"]);
const Context = createContext<AccessContext | null>(null);
export function useAccess(): AccessContext {
  const access = use(Context);
  if (!access) throw new Error("useAccess вне AccessProvider");
  return access;
}

/** Права и черновик для частей раздела. */
export function AccessProvider({ wait, children }: { wait: ReactNode; children: ReactNode }) {
  const t = useT();
  const problemText = useProblemText();
  const system = useSystem();
  const access = useQuery(accessQuery(system));
  const { folders, error: foldersError, refetch: readFolders } = useFolders();
  // Право отняли, пока консоль открыта: SystemProvider спросит снова и уберёт раздел из меню
  const client = useQueryClient();
  const denied = access.error instanceof ApiError && access.error.status === 403;
  useEffect(() => {
    if (denied) void client.invalidateQueries({ queryKey: accessDeniedQuery.queryKey });
  }, [client, denied]);
  // Есть ли в системе каталоги, узнаём до первого показа: иначе их строки сдвинут дерево
  const catalogs = useCatalogs();
  if (access.data && folders && catalogs !== null)
    return (
      <Ready snapshot={access.data} folders={folders}>
        {children}
      </Ready>
    );
  const error = access.error ?? foldersError;
  // Об ошибке говорит сама страница, а не дерево и мастера
  if (!error || !wait) return wait;
  return (
    <>
      <div className="hd">
        <h1 className="hd-ti">{t("rail.access")}</h1>
        <p className="sub">{t("access.intro")}</p>
      </div>
      <div className="sc">
        <div className="nt err" role="status">
          {t("access.unreadable", { reason: problemText(error) })}{" "}
          <Button small onClick={() => void (access.error ? access.refetch() : readFolders())}>
            {t("common.retry")}
          </Button>
        </div>
      </div>
    </>
  );
}

interface ReadyProps {
  snapshot: Snapshot;
  folders: World["folders"];
  children: ReactNode;
}
function Ready({ snapshot, folders, children }: ReadyProps) {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const { kinds } = system;
  const { access } = useSuspenseQuery(referenceQuery).data;
  const { userId } = useSuspenseQuery(meQuery).data;
  const edit = useStore(accessDraft, (s) => s.edit);
  const [today] = useState(todayIso);
  const server = snapshot.state;
  const rules = useMemo(() => rulesOf(access, kinds), [access, kinds]);
  const settle = useCallback(
    (fresh: AccessState) => {
      const clash = settleDraft(fresh, (n) => toast(t("access.role.delete.kept", { n })));
      if (clash) toast(t("access.clash"));
    },
    [t],
  );
  useEffect(() => {
    settle(server);
  }, [settle, server]);
  const change = useCallback(
    (make: Change) => {
      // Правку могут принести с отсчётом, через минуту: берём то, что есть сейчас
      const fresh = client.getQueryData<Snapshot>(ACCESS)?.state ?? server;
      settle(fresh);
      const before = accessDraft.getState().edit?.draft ?? fresh;
      const after = make(before);
      const why = lockout(before, after, userId, today);
      if (why) toast(t(`access.lockout.${why}`));
      else accessDraft.setState({ edit: isChanged(fresh, after) ? { base: fresh, draft: after } : null });
      return !why;
    },
    [client, server, userId, today, t, settle],
  );
  const all = system.manages("ALL");
  const part = useMemo(
    () => (all ? system : { ...system, can: (op: string) => !WRITES.has(op) && system.can(op) }),
    [all, system],
  );
  const value = useMemo((): AccessContext => {
    const state = edit ? rebase(edit.base, edit.draft, server) : server;
    const me = userOf(server, userId);
    const mine = me ? allRoleIds(server, me) : [];
    return {
      ...snapshot,
      server,
      state,
      changed: isChanged(server, state),
      world: { rules, folders, today },
      today,
      myId: userId,
      me,
      admin: isAdmin(server, me, today),
      manager: all && managesUsers(server, me, today),
      canApply: system.can("applyAccess"),
      isMine: (id) => mine.includes(id),
      change,
    };
  }, [snapshot, server, edit, rules, folders, today, userId, change, all, system]);
  return (
    <Context value={value}>
      <SystemPart system={part}>{children}</SystemPart>
    </Context>
  );
}
