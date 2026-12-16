import { queryWords } from "../../../ui/pages";

/** Точнее ищет слово с цифрами, потом — самое длинное */
const exact = (a: string, b: string) => Number(/\d/.test(b)) - Number(/\d/.test(a)) || b.length - a.length;

/** Как спросить сервер об одном прочтении набранного: в своей раскладке или в другой */
export interface ServerQuery {
  phrase: string;
  /** Слова фразы, самое точное — первым */
  words: string[];
}

/**
 * Запросы к серверу по словам человека. Сервер ищет строку целиком в одном поле, а таблица — слова в любом порядке и в
 * другой раскладке: спрашиваем слова по одному, лишнее отсеет таблица.
 */
export const serverQueries = (q: string): ServerQuery[] =>
  queryWords(q)
    .filter((words) => words.length > 0)
    .map((words) => ({ phrase: words.join(" "), words: [...new Set(words)].toSorted(exact) }));
