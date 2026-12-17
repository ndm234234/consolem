import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { kindIcon } from "../../ui/kindIcon";
import { toast } from "../../ui/toasts";
import { useNames } from "../RefField";
import { channelsOf, isCamera, lacksLogin } from "./device";
import type { Issue } from "./issues";
import { AddedList } from "./PlanAdded";
import { PlanBulk, type BulkStart } from "./PlanBulk";
import { PlanRowView } from "./PlanRowView";
import { clearPlan, editAdd, useAdd, useAddKept, type PlanRow } from "./store";
import type { Facts } from "./useFacts";
import { canMotionRule } from "../storage/motionRule";

interface Props {
  facts: Facts;
  issues: ReadonlyMap<string, readonly Issue[]>;
  busy: boolean;
}
type Line = { type: "group"; key: string; n: number } | { type: "row"; key: string; row: PlanRow };

const NONE: ReadonlySet<string> = new Set();

/** Шаг «План»: что и на какой сервер добавить. */
export function PlanStep({ facts, issues, busy }: Props) {
  const t = useT();
  const system = useSystem();
  const { rows, links, added, lastDone } = useAdd((s) => s);
  const [marked, setMarked] = useAddKept<ReadonlySet<string>>("plan.marked", NONE);
  const [open, setOpen] = useState<readonly string[]>([]);
  const [bulk, setBulk] = useState<{ start: BulkStart | null } | null>(null);
  const [hit, setHit] = useState<ReadonlySet<string>>(new Set());
  const servers = [...new Set(rows.map((r) => r.serverId))];
  const names = useNames(servers.filter(Boolean));
  const ordered = servers.flatMap((key) => rows.filter((r) => r.serverId === key));
  const lines = servers.flatMap((key): Line[] => {
    const own = rows.filter((r) => r.serverId === key);
    return [{ type: "group", key, n: own.length }, ...own.map((row): Line => ({ type: "row", key: row.id, row }))];
  });
  const scroll = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: lines.length,
    getScrollElement: () => scroll.current,
    estimateSize: (i) => (lines[i]?.type === "group" ? 28 : 66),
    getItemKey: (i) => lines[i]?.key ?? i,
    overscan: 6,
  });
  const items = list.getVirtualItems();
  const picked = ordered.filter((r) => marked.has(r.id));
  const failed = rows.filter((r) => r.failed).length;
  const motion = rows
    .filter((r) => isCamera(system, r.device.kind) && r.device.archive && r.device.record === "motion")
    .reduce((n, r) => n + channelsOf(system, r.device), 0);
  const total = rows.length + links.length;
  const clear = () => {
    const restore = clearPlan();
    setMarked(new Set());
    toast(t("add.cleared", { n: total }), { label: t("add.restore"), run: restore });
  };
  const flip = (from: readonly string[], id: string, on: boolean) => [
    ...from.filter((x) => x !== id),
    ...(on ? [id] : []),
  ];
  return (
    <aside className="plan-right wz-plan" aria-label={t("add.step.plan")} style={{ minHeight: 0 }}>
      <div className="plan-hd">
        <b>{t("add.planHead", { n: total })}</b>
        {total > 0 && (
          <button
            type="button"
            className="lk"
            aria-disabled={busy || undefined}
            title={busy ? t("add.busyPlan") : undefined}
            onClick={busy ? undefined : clear}
          >
            {t("add.clear")}
          </button>
        )}
      </div>
      {motion > 0 && (
        <div className="plan-rec-sum">
          <div>
            {t(
              !canMotionRule(system)
                ? "add.motionSumNoRule"
                : system.feature("autoRules")
                  ? "add.motionSum"
                  : "add.motionSumConsole",
              { n: motion },
            )}
          </div>
        </div>
      )}
      {rows.length > 1 && (
        <Bar
          rows={rows}
          picked={picked.length}
          busy={busy}
          open={bulk !== null}
          onMark={(list, start) => {
            setMarked(new Set(list.map((r) => r.id)));
            if (start || !list.length) setBulk(start && { start });
          }}
          onBulk={() => setBulk(bulk ? null : { start: null })}
        />
      )}
      {bulk && !busy && picked.length > 0 && rows.length > 1 && (
        <PlanBulk
          key={bulk.start}
          rows={picked}
          facts={facts}
          start={bulk.start}
          onClose={() => setBulk(null)}
          onDone={() => {
            setBulk(null);
            setHit(new Set(picked.map((r) => r.id)));
          }}
        />
      )}
      <div className="plan-rows" ref={scroll} style={{ display: "block" }} onAnimationEnd={() => setHit(new Set())}>
        <AddedList />
        {failed > 0 && lastDone !== null && (
          <div className="plan-sum" style={{ marginBlockEnd: 4 }}>
            {t("add.sum", { ok: lastDone, no: failed })}
          </div>
        )}
        <Links busy={busy} />
        {!total && (
          <div className="plan-empty" style={{ marginBlockStart: added.length ? 4 : 0 }}>
            {t("add.planEmpty")}
          </div>
        )}
        <div style={{ height: list.getTotalSize() }}>
          <div style={{ transform: `translateY(${items[0]?.start ?? 0}px)` }}>
            {items.map(({ index, key }) => {
              const line = lines[index];
              if (!line) return null;
              return (
                <div
                  key={key}
                  data-index={index}
                  ref={list.measureElement}
                  style={{ paddingBlockEnd: index < lines.length - 1 ? 4 : 0 }}
                >
                  {line.type === "group" ? (
                    <div className="plan-grp">
                      {line.key
                        ? t("add.planServer", { name: names.get(line.key) ?? "—", n: line.n })
                        : t("add.anyServerRows", { n: line.n })}
                    </div>
                  ) : (
                    <PlanRowView
                      row={line.row}
                      issues={issues.get(line.row.id) ?? []}
                      marked={rows.length > 1 ? marked.has(line.row.id) : null}
                      open={open.includes(line.row.id)}
                      hit={hit.has(line.row.id)}
                      busy={busy}
                      onOpen={() => setOpen(flip(open, line.row.id, !open.includes(line.row.id)))}
                      onMark={(on) => setMarked(new Set(flip([...marked], line.row.id, on)))}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}

interface BarProps {
  rows: readonly PlanRow[];
  picked: number;
  busy: boolean;
  open: boolean;
  onMark: (rows: readonly PlanRow[], start: BulkStart | null) => void;
  onBulk: () => void;
}
/** Отметить все, отметить по нехватке, «Задать для отмеченных». */
function Bar({ rows, picked, busy, open, onMark, onBulk }: BarProps) {
  const t = useT();
  const system = useSystem();
  const all = picked === rows.length;
  const quick = (
    [
      ["login", "add.pick.noLogin", rows.filter((r) => lacksLogin(system, r.device))],
      [
        "archive",
        "add.pick.noArchive",
        rows.filter((r) => system.allows("ARCHIVES_SETUP") && isCamera(system, r.device.kind) && !r.device.archive),
      ],
    ] as const
  ).filter(([, , own]) => own.length);
  return (
    <div className="plan-bulk-bar">
      <label className="plan-bulk-all">
        <input
          type="checkbox"
          className="plan-chk"
          checked={all}
          disabled={busy}
          onChange={() => onMark(all ? [] : rows, null)}
        />
        {t("add.markAll")}
      </label>
      {quick.length > 0 && (
        <span className="plan-picks">
          <span className="sub">{t("add.pick")}</span>
          {quick.map(([start, key, own]) => (
            <button key={key} type="button" className="stchip" disabled={busy} onClick={() => onMark(own, start)}>
              <span className="stchip-lab">{t(key)}</span>
              <span className="stchip-cnt">{own.length}</span>
            </button>
          ))}
        </span>
      )}
      <span className="plan-bulk-go">
        {picked > 0 && <span className="sub">{t("add.marked", { n: picked })}</span>}
        <Button
          small
          primary={picked > 0 && !open}
          disabled={!picked || busy}
          title={picked ? undefined : t("add.bulkFirst")}
          aria-expanded={open && picked > 0}
          onClick={onBulk}
        >
          <Icon name="square-check" size={14} />
          {t("add.bulk")}
        </Button>
      </span>
    </div>
  );
}

/** Заведённое раньше, по папкам, куда его кладут. */
function Links({ busy }: { busy: boolean }) {
  const t = useT();
  const { kinds } = useSystem();
  const links = useAdd((s) => s.links);
  const folders = [...new Set(links.map((l) => l.folder))];
  const names = useNames(folders);
  return folders.map((folder) => {
    const own = links.filter((l) => l.folder === folder);
    return (
      <div key={folder}>
        <div className="plan-grp">{t("add.linkGroup", { name: names.get(folder) ?? "—", n: own.length })}</div>
        {own.map((l) => {
          const icon = kindIcon(kinds.get(l.kind)?.icon ?? l.kind);
          return (
            <div key={l.uid} className="plan-row" style={{ marginBlockStart: 4 }}>
              <div className="plan-row-hd plan-link">
                <span>
                  {icon && (
                    <span className={`ici ici-${l.kind}`}>
                      <Icon name={icon} />
                    </span>
                  )}
                </span>
                <span className="lan-name">{l.name}</span>
                <button
                  type="button"
                  className="plan-x lk"
                  aria-label={t("add.remove")}
                  title={t("add.remove")}
                  disabled={busy}
                  onClick={() => editAdd({ links: links.filter((x) => x !== l) })}
                >
                  <Icon name="x" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  });
}
