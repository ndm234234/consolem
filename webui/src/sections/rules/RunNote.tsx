import type { ReactNode } from "react";
import "./runWhy.css";

interface Props {
  id: string;
  /** Что сделать, чтобы запустить; пусто — запускать можно */
  text: string;
  children: ReactNode;
}
/** Строка под шапкой: слева — что делает правило, справа, под кнопками, — почему «Запустить сейчас» не нажать. */
export function RunNote({ id, text, children }: Props) {
  return (
    <span className="hd-sub">
      <span className="hd-what">{children}</span>
      <span className="hd-note" id={id}>
        {text}
      </span>
    </span>
  );
}
