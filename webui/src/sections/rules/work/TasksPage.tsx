import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useKeptQuery } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { useNames } from "../../../form/RefField";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages } from "../../../ui/usePages";
import { Card, PageHead } from "../parts";
import { usePage } from "../view";
import { useTaskUnits, useTaskUses } from "./objects";
import "./flow.css";

const LIST = "work:tasks";
const textOf = (u: Unit, name: string) => {
  const v = u.properties[name];
  return typeof v === "string" ? v : "";
};
/** Все задания: из чего собирают сценарии. */
export function TasksPage() {
  const t = useT();
  const { open } = usePage();
  const { units } = useTaskUnits();
  const usesOf = useTaskUses();
  const [q, setQ] = useKeptQuery(LIST);
  const all = units ?? [];
  const packs = useNames([...new Set(all.map((u) => textOf(u, "packageId")).filter(Boolean))]);
  const packOf = (u: Unit) => packs.get(textOf(u, "packageId")) ?? textOf(u, "packageId");
  const found = all.filter((u) => matches(q.trim(), u.name, textOf(u, "code"), packOf(u)));
  const pages = usePages(found, LIST);
  return (
    <>
      <PageHead title={t("rules.work.tasks")} sub={t("work.tasksSub")} />
      <div className="sc">
        <Card title={t("rules.work.tasks")}>
          {units === null ? (
            <p className="sub">{t("common.loading")}</p>
          ) : (
            <>
              <SearchBox
                value={q}
                placeholder={t("work.find")}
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
                        <th>{t("work.pack")}</th>
                        <th>{t("work.usedInHead")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pages.rows.map((u) => {
                        const uses = usesOf(u.uid)
                          .map((x) => x.name)
                          .join(", ");
                        return (
                          <tr key={u.uid}>
                            <td title={textOf(u, "code")}>
                              <button type="button" className="lk" onClick={() => open({ type: "task", id: u.uid })}>
                                {u.name}
                              </button>
                            </td>
                            <td title={packOf(u)}>{packOf(u) || "—"}</td>
                            <td title={uses}>{uses || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className="sub">{t(all.length ? "common.nothing" : "work.noTasks")}</p>
                )}
              </div>
              <Pager {...pages} emptied={all.length > pages.size} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}
