import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { uuid } from "../../core/uuid";
import { Icon } from "../../ui/Icon";
import { Connecting, Field } from "./fields";
import type { Domain } from "./stub";

interface Props {
  domains: Domain[];
  picked: Set<string>;
  busy: boolean;
  onPick: (picked: Set<string>) => void;
  onAdd: (d: Domain) => void;
}
/** Домены, в которые консоль войдёт с этим логином и паролем. Главный — всегда: вход идёт через его сервер. */
export function Domains({ domains, picked, busy, onPick, onAdd }: Props) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState("");
  const shown = domains.filter((d) => picked.has(d.id));
  const add = () => {
    const a = address.trim();
    if (!a) return;
    onAdd({ id: uuid(), name: a, address: a });
    setAddress("");
    setAdding(false);
  };
  return (
    <fieldset className="lg-doms" disabled={busy}>
      <legend>
        <span>{t("login.domains")}</span>
        <span className="lg-count">{t("login.picked", { n: shown.length, m: domains.length })}</span>
      </legend>
      <ul className="lg-dlist">
        {domains.map((d) => (
          <li key={d.id}>
            <label title={d.main ? t("login.mainTip") : undefined}>
              <input
                type="checkbox"
                checked={picked.has(d.id)}
                disabled={d.main}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(d.id);
                  else next.delete(d.id);
                  onPick(next);
                }}
              />
              <span className="lg-dn">
                <span className="lg-dname" title={d.name}>
                  {d.name}
                </span>
                {d.main && <span className="tag">{t("login.main")}</span>}
              </span>
              <span className="lg-da">{d.address}</span>
            </label>
            {busy && picked.has(d.id) && <Connecting />}
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="lg-add">
          <Field label={t("login.address")} hint={t("login.addressHint")}>
            {(id) => (
              <input
                id={id}
                type="text"
                autoFocus
                spellCheck={false}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                  if (e.key === "Escape") setAdding(false);
                }}
              />
            )}
          </Field>
          <button type="button" className="btn s" disabled={!address.trim()} onClick={add}>
            {t("login.addDo")}
          </button>
        </div>
      ) : (
        <button type="button" className="lk lg-addlk" onClick={() => setAdding(true)}>
          <Icon name="plus" size={14} />
          {t("login.add")}
        </button>
      )}
      <p className="lg-note">{t("login.domainsNote")}</p>
    </fieldset>
  );
}
