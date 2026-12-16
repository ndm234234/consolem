import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { applyAccess } from "../../core/api/gen/contract";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { bareGroups, withoutBare } from "./bareGroups";
import { worthSync } from "./catalogModes";
import { cellHistoryOf, changesOf, isChanged } from "./changes";
import { ACCESS, type Snapshot } from "./data";
import { accessDraft, settleSent } from "./draftStore";
import { impactOf, type Impact } from "./impact";
import { userOf, type AccessState, type UserGroup } from "./model";
import { emailProblem } from "./checks";
import { historyOf } from "./plan";
import { signInChanged } from "./signIn";
import { syncOffer } from "./offerStore";
import { useTargets } from "./targets";
import { useCatalogs } from "./useCatalogs";
import { usePlan, usePlanTo } from "./usePlan";
import { useRich } from "./useRich";
import { useWords } from "./useWords";
import { someOf } from "./words";

const SHOWN = 8;
/** План изменений: что запишется и что станет с людьми. Черновик уходит одним запросом. */
export function PlanDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { feature, can } = useSystem();
  const { server, state, version, world } = useAccess();
  const lines = usePlan();
  const planTo = usePlanTo();
  const catalogs = useCatalogs();
  const bare = useMemo(() => bareGroups(server, state), [server, state]);
  const [asking, setAsking] = useState(false);
  const targets = useTargets();
  const impact = useMemo(() => targets && impactOf(world, server, state, targets), [world, server, state, targets]);
  const badEmail = state.users.find((u) => u.email !== userOf(server, u.id)?.email && emailProblem(u.email));
  const refresh = () => client.invalidateQueries({ queryKey: ACCESS });
  const apply = useMutation({
    mutationFn: (sent: AccessState) =>
      applyAccess({
        version,
        changes: changesOf(server, sent, feature("accessUserRights")),
        history: historyOf(planTo(sent), sent),
        cellHistory: cellHistoryOf(server, sent),
      }),
    onSuccess: async ({ notApplied = [], clusters = 0 }, sent) => {
      await Promise.all([refresh(), client.invalidateQueries({ queryKey: ["accessKeys"] })]);
      const fresh = client.getQueryData<Snapshot>(ACCESS)?.state ?? sent;
      settleSent(sent, fresh);
      const failed = new Set(notApplied.map((x) => x.cluster)).size;
      const left = bareGroups(fresh, accessDraft.getState().edit?.draft ?? fresh).length;
      const done = left ? t("ldap.bare.left", { n: left }) : t("access.applied");
      toast(failed ? t("access.appliedPartly", { failed, n: clusters }) : done);
      const ids = catalogs && can("syncCatalog") ? worthSync(server, sent) : [];
      if (ids.length) syncOffer.setState({ ids });
      onClose();
    },
    onError: (e) => {
      // Права сменил другой: черновик ляжет на свежие, план покажет, что осталось
      const stale = e instanceof ApiError && e.status === 412;
      if (stale) void refresh();
      toast(stale ? t("access.stale") : problemText(e));
    },
  });
  if (asking)
    return (
      <BareAsk
        groups={bare}
        rest={isChanged(server, withoutBare(server, state, bare))}
        onBack={() => setAsking(false)}
        onApply={(all) => {
          setAsking(false);
          apply.mutate(all ? state : withoutBare(server, state, bare));
        }}
      />
    );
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
              onClick={() => (bare.length ? setAsking(true) : apply.mutate(state))}
            >
              {t("access.applyNow")}
            </Button>
          )}
        </>
      }
    >
      {badEmail && <div className="nt err">{t("access.badEmailOf", { login: badEmail.login })}</div>}
      <div id="confirmMsg">
        <div className="acc-plan-h">{t("access.willWrite")}</div>
        <ol className="acc-plan">
          {lines.map(({ text }, i) => (
            <li key={i}>{text}</li>
          ))}
        </ol>
        {impact ? <Consequences list={impact} /> : <p className="sub">{t("common.loading")}</p>}
      </div>
      <div className="cwarn" />
    </Dialog>
  );
}

interface BareProps {
  groups: readonly UserGroup[];
  /** В черновике есть и другие правки */
  rest: boolean;
  onBack: () => void;
  onApply: (all: boolean) => void;
}
/** Группы каталога без ролей: применить их, оставить в черновике или вернуться. */
function BareAsk({ groups, rest, onBack, onApply }: BareProps) {
  const t = useT();
  const words = useWords();
  return (
    <Dialog
      title={t("ldap.bare", { n: groups.length })}
      wide
      onClose={onBack}
      foot={
        <>
          <Button onClick={onBack}>{t("ldap.bare.back")}</Button>
          <Button onClick={() => onApply(true)}>{t("ldap.bare.all")}</Button>
          <Button
            primary
            disabled={!rest}
            title={rest ? undefined : t("ldap.bare.nothing")}
            onClick={() => onApply(false)}
          >
            {t("ldap.bare.skip")}
          </Button>
        </>
      }
    >
      <p>
        {t("ldap.bare.note", {
          list: someOf(
            groups.map((g) => g.name),
            words,
          ),
        })}
      </p>
      <p className="sub">{t("ldap.bare.without")}</p>
    </Dialog>
  );
}

function Consequences({ list }: { list: Impact[] }) {
  const t = useT();
  const rich = useRich();
  const words = useWords();
  const { server, state } = useAccess();
  const roles = signInChanged(server, state).map((r) => t("access.role.schedule.named", { name: r.name }));
  const signIn = roles.length > 0 && (
    <p className="sub">{t("access.role.signInChanged", { n: roles.length, list: someOf(roles, words) })}</p>
  );
  if (!list.length) return signIn || <p className="sub">{t("access.noImpact")}</p>;
  const sees = (x: Impact) => x.lose > 0 || x.gain > 0;
  const all = [
    ["access.impactIn", list.filter((x) => x.in).length],
    ["access.impactOut", list.filter((x) => x.out).length],
    ["access.impactSees", list.filter(sees).length],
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
          <li key={x.user.id} className={x.deleted || x.out || x.lose > 0 ? "bad" : "good"}>
            <b>{x.user.login}</b> {effects(x)}
          </li>
        ))}
        {list.length > SHOWN && <li className="sub">{t("access.more", { n: list.length - SHOWN })}</li>}
      </ul>
    </>
  );
}
