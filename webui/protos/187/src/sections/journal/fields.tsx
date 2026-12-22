import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import {
  FIELDS,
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
import { useFacets, useKinds } from "./queries";
import { ServerFacet } from "./ServerFacet";
import { refine, useJournal } from "./state";
import { useServers } from "./useServers";
import { useNames } from "./words";

export const FILTERS = ["level", "kind", "deviceId", "actor", "server"] as const;
export type Filter = (typeof FILTERS)[number];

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
  return (f: Filter): { text: string; on: boolean } => {
    const title = t(TITLES[f]);
    const one = (x: string) => ({ text: t("log.f.one", { title, x }), on: true });
    if (f === "server") {
      const place = c.server && servers.find((p) => p.uid === c.server);
      return place ? one(place.name) : { text: title, on: !!c.server };
    }
    if (f === "level") {
      const [first, ...more] = c.levels;
      if (first) return one(more.length ? String(c.levels.length) : names.level(first));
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
    return one(only.length + not.length > 1 ? String(only.length + not.length) : value[f](only[0] ?? ""));
  };
}

/** Сколько полей фильтра что-то отбирают: число у свёрнутого фильтра. */
export function useFilterCount(): number {
  const c = useJournal((s) => s.conditions);
  return (
    FIELDS.filter((f) => c.only[f].length + c.not[f].length > 0).length +
    (c.levels.length || c.service ? 1 : 0) +
    (c.server ? 1 : 0)
  );
}

/** Значения одного фильтра. bare — в панели у кнопки: заголовок говорит сама кнопка. */
export function FilterValues({ filter, bare = false }: { filter: Filter; bare?: boolean }) {
  const t = useT();
  const { locale } = useIntl();
  const names = useNames();
  const counts = useFacets()?.counts;
  const kinds = useKinds();
  const conditions = useJournal((s) => s.conditions);
  if (filter === "server") return <ServerFacet bare={bare} />;
  if (!counts) return null;
  const title = t(TITLES[filter]);
  if (filter === "level")
    return (
      <Facet
        bare={bare}
        title={title}
        values={LEVELS.map((id) => ({ id, label: names.level(id), count: counts.level.get(id) ?? 0, level: id }))}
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
  const ids = [...new Set([...known, ...counts[filter].keys(), ...only[filter], ...not[filter]])];
  const values = ids.map((id): FacetValue => {
    const count = counts[filter].get(id) ?? 0;
    if (filter === "kind") return { id, count, label: names.kind(id), level: names.kindLevel(id) };
    if (filter === "actor") return { id, count, label: names.actor(id) };
    return { id, count, label: names.object(id), sub: names.type(id).toLocaleLowerCase(locale) };
  });
  return (
    <Facet
      bare={bare}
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
