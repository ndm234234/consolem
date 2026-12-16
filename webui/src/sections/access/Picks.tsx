import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { type User } from "./model";

// ── Выбор строк ──
export type Ids = ReadonlySet<string>;
type Items = readonly { id: string }[];
/** Выбранные: те, кого уже нельзя выбрать, из выбора выпадают. me — кто выбирает: себя выбрать нельзя. */
export function useSelection(selectable: Items, me?: string) {
  const [picked, setPicked] = useState<Ids>(new Set());
  const [skippedMe, setSkippedMe] = useState(false);
  const can = new Set(selectable.map((x) => x.id));
  const ids = new Set([...can].filter((id) => picked.has(id)));
  const put = (list: Items, on: boolean) => {
    const next = new Set(ids);
    for (const { id } of list)
      if (on && can.has(id)) next.add(id);
      else next.delete(id);
    setPicked(next);
    return next;
  };
  return {
    ids,
    can: (list: Items) => list.filter((x) => can.has(x.id)),
    put: (id: string, on: boolean) => {
      if (!put([{ id }], on).size) setSkippedMe(false);
    },
    putAll: (list: Items, on: boolean) => {
      const next = put(list, on);
      setSkippedMe(on && next.size > 0 && list.some((x) => x.id === me));
    },
    clear: () => {
      setPicked(new Set());
      setSkippedMe(false);
    },
    /** Выбирали всех, и среди них был тот, кто выбирает */
    skippedMe: skippedMe && ids.size > 0,
  };
}
export type Selection = ReturnType<typeof useSelection>;

interface PickAllProps {
  page: Items;
  selection: Selection;
  title?: MessageKey;
}
export function PickAll({ page, selection, title = "access.pickPage" }: PickAllProps) {
  const t = useT();
  const all = selection.can(page);
  const n = all.filter((x) => selection.ids.has(x.id)).length;
  return (
    <th className="acc-ck">
      <input
        type="checkbox"
        aria-label={t(title)}
        title={t(title)}
        checked={n > 0 && n === all.length}
        ref={(el) => {
          if (el) el.indeterminate = n > 0 && n < all.length;
        }}
        onChange={(e) => selection.putAll(page, e.target.checked)}
      />
    </th>
  );
}
interface PickCellProps {
  id: string;
  label: string;
  selection: Selection;
  /** Почему строку не выбрать */
  off?: string | undefined;
}
/** Галочка строки. Причину говорит ячейка: погашенный флажок указатель не видит. */
export function PickCell({ id, label, selection, off }: PickCellProps) {
  return (
    <td className="acc-ck" title={off} onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        className="acc-rowchk"
        aria-label={off === undefined ? label : `${label}. ${off}`}
        disabled={off !== undefined}
        checked={selection.ids.has(id)}
        onChange={(e) => selection.put(id, e.target.checked)}
      />
    </td>
  );
}
interface PickOneProps {
  user: User;
  selection: Selection;
  disabled?: boolean;
}
export function PickOne({ user, selection, disabled = false }: PickOneProps) {
  const t = useT();
  return (
    <PickCell
      id={user.id}
      label={t("access.pickUser", { login: user.login })}
      selection={selection}
      off={disabled ? t("access.notYourself") : undefined}
    />
  );
}
interface BarProps {
  found: Items;
  /** Подпись «выбрать всех», если не «всех найденных» */
  all?: MessageKey;
  selection: Selection;
  children: ReactNode;
}
/** Сколько выбрано и что с выбранными сделать. */
export function PickBar({ found, all: allText = "access.pickFound", selection, children }: BarProps) {
  const t = useT();
  const n = selection.ids.size;
  const all = selection.can(found);
  const shown = new Set(all.map((u) => u.id));
  const hidden = [...selection.ids].filter((id) => !shown.has(id)).length;
  return (
    <div className="acc-bulk" role="toolbar" aria-label={t("access.bulk")}>
      <div className="l">
        <span className="cnt">
          {n ? t("access.picked", { n }) : t("access.pickedNone")}
          {hidden > 0 && (
            <>
              {" "}
              <span className="sub" style={{ fontWeight: 400 }}>
                {t("access.pickedHidden", { n: hidden })}
              </span>
            </>
          )}
        </span>
        {all.some((u) => !selection.ids.has(u.id)) && (
          <Button small onClick={() => selection.putAll(found, true)}>
            {t(allText, { n: all.length })}
          </Button>
        )}
        {n > 0 && (
          <Button small onClick={selection.clear}>
            {t("access.pickNone")}
          </Button>
        )}
        {selection.skippedMe && <span className="hint">{t("access.pickedNotMe")}</span>}
      </div>
      <div className="r">{children}</div>
    </div>
  );
}
