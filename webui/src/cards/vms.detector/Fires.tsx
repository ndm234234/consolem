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
import { sameSettings, useKindFields } from "./check/useCheck";
import "./check/check.css";

// Сработки детектора с сервера (правки Максима 2026-12-14, прототип 157: C22): записи журнала det.triggered этого
// детектора (deviceMatch=exact), новые — из потока journal.event. Система без journalSearch вид и точный объект не
// отбирает (запрос ngp 105945Z): консоль читает записи об объекте и отбирает сработки сама. Консоль сработки не считает: счёт и прогноз — по
// записям сервера. Картинки архива нет: кадр сработки — заглушка консоли
const HOUR = 3_600_000;
const FIRED = "det.triggered";
/** Страниц по 200 записей на одно чтение: за час хватает с запасом */
const PAGES = 8;
/** Кадров в ряду до и после отметки «Применили»: новые не вытесняют её */
const FEED = 8;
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
  const { can, feature } = useSystem();
  const allowed = can("listJournal");
  const search = feature("journalSearch");
  const isFire = (e: JournalEvent) => e.kind === FIRED && e.deviceId === uid;
  const read = useQuery({
    queryKey: ["detFires", uid, from, search],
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
          ...(search && { deviceMatch: "exact", kind: FIRED }),
          from: new Date(from).toISOString(),
          limit: 200,
          ...(cursor && { cursor }),
        });
        items.push(...page.items.filter(isFire));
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
    if (isFire(e)) setFresh((was) => [e, ...was]);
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

/** Когда окно применило настройки детектора: они сменились на сервере, пока окно открыто. Имя и показ сработок не
 * меняют. Начало секунды: записи журнала точны до секунды, и сработка той же секунды — уже с новыми настройками. Часы —
 * сервера, по событию потока этой версии; события не было — часы окна (now). */
function useApplied(unit: Unit, now: number): number | null {
  const fields = useKindFields(unit);
  // by — версия, в которой сменились настройки: после неё могли сменить только имя
  const [seen, setSeen] = useState({
    version: unit.version,
    of: unit.properties,
    at: null as number | null,
    by: null as string | null,
  });
  const [changes, setChanges] = useState<Readonly<Record<string, number>>>({});
  useStreamMessages((m) => {
    const { version } = m;
    const at = Date.parse(m.at);
    // Событие состояния (камера приняла настройки) несёт ту же версию, но приходит позже: момент «Применить» — не его
    if (m.type !== "entity.changed" || m.payload?.["status"]) return;
    if (m.entityId === unit.uid && version && Number.isFinite(at)) setChanges((was) => ({ ...was, [version]: at }));
  });
  if (unit.version !== seen.version) {
    const kept = sameSettings(seen.of, unit.properties, fields);
    setSeen({
      version: unit.version,
      of: unit.properties,
      at: kept ? seen.at : now,
      by: kept ? seen.by : unit.version,
    });
  }
  const at = seen.by === null ? null : (changes[seen.by] ?? seen.at);
  return at === null ? null : Math.floor(at / 1000) * 1000;
}

interface Props {
  unit: Unit;
  camera: Unit | null;
  /** Вид без кадра: превью нет */
  plain: boolean;
  /** В черновике есть правки детектора */
  changed: boolean;
}
/** Под кадром окна детектора: сработки живой камеры за период, после «Применить» — рядом с прежними. */
export function Fires({ unit, camera, plain, changed }: Props) {
  const t = useT();
  const [per, setPer] = useState<number>(15);
  const now = useNow(1000);
  const applied = useApplied(unit, now);
  // Окно чтения: час назад, а после «Применить» — ещё и период до него
  const [from] = useState(() => Date.now() - HOUR);
  const log = useFireLog(unit.uid, applied === null ? from : Math.min(from, applied - HOUR));
  if (plain)
    return (
      <section className="fr-live">
        <div className="ck-row-h">
          <b>{t("fire.title")}</b>
        </div>
        <p className="sub">{t("det.fire.noPrev")}</p>
      </section>
    );
  // Ноль без причины читают как «настройки слишком строгие»
  const off =
    camera?.properties["enabled"] === false
      ? "fire.offCamera"
      : unit.properties["enabled"] === false
        ? "fire.offDetector"
        : null;
  const note = [
    log.more && t("det.fire.partial", { n: PAGES * 200 }),
    log.hidden > 0 && t("det.fire.hidden", { n: log.hidden }),
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <section className="fr-live" aria-label={t("fire.title")}>
      <div className="ck-row-h">
        <b>{t("fire.title")}</b>
        <select
          className="ck-row-act"
          aria-label={t("fire.period")}
          value={per}
          onChange={(e) => setPer(Number(e.target.value))}
        >
          {PERIODS.map((v) => (
            <option key={v} value={v}>
              {t("det.fire.min", { n: v })}
            </option>
          ))}
        </select>
      </div>
      {log.state === "ok" ? (
        <>
          <Compare items={log.items} per={per} applied={applied} now={now} changed={changed} off={off} />
          {note && (
            <p className="sub" role="status">
              {note}
            </p>
          )}
          <Frames items={log.items.filter((e) => msOf(e) >= now - HOUR)} applied={applied} />
        </>
      ) : log.state === "err" ? (
        <p className="sub" role="alert">
          {t("det.fire.err")}{" "}
          <Button small onClick={log.retry}>
            {t("det.fire.retry")}
          </Button>
        </p>
      ) : (
        <p className="sub" role="status">
          {t(log.state === "deny" ? "det.fire.deny" : "det.fire.loading")}
        </p>
      )}
    </section>
  );
}

