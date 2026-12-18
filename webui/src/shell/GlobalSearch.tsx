import { Fragment, useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../core/i18n/I18n";
import { useNav } from "../core/nav/nav";
import { setQuery, useTreeFilter } from "../tree/filter";
import { Icon } from "../ui/Icon";
import { Marked } from "../ui/Marked";
import { useFreeKeys } from "../ui/useFreeKeys";
import { SECTIONS } from "./sections";
import { useSearchTargets, type Target } from "./useSearchTargets";

const PAUSE = 250;

/** Поиск в шапке: сужает дерево, а списком показывает то, чего в дереве нет. */
export function GlobalSearch() {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const q = useTreeFilter((s) => s.q);
  const [typed, setTyped] = useState(q);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Запрос сняли в другом месте — поле пустое
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    setSeen(q);
    if (!q) setTyped("");
  }
  const focus = () => {
    input.current?.focus();
    input.current?.select();
  };
  const onCtrlK = useEffectEvent(focus);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") {
        e.preventDefault();
        onCtrlK();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(timer.current);
    };
  }, []);
  useFreeKeys((e) => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey) focus();
    // В «Оборудовании» очередь Esc ведёт дерево: сначала вырезанное, потом поиск
    else if (e.key === "Escape" && q && place.app !== "hw") setQuery("");
    else return;
    e.preventDefault();
  });

  const { groups, ask } = useSearchTargets(q, typed, open);
  const targets = groups.flatMap((g) => g.targets);
  const stay = groups.some((g) => (g.inTree ?? 0) > 0);
  const apply = (value: string) => {
    clearTimeout(timer.current);
    setQuery(value);
    if (value.trim() && place.app !== "hw" && !SECTIONS[place.app]?.filters) go({ app: "hw" });
  };
  const type = (value: string) => {
    setTyped(value);
    setOpen(true);
    setAt(-1);
    clearTimeout(timer.current);
    if (!value.trim()) apply("");
    else
      timer.current = setTimeout(() => {
        apply(value);
      }, PAUSE);
  };
  const choose = ({ go: run, keep }: Target) => {
    setOpen(false);
    if (!keep) {
      clearTimeout(timer.current);
      setTyped("");
      setQuery("");
    }
    run();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const down = e.key === "ArrowDown";
    if ((down || e.key === "ArrowUp") && open && groups.length) {
      e.preventDefault();
      setAt(Math.max(0, Math.min(targets.length - 1, at + (down ? 1 : -1))));
    } else if (e.key === "Enter") {
      const target = open ? targets[at] : undefined;
      if (target) choose(target);
      // Дерево нашло — список обещает «Enter — остаться в дереве», а не вопрос ассистенту. Пока ищет — вопрос, как раньше
      else if (ask && !stay) {
        choose(ask);
        e.currentTarget.blur();
      } else {
        // Набранное — фильтр: список уходит, дерево остаётся сужённым
        apply(typed);
        setOpen(false);
        e.currentTarget.blur();
      }
    } else if (e.key === "Escape") {
      // Шагами: список, потом текст
      e.preventDefault();
      if (open && groups.length) setOpen(false);
      else if (typed) type("");
      else e.currentTarget.blur();
    }
  };

  return (
    <div className="gojump" id="gojump">
      <span className="gojump-lead" aria-hidden="true">
        <Icon name="search" size={16} />
      </span>
      <input
        ref={input}
        id="gq"
        role="combobox"
        aria-expanded={open && groups.length > 0}
        aria-controls="gopop"
        aria-label={t("search.label")}
        autoComplete="off"
        placeholder={t("search.placeholder")}
        value={typed}
        onChange={(e) => {
          type(e.target.value);
        }}
        onFocus={() => {
          setOpen(true);
        }}
        onClick={() => {
          setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onKeyDown={onKeyDown}
      />
      {typed && (
        <button
          type="button"
          className="gojump-clear"
          aria-label={t("search.clear")}
          title={t("search.clear")}
          onClick={() => {
            type("");
            input.current?.focus();
          }}
        >
          <Icon name="x" size={14} />
        </button>
      )}
      <span className="gojump-hint" aria-hidden="true">
        {"Ctrl K"}
      </span>
      <div className={open && groups.length ? "gopop open" : "gopop"} id="gopop" role="listbox">
        {groups.map(({ head, inTree, targets: list }, i) => (
          <Fragment key={i}>
            {inTree !== undefined && (
              <div className="gohead gohead-tree">
                <span>{t("search.inTree", { n: inTree })}</span>
                <span className="gonote">{t("search.stay")}</span>
              </div>
            )}
            {head && <div className="gohead">{head}</div>}
            {list.map((target) => (
              <Row
                key={target.id}
                target={target}
                q={q}
                on={target === targets[at]}
                // Список только открыли: подсвечена первая строка
                first={at < 0 && target === targets[0] && target !== ask}
                onChoose={choose}
              />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

interface RowProps {
  target: Target;
  q: string;
  on: boolean;
  first: boolean;
  onChoose: (target: Target) => void;
}
function Row({ target, q, on, first, onChoose }: RowProps) {
  const { id, icon, title, sub, mark } = target;
  const own = id === "ask" || id === "number";
  return (
    <div
      className={["gores", id === "ask" && "goask", (on || first) && "on"].filter(Boolean).join(" ")}
      role="option"
      aria-selected={on}
      // Не click: поле потеряло бы фокус и список закрылся бы раньше
      onMouseDown={(e) => {
        e.preventDefault();
        onChoose(target);
      }}
    >
      {icon &&
        (id === "ask" ? (
          <Icon name={icon} />
        ) : (
          <span className="ici">
            <Icon name={icon} />
          </span>
        ))}
      <div className="gomain">
        <div className="gott">
          <Marked text={title} q={own ? "" : q} />
        </div>
        <div className="gosub">
          <Marked text={sub} q={own ? "" : q} />
        </div>
      </div>
      <span className="gokind">{mark}</span>
    </div>
  );
}
