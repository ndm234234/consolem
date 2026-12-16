import type { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { nameProblem } from "./checks";
import { roleOf, type AccessState } from "./model";

type Named = readonly { name: string }[];
/** Первое свободное имя: make(1), make(2)… Регистр и пробелы по краям не различают имена. */
export function freeName(list: Named, make: (n: number) => string): string {
  for (let n = 1; ; n++) {
    const name = make(n);
    if (!nameProblem(list, name)) return name;
  }
}
/** Имя, которое предлагает мастер: «Оператор (копия)» у копии роли, «Роль 1» — иначе. */
export function offeredName(state: AccessState, base: string, t: ReturnType<typeof useT>): string {
  const from = base.startsWith("role:") ? roleOf(state, base.slice(5)) : undefined;
  return freeName(state.roles, (n) => {
    if (!from) return t("access.role.name.new", { n });
    const name = from.name.trim();
    return n === 1 ? t("access.role.name.copy", { name }) : t("access.role.name.copyN", { name, n });
  });
}
/** Чем плохо новое имя роли. null — годится. */
export function renameProblem(state: AccessState, id: string, name: string): MessageKey | null {
  if (!name.trim()) return "access.role.name.empty";
  const others = state.roles.filter((r) => r.id !== id);
  return nameProblem(others, name) ? "access.roleTaken" : null;
}
