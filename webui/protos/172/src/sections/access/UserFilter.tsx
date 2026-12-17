import { useId, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { FilterSum } from "../../ui/FilterSum";
import { useAccess } from "./AccessProvider";
import { groupOf, roleOf } from "./model";
import { useCatalogs } from "./useCatalogs";
import { hasPeriod, isTurned, NO_FACETS, type UserFacets } from "./filterUsers";
import { useDate } from "./useWords";

/** Фильтр, каким он действует: удалённая роль и то, чего в системе нет, никого не отбирают. */
export function useLiveFacets(f: UserFacets): UserFacets {
  const { can } = useSystem();
  const { state } = useAccess();
  const catalogs = useCatalogs() === true;
  return {
    ...f,
    role: roleOf(state, f.role) ? f.role : "",
    group: can("listAccessGroups") && groupOf(state, f.group) ? f.group : "",
    source: catalogs ? f.source : "",
  };
}

/** Что выбрано, словами. */
function useWhat(f: UserFacets): string[] {
  const t = useT();
  const date = useDate();
  const { state } = useAccess();
  const mail = f.email.trim();
  const period = hasPeriod(f)
    ? f.from && f.to
      ? t("lists.flt.period", { from: date(f.from), to: date(f.to) })
      : f.from
        ? t("lists.flt.since", { from: date(f.from) })
        : t("lists.flt.till", { to: date(f.to) })
    : "";
  return [
    f.role && t("access.roleIs", { name: roleOf(state, f.role)?.name ?? "" }),
    f.source && t(f.source === "ldap" ? "access.sourceLdap" : "access.sourceLocal"),
    f.group && t("access.groupIs", { name: groupOf(state, f.group)?.name ?? "" }),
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
  /** Сколько людей подходит под источник при остальном фильтре */
  countOf: (source: UserFacets["source"]) => number;
}
/** Фильтр списка пользователей под воронкой. */
export function UserFilter({ value, onChange, folded, shown, total, countOf }: Props) {
  const t = useT();
  const { can } = useSystem();
  const { state } = useAccess();
  const catalogs = useCatalogs() === true;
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
        {line("role", t("access.role"), choice("role", state.roles))}
        {catalogs && (
          <div className="bk-sum-row bk-facet" role="group" aria-label={t("access.source")}>
            <span className="bk-facet-l">{t("access.source")}</span>
            {(["", "local", "ldap"] as const).map((source) => (
              <button
                key={source}
                type="button"
                className={live.source === source ? "stchip bk-chip on" : "stchip bk-chip"}
                aria-pressed={live.source === source}
                onClick={() => put({ source })}
              >
                <span className="stchip-lab">
                  {source === "ldap" ? "LDAP" : t(source ? "access.local" : "lists.flt.anySource")}
                </span>
                <span className="stchip-cnt">{countOf(source)}</span>
              </button>
            ))}
          </div>
        )}
        {can("listAccessGroups") && line("group", t("access.group"), choice("group", state.groups))}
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
        <div className="bk-sum-row bk-facet acc-uflt-days" role="group" aria-label={t("lists.created")}>
          <span className="bk-facet-l">{t("lists.created")}</span>
          {day("from")}
          <span className="sub">—</span>
          {day("to")}
          {isTurned(live) && (
            <small className="acc-bad" role="alert">
              {t("lists.flt.turned")}
            </small>
          )}
        </div>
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
