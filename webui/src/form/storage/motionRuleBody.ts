import type { RuleCreate, Unit } from "../../core/api/gen/contract.schemas";
import type { System } from "../../core/kinds/system";
import { paramsFit } from "../rules/fit";

// ── Тело правила «движение — запись», которое заводит консоль (старая — camRecRuleBody) ──

const RECORD = { duration: "event", afterSec: 10 };
/** Консоль может завести правило сама: право, чтение правил, запись «пока идёт событие» (старая — camRecRuleOk). */
export const canMotionRule = ({ can, kinds }: Pick<System, "can" | "kinds">) =>
  can("createRule") && can("listRules") && paramsFit(kinds, "record", { duration: "event" });

const serverOf = (u: Unit) => (typeof u.properties["serverId"] === "string" ? u.properties["serverId"] : null);

/** Правило «движение — запись» на камеры: событие — на камерах, а не на детекторе, ждать детектор правилу не нужно. */
export function motionRuleOf(
  { kinds }: Pick<System, "kinds">,
  { name, owner, cameras }: { name: string; owner: string; cameras: readonly Unit[] },
): RuleCreate {
  const servers = new Set(cameras.map(serverOf));
  const [server] = servers;
  return {
    name,
    owner,
    enabled: true,
    logOnly: false,
    logOnlySince: null,
    start: "event",
    runMode: "always",
    operatorMenu: false,
    ratePerMinute: 6,
    windowSec: 0,
    runAt: null,
    repeat: "skip",
    triggers: [
      {
        source: "unit",
        kinds: [...new Set(cameras.map((c) => c.kind))],
        event: "motion",
        target: { include: cameras.map(({ uid }) => ({ uid })), exclude: [], gone: [], fromEvent: false },
        match: {},
      },
    ],
    conditions: [],
    steps: [
      {
        type: "unitAction",
        action: "record",
        target: { include: [], exclude: [], gone: [], fromEvent: true },
        params: paramsFit(kinds, "record", RECORD) ? RECORD : { duration: "event" },
      },
    ],
    purpose: "",
    // Камеры одного сервера — правило на нём, как в старой (dcRuleServer)
    serverId: servers.size === 1 ? (server ?? null) : null,
    runAsRoleId: null,
    allowChain: true,
  };
}
