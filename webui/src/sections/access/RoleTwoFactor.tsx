import "./twoFactor.css";
import { useT } from "../../core/i18n/I18n";
import { keep } from "../../core/kept";
import { useTwoFactorRights } from "../../form/twoFactor/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useTwoFactorScope } from "../../form/twoFactor/scope";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { SwitchLine } from "./Controls";
import { omit, roleOf } from "./model";
import { Card } from "./Page";
import { allRoleIds } from "./people";
import { PolicyLink } from "./PolicyLink";
import type { Props } from "./RoleFunctions";
import { NO_FACETS } from "./filterUsers";
import { inFilter, TFA_FILTERS, type TwoFactorFilter } from "./twoFactorNeed";
import { useGo } from "./useGo";

/** «2FA» роли: одно требование на всех её пользователей, и сколько из них уже с ключом. */
export function RoleTwoFactor({ role, locked }: Props) {
  const t = useT();
  const go = useGo();
  const { state, server, today, change } = useAccess();
  const { ready } = useTwoFactorRights();
  const { feature } = useSystem();
  const scope = useTwoFactorScope();
  // Требование у роли — возможность accessTwoFactorRule (0.99.0)
  if (!ready || !feature("accessTwoFactorRule")) return null;
  const { unr } = role.global;
  // Те же люди, что покажет список по ссылке: выключенные тоже
  const people = state.users.filter((u) => allRoleIds(state, u).includes(role.id));
  const on = scope === "all" || (unr && scope === "admins") || !!role.twoFactorRequired;
  const was = roleOf(server, role.id);
  // Не требует — нет поля, как у роли с сервера
  const set = (next: boolean) =>
    change((s) => ({
      ...s,
      roles: s.roles.map((r) =>
        r.id !== role.id
          ? r
          : next
            ? { ...r, twoFactorRequired: true }
            : // Сервер прислал false — вернуть его, иначе черновик отличался бы без правки
              was && "twoFactorRequired" in was
              ? { ...r, twoFactorRequired: false }
              : omit(r, "twoFactorRequired"),
      ),
    }));
  const show = (filter: TwoFactorFilter) => {
    keep("acc:users.facets", { ...NO_FACETS, role: role.id, tfa: filter });
    keep("acc:users.q", "");
    keep("acc:users.page", 1);
    go("users");
  };
  return (
    <Card
      title={t("opt.twoFactor")}
      head={
        !!was &&
        !was.twoFactorRequired !== !role.twoFactorRequired && (
          <span className="blk-acts">
            <span className="blk-plan">{t("block.inPlan")}</span>
            <Button small onClick={() => set(!!was.twoFactorRequired)}>
              {t("common.undo")}
            </Button>
          </span>
        )
      }
    >
      <SwitchLine
        on={on}
        label={t("tfaRule.role.switch")}
        disabled={locked || scope === "all"}
        onChange={set}
        note={
          unr ? (
            <>
              {t("tfaRule.role.admin")} <PolicyLink />
            </>
          ) : scope === "all" ? (
            <>
              {t("tfaRule.role.all")} <PolicyLink />
            </>
          ) : (
            t("tfaRule.role.hint")
          )
        }
      />
      {people.length > 0 && (
        <p className="acc-hint tfr-why tfr-counts">
          {t("tfaRule.role.users")}
          {TFA_FILTERS.map((f) => {
            const n = people.filter((u) => inFilter(f, state, u, today, scope)).length;
            if (!n) return null;
            return (
              <button key={f} type="button" className="lk" onClick={() => show(f)}>
                {t(`tfaRule.role.count.${f}`, { n })}
              </button>
            );
          })}
        </p>
      )}
    </Card>
  );
}
