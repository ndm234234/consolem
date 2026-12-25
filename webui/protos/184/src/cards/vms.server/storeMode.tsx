import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { isStoreMode, StoreModeBadge, StoreModePicker, storeInfoOf, type StoreMode } from "../../form/storeMode";
import { Icon } from "../../ui/Icon";
import { Tiles, type Tile } from "../../ui/Tiles";
import { useLocked } from "./Prop";

export {
  applyStoreModePatch,
  ClusterStoreSummary,
  clusterSummaryOf,
  isStoreMode,
  STORE_MODES,
  storeCommand,
  storeInfoOf,
  StoreModeBadge,
  StoreModePicker,
  StoreModeToggle,
  type ClusterStoreInfo,
  type ServerStoreObserved,
  type StoreInfo,
  type StoreMode,
  type StoreModePickerProps,
} from "../../form/storeMode";

const STORE_MODE_PATH = ["properties", "storeMode"] as const;
const KNOWN_STATES = new Set(["Leader", "Follower", "Candidate", "Replica", "Door"]);

function useModeWord() {
  const t = useT();
  return (mode: StoreMode): string => t(`srv.store.mode.${mode}.title`);
}

function useStateWord() {
  const t = useT();
  return (state: string | null): string => {
    if (!state) return "—";
    if (KNOWN_STATES.has(state)) {
      return t(`srv.store.state.${state as "Leader" | "Follower" | "Candidate" | "Replica" | "Door"}`);
    }
    return state;
  };
}

/** Короткая подпись раздела для оглавления карточки сервера. */
export function useStoreSummary(unit: Pick<Unit, "properties" | "status">): string | undefined {
  const t = useT();
  const info = storeInfoOf(unit);
  if (!info.effective) return undefined;
  if (info.effective === "raft") {
    return t(info.isLeader ? "srv.store.badge.raftLeader" : "srv.store.badge.raftVoter");
  }
  return t(info.effective === "replica" ? "srv.store.badge.replica" : "srv.store.badge.door");
}

/** Секция «Хранилище конфигурации» на вкладке «Общие» карточки сервера. */
export function ServerStoreSection({
  unit,
  leaderApi,
  voterCount,
}: {
  unit: Unit;
  leaderApi?: string | undefined;
  voterCount?: number | undefined;
}) {
  const t = useT();
  const modeWord = useModeWord();
  const stateWord = useStateWord();
  const locked = useLocked(unit, "storeMode");
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const info = storeInfoOf(unit);

  const currentVal = shown(unit, draft, STORE_MODE_PATH);
  const selectedMode: StoreMode = isStoreMode(currentVal) ? currentVal : (info.configured ?? info.actual ?? "replica");
  const resolvedLeaderApi = leaderApi ?? info.leaderApi;
  const resolvedVoterCount = voterCount ?? (info.voters.length || undefined);

  const yesNo = (flag: boolean | null) => (flag === null ? "—" : t(flag ? "agt.common.yes" : "agt.common.no"));
  const logValue =
    info.commit !== null || info.applied !== null
      ? info.term !== null
        ? t("srv.store.logTerm", { commit: info.commit ?? 0, applied: info.applied ?? 0, term: info.term })
        : t("srv.store.logOnly", { commit: info.commit ?? 0, applied: info.applied ?? 0 })
      : "—";

  const tiles: Tile[] = [
    { id: "state", label: t("srv.store.state"), value: stateWord(info.state), words: true },
    { id: "quorum", label: t("srv.store.quorum"), value: yesNo(info.quorumVoter), words: true },
    { id: "journal", label: t("srv.store.journal"), value: yesNo(info.localJournal), words: true },
    { id: "log", label: t("srv.store.log"), value: logValue, words: true },
  ];

  const plannedMismatch = info.actual !== null && selectedMode !== info.actual;

  return (
    <>
      <div className="sm-head">
        <StoreModeBadge unit={unit} />
      </div>
      {plannedMismatch && (
        <div className="sm-warn" role="status" style={{ marginBlockEnd: 10 }}>
          <Icon name="triangle-alert" size={14} />
          <span>{t("srv.store.plannedDiff", { mode: modeWord(selectedMode) })}</span>
        </div>
      )}
      <Tiles items={tiles} />
      {info.observed ? (
        <div className="sm-members">
          <div className="sm-members-row">
            <span className="sm-members-k">{t("srv.store.voters")}</span>
            <span className="sm-members-v">{info.voters.length ? info.voters.join(", ") : t("srv.store.none")}</span>
          </div>
          <div className="sm-members-row">
            <span className="sm-members-k">{t("srv.store.replicas")}</span>
            <span className="sm-members-v">
              {info.replicas.length ? info.replicas.join(", ") : t("srv.store.none")}
            </span>
          </div>
        </div>
      ) : (
        <p className="sub" style={{ marginBlockStart: 8 }}>
          {t("srv.store.noTelemetry")}
        </p>
      )}
      <StoreModePicker
        value={selectedMode}
        onChange={(next) => editUnit(unit, STORE_MODE_PATH, next)}
        disabled={locked}
        serverId={unit.name || unit.uid}
        leaderApi={resolvedLeaderApi}
        voterCount={resolvedVoterCount}
        isCurrentVoter={info.actual === "raft"}
      />
    </>
  );
}
