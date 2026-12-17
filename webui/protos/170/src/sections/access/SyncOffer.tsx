import { useEffect, useEffectEvent } from "react";
import { useStore } from "zustand";
import { useT } from "../../core/i18n/I18n";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { AccessProvider, useAccess } from "./AccessProvider";
import { catalogOf } from "./model";
import { syncOffer } from "./offerStore";
import { SyncResultDialog, useResultText } from "./SyncResult";
import { useCatalogSync } from "./useCatalogSync";
import { nextRun } from "./schedulePeriod";
import { useWords } from "./useWords";
import { someOf } from "./words";

/** После «Применить»: синхронизировать каталоги сейчас или потом. */
export function SyncOffer() {
  const { ids, running, shown } = useStore(syncOffer);
  if (!ids.length && !running.length && shown === null) return null;
  return (
    <AccessProvider wait={null}>
      {ids.length > 0 && <Ask ids={ids} />}
      {running.map((id) => (
        <Watch key={id} id={id} />
      ))}
      {shown !== null && <Shown id={shown} />}
    </AccessProvider>
  );
}

const USUAL = { every: "day" as const, at: "03:00", days: [1], tz: "UTC" };
function Ask({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const words = useWords();
  const sync = useCatalogSync();
  const { server } = useAccess();
  // У выключенного расписания «Позже» само не наступит
  const auto = ids.every((id) => nextRun(catalogOf(server, id)?.schedule ?? USUAL, new Date()) !== null);
  const names = ids.map((id) => catalogOf(server, id)?.name ?? id);
  return (
    <Confirm
      title={t("ldap.offer", { n: ids.length })}
      action={t("ldap.sync")}
      cancel={t("ldap.offer.later")}
      onClose={() => syncOffer.setState({ ids: [] })}
      onConfirm={() => void sync.start(ids)}
    >
      <p>{t("ldap.offer.note", { list: someOf(names, words) })}</p>
      <p className="sub">{t(auto ? "ldap.offer.schedule" : "ldap.offer.manual")}</p>
    </Confirm>
  );
}

/** Ждёт конца синхронизации и говорит итог. */
function Watch({ id }: { id: string }) {
  const t = useT();
  const { server } = useAccess();
  const resultText = useResultText();
  const catalog = catalogOf(server, id);
  const status = catalog?.status;
  const end = useEffectEvent(() => {
    syncOffer.setState((s) => ({ running: s.running.filter((x) => x !== id) }));
    if (!catalog) return;
    const { name, message, lastResult } = catalog;
    // Остановили каталог с прежней ошибкой: состояние у него по-прежнему err
    if (lastResult && (status !== "err" || lastResult.outcome === "stopped")) {
      const text = t(lastResult.outcome === "stopped" ? "ldap.result.toastStopped" : "ldap.result.toast", {
        name,
        what: resultText(lastResult),
      });
      const show = { label: t("ldap.result.show"), run: () => syncOffer.setState({ shown: id }), secs: 10 };
      toast(text, lastResult.changes.length ? show : undefined);
      return;
    }
    toast(status === "err" ? t("ldap.syncBad", { name, why: message }) : t("access.syncDone", { name }));
  });
  useEffect(() => {
    if (status !== "run") end();
  }, [status]);
  return null;
}

/** Итог синхронизации по «Показать». */
function Shown({ id }: { id: string }) {
  const { server } = useAccess();
  const catalog = catalogOf(server, id);
  const result = catalog?.lastResult;
  const close = () => syncOffer.setState({ shown: null });
  return catalog && result ? <SyncResultDialog catalog={catalog} result={result} onClose={close} /> : null;
}
