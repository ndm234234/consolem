/* Тесты API: групповые операции над выборкой и групповое удаление. */
(() => {
  ApiTest.fileLayer("mechanism");
  const { test, makeEnv, assert, key, FX } = ApiTest;
  // Родитель с дочерним: регистратор с каналом или камера с детектором — что есть в наборе
  const nvr = FX.devices.find((d) => !d.parentId && FX.devices.some((x) => x.parentId === d.id));
  const nvrKid = FX.devices.find((x) => x.parentId === nvr.id);
  const cam = FX.devices.find((d) => d.type === "camera" && !d.parentId && d.id !== nvr.id);
  // Папка без подпапок, где нет удаляемых устройств: иначе её версия сменится раньше, чем дойдёт черёд
  const folder = FX.folders.find((f) => !FX.folders.some((x) => x.parentId === f.id) && !f.deviceIds.some((id) => id === nvr.id || id === nvrKid.id));
  const vol = FX.volumes[0];
  // Версии — из API перед удалением и операцией, а не из набора: у чужой системы версия своя и непрозрачная
  const ver = async (env, id) => (await env.ok("GET", `/units/${id}`)).version;
  const vers = async (env, ids) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await ver(env, id)])));

  test("Групповое удаление: устройства, папка, том одним запросом; дочернее удалённого родителя — тоже удалено", async () => {
    const env = await makeEnv();
    // Том — только в системе, где тома удаляют (у вида volume есть delete): иначе у хранилища ровно один том
    const volumes = await env.call("GET", "/kinds/volume");
    const delVolume = volumes.status === 200 && (volumes.body.capabilities || []).includes("delete");
    const gone = [["devices", nvr], ["devices", nvrKid], ["folders", folder]].concat(delVolume ? [["volumes", vol]] : []);
    const v = await vers(env, gone.map(([, r]) => r.id));
    const res = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: gone.map(([, r]) => ({ id: r.id, version: v[r.id] })).concat([
      { id: cam.id, version: (await ver(env, cam.id)) === "stale" ? "stale2" : "stale" },
      { id: "30009999-0000-4000-8000-000000000000", version: "1" },
    ]) });
    assert.eq(res.done, gone.map(([, r]) => r.id), "удалено");
    assert.eq(res.failed.map((f) => f.code), ["VERSION_MISMATCH", "NOT_FOUND"], "отказы");
    for (const [table, id] of gone.map(([t, r]) => [t, r.id])) {
      assert.status(await env.call("GET", `/units/${id}`), 404, "NOT_FOUND", `${table} ${id}`);
    }
    assert.status(await env.call("GET", `/units/${cam.id}`), 200, null, "устаревшая версия — не тронут");
  }, { needs: ["deleteObjects", "getKind", "kind:camera"] });

  test("Групповое удаление: хранилище — камеры переходят на следующее или перестают писать, как у одиночного", async () => {
    const env = await makeEnv();
    const a = FX.archives.find((x) => FX.devices.some((d) => d.archiveId === x.id));
    const c = FX.devices.find((d) => d.archiveId === a.id);
    const res = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: a.id, version: await ver(env, a.id) }] });
    assert.eq(res.done, [a.id], "удалено");
    assert.eq((await env.ok("GET", `/units/${c.id}`)).properties.archiveId, null, "камера не пишет в удалённое");
    assert.eq((await env.list(`/units?kind=volume&parentId=${a.id}`)).length, 0, "тома удалены");
  }, { needs: ["deleteObjects", "kind:camera"] });

  test("Правка выборки: включить, учётные данные, папка, детектор — одной операцией, «Отменить» возвращает всё", async () => {
    const env = await makeEnv();
    const cams = FX.devices.filter((d) => d.type === "camera" && !d.parentId && FX.servers.find((s) => s.id === d.serverId)?.online).slice(0, 2);
    const f = FX.folders.find((x) => x.domainId === cams[0].domainId && !cams.some((c) => x.deviceIds.includes(c.id)));
    const items = cams.flatMap((c) => [
      { uid: c.id, patch: { properties: { login: "op", password: "p" } } },
      { uid: c.id, folders: FX.folders.filter((x) => x.deviceIds.includes(c.id)).map((x) => x.id).concat(f.id) },
      { uid: c.id, createUnit: { kind: "det", name: "Пересечение линии", properties: { detectorKind: "linecross", sensitivity: 12 } } },
    ]);
    const op = await env.runOperation({ idempotencyKey: key(), items, expectedVersions: await vers(env, cams.map((c) => c.id)) });
    assert.eq([op.ok, op.failed], [6, 0], "выполнено");
    assert.ok((await env.folderIds(f.id)).includes(cams[1].id), "в папке");
    const back = await env.ok("POST", `/operations/${op.id}/revert`);
    const done = await env.finished(back.id);
    assert.eq([done.ok, done.failed], [2, 4], "детекторы сняты; папки и пароли вне отката");
    assert.eq(done.items.filter((x) => x.state === "fail").every((x) => x.code === "NOT_SUPPORTED"), true, "причина шага");
    const kids = (await env.list(`/units?parentId=${cams[0].id}&kind=det`)).filter((d) => d.properties.detectorKind === "linecross" && d.name === "Пересечение линии");
    assert.eq(kids.length, 0, "созданные детекторы удалены");
  }, { needs: ["createOperation", "revertOperation", "kind:camera"] });

  // Правило шага createRule и правило, которое ломает удаление: запись камеры вручную, тело — как у POST /rules
  const camTarget = (uid) => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
  const ruleOn = (uid, name) => ({
    name, enabled: true, logOnly: false, logOnlySince: null, start: "manual", runMode: "manual", operatorMenu: false, ratePerMinute: 6, windowSec: 0,
    runAt: null, repeat: "skip", triggers: [], conditions: [], steps: [{ type: "unitAction", action: "record", target: camTarget(uid), params: { duration: "min", minutes: 5 } }],
    owner: "admin", purpose: "", serverId: null, runAsRoleId: null, allowChain: true,
  });
  const liveCams = () => FX.devices.filter((d) => d.type === "camera" && !d.parentId && FX.servers.find((s) => s.id === d.serverId)?.online);

  test("Шаг createRule (с 0.48.0): правило создаёт сама операция, шаг называет его в rules; «Отменить» удаляет правило", async () => {
    const env = await makeEnv();
    const c = liveCams()[0];
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      { uid: c.id, patch: { properties: { login: "op" } } },
      { uid: c.id, createRule: ruleOn(c.id, "Камера: движение — запись") },
    ], expectedVersions: await vers(env, [c.id]) });
    assert.eq([op.ok, op.failed], [2, 0], "выполнено");
    assert.ok(!("rules" in op.items[0]), "шаг без правил — без поля rules");
    const made = op.items[1].rules || [];
    assert.eq(made.map((x) => [x.name, x.change]), [["Камера: движение — запись", "created"]], "шаг называет созданное правило");
    assert.eq((await env.ok("GET", `/rules/${made[0].id}`)).name, "Камера: движение — запись", "правило есть");
    const back = await env.finished((await env.ok("POST", `/operations/${op.id}/revert`)).id);
    assert.eq(back.items.map((x) => x.state), ["ok", "ok"], "откат: правило снято, правка возвращена");
    assert.status(await env.call("GET", `/rules/${made[0].id}`), 404, "NOT_FOUND", "правила после отката нет");
  }, { needs: ["createOperation", "revertOperation", "createRule", "getRule", "kind:camera", "feature:ruleSteps"] });

  test("Шаг createRule (с 0.48.0): ошибка в правиле — отказ этого шага с полем, остальные шаги выполнены", async () => {
    const env = await makeEnv();
    const c = liveCams()[0];
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      { uid: c.id, patch: { properties: { login: "op" } } },
      { uid: c.id, createRule: Object.assign(ruleOn(c.id, "Неверный шаг"), { steps: [{ type: "unitAction", action: "record", target: camTarget(c.id), params: { duration: "min", minutes: "пять" } }] }) },
    ], expectedVersions: await vers(env, [c.id]) });
    assert.eq(op.items.map((x) => x.state), ["ok", "fail"], "правка выполнена, правило — нет");
    assert.ok(op.items[1].code && (op.items[1].params?.field || "").startsWith("/createRule/"), "отказ шага с указателем в теле правила: " + JSON.stringify(op.items[1]));
    assert.ok(!("rules" in op.items[1]), "правило не создано — rules нет");
    assert.eq((await env.list("/rules")).filter((r) => r.name === "Неверный шаг").length, 0, "правила нет");
  }, { needs: ["createOperation", "createRule", "listRules", "kind:camera", "feature:ruleSteps"] });

  test("Шаг delete (с 0.48.0): правила, которые перестали работать после удаления, — в rules шага (change broken)", async () => {
    const env = await makeEnv();
    const a = liveCams().find((d) => !FX.devices.some((x) => x.parentId === d.id));
    const rule = await env.ok("POST", "/rules", ruleOn(a.id, "Запись камеры A"));
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: a.id, delete: true }], expectedVersions: await vers(env, [a.id]) });
    assert.eq(op.items.map((x) => x.state), ["ok"], "удалена");
    // Камеру могут называть и правила набора: они тоже в списке, у всех — broken
    const hit = op.items[0].rules || [];
    assert.eq(hit.filter((x) => x.id === rule.id).map((x) => [x.name, x.change]), [["Запись камеры A", "broken"]], "шаг называет правило без цели");
    assert.ok(hit.every((x) => x.change === "broken"), "у удаления — только broken");
    assert.eq((await env.ok("GET", `/rules/${rule.id}`)).steps[0].target.gone, [a.name], "правило осталось, цель — в gone");
  }, { needs: ["createOperation", "createRule", "getRule", "kind:camera", "feature:ruleSteps"] });

  test("Шаги правил (0.57.0): система без возможности ruleSteps — шаг createRule отказ NOT_SUPPORTED, broken шаг не называет", async () => {
    const caps = ApiTest.caps();
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: Object.assign({}, caps, { features: caps.features.filter((f) => f !== "ruleSteps") }) } } });
    const c = liveCams().find((d) => !FX.devices.some((x) => x.parentId === d.id));
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      { uid: c.id, patch: { properties: { login: "op" } } },
      { uid: c.id, createRule: ruleOn(c.id, "Без шагов правил") },
    ], expectedVersions: await vers(env, [c.id]) });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null], ["fail", "NOT_SUPPORTED"]], "правка выполнена, шаг правила — NOT_SUPPORTED");
    assert.eq((await env.list("/rules")).filter((r) => r.name === "Без шагов правил").length, 0, "правила нет");
    const rule = await env.ok("POST", "/rules", ruleOn(c.id, "Запись камеры без шагов"));
    const del = await env.runOperation({ idempotencyKey: key(), items: [{ uid: c.id, delete: true }], expectedVersions: await vers(env, [c.id]) });
    assert.eq(del.items.map((x) => x.state), ["ok"], "камера удалена");
    assert.ok(!(del.items[0].rules || []).some((x) => x.change === "broken"), "без ruleSteps шаг не называет broken");
    assert.eq((await env.ok("GET", `/rules/${rule.id}`)).steps[0].target.gone, [c.name], "правило осталось, цель — в gone, как раньше");
  }, { needs: ["createOperation", "createRule", "getRule", "listRules", "kind:camera"] });

  // Автоправило записи по движению (с 0.49.0; с 0.50.0 — только по флагу autoRules=true): правило «движение — запись» камеры
  // создаёт и снимает сам сервер. Набор — без правил: правила набора уже пишут камеры по движению
  const noRules = () => makeEnv({ fixturePatch: { rules: [] } });
  const recCam = () => liveCams().find((d) => d.archiveId);
  const autoName = (c) => `${c.name} — запись по движению`;
  const AUTO = "?autoRules=true";
  const verOf = async (env, uid) => (await env.ok("GET", `/units/${uid}`)).version;
  // Операция до конца; flag — с autoRules=true
  const runOp = async (env, items, versions, flag = true) => env.finished((await env.ok("POST", `/operations${flag ? AUTO : ""}`, { idempotencyKey: key(), items, expectedVersions: versions })).id, 100);
  const setMode = async (env, c, recordMode, flag = true) => runOp(env, [{ uid: c.id, patch: { properties: { recordMode } } }], { [c.id]: await verOf(env, c.id) }, flag);
  const revert = async (env, op) => env.finished((await env.ok("POST", `/operations/${op.id}/revert`)).id);
  const ruleSeen = (x) => (x.rules || []).map((r) => [r.id, r.change]);
  // Правило пользователя: движение камеры — запись камеры события
  const myMotionRule = (uid, name) => Object.assign(ruleOn(uid, name), { start: "event", runMode: "always",
    triggers: [{ source: "unit", kinds: ["camera"], event: "motion", target: camTarget(uid), match: {} }],
    steps: [{ type: "unitAction", action: "record", target: { include: [], exclude: [], gone: [], fromEvent: true }, params: { duration: "event", afterSec: 10 } }] });
  const newCam = (domainId, name, props) => ({ kind: "camera", name, domainId, properties: Object.assign({ ip: "10.9.9.9", port: 80, vendor: "Hikvision", model: "DS-2CD2143G2", login: "admin", password: "x" }, props) });
  // С 0.57.0 автоправило ведёт только система с возможностью autoRules (запрос владельца 151202Z, п. 2); правило узнают по
  // Rule.auto, «система» в авторе — подпись
  const AUTO_NEEDS = ["feature:autoRules", "createOperation", "revertOperation", "createRule", "getRule", "kind:camera", "action:camera/record/duration=event"];

  test("Автоправило (с 0.50.0): без флага autoRules сервер правил не создаёт — ни шаг patch, ни POST /units, ни PATCH /units", async () => {
    const env = await noRules();
    const c = recCam(), d = liveCams().find((x) => x.archiveId && x.id !== c.id);
    const op = await setMode(env, c, "motion", false);
    assert.eq([op.ok, "rules" in op.items[0]], [1, false], "шаг выполнен, правил нет");
    const res = await env.ok("POST", "/units", { idempotencyKey: key(), items: [newCam(c.domainId, "Камера — без флага", { recordMode: "motion" })] });
    assert.ok(!("rules" in res.done[0]), "строка POST /units — без rules");
    await env.ok("PATCH", `/units/${d.id}`, { properties: { recordMode: "motion" } }, { "If-Match": `"${await verOf(env, d.id)}"` });
    assert.eq(await env.list("/rules"), [], "правил нет");
  }, { needs: AUTO_NEEDS.concat(["createUnits", "patchUnit", "listRules"]) });

  test("Автоправило (0.57.0): система без возможности autoRules флаг пропускает — правила нет, ответ без rules", async () => {
    const caps = ApiTest.caps();
    const env = await makeEnv({ fixturePatch: { rules: [], reference: { capabilities: Object.assign({}, caps, { features: caps.features.filter((f) => f !== "autoRules") }) } } });
    const c = recCam();
    const op = await setMode(env, c, "motion");
    assert.eq([op.ok, "rules" in op.items[0]], [1, false], "шаг выполнен, правил нет");
    assert.eq(await env.list("/rules"), [], "правил нет");
  }, { needs: AUTO_NEEDS.concat(["listRules"]) });

  test("Автоправило (с 0.50.0): режим «По движению» в шаге patch — сервер создаёт правило записи и называет его в rules; «Отменить» его удаляет", async () => {
    const env = await noRules();
    const c = recCam();
    const op = await setMode(env, c, "motion");
    assert.eq([op.ok, op.failed], [1, 0], "выполнено");
    const made = op.items[0].rules || [];
    assert.eq(made.map((x) => [x.name, x.change]), [[autoName(c), "created"]], "шаг называет правило, которое создал сервер");
    const rule = await env.ok("GET", `/rules/${made[0].id}`);
    assert.eq([rule.auto, rule.triggers[0].event, rule.triggers[0].target.include, rule.steps[0].action, rule.steps[0].target.fromEvent],
      [true, "motion", [{ uid: c.id }], "record", true], "правило: автоправило (auto), движение камеры — запись камеры события");
    const back = await revert(env, op);
    assert.eq(back.items.map((x) => x.state), ["ok"], "откат выполнен");
    assert.eq(ruleSeen(back.items[0]), [[made[0].id, "removed"]], "откат называет снятое правило");
    assert.status(await env.call("GET", `/rules/${made[0].id}`), 404, "NOT_FOUND", "правила после отката нет");
  }, { needs: AUTO_NEEDS });

  test("Автоправило (с 0.50.0): режим ушёл с «По движению» — сервер снимает только своё правило (removed); «Отменить» возвращает его тем же", async () => {
    const env = await noRules();
    const c = recCam();
    const auto = (await setMode(env, c, "motion")).items[0].rules[0];
    const mine = await env.ok("POST", "/rules", myMotionRule(c.id, "Моя запись по движению"));
    const op = await setMode(env, c, "always");
    assert.eq((op.items[0].rules || []).map((x) => [x.id, x.name, x.change]), [[auto.id, autoName(c), "removed"]], "шаг называет снятое правило");
    assert.status(await env.call("GET", `/rules/${auto.id}`), 404, "NOT_FOUND", "правила сервера нет");
    assert.eq((await env.ok("GET", `/rules/${mine.id}`)).version, mine.version, "правило пользователя не тронуто");
    const back = await revert(env, op);
    assert.eq(ruleSeen(back.items[0]), [[auto.id, "created"]], "откат называет возвращённое правило");
    assert.eq((await env.ok("GET", `/rules/${auto.id}`)).name, autoName(c), "правило вернулось тем же");
  }, { needs: AUTO_NEEDS });

  test("Автоправило (с 0.50.0): камеру уже пишет по движению правило пользователя — сервер своё не создаёт", async () => {
    const env = await noRules();
    const c = recCam();
    await env.ok("POST", "/rules", myMotionRule(c.id, "Моя запись по движению"));
    const op = await setMode(env, c, "motion");
    assert.eq([op.ok, "rules" in op.items[0]], [1, false], "выполнено, правил в шаге нет");
    assert.eq((await env.list("/rules")).map((r) => r.name), ["Моя запись по движению"], "правило одно — пользователя");
  }, { needs: AUTO_NEEDS.concat(["listRules"]) });

  test("Автоправило: правило пользователя в состоянии refused камеру не пишет — сервер создаёт своё", async () => {
    const env = await noRules();
    const c = recCam(), d = liveCams().find((x) => x.id !== c.id);
    const rule = myMotionRule(c.id, "Моя запись по движению");
    rule.steps = rule.steps.concat({ type: "unitAction", action: "record", target: camTarget(d.id), params: { duration: "event", afterSec: 10 } });
    const mine = await env.ok("POST", "/rules", rule);
    const del = await env.call("DELETE", `/units/${d.id}`, undefined, { "If-Match": `"${await verOf(env, d.id)}"` });
    assert.ok([200, 202, 204].includes(del.status), "камера второго шага удалена: " + del.status);
    await ApiTest.settle();
    assert.eq((await env.ok("GET", `/rules/${mine.id}`)).status.state, "refused", "правило пользователя не срабатывает");
    const op = await setMode(env, c, "motion");
    assert.eq((op.items[0].rules || []).map((x) => [x.name, x.change]), [[autoName(c), "created"]], "сервер создал автоправило");
  }, { needs: AUTO_NEEDS.concat(["deleteUnit"]) });

  test("Автоправило (с 0.50.0): любая правка камеры, которая пишет по движению без правила, создаёт правило (как ChangeConfig Axxon One)", async () => {
    const env = await noRules();
    const c = recCam();
    await setMode(env, c, "motion", false);
    const op = await runOp(env, [{ uid: c.id, patch: { properties: { login: "op" } } }], { [c.id]: await verOf(env, c.id) });
    assert.eq((op.items[0].rules || []).map((x) => [x.name, x.change]), [[autoName(c), "created"]], "правка логина с флагом — правило создано");
  }, { needs: AUTO_NEEDS });

  test("Автоправило (с 0.50.0): POST /units с флагом — камера с записью по движению, строка done называет правило сервера", async () => {
    const env = await noRules();
    const c = recCam();
    const res = await env.ok("POST", `/units${AUTO}`, { idempotencyKey: key(), items: [
      newCam(c.domainId, "Камера — автоправило", { recordMode: "motion" }),
      newCam(c.domainId, "Камера — без движения", { ip: "10.9.9.10" }),
    ] });
    assert.eq(res.failed, [], "созданы");
    assert.eq((res.done[0].rules || []).map((x) => [x.name, x.change]), [["Камера — автоправило — запись по движению", "created"]], "строка называет правило");
    assert.ok(!("rules" in res.done[1]), "камера без записи по движению — без rules");
    const rule = await env.ok("GET", `/rules/${res.done[0].rules[0].id}`);
    assert.eq([rule.auto, rule.triggers[0].target.include], [true, [{ uid: res.done[0].units[0].uid }]], "правило новой камеры");
  }, { needs: AUTO_NEEDS.concat(["createUnits"]) });

  test("Автоправило (с 0.50.0): PATCH /units/{uid}?autoRules=true — правило в rules одиночной правки; «Отменить» его удаляет", async () => {
    const env = await noRules();
    const c = recCam();
    await env.ok("PATCH", `/units/${c.id}${AUTO}`, { properties: { recordMode: "motion" } }, { "If-Match": `"${await verOf(env, c.id)}"` });
    const single = (await env.list("/operations")).find((o) => o.single && o.items[0].targetId === c.id);
    const made = single.items[0].rules || [];
    assert.eq(made.map((x) => [x.name, x.change]), [[autoName(c), "created"]], "одиночная правка называет правило");
    const back = await revert(env, single);
    assert.eq(ruleSeen(back.items[0]), [[made[0].id, "removed"]], "откат снял правило");
    assert.status(await env.call("GET", `/rules/${made[0].id}`), 404, "NOT_FOUND", "правила нет");
  }, { needs: AUTO_NEEDS.concat(["patchUnit", "listOperations"]) });

  test("Автоправило (с 0.50.0): строка extraArchives с режимом motion — тоже запись по движению", async () => {
    const env = await noRules();
    // Второе хранилище камеры: локальное её сервера или сетевое
    const pair = liveCams().map((c) => [c, FX.archives.find((a) => a.id !== c.archiveId && ((a.kind === "local" && a.serverId === c.serverId) || a.kind === "network"))]).find(([c, a]) => c.archiveId && a && !c.extraArchives);
    assert.ok(pair, "есть камера и второе хранилище её сервера");
    const [c, a] = pair;
    const op = await runOp(env, [{ uid: c.id, patch: { properties: { extraArchives: [{ archiveId: a.id, recordMode: "motion", stream: "main" }] } } }], { [c.id]: await verOf(env, c.id) });
    assert.eq([op.items[0].state, (op.items[0].rules || []).map((x) => [x.name, x.change])], ["ok", [[autoName(c), "created"]]], "строка motion — правило создано");
    const off = await runOp(env, [{ uid: c.id, patch: { properties: { extraArchives: [] } } }], { [c.id]: await verOf(env, c.id) });
    assert.eq((off.items[0].rules || []).map((x) => x.change), ["removed"], "строку сняли — правило снято");
  }, { needs: AUTO_NEEDS });

  test("Автоправило (с 0.50.0): шаг createUnit — новая камера с записью по движению получает правило; откат снимает камеру и правило", async () => {
    const env = await noRules();
    // Камера под IP-сервером (регистратор): шаг createUnit создаёт её дочерней
    const ip = FX.devices.find((d) => d.type === "ipsrv" && FX.servers.find((s) => s.id === d.serverId)?.online);
    const spec = newCam(ip.domainId, "Камера шага", { recordMode: "motion" });
    delete spec.domainId;
    const op = await runOp(env, [{ uid: ip.id, createUnit: spec }], {});
    assert.eq([op.items[0].state, (op.items[0].rules || []).map((x) => [x.name, x.change])], ["ok", [["Камера шага — запись по движению", "created"]]], "шаг называет правило: " + JSON.stringify(op.items[0]));
    const back = await revert(env, op);
    assert.eq(ruleSeen(back.items[0]), [[op.items[0].rules[0].id, "removed"]], "откат создания снял правило");
  }, { needs: AUTO_NEEDS.concat(["under:camera"]) });

  test("Автоправило (с 0.50.0): правило, которое изменил пользователь, сервер не удаляет — ни правкой камеры, ни откатом", async () => {
    const env = await noRules();
    const c = recCam();
    const op = await setMode(env, c, "motion");
    const r = await env.ok("GET", `/rules/${op.items[0].rules[0].id}`);
    const KEYS = ["name", "enabled", "logOnly", "logOnlySince", "start", "runMode", "operatorMenu", "ratePerMinute", "windowSec", "runAt", "repeat", "triggers", "conditions", "steps", "owner", "purpose", "serverId", "runAsRoleId", "allowChain"];
    const body = Object.fromEntries(KEYS.map((k) => [k, r[k]]));
    const mine = await env.ok("PUT", `/rules/${r.id}`, Object.assign(body, { name: "Ворота — моя запись" }), { "If-Match": `"${r.version}"` });
    assert.eq(mine.auto === true, false, "правило изменил пользователь: пометки auto нет");
    const back = await revert(env, op);
    assert.ok(!("rules" in back.items[0]), "откат шага правило не снял");
    const off = await setMode(env, c, "motion");
    const gone = await setMode(env, c, "always");
    assert.eq([off.items[0].rules, gone.items[0].rules], [undefined, undefined], "правка камеры правило не трогает");
    assert.eq((await env.ok("GET", `/rules/${r.id}`)).name, "Ворота — моя запись", "правило осталось");
  }, { needs: AUTO_NEEDS.concat(["putRule"]) });

  test("Автоправило (с 0.50.0): удаление камеры снимает её автоправило — removed, не broken; удаление хранилища, после которого камера не пишет по движению, — тоже", async () => {
    const env = await noRules();
    const cams = liveCams().filter((d) => d.archiveId && !FX.devices.some((x) => x.parentId === d.id && x.type !== "det"));
    const [a, b] = [cams[0], cams.find((d) => d.archiveId !== cams[0].archiveId)];
    const ra = (await setMode(env, a, "motion")).items[0].rules[0];
    const op = await runOp(env, [{ uid: a.id, delete: true }], { [a.id]: await verOf(env, a.id) }, false);
    assert.eq(ruleSeen(op.items[0]), [[ra.id, "removed"]], "шаг удаления называет снятое правило");
    assert.status(await env.call("GET", `/rules/${ra.id}`), 404, "NOT_FOUND", "правила нет");
    const rb = (await setMode(env, b, "motion")).items[0].rules[0];
    const arch = await env.ok("GET", `/units/${b.archiveId}`);
    const del = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: arch.uid, version: arch.version }] });
    assert.eq(del.failed, [], "хранилище удалено");
    const now = (await env.ok("GET", `/units/${b.id}`)).properties;
    if (now.recordMode !== "motion" && !(now.extraArchives || []).some((x) => x.recordMode === "motion")) assert.status(await env.call("GET", `/rules/${rb.id}`), 404, "NOT_FOUND", "камера не пишет по движению — правила нет");
    else assert.eq((await env.ok("GET", `/rules/${rb.id}`)).id, rb.id, "камера пишет по движению — правило осталось");
  }, { needs: AUTO_NEEDS.concat(["deleteObjects"]) });

  test("Автоправило (с 0.50.0): повтор после отката возвращает правило тем же id; новый откат снова его снимает", async () => {
    const env = await noRules();
    const c = recCam();
    const op = await setMode(env, c, "motion");
    const id = op.items[0].rules[0].id;
    const back = await revert(env, op);
    const redo = await env.finished((await env.ok("POST", `/operations/${op.id}/redo`)).id);
    assert.eq(ruleSeen(redo.items[0]), [[id, "created"]], "повтор вернул правило тем же id");
    const back2 = await revert(env, redo);
    assert.eq(ruleSeen(back2.items[0]), [[id, "removed"]], "новый откат снял его");
  }, { needs: AUTO_NEEDS.concat(["redoOperation"]) });

  ApiTest.loaded("api-bulk.js");
})();
