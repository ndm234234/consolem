import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listJournal } from "../../core/api/gen/contract";
import type { JournalEvent, Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNow } from "../../core/now";
import { useStreamMessages } from "../../core/units/Live";
import { useTime } from "../../form/frame/time";
import { Button } from "../../ui/Button";

// Сработки детектора с сервера (правки Максима 2026-12-14, прототип 157: C22): записи журнала det.triggered этого
// детектора (deviceMatch=exact), новые — из потока journal.event. Консоль сработки не считает: счёт и прогноз — по
// записям сервера. Картинки архива нет: кадр сработки — заглушка консоли
const HOUR = 3_600_000;
/** Страниц по 200 записей на одно чтение: за час хватает с запасом */
const PAGES = 8;
/** Сколько сработок показывает лента */
const FEED = 14;
const PERIODS = [5, 10, 15, 30, 60] as const;

const msOf = (e: JournalEvent) => Date.parse(e.occurredAt ?? e.at);
const newest = (a: JournalEvent, b: JournalEvent) => msOf(b) - msOf(a) || (a.id < b.id ? -1 : 1);

interface Read {
  items: JournalEvent[];
  more: boolean;
  hidden: number;
}
/** Журнал сработок детектора с from; записи потока — сверху, без повторов. */
function useFireLog(uid: string, from: number) {
  const { can } = useSystem();
  const allowed = can("listJournal");
  const read = useQuery({
    queryKey: ["detFires", uid, from],
    enabled: allowed,
    gcTime: 0,
    queryFn: async (): Promise<Read> => {
      const items: JournalEvent[] = [];
      let cursor: string | undefined;
      let hidden = 0;
      let more = false;
      for (let i = 0; i < PAGES; i++) {
        const page = await listJournal({
          deviceId: uid,
          deviceMatch: "exact",
          kind: "det.triggered",
          from: new Date(from).toISOString(),
          limit: 200,
          ...(cursor && { cursor }),
        });
        items.push(...page.items);
        hidden += page.withheldCount ?? 0;
        cursor = page.nextCursor ?? undefined;
        more = cursor !== undefined && i === PAGES - 1;
        if (!cursor) break;
      }
      return { items, more, hidden };
    },
  });
  const [fresh, setFresh] = useState<JournalEvent[]>([]);
  useStreamMessages((m) => {
    if (m.type === "stream.reset") setFresh([]);
    if (m.type !== "journal.event") return;
    const e = m.payload as unknown as JournalEvent;
    if (e.kind === "det.triggered" && e.deviceId === uid) setFresh((was) => [e, ...was]);
  });
  const byId = new Map([...(read.data?.items ?? []), ...fresh].map((e) => [e.id, e]));
  return {
    state: !allowed ? "deny" : read.isError ? "err" : read.data ? "ok" : "load",
    items: [...byId.values()].sort(newest),
    more: read.data?.more ?? false,
    hidden: read.data?.hidden ?? 0,
    retry: () => void read.refetch(),
  } as const;
}

/** Когда окно применило настройки детектора: версия объекта сменилась, пока окно открыто. Начало секунды: записи
 * журнала точны до секунды, и сработка той же секунды — уже с новыми настройками. Часы — сервера, по событию потока
 * этой версии; события не было — часы окна (now). */
function useApplied(unit: Unit, now: number): number | null {
  const [seen, setSeen] = useState({ version: unit.version, at: null as number | null });
  const [change, setChange] = useState<{ version: string; at: number } | null>(null);
  useStreamMessages((m) => {
    const at = Date.parse(m.at);
    if (m.type === "entity.changed" && m.entityId === unit.uid && m.version && Number.isFinite(at))
      setChange({ version: m.version, at });
  });
  if (unit.version !== seen.version) setSeen({ version: unit.version, at: now });
  const at = seen.at !== null && change?.version === seen.version ? change.at : seen.at;
  return at === null ? null : Math.floor(at / 1000) * 1000;
}

