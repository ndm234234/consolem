import { describe, expect, test } from "vitest";
import type {
  Reference,
  RoleRow,
  RuleContent,
  RuleStep,
  RuleTarget,
  RuleWaitEvent,
  Schedule,
} from "../../../core/api/gen/contract.schemas";
import type { EventOption } from "../catalog";
import { isRefused, withCommand } from "../acsRelay";
import { emptyRule, FROM_EVENT, lostTargets, NO_TARGET } from "../model";
import { NOT_CHOSEN } from "../work/flow";
import { taskOf } from "../work/tasks";
import { itemProblems, ruleProblem } from "./problem";
import type { Tools } from "./tools";

const on = (...uids: string[]): RuleTarget => ({ ...NO_TARGET, include: uids.map((uid) => ({ uid })) });
const inside = (uid: string): RuleTarget => ({ ...NO_TARGET, include: [{ uid, area: "folder" }] });
const event = (key: string, kinds: string[], ends = false) =>
  ({ key, kinds, group: { text: "" }, event: { id: key, label: { text: key }, ends } }) as EventOption;
const reference = {
  ruleStarts: ["event", "schedule", "manual"],
  ruleFeatures: ["whenAny", "condAny", "every", "matchRange", "matchOutside"],
  ruleTargets: { areas: ["folder", "server", "domain"], fromEvent: true },
  ruleConditions: [{ kind: "time" }, { kind: "armed" }],
  ruleControls: ["ask", "check", "waitEvent", "escalate", "after"].map((control) => ({ control, branches: [] })),
  ruleChecks: [
    {
      what: "armed",
      fields: [{ id: "archiveId", optional: true, schema: { "x-ref": { implements: ["vms.archive/1"] } } }],
    },
  ],
  ruleActions: [
    {
      source: "ntf",
      action: "email",
      fields: ["to", "subject", "attach", "notifier", "exportAgent"].map((id) => ({ id })),
    },
    { source: "rule", action: "runrule", fields: [{ id: "ruleId" }] },
  ],
  limits: {},
  templateVars: [{ name: "итог", label: { text: "" }, checks: ["armed"] }],
} as unknown as Reference;

const unit = (kind: string, domainId: string) => ({ name: kind, kind, parentId: null, domainId });
const kinds = new Map([
  ["acs_lock", { implements: ["vms.acs/1"] }],
  ["relay", { createParents: ["acs_lock"] }],
]) as unknown as Tools["kinds"];
const units = new Map<string, Omit<ReturnType<typeof unit>, "parentId"> & { parentId: string | null }>([
  ["door", unit("acs_lock", "d1")],
  ["lock", { ...unit("relay", "d1"), name: "Замок", parentId: "door" }],
  ["siren", { ...unit("relay", "d1"), parentId: "cam1" }],
  ["cam1", unit("camera", "d1")],
  ["cam2", unit("camera", "d2")],
  ["full", unit("folder", "d1")],
  ["empty", unit("folder", "d1")],
  ["unread", unit("folder", "d1")],
]);
const areas: Record<string, { uid: string; name: string; kind: string; link: undefined; under: null }[]> = {
  full: [{ uid: "cam1", name: "", kind: "camera", link: undefined, under: null }],
  empty: [],
};
const tools: Tools = {
  // Вместо слов — код и значения
  t: (id, values) => [id.replace("rules.bad.", ""), ...Object.values(values ?? {}).map(String)].join(" "),
  text: (x) => x?.text ?? "",
  word: (_, fallback) => fallback,
  kinds,
  reference,
  rules: [],
  schedules: [],
  groups: [],
  roles: [{ id: "guard" } as RoleRow],
  serverDomain: () => "d1",
  notifiers: { email: ["mail"], sms: ["sms"] },
  tasks: null,
  words: {
    actionHead: (s) => s.action,
    actionKinds: () => ["camera"],
    actions: ["arm", "record", "replicateFrom", "export", "play"].map((id) => ({
      id,
      labels: [],
      kinds: ["camera"],
      group: { text: "" },
    })),
    area: (_, uid) => uid,
    checkKinds: () => ["camera"],
    conditionKinds: () => ["camera"],
    devices: (x) => x.include.flatMap((i) => (i.area ? (areas[i.uid] ?? []) : [])),
    event: (x) => x.event,
    eventKinds: (x) => (x.event === "door" ? ["sensor"] : ["camera"]),
    events: [event("motion", ["camera"], true), event("door", ["sensor"])],
    gone: (uid) => uid === "gone",
    inside: (_, uid) => areas[uid],
    missing: new Set(["gone"]),
    noun: (kinds) => (kinds?.[0] === "camera" ? "camera" : "sensor"),
    targetKind: () => undefined,
    units,
    fields: { problem: () => "" },
  },
};
const arm = (target: RuleTarget | null = on("cam1")): RuleStep => ({
  type: "unitAction",
  action: "arm",
  target,
  params: {},
});
const record = (params: Record<string, unknown>): RuleStep => ({
  type: "unitAction",
  action: "record",
  target: FROM_EVENT,
  params,
});
const trigger = (target: RuleTarget, code = "motion") => ({ source: "unit" as const, event: code, target, match: {} });
const rule = (more: Partial<RuleContent> = {}): RuleContent => ({
  ...emptyRule("event", "x"),
  ratePerMinute: 6,
  triggers: [trigger(on("cam1"))],
  steps: [arm()],
  ...more,
});
const problem = (more: Partial<RuleContent>, change: Partial<Tools> = {}) =>
  ruleProblem(rule(more), "self", { ...tools, ...change });
