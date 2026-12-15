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
  const scenario = () => FX.rules.find((r) => r.start === "work" && r.steps.some((s) => s.control === "loop"));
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

  test("Пробный запуск сценария задачи (0.85.0): исходы — в branches, раунд — через @, работ не создаёт", async () => {
    const env = await makeEnv();
    const r = scenario(), n = (await ofKind(env, "work.run")).length;
    const f = await env.ok("POST", "/rules/test", { ruleId: r.id, rule: body(r), events: [], at: null, branches: { "1.steps.0@1": "rejected" }, log: false });
    assert.eq(f.steps.filter((s) => s.path === "1.steps.0").map((s) => s.note.params.outcome), ["rejected", "ok"], "второй раунд — ok");
    assert.eq((await ofKind(env, "work.run")).length, n, "работ не прибавилось");
  }, { needs: [...WORK.needs, "testRule"] });

  /* ----- 0.86.0: runWork обычного правила, paramsFrom, вложенный сценарий, бюджет, basedOnWorkId, x-ref.where ----- */
  const starts = () => (FX.reference.ruleControls.find((c) => c.control === "runWork") || {}).starts || ["work"];
  const unitOf = (uid) => FX.units.find((u) => u.uid === uid);
  // Задача recover запускает задачу fix, а та — шаг agt.fix
  const recover = () => unitOf("work-task-recover"), fix = () => unitOf("work-task-fix");
  const outerId = () => recover().properties.scenarioId, innerId = () => fix().properties.scenarioId;
  const works = async (env) => (await ofKind(env, "work.run")).filter((u) => !u.parentId);
  const fired = (env, uid) => env.call("POST", "/test/events", { type: "unit.event", deviceId: uid, eventId: "failed" });
  const firesOf = (env, ruleId, uid) => env.list(`/rules/${ruleId}/fires${uid ? `?workId=${uid}` : ""}`);
  const done = async (env, uid, value) => assert.status(await env.call("POST", "/test/events", { type: "work.outcome", deviceId: uid, outcome: value }), 200, undefined, `исход ${value}`);
  const NEW = [...WORK.needs, "kind:ai.local"];

  test("Правило запускает работу и не ждёт её (0.86.0): сценарий по событию, данные события в параметрах", async () => {
    const env = await makeEnv();
    const rule = FX.rules.find((r) => r.start === "event" && r.steps.some((s) => s.control === "runWork"));
    const r = await env.ok("GET", `/rules/${rule.id}`), before = (await works(env)).map((u) => u.uid);
    const agent = FX.units.find((u) => u.kind === "agent.agent");
    await env.ok("PUT", `/rules/${r.id}`, body(r, { enabled: true }), etag(r));
    assert.status(await fired(env, agent.uid), 200);
    const f = (await firesOf(env, r.id))[0], s = f.steps[0];
    assert.eq([f.result, s.state, s.note.code], ["ok", "ok", "runWork.started"], "правило закончено");
    const w = await env.ok("GET", U(s.deviceId));
    assert.ok(!before.includes(w.uid), "работа новая");
    assert.eq([w.parentId, w.properties.kind, w.properties.subject, obs(w).state], [null, recover().uid, agent.uid, "running"], "корневая, о своём объекте");
    assert.eq(w.properties.params, { subject: r.name, event: "failed" }, "значения переменных");
    await env.advance(7201);
    assert.eq([obs(await env.ok("GET", U(w.uid))).outcome, obs(await env.ok("GET", U(w.uid))).reason], ["failed", { code: "work.timeout", params: { sec: 7200 } }], "срок всей работы");
    assert.eq((await firesOf(env, outerId(), w.uid))[0].result, "fail", "сценарий снят");
  }, { needs: [...NEW, "putRule", "testClock"] });

  test("Правило запускает один шаг (0.86.0): вручную, «Только журнал» и проверка работ не создают, работа не создалась — шаг с причиной", async () => {
    const env = await makeEnv();
    const write = stepOf("agt.write").uid, judge = stepOf("agt.judge");
    const add = async (steps, over) => env.ok("POST", "/rules", workRule(steps, Object.assign({ start: "manual" }, over)));
    const run = async (r) => env.ok("POST", `/rules/${r.id}/run`, { idempotencyKey: key() });
    const r = await add([{ control: "runWork", kind: write }]), n = (await works(env)).length;
    const uid = (await run(r)).steps[0].deviceId, w = await env.ok("GET", U(uid));
    assert.eq([w.parentId, w.properties.kind, w.properties.subject == null, obs(w).state], [null, write, true, "running"], "работа по шагу");
    await done(env, uid, "ok");
    assert.eq([obs(await env.ok("GET", U(uid))).state, obs(await env.ok("GET", U(uid))).outcome], ["done", "ok"], "исход сообщил исполнитель");
    const log = await run(await add([{ control: "runWork", kind: write }], { logOnly: true, name: "Журнал" }));
    assert.eq([log.result, log.steps[0].state, log.steps[0].deviceId], ["watch", "would", null], "только журнал");
    await env.ok("POST", "/rules/test", { ruleId: r.id, rule: body(r), events: [], at: null, branches: {}, log: false });
    assert.eq((await works(env)).length, n + 1, "работа одна");
    // Код события у ручного запуска пуст, а поле обязательное
    await env.ok("PATCH", U(judge.uid), { properties: { paramsSchema: { type: "object", required: ["why"], properties: { why: { type: "string" } } } } }, etag(judge));
    const bad = await run(await add([{ control: "runWork", kind: judge.uid, paramsFrom: { why: "событие" } }], { name: "Без события" }));
    assert.eq([bad.result, bad.steps[0].state, bad.steps[0].reason], ["fail", "fail", { code: "work.params", params: { field: "why" } }], "работы нет");
  }, { needs: [...NEW, "createRule", "runRule", "testRule", "patchUnit"] });

  test("Правило с вопросом и работой (0.86.0): после ответа работа не создаётся второй раз", async () => {
    const env = await makeEnv();
    const write = stepOf("agt.write").uid, roleId = FX.access.roles[0].id;
    const r = await env.ok("POST", "/rules", workRule([{ control: "runWork", kind: write }, { control: "ask", text: "Ещё?", roleId, sec: 60, default: "no", yes: [{ control: "runWork", kind: write }], no: [] }], { start: "manual" }));
    const n = (await works(env)).length, f = await env.ok("POST", `/rules/${r.id}/run`, { idempotencyKey: key() });
    const prompt = (await env.list("/rule-prompts")).find((p) => p.fireId === f.id);
    await env.ok("POST", `/rule-prompts/${prompt.id}/answer`, { answer: "yes" });
    const end = (await firesOf(env, r.id))[0];
    assert.eq([end.result, (await works(env)).length], ["ok", n + 2], "две работы");
    assert.eq(end.steps[0].deviceId, f.steps[0].deviceId, "первая — та же");
  }, { needs: [...NEW, "createRule", "runRule", "listRulePrompts", "answerRulePrompt"] });

  test("Сценарий зовёт правило с runWork (0.86.0): «Запустить правило» создаёт работу сразу и один раз", async () => {
    const env = await makeEnv();
    const write = stepOf("agt.write").uid, free = unitOf("work-task-research");
    const plain = await env.ok("POST", "/rules", workRule([{ control: "runWork", kind: write }], { start: "manual", name: "Обычное" }));
    const sc = await env.ok("POST", "/rules", workRule([{ source: "rule", action: "runrule", ruleId: plain.id }, { control: "runWork", kind: write }]));
    await env.ok("PATCH", U(free.uid), { properties: { scenarioId: sc.id } }, etag(free));
    const n = (await works(env)).length, uid = made(await newWork(env, {}, free));
    assert.eq((await works(env)).length, n + 2, "своя работа и работа правила");
    const wait = (await firesOf(env, sc.id, uid))[0].steps.find((s) => s.state === "waiting");
    await done(env, wait.deviceId, "ok");
    assert.eq([(await works(env)).length, obs(await env.ok("GET", U(uid))).outcome], [n + 2, "ok"], "после ожидания — не второй раз");
  }, { needs: [...NEW, "createRule", "patchUnit"] });

  test("runWork в обычном правиле и paramsFrom (0.86.0): отказы называют поле", async () => {
    const env = await makeEnv();
    const go = (o) => Object.assign({ control: "runWork", kind: stepOf("agt.fix").uid, params: { subject: "А" } }, o), plain = { start: "manual" };
    const why = async (steps, over) => { const r = await env.call("POST", "/rules", workRule(steps, over)); assert.status(r, 422, "RULE_INVALID"); const i = r.body.params.issue; return [i.code, i.params.field, i.params.reason]; };
    assert.ok(starts().includes("manual"), "система объявила ручной запуск");
    assert.eq(await issueOf(env, [go({ on: { ok: [] } })], plain), "control.noWait", "веток нет");
    assert.eq(await issueOf(env, [go({ params: {}, paramsFrom: { subject: "нет такой" } })], plain), "control.unknownVar", "переменной нет");
    assert.eq(await why([go({ paramsFrom: { strict: "событие" } })], plain), ["control.paramsFrom", "strict", "type"], "переменная — текст");
    assert.eq(await why([go({ paramsFrom: { other: "subject" } })]), ["control.paramsFrom", "other", "noField"], "поля нет у шага");
    assert.eq(await why([go({ params: { subject: "А" }, paramsFrom: { subject: "subject" } })]), ["control.paramsFrom", "subject", "both"], "и значение, и источник");
    const r = await env.ok("GET", `/rules/${innerId()}`);
    const put = async (from) => { const x = await env.call("PUT", `/rules/${r.id}`, body(r, { steps: [go({ params: {}, paramsFrom: from })] }), etag(r)); assert.status(x, 422, "RULE_INVALID"); return x.body.params.issue.params.reason; };
    assert.eq(await put({ subject: "нет" }), "noSource", "поля запуска нет");
    assert.eq(await put({ subject: "strict" }), "type", "типы разные");
    const t = await env.ok("GET", U(fix().uid));
    const cut = await env.call("PATCH", U(t.uid), { properties: { paramsSchema: { type: "object", properties: { subject: { type: "integer" } } } } }, etag(t));
    assert.status(cut, 422, "RULE_INVALID");
    assert.eq([cut.body.field, cut.body.params.issue.code], ["/properties/paramsSchema", "control.paramsFrom"], "правка полей запуска");
    const free = unitOf("work-task-research"), loose = await env.ok("POST", "/rules", workRule([go({ params: {}, paramsFrom: { subject: "subject" } })]));
    const bind = await env.call("PATCH", U(free.uid), { properties: { scenarioId: loose.id } }, etag(free));
    assert.status(bind, 422, "RULE_INVALID");
    assert.eq([bind.body.field, bind.body.params.issue.params.reason], ["/properties/scenarioId", "noSource"], "привязка");
  }, { needs: [...NEW, "createRule", "putRule", "patchUnit"] });

  test("paramsFrom в сценарии (0.86.0): значение — из параметров запуска, тип сохранён, пустое поле не передаётся", async () => {
    const env = await makeEnv();
    const first = async (params) => {
      const uid = made(await newWork(env, params, fix())), f = (await firesOf(env, innerId(), uid))[0];
      return (await env.ok("GET", U(f.steps[0].deviceId))).properties.params;
    };
    assert.eq(await first({ subject: "Отчёт", strict: true }), { subject: "Отчёт", strict: true }, "оба поля");
    assert.eq(await first({ subject: "Отчёт" }), { subject: "Отчёт" }, "без пустого");
  }, { needs: NEW });

  test("Вложенный сценарий (0.86.0): свой запуск, итог — шагу, срок, отмена и бюджет снимают всё до низа", async () => {
    const env = await makeEnv();
    const outer = outerId();
    const begin = async () => {
      const uid = made(await newWork(env, { subject: "Сбой" }, recover()));
      await done(env, (await firesOf(env, outer, uid))[0].steps[0].deviceId, "ok");
      const inner = (await firesOf(env, outer, uid))[0].steps.find((s) => s.state === "waiting").deviceId;
      const leaf = (await firesOf(env, innerId(), inner))[0].steps[0].deviceId;
      return { uid, inner, leaf };
    };
    const state = async (uid) => { const o = obs(await env.ok("GET", U(uid))); return [o.state, o.outcome, o.reason && o.reason.code]; };
    const a = await begin(), w = await env.ok("GET", U(a.inner));
    assert.eq([w.parentId, w.properties.kind, w.properties.params, obs(w).state], [a.uid, fix().uid, { subject: "Сбой" }, "running"], "работа вложенного сценария");
    await done(env, a.leaf, "ok");
    assert.eq([await state(a.inner), await state(a.uid)], [["done", "ok", null], ["done", "ok", null]], "итог вложенного — итог шага");
    const b = await begin();
    await done(env, b.leaf, "failed");
    assert.eq([await state(b.inner), await state(b.uid)], [["done", "failed", "work.scenario"], ["done", "failed", "work.scenario"]], "ошибка вложенного");
    const c = await begin();
    await env.ok("POST", `${U(c.uid)}/actions/cancel`, {});
    assert.eq((await Promise.all([c.uid, c.inner, c.leaf].map(state))).map((x) => x[0]), ["cancelled", "cancelled", "cancelled"], "отмена корневой");
    assert.eq([(await firesOf(env, outer, c.uid))[0].result, (await firesOf(env, innerId(), c.inner))[0].result], ["cancelled", "cancelled"], "оба запуска");
    const d = await begin();
    assert.status(await env.call("POST", "/test/events", { type: "work.budget", deviceId: d.uid, budget: "tokens" }), 200);
    assert.eq([await state(d.uid), (await state(d.leaf))[0]], [["done", "failed", "budget_tokens_exceeded"], "cancelled"], "бюджет");
    assert.eq((await firesOf(env, outer, d.uid))[0].result, "fail", "запуск с ошибкой");
    assert.status(await env.call("POST", "/test/events", { type: "work.outcome", deviceId: a.inner, outcome: "ok" }), 422, "NOT_SUPPORTED", "исход задачи даёт сценарий");
  }, { needs: [...NEW, "runUnitAction"] });

  test("Досрочный конец и вложенность сценариев (0.86.0): abort — успех, по кругу и глубже предела нельзя, занятую задачу не удалить", async () => {
    const env = await makeEnv();
    const max = (await env.ok("GET", "/reference")).limits.workNesting, uid = made(await newWork(env, { subject: "Сбой" }, recover()));
    const outer = outerId(), call = (t, params) => [{ control: "runWork", kind: t, params: params || {} }];
    await done(env, (await firesOf(env, outer, uid))[0].steps[0].deviceId, "rejected");
    assert.eq([(await firesOf(env, outer, uid))[0].result, obs(await env.ok("GET", U(uid))).outcome], ["ok", "ok"], "abort кончает сценарий успешно");
    const r = await env.ok("GET", `/rules/${innerId()}`);
    const put = await env.call("PUT", `/rules/${r.id}`, body(r, { steps: call(recover().uid, { subject: "А" }) }), etag(r));
    assert.status(put, 422, "RULE_INVALID");
    assert.eq(put.body.params.issue.code, "scenario.cycle", "по кругу");
    // Цепочка: каждая новая задача запускает прежнюю; recover → fix — уже один уровень
    let last = recover().uid, bad = null;
    for (let n = 2; n <= max + 1 && !bad; n++) {
      const x = await env.call("POST", "/rules", workRule(call(last, n === 2 ? { subject: "А" } : {}), { name: `Уровень ${n}` }));
      if (x.status !== 201) { bad = x.body.params.issue; assert.eq(n, max + 1, "отказ — за пределом"); break; }
      const t = await env.call("POST", "/units", { items: [{ kind: "work.task", domainId: taskOf().domainId, name: `Задача ${n}`, properties: { code: `t${n}`, scenarioId: x.body.id } }], idempotencyKey: key() });
      last = made(t);
    }
    assert.eq(bad, { code: "scenario.tooDeep", params: { max } }, "глубже предела");
    const t = await env.ok("GET", U(fix().uid)), del = await env.call("DELETE", U(t.uid), undefined, etag(t));
    assert.status(del, 409, "IN_USE");
    assert.eq(del.body.params.usedBy.map((x) => x.id), [outer], "кто запускает задачу");
  }, { needs: [...NEW, "createRule", "putRule", "deleteUnit", "getReference"] });

  test("Работа на основе законченной (0.86.0): basedOnWorkId — только законченная корневая", async () => {
    const env = await makeEnv();
    const based = async (uid) => env.call("POST", "/units", { items: [{ kind: "work.run", domainId: taskOf().domainId, name: "Ещё раз", properties: { kind: taskOf().uid, params: { subject: "А" }, basedOnWorkId: uid } }], idempotencyKey: key() });
    assert.eq((await env.ok("GET", U(made(await based("work-run-1"))))).properties.basedOnWorkId, "work-run-1", "ссылка хранится");
    const w = await startWork(env);
    for (const [uid, reason] of [[w.uid, "notOver"], ["work-run-1-write", "notRoot"], [taskOf().uid, "noWork"]]) {
      const x = JSON.stringify((await based(uid)).body);
      assert.ok(x.includes("/properties/basedOnWorkId") && x.includes(reason), `${reason}: ${x}`);
    }
  }, { needs: NEW });

  test("x-ref.where (0.86.0): ссылка только на подходящий объект, занятый не перестаёт подходить", async () => {
    const env = await makeEnv();
    const s = await env.ok("GET", U(stepOf("agt.fix").uid)), set = (u, properties) => env.call("PATCH", U(u.uid), { properties }, etag(u));
    for (const uid of ["ai-local", "ai-cloud-low", "ai-cloud"]) {
      const bad = await set(s, { visionModel: uid });
      assert.status(bad, 422, "VALIDATION_FAILED", `не подходит ${uid}`);
      assert.eq([bad.body.field, bad.body.params.keyword], ["/properties/visionModel", "x-ref"], "поле названо");
    }
    const m = await env.ok("GET", U(s.properties.visionModel)), held = await set(m, { vision: false });
    assert.status(held, 409, "IN_USE");
    assert.eq(held.body.params.usedBy.map((x) => x.id), [s.uid], "кто держит");
    const local = await env.ok("GET", U("ai-local"));
    assert.status(await set(local, { vision: true }), 200);
    const next = await set(s, { visionModel: "ai-local" });
    assert.status(next, 200, undefined, "теперь подходит");
    assert.status(await set(m, { vision: false }), 200, undefined, "свободный меняется");
    const fresh = await env.call("POST", "/units", { items: [{ kind: "work.step", domainId: s.domainId, name: "Шаг", properties: { code: "x", visionModel: "ai-cloud-low" } }], idempotencyKey: key() });
    assert.ok(JSON.stringify(fresh.body).includes("/properties/visionModel"), "и при создании");
  }, { needs: ["kind:ai.local", "kind:work.step", "patchUnit", "createUnits"] });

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

  ApiTest.loaded("api-agents.js");
})();
