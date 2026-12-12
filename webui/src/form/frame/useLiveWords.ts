import { useStore } from "zustand";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { MAX_RETRIES, type Refusal } from "../../core/video/live";
import { isPlaying, type Piece, type Player } from "../../core/video/player";
import { behindNat } from "./nat";
import { useTime } from "./time";

/** Что с видео словами. Подпись на кадре (note) ещё говорит о тестовой картинке стенда, строка состояния — нет. */
export function useLiveWords(unit: Pick<Unit, "status">, player: Player, note = true): string {
  const t = useT();
  const time = useTime();
  const problemText = useProblemText();
  const now = useStore(player.store);
  const pieceWords = ({ from, to, span }: Piece) =>
    [
      t("view.piece", { from: time.short(from), to: time.clock(to) }),
      span?.epoch !== undefined && t("view.epoch", { n: span.epoch }),
      span?.backupOnly && t("view.fromBackup"),
      span?.source === "backfill" && t("view.backfill"),
    ]
      .filter(Boolean)
      .join(" · ");
  const refusalWords = (why: Refusal) => {
    if (why.code === "problem") return problemText(why.error);
    if (why.code === "gateway") return t("view.refused.gateway", { words: why.words });
    if (why.code === "otherCluster" && behindNat(unit)) return t("view.refused.nat");
    return t(`view.refused.${why.code}`);
  };
  const words = () => {
    if (now.archive && now.state === "connecting") return t("common.loading");
    if (unit.status?.link === "offline" && !now.archive && now.state !== "refused") return t("view.offline");
    switch (now.state) {
      case "idle":
        return t("view.idle");
      case "connecting":
        return t("view.connecting");
      case "live":
        return now.gateway ? t("view.playingVia", { gateway: now.gateway }) : t("view.playing");
      case "retry":
        return t("view.retry", { n: now.attempt, max: MAX_RETRIES });
      case "lost":
        return t("view.lost");
      case "refused":
        return now.refusal ? refusalWords(now.refusal) : "";
      case "archive":
        return now.piece ? pieceWords(now.piece) : "";
      case "archiveWait":
        return t("view.archiveWait");
    }
  };
  const stub = note && now.stub && isPlaying(now) ? ` · ${t(now.archive ? "view.stubPiece" : "view.stub")}` : "";
  return words() + stub;
}