const step = (s: RuleStep, change?: Partial<Tools>) => problem({ steps: [s, arm()] }, change);
const ref = (change: object) => ({ reference: { ...reference, ...change } });

test("правило без ошибок", () => expect(problem({})).toBe(""));

describe("«Управлять реле» и реле СКУД", () => {
  const output = (target: RuleTarget): RuleStep => ({ type: "unitAction", action: "output", target, params: {} });
  const refusal = "acsRelay output Замок rules.step.unit";
  test("выбрано само реле: причина у правила и у шага, правило не применить и выключенным", () => {
    const steps = [arm(), output(on("siren", "lock"))];
    expect(problem({ steps })).toBe(refusal);
    expect([...itemProblems(rule({ steps }), "self", tools).steps.values()]).toEqual(["", refusal]);
    expect(isRefused({ steps }, units, kinds)).toBe(true);
  });
  test("замена действия: реле получает команду, обычное реле и область остаются своим шагом", () => {
    const params = { state: true };
    const step = (target: RuleTarget) => ({ type: "unitAction" as const, action: "output", target, params });
    const command = { type: "unitAction", action: "unit", target: on("lock"), params: {} };
    expect(withCommand(step(on("lock")), units, kinds)).toEqual([command]);
    // Удалённый объект остаётся в шаге: о нём есть своя ошибка
    const gone = { ...on("lock"), gone: ["Сирена"] };
    expect(withCommand(step(gone), units, kinds)).toEqual([{ ...command, target: gone }]);
    const mixed = { ...on("siren", "lock"), include: [...on("siren", "lock").include, ...inside("full").include] };
    const rest = { ...mixed, include: mixed.include.filter((i) => i.uid !== "lock") };
    expect(withCommand(step(mixed), units, kinds)).toEqual([step(rest), command]);
  });
  test("реле во вложенном шаге", () => {
    const ask = { control: "check", what: "armed", target: on("cam1"), yes: [output(on("lock"))], no: [] } as RuleStep;
    expect(isRefused({ steps: [ask] }, units, kinds)).toBe(true);
    expect(problem({ steps: [ask] })).toBe(refusal);
  });
  test("обычное реле, область с реле СКУД и команда самого реле подходят", () => {
    const unitStep: RuleStep = { type: "unitAction", action: "unit", target: on("lock"), params: { operation: "on" } };
    for (const s of [output(on("siren")), output(inside("full")), unitStep]) {
      expect(isRefused({ steps: [s] }, units, kinds)).toBe(false);
      expect(problem({ steps: [s] })).not.toContain("acsRelay");
    }
  });
});

