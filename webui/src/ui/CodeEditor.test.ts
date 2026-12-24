import { expect, test } from "vitest";
import { indent, newLine } from "./CodeEditor";

/** Поле с выделением: «[» и «]» — его края, «|» — курсор */
function field(marked: string) {
  const at = marked.includes("|") ? marked.indexOf("|") : marked.indexOf("[");
  const value = marked.replace(/[[\]|]/g, "");
  return { value, selectionStart: at, selectionEnd: marked.includes("|") ? at : marked.indexOf("]") - 1 };
}
/** Поле после правки, в той же записи */
function after(marked: string, { from, to, text, select: [a, b] }: ReturnType<typeof indent>) {
  const { value } = field(marked);
  const next = value.slice(0, from) + text + value.slice(to);
  return a === b ? `${next.slice(0, a)}|${next.slice(a)}` : `${next.slice(0, a)}[${next.slice(a, b)}]${next.slice(b)}`;
}
const tab = (s: string) => after(s, indent(field(s), false));
const back = (s: string) => after(s, indent(field(s), true));
const enter = (s: string) => after(s, newLine(field(s)));

test("Tab: отступ у курсора; у нескольких строк — у каждой, кроме пустых", () => {
  expect(tab("if x:\n|y")).toBe("if x:\n    |y");
  expect(tab("a[b]c")).toBe("a    |c");
  expect(tab("a\nb[b\n\nc]c\nd")).toBe("a\n    b[b\n\n    c]c\nd");
  // Выделение кончается в начале строки: эту строку не выделяли
  expect(tab("[a\nb\n]c")).toBe("    [a\n    b\n]c");
});

test("Shift+Tab: убрать до четырёх пробелов или табуляцию; убирать нечего — текст тот же", () => {
  expect(back("    a|b")).toBe("a|b");
  expect(back("\ta|")).toBe("a|");
  expect(back("  [a\n      b]")).toBe("[a\n  b]");
  expect(back("a|")).toBe("a|");
  // Курсор стоял внутри отступа: он остаётся на своей строке
  expect(back("x\n  |  a")).toBe("x\n|a");
});

test("Enter: новая строка с отступом текущей", () => {
  expect(enter("    x = 1|")).toBe("    x = 1\n    |");
  expect(enter("\tx|y")).toBe("\tx\n\t|y");
  expect(enter("  |  x")).toBe("  \n  |  x");
  expect(enter("a[b]c")).toBe("a\n|c");
});
