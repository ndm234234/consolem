import { expect, test } from "vitest";
import { Fields, markdown, report } from "../tools/untested.mjs";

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
const ids = (r: ReturnType<typeof run>, title: string) =>
  (r.sections.find((s: { title: string }) => s.title === title)?.gaps ?? []).map((g: { id: string }) => g.id);

test("запрос закрывает операцию, поле вида, команду и действие правила", () => {
  const none = run([]);
  const some = run([
    { m: "POST", p: "/schedules", b: { name: "Смена" } },
    { m: "POST", p: "/units", b: { items: [{ kind: "email", properties: { smtpHost: "a" } }] } },
    { m: "POST", p: `/units/${uid}/actions/x`, b: {} },
    { m: "POST", p: "/kinds/camera/actions/probe", b: { params: {} } },
    { m: "POST", p: "/rules", b: { steps: [{ source: "ntf", action: "tg", text: "т" }] } },
  ]);
  for (const [title, id] of [
    ["Операции API", "POST /schedules"],
    ["Команды объектов", "camera · probe"],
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
