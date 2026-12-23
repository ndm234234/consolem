import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { applyAccess } from "../../core/api/gen/contract";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { meQuery } from "../../core/kinds/queries";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { bareGroups, withoutBare } from "./bareGroups";
import { sameEntry } from "./catalogLink";
import { worthSync } from "./catalogModes";
import { cellHistoryOf, changesOf, isChanged } from "./changes";
import { ACCESS, type Snapshot } from "./data";
import { accessDraft, settleSent } from "./draftStore";
import { impactOf, type Impact } from "./impact";
import { userOf, type AccessState, type UserGroup } from "./model";
import { emailProblem } from "./checks";
import { historyOf } from "./plan";
import { useRefusal } from "./refusal";
import { signInChanged } from "./signIn";
import { syncOffer } from "./offerStore";
import { useExceptions, useImpactRead, useTargets, useTargetsRead } from "./targets";
import { useCatalogs } from "./useCatalogs";
import { usePlan, usePlanTo } from "./usePlan";
import { useRich } from "./useRich";
import { TwoFactorImpact, useTwoFactorImpact } from "./TwoFactorImpact";
import { useWords } from "./useWords";
import { someOf } from "./words";

const SHOWN = 8;
/** План изменений: что запишется и что станет с людьми. Черновик уходит одним запросом. */
export function PlanDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const refusal = useRefusal();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { feature, can } = useSystem();
  const { server, state, version, world, canApply } = useAccess();
  const lines = usePlan();
  const planTo = usePlanTo();
  const catalogs = useCatalogs();
  const bare = useMemo(() => bareGroups(server, state), [server, state]);
  const [asking, setAsking] = useState(false);
  const all = useTargets();
  const exceptions = useExceptions();
  const { cut } = useTargetsRead();
  // Последствия ещё не на экране: применять рано, и кнопка сдвинется, когда они появятся
  const { awaited, error: unread, retry } = useImpactRead();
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
        history: historyOf(planTo(sent), sent),
        cellHistory: cellHistoryOf(server, sent),
      }),
    onSuccess: async ({ notApplied = [], clusters = 0, failedObjects = [] }, sent) => {
      await Promise.all([
        refresh(),
        client.invalidateQueries({ queryKey: ["accessKeys"] }),
        // Свой логин мог смениться: его показывают шапка, правила и мастера
        client.invalidateQueries({ queryKey: meQuery.queryKey }),
      ]);
      const fresh = client.getQueryData<Snapshot>(ACCESS)?.state ?? sent;
      settleSent(sent, fresh);
      const failed = new Set(notApplied.map((x) => x.cluster)).size;
      const left = bareGroups(fresh, accessDraft.getState().edit?.draft ?? fresh).length;
      const done = left ? t("ldap.bare.left", { n: left }) : t("access.applied");
      const lost = new Set(failedObjects.map((x) => x.objectId)).size;
      if (failed) toast(t("access.appliedPartly", { failed, n: clusters }));
      if (lost) toast(t("access.obj.appliedLost", { n: lost }));
      if (!failed && !lost) toast(done);
      const ids = catalogs && can("syncCatalog") ? worthSync(server, sent) : [];
      if (ids.length) syncOffer.setState({ ids });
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
          {canApply && (
            <Button
              primary
              busy={apply.isPending}
              disabled={!lines.length || !!badEmail || awaited}
              onClick={() => (bare.length ? setAsking(true) : apply.mutate(state))}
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
        <TwoFactorImpact />
        {impact ? (
          <Consequences list={impact} />
        ) : unread && !awaited ? (
          <div className="nt err" role="status">
            {t("access.obj.unreadable", { reason: problemText(unread) })}{" "}
            <Button small onClick={retry}>
              {t("common.retry")}
            </Button>
          </div>
        ) : (
          <p className="sub">{t("common.loading")}</p>
        )}
        {impact && cut && <p className="sub">{t("access.obj.impactCut", { n: targets?.length ?? 0 })}</p>}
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
  const tfa = useTwoFactorImpact();
  const { server, state } = useAccess();
  const roles = signInChanged(server, state).map((r) => t("access.role.schedule.named", { name: r.name }));
  // Новый логин, пароль или запись каталога: со старыми человек больше не войдёт
  // Кто вход теряет, о том скажет строка ниже
  const locked = new Set(list.filter((x) => x.out).map((x) => x.user.id));
  const renewed = state.users.filter((u) => {
    const was = userOf(server, u.id);
    return was && !locked.has(u.id) && (was.login !== u.login || !!u.password || !sameEntry(was, u));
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
  if (!list.length && tfa) return signIn;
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
