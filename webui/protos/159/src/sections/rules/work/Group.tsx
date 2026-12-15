import type { ReactNode } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { pageOption } from "../../../core/nav/rulesPage";
import { menuItem } from "../../../tree/menuItems";
import { Chevron } from "../../../ui/Chevron";
import { ContextMenu } from "../../../ui/ContextMenu";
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
  /** Что создают в этой группе: меню правой кнопки */
  create: { action: string; can: boolean; run: () => void };
  children: ReactNode;
}
/** Группа левой панели: строка раскрывается, как «Расписания» и библиотека. Своей страницы у неё нет. */
export function Group({ id, name, icon, count, forced, inside, create, children }: GroupProps) {
  const at = pageOption(usePage().page);
  const shutAt = useShut((s) => s[id]);
  const open = forced || !shutAt || (inside && shutAt !== at);
  const toggle = () => useShut.setState({ [id]: open ? at : "" });
  return (
    <div role="group" aria-label={name}>
      <ContextMenu
        items={create.can ? [menuItem("new", create.action, create.run, { icon: "plus" })] : []}
        area={
          <div
            className="n"
            role="treeitem"
            title={name}
            aria-expanded={open}
            aria-selected={false}
            tabIndex={0}
            onClick={toggle}
            onKeyDown={(e) => {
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
            <span className="n-meta">
              <span className="n-cnt">{count === 0 ? null : count}</span>
              <span className="n-tail" />
              <span className="n-fav" />
              <span className="n-menu" />
            </span>
          </div>
        }
      />
      {open && children}
    </div>
  );
}
