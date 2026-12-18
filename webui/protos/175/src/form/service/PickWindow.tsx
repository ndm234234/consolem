import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { SearchBox } from "../../ui/SearchBox";
import "../acs/acs.css";

export interface Choice {
  uid: string;
  name: string;
  /** Вторая строка: чем отличить объекты с одним именем */
  hint?: string;
}
interface Props {
  title: string;
  /** Что видно сейчас; нет — ещё читается */
  items: readonly Choice[] | undefined;
  /** Все, кто был выбран: порядок сохраняется */
  initial: readonly string[];
  /** Имена выбранных, которых нет среди items */
  names: ReadonlyMap<string, string>;
  max: number;
  q: string;
  onQ: (q: string) => void;
  /** Что показано сверху: режим выбора */
  lead?: ReactNode;
  /** Название кнопки результата по числу выбранных */
  action: (n: number) => string;
  onClose: () => void;
  onPick: (chosen: string[]) => void;
}
/** Окно выбора из списка: поиск, галочки, не больше max. Результат — кнопка в подвале. */
export function PickWindow({ title, items, initial, names, max, q, onQ, lead, action, onClose, onPick }: Props) {
  const t = useT();
  const [chosen, setChosen] = useState<readonly string[]>(initial);
  const flip = (uid: string) => setChosen(chosen.includes(uid) ? chosen.filter((x) => x !== uid) : [...chosen, uid]);
  const full = chosen.length >= max;
  return (
    <Dialog
      title={title}
      wide
      className="acs-pick"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <span className="tfoot-gap" />
          <Button primary onClick={() => onPick([...chosen])}>
            {action(chosen.length)}
          </Button>
        </>
      }
    >
      {lead}
      <SearchBox value={q} placeholder={t("acs.pick.find")} onChange={onQ} />
      <ul className="acs-pick-list" aria-label={title}>
        {items === undefined && <li className="sub">{t("common.loading")}</li>}
        {items?.length === 0 && <li className="sub">{t("common.nothing")}</li>}
        {items?.map(({ uid, name, hint }) => {
          const on = chosen.includes(uid);
          return (
            <li key={uid}>
              <label>
                <input type="checkbox" checked={on} disabled={!on && full} onChange={() => flip(uid)} />
                <span>
                  {name}
                  {hint && <small className="sub acs-pick-hint">{hint}</small>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="sub acs-pick-sum">
        {chosen.length > 0
          ? t("acs.pick.sumNames", {
              n: chosen.length,
              max,
              names:
                chosen
                  .map((uid) => names.get(uid) ?? items?.find((x) => x.uid === uid)?.name ?? "")
                  .filter(Boolean)
                  .slice(0, 3)
                  .join(", ") + (chosen.length > 3 ? "…" : ""),
            })
          : t("acs.pick.sum", { n: chosen.length, max })}
      </p>
    </Dialog>
  );
}
