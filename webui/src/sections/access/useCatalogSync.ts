import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../../core/api/problem";
import { stopCatalogSync, syncCatalog } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { ACCESS } from "./data";
import { catalogOf } from "./model";
import { syncOffer } from "./offerStore";

const watch = (id: string) => syncOffer.setState((s) => ({ running: [...new Set([...s.running, id])] }));

/** Синхронизация каталогов целиком: запустить и остановить. Об итоге скажет SyncOffer, где бы человек ни был. */
export function useCatalogSync() {
  const t = useT();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { can, feature } = useSystem();
  const { admin, manager, server } = useAccess();
  const [busy, setBusy] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ACCESS });
  const each = async (ids: readonly string[], act: (id: string) => Promise<void>) => {
    setBusy(true);
    await Promise.all(
      ids.map((id) =>
        act(id).catch((e: unknown) => {
          const running = e instanceof ApiError && e.problem?.code === "BUSY";
          const name = catalogOf(server, id)?.name ?? "";
          toast(running ? t("ldap.sync.running", { name }) : problemText(e));
          return refresh();
        }),
      ),
    );
    setBusy(false);
  };
  // С этой возможностью синхронизация создаёт и удаляет людей: её запускает тот, кто ими управляет
  const people = feature("accessCatalogUsers");
  return {
    busy,
    can: can("syncCatalog"),
    off: people && !manager ? t("ldap.sync.guarded") : undefined,
    start: (ids: readonly string[]) =>
      each(ids, async (id) => {
        await syncCatalog(id, { groupId: null });
        // Теперь на экране состояние после запуска: не «идёт» — значит, уже закончилась
        await refresh();
        watch(id);
      }),
    canStop: people && can("stopCatalogSync"),
    stopOff: admin ? undefined : t("ldap.stop.guarded"),
    stop: (ids: readonly string[]) =>
      each(ids, async (id) => {
        watch(id);
        await stopCatalogSync(id);
        await refresh();
      }),
  };
}
