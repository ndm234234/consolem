import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { toast } from "../../ui/toasts";
import { openAreas, type Areas, type Tool } from "../frame/areas";
import type { Point } from "../frame/geometry";
import type { ZoneMeta } from "./zones";

type Points = readonly Point[];
/** Фигура на кадре. */
export interface Shape {
  key: string;
  /** Чья: «det» или uid поддетектора */
  owner: string;
  look: "in" | "ex" | "s2" | "cal" | "line" | "sub" | "mask";
  color: string;
  /** Подпись на кадре */
  name: string;
  /** Подпись в списке зон, если другая */
  row?: string;
  points: Points;
  direction?: unknown;
  /** Ломаная: точки можно добавлять и удалять */
  open?: true;
  /** Прямоугольник: четыре угла по осям, точек не прибавить и не убрать */
  rect?: true;
  /** Полоса вокруг линии: ширина в процентах высоты кадра */
  band?: number;
  /** Переход между областями: ключ области 2 — стрелки от этой области к ней по direction (ab, ba, both) */
  toward?: string;
  /** Поля зоны или линии детектора */
  meta?: ZoneMeta & {
    /** Как зовут, пока названия нет */
    unnamed: string;
    set: (name: keyof ZoneMeta, value: unknown) => void;
  };
  set: (points: Points) => void;
  remove?: () => void;
}
/** Что можно нарисовать. add отвечает ключом новой фигуры. */
export interface Draw {
  key: string;
  tool: Tool;
  name: string;
  color: string;
  add: (points: Points) => string;
}
export interface Frame {
  /** Фигуры, которые правят сейчас */
  shapes: readonly Shape[];
  areas: Areas;
  draw: Draw | null;
  selected: string | null;
  apply: (next: Areas) => void;
  select: (key: string | null, point?: number | null) => void;
  /** Начать рисовать; null — бросить */
  start: (key: string | null) => void;
}
export const POINTS_MAX = 64;
export const isFixed = ({ look, open }: Shape) => (look === "line" && !open) || look === "cal";
/** Пределы редактора: линия поддетектора и четырёхугольник точек не прибавляют. */
export const limitsOf = (shapes: readonly Shape[]) => ({
  areas: Infinity,
  points: POINTS_MAX,
  fixed: shapes.map(isFixed),
  open: shapes.map((s) => s.open === true),
  rects: shapes.map((s) => s.rect === true),
  zones: true,
});

interface State extends Omit<Areas, "areas" | "area" | "tool" | "refusal"> {
  selected: string | null;
  drawing: string | null;
}
const IDLE: State = { point: null, started: [], cursor: null, drag: null, selected: null, drawing: null };

/** Рисование на кадре: фигуры хранит владелец, здесь — выбор и то, что делает мышь. */
export function useFrame(shapes: readonly Shape[], draws: readonly Draw[]): Frame {
  const t = useT();
  const [state, setState] = useState<State>(IDLE);
  const { selected, drawing, ...mouse } = state;
  const draw = draws.find((d) => d.key === drawing) ?? null;
  const at = shapes.findIndex((s) => s.key === selected);
  const areas: Areas = {
    ...openAreas(shapes.map((s) => s.points)),
    ...mouse,
    tool: draw?.tool ?? null,
    area: at < 0 ? null : at,
  };
  const apply = (next: Areas) => {
    if (next === areas) return;
    if (next.refusal) {
      const line = draw ? draw.tool === "polyline" : shapes[next.area ?? -1]?.open;
      const few = line ? (draw ? "det.line.unfinished" : "det.line.fewPointsHint") : "det.zone.fewPoints";
      if (next.refusal === "fewPoints" && !draw && shapes[next.area ?? -1]?.rect) toast(t("det.zone.rectPoint"));
      else toast(t(next.refusal === "fewPoints" ? few : line ? "det.line.manyPoints" : "det.zone.manyPoints"));
    }
    let chosen = next.area === null ? null : (shapes[next.area]?.key ?? null);
    const added = next.areas.length > shapes.length ? next.areas.at(-1) : undefined;
    if (added && draw) chosen = draw.add(added);
    else
      shapes.forEach((s, i) => {
        const points = next.areas[i];
        if (points && points !== s.points) s.set(points);
      });
    const { point, started, cursor, drag } = next;
    setState({ point, started, cursor, drag, selected: chosen, drawing: next.tool ? drawing : null });
  };
  return {
    shapes,
    areas,
    draw,
    selected,
    apply,
    select: (key, point = null) => setState({ ...IDLE, selected: key, point }),
    start: (key) => setState({ ...IDLE, drawing: key }),
  };
}
