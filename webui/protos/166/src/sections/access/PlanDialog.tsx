import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { applyAccess } from "../../core/api/gen/contract";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { meQuery } from "../../core/kinds/queries";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { cellHistoryOf, changesOf } from "./changes";
import { ACCESS, type Snapshot } from "./data";
import { settleSent } from "./draftStore";
import { impactOf, type Impact } from "./impact";
import { userOf, type AccessState } from "./model";
import { emailProblem } from "./checks";
import { historyOf } from "./plan";
import { useRefusal } from "./refusal";
import { signInChanged } from "./signIn";
import { useExceptions, useTargets, useTargetsRead } from "./targets";
import { usePlan } from "./usePlan";
import { useRich } from "./useRich";
import { useWords } from "./useWords";
import { someOf } from "./words";

const SHOWN = 8;
/** План изменений: что запишется и что станет с людьми. Черновик уходит одним запросом. */
export function PlanDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const refusal = useRefusal();
  const client = useQueryClient();
  const { feature, can } = useSystem();
  const { server, state, version, world } = useAccess();
  const lines = usePlan();
  const all = useTargets();
  const exceptions = useExceptions();
  const { cut } = useTargetsRead();
  // Большая система прочитана не вся: объекты исключений считаем всегда
  const targets = useMemo(() => {
    if (!all || !exceptions) return undefined;
    const known = new Set(all.map((x) => x.id));
    const rest = exceptions.filter((x) => !known.has(x.id));
    return rest.length ? [...all, ...rest] : all;
  }, [all, exceptions]);
  const impact = useMemo(() => targets && impactOf(world, server, state, targets), [world, server, state, targets]);
  const badEmail = state.users.find((u) => u.email !== userOf(server, u.id)?.email && emailProblem(u.email));
  const refresh = () => client.invalidateQueries({ queryKey: ACCESS });
  const apply = useMutation({
    mutationFn: (sent: AccessState) =>
      applyAccess({
        version,
        changes: changesOf(server, sent, feature("accessUserRights")),
        history: historyOf(lines, sent),
        cellHistory: cellHistoryOf(server, sent),
      }),
    onSuccess: async ({ notApplied = [], clusters = 0, failedObjects = [] }, sent) => {
      await Promise.all([
        refresh(),
        client.invalidateQueries({ queryKey: ["accessKeys"] }),
        // Свой логин мог смениться: его показывают шапка, правила и мастера
        client.invalidateQueries({ queryKey: meQuery.queryKey }),
      ]);
      settleSent(sent, client.getQueryData<Snapshot>(ACCESS)?.state ?? sent);
      const failed = new Set(notApplied.map((x) => x.cluster)).size;
      const lost = new Set(failedObjects.map((x) => x.objectId)).size;
      if (failed) toast(t("access.appliedPartly", { failed, n: clusters }));
      if (lost) toast(t("access.obj.appliedLost", { n: lost }));
      if (!failed && !lost) toast(t("access.applied"));
      onClose();
    },
    onError: (e) => {
      // Права сменил другой: черновик ляжет на свежие, план покажет, что осталось
      const stale = e instanceof ApiError && e.status === 412;
      if (stale) void refresh();
      // Другой отказ называет сам план: он остаётся открытым
      if (stale) toast(t("access.stale"));
    },
  });
  const refused = apply.error instanceof ApiError && apply.error.status === 412 ? null : apply.error;
  return (
    <Dialog
      title={t("access.planTitle")}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.close")}</Button>
          {can("applyAccess") && (
            <Button
              primary
              busy={apply.isPending}
              disabled={!lines.length || !!badEmail}
              onClick={() => apply.mutate(state)}
            >
              {t("access.applyNow")}
            </Button>
          )}
        </>
      }
    >
      {refused && (
        <div className="nt err" role="alert">
          {refusal(refused, state)}
        </div>
      )}
      {badEmail && <div className="nt err">{t("access.badEmailOf", { login: badEmail.login })}</div>}
      <div id="confirmMsg">
        <div className="acc-plan-h">{t("access.willWrite")}</div>
        <ol className="acc-plan">
          {lines.map(({ text, full }, i) => (
            <PlanText key={i} text={text} full={full} />
          ))}
        </ol>
        {impact ? <Consequences list={impact} /> : <p className="sub">{t("common.loading")}</p>}
        {impact && cut && <p className="sub">{t("access.obj.impactCut", { n: targets?.length ?? 0 })}</p>}
      </div>
      <div className="cwarn" />
    </Dialog>
  );
}

