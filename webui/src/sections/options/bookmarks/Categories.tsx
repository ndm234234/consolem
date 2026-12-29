import { useRef, useState, type RefObject } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { covers, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useKept, useKeptQuery } from "../../../core/kept";
import { canEditField } from "../../../core/kinds/abilities";
import { denialOf } from "../../../core/kinds/rights";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { ChangedMark } from "../../../form/ChangedMark";
import { useFieldError } from "../../../form/errorText";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePageHeight } from "../../../ui/usePageHeight";
import { usePages } from "../../../ui/usePages";
import { isOffline, useDomainSchema, useShownDomains } from "../useSettings";
import { categoryPath, nameLimit, problemOf, refusalKey, twinOf, type Category } from "./model";
import { useCategories } from "./useCategories";
import "./bookmarks.css";

/** Категории закладок: у каждого домена свой список. */
export function Categories() {
  const t = useT();
  const domains = useShownDomains();
  const [chosen, setChosen] = useKept("marks.domain", "");
  const domain = domains.find((d) => d.uid === chosen) ?? domains.find((d) => !isOffline(d)) ?? domains[0];
  if (!domain) return null;
  return (
    <section className="card bm-card">
      <div className="ch">{t("marks.card.categories")}</div>
      <div className="cb">
        <p className="sub">{t("marks.about")}</p>
        {domains.length > 1 && (
          <label className="xp-dom bm-dom">
            <span>{t("marks.domain")}</span>
            <select value={domain.uid} onChange={(e) => setChosen(e.target.value)}>
              {domains.map((d) => (
                <option key={d.uid} value={d.uid}>
                  {isOffline(d) ? `${d.name} — ${t("tpl.offline")}` : d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <DomainCategories key={domain.uid} domain={domain} />
      </div>
    </section>
  );
}

function DomainCategories({ domain }: { domain: Unit }) {
  const t = useT();
  const system = useSystem();
  const max = nameLimit(useDomainSchema());
  const { list, add, rename, remove, restore } = useCategories(domain);
  const name = `marks.${domain.uid}`;
  const [q, setQ] = useKeptQuery(name);
  const input = useRef<HTMLInputElement>(null);
  const found = list.filter((c) => matches(q, c.name, c.saved));
  const pages = usePages(found, name);
  const rows = usePageHeight(pages);
  const readOnly = isOffline(domain) || !canEditField(system, domain, "bookmarks") || Boolean(denialOf(domain, "edit"));
  const search = (next: string) => {
    setQ(next);
    pages.setPage(1);
  };
  return (
    <>
      {!readOnly && (
        <NewCategory
          input={input}
          max={max}
          isTaken={(text) => twinOf(text, list) !== undefined}
          onAdd={(text) => {
            add(text);
            // Новая строка стоит первой: прежний поиск её спрятал бы
            search("");
          }}
        />
      )}
      {list.length ? (
        <>
          <SearchBox value={q} placeholder={t("marks.search")} onChange={search} />
          <div className="pg-rows bm-rows" ref={rows}>
            {pages.rows.map((c) => (
              <CategoryRow
                key={c.id}
                domain={domain}
                category={c}
                problem={problemOf(c, list)}
                max={max}
                readOnly={readOnly}
                onName={(text) => rename(c, text)}
                onRemove={() => {
                  remove(c);
                  // Строка новой категории исчезает вместе с кнопкой: фокус — туда, где вводят следующую
                  if (c.saved === undefined) input.current?.focus();
                }}
                onRestore={() => restore(c)}
              />
            ))}
            {!found.length && <p className="sub">{t("common.nothing")}</p>}
          </div>
          <Pager {...pages} emptied={list.length > pages.size} noun={t("marks.noun", { n: found.length })} />
        </>
      ) : (
        <p className="sub">{t(readOnly ? "marks.emptyRead" : "marks.empty")}</p>
      )}
    </>
  );
}

interface NewProps {
  input: RefObject<HTMLInputElement | null>;
  max: number | undefined;
  isTaken: (name: string) => boolean;
  onAdd: (name: string) => void;
}
function NewCategory({ input, max, isTaken, onAdd }: NewProps) {
  const t = useT();
  const [text, setText] = useState("");
  const taken = text.trim() !== "" && isTaken(text);
  const isReady = text.trim() !== "" && !taken;
  const submit = () => {
    if (!isReady) return;
    onAdd(text);
    setText("");
  };
  return (
    <div className="bm-new">
      <input
        ref={input}
        type="text"
        value={text}
        maxLength={max}
        placeholder={t("marks.new")}
        aria-label={t("marks.new")}
        aria-invalid={taken || undefined}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      <Button disabled={!isReady} title={text.trim() === "" ? t("marks.needName") : undefined} onClick={submit}>
        <Icon name="plus" size={14} />
        {t("marks.add")}
      </Button>
      {taken && (
        <p className="op-note op-note-bad" role="alert">
          {t("marks.err.twin")}
        </p>
      )}
    </div>
  );
}

interface RowProps {
  domain: Unit;
  category: Category;
  problem: "blank" | "twin" | null;
  max: number | undefined;
  readOnly: boolean;
  onName: (name: string) => void;
  onRemove: () => void;
  onRestore: () => void;
}
function CategoryRow({ domain, category, problem, max, readOnly, onName, onRemove, onRestore }: RowProps) {
  const t = useT();
  const errorText = useFieldError();
  const { id, saved, name, removed } = category;
  const refused = useDrafts((s) => s.errors[domain.uid]?.find((e) => covers(e, categoryPath(id))));
  // Пробел в конце слова виден в поле, но в план не идёт
  const [typed, setTyped] = useState(name);
  const shown = typed.trim() === name ? typed : name;
  const title = saved ?? name;
  const refusal = refused && refusalKey(refused);
  const bad = problem ? t(`marks.err.${problem}`) : refusal ? t(refusal) : refused && errorText(refused);
  const remove = t("marks.remove", { x: title });
  if (removed)
    return (
      <div className="bm-row bm-gone">
        <span className="bm-name">
          <s>{saved}</s>
        </span>
        <span className="tag">{t("marks.mark.removed")}</span>
        <Button small onClick={onRestore}>
          {t("marks.back")}
        </Button>
        <p className="op-note op-note-warn">{t("marks.removed.about")}</p>
      </div>
    );
  return (
    <div className="bm-row">
      {readOnly ? (
        <span className="bm-name">{name}</span>
      ) : (
        <input
          type="text"
          className="bm-name"
          value={shown}
          maxLength={max}
          aria-label={t("marks.name", { x: title })}
          aria-invalid={bad ? true : undefined}
          autoComplete="off"
          onChange={(e) => {
            setTyped(e.target.value);
            onName(e.target.value);
          }}
        />
      )}
      {saved === undefined ? <span className="tag">{t("marks.mark.new")}</span> : saved !== name && <ChangedMark />}
      {!readOnly && (
        <Button small className="btn-icon" title={remove} aria-label={remove} onClick={onRemove}>
          <Icon name="trash" size={14} />
        </Button>
      )}
      {bad && (
        <p className="op-note op-note-bad" role="alert">
          {bad}
        </p>
      )}
    </div>
  );
}
