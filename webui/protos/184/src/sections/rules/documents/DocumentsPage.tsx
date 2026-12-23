import { useKeptQuery } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages } from "../../../ui/usePages";
import "../agt/agt.css";
import { Card, PageHead } from "../parts";
import { usePage } from "../view";
import "../work/flow.css";
import { useDocumentsList } from "./api";

const LIST = "agt:documents";

function formatTimestamp(ts: number): string {
  if (!ts) return "—";
  try {
    return new Date(ts * 1000).toLocaleString();
  } catch {
    return String(ts);
  }
}

/** Общая страница «Документы» — список всех документов раздела «Автоматизация». */
export function DocumentsPage() {
  const t = useT();
  const problemText = useProblemText();
  const { open } = usePage();
  const { items, isLoading, error } = useDocumentsList();
  const [q, setQ] = useKeptQuery(LIST);

  const found = items.filter((d) => matches(q.trim(), d.name, d.description, d.id));
  const pages = usePages(found, LIST);

  return (
    <>
      <PageHead
        title={
          <>
            {t("agt.doc.navGroup")}
            {!isLoading && (
              <span className="agt-badge" style={{ marginInlineStart: 8, verticalAlign: "middle" }}>
                {items.length}
              </span>
            )}
          </>
        }
        sub={t("agt.doc.listSub")}
        actions={
          <Button primary small onClick={() => open({ type: "newDocument" })}>
            <Icon name="plus" /> {t("agt.doc.newAction")}
          </Button>
        }
      />
      <div className="sc">
        <Card
          title={t("agt.doc.navGroup")}
          error={error ? t("agt.doc.loadError", { reason: problemText(error) }) : undefined}
        >
          {isLoading ? (
            <p className="sub">{t("common.loading")}</p>
          ) : items.length === 0 ? (
            <div className="agt-stack" style={{ alignItems: "flex-start" }}>
              <p className="sub">{t("agt.doc.emptyList")}</p>
              <Button primary small onClick={() => open({ type: "newDocument" })}>
                <Icon name="plus" /> {t("agt.doc.createBtn")}
              </Button>
            </div>
          ) : (
            <>
              <SearchBox
                value={q}
                placeholder={t("agt.doc.find")}
                onChange={(next) => {
                  setQ(next);
                  pages.setPage(1);
                }}
              />
              <div className="pg-rows">
                {found.length ? (
                  <table className="wk-tab">
                    <thead>
                      <tr>
                        <th>{t("card.name")}</th>
                        <th>{t("agt.doc.fieldDesc")}</th>
                        <th>{t("agt.doc.colTables")}</th>
                        <th>{t("agt.doc.colViews")}</th>
                        <th>{t("agt.doc.colUpdated")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pages.rows.map((d) => (
                        <tr key={d.id}>
                          <td title={d.id}>
                            <button type="button" className="lk" onClick={() => open({ type: "document", id: d.id })}>
                              {d.name}
                            </button>
                          </td>
                          <td title={d.description}>{d.description || "—"}</td>
                          <td>{d.tables_count}</td>
                          <td>{d.views_count}</td>
                          <td title={d.updated_by || undefined}>{formatTimestamp(d.updated_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="sub">{t("common.nothing")}</p>
                )}
              </div>
              <Pager {...pages} emptied={items.length > pages.size} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}