/** Строка плана; названы не все объекты — их можно показать. */
function PlanText({ text, full }: { text: string; full: string | undefined }) {
  const t = useT();
  const [all, setAll] = useState(false);
  return (
    <li>
      {all ? full : text}
      {full !== undefined && (
        <>
          {" "}
          <button type="button" className="lk lk-act" aria-expanded={all} onClick={() => setAll(!all)}>
            {t(all ? "access.obj.plan.less" : "access.obj.plan.all")}
          </button>
        </>
      )}
    </li>
  );
}

function Consequences({ list }: { list: Impact[] }) {
  const t = useT();
  const rich = useRich();
  const words = useWords();
  const { server, state } = useAccess();
  const roles = signInChanged(server, state).map((r) => t("access.role.schedule.named", { name: r.name }));
  // Новый логин или пароль: со старыми человек больше не войдёт
  const renewed = state.users.filter((u) => {
    const was = userOf(server, u.id);
    return was && (was.login !== u.login || !!u.password);
  });
  const signIn = (roles.length > 0 || renewed.length > 0) && (
    <>
      {roles.length > 0 && (
        <p className="sub">{t("access.role.signInChanged", { n: roles.length, list: someOf(roles, words) })}</p>
      )}
      {renewed.length > 0 && (
        <p className="sub">
          {t("access.plan.renewed", {
            n: renewed.length,
            list: someOf(
              renewed.map((u) => u.login),
              words,
            ),
          })}
        </p>
      )}
    </>
  );
  if (!list.length) return signIn || <p className="sub">{t("access.obj.noImpact")}</p>;
  const sees = (x: Impact) => x.lose > 0 || x.gain > 0;
  const all = [
    ["access.impactIn", list.filter((x) => x.in).length],
    ["access.impactOut", list.filter((x) => x.out).length],
    ["access.impactSees", list.filter(sees).length],
    ["access.obj.impactLevels", list.filter((x) => x.up > 0 || x.down > 0).length],
  ] as const;
  const counts = all.filter(([, n]) => n > 0);
  const effects = (x: Impact) =>
    x.deleted
      ? t("access.willDelete")
      : [
          x.out && t("access.cannotSignIn"),
          x.in && t("access.canSignIn"),
          x.lose > 0 && t("access.willLose", { n: x.lose }),
          x.gain > 0 && t("access.willSee", { n: x.gain }),
          x.down > 0 && t("access.obj.willDrop", { n: x.down }),
          x.up > 0 && t("access.obj.willGrow", { n: x.up }),
        ]
          .filter(Boolean)
          .join(", ");
  return (
    <>
      <div className="acc-plan-h">{t("access.impact")}</div>
      {signIn}
      {counts.length > 0 && (
        <p className="acc-impact-sum">
          {counts.map(([key, n], i) => (
            <Fragment key={key}>
              {i > 0 && " · "}
              {rich(key, { n })}
            </Fragment>
          ))}
        </p>
      )}
      <ul className="acc-impact">
        {list.slice(0, SHOWN).map((x) => (
          <li key={x.user.id} className={x.deleted || x.out || x.lose > 0 || x.down > 0 ? "bad" : "good"}>
            <b>{x.user.login}</b> {effects(x)}
          </li>
        ))}
        {list.length > SHOWN && <li className="sub">{t("access.more", { n: list.length - SHOWN })}</li>}
      </ul>
    </>
  );
}
