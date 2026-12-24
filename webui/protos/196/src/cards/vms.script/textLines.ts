import type { useT } from "../../core/i18n/I18n";
import type { PlanLine } from "../../core/kinds/card";

type T = ReturnType<typeof useT>;
/** Больше строк план не показывает: текст целиком — на странице скрипта */
const SHOW = 5;
const linesOf = (v: unknown) => (typeof v === "string" && v !== "" ? v.split(/\r\n?|\n/) : []);

/** Правка текста скрипта в плане: только строки, которые изменились. */
export function textLines(was: unknown, now: unknown, t: T): PlanLine[] {
  const [a, b] = [linesOf(was), linesOf(now)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [cut, put] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  const n = Math.max(cut.length, put.length, 1);
  const say = (part: readonly string[]) => {
    if (!part.some((x) => x.trim())) return t("script.plan.empty");
    const more = part.length - SHOW;
    return [...part.slice(0, SHOW), ...(more > 0 ? [t("script.plan.more", { n: more })] : [])].join("\n");
  };
  const at = n > 1 ? `${start + 1}–${start + n}` : String(start + 1);
  // Строку вставили в текст или убрали из него: «пусто» читалось бы как пустая строка
  const from = !cut.length && a.length ? t("script.plan.none", { n }) : say(cut);
  const to = !put.length && b.length ? t("script.plan.cut", { n }) : say(put);
  return [{ label: t("script.plan.line", { n, at }), from, to }];
}
