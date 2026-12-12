import { behindNat } from "../../../form/frame/nat";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useStore } from "zustand";
import { moveUnitLive } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { isPlaying, RATES, type Player } from "../../../core/video/player";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { PtzOverlay } from "../ptz/PtzOverlay";
import { useMove } from "../ptz/useMove";
import { useSpeed } from "../ptz/useSpeed";
import { Controls, useRateText, type Actions } from "./Controls";
import { KeysHelp } from "./KeysHelp";
import { REPEAT_MS } from "./TimelineBar";
import { Titles } from "./Titles";
import { useTime } from "../../../form/frame/time";
import { useLiveWords } from "../../../form/frame/useLiveWords";
import type { Timeline } from "./useTimeline";

const CLICK_MS = 250;

interface Props {
  unit: Unit;
  player: Player;
  timeline: Timeline;
  actions: Actions;
  helpOpen: boolean;
  network: "local" | "outside";
  /** Высота, которую выбрал человек; null — по окну */
  height: number | null;
  /** Поверх кадра */
  over: ReactNode;
}
/** Кадр: видео, слова о нём и управление поверх. */
export function VideoFrame({ unit, player, timeline, actions, helpOpen, network, height, over }: Props) {
  const t = useT();
  const words = useLiveWords(unit, player);
  const { attach } = player;
  const playing = useStore(player.store, isPlaying);
  const paused = useStore(player.store, (s) => s.paused);
  const archive = useStore(player.store, (s) => s.archive);
  const click = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastKey = useRef(0);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const own = e.target === e.currentTarget;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Список и кнопка на кадре берут свои клавиши сами
    if (!own && (e.target instanceof HTMLSelectElement || e.code === "Space")) return;
    if (e.key === "Escape" && !helpOpen) return;
    const run = keyAction(e, player, timeline, actions);
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    // Клавишу держат: не чаще раза в 300 мс
    if (e.repeat && e.timeStamp - lastKey.current < REPEAT_MS) return;
    lastKey.current = e.timeStamp;
    run();
  };
  const cls = ["vid live-frame live-view vw-vid", !playing && "vw-idle", paused && "vw-paused", archive && "vw-arc"];
  return (
    <div
      className={cls.filter(Boolean).join(" ")}
      tabIndex={0}
      role="group"
      aria-label={t("view.frame")}
      style={height === null ? undefined : { width: `min(100%, ${Math.round((height * 16) / 9)}px)` }}
      onKeyDown={onKey}
    >
      <video
        className="live-video"
        ref={attach}
        playsInline
        onClick={(e) => {
          clearTimeout(click.current);
          // Второй щелчок — уже двойной: пауза не нужна
          if (e.detail > 1) return;
          click.current = setTimeout(() => player.toggle(), CLICK_MS);
        }}
        onDoubleClick={actions.full}
      />
      {!archive && <Turn unit={unit} />}
      <Titles unit={unit} player={player} />
      <span className="live-note">{words}</span>
      <Mode player={player} aim={timeline.aim} />
      <Controls player={player} actions={actions} helpOpen={helpOpen} />
      {playing && (
        <span key={String(paused)} className="vw-big on" aria-hidden="true">
          <Icon name={paused ? "pause" : "play"} size={30} />
        </span>
      )}
      {helpOpen && <KeysHelp onClose={actions.help} />}
      <RefusalActions player={player} network={network} />
      {over}
    </div>
  );
}

/** Поворотной камерой управляют прямо на живом видео. */
function Turn({ unit }: { unit: Unit }) {
  const { can } = useSystem();
  const mover = useMove(unit.uid);
  const [speed] = useSpeed();
  const { ptz, ptzEnabled } = unit.properties;
  const turns =
    ptz === true && ptzEnabled !== false && unit.status?.link !== "offline" && !behindNat(unit) && can("putUnitPtz");
  return turns && <PtzOverlay mover={mover} speed={speed / 10} />;
}

// По месту клавиши, а не по букве: раскладка может быть любой
function keyAction(e: KeyboardEvent, player: Player, timeline: Timeline, a: Actions): (() => void) | undefined {
  const rate = (dir: number) => () => {
    const now = player.store.getState();
    const next = RATES[RATES.indexOf(now.rate) + dir];
    if (now.archive && next !== undefined) player.setRate(next);
  };
  const keys: Record<string, () => void> = {
    Space: () => player.toggle(),
    KeyK: () => player.toggle(),
    ArrowLeft: () => a.skip(-10_000),
    KeyJ: () => a.skip(-10_000),
    ArrowRight: () => a.skip(10_000),
    KeyL: () => a.skip(10_000),
    Comma: e.shiftKey ? rate(-1) : () => a.frame(-1),
    Period: e.shiftKey ? rate(1) : () => a.frame(1),
    KeyF: a.full,
    KeyM: () => player.toggleMute(),
    End: timeline.goLive,
    ...(e.shiftKey && { Slash: a.help }),
    Escape: a.help,
    Minus: () => timeline.scale(false),
    NumpadSubtract: () => timeline.scale(false),
    Equal: () => timeline.scale(true),
    NumpadAdd: () => timeline.scale(true),
  };
  return e.key === "?" ? a.help : keys[e.code];
}

/** Живое или архив — в углу кадра; aim — куда тянут шкалу. */
function Mode({ player, aim }: { player: Player; aim: number | null }) {
  const t = useT();
  const time = useTime();
  const rateText = useRateText();
  const now = useStore(player.store);
  if (!isPlaying(now)) return null;
  const { archive, rate, paused } = now;
  const head = aim ?? now.head;
  const parts = archive
    ? [t("view.archive"), head !== null && time.full(head), rate !== 1 && rateText(rate)]
    : [t("view.live")];
  return (
    <span className={archive ? "vw-mode arc" : "vw-mode"}>
      {!archive && <i className="vw-dot" aria-hidden="true" />}
      {[...parts, paused && t("view.paused")].filter(Boolean).join(" · ")}
    </span>
  );
}

/** Отказ, который можно обойти: другая сеть, другой кластер. */
function RefusalActions({ player, network }: { player: Player; network: "local" | "outside" }) {
  const t = useT();
  const problemText = useProblemText();
  const { can } = useSystem();
  const refusal = useStore(player.store, (s) => s.refusal);
  const [asked, setAsked] = useState(false);
  const move = async () => {
    try {
      await moveUnitLive(player.uid, { network });
      player.watch();
    } catch (e) {
      toast(problemText(e));
    }
  };
  return (
    <span className="live-acts">
      {refusal?.code === "otherNetwork" && can("moveUnitLive") && (
        <Button small onClick={() => setAsked(true)}>
          {t("view.move")}
        </Button>
      )}
      {refusal?.code === "otherCluster" && refusal.url && (
        <Button small onClick={() => window.open(refusal.url, "_blank", "noopener")}>
          {t("view.open")}
        </Button>
      )}
      {asked && (
        <Confirm
          title={t("view.move.title")}
          action={t("view.move")}
          onConfirm={() => void move()}
          onClose={() => setAsked(false)}
        >
          {t("view.move.text")}
        </Confirm>
      )}
    </span>
  );
}
