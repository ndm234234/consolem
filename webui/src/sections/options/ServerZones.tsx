import { useQuery } from "@tanstack/react-query";
import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { unitsQuery } from "../../core/units/lists";
import { useZoneName } from "../../core/units/timezones";
import { isAllocated } from "../../tree/servers/useServerMove";
import type { Unit } from "../../core/api/gen/contract.schemas";

/** Столько серверов пояса — ссылками, остальные — числом */
const SHOWN = 3;

/** Название пояса знает сам сервер: у Windows и Linux списки поясов разные. */
function ZoneName({ id, server }: { id: string; server: Unit }) {
  const { name, isLoading } = useZoneName(server);
  // До ответа сервера строка пустая: код пояса мигнул бы
  return isLoading ? "\u00a0" : name(id);
}

/** Часовые пояса операционных систем: меняют их в карточках серверов, отсюда — ссылки. Редкий пояс — первым: его и ищут. */
export function ServerZones() {
  const t = useT();
  const go = useNav((s) => s.go);
  const domainId = useDomainChoice();
  const { data = [] } = useQuery(unitsQuery({ implements: "vms.server/1", ...(domainId && { domainId }) }));
  const zones = new Map<string, [Unit, ...Unit[]]>();
  // Сервер, который ещё не добавили в домен, настроек в карточке не показывает: пояс меняют после добавления
  for (const server of data.filter(isAllocated)) {
    const id = server.properties["timezoneId"];
    if (typeof id !== "string") continue;
    const same = zones.get(id);
    if (same) same.push(server);
    else zones.set(id, [server]);
  }
  if (!zones.size) return null;
  return (
    <div className="card">
      <div className="ch">{t("opt.time.servers")}</div>
      <div className="cb">
        <p className="sub">{t("opt.time.serversHow")}</p>
        <dl className="op-zones">
          {[...zones]
            .toSorted(([a, x], [b, y]) => x.length - y.length || a.localeCompare(b))
            .map(([id, servers]) => (
              <div key={id}>
                <dt>
                  <ZoneName id={id} server={servers.find((s) => s.status?.link !== "offline") ?? servers[0]} />
                </dt>
                <dd>
                  {servers.slice(0, SHOWN).map((s) => (
                    <button
                      key={s.uid}
                      type="button"
                      className="lk"
                      onClick={() => go({ app: "hw", node: s.uid, tab: "gen" }, { link: true })}
                    >
                      {s.name}
                    </button>
                  ))}
                  {servers.length > SHOWN && (
                    <span className="sub">{t("opt.time.more", { n: servers.length - SHOWN })}</span>
                  )}
                </dd>
              </div>
            ))}
        </dl>
      </div>
    </div>
  );
}
