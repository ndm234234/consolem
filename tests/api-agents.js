/* Тесты API на системе без VMS: оркестратор агентов (api/fixtures/agents.json). Идут и на других наборах, где есть виды агентов,
   на остальных пропускаются: им нужны виды agent.* (kind:agent.agent). Проверяют механизм: правила и их запуск, операции над
   объектами, перенос, удаление, дерево, журнал, вопросы оператору, окна обслуживания, команда вида. Виды и объекты берут из
   самой системы (GET /kinds, GET /units), а не из кодов VMS. */
(() => {
  ApiTest.fileLayer("mechanism");
  const { test, makeEnv, assert, FX, key } = ApiTest;
  const AGENT = "kind:agent.agent", STEP = "kind:agent.step", PIPE = "kind:agent.pipeline", MODEL = "kind:agent.model";
  const U = (uid) => `/units/${uid}`;
  const etag = (r) => ({ "If-Match": `"${r.version}"` });
  const CONTENT = ["name", "enabled", "logOnly", "logOnlySince", "start", "runMode", "operatorMenu", "ratePerMinute", "windowSec", "runAt", "repeat",
    "triggers", "conditions", "steps", "owner", "purpose", "serverId", "runAsRoleId", "allowChain"];
  const body = (r, over) => Object.assign(Object.fromEntries(CONTENT.map((k) => [k, JSON.parse(JSON.stringify(r[k]))])), over || {});
  const agentRule = () => FX.rules.find((r) => r.triggers.some((t) => (t.kinds || []).includes("agent.agent")));
  const target = (uid) => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
  const failed = (env, uid) => env.call("POST", "/test/events", { type: "unit.event", deviceId: uid, eventId: "failed", match: {} });
  const ofKind = async (env, kind) => (await env.list(`/units?kind=${kind}&limit=1000`));

  test("Агенты: правило — создать, сохранить, версии, группой, порядок, пробный запуск", async () => {
    const env = await makeEnv();
    const r1 = agentRule();
    const agent = (await ofKind(env, "agent.agent"))[0];
    const made = await env.call("POST", "/rules", body(r1, { name: "Агент упал — запомнить" }));
    assert.status(made, 201);
    const r2 = made.body;
    assert.eq((await env.list(`/rules/${r2.id}/versions`)).map((v) => v.number), [1], "первая версия истории");
    const put = await env.ok("PUT", `/rules/${r1.id}`, body(r1, { name: "Агент упал — запустить снова" }), etag(r1));
    assert.ok(put.version !== r1.version && put.name === "Агент упал — запустить снова", "версия новая");
    assert.status(await env.call("PUT", `/rules/${r1.id}`, body(r1), etag(r1)), 412, "VERSION_MISMATCH", "чужая версия");
    assert.ok((await env.list(`/rules/${r1.id}/versions`)).length >= 1, "в истории есть версия");
    const up = await env.ok("POST", "/rules/update", { idempotencyKey: key(), items: [
      { ruleId: r1.id, version: put.version, set: { enabled: false } },
      { ruleId: r2.id, version: "stale", set: { enabled: false } },
    ] });
    assert.eq([up.done.map((r) => r.id), up.failed.map((x) => x.code)], [[r1.id], ["VERSION_MISMATCH"]], "частичный успех");
    const ord = await env.ok("POST", "/rules/reorder", { items: [{ ruleId: r1.id, version: up.done[0].version, order: 2 }, { ruleId: r2.id, version: r2.version, order: 1 }] });
    assert.eq(ord.items.map((r) => r.order), [2, 1], "новый порядок");
    const f = await env.ok("POST", "/rules/test", { ruleId: r1.id, rule: body(r1), events: [{ source: "unit", event: "failed", match: {}, deviceId: agent.uid }], at: null, branches: {}, log: false });
    assert.eq(f.by, "test", "пробный запуск");
  }, { needs: [AGENT, "createRule", "putRule", "listRuleVersions", "updateRules", "reorderRules", "testRule"] });

  test("Агенты: событие failed запускает правило, повтор неудачных — нечего повторять", async () => {
    const env = await makeEnv();
    const r1 = agentRule();
    const agent = (await ofKind(env, "agent.agent"))[0];
    // Режим по расписанию зависит от часа прогона (у agents «Рабочее время» в будни 08:00–20:00 выключает это правило):
    // на час теста — вручную «Обычная работа» (modeId null), она правил не выключает
    await env.ok("POST", "/modes/current", { modeId: null, until: new Date(env.now + 3600e3).toISOString() });
    assert.status(await failed(env, agent.uid), 200);
    const fire = await env.until(async () => (await env.list(`/rules/${r1.id}/fires`))[0], "запуск правила");
    assert.eq([fire.result, fire.steps.filter((s) => s.action).length], ["ok", 1], "действие start выполнено");
    assert.status(await env.call("POST", `/rules/${r1.id}/fires/${fire.id}/retry`, { idempotencyKey: key() }), 409, "NOT_RUNNABLE", "нечего повторять");
    assert.status(await env.call("POST", "/test/stream-elsewhere"), 204);
  }, { needs: [AGENT, "retryRuleFire", "listRuleFires", "testEvent", "testStreamElsewhere", "setModeCurrent"] });

  test("Агенты: вопрос оператору — запуск ждёт, ответ «да» открывает ветку", async () => {
    const env = await makeEnv();
    const r1 = agentRule();
    const role = FX.access.roles.find((r) => r.global.unr);
    const agent = (await ofKind(env, "agent.agent"))[0];
    const step = { type: "unitAction", action: "check", target: target(agent.uid), params: {} };
    const ask = { control: "ask", text: "Проверить агента?", roleId: role.id, sec: 60, default: "no", yes: [step], no: [] };
    const made = await env.ok("POST", "/rules", body(r1, { name: "Спросить перед проверкой", start: "manual", runMode: "manual", triggers: [], steps: [ask] }));
    const run = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: key() });
    assert.eq(run.result, "waiting", "запуск ждёт ответа");
    const [p, ...rest] = await env.list("/rule-prompts");
    assert.eq([rest.length, p.ruleId, p.canAnswer], [0, made.id, true], "один вопрос");
    assert.status(await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 202);
    const now = (await env.list(`/rules/${made.id}/fires`)).find((x) => x.id === run.id);
    assert.eq(now.steps.filter((s) => s.action).length, 1, "ветка «да» выполнена");
  }, { needs: [AGENT, "createRule", "listRulePrompts", "answerRulePrompt", "runRule", "listRuleFires"] });

  test("Агенты: окно обслуживания — создать вместе со своим расписанием, сохранить, удалить", async () => {
    const env = await makeEnv();
    const r1 = agentRule();
    const sc = JSON.parse(JSON.stringify(FX.schedules[0]));
    ["id", "version", "builtin"].forEach((k) => delete sc[k]);
    sc.owner = null;
    const res = await env.call("POST", "/maintenance-windows", { name: "Ночная проверка", enabled: true, ruleIds: [r1.id], schedule: sc });
    assert.status(res, 201);
    const { window: w, schedule } = res.body;
    assert.eq([w.scheduleId, schedule.owner], [schedule.id, { kind: "maintenanceWindow", id: w.id }], "расписание окна");
    assert.eq((await env.ok("GET", `/maintenance-windows/${w.id}`)).name, "Ночная проверка", "по id");
    assert.eq((await env.list("/maintenance-windows")).length, FX.maintenanceWindows.length + 1, "в списке");
    const put = await env.ok("PUT", `/maintenance-windows/${w.id}`, { name: "Ночная проверка", scheduleId: w.scheduleId, ruleIds: null, enabled: false }, etag(w));
    assert.eq([put.ruleIds, put.enabled], [null, false], "все правила, выключено");
    assert.status(await env.call("DELETE", `/maintenance-windows/${w.id}`, undefined, etag(put)), 204);
  }, { needs: [AGENT, "listMaintenanceWindows", "createMaintenanceWindow", "getMaintenanceWindow", "putMaintenanceWindow", "deleteMaintenanceWindow"] });

  test("Агенты: операция над объектами — создать, читать, пауза, продолжить, отменить, повторить неудачные, откатить, вернуть", async () => {
    const env = await makeEnv();
    const units = [...(await ofKind(env, "agent.agent")), ...(await ofKind(env, "agent.model")), ...(await ofKind(env, "agent.tool"))];
    const rename = (u) => ({ uid: u.uid, patch: { name: `${u.name} 2` } });
    const plan = (list, extra) => Object.assign({ idempotencyKey: key(), items: list.map(rename), expectedVersions: Object.fromEntries(list.map((u) => [u.uid, u.version])) }, extra);
    // Пауза и отмена: шагов много, часы стоят — операция не успевает кончиться
    const long = await env.ok("POST", "/operations", plan(units));
    assert.eq((await env.ok("GET", `/operations/${long.id}`)).total, units.length, "операция читается");
    if (env.frozen) await env.advance(1);
    assert.eq((await env.ok("POST", `/operations/${long.id}/pause`)).state, "paused", "пауза");
    assert.status(await env.call("POST", `/operations/${long.id}/pause`), 409, "BUSY", "уже на паузе");
    assert.eq((await env.ok("POST", `/operations/${long.id}/resume`)).state, "running", "продолжить");
    const cancelled = await env.ok("POST", `/operations/${long.id}/cancel`);
    assert.eq(cancelled.state, "done", "отменена");
    // Откат и повтор: переименование двух агентов
    const fresh = await Promise.all(units.slice(0, 2).map((u) => env.ok("GET", U(u.uid))));
    const op = await env.runOperation(plan(fresh));
    assert.eq([op.ok, op.failed], [2, 0], "выполнено");
    const back = await env.finished((await env.ok("POST", `/operations/${op.id}/revert`)).id);
    assert.eq(back.items.map((x) => x.state), ["ok", "ok"], "отменено");
    assert.eq((await env.ok("GET", U(fresh[0].uid))).name, fresh[0].name, "имя вернулось");
    const redo = await env.finished((await env.ok("POST", `/operations/${op.id}/redo`)).id);
    assert.eq(redo.items.map((x) => x.state), ["ok", "ok"], "повторено");
    // Неудачный шаг: шаг конвейера не уходит в корень (родитель — только конвейер)
    const step = (await ofKind(env, "agent.step"))[0];
    const bad = await env.runOperation({ idempotencyKey: key(), items: [{ uid: step.uid, move: null }], expectedVersions: { [step.uid]: step.version } });
    assert.eq(bad.items.map((x) => x.state), ["fail"], "шаг не выполнен");
    const again = await env.call("POST", `/operations/${bad.id}/retry-failed`);
    assert.status(again, 202);
    assert.eq(again.body.retryOf, bad.id, "повтор только неудачных");
  }, { needs: [AGENT, STEP, "createOperation", "getOperation", "pauseOperation", "resumeOperation", "cancelOperation", "retryFailedOperation", "revertOperation", "redoOperation"] });

  test("Агенты: объекты — проверка без записи, перенос шага, команда вида, удаление одиночное и группой, подсказки и схема", async () => {
    const env = await makeEnv();
    const [p1, p2] = await ofKind(env, "agent.pipeline");
    const step = (await env.list(`/units?parentId=${p1.uid}`))[0];
    // validate не пишет
    const v = await env.ok("POST", "/units/validate", { items: [
      { uid: step.uid, patch: { properties: { order: 0 } } },
      { uid: step.uid, patch: { name: "Только проверка" } },
      { create: { kind: "agent.step", parentId: p1.uid, properties: {} } },
    ] });
    assert.eq(v.items.map((x) => [x.index, x.ok]), [[0, false], [1, true], [2, false]], "итог по строкам");
    assert.eq(v.items[0].errors[0].field, "/properties/order", "порядок меньше 1");
    assert.eq((await env.ok("GET", U(step.uid))).name, step.name, "имя не изменилось");
    // перенос шага в другой конвейер и обратно; без If-Match — 428
    assert.status(await env.call("POST", `/units/${step.uid}/move`, { parentId: p2.uid }), 428, "PRECONDITION_REQUIRED");
    const moved = await env.call("POST", `/units/${step.uid}/move`, { parentId: p2.uid }, { "If-Match": await env.etag(U(step.uid)) });
    assert.status(moved, 200);
    assert.eq(moved.body.parentId, p2.uid, "шаг в другом конвейере");
    const back = await env.call("POST", `/units/${step.uid}/move`, { parentId: p1.uid }, { "If-Match": moved.headers.etag });
    assert.eq(back.body.parentId, p1.uid, "обратно");
    // у вида без move перенос — 422 NOT_SUPPORTED
    assert.status(await env.call("POST", `/units/${p1.uid}/move`, { parentId: null }, { "If-Match": await env.etag(U(p1.uid)) }), 422, "NOT_SUPPORTED");
    // команда вида без объекта
    const kindRun = await env.ok("POST", "/kinds/agent.agent/actions/check", { params: {} });
    assert.eq(typeof kindRun.result.ok, "boolean", "результат команды вида");
    assert.status(await env.call("POST", "/kinds/agent.agent/actions/нет", { params: {} }), 404, "NOT_FOUND");
    // что можно создать, схема, страница настройки
    const creatable = await env.ok("GET", `/units/${p1.uid}/creatable`);
    assert.ok(JSON.stringify(creatable).includes("agent.step"), "под конвейером создаётся шаг");
    assert.status(await env.call("GET", `/units/${p1.uid}/schema`), 422, "NOT_SUPPORTED", "схема одна на вид");
    assert.status(await env.call("POST", `/units/${p1.uid}/setup-ui`, {}), 404, "NOT_FOUND", "страницы настройки нет");
    // дерево: цепочка агента в папке — от области через папку
    const agent = (await ofKind(env, "agent.agent")).find((u) => (u.folders || []).length);
    const paths = await env.ok("GET", `/tree/paths?layout=folders&ids=${agent.uid}`);
    assert.eq(paths.items[0].chains[0].map((x) => x.kind), ["domain", "folder", "agent.agent"], "цепочка: область, папка, агент");
    // удаление: одиночное и группой, версия обязательна
    const tools = await ofKind(env, "agent.tool");
    assert.status(await env.call("DELETE", U(tools[0].uid)), 428, "PRECONDITION_REQUIRED");
    assert.status(await env.call("DELETE", U(tools[0].uid), undefined, { "If-Match": await env.etag(U(tools[0].uid)) }), 204);
    assert.status(await env.call("GET", U(tools[0].uid)), 404, "NOT_FOUND");
    const gone = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: tools.slice(1).map((t) => ({ id: t.uid, version: t.version })) });
    assert.eq(gone.done.length, 2, "группой удалены два инструмента");
  }, { needs: [AGENT, STEP, PIPE, "validateUnits", "moveUnit", "runKindAction", "getCreatable", "getUnitSchema", "openUnitSetupUi", "getTreePaths", "deleteUnit", "deleteObjects", "layout:folders"] });

  // Удаление снимает ссылки x-ref на удалённое (refsCleanup): объект со снятой ссылкой меняет место в раскладке by: ref —
  // tree.changed несёт и его новое место (здесь — группа «без модели», а не область, где лежала модель)
  test("Агенты: удалили модель — у агента снята ссылка, tree.changed по его новому месту в раскладке по ссылке", async () => {
    const L = "agent.models";
    const kinds = await ApiTest.makeEnv().then((e) => e.ok("GET", "/kinds"));
    const lay = kinds.layouts.find((l) => l.id === L);
    const place = lay.place.map((r) => (r.by === "area" && r.what && r.what.kinds && r.what.kinds.includes("agent.agent") ? { what: r.what, by: "group", group: "nomodel" } : r));
    const layouts = kinds.layouts.map((l) => (l.id === L ? Object.assign({}, l, { place, groups: [{ id: "nomodel", label: { key: "layout.test.nomodel", text: "Без модели", lang: "ru" } }] }) : l));
    const env = await makeEnv({ fixturePatch: { layouts } });
    const agents = await env.pages("/units?kind=agent.agent&limit=1000");
    const models = await env.pages("/units?kind=agent.model&limit=1000");
    const m = models.find((x) => agents.some((a) => a.properties.modelId === x.uid));
    assert.ok(m, "модель с агентом");
    const ag = agents.find((a) => a.properties.modelId === m.uid);
    const seen = [];
    const stop = ApiTest.subscribeForTest((x) => seen.push(x), []);
    await ApiTest.settle();
    assert.status(await env.call("DELETE", U(m.uid), undefined, etag(m)), 204, null, "модель удалена");
    await env.wait(1);
    await env.ok("GET", "/me");
    await ApiTest.settle();
    stop();
    assert.eq((await env.ok("GET", U(ag.uid))).properties.modelId, null, "ссылка агента снята");
    const at = new Set(seen.filter((x) => x.type === "tree.changed" && x.layout === L).flatMap((x) => x.parentIds));
    assert.ok(at.has(`nomodel:${ag.domainId}`), `tree.changed ${L}: новое место агента — ${[...at].join(", ")}`);
  }, { needs: [AGENT, MODEL, "listKinds", "deleteUnit", "getTreeChildren"] });

  /* ----- Сценарии задач (0.85.0): core.task/1, core.step/1, core.work/1 ----- */
  const WORK = { needs: ["kind:work.run", "kind:work.task", "kind:work.step", "createUnits", "getUnit", "listRuleFires", "testEvent"] };
  const scenario = () => FX.rules.find((r) => r.start === "work");
  const taskOf = () => FX.units.find((u) => u.kind === "work.task" && u.properties.scenarioId === scenario().id);
  const stepOf = (code) => FX.units.find((u) => u.kind === "work.step" && u.properties.code === code);
  const obs = (u) => u.status.observed;
  const newWork = (env, params, task) => env.call("POST", "/units", { items: [{ kind: "work.run", domainId: taskOf().domainId, name: "Правка", properties: { kind: (task || taskOf()).uid, params: params || { subject: "Спецификация" } } }], idempotencyKey: key() });
  const made = (r) => { assert.status(r, 200); assert.eq(r.body.failed, [], "работа создана"); return r.body.done[0].units[0].uid; };
  const startWork = async (env) => {
    const r = await newWork(env);
    const uid = made(r);
    return { uid, fire: async () => (await env.list(`/rules/${scenario().id}/fires?workId=${uid}`))[0], root: () => env.ok("GET", U(uid)) };
  };
  // Исход дочерней работы, на которой стоит запуск
  const outcome = async (env, w, value) => {
    const s = (await w.fire()).steps.find((x) => x.state === "waiting" && x.deviceId);
    assert.status(await env.call("POST", "/test/events", { type: "work.outcome", deviceId: s.deviceId, outcome: value }), 200, undefined, `исход ${value}`);
    return s.deviceId;
  };
  const RULE = ["createRule", "putRule"];
  const workRule = (steps, over) => body(scenario(), Object.assign({ name: "Другой сценарий", steps }, over));
  const issueOf = async (env, steps, over) => {
    const r = await env.call("POST", "/rules", workRule(steps, over));
    assert.status(r, 422, "RULE_INVALID");
    return r.body.params.issue.code;
  };

  test("Сценарий задачи (0.85.0): корневая работа запускает сценарий, доработка идёт раундами, break кончает цикл", async () => {
    const env = await makeEnv();
    const w = await startWork(env);
    let f = await w.fire();
    assert.eq([f.by, f.workId, f.result, obs(await w.root()).state], ["work", w.uid, "waiting", "running"], "запуск стоит на первом шаге");
    const child = await env.ok("GET", U(f.steps[0].deviceId));
    assert.eq([child.parentId, child.properties.kind, obs(child).state], [w.uid, stepOf("agt.write").uid, "running"], "дочерняя работа под корневой");
    await outcome(env, w, "ok");
    f = await w.fire();
    assert.eq([f.round, f.maxRounds], [1, 3], "первый раунд проверки");
    await outcome(env, w, "rejected");
    assert.eq((await w.fire()).steps.find((s) => s.state === "waiting" && s.deviceId).path, "1.steps.0.rejected.0", "доработка — в ветке rejected");
    await outcome(env, w, "ok");
    assert.eq((await w.fire()).round, 2, "второй раунд");
    await outcome(env, w, "stagnation");
    await outcome(env, w, "ok");
    assert.eq((await w.fire()).round, 3, "continue — третий раунд");
    assert.eq((await env.list(`/rules/${scenario().id}/fires?active=true`)).map((x) => x.workId), [w.uid], "идущие");
    await outcome(env, w, "ok");
    f = await w.fire();
    assert.eq([f.result, "round" in f], ["ok", false], "break — сценарий закончен");
    const judged = f.steps.filter((s) => s.path === "1.steps.0");
    assert.eq(judged.map((s) => [s.round, s.note.params.outcome]), [[1, "rejected"], [2, "stagnation"], [3, "ok"]], "исходы раундов");
    assert.eq([obs(await w.root()).state, obs(await w.root()).outcome], ["done", "ok"], "корневая работа закончена");
    assert.eq((await env.list(`/units?parentId=${w.uid}&limit=100`)).length, 6, "дочерние работы — по одной на шаг");
    assert.eq((await env.list(`/rules/${scenario().id}/fires?active=true`)).length, 0, "идущих нет");
  }, WORK);

  test("Сценарий задачи (0.85.0): раунды кончились — onExhausted; исход без ветки — ошибка сценария", async () => {
    const env = await makeEnv();
    const w = await startWork(env);
    await outcome(env, w, "ok");
    for (let n = 0; n < 3; n++) { await outcome(env, w, "rejected"); await outcome(env, w, "ok"); }
    const f = await w.fire();
    assert.eq(f.steps.find((s) => s.state === "waiting" && s.deviceId).path, "1.onExhausted.0", "шаг после всех раундов");
    assert.ok(!("round" in f), "цикл пройден — раунда нет");
    await outcome(env, w, "failed");
    const end = await w.fire();
    assert.eq([end.result, end.steps[end.steps.length - 1].reason.code], ["fail", "runWork.noBranch"], "ветки failed нет");
    assert.eq(obs(await w.root()).outcome, "failed", "корневая — failed");
  }, WORK);

  test("Сценарий задачи (0.85.0): срок шага — failed с причиной, отмена шага и отмена корневой работы", async () => {
    const env = await makeEnv();
    const w = await startWork(env);
    await env.advance(3601);
    let f = await w.fire();
    assert.eq([f.result, f.steps[0].reason], ["fail", { code: "work.timeout", params: { sec: 3600 } }], "срок шага вышел");
    const c = await startWork(env), child = (await c.fire()).steps[0].deviceId;
    await env.ok("POST", `${U(child)}/actions/cancel`, {});
    f = await c.fire();
    assert.eq([f.result, f.steps[0].reason.code, obs(await env.ok("GET", U(child))).state], ["fail", "work.cancelled", "cancelled"], "шаг отменил человек");
    const d = await startWork(env), last = (await d.fire()).steps[0].deviceId;
    await env.ok("POST", `${U(d.uid)}/actions/cancel`, {});
    assert.eq([(await d.fire()).result, obs(await d.root()).state, obs(await env.ok("GET", U(last))).state], ["cancelled", "cancelled", "cancelled"], "корневая снимает всё");
    assert.status(await env.call("POST", "/test/events", { type: "work.outcome", deviceId: last, outcome: "ok" }), 409, "NOT_RUNNABLE", "поздний исход");
  }, { needs: [...WORK.needs, "runUnitAction", "testClock"] });

  test("Сценарий задачи (0.85.0): правка сценария идущую работу не снимает, «Запустить» не работает", async () => {
    const env = await makeEnv();
    const w = await startWork(env), r = await env.ok("GET", `/rules/${scenario().id}`);
    await env.ok("PUT", `/rules/${r.id}`, body(r, { steps: [{ control: "runWork", kind: stepOf("agt.triage").uid }] }), etag(r));
    await outcome(env, w, "ok");
    assert.eq([(await w.fire()).result, (await w.fire()).round], ["waiting", 1], "работа идёт по прежней версии");
    const next = await startWork(env);
    await outcome(env, next, "ok");
    assert.eq((await next.fire()).result, "ok", "новая — по новой");
    const run = await env.call("POST", `/rules/${r.id}/run`, { idempotencyKey: key() });
    assert.status(run, 409, "NOT_RUNNABLE");
    assert.eq(run.body.params.reason.code, "rule.needsWork", "нужна работа");
  }, { needs: [...WORK.needs, "putRule", "runRule"] });

  test("Сценарий задачи (0.85.0): проверка шагов — исходы, параметры, цикл, глубина", async () => {
    const env = await makeEnv();
    const judge = stepOf("agt.judge").uid, write = stepOf("agt.write").uid, go = (o) => Object.assign({ control: "runWork", kind: judge }, o);
    const loop = (steps, o) => Object.assign({ control: "loop", maxRounds: 2, steps }, o);
    assert.eq(await issueOf(env, [go({ kind: "нет" })]), "control.noWork", "шага нет");
    assert.eq(await issueOf(env, [go({ kind: write, on: { rejected: [] } })]), "control.on", "исхода нет у шага");
    assert.eq(await issueOf(env, [go({ params: { level: 9 } })]), "control.params", "параметр вне предела");
    assert.eq(await issueOf(env, [go({ params: { other: 1 } })]), "control.params", "незнакомый параметр");
    assert.eq(await issueOf(env, [go(), { control: "break" }]), "control.outsideLoop", "break вне цикла");
    assert.eq(await issueOf(env, [loop([loop([go()])])]), "loop.nested", "цикл в цикле");
    assert.eq(await issueOf(env, [loop([go()], { maxRounds: 0 })]), "loop.rounds", "предел раундов");
    assert.eq(await issueOf(env, [go(), loop([])]), "loop.empty", "пустое тело");
    assert.eq(await issueOf(env, [go(), { control: "break" }], { start: "manual" }), "control.workOnly", "цикл — только у start: work");
    const max = (await env.ok("GET", "/reference")).limits.ruleDepth;
    let deep = go();
    for (let n = 0; n < max; n++) deep = go({ on: { ok: [deep] } });
    assert.status(await env.call("POST", "/rules", workRule([deep])), 201, undefined, `глубина ${max}`);
    assert.eq(await issueOf(env, [go({ on: { ok: [deep] } })]), "rule.tooDeep", "глубже предела");
  }, { needs: [...WORK.needs, "createRule", "getReference"] });

  test("Сценарий задачи (0.85.0): задача — сценарий свой и только с work, параметры работы по paramsSchema, дочернюю руками не создать", async () => {
    const env = await makeEnv();
    const free = FX.units.find((u) => u.kind === "work.task" && !u.properties.scenarioId);
    const set = (id) => env.call("PATCH", U(free.uid), { properties: { scenarioId: id } }, etag(free));
    const taken = await set(scenario().id);
    assert.status(taken, 422, "VALIDATION_FAILED");
    assert.eq([taken.body.field, taken.body.params.reason], ["/properties/scenarioId", "taken"], "сценарий занят");
    assert.eq((await set(agentRule().id)).body.params.reason, "notWork", "правило по событию");
    assert.eq((await set("70000009-0000-4000-8000-000000000000")).body.params.reason, "noRule", "правила нет");
    const bad = await newWork(env, { strict: true });
    assert.ok(JSON.stringify(bad.body).includes("/properties/params"), "обязательный предмет не задан");
    const idle = await newWork(env, {}, free), uid = made(idle);
    assert.eq(obs(await env.ok("GET", U(uid))).state, "queued", "сценария нет — работа ждёт");
    const hand = await env.call("POST", "/units", { items: [{ kind: "work.run", parentId: uid, name: "Шаг", properties: { kind: stepOf("agt.write").uid } }], idempotencyKey: key() });
    assert.ok(JSON.stringify(hand.body).includes("NOT_SUPPORTED"), "дочернюю создаёт только сервер");
  }, { needs: [...WORK.needs, "patchUnit"] });

  test("Сценарий задачи (0.85.0): IN_USE — шаг в сценарии, сценарий задачи, объект по ссылке refuse; usedBy", async () => {
    const env = await makeEnv();
    const s = await env.ok("GET", U(stepOf("agt.write").uid)), r = await env.ok("GET", `/rules/${scenario().id}`);
    assert.eq(obs(s).usedBy, [taskOf().uid], "где используется");
    const del = await env.call("DELETE", U(s.uid), undefined, etag(s));
    assert.status(del, 409, "IN_USE");
    assert.eq(del.body.params.usedBy, [{ kind: "rule", id: r.id, name: r.name }], "кто держит шаг");
    const put = await env.call("PUT", `/rules/${r.id}`, body(r, { start: "manual", steps: [], enabled: false }), etag(r));
    assert.status(put, 409, "IN_USE");
    assert.eq(put.body.params.usedBy.map((x) => x.id), [taskOf().uid], "кто держит сценарий");
    const gone = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: r.id, version: r.version }] });
    assert.eq(gone.failed, [{ id: r.id, code: "IN_USE" }], "и группой не удалить");
    const p = await env.ok("GET", U(s.properties.packageId));
    const held = await env.call("DELETE", U(p.uid), undefined, etag(p));
    assert.status(held, 409, "IN_USE");
    assert.eq(held.body.params.usedBy.map((x) => x.id), [s.uid], "пакет держит шаг");
    const free = await env.ok("PATCH", U(s.uid), { properties: { packageId: null } }, etag(s));
    assert.ok(free.version !== s.version, "ссылку сняли");
    assert.status(await env.call("DELETE", U(p.uid), undefined, etag(p)), 204);
  }, { needs: [...WORK.needs, "patchUnit", "deleteUnit", "deleteObjects", "putRule", "kind:agent.package"] });

  test("Сценарий задачи (0.85.0): шаг удалили, пока он выполняется, — исход дочерней работы принимают", async () => {
    const env = await makeEnv();
    const w = await startWork(env), r = await env.ok("GET", `/rules/${scenario().id}`), s = await env.ok("GET", U(stepOf("agt.write").uid));
    await env.ok("PUT", `/rules/${r.id}`, body(r, { steps: [{ control: "runWork", kind: stepOf("agt.triage").uid }] }), etag(r));
    assert.status(await env.call("DELETE", U(s.uid), undefined, etag(s)), 204, undefined, "шаг больше никто не держит");
    const uid = await outcome(env, w, "ok");
    assert.eq(obs(await env.ok("GET", U(uid))).outcome, "ok", "исход записан");
    assert.ok(!(await w.fire()).steps.some((x) => x.state === "waiting" && x.deviceId === uid), "сценарий эту работу больше не ждёт");
    assert.status(await env.call("POST", "/test/events", { type: "work.outcome", deviceId: w.uid, outcome: "ok" }), 422, "NOT_SUPPORTED", "корневой работе сценария исход не сообщают");
  }, { needs: [...WORK.needs, "putRule", "deleteUnit"] });

  test("Пробный запуск сценария задачи (0.85.0): исходы — в branches, раунд — через @, работ не создаёт", async () => {
    const env = await makeEnv();
    const r = scenario(), n = (await ofKind(env, "work.run")).length;
    const f = await env.ok("POST", "/rules/test", { ruleId: r.id, rule: body(r), events: [], at: null, branches: { "1.steps.0@1": "rejected" }, log: false });
    assert.eq(f.steps.filter((s) => s.path === "1.steps.0").map((s) => s.note.params.outcome), ["rejected", "ok"], "второй раунд — ok");
    assert.eq((await ofKind(env, "work.run")).length, n, "работ не прибавилось");
  }, { needs: [...WORK.needs, "testRule"] });

  /* ----- runWork обычного правила: правило создаёт корневую работу по шагу и не ждёт её ----- */
  const starts = () => (FX.reference.ruleControls.find((c) => c.control === "runWork") || {}).starts || ["work"];
  const roots = async (env) => (await ofKind(env, "work.run")).filter((u) => !u.parentId);
  const firesOf = (env, ruleId) => env.list(`/rules/${ruleId}/fires`);
  const addRule = (env, steps, over) => env.ok("POST", "/rules", workRule(steps, Object.assign({ start: "manual" }, over)));
  const runNow = (env, r) => env.ok("POST", `/rules/${r.id}/run`, { idempotencyKey: key() });
  const tell = async (env, uid, outcome) => assert.status(await env.call("POST", "/test/events", { type: "work.outcome", deviceId: uid, outcome }), 200, undefined, `исход ${outcome}`);

  test("Задание в обычном правиле: по событию, правило не ждёт конца, срок — всей работы", async () => {
    const env = await makeEnv();
    const r = await env.ok("GET", `/rules/${agentRule().id}`), before = (await roots(env)).map((u) => u.uid), write = stepOf("agt.write").uid;
    await env.ok("PUT", `/rules/${r.id}`, body(r, { steps: [{ control: "runWork", kind: write, timeoutSec: 600 }] }), etag(r));
    const agent = FX.units.find((u) => u.kind === "agent.agent");
    // Режим «Рабочее время» выключает правило по часам: на час теста — «Обычная работа»
    await env.ok("POST", "/modes/current", { modeId: null, until: new Date(env.now + 3600e3).toISOString() });
    assert.status(await env.call("POST", "/test/events", { type: "unit.event", deviceId: agent.uid, eventId: "failed" }), 200);
    const f = (await firesOf(env, r.id))[0], s = f.steps[0];
    assert.eq([f.result, s.state, (s.note || {}).code, f.checks.filter((c) => !c.ok)], ["ok", "ok", "runWork.started", []], "правило закончено");
    const w = await env.ok("GET", U(s.deviceId));
    assert.ok(!before.includes(w.uid), "работа новая");
    assert.eq([w.parentId, w.properties.kind, obs(w).state], [null, write, "running"], "корневая работа по шагу");
    await env.advance(601);
    const end = obs(await env.ok("GET", U(w.uid)));
    assert.eq([end.outcome, end.reason], ["failed", { code: "work.timeout", params: { sec: 600 } }], "срок вышел");
    assert.eq((await firesOf(env, r.id))[0].result, "ok", "итог правила прежний");
  }, { needs: [...WORK.needs, "putRule", "testClock", "setModeCurrent"] });

  test("Задание в обычном правиле: исход и отмена работы, «Только журнал», проверка и неполные параметры работ не создают", async () => {
    const env = await makeEnv();
    const write = stepOf("agt.write").uid, judge = stepOf("agt.judge"), step = { control: "runWork", kind: write };
    const r = await addRule(env, [step]), n = (await roots(env)).length;
    const uid = (await runNow(env, r)).steps[0].deviceId;
    await tell(env, uid, "ok");
    const w = obs(await env.ok("GET", U(uid)));
    assert.eq([w.state, w.outcome], ["done", "ok"], "исход сообщил исполнитель");
    const second = (await runNow(env, r)).steps[0].deviceId;
    await env.ok("POST", `${U(second)}/actions/cancel`, { idempotencyKey: key() });
    assert.eq(obs(await env.ok("GET", U(second))).state, "cancelled", "работу отменили");
    const log = await runNow(env, await addRule(env, [step], { logOnly: true, name: "Журнал" }));
    assert.eq([log.result, log.steps[0].state, log.steps[0].deviceId], ["watch", "would", null], "только журнал");
    await env.ok("POST", "/rules/test", { ruleId: r.id, rule: body(r), events: [], at: null, branches: {}, log: false });
    assert.eq((await roots(env)).length, n + 2, "работ две");
    const late = await addRule(env, [{ control: "runWork", kind: judge.uid }, step], { name: "Поле стало обязательным" });
    await env.ok("PATCH", U(judge.uid), { properties: { paramsSchema: { type: "object", required: ["why"], properties: { why: { type: "string" } } } } }, etag(judge));
    const bad = await env.call("POST", `/rules/${late.id}/run`, { idempotencyKey: key() });
    assert.status(bad, 409, "NOT_RUNNABLE", "без обязательного поля правило не запустить");
    assert.eq((await roots(env)).length, n + 2, "и работ не прибавилось");
  }, { needs: [...WORK.needs, "createRule", "runRule", "testRule", "patchUnit"] });

  test("Задание в обычном правиле: после вопроса оператору работа не создаётся второй раз", async () => {
    const env = await makeEnv();
    const step = { control: "runWork", kind: stepOf("agt.write").uid }, roleId = FX.access.roles[0].id;
    const r = await addRule(env, [step, { control: "ask", text: "Ещё?", roleId, sec: 60, default: "no", yes: [step], no: [] }]);
    const n = (await roots(env)).length, f = await runNow(env, r);
    const prompt = (await env.list("/rule-prompts")).find((p) => p.fireId === f.id);
    await env.ok("POST", `/rule-prompts/${prompt.id}/answer`, { answer: "yes" });
    const end = (await firesOf(env, r.id))[0];
    assert.eq([end.result, (await roots(env)).length], ["ok", n + 2], "две работы");
    assert.eq(end.steps[0].deviceId, f.steps[0].deviceId, "первая — та же");
  }, { needs: [...WORK.needs, "createRule", "runRule", "listRulePrompts", "answerRulePrompt"] });

  test("Задание в обычном правиле: веток нет, задача не годится, шаг удалить нельзя; 0.86.0 и 0.87.0 сняты", async () => {
    const env = await makeEnv();
    const write = stepOf("agt.write"), step = { control: "runWork", kind: write.uid }, plain = { start: "manual" };
    assert.ok(starts().includes("manual"), "система объявила ручной запуск");
    assert.eq(await issueOf(env, [Object.assign({ on: { ok: [] } }, step)], plain), "control.noWait", "веток нет");
    assert.eq(await issueOf(env, [{ control: "runWork", kind: taskOf().uid }], plain), "control.noWork", "сценарий из правила не запустить");
    assert.eq(await issueOf(env, [{ control: "runWork", kind: taskOf().uid }]), "control.noWork", "и из сценария");
    assert.status(await env.call("POST", "/rules", workRule([Object.assign({ paramsFrom: {} }, step)], plain)), 422, undefined, "paramsFrom снят");
    assert.status(await env.call("POST", "/rules", Object.assign(workRule([step], plain), { idempotencyKey: key() })), 422, undefined, "ключ повтора снят");
    const r = await addRule(env, [step]), s = await env.ok("GET", U(write.uid));
    const del = await env.call("DELETE", U(s.uid), undefined, etag(s));
    assert.status(del, 409, "IN_USE");
    assert.ok(del.body.params.usedBy.some((x) => x.id === r.id), "шаг держит и обычное правило");
  }, { needs: [...WORK.needs, "createRule", "deleteUnit"] });

  test("Команда вида с файлом (0.85.0): format file — загруженный файл, битый архив и чужое содержимое версии — причина в params", async () => {
    const env = await makeEnv();
    const file = async (name, text) => (await env.ok("POST", `/files?name=${encodeURIComponent(name)}`, new Blob([text], { type: "application/zip" }), { "Content-Type": "application/zip" })).id;
    const install = async (fileId) => env.call("POST", "/kinds/agent.package/actions/install", { params: { fileId }, idempotencyKey: key() });
    const none = await install("нет-файла");
    assert.status(none, 422, "VALIDATION_FAILED");
    assert.eq([none.body.field, none.body.params.keyword], ["/params/fileId", "format"], "файла нет");
    const done = async (id) => { const op = (await install(id)).body; await env.advance(60); return (await env.ok("GET", `/operations/${op.id}`)).items[0]; };
    const ok = await done(await file("review-2.1.zip", "abc"));
    assert.eq([ok.state, ok.result.version], ["ok", "2.1"], "установлен");
    assert.eq((await env.ok("GET", U(ok.result.uid))).name, "review", "пакет на складе");
    assert.eq((await done(await file("review-2.1.zip", "другое"))).params.reason, "hashConflict", "та же версия, другое содержимое");
    assert.eq((await done(await file("битый", "x"))).params.reason, "badArchive", "битый архив");
  }, { needs: ["kind:agent.package", "runKindAction", "uploadFile", "getOperation", "testClock"] });

  /* ----- Профили агентов: agent.account/1, agent.gitAccount/1, agent.skill/1, agent.question/1, agent.work/1 ----- */
  const prof = (id, ...more) => ({ layer: `profile:${id}`, needs: [`profile:${id}`, "listUnits", "getUnit", ...more] });
  const byProfile = async (env, id) => env.list(`/units?implements=${id}&limit=1000`);
  const patch = async (env, uid, body) => env.call("PATCH", U(uid), body, { "If-Match": await env.etag(U(uid)) });
  const run = (env, uid, action, params) => env.call("POST", `/units/${uid}/actions/${action}`, { params: params || {} });
  const create = (env, kind, name, properties) => env.call("POST", "/units", { items: [{ kind, domainId: FX.units.find((u) => u.kind === "domain").uid, name, properties }], idempotencyKey: key() });
  const SECRET = "sk-test-proverka-sekreta";

  test("Учётная запись ИИ: в ответе только признак секрета; смена адреса или поставщика требует каждый секрет заново", async () => {
    const env = await makeEnv();
    const kind = (await byProfile(env, "agent.account/1"))[0].kind;
    const made = await create(env, kind, "тест-ключ", { vendor: "openai", accessKind: "api_key", authMethod: "key", secret: SECRET, baseUrl: "https://one.example/v1" });
    assert.status(made, 200);
    assert.eq(made.body.failed, [], "создана");
    const uid = made.body.done[0].units[0].uid;
    assert.eq((await env.ok("GET", U(uid))).secrets, { secret: true }, "признак секрета");
    const bad = await patch(env, uid, { properties: { baseUrl: "https://chuzhoj.example/v1" } });
    assert.status(bad, 422, "VALIDATION_FAILED");
    assert.eq([bad.body.field, bad.body.params.field], ["/properties/secret", "baseUrl"], "указатель на поле секрета");
    assert.eq((await env.ok("GET", U(uid))).properties.baseUrl, "https://one.example/v1", "адрес прежний");
    const proxy = await patch(env, uid, { properties: { proxyUrl: "http://proxy.example:3128" } });
    assert.status(proxy, 422, "VALIDATION_FAILED");
    assert.status(await patch(env, uid, { properties: { baseUrl: "https://two.example/v1", secret: SECRET + "-2" } }), 200, null, "с секретом адрес меняется");
    assert.status(await patch(env, uid, { properties: { holder: "Другой" } }), 200, null, "остальное меняется без секрета");
    assert.status(await patch(env, uid, { properties: { vendor: "openrouter" } }), 200, null, "свой адрес есть — поставщик его не меняет");
    // Без своего адреса ключ идёт поставщику: смена поставщика увела бы его
    const direct = (await create(env, kind, "прямой", { vendor: "anthropic", accessKind: "api_key", authMethod: "key", secret: SECRET, password: SECRET })).body.done[0].units[0].uid;
    const moved = await patch(env, direct, { properties: { vendor: "openrouter" } });
    assert.status(moved, 422, "VALIDATION_FAILED");
    assert.eq([moved.body.field, moved.body.params.keyword, moved.body.params.field], ["/properties/secret", "x-bound-to", "vendor"], "поставщик — тоже адрес");
    const half = await patch(env, direct, { properties: { vendor: "openrouter", secret: SECRET } });
    assert.status(half, 422, "VALIDATION_FAILED");
    assert.eq(half.body.field, "/properties/password", "заново вводят каждый сохранённый секрет");
    assert.status(await patch(env, direct, { properties: { vendor: "openrouter", secret: SECRET, password: null } }), 200, null, "ненужный секрет стирают");
    for (const n of ["baseUrl", "proxyUrl"]) assert.status(await patch(env, direct, { properties: { [n]: `http://user:${SECRET}@proxy.example:3128`, secret: SECRET } }), 422, "VALIDATION_FAILED", `${n}: пароль в адресе`);
  }, prof("agent.account/1", "createUnits", "patchUnit"));

  // Значение секрета не выходит из системы нигде: ответы, поток, операции, журнал, отказы
  test("Учётные записи агентов: значения секрета нет в ответах, потоке, операциях, журнале и отказах", async () => {
    const env = await makeEnv();
    const said = [], stop = ApiTest.subscribeForTest((x) => said.push(x), []);
    await ApiTest.settle();
    const kind = (await byProfile(env, "agent.account/1"))[0].kind;
    const made = await create(env, kind, "тайный", { vendor: "openai", accessKind: "api_key", authMethod: "password", login: "bot", secret: SECRET, password: SECRET, baseUrl: "https://one.example/v1" });
    const uid = made.body.done[0].units[0].uid, git = (await byProfile(env, "agent.gitAccount/1"))[0];
    said.push(made.body, (await patch(env, uid, { properties: { secret: SECRET } })).body);
    said.push((await patch(env, git.uid, { properties: { secret: SECRET, passphrase: SECRET } })).body);
    const refused = await patch(env, uid, { properties: { baseUrl: "https://two.example/v1", secret: SECRET } });
    assert.status(refused, 422, "VALIDATION_FAILED");
    said.push(refused.body);
    // Те же поля шагом операции: смена адреса без секрета — отказ и там, адрес прежний
    const step = async (properties) => {
      const op = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid, patch: { properties } }], expectedVersions: { [uid]: (await env.ok("GET", U(uid))).version } });
      said.push(op.body);
      if (op.status >= 400) return op.body;
      await env.advance(60);
      const done = await env.ok("GET", `/operations/${op.body.id}`);
      said.push(done);
      return done.items[0];
    };
    const away = await step({ baseUrl: "https://chuzhoj.example/v1" });
    assert.ok(JSON.stringify(away).includes("x-bound-to"), `операция: смена адреса без секрета — ${JSON.stringify(away)}`);
    assert.eq((await env.ok("GET", U(uid))).properties.baseUrl, "https://one.example/v1", "адрес прежний");
    const fresh = await step({ baseUrl: "https://two.example/v1", secret: SECRET, password: SECRET });
    assert.eq((await env.ok("GET", U(uid))).properties.baseUrl, "https://two.example/v1", `с секретом шаг проходит — ${JSON.stringify(fresh)}`);
    await ApiTest.settle();
    stop();
    said.push(await env.ok("GET", U(uid)), await env.ok("GET", U(git.uid)), await byProfile(env, "agent.account/1"), await env.ok("GET", "/journal?limit=200"), await env.ok("GET", "/operations?limit=100"));
    assert.ok(said.some((x) => x.type === "entity.changed"), "поток слушали");
    assert.ok(!JSON.stringify(said).includes(SECRET), "значения секрета нет нигде");
  }, prof("agent.account/1", "createUnits", "patchUnit", "listJournal", "createOperation", "getOperation", "listOperations", "stream", "testClock"));

  test("Учётная запись ИИ: пауза кончилась — система сама возвращает «свободна»", async () => {
    const until = new Date(Date.parse(FX.capturedAt) + 3600e3).toISOString(), first = FX.units.find((u) => u.kind === "agent.account");
    const units = FX.units.map((u) => (u.uid === first.uid ? Object.assign({}, u, { status: { link: "unknown", observed: { state: "exhausted", exhaustedUntil: until } } }) : u));
    const env = await makeEnv({ fixturePatch: { units } });
    const state = async () => { const o = (await env.ok("GET", U(first.uid))).status.observed; return [o.state, o.exhaustedUntil === null]; };
    assert.eq(await state(), ["exhausted", false], "идёт пауза");
    await env.advance(3700);
    assert.eq(await state(), ["available", true], "пауза кончилась");
  }, prof("agent.account/1", "testClock"));

  test("Учётная запись ИИ: «Проверить», выключена, выведена, вход без секрета", async () => {
    const env = await makeEnv();
    const list = await byProfile(env, "agent.account/1");
    const byLogin = list.find((u) => u.properties.authMethod === "profile"), byKey = list.find((u) => u.properties.authMethod === "key");
    const ok = await run(env, byKey.uid, "check");
    assert.status(ok, 200);
    assert.eq([ok.body.result.ok, ok.body.result.error], [true, null], "вход принят");
    assert.eq([ok.body.unit.status.observed.state, ok.body.unit.status.observed.lastError], ["available", null], "состояние после проверки");
    assert.eq((await run(env, byLogin.uid, "check")).body.result.ok, true, "вход из профиля CLI секрета не просит");
    assert.status(await patch(env, byKey.uid, { properties: { secret: null } }), 200);
    const none = await run(env, byKey.uid, "check");
    assert.eq([none.body.result.ok, typeof none.body.result.error, none.body.result.latencyMs], [false, "string", null], "секрет стёрт — отказ с причиной");
    assert.eq((await patch(env, byLogin.uid, { properties: { drain: true } })).body.status.observed.state, "draining", "выведена из ротации");
    assert.eq((await patch(env, byLogin.uid, { properties: { enabled: false } })).body.status.observed.state, "disabled", "выключена — старше вывода");
    assert.eq((await run(env, byLogin.uid, "check")).body.result.ok, false, "выключенную не проверить");
  }, prof("agent.account/1", "patchUnit", "runUnitAction"));

  // Скрыть сам объект от человека без права view обещает запрос 142012Z; пока он открыт, здесь — только право на команду
  test("Учётные записи агентов: свой класс доступа с уровнем «Нет»; без права команда закрыта, вопросы агентов — нет", async () => {
    const env = await makeEnv();
    const list = (await byProfile(env, "agent.account/1")).concat(await byProfile(env, "agent.gitAccount/1"));
    const q = (await byProfile(env, "agent.question/1")).find((x) => x.properties.type === "permission");
    const access = (await env.ok("GET", "/kinds")).items.filter((k) => list.some((u) => u.kind === k.kind)).map((k) => k.access);
    const own = access[0].class, agents = (await env.ok("GET", `/kinds/${q.kind}`)).access.class;
    assert.ok(access.every((a) => a.class === own) && own !== agents, "один класс на оба вида, не тот, что у агентов");
    assert.ok(access.every((a) => !["view", "edit"].includes(a.levels[0])), "нижний уровень — «Нет»");
    const other = FX.access.users.find((u) => u.enabled && u.roleIds.length && u.roleIds.every((id) => { const r = FX.access.roles.find((x) => x.id === id); return !r.global.unr && !(own in r.kindAccess) && r.kindAccess[agents]; }));
    assert.ok(other, "в наборе есть человек без этого права");
    await env.ok("POST", "/test/act-as", { login: other.login });
    for (const u of list) {
      const no = await run(env, u.uid, "check");
      assert.ok([403, 404].includes(no.status), `${u.name}: команда закрыта — ${no.status}`);
    }
    assert.status(await run(env, q.uid, "answer", { answer: "deny" }), 200, null, "на вопрос агента он ответить может");
  }, prof("agent.account/1", "listKinds", "getKind", "testActAs", "runUnitAction"));

  test("Учётная запись Git: «Проверить» с репозиторием из списка, смена сервера требует ключ заново", async () => {
    const env = await makeEnv();
    const g = (await byProfile(env, "agent.gitAccount/1"))[0];
    const ok = await run(env, g.uid, "check", { repo: g.properties.repos[0] });
    assert.eq([ok.status, ok.body.result.ok, ok.body.unit.status.observed.checkOk], [200, true, true], "доступ есть");
    const alien = await run(env, g.uid, "check", { repo: "chuzhoj/repo" });
    assert.status(alien, 422, "VALIDATION_FAILED");
    assert.eq(alien.body.field, "/params/repo", "репозитория нет в списке");
    const bad = await patch(env, g.uid, { properties: { host: "git.example" } });
    assert.status(bad, 422, "VALIDATION_FAILED");
    assert.eq(bad.body.field, "/properties/secret", "указатель на секрет");
    assert.status(await patch(env, g.uid, { properties: { host: "git.example", secret: SECRET, passphrase: SECRET } }), 200);
    const now = await env.ok("GET", U(g.uid));
    assert.ok(!JSON.stringify(now).includes(SECRET), "ключа и парольной фразы в ответе нет");
    assert.eq(now.secrets, { secret: true, passphrase: true }, "признаки секретов");
    const was = ok.body.unit.status.observed, o = now.status.observed;
    assert.eq([o.checkOk, o.checkedAt, o.lastError], [null, null, null], "новый ключ и сервер ещё не проверяли");
    assert.ok(o.fingerprint && o.fingerprint !== was.fingerprint, "отпечаток — нового ключа");
    assert.status(await patch(env, g.uid, { properties: { secret: `${SECRET}-2` } }), 200);
    assert.eq((await env.ok("GET", U(g.uid))).secrets, { secret: true }, "фраза прежнего ключа стёрта вместе с ним");
    assert.status(await patch(env, g.uid, { properties: { secret: null } }), 200);
    const none = await env.ok("GET", U(g.uid));
    assert.eq([none.status.observed.fingerprint, none.status.observed.publicKey, none.secrets], [null, null, undefined], "ключа нет — отпечатка нет");
    assert.eq((await run(env, g.uid, "check")).body.result.ok, false, "без ключа доступа нет");
  }, prof("agent.gitAccount/1", "patchUnit", "runUnitAction"));

  test("Файл навыков: размер и время считает система, имя одно и без пути", async () => {
    const env = await makeEnv();
    const s = (await byProfile(env, "agent.skill/1"))[0];
    const next = await patch(env, s.uid, { properties: { content: "Щи" } });
    assert.status(next, 200);
    assert.eq(next.body.status.observed.bytes, 4, "байты UTF-8");
    assert.ok(Date.parse(next.body.status.observed.updatedAt) > Date.parse(s.status.observed.updatedAt), "время правки новее");
    await env.advance(60);
    const renamed = await patch(env, s.uid, { name: "  drugoe.md " });
    assert.eq(renamed.body.name, "drugoe.md", "крайние пробелы в имя не попадают");
    assert.eq(renamed.body.status.observed.updatedAt, next.body.status.observed.updatedAt, "переименование текст не меняет");
    for (const [name, status, code] of [["drugoe.md", 409, "NAME_TAKEN"], [" drugoe.md ", 409, "NAME_TAKEN"], ["../etc/passwd", 422, "VALIDATION_FAILED"], ["a..b.md", 422, "VALIDATION_FAILED"]]) {
      const r = await create(env, s.kind, name, { content: "x" });
      const why = r.status === 200 ? r.body.failed[0] : r.body;
      assert.ok(why && JSON.stringify(why).includes(code), `${name}: ${status} ${code} — ${JSON.stringify(why)}`);
    }
    assert.eq((await byProfile(env, "agent.skill/1")).length, 1, "лишних файлов нет");
  }, prof("agent.skill/1", "createUnits", "patchUnit", "testClock"));

  test("Вопрос агента: сколько ждёт, ответ закрывает вопрос, второй ответ — 404", async () => {
    const env = await makeEnv();
    const list = await byProfile(env, "agent.question/1");
    const now = Date.parse((await env.ok("GET", "/me")).serverTime);
    assert.ok(now > 0 && list.length > 1, "часы стенда и вопросы есть");
    for (const x of list) { const at = Date.parse(x.properties.openedAt); assert.ok(at > 0 && at <= now, `${x.name}: спросил в прошлом — ${x.properties.openedAt}`); }
    const q = list.find((x) => x.properties.type === "question"), p = list.find((x) => x.properties.type === "permission");
    for (const [uid, params, field] of [[q.uid, { answer: "allow" }, "/params/answer"], [p.uid, { answer: "agree" }, "/params/answer"], [q.uid, { answer: "other", text: "  " }, "/params/text"]]) {
      const r = await run(env, uid, "answer", params);
      assert.status(r, 422, "VALIDATION_FAILED");
      assert.eq(r.body.field, field, JSON.stringify(params));
    }
    assert.eq((await byProfile(env, "agent.question/1")).length, list.length, "отказ вопрос не закрывает");
    const seen = [], stop = ApiTest.subscribeForTest((x) => seen.push(x), []);
    await ApiTest.settle();
    assert.status(await run(env, q.uid, "answer", { answer: "agree" }), 200);
    assert.status(await run(env, p.uid, "answer", { answer: "deny" }), 200);
    await ApiTest.settle();
    stop();
    assert.eq(seen.filter((x) => x.type === "entity.deleted" && [q.uid, p.uid].includes(x.entityId)).length, 2, "поток говорит о каждом закрытом вопросе");
    assert.status(await run(env, q.uid, "answer", { answer: "agree" }), 404, "NOT_FOUND");
    assert.eq((await byProfile(env, "agent.question/1")).length, list.length - 2, "закрытых вопросов нет");
    assert.status(await env.ok("GET", U(q.properties.workId)) && (await env.call("GET", U(q.properties.workId))), 200, null, "работа осталась");
  }, prof("agent.question/1", "runUnitAction", "stream", "testClock"));

  test("Вопрос агента: работа отменена или срок вышел — вопрос закрыт, ответ — 404", async () => {
    const env = await makeEnv();
    const list = await byProfile(env, "agent.question/1");
    const ofWork = list.find((q) => q.properties.workId), timed = list.find((q) => q.properties.until);
    const seen = [], stop = ApiTest.subscribeForTest((x) => seen.push(x), []);
    await ApiTest.settle();
    assert.status(await run(env, ofWork.properties.workId, "cancel"), 200);
    assert.status(await env.call("GET", U(ofWork.uid)), 404, "NOT_FOUND", "работы нет — вопроса нет");
    assert.eq((await env.ok("GET", U(ofWork.properties.workId))).status.observed.now, null, "работа ничего не ждёт");
    assert.status(await env.call("GET", U(timed.uid)), 200, null, "срок ещё идёт");
    await env.advance(24 * 3600);
    assert.status(await run(env, timed.uid, "answer", { answer: "allow" }), 404, "NOT_FOUND", "после срока разрешить нельзя");
    await ApiTest.settle();
    stop();
    assert.eq(seen.filter((x) => x.type === "entity.deleted" && [ofWork.uid, timed.uid].includes(x.entityId)).length, 2, "поток говорит о каждом закрытом вопросе");
  }, prof("agent.question/1", "runUnitAction", "stream", "testClock"));

  test("Вопрос агента: человек его не правит и не создаёт; на вопрос агенту не отвечает", async () => {
    const units = FX.units.map((u) => (u.uid === FX.units.find((x) => x.kind === "agent.question").uid ? Object.assign({}, u, { properties: Object.assign({}, u.properties, { to: "agent" }) }) : u));
    const env = await makeEnv({ fixturePatch: { units } });
    const q = (await byProfile(env, "agent.question/1")).find((x) => x.properties.to === "agent");
    const no = await run(env, q.uid, "answer", { answer: "agree" });
    assert.status(no, 409, "NOT_RUNNABLE");
    assert.eq(no.body.params.reason.code, "notYours", "отвечает агент");
    assert.ok((await patch(env, q.uid, { properties: { openedAt: "2020-01-01T00:00:00Z" } })).status >= 400, "время вопроса не меняют");
    const r = await create(env, q.kind, "Свой вопрос", { type: "question" });
    assert.ok(r.status >= 400 || r.body.failed.length === 1, "вопрос создаёт только система");
  }, prof("agent.question/1", "createUnits", "patchUnit", "runUnitAction"));

  test("Работа агента: stateAt — время последней смены состояния", async () => {
    const env = await makeEnv();
    const w = (await byProfile(env, "agent.work/1")).find((u) => u.status.observed.state === "running");
    assert.ok(Date.parse(w.status.observed.stateAt), "время есть");
    await env.advance(60);
    assert.eq((await env.ok("GET", U(w.uid))).status.observed.stateAt, w.status.observed.stateAt, "состояние прежнее — время прежнее");
    assert.status(await run(env, w.uid, "cancel"), 200);
    const o = (await env.ok("GET", U(w.uid))).status.observed;
    assert.eq(o.state, "cancelled", "отменена");
    assert.ok(Date.parse(o.stateAt) >= Date.parse(w.status.observed.stateAt) + 60000, "время новое");
  }, prof("agent.work/1", "runUnitAction", "testClock"));

  ApiTest.loaded("api-agents.js");
})();
