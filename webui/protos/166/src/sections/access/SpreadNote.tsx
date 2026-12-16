import { useMutation, useQueryClient } from "@tanstack/react-query";
import { applyAccess } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { ACCESS } from "./data";
import { useLabel } from "./useWords";

/** Роль одна на весь домен, но расходится по кластерам: где ещё не применилась. */
export function SpreadNote() {
  const t = useT();
  const label = useLabel();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { can } = useSystem();
  const { spread, version } = useAccess();
  const retry = useMutation({
    mutationFn: () =>
      applyAccess({
        version,
        changes: [],
        history: [],
        cellHistory: [],
        retryClusters: [...new Set(spread.map((x) => x.cluster))],
      }),
    onSuccess: async ({ notApplied }) => {
      await client.invalidateQueries({ queryKey: ACCESS });
      toast(t(notApplied?.length ? "access.notEverywhere" : "access.applied"));
    },
    onError: (e) => toast(problemText(e)),
  });
  if (!spread.length) return null;
  return (
    <div className="nt bk-warn">
      <b>{t("access.notEverywhere")}</b>
      {spread.map(({ role, cluster, state }) => (
        <div key={`${role}|${cluster}`}>{t("access.spreadRow", { role, cluster, state: label("spread", state) })}</div>
      ))}
      {can("applyAccess") && (
        <Button small busy={retry.isPending} onClick={() => retry.mutate()}>
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}
