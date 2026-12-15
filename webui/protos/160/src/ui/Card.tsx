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
/** Блок карточки: заголовок и содержимое. Правки внутри ждут в нём, пока их не добавят в план. */
export function Card({ title, id = title, mark, children }: Props) {
  const { block, ref, undone, touch } = useBlock(id, title);
  return (
    <section className="card" aria-label={title} ref={ref} {...touch}>
      <div className="ch">
        {title} <BlockActions block={block} /> {mark}
      </div>
      <div className="cb">
        <Fragment key={undone}>{children}</Fragment>
      </div>
    </section>
  );
}
