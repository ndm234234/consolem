import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useKept } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { nav, useNav } from "../../../core/nav/nav";
import { Player, type Sound } from "../../../core/video/player";
import { toast } from "../../../ui/toasts";
import { RulesCard } from "../../../form/rules/RulesCard";
import { useChildList, useStreams } from "../useChildren";
import { useExport } from "./useExport";
import type { Actions } from "./Controls";
import { PlayerBar } from "./PlayerBar";
import { frameHeight, SizeHandle } from "./SizeHandle";
import { TimelinePanel } from "./TimelinePanel";
import { eventMs, useTimeline } from "./useTimeline";
import { VideoFrame } from "./VideoFrame";
import { ViewPanel, type PanelTab } from "./ViewPanel";

/** Выключенный звук помнят все камеры до перезагрузки. */
const sound = createStore<Sound>(() => ({ muted: false }));
// К событию — за 3 с до него
const PREROLL = 3000;

/** Вкладка «Просмотр»: живое видео, архив и что с ними делают. */
export function ViewTab({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { uid } = unit;
  const [player] = useState(() => new Player(uid, sound));
  const timeline = useTimeline(uid, player);
  const exporting = useExport(unit, player, timeline);
  const height = useStore(frameHeight, (s) => s.height);
  const [helpOpen, setHelpOpen] = useState(false);
  const [network, setNetwork] = useState<"local" | "outside">("local");
  const [tab, setTab] = useKept<PanelTab>("view.panel", "events");
  const box = useRef<HTMLDivElement>(null);
  const { maximized, isFull, toggleFull } = useFullscreen(box);
  const kids = useChildList(uid);
  const streams = useStreams(kids);
  const relays = kids.filter((k) => system.kinds.get(k.kind)?.actions?.some((a) => a.id === "output"));
  const speaker = kids.find(
    (k) =>
      system.can("startUnitTalk") &&
      isOf(system, k.kind, "vms.talk/1") &&
      k.status?.link !== "offline" &&
      k.properties["enabled"] !== false,
  );
  const fps = unit.properties["fps"];
  // Ссылка с временем (кнопка «Видео» у события СКУД): архив с этого момента, за 3 с до него
  const at = useNav((s) => (s.place.node === uid ? s.place.at : undefined));
  const seekAt = useEffectEvent((iso: string) => timeline.go(Date.parse(iso) - PREROLL));
  useEffect(() => {
    if (!at) return;
    seekAt(at);
    // Время разовое: другая камера из дерева или меню откроется на живом видео
    const place = { ...nav.getState().place };
    delete place.at;
    nav.setState({ place });
  }, [at, uid]);

  const actions: Actions = {
    skip: (ms) => timeline.go(timeline.moment + ms),
    event: (dir) => {
      const at = timeline.moment;
      const all = (timeline.events.data?.items ?? []).map((e) => eventMs(e) - PREROLL).sort((a, b) => a - b);
      const to = dir > 0 ? all.find((x) => x > at + 500) : all.findLast((x) => x < at - 1500);
      if (to === undefined) toast(t(dir > 0 ? "view.noLaterEvents" : "view.noEarlierEvents"));
      else timeline.go(to);
    },
    frame: (dir) => player.step(dir, typeof fps === "number" && fps > 0 ? fps : 25),
    live: timeline.goLive,
    away: timeline.away,
    help: () => setHelpOpen(!helpOpen),
    full: toggleFull,
    isFull,
  };
  return (
    <div className="cs-cq">
      <div className="vw vw-a">
        <div className={maximized ? "vw-player vw-max" : "vw-player"} ref={box}>
          <VideoFrame
            unit={unit}
            player={player}
            timeline={timeline}
            actions={actions}
            helpOpen={helpOpen}
            network={network}
            height={height}
            over={exporting.overFrame}
          />
          <SizeHandle player={box} />
          <PlayerBar
            unit={unit}
            player={player}
            timeline={timeline}
            streams={streams}
            speaker={speaker}
            network={network}
            onNetwork={setNetwork}
            helpOpen={helpOpen}
            onHelp={actions.help}
            onMark={() => setTab("marks")}
            onExport={exporting.start}
          />
          {system.can("getUnitTimeline") && (
            <TimelinePanel unit={unit} player={player} timeline={timeline} onHelp={actions.help} />
          )}
        </div>
        <ViewPanel unit={unit} player={player} timeline={timeline} relays={relays} tab={tab} onTab={setTab} />
      </div>
      <RulesCard unit={unit} />
    </div>
  );
}

/** На весь экран; браузер не дал — на всё окно. */
function useFullscreen(box: React.RefObject<HTMLDivElement | null>) {
  const [maximized, setMaximized] = useState(false);
  const full = useSyncExternalStore(watchFullscreen, () => document.fullscreenElement);
  useEffect(() => {
    if (!maximized) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMaximized(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [maximized]);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (maximized) setMaximized(false);
    else box.current?.requestFullscreen().catch(() => setMaximized(true));
  };
  return { maximized, isFull: maximized || full !== null, toggleFull };
}
function watchFullscreen(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}
