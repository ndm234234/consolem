import { useState, type ReactNode } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { shown, type Path } from "../core/draft/draft";
import { drafts, editUnit } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { Button } from "../ui/Button";
import { Sections, type Section, type SectionFocus } from "../ui/Sections";
import { setOpenEdit, useOpenEdits } from "./openEdits";

export interface EditSection extends Omit<Section, "body"> {
  /** Места правок. Есть — раздел открывает поля по «Изменить», «Отменить» возвращает эти места */
  edits?: readonly Path[];
  /** Места правок в объектах под этим: «Отменить» вернёт и их */
  kids?: readonly { unit: Unit; path: Path }[];
  /** Запомнить правки не в черновике объекта; ответ вернёт их по «Отменить» */
  keep?: () => () => void;
  /** Раздел в правке не теряет «6 параметров» в оглавлении */
  keepSum?: boolean;
  /** Правку начинает body, а не «Изменить» в заголовке */
  byBody?: boolean;
  body: ReactNode | ((editing: boolean, edit: () => void) => ReactNode);
}

/** Разделы карточки: значения текстом, поля — по «Изменить». Правка идёт в общий черновик. */
export function EditSections({ unit, page, items }: { unit: Unit; page: string; items: EditSection[] }) {
  const t = useT();
  const { can } = useSystem();
  const open = useOpenEdits(unit.uid, page);
  const [focus, setFocus] = useState<SectionFocus | null>(null);
  const close = (id: string) => {
    setOpenEdit(unit.uid, page, id, null);
    setFocus({ id, on: "head" });
  };
  const placesOf = ({ edits = [], kids = [] }: EditSection) => [...edits.map((path) => ({ unit, path })), ...kids];
  const start = (s: EditSection) => {
    const all = drafts.getState().drafts;
    const now = placesOf(s).map((at) => shown(at.unit, all[at.unit.uid], at.path));
    const back = s.keep?.();
    setOpenEdit(unit.uid, page, s.id, { now, back });
  };
  const cancel = (s: EditSection) => {
    const was = open.get(s.id);
    placesOf(s).forEach((at, i) => editUnit(at.unit, at.path, was?.now[i]));
    was?.back?.();
    close(s.id);
  };
  return (
    <Sections
      page={page}
      focus={focus}
      items={items.map((s): Section => {
        const editing = open.has(s.id);
        const editable = placesOf(s).length > 0 && can("patchUnit");
        return {
          ...s,
          sum: editing && !s.keepSum ? undefined : s.sum,
          body: typeof s.body === "function" ? s.body(editing && editable, () => start(s)) : s.body,
          actions: editable ? (
            <>
              {s.actions}
              {editing ? (
                <>
                  <Button small onClick={() => cancel(s)}>
                    {t("common.undo")}
                  </Button>
                  <Button small primary onClick={() => close(s.id)}>
                    {t("sections.toPlan")}
                  </Button>
                </>
              ) : (
                !s.byBody && (
                  <Button
                    small
                    onClick={() => {
                      start(s);
                      setFocus({ id: s.id, on: "field" });
                    }}
                  >
                    {t("sections.edit")}
                  </Button>
                )
              )}
            </>
          ) : (
            s.actions
          ),
        };
      })}
    />
  );
}
