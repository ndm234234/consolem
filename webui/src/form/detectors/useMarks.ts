import { useState } from "react";
import type { Point } from "../frame/geometry";
import type { Settings } from "./family";
import { canMove, moveMark, type Grab } from "./marks";

/** Рейки, рамка человека, сектора и шкала на кадре: что выбрано и что тянут. */
export function useMarks({ values, set, open }: Settings) {
  const [selected, select] = useState<string | null>(null);
  const [humanAt, setHumanAt] = useState<Point>([0.3, 0.96]);
  const [count, setCount] = useState(0);
  const [grab, setGrab] = useState<Grab | null>(null);
  return {
    selected,
    humanAt,
    select,
    /** Сколько фигур добавили: кадр показывает себя, форму могли прокрутить */
    count,
    /** Выбрать новую фигуру */
    added: (key: string) => {
      select(key);
      setCount(count + 1);
    },
    /** true — взяли фигуру */
    down: (from: Point, hit: string | null): boolean => {
      if (!hit || !canMove({ open }, hit)) {
        select(null);
        return false;
      }
      setGrab({ key: hit, from, values, humanAt });
      const [what = "", part] = hit.split(":");
      select(what === "rod" || what === "water" ? `${what}:${part}` : what);
      return true;
    },
    move: (at: Point): boolean => {
      const moved = grab && moveMark(grab, at);
      if (moved && "field" in moved) set(moved.field, moved.value);
      else if (moved) setHumanAt(moved.humanAt);
      return grab !== null;
    },
    up: (): boolean => {
      setGrab(null);
      return grab !== null;
    },
  };
}
export type Marks = ReturnType<typeof useMarks>;
