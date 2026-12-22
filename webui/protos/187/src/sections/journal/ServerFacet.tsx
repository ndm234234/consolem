import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Marked } from "../../ui/Marked";
import type { Place } from "./conditions";
import { refine, useJournal } from "./state";
import { useServers } from "./useServers";

const MANY = 8;

/** Один домен или один сервер. */
export function ServerFacet() {
  const t = useT();
  const picked = useJournal((s) => s.conditions.place)?.id ?? null;
  const places = useServers();
  const [q, setQ] = useState("");
  const shown = places.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (place: Place | null) => {
    refine((c) => ({ ...c, place }));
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
      <Row name={t("log.f.serverAll")} on={!picked} onPick={() => pick(null)} />
      {shown.map(({ by, id, name }) => (
        <Row key={id} name={name} q={q} inside={by === "serverId"} on={id === picked} onPick={() => pick({ by, id })} />
      ))}
    </div>
  );
}

interface RowProps {
  name: string;
  q?: string;
  /** Сервер: стоит под своим доменом */
  inside?: boolean;
  on: boolean;
  onPick: () => void;
}
function Row({ name, q = "", inside = false, on, onPick }: RowProps) {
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
