import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Marked } from "../../ui/Marked";
import { refine, useJournal } from "./state";
import { useServers } from "./useServers";

const MANY = 8;

/** ЗАГЛУШКА: один домен или сервер. Отбор — deviceMatch=related, пока у GET /journal нет своего параметра. */
export function ServerFacet() {
  const t = useT();
  const server = useJournal((s) => s.conditions.server) ?? null;
  const places = useServers();
  const [q, setQ] = useState("");
  const shown = places.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (uid: string | null) => {
    refine((c) => ({ ...c, server: uid, only: uid ? { ...c.only, deviceId: [] } : c.only }));
  };
  return (
    <div className="pjb-sec" role="radiogroup" aria-label={t("log.f.server")}>
      {places.length > MANY && (
        <input
          className="pjb-find"
          type="text"
          placeholder={t("log.find")}
          aria-label={t("log.findIn", { x: t("log.f.server") })}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      <p className="jr-stub">{t("log.f.serverStub")}</p>
      <Place name={t("log.f.serverAll")} on={!server} onPick={() => pick(null)} />
      {shown.map((p) => (
        <Place key={p.uid} name={p.name} q={q} inside={!p.domain} on={p.uid === server} onPick={() => pick(p.uid)} />
      ))}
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
