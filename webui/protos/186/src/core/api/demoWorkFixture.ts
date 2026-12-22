import demoAgentUnits from "./demoAgentUnits.json";
import demoWorkData from "./demoWorkData.json";

interface ProfileEntry {
  id?: string;
}

interface KindEntry {
  kind: string;
  access?: { class?: string };
  implements?: string[];
}

interface RuleControlEntry {
  control: string;
  branches?: string[];
  starts?: string[];
}

interface LayoutRule {
  what?: {
    kinds?: string[];
  };
  by?: string;
}

interface LayoutEntry {
  id?: string;
  place?: LayoutRule[];
}

interface UnitEntry {
  uid: string;
  kind: string;
  parentId?: string | null;
  domainId?: string | null;
  name?: string;
}

interface RuleEntry {
  id: string;
  order?: number;
  [key: string]: unknown;
}

export interface DemoFixture {
  /** Время снимка: сервер сдвигает времена набора к «сейчас» */
  capturedAt?: string;
  profiles?: ProfileEntry[];
  kinds?: KindEntry[];
  layouts?: LayoutEntry[];
  units?: UnitEntry[];
  rules?: RuleEntry[];
  reference: {
    capabilities: { operations: string[] };
    ruleStarts?: string[];
    ruleControls?: RuleControlEntry[];
    access?: AccessReference;
  };
}
interface AccessReference {
  levels?: Record<string, unknown>;
  defaults?: { key: string }[];
  visibleFrom?: Record<string, unknown>;
}

const WORK_PROFILES = new Set(["core.step/1", "core.task/1"]);
const WORK_KINDS = new Set(["job.step", "job.task"]);
const HIDDEN_TREE_KINDS = ["job.step", "job.task", "run.package"] as const;

function hasWorkSchema(fixture: DemoFixture): boolean {
  const hasProfile = (fixture.profiles ?? []).some((p) => typeof p.id === "string" && WORK_PROFILES.has(p.id));
  if (hasProfile) return true;
  return (fixture.kinds ?? []).some(
    (k) => WORK_KINDS.has(k.kind) || (k.implements ?? []).some((p) => WORK_PROFILES.has(p)),
  );
}

function findDomainUid(fixture: DemoFixture): string | null {
  const domainKinds = new Set(
    (fixture.kinds ?? [])
      .filter(
        (k) => k.kind === "domain" || k.kind === "platform.domain" || (k.implements ?? []).includes("core.domain/1"),
      )
      .map((k) => k.kind),
  );
  const domain = (fixture.units ?? []).find(
    (u) => domainKinds.has(u.kind) || u.kind === "domain" || u.kind === "platform.domain",
  );
  return domain?.uid ?? null;
}

function findUnitInDomain(fixture: DemoFixture, domainUid: string, kind: string): UnitEntry | undefined {
  const units = fixture.units ?? [];
  return units.find((u) => u.kind === kind && u.domainId === domainUid) ?? units.find((u) => u.kind === kind);
}

/**
 * Adds demo Tasks (`job.step` / `core.step/1`), Scenarios (`job.task` / `core.task/1`),
 * installed Packages (`run.package`), and linked work/event rules to embedded fixtures
 * that do not already declare `core.step/1` or `core.task/1` (such as `demo` and `one-domain`).
 */