interface Props {
  unit: Unit;
  /** Вид без кадра: превью нет */
  plain: boolean;
  /** В черновике есть правки детектора */
  changed: boolean;
}
/** Под кадром окна детектора: «Сработки до и после новых настроек» и «Лента сработок». */
export function Fires({ unit, plain, changed }: Props) {
  const t = useT();
  const [tab, setTab] = useState<"cmp" | "live">("cmp");
  const [per, setPer] = useState<number>(15);
  const now = useNow(1000);
  const applied = useApplied(unit, now);
  // Окно чтения: час назад, а после «Применить» — ещё и период до него
  const [from] = useState(() => Date.now() - HOUR);
  const log = useFireLog(unit.uid, applied === null ? from : Math.min(from, applied - HOUR));
  if (plain)
    return (
      <div className="dw-prev">
        <div className="dw-prev-h">
          <b>{t("det.fire.title")}</b>
        </div>
        <p className="sub">{t("det.fire.noPrev")}</p>
      </div>
    );
  const tabs = (
    <span className="dw-seg dw-pv">
      {(["cmp", "live"] as const).map((v) => (
        <button key={v} type="button" className={tab === v ? "on" : ""} onClick={() => setTab(v)}>
          {t(v === "cmp" ? "det.fire.cmp" : "det.fire.live")}
        </button>
      ))}
    </span>
  );
  const gate =
    log.state === "ok" ? null : log.state === "deny" ? (
      <p className="sub" role="status">
        {t("det.fire.deny")}
      </p>
    ) : log.state === "err" ? (
      <p className="sub" role="alert">
        {t("det.fire.err")}{" "}
        <Button small onClick={log.retry}>
          {t("det.fire.retry")}
        </Button>
      </p>
    ) : (
      <p className="sub" role="status">
        {t("det.fire.loading")}
      </p>
    );
  const note = [
    log.more && t("det.fire.partial", { n: PAGES * 200 }),
    log.hidden > 0 && t("det.fire.hidden", { n: log.hidden }),
  ]
    .filter(Boolean)
    .join(" ");
  const notes = !gate && note && (
    <p className="sub" role="status">
      {note}
    </p>
  );
  if (tab === "live") {
    const last = log.items.filter((e) => msOf(e) >= now - HOUR);
    return (
      <div className="dw-prev">
        <div className="dw-prev-h">
          {tabs}
          <span className="sub">{t("det.fire.liveHelp")}</span>
        </div>
        <div data-fires={last.length}>
          {gate ?? (last.length ? <Strip list={last} max={FEED} /> : <p className="sub">{t("det.fire.liveEmpty")}</p>)}
        </div>
        {notes}
        {changed && <div className="nt dw-nt">{t("det.fire.liveDraft")}</div>}
      </div>
    );
  }
  return (
    <div className="dw-prev">
      <div className="dw-prev-h">
        {tabs}
        {!gate && (
          <span className="dw-seg">
            {PERIODS.map((v) => (
              <button key={v} type="button" className={per === v ? "on" : ""} onClick={() => setPer(v)}>
                {t("det.fire.min", { n: v })}
              </button>
            ))}
          </span>
        )}
      </div>
      {gate ?? <Compare items={log.items} per={per} applied={applied} now={now} />}
      {notes}
    </div>
  );
}

/** Ряд кадров сработок, новые первыми. */
function Strip({ list, max }: { list: readonly JournalEvent[]; max: number }) {
  const t = useT();
  const time = useTime();
  return (
    <>
      <div className="dw-strip">
        {list.slice(0, max).map((e) => (
          <div key={e.id} className="dw-th">
            <svg viewBox="0 0 160 90" aria-hidden="true" />
            <span>
              <b>{time.clock(msOf(e))}</b>
              {e.text || t("det.fire.triggered")}
            </span>
          </div>
        ))}
        {list.length > max && <span className="sub dw-more">{t("det.fire.more", { n: list.length - max })}</span>}
      </div>
      {list.length > 0 && <p className="sub">{t("det.fire.stub")}</p>}
    </>
  );
}

const GHOST_S = ["det.fire.same", "det.fire.up", "det.fire.down", "det.fire.afterApply", "det.fire.applyHint"] as const;

