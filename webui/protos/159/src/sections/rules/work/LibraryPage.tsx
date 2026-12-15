import type { ReactNode } from "react";
import { keep, useKeptQuery } from "../../../core/kept";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages, type Pages } from "../../../ui/usePages";
import { Card, PageHead, Segment } from "../parts";
import { useLists } from "../queries";
import { usePage } from "../view";
import { useCreate } from "./create";
import { ask, rulesWith, usedBy, useWork, type Pack, type Part } from "./data";
import { useNouns } from "./names";

const PACKS = "packs";
const PARTS_LIST = "work:library";
const nameOf = (p: Pick<Pack, "pack" | "version">) => `${p.pack} ${p.version}`;
/** Библиотека: задания и пакеты, из которых они берут команды. */
export function LibraryPage() {
  const { parts, packs } = useWork();
  const { whole, part } = useNouns();
  const { tab, openTab } = usePage();
  const create = useCreate().part;
  const look = tab === PACKS ? PACKS : "parts";
  const show = (next: typeof look) => openTab({ type: "library" }, next === PACKS ? PACKS : "cfg");
  /** Задания пакета: список помнит поиск и страницу, поэтому найденное — с первой */
  const showPartsOf = (pack: Pack) => {
    keep(`${PARTS_LIST}.q`, nameOf(pack));
    keep(`${PARTS_LIST}.page`, 1);
    show("parts");
  };
  return (
    <>
      <PageHead
        title={part.many}
        sub={
          look === PACKS
            ? `${part.many} запускают команды из пакетов. Чтобы перейти на новую версию, выбрать её команду в карточке`
            : `Здесь всё, что могут запускать ${whole.many.toLowerCase()} и правила. Изменение действует везде, где используется ${part.one.toLowerCase()}`
        }
        actions={
          <>
            <Button small onClick={() => ask({ what: "install" })}>
              Установить пакет…
            </Button>
            <Button small onClick={create.run}>
              <Icon name="plus" /> {part.one}
            </Button>
          </>
        }
      />
      <div className="sc">
        <div className="wk-look">
          <Segment
            label="Что показать"
            options={[
              { id: "parts", label: `${part.many} · ${parts.length}` },
              { id: PACKS, label: `Пакеты · ${packs.length}` },
            ]}
            value={look}
            onChange={show}
          />
        </div>
        {look === PACKS ? <Packs onParts={showPartsOf} /> : <Parts />}
      </div>
    </>
  );
}

function Parts() {
  const { parts, packs, scenarios } = useWork();
  const [q, onSearch] = useKeptQuery(PARTS_LIST);
  const { part } = useNouns();
  const { open } = usePage();
  const { rules } = useLists();
  // Пакет назван полностью — ровно те задания, которые посчитаны в его строке
  const pack = packs.find((p) => nameOf(p) === q.trim());
  const found = pack?.parts ?? parts.filter((p) => matches(q, p.name, p.id, p.pack, p.version));
  const pages = usePages(found, PARTS_LIST);
  return (
    <List
      title={part.many}
      hint="Имя, код или пакет"
      q={q}
      onSearch={onSearch}
      pages={pages}
      head={["Имя", "Пакет", "Среда", "Модель", "Используется в"]}
      empty={parts.length ? "" : `Здесь пусто. Установить пакет, чтобы добавить ${part.many.toLowerCase()}`}
    >
      {pages.rows.map((p) => {
        const uses = names([...usedBy(p.id, scenarios), ...rulesWith(p.id, rules)]);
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
            <td title={uses}>{uses || "—"}</td>
          </tr>
        );
      })}
    </List>
  );
}

/** Пакеты: каждая версия — своя строка. Пока команду пакета запускает задание, его не удалить. */
function Packs({ onParts }: { onParts: (pack: Pack) => void }) {
  const { packs } = useWork();
  const [q, onSearch] = useKeptQuery("work:packs");
  const { part } = useNouns();
  const found = packs.filter((p) => matches(q, p.pack, p.version, ...p.places));
  const pages = usePages(found, "work:packs");
  return (
    <List
      title="Пакеты"
      className="wk-packs"
      hint="Имя, версия или среда"
      q={q}
      onSearch={onSearch}
      pages={pages}
      head={["Имя", "Версия", "Среды", "Команды", part.many, ""]}
      empty={packs.length ? "" : "Здесь пусто. Установить пакет, чтобы выбирать его команды"}
    >
      {pages.rows.map((p) => {
        const name = nameOf(p);
        const places = p.places.join(", ");
        return (
          <tr key={p.id}>
            <td title={`${p.pack} · sha256 ${p.sha}…`}>{p.pack}</td>
            <td>{p.version}</td>
            <td title={places}>{places}</td>
            <td>{p.commands}</td>
            <td title={names(p.parts)}>
              {p.parts.length ? (
                <button
                  type="button"
                  className="lk"
                  aria-label={`${part.many} пакета ${name}: ${p.parts.length}`}
                  onClick={() => onParts(p)}
                >
                  {p.parts.length}
                </button>
              ) : (
                "—"
              )}
            </td>
            <td
              title={
                p.parts.length
                  ? `Пакет используют: ${names(p.parts)}. Сначала выбрать там команду другой версии`
                  : undefined
              }
            >
              <Button
                small
                danger={!p.parts.length}
                disabled={p.parts.length > 0}
                aria-label={`Удалить ${name}`}
                onClick={() => ask({ what: "dropPack", id: p.id })}
              >
                Удалить…
              </Button>
            </td>
          </tr>
        );
      })}
    </List>
  );
}
const names = (all: readonly Pick<Part, "name">[]) => all.map((x) => x.name).join(", ");

interface TableProps {
  q: string;
  onSearch: (q: string) => void;
  title: string;
  className?: string;
  hint: string;
  pages: Pages<unknown>;
  head: readonly string[];
  /** Почему список пуст без поиска */
  empty: string;
  children: ReactNode;
}
function List({ title, className = "", hint, q, onSearch, pages, head, empty, children }: TableProps) {
  return (
    <Card title={title}>
      <SearchBox
        value={q}
        placeholder={hint}
        onChange={(v) => {
          onSearch(v);
          pages.setPage(1);
        }}
      />
      <div className="pg-rows">
        <table className={`wk-tab ${className}`}>
          <thead>
            <tr>
              {head.map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
      {!pages.total && <p className="sub">{empty || "Ничего не найдено"}</p>}
      <Pager {...pages} shown={({ from, to, total }) => `Показано: ${from}–${to} из ${total}`} />
    </Card>
  );
}
