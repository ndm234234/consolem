import type { ReactNode } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import type { Path } from "../core/draft/draft";
import { useSystem } from "../core/kinds/SystemProvider";
import { Sections, type Section } from "../ui/Sections";

export interface EditSection extends Omit<Section, "body"> {
  /** Места правок. Есть — поля раздела открыты сразу; нет — раздел только для просмотра */
  edits?: readonly Path[];
  /** Места правок в объектах под этим */
  kids?: readonly { unit: Unit; path: Path }[];
  body: ReactNode | ((editing: boolean, edit?: () => void) => ReactNode);
}

/** Разделы карточки: поля открыты сразу. Правка идёт сразу в план; отменить её можно в разделе. */
export function EditSections({ page, items }: { unit: Unit; page: string; items: EditSection[] }) {
  const { can } = useSystem();
  return (
    <Sections
      page={page}
      items={items.map(({ edits = [], kids = [], body, ...s }): Section => {
        const editable = edits.length + kids.length > 0 && can("patchUnit");
        return { ...s, body: typeof body === "function" ? body(editable) : body };
      })}
    />
  );
}
