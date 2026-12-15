import type { RuleFireStepsItem } from "../../../core/api/gen/contract.schemas";
import { stepNumber, type Box, type Exit, type Item, type Letter, type Line, type Node } from "./types";

type Step = RuleFireStepsItem;
/** Слова для узлов записи. */
export interface FireSay {
  /** Что за шаг, без устройства */
  label: (s: Step) => string;
  device: (s: Step) => string;
  why: (s: Step) => string;
  state: (s: Step["state"]) => string;
  letter: (b: Letter) => string;
  /** Подпись ветки: control — вид шага из самой записи, а не назвала — шага правила, каким он есть сейчас */
  branch: (path: string, control: string | undefined, key: string) => string;
  round: (n: number) => string;
  words: Record<"chain" | "skipped" | "nothing", string>;
}

interface Draft extends Node {
  look: string;
  lines: Line[];
  exits: (Exit & { key: string; list: Item[] })[];
  first: Step;
  /** Раунд последней строки */
  round: Step["round"];
  many: boolean;
}

/**
 * Шаги запуска деревом. Узлы — из самой записи, а не из правила: правило с тех пор могли изменить.
 * Записи с одним путём (несколько устройств, уровни эскалации, раунды цикла) — один узел со строками.
 */
export function fireTree(steps: readonly Step[], say: FireSay): Item[] {
  const top: Item[] = [];
  const byPath = new Map<string, Draft>();
  // Список, в который лёг последний узел: запущенное правило идёт следом за своим шагом, в той же ветке
  let at = top;
  let chain: Item[] | null = null;
  const line = (text: string, s: Step): Line => ({ text, bad: s.state === "fail" });
  const joined = (by: string, ...parts: string[]) => parts.filter(Boolean).join(by);
  const node = (s: Step, num: string): Node & { look: string; lines: Line[] } => {
    const why = say.why(s);
    return {
      icon: "minus",
      state: { look: s.state, label: say.state(s.state) },
      look: s.state,
      num,
      text: joined(" · ", say.label(s), say.device(s)),
      lines: why ? [line(why, s)] : [],
    };
  };
  const branch = (path: string, key: string) => {
    const note = steps.find(
      (s) =>
        s.skip &&
        s.label?.code === "branch" &&
        s.path.startsWith(`${path}.`) &&
        !s.path.slice(path.length + 1).includes("."),
    );
    const control = note?.label?.params["control"];
    return say.branch(path, typeof control === "string" ? control : undefined, key);
  };
  for (const s of steps) {
    if (!s.path) {
      if (!chain) {
        chain = [];
        const box: Box = { icon: "circle-play", head: say.words.chain, list: chain };
        at.push(box);
      }
      chain.push(node(s, ""));
      continue;
    }
    chain = null;
    const parts = s.path.split(".");
    const tail = parts.at(-1) ?? "";
    if (!/^\d+$/.test(tail)) {
      // Ветка, по которой правило не пошло
      const path = parts.slice(0, -1).join(".");
      byPath
        .get(path)
        ?.exits.push({ key: tail, label: branch(path, tail), look: "skip", text: say.words.skipped, list: [] });
      continue;
    }
    const was = byPath.get(s.path);
    if (was) {
      const rowOf = (x: Step) =>
        joined(" — ", x.round ? say.round(x.round) : "", x.control ? say.label(x) : say.device(x), say.why(x));
      if ((!s.control || s.round) && !was.many) {
        was.many = true;
        was.text = say.label(was.first);
        was.lines = [line(rowOf(was.first), was.first)];
      }
      was.lines.push(line(rowOf(s), s));
      if (s.state === "fail") {
        was.look = "fail";
        was.state = { look: "fail", label: say.state("fail") };
      } else if (s.round !== was.round) {
        // Раунды идут по очереди: узел показывает последний. Внутри раунда сбой устройства остаётся виден
        was.look = s.state;
        was.state = { look: s.state, label: say.state(s.state) };
      }
      was.round = s.round;
      continue;
    }
    const made: Draft = {
      ...node(s, stepNumber(s.path, say.letter)),
      exits: [],
      first: s,
      round: s.round,
      many: false,
    };
    byPath.set(s.path, made);
    const key = parts.at(-2);
    const path = parts.slice(0, -2).join(".");
    const parent = byPath.get(path);
    if (!parent || key === undefined) {
      at = top;
    } else {
      let exit = parent.exits.find((e) => e.key === key);
      if (!exit) {
        exit = { key, label: branch(path, key), list: [] };
        parent.exits.push(exit);
      }
      at = exit.list;
    }
    at.push(made);
  }
  // Выбранная ветка без действий не пишет строк: показать её рядом с пропущенной
  for (const [path, { exits }] of byPath) {
    const [only] = exits;
    if (exits.length === 1 && only?.look === "skip" && (only.key === "yes" || only.key === "no")) {
      const key = only.key === "yes" ? "no" : "yes";
      exits.push({ key, label: branch(path, key), text: say.words.nothing, list: [] });
    }
    exits.sort((a, b) => Number(a.key === "no") - Number(b.key === "no"));
  }
  return top;
}
