import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { chatFromSearch } from "../assistant/store";
import { useTurn } from "../assistant/useTurn";
import { useFavorites } from "../core/favorites";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { setQuery, useTreeFilter } from "../tree/filter";
import { useFoundBusy, useFoundCount, useShownHere } from "../tree/foundCount";
import type { IconName } from "../ui/Icon";
import { kindIcon } from "../ui/kindIcon";
import { matches } from "../ui/pages";
import { useOpenTabs } from "./openTabs";
import { appLabel } from "./Rail";
import { MOST, useObjectTargets } from "./searchObjects";
import { SECTIONS } from "./sections";

const FAVORITES = 6;
/** Порядок разделов в найденном */
const SOURCES = ["sys", "acc", "rules", "learn", "log"];
const SECTION_ICON = kindIcon("svcs");
const SLICE_ICON: Record<string, string> = { all: "svcs", cam: "camera", srv: "server", arch: "archive" };

export interface Target {
  id: string;
  /** Что это, справа */
  mark: string;
  title: string;
  sub: string;
  icon: IconName | null;
  go: () => void;
  /** Дерево остаётся сужённым */
  keep?: boolean;
}
export interface TargetGroup {
  head?: string;
  /** Строка «В дереве: N» над группой */
  inTree?: number;
  targets: Target[];
}

/** Что предложить в списке поиска. ask — вопрос ассистенту. */
export function useSearchTargets(
  q: string,
  typed: string,
  open: boolean,
): { groups: TargetGroup[]; ask?: Target; busy?: boolean } {
  const t = useT();
  const text = useText();
  const { messages, formatNumber } = useIntl();
  const system = useSystem();
  const client = useQueryClient();
  const send = useTurn();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const exact = useTreeFilter((s) => s.exactNumber);
  const inTree = useFoundCount();
  const treeBusy = useFoundBusy();
  const shown = useShownHere();
  const favorites = useFavorites();
  const opened = useOpenTabs();
  const objects = useObjectTargets(q, open);

  const sections = system.apps.map((a): Target => ({
    id: `app:${a.id}`,
    mark: t("search.mark.app"),
    title: appLabel(a, t, text),
    sub: t("search.appSub"),
    icon: SECTION_ICON,
    go: () => {
      go({ app: a.id });
    },
  }));
  const sliceName = (id: string) => {
    const name = messages[`tree.slice.${id}`];
    return typeof name === "string" ? name : "";
  };
  const stars = favorites.map((f): Target => ({
    id: `fav:${f.id}`,
    mark: t("search.mark.favorite"),
    title: f.name,
    sub: sliceName(f.slice),
    icon: kindIcon(typeof f["type"] === "string" ? f["type"] : "camera"),
    go: () => {
      go({ app: "hw", node: f.id, slice: f.slice }, { link: true });
    },
  }));
  if (!q && !typed.trim())
    return {
      groups: [
        { head: t("search.mark.favorite"), targets: stars.slice(0, FAVORITES) },
        { head: t("search.recent"), targets: objects.recent },
        { head: t("search.sections"), targets: sections },
      ].filter((g) => g.targets.length),
    };

  const slices = system.slices.map((id): Target => ({
    id: `slice:${id}`,
    mark: t("search.mark.slice"),
    title: sliceName(id),
    sub: sliceName(id),
    icon: kindIcon(SLICE_ICON[id] ?? id),
    go: () => {
      go({ app: "hw", slice: id });
    },
  }));
  const bySource = system.apps.toSorted((a, b) => SOURCES.indexOf(a.id) - SOURCES.indexOf(b.id));
  const finds = bySource.flatMap((a) =>
    (SECTIONS[a.id]?.finds?.(system, t, client) ?? [])
      // Это уже стоит в списке слева
      .filter((f) => place.app !== a.id || !(f.inAside || shown.includes(f.place.node ?? f.place.option ?? "")))
      .map((f, i): Target => ({
        id: `${a.id} ${String(i)} ${f.title}`,
        mark: f.mark,
        title: f.title,
        sub: f.sub,
        icon: SECTION_ICON,
        go: () => {
          go(f.place, { link: true });
          f.onGo?.();
        },
      })),
  );
  const tabs = opened.tabs.map(({ id, label }): Target => ({
    id: `tab:${id}`,
    mark: t("search.mark.tab"),
    title: label,
    sub: opened.unit?.name ?? "",
    icon: kindIcon(system.kinds.get(opened.unit?.kind ?? "")?.icon ?? opened.unit?.kind ?? ""),
    go: () => {
      if (opened.unit) go({ ...place, app: "hw", node: opened.unit.uid, tab: id }, { link: true });
    },
  }));
  const named = [...sections, ...slices, ...finds, ...tabs, ...stars].filter((x) => matches(q, x.title, x.sub, x.mark));
  const targets = [...named, ...objects.found].slice(0, MOST);
  const count = named.length + objects.count;
  const notInTree =
    objects.more || count > targets.length
      ? t("search.notInTreeCut", { all: formatNumber(count) + (objects.more ? "+" : ""), n: targets.length })
      : t("search.notInTree", { n: count });
  const number: Target[] =
    /^\d+$/.test(q) && !exact
      ? [
          {
            id: "number",
            mark: t("search.filter"),
            title: t("search.strictId"),
            sub: t("search.idIs", { q }),
            icon: "search",
            keep: true,
            go: () => {
              setQuery(q, true);
              go({ ...place, app: "hw" });
            },
          },
        ]
      : [];
  const ask: Target | undefined =
    system.feature("assist") && typed.trim()
      ? {
          id: "ask",
          mark: t("asst.new"),
          title: t("search.ask"),
          sub: typed,
          icon: "message-square",
          go: () => {
            void send(chatFromSearch(typed), typed);
          },
        }
      : undefined;
  // Набранное ещё не стало запросом или дерево ещё ищет: прежний список читали бы как «ничего не найдено»
  if (typed.trim() !== q || treeBusy)
    return {
      ...(ask && { ask }),
      busy: true,
      groups: [...(ask ? [{ targets: [ask] }] : []), { head: t("tree.found.busy"), targets: [] }],
    };
  const first = [...(ask ? [ask] : []), ...number];
  // Всё найденное уже в дереве — список закрыл бы собой дерево
  if (!first.length && !targets.length && inTree) return { groups: [] };
  return {
    ...(ask && { ask }),
    groups: [
      ...(first.length ? [{ targets: first }] : []),
      {
        targets,
        ...(inTree > 0 && { inTree }),
        ...(targets.length > 0 ? { head: notInTree } : !inTree && { head: t("common.nothing") }),
      },
    ],
  };
}