export function enhanceDemoWorkFixture<T extends DemoFixture>(fixture: T, agents?: DemoFixture): T {
  if (!Array.isArray(fixture.kinds) || !Array.isArray(fixture.profiles) || !Array.isArray(fixture.units)) {
    return fixture;
  }
  if (hasWorkSchema(fixture)) return fixture;

  const domainUid = findDomainUid(fixture);
  if (!domainUid) return fixture;

  const out = structuredClone(fixture);
  const profiles = (out.profiles ??= []);
  const kinds = (out.kinds ??= []);
  const units = (out.units ??= []);
  const rules = (out.rules ??= []);

  for (const profile of demoWorkData.profiles) {
    if (!profiles.some((p) => p.id === profile.id)) {
      profiles.push(structuredClone(profile));
    }
  }

  for (const kind of demoWorkData.kinds) {
    if (!kinds.some((k) => k.kind === kind.kind)) {
      kinds.push(structuredClone(kind));
    }
  }

  const ruleStarts = (out.reference.ruleStarts ??= []);
  for (const start of demoWorkData.ruleStarts) {
    if (!ruleStarts.includes(start)) {
      ruleStarts.push(start);
    }
  }

  const ruleControls = (out.reference.ruleControls ??= []);
  for (const ctl of demoWorkData.ruleControls) {
    const existing = ruleControls.find((c) => c.control === ctl.control);
    if (!existing) {
      ruleControls.push(structuredClone(ctl));
    } else if ("starts" in ctl && Array.isArray(ctl.starts)) {
      const merged = new Set([...(existing.starts ?? []), ...ctl.starts]);
      existing.starts = [...merged];
    }
  }

  for (const layout of out.layouts ?? []) {
    if (!Array.isArray(layout.place)) continue;
    const hideRule = layout.place.find((p) => p.by === "none" && Array.isArray(p.what?.kinds));
    if (hideRule?.what?.kinds) {
      for (const kind of HIDDEN_TREE_KINDS) {
        if (!hideRule.what.kinds.includes(kind)) {
          hideRule.what.kinds.push(kind);
        }
      }
    }
  }

  const existingUids = new Set(units.map((u) => u.uid));
  const newUnits = [...demoWorkData.packages, ...demoWorkData.tasks, ...demoWorkData.scenarios];
  for (const rawUnit of newUnits) {
    if (existingUids.has(rawUnit.uid)) continue;
    units.push({
      ...structuredClone(rawUnit),
      domainId: domainUid,
    });
    existingUids.add(rawUnit.uid);
  }

  if (agents) addAgents(out, agents, domainUid);

  const serverUid = findUnitInDomain(out, domainUid, "server")?.uid ?? null;
  const camera = findUnitInDomain(out, domainUid, "camera");
  const existingRuleIds = new Set(rules.map((r) => r.id));
  let nextOrder = rules.reduce((max, r) => (typeof r.order === "number" && r.order > max ? r.order : max), 0) + 1;

  for (const rawRule of demoWorkData.workRules) {
    if (existingRuleIds.has(rawRule.id)) continue;
    rules.push({
      ...structuredClone(rawRule),
      serverId: serverUid,
      order: nextOrder++,
    });
    existingRuleIds.add(rawRule.id);
  }

  if (camera && !existingRuleIds.has(demoWorkData.eventRule.id)) {
    rules.push({
      ...structuredClone(demoWorkData.eventRule),
      serverId: serverUid,
      order: nextOrder++,
      triggers: [
        {
          source: "unit",
          kinds: ["camera"],
          event: "motion",
          target: {
            include: [{ uid: camera.uid }],
            exclude: [],
            gone: [],
            fromEvent: false,
          },
          match: {},
        },
      ],
    });
  }

  return out;
}

const AGENT_KINDS = new Set(demoAgentUnits.map((u) => u.kind));
const isAgentProfile = (id: string | undefined) => id?.startsWith("agent.") === true;
/** Учётные записи, навыки и вопросы агентов: виды и право — из набора agents, объекты — свои. */
function addAgents(out: DemoFixture, agents: DemoFixture, domainId: string) {
  const mine = (agents.kinds ?? []).filter((k) => AGENT_KINDS.has(k.kind));
  out.kinds?.push(...structuredClone(mine));
  out.profiles?.push(...structuredClone((agents.profiles ?? []).filter((p) => isAgentProfile(p.id))));
  const from = agents.reference.access;
  const to = out.reference.access;
  if (from && to) {
    const classes = new Set(mine.map((k) => k.access?.class ?? k.kind));
    const own = (all: Record<string, unknown> = {}) =>
      Object.fromEntries(Object.entries(all).filter(([key]) => classes.has(key)));
    to.levels = { ...to.levels, ...own(from.levels) };
    to.visibleFrom = { ...to.visibleFrom, ...own(from.visibleFrom) };
    to.defaults = [...(to.defaults ?? []), ...(from.defaults ?? []).filter((d) => classes.has(d.key))];
  }
  // Место этих объектов — «Автоматизация», а не дерево камер
  for (const layout of out.layouts ?? [])
    layout.place?.find((p) => p.by === "none" && Array.isArray(p.what?.kinds))?.what?.kinds?.push(...AGENT_KINDS);
  const captured = Date.parse(out.capturedAt ?? "");
  const units = JSON.parse(JSON.stringify(demoAgentUnits), (_, v: unknown) => {
    if (typeof v !== "object" || v === null) return v;
    const min = "minAgo" in v ? -Number(v.minAgo) : "minAhead" in v ? Number(v.minAhead) : null;
    return min === null ? v : new Date(captured + min * 60_000).toISOString();
  }) as UnitEntry[];
  out.units?.push(...units.map((u) => ({ ...u, domainId })));
}
