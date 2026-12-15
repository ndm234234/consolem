import { Fragment, type ReactNode } from "react";
import { BlockActions } from "./BlockActions";
import { useBlock } from "./useBlock";

interface Props {
  title: string;
  /** Имя блока среди блоков вкладки; нет — заголовок */
  id?: string;
  /** Рядом с заголовком */
  mark?: ReactNode;
  children: ReactNode;
}
/** Блок карточки: заголовок и содержимое. Правки внутри идут сразу в план; отменить их можно здесь же. */
export function Card({ title, id = title, mark, children }: Props) {
  const { block, undone, touch } = useBlock(id);
  return (
    <section className="card" aria-label={title} {...touch}>
      <div className="ch">
        {title} <BlockActions block={block} /> {mark}
      </div>
      <div className="cb">
        <Fragment key={undone}>{children}</Fragment>
      </div>
    </section>
  );
}
