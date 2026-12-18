import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";
import { isUsual, placeColumn, readColumns, turnColumn, usualColumns, type Column, type ColumnId } from "./columnOrder";

export const COLUMN_LABELS: Record<ColumnId, MessageKey> = {
  name: "access.name",
  email: "access.email",
  source: "access.source",
  roles: "access.roles",
  twoFactor: "twoFactor.label",
  created: "lists.created",
  lastLogin: "access.lastLogin",
  state: "access.state",
};

const KEY = "cfg.acc.users.cols";
/** Столбцы списка пользователей: выбор помнит браузер. */
export function useColumns(): [Column[], (next: Column[]) => void] {
  const [columns, setColumns] = useState(() => readColumns(localStorage.getItem(KEY)));
  return [
    columns,
    (next) => {
      setColumns(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Хранилище закрыто или полно: выбор доживёт до перезагрузки
      }
    },
  ];
}

/** Роли в списке — именами или числом */
export type RolesView = "names" | "count";
interface Props {
  columns: readonly Column[];
  /** Столбцы, которые есть в этой системе */
  has: (id: ColumnId) => boolean;
  onChange: (next: Column[]) => void;
  roles: RolesView;
  onRoles: (view: RolesView) => void;
}
/** Куда встаёт фокус после перестановки. take новый на каждый раз. */
interface Focus {
  id: ColumnId;
  part: "up" | "down";
  take: (el: HTMLElement | null) => void;
}
/** «Столбцы»: какие видны, в каком порядке и как показаны роли. */
export function ColumnsMenu({ columns, has, onChange, roles, onRoles }: Props) {
  const t = useT();
  const [drag, setDrag] = useState<ColumnId | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [said, setSaid] = useState("");
  const shown = columns.filter((c) => has(c.id));
  const name = (id: ColumnId) => t(COLUMN_LABELS[id]);
  const put = (id: ColumnId, to: number) => {
    const at = shown[to];
    if (!at || at.id === id) return;
    onChange(placeColumn(columns, id, at.id));
    setSaid(t("lists.cols.moved", { name: name(id), i: to + 2, n: shown.length + 1 }));
  };
  const step = (id: ColumnId, i: number, part: Focus["part"]) => {
    const to = part === "up" ? i - 1 : i + 1;
    put(id, to);
    // С края на прежней кнопке фокусу места нет
    const edge = to === 0 ? "down" : to === shown.length - 1 ? "up" : part;
    setFocus({ id, part: edge, take: (el) => el?.focus() });
  };
  const button = ({ id }: Column, i: number, part: Focus["part"]) => {
    const label = t(part === "up" ? "lists.cols.up" : "lists.cols.down", { name: name(id) });
    return (
      <button
        type="button"
        className="filt-step"
        ref={focus?.id === id && focus.part === part ? focus.take : undefined}
        aria-label={label}
        title={label}
        disabled={part === "up" ? i === 0 : i === shown.length - 1}
        onClick={() => step(id, i, part)}
      >
        <Icon name={part === "up" ? "arrow-up" : "arrow-down"} size={12} />
      </button>
    );
  };
  return (
    <Popover
      className="filt-pop acc-cols"
      still
      button={
        <Button>
          {t("lists.cols")}
          <ButtonChevron />
        </Button>
      }
    >
      <ul aria-label={t("lists.cols")}>
        <li>
          <span className="acc-cols-grip" />
          <label className="acc-cols-l dim" title={t("lists.cols.login")}>
            <input type="checkbox" checked disabled /> {t("access.login")}
          </label>
        </li>
        {shown.map((c, i) => (
          <li key={c.id} className={drag === c.id ? "on" : undefined}>
            <span
              className="acc-cols-grip"
              aria-hidden="true"
              title={t("lists.cols.drag")}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag(c.id);
              }}
              onPointerMove={(e) => {
                if (drag !== c.id) return;
                // Первая строка — «Логин»: она стоит на месте
                const rows = [...(e.currentTarget.closest("ul")?.children ?? [])].slice(1);
                const to = rows.findIndex((x) => e.clientY < x.getBoundingClientRect().bottom);
                put(c.id, to < 0 ? rows.length - 1 : to);
              }}
              onPointerUp={() => setDrag(null)}
              onPointerCancel={() => setDrag(null)}
            />
            <label className="acc-cols-l">
              <input
                type="checkbox"
                checked={c.on}
                onChange={(e) => onChange(turnColumn(columns, c.id, e.target.checked))}
              />{" "}
              {name(c.id)}
            </label>
            {button(c, i, "up")}
            {button(c, i, "down")}
          </li>
        ))}
      </ul>
      <div className="acc-cols-roles" role="group" aria-label={t("lists.cols.roles")}>
        {t("lists.cols.roles")}
        <span className="acc-seg">
          {(["names", "count"] as const).map((id) => (
            <button
              key={id}
              type="button"
              className={id === roles ? "on" : ""}
              aria-pressed={id === roles}
              onClick={() => onRoles(id)}
            >
              {t(id === "names" ? "access.roles.asNames" : "access.roles.asCount")}
            </button>
          ))}
        </span>
      </div>
      <Button small disabled={isUsual(columns)} onClick={() => onChange(usualColumns())}>
        {t("lists.cols.usual")}
      </Button>
      <span className="rl-sr" role="status">
        {said}
      </span>
    </Popover>
  );
}
