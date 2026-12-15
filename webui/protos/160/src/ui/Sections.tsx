import { useEffect, useRef, type ReactNode } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useT } from "../core/i18n/I18n";
import { Icon } from "./Icon";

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

/** Куда встать фокусом: первое поле раздела или кнопка в его заголовке. */
export interface SectionFocus {
  id: string;
  on: "field" | "head";
}
const FOCUS = {
  field:
    '.cb :is(input:not([type=hidden], [type=search]), select, textarea):enabled, .cb [role="switch"][tabindex="0"]',
  head: ":scope > .ch .cs-acts button",
};

const TOC_FROM = 3;

interface Props {
  page: string;
  items: Section[];
  focus?: SectionFocus | null;
}
/** Разделы вкладки. От трёх разделов — с оглавлением и сворачиванием. */
export function Sections({ page, items, focus = null }: Props) {
  const t = useT();
  const shut = useStore(closed, (s) => s.ids);
  const nodes = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (!focus) return;
    const all = nodes.current.get(focus.id)?.querySelectorAll<HTMLElement>(FOCUS[focus.on]) ?? [];
    [...all].find((el) => el.checkVisibility())?.focus();
  }, [focus]);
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
          {items.map(({ id, title, mark, actions, plain, body }) => {
            if (plain)
              return (
                <div key={id} ref={keep(id)}>
                  {body}
                </div>
              );
            const open = !toc || !shut.has(keyOf(id));
            return (
              <section
                key={id}
                aria-label={title}
                className={open ? "card cs-sec" : "card cs-sec closed"}
                ref={keep(id)}
              >
                <div className="ch">
                  {toc && (
                    <button
                      type="button"
                      className="cs-chev"
                      aria-expanded={open}
                      aria-label={t("sections.toggle", { name: title })}
                      onClick={() => setOpen([keyOf(id)], !open)}
                    >
                      <Icon name="chevron-right" />
                    </button>
                  )}
                  {title}
                  {mark}
                  {actions && <span className="cs-acts">{actions}</span>}
                </div>
                <div className="cs-body">
                  <div className="cs-bin" inert={!open}>
                    <div className="cb">{body}</div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
