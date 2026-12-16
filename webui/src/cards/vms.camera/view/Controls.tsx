import { useIntl } from "react-intl";
import { useStore } from "zustand";
import type { MessageKey } from "../../../core/i18n/languages";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { isPlaying, RATES, type Player } from "../../../core/video/player";
import { Icon, type IconName } from "../../../ui/Icon";

/** Чем управляют кнопки на кадре и клавиши. */
export interface Actions {
  /** Перемотать на столько мс */
  skip: (ms: number) => void;
  /** К событию шкалы: 1 — к следующему, -1 — к прежнему */
  event: (dir: 1 | -1) => void;
  frame: (dir: 1 | -1) => void;
  live: () => void;
  /** Шкалу увели от «сейчас», а на кадре живое */
  away: boolean;
  help: () => void;
  full: () => void;
  isFull: boolean;
}

export function useRateText() {
  const intl = useIntl();
  return (rate: number) => `${intl.formatNumber(rate)}×`;
}

/** Панель на кадре. */
export function Controls({ player, actions, helpOpen }: { player: Player; actions: Actions; helpOpen: boolean }) {
  const t = useT();
  const rateText = useRateText();
  const { can } = useSystem();
  const state = useStore(player.store);
  const playing = isPlaying(state);
  const { archive, paused, muted } = state;
  const idle = !playing || paused;
  const atLive = playing && !archive && !actions.away;
  const button = (icon: IconName, label: MessageKey, onClick: () => void, number?: string, main = false) => (
    <button
      type="button"
      className="vw-cb"
      data-vw-pp={main ? "" : undefined}
      title={t(label)}
      aria-label={t(label)}
      onClick={onClick}
    >
      <Icon name={icon} size={18} />
      {number && <small>{number}</small>}
    </button>
  );
  return (
    <div className="vw-ctl">
      {button(idle ? "play" : "pause", idle ? "view.play" : "view.pause", () => player.toggle(), undefined, true)}
      {playing && can("getUnitTimeline") && can("getUnitPlayback") && (
        <span className="vw-cg">
          {button("skip-back", "view.prevEvent", () => actions.event(-1))}
          {button("rotate-ccw", "view.back10", () => actions.skip(-10_000), "10")}
          {button("rotate-cw", "view.forward10", () => actions.skip(10_000), "10")}
          {button("skip-forward", "view.nextEvent", () => actions.event(1))}
        </span>
      )}
      {archive && playing && (
        <span className="vw-cg">
          {button("chevron-left", "view.prevFrame", () => actions.frame(-1))}
          {button("chevron-right", "view.nextFrame", () => actions.frame(1))}
        </span>
      )}
      <button
        type="button"
        className={atLive ? "vw-pill at" : "vw-pill"}
        aria-disabled={atLive}
        title={t(atLive ? "view.atLive" : "view.goLive")}
        onClick={() => {
          if (!atLive) actions.live();
        }}
      >
        <i className="vw-dot" aria-hidden="true" />
        {t("view.live")}
      </button>
      <span className="vw-grow" />
      {archive && playing && (
        <label className="vw-rate" title={t("view.rateHint")}>
          <select
            aria-label={t("view.rate")}
            value={state.rate}
            onChange={(e) => player.setRate(Number(e.target.value))}
          >
            {RATES.map((r) => (
              <option key={r} value={r}>
                {rateText(r)}
              </option>
            ))}
          </select>
        </label>
      )}
      {button(muted ? "volume-x" : "volume-2", muted ? "view.unmute" : "view.mute", () => player.toggleMute())}
      <button
        type="button"
        className="vw-cb"
        title={t("view.keysHint")}
        aria-label={t("view.keysHint")}
        aria-pressed={helpOpen}
        onClick={actions.help}
      >
        <Icon name="keyboard" size={18} />
      </button>
      {button(
        actions.isFull ? "minimize-2" : "maximize-2",
        actions.isFull ? "view.notFull" : "view.full",
        actions.full,
      )}
    </div>
  );
}
