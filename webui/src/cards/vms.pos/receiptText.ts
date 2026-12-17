/** Как касса делит строки на чеки. */
export interface ReceiptRules {
  start: readonly string[];
  end: readonly string[];
  /** Чек делят только слова начала */
  byStart: boolean;
  ignoreCase: boolean;
  billsOnly: boolean;
  eraseOnEnd: boolean;
  /** Границы чека назвал парсер XML: слова не ищем */
  marked?: { first: number; last: number } | undefined;
}
export interface Word {
  msg: string;
  color?: string;
  bg?: string;
  bgEnabled?: boolean;
  caseSensitive?: boolean;
  wholeLine?: boolean;
}
/** Кусок строки; word — чем он подсвечен. */
export interface Piece {
  text: string;
  word: Word | null;
}

export const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
export const asWords = (v: unknown): Word[] => (Array.isArray(v) ? (v as Word[]) : []);

const has = (line: string, word: string, exact: boolean) =>
  word !== "" && (exact ? line.includes(word) : line.toLowerCase().includes(word.toLowerCase()));

/** Строки начала и конца чека; -1 — нет. */
export function bounds(lines: readonly string[], { start, end, byStart, ignoreCase, marked }: ReceiptRules) {
  if (marked) return marked;
  const find = (words: readonly string[], from: number) =>
    lines.findIndex((line, i) => i >= from && words.some((w) => has(line, w, !ignoreCase)));
  const first = find(start, 0);
  return { first, last: byStart ? -1 : find(end, Math.max(0, first)) };
}

/** Строки, которые увидит оператор. */
export function visibleLines(lines: readonly string[], rules: ReceiptRules): string[] {
  const { first, last } = bounds(lines, rules);
  return lines.filter((_, i) => {
    if (rules.billsOnly && first >= 0 && (i < first || (last >= 0 && i > last))) return false;
    return !(rules.eraseOnEnd && last >= 0 && i > last);
  });
}

/** Подсветка строки. Слова наложились — побеждает то, что выше в списке. */
export function highlight(line: string, words: readonly Word[]): Piece[] {
  const used = words.filter((w) => w.msg);
  const whole = used.find((w) => w.wholeLine && has(line, w.msg, w.caseSensitive === true));
  if (whole) return [{ text: line, word: whole }];
  const owner = new Array<Word | null>(line.length).fill(null);
  for (const w of used) {
    const hay = w.caseSensitive ? line : line.toLowerCase();
    const needle = w.caseSensitive ? w.msg : w.msg.toLowerCase();
    for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length))
      if (owner.slice(at, at + needle.length).every((x) => x === null)) owner.fill(w, at, at + needle.length);
  }
  return owner.reduce<Piece[]>((pieces, word, i) => {
    const last = pieces.at(-1);
    const char = line.charAt(i);
    if (last?.word !== word) return [...pieces, { text: char, word }];
    return [...pieces.slice(0, -1), { text: last.text + char, word }];
  }, []);
}

/** #000 → #000000: поле цвета короткой записи не понимает. */
export function fullColor(color: unknown): string {
  if (typeof color !== "string" || color === "") return "#000000";
  return /^#[0-9a-f]{3}$/i.test(color) ? color.replaceAll(/[0-9a-f]/gi, "$&$&") : color;
}
