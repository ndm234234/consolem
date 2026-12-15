import { useQueries } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { listUnits } from "../../../core/api/gen/contract";
import type { RuleContent, RuleTarget } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useSettled } from "../../../form/export/useOrder";
import { Button } from "../../../ui/Button";
import { Chevron } from "../../../ui/Chevron";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { matches } from "../../../ui/pages";
import { treeKeys } from "../../../ui/treeKeys";
import { HEALTH_GROUPS, healthOf, newTrigger, type EventOption } from "../catalog";
import { useDevices } from "../deviceMap";
import { markedKinds, meetsMarks, ptzOnly, realKinds } from "../kindMarks";
import { withTriggers } from "../model";
import { useReference } from "../queries";
import type { RuleWords } from "../words";
import { useEventFind } from "./EventSelect";

interface Props {
  content: RuleContent;
  words: RuleWords;
  onChange: (content: RuleContent) => void;
  onClose: () => void;
}
/** Группа окна: события и подгруппы («Работоспособность системы» — родитель четырёх подгрупп) */
interface Group {
  key: string;
  label: string;
  level: number;
  events: EventOption[];
  kids: Group[];
}
// Сколько объектов читаем, чтобы найти поворотную камеру в домене: сервер её не отличит
const PTZ_PAGE = 200;

/** Группы по порядку списка «Добавить событие…»; подгруппы «Работоспособности» — под одним родителем. */
function groupsOf(events: readonly EventOption[], label: (o: EventOption) => string, health: string): Group[] {
  const out: Group[] = [];
  const seen = new Map<string, Group>();
  let parent: Group | null = null;
  for (const o of events) {
    const id = o.group.key ?? o.group.text;
    const sub = healthOf(o);
    let g = seen.get(id);
    if (!g) {
      g = { key: `g:${id}`, label: label(o), level: sub ? 2 : 1, events: [], kids: [] };
      seen.set(id, g);
      if (sub) {
        if (!parent) {
          parent = { key: "g:health", label: health, level: 1, events: [], kids: [] };
          out.push(parent);
        }
        parent.kids.push(g);
      } else out.push(g);
    }
    g.events.push(o);
    if (sub && parent) parent.events.push(o);
  }
  // Подгруппы — в порядке групп консоли
  if (parent) parent.kids.sort((a, b) => place(a) - place(b));
  return out;
}
const place = (g: Group) => HEALTH_GROUPS.findIndex((h) => g.key === `g:rules.evg.${h}`);

/**
 * Окно «Выбрать события»: несколько событий правила сразу. Группы с флажком «вся группа» и частичной отметкой, поиск,
 * «Где» — домен для всех добавленных событий. «Добавить» ставит по строке на событие и связку «или» (прототип 149).
 */
