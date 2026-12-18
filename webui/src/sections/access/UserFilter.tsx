import "./twoFactor.css";
import { useId, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useTwoFactorRights } from "../../form/twoFactor/queries";
import { FilterSum } from "../../ui/FilterSum";
import { useAccess } from "./AccessProvider";
import { groupOf, roleOf } from "./model";
import { useCatalogs } from "./useCatalogs";
import { hasPeriod, isTurned, NO_FACETS, USER_STATES, type UserFacets } from "./filterUsers";
import { TFA_FILTERS } from "./twoFactorNeed";
import { useAccessReference, useDate } from "./useWords";

/** Фильтр, каким он действует: удалённая роль и то, чего в системе нет, никого не отбирают. */
export function useLiveFacets(f: UserFacets): UserFacets {
  const { can } = useSystem();
  const { state } = useAccess();
  const catalogs = useCatalogs() === true;
  const { ready: tfa } = useTwoFactorRights();
  return {
    // Значение могло остаться от прежнего вида фильтра, без новых полей
    ...NO_FACETS,
    ...f,
    role: roleOf(state, f.role) ? f.role : "",
    group: can("listAccessGroups") && groupOf(state, f.group) ? f.group : "",
    source: catalogs ? f.source : "",
    tfa: tfa ? f.tfa : "",
  };
}

/** Что выбрано, словами. */
function useWhat(f: UserFacets): string[] {
  const t = useT();
  const date = useDate();
  const { state } = useAccess();
  const { staleDays } = useAccessReference();
  const mail = f.email.trim();
  const period = hasPeriod(f)
    ? f.from && f.to
      ? t("lists.flt.period", { from: date(f.from), to: date(f.to) })
      : f.from
        ? t("lists.flt.since", { from: date(f.from) })
        : t("lists.flt.till", { to: date(f.to) })
    : "";
  return [
    f.state && t(`access.filter.${f.state}`, { days: staleDays }),
    f.role && t("access.roleIs", { name: roleOf(state, f.role)?.name ?? "" }),
    f.source && t(f.source === "ldap" ? "access.sourceLdap" : "access.sourceLocal"),
    f.group && t("access.groupIs", { name: groupOf(state, f.group)?.name ?? "" }),
    f.tfa && t(`tfaRule.filter.${f.tfa}`),
    mail && t("lists.flt.mail", { text: mail }),
    period,
  ].filter(Boolean);
}

