import type { ReactNode } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { pageOption } from "../../../core/nav/rulesPage";
import { Chevron } from "../../../ui/Chevron";
import { Icon, type IconName } from "../../../ui/Icon";
import { usePage } from "../view";

/** Свёрнутые группы: имя группы → страница, на которой её свернули. Браузер помнит их после перезагрузки. */
const useShut = create<Record<string, string>>()(persist(() => ({}), { name: "cfg.proto159.shut" }));

interface GroupProps {
  id: string;
  name: string;
  icon: IconName;
  count: number;
  /** По запросу поиска группа раскрыта */
  forced: boolean;
  /** Открытая страница — в этой группе: переход к ней раскрывает группу */
  inside: boolean;
  add?: { label: string; run: () => void };
  children: ReactNode;
}
/** Группа левой панели: строка раскрывается, как «Расписания» и библиотека. Своей страницы у неё нет. */
export function Group({ id, name, icon, count, forced, inside, add, children }: GroupProps) {
  const at = pageOption(usePage().page);
  const shutAt = useShut((s) => s[id]);
  const open = forced || !shutAt || (inside && shutAt !== at);
  const toggle = () => useShut.setState({ [id]: open ? at : "" });
  return (
    <div role="group" aria-label={name}>
      <div
        className="n"
        role="treeitem"
        title={name}
        aria-expanded={open}
        aria-selected={false}
        tabIndex={0}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === (open ? "ArrowLeft" : "ArrowRight")) toggle();
        }}
      >
        <span className="tw">
          <Chevron open={open} />
        </span>
        <span className="ici">
          <Icon name={icon} size={18} />
        </span>
        <span className="nm">{name}</span>
        {add && (
          <button
            type="button"
            className="btn s btn-icon"
            aria-label={add.label}
            title={add.label}
            onClick={(e) => {
              e.stopPropagation();
              add.run();
            }}
          >
            <Icon name="plus" />
          </button>
        )}
        <span className="n-meta">
          <span className="n-cnt">{count === 0 ? null : count}</span>
          <span className="n-tail" />
          <span className="n-fav" />
          <span className="n-menu" />
        </span>
      </div>
      {open && children}
    </div>
  );
}
