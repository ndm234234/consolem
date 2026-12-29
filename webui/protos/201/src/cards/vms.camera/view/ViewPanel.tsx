import { useStore } from "zustand";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Player } from "../../../core/video/player";
import { Events, useFeed } from "./Events";
import { Holds, useHolds } from "./Holds";
import { Marks } from "./Marks";
import { Relays } from "./Relays";
import type { Timeline } from "./useTimeline";

export type PanelTab = "events" | "marks" | "holds" | "relays";

interface Props {
  unit: Unit;
  player: Player;
  timeline: Timeline;
  relays: Unit[];
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
}
/** Под плеером: события, закладки, удержания, реле. */
export function ViewPanel({ unit, player, timeline, relays, tab, onTab }: Props) {
  const t = useT();
  const { can } = useSystem();
  const since = useStore(player.store, (s) => s.liveSince);
  const feed = useFeed(unit, since);
  const holds = useHolds(unit);
  const all: { id: PanelTab; shown: boolean; n: number }[] = [
    {
      id: "events",
      shown: can("listJournal"),
      n: (timeline.events.data?.items.length ?? 0) + (feed?.items.length ?? 0),
    },
    { id: "marks", shown: can("listUnitBookmarks"), n: timeline.marks.data?.items.length ?? 0 },
    { id: "holds", shown: can("listUnitHolds"), n: holds.items.length },
    { id: "relays", shown: can("runUnitAction"), n: relays.length },
  ];
  const tabs = all.filter((x) => x.shown);
  const open = tabs.find((x) => x.id === tab)?.id ?? tabs[0]?.id;
  if (!open) return null;
  return (
    <section className="vw-panel" aria-label={t("view.panel")}>
      <div className="vw-tabs" role="tablist">
        {tabs.map(({ id, n }) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="vw-tab"
            aria-selected={id === open}
            onClick={() => onTab(id)}
          >
            {t(`view.panel.${id}`)} <span className="vw-cnt">{n > 0 && n}</span>
          </button>
        ))}
      </div>
      <div className="vw-panes">
        <div className="vw-pane" role="tabpanel">
          {open === "events" && <Events timeline={timeline} feed={feed} />}
          {open === "marks" && <Marks unit={unit} player={player} timeline={timeline} />}
          {open === "holds" && <Holds unit={unit} timeline={timeline} holds={holds} />}
          {open === "relays" && <Relays relays={relays} />}
        </div>
      </div>
    </section>
  );
}