interface Tile {
  cls: string;
  label: string;
  n: string;
  sub: string;
  delta?: { n: number; cls: string };
}
/** Плитка «до и после»: невидимые подписи всех состояний держат одну высоту плиток. */
function KpiTile({ cls, label, n, sub, delta, per }: Tile & { per: number }) {
  const t = useT();
  const ghosts = [
    t("det.fire.prevSet"),
    t("det.fire.curSet"),
    t("det.fire.newSet"),
    t("det.fire.forecast", { n: per }),
    t("det.fire.total", { n: per }),
  ];
  return (
    <div className={`dw-k ${cls}`}>
      <span className="dw-k-l">
        <span>{label}</span>
        {ghosts.map((g) => (
          <span key={g} className="dw-k-gh" aria-hidden="true">
            {g}
          </span>
        ))}
      </span>
      <span className="dw-k-v">
        <b>{n}</b>
        {delta ? (
          <span className={`dw-dl ${delta.cls}`}>
            {t(delta.n > 0 ? "det.fire.dUp" : delta.n < 0 ? "det.fire.dDown" : "det.fire.d0", { n: Math.abs(delta.n) })}
          </span>
        ) : (
          <span className="dw-dl dw-k-gh" aria-hidden="true">
            {t("det.fire.d0", { n: 0 })}
          </span>
        )}
      </span>
      <span className="dw-k-s">
        <span>{sub}</span>
        {[...GHOST_S.map((k) => t(k)), t("det.fire.in", { n: 30 })].map((g) => (
          <span key={g} className="dw-k-gh" aria-hidden="true">
            {g}
          </span>
        ))}
      </span>
    </div>
  );
}

