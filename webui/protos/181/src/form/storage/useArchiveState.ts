import { useT } from "../../core/i18n/I18n";
import type { ArchiveDetails } from "./archiveFacts";

/** Состояние хранилища словами, которые консоль уже знает (таблица хранилищ и состояние тома). Нет томов — null. */
export function useArchiveState() {
  const t = useT();
  return ({ failover, ready, state, waiting }: ArchiveDetails): string | null => {
    if (failover) return t("vol.state.ready");
    if (state === "error") return t("astor.state.error");
    if (state === "maint") return t("astor.state.maint");
    if (state === "closed") return t("astor.state.closed");
    if (ready) return t("vol.state.ready");
    return waiting === null ? null : t(`vol.state.${waiting}`);
  };
}
