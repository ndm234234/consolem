import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { asFields } from "../../form/schema";
import { isAllocated } from "../../tree/servers/useServerMove";
import { Icon } from "../../ui/Icon";
import { hasNetwork, overlaps, peersOf, rangeOf, sizeNow, type Peer, type Range } from "./ports";
import { textOf } from "./textOf";
import { Prop, useLocked } from "./Prop";

/** Вкладка «Сеть». */
export function NetworkTab({ unit }: { unit: Unit }) {
  const t = useT();
  const { kinds } = useSystem();
  return (
    <>
      <section className="card">
        <div className="ch">{t("server.tab.net")}</div>
        <div className="cb">
          <div className="g">
            {["ip", "netmask", "gateway", "dns"].map((name) => (
              <Prop
                key={name}
                unit={unit}
                name={name}
                label={name === "ip" ? "IP" : name === "netmask" ? t("server.net.mask") : undefined}
              />
            ))}
          </div>
        </div>
      </section>
      {hasNetwork(kinds.get(unit.kind)) && <Connection unit={unit} />}
    </>
  );
}

function Connection({ unit }: { unit: Unit }) {
  const t = useT();
  const { kinds } = useSystem();
  const fields = asFields(kinds.get(unit.kind)?.schema).properties ?? {};
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const now = (name: string) => shown(unit, draft, ["properties", name]) ?? fields[name]?.default;
  const { size, min, max, bad: outside } = sizeNow(unit, draft, fields["portRangeSize"]);
  const range = rangeOf(now("port"), size);
  const ip = now("publicIp");
  const peers = usePeers(unit, typeof ip === "string" ? ip.trim() : "", fields["portRangeSize"]?.default);
  const over = peers.filter((p) => overlaps(range, p.range));
  const first = over[0];
  const hint = () => {
    if (outside) return t("server.net.size", { min, max });
    if (!range) return "";
    if (first?.range && over.length === 1)
      return t("server.net.overOne", { ...range, name: first.unit.name, from2: first.range.from, to2: first.range.to });
    if (first) return t("server.net.overMany", { ...range, n: over.length, ip: String(ip) });
    return t("server.net.takes", { ...range });
  };
  return (
    <section className="card">
      <div className="ch">{t("server.net.title")}</div>
      <div className="cb">
        <div className="g g-form">
          {fields["networkInterface"] && <InterfaceField unit={unit} />}
          <Prop unit={unit} name="portRangeSize">
            <div className={outside || first ? "bk-hint bk-bad" : "bk-hint"}>{hint()}</div>
          </Prop>
          <Prop unit={unit} name="publicIp">
            <div className="bk-hint">{t("server.net.publicHint")}</div>
          </Prop>
        </div>
        {typeof ip === "string" && ip.trim() && (
          <Peers unit={unit} ip={ip.trim()} range={outside ? null : range} peers={peers} />
        )}
        <div className="nt bk-warn">
          <Icon name="triangle-alert" /> {t("server.net.restart")}
        </div>
      </div>
    </section>
  );
}

const INTERFACE = ["properties", "networkInterface"];
function InterfaceField({ unit }: { unit: Unit }) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const id = useId();
  const locked = useLocked();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const list = (unit.properties["networkInterfaces"] ?? []) as { name: string; ip?: string }[];
  const now = shown(unit, draft, INTERFACE);
  const value = typeof now === "string" ? now : "";
  return (
    <div>
      <label htmlFor={id}>
        {text(asFields(kinds.get(unit.kind)?.schema).properties?.["networkInterface"]?.["x-label"])}
      </label>
      <select
        id={id}
        value={value}
        disabled={locked}
        onChange={(e) => editUnit(unit, INTERFACE, e.target.value || null)}
      >
        <option value="">{t("server.net.all")}</option>
        {list.map(({ name, ip }) => (
          <option key={name} value={name}>
            {ip ? `${name} · ${ip}` : name}
          </option>
        ))}
        {value !== "" && !list.some((i) => i.name === value) && (
          <option value={value}>{t("server.net.gone", { name: value })}</option>
        )}
      </select>
      <div className="bk-hint">{t("server.net.interfaceHint")}</div>
    </div>
  );
}

/** Другие серверы домена за тем же внешним адресом. */
function usePeers(unit: Unit, ip: string, size: unknown): Peer[] {
  const domainId = unit.domainId ?? "";
  const { data } = useQuery({
    ...unitsQuery({ implements: "vms.server/1", domainId }),
    enabled: ip !== "" && domainId !== "",
  });
  if (!ip || !data) return [];
  return peersOf(data.filter(isAllocated), unit.uid, ip, size);
}

function Peers({ unit, ip, range, peers }: { unit: Unit; ip: string; range: Range | null; peers: readonly Peer[] }) {
  const t = useT();
  const own: Peer = { unit, range };
  const inner = (u: Unit) => textOf(u.properties["ip"]);
  return (
    <div className="net-peers">
      <div className="sub net-peers-h">{t("server.net.peers", { ip })}</div>
      {peers.length > 0 && (
        <div className="lan-wrap">
          <table className="lan-tbl net-peers-tbl">
            <colgroup>
              <col />
              <col style={{ width: 200 }} />
              <col style={{ width: 240 }} />
            </colgroup>
            <thead>
              <tr>
                <th>{t("server.net.server")}</th>
                <th>{t("server.net.inner")}</th>
                <th>{t("server.net.ports")}</th>
              </tr>
            </thead>
            <tbody>
              {[own, ...peers].map((p) => {
                const over = p === own ? peers.some((x) => overlaps(x.range, range)) : overlaps(p.range, range);
                return (
                  <tr key={p.unit.uid} className={over ? "net-over" : undefined}>
                    <td>{p === own ? t("server.net.this", { name: unit.name }) : p.unit.name}</td>
                    <td className="mono">{inner(p.unit)}</td>
                    <td>
                      {p.range ? `${p.range.from}–${p.range.to}` : "—"}
                      {over && (
                        <span className="net-over-tag">
                          {" "}
                          <Icon name="triangle-alert" /> {t("server.net.over")}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {range && <div className="bk-hint">{t("server.net.forward", { ip, ...range, inner: inner(unit) })}</div>}
    </div>
  );
}
