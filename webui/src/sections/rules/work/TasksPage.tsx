import type { Unit } from "../../../core/api/gen/contract.schemas";
import { keep, useKeptQuery } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNames } from "../../../form/RefField";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages } from "../../../ui/usePages";
import { Card, PageHead, Segment } from "../parts";
import { openDialog, usePage } from "../view";
import { useAsked } from "./asked";
import { useCreate } from "./create";
import { InstallButton } from "./InstallButton";
import { useTaskUnits, useTaskUses } from "./objects";
import { packOf, PACKS, usePacks, type Pack } from "./packages";
import { PacksTab } from "./PacksTab";
import "./flow.css";

const LIST = "work:tasks";
const textOf = (u: Unit, name: string) => {
  const v = u.properties[name];
  return typeof v === "string" ? v : "";
};
/** Задания, из которых собирают сценарии, и пакеты, которые они запускают. */
export function TasksPage() {
  const t = useT();
  const { tab, openTab } = usePage();
  const { units } = useTaskUnits();
  const packs = usePacks();
  const create = useCreate()?.task;
  useAsked("tasks", () => openDialog({ type: "install" }));
  const look = packs && tab === PACKS ? PACKS : "tasks";
  const show = (next: typeof look) => openTab({ type: "tasks" }, next === PACKS ? PACKS : "cfg");
  // Список помнит поиск и страницу: найденное — с первой
  const showTasksOf = (pack: Pack) => {
    keep(`${LIST}.q`, pack.name);
    keep(`${LIST}.page`, 1);
    show("tasks");
  };
  const count = (n: number | undefined) => (n === undefined ? "" : ` · ${n}`);
  return (
    <>
      <PageHead
        title={t("rules.work.tasks")}
        sub={t(look === PACKS ? "work.pack.sub" : "work.tasksSub")}
        actions={
          <>
            <InstallButton />
            {create?.can && (
              <Button small onClick={create.run}>
                <Icon name="plus" /> {create.label}
              </Button>
            )}
          </>
        }
      />
      <div className="sc">
        {packs && (
          <div className="wk-look">
            <Segment
              label={t("work.pack.show")}
              options={[
                { id: "tasks", label: t("rules.work.tasks") + count(units?.length) },
                { id: PACKS, label: t("work.packs") + count(packs.packs?.length) },
              ]}
              value={look}
              onChange={show}
            />
          </div>
        )}
        {packs && look === PACKS ? <PacksTab of={packs} onTasks={showTasksOf} /> : <Tasks packs={packs?.packs ?? []} />}
      </div>
    </>
  );
}

function Tasks({ packs }: { packs: readonly Pack[] }) {
  const t = useT();
  const system = useSystem();
  const { open } = usePage();
  const { units } = useTaskUnits();
  const usesOf = useTaskUses();
  const [q, setQ] = useKeptQuery(LIST);
  const all = units ?? [];
  const names = useNames([...new Set(all.map((u) => packOf(system, u)).filter(Boolean))]);
  const packName = (u: Unit) => names.get(packOf(system, u)) ?? packOf(system, u);
  // Пакет назван полностью — ровно те задания, которые посчитаны в его строке
  const named = packs.filter((p) => p.version && p.name === q.trim()).map((p) => p.unit.uid);
  const found = all.filter((u) =>
    named.length ? named.includes(packOf(system, u)) : matches(q.trim(), u.name, textOf(u, "code"), packName(u)),
  );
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
                        <td title={packName(u)}>{packName(u) || "—"}</td>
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
