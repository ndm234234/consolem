import { describe, expect, test } from "vitest";
import { enhanceDemoWorkFixture, type DemoFixture } from "./demoWorkFixture";

function makeDemoLikeFixture(): DemoFixture {
  return {
    profiles: [{ id: "core.domain/1" }, { id: "vms.camera/1" }],
    kinds: [
      { kind: "domain", implements: ["core.domain/1"] },
      { kind: "server", implements: ["vms.server/1"] },
      { kind: "camera", implements: ["vms.camera/1"] },
    ],
    layouts: [
      {
        id: "servers",
        place: [{ what: { kinds: ["facelist", "monitor.map"] }, by: "none" }, { by: "parent" }],
      },
    ],
    units: [
      { uid: "10000001-0000-4000-8000-000000000000", kind: "domain", parentId: null, domainId: null, name: "Домен 1" },
      {
        uid: "20000001-0000-4000-8000-000000000000",
        kind: "server",
        parentId: null,
        domainId: "10000001-0000-4000-8000-000000000000",
        name: "Сервер — Офис",
      },
      {
        uid: "30000013-0000-4000-8000-000000000000",
        kind: "camera",
        parentId: null,
        domainId: "10000001-0000-4000-8000-000000000000",
        name: "Главный вход",
      },
    ],
    rules: [{ id: "70000001-0000-4000-8000-000000000000", name: "Охрана входа ночью", start: "event", order: 1 }],
    reference: {
      capabilities: { operations: ["listUnits", "createUnits", "patchUnit", "listRules", "createRule", "putRule"] },
      ruleStarts: ["event", "schedule", "manual"],
      ruleControls: [{ control: "wait", branches: [] }],
    },
  };
}

describe("enhanceDemoWorkFixture", () => {
  test("добавляет пакеты, задания, сценарии и связанные правила в демо-набор без мутации исходника", () => {
    const raw = makeDemoLikeFixture();
    const snapshot = structuredClone(raw);

    const out = enhanceDemoWorkFixture(raw);

    expect(out).not.toBe(raw);
    expect(raw).toEqual(snapshot);

    expect(out.profiles?.map((p) => p.id)).toEqual(expect.arrayContaining(["core.step/1", "core.task/1"]));
    expect(out.kinds?.map((k) => k.kind)).toEqual(expect.arrayContaining(["run.package", "job.step", "job.task"]));
    expect(out.reference.ruleStarts).toContain("work");
    expect(out.reference.ruleControls?.map((c) => c.control)).toEqual(
      expect.arrayContaining(["runWork", "loop", "continue", "break"]),
    );

    const packages = (out.units ?? []).filter((u) => u.kind === "run.package");
    const tasks = (out.units ?? []).filter((u) => u.kind === "job.step");
    const scenarios = (out.units ?? []).filter((u) => u.kind === "job.task");
    expect(packages).toHaveLength(3);
    expect(tasks).toHaveLength(6);
    expect(scenarios).toHaveLength(3);

    for (const u of [...packages, ...tasks, ...scenarios]) {
      expect(u.domainId).toBe("10000001-0000-4000-8000-000000000000");
    }

    const workRules = (out.rules ?? []).filter((r) => r["start"] === "work");
    const eventRules = (out.rules ?? []).filter((r) => r.id === "70000104-0000-4000-8000-000000000000");
    expect(workRules).toHaveLength(3);
    expect(eventRules).toHaveLength(1);
    expect(workRules.every((r) => r["serverId"] === "20000001-0000-4000-8000-000000000000")).toBe(true);

    const serversLayout = out.layouts?.find((l) => l.id === "servers");
    const hiddenKinds = serversLayout?.place?.find((p) => p.by === "none")?.what?.kinds ?? [];
    expect(hiddenKinds).toEqual(expect.arrayContaining(["job.step", "job.task", "run.package"]));
  });

  test("с набором agents добавляет учётные записи, навыки и вопросы: виды, права, время от снимка", () => {
    const raw: DemoFixture = { ...makeDemoLikeFixture(), capturedAt: "2026-12-01T12:00:00Z" };
    const kinds = ["agent.account", "agent.gitAccount", "agent.skill", "agent.question"].map((kind) => ({
      kind,
      implements: [`${kind}/1`],
    }));
    const agents: DemoFixture = {
      profiles: [{ id: "agent.account/1" }, { id: "core.step/1" }],
      kinds: [...kinds, { kind: "work.step", implements: ["core.step/1"] }],
      reference: { capabilities: { operations: [] } },
    };
    const out = enhanceDemoWorkFixture(raw, agents);
    const added = (out.units ?? []).filter((u) => u.kind.startsWith("agent."));
    expect(new Set(added.map((u) => u.kind))).toEqual(new Set(kinds.map((k) => k.kind)));
    expect(added.every((u) => u.domainId === "10000001-0000-4000-8000-000000000000")).toBe(true);
    // Время вопроса — не позже снимка; служебных полей набора в ответах нет
    for (const u of added.filter((x) => x.kind === "agent.question")) {
      const { openedAt } = (u as unknown as { properties: { openedAt: string } }).properties;
      expect(Date.parse(openedAt)).toBeLessThanOrEqual(Date.parse("2026-12-01T12:00:00Z"));
    }
    expect(JSON.stringify(added)).not.toMatch(/minAgo|minAhead/);
    // Чужих видов набора нет
    expect(out.kinds?.map((k) => k.kind)).not.toContain("work.step");
    expect(out.profiles?.filter((p) => p.id === "agent.account/1")).toHaveLength(1);
  });

  test("не трогает набор agents, в котором уже объявлен core.step/1", () => {
    const agentsLike: DemoFixture = {
      profiles: [{ id: "core.domain/1" }, { id: "core.step/1" }, { id: "core.task/1" }],
      kinds: [
        { kind: "domain", implements: ["core.domain/1"] },
        { kind: "work.step", implements: ["core.step/1"] },
        { kind: "work.task", implements: ["core.task/1"] },
      ],
      units: [{ uid: "orchestrator", kind: "domain", parentId: null, domainId: null, name: "Оркестратор" }],
      rules: [],
      reference: {
        capabilities: { operations: ["listUnits"] },
        ruleStarts: ["event", "manual", "work"],
        ruleControls: [{ control: "runWork", branches: ["ok", "rejected", "stagnation", "failed"] }],
      },
    };

    const out = enhanceDemoWorkFixture(agentsLike);
    expect(out).toBe(agentsLike);
    expect(out.kinds?.some((k) => k.kind === "job.step")).toBe(false);
  });

  test("не падает и возвращает исходник, если в наборе нет kinds/units (например xl)", () => {
    const xlLike: DemoFixture = {
      reference: { capabilities: { operations: [] } },
    };

    expect(enhanceDemoWorkFixture(xlLike)).toBe(xlLike);
  });
});
