import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";
import { syncCatalog } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { AccessProvider, useAccess } from "./AccessProvider";
import { ACCESS } from "./data";
import { catalogOf } from "./model";
import { syncOffer } from "./offerStore";
import { useWords } from "./useWords";
import { someOf } from "./words";

/** После «Применить»: синхронизировать каталоги сейчас или потом. */
export function SyncOffer() {
  const { ids, running } = useStore(syncOffer);
  if (!ids.length && !running.length) return null;
  return (
    <AccessProvider wait={null}>
      {ids.length > 0 && <Ask ids={ids} />}
      {running.map((id) => (
        <Watch key={id} id={id} />
      ))}
    </AccessProvider>
  );
}

function Ask({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const words = useWords();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { server } = useAccess();
  const names = ids.map((id) => catalogOf(server, id)?.name ?? id);
  const start = async (id: string) => {
    try {
      await syncCatalog(id, { groupId: null });
      // Теперь на экране состояние после запуска: не «идёт» — значит, уже закончилась
      await client.invalidateQueries({ queryKey: ACCESS });
      syncOffer.setState((s) => ({ running: [...s.running, id] }));
    } catch (e) {
      toast(problemText(e));
    }
  };
  return (
    <Confirm
      title={t("ldap.offer", { n: ids.length })}
      action={t("ldap.sync")}
      cancel={t("ldap.offer.later")}
      onClose={() => syncOffer.setState({ ids: [] })}
      onConfirm={() => ids.forEach((id) => void start(id))}
    >
      <p>{t("ldap.offer.note", { list: someOf(names, words) })}</p>
      <p className="sub">{t("ldap.offer.schedule")}</p>
    </Confirm>
  );
}

/** Ждёт конца синхронизации и говорит итог. */
function Watch({ id }: { id: string }) {
  const t = useT();
  const { server } = useAccess();
  const catalog = catalogOf(server, id);
  const status = catalog?.status;
  const end = useEffectEvent(() => {
    syncOffer.setState((s) => ({ running: s.running.filter((x) => x !== id) }));
    if (!catalog) return;
    const { name, message } = catalog;
    toast(status === "err" ? t("ldap.syncBad", { name, why: message }) : t("access.syncDone", { name }));
  });
  useEffect(() => {
    if (status !== "run") end();
  }, [status]);
  return null;
}
