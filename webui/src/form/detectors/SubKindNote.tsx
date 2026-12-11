import { useT } from "../../core/i18n/I18n";
import { stemHit } from "./subKinds";
import { useSubKinds } from "./useSubKinds";

// Другие слова, которыми ищут вид поддетектора
const WORDS = { a2a: "det.sub.word.a2a", multi: "det.sub.word.multi" } as const;
const wordOf = (code: string) => (code === "a2a" || code === "multi" ? WORDS[code] : null);

/**
 * Мастер «Добавить детекторы», поиск вида: запрос совпал с видом поддетектора — заметка, где его создают.
 * Вид, у которого в списке есть детектор с тем же именем, заметка не называет: его создают здесь же.
 */
export function SubKindNote({ query, shown }: { query: string; shown: readonly string[] }) {
  const t = useT();
  const { all, name } = useSubKinds();
  const q = query.trim();
  if (!q) return null;
  const hit = all
    .filter((code) => {
      const own = name(code);
      const word = wordOf(code);
      return !shown.some((s) => s.includes(own)) && stemHit(q, word ? `${own} ${t(word)}` : own);
    })
    .map((code) => t("det.sub.quoted", { name: name(code) }));
  if (!hit.length) return null;
  return (
    <div className="nt" role="status">
      {t("det.wz.subNote", { n: hit.length, names: hit.join(", ") })}
    </div>
  );
}