describe("область без подходящих устройств", () => {
  test("событие", () => expect(problem({ triggers: [trigger(inside("empty"))] })).toBe("area motion"));
  test("условие", () =>
    expect(problem({ conditions: [{ kind: "armed", target: inside("empty"), value: true }] })).toBe("area armed"));
  test("действие", () => expect(problem({ steps: [arm(inside("empty"))] })).toBe("area arm"));
  test("шаги хода", () => {
    expect(step({ control: "check", what: "armed", target: inside("empty"), yes: [], no: [] })).toBe(
      "area rules.ctl.check",
    );
    expect(step({ control: "waitEvent", event: trigger(inside("empty")), sec: 5, yes: [], no: [] })).toBe(
      "area rules.ctl.waitEvent",
    );
  });
  test("полная, непрочитанная и удалённая — не ошибка", () => {
    for (const uid of ["full", "unread", "gone"]) expect(problem({ triggers: [trigger(inside(uid))] })).toBe("");
  });
});

describe("домены", () => {
  test("цели не в домене сервера", () => {
    const other = { triggers: [trigger(on("cam2"))], steps: [arm(on("cam2"))], serverId: "srv" };
    expect(problem({ ...other, enabled: true })).toBe("domain");
    expect(problem({ ...other, enabled: false })).toBe("");
  });
  test("шаг не для нескольких доменов", () => {
    const steps = [arm(on("cam2"))];
    expect(problem({ steps }, ref({ ruleCrossDomainActions: ["record"] }))).toBe("cross arm");
    expect(problem({ steps }, ref({ ruleCrossDomainActions: ["arm"] }))).toBe("");
    expect(problem({ steps })).toBe("");
  });
});

test("окно при одном событии", () => expect(problem({ windowSec: 30 })).toBe("extraWindow"));

test("расписание без единого дня", () => {
  const base = { id: "s", name: "Ночь", week: [], overrides: [], valid: { from: null, to: null } };
  const conditions = [{ kind: "time" as const, scheduleId: "s" }];
  const of = (more: object) => problem({ conditions }, { schedules: [{ ...base, ...more } as unknown as Schedule] });
  expect(of({ kind: "never" })).toBe("scheduleIdle Ночь");
  expect(of({ kind: "week" })).toBe("scheduleIdle Ночь");
  expect(of({ kind: "always" })).toBe("");
  expect(of({ kind: "always", valid: { from: null, to: "2000-01-01" } })).toBe("scheduleIdle Ночь");
  expect(problem({ conditions })).toBe("schedule");
});

test("объект у события конца записи", () => {
  const ends = (...endEvents: object[]) => problem({ steps: [record({ duration: "endEvent", endEvents })] });
  expect(ends()).toBe("ends");
  expect(ends({ event: "motion" }, { event: "door" })).toBe("endObject door");
  expect(ends({ event: "door", deviceId: "x" })).toBe("");
});

test("нет оповещателя", () => {
  const mail: RuleStep = { source: "ntf", action: "email", to: "a", subject: "b" };
  expect(step(mail)).toBe("");
  expect(step(mail, { notifiers: { email: [], sms: [] } })).toBe("notifier email");
  expect(step(mail, { notifiers: { email: null, sms: null } })).toBe("");
  expect(step({ ...mail, notifier: "sms" })).toBe("notifier email");
});

test("объекта из поля больше нет: ошибка называет поле, пока поле видно", () => {
  const mail = { source: "ntf", action: "email", to: "a", subject: "b" } as const;
  expect(step({ ...mail, notifier: "gone" })).toBe("fieldGone email notifier");
  expect(step({ ...mail, attach: "video", exportAgent: "gone" })).toBe("fieldGone email exportAgent");
  // Вложения нет — нет и поля «Агент экспорта»: выбрать другой негде, сервер такое правило принимает
  expect(step({ ...mail, attach: "none", exportAgent: "gone" })).toBe("");
  // Часть источников не ответила: объект не пришёл, но не удалён
  expect(step({ ...mail, notifier: "gone" }, { words: { ...tools.words, gone: () => false } })).toBe("notifier email");
  const cut = { words: { ...tools.words, gone: () => false } };
  expect(step({ ...mail, attach: "video", exportAgent: "gone" }, cut)).toBe("");
});

