import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import {
  LEVELS,
  levelShown,
  withLevel,
  withOnly,
  withoutField,
  withoutValue,
  withValue,
  type Field,
} from "./conditions";
import { Facet, type FacetValue } from "./Facet";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useCounting, useFacets, useKinds, type Facets } from "./queries";
import { ServerFacet } from "./ServerFacet";
import { refine, useJournal } from "./state";
import { useServers } from "./useServers";
import { useNames } from "./words";

const FILTERS = ["level", "kind", "deviceId", "actor", "server"] as const;
export type Filter = (typeof FILTERS)[number];
/** Фильтры, которые система исполняет. */
export function useFilters(): readonly Filter[] {
  const { feature } = useSystem();
  return feature("journalSearch") ? FILTERS.filter((f) => f !== "server" || feature("journalByServer")) : [];
}

const TITLES: Record<Filter, MessageKey> = {
  level: "log.level",
  kind: "log.event",
  deviceId: "log.object",
  actor: "log.user",
  server: "log.f.server",
};

/** Подпись кнопки фильтра: выбранное значение или сколько их. */
export function useFilterLabel() {
  const t = useT();
  const names = useNames();
  const servers = useServers();
  const c = useJournal((s) => s.conditions);
  const value: Record<Field, (v: string) => string> = { deviceId: names.object, actor: names.actor, kind: names.kind };
  // short — на кнопке: одно значение говорит само за себя, а на ноутбуке ему нужно всё место
  return (f: Filter): { text: string; on: boolean; short?: string } => {
    const title = t(TITLES[f]);
    const many = (x: string) => ({ text: t("log.f.one", { title, x }), on: true });
    const one = (x: string) => ({ ...many(x), short: x });
    if (f === "server") {
      const place = servers.find((p) => p.id === c.place?.id);
      return place ? one(place.name) : { text: title, on: !!c.place };
    }
    if (f === "level") {
      const [first, ...more] = c.levels;
      if (first) return more.length ? many(String(c.levels.length)) : one(names.level(first));
      return c.service ? one(t("log.f.service")) : { text: title, on: false };
    }
    const only = c.only[f];
    const not = c.not[f];
    if (!only.length && !not.length) return { text: title, on: false };
    if (!only.length)
      return {
        text: t("log.f.not", { title, x: not.length > 1 ? String(not.length) : value[f](not[0] ?? "") }),
        on: true,
      };
    const count = only.length + not.length;
    return count > 1 ? many(String(count)) : one(value[f](only[0] ?? ""));
  };
}

/** Значения одного фильтра. */
export function FilterValues({ filter }: { filter: Filter }) {
  const t = useT();
  const { locale } = useIntl();
  const names = useNames();
  const counting = useCounting();
  const counts = useFacets()?.counts;
  const kinds = useKinds();
  const conditions = useJournal((s) => s.conditions);
  if (filter === "server") return <ServerFacet />;
  // Объекты и пользователей называют только счётчики; категории и виды событий известны и без них
  if (counting && (filter === "deviceId" || filter === "actor")) return <p className="pj-mu">{t("log.reading")}</p>;
  // Счётчиков нет (система не считает, сервер не ответил): значения — без чисел, остальные подсказывает строка поиска
  const countOf = (field: keyof Facets["counts"], id: string) => counts && (counts[field].get(id) ?? 0);
  const title = t(TITLES[filter]);
  if (filter === "level")
    return (
      <Facet
        title={title}
        values={LEVELS.map((id) => ({ id, label: names.level(id), count: countOf("level", id), level: id }))}
        picked={LEVELS.filter((l) => levelShown(conditions, l))}
        active={conditions.levels.length > 0}
        fixed
        onToggle={(v) => refine((c) => withLevel(c, v))}
        onOnly={(v) => refine((c) => ({ ...c, levels: [v] }))}
        onReset={() => refine((c) => ({ ...c, levels: [] }))}
      />
    );
  const known = filter === "kind" ? [...(kinds?.keys() ?? [])] : [];
  const { only, not } = conditions;
  const ids = [...new Set([...known, ...(counts?.[filter].keys() ?? []), ...only[filter], ...not[filter]])];
  const values = ids.map((id): FacetValue => {
    const count = countOf(filter, id);
    if (filter === "kind") return { id, count, label: names.kind(id), level: names.kindLevel(id) };
    if (filter === "actor") return { id, count, label: names.actor(id) };
    return { id, count, label: names.object(id), sub: names.type(id).toLocaleLowerCase(locale) };
  });
  return (
    <Facet
      title={title}
      values={values}
      picked={only[filter]}
      hidden={not[filter]}
      onToggle={(v) =>
        refine((c) =>
          [...c.only[filter], ...c.not[filter]].includes(v)
            ? withoutValue(c, filter, v)
            : withValue(c, filter, v, "only"),
        )
      }
      onOnly={(v) => refine((c) => withOnly(c, filter, v))}
      onHide={(v) => refine((c) => withValue(c, filter, v, "not"))}
      onReset={() => refine((c) => withoutField(c, filter))}
    />
  );
}
