import { beforeAll, expect, test } from "vitest";
import { branches, Fields, markdown, report, united } from "../tools/untested.mjs";

const schemas = {
  Rule: {
    type: "object",
    properties: {
      name: { type: "string" },
      note: { type: "string" },
      mode: { type: "string", enum: ["a", "b"] },
      steps: { type: "array", items: { anyOf: [{ $ref: "#/x/Wait" }, { $ref: "#/x/Ask" }] } },
      limit: { type: "object", properties: { min: { type: "integer" }, max: { type: "integer" } } },
    },
  },
  Wait: { type: "object", required: ["sec"], additionalProperties: false, properties: { sec: { type: "integer" } } },
  Ask: {
    type: "object",
    required: ["text"],
    additionalProperties: false,
    properties: { text: { type: "string" }, yes: { type: "array", items: { $ref: "#/x/Step" } } },
  },
  Step: { anyOf: [{ $ref: "#/x/Wait" }, { $ref: "#/x/Ask" }] },
};
const gaps = (...bodies: unknown[]) => {
  const fields = new Fields(schemas);
  fields.walk(
    { $ref: "#/x/Rule" },
    bodies.map((b, i) => [b, `тест ${String(i)}`]),
    "create",
  );
  return Object.fromEntries(fields.gaps().map((g: { id: string; why: string }) => [g.id, g.why]));
};

test("поле, которого не было ни в одном запросе, — пробел; объект, которого не было, — одной строкой", () => {
  expect(gaps({ name: "x", mode: "a" }, { name: "y", mode: "b" })).toEqual({
    "Rule.note": "",
    "Rule.steps": "",
    "Rule.limit": "",
  });
});
test("пустое, одно значение у трёх тестов, не все значения списка", () => {
  const same = { name: "x", note: "", mode: "a", steps: [{ sec: 1 }], limit: { min: 1 } };
  expect(gaps(same, same, same)).toMatchObject({
    "Rule.name": 'всегда "x"',
    "Rule.note": "только пустое",
    "Rule.mode": 'всегда "a"',
    "Rule.limit.max": "",
    Ask: "",
  });
  expect(gaps(same)).toMatchObject({ "Rule.mode": "нет: b" });
  expect(gaps(same)).not.toHaveProperty("Rule.name");
});
test("вариант узнаёт себя по обязательным полям, вложенный — тоже в счёт", () => {
  const out = gaps({ steps: [{ text: "Кто?", yes: [{ sec: 5 }] }] });
  expect(out).not.toHaveProperty("Wait");
  expect(out).not.toHaveProperty("Wait.sec");
  expect(out).not.toHaveProperty("Ask.yes");
});

// Настоящий контракт и встроенный сервер
const uid = "u-1";
const run = (sent: object[], status = "passed") =>
  report([{ test: "e2e/x.spec.ts", title: "т", status, sent, kinds: { [uid]: "folder" } }]);
// Первый отчёт поднимает два встроенных сервера и читает код консоли: на занятом компьютере это дольше 5 с на тест
beforeAll(() => {
  run([]);
}, 60_000);
const ids = (r: ReturnType<typeof run>, title: string) =>
  (r.sections.find((s: { title: string }) => s.title === title)?.gaps ?? []).map((g: { id: string }) => g.id);

test("запрос закрывает операцию, поле вида, команду и действие правила", () => {
  const none = run([]);
  const some = run([
    { m: "POST", p: "/schedules", b: { name: "Смена" } },
    { m: "POST", p: "/units", b: { items: [{ kind: "email", properties: { smtpHost: "a" } }] } },
    { m: "POST", p: "/kinds/server/actions/neural.listModels", b: {} },
    { m: "POST", p: "/kinds/camera/actions/probe", b: { params: { ip: "10.0.0.1" } } },
    { m: "POST", p: "/rules", b: { steps: [{ source: "ntf", action: "tg", text: "т" }] } },
  ]);
  for (const [title, id] of [
    ["Операции API", "POST /schedules"],
    ["Команды объектов", "server · neural.listModels"],
  ] as const) {
    expect(ids(none, title)).toContain(id);
    expect(ids(some, title)).not.toContain(id);
  }
  expect(ids(none, "Поля объектов")).toContain("email");
  expect(ids(some, "Поля объектов")).not.toContain("email");
  const actions = some.sections[3]?.gaps as { id: string; why: string }[];
  const tg = actions.find((g) => g.id === "ntf.tg");
  expect(tg?.why).toMatch(/^поля: /);
  expect(tg?.why).not.toContain("text");
});
test("упавший тест и ответ теста ничего не доказывают", () => {
  const sent = [{ m: "POST", p: "/schedules", b: {} }];
  expect(ids(run(sent, "failed"), "Операции API")).toContain("POST /schedules");
  const faked = run(sent.map((s) => ({ ...s, mocked: true })));
  expect(faked.sections[0]?.gaps).toContainEqual(
    expect.objectContaining({ id: "POST /schedules", why: "только с ответом теста" }),
  );
  expect(markdown(run(sent, "failed"))).toContain("Не прошли 1, их запросы не в счёте: e2e/x.spec.ts");
});

