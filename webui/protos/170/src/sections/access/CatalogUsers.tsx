import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { SearchBox } from "../../ui/SearchBox";
import { useAccess } from "./AccessProvider";
import { ownersIn } from "./catalogLink";
import { List } from "./List";
import { catalogOf, userOf, type Catalog } from "./model";
import { Card } from "./Page";
import { ReadErrors } from "./ReadErrors";
import { useCatalogUsers } from "./useCatalogUsers";
import { NodeLink, RoleChips } from "./UserParts";

/** Каталог, «Пользователи»: кто в нём есть, кто из них уже в системе и с какими ролями. */
export function CatalogUsers({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const { server, admin } = useAccess();
  if (!admin) return <div className="nt">{t("ldap.people.guarded")}</div>;
  if (!catalogOf(server, catalog.id)) return <div className="nt">{t("ldap.people.draft")}</div>;
  return <People key={catalog.id} catalog={catalog} />;
}

const SHOW = ["all", "in", "out"] as const;
function People({ catalog }: { catalog: Catalog }) {
  const t = useT();
  const problemText = useProblemText();
  const { state } = useAccess();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<(typeof SHOW)[number]>("all");
  const [roleId, setRoleId] = useState("");
  const read = useCatalogUsers(catalog.id, q, {
    ...(show !== "all" && { inSystem: show === "in" }),
    ...(roleId && { roleId }),
  });
  const owner = ownersIn(state, catalog.id);
  const narrowed = !!q.trim() || show !== "all" || !!roleId;
  return (
    <Card title={t("ldap.people")}>
      <div className="lst-bar ldap-bar">
        <SearchBox value={q} placeholder={t("ldap.people.find")} onChange={setQ} />
        <select
          aria-label={t("ldap.people.inSystem")}
          value={show}
          onChange={(e) => setShow(SHOW.find((x) => x === e.target.value) ?? "all")}
        >
          {SHOW.map((x) => (
            <option key={x} value={x}>
              {t(`ldap.people.show.${x}`)}
            </option>
          ))}
        </select>
        <select aria-label={t("access.role")} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
          <option value="">{t("ldap.people.anyRole")}</option>
          {state.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <ReadErrors errors={read.errors} />
      {read.error && (
        <div className="nt err" role="status">
          {t("ldap.people.unread", { why: problemText(read.error) })}{" "}
          <Button small onClick={read.retry}>
            {t("common.retry")}
          </Button>
        </div>
      )}
      {read.ready ? (
        <List
          name={`acc:catalogUsers:${catalog.id}`}
          items={read.items}
          text={() => []}
          search={false}
          placeholder=""
          empty={t(narrowed ? "ldap.people.nothing" : "ldap.people.none")}
          unit="access.unit.users"
          className="acc-tbl ldap-people"
          head={() => (
            <tr>
              <th>{t("ldap.login")}</th>
              <th>{t("access.name")}</th>
              <th>{"DN"}</th>
              <th>{t("ldap.people.inSystem")}</th>
              <th>{t("access.roles")}</th>
            </tr>
          )}
          row={(e) => {
            const user = owner(e);
            const taken = !user && e.takenBy ? userOf(state, e.takenBy) : undefined;
            return (
              <tr key={e.dn}>
                <td>{e.login}</td>
                <td>{e.name}</td>
                <td className="sub ldap-dn" title={e.dn}>
                  <span>{e.dn}</span>
                </td>
                <td>
                  {user ? (
                    <NodeLink node={`user:${user.id}`} tab="account">
                      {user.login}
                    </NodeLink>
                  ) : taken ? (
                    <>
                      {t("ldap.people.taken")}{" "}
                      <NodeLink node={`user:${taken.id}`} tab="account">
                        {taken.login}
                      </NodeLink>
                    </>
                  ) : (
                    <span className="sub">{t("ldap.people.out")}</span>
                  )}
                </td>
                <td>{user ? <RoleChips user={user} /> : <span className="sub">—</span>}</td>
              </tr>
            );
          }}
          extra={
            read.items.length > 0 && (
              <div className="ldap-more">
                <span className="sub" role="status">
                  {read.total !== undefined && read.more
                    ? t("ldap.people.loadedOf", { n: read.items.length, all: read.total })
                    : t("ldap.people.loaded", { n: read.items.length })}
                </span>
                {read.more && (
                  <Button small busy={read.busy} onClick={read.more}>
                    {t("domain.readMore")}
                  </Button>
                )}
              </div>
            )
          }
        />
      ) : (
        !read.error && <p className="sub">{t("ldap.people.reading")}</p>
      )}
    </Card>
  );
}