test("экспорт до расписания и до события: без них сервер правило не включит", () => {
  const output = (params: Record<string, unknown>): RuleStep => ({
    type: "unitAction",
    action: "export",
    target: on("cam1"),
    params,
  });
  const night = { schedules: [{ id: "s" } as Schedule] };
  expect(step(output({}))).toBe("");
  expect(step(output({ until: "schedule" }), night)).toBe("field export rules.cond.time");
  expect(step(output({ until: "schedule", scheduleId: "s" }), night)).toBe("");
  expect(step(output({ until: "endEvent" }))).toBe("ends");
  expect(step(output({ until: "endEvent", endEvents: [{ event: "door" }] }))).toBe("endObject door");
  expect(step(output({ until: "endEvent", endEvents: [{ event: "motion" }] }))).toBe("");
  expect(step(output({ archive: "gone" }))).toBe("fieldGone export archive");
});

test("звук до события: камеры шага у динамика нет, объект нужен и событию камеры", () => {
  const play = (params: Record<string, unknown>): RuleStep => ({
    type: "unitAction",
    action: "play",
    target: on("cam1"),
    params: { file: "a.wav", seconds: 5, ...params },
  });
  for (const until of ["endEvent", "timeOrEvent"]) {
    expect(step(play({ until }))).toBe("field play endEvents");
    expect(step(play({ until, endEvents: [{ event: "motion" }] }))).toBe("endObject motion");
    expect(step(play({ until, endEvents: [{ event: "motion", deviceId: "cam1" }] }))).toBe("");
  }
  // Звук кончает время: событий у него не ждут
  expect(step(play({ until: "time", endEvents: [{ event: "motion" }] }))).toBe("");
});

describe("интервал запуска и признаки системы", () => {
  const every = (more: object) => ({
    start: "schedule" as const,
    triggers: [],
    runAt: { days: [1], time: "00:00", ...more },
  });
  const has = (...ruleFeatures: string[]) => ref({ ruleFeatures });
  test("секунды и минуты", () => {
    expect(problem(every({ everySec: 30 }), has("every", "everySec"))).toBe("");
    expect(problem(every({ everySec: 0 }), has("every", "everySec"))).toBe("interval");
    expect(problem(every({ everyMin: 5 }), has("every"))).toBe("");
    // Секунд система не знает: ошибка говорит о минутах — и в списке, и у узла схемы
    expect(problem(every({ everySec: 30 }), has("every"))).toBe("intervalMin");
    expect(itemProblems(rule(every({ everySec: 30 })), "self", { ...tools, ...has("every") }).start).toBe(
      "intervalMin",
    );
  });
  test("интервала в системе нет — ошибка называет поле, которое стоит на экране", () => {
    for (const more of [{ everyMin: 5 }, { everySec: 30 }, { randomShift: true }])
      expect(problem(every(more), has())).toBe("absent rules.start.byInterval");
    expect(problem(every({}), has())).toBe("");
  });
});