const why = (r: ReturnType<typeof run>, title: string, id: string) =>
  ((r.sections.find((s: { title: string }) => s.title === title)?.gaps ?? []) as { id: string; why: string }[]).find(
    (g) => g.id === id,
  )?.why;

test("команда без параметров — ещё пробел: называет параметры", () => {
  const r = run([{ m: "POST", p: "/kinds/camera/actions/probe", b: { params: { ip: "10.0.0.1" } } }]);
  expect(why(r, "Команды объектов", "camera · probe")).toBe("поля: port, vendor, login, password");
});
test("поле, скрытое у вида и видимое у объекта, — в счёте; списки складываются", () => {
  const camera = report([
    {
      test: "e2e/x.spec.ts",
      title: "т",
      status: "passed",
      sent: [{ m: "PATCH", p: "/units/c-1", b: { properties: { comment: "к" } } }],
      kinds: { "c-1": "camera" },
    },
  ]);
  expect(ids(camera, "Поля объектов")).toContain("camera.edgeStorage");
  expect(
    united([
      { a: { enum: ["x"] }, b: { type: "string" } },
      { a: { enum: ["y"] }, c: { type: "object", properties: { d: {} } } },
      { c: { type: "object", properties: { e: {} } } },
    ]),
  ).toEqual({
    a: { enum: ["x", "y"] },
    b: { type: "string" },
    c: { type: "object", properties: { d: {}, e: {} } },
  });
});
test("виды набора agents — в счёте; чего нет ни в одном наборе, отчёт называет", () => {
  expect(ids(run([]), "Поля объектов")).toContain("agent.pipeline");
  const r = run([{ m: "POST", p: "/units", b: { items: [{ kind: "нет.такого", properties: {} }] } }]);
  expect(r.strangers).toEqual(["нет.такого"]);
});
test("действие правила — у каждого вида своё, вид — по цели шага", () => {
  const step = (target: object) => ({ type: "unitAction", action: "disable", target, params: { minutes: 5 } });
  const rule = (target: object) => run([{ m: "POST", p: "/rules", b: { steps: [step(target)] } }]);
  const camera = rule({ include: [{ uid: "30000013-0000-4000-8000-000000000000" }] });
  expect(why(camera, "Действия правил", "camera · disable") ?? "").not.toBe("вид цели неизвестен");
  expect(why(camera, "Действия правил", "sensor · disable")).toBe("");
  expect(why(rule({ fromEvent: true }), "Действия правил", "sensor · disable")).toMatch(/^вид цели неизвестен/);
});
test("вариант шага, которого не отправляли, — пробел, а не «консоль этого не делает»", () => {
  const r = run([{ m: "POST", p: "/rules", b: { steps: [{ control: "wait", sec: 5 }] } }]);
  const abort = r.sections[4]?.gaps.find((g: { id: string }) => g.id === "RuleAbort");
  expect(abort).toMatchObject({ why: "", absent: false });
});
test("поле, которое ведёт сервер, — не пробел: контракт говорит это словами", () => {
  const f = new Fields({
    User: {
      description: "Пользователь. hasPassword и lockedUntil ведёт сервер, присланное не берётся",
      properties: {
        name: { type: "string" },
        hasPassword: { type: "boolean" },
        lockedUntil: { type: "string" },
        last: { description: "Ведёт сервер: значение из запроса он не берёт" },
        state: { description: "Только чтение. Состояние" },
        login: { description: "Логин. Новый сервер не меняет" },
      },
    },
  });
  f.walk({ $ref: "#/components/schemas/User" }, [[{ hasPassword: true }, "т"]], "x");
  expect(f.gaps().map((g: { id: string }) => g.id)).toEqual(["User.name", "User.login"]);
});
test("поле, которое открывает ветка схемы, — в счёте, даже если такого объекта в наборах нет", () => {
  const hidden = { type: "string", "x-hidden": true };
  expect(
    branches({
      properties: { a: hidden, b: hidden },
      allOf: [
        { if: {}, then: { properties: { a: { "x-hidden": false } } } },
        { if: {}, else: { properties: { c: {} } } },
      ],
    }).flatMap((x) => Object.entries(x)),
  ).toEqual([
    ["a", { type: "string", "x-hidden": false }],
    ["c", {}],
  ]);
  const camera = report([
    {
      test: "e2e/x.spec.ts",
      title: "т",
      status: "passed",
      sent: [{ m: "PATCH", p: "/units/c-1", b: { properties: { comment: "к" } } }],
      kinds: { "c-1": "camera" },
    },
  ]);
  // ssrcCheck — только у драйвера, которого нет ни у одной камеры; brightness — параметр устройства (x-dev)
  expect(ids(camera, "Поля объектов")).toEqual(expect.arrayContaining(["camera.ssrcCheck", "camera.brightness"]));
});
