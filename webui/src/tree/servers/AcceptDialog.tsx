import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { namesOf, namesQuery } from "../../form/RefField";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { fingerprintOf, useServerMove } from "./useServerMove";

interface Options {
  /** Серверы без связи ждут её */
  waitLink?: boolean;
  /** Итог: кого принимали и отказы по uid */
  onDone?: (servers: readonly Unit[], failed: ReadonlyMap<string, string>) => void;
}
/** Куда принимают; имени нет — консоль прочитает его сама */
interface Target {
  uid: string;
  name?: string;
}
/** Принять серверы в домен. У коробок с отпечатком сначала спрашивает о нём: иначе примут чужую. */
export function useAccept(domainId: string, { waitLink = false, onDone }: Options = {}) {
  const t = useT();
  const move = useServerMove();
  const client = useQueryClient();
  const system = useSystem();
  const [asked, setAsked] = useState<{ servers: readonly Unit[]; to: Target } | null>(null);
  // Имя — к уведомлению, а не к щелчку: щёлкнуть успевают раньше, чем оно придёт. Карточка к этому времени уже другая,
  // поэтому из запроса, а не из её состояния
  const nameOf = async ({ uid, name }: Target) =>
    name ?? namesOf(await client.query({ ...namesQuery(system, [uid]), staleTime: "static" }).catch(() => [])).get(uid);
  const run = async (servers: readonly Unit[], to: Target) => {
    const { ok, reason, failed, waiting } = await move(servers, to.uid, waitLink);
    onDone?.(servers, failed);
    if (servers.length === 1 && reason) toast(reason);
    else if (reason) toast(t("server.accept.partly", { n: ok, failed: failed.size, reason }));
    else if (waiting) toast(t("server.accept.wait", { n: ok, m: waiting }));
    else {
      const domain = ok === 1 ? await nameOf(to) : undefined;
      toast(domain ? t("server.accept.one", { domain }) : t("server.accept.many", { n: ok }));
    }
  };
  return {
    accept: (servers: readonly Unit[], to: Target = { uid: domainId }) => {
      if (servers.some(fingerprintOf)) setAsked({ servers, to });
      else void run(servers, to);
    },
    dialog: asked && (
      <Fingerprints
        servers={asked.servers}
        onConfirm={() => void run(asked.servers, asked.to)}
        onClose={() => setAsked(null)}
      />
    ),
  };
}

function Fingerprints({
  servers,
  onConfirm,
  onClose,
}: {
  servers: readonly Unit[];
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const known = servers.filter(fingerprintOf);
  const n = known.length;
  return (
    <Confirm
      title={t("server.print.title", { n })}
      action={t("server.print.ok", { n })}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <ul className="fp-list">
        {known.map((s) => (
          <li key={s.uid}>
            {[s.name, s.properties["ip"]].filter(Boolean).join(" · ")}
            <code>{fingerprintOf(s)}</code>
          </li>
        ))}
      </ul>
      <p className="sub">{t("server.print.hint")}</p>
    </Confirm>
  );
}
