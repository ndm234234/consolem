import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { refine, useJournal } from "./state";
import { useServers } from "./useServers";

const MANY = 8;

/** ЗАГЛУШКА: один домен или сервер. Отбор — deviceMatch=related, пока у GET /journal нет своего параметра. */
export function ServerFacet({ bare = false }: { bare?: boolean }) {
  const t = useT();
  const server = useJournal((s) => s.conditions.server) ?? null;
  const places = useServers();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(true);
  const shown = places.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (uid: string | null) => {
    refine((c) => ({ ...c, server: uid, only: uid ? { ...c.only, deviceId: [] } : c.only }));
  };
  const visible = open || bare;
  return (
    <div className={visible ? "pjb-sec" : "pjb-sec shut"} role="radiogroup" aria-label={t("log.f.server")}>
      {!bare && (
        <div className="pjb-h">
          <button type="button" className="pjb-tg" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="chevron-right" />
            {t("log.f.server")}
            {!open && server && <span className="pjb-cnt">1</span>}
          </button>
        </div>
      )}
      {visible && places.length > MANY && (
        <input
          className="pjb-find"
          type="text"
          placeholder={t("log.find")}
          aria-label={t("log.findIn", { x: t("log.f.server") })}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      {visible && (
        <>
          <p className="jr-stub">{t("log.f.serverStub")}</p>
          <Place name={t("log.f.serverAll")} on={!server} onPick={() => pick(null)} />
          {shown.map((p) => (
            <Place
              key={p.uid}
              name={p.name}
              q={q}
              inside={!p.domain}
              on={p.uid === server}
              onPick={() => pick(p.uid)}
            />
          ))}
        </>
      )}
    </div>
  );
}

interface PlaceProps {
  name: string;
  q?: string;
  /** Сервер: стоит под своим доменом */
  inside?: boolean;
  on: boolean;
  onPick: () => void;
}
function Place({ name, q = "", inside = false, on, onPick }: PlaceProps) {
  return (
    <div className={["pjb-r", on && "on", inside && "jr-in"].filter(Boolean).join(" ")}>
      <label className="pjb-lab">
        <input type="radio" checked={on} onChange={onPick} />
        <span className="pjb-l" title={name}>
          <Marked text={name} q={q} />
        </span>
      </label>
    </div>
  );
}
