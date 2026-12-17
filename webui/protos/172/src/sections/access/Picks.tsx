import { use, useState, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { Button } from "../../ui/Button";
import { type User } from "./model";
import { NOTHING, putPicks, useKeptPicks, type Kept, type PickKind } from "./pickStore";
import { between, RowOrder } from "./rowOrder";

// ── Выбор строк ──
export type Ids = ReadonlySet<string>;
type Items = readonly { id: string }[];
/**
 * Выбранные: те, кого уже нельзя выбрать, из выбора выпадают. me — кто выбирает: себя выбрать нельзя. kind — выбор
 * общий с деревом и другими списками раздела.
 */
export function useSelection(selectable: Items, me?: string, kind?: PickKind) {
  const [own, setOwn] = useState(NOTHING);
  const shared = useKeptPicks(kind);
  const kept = kind ? shared : own;
  const save = (next: Kept) => (kind ? putPicks(kind, next) : setOwn(next));
  const can = new Set(selectable.map((x) => x.id));
  const ids = new Set([...can].filter((id) => kept.ids.has(id)));
  const turned = (list: Items, on: boolean) => {
    const next = new Set(ids);
    for (const { id } of list)
      if (on && can.has(id)) next.add(id);
      else next.delete(id);
    return next;
  };
  return {
    ids,
    last: kept.last,
    can: (list: Items) => list.filter((x) => can.has(x.id)),
    put: (id: string, on: boolean, last = id) => {
      const next = turned([{ id }], on);
      save({ ids: next, last, skippedMe: kept.skippedMe && next.size > 0 });
    },
    putAll: (list: Items, on: boolean, last: string | null = null) => {
      const next = turned(list, on);
      save({ ids: next, last, skippedMe: on && next.size > 0 && list.some((x) => x.id === me) });
    },
    clear: () => save(NOTHING),
    /** Выбирали всех, и среди них был тот, кто выбирает */
    skippedMe: kept.skippedMe && ids.size > 0,
  };
}
export type Selection = ReturnType<typeof useSelection>;

/** Esc на галочке снимает выбор. Вне полей это делает раздел. */
const onEsc = (selection: Selection) => (e: KeyboardEvent) => {
  if (e.key === "Escape" && selection.ids.size) selection.clear();
};

interface PickAllProps {
  page: Items;
  selection: Selection;
  title?: MessageKey;
  /** Почему выбирать нельзя */
  off?: string | undefined;
}
export function PickAll({ page, selection, title = "access.pickPage", off }: PickAllProps) {
  const t = useT();
  const all = selection.can(page);
  const n = all.filter((x) => selection.ids.has(x.id)).length;
  return (
    <th className="acc-ck" title={off}>
      <input
        type="checkbox"
        aria-label={off === undefined ? t(title) : `${t(title)}. ${off}`}
        title={off === undefined ? t(title) : undefined}
        disabled={off !== undefined}
        checked={n > 0 && n === all.length}
        ref={(el) => {
          if (el) el.indeterminate = n > 0 && n < all.length;
        }}
        onChange={(e) => selection.putAll(page, e.target.checked)}
        onKeyDown={onEsc(selection)}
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
  /** Ключ строки, если объект стоит в списке дважды */
  row?: string;
}
/** Галочка строки; с Shift — все строки от прошлой галочки. Причину говорит ячейка: погашенный флажок указатель не видит. */
export function PickCell({ id, label, selection, off, row = id }: PickCellProps) {
  const rows = use(RowOrder);
  return (
    <td className="acc-ck" title={off} onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        className="acc-rowchk"
        aria-label={off === undefined ? label : `${label}. ${off}`}
        disabled={off !== undefined}
        checked={selection.ids.has(id)}
        onChange={(e) => {
          const on = e.target.checked;
          const { nativeEvent } = e;
          const many = "shiftKey" in nativeEvent && nativeEvent.shiftKey === true;
          if (many)
            selection.putAll(
              between(rows, selection.last, { key: row, id }).map((x) => ({ id: x })),
              on,
              row,
            );
          else selection.put(id, on, row);
        }}
        onKeyDown={onEsc(selection)}
      />
    </td>
  );
}
interface PickOneProps {
  user: User;
  selection: Selection;
  disabled?: boolean;
  /** Почему не выбрать, если причина другая */
  off?: string | undefined;
  row?: string;
}
export function PickOne({ user, selection, disabled = false, off, row }: PickOneProps) {
  const t = useT();
  return (
    <PickCell
      id={user.id}
      label={t("access.pickUser", { login: user.login })}
      selection={selection}
      off={disabled ? t("access.notYourself") : off}
      {...(row !== undefined && { row })}
    />
  );
}
interface BarProps {
  found: Items;
  /** Подпись «выбрать всех», если не «всех найденных» */
  all?: MessageKey;
  selection: Selection;
  /** «Выбрано 3», если сказать нужно больше */
  picked?: MessageKey | undefined;
  children: ReactNode;
}
/** Сколько выбрано и что с выбранными сделать. */
export function PickBar({
  found,
  all: allText = "access.pickFound",
  selection,
  picked = "access.picked",
  children,
}: BarProps) {
  const t = useT();
  const n = selection.ids.size;
  const all = selection.can(found);
  const shown = new Set(all.map((u) => u.id));
  const hidden = [...selection.ids].filter((id) => !shown.has(id)).length;
  return (
    <div className="acc-bulk" role="toolbar" aria-label={t("access.bulk")}>
      <div className="l">
        <span className="cnt">
          {n ? t(picked, { n }) : t("access.pickedNone")}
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
