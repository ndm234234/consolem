import type { ReactNode } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { pageOption } from "../../../core/nav/rulesPage";
import { readStored, writeStored } from "../../../core/stored";
import { Chevron } from "../../../ui/Chevron";
import { ContextMenu } from "../../../ui/ContextMenu";
import { Icon, type IconName } from "../../../ui/Icon";
import type { MenuEntry } from "../../../ui/Menu";
import { usePage } from "../view";

const KEY = "cfg.rules.shut";
/** Свёрнутые группы: имя группы → страница, на которой её свернули. Браузер помнит их после перезагрузки. */
const shut = createStore<Readonly<Record<string, string>>>(
  () => (readStored(KEY) as Record<string, string> | null) ?? {},
);
shut.subscribe((now) => writeStored(KEY, now));

interface Props {
  id: string;
  name: string;
  icon: IconName;
  count: number;
  /** По запросу поиска группа раскрыта */
  forced: boolean;
  /** Открытая страница — в этой группе: переход к ней раскрывает группу */
  inside: boolean;
  /** Меню правой кнопки: создать в этой группе */
  menu: MenuEntry[];
  children: ReactNode;
}
/** Группа левой панели: строка раскрывается, как «Расписания». Своей страницы у неё нет. */
export function Group({ id, name, icon, count, forced, inside, menu, children }: Props) {
  const at = pageOption(usePage().page);
  const shutAt = useStore(shut, (s) => s[id]);
  const open = forced || !shutAt || (inside && shutAt !== at);
  const toggle = () => shut.setState({ [id]: open ? at : "" });
  const head = (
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
  );
  return (
    <div role="group" aria-label={name}>
      {menu.length > 0 ? <ContextMenu items={menu} area={head} /> : head}
      {open && children}
    </div>
  );
}
