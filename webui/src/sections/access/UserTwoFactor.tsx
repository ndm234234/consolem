import "./twoFactor.css";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useTwoFactorScope, type TwoFactorRule } from "../../form/twoFactor/scope";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { Labeled } from "./Controls";
import { omit, userOf, type User } from "./model";
import { Card } from "./Page";
import { PolicyLink } from "./PolicyLink";
import { TwoFactorMark } from "./TwoFactorState";
import { isExempt, needOf, stateOf } from "./twoFactorNeed";
import { useTwoFactorActions } from "./useTwoFactorActions";
import { NodeLink } from "./UserParts";

/** «2FA» в карточке пользователя: требование, кто его задал, состояние и команда. */
export function UserTwoFactor({ user }: { user: User }) {
  const t = useT();
  const { can, feature } = useSystem();
  const { state, server, today, myId, change } = useAccess();
  const scope = useTwoFactorScope();
  const { ready, adminOnly, menu, windows } = useTwoFactorActions(user);
  if (!ready) return null;
  const need = needOf(state, user, today, scope);
  const byRoles = need.roles.length > 0;
  const me = user.id === myId;
  const was = userOf(server, user.id);
  // Нет требования — нет поля: как в ролях
  const set = (rule: TwoFactorRule | undefined) =>
    change((s) => ({
      ...s,
      users: s.users.map((u) =>
        u.id !== user.id ? u : rule ? { ...u, twoFactorRule: rule } : omit(u, "twoFactorRule"),
      ),
    }));
  const changed = !!was && was.twoFactorRule !== user.twoFactorRule;
  return (
    <Card
      title={t("opt.twoFactor")}
      head={
        changed && (
          <span className="blk-acts">
            <span className="blk-plan">{t("block.inPlan")}</span>
            <Button small onClick={() => set(was.twoFactorRule ?? undefined)}>
              {t("common.undo")}
            </Button>
          </span>
        )
      }
    >
      <div className="g">
        {feature("accessTwoFactorRule") && (
          <Labeled label={t("tfaRule.user.label")}>
            {(id) => (
              <select
                id={id}
                value={user.twoFactorRule ?? ""}
                disabled={!can("applyAccess") || me || adminOnly}
                data-tip={me ? t("tfaRule.user.self") : adminOnly ? t("twoFactor.adminOnly") : undefined}
                onChange={(e) => set((e.target.value || undefined) as TwoFactorRule | undefined)}
              >
                <option value="">{t(byRoles ? "tfaRule.user.rolesYes" : "tfaRule.user.rolesNo")}</option>
                <option value="required">{t("tfaRule.user.required")}</option>
                <option value="exempt" disabled={need.system !== null}>
                  {t("tfaRule.user.exemptOption")}
                </option>
              </select>
            )}
          </Labeled>
        )}
        <div>
          <label>{t("tfaRule.state")}</label>
          <div className="tfr-state" role="group" aria-label={t("twoFactor.label")}>
            <TwoFactorMark user={user} />
            {menu.map((x) => (
              <Button key={x.id} small disabled={x.disabled} data-tip={x.title} onClick={x.onPick}>
                {x.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <p className="acc-hint tfr-why">
        {need.system ? (
          <>
            {t(`tfaRule.user.system.${need.system}`)} <PolicyLink />
          </>
        ) : user.twoFactorRule === "required" ? (
          t("tfaRule.user.own")
        ) : byRoles ? (
          <>
            {t("tfaRule.user.byRoles", { n: need.roles.length })}{" "}
            {need.roles.map((r, i) => (
              <span key={r.id}>
                {i > 0 && ", "}
                <NodeLink node={`role:${r.id}`} tab="global">
                  {r.name}
                </NodeLink>
              </span>
            ))}
            . {isExempt(user, need) && t("tfaRule.user.exempt")}
          </>
        ) : (
          t("tfaRule.user.free")
        )}
        {stateOf(user, need) === "wait" && ` ${t("tfaRule.user.wait")}`}
      </p>
      {windows}
    </Card>
  );
}
