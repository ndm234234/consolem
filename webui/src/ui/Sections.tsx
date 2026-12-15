import { useEffect, useEffectEvent, useRef, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useT } from "../core/i18n/I18n";
import { BlockActions } from "./BlockActions";
import { Icon } from "./Icon";
import { BlockAt, useBlock } from "./useBlock";

export interface Section {
  id: string;
  title: string;
  /** Коротко о разделе в оглавлении: «6 параметров» */
  sum?: string | undefined;
  /** Рядом с заголовком */
  mark?: ReactNode;
  /** Справа в заголовке */
  actions?: ReactNode;
  /** Без рамки и сворачивания: body рисует всё сам. Без заголовка его нет и в оглавлении */
  plain?: boolean;
  body: ReactNode;
  /** «Отменить» и «Сбросить» убирают ещё и это: набранное, что в черновик не пошло */
  onUndo?: () => void;
}

// Свёрнутые разделы помним до перезагрузки: у всех объектов одной вкладки — одинаково
const closed = createStore<{ ids: ReadonlySet<string> }>(() => ({ ids: new Set() }));
function setOpen(ids: string[], open: boolean) {
  closed.setState((s) => {
    const next = new Set(s.ids);
    for (const id of ids)
      if (open) next.delete(id);
      else next.add(id);
    return { ids: next };
  });
}

const TOC_FROM = 3;

interface Props {
  page: string;
  items: Section[];
}
/** Разделы вкладки. От трёх разделов — с оглавлением и сворачиванием. */
export function Sections({ page, items }: Props) {
  const t = useT();
  const shut = useStore(closed, (s) => s.ids);
  const nodes = useRef(new Map<string, HTMLElement>());
  const keyOf = (id: string) => `${page}|${id}`;
  const listed = items.filter((s) => s.title);
  const toc = listed.length >= TOC_FROM;
  const keep = (id: string) => (node: HTMLElement | null) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  };
  const keys = items.map((s) => keyOf(s.id));
  return (
    <div className="cs-cq">
      <div className={toc ? "cs-tocw" : undefined}>
        {toc && (
          <nav className="cs-toc" aria-label={t("sections.toc")}>
            <div className="cs-toc-h">{`${t("sections.toc")}:`}</div>
            <div className="cs-toc-list">
              {listed.map(({ id, title, sum }) => (
                <button
                  key={id}
                  type="button"
                  className="cs-toc-i"
                  title={sum ? `${title}: ${sum}` : title}
                  onClick={() => {
                    setOpen([keyOf(id)], true);
                    nodes.current.get(id)?.scrollIntoView({ block: "start", behavior: "smooth" });
                  }}
                >
                  <span>{title}</span>
                  {sum && <small>{sum}</small>}
                </button>
              ))}
            </div>
            <div className="cs-toc-acts">
              <button type="button" className="lk" onClick={() => setOpen(keys, true)}>
                {t("sections.openAll")}
              </button>
              <button type="button" className="lk" onClick={() => setOpen(keys, false)}>
                {t("sections.closeAll")}
              </button>
            </div>
          </nav>
        )}
        <div className="cs-secs">
          {items.map((item) =>
            item.plain ? (
              <div key={item.id} ref={keep(item.id)}>
                {item.body}
              </div>
            ) : (
              <SectionCard
                key={item.id}
                item={item}
                keep={keep(item.id)}
                foldable={toc}
                open={!toc || !shut.has(keyOf(item.id))}
                onOpen={(open) => setOpen([keyOf(item.id)], open)}
              />
            ),
          )}
        </div>
      </div>
    </div>
  );
}

interface CardProps {
  item: Section;
  keep: (node: HTMLElement | null) => void;
  foldable: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
}
/** Раздел с рамкой: правки внутри идут сразу в план; отменить их можно здесь же. */
function SectionCard({ item: { id, title, mark, actions, body, onUndo }, keep, foldable, open, onOpen }: CardProps) {
  const t = useT();
  const { block, undone, touch } = useBlock(id);
  const drop = useEffectEvent(() => onUndo?.());
  const was = useRef(undone);
  useEffect(() => {
    if (was.current === undone) return;
    was.current = undone;
    drop();
  }, [undone]);
  return (
    <section
      tabIndex={-1}
      aria-label={title}
      className={open ? "card cs-sec" : "card cs-sec closed"}
      ref={keep}
      {...touch}
    >
      <div className="ch">
        {foldable && (
          <button
            type="button"
            className="cs-chev"
            aria-expanded={open}
            aria-label={t("sections.toggle", { name: title })}
            onClick={() => onOpen(!open)}
          >
            <Icon name="chevron-right" />
          </button>
        )}
        {title}
        {mark}
        {actions && <span className="cs-acts">{actions}</span>}
        <BlockActions block={block} />
      </div>
      <div className="cs-body">
        <div className="cs-bin" inert={!open}>
          <div className="cb">
            <BlockAt key={undone} value={block}>
              {body}
            </BlockAt>
          </div>
        </div>
      </div>
    </section>
  );
}
