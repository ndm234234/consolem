import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { syncCatalog } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { ACCESS } from "./data";
import { useAccess } from "./AccessProvider";
import { catalogOf, groupOf } from "./model";
import { useCatalogSync } from "./useCatalogSync";

interface Props {
  status: string;
  at: string | null;
  message?: string;
}
/** Состояние синхронизации каталога или его группы. */
export function SyncState({ status, at, message }: Props) {
  const t = useT();
  const ago = useSyncAgo();
  const text =
    status === "run"
      ? t("access.syncRunning")
      : status === "err"
        ? t("access.syncError", { when: ago(at) })
        : status === "ok"
          ? ago(at)
          : t("access.syncNever");
  return (
    <span
      className={`acc-sync ${status === "run" || status === "err" || status === "ok" ? status : "never"}`}
      title={message}
    >
      {text}
    </span>
  );
}
export function useSyncAgo() {
  const t = useT();
  return (at: string | null) => {
    if (!at) return t("access.never");
    const minutes = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
    if (minutes < 1) return t("access.ago.now");
    if (minutes < 60) return t("access.ago.minutes", { n: minutes });
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? t("access.ago.hours", { n: hours }) : t("access.ago.days", { n: Math.floor(hours / 24) });
  };
}

/** Запуск и остановка синхронизации: каталога целиком или одной группы. */
export function useSync(catalogId: string, groupId: string | null = null) {
  const t = useT();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { can } = useSystem();
  const { server } = useAccess();
  const whole = useCatalogSync();
  const run = useMutation({
    mutationFn: () => syncCatalog(catalogId, { groupId }),
    onError: (e) => toast(problemText(e)),
    onSettled: () => client.invalidateQueries({ queryKey: ACCESS }),
  });
  // Каталога из черновика на сервере ещё нет
  const known = !!catalogOf(server, catalogId) && (!groupId || server.groups.some((g) => g.id === groupId));
  const group = groupOf(server, groupId ?? "");
  const name = group?.name ?? catalogOf(server, catalogId)?.name ?? "";
  const isGroup = !!group;
  const status = group ? group.source?.status : catalogOf(server, catalogId)?.status;
  const started = useRef<"asked" | "run" | null>(null);
  // Итог приходит изменением прав: сначала «идёт», потом конец
  useEffect(() => {
    if (status === "run" && started.current) started.current = "run";
    else if (started.current === "run") {
      started.current = null;
      if (status === "ok") toast(t(isGroup ? "access.syncDoneGroup" : "access.syncDone", { name }));
    }
  }, [status, name, isGroup, t]);
  const start = () => {
    started.current = "asked";
    run.mutate();
  };
  const common = { can: can("syncCatalog") && known, canStop: false, stopOff: undefined, stop: () => undefined };
  if (groupId) return { ...common, busy: run.isPending, off: undefined, run: start };
  // Об итоге каталога целиком говорит SyncOffer: страницу могли уже закрыть
  return {
    ...common,
    busy: whole.busy,
    off: whole.off,
    run: () => void whole.start([catalogId]),
    canStop: known && whole.canStop,
    stopOff: whole.stopOff,
    stop: () => void whole.stop([catalogId]),
  };
}
export function SyncButton({ catalogId, groupId, status }: { catalogId: string; groupId?: string; status: string }) {
  const t = useT();
  const sync = useSync(catalogId, groupId);
  if (!sync.can) return null;
  const running = status === "run";
  if (running && sync.canStop)
    return (
      <Button small busy={sync.busy} disabled={!!sync.stopOff} title={sync.stopOff} onClick={sync.stop}>
        {t("ldap.stop")}
      </Button>
    );
  return (
    <Button
      small
      busy={sync.busy}
      disabled={running || !!sync.off}
      title={sync.off ?? (running && !groupId ? t("access.syncBusy") : undefined)}
      onClick={sync.run}
    >
      {t(groupId && running ? "access.syncBusy" : "access.syncNow")}
    </Button>
  );
}