/** Кадры последнего часа, новые первыми; между новыми и прежними — когда применили настройки. */
function Frames({ items, applied }: { items: readonly JournalEvent[]; applied: number | null }) {
  const t = useT();
  const time = useTime();
  const part = (list: readonly JournalEvent[]) => (
    <>
      {list.slice(0, FEED).map((e) => (
        <div key={e.id} className="dw-th">
          <svg viewBox="0 0 160 90" aria-hidden="true" />
          <span>
            <b>{time.clock(msOf(e))}</b>
            {e.text || t("det.fire.triggered")}
          </span>
        </div>
      ))}
      {list.length > FEED && <span className="sub dw-more">{t("det.fire.more", { n: list.length - FEED })}</span>}
    </>
  );
  const fresh = applied === null ? [] : items.filter((e) => msOf(e) >= applied);
  return (
    <div className="fr-frames" data-fires={items.length}>
      <p className="sub">
        {t("fire.hour")}, {t("det.fire.newLeft")}
      </p>
      {items.length || applied !== null ? (
        <>
          <div className="dw-strip">
            {part(fresh)}
            {applied !== null && <span className="fr-mark">{t("fire.applied", { time: time.time(applied) })}</span>}
            {part(applied === null ? items : items.filter((e) => msOf(e) < applied))}
          </div>
          <p className="sub">{t("det.fire.stub")}</p>
        </>
      ) : (
        <p className="sub">{t("det.fire.liveEmpty")}</p>
      )}
    </div>
  );
}

interface CompareProps {
  items: readonly JournalEvent[];
  per: number;
  applied: number | null;
  now: number;
  changed: boolean;
  /** Почему новых сработок не будет */
  off: "fire.offCamera" | "fire.offDetector" | null;
}
/** Верхний ряд — сработки за период до «Применить», нижний — с момента «Применить». До него место нижнего держит текст. */
function Compare({ items, per, applied, now, changed, off }: CompareProps) {
  const t = useT();
  const time = useTime();
  const P = per * 60_000;
  const start = applied ?? now;
  const within = (a: number, b: number) => items.filter((e) => msOf(e) >= a && msOf(e) < b);
  const before = within(start - P, start);
  const after = applied === null ? [] : within(applied, applied + P);
  const elapsed = applied === null ? 0 : Math.min(P, Math.max(0, now - applied));
  const dur = (ms: number) => {
    const s = Math.floor(ms / 1000);
    if (s < 60) return t("det.fire.sec", { n: s });
    return s % 60 ? t("det.fire.minSec", { m: Math.floor(s / 60), s: s % 60 }) : t("det.fire.min", { n: s / 60 });
  };
  const whole = t("det.fire.min", { n: per });
  const left = P / 3 - elapsed;
  // Ожидаемое число — не раньше трети периода: одна сработка за первые секунды дала бы десятки
  const expected = elapsed >= P ? after.length : Math.round((after.length / Math.max(elapsed, 1)) * P);
  const more = expected - before.length;
  const delta = t(more > 0 ? "fire.up" : more < 0 ? "fire.down" : "fire.same", { n: Math.abs(more) });
  const row = (cls: string, name: string, list: readonly JournalEvent[], from: number, over: number) => (
    <>
      <div className={`fr-n ${cls}`}>
        <span>
          <b>{list.length}</b> {t("fire.per", { n: list.length, time: dur(over) })}
        </span>
        <span className="sub">{name}</span>
      </div>
      <div className="dw-rt" title={`${time.time(from)}–${time.time(from + P)}`}>
        <svg width="100%" height="32" preserveAspectRatio="none" aria-hidden="true">
          {over < P && <rect x={`${((over / P) * 100).toFixed(2)}%`} width="100%" height="32" className="fr-rest" />}
          {list.map((e) => {
            const x = `${(((msOf(e) - from) / P) * 100).toFixed(2)}%`;
            return <line key={e.id} x1={x} x2={x} y1="4" y2="28" className={cls} />;
          })}
        </svg>
      </div>
    </>
  );
  return (
    <div data-fires-cmp="">
      <div className="fr-rows">
        {row("was", t(applied === null ? "det.fire.curSet" : "det.fire.prevSet"), before, start - P, P)}
        {applied === null ? (
          <p className="sub fr-next">{t(changed ? "fire.draft" : "fire.next")}</p>
        ) : (
          row("new", t("det.fire.newSet"), after, applied, elapsed)
        )}
      </div>
      <p className="sub fr-sum" role="status">
        {off
          ? t(off)
          : applied !== null &&
            (left > 0
              ? t("fire.wait", { time: dur(Math.ceil(left / 1000) * 1000) })
              : elapsed < P && !after.length
                ? `${t("det.fire.noNew")}.`
                : t(elapsed < P ? "fire.expect" : "fire.done", { time: whole, n: expected, delta }))}{" "}
        {t("fire.all")}
      </p>
    </div>
  );
}