describe("«Дождаться конца» и «Ждать событие»", () => {
  const all = ref({ ruleFeatures: ["afterBranches", "waitAny", "waitNoLimit"] });
  const after = { control: "after", sec: 60 } as const;
  const wait: RuleWaitEvent = { control: "waitEvent", event: trigger(on("cam1")), sec: 30, yes: [], no: [] };
  test("срок: 1…3600 или без ограничения", () => {
    expect(step({ ...after, sec: 0 }, all)).toBe("waitSec rules.ctl.after");
    expect(step({ ...after, sec: 3601 }, all)).toBe("waitSec rules.ctl.after");
    expect(step({ ...after, noLimit: true }, all)).toBe("");
    expect(step({ ...wait, sec: 0, noLimit: true }, all)).toBe("");
  });
  test("событие не выбрано, у второго события нет объекта", () => {
    expect(step({ ...wait, event: { ...wait.event, event: "" } }, all)).toBe("waitNoEvent");
    expect(step({ ...wait, moreEvents: [trigger(inside("empty"))] }, all)).toBe("area rules.ctl.waitEvent");
    expect(step({ ...wait, moreEvents: [trigger(on("cam1"), "door")] }, all)).toBe("");
  });
  test("система не объявила признак", () => {
    const none = ref({ ruleFeatures: [] });
    expect(step({ ...after, noLimit: true }, none)).toBe("absent rules.ctl.after · rules.noLimit");
    expect(step({ ...after, yes: [], no: [] }, none)).toBe("absent rules.ctl.after · rules.after.branches");
    expect(step({ ...wait, moreEvents: [trigger(on("cam1"))] }, none)).toBe(
      "absent rules.ctl.waitEvent · rules.wait.many",
    );
    expect(step(after, none)).toBe("");
  });
  test("ошибка в ветке «Дождаться конца» — у своего шага", () => {
    const bad = arm(null);
    const steps = [arm(), { ...after, yes: [], no: [bad] }];
    expect(itemProblems(rule({ steps }), "self", { ...tools, ...all }).steps.get(bad)).toBe("unit arm");
  });
});

test("неизвестная переменная; переменная проверки — только в её ветках", () => {
  const ask = (text: string): RuleStep => ({
    control: "ask",
    text,
    roleId: "guard",
    sec: 5,
    default: "no",
    yes: [],
    no: [],
  });
  expect(step(ask("{камера} {время@x}"))).toBe("");
  expect(step(ask("{xyz}"))).toBe("var xyz rules.ctl.ask");
  expect(step(ask("{итог}"))).toBe("var итог rules.ctl.ask");
  expect(step({ control: "check", what: "armed", target: on("cam1"), yes: [ask("{итог}")], no: [] })).toBe("");
  expect(step({ source: "ntf", action: "email", to: "a", subject: "{xyz}" })).toBe("var xyz email");
});

test("параметры проверки, эскалация и копия записей", () => {
  expect(
    step({ control: "check", what: "armed", target: on("cam1"), params: { archiveId: "gone" }, yes: [], no: [] }),
  ).toBe("archiveGone rules.ctl.check");
  expect(step({ control: "escalate", levels: [], stop: "ack" })).toBe("noLevels rules.ctl.escalate");
  const copy = (params: Record<string, unknown>, target: RuleTarget | null) =>
    problem({ steps: [{ type: "unitAction", action: "replicateFrom", target, params }] });
  expect(copy({}, null)).toBe("copyFrom replicateFrom");
  expect(copy({ sourceId: "a" }, null)).toBe("copyTo replicateFrom");
  expect(copy({ sourceId: "a", cameraIds: [] }, on("cam1"))).toBe("copyCameras replicateFrom");
});

test("чего нет в системе", () => {
  expect(problem({}, ref({ ruleStarts: [] }))).toBe("absent rules.start.event");
  expect(problem({ triggers: [trigger(on("cam1"), "other")] })).toBe("absent other");
  expect(problem({ steps: [arm(inside("full"))] }, ref({ ruleTargets: { areas: [], fromEvent: true } }))).toBe(
    "absent full",
  );
  expect(step({ type: "unitAction", action: "dance", target: on("cam1"), params: {} })).toBe("absent dance");
  expect(
    problem({ triggers: [trigger(on("cam1")), trigger(on("cam1"))], whenLogic: "any" }, ref({ ruleFeatures: [] })),
  ).toBe("absent whenAny");
});

test("удалённые области и устройства", () => {
  const lost = (target: RuleTarget) => lostTargets(rule({ triggers: [trigger(target)] }), tools.words.missing);
  expect(lost(inside("gone"))).toEqual({ areas: ["folder"], device: false });
  expect(lost(on("gone"))).toEqual({ areas: [], device: true });
  expect(lost(on("cam1"))).toEqual({ areas: [], device: false });
});

