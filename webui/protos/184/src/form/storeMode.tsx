import { patchUnit } from "../core/api/gen/contract";
import type { Unit } from "../core/api/gen/contract.schemas";
import { ifMatch } from "../core/api/request";
import { useT } from "../core/i18n/I18n";
import { CopyChip } from "../ui/CopyChip";
import { Icon } from "../ui/Icon";
import "./storeMode.css";

export type StoreMode = "door" | "replica" | "raft";

export const STORE_MODES: readonly StoreMode[] = ["replica", "door", "raft"];

export interface ServerStoreObserved {
  mode?: StoreMode;
  /** "Leader" | "Follower" | "Candidate" | "Replica" | "Door" | custom */
  state?: string;
  isLeader?: boolean;
  quorumVoter?: boolean;
  localJournal?: boolean;
  leaderId?: string;
  leader?: string;
  term?: number;
  commit?: number;
  applied?: number;
  voters?: string[];
  replicas?: string[];
  members?: Record<string, string>;
  memberModes?: Record<string, string>;
}

export interface StoreInfo {
  configured: StoreMode | null;
  actual: StoreMode | null;
  effective: StoreMode | null;
  observed: ServerStoreObserved | null;
  isLeader: boolean;
  state: string | null;
  quorumVoter: boolean | null;
  localJournal: boolean | null;
  leader: string | null;
  leaderApi: string | undefined;
  term: number | null;
  commit: number | null;
  applied: number | null;
  voters: readonly string[];
  replicas: readonly string[];
  mismatch: boolean;
}

export interface ClusterStoreInfo {
  leader: string | null;
  leaderApi: string | undefined;
  voters: number;
  replicas: number;
  doors: number;
  commit: number | null;
}

