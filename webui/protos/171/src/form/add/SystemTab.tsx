import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { kindIcon } from "../../ui/kindIcon";
import { matches } from "../../ui/pages";
import { useNames } from "../RefField";
import { editAdd, planSize, useAdd, useAddKept } from "./store";
import type { Facts } from "./useFacts";
import { useToastPlan } from "./usePush";
import { VirtualRows } from "./VirtualRows";

const NONE: ReadonlySet<string> = new Set();
const CHIPS = ["free", "other", "all"] as const;
type Chip = (typeof CHIPS)[number];
interface Row {
  unit: Unit;
  ip: string;
  model: string;
  /** По порядку папок, без папки — первыми */
  order: number;
  /** Где устройство сейчас */
  bind: "free" | "other";
  where: string;
}

/** Заведённое раньше, чего в папке ещё нет. */
function useRows(facts: Facts, folder: string) {
  const t = useT();
  const system = useSystem();
  const placeable = [...system.kinds.values()]
    .filter((k) => k.capabilities?.includes("folders") && !k["x-ui-category"]?.some((c) => c.view === "sys"))
    .map((k) => k.kind);
  const { data, isPending } = useQuery(
    unitsQuery({ domainId: facts.domainId, kind: placeable.join(","), fields: "ip,vendor,model" }),
  );
  const domain = useNames([facts.domainId]).get(facts.domainId) ?? "";
  const own = facts.folders.find((f) => f.value === folder)?.label ?? "";
  const inside = new Set(
    facts.folders.filter((f) => f.value === folder || f.label.startsWith(`${own} / `)).map((f) => f.value),
  );
  const prop = (u: Unit, name: string) => {
    const value = u.properties[name];
    return typeof value === "string" ? value : "";
  };
  const rows = (data ?? [])
    .filter((u) => u.parentId === null && !u.folders?.some((f) => inside.has(f)))
    .map((unit): Row => {
      const at = facts.folders.find((f) => unit.folders?.includes(f.value));
      const where = at ? `${domain} / ${at.label}` : t("add.system.free");
      const order = at ? facts.folders.indexOf(at) : -1;
      return {
        unit,
        order,
        ip: prop(unit, "ip"),
        model: [prop(unit, "vendor"), prop(unit, "model")].filter(Boolean).join(" "),
        bind: at ? "other" : "free",
        where,
      };
    })
    .sort((a, b) => a.order - b.order);
  return { rows, isPending, name: own.split(" / ").at(-1) ?? "" };
}

/** Вкладка «Уже в системе»: заведённое раньше кладут в папку. */
export function SystemTab({ facts, folder }: { facts: Facts; folder: string }) {
  const t = useT();
  const links = useAdd((s) => s.links);
  const total = useAdd(planSize);
  const tell = useToastPlan();
  const [typed, setTyped] = useAddKept("system.q", "");
  const [chip, setChip] = useAddKept<Chip>("system.chip", "free");
  const [marked, setMarked] = useAddKept<ReadonlySet<string>>("system.marked", NONE);
  const q = useDeferredValue(typed);
  const { rows, isPending, name } = useRows(facts, folder);
  const planned = new Set(links.filter((l) => l.folder === folder).map((l) => l.uid));
  const found = rows.filter((r) => matches(q, r.unit.name, r.ip, r.model, r.where));
  const of = (c: Chip) => (c === "all" ? found : found.filter((r) => r.bind === c));
  const shown = of(chip);
  const picked = rows.filter((r) => marked.has(r.unit.uid) && !planned.has(r.unit.uid));
  const mark = (ids: readonly string[], on: boolean) =>
    setMarked(new Set([...[...marked].filter((x) => !ids.includes(x)), ...(on ? ids : [])]));
  const put = () => {
    editAdd({
      links: [...links, ...picked.map(({ unit: u }) => ({ uid: u.uid, name: u.name, kind: u.kind, folder }))],
      added: [],
    });
    setMarked(new Set());
    tell(picked.length, 0, total + picked.length);
  };
  return (
    <div className="plan-left-body">
      <div className="dev-wrap">
        <div className="fa-wrap" style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
          <p className="sub fa-lead">{t("add.system.about", { name })}</p>
          <div className="lan-chips">
            {CHIPS.map((c) => (
              <button
                key={c}
                type="button"
                className={c === chip ? "stchip on" : "stchip"}
                aria-pressed={c === chip}
                onClick={() => setChip(c)}
              >
                <span className="stchip-lab">{t(`add.system.${c}`)}</span>
                <span className="stchip-cnt">{of(c).length}</span>
              </button>
            ))}
          </div>
          <div className="fl-tools">
            <div className="sq lan-sq">
              <span className="sq-lead" aria-hidden>
                <Icon name="funnel" />
              </span>
              <input
                value={typed}
                placeholder={t("add.system.find")}
                aria-label={t("add.system.find")}
                autoComplete="off"
                onChange={(e) => setTyped(e.target.value)}
              />
            </div>
            <Button primary small disabled={!picked.length} onClick={put}>
              {t("add.toPlanN", { n: picked.length })}
            </Button>
          </div>
          <Table rows={shown} wait={isPending} marked={marked} planned={planned} onMark={mark} />
        </div>
      </div>
    </div>
  );
}