describe("ход сценария", () => {
  const judge = taskOf({
    uid: "judge",
    name: "Проверка",
    properties: {
      outcomes: ["ok", "failed"],
      paramsSchema: { required: ["spec"], properties: { spec: { type: "string", title: "Спецификация" } } },
    },
  });
  const work = ref({
    ruleStarts: ["work"],
    ruleControls: ["runWork", "loop", "continue", "break"].map((control) => ({ control, branches: [] })),
    limits: { ruleDepth: 1 },
  });
  const flow = (steps: RuleStep[], more: Partial<Tools> = { tasks: new Map([["judge", judge]]) }) =>
    problem({ start: "work", triggers: [], windowSec: 0, steps }, { ...work, ...more });
  const run = (more: object = {}): RuleStep => ({
    control: "runWork",
    kind: "judge",
    params: { spec: "x" },
    ...more,
  });
  const loop = (steps: RuleStep[], maxRounds = 3): RuleStep => ({ control: "loop", maxRounds, steps });

  test("пустой ход, пустой повтор, не выбрано, что выполнить", () => {
    expect(flow([run()])).toBe("");
    expect(flow([])).toBe("flowEmpty");
    expect(flow([run(), loop([])])).toBe("loopEmpty");
    expect(flow([run({ on: { ok: [NOT_CHOSEN] } })])).toBe("notChosen");
    expect(flow([loop([run()], 33)])).toBe("rules.issue.loop.rounds");
  });
  test("задание: удалено, исхода нет, поля не заполнены или лишние, срок", () => {
    expect(flow([run({ kind: "old" })])).toBe("taskGone old");
    // Задания ещё не прочитаны — не «удалено»
    expect(flow([run({ kind: "old" })], { tasks: null })).toBe("");
    expect(flow([run({ on: { rejected: [] } })])).toBe("taskOutcome Проверка rules.outcome.rejected");
    expect(flow([run({ params: {} })])).toBe("field Проверка Спецификация");
    expect(flow([run({ params: { spec: "x", old: 1 } })])).toBe("taskStale Проверка old");
    expect(flow([run({ params: { spec: 5 } })])).toBe("taskValue Проверка Спецификация");
    expect(flow([run({ timeoutSec: 2_592_001 })])).toBe("taskWait Проверка");
  });
  test("повтор в повторе и переход вне повтора: пришли с сервера — причина видна", () => {
    const deep: Partial<Tools> = { ...ref({ ...work.reference, limits: { ruleDepth: 5 } }), tasks: null };
    expect(flow([loop([run({ on: { ok: [loop([run()])] } })])], deep)).toBe("rules.issue.loop.nested");
    expect(flow([loop([run({ on: { ok: [{ control: "break" }] } })])], deep)).toBe("");
    expect(flow([run({ on: { ok: [{ control: "break" }] } })], deep)).toBe("rules.issue.control.outsideLoop");
    const after: RuleStep = { control: "loop", maxRounds: 2, steps: [run()], onExhausted: [{ control: "continue" }] };
    expect(flow([after], deep)).toBe("rules.issue.control.outsideLoop");
  });
  test("«Запустить правило» со сценарием: сервер его так не запускает", () => {
    const start: RuleStep = { source: "rule", action: "runrule", ruleId: "r2" };
    const target = (more: Partial<RuleContent>) => ({
      rules: [{ ...emptyRule("manual", "Второе"), id: "r2", allowChain: true, ...more }] as unknown as Tools["rules"],
    });
    const of = (more: Partial<RuleContent>) => problem({ start: "manual", steps: [start] }, target(more));
    expect(of({})).toBe("");
    expect(of({ start: "work" })).toBe("rules.issue.chain.work");
    expect(of({ start: "work", allowChain: false })).toBe("rules.issue.chain.work");
  });
  test("глубже предела системы — с её числом", () => {
    expect(flow([loop([run({ on: { ok: [run()] } })])])).toBe("deep 1");
  });
});