interface Props {
  value: UserFacets;
  onChange: (value: UserFacets) => void;
  /** Свёрнут: одна строка о выбранном */
  folded: boolean;
  /** Сколько в списке и сколько всего */
  shown: number;
  total: number;
  /** Сколько пользователей останется, если так изменить фильтр */
  countOf: (patch: Partial<UserFacets>) => number;
}
/** Фильтр списка пользователей под воронкой. */
export function UserFilter({ value, onChange, folded, shown, total, countOf }: Props) {
  const t = useT();
  const { can, feature } = useSystem();
  const { state } = useAccess();
  const { staleDays } = useAccessReference();
  const catalogs = useCatalogs() === true;
  const { ready: tfa } = useTwoFactorRights();
  const live = useLiveFacets(value);
  const what = useWhat(live);
  const id = useId();
  const put = (patch: Partial<UserFacets>) => onChange({ ...live, ...patch });
  if (folded) return <FilterSum n={shown} total={total} what={what} onReset={() => onChange(NO_FACETS)} />;
  const line = (key: string, label: string, field: ReactNode) => (
    <div className="bk-sum-row bk-facet">
      <label className="bk-facet-l" htmlFor={`${id}${key}`}>
        {label}
      </label>
      {field}
    </div>
  );
  const choice = (key: "role" | "group", items: readonly { id: string; name: string }[]) => (
    <select id={`${id}${key}`} value={live[key]} onChange={(e) => put({ [key]: e.target.value })}>
      <option value="">{t("lists.flt.any")}</option>
      {items.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name}
        </option>
      ))}
    </select>
  );
  /** Значение признака: второй щелчок его снимает */
  const chip = (label: string, patch: Partial<UserFacets>, on: boolean, off: Partial<UserFacets>) => {
    const n = countOf(patch);
    return (
      <button
        key={label}
        type="button"
        className={on ? "stchip bk-chip on" : "stchip bk-chip"}
        aria-pressed={on}
        disabled={!n && !on}
        onClick={() => put(on ? off : patch)}
      >
        <span className="stchip-lab">{label}</span>
        <span className="stchip-cnt">{n}</span>
      </button>
    );
  };
  /** caps — подпись-сокращение, её не пишут строчными (2FA) */
  const chips = (label: string, items: ReactNode, className = "", caps = false) => (
    <div className={`bk-sum-row bk-facet ${className}`.trimEnd()} role="group" aria-label={label}>
      <span className={caps ? "bk-facet-l tfr-caps" : "bk-facet-l"}>{label}</span>
      <div className="acc-uflt-v">{items}</div>
    </div>
  );
  const day = (key: "from" | "to") => (
    <input
      type="date"
      aria-label={t(key === "from" ? "lists.flt.from" : "lists.flt.to")}
      className={isTurned(live) ? "bad" : undefined}
      value={live[key]}
      onChange={(e) => put({ [key]: e.target.value })}
    />
  );
  return (
    <div className="bk-sum bk-scope acc-uflt">
      <div className="bk-scope-h">
        <span className="bk-scope-l">{t("cam.io.show")}</span>
        <button
          type="button"
          className={what.length ? "stchip" : "stchip on"}
          aria-pressed={!what.length}
          onClick={() => onChange(NO_FACETS)}
        >
          <span className="stchip-lab">{t("cam.io.all")}</span>
          <span className="stchip-cnt">{total}</span>
        </button>
        <span className="sub bk-scope-or">{t("cam.io.narrow")}</span>
      </div>
      <div className="acc-uflt-g">
        {chips(
          t("access.state"),
          USER_STATES.map((id) =>
            chip(t(`access.filter.${id}`, { days: staleDays }), { state: id }, live.state === id, { state: "" }),
          ),
          "acc-uflt-row",
        )}
        {line("role", t("access.role"), choice("role", state.roles))}
        {can("listAccessGroups") && line("group", t("access.group"), choice("group", state.groups))}
        {catalogs &&
          chips(
            t("access.source"),
            (["local", "ldap"] as const).map((id) =>
              chip(id === "ldap" ? "LDAP" : t("access.local"), { source: id }, live.source === id, { source: "" }),
            ),
          )}
        {tfa &&
          chips(
            t("twoFactor.label"),
            TFA_FILTERS.filter((id) => id !== "exempt" || feature("accessTwoFactorRule")).map((id) =>
              chip(t(`tfaRule.state.${id}`), { tfa: id }, live.tfa === id, { tfa: "" }),
            ),
            "",
            true,
          )}
        {line(
          "email",
          t("access.email"),
          <input
            id={`${id}email`}
            type="text"
            autoComplete="off"
            placeholder={t("lists.flt.mailHint")}
            value={live.email}
            onChange={(e) => put({ email: e.target.value })}
          />,
        )}
        {chips(
          t("lists.created"),
          <>
            {day("from")}
            <span className="sub">—</span>
            {day("to")}
            {isTurned(live) && (
              <small className="acc-bad" role="alert">
                {t("lists.flt.turned")}
              </small>
            )}
          </>,
          "acc-uflt-row acc-uflt-days",
        )}
      </div>
      <div className={what.length ? "bk-scope-sum on" : "bk-scope-sum"}>
        <FormattedMessage
          id={what.length ? "cam.io.shown" : "contents.shown"}
          values={{ n: shown, total, what: what.join(" · "), b: (x) => <b>{x}</b> }}
        />
      </div>
    </div>
  );
}