interface TableProps {
  rows: readonly Row[];
  wait: boolean;
  marked: ReadonlySet<string>;
  planned: ReadonlySet<string>;
  onMark: (ids: readonly string[], on: boolean) => void;
}
function Table({ rows, wait, marked, planned, onMark }: TableProps) {
  const t = useT();
  const { kinds } = useSystem();
  const [scroll, setScroll] = useState<HTMLElement | null>(null);
  const free = rows.map((r) => r.unit.uid).filter((uid) => !planned.has(uid));
  const all = free.length > 0 && free.every((uid) => marked.has(uid));
  return (
    <div className="lan-wrap fa-tbl" ref={setScroll} style={{ overflow: "auto" }}>
      <table className="gtbl-cams lan-tbl">
        <thead>
          <tr className="gtbl-h">
            <th className="lan-chk">
              <input
                type="checkbox"
                className="ts-chk"
                aria-label={t("add.markAll")}
                checked={all}
                disabled={!free.length}
                onChange={() => onMark(free, !all)}
              />
            </th>
            <th>{t("add.system.name")}</th>
            <th>{t("add.f.ip")}</th>
            <th>{t("add.f.model")}</th>
            <th>{t("add.system.now")}</th>
          </tr>
        </thead>
        <tbody>
          <VirtualRows scroll={scroll} count={rows.length} columns={5}>
            {(index, at) => {
              const row = rows[index];
              if (!row) return null;
              const { uid, name, kind } = row.unit;
              const icon = kindIcon(kinds.get(kind)?.icon ?? kind);
              return (
                <tr key={uid} {...at} className={marked.has(uid) ? "gtbl-r ts-on" : "gtbl-r"}>
                  <td className="lan-chk">
                    <input
                      type="checkbox"
                      className="ts-chk"
                      aria-label={name}
                      checked={marked.has(uid) && !planned.has(uid)}
                      disabled={planned.has(uid)}
                      onChange={(e) => onMark([uid], e.target.checked)}
                    />
                  </td>
                  <td>
                    <span className="fl-nm">
                      <span className="fl-nm-ic">
                        {icon ? <Icon name={icon} /> : <span className="ici">{"•"}</span>}
                      </span>
                      <span className="lan-name">{name}</span>
                    </span>
                  </td>
                  <td>{row.ip || "—"}</td>
                  <td>{row.model || "—"}</td>
                  <td>
                    {planned.has(uid) ? (
                      <span className="tag plan-tag">{t("add.planned")}</span>
                    ) : (
                      <span className={`lan-bind lan-bind-${row.bind}`} title={row.where}>
                        {row.where}
                      </span>
                    )}
                  </td>
                </tr>
              );
            }}
          </VirtualRows>
          {!rows.length && (
            <tr>
              <td className="empty" colSpan={5}>
                {t(wait ? "common.loading" : "add.system.none")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
