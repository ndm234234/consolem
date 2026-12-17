import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { applyAccess } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { ACCESS } from "./data";
import { flashAt } from "./flash";
import { roleOf } from "./model";
import { useTargetsByKey } from "./targets";
import { useGo } from "./useGo";
import { useLabel } from "./useWords";
import "./objects.css";

/** Что записано, но ещё не дошло: до кластеров и до отдельных объектов. */
export function SpreadNote() {
  return (
    <>
      <Clusters />
      <FailedObjects />
    </>
  );
}

function Clusters() {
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

const SHOWN = 5;
const OFFLINE = "SERVER_OFFLINE";
/** Права на объекты, которые не дошли до их серверов: какие, почему и «Повторить». */
function FailedObjects() {
  const t = useT();
  const go = useGo();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { can } = useSystem();
  const { failed, version, server, state } = useAccess();
  const [all, setAll] = useState(false);
  const offline = failed.some((x) => x.code === OFFLINE);
  const refused = failed.some((x) => x.code !== OFFLINE);
  const keys = useMemo(() => [...new Set(failed.map((x) => x.objectId))].sort(), [failed]);
  const targets = useTargetsByKey(keys);
  const retry = useMutation({
    mutationFn: () =>
      applyAccess({
        version,
        changes: [],
        history: [],
        cellHistory: [],
        retryObjects: failed.map(({ roleId, objectId }) => ({ roleId, objectId })),
      }),
    onSuccess: async ({ failedObjects = [] }) => {
      await client.invalidateQueries({ queryKey: ACCESS });
      toast(
        failedObjects.length
          ? t("access.obj.stillLost", { n: new Set(failedObjects.map((x) => x.objectId)).size })
          : t("access.obj.delivered"),
      );
    },
    onError: (e) => toast(problemText(e)),
  });
  if (!failed.length) return null;
  const named = new Map(targets?.map((x) => [x.id, x]));
  const open = (roleId: string, objectId: string) => {
    go(`role:${roleId}`, "objects");
    flashAt(`obj|${roleId}|${objectId}`);
  };
  return (
    <div className="nt bk-warn obj-lost-note" role="status">
      <b>{t("access.obj.lostTitle", { n: keys.length })}</b>
      {offline && <div>{t("access.obj.lostHint")}</div>}
      {refused && <div>{t("access.obj.refusedHint")}</div>}
      {failed.slice(0, all ? failed.length : SHOWN).map((x) => {
        const target = named.get(x.objectId);
        const role = roleOf(state, x.roleId)?.name ?? roleOf(server, x.roleId)?.name ?? "";
        return (
          <div key={`${x.roleId}|${x.objectId}`}>
            <button type="button" className="lk" onClick={() => open(x.roleId, x.objectId)}>
              {target?.name ?? x.objectId}
            </button>{" "}
            {t("access.obj.lostRow", {
              role,
              server: target?.server?.name ?? t("access.obj.noServer"),
              why: problemText(x),
            })}
          </div>
        );
      })}
      {!all && failed.length > SHOWN && (
        <button type="button" className="lk lk-act" onClick={() => setAll(true)}>
          {t("access.more", { n: failed.length - SHOWN })}
        </button>
      )}
      {can("applyAccess") && (
        <div>
          <Button small busy={retry.isPending} onClick={() => retry.mutate()}>
            {t("common.retry")}
          </Button>
        </div>
      )}
    </div>
  );
}