export function isStoreMode(value: unknown): value is StoreMode {
  return value === "door" || value === "replica" || value === "raft";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asStringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

function asStringMap(value: unknown): Record<string, string> | undefined {
  const rec = asRecord(value);
  if (!rec) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

function parseObserved(raw: unknown): ServerStoreObserved | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const mode = isStoreMode(rec["mode"]) ? rec["mode"] : undefined;
  const state = typeof rec["state"] === "string" && rec["state"] ? rec["state"] : undefined;
  const isLeader = typeof rec["isLeader"] === "boolean" ? rec["isLeader"] : undefined;
  const quorumVoter = typeof rec["quorumVoter"] === "boolean" ? rec["quorumVoter"] : undefined;
  const localJournal = typeof rec["localJournal"] === "boolean" ? rec["localJournal"] : undefined;
  const leaderId = typeof rec["leaderId"] === "string" && rec["leaderId"] ? rec["leaderId"] : undefined;
  const leader = typeof rec["leader"] === "string" && rec["leader"] ? rec["leader"] : undefined;
  const term = typeof rec["term"] === "number" && Number.isFinite(rec["term"]) ? rec["term"] : undefined;
  const commit = typeof rec["commit"] === "number" && Number.isFinite(rec["commit"]) ? rec["commit"] : undefined;
  const applied = typeof rec["applied"] === "number" && Number.isFinite(rec["applied"]) ? rec["applied"] : undefined;
  const voters = asStringList(rec["voters"]);
  const replicas = asStringList(rec["replicas"]);
  const members = asStringMap(rec["members"]);
  const memberModes = asStringMap(rec["memberModes"]);
  return {
    ...(mode !== undefined && { mode }),
    ...(state !== undefined && { state }),
    ...(isLeader !== undefined && { isLeader }),
    ...(quorumVoter !== undefined && { quorumVoter }),
    ...(localJournal !== undefined && { localJournal }),
    ...(leaderId !== undefined && { leaderId }),
    ...(leader !== undefined && { leader }),
    ...(term !== undefined && { term }),
    ...(commit !== undefined && { commit }),
    ...(applied !== undefined && { applied }),
    ...(voters !== undefined && { voters }),
    ...(replicas !== undefined && { replicas }),
    ...(members !== undefined && { members }),
    ...(memberModes !== undefined && { memberModes }),
  };
}

function modeFromState(state: string | undefined): StoreMode | null {
  if (state === "Leader" || state === "Follower" || state === "Candidate") return "raft";
  if (state === "Replica") return "replica";
  if (state === "Door") return "door";
  return null;
}

function formatLeaderApi(observed: ServerStoreObserved | null): string | undefined {
  const raw = observed?.leader;
  if (!raw) return undefined;
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  if (raw.includes(":")) return `http://${raw}`;
  return undefined;
}

/** Разобрать режим и телеметрию хранилища конфигурации сервера из Unit. */
export function storeInfoOf(unit: Pick<Unit, "properties" | "status">): StoreInfo {
  const configured = isStoreMode(unit.properties["storeMode"]) ? unit.properties["storeMode"] : null;
  const observed = parseObserved(unit.status?.observed?.["store"]);
  const actual = observed?.mode ?? modeFromState(observed?.state);
  const effective = actual ?? configured;
  const isLeader = observed?.isLeader === true || observed?.state === "Leader";
  const quorumVoter =
    observed?.quorumVoter !== undefined ? observed.quorumVoter : effective === null ? null : effective === "raft";
  const localJournal =
    observed?.localJournal !== undefined ? observed.localJournal : effective === null ? null : effective !== "door";
  const voters = observed?.voters ?? [];
  const replicas = observed?.replicas ?? [];
  return {
    configured,
    actual,
    effective,
    observed,
    isLeader,
    state: observed?.state ?? null,
    quorumVoter,
    localJournal,
    leader: observed?.leaderId ?? observed?.leader ?? null,
    leaderApi: formatLeaderApi(observed),
    term: observed?.term ?? null,
    commit: observed?.commit ?? null,
    applied: observed?.applied ?? null,
    voters,
    replicas,
    mismatch: configured !== null && actual !== null && configured !== actual,
  };
}

/** Собрать команду запуска configstore для выбранного режима. */
export function storeCommand(
  mode: StoreMode,
  opts: { serverId?: string | undefined; leaderApi?: string | undefined } = {},
): string {
  const id = opts.serverId?.trim() || "<server-id>";
  const leader = opts.leaderApi?.trim() || "http://<leader>:8401";
  if (mode === "replica") {
    return `configstore -id ${id} -http :8401 -data /var/lib/configstore -replica -join ${leader}`;
  }
  if (mode === "door") {
    return `configstore -id ${id} -http :8401 -door -peers ${leader}`;
  }
  return `configstore -id ${id} -http :8401 -raft <this-host>:8402 -data /var/lib/configstore -join ${leader}`;
}

/** Агрегировать сводку кластера хранилища по списку серверов домена. */
export function clusterSummaryOf(servers: readonly Unit[]): ClusterStoreInfo | null {
  let hasObserved = false;
  let leader: string | null = null;
  let leaderApi: string | undefined;
  let observedVoters = 0;
  let observedReplicas = 0;
  let countVoters = 0;
  let countReplicas = 0;
  let doors = 0;
  let commit: number | null = null;

  for (const srv of servers) {
    const info = storeInfoOf(srv);
    if (info.observed) hasObserved = true;
    if (info.effective === "raft") countVoters++;
    else if (info.effective === "replica") countReplicas++;
    else if (info.effective === "door") doors++;

    if (info.voters.length > observedVoters) observedVoters = info.voters.length;
    if (info.replicas.length > observedReplicas) observedReplicas = info.replicas.length;
    if (info.commit !== null && (commit === null || info.commit > commit)) commit = info.commit;

    if (info.isLeader) {
      leader = srv.name || srv.uid;
      const ip = srv.properties["ip"];
      if (!leaderApi) {
        leaderApi = info.leaderApi ?? (typeof ip === "string" && ip ? `http://${ip}:8401` : undefined);
      }
    } else if (!leader && info.leader) {
      leader = info.leader;
    }
    if (!leaderApi && info.leaderApi) leaderApi = info.leaderApi;
  }

  if (!hasObserved) return null;
  return {
    leader,
    leaderApi,
    voters: Math.max(observedVoters, countVoters),
    replicas: Math.max(observedReplicas, countReplicas),
    doors,
    commit,
  };
}

/** Применить properties.storeMode через PATCH с If-Match; ошибка не срывает принятие сервера. */
export async function applyStoreModePatch(unit: Unit, mode: StoreMode, canPatch: boolean): Promise<Unit> {
  if (!canPatch || unit.properties["storeMode"] === mode) return unit;
  try {
    return await patchUnit(unit.uid, { properties: { storeMode: mode } }, undefined, ifMatch(unit.version));
  } catch {
    return unit;
  }
}

/** Компактный бейдж режима хранилища конфигурации сервера. */
export function StoreModeBadge({ unit }: { unit: Pick<Unit, "properties" | "status"> }) {
  const t = useT();
  const info = storeInfoOf(unit);
  if (!info.effective) return null;
  if (info.effective === "raft") {
    if (info.isLeader) {
      return (
        <span className="sm-bd leader" title={t("srv.store.tip.raftLeader")}>
          {t("srv.store.badge.raftLeader")}
        </span>
      );
    }
    return (
      <span className="sm-bd voter" title={t("srv.store.tip.raftVoter")}>
        {t("srv.store.badge.raftVoter")}
      </span>
    );
  }
  if (info.effective === "replica") {
    return (
      <span className="sm-bd replica" title={t("srv.store.tip.replica")}>
        {t("srv.store.badge.replica")}
      </span>
    );
  }
  return (
    <span className="sm-bd door" title={t("srv.store.tip.door")}>
      {t("srv.store.badge.door")}
    </span>
  );
}

export interface StoreModePickerProps {
  value: StoreMode;
  onChange: (mode: StoreMode) => void;
  disabled?: boolean | undefined;
  serverId?: string | undefined;
  leaderApi?: string | undefined;
  /** Текущее число вотеров в кластере (для предупреждения о чётности). */
  voterCount?: number | undefined;
  /** Является ли этот сервер уже голосующим вотером. */
  isCurrentVoter?: boolean | undefined;
  showCommand?: boolean | undefined;
}

/** Селектор режима хранилища (replica / door / raft) с предупреждением и командой запуска. */
export function StoreModePicker({
  value,
  onChange,
  disabled = false,
  serverId,
  leaderApi,
  voterCount,
  isCurrentVoter = false,
  showCommand = true,
}: StoreModePickerProps) {
  const t = useT();
  const nextVoters = voterCount !== undefined && voterCount > 0 ? (isCurrentVoter ? voterCount : voterCount + 1) : 0;
  const warnEven = !isCurrentVoter && voterCount !== undefined && voterCount > 0 && nextVoters % 2 === 0;
  const cmd = storeCommand(value, { serverId, leaderApi });

  return (
    <div className="sm-picker-wrap">
      <span className="sm-picker-label">{t("srv.store.pickerLabel")}</span>
      <div className="sm-picker" role="radiogroup" aria-label={t("srv.store.pickerLabel")}>
        {STORE_MODES.map((mode) => {
          const active = value === mode;
          return (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              className={active ? "sm-opt on" : "sm-opt"}
              onClick={() => onChange(mode)}
            >
              <span className="sm-opt-h">
                <span>{t(`srv.store.mode.${mode}.title`)}</span>
                <span className="sm-opt-tag">{t(`srv.store.mode.${mode}.badge`)}</span>
              </span>
              <span className="sm-opt-d">{t(`srv.store.mode.${mode}.desc`)}</span>
            </button>
          );
        })}
      </div>
      {value === "raft" && (
        <div className="sm-warn" role="note">
          <Icon name="triangle-alert" size={14} />
          <span>
            {warnEven ? t("srv.store.raftWarnEven", { voters: voterCount, next: nextVoters }) : t("srv.store.raftWarn")}
          </span>
        </div>
      )}
      {showCommand && (
        <div className="sm-cmd">
          <span className="sub">{t("srv.store.cmdLabel")}</span>
          <CopyChip value={cmd} what={t("srv.store.cmdWhat")} />
        </div>
      )}
    </div>
  );
}

/** Компактный переключатель режима в строке таблицы мастера добавления серверов. */
export function StoreModeToggle({
  value,
  onChange,
  label,
  disabled = false,
}: {
  value: StoreMode;
  onChange: (mode: StoreMode) => void;
  label: string;
  disabled?: boolean | undefined;
}) {
  const t = useT();
  return (
    <div className="sm-seg" role="radiogroup" aria-label={label}>
      {STORE_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={value === mode}
          disabled={disabled}
          className={value === mode ? "on" : undefined}
          onClick={() => onChange(mode)}
        >
          {t(`srv.store.short.${mode}`)}
        </button>
      ))}
    </div>
  );
}

/** Краткая сводка кластера хранилища над списком серверов домена. */
export function ClusterStoreSummary({ servers }: { servers: readonly Unit[] }) {
  const t = useT();
  const summary = clusterSummaryOf(servers);
  if (!summary) return null;
  return (
    <div className="sm-cluster" role="status">
      <span className="sm-cluster-h">
        <Icon name="database" size={13} />
        {t("srv.store.clusterSummary")}
      </span>
      {summary.leader && (
        <span className="sm-cluster-stat">{t("srv.store.summaryLeader", { leader: summary.leader })}</span>
      )}
      <span>{t("srv.store.summaryVoters", { n: summary.voters })}</span>
      <span>{t("srv.store.summaryReplicas", { n: summary.replicas })}</span>
      {summary.doors > 0 && <span>{t("srv.store.summaryDoors", { n: summary.doors })}</span>}
      {summary.commit !== null && <span>{t("srv.store.summaryCommit", { commit: summary.commit })}</span>}
    </div>
  );
}
