import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { isPlaying, type Player } from "../../../core/video/player";
import { Talk, TALK_RETRIES, type TalkState } from "../../../core/video/talk";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { ExportButtons, type ExportWhat } from "./ExportButtons";
import { useLiveWords } from "../../../form/frame/useLiveWords";
import type { Timeline } from "./useTimeline";

interface Props {
  unit: Unit;
  player: Player;
  timeline: Timeline;
  streams: Unit[];
  speaker: Unit | undefined;
  network: "local" | "outside";
  onNetwork: (network: "local" | "outside") => void;
  helpOpen: boolean;
  onHelp: () => void;
  onMark: () => void;
  onExport: (what: ExportWhat) => void;
}
/** Строка под кадром: смотреть, поток, сеть, разговор. */
export function PlayerBar(props: Props) {
  const { unit, player, timeline, streams, speaker, network, onNetwork, helpOpen, onHelp, onMark, onExport } = props;
  const t = useT();
  const { can } = useSystem();
  const words = useLiveWords(unit, player, false);
  const playing = useStore(player.store, isPlaying);
  const [stream, setStream] = useState("");
  const set = (streamId: string, net: "local" | "outside") => {
    setStream(streamId);
    onNetwork(net);
    const shown = streamId ? streams.filter((s) => s.properties["streamId"] === streamId) : streams;
    const codecs = shown.flatMap(({ properties: { codec } }) => (typeof codec === "string" ? codec : []));
    player.setOptions({ network: net, codecs, ...(streamId && { streamId }) });
  };
  return (
    <div className="vw-bar live-row">
      <Button
        small
        primary={!playing}
        disabled={!playing && unit.status?.link === "offline"}
        onClick={() => {
          timeline.cancel();
          if (playing) player.stop();
          else player.watch();
        }}
      >
        {t(playing ? "view.stop" : "view.watch")}
      </Button>
      <label>
        {t("view.stream")}{" "}
        <select value={stream} onChange={(e) => set(e.target.value, network)}>
          <option value="">{t("view.stream.fit")}</option>
          {streams.map((s) => {
            const { res, streamId } = s.properties;
            const off = s.status?.link === "offline";
            const label = [s.name, typeof res === "string" && res, off && t("view.stream.off")];
            return (
              <option key={s.uid} value={typeof streamId === "string" ? streamId : ""} disabled={off}>
                {label.filter(Boolean).join(" · ")}
              </option>
            );
          })}
        </select>
      </label>
      <label>
        {t("view.net")}{" "}
        <select value={network} onChange={(e) => set(stream, e.target.value === "outside" ? "outside" : "local")}>
          <option value="local">{t("view.net.local")}</option>
          <option value="outside">{t("view.net.outside")}</option>
        </select>
      </label>
      {speaker && <TalkButton speaker={speaker.uid} />}
      <span className="rl-sr" role="status" aria-live="polite">
        {words}
      </span>
      <span className="vw-grow" />
      {can("createUnitBookmark") && can("listUnitBookmarks") && (
        <Button small onClick={onMark}>
          {t("view.mark")}
        </Button>
      )}
      <ExportButtons onExport={onExport} />
      <span className="vw-sep" aria-hidden="true" />
      <Button small data-vw-keys="" title={t("view.keys.hint")} aria-pressed={helpOpen} onClick={onHelp}>
        <Icon name="keyboard" />
        {t("view.keys")}
      </Button>
    </div>
  );
}

function TalkButton({ speaker }: { speaker: string }) {
  const t = useT();
  const problemText = useProblemText();
  const [talk] = useState(() => new Talk());
  const now = useStore(talk.store);
  useEffect(() => () => talk.end(), [talk]);
  const idle = now.state === "idle";
  const words = ({ state, attempt, ended }: TalkState) => {
    if (state === "connecting") return t("view.connecting");
    if (state === "retry") return t("view.retry", { n: attempt, max: TALK_RETRIES });
    if (state === "talking") return t("view.talk.speak");
    if (ended === null) return "";
    if (typeof ended === "string") return t(`view.talk.${ended}`);
    return "words" in ended ? t("view.refused.gateway", { words: ended.words }) : problemText(ended.error);
  };
  return (
    <>
      <Button
        small
        onClick={() => {
          if (idle) void talk.start(speaker);
          else talk.end();
        }}
      >
        <Icon name="mic" />
        {t(idle ? "view.talk" : "view.talk.end")}
      </Button>
      <span className="sub" role="status">
        {words(now)}
      </span>
    </>
  );
}
