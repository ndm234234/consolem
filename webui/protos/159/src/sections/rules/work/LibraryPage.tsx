import { useState } from "react";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { toast } from "../../../ui/toasts";
import { usePages } from "../../../ui/usePages";
import { Card, PageHead } from "../parts";
import { useLists } from "../queries";
import { usePage } from "../view";
import { useCreate } from "./create";
import { rulesWith, usedBy, useWork } from "./data";
import { useNouns } from "./names";

/** Библиотека таблицей: что есть, какой версии, где используется. */
export function LibraryPage() {
  const { parts, scenarios } = useWork();
  const { whole, part } = useNouns();
  const { open } = usePage();
  const { rules } = useLists();
  const create = useCreate().part;
  const [q, setQ] = useState("");
  const found = parts.filter((p) => matches(q, p.name, p.id, p.pack));
  const pages = usePages(found, "work:library");
  return (
    <>
      <PageHead
        title={part.many}
        sub={`Здесь всё, что могут запускать ${whole.many.toLowerCase()} и правила. Изменение действует везде, где используется ${part.one.toLowerCase()}`}
        actions={
          <>
            <Button small onClick={() => toast("Прототип: установки нет")}>
              Установить пакет…
            </Button>
            <Button small onClick={create.run}>
              <Icon name="plus" /> {part.one}
            </Button>
          </>
        }
      />
      <div className="sc">
        <Card title={`${part.many} · ${parts.length}`}>
          <SearchBox
            value={q}
            placeholder="Имя, код или пакет"
            onChange={(v) => {
              setQ(v);
              pages.setPage(1);
            }}
          />
          <div className="pg-rows">
            <table className="wk-tab">
              <thead>
                <tr>
                  <th>Имя</th>
                  <th>Пакет</th>
                  <th>Среда</th>
                  <th>Модель</th>
                  <th>Используется в</th>
                </tr>
              </thead>
              <tbody>
                {pages.rows.map((p) => {
                  const uses = [...usedBy(p.id, scenarios), ...rulesWith(p.id, rules)];
                  return (
                    <tr key={p.id}>
                      <td title={p.id}>
                        <button type="button" className="lk" onClick={() => open({ type: "part", id: p.id })}>
                          {p.name}
                        </button>
                      </td>
                      <td>
                        {p.pack} {p.version}
                      </td>
                      <td>{p.place}</td>
                      <td>{p.model?.main ?? "—"}</td>
                      <td title={uses.map((s) => s.name).join(", ")}>{uses.map((s) => s.name).join(", ") || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!found.length && (
            <p className="sub">
              {parts.length
                ? "Ничего не найдено"
                : `Здесь пусто. Установить пакет, чтобы добавить ${part.many.toLowerCase()}`}
            </p>
          )}
          <Pager {...pages} shown={({ from, to, total }) => `Показано: ${from}–${to} из ${total}`} />
        </Card>
      </div>
    </>
  );
}
