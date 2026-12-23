import type { Unit } from "../../../core/api/gen/contract.schemas";
import { compareText } from "../../../core/i18n/compare";
import { useT } from "../../../core/i18n/I18n";
import { useKept, useKeptQuery } from "../../../core/kept";
import { SCRIPTS_LIST } from "../../../core/nav/rulesPage";
import { Facets, fits, varied, type Facet, type Filter } from "../../../form/Facets";
import { useNames } from "../../../form/RefField";
import { Button } from "../../../ui/Button";
import { FilterSearch } from "../../../ui/FilterSearch";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { usePages } from "../../../ui/usePages";
import { Card, PageHead } from "../parts";
import { openDialog, usePage } from "../view";
import { useCreate } from "../work/create";
import { isOn, sourceOf, useScripts } from "./scripts";
import "../work/flow.css";
import "./scripts.css";

/** Скрипты всех серверов: где выполняются и включены ли. */
export function ScriptsPage() {
  const t = useT();
  const create = useCreate()?.script;
  // Список отобран по серверу — новый скрипт сразу для него
  const [{ server }] = useKept<Filter>(`${SCRIPTS_LIST}.f`, {});
  return (
    <>
      <PageHead
        title={t("script.title")}
        sub={t("script.sub")}
        actions={
          create?.can && (
            <Button small onClick={() => openDialog({ type: "newScript", server })}>
              <Icon name="plus" /> {create.label}
            </Button>
          )
        }
      />
      <div className="sc">
        <List />
      </div>
    </>
  );
}

function useFacets(serverName: (uid: string) => string): readonly Facet[] {
  const t = useT();
  return [
    { id: "server", label: t("script.server"), of: (u) => u.parentId ?? "", text: serverName },
    {
      id: "state",
      label: t("script.state"),
      of: (u) => (isOn(u) ? "on" : "off"),
      text: (v) => t(v === "on" ? "script.on" : "script.off"),
    },
    { id: "source", label: t("script.source"), of: sourceOf, text: (v) => t(`script.source.${v as "body" | "file"}`) },
  ];
}

function List() {
  const t = useT();
  const { open } = usePage();
  const { units, failed } = useScripts();
  const [q, setQ] = useKeptQuery(SCRIPTS_LIST);
  const [filter, setFilter] = useKept<Filter>(`${SCRIPTS_LIST}.f`, {});
  const all = units ?? [];
  const names = useNames([...new Set([...all.map((u) => u.parentId ?? ""), filter["server"] ?? ""].filter(Boolean))]);
  const server = (uid: string) => names.get(uid) ?? "";
  const facets = useFacets(server);
  const named = all.filter((u: Unit) => matches(q.trim(), u.name, server(u.parentId ?? "")));
  const found = named
    .filter((u) => fits(u, facets, filter))
    .toSorted((a, b) => compareText(a.name, b.name) || compareText(a.uid, b.uid));
  const pages = usePages(found, SCRIPTS_LIST);
  if (units === null)
    return (
      <Card title={t("script.title")}>
        <p className="sub">{t(failed ? "script.unread" : "common.loading")}</p>
      </Card>
    );
  return (
    <Card title={t("script.title")}>
      {all.length > 0 && (
        <FilterSearch
          value={q}
          placeholder={t("script.find")}
          onChange={(next) => {
            setQ(next);
            pages.setPage(1);
          }}
          on={Object.keys(filter).length > 0}
          has={varied(all, facets)}
          panel={(folded) => (
            <Facets
              folded={folded}
              always
              of={all.length}
              className="lan-scope"
              max={6}
              list={named}
              facets={facets}
              filter={filter}
              onChange={(next) => {
                setFilter(next);
                pages.setPage(1);
              }}
            />
          )}
        />
      )}
      <div className="pg-rows">
        {found.length ? (
          <table className="wk-tab scr-tab">
            <thead>
              <tr>
                <th>{t("card.name")}</th>
                <th>{t("script.server")}</th>
                <th>{t("script.source")}</th>
                <th>{t("script.state")}</th>
              </tr>
            </thead>
            <tbody>
              {pages.rows.map((u) => {
                const path = u.properties["path"];
                return (
                  <tr key={u.uid}>
                    <td title={u.name}>
                      <button type="button" className="lk" onClick={() => open({ type: "script", id: u.uid })}>
                        {u.name}
                      </button>
                    </td>
                    <td title={server(u.parentId ?? "")}>{server(u.parentId ?? "")}</td>
                    <td title={typeof path === "string" ? path : undefined}>{t(`script.source.${sourceOf(u)}`)}</td>
                    <td className={isOn(u) ? undefined : "sub"}>{t(isOn(u) ? "script.on" : "script.off")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="sub">{t(all.length ? "common.nothing" : "script.none")}</p>
        )}
      </div>
      <Pager {...pages} emptied={all.length > pages.size} />
    </Card>
  );
}