/** Верхний ряд — сработки прежних настроек за период до «Применить», нижний — новых с момента «Применить». */
function Compare({
  items,
  per,
  applied,
  now,
}: {
  items: readonly JournalEvent[];
  per: number;
  applied: number | null;
  now: number;
}) {
  const t = useT();
  const time = useTime();
  const P = per * 60_000;
  const start = applied ?? now;
  const within = (a: number, b: number) => items.filter((e) => msOf(e) >= a && msOf(e) < b);
  const before = within(start - P, start);
  const after = applied === null ? [] : within(applied, applied + P);
  const elapsed = applied === null ? 0 : Math.min(P, Math.max(0, now - applied));
  // Прогноз — по записям сервера: число сработок на прошедшее время
  const forecast =
    applied === null
      ? null
      : elapsed >= P
        ? after.length
        : elapsed >= 30_000 && after.length
          ? Math.round((after.length / elapsed) * P)
          : null;
  const dur = (ms: number) => {
    const s = Math.floor(ms / 1000);
    if (s < 60) return t("det.fire.sec", { n: s });
    return s % 60 ? t("det.fire.minSec", { m: Math.floor(s / 60), s: s % 60 }) : t("det.fire.min", { n: s / 60 });
  };
  const nb = before.length;
  const delta = forecast === null ? null : forecast - nb;
  const fcLabel = t(elapsed < P ? "det.fire.forecast" : "det.fire.total", { n: per });
  const tiles: Tile[] = [
    {
      cls: "b0",
      label: t(applied === null ? "det.fire.curSet" : "det.fire.prevSet"),
      n: String(nb),
      sub: t("det.fire.count", { n: nb, time: t("det.fire.min", { n: per }) }),
    },
    applied === null
      ? { cls: "b1 off", label: t("det.fire.newSet"), n: "—", sub: t("det.fire.applyHint") }
      : {
          cls: "b1",
          label: t("det.fire.newSet"),
          n: String(after.length),
          sub: t("det.fire.count", { n: after.length, time: dur(elapsed) }),
        },
    applied === null
      ? { cls: "fc off", label: t("det.fire.forecast", { n: per }), n: "—", sub: t("det.fire.afterApply") }
      : forecast === null || delta === null
        ? {
            cls: "fc off",
            label: fcLabel,
            n: elapsed >= 30_000 ? "—" : "…",
            sub:
              elapsed >= 30_000 ? t("det.fire.noNew") : t("det.fire.in", { n: Math.ceil((30_000 - elapsed) / 1000) }),
          }
        : {
            cls: "fc",
            label: fcLabel,
            n: elapsed < P ? t("det.fire.approx", { n: forecast }) : String(forecast),
            sub: t(delta < 0 ? "det.fire.down" : delta > 0 ? "det.fire.up" : "det.fire.same"),
            delta: { n: delta, cls: delta < 0 ? "dn" : delta > 0 ? "up" : "" },
          },
  ];
  const x = (ms: number, a: number) => `${(((ms - a) / P) * 100).toFixed(2)}%`;
  const ticks = (list: readonly JournalEvent[], a: number, color: string) =>
    list.map((e) => (
      <line key={e.id} x1={x(msOf(e), a)} x2={x(msOf(e), a)} y1="4" y2="28" stroke={color} strokeWidth="2" />
    ));
  const span = (a: number) => `${time.time(a)}–${time.time(a + P)}`;
  const nowX = applied !== null && elapsed < P ? (elapsed / P) * 100 : null;
  const strip = [...(applied === null ? before : after)].sort(newest);
  return (
    <>
      <div data-fires-cmp="">
        <div className="dw-kpi">
          {tiles.map((tile) => (
            <KpiTile key={tile.cls} {...tile} per={per} />
          ))}
        </div>
        <div className="dw-rows">
          <div className="dw-rl b0">
            <b>{t(applied === null ? "det.fire.rowCur" : "det.fire.rowPrev")}</b>
            <span>{span(start - P)}</span>
          </div>
          <div className="dw-rt">
            <svg width="100%" height="32" preserveAspectRatio="none" aria-hidden="true">
              {ticks(before, start - P, "var(--mu)")}
            </svg>
          </div>
          <div className="dw-rl b1">
            <b>{t("det.fire.rowNew")}</b>
            <span>{applied === null ? "—" : span(applied)}</span>
          </div>
          <div className={applied === null ? "dw-rt off" : "dw-rt"}>
            <svg width="100%" height="32" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <pattern id="dwFc" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="2" height="6" fill="var(--rd)" opacity=".28" />
                </pattern>
              </defs>
              {applied !== null && ticks(after, applied, "var(--rd)")}
              {nowX !== null && (
                <>
                  <rect
                    x={`${nowX.toFixed(2)}%`}
                    width={`${(100 - nowX).toFixed(2)}%`}
                    y="0"
                    height="32"
                    fill="url(#dwFc)"
                  />
                  <line
                    x1={`${nowX.toFixed(2)}%`}
                    x2={`${nowX.toFixed(2)}%`}
                    y1="0"
                    y2="32"
                    stroke="var(--tx)"
                    strokeWidth="2"
                  />
                </>
              )}
            </svg>
          </div>
          <span />
          <div className="dw-tl-x">
            {[0, 0.25, 0.5, 0.75, 1].map((p) => (
              <span key={p}>{p ? t("det.fire.plus", { n: Math.round(p * per) }) : "0"}</span>
            ))}
          </div>
        </div>
        <div className="dw-lg">
          <span>
            <i className="b0" />
            {t(applied === null ? "det.fire.lgCur" : "det.fire.lgPrev")}
          </span>
          <span>
            <i className="b1" />
            {t("det.fire.lgNew")}
          </span>
          {nowX !== null && (
            <span>
              <i className="fc" />
              {t("det.fire.lgFc")}
            </span>
          )}
          {applied === null && <span className="sub">{t("det.fire.lgHint")}</span>}
        </div>
      </div>
      <section className="dw-cs" data-fires-strip={strip.length}>
        <h4 className="dw-cs-h">
          {applied === null ? t("det.fire.stripLast", { n: per }) : t("det.fire.stripNew")}
          <span className="sub">{t("det.fire.newLeft")}</span>
        </h4>
        {strip.length ? (
          <Strip list={strip} max={20} />
        ) : (
          <p className="sub">{t(applied === null ? "det.fire.noneP" : "det.fire.noneNew")}</p>
        )}
      </section>
    </>
  );
}