export function EventsDialog({ content: c, words, onChange, onClose }: Props) {
  const t = useT();
  const text = useText();
  const { can } = useSystem();
  const reference = useReference();
  const { findOf, aliasOf } = useEventFind(words);
  const [typed, setTyped] = useState("");
  const q = useSettled(typed.trim());
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const search = useRef<HTMLInputElement>(null);
  // Фокус в поиске сразу, а не после появления окна: ввод сразу после щелчка иначе терялся (68cef2e5)
  useLayoutEffect(() => search.current?.focus(), []);
  const tree = useMemo(
    () =>
      groupsOf(
        words.events,
        (o) => {
          const sub = healthOf(o);
          return sub ? t(`rules.evg.sub.${sub}`) : text(o.group);
        },
        t("rules.evg.health"),
      ),
    [words.events, t, text],
  );
  const inRule = new Set(
    words.events
      .filter((o) =>
        c.triggers.some(
          (x) => x.event === o.event.id && (!x.kinds?.length || x.kinds.some((k) => o.kinds.includes(k))),
        ),
      )
      .map((o) => o.key),
  );
  // «Где»: домен целиком, если система его объявила
  const map = useDevices([]);
  const domains = reference?.ruleTargets.areas.includes("domain") ? (map?.domains ?? []) : [];
  const [chosen, setWhere] = useState<string | null>(null);
  const where = chosen ?? domains[0]?.uid ?? "";

  const hit = (o: EventOption) =>
    !q || matches(q, text(o.event.label), ...findOf(o).split("|"), ...aliasOf(o).split("|"));
  const visible = (g: Group) => g.events.filter(hit);

  // Есть ли устройства события в выбранном домене: «нет» говорит только сервер
  const picked = words.events.filter((o) => sel.has(o.key));
  const probes = where && can("listUnits") ? picked : [];
  const found = useQueries({
    queries: probes.map((o) => {
      const marked = markedKinds(o.event.id, o.kinds);
      const kinds = realKinds(marked);
      const ptz = ptzOnly(marked);
      return {
        queryKey: ["units", "ruleEventsWhere", where, kinds, ptz],
        queryFn: async () => {
          const r = await listUnits({ kind: kinds.join(), domainId: where, limit: ptz ? PTZ_PAGE : 1 });
          return ptz ? r.items.some((u) => meetsMarks(marked, u.properties)) : r.items.length > 0 || !!r.nextCursor;
        },
        staleTime: 60_000,
      };
    }),
  });
  const has = (o: EventOption): boolean | null => {
    if (!where) return false;
    const i = probes.indexOf(o);
    return i < 0 ? null : (found[i]?.data ?? null);
  };

  const features = reference?.ruleFeatures ?? [];
  const noAny = !features.includes("whenAny");
  const n = sel.size;
  const total = c.triggers.length + n;
  const and = c.triggers.length >= 2 && c.whenLogic !== "any";
  const flip = c.triggers.length === 1 && c.whenLogic !== "any";
  const bare = picked.filter((o) => has(o) === false);
  const [only] = picked;
  const head = !n
    ? t("rules.evp.pick")
    : n === 1 && total === 1 && only
      ? t("rules.evp.one", { name: text(only.event.label) })
      : t("rules.evp.any", { n: total });
  const notes = noAny
    ? [t("rules.evp.noAny")]
    : and
      ? [t("rules.evp.and")]
      : [
          ...(flip && n ? [t("rules.evp.flip")] : []),
          ...(n && !where ? [t("rules.evp.later")] : []),
          ...(n && where && bare.length
            ? [t("rules.evp.bare", { list: bare.map((o) => `«${text(o.event.label)}»`).join(", ") })]
            : []),
        ];

  const toggle = (o: EventOption) =>
    setSel((was) => new Set(was.has(o.key) ? [...was].filter((k) => k !== o.key) : [...was, o.key]));
  // Группа: отметить все видимые свободные события; если все уже отмечены — снять их
  const toggleGroup = (g: Group) => {
    const free = visible(g).filter((o) => !inRule.has(o.key));
    const all = free.every((o) => sel.has(o.key));
    setSel((was) => {
      const next = new Set(was);
      for (const o of free)
        if (all) next.delete(o.key);
        else next.add(o.key);
      return next;
    });
  };
  const fold = (key: string) =>
    setOpened((was) => new Set(was.has(key) ? [...was].filter((k) => k !== key) : [...was, key]));
  const add = () => {
    if (!n || and || noAny) return;
    const order = tree.flatMap((g) => (g.kids.length ? g.kids : [g])).flatMap((g) => g.events);
    const area: RuleTarget | null = where
      ? { include: [{ area: "domain", uid: where }], exclude: [], gone: [], fromEvent: false }
      : null;
    const added = [...new Set(order)]
      .filter((o) => sel.has(o.key))
      .map((o) => ({ ...newTrigger(o), target: has(o) === false ? null : area }));
    const triggers = [...c.triggers, ...added];
    onChange(withTriggers({ ...c, ...(triggers.length > 1 && { whenLogic: "any" as const }) }, triggers));
    onClose();
  };

  const rows: ReactNode[] = [];
  const paint = (g: Group) => {
    const list = visible(g);
    if (!list.length) return;
    const on = list.filter((o) => sel.has(o.key) || inRule.has(o.key)).length;
    const free = list.filter((o) => !inRule.has(o.key)).length;
    const all = on === list.length;
    const part = on > 0 && !all;
    const open = q ? true : opened.has(g.key);
    rows.push(
      <div
        key={g.key}
        className={["rl-ti", all && "on", !free && "dis"].filter(Boolean).join(" ")}
        role="treeitem"
        aria-level={g.level}
        aria-checked={all ? true : part ? "mixed" : false}
        aria-expanded={open}
        aria-disabled={!free || undefined}
        aria-label={`${t("rules.evp.group")}: ${g.label}`}
        tabIndex={rows.length ? -1 : 0}
        title={t("rules.target.partial", { k: on, m: list.length })}
        style={{ paddingInlineStart: 8 + (g.level - 1) * 18 }}
        onClick={() => free && toggleGroup(g)}
        onKeyDown={(e) => treeKeys(e, { open, run: () => free && toggleGroup(g), fold: () => fold(g.key) })}
      >
        <button
          type="button"
          className="rl-tw"
          tabIndex={-1}
          aria-hidden="true"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            fold(g.key);
          }}
        >
          <Chevron open={open} />
        </button>
        <span className={all ? "rl-cb on" : part ? "rl-cb part" : "rl-cb"} aria-hidden="true">
          {all ? <Icon name="check" /> : part && <Icon name="minus" />}
        </span>
        <span className="rl-tn">{g.label}</span>
        <small>{t("rules.evp.count", { n: list.length })}</small>
      </div>,
    );
    if (!open) return;
    if (g.kids.length) for (const k of g.kids) paint(k);
    else
      for (const o of list) {
        const there = inRule.has(o.key);
        const checked = there || sel.has(o.key);
        rows.push(
          <div
            key={`e:${o.key}`}
            className={["rl-ti", checked && "on", there && "dis"].filter(Boolean).join(" ")}
            role="treeitem"
            aria-level={g.level + 1}
            aria-checked={checked}
            aria-disabled={there || undefined}
            tabIndex={-1}
            style={{ paddingInlineStart: 8 + g.level * 18 }}
            onClick={() => !there && toggle(o)}
            onKeyDown={(e) => treeKeys(e, { open: undefined, run: () => !there && toggle(o), fold: () => {} })}
          >
            <span className="rl-tw" />
            <span className={checked ? "rl-cb on" : "rl-cb"} aria-hidden="true">
              {checked && <Icon name="check" />}
            </span>
            <span className="rl-tn">{text(o.event.label)}</span>
            {there && <small>{t("rules.evp.there")}</small>}
          </div>,
        );
      }
  };
  for (const g of tree) paint(g);

  return (
    <Dialog
      wide
      firm
      className="bbox-pick"
      title={t("rules.evp.title")}
      focus={search}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("rules.cancel")}</Button>
          <Button primary disabled={!n || and || noAny} onClick={add}>
            {n ? t("rules.evp.add", { n }) : t("rules.evp.addNone")}
          </Button>
        </>
      }
    >
      <div className="rl-pkw">
        <div className="rl-pq-row">
          <input
            ref={search}
            type="text"
            className="rl-pq"
            placeholder={t("rules.evp.find")}
            aria-label={t("rules.evp.findLabel")}
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        <div className="rl-pl">
          {rows.length ? (
            <div role="tree" aria-label={t("rules.evp.tree")} aria-multiselectable="true">
              {rows}
            </div>
          ) : (
            <p className="sub">{t("rules.evp.none")}</p>
          )}
        </div>
        {domains.length > 0 && (
          <div className="rl-f evp-where">
            <span>{t("rules.evp.where")}</span>
            <select aria-label={t("rules.evp.whereLabel")} value={where} onChange={(e) => setWhere(e.target.value)}>
              {domains.map((d) => (
                <option key={d.uid} value={d.uid}>
                  {t("rules.target.domain", { name: d.name })}
                </option>
              ))}
              <option value="">{t("rules.evp.whereLater")}</option>
            </select>
          </div>
        )}
        <div className="rl-sum">
          <p>{head}</p>
          {notes.map((x) => (
            <p key={x} className="sub">
              {x}
            </p>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
