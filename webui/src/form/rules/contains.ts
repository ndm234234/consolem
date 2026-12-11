import { isRecord } from "../../core/draft/draft";

/**
 * Слова значения {contains}: текст события содержит каждое; null — значение другое.
 * С 0.75.0 contains — список слов, скобки внутри слова — обычные символы. Не список
 * (и строка 0.73.0) — значение {contains} без слов: сервер такое правило не примет.
 */
export function containsOf(v: unknown): string[] | null {
  if (!isRecord(v) || Object.keys(v).length !== 1 || !("contains" in v)) return null;
  const said = v["contains"];
  if (!Array.isArray(said)) return [];
  return said
    .filter((w): w is string => typeof w === "string")
    .map((w) => w.trim())
    .filter(Boolean);
}

/**
 * Слова фразы поля «содержит», как в Axxon One: каждое в {…}; скобок нет — вся фраза одним словом.
 * Текст вне скобок — тоже слово: «чек {отмена}» — ["чек", "отмена"].
 */
export const wordsOf = (phrase: string): string[] =>
  phrase
    .split(/\{\s*(.*?)\s*\}/)
    .map((w) => w.trim())
    .filter(Boolean);

/** Слова — обратно во фразу: одно слово без скобок — как есть, иначе каждое в {…}. */
export const phraseOf = (words: readonly string[]): string =>
  words.length === 1 && !/[{}]/.test(words[0] ?? "") ? (words[0] ?? "") : words.map((w) => `{${w}}`).join(" ");
