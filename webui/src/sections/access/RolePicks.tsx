import "./user.css";
import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useAccess } from "./AccessProvider";
import { Filters } from "./Controls";
import type { AccessRole } from "./model";
import { PickSearch } from "./RoleWizardPick";
import { useWords } from "./useWords";

/** До стольких ролей список виден целиком, больше — с поиском. */
const FEW = 7;
type Shown = "all" | "given" | "free";
interface Props {
  value: readonly string[];
  onToggle: (id: string, on: boolean) => void;
  /** Какие роли предложить; нет — все, что можно назначить: встроенную даёт только администратор */
  roles?: readonly AccessRole[];
  /** Назначенные до окна: по ним отбирают */
  given?: readonly string[];
  /** Что сказать о роли, кроме её прав */
  note?: (role: AccessRole) => string | undefined;
  /** Почему роль не отметить */
  off?: (role: AccessRole) => string | undefined;
}
/** Роли с флажками: поиск и отбор «Назначенные» и «Не назначенные». */
export function RolePicks({ value, onToggle, roles, given, note, off }: Props) {
  const t = useT();
  const words = useWords();
  const { state, admin } = useAccess();
  const [q, setQ] = useState("");
  const [shown, setShown] = useState<Shown>("all");
  const list = roles ?? state.roles.filter((r) => admin || !r.global.unr);
  const long = list.length > FEW;
  const tests: Record<Shown, (r: AccessRole) => boolean> = {
    all: () => true,
    given: (r) => !!given?.includes(r.id),
    free: (r) => !given?.includes(r.id),
  };
  const word = long ? q.trim().toLowerCase() : "";
  const found = list.filter((r) => tests[shown](r) && r.name.toLowerCase().includes(word));
  const count = (id: Shown) => list.filter(tests[id]).length;
  return (
    <div className={long || given ? "acc-role-list fixed" : "acc-role-list"}>
      {long && <PickSearch value={q} placeholder={t("access.roles.find")} onChange={setQ} />}
      {given && (
        <Filters
          value={shown}
          onChange={setShown}
          items={[
            ["all", t("access.all"), count("all")],
            ["given", t("access.roles.given"), count("given")],
            ["free", t("access.roles.free"), count("free")],
          ]}
        />
      )}
      <div className="acc-ulist">
        {!found.length && <p className="sub">{t("common.nothing")}</p>}
        {found.map((r) => {
          const why = off?.(r);
          const more = note?.(r);
          return (
            <label key={r.id} className={why === undefined ? "acc-chk" : "acc-chk dim"} title={why}>
              <input
                type="checkbox"
                checked={value.includes(r.id)}
                disabled={why !== undefined}
                onChange={(e) => onToggle(r.id, e.target.checked)}
              />{" "}
              <span>
                {r.name} <span className="sub">{`— ${words.rights(r)}${more ? ` · ${more}` : ""}`}</span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
