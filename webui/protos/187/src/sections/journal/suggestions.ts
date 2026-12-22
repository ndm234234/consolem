import { useQuery } from "@tanstack/react-query";
import { findUnits } from "../../core/units/lists";
import { useT } from "../../core/i18n/I18n";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { setQuery } from "../../tree/filter";
import { isPending, LEVELS, parseInput, searchWords, withValue, type Conditions, type Field } from "./conditions";
import { useExamples } from "./examples";
import { useFacets, useKinds, useObjects } from "./queries";
import { keepSearch, refine, useJournal, useSearches } from "./state";
import { useNames } from "./words";

interface Suggestion {
  key: string;
  group: string;
  label: string;
  sub?: string;
  count?: number;
  run: () => void;
}

/** Подсказки поля поиска. */
export function useSuggestions(open: boolean) {
  const t = useT();
  const system = useSystem();
  const names = useNames();
  const kinds = useKinds();
  const counts = useFacets()?.counts;
  const typed = useJournal((s) => s.typed);
  const conditions = useJournal((s) => s.conditions);
  const { saved, recent } = useSearches();
  const examples = useExamples(names);
  const go = useNav((s) => s.go);
  const raw = typed.trim();
  const input = parseInput(raw, searchWords(t));
  const { scope, not } = input;
  const q = input.text.toLowerCase();

  const profile = scope === "server" ? "vms.server/1" : "vms.camera/1";
  const searched = [...system.kinds.keys()].filter(
    (k) => isOf(system, k, profile) || (scope !== "camera" && isOf(system, k, "vms.server/1")),
  );
  const found = useQuery({
    queryKey: ["units", "journalSearch", scope, q],
    enabled:
      open && q !== "" && (scope === null || ["camera", "server", "object"].includes(scope)) && searched.length > 0,
    staleTime: 60_000,
    queryFn: ({ signal }) => findUnits({ q, kind: searched.join(",") }, 12, signal),
  }).data;

  // Имена серверов камер, которые могут попасть в подсказки
  const serverOf = (id: string) => {
    const unit = names.unit(id) ?? found?.find((u) => u.uid === id);
    const server = unit && isOf(system, unit.kind, "vms.camera/1") ? unit.properties["serverId"] : undefined;
    return typeof server === "string" ? server : undefined;
  };
  const offered = q === "" ? [] : [...(counts?.deviceId.keys() ?? []), ...(found ?? []).map((u) => u.uid)];
  const servers = useObjects(offered.flatMap((id) => serverOf(id) ?? []));
  const withServer = (id: string, type: string) => {
    const name = servers.get(serverOf(id) ?? "")?.name;
    return name ? `${type} · ${name}` : type;
  };

  const load = (c: Conditions) => {
    refine(() => c, { typed: "", text: "", event: null });
    remember(c);
  };
  const remember = (c: Conditions) => {
    const name = names.search(c);
    if (name) keepSearch("recent", { name, conditions: { ...c, span: null } });
  };
  const asText = () => {
    const c = { ...conditions, texts: [...new Set([...conditions.texts, raw])] };
    load(c);
  };
  const group = (title: string) => (not ? t("log.hideGroup", { g: title.toLocaleLowerCase() }) : title);
  const fits = (...texts: string[]) => texts.some((x) => x.toLowerCase().includes(q));
  const of = (field: Field, title: string, list: { id: string; label: string; sub?: string }[], max: number) =>
    list
      .map((x) => ({ ...x, count: counts?.[field].get(x.id) ?? 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, max)
      .map(({ id, ...x }): Suggestion => ({
        ...x,
        key: `${field} ${id}`,
        group: group(title),
        run: () => {
          load(withValue(conditions, field, id, not ? "not" : "only"));
        },
      }));
  const levels = () =>
    LEVELS.filter((l) => fits(names.level(l))).map((l): Suggestion => ({
      key: l,
      group: t("log.level"),
      label: names.level(l),
      count: counts?.level.get(l) ?? 0,
      run: () => {
        load({ ...conditions, levels: [...new Set([...conditions.levels, l])] });
      },
    }));
  const ready = (title: string, list: readonly { name: string; conditions: Conditions }[]) =>
    list.map((s): Suggestion => ({
      key: `${title} ${s.name}`,
      group: title,
      label: s.name,
      run: () => {
        load(s.conditions);
      },
    }));

  let items: Suggestion[];
  if (!raw) {
    items = [
      ...ready(t("log.recent"), recent),
      ...ready(t("log.saved"), saved),
      ...ready(
        t("log.examples"),
        examples.map((e) => ({ name: e.label, conditions: e.conditions })),
      ),
      ...levels(),
    ];
  } else {
    const inScope = (...list: (typeof scope)[]) => scope === null || list.includes(scope);
    const known = new Map(
      [...(counts?.deviceId.keys() ?? [])]
        .filter((id) => scope !== "camera" || names.isCamera(id))
        .filter((id) => scope !== "server" || names.isServer(id))
        .filter((id) => fits(names.object(id)))
        .map((id) => [id, { id, label: names.object(id), sub: withServer(id, names.type(id)) }]),
    );
    for (const u of found ?? [])
      if (!known.has(u.uid))
        known.set(u.uid, {
          id: u.uid,
          label: u.name,
          sub: withServer(u.uid, t(isOf(system, u.kind, "vms.camera/1") ? "log.camera" : "log.server")),
        });
    items = [
      ...(isPending(input)
        ? []
        : [
            {
              key: "text",
              group: t("log.text"),
              label: t("log.searchText", { q: raw }),
              sub: t("log.searchTextHint"),
              run: asText,
            },
          ]),
      ...(inScope("camera", "server", "object")
        ? of("deviceId", t("log.object"), [...known.values()], scope ? 12 : 6)
        : []),
      ...(inScope("user")
        ? of(
            "actor",
            t("log.user"),
            [...(counts?.actor.keys() ?? [])]
              .map((id) => ({ id, label: names.actor(id) }))
              .filter((x) => fits(x.label)),
            scope ? 12 : 4,
          )
        : []),
      ...(inScope("kind")
        ? of(
            "kind",
            t("log.event"),
            [...(kinds?.keys() ?? [])]
              .map((id) => ({ id, label: names.kind(id), sub: names.level(names.kindLevel(id)) }))
              .filter((x) => fits(x.label, x.sub)),
            scope ? 30 : 5,
          )
        : []),
      ...(!not && inScope("level") ? levels() : []),
      ...(isPending(input)
        ? []
        : [
            {
              key: "all",
              group: t("log.wholeConsole"),
              label: t("log.searchConsole", { q: raw }),
              run: () => {
                refine((c) => c, { typed: "", text: "" });
                setQuery(raw);
                go({ app: "hw" });
              },
            },
          ]),
    ];
  }
  const empty = input.unknown
    ? t("log.noWord", { p: input.unknown })
    : scope
      ? t("log.noValue", { p: raw.slice(0, raw.indexOf(":")), x: input.text })
      : t("log.noMatch");
  return { items, empty, q, asText };
}
