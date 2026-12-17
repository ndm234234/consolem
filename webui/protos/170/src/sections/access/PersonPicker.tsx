import { useId, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { Button } from "../../ui/Button";
import { SearchBox } from "../../ui/SearchBox";
import { useAccess } from "./AccessProvider";
import { ownersIn, type Entry } from "./catalogLink";
import { Labeled } from "./Controls";
import { ReadErrors } from "./ReadErrors";
import { useCatalogUsers, useSavedCatalogs } from "./useCatalogUsers";

interface Props {
  catalogId: string;
  entry: Entry | null;
  /** Чью связь меняют: своя запись не занята */
  selfId?: string;
  onChange: (catalogId: string, entry: Entry | null) => void;
}
/** Выбрать каталог и запись в нём. Запись, под которой уже входит другой пользователь, выбрать нельзя. */
export function PersonPicker({ catalogId, entry, selfId, onChange }: Props) {
  const t = useT();
  const name = useId();
  const problemText = useProblemText();
  const { state } = useAccess();
  const catalogs = useSavedCatalogs();
  const [q, setQ] = useState("");
  const read = useCatalogUsers(catalogId, q);
  const owner = ownersIn(state, catalogId);
  return (
    <>
      <Labeled label={t("access.catalog")}>
        {(id) => (
          <select id={id} value={catalogId} onChange={(e) => onChange(e.target.value, null)}>
            {catalogs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Labeled>
      <div className="ldap-pick">
        <SearchBox value={q} placeholder={t("ldap.people.find")} onChange={setQ} />
        <ReadErrors errors={read.errors} />
        <div className={read.ready && read.busy ? "ldap-pick-list wait" : "ldap-pick-list"} aria-busy={read.busy}>
          {read.error ? (
            <div className="nt err" role="status">
              {t("ldap.people.unread", { why: problemText(read.error) })}{" "}
              <Button small onClick={read.retry}>
                {t("common.retry")}
              </Button>
            </div>
          ) : !read.ready ? (
            <p className="sub">{t("ldap.people.reading")}</p>
          ) : !read.items.length ? (
            <p className="sub">{t(q.trim() ? "ldap.people.nothing" : "ldap.people.none")}</p>
          ) : (
            <table className="acc-tbl ldap-people">
              <thead>
                <tr>
                  <th className="acc-ck" />
                  <th>{t("ldap.login")}</th>
                  <th>{t("access.name")}</th>
                  <th className="ldap-wide">{"DN"}</th>
                </tr>
              </thead>
              <tbody>
                {read.items.map((e) => {
                  const has = owner(e);
                  const busy = !!has && has.id !== selfId;
                  const on = entry?.dn === e.dn;
                  const pick = () => {
                    if (!busy) onChange(catalogId, { login: e.login, name: e.name, dn: e.dn });
                  };
                  return (
                    <tr
                      key={e.dn}
                      className={[busy ? "off" : "click", on && "sel"].filter(Boolean).join(" ")}
                      onClick={pick}
                    >
                      <td className="acc-ck">
                        <input
                          type="radio"
                          name={name}
                          aria-label={e.login}
                          checked={on}
                          disabled={busy}
                          onChange={pick}
                          onClick={(event) => event.stopPropagation()}
                        />
                      </td>
                      <td>{e.login}</td>
                      <td>
                        {e.name}
                        {busy && <small className="acc-cmt">{t("ldap.link.busy", { login: has.login })}</small>}
                      </td>
                      <td className="sub ldap-dn" data-tip={e.dn}>
                        <span>{e.dn}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {read.more && !read.error && (
            <div className="ldap-more">
              <span className="sub">{t("ldap.people.loaded", { n: read.items.length })}</span>
              <Button small busy={read.busy} onClick={read.more}>
                {t("domain.readMore")}
              </Button>
            </div>
          )}
        </div>
        <p className="ldap-picked" role="status">
          {entry ? t("ldap.link.picked", { login: entry.login, dn: entry.dn }) : t("ldap.link.pickOne")}
        </p>
      </div>
    </>
  );
}
