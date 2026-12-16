import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { cancelOperation } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { useWaiting } from "./useWaiting";

/** Кто ждёт связи и с какого времени. Ожидание можно отменить. */
export function Waiting({ domainId }: { domainId: string }) {
  const t = useT();
  const intl = useIntl();
  const { can } = useSystem();
  const client = useQueryClient();
  const problemText = useProblemText();
  const rows = useWaiting(domainId);
  const cancel = useMutation({
    mutationFn: ({ id }: { id: string; name: string }) => cancelOperation(id),
    onSuccess: (_, { name }) => toast(t("addsrv.cancelled", { name })),
    onError: (e) => toast(problemText(e)),
    onSettled: () => client.invalidateQueries({ queryKey: ["operations"] }),
  });
  if (!rows.length) return <div />;
  const title = t("addsrv.wait.title", { n: rows.length });
  const day = (at: string | Date) => intl.formatDate(at, { day: "2-digit", month: "2-digit" });
  const since = (iso: string) => {
    const time = intl.formatTime(iso, { hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    return day(iso) === day(new Date()) ? time : `${day(iso)} ${time}`;
  };
  return (
    <div className="lnk-blk" role="region" aria-label={title}>
      <div className="lnk-h">
        <b>{title}</b>
        <span className="sub">{t("addsrv.wait.hint")}</span>
      </div>
      {rows.map(({ operation: { id, createdAt }, unit: { uid, name, properties } }) => (
        <div key={uid} className="lnk-row">
          <Icon name="clock" />
          <span className="lnk-nm">{name}</span>
          <span className="lnk-ad">{[properties["ip"], properties["port"]].filter(Boolean).join(":")}</span>
          <span className="sub lnk-since">{t("addsrv.wait.since", { time: since(createdAt) })}</span>
          {can("cancelOperation") && (
            <Button
              small
              busy={cancel.isPending && cancel.variables.id === id}
              onClick={() => cancel.mutate({ id, name })}
            >
              {t("addsrv.wait.cancel")}
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
