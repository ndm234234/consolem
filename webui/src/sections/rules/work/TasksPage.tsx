import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useKeptQuery } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { useNames } from "../../../form/RefField";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages } from "../../../ui/usePages";
import { Card, PageHead } from "../parts";
import { usePage } from "../view";
import { useCreate } from "./create";
import { useTaskUnits, useTaskUses } from "./objects";
import "./work.css";

const LIST = "work:tasks";
const textOf = (u: Unit, name: string) => {
  const v = u.properties[name];
  return typeof v === "string" ? v : "";
};
/** Задания, которые запускают правила. */
export function TasksPage() {
  const t = useT();
  const create = useCreate()?.task;
  return (
    <>
      <PageHead
        title={t("rules.work.tasks")}
        sub={t("work.tasksSub")}
        actions={
          create?.can && (
            <Button small onClick={create.run}>
              <Icon name="plus" /> {create.label}
            </Button>
          )
        }
      />
      <div className="sc">
        <Tasks />
      </div>
    </>
  );
}

function Tasks() {
  const t = useT();
  const { open } = usePage();
  const { units } = useTaskUnits();
  const usesOf = useTaskUses();
  const [q, setQ] = useKeptQuery(LIST);
  const all = units ?? [];
  const packOf = (u: Unit) => textOf(u, "packageId");
  const names = useNames([...new Set(all.map(packOf).filter(Boolean))]);
  const packName = (u: Unit) => names.get(packOf(u)) ?? packOf(u);
  // Пакета у заданий этой системы нет — нет и столбца
  const hasPack = all.some(packOf);
  const found = all.filter((u) => matches(q.trim(), u.name, textOf(u, "code"), packName(u)));
  const pages = usePages(found, LIST);
  return (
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
                    {hasPack && <th>{t("work.pack")}</th>}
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
                        {hasPack && <td title={packName(u)}>{packName(u) || "—"}</td>}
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
  );
}
