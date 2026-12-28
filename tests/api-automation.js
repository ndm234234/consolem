/* Тесты API: что система объявляет об «Автоматизации» (события и действия объектов — описания видов UnitKind.events,
   actions с ruleAction; остальное — reference.rule*), поля правила, действия детектора, права при записи правила, ход с
   ответом оператора, правила на несколько доменов. */
(() => {
  ApiTest.fileLayer("mechanism");
  const { test, makeEnv, assert } = ApiTest;
  const FX = ApiTest.FX;
  const ref = FX.reference;
  const CONTENT = ["name", "enabled", "logOnly", "logOnlySince", "start", "runMode", "operatorMenu", "ratePerMinute", "windowSec", "runAt", "repeat",
    "triggers", "conditions", "steps", "owner", "purpose", "serverId", "runAsRoleId", "allowChain"];
  const body = (r, over) => Object.assign(Object.fromEntries(CONTENT.map((k) => [k, JSON.parse(JSON.stringify(r[k]))])), over || {});
  const etag = (r) => ({ "If-Match": `"${r.version}"` });
  // Цель: объект по uid, область — {area, uid}
  const dev = (uid) => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
  const area = (a, uid) => ({ include: [{ area: a, uid }], exclude: [], gone: [], fromEvent: false });
  const cam = FX.devices.find((d) => d.type === "camera" && d.online && d.enabled);
  // Действие на объекте: команда вида с ruleAction
  const act = (action, target, params) => ({ type: "unitAction", action, target, params: params || {} });
  const with_ = (a, params) => Object.assign({}, a, { params: Object.assign({}, a.params, params) });
  const at_ = (a, target) => Object.assign({}, a, { target });
  const step = act("record", dev(cam && cam.id), { duration: "min", minutes: 5 });
  const blank = (over) => Object.assign({
    name: "Проверка", enabled: true, logOnly: false, logOnlySince: null, start: "manual", runMode: "manual", operatorMenu: false, ratePerMinute: 6, windowSec: 0,
    runAt: null, repeat: "skip", triggers: [], conditions: [], steps: [step],
    owner: "admin", purpose: "", serverId: null, runAsRoleId: null, allowChain: true,
  }, over || {});
  // Каталог без действия: у видов (действие на объекте) и в справочнике (действие без объекта)
  const kindsWith = (fn) => FX.kinds.map((k) => fn(JSON.parse(JSON.stringify(k))));
  const noAction = (action) => ({
    kinds: kindsWith((k) => Object.assign(k, k.actions ? { actions: k.actions.filter((a) => a.id !== action) } : {})),
    reference: { ruleActions: ref.ruleActions.filter((a) => a.action !== action) },
  });
  const issue = (res) => res.body.params.issue.code;

  /* ----- Каталог ----- */

  test("Каталог: события и действия объектов — в описаниях видов; в справочнике — способы запуска, области целей, действия без объекта", async () => {
    const env = await makeEnv();
    const r = await env.ok("GET", "/reference");
    assert.ok(r.ruleStarts.length > 0 && r.ruleTargets.areas.length > 0 && r.ruleActions.length > 0, "каталог не пуст");
    assert.ok(r.ruleTargets.areas.every((k) => ["folder", "server", "domain", "archive"].includes(k)), "области целей — из контракта");
    assert.ok(!("ruleTriggers" in r) && !("eventKinds" in r) && r.ruleActions.every((a) => !("deviceTypes" in a)), "событий и действий устройств в справочнике нет");
    const camera = await env.ok("GET", "/kinds/camera");
    assert.ok(camera.events.some((e) => e.id === "motion" && e.ends) && camera.actions.some((a) => a.id === "record" && a.ruleAction && a.ruleOnly), "у камеры: события и действия правил");
  }, { needs: ["kind:camera"] });

  test("Цель события: хранилище целиком — область archive, вид хранилища archive.*; камера в этой области — ошибка", async () => {
    const units = FX.units || [];
    const st = units.find((u) => /^archive\./.test(u.kind) && units.some((v) => v.kind === "volume" && v.parentId === u.uid));
    if (!st) ApiTest.skip("в наборе нет хранилища с томами");
    const env = await makeEnv();
    // Области называет система, а не набор
    if (!(await env.ok("GET", "/reference")).ruleTargets.areas.includes("archive")) ApiTest.skip("система не объявила область archive (reference.ruleTargets.areas)");
    const trig = (target) => ({ source: "unit", kinds: ["volume"], event: "volume.error", target, match: {} });
    const rule = (target) => blank({ start: "event", runMode: "always", triggers: [trig(target)] });
    const made = await env.ok("POST", "/rules", rule(area("archive", st.uid)));
    assert.eq(made.triggers[0].target.include, [{ area: "archive", uid: st.uid }], "область хранилища сохранена");
    const bad = await env.call("POST", "/rules", rule(area("archive", cam.id)));
    assert.eq(bad.status, 422, "камера — не хранилище: область archive с ней — ошибка, как у чужого вида раньше");
    assert.ok(JSON.stringify(bad.body).includes("rule.targetGone"), "причина — битая цель: " + JSON.stringify(bad.body).slice(0, 200));
    const shared = units.find((u) => u.kind === "domain.shared");
    if (shared) {
      const old = await env.call("POST", "/rules", rule(area("domain", shared.uid)));
      assert.ok(old.status === 422 && JSON.stringify(old.body).includes("rule.targetGone"), "вид domain.shared в области domain — битая цель, как раньше");
    }
  }, { needs: ["kind:camera", "kind:volume", "ruleEvent:volume.volume.error"] });

  test("Каталог: включённое вне каталога — 422 NOT_SUPPORTED с полем и причиной, выключенное хранится и читается", async () => {
    const env = await makeEnv({ fixturePatch: noAction("preset") });
    const s = act("preset", dev(cam.id), { preset: 1 });
    const bad = await env.call("POST", "/rules", blank({ steps: [s] }));
    assert.status(bad, 422, "NOT_SUPPORTED");
    assert.eq([bad.body.field, issue(bad), bad.body.params.issue.params.action], ["steps", "action.notDeclared", "preset"], "шаг и причина");
    const off = await env.call("POST", "/rules", blank({ enabled: false, steps: [s] }));
    assert.status(off, 201, null, "выключенное хранится");
    const read = await env.ok("GET", `/rules/${off.body.id}`);
    assert.eq(read.steps[0].action, "preset", "шаг не потерян");
    const up = await env.ok("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [{ ruleId: read.id, version: read.version, set: { enabled: true } }] });
    assert.eq(up.failed.map((x) => x.code), ["NOT_SUPPORTED"], "включить группой нельзя");
    const put = await env.call("PUT", `/rules/${read.id}`, body(read, { enabled: true }), etag(read));
    assert.status(put, 422, "NOT_SUPPORTED", "включить правкой нельзя");
  }, { needs: ["kind:camera", "putRule", "updateRules"] });

  test("Каталог: уже включённое вне каталога не запускается — 409 NOT_RUNNABLE, причина кодом", async () => {
    const r = FX.rules.find((x) => x.enabled && x.steps.some((s) => s.action));
    const a = r.steps.find((s) => s.action).action;
    const env = await makeEnv({ fixturePatch: noAction(a) });
    const res = await env.call("POST", `/rules/${r.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.status(res, 409, "NOT_RUNNABLE");
    assert.eq(res.body.params.reason.code, "action.notDeclared", "причина");
    assert.eq((await env.ok("GET", `/rules/${r.id}`)).status.state, "refused", "сервер говорит: отказано");
  });

  test("Каталог: способ запуска, вид цели, «устройство из события», значение и поле действия", async () => {
    // Запись — только на минуты: у действия record камеры нет afterSec, duration — только min
    const minutesOnly = (k) => {
      (k.actions || []).filter((a) => a.id === "record" && a.ruleAction).forEach((a) => {
        delete a.params.properties.afterSec;
        a.params.properties.duration.enum = ["min"];
      });
      return k;
    };
    const env = await makeEnv({ fixturePatch: { kinds: kindsWith(minutesOnly), reference: { ruleStarts: ["manual", "event"], ruleTargets: { areas: [], fromEvent: false } } } });
    const say = async (over, field, code) => {
      const res = await env.call("POST", "/rules", blank(over));
      assert.status(res, 422, "NOT_SUPPORTED", code);
      assert.eq([res.body.field, issue(res)], [field, code], code);
    };
    await say({ start: "schedule", runMode: "always", runAt: { days: [1], time: "10:00" } }, "start", "rule.startNotDeclared");
    const folder = FX.folders[0];
    await say({ steps: [at_(step, area("folder", folder.id))] }, "steps", "target.notDeclared");
    await say({ steps: [at_(step, { include: [], exclude: [], gone: [], fromEvent: true })] }, "steps", "target.notDeclared");
    await say({ steps: [with_(step, { duration: "event" })] }, "steps", "action.fieldNotDeclared");
    await say({ steps: [with_(step, { afterSec: 5 })] }, "steps", "action.fieldNotDeclared");
    assert.status(await env.call("POST", "/rules", blank()), 201, null, "объявленное сохраняется");
  }, { needs: ["kind:camera"] });

  test("Каталог: событие и условие вне справочника — поле раздела", async () => {
    const env = await makeEnv({ fixturePatch: {
      kinds: kindsWith((k) => Object.assign(k, k.events ? { events: k.events.filter((e) => e.id !== "motion") } : {})),
      reference: { ruleConditions: ref.ruleConditions.filter((c) => c.kind !== "online") },
    } });
    const tr = { source: "unit", kinds: ["camera"], event: "motion", target: dev(cam.id), match: {} };
    const a = await env.call("POST", "/rules", blank({ start: "event", runMode: "always", triggers: [tr] }));
    assert.status(a, 422, "NOT_SUPPORTED");
    assert.eq([a.body.field, issue(a)], ["triggers", "trigger.notDeclared"], "событие");
    const b = await env.call("POST", "/rules", blank({ conditions: [{ kind: "online", target: dev(cam.id) }] }));
    assert.status(b, 422, "NOT_SUPPORTED");
    assert.eq([b.body.field, issue(b)], ["conditions", "cond.notDeclared"], "условие");
  }, { needs: ["kind:camera"] });

  /* ----- Каталог правил без VMS (с 0.31.0): проверки — reference.ruleChecks, поля действий — по schema, область цели — по
     раскладке ruleTargets.areaLayouts. Виды и объекты — из самой системы (GET /kinds, GET /units), а не из кодов VMS ----- */

  // Объект правил системы: первый объект вида с событиями правил (или с действиями правил, если events = false)
  async function ruleUnit(env, events) {
    const ks = (await env.ok("GET", "/kinds")).items.filter((k) => (events === false ? (k.actions || []).some((a) => a.ruleAction) : (k.events || []).some((e) => e.rule !== false)));
    for (const k of ks) {
      const l = await env.list(`/units?kind=${encodeURIComponent(k.kind)}&limit=1`);
      if (l.length) return l[0];
    }
    return null;
  }
  // Действие без объекта механизма (net.http) и правило из шагов. Система, которая его не объявила, получает его в
  // каталоге на прогон (withHttp)
  const http = (over) => Object.assign({ source: "net", action: "http", url: "http://example.invalid/hook" }, over || {});
  const HTTP_DECL = { source: "net", action: "http", fields: [{ id: "method", optional: true, schema: { type: "string", enum: ["GET", "POST", "PUT", "DELETE"] } }, { id: "url" }] };
  const withHttp = (acts) => (acts.some((a) => a.source === "net" && a.action === "http") ? acts : acts.concat(HTTP_DECL));
  const sysRule = (steps) => blank({ steps });
  // Все узлы ветки под nodeId в раскладке layout (GET /tree/children вглубь; узел группы — шаг пути, не объект)
  async function branch(env, layout, nodeId) {
    const out = [], queue = [nodeId];
    while (queue.length) {
      const at = queue.shift();
      for (const n of await env.list(`/tree/children?layout=${encodeURIComponent(layout)}&parentId=${at}&limit=1000`)) {
        if (!n.group) out.push(n);
        if (n.hasChildren) queue.push(n.id);
      }
    }
    return out;
  }
  // Задевает ли событие объекта uid правило с этой целью: пробный запуск с одним событием — event.came или нет
  async function hears(env, trigger, uid) {
    const r = blank({ enabled: false, start: "event", runMode: "always", triggers: [trigger], steps: [http()] });
    const f = await env.ok("POST", "/rules/test", { ruleId: null, rule: r, events: [{ source: "unit", event: trigger.event, match: {}, deviceId: uid }], at: null, branches: {}, log: false });
    return f.checks.some((c) => c.code === "event.came");
  }

  test("Каталог правил: проверка не из ruleChecks — 422 NOT_SUPPORTED control.notDeclared", async () => {
    const ctl = ref.ruleControls.some((c) => c.control === "check") ? ref.ruleControls : ref.ruleControls.concat({ control: "check", branches: ["yes", "no"] });
    const env = await makeEnv({ fixturePatch: { reference: { ruleControls: ctl, ruleChecks: [{ what: "online" }], ruleActions: withHttp(ref.ruleActions) } } });
    const u = await ruleUnit(env);
    assert.ok(u, "у системы есть объект правил");
    const ck = (what, over) => Object.assign({ control: "check", what, target: dev(u.uid), yes: [], no: [] }, over || {});
    const bad = await env.call("POST", "/rules", sysRule([http(), ck("armed")]));
    assert.status(bad, 422, "NOT_SUPPORTED", "armed нет в ruleChecks");
    assert.eq([bad.body.field, issue(bad), bad.body.params.issue.params], ["steps", "control.notDeclared", { control: "check", what: "armed" }], "шаг и причина");
    assert.status(await env.call("POST", "/rules", sysRule([http(), ck("online")])), 201, null, "online объявлена — правило сохраняется");
    assert.status(await env.call("POST", "/rules", Object.assign(sysRule([http(), ck("armed")]), { enabled: false })), 201, null, "выключенное хранится");
  }, { needs: ["createRule"] });

  test("Поле действия по schema: значение вне enum — action.fieldNotDeclared", async () => {
    // net.http.method — значения задаёт schema (enum; options снято в 0.32.0)
    const acts = withHttp(ref.ruleActions).map((a) => (a.source === "net" && a.action === "http"
      ? Object.assign({}, a, { fields: a.fields.filter((f) => f.id !== "method").concat({ id: "method", optional: true, schema: { type: "string", enum: ["GET", "POST"] } }) }) : a));
    const env = await makeEnv({ fixturePatch: { reference: { ruleActions: acts } } });
    const bad = await env.call("POST", "/rules", sysRule([http({ method: "PUT" })]));
    assert.status(bad, 422, "NOT_SUPPORTED", "PUT вне enum");
    assert.eq([bad.body.field, issue(bad), bad.body.params.issue.params.field], ["steps", "action.fieldNotDeclared", "method"], "поле");
    assert.status(await env.call("POST", "/rules", sysRule([http({ method: "POST" })])), 201, null, "значение из enum");
  }, { needs: ["createRule"] });

  // С 0.54.0 вариант «действие системы» в RuleAction открыт (запрос владельца 151202Z, п. 4): поля действия задаёт только
  // каталог reference.ruleActions[].fields. Новое действие с новым полем приходит каталогом, без правки схемы контракта
  test("Действие системы (0.54.0): новое действие и его поле — только каталогом; поле не из каталога — action.fieldNotDeclared; тип — по schema каталога", async () => {
    // Код — не из каталога demo: ntf.sms там есть с 0.110.0, со своими полями
    const SMS = { source: "ntf", action: "pager", fields: [{ id: "phone", schema: { type: "string" } }, { id: "retries", optional: true, schema: { type: "integer" } }] };
    const env = await makeEnv({ fixturePatch: { reference: { ruleActions: ref.ruleActions.concat(SMS) } } });
    const sms = (extra) => sysRule([Object.assign({ source: "ntf", action: "pager", phone: "+70000000000" }, extra)]);
    const ok = await env.call("POST", "/rules", sms({ retries: 2 }));
    assert.status(ok, 201, null, "новое действие с полями из каталога сохраняется");
    assert.eq([ok.body.steps[0].phone, ok.body.steps[0].retries], ["+70000000000", 2], "поля нового действия — в ответе как есть");
    const stray = await env.call("POST", "/rules", sms({ volume: 5 }));
    assert.status(stray, 422, "NOT_SUPPORTED", "поле не из каталога");
    assert.eq([stray.body.field, issue(stray), stray.body.params.issue.params.field], ["steps", "action.fieldNotDeclared", "volume"], "поле volume");
    const old = await env.call("POST", "/rules", sms({ subject: "s" }));
    assert.eq([old.status, issue(old), old.body.params.issue.params.field], [422, "action.fieldNotDeclared", "subject"], "поле схемы до 0.54.0, но не из fields этого действия");
    const typ = await env.call("POST", "/rules", sms({ retries: "два" }));
    assert.status(typ, 422, "VALIDATION_FAILED", "значение не по типу schema каталога");
    assert.status(await env.call("POST", "/rules", Object.assign(sms({ volume: 5 }), { enabled: false })), 201, null, "выключенное правило с полем не из каталога хранится");
    // Шаг управления или команда объекта с source и action — не действие системы: открытый вариант не пропускает их мимо своей схемы
    const off = (step) => Object.assign(sysRule([step]), { enabled: false });
    assert.status(await env.call("POST", "/rules", off({ control: "check", what: "online", source: "ntf", action: "sms" })), 422, "VALIDATION_FAILED", "шаг check с source");
    assert.status(await env.call("POST", "/rules", off({ type: "unitAction", action: "record", target: null, params: {}, source: "ntf" })), 422, "VALIDATION_FAILED", "команда объекта с source");
  }, { needs: ["createRule"] });

  // Раскладка клиента: id раскладок — enum у schema поля layoutId. Система без client.layout — SKIP по needs, а не пустой PASS
  test("Поле действия по schema: раскладка клиента вне enum у layoutId — action.fieldNotDeclared", async () => {
    const lay = ref.ruleActions.find((a) => a.source === "client" && a.action === "layout");
    const f = lay && lay.fields.find((x) => x.id === "layoutId");
    assert.ok(f && f.schema && Array.isArray(f.schema.enum) && f.schema.enum.length, "у client.layout поле layoutId с непустым schema.enum");
    const env2 = await makeEnv();
    const role = FX.access.roles[0].id;
    const one = (layoutId) => sysRule([{ source: "client", action: "layout", layoutId, roleId: role }]);
    const no = await env2.call("POST", "/rules", one("00000000-0000-4000-8000-000000000000"));
    assert.status(no, 422, "NOT_SUPPORTED", "раскладки нет в enum");
    assert.eq([issue(no), no.body.params.issue.params.field], ["action.fieldNotDeclared", "layoutId"], "поле layoutId");
    assert.status(await env2.call("POST", "/rules", one(f.schema.enum[0])), 201, null, "раскладка из enum");
    assert.ok(f.schema["x-enum-labels"] && f.schema["x-enum-labels"][f.schema.enum[0]], "подпись раскладки — x-enum-labels");
  }, { needs: ["createRule", "ruleAction:client.layout"] });

  // options снято в 0.32.0: поле без schema принимает любое значение, даже если бэкенд по старинке прислал options
  test("Поле действия без schema: значение любое, снятое options не ограничивает", async () => {
    const acts = withHttp(ref.ruleActions).map((a) => (a.source === "net" && a.action === "http"
      ? Object.assign({}, a, { fields: a.fields.filter((f) => f.id !== "method").concat({ id: "method", optional: true, options: ["GET", "POST"] }) }) : a));
    const env = await makeEnv({ fixturePatch: { reference: { ruleActions: acts } } });
    assert.status(await env.call("POST", "/rules", sysRule([http({ method: "PUT" })])), 201, null, "PUT вне снятого options — правило сохраняется");
  }, { needs: ["createRule"] });

  test("Область цели по раскладке: {area: server} задевает те же объекты, что /tree/children servers под этим сервером", async () => {
    const env = await makeEnv();
    // Область сервера — его ветка в раскладке ruleTargets.areaLayouts.server (у demo — servers)
    const lay = ((await env.ok("GET", "/reference")).ruleTargets.areaLayouts || {}).server || "servers";
    const kinds = (await env.ok("GET", "/kinds")).items;
    const evOf = (kind) => ((kinds.find((k) => k.kind === kind) || {}).events || []).find((e) => e.rule !== false);
    // Сервер с самой большой веткой
    let best = null;
    for (const s of FX.servers.filter((x) => x.domainId === FX.domains[0].id).slice(0, 6)) {
      const b = await branch(env, lay, s.id);
      if (!best || b.length > best.b.length) best = { s, b };
    }
    const inBranch = new Set(best.b.map((n) => n.id));
    // Объекты домена с событиями правил: из ветки и вне её, до 6 каждого вида
    const tried = [];
    for (const k of kinds.filter((x) => evOf(x.kind))) {
      const us = (await env.list(`/units?kind=${encodeURIComponent(k.kind)}&limit=1000`)).filter((u) => u.domainId === best.s.domainId);
      tried.push(...us.filter((u) => inBranch.has(u.uid)).slice(0, 6), ...us.filter((u) => !inBranch.has(u.uid)).slice(0, 6));
    }
    const got = [], want = [];
    for (const u of tried) {
      const t = { source: "unit", kinds: [u.kind], event: evOf(u.kind).id, target: area("server", best.s.id), match: {} };
      if (await hears(env, t, u.uid)) got.push(u.uid);
      if (inBranch.has(u.uid)) want.push(u.uid);
    }
    assert.ok(want.length > 0, "в ветке сервера есть объекты с событиями");
    assert.eq(got.sort(), want.sort(), `объекты с событием, которые задевает область сервера «${best.s.name}», — ветка раскладки servers`);
  }, { needs: ["testRule", "layout:servers", "listUnits", "getTreeChildren"] });

  test("Область папки у оркестратора: правило на папку задевает агентов папки", async () => {
    const env = await makeEnv();
    const lay = ((await env.ok("GET", "/reference")).ruleTargets.areaLayouts || {}).folder || "folders";
    const agents = await env.list("/units?kind=agent.agent&limit=1000");
    const fid = agents.map((a) => (a.folders || [])[0]).find(Boolean);
    assert.ok(fid, "агент в папке");
    const inBranch = new Set((await branch(env, lay, fid)).map((n) => n.id));
    const r = sysRule([{ type: "unitAction", action: "start", target: area("folder", fid), params: {} }]);
    const f = await env.ok("POST", "/rules/test", { ruleId: null, rule: Object.assign(r, { enabled: false }), events: [], at: null, branches: {}, log: false });
    const got = f.steps.filter((s) => !s.control && s.deviceId).map((s) => s.deviceId).sort();
    const want = agents.filter((a) => inBranch.has(a.uid)).map((a) => a.uid).sort();
    assert.ok(want.length > 0, "в папке есть агенты");
    assert.eq(got, want, "шаг на агентов папки — ветка раскладки папок");
    const t = { source: "unit", kinds: ["agent.agent"], event: "failed", target: area("folder", fid), match: {} };
    for (const a of agents) assert.eq(await hears(env, t, a.uid), inBranch.has(a.uid), `событие агента «${a.name}»`);
  }, { needs: ["testRule", "kind:agent.agent", "layout:folders", "listUnits", "getTreeChildren"] });

  test("Область цели целиком: предел selectMax область не урезает — шаг доходит до каждого объекта ветки, с раскладкой и без", async () => {
    const env0 = await makeEnv();
    const on = (await env0.ok("GET", "/reference")).ruleTargets;
    const kinds = (await env0.ok("GET", "/kinds")).items;
    const actOf = (kind) => ((kinds.find((k) => k.kind === kind) || {}).actions || []).find((a) => a.ruleAction);
    // Область с раскладкой (сервер, иначе первая из areaLayouts) — узел с самой большой веткой среди объектов этой области
    const al = on.areaLayouts || {};
    const [code, lay] = al.server ? ["server", al.server] : Object.entries(al)[0] || [];
    assert.ok(code, "система объявила раскладку области");
    const homes = await env0.list(`/units?kind=${encodeURIComponent(code)}&limit=50`);
    let best = null;
    for (const h of homes.slice(0, 8)) {
      const b = (await branch(env0, lay, h.uid)).filter((n) => actOf(n.kind));
      if (!best || b.length > best.b.length) best = { h, b };
    }
    // Самый частый в ветке вид с действием правил: шаг — его действие на всю область
    const count = {};
    best.b.forEach((n) => (count[n.kind] = (count[n.kind] || 0) + 1));
    const kind = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    const want = best.b.filter((n) => n.kind === kind).map((n) => n.id).sort();
    assert.ok(want.length > 2, `в ветке больше двух объектов вида ${kind}: ${want.length}`);
    const run = async (env) => {
      const r = sysRule([{ type: "unitAction", action: actOf(kind).id, target: area(code, best.h.uid), params: {} }]);
      const f = await env.ok("POST", "/rules/test", { ruleId: null, rule: Object.assign(r, { enabled: false }), events: [], at: null, branches: {}, log: false });
      return f.steps.filter((s) => !s.control && s.deviceId).map((s) => s.deviceId).filter((id) => want.includes(id)).sort();
    };
    const limits = { selectMax: 2 };
    assert.eq(await run(await makeEnv({ fixturePatch: { reference: { limits } } })), want, `область ${code} по раскладке ${lay}: selectMax 2 — все объекты ветки`);
    // Без строки areaLayouts — область целиком: тоже без предела
    const whole = await run(await makeEnv({ fixturePatch: { reference: { limits, ruleTargets: { areaLayouts: { [code]: null } } } } }));
    assert.ok(whole.length > 2, `область ${code} целиком: selectMax 2 — не урезана (${whole.length} из ${want.length})`);
  }, { needs: ["testRule", "layout:servers", "listUnits", "getTreeChildren"] });

  /* ----- Поля правила ----- */

  test("Правило: годность действия — 30 по умолчанию, 10–600, вне границ — 422", async () => {
    const env = await makeEnv();
    const made = await env.ok("POST", "/rules", blank());
    assert.eq(made.validForSec, 30, "умолчание");
    const put = await env.ok("PUT", `/rules/${made.id}`, body(made, { validForSec: 120 }), etag(made));
    assert.eq(put.validForSec, 120, "сохранено");
    for (const v of [9, 601]) {
      const res = await env.call("PUT", `/rules/${made.id}`, body(put, { validForSec: v }), etag(put));
      assert.status(res, 422, "VALIDATION_FAILED", `значение ${v}`);
      assert.eq(res.body.field, "validForSec", "поле");
    }
    const h = await env.list(`/rules/${made.id}/versions`);
    assert.eq(h[h.length - 1].rule.validForSec, 120, "в истории");
  }, { needs: ["kind:camera", "putRule", "listRuleVersions", "ruleField:validForSec"] });

  test("Правило: состояние от сервера — следит, отказано, не годится, не проверено; у выключенного нет; в версию не входит", async () => {
    const env = await makeEnv();
    const on = await env.ok("POST", "/rules", blank());
    assert.eq(on.status, { state: "watching", reason: "" }, "следит");
    const off = await env.ok("POST", "/rules", blank({ enabled: false }));
    assert.ok(!("status" in off), "выключенное не следит");
    assert.status(await env.call("POST", "/test/events", { type: "device.signal", deviceId: cam.id, online: false }), 200);
    const seen = await env.ok("GET", `/rules/${on.id}`);
    assert.eq([seen.status.state, seen.version], ["unchecked", on.version], "не проверено, версия та же");
    assert.ok(seen.status.reason.includes(cam.name), "причина словами");
    assert.status(await env.call("POST", "/test/events", { type: "device.signal", deviceId: cam.id, online: true }), 200);
    const list = await env.list("/rules");
    assert.eq(list.find((r) => r.id === on.id).status.state, "watching", "в списке — тоже");
  }, { needs: ["kind:camera", "testEvent"] });

  test("Правило: не годится — пресета нет на камере", async () => {
    const dev0 = FX.devices.find((d) => d.type === "camera" && d.presetMax && d.online);
    if (!dev0) return;
    const env = await makeEnv();
    const on = await env.ok("POST", "/rules", blank({ steps: [act("preset", dev(dev0.id), { preset: dev0.presetMax + 1 })] }));
    assert.eq(on.status.state, "unfit", "не годится");
    assert.ok(on.status.reason.includes(String(dev0.presetMax + 1)), "причина: " + on.status.reason);
  }, { needs: ["kind:camera"] });

  test("Правило: уточнение события открыто — любой ключ, тип значения сохраняется, сравнение строгое", async () => {
    const env = await makeEnv();
    const tr = { source: "unit", kinds: ["camera"], event: "motion", target: dev(cam.id), match: { pass: 3 } };
    const made = await env.ok("POST", "/rules", blank({ enabled: false, start: "event", runMode: "always", triggers: [tr] }));
    assert.eq((await env.ok("GET", `/rules/${made.id}`)).triggers[0].match, { pass: 3 }, "как есть, числом");
    const run = (value) => env.ok("POST", "/rules/test", { ruleId: null, rule: body(made), events: [{ source: "unit", event: "motion", deviceId: cam.id, match: { pass: value } }], at: null, branches: {}, log: false });
    assert.ok((await run(3)).checks.some((c) => c.code === "event.came"), "число совпало");
    assert.ok(!(await run("3")).checks.some((c) => c.code === "event.came"), "строка — другое значение");
  }, { needs: ["kind:camera", "testRule"] });

  test("Пробный запуск: поля из уточнения нет в событии — не совпало (event.other), как в запуске правил", async () => {
    const env = await makeEnv();
    const tr = { source: "unit", kinds: ["camera"], event: "motion", target: dev(cam.id), match: { detectorKind: "motion" } };
    const made = await env.ok("POST", "/rules", blank({ enabled: false, start: "event", runMode: "always", triggers: [tr] }));
    const run = (match) => env.ok("POST", "/rules/test", { ruleId: null, rule: body(made), events: [{ source: "unit", event: "motion", deviceId: cam.id, match }], at: null, branches: {}, log: false });
    const without = (await run({})).checks;
    assert.ok(!without.some((c) => c.code === "event.came") && without.some((c) => c.code === "event.other"), "без detectorKind — event.other: " + JSON.stringify(without.map((c) => c.code)));
    assert.ok((await run({ detectorKind: "motion" })).checks.some((c) => c.code === "event.came"), "с полем — совпало");
  }, { needs: ["kind:camera", "testRule"] });

  /* ----- Действия детектора ----- */

  const detect = (over, target) => act("detect", target || dev(cam.id), Object.assign({ detectorKind: "motion", minutes: 10 }, over));
  const scan = (over, target) => act("scan", target || dev(cam.id), Object.assign({ detectorKind: "motion" }, over));

  test("Детектор на время и проверка архива: в каталоге, сохраняются, выполняются в запуске", async () => {
    const env = await makeEnv();
    const camera = await env.ok("GET", "/kinds/camera");
    const a = camera.actions.find((x) => x.id === "detect"), b = camera.actions.find((x) => x.id === "scan");
    assert.eq([a.ruleAction, b.ruleAction, Object.keys(b.params.properties), a.params.required], [true, true, ["detectorKind", "beforeSec", "afterSec", "archive", "params"], ["detectorKind", "minutes"]], "каталог — действия вида");
    assert.ok(a.params.properties.detectorKind.enum.includes("motion"), "виды детекторов — перечисление параметра");
    const c = FX.devices.find((d) => d.type === "camera" && d.online && d.enabled && d.archiveId);
    const made = await env.ok("POST", "/rules", blank({ steps: [detect({ params: "{\"limit\":3}" }, dev(c.id)), scan({ beforeSec: 30, afterSec: 90, archive: c.archiveId }, dev(c.id))] }));
    assert.eq([made.steps[1].params.beforeSec, made.steps[1].params.afterSec, made.steps[0].params.params], [30, 90, "{\"limit\":3}"], "поля");
    const f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(f.steps.map((s) => [s.action.action, ApiTest.outcome(s)]), [["detect", "ok"], ["scan", "ok"]], "трасса");
  }, { needs: ["kind:camera", "ruleAction:camera.detect", "ruleAction:camera.scan"] });

  test("Детектор на время и проверка архива: границы и пустое окно — 422 RULE_INVALID, выключенное хранится", async () => {
    const env = await makeEnv();
    const bad = await env.call("POST", "/rules", blank({ steps: [detect({ minutes: 1441 })] }));
    assert.status(bad, 422, "RULE_INVALID");
    assert.eq(issue(bad), "action.field", "минуты");
    const none = await env.call("POST", "/rules", blank({ steps: [detect({ detectorKind: "" })] }));
    assert.status(none, 422, "RULE_INVALID", "нет вида");
    const win = await env.call("POST", "/rules", blank({ steps: [scan({ beforeSec: 0, afterSec: 0 })] }));
    assert.status(win, 422, "RULE_INVALID");
    assert.eq(issue(win), "action.scanWindow", "окно");
    assert.status(await env.call("POST", "/rules", blank({ enabled: false, steps: [scan({ beforeSec: 0, afterSec: 0 })] })), 201, null, "незаконченное выключенное");
  }, { needs: ["kind:camera", "ruleAction:camera.detect", "ruleAction:camera.scan"] });

  test("Проверка архива: камере без записи нечего проверять — шаг не выполнен, правило не годится", async () => {
    const c = FX.devices.find((d) => d.type === "camera" && d.online && d.enabled && !d.archiveId && !(d.extraArchives || []).length);
    if (!c) return;
    const env = await makeEnv();
    const made = await env.ok("POST", "/rules", blank({ steps: [scan({}, dev(c.id))] }));
    assert.eq(made.status.state, "unfit", "не годится");
    const f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq([f.steps[0].state, f.steps[0].reason.code, f.result], ["fail", "target.noRecord", "fail"], "шаг");
  }, { needs: ["kind:camera", "ruleAction:camera.scan"] });

  /* ----- Цели и права ----- */

  const roleOf = (fn) => FX.access.roles.find(fn);
  const guard = FX.access.users.find((u) => u.login === "olga"), guardRole = guard && guard.roleIds[0];

  test("Цели: новое устройство в области входит в правило само, новой версии нет", async () => {
    const f = FX.folders.find((x) => x.deviceIds.some((id) => (FX.devices.find((d) => d.id === id) || {}).type === "camera"));
    const other = FX.devices.find((d) => d.type === "camera" && d.domainId === f.domainId && !f.deviceIds.includes(d.id));
    if (!other) return;
    const env = await makeEnv();
    const made = await env.ok("POST", "/rules", blank({ steps: [at_(step, area("folder", f.id))] }));
    const n0 = (await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() })).steps.length;
    const u = await env.ok("GET", `/units/${other.id}`);
    await env.ok("PATCH", `/units/${other.id}`, { folders: (u.folders || []).concat(f.id) }, { "If-Match": `"${u.version}"` });
    const n1 = (await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() })).steps.length;
    assert.eq([n1, (await env.ok("GET", `/rules/${made.id}`)).version], [n0 + 1, made.version], "шаг на новую камеру, версия та же");
  }, { needs: ["kind:camera", "patchUnit"] });

  test("Права: автор отвечает за всё, что называет правило; нет права — 403, ничего не записано", async () => {
    // Право на правила у роли есть (система вправе требовать macro FULL и для записи, 0.79.0): отказ — только по целям
    const env = await makeEnv({ actAs: guard.login, fixturePatch: { access: { roles: runnable(FX.access.roles) } } });
    const before = (await env.list("/rules")).length;
    const bad = await env.call("POST", "/rules", blank());
    assert.status(bad, 403, "PERMISSION_DENIED");
    assert.eq(bad.body.params.target, { uid: cam.id }, "что именно");
    assert.eq((await env.list("/rules")).length, before, "не записано");
    const dom = await env.call("POST", "/rules", blank({ steps: [at_(step, area("domain", FX.domains[0].id))] }));
    assert.status(dom, 403, "PERMISSION_DENIED", "весь домен — нужно право на всё");
    const r = FX.rules.find((x) => x.name === "Охрана входа ночью");
    assert.status(await env.call("PUT", `/rules/${r.id}`, body(r, { name: "Чужое" }), etag(r)), 403, "PERMISSION_DENIED", "правка правила с чужой камерой");
    const tr = { source: "unit", kinds: ["camera"], event: "motion", target: dev(cam.id), match: {} };
    assert.status(await env.call("POST", "/rules", blank({ enabled: false, start: "event", runMode: "always", triggers: [tr] })), 403, "PERMISSION_DENIED", "и у выключенного, и в событии");
  }, { needs: ["kind:camera", "putRule"] });

  test("Права: своё право годится, умолчание роли и точечное исключение", async () => {
    const own = roleOf((x) => x.id === guardRole);
    const id = Object.keys(own.objectAccess).find((k) => (own.objectAccess[k].cam === "FULL") && FX.devices.some((d) => d.id === k && d.type === "camera"));
    if (!id) return;
    const env = await makeEnv({ actAs: guard.login, fixturePatch: { access: { roles: runnable(FX.access.roles) } } });
    const res = await env.call("POST", "/rules", blank({ enabled: false, steps: [at_(step, dev(id))] }));
    assert.status(res, 201, null, "камера, где у роли FULL");
  }, { needs: ["kind:camera"] });

  test("Права: роль запуска ограничивает выполнение; автор выбирает любую роль; нет роли — 422", async () => {
    const env = await makeEnv();
    const weak = roleOf((x) => !x.global.unr && x.kindAccess.cam === "MON" && !x.objectAccess[cam.id]);
    const c2 = FX.devices.find((d) => d.type === "camera" && d.online && d.enabled && !FX.folders.some((f) => f.deviceIds.includes(d.id) && weak.folderAccess[f.id]) );
    if (!c2) return;
    const s = at_(step, dev(c2.id));
    const free = await env.ok("POST", "/rules", blank({ steps: [s] }));
    const [ran] = (await env.ok("POST", `/rules/${free.id}/run`, { idempotencyKey: ApiTest.key() })).steps;
    assert.eq(ApiTest.outcome(ran), "ok", "от имени системы — без ограничений");
    const made = await env.ok("POST", "/rules", blank({ runAsRoleId: weak.id, steps: [s] }));
    assert.eq(made.runAsRoleId, weak.id, "роль, которой у автора нет, выбрать можно");
    const f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    // Система без трассы (fire.noTrace) отказ шага не назовёт
    if (ran.state === "ok") assert.eq([f.steps[0].state, f.steps[0].reason.code, f.steps[0].reason.params.roleId], ["fail", "role.denied", weak.id], "у роли нет права — шаг не выполнен");
    const none = await env.call("POST", "/rules", blank({ runAsRoleId: "80000099-0000-4000-8000-000000000000" }));
    assert.status(none, 422, "VALIDATION_FAILED");
    assert.eq(none.body.field, "runAsRoleId", "поле");
  }, { needs: ["ruleField:runAsRoleId"] });

  /* ----- Ход с ответом оператора ----- */

  const base = FX.rules.find((r) => r.name === "Тревога на периметре");
  const other = FX.access.users.find((u) => u.login === "commissioning");
  const rec = (id) => act("record", dev(id), { duration: "min", minutes: id === cam.id ? 5 : 6 });
  const ask = (over) => Object.assign({ control: "ask", text: "Подтвердить: {правило}?", roleId: guardRole, sec: 60, default: "no", yes: [rec(cam.id)], no: [] }, over || {});
  const levels = (a, b) => [{ roleId: a, via: "client", waitMin: 5 }, { roleId: b, via: "client", waitMin: 10 }];
  const escalate = (over) => Object.assign({ control: "escalate", levels: levels(guardRole, other.roleIds[0]), stop: "ack" }, over || {});
  // Правило набора с нужными шагами: заводить его через API нельзя — автор и оператор разные люди
  // Ручной запуск (с 0.79.0) требует права macro FULL на правило: роли «Охрана» (по набору FORBID) тесты хода дают его
  // умолчанием роли, чтобы охранник и запускал, и отвечал. Точечных строк (folderAccess, objectAccess) это не добавляет
  const runnable = (roles) => roles.map((r) => (r.id === guardRole ? Object.assign({}, r, { kindAccess: Object.assign({}, r.kindAccess, { macro: "FULL" }) }) : r));
  const patched = (over) => ({ rules: FX.rules.map((r) => (r.id === base.id ? Object.assign({}, r, { start: "manual", runMode: "manual", triggers: [], conditions: [], windowSec: 0, repeat: "skip", logOnly: false, logOnlySince: null, mute: null }, over) : r)), access: { roles: runnable(FX.access.roles) } });
  const envWith = (over, who) => makeEnv({ fixturePatch: patched(over), actAs: (who || guard).login });
  const run = (env, id) => env.ok("POST", `/rules/${id || base.id}/run`, { idempotencyKey: ApiTest.key() });
  const fireOf = async (env, id) => (await env.list(`/rules/${base.id}/fires`)).find((f) => f.id === id);
  const PROMPTS = ["listRulePrompts", "answerRulePrompt"];

  test("Права (0.79.0): ручной запуск — право macro FULL на правило: умолчание роли или исключение macro:<id>; нет — 403 PERMISSION_DENIED, params.right", async () => {
    const steps = { steps: [rec(cam.id)] }, rules = patched(steps).rules;
    const role = (over) => FX.access.roles.map((r) => (r.id === guardRole ? Object.assign({}, r, over(r)) : r));
    const as = (roles) => makeEnv({ fixturePatch: { rules, access: { roles } }, actAs: guard.login });
    const runOf = (env) => env.call("POST", `/rules/${base.id}/run`, { idempotencyKey: ApiTest.key() });
    const forbid = role((r) => ({ kindAccess: Object.assign({}, r.kindAccess, { macro: "FORBID" }), objectAccess: {} }));
    const no = await runOf(await as(forbid));
    assert.status(no, 403, "PERMISSION_DENIED", "умолчание роли FORBID");
    assert.eq(no.body.params.right, { class: "macro", level: "FULL" }, "нужное право");
    const one = role((r) => ({ kindAccess: Object.assign({}, r.kindAccess, { macro: "FORBID" }), objectAccess: { [`macro:${base.id}`]: { macro: "FULL" } } }));
    assert.status(await runOf(await as(one)), 201, null, "исключение FULL на это правило");
    const all = role((r) => ({ kindAccess: Object.assign({}, r.kindAccess, { macro: "FULL" }), objectAccess: { [`macro:${base.id}`]: { macro: "FORBID" } } }));
    assert.status(await runOf(await as(all)), 403, "PERMISSION_DENIED", "исключение FORBID сильнее умолчания");
    assert.status(await runOf(await makeEnv({ fixturePatch: { rules, access: { roles: forbid } }, actAs: "root" })), 201, null, "администратор — всегда");
  }, { needs: ["kind:camera", "runRule"] });

  test("Вопрос: запуск встаёт на шаге, вопрос виден со всеми полями, в потоке — prompt.opened", async () => {
    const env = await envWith({ steps: [ask()] });
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.kind === "rulePrompt" && seen.push(m));
    await ApiTest.settle();
    const f = await run(env);
    assert.eq([f.result, f.steps.map((s) => s.state)], ["waiting", ["waiting"]], "запуск ждёт");
    const [p, ...rest] = await env.list("/rule-prompts");
    assert.eq(rest.length, 0, "один вопрос");
    assert.eq([p.ruleId, p.fireId, p.step, p.kind, p.text, p.roleId, p.level, p.canAnswer], [base.id, f.id, "0", "ask", `Подтвердить: ${base.name}?`, guardRole, null, true], "поля");
    assert.eq(Date.parse(p.until) - Date.parse(p.openedAt), 60000, "срок — sec шага");
    await ApiTest.settle();
    stop();
    assert.eq(seen.map((m) => [m.type, m.entityId, m.payload.fireId, m.payload.roleId]), [["prompt.opened", p.id, f.id, guardRole]], "поток");
  }, { needs: [...PROMPTS, "kind:camera"] });

  test("Вопрос после тревоги «одна случайная камера»: в папку добавили камеры, пока ждали ответа, — камера в запуске прежняя", async () => {
    const inFolder = (x) => FX.devices.filter((d) => d.type === "camera" && x.deviceIds.includes(d.id)).length;
    const f = FX.folders.find((x) => inFolder(x) >= 2);
    const alarm = act("alarm", area("folder", f.id), { randomCamera: true });
    const env = await makeEnv({ fixturePatch: patched({ steps: [alarm, ask({ yes: [], no: [] })] }), actAs: "root" });
    if (!env.builtin) ApiTest.skip("выбор камеры проверяется у встроенного сервера");
    const one = (x) => x.steps.filter((s) => s.action && s.action.action === "alarm").map((s) => s.deviceId);
    const was = await run(env);
    assert.eq([was.result, one(was).length], ["waiting", 1], "одна камера, запуск ждёт");
    for (const c of FX.devices.filter((d) => d.type === "camera" && !f.deviceIds.includes(d.id)).slice(0, 5)) {
      const u = await env.ok("GET", `/units/${c.id}`);
      await env.ok("PATCH", `/units/${c.id}`, { folders: (u.folders || []).concat(f.id) }, { "If-Match": `"${u.version}"` });
    }
    await env.advance(ask().sec + 1);
    const now = await fireOf(env, was.id);
    assert.ok(now.result !== "waiting", "запуск закончился: " + now.result);
    assert.eq(one(now), one(was), "камера прежняя");
  }, { needs: [...PROMPTS, "kind:camera", "runRule"], layer: "profile:vms.camera/1" });

  test("Вопрос: первый ответ считается — ветка идёт, запись запуска та же, вопрос закрыт, повтор — 409", async () => {
    const env = await envWith({ steps: [ask()] });
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => (m.kind === "rulePrompt" || m.kind === "ruleFire") && seen.push(m));
    await ApiTest.settle();
    const f = await run(env);
    const [p] = await env.list("/rule-prompts");
    const res = await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" });
    assert.status(res, 202);
    assert.eq(await env.list("/rule-prompts"), [], "вопрос закрыт");
    const now = await fireOf(env, f.id);
    assert.eq([now.result, now.steps.filter((s) => s.action).map((s) => s.state)], ["ok", ["ok"]], "ветка «да» выполнена");
    const row = now.steps.find((s) => s.control && !s.skip);
    assert.eq([row.state, row.note.code, row.note.params.answer, row.note.params.login], ["ok", "ask.answer", "yes", guard.login], "кто ответил");
    const again = await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "no" });
    assert.status(again, 409, "BUSY");
    assert.eq(again.body.params.reason, "answered", "уже ответили");
    assert.eq((await fireOf(env, f.id)).result, "ok", "второй ответ ничего не меняет");
    await ApiTest.settle();
    stop();
    const closed = seen.find((m) => m.type === "prompt.closed");
    assert.eq([closed.entityId, closed.payload.reason, closed.payload.answer, closed.payload.by], [p.id, "answered", "yes", guard.login], "prompt.closed");
    assert.ok(seen.some((m) => m.type === "entity.changed" && m.kind === "ruleFire" && m.entityId === f.id && m.payload.ruleId === base.id), "запуск изменился — событие");
  }, { needs: [...PROMPTS, "kind:camera"] });

  test("Вопрос: ответ «нет» — ветка «нет», «да» пропущена", async () => {
    const env = await envWith({ steps: [ask({ yes: [], no: [rec(cam.id)] })] });
    const f = await run(env);
    const [p] = await env.list("/rule-prompts");
    assert.status(await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "no" }), 202);
    const now = await fireOf(env, f.id);
    assert.eq([now.result, now.steps.some((s) => s.path === "0.yes" && s.skip), now.steps.filter((s) => s.action).length], ["ok", true, 1], "ветка");
  }, { needs: [...PROMPTS, "kind:camera"] });

  test("Вопрос: чужая роль — 403, canAnswer false; не тот вид ответа — 422, вопрос открыт; нет вопроса — 404", async () => {
    const env = await envWith({ steps: [ask()] }, other);
    await run(env);
    const [p] = await env.list("/rule-prompts");
    assert.eq(p.canAnswer, false, "роли нет");
    const no = await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" });
    assert.status(no, 403, "PERMISSION_DENIED");
    assert.eq((await env.list("/rule-prompts")).length, 1, "вопрос открыт");
    assert.status(await env.call("POST", "/rule-prompts/f0009999-0008-4000-8000-000000000000/answer", { answer: "yes" }), 404, "NOT_FOUND");
    const own = await envWith({ steps: [ask()] });
    await run(own);
    const [q] = await own.list("/rule-prompts");
    const kind = await own.call("POST", `/rule-prompts/${q.id}/answer`, { answer: "ack" });
    assert.status(kind, 422, "VALIDATION_FAILED");
    assert.eq(kind.body.field, "answer", "поле");
    assert.status(await own.call("POST", `/rule-prompts/${q.id}/answer`, { answer: "maybe" }), 422, "VALIDATION_FAILED", "не из списка");
    assert.eq((await own.list("/rule-prompts")).length, 1, "вопрос открыт");
  }, { needs: [...PROMPTS, "kind:camera"] });

  test("Вопрос: срок вышел — ветка default, вопрос закрыт, ответ после срока не действует", async () => {
    const env = await envWith({ steps: [ask({ sec: 30, default: "yes" })] });
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.kind === "rulePrompt" && seen.push(m));
    await ApiTest.settle();
    const f = await run(env);
    const [p] = await env.list("/rule-prompts");
    await env.advance(29);
    assert.eq((await env.list("/rule-prompts")).length, 1, "срок не вышел");
    await env.advance(1);
    assert.eq(await env.list("/rule-prompts"), [], "закрыт по сроку");
    const late = await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "no" });
    assert.status(late, 409, "NOT_RUNNABLE");
    assert.eq(late.body.params.reason.code, "over", "не ждёт");
    const now = await fireOf(env, f.id);
    assert.eq([now.result, now.steps.find((s) => s.control && !s.skip).note.code, now.steps.filter((s) => s.action).length], ["ok", "ask.noAnswer", 1], "пошло по default");
    await ApiTest.settle();
    stop();
    assert.eq(seen.filter((m) => m.type === "prompt.closed").map((m) => m.payload.reason), ["expired"], "причина");
  }, { needs: [...PROMPTS, "clock", "kind:camera"] });

  test("Вопрос: шаг за шагом — второй вопрос после первого, вложенный в ветку", async () => {
    const env = await envWith({ steps: [ask({ yes: [ask({ text: "Ещё раз?", yes: [rec(cam.id)] })] }), step] });
    const f = await run(env);
    const [p] = await env.list("/rule-prompts");
    await env.ok("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" });
    const [q, ...more] = await env.list("/rule-prompts");
    assert.eq([q.step, q.text, more.length, (await fireOf(env, f.id)).result], ["0.yes.0", "Ещё раз?", 0, "waiting"], "второй вопрос");
    await env.ok("POST", `/rule-prompts/${q.id}/answer`, { answer: "yes" });
    const now = await fireOf(env, f.id);
    assert.eq([now.result, now.steps.filter((s) => s.action).length], ["ok", 2], "дошло до конца: и следующий шаг");
  }, { needs: [...PROMPTS, "kind:camera"] });

  test("Вопрос: «Только журнал» никого не спрашивает: срок, ветка default, действий нет; пробный запуск вопросов не открывает", async () => {
    const env = await envWith({ logOnly: true, steps: [ask()] });
    const r = await env.ok("GET", `/rules/${base.id}`);
    const t = await env.ok("POST", "/rules/test", { ruleId: base.id, rule: body(r), events: [], at: null, branches: { 0: "yes" }, log: false });
    assert.ok(t.result !== "waiting", "пробный запуск не ждёт");
    assert.eq(await env.list("/rule-prompts"), [], "вопросов нет");
    const f = await run(env);
    assert.eq(f.result, "waiting", "ждёт свой срок");
    assert.eq(await env.list("/rule-prompts"), [], "настоящий запуск вопроса не завёл");
    await env.advance(ask().sec + 1);
    const now = await fireOf(env, f.id);
    assert.eq(now.result, "watch", "только журнал");
    assert.ok(JSON.stringify(now.steps).includes("ask.noAnswer"), "в трассе — без ответа, веткой default");
    assert.ok(now.steps.filter((s) => s.action).every((s) => s.state === "would"), "действия не исполнены");
  }, { needs: [...PROMPTS.concat("clock"), "kind:camera", "testRule"] });

  test("Эскалация: «Только журнал» никого не спрашивает и кончается сроком последнего уровня", async () => {
    const env = await envWith({ logOnly: true, steps: [escalate(), step] });
    const f = await run(env);
    assert.eq([f.result, await env.list("/rule-prompts")], ["waiting", []], "ждёт, вопросов нет");
    await env.advance(5 * 60);
    assert.eq(await env.list("/rule-prompts"), [], "второй уровень тоже молчит");
    assert.eq((await fireOf(env, f.id)).result, "waiting", "ждёт дальше");
    await env.advance(10 * 60 + 1);
    assert.eq((await fireOf(env, f.id)).result, "watch", "кончилась сроком");
  }, { needs: [...PROMPTS.concat("clock"), "kind:camera"] });

  test("Вопрос: роль без строк грантов не видна — canAnswer ложь, 403; закрытый вопрос после ухода из памяти — 404", async () => {
    const roles = runnable(FX.access.roles).map((r) => (r.id === guardRole ? Object.assign({}, r, { folderAccess: {}, objectAccess: {} }) : r));
    const env = await makeEnv({ fixturePatch: Object.assign(patched({ steps: [ask()] }), { access: { roles } }), actAs: guard.login });
    await run(env);
    const [hidden] = await env.list("/rule-prompts");
    assert.eq(hidden.canAnswer, false, "не видна");
    assert.status(await env.call("POST", `/rule-prompts/${hidden.id}/answer`, { answer: "yes" }), 403, "PERMISSION_DENIED");
    const live = await envWith({ steps: [ask()] });
    await run(live);
    const [p] = await live.list("/rule-prompts");
    await live.advance(ask().sec + 1);
    assert.status(await live.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 409, "NOT_RUNNABLE", "кончился, имя в памяти");
    await live.advance(86400);
    assert.status(await live.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 404, "NOT_FOUND", "имя ушло");
  }, { needs: [...PROMPTS.concat("clock"), "kind:camera"] });

  test("Эскалация: уровни по сроку, прежний остаётся открыт, ack на любом останавливает, уровень в трассе", async () => {
    const env = await envWith({ steps: [escalate(), step] });
    const f = await run(env);
    let list = await env.list("/rule-prompts");
    assert.eq(list.map((p) => [p.kind, p.level, p.roleId, p.text, p.step]), [["escalate", 1, guardRole, "", "0"]], "первый уровень");
    assert.eq(Date.parse(list[0].until) - Date.parse(list[0].openedAt), 15 * 60000, "срок — вся эскалация");
    await env.advance(5 * 60);
    list = await env.list("/rule-prompts");
    assert.eq(list.map((p) => [p.level, p.roleId, p.canAnswer]), [[1, guardRole, true], [2, other.roleIds[0], false]], "второй уровень открылся, первый открыт");
    assert.eq((await fireOf(env, f.id)).result, "waiting", "ждёт");
    const bad = await env.call("POST", `/rule-prompts/${list[0].id}/answer`, { answer: "yes" });
    assert.status(bad, 422, "VALIDATION_FAILED", "эскалации отвечают ack");
    assert.status(await env.call("POST", `/rule-prompts/${list[1].id}/answer`, { answer: "ack" }), 403, "PERMISSION_DENIED", "уровень чужой роли");
    assert.status(await env.call("POST", `/rule-prompts/${list[0].id}/answer`, { answer: "ack" }), 202);
    assert.eq(await env.list("/rule-prompts"), [], "закрыты все уровни");
    const now = await fireOf(env, f.id);
    assert.eq([now.result, now.steps.filter((s) => s.action).length], ["ok", 1], "пошёл дальше");
    assert.ok(now.steps.some((s) => s.label && s.label.code === "esc.ack" && s.label.params.login === guard.login), "кто квитировал");
  }, { needs: [...PROMPTS, "clock", "kind:camera"] });

  test("Эскалация: никто не квитировал — конец последнего уровня, запуск идёт дальше", async () => {
    const env = await envWith({ steps: [escalate({ levels: [{ roleId: guardRole, via: "client", waitMin: 1 }, { roleId: guardRole, via: "client", waitMin: 0 }] }), step] });
    const f = await run(env);
    await env.advance(60);
    assert.eq(await env.list("/rule-prompts"), [], "закрыто");
    const now = await fireOf(env, f.id);
    assert.eq([now.result, now.steps.some((s) => s.label && s.label.code === "esc.none")], ["ok", true], "итог");
  }, { needs: [...PROMPTS, "clock", "kind:camera"] });

  test("Эскалация: stop: reset — конец события останавливает, вопросы закрываются с reason: reset", async () => {
    const sensor = FX.devices.find((d) => d.type === "sensor");
    const tr = { source: "unit", kinds: ["sensor"], event: "io.input", target: dev(sensor.id), match: { value: "active" } };
    const env = await envWith({ start: "event", runMode: "always", triggers: [tr], steps: [escalate({ stop: "reset" }), step] });
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "prompt.closed" && seen.push(m.payload.reason));
    await ApiTest.settle();
    const before = (await env.list(`/rules/${base.id}/fires`)).length;
    assert.status(await env.call("POST", "/test/events", { type: "io.input", deviceId: sensor.id, value: "active" }), 200);
    const fires = await env.list(`/rules/${base.id}/fires`);
    assert.eq([fires.length, fires[0].result, fires[0].by], [before + 1, "waiting", "event"], "запуск по событию ждёт");
    assert.eq((await env.list("/rule-prompts")).length, 1, "вопрос открыт");
    assert.status(await env.call("POST", "/test/events", { type: "io.input", deviceId: sensor.id, value: "normal" }), 200);
    assert.eq(await env.list("/rule-prompts"), [], "закрыт");
    const now = await fireOf(env, fires[0].id);
    assert.eq([now.result, now.steps.some((s) => s.label && s.label.code === "esc.reset")], ["ok", true], "итог");
    await ApiTest.settle();
    stop();
    assert.eq(seen, ["reset"], "причина");
  }, { needs: [...PROMPTS, "type:sensor"] });

  test("Ход: правку, выключение, удаление правила запуск не переживает — вопросы закрыты, ответ не действует", async () => {
    const off = async (change) => {
      const env = await envWith({ steps: [ask()] }, { login: "root" });
      const f = await run(env);
      const [p] = await env.list("/rule-prompts");
      const seen = [];
      const stop = ApiTest.subscribeForTest((m) => m.type === "prompt.closed" && seen.push(m.payload.reason));
      await ApiTest.settle();
      await change(env, await env.ok("GET", `/rules/${base.id}`));
      assert.eq(await env.list("/rule-prompts"), [], "вопросов нет");
      await ApiTest.settle();
      stop();
      assert.eq(seen, ["stopped"], "причина");
      // Журнал запусков — необязательная операция: тест называет её в needs, но на системе без неё прогон идёт дальше
      // Удалённого правила нет — журнал отвечает 404 NOT_FOUND; другой ответ — ошибка
      const probe = ApiTest.can("listRuleFires") ? await env.call("GET", `/rules/${base.id}/fires?limit=1000`) : null;
      if (probe && probe.status !== 200) assert.status(probe, 404, "NOT_FOUND", "журнал удалённого правила");
      const fires = probe && probe.status === 200 ? await env.list(`/rules/${base.id}/fires`) : null;
      if (fires) assert.ok(fires.find((x) => x.id === f.id).result !== "waiting", "запуск снят");
      assert.status(await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 404, "NOT_FOUND", "снятый запуск — 404");
      return p;
    };
    await off((env, r) => env.ok("PUT", `/rules/${r.id}`, body(r, { purpose: "другое" }), etag(r)));
    await off((env, r) => env.ok("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [{ ruleId: r.id, version: r.version, set: { enabled: false } }] }));
    await off((env, r) => env.ok("POST", "/objects/delete", { idempotencyKey: ApiTest.key(), items: [{ id: r.id, version: r.version }] }));
    await off(async (env, r) => {
      const camera = r.steps[0].yes[0].target.include[0].uid;
      await env.ok("DELETE", `/units/${camera}`, undefined, { "If-Match": await env.etag(`/units/${camera}`) });
    });
    const env = await envWith({ steps: [ask()] }, { login: "root" });
    await run(env);
    const r = await env.ok("GET", `/rules/${base.id}`);
    assert.status(await env.call("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [{ ruleId: r.id, version: r.version, set: { enabled: true } }] }), 200);
    assert.eq((await env.list("/rule-prompts")).length, 1, "то же значение запуск не снимает");
    const r2 = await env.ok("GET", `/rules/${base.id}`);
    await env.ok("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [{ ruleId: r2.id, version: r2.version, set: { mute: { until: new Date(env.now + 3600000).toISOString().replace(/\.\d+Z$/, "Z"), reason: "" } } }] });
    assert.eq((await env.list("/rule-prompts")).length, 1, "приглушение запуск не снимает");
  }, { needs: [...PROMPTS, "kind:camera", "putRule", "updateRules"] });

  test("Ход: repeat — skip пропускает, restart снимает прежний, queue идёт следом, сверх 16 — как skip", async () => {
    let env = await envWith({ repeat: "skip", steps: [ask()] });
    await run(env);
    const s = await run(env);
    assert.eq([s.result, s.checks.find((c) => c.code === "busy").reason.code, (await env.list("/rule-prompts")).length], ["skip", "busy.skip", 1], "skip");
    env = await envWith({ repeat: "restart", steps: [ask()] });
    const a = await run(env);
    const [p] = await env.list("/rule-prompts");
    const b = await run(env);
    const [q, ...more] = await env.list("/rule-prompts");
    assert.eq([b.result, q.fireId, more.length, q.id !== p.id], ["waiting", b.id, 0, true], "restart: новый вопрос");
    assert.ok((await fireOf(env, a.id)).result !== "waiting", "прежний снят");
    env = await envWith({ repeat: "queue", steps: [ask(), step] });
    const first = await run(env);
    const second = await run(env);
    assert.eq([second.result, second.steps.length, second.checks.find((c) => c.code === "busy").reason.code, (await env.list("/rule-prompts")).length], ["waiting", 0, "busy.queue", 1], "queue: ждёт очереди, вопроса нет");
    const [x] = await env.list("/rule-prompts");
    await env.ok("POST", `/rule-prompts/${x.id}/answer`, { answer: "yes" });
    const [y] = await env.list("/rule-prompts");
    assert.eq([y.fireId, (await fireOf(env, first.id)).result], [second.id, "ok"], "очередь пошла концом прежнего");
    for (let i = 0; i < 15; i++) assert.eq((await run(env)).result, i < 15 ? "waiting" : "skip", "место в очереди");
    assert.eq((await run(env)).result, "skip", "сверх 16 — как skip");
  }, { needs: [...PROMPTS, "kind:camera"] });

  /* ----- Домен ----- */

  test("Тревожные виды на весь домен: Settings.values, только из событий видов (UnitKind.events)", async () => {
    const env = await makeEnv();
    const s = await env.ok("GET", "/settings");
    const kinds = (await env.ok("GET", "/kinds/camera")).events.map((e) => e.id);
    const done = await env.ok("PATCH", "/settings", { values: { "alarms.domain": kinds.slice(0, 2) } }, etag(s));
    assert.eq(done.values["alarms.domain"], kinds.slice(0, 2), "сохранено");
    const bad = await env.call("PATCH", "/settings", { values: { "alarms.domain": ["нет такого"] } }, etag(done));
    assert.status(bad, 422, "VALIDATION_FAILED");
    assert.eq(bad.body.field, "alarms.domain", "поле");
  }, { needs: ["kind:camera", "getSettings", "patchSettings"] });

  test("Правило на несколько доменов: только объявленные шаги, прочее — 422 NOT_SUPPORTED, field: steps; сервер выбирает домен", async () => {
    const cams = (d) => FX.devices.filter((x) => x.type === "camera" && x.domainId === d.id);
    const [a, b] = FX.domains.filter((d) => cams(d).length).map((d) => cams(d)[0]);
    const free = await makeEnv();
    const any = await free.call("POST", "/rules", blank({ steps: [at_(step, dev(a.id)), at_(step, dev(b.id))] }));
    assert.status(any, 201, null, "поля нет — ограничения нет");
    const env = await makeEnv({ fixturePatch: { reference: { ruleCrossDomainActions: ["preset", "output"] } } });
    const preset = (id) => act("preset", dev(id), { preset: 1 });
    assert.status(await env.call("POST", "/rules", blank({ steps: [preset(a.id), preset(b.id)] })), 201, null, "пресеты");
    const bad = await env.call("POST", "/rules", blank({ steps: [preset(a.id), at_(step, dev(b.id))] }));
    assert.status(bad, 422, "NOT_SUPPORTED");
    assert.eq([bad.body.field, issue(bad), bad.body.params.issue.params.step], ["steps", "rule.crossDomain", "record"], "шаг");
    assert.status(await env.call("POST", "/rules", blank({ enabled: false, steps: [preset(a.id), at_(step, dev(b.id))] })), 201, null, "выключенное хранится");
    const srv = FX.servers.find((s) => s.domainId !== b.domainId);
    const home = await env.call("POST", "/rules", blank({ serverId: srv.id, steps: [at_(step, dev(b.id))] }));
    assert.status(home, 422, "VALIDATION_FAILED");
    assert.eq(home.body.field, "serverId", "цели в другом домене");
  }, { needs: ["cap:domain:create"] });

  test("Правило на несколько доменов: ещё одно событие шага waitEvent (moreEvents, 0.111.0) — тоже цель правила", async () => {
    const cams = (d) => FX.devices.filter((x) => x.type === "camera" && x.domainId === d.id);
    const [a, b] = FX.domains.filter((d) => cams(d).length).map((d) => cams(d)[0]);
    const env = await makeEnv({ fixturePatch: { reference: { ruleCrossDomainActions: ["preset"] } } });
    const wait = (more) => ({ control: "waitEvent", event: trig("motion", a.id), moreEvents: more, sec: 30, yes: [], no: [] });
    const post = (more) => env.call("POST", "/rules", blank({ steps: [act("preset", dev(a.id), { preset: 1 }), wait(more)] }));
    assert.status(await post([trig("motion", a.id)]), 201, null, "все события в одном домене");
    const bad = await post([trig("motion", b.id)]);
    assert.eq([bad.status, issue(bad), bad.body.params.issue.params.step], [422, "rule.crossDomain", "waitEvent"], "событие из другого домена");
  }, { needs: ["cap:domain:create", "kind:camera", "ruleFeature:waitAny"] });

  /* ----- Цепочка правила: «или», проверка, ожидание, прерывание, интервал, новые события и команды ----- */

  const cams = FX.devices.filter((d) => d.type === "camera" && d.online && d.enabled);
  const [camA, camB] = cams;
  const trig = (event, id, match) => ({ source: "unit", kinds: ["camera"], event, target: dev(id), match: match || {} });
  const onEvent = (over) => blank(Object.assign({ start: "event", runMode: "always" }, over));
  const fireList = (env, id) => env.list(`/rules/${id}/fires`);
  const check = (what, target, yes, no, over) => Object.assign({ control: "check", what, target, yes: yes || [], no: no || [] }, over || {});
  const recB = () => act("record", dev(camB.id), { duration: "min", minutes: 3 });
  const unitEvent = (env, deviceId, eventId, match) => env.call("POST", "/test/events", { type: "unit.event", deviceId, eventId, match: match || {} });

  // Окно и значение whenLogic — без возможности whenAny; «или» само — только у системы, которая объявила whenAny
  // в reference.ruleFeatures (запрос ngp 204606Z, п. 2)
  test("«И» между событиями: all без окна — 422 rule.noWindow; whenLogic вне any и all — 422; пробный запуск all ждёт второе событие", async () => {
    const env = await makeEnv();
    const t2 = [trig("motion", camA.id), trig("linecross", camA.id)];
    const noWin = await env.call("POST", "/rules", onEvent({ triggers: t2 }));
    assert.status(noWin, 422, "RULE_INVALID");
    assert.eq(issue(noWin), "rule.noWindow", "all без окна");
    assert.status(await env.call("POST", "/rules", onEvent({ triggers: t2, whenLogic: "some" })), 422, "VALIDATION_FAILED", "значение вне any и all");
    const one = { source: "unit", event: "motion", match: {}, deviceId: camA.id };
    const all = await env.ok("POST", "/rules/test", { ruleId: null, rule: onEvent({ triggers: t2, windowSec: 30 }), events: [one], at: null, branches: {}, log: false });
    assert.ok(all.checks.some((c) => c.code === "event.missing" && !c.ok), "пробный запуск all: второго события нет");
  }, { needs: ["kind:camera", "testRule"] });

  test("«Или» между событиями: whenLogic any — любое событие запускает правило, окна нет; any с окном — 422 rule.extraWindow", async () => {
    const env = await makeEnv();
    const t2 = [trig("motion", camA.id), trig("linecross", camA.id)];
    const win = await env.call("POST", "/rules", onEvent({ triggers: t2, whenLogic: "any", windowSec: 30 }));
    assert.status(win, 422, "RULE_INVALID");
    assert.eq(issue(win), "rule.extraWindow", "any с окном");
    const made = await env.ok("POST", "/rules", onEvent({ triggers: t2, whenLogic: "any" }));
    assert.eq([made.whenLogic, made.windowSec], ["any", 0], "сохранено");
    const n = (await fireList(env, made.id)).length;
    assert.status(await unitEvent(env, camA.id, "linecross"), 200);
    let fires = await fireList(env, made.id);
    const last = (l) => l[l.length - 1];
    assert.eq([fires.length, last(fires).by, last(fires).events.map((e) => e.event)], [n + 1, "event", ["linecross"]], "второе событие запустило само");
    assert.status(await unitEvent(env, camA.id, "motion"), 200);
    fires = await fireList(env, made.id);
    assert.eq([fires.length, last(fires).events.map((e) => e.event)], [n + 2, ["motion"]], "первое событие тоже");
    assert.status(await unitEvent(env, camA.id, "silent"), 200);
    assert.eq((await fireList(env, made.id)).length, n + 2, "чужое событие правило не слышит");
    const one = { source: "unit", event: "motion", match: {}, deviceId: camA.id };
    const test = (rule) => env.ok("POST", "/rules/test", { ruleId: null, rule, events: [one], at: null, branches: {}, log: false });
    const any = await test(onEvent({ triggers: t2, whenLogic: "any" }));
    assert.ok(any.checks.length > 0 && any.checks.every((c) => c.ok) && any.checks.some((c) => c.code === "event.came"), "пробный запуск: одного события хватает");
    const second = await env.ok("POST", "/rules/test", { ruleId: null, rule: onEvent({ triggers: t2, whenLogic: "any" }), events: [{ source: "unit", event: "linecross", match: {}, deviceId: camA.id }], at: null, branches: {}, log: false });
    assert.ok(second.checks.every((c) => c.ok) && second.checks.some((c) => c.code === "event.came" && c.params.trigger.event === "linecross") && !second.checks.some((c) => c.code === "event.other"), "пробный запуск any: подошло событие второго триггера");
  }, { needs: ["kind:camera", "testRule", "ruleFeature:whenAny"] });

  test("«Или» между условиями: condLogic any — достаточно одного, all — нужны все; ни одно не выполнено — запуск пропущен", async () => {
    const env = await makeEnv();
    const armed = (value) => ({ kind: "armed", target: dev(camA.id), value });
    const mk = (over) => env.ok("POST", "/rules", blank(over));
    const run = (r) => env.ok("POST", `/rules/${r.id}/run`, { idempotencyKey: ApiTest.key() });
    const all = await mk({ conditions: [armed(true), armed(false)] });
    assert.eq(all.condLogic === undefined || all.condLogic === "all", true, "умолчание — all");
    let f = await run(all);
    assert.eq([f.result, f.checks.filter((c) => !c.ok).length], ["skip", 1], "all: одно из двух условий не выполнено — запуск пропущен");
    const any = await mk({ conditions: [armed(true), armed(false)], condLogic: "any" });
    f = await run(any);
    assert.eq([any.condLogic, f.result, f.steps.map(ApiTest.outcome)], ["any", "ok", ["ok"]], "any: одно из двух выполнено — запуск идёт");
    assert.ok(f.checks.length > 0 && f.checks.every((c) => c.ok), "в проверках — выполненное");
    const state = await env.ok("GET", `/units/${camA.id}`);
    const isArmed = !!((state.status && state.status.observed) || {}).armed || !!(state.properties || {}).armed;
    const none = await mk({ conditions: [armed(!isArmed), armed(!isArmed)], condLogic: "any" });
    f = await run(none);
    assert.eq([f.result, f.checks.filter((c) => !c.ok).length, f.steps.every((s) => s.state === "skip")], ["skip", 2, true], "any: оба условия не выполнены — запуск пропущен");
    assert.status(await env.call("POST", "/rules", blank({ conditions: [armed(true)], condLogic: "both" })), 422, "VALIDATION_FAILED", "значение вне any и all");
  }, { needs: ["kind:camera", "ruleFeature:condAny"] });

  test("Шаг check: проверка по состоянию сервера — ветка yes или no, исход видно в трассе; пробный запуск задаёт исход сам", async () => {
    const env = await makeEnv();
    const made = await env.ok("POST", "/rules", blank({ steps: [check("online", dev(camA.id), [recB()], [act("record", dev(camB.id), { duration: "min", minutes: 7 })], { depthSec: 60 })] }));
    const run = () => env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    let f = await run();
    assert.eq(f.steps[0].label.code, "ctl.check", "подпись шага");
    assert.eq(f.steps[0].note.code, "check.yes", "камера на связи — да");
    assert.eq(f.steps.filter((s) => !s.control).map((s) => [s.path, s.state]), [["0.yes.0", "ok"]], "выполнилась ветка yes");
    assert.ok(f.steps.some((s) => s.path === "0.no" && s.skip), "ветка no пропущена");
    assert.status(await env.call("POST", "/test/events", { type: "device.signal", deviceId: camA.id, online: false }), 200);
    f = await run();
    assert.eq([f.steps[0].note.code, f.steps.filter((s) => !s.control).map((s) => s.path)], ["check.no", ["0.no.0"]], "камеры нет на связи — ветка no");
    const t = await env.ok("POST", "/rules/test", { ruleId: made.id, rule: body(made), events: [], at: null, branches: { 0: "yes" }, log: false });
    assert.ok(t.steps.some((s) => s.path === "0.yes.0"), "в пробном запуске исход задан в branches");
    const rec = cams.find((c) => c.archiveId && c.recordMode && c.recordMode !== "none" && (c.recordState === undefined || c.recordState === "running"));
    const wait = FX.devices.find((c) => c.type === "camera" && c.archiveId && c.recordMode && c.recordMode !== "none" && c.recordState === "waiting");
    if (wait) {
      const r3 = await env.ok("POST", "/rules", blank({ steps: [check("record", dev(wait.id), [recB()], [], { depthSec: 3600 })] }));
      f = await env.ok("POST", `/rules/${r3.id}/run`, { idempotencyKey: ApiTest.key() });
      assert.eq(f.steps[0].note.code, "check.no", "запись настроена, но ждёт (recordState: waiting) — не пишет сейчас");
    }
    if (rec) {
      const r2 = await env.ok("POST", "/rules", blank({ steps: [check("record", dev(rec.id), [recB()], [], { depthSec: 3600 })] }));
      f = await env.ok("POST", `/rules/${r2.id}/run`, { idempotencyKey: ApiTest.key() });
      assert.eq(f.steps[0].note.code, "check.yes", "камера пишет — проверка record проходит");
    }
  }, { needs: ["kind:camera", "clock", "testRule", "testEvent", "ruleCheck:online"] });

  test("Шаг check: цель, вид и глубина проверяются — 422 RULE_INVALID у включённого, выключенное хранится", async () => {
    const env = await makeEnv();
    const bad = async (s, code, why) => {
      const res = await env.call("POST", "/rules", blank({ steps: [step, s] }));
      assert.status(res, 422, "RULE_INVALID", why);
      assert.eq(issue(res), code, why);
    };
    await bad(check("online", null), "control.noTarget", "нет цели");
    await bad(check("record", dev(camA.id)), "control.depth", "record без глубины");
    await bad(check("record", dev(camA.id), [], [], { depthSec: 0 }), "control.depth", "глубина 0");
    const tooDeep = await env.call("POST", "/rules", blank({ steps: [step, check("safe", dev(camA.id), [], [], { depthSec: 86401 })] }));
    assert.status(tooDeep, 422, "VALIDATION_FAILED", "глубина больше суток — граница схемы");
    await bad(check("armed", { include: [], exclude: [], gone: [], fromEvent: true }), "control.noEventDevice", "объекта из события нет");
    // Код проверки — открытая строка (с 0.32.0): необъявленный в reference.ruleChecks — 422 NOT_SUPPORTED, control.notDeclared
    assert.status(await env.call("POST", "/rules", blank({ steps: [check("fresh", dev(camA.id))] })), 422, "NOT_SUPPORTED", "вид проверки вне каталога ruleChecks");
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, check("armed", dev(camA.id))] })), 201, null, "armed без глубины");
    assert.status(await env.call("POST", "/rules", blank({ enabled: false, steps: [check("record", null)] })), 201, null, "выключенное хранится");
    const noCtl = makeEnv({ fixturePatch: { reference: { ruleControls: ref.ruleControls.filter((c) => c.control !== "check") } } });
    const res = await (await noCtl).call("POST", "/rules", blank({ steps: [check("armed", dev(camA.id))] }));
    assert.status(res, 422, "NOT_SUPPORTED");
    assert.eq([res.body.field, issue(res)], ["steps", "control.notDeclared"], "система не объявила check");
  }, { needs: ["kind:camera", "ruleCheck:online"] });

  // Запрос владельца 175158Z (ответ на 135751Z): параметры проверки по каталогу и переменные по итогу проверки — механизм
  test("Шаг check (0.64.0): params — по reference.ruleChecks[].fields; необъявленный — 422 NOT_SUPPORTED control.paramNotDeclared, не по schema — 422 RULE_INVALID control.params; переменная с checks — только в ветках проверки", async () => {
    const fields = [{ id: "mode", optional: true, schema: { type: "string", enum: ["a", "b"] } }, { id: "need", schema: { type: "integer" } }];
    const vars = (ref.templateVars || []).concat([{ name: "okList", label: { key: "t.okList", text: "Прошли", lang: "ru" }, checks: ["online"] }]);
    const env = await makeEnv({ fixturePatch: { reference: { ruleChecks: [{ what: "online", fields }], templateVars: vars } } });
    const r = await env.ok("GET", "/reference");
    assert.eq(r.ruleChecks.find((c) => c.what === "online").fields.map((f) => f.id), ["mode", "need"], "каталог отдаёт fields проверки");
    assert.eq(r.templateVars.find((v) => v.name === "okList").checks, ["online"], "каталог отдаёт checks переменной");
    const on = (params, yes, no) => check("online", dev(camA.id), yes || [], no || [], params === undefined ? {} : { params });
    const made = await env.ok("POST", "/rules", blank({ steps: [step, on({ mode: "a", need: 3 })] }));
    assert.eq((await env.ok("GET", `/rules/${made.id}`)).steps[1].params, { mode: "a", need: 3 }, "params хранятся как есть");
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, on({ need: 0 })] })), 201, null, "необязательное поле можно не задавать");
    const extra = await env.call("POST", "/rules", blank({ steps: [step, on({ need: 1, extra: 1 })] }));
    assert.status(extra, 422, "NOT_SUPPORTED", "параметр вне fields");
    assert.eq([extra.body.field, issue(extra), extra.body.params.issue.params], ["steps", "control.paramNotDeclared", { what: "online", field: "extra" }], "код и поле отказа");
    const outOf = await env.call("POST", "/rules", blank({ steps: [step, on({ mode: "c", need: 1 })] }));
    assert.status(outOf, 422, "RULE_INVALID", "значение вне enum");
    assert.eq([issue(outOf), outOf.body.params.issue.params.field], ["control.params", "mode"], "поле mode");
    const typ = await env.call("POST", "/rules", blank({ steps: [step, on({ need: "3" })] }));
    assert.eq([typ.status, issue(typ), typ.body.params.issue.params.field], [422, "control.params", "need"], "тип не по schema");
    const miss = await env.call("POST", "/rules", blank({ steps: [step, on({ mode: "b" })] }));
    assert.eq([miss.status, issue(miss), miss.body.params.issue.params.field], [422, "control.params", "need"], "обязательное поле пустое");
    assert.status(await env.call("POST", "/rules", blank({ enabled: false, steps: [step, on({ mode: "c" })] })), 201, null, "выключенное хранится");
    const offX = await env.ok("POST", "/rules", blank({ enabled: false, steps: [step, on({ need: 1, extra: 1 })] }));
    assert.eq((await env.ok("GET", `/rules/${offX.id}`)).steps[1].params, { need: 1, extra: 1 }, "выключенное с необъявленным параметром хранится как есть");
    // Переменная okList (checks: online) — в ветках check online, вне их — action.unknownVar / control.unknownVar
    const mailed = r.ruleActions.some((x) => x.source === "ntf" && x.action === "email");
    const mail = (subject) => (mailed ? { source: "ntf", action: "email", to: "a@b.c", subject } : act("alarm", dev(camA.id), { text: subject }));
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, on({ need: 1 }, [mail("Прошли: {okList}")], [])] })), 201, null, "переменная в ветке yes");
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, on({ need: 1 }, [], [on({ need: 2 }, [mail("{okList}")])])] })), 201, null, "переменная во вложенной ветке");
    const top = await env.call("POST", "/rules", blank({ steps: [step, mail("Прошли: {okList}")] }));
    assert.eq([top.status, issue(top), top.body.params.issue.params.name], [422, "action.unknownVar", "okList"], "вне ветки проверки — action.unknownVar");
    const role = (FX.access.roles || [])[0];
    if (role && r.ruleControls.some((c) => c.control === "ask")) {
      const ask = await env.call("POST", "/rules", blank({ steps: [step, { control: "ask", text: "{okList}?", roleId: role.id, sec: 30, default: "no", yes: [], no: [] }] }));
      assert.eq([ask.status, ask.status === 422 ? issue(ask) : null], [422, "control.unknownVar"], "вопрос вне ветки — control.unknownVar");
    }
  }, { needs: ["kind:camera", "createRule", "getReference"] });

  // Данные VMS в наборе: archiveId у проверок record и safe, переменные {successRecordCheck} и {failureRecordCheck}
  test("Шаг check (0.64.0), данные VMS: archiveId у record и safe — архив проверки; камера пишет в другой архив — нет; не архив — control.params; переменные итога проверки записи", async () => {
    const env = await makeEnv();
    const r = await env.ok("GET", "/reference");
    const rc = (r.ruleChecks || []).find((c) => c.what === "record");
    if (!rc || !(rc.fields || []).some((f) => f.id === "archiveId")) return "система не объявила archiveId у проверки record";
    // safe и переменные итога — только если система их объявила в GET /reference (запрос владельца 134653Z, п. 4)
    const safe = r.ruleChecks.find((c) => c.what === "safe");
    if (safe) assert.ok((safe.fields || []).some((f) => f.id === "archiveId"), "у safe — тоже archiveId");
    const rec = cams.find((c) => c.archiveId && c.recordMode && c.recordMode !== "none" && (c.recordState === undefined || c.recordState === "running"));
    const archives = await env.list("/units?implements=vms.archive/1");
    const other = archives.find((a) => rec && a.uid !== rec.archiveId && !(rec.extraArchives || []).some((x) => x.archiveId === a.uid));
    if (!rec || !other) return "в наборе нет пишущей камеры и чужого ей архива";
    const run = async (params) => {
      const made = await env.ok("POST", "/rules", blank({ steps: [check("record", dev(rec.id), [recB()], [], { depthSec: 3600, params })] }));
      return (await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() })).steps[0].note.code;
    };
    assert.eq(await run({}), "check.yes", "без archiveId — запись в любом архиве камеры");
    assert.eq(await run({ archiveId: rec.archiveId }), "check.yes", "архив, в который камера пишет");
    assert.eq(await run({ archiveId: other.uid }), "check.no", "архив, в который камера не пишет");
    // safe: тот же архив — да, если он зашифрован (встроенный сервер: другой метки защиты нет)
    const enc = (id) => !!((archives.find((a) => a.uid === id) || {}).properties || {}).encrypted;
    const runSafe = async (c, params) => {
      const made = await env.ok("POST", "/rules", blank({ steps: [check("safe", dev(c.id), [recB()], [], { depthSec: 3600, params })] }));
      return (await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() })).steps[0].note.code;
    };
    if (safe) assert.eq(await runSafe(rec, { archiveId: rec.archiveId }), enc(rec.archiveId) ? "check.yes" : "check.no", "safe с основным архивом — по его шифрованию");
    // Строки extraArchives: пишущая строка — да; backup, пока основная запись идёт, — нет
    const rows = cams.filter((c) => c.archiveId && c.recordMode && c.recordMode !== "none" && (c.recordState === undefined || c.recordState === "running"))
      .flatMap((c) => (c.extraArchives || []).map((x) => [c, x]));
    const live = rows.find(([, x]) => x.recordMode && !["none", "backup"].includes(x.recordMode) && (x.state === undefined || x.state === "running"));
    if (live) {
      const [c, x] = live;
      const made = await env.ok("POST", "/rules", blank({ steps: [check("record", dev(c.id), [recB()], [], { depthSec: 3600, params: { archiveId: x.archiveId } })] }));
      assert.eq((await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() })).steps[0].note.code, "check.yes", "строка extraArchives, которая пишет, — да");
      if (safe && enc(x.archiveId) !== enc(c.archiveId)) assert.eq(await runSafe(c, {}), enc(x.archiveId) || enc(c.archiveId) ? "check.yes" : "check.no", "safe без archiveId — любой архив записи");
    }
    const bk = rows.find(([, x]) => x.recordMode === "backup");
    if (bk) {
      const [c, x] = bk;
      const made = await env.ok("POST", "/rules", blank({ steps: [check("record", dev(c.id), [recB()], [], { depthSec: 3600, params: { archiveId: x.archiveId } })] }));
      assert.eq((await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() })).steps[0].note.code, "check.no", "резерв на сбой, пока основная запись идёт, — нет");
    }
    const notArch = await env.call("POST", "/rules", blank({ steps: [step, check("record", dev(rec.id), [], [], { depthSec: 60, params: { archiveId: camA.id } })] }));
    assert.eq([notArch.status, issue(notArch), notArch.body.params.issue.params.field], [422, "control.params", "archiveId"], "uid не архива — control.params");
    const gone = await env.call("POST", "/rules", blank({ steps: [step, check("record", dev(rec.id), [], [], { depthSec: 60, params: { archiveId: "00000000-0000-4000-8000-0000000000ff" } })] }));
    assert.eq([gone.status, issue(gone)], [422, "control.params"], "архива нет — control.params");
    const names = (r.templateVars || []).filter((v) => (v.checks || []).includes("record")).map((v) => v.name);
    // Каждая объявленная переменная — из двух известных; ветки ниже — только когда объявлены обе
    assert.ok(names.every((x) => ["successRecordCheck", "failureRecordCheck"].includes(x)), "переменные итога проверки записи");
    if (!names.includes("successRecordCheck") || !names.includes("failureRecordCheck")) return;
    const mailed = r.ruleActions.some((x) => x.source === "ntf" && x.action === "email");
    const mail = (subject) => (mailed ? { source: "ntf", action: "email", to: "a@b.c", subject } : act("alarm", dev(camA.id), { text: subject }));
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, check("record", dev(rec.id), [], [mail("Нет записи: {failureRecordCheck}")], { depthSec: 60 })] })), 201, null, "переменная в ветке no");
    const out = await env.call("POST", "/rules", blank({ steps: [step, check("armed", dev(rec.id), [mail("{successRecordCheck}")], [])] }));
    assert.eq([out.status, issue(out)], [422, "action.unknownVar"], "в ветке другой проверки — action.unknownVar");
  }, { needs: ["kind:camera", "createRule", "getReference", "runRule"], layer: "profile:vms.camera/1", since: "1.13" });

  test("Шаг after: ждёт конца предыдущего шага, не дольше sec; запись в трассе между шагами; sec вне 1…3600 — 422", async () => {
    const env = await makeEnv();
    const made = await env.ok("POST", "/rules", blank({ steps: [step, { control: "after", sec: 30 }, recB()] }));
    const f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(f.steps.map((s) => [s.path, s.control, ApiTest.outcome(s)]), [["0", false, "ok"], ["1", true, "ok"], ["2", false, "ok"]], "шаги идут по порядку");
    assert.eq([f.steps[1].label.code, f.steps[1].label.params.sec], ["ctl.after", 30], "подпись");
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, { control: "after", sec: 0 }] })), 422, "VALIDATION_FAILED", "sec от 1");
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, { control: "after", sec: 3601 }] })), 422, "VALIDATION_FAILED", "sec до 3600");
  }, { needs: ["kind:camera"] });

  // Пункты F278, F279: ветки after, несколько событий waitEvent, ожидание без срока (0.111.0)
  test("Ветки шага after (0.111.0): yes — закончился вовремя, no — исход пробного запуска; noLimit — без ветки no", async () => {
    const env = await makeEnv();
    const recC = act("record", dev(camB.id), { duration: "min", minutes: 7 });
    const made = await env.ok("POST", "/rules", blank({ steps: [step, { control: "after", sec: 30, yes: [recB()], no: [recC] }, step] }));
    assert.eq([made.steps[1].yes.length, made.steps[1].no.length], [1, 1], "ветки сохранены");
    const f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(f.steps.filter((s) => !s.control).map((s) => s.path), ["0", "1.yes.0", "2"], "идёт ветка yes, затем шаги после неё");
    assert.eq(f.steps.find((s) => s.path === "1.no").state, "skip", "ветка no пропущена");
    const tryRun = (rule, branches) => env.ok("POST", "/rules/test", { ruleId: null, rule, events: [], at: null, branches, log: false });
    const late = await tryRun(blank({ steps: made.steps }), { 1: "no" });
    assert.eq([late.steps.filter((s) => !s.control).map((s) => s.path), late.steps.find((s) => s.path === "1").note], [["0", "1.no.0", "2"], { code: "after.timeout", params: { sec: 30 } }], "не закончился вовремя");
  }, { needs: ["kind:camera", "testRule", "ruleFeature:afterBranches"] });

  test("Ожидание без срока (0.111.0): noLimit у after и waitEvent — sec не судится, ветки no в запуске нет", async () => {
    const env = await makeEnv();
    const wait = (over) => Object.assign({ control: "waitEvent", event: trig("motion", camB.id), sec: 0, yes: [recB()], no: [] }, over);
    const bad = await env.call("POST", "/rules", blank({ steps: [step, wait()] }));
    assert.eq([bad.status, issue(bad)], [422, "control.sec"], "без noLimit срок 0 — отказ, как раньше");
    const off = await env.call("POST", "/rules", blank({ steps: [step, wait({ noLimit: false })] }));
    assert.eq([off.status, issue(off)], [422, "control.sec"], "noLimit: false — то же, что нет поля");
    const made = await env.ok("POST", "/rules", blank({ steps: [step, { control: "after", sec: 1, noLimit: true }, wait({ noLimit: true })] }));
    const f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(f.steps.filter((s) => !s.control).map((s) => s.path), ["0", "2.yes.0"], "событие дождались");
    assert.eq([f.steps.some((s) => s.path === "2.no"), f.steps.filter((s) => s.label && s.label.params.noLimit).map((s) => s.path)], [false, ["1", "2"]], "ветки no нет, срок не назван");
    const forced = await env.ok("POST", "/rules/test", { ruleId: null, rule: blank({ steps: made.steps }), events: [], at: null, branches: { 2: "no" }, log: false });
    assert.eq(forced.steps.filter((s) => !s.control).map((s) => s.path), ["0", "2.yes.0"], "и пробный запуск ветку no не выбирает");
  }, { needs: ["kind:camera", "ruleFeature:waitNoLimit"] });

  test("Ждать одно из событий (0.111.0): moreEvents — до 7, каждое судится как event: цель, права, удалённый объект", async () => {
    const env = await makeEnv();
    const wait = (more, over) => Object.assign({ control: "waitEvent", event: trig("motion", camA.id), moreEvents: more, sec: 30, yes: [], no: [] }, over);
    const post = (more, over) => env.call("POST", "/rules", blank({ steps: [step, wait(more, over)] }));
    const made = await env.ok("POST", "/rules", blank({ steps: [step, wait([trig("linecross", camB.id), trig("motion", camB.id)])] }));
    assert.eq(made.steps[1].moreEvents.map((e) => e.event), ["linecross", "motion"], "события сохранены");
    const f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(f.steps.find((s) => s.path === "1").label.params.more.map((e) => e.event.event), ["linecross", "motion"], "трасса называет все события");
    assert.status(await post(Array.from({ length: 8 }, () => trig("motion", camB.id))), 422, "VALIDATION_FAILED", "больше 7");
    const none = await post([Object.assign(trig("motion", camB.id), { target: null })]);
    assert.eq([none.status, issue(none)], [422, "control.noTarget"], "событие без объекта");
    const stray = await post([trig("no.such.event", camB.id)]);
    assert.eq([stray.status, stray.body.code, issue(stray)], [422, "NOT_SUPPORTED", "trigger.notDeclared"], "событие вне каталога");
    const range = await post([trig("motion", camB.id, { detector: "00000000-0000-4000-8000-0000000000ff" })]);
    assert.eq([range.status, range.body.field], [422, "match.detector"], "уточнение судится и здесь");
    // Камеру ещё одного события удалили — правило refused, в цели события — её имя
    const lone = await env.ok("POST", "/rules", blank({ steps: [step, wait([trig("motion", camB.id)])] }));
    assert.ok((await env.ok("GET", `/rules/${lone.id}`)).status.state !== "refused", "до удаления правило годно");
    await del(env, camB.id);
    await refusedNow(env, lone.id, "камера ещё одного события удалена");
    const e = (await env.ok("GET", `/rules/${lone.id}`)).steps[1].moreEvents[0];
    assert.eq([e.target.include, e.target.gone.length], [[], 1], "цель события — битая, по имени");
    // Права: ещё одно событие — тоже цель правила. Прочих целей у правила нет: отказ — только из-за неё.
    // Стенд один: новая среда сбрасывает данные, поэтому эта часть — последняя
    const as = await makeEnv({ actAs: guard.login, fixturePatch: { access: { roles: runnable(FX.access.roles) } } });
    const denied = await as.call("POST", "/rules", blank({ enabled: false, steps: [Object.assign(wait([trig("motion", cam.id)]), { event: Object.assign(trig("motion", cam.id), { target: null }) })] }));
    assert.status(denied, 403, "PERMISSION_DENIED", "событие чужой камеры");
    assert.eq(denied.body.params.target, { uid: cam.id }, "отказ называет камеру");
  }, { needs: ["kind:camera", "deleteUnit", "ruleFeature:waitAny", "ruleEvent:camera.linecross"] });

  test("Шаг abort: прерывает выполнение — шагов после него, в том числе вне ветки, нет; без abort шаги идут", async () => {
    const env = await makeEnv();
    const steps = [check("online", dev(camA.id), [{ control: "abort" }], [], { depthSec: 60 }), recB()];
    const made = await env.ok("POST", "/rules", blank({ steps }));
    const run = () => env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    let f = await run();
    assert.eq(f.steps.filter((s) => !s.control).length, 0, "камера на связи — yes, abort: запись не началась");
    assert.eq([f.steps.some((s) => s.label && s.label.code === "ctl.abort"), f.result], [true, "ok"], "прерывание в трассе, итог по выполненному");
    assert.status(await env.call("POST", "/test/events", { type: "device.signal", deviceId: camA.id, online: false }), 200);
    f = await run();
    assert.eq(f.steps.filter((s) => !s.control).map((s) => s.path), ["1"], "камеры нет на связи — ветка no пуста, шаг 1 идёт");
    const only = await env.ok("POST", "/rules", blank({ steps: [{ control: "abort" }, recB()] }));
    assert.status(await env.call("POST", "/rules", blank({ steps: [{ control: "abort" }] })), 422, "RULE_INVALID", "в правиле должно быть действие");
    f = await env.ok("POST", `/rules/${only.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(f.steps.length, 1, "после abort в списке верхнего уровня — ничего");
  }, { needs: ["kind:camera", "clock", "testEvent", "ruleCheck:online"] });

  test("Расписание с интервалом: runAt.everyMin запускает правило по часам, randomShift сдвигает запуск в своём интервале", async () => {
    const env = await makeEnv();
    const runAt = (over) => Object.assign({ days: [1, 2, 3, 4, 5, 6, 7], time: "00:00" }, over);
    const sched = (over) => blank(Object.assign({ start: "schedule", runMode: "always", runAt: runAt({ everyMin: 60 }) }, over));
    const noEvery = await env.call("POST", "/rules", sched({ runAt: runAt({ randomShift: true }) }));
    assert.status(noEvery, 422, "RULE_INVALID");
    assert.eq(issue(noEvery), "rule.noEvery", "сдвиг без интервала");
    assert.status(await env.call("POST", "/rules", sched({ runAt: runAt({ everyMin: 0 }) })), 422, "VALIDATION_FAILED", "интервал от 1");
    assert.status(await env.call("POST", "/rules", sched({ runAt: runAt({ everyMin: 10081 }) })), 422, "VALIDATION_FAILED", "интервал до недели");
    const plain = await env.ok("POST", "/rules", sched());
    const shifted = await env.ok("POST", "/rules", sched({ runAt: runAt({ everyMin: 60, randomShift: true }) }));
    const once = await env.ok("POST", "/rules", sched({ runAt: runAt() }));
    assert.eq([plain.runAt.everyMin, shifted.runAt.randomShift], [60, true], "поля сохранены");
    const n = async (r) => (await fireList(env, r.id)).length;
    const was = [await n(plain), await n(shifted), await n(once)];
    await env.advance(3 * 3600);
    const got = [await n(plain), await n(shifted), await n(once)];
    const d = got.map((v, i) => v - was[i]);
    assert.eq([d[0], d[2]], [3, 0], "за 3 часа — по запуску в каждый час; без everyMin часы не запускают");
    assert.ok(d[1] >= 2 && d[1] <= 4, "со сдвигом — по запуску в своём часу, последний мог выйти за границу: " + d[1]);
    const fires = await fireList(env, shifted.id);
    assert.eq([fires[fires.length - 1].by, new Set(fires.map((f) => f.at)).size - new Set(fires.slice(0, fires.length - d[1]).map((f) => f.at)).size], ["sched", d[1]], "запуски по расписанию в разные моменты");
    await env.advance(30 * 60);
    assert.eq((await n(plain)) - got[0] <= 1, true, "дальше — не чаще интервала");
  }, { needs: ["kind:camera", "clock"] });

  // Пункт F274: интервал в секундах (0.111.0, признак everySec)
  test("Интервал в секундах (0.111.0): runAt.everySec запускает правило по часам, чаще ratePerMinute — skip rateHit; границы, вместе с everyMin — 422", async () => {
    const env = await makeEnv();
    const all = [1, 2, 3, 4, 5, 6, 7];
    const sched = (runAt, over) => blank(Object.assign({ start: "schedule", runMode: "always", ratePerMinute: 600, runAt: Object.assign({ days: all, time: "00:00" }, runAt) }, over));
    for (const everySec of [0, 604801, 1.5]) assert.status(await env.call("POST", "/rules", sched({ everySec })), 422, "VALIDATION_FAILED", `интервал ${everySec}`);
    for (const enabled of [true, false]) {
      const both = await env.call("POST", "/rules", sched({ everyMin: 5, everySec: 30 }, { enabled }));
      assert.status(both, 422, "VALIDATION_FAILED", "два интервала сразу");
      assert.eq(both.body.field, "runAt/everySec", "поле отказа");
    }
    const half = await env.ok("POST", "/rules", sched({ everySec: 30 }));
    const shifted = await env.ok("POST", "/rules", sched({ everySec: 60, randomShift: true }));
    const often = await env.ok("POST", "/rules", sched({ everySec: 5 }, { ratePerMinute: 6 }));
    const minute = await env.ok("POST", "/rules", sched({ everyMin: 1 }));
    assert.eq([half.runAt.everySec, "everyMin" in half.runAt, shifted.runAt.randomShift], [30, false, true], "поля сохранены как есть");
    const n = async (r) => (await fireList(env, r.id)).length;
    const was = [await n(half), await n(shifted), await n(often), await n(minute)];
    await env.advance(300);
    const now = [await n(half), await n(shifted), await n(often), await n(minute)], d = now.map((v, i) => v - was[i]);
    assert.eq([d[0], d[2], d[3]], [10, 60, 5], "за 5 минут — каждые 30 с, 5 с и минуту");
    assert.ok(d[1] >= 4 && d[1] <= 6, "со сдвигом — по запуску в своей минуте: " + d[1]);
    const fires = (await fireList(env, often.id)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 24), skipped = fires.filter((f) => f.result === "skip");
    assert.eq([skipped.length, skipped.every((f) => f.checks.some((c) => c.code === "rateHit"))], [12, true], "за две минуты из 24 запусков выполнены 12 — предел 6 в минуту");
    // Пропущенный по другой причине запуск предел не тратит: пауза 30 с из минуты, после неё выполняются все три
    const paused = await env.ok("POST", "/rules", sched({ everySec: 10 }, { ratePerMinute: 3 }));
    const until = new Date(Date.parse((await env.ok("POST", "/test/clock", { advanceSec: 0 })).now) + 30000).toISOString().replace(/\.\d+Z$/, "Z");
    await env.ok("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [{ ruleId: paused.id, version: paused.version, set: { mute: { until, reason: "" } } }] });
    await env.advance(59);
    const kept = await fireList(env, paused.id);
    assert.eq([kept.filter((f) => f.result === "skip").length >= 2, kept.filter((f) => f.checks.some((c) => c.code === "rateHit")).length], [true, 0], "пауза предел не тратит");
  }, { needs: ["kind:camera", "clock", "ruleFeature:everySec", "ruleFeature:every"] });

  test("Интервал длиннее суток (0.111.0): everySec 2 дня — запуск через двое суток, а не каждый день; невыбранный день — в time ближайшего выбранного", async () => {
    const env = await makeEnv();
    const sched = (days, everySec) => blank({ start: "schedule", runMode: "always", runAt: { days, time: "03:00", everySec } });
    const two = await env.ok("POST", "/rules", sched([1, 2, 3, 4, 5, 6, 7], 172800));
    const week = await env.ok("POST", "/rules", sched([1], 172800));
    const times = async (r) => (await fireList(env, r.id)).map((f) => Date.parse(f.at)).sort((a, b) => a - b);
    const gaps = (l) => l.slice(1).map((t, i) => (t - l[i]) / 3600000);
    for (let i = 0; i < 16; i++) await env.advance(86400);
    const a = await times(two), b = await times(week);
    assert.ok(a.length >= 8 && gaps(a).every((h) => h === 48), "через двое суток: " + gaps(a));
    assert.ok(b.length >= 2 && gaps(b).every((h) => h === 168), "выбран один день — раз в неделю: " + gaps(b));
  }, { needs: ["kind:camera", "clock", "ruleFeature:everySec"] });

  test("Интервал в секундах (0.111.0): отсчёт до суток — от time до полуночи; randomShift при интервале длиннее суток не теряет запуск и не уходит в другой день", async () => {
    const env = await makeEnv();
    const sched = (runAt) => blank({ start: "schedule", runMode: "always", runAt });
    const late = await env.ok("POST", "/rules", sched({ days: [1, 2, 3, 4, 5, 6, 7], time: "22:00", everySec: 2700 }));
    // Начали в понедельник — в 21 день попадают куски двух понедельников, и запусков от двух до четырёх: начинаем со вторника
    const zone = FX.timezone;
    if (new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short" }).format(new Date(env.now)) === "Mon") await env.advance(86400);
    // Три правила: у каждого свой случайный сдвиг, он зависит от id
    const weekly = [];
    for (let i = 0; i < 3; i++) weekly.push(await env.ok("POST", "/rules", sched({ days: [1], time: "10:00", everySec: 604800, randomShift: true })));
    const wall = (f) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(f.at)).split(" ");
    // Часы идут короткими шагами: запуск не должен потеряться, когда проверка попала между выбранным днём и запуском
    for (let i = 0; i < 21 * 4; i++) await env.advance(21600);
    const times = (await fireList(env, late.id)).map((f) => wall(f)[1]);
    assert.eq([...new Set(times)].sort(), ["22:00", "22:45", "23:30"], "после полуночи отсчёт начинается заново в 22:00");
    for (const r of weekly) {
      const got = (await fireList(env, r.id)).map(wall);
      assert.eq([got.length, got.every(([day, time]) => day === "Mon" && time >= "10:00")], [3, true], "за три недели — три запуска, все в понедельник после 10:00: " + got.join("; "));
    }
  }, { needs: ["kind:camera", "clock", "ruleFeature:everySec"] });

  // Профиль vms.server/1 1.4 (пробелы D5, D8, F257, F262): событие license.ok — пара к license.lost; sched.edge называет расписание
  test("События сервера (1.4): license.ok — пара license.lost; sched.edge с scheduleId — правило слышит только своё расписание", async () => {
    const env = await makeEnv();
    const server = (await env.list("/units?kind=server")).find((s) => s.status && s.status.link === "online");
    const desc = await env.ok("GET", "/kinds/server");
    const ids = desc.events.map((e) => e.id);
    assert.ok(ids.includes("license.ok") && ids.indexOf("license.ok") === ids.indexOf("license.lost") + 1, "license.ok стоит после license.lost");
    const edge = desc.events.find((e) => e.id === "sched.edge");
    assert.eq(Object.keys(edge.params.properties).sort(), ["edge", "scheduleId"], "у sched.edge — момент и расписание");
    const scheds = await env.list("/schedules");
    assert.ok(scheds.length >= 2, "в системе два расписания и больше");
    const [a, b] = scheds;
    const strig = (event, match) => ({ source: "unit", kinds: ["server"], event, target: dev(server.uid), match: match || {} });
    const okRule = await env.ok("POST", "/rules", onEvent({ triggers: [strig("license.ok")] }));
    const edgeA = await env.ok("POST", "/rules", onEvent({ triggers: [strig("sched.edge", { scheduleId: a.id, edge: "start" })] }));
    const edgeAny = await env.ok("POST", "/rules", onEvent({ triggers: [strig("sched.edge", { edge: "start" })] }));
    const n = async (r) => (await fireList(env, r.id)).length;
    const was = [await n(okRule), await n(edgeA), await n(edgeAny)];
    assert.status(await unitEvent(env, server.uid, "license.ok"), 200, null, "license.ok принято");
    assert.eq(await n(okRule), was[0] + 1, "правило на license.ok запущено");
    assert.status(await unitEvent(env, server.uid, "sched.edge", { edge: "start", scheduleId: b.id }), 200, null, "начало другого расписания");
    assert.eq([await n(edgeA), await n(edgeAny)], [was[1], was[2] + 1], "правило на своё расписание не слышит чужое; правило без расписания слышит любое");
    assert.status(await unitEvent(env, server.uid, "sched.edge", { edge: "end", scheduleId: a.id }), 200, null, "конец своего расписания");
    assert.eq(await n(edgeA), was[1], "конец — не начало");
    assert.status(await unitEvent(env, server.uid, "sched.edge", { edge: "start", scheduleId: a.id }), 200, null, "начало своего расписания");
    assert.eq([await n(edgeA), await n(edgeAny)], [was[1] + 1, was[2] + 2], "правило на своё расписание запущено");
  }, { needs: ["kind:server", "testEvent", "createRule", "listRules"], layer: "profile:vms.server/1", since: "1.4" });

  test("Новые события видов: объявлены в описаниях, принимаются /test/events, запускают правило; уточнение presence — строго", async () => {
    const env = await makeEnv();
    const camera = await env.ok("GET", "/kinds/camera");
    const ids = camera.events.map((e) => e.id);
    ["device.lost", "device.restored", "tamper", "fire", "smoke", "face.list", "plate.list", "alarm.closed", "alarm.confirmed", "rec.lost", "arm.off", "ptz.failed"]
      .forEach((id) => assert.ok(ids.includes(id), `у камеры есть событие ${id}`));
    const lost = camera.events.find((e) => e.id === "device.lost");
    const thr = (id) => camera.events.find((e) => e.id === id).params?.properties?.thresholdSec;
    assert.eq([lost.params.properties.thresholdSec.type, lost.params.properties.thresholdSec.minimum, lost.params.properties.thresholdSec.maximum, thr("device.restored")?.type],
      ["integer", 0, 3600, "integer"], "порог обрыва — целое 0–3600 с, у восстановления связи — тоже (D7)");
    const plate = camera.events.find((e) => e.id === "plate.list");
    assert.eq([plate.params.properties.presence.enum.filter((x) => x !== "none"), camera.events.find((e) => e.id === "fire").ends], [["yes", "no"], true], "presence: yes и no, огонь имеет конец (none — с 0.41.0, только у системы со списками)");
    const made = await env.ok("POST", "/rules", onEvent({ triggers: [trig("plate.list", camA.id, { presence: "yes" })] }));
    const n = async () => (await fireList(env, made.id)).length;
    const was = await n();
    assert.status(await unitEvent(env, camA.id, "plate.list", { presence: "no" }), 200);
    assert.eq(await n(), was, "нет в списке — правило не слышит");
    assert.status(await unitEvent(env, camA.id, "plate.list", { presence: "yes" }), 200);
    assert.eq(await n(), was + 1, "есть в списке — запуск");
    assert.status(await unitEvent(env, camA.id, "tamper"), 200, null, "tamper принят");
    // События других видов: объявлены и принимаются, пока в наборе есть объект такого вида
    const byKind = { relay: ["output.on"], server: ["server.down", "server.up", "license.lost", "load.high", "sched.edge"], volume: ["volume.error", "volume.ok"] };
    for (const [kind, list] of Object.entries(byKind)) {
      const u = (FX.units || []).find((x) => x.kind === kind);
      const desc = await env.call("GET", `/kinds/${kind}`);
      if (!u || desc.status !== 200) continue;
      list.forEach((id) => assert.ok(desc.body.events.some((e) => e.id === id), `у вида ${kind} есть событие ${id}`));
      for (const id of list) assert.status(await unitEvent(env, u.uid, id), 200, null, `${kind}: ${id} принято`);
    }
    const vol = (FX.units || []).find((x) => x.kind === "volume");
    if (vol) {
      const r = await env.ok("POST", "/rules", onEvent({ triggers: [{ source: "unit", kinds: ["volume"], event: "volume.error", target: dev(vol.uid), match: {} }] }));
      const w = (await fireList(env, r.id)).length;
      assert.status(await unitEvent(env, vol.uid, "volume.error"), 200);
      assert.eq((await fireList(env, r.id)).length, w + 1, "ошибка тома запускает правило на томе");
    }
  }, { needs: ["kind:camera", "testEvent", "ruleEvent:camera.fire", "ruleEvent:camera.face.list", "ruleEvent:camera.plate.list"] });

  test("Новые команды и действия: export, replicate, ptz.tour, program, service, play, push, client.* — объявлены, проверяются, пишутся в журнал запуска", async () => {
    const env = await makeEnv();
    const kindsAct = async (kind) => { const r = await env.call("GET", `/kinds/${kind}`); return r.status === 200 ? r.body.actions || [] : []; };
    const camera = await kindsAct("camera");
    ["export", "replicate", "ptz.tour"].forEach((id) => assert.ok(camera.some((a) => a.id === id && a.ruleAction && a.ruleOnly), `у камеры команда ${id}`));
    const props = (id) => ((camera.find((a) => a.id === id) || {}).params || {}).properties || null;
    const fields = { record: ["preSec", "fps"], alarm: ["mode", "comment"], alarmclose: ["resolution"], preset: ["speed", "holdSec"] };
    Object.entries(fields).forEach(([id, list]) => props(id) && assert.ok(list.every((f) => f in props(id)), `новые поля команды ${id}: ${list}`));
    assert.ok(props("record") && props("preset"), "record и preset есть у любой системы с камерами");
    const steps = [act("export", dev(camA.id), { mode: "clip", beforeSec: 10, afterSec: 20 }), act("replicate", dev(camA.id), { period: "event" }), act("ptz.tour", dev(camA.id), { command: "start", tour: "1" }),
      act("record", dev(camA.id), { duration: "min", minutes: 5, preSec: 5, fps: 12 }), act("preset", dev(camA.id), { preset: 1, speed: 50, holdSec: 10 })];
    const made = await env.ok("POST", "/rules", blank({ steps }));
    let f = await env.ok("POST", `/rules/${made.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(f.steps.map((s) => [s.action.action, ApiTest.outcome(s)]), steps.map((s) => [s.action, "ok"]), "команды камеры в журнале запуска");
    assert.status(await env.call("POST", "/rules", blank({ steps: [act("record", dev(camA.id), { duration: "min", minutes: 5, fps: 500 })] })), 422, "RULE_INVALID", "fps вне предела");
    const srv = (FX.units || []).find((u) => u.kind === "server");
    if (srv && (await kindsAct("server")).some((a) => a.id === "program")) {
      const s2 = [act("program", dev(srv.uid), { path: "/usr/bin/true", args: "-q" }), act("service", dev(srv.uid), { state: "off", service: "ntp" })];
      const r2 = await env.ok("POST", "/rules", blank({ steps: s2 }));
      f = await env.ok("POST", `/rules/${r2.id}/run`, { idempotencyKey: ApiTest.key() });
      assert.eq(f.steps.map((s) => [s.action.action, ApiTest.outcome(s)]), [["program", "ok"], ["service", "ok"]], "команды сервера");
    }
    const spk = (FX.units || []).find((u) => u.kind === "spk");
    if (spk && (await kindsAct("spk")).some((a) => a.id === "play")) {
      const r3 = await env.ok("POST", "/rules", blank({ steps: [act("play", dev(spk.uid), { file: "siren.wav" })] }));
      f = await env.ok("POST", `/rules/${r3.id}/run`, { idempotencyKey: ApiTest.key() });
      assert.eq(f.steps.map((s) => [s.action.action, ApiTest.outcome(s)]), [["play", "ok"]], "звук на динамике");
    }
    // Действия системы: справочник объявляет, поля с перечнем проверяются
    const have = (s, a) => ref.ruleActions.find((x) => x.source === s && x.action === a);
    if (!have("ntf", "push")) return;
    const role = FX.access.roles[0].id;
    const sys = [{ source: "ntf", action: "push", to: "ops", subject: "{камера}", attach: "snapshot" }, { source: "client", action: "sound", file: "a.wav", roleId: role }, { source: "client", action: "voice", roleId: role },
      { source: "client", action: "view", view: "map", roleId: role }, { source: "client", action: "program", path: "/bin/true", roleId: role }, { source: "net", action: "http", method: "PUT", url: "http://x.test/a", auth: "bearer", headers: "X: 1", body: "{}" }];
    const r4 = await env.ok("POST", "/rules", blank({ steps: [step, ...sys.filter((x) => have(x.source, x.action))] }));
    f = await env.ok("POST", `/rules/${r4.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.ok(f.steps.length > 1 && f.steps.every((s) => ApiTest.outcome(s) === "ok"), "действия системы пишутся в журнал запуска");
    const badAttach = await env.call("POST", "/rules", blank({ steps: [{ source: "ntf", action: "push", to: "ops", subject: "x", attach: "audio" }] }));
    assert.status(badAttach, 422, "VALIDATION_FAILED", "attach вне перечня");
    const noSubj = await env.call("POST", "/rules", blank({ steps: [{ source: "ntf", action: "push", to: "ops" }] }));
    assert.status(noSubj, 422, "RULE_INVALID", "тема обязательна");
  }, { needs: ["kind:camera"] });

  test("Шаг check до вопроса: при возобновлении исход проверки тот же, что был при остановке запуска", async () => {
    const env = await envWith({ steps: [check("online", dev(cam.id), [rec(cam.id)], []), ask({ yes: [], no: [] })] });
    const f = await run(env);
    assert.eq(f.steps[0].note.code, "check.yes", "камера на связи — yes");
    assert.status(await env.call("POST", "/test/events", { type: "device.signal", deviceId: cam.id, online: false }), 200);
    const [p] = await env.list("/rule-prompts");
    assert.status(await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 202);
    const now = await fireOf(env, f.id);
    assert.eq([now.steps[0].note.code, now.steps.filter((s) => s.action).map((s) => s.path)], ["check.yes", ["0.yes.0"]], "запись запуска сохранила прежнюю ветку, хотя камера уже без связи");
  }, { needs: [...PROMPTS, "clock", "kind:camera", "testEvent", "ruleCheck:online"] });

  test("Расписание с интервалом: выключенное правило не догоняет пропущенное, /test/reset очищает память", async () => {
    const env = await makeEnv();
    const mk = (over) => blank(Object.assign({ start: "schedule", runMode: "always", runAt: { days: [1, 2, 3, 4, 5, 6, 7], time: "00:00", everyMin: 60 } }, over));
    const r = await env.ok("POST", "/rules", mk());
    await env.list(`/rules/${r.id}/fires`);
    const off = (await env.ok("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [{ ruleId: r.id, version: r.version, set: { enabled: false } }] })).done[0];
    await env.advance(5 * 3600);
    const n = (await fireList(env, r.id)).length;
    await env.ok("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [{ ruleId: r.id, version: off.version, set: { enabled: true } }] });
    assert.eq((await fireList(env, r.id)).length, n, "включили — пропущенные за 5 часов запуски не выполнены");
    await env.advance(2 * 3600);
    assert.ok((await fireList(env, r.id)).length - n >= 1 && (await fireList(env, r.id)).length - n <= 2, "дальше правило идёт по часам");
  }, { needs: ["kind:camera", "clock", "updateRules"] });

  test("Что система не объявила в reference.ruleFeatures, того включённое правило не получает: 422 NOT_SUPPORTED", async () => {
    const t2 = [trig("motion", camA.id), trig("linecross", camA.id)];
    // Что объявляет сама система, тест не сравнивает с эталоном: проверяется отказ после fixturePatch (запрос ngp 204606Z, п. 1)
    const env = await makeEnv({ fixturePatch: { reference: { ruleFeatures: [] } } });
    const expect = async (rule, field, feature, why) => {
      const res = await env.call("POST", "/rules", rule);
      assert.status(res, 422, "NOT_SUPPORTED", why);
      assert.eq([res.body.field, issue(res), res.body.params.issue.params.feature], [field, "rule.featureNotDeclared", feature], why);
    };
    await expect(onEvent({ triggers: t2, whenLogic: "any" }), "triggers", "whenAny", "whenLogic: any");
    await expect(blank({ conditions: [{ kind: "armed", target: dev(camA.id), value: true }], condLogic: "any" }), "conditions", "condAny", "condLogic: any");
    await expect(blank({ start: "schedule", runMode: "always", runAt: { days: [1], time: "10:00", everyMin: 30 } }), "start", "every", "everyMin");
    assert.status(await env.call("POST", "/rules", onEvent({ triggers: t2, whenLogic: "all", windowSec: 30 })), 201, null, "all — как всегда");
    assert.status(await env.call("POST", "/rules", onEvent({ enabled: false, triggers: t2, whenLogic: "any" })), 201, null, "выключенное хранится");
  }, { needs: ["kind:camera"] });

  test("Признаки 0.111.0 не объявлены: everySec, ветки after, moreEvents и noLimit — 422 NOT_SUPPORTED; прежние поля и выключенное правило проходят", async () => {
    const NEW = ["everySec", "afterBranches", "waitAny", "waitNoLimit"];
    const env = await makeEnv({ fixturePatch: { reference: { ruleFeatures: (ref.ruleFeatures || []).filter((f) => !NEW.includes(f)) } } });
    const wait = (over) => Object.assign({ control: "waitEvent", event: trig("motion", camA.id), sec: 30, yes: [], no: [] }, over);
    const cases = [
      [{ start: "schedule", runMode: "always", runAt: { days: [1], time: "10:00", everySec: 30 } }, "start", "everySec"],
      [{ steps: [step, { control: "after", sec: 30, yes: [], no: [] }] }, "steps", "afterBranches"],
      [{ steps: [step, wait({ moreEvents: [trig("motion", camB.id)] })] }, "steps", "waitAny"],
      [{ steps: [step, { control: "after", sec: 30, noLimit: true }] }, "steps", "waitNoLimit"],
      [{ steps: [step, wait({ noLimit: true })] }, "steps", "waitNoLimit"],
    ];
    for (const [over, field, feature] of cases) {
      const res = await env.call("POST", "/rules", blank(over));
      assert.status(res, 422, "NOT_SUPPORTED", feature);
      assert.eq([res.body.field, issue(res), res.body.params.issue.params.feature], [field, "rule.featureNotDeclared", feature], feature);
      assert.status(await env.call("POST", "/rules", blank(Object.assign({ enabled: false }, over))), 201, null, `выключенное хранится: ${feature}`);
    }
    assert.status(await env.call("POST", "/rules", blank({ steps: [step, { control: "after", sec: 30, noLimit: false }, wait({ moreEvents: [], noLimit: false })] })), 201, null, "пустые значения признака не требуют");
  }, { needs: ["kind:camera"] });

  test("Шаг check без цели в пробном запуске — 422 RULE_INVALID control.noTarget, а не сбой сервера", async () => {
    const env = await makeEnv();
    const res = await env.call("POST", "/rules/test", { ruleId: null, rule: blank({ enabled: false, steps: [step, check("armed", null)] }), events: [], at: null, branches: {}, log: false });
    assert.status(res, 422, "RULE_INVALID");
    assert.eq(issue(res), "control.noTarget", "причина");
  }, { needs: ["kind:camera", "testRule"] });


  /* ----- Режим — одно понятие (0.4.0) ----- */

  const putModes = (env, M, items, extra) => env.call("PUT", "/modes", Object.assign({ items }, extra || {}), { "If-Match": `"${M.version}"` });
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  const sensorOf = () => FX.devices.find((d) => d.type === "sensor");
  const sensorRule = (over) => {
    const tr = { source: "unit", kinds: ["sensor"], event: "io.input", target: dev(sensorOf().id), match: { value: "active" } };
    return blank(Object.assign({ start: "event", runMode: "always", triggers: [tr], steps: [step] }, over || {}));
  };

  test("Режим: off и builtin есть у каждого; встроен один — «Обслуживание»; «Обычная работа» — modeId null, а не объект", async () => {
    const env = await makeEnv();
    const M = await env.ok("GET", "/modes");
    assert.ok(M.items.every((m) => typeof m.builtin === "boolean" && typeof m.off.all === "boolean" && Array.isArray(m.off.ruleIds) && "color" in m), "у каждого режима off, builtin, color");
    const built = M.items.filter((m) => m.builtin);
    assert.eq([built.length, built[0].name, built[0].scheduleId, built[0].off.all], [1, "Обслуживание", null, true], "встроен один: только вручную, все правила");
    assert.eq(M.otherwise, null, "режима «иначе» нет: когда ни одно расписание не действует, действует «Обычная работа»");
    const bad = await putModes(env, M, M.items.filter((m) => !m.builtin));
    assert.status(bad, 409, "BUILTIN", "встроенный не удалить");
    const cur = await env.ok("GET", "/modes/current");
    assert.eq(Object.keys(cur).sort(), ["by", "manual", "modeId", "source", "until"], "поля текущего режима");
    assert.eq(cur.source, "schedule", "по расписанию");
  });

  test("Режим: расписания не пересекаются — 409 SCHEDULE_OVERLAP с режимом и первым пересечением; режим только вручную пересечения не имеет", async () => {
    const env = await makeEnv();
    const M = await env.ok("GET", "/modes");
    const work = M.items.find((m) => m.system === "work"), service = M.items.find((m) => m.builtin);
    const clash = M.items.map((m) => (m === service ? Object.assign({}, m, { scheduleId: work.scheduleId }) : m));
    const bad = await putModes(env, M, clash);
    assert.status(bad, 409, "SCHEDULE_OVERLAP");
    assert.eq(bad.body.params.modeId, work.id, "с каким режимом");
    assert.ok(Date.parse(bad.body.params.from) < Date.parse(bad.body.params.to), "первое пересечение: from < to");
    assert.eq((await env.ok("GET", "/modes")).version, M.version, "отказ ничего не записал");
    const free = await env.ok("GET", "/schedules"), never = free.items.find((s) => s.kind === "never");
    const mine = { id: "f0009999-0003-4000-8000-000000000000", name: "Праздник", scheduleId: never.id, color: null };
    const ok = await putModes(env, M, M.items.concat(mine));
    assert.status(ok, 200, null, "расписание, которое ничего не включает, не пересекается");
    const again = await putModes(env, ok.body, ok.body.items.map((m) => (m.id === mine.id ? Object.assign({}, m, { name: "Праздник 1" }) : m)));
    assert.status(again, 200, null, "переименование не проверяет пересечение");
  });

  test("Ручное включение: на срок не больше 8 часов (иначе 422), без срока — 8 часов; по концу срока снова расписание, и об этом событие", async () => {
    const env = await makeEnv();
    const M = await env.ok("GET", "/modes"), service = M.items.find((m) => m.builtin);
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.changed" && m.kind === "objectMode" && seen.push(m.payload));
    await ApiTest.settle();
    const t = env.now;
    assert.status(await env.call("POST", "/modes/current", { modeId: service.id, until: iso(t + 8 * 3600e3 + 120e3) }), 422, "VALIDATION_FAILED", "больше 8 часов");
    assert.status(await env.call("POST", "/modes/current", { modeId: service.id, until: iso(t - 1000) }), 422, "VALIDATION_FAILED", "срок прошёл");
    const on = await env.ok("POST", "/modes/current", { modeId: service.id, until: iso(t + 2 * 3600e3) });
    assert.eq([on.modeId, on.source, on.until], [service.id, "manual", iso(t + 2 * 3600e3)], "включён на два часа");
    assert.ok(on.by, "кто включил — в ответе");
    const none = await env.ok("POST", "/modes/current", { modeId: service.id });
    assert.ok(Math.abs(Date.parse(none.until) - (t + 8 * 3600e3)) < 5000, "без срока — 8 часов: " + none.until);
    const normal = await env.ok("POST", "/modes/current", { modeId: null, until: iso(t + 3600e3) });
    assert.eq([normal.modeId, normal.source], [null, "manual"], "«Обычная работа» вручную на срок: modeId null");
    await ApiTest.settle();
    const before = seen.length;
    await env.advance(3600 + 5);
    await ApiTest.settle();
    assert.ok(seen.slice(before).some((p) => p.source === "schedule"), "конец срока — новое событие с source schedule: " + JSON.stringify(seen.slice(before)));
    const back = await env.ok("GET", "/modes/current");
    assert.eq(back.source, "schedule", "срок вышел — расписание");
    const clear = await env.ok("POST", "/modes/current", { modeId: service.id, until: iso(env.now + 3600e3) });
    assert.eq((await env.ok("POST", "/modes/current", { modeId: null, until: null })).source, "schedule", "null без срока — вернуться к расписанию (как раньше)");
    assert.ok(clear.modeId, "включён");
    await ApiTest.settle();
    stop();
    assert.ok(seen.length >= 4 && seen.some((p) => p.source === "manual" && p.modeId === service.id) && seen.some((p) => p.source === "schedule"), "события на включении и на конце срока: " + JSON.stringify(seen));
    assert.status(await env.call("POST", "/modes/current", { modeId: "f0008888-0003-4000-8000-000000000000" }), 404, "NOT_FOUND");
  }, { needs: ["clock"] });

  test("Сервер не запускает правило, которое выключает действующий режим: статус off с modeId, запуска нет; «Обычная работа» — запускает", async () => {
    const env = await makeEnv();
    const M = await env.ok("GET", "/modes"), service = M.items.find((m) => m.builtin);
    const r = await env.ok("POST", "/rules", sensorRule());
    const sensor = sensorOf();
    const fire = () => env.call("POST", "/test/events", { type: "io.input", deviceId: sensor.id, value: "active" });
    const n0 = (await fireList(env, r.id)).length;
    await env.ok("POST", "/modes/current", { modeId: service.id, until: iso(env.now + 3600e3) });
    const st = (await env.ok("GET", `/rules/${r.id}`)).status;
    assert.eq([st.state, st.modeId], ["off", service.id], "в статусе — выключено режимом, с id режима");
    assert.ok(st.reason.includes(service.name), "причина словами: " + st.reason);
    assert.status(await fire(), 200);
    const off = await fireList(env, r.id);
    assert.ok(off.length === n0 || off.slice(0, off.length - n0).every((f) => f.result === "skip" && f.steps.every((x) => x.state === "skip")), "правило не выполнило действий");
    // Режим, который выключает только это правило; все остальные работают
    const mine = { id: "f0009999-0003-4000-8000-000000000000", name: "Только это", scheduleId: null, color: null, off: { all: false, ruleIds: [r.id] } };
    const added = await env.ok("PUT", "/modes", { items: M.items.concat(mine) }, { "If-Match": `"${M.version}"` });
    await env.ok("POST", "/modes/current", { modeId: mine.id });
    assert.eq((await env.ok("GET", `/rules/${r.id}`)).status.modeId, mine.id, "выбранный режим выключает выбранное");
    const other = await env.ok("POST", "/rules", sensorRule({ name: "Другое" }));
    assert.ok((await env.ok("GET", `/rules/${other.id}`)).status.state !== "off", "остальные работают");
    await env.ok("POST", "/modes/current", { modeId: null, until: iso(env.now + 3600e3) });
    assert.ok((await env.ok("GET", `/rules/${r.id}`)).status.state !== "off", "«Обычная работа» — все правила по своим условиям");
    const n1 = (await fireList(env, r.id)).length;
    assert.status(await fire(), 200);
    assert.eq((await fireList(env, r.id)).length, n1 + 1, "запускает");
    // Удалённое правило уходит из режима
    await env.ok("POST", "/objects/delete", { idempotencyKey: ApiTest.key(), items: [{ id: r.id, version: (await env.ok("GET", `/rules/${r.id}`)).version }] });
    assert.eq((await env.ok("GET", "/modes")).items.find((m) => m.id === mine.id).off.ruleIds, [], "режим не называет удалённое правило");
    assert.ok(added.version, "версия есть");
  }, { needs: ["type:sensor", "clock"] });

  test("Устаревшее 0.4.0 работает: /maintenance-windows, условие «Режим объекта», порядок режимов и otherwise", async () => {
    const env = await makeEnv();
    const M = await env.ok("GET", "/modes");
    assert.ok((await env.list("/maintenance-windows")).length === FX.maintenanceWindows.length, "окна читаются");
    const r = await env.ok("POST", "/rules", blank({ enabled: false, conditions: [{ kind: "mode", modeIds: [M.items[1].id] }] }));
    assert.eq(r.conditions[0].kind, "mode", "условие «Режим объекта» хранится");
    const other = M.items[2].id;
    const put = await env.ok("PUT", "/modes", { items: M.items.slice().reverse(), otherwise: other }, { "If-Match": `"${M.version}"` });
    assert.eq([put.items[0].id, put.otherwise], [M.items[M.items.length - 1].id, other], "порядок и otherwise записаны");
  }, { needs: ["kind:camera", "listMaintenanceWindows", "createMaintenanceWindow", "getMaintenanceWindow", "putMaintenanceWindow", "deleteMaintenanceWindow"] });


  test("Запись режима без off (прежний клиент) оставляет прежний off; три минуты пересечения не пропускаются; сутки часов дают события смены", async () => {
    const env = await makeEnv();
    const M = await env.ok("GET", "/modes");
    const work = M.items.find((m) => m.system === "work");
    assert.ok(work.off.ruleIds.length, "в эталоне режим что-то выключает");
    const old = M.items.map((m) => { const { off, builtin, ...rest } = m; return rest; });
    const put = await putModes(env, M, old, { otherwise: null });
    assert.status(put, 200);
    assert.eq(put.body.items.find((m) => m.id === work.id).off, work.off, "off остался");
    // Расписание в три минуты рядом с «Рабочими днями» (08:00–20:00) — пересечение
    const base = (await env.ok("GET", "/schedules")).items.find((s) => s.name === "Рабочие дни");
    const { id, version, builtin, ...rest } = base;
    const sc = await env.ok("POST", "/schedules", Object.assign({}, rest, { name: "Три минуты", overrides: [], week: [0, 1, 2, 3, 4, 5, 6].map(() => [["12:01", "12:04"]]) }));
    const mine = { id: "f0009998-0003-4000-8000-000000000000", name: "Короткий", scheduleId: sc.id, color: null };
    const bad = await putModes(env, put.body, put.body.items.concat(mine));
    assert.status(bad, 409, "SCHEDULE_OVERLAP");
  });

  test("Удалённый режим убирает условие «Режим объекта», где не осталось режимов; сутки часов шлют события смены режима", async () => {
    const env = await makeEnv();
    const M = await env.ok("GET", "/modes");
    const mine = { id: "f0009997-0003-4000-8000-000000000000", name: "Временный", scheduleId: null, color: null };
    const add = await env.ok("PUT", "/modes", { items: M.items.concat(mine) }, { "If-Match": `"${M.version}"` });
    const r = await env.ok("POST", "/rules", blank({ enabled: false, conditions: [{ kind: "mode", modeIds: [mine.id] }] }));
    await env.ok("PUT", "/modes", { items: M.items }, { "If-Match": `"${add.version}"` });
    const after = await env.ok("GET", `/rules/${r.id}`);
    assert.eq(after.conditions, [], "условие без режимов убрано, правило не в ошибке");
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.changed" && m.kind === "objectMode" && seen.push(m.payload));
    await ApiTest.settle();
    await env.advance(24 * 3600);
    await ApiTest.settle();
    stop();
    assert.ok(seen.filter((p) => p.source === "schedule").length >= 2, "смены по расписанию за сутки: " + JSON.stringify(seen));
  }, { needs: ["clock", "kind:camera"] });

  test("Окно обслуживания (устарело) выключило правило: RuleStatus off с windowId", async () => {
    const env = await makeEnv();
    const always = (await env.ok("GET", "/schedules")).items.find((s) => s.kind === "always");
    const { id, version, builtin, ...rest } = always;
    const r = await env.ok("POST", "/rules", blank({ enabled: true }));
    const w = await env.ok("POST", "/maintenance-windows", { name: "Окно", enabled: true, ruleIds: [r.id], schedule: Object.assign({}, rest, { name: "Всегда окна", owner: null }) });
    const st = (await env.ok("GET", `/rules/${r.id}`)).status;
    assert.eq([st.state, st.windowId], ["off", w.window.id], "причина — окно");
    assert.ok(/Окно/.test(st.reason), "причина словами: " + st.reason);
  }, { needs: ["kind:camera", "listMaintenanceWindows", "createMaintenanceWindow", "getMaintenanceWindow", "putMaintenanceWindow", "deleteMaintenanceWindow"] });

  test("Один детектор в правиле (с 0.18.0): событие детектора несёт match.detector; правило с ним ловит свой детектор, без него — любой; удалённый детектор — в target.gone", async () => {
    const env = await makeEnv();
    const ev = (await env.ok("GET", "/kinds/camera")).events.find((e) => e.id === "motion");
    assert.eq(ev.params?.properties?.detector?.["x-ref"], { implements: ["vms.detector/1"] }, "params.detector у motion с x-ref на детекторы");
    // Камера с двумя детекторами движения
    const dets = (await env.pages("/units?kind=det&limit=1000")).filter((u) => u.properties?.detectorKind === "motion");
    const camId = [...new Set(dets.map((u) => u.parentId))].find((p) => dets.filter((u) => u.parentId === p).length > 1);
    assert.ok(camId, "в наборе есть камера с двумя детекторами движения");
    const [d1, d2] = dets.filter((u) => u.parentId === camId);
    const one = await env.ok("POST", "/rules", onEvent({ triggers: [trig("motion", camId, { detector: d1.uid })] }));
    const any = await env.ok("POST", "/rules", onEvent({ triggers: [trig("motion", camId)] }));
    const n1 = (await fireList(env, one.id)).length, nA = (await fireList(env, any.id)).length;
    assert.status(await unitEvent(env, d2.uid), 200, null, "второй детектор поднял событие");
    assert.eq([(await fireList(env, one.id)).length, (await fireList(env, any.id)).length], [n1, nA + 1], "второй детектор: правило первого молчит, правило без detector сработало");
    assert.status(await unitEvent(env, d1.uid), 200, null, "первый детектор поднял событие");
    const f1 = await fireList(env, one.id);
    assert.eq(f1.length, n1 + 1, "первый детектор: его правило сработало");
    const got = f1.find((f) => (f.events || []).some((e) => e.match?.detector === d1.uid)) || f1[f1.length - 1];
    assert.eq(got.events[0].match.detector, d1.uid, "в событии запуска — detector: uid детектора, его заполнил сервер");
    assert.eq((await fireList(env, any.id)).length, nA + 2, "правило без detector ловит любой детектор");
    const wrong = await unitEvent(env, d1.uid, "linecross");
    assert.status(wrong, 422, "VALIDATION_FAILED", "детектор движения не поднимает linecross");
    assert.eq(wrong.body.field, "eventId", "field — eventId");
    // Удалили детектор — правило с его uid получает его в gone
    const del = await env.call("DELETE", `/units/${d1.uid}`, undefined, { "If-Match": `"${(await env.ok("GET", `/units/${d1.uid}`)).version}"` });
    assert.ok([200, 202, 204].includes(del.status), "детектор удалён: " + del.status);
    await ApiTest.settle();
    const after = await env.ok("GET", `/rules/${one.id}`);
    assert.ok(!("detector" in after.triggers[0].match) && after.triggers[0].target.gone.includes(d1.name), "удалённый детектор — в target.gone по имени: " + JSON.stringify(after.triggers[0]));
    assert.eq((await env.ok("GET", `/rules/${any.id}`)).triggers[0].target.gone, [], "правило без detector не задето");
    // Камеру удалили вместе с её детекторами: в gone — только камера, без лишнего имени детектора
    const two = await env.ok("POST", "/rules", onEvent({ triggers: [trig("motion", camId, { detector: d2.uid })] }));
    const cam = await env.ok("GET", `/units/${camId}`);
    const delCam = await env.call("DELETE", `/units/${camId}`, undefined, { "If-Match": `"${cam.version}"` });
    assert.ok([200, 202, 204].includes(delCam.status), "камера удалена: " + delCam.status);
    await ApiTest.settle();
    const t2 = (await env.ok("GET", `/rules/${two.id}`)).triggers[0];
    assert.eq([t2.match, t2.target.gone], [{}, [cam.name]], "в gone — только камера");
  }, { needs: ["kind:camera", "kind:det", "deleteUnit"] });

  // RuleStatus.refused — «правило не проходит проверку и не срабатывает»: удалённый детектор уходит из match, и без этой
  // проверки правило слышало бы любой детектор камеры
  const del = async (env, uid) => {
    const r = await env.call("DELETE", `/units/${uid}`, undefined, { "If-Match": `"${(await env.ok("GET", `/units/${uid}`)).version}"` });
    assert.ok([200, 202, 204].includes(r.status), "объект удалён: " + r.status);
    await ApiTest.settle();
  };
  const refusedNow = async (env, id, what) => assert.eq((await env.ok("GET", `/rules/${id}`)).status.state, "refused", what + ": status.state");

  // any — правило с двумя событиями: второе — свой детектор другой камеры
  const goneDetector = async (any) => {
    const env = await makeEnv();
    const made = await env.ok("POST", "/units", { idempotencyKey: ApiTest.key(), items: [["Свой", camA.id, "stoppedObject"], ["Чужой", camA.id, "wrongDirection"], ["Второй", camB.id, "stoppedObject"]]
      .map(([name, parentId, analyticsKind]) => ({ kind: "det", name, parentId, properties: { detectorKind: "other", analyticsKind } })) });
    const [own, alien, second] = made.done.map((x) => x.units[0].uid);
    const triggers = [trig("other", camA.id, { detector: own })].concat(any ? [trig("other", camB.id, { detector: second })] : []);
    const r = await env.ok("POST", "/rules", onEvent(Object.assign({ triggers }, any ? { whenLogic: "any" } : {})));
    const n = async () => (await fireList(env, r.id)).length;
    const was = await n();
    const raise = async (uid) => assert.status(await unitEvent(env, uid, "other"), 200, null, "детектор поднял событие");
    await raise(alien);
    assert.eq(await n(), was, "до удаления: чужой детектор правило не запускает");
    await raise(own);
    if (any) await raise(second);
    const before = await n();
    assert.eq(before, was + triggers.length, "до удаления: каждый свой детектор запускает правило");
    await del(env, own);
    // Правило «любое из событий» со вторым годным событием: останавливать ли его целиком, решает владелец контракта — состояние не проверяем
    if (!any) await refusedNow(env, r.id, "детектор удалён");
    await raise(alien);
    assert.eq(await n(), before, "после удаления: событие чужого детектора правило не запускает");
  };

  test("Правило в состоянии refused по событию не запускается: одно событие, его детектор удалён", () => goneDetector(false),
    { needs: ["kind:camera", "kind:det", "createUnits", "deleteUnit", "prop:det.analyticsKind", "testEvent", "ruleEvent:camera.other"] });

  test("Правило whenLogic any: детектор одного из событий удалён — чужой детектор той же камеры правило не запускает", () => goneDetector(true),
    { needs: ["kind:camera", "kind:det", "createUnits", "deleteUnit", "prop:det.analyticsKind", "testEvent", "ruleEvent:camera.other", "ruleFeature:whenAny"] });

  test("Правило в состоянии refused по расписанию не запускается: камера действия удалена", async () => {
    const env = await makeEnv();
    const r = await env.ok("POST", "/rules", blank({ start: "schedule", runMode: "always", runAt: { days: [1, 2, 3, 4, 5, 6, 7], time: "00:00", everyMin: 60 }, steps: [act("record", dev(camB.id), { duration: "min", minutes: 3 })] }));
    const n = async () => (await fireList(env, r.id)).length;
    const was = await n();
    await env.advance(3600);
    const before = await n();
    assert.eq(before, was + 1, "до удаления: запуск в свой час");
    await del(env, camB.id);
    await refusedNow(env, r.id, "камера удалена");
    await env.advance(3 * 3600);
    assert.eq(await n(), before, "правило refused: часы его не запускают");
  }, { needs: ["kind:camera", "clock", "deleteUnit", "ruleFeature:every"] });

  test("Детектор семейства в правиле (с 0.40.0): fire детектора fireSmoke запускает правило камеры; сервер пишет в событие match.detector", async () => {
    const env = await makeEnv();
    const cams = (await env.pages("/units?kind=camera&limit=1000")).filter((u) => u.enabled !== false);
    const camId = cams[0].uid;
    const made = await env.ok("POST", "/units", { idempotencyKey: `fs-${Date.now()}`, items: [{ kind: "det", name: "Дым и огонь", parentId: camId, properties: { detectorKind: "other", analyticsKind: "fireSmoke" } }] });
    const d = made.done[0].units[0];
    const r = await env.ok("POST", "/rules", onEvent({ triggers: [trig("fire", camId)] }));
    const n = (await fireList(env, r.id)).length;
    assert.status(await unitEvent(env, d.uid, "fire"), 200, null, "детектор поднял fire");
    const f = await fireList(env, r.id);
    assert.eq(f.length, n + 1, "правило сработало");
    assert.eq(f[f.length - 1].events[0].match.detector, d.uid, "в событии — detector");
  }, { needs: ["kind:camera", "kind:det", "createUnits", "prop:det.analyticsKind", "testEvent", "ruleEvent:camera.fire"], layer: "profile:vms.detector/1", since: "1.3" });

  test("Один детектор в правиле (с 0.23.0): match.detector при сохранении — не детектор или детектор другой камеры — 422 VALIDATION_FAILED, field match.detector", async () => {
    const env = await makeEnv();
    const dets = (await env.pages("/units?kind=det&limit=1000")).filter((u) => u.properties?.detectorKind === "motion");
    const [d1] = dets;
    const camId = d1.parentId;
    const other = (await env.pages("/units?kind=camera&limit=1000")).find((u) => u.uid !== camId);
    assert.ok(other, "в наборе есть вторая камера");
    const bad = async (rule, what) => {
      const r = await env.call("POST", "/rules", rule);
      assert.status(r, 422, "VALIDATION_FAILED", what);
      assert.eq(r.body.field, "match.detector", what + ": field");
    };
    await bad(onEvent({ triggers: [trig("motion", camId, { detector: "00000000-0000-4000-8000-000000000000" })] }), "нет такого объекта");
    await bad(onEvent({ triggers: [trig("motion", camId, { detector: camId })] }), "объект не детектор");
    await bad(onEvent({ triggers: [trig("motion", other.uid, { detector: d1.uid })] }), "детектор другой камеры");
    const ok = await env.ok("POST", "/rules", onEvent({ triggers: [trig("motion", camId, { detector: d1.uid })] }));
    assert.eq(ok.triggers[0].match.detector, d1.uid, "детектор своей камеры — правило сохранено");
    const r = await env.ok("GET", `/rules/${ok.id}`);
    const put = await env.call("PUT", `/rules/${ok.id}`, Object.assign({}, r, { triggers: [trig("motion", other.uid, { detector: d1.uid })] }), { "If-Match": `"${r.version}"` });
    assert.status(put, 422, "VALIDATION_FAILED", "PUT: детектор другой камеры");
  }, { needs: ["kind:camera", "kind:det", "putRule"] });

  // Контракт 0.41.0, пункт C17: списки лиц (facelist) и номеров (platelist) — объекты только для чтения; события face.list и plate.list
  // выбирают список и запись. layer: профиль vms.detector/1 1.5 — рядом с ним в наборе виды списков
  const listsOf = (env, kind) => env.pages(`/units?kind=${kind}&limit=100`);
  const matchBad = async (env, ev, match, field, what) => {
    const r = await env.call("POST", "/rules", onEvent({ triggers: [trig(ev, camA.id, match)] }));
    assert.status(r, 422, "VALIDATION_FAILED", what);
    assert.eq(r.body.field, field, what + ": field");
    return r;
  };

  test("Списки лиц и номеров в правиле (с 0.41.0): listId, entryId и presence none в событии face.list; правило ловит свой список и запись, без listId — любой", async () => {
    const env = await makeEnv();
    const ev = (await env.ok("GET", "/kinds/camera")).events.find((e) => e.id === "face.list");
    assert.eq(ev.params.properties.listId["x-ref"], { kinds: ["facelist"] }, "listId — x-ref на списки лиц");
    assert.eq([ev.params.properties.presence.enum, ev.params.properties.entryId.type], [["yes", "no", "none"], "string"], "presence: есть none; entryId — строка");
    const [l1, l2] = await listsOf(env, "facelist");
    const e0 = l1.properties.entries[0].id, e1 = l1.properties.entries[1].id;
    const byList = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { listId: l1.uid })] }));
    const byEntry = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { listId: l1.uid, entryId: e0 })] }));
    const any = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id)] }));
    const none = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { presence: "none" })] }));
    const ids = [byList, byEntry, any, none].map((r) => r.id);
    const count = async () => Promise.all(ids.map(async (id) => (await fireList(env, id)).length));
    const step = async (match, want, what) => {
      const was = await count();
      assert.status(await unitEvent(env, camA.id, "face.list", match), 200, null, what);
      assert.eq((await count()).map((n, i) => n - was[i]), want, what);
    };
    await step({ listId: l1.uid, entryId: e0, presence: "yes" }, [1, 1, 1, 0], "список 1, запись 0: правила списка, записи и без списка");
    await step({ listId: l1.uid, entryId: e1, presence: "yes" }, [1, 0, 1, 0], "список 1, другая запись: правило записи молчит");
    await step({ listId: l2.uid, entryId: l2.properties.entries[0].id, presence: "yes" }, [0, 0, 1, 0], "другой список: молчат правила первого списка");
    await step({ presence: "none" }, [0, 0, 1, 1], "нет ни в одном списке: правило none и правило без listId");
    const r = await env.ok("GET", `/rules/${byEntry.id}`);
    assert.eq(r.triggers[0].match, { listId: l1.uid, entryId: e0 }, "правило хранит listId и entryId как есть");
  }, { needs: ["kind:camera", "kind:facelist", "ruleEvent:camera.face.list"], layer: "profile:vms.detector/1", since: "1.5" });

  // С профиля vms.camera/1 1.8 (пробел D4, поля событий): возраст, пол, температура, живость и признаки автомобиля. Сравнение — на равенство
  test("Поля событий face.list и plate.list (camera 1.8): age, gender, temperature, liveness; vehicleMake, vehicleColor, vehicleType; правило ловит по ним", async () => {
    const env = await makeEnv();
    const ev = (await env.ok("GET", "/kinds/camera")).events, fl = ev.find((e) => e.id === "face.list").params.properties, pl = ev.find((e) => e.id === "plate.list").params.properties;
    assert.eq([fl.age.type, fl.gender.enum, fl.temperature.type, fl.liveness.type, !!fl.presence], ["integer", [1, 2], "number", "boolean", true], "face.list: новые поля, прежние на месте (listId — у систем со списками, тест C17)");
    assert.eq([pl.vehicleMake.type, pl.vehicleColor.type, pl.vehicleType.enum], ["string", "string", ["car", "truck", "bus", "motorcycle"]], "plate.list: признаки автомобиля");
    const young = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { age: 25, gender: 2 })] }));
    const real = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { liveness: false })] }));
    const suv = await env.ok("POST", "/rules", onEvent({ triggers: [trig("plate.list", camA.id, { vehicleColor: "black", vehicleType: "car" })] }));
    const ids = [young, real, suv].map((r) => r.id);
    const count = async () => Promise.all(ids.map(async (id) => (await fireList(env, id)).length));
    const step = async (event, match, want, what) => {
      const was = await count();
      assert.status(await unitEvent(env, camA.id, event, match), 200, null, what);
      assert.eq((await count()).map((n, i) => n - was[i]), want, what);
    };
    await step("face.list", { presence: "yes", age: 25, gender: 2, liveness: true }, [1, 0, 0], "мужчина 25 лет, живое лицо: правило по возрасту и полу");
    await step("face.list", { presence: "yes", age: 26, gender: 2, liveness: false }, [0, 1, 0], "подмена лица: правило по живости");
    await step("plate.list", { presence: "yes", vehicleColor: "black", vehicleType: "car", vehicleMake: "Lada" }, [0, 0, 1], "чёрный легковой: правило по признакам автомобиля");
    await step("plate.list", { presence: "yes", vehicleColor: "white", vehicleType: "car" }, [0, 0, 0], "белый легковой: правило молчит");
    assert.eq((await env.ok("GET", `/rules/${young.id}`)).triggers[0].match, { age: 25, gender: 2 }, "правило хранит поля как есть");
  }, { needs: ["kind:camera", "ruleEvent:camera.face.list", "ruleEvent:camera.plate.list"], layer: "profile:vms.camera/1", since: "1.8" });

  test("Списки номеров в правиле (с 0.41.0): plate.list ловит свой список номеров; список лиц в plate.list — 422", async () => {
    const env = await makeEnv();
    const ev = (await env.ok("GET", "/kinds/camera")).events.find((e) => e.id === "plate.list");
    assert.eq([ev.params.properties.listId["x-ref"], ev.params.properties.presence.enum], [{ kinds: ["platelist"] }, ["yes", "no", "none"]], "plate.list: x-ref на списки номеров, presence с none");
    const [p1, p2] = await listsOf(env, "platelist");
    const [f1] = await listsOf(env, "facelist");
    const mine = await env.ok("POST", "/rules", onEvent({ triggers: [trig("plate.list", camA.id, { listId: p1.uid, entryId: p1.properties.entries[2].id })] }));
    const n = (await fireList(env, mine.id)).length;
    assert.status(await unitEvent(env, camA.id, "plate.list", { listId: p2.uid, presence: "yes" }), 200, null, "событие другого списка");
    assert.status(await unitEvent(env, camA.id, "plate.list", { listId: p1.uid, entryId: p1.properties.entries[2].id, presence: "yes" }), 200, null, "событие своей записи");
    assert.eq((await fireList(env, mine.id)).length, n + 1, "сработало только на своей записи");
    const wrong = await matchBad(env, "plate.list", { listId: f1.uid }, "match.listId", "список лиц в событии номеров");
    assert.eq([wrong.body.params.uid, wrong.body.params.reason, wrong.body.params.kind], [f1.uid, "wrongKind", "platelist"], "params: что не подошло, причина, нужный вид");
    const ghost = await matchBad(env, "plate.list", { listId: "00000000-0000-4000-8000-000000000000" }, "match.listId", "нет такого списка");
    assert.eq(ghost.body.params.reason, "unknownList", "reason неизвестного списка");
  }, { needs: ["kind:camera", "kind:facelist", "kind:platelist", "ruleEvent:camera.plate.list"], layer: "profile:vms.detector/1", since: "1.5" });

  test("Списки в правиле (с 0.41.0): match.listId, match.entryId и presence none при сохранении — 422 VALIDATION_FAILED с полем; PUT проверяет так же", async () => {
    const env = await makeEnv();
    const [l1, l2] = await listsOf(env, "facelist");
    const ghost = "00000000-0000-4000-8000-000000000000";
    await matchBad(env, "face.list", { listId: ghost }, "match.listId", "нет такого объекта");
    await matchBad(env, "face.list", { listId: camA.id }, "match.listId", "объект не список");
    await matchBad(env, "face.list", { entryId: l1.properties.entries[0].id }, "match.entryId", "запись без списка");
    await matchBad(env, "face.list", { listId: l1.uid, entryId: l2.properties.entries[0].id }, "match.entryId", "запись другого списка");
    await matchBad(env, "face.list", { listId: l1.uid, entryId: "нет-такой" }, "match.entryId", "нет такой записи");
    const none = await matchBad(env, "face.list", { listId: l1.uid, presence: "none" }, "match.presence", "none вместе со списком");
    assert.eq(none.body.params.reason, "noneWithList", "reason");
    const ok = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { listId: l1.uid, entryId: l1.properties.entries[0].id, presence: "yes" })] }));
    const r = await env.ok("GET", `/rules/${ok.id}`);
    const put = await env.call("PUT", `/rules/${ok.id}`, body(r, { triggers: [trig("face.list", camA.id, { listId: ghost })] }), etag(r));
    assert.status(put, 422, "VALIDATION_FAILED", "PUT: нет такого списка");
    assert.eq(put.body.field, "match.listId", "PUT: field");
    // Шаг ожидания события проверяется как триггер
    const wait = await env.call("POST", "/rules", onEvent({ triggers: [trig("motion", camA.id)], steps: [{ control: "waitEvent", event: { source: "unit", kinds: ["camera"], event: "face.list", target: dev(camA.id), match: { listId: ghost } }, sec: 30, yes: [], no: [] }] }));
    assert.status(wait, 422, "VALIDATION_FAILED", "шаг ожидания события");
    assert.eq(wait.body.field, "match.listId", "шаг: field");
  }, { needs: ["kind:camera", "kind:facelist", "putRule", "ruleEvent:camera.face.list"], layer: "profile:vms.detector/1", since: "1.5" });

  test("Список удалён (с 0.41.0): правило теряет match.listId и match.entryId, имя списка — в target.gone события; правило без списка не задето", async () => {
    const env = await makeEnv();
    const [l1, l2] = await listsOf(env, "facelist");
    const mine = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { listId: l1.uid, entryId: l1.properties.entries[0].id, presence: "yes" })] }));
    const other = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { listId: l2.uid })] }));
    // Консоль списки не удаляет: вид не объявляет delete. Стенд снимает объект так, как это сделала бы синхронизация, — на время даёт виду delete
    const kind = await env.ok("GET", "/kinds/facelist");
    const refused = await env.call("DELETE", `/units/${l1.uid}`, undefined, { "If-Match": `"${l1.version}"` });
    assert.status(refused, 422, "NOT_SUPPORTED", "у вида нет возможности delete");
    assert.status(await env.call("PUT", "/test/kinds/facelist", Object.assign({}, kind, { capabilities: ["delete"] })), 200, null, "стенд дал виду delete");
    const del = await env.call("DELETE", `/units/${l1.uid}`, undefined, { "If-Match": `"${l1.version}"` });
    assert.ok([200, 202, 204].includes(del.status), "список удалён: " + del.status);
    assert.status(await env.call("PUT", "/test/kinds/facelist", kind), 200, null, "стенд вернул описание вида");
    await ApiTest.settle();
    const t = (await env.ok("GET", `/rules/${mine.id}`)).triggers[0];
    assert.eq([t.match, t.target.gone], [{ presence: "yes" }, [l1.name]], "listId и entryId сняты, presence остался, список — в gone");
    const o = (await env.ok("GET", `/rules/${other.id}`)).triggers[0];
    assert.eq([o.match, o.target.gone], [{ listId: l2.uid }, []], "правило другого списка не задето");
  }, { needs: ["kind:camera", "kind:facelist", "deleteUnit", "ruleEvent:camera.face.list"], layer: "profile:vms.detector/1", since: "1.5" });

  // Пункт B11 (профиль vms.camera/1 1.9): конец записи — таймер, событие из фильтра или что раньше; min и event — как раньше
  test("Запись record (профиль vms.camera/1 1.9): duration endEvent по фильтру endEvents, minOrEvent — таймер или событие; без minutes и без endEvents — правило не годится", async () => {
    const env = await makeEnv();
    // Система, у которой конец записи — только таймер (набор «один домен»), новых значений не объявляет
    const rec = (await env.ok("GET", "/kinds/camera")).actions.find((a) => a.id === "record");
    if (!((rec.params.properties.duration || {}).enum || []).includes("endEvent")) return "система не объявила duration endEvent";
    const ev = [{ event: "motion" }];
    const made = async (params, msg) => assert.status(await env.call("POST", "/rules", blank({ steps: [act("record", dev(cam.id), params)] })), 201, null, msg);
    await made({ duration: "endEvent", endEvents: ev }, "по событию конца");
    await made({ duration: "minOrEvent", minutes: 10, endEvents: ev, afterSec: 5 }, "таймер или событие");
    await made({ duration: "minOrEvent", minutes: 10 }, "таймер или конец триггера");
    await made({ duration: "min", minutes: 5 }, "таймер — как раньше");
    const bad = async (params, field, msg) => {
      const res = await env.call("POST", "/rules", blank({ steps: [act("record", dev(cam.id), params)] }));
      assert.ok(res.status === 422, `${msg}: 422, а не ${res.status}`);
      assert.eq([issue(res), res.body.params.issue.params.field], ["action.field", field], msg);
    };
    await bad({ duration: "endEvent" }, "endEvents", "endEvent без фильтра");
    await bad({ duration: "minOrEvent", endEvents: ev }, "minutes", "minOrEvent без минут");
  }, { needs: ["createRule", "kind:camera"], layer: "profile:vms.camera/1", since: "1.9" });

  /* ----- Контракт 0.45.0: диапазон в match, переменные шаблона, команды и поля действий (пробелы D4, DX1, D10, DX2, D11, D14–D17) ----- */

  const numericParam = (desc, event, name) => {
    const t = (((desc.events || []).find((e) => e.id === event) || {}).params || { properties: {} }).properties[name];
    return !!t && [].concat(t.type || []).some((x) => x === "integer" || x === "number");
  };

  // Пункт D4: значение match — число или диапазон {min, max}; диапазон только у числового поля события
  test("Диапазон в match (0.45.0): {min, max} с любой границей запускает правило только на числе внутри; нечисловое поле, min больше max и границы не числа — 422 VALIDATION_FAILED", async () => {
    const env = await makeEnv();
    const desc = await env.ok("GET", "/kinds/camera");
    if (!numericParam(desc, "face.list", "age")) return "система не объявила числовой age у face.list";
    const make = (match) => env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, match)] }));
    const both = await make({ age: { min: 80, max: 95 } }), low = await make({ age: { min: 90 } }), high = await make({ age: { max: 75 } }), exact = await make({ age: 85 });
    const n = async (r) => (await fireList(env, r.id)).length;
    const fire = async (age) => {
      const was = await Promise.all([both, low, high, exact].map(n));
      assert.status(await unitEvent(env, camA.id, "face.list", { age }), 200, null, `face.list age ${age}`);
      return (await Promise.all([both, low, high, exact].map(n))).map((x, i) => x - was[i]);
    };
    assert.eq(await fire(85), [1, 0, 0, 1], "85: в диапазоне 80–95 и равно 85");
    assert.eq(await fire(80), [1, 0, 0, 0], "80: граница включена");
    assert.eq(await fire(95), [1, 1, 0, 0], "95: верхняя граница включена, выше min 90");
    assert.eq(await fire(96), [0, 1, 0, 0], "96: вне 80–95, выше min 90");
    assert.eq(await fire(70), [0, 0, 1, 0], "70: только max 75");
    // Поля нет в событии — не совпало; нечисло в поле, где ждут диапазон, — не совпало
    const was = await Promise.all([both, low, high].map(n));
    assert.status(await unitEvent(env, camA.id, "face.list", { presence: "yes" }), 200);
    assert.status(await unitEvent(env, camA.id, "face.list", { age: "90" }), 200);
    assert.eq((await Promise.all([both, low, high].map(n))).map((x, i) => x - was[i]), [0, 0, 0], "нет поля или строка — диапазон не совпал");
    const bad = async (match, field, msg) => {
      const res = await env.call("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, match)] }));
      assert.status(res, 422, "VALIDATION_FAILED", msg);
      assert.eq([res.body.field, res.body.params.reason], [field, "range"], msg);
    };
    await bad({ presence: { min: 1 } }, "match.presence", "диапазон у строки");
    await bad({ age: { min: 90, max: 10 } }, "match.age", "min больше max");
    await bad({ age: { min: "80" } }, "match.age", "граница — строка");
    const wait = await env.call("POST", "/rules", blank({ steps: [step, { control: "waitEvent", event: trig("face.list", camA.id, { presence: { min: 1 } }), sec: 30, yes: [], no: [] }] }));
    assert.status(wait, 422, "VALIDATION_FAILED", "диапазон в шаге waitEvent");
    assert.status(await env.call("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { age: {} })] })), 201, null, "{} — не диапазон, равенство как раньше");
    // Пробный запуск понимает диапазон так же
    const test = (age) => env.ok("POST", "/rules/test", { ruleId: null, rule: onEvent({ triggers: [trig("face.list", camA.id, { age: { min: 80, max: 95 } })] }), events: [{ source: "unit", event: "face.list", match: { age }, deviceId: camA.id }], at: null, branches: {}, log: false });
    assert.ok((await test(85)).checks.some((c) => c.code === "event.came" && c.ok), "пробный запуск: 85 подошло");
    assert.ok(!(await test(50)).checks.some((c) => c.code === "event.came"), "пробный запуск: 50 не подошло");
  }, { needs: ["kind:camera", "testEvent", "createRule", "listRules", "testRule", "ruleFeature:matchRange", "ruleEvent:camera.face.list"] });

  test("Диапазон в match (0.58.0): система без признака matchRange — включённое правило с диапазоном 422 NOT_SUPPORTED rule.featureNotDeclared; равенство — как раньше", async () => {
    const ref = await (await makeEnv()).ok("GET", "/reference");
    const env = await makeEnv({ fixturePatch: { reference: { ruleFeatures: (ref.ruleFeatures || []).filter((f) => f !== "matchRange") } } });
    const desc = await env.ok("GET", "/kinds/camera");
    if (!numericParam(desc, "face.list", "age")) return "система не объявила числовой age у face.list";
    const res = await env.call("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { age: { min: 80, max: 95 } })] }));
    assert.status(res, 422, "NOT_SUPPORTED", "диапазон без признака");
    assert.eq([res.body.params?.issue?.code, res.body.params?.issue?.params?.feature], ["rule.featureNotDeclared", "matchRange"], "причина — признак matchRange");
    assert.status(await env.call("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { age: 85 })] })), 201, null, "равенство без признака — как раньше");
  }, { needs: ["kind:camera", "createRule", "ruleEvent:camera.face.list"] });

  // Пробел F305: событие сервера «нарушена целостность системы» — причина и файл в уточнении правила
  test("Целостность системы (F305): событие integrity.violation сервера — правило с причиной слышит только её, без уточнения — любую; файл — только свой", async () => {
    const srv = FX.units.find((x) => x.kind === "server"), env = await makeEnv();
    const rule = (match) => onEvent({ triggers: [{ source: "unit", kinds: ["server"], event: "integrity.violation", target: dev(srv.uid), match: match || {} }] });
    const any = await env.ok("POST", "/rules", rule()), modified = await env.ok("POST", "/rules", rule({ reason: "fileModified" })), file = await env.ok("POST", "/rules", rule({ path: "/opt/a.so" }));
    const fired = () => Promise.all([any, modified, file].map(async (r) => (await fireList(env, r.id)).length));
    assert.status(await unitEvent(env, srv.uid, "integrity.violation", { reason: "fileModified", path: "/opt/b.so" }), 200);
    assert.eq(await fired(), [1, 1, 0], "файл изменён");
    assert.status(await unitEvent(env, srv.uid, "integrity.violation", { reason: "fileNotFound", path: "/opt/a.so" }), 200);
    assert.eq(await fired(), [2, 1, 1], "файл отсутствует");
  }, { needs: ["createRule", "kind:server", "ruleEvent:server.integrity.violation", "testEvent", "listRuleFires"], layer: "profile:vms.server/1", since: "1.11" });

  // Пункт D6: «вне диапазона» — ключ outside: true в диапазоне (0.71.0, признак matchOutside)
  const srvUnit = () => (FX.units || []).find((x) => x.kind === "server");
  // Числовой percent: набор demo объявляет целое (D6); тест объявляет поле сам, чтобы не зависеть от описания вида у бэкенда
  const numericLoad = () => FX.kinds.map((k) => (k.kind !== "server" ? k : Object.assign({}, k, { events: k.events.map((e) => (e.id !== "load.high" ? e
    : Object.assign({}, e, { params: Object.assign({}, e.params, { properties: Object.assign({}, e.params.properties, { percent: { type: "integer", minimum: 0, maximum: 100 } }) }) }))) })));
  const loadRule = (srv, match) => onEvent({ triggers: [{ source: "unit", kinds: ["server"], event: "load.high", target: dev(srv.uid), match }] });
  test("Вне диапазона (0.71.0): {min, max, outside: true} слышит число вне [min, max], граница — внутри; без outside, без trend и у других событий диапазон — «внутри»", async () => {
    const srv = srvUnit();
    if (!srv) return "в наборе нет сервера";
    const env = await makeEnv({ fixturePatch: { kinds: numericLoad() } });
    const mk = (match) => env.ok("POST", "/rules", loadRule(srv, match));
    const out = await mk({ metric: "cpu", percent: { min: 20, max: 80, outside: true } });
    const inside = await mk({ metric: "cpu", percent: { min: 20, max: 80 } });
    const insideLeave = await mk({ metric: "cpu", trend: "leave", percent: { min: 20, max: 80 } });
    const below = await mk({ metric: "cpu", percent: { min: 20, outside: true } });
    const all = [out, inside, insideLeave, below];
    const n = async (r) => (await fireList(env, r.id)).length;
    const fire = async (percent, trend) => {
      const was = await Promise.all(all.map(n));
      assert.status(await unitEvent(env, srv.uid, "load.high", Object.assign({ metric: "cpu", percent }, trend ? { trend } : {})), 200, null, `load.high ${percent}`);
      return (await Promise.all(all.map(n))).map((x, i) => x - was[i]);
    };
    assert.eq(await fire(95), [1, 0, 0, 0], "95: вне 20–80 — слышит outside; диапазон без outside, даже у load.high без trend, — внутри");
    assert.eq(await fire(10), [1, 0, 0, 1], "10: вне диапазона; у {min: 20, outside} — ниже min");
    assert.eq(await fire(50), [0, 1, 0, 0], "50: внутри — слышит только диапазон без outside");
    assert.eq(await fire(20), [0, 1, 0, 0], "граница 20 — внутри, а не «вне»");
    assert.eq(await fire(95, "leave"), [1, 0, 0, 0], "trend leave в событии ничего не меняет: правило trend leave без outside — по-прежнему внутри (и trend в правиле нет в событии)");
    assert.eq(await fire(50, "leave"), [0, 1, 1, 0], "правило с trend leave и диапазоном без outside — «внутри», как до 0.71.0");
    // Пробный запуск понимает outside так же
    const test = (percent) => env.ok("POST", "/rules/test", { ruleId: null, rule: loadRule(srv, { percent: { min: 20, max: 80, outside: true } }),
      events: [{ source: "unit", event: "load.high", match: { percent }, deviceId: srv.uid }], at: null, branches: {}, log: false });
    assert.ok((await test(95)).checks.some((c) => c.code === "event.came" && c.ok), "пробный запуск: 95 вне диапазона подошло");
    assert.ok(!(await test(50)).checks.some((c) => c.code === "event.came"), "пробный запуск: 50 внутри не подошло");
    // Другое числовое событие: диапазон без outside — «внутри», с outside — вне
    const desc = await env.ok("GET", "/kinds/camera");
    if (numericParam(desc, "face.list", "age")) {
      const age = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { age: { min: 80, max: 95 } })] }));
      const ageOut = await env.ok("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { age: { min: 80, max: 95, outside: true } })] }));
      assert.status(await unitEvent(env, camA.id, "face.list", { age: 85 }), 200);
      assert.eq([(await fireList(env, age.id)).length, (await fireList(env, ageOut.id)).length], [1, 0], "face.list age 85: диапазон без outside слышит, с outside — нет");
    }
  }, { needs: ["kind:server", "kind:camera", "testEvent", "createRule", "listRules", "testRule", "ruleFeature:matchOutside"] });

  test("Вне диапазона (0.71.0): outside без границы или не булево — 422 VALIDATION_FAILED match.<поле>; система без признака matchOutside — 422 NOT_SUPPORTED rule.featureNotDeclared, диапазон без outside проходит", async () => {
    const srv = srvUnit();
    if (!srv) return "в наборе нет сервера";
    const ref = await (await makeEnv()).ok("GET", "/reference");
    const env = await makeEnv({ fixturePatch: { kinds: numericLoad(), reference: { ruleFeatures: (ref.ruleFeatures || []).filter((f) => f !== "matchOutside") } } });
    const res = await env.call("POST", "/rules", loadRule(srv, { percent: { min: 20, outside: true } }));
    assert.status(res, 422, "NOT_SUPPORTED", "outside без признака");
    assert.eq([res.body.params?.issue?.code, res.body.params?.issue?.params?.feature], ["rule.featureNotDeclared", "matchOutside"], "причина — признак matchOutside");
    assert.status(await env.call("POST", "/rules", loadRule(srv, { percent: { min: 20, max: 80 } })), 201, null, "диапазон без outside — как раньше");
    // С 0.74.0 (запрос владельца 212034Z): outside: false — обычный диапазон, признак matchOutside не нужен
    assert.status(await env.call("POST", "/rules", loadRule(srv, { percent: { min: 20, max: 80, outside: false } })), 201, null, "outside: false без признака — обычный диапазон");
    const full = await makeEnv({ fixturePatch: { kinds: numericLoad() } });
    for (const [match, msg] of [[{ percent: { outside: true } }, "outside без границ"], [{ percent: { min: 20, outside: "yes" } }, "outside не булево"]]) {
      const bad = await full.call("POST", "/rules", loadRule(srv, match));
      assert.status(bad, 422, "VALIDATION_FAILED", msg);
      assert.eq([bad.body.field, bad.body.params.reason], ["match.percent", "range"], msg);
    }
  }, { needs: ["kind:server", "createRule", "listRules", "ruleFeature:matchOutside"] });

  // Пункт F266: «содержит» — {contains: ["<слово>", …]} у строкового поля события (0.73.0, признак matchText; список — с 0.75.0, запрос владельца 174900Z)
  const textSrc = () => (FX.units || []).find((x) => x.kind === "eventsrc");
  const textRule = (src, match) => onEvent({ triggers: [{ source: "unit", kinds: ["eventsrc"], event: "text", target: dev(src.uid), match }] });
  test("Содержит текст (0.75.0): {contains: [...]} слышит строку, где есть каждое слово, без учёта регистра и пробелов по краям; слово с пробелами — целиком; скобки — обычные символы; не строка, нет поля, не все слова — не слышит; равенство — как раньше", async () => {
    const src = textSrc();
    if (!src) return "в наборе нет источника текста";
    const env = await makeEnv();
    const desc = await env.ok("GET", "/kinds/eventsrc");
    const line = (((desc.events || []).find((e) => e.id === "text") || {}).params || { properties: {} }).properties.line;
    if (!line || line.type !== "string") return "система не объявила строковое line у события text";
    const mk = (match) => env.ok("POST", "/rules", textRule(src, match));
    const both = await mk({ line: { contains: ["ОТМЕНА", " скидка"] } }), phrase = await mk({ line: { contains: ["  итого к оплате "] } }), one = await mk({ line: { contains: ["чек"] } });
    const brace = await mk({ line: { contains: ["{скидка}"] } }), eq = await mk({ line: "ОТМЕНА" });
    const all = [both, phrase, one, brace, eq];
    const n = async (r) => (await fireList(env, r.id)).length;
    const fire = async (match) => {
      const was = await Promise.all(all.map(n));
      assert.status(await unitEvent(env, src.uid, "text", match), 200, null, `text ${JSON.stringify(match)}`);
      return (await Promise.all(all.map(n))).map((x, i) => x - was[i]);
    };
    assert.eq(await fire({ line: "Чек 15: отмена, СКИДКА 10%" }), [1, 0, 1, 0, 0], "оба слова есть, регистр разный; слова в другом порядке и внутри строки");
    assert.eq(await fire({ line: "чек: отмена" }), [0, 0, 1, 0, 0], "нет слова «скидка» — «И» не выполнено");
    assert.eq(await fire({ line: "Итого к оплате: 100" }), [0, 1, 0, 0, 0], "слово с пробелами внутри — целиком, пробелы по краям не важны");
    assert.eq(await fire({ line: "Итого оплате к" }), [0, 0, 0, 0, 0], "части слова в другом порядке — не совпало");
    assert.eq(await fire({ line: "{\"скидка\": 5} {СКИДКА}" }), [0, 0, 0, 1, 0], "скобки внутри слова — обычные символы: ищутся в тексте");
    assert.eq(await fire({ line: "скидка" }), [0, 0, 0, 0, 0], "слово со скобками не равно слову без них");
    assert.eq(await fire({ line: "ОТМЕНА" }), [0, 0, 0, 0, 1], "равенство: точное значение — как раньше");
    assert.eq(await fire({ line: 5 }), [0, 0, 0, 0, 0], "значение события не строка — не совпало");
    assert.eq(await fire({ word: "ОТМЕНА" }), [0, 0, 0, 0, 0], "поля line нет в событии — не совпало");
    // Пробный запуск понимает {contains} так же
    const test = (value) => env.ok("POST", "/rules/test", { ruleId: null, rule: textRule(src, { line: { contains: ["отмена", "скидка"] } }),
      events: [{ source: "unit", event: "text", match: { line: value }, deviceId: src.uid }], at: null, branches: {}, log: false });
    assert.ok((await test("СКИДКА и ОТМЕНА")).checks.some((c) => c.code === "event.came" && c.ok), "пробный запуск: оба слова — подошло");
    assert.ok(!(await test("только отмена")).checks.some((c) => c.code === "event.came"), "пробный запуск: одно слово — не подошло");
  }, { needs: ["kind:eventsrc", "testEvent", "createRule", "listRules", "testRule", "ruleFeature:matchText"] });

  test("Содержит текст (0.75.0): не список (и строка 0.73.0), пустой список, слово не строка или пустое, поле не строка и не объявленное — 422 VALIDATION_FAILED match.<поле> reason text; система без признака matchText — 422 NOT_SUPPORTED rule.featureNotDeclared; прежний запрос — прежний ответ", async () => {
    const src = textSrc();
    if (!src) return "в наборе нет источника текста";
    const full = await makeEnv();
    for (const [match, field, msg] of [[{ line: { contains: "{отмена} {скидка}" } }, "match.line", "строка 0.73.0"], [{ line: { contains: "отмена" } }, "match.line", "строка без скобок"],
      [{ line: { contains: [] } }, "match.line", "пустой список"], [{ line: { contains: ["a", ""] } }, "match.line", "пустое слово"], [{ line: { contains: ["a", "   "] } }, "match.line", "слово из одних пробелов"],
      [{ line: { contains: ["a", 5] } }, "match.line", "слово не строка"], [{ line: { contains: 5 } }, "match.line", "не список"], [{ line: { contains: { a: 1 } } }, "match.line", "объект вместо списка"],
      [{ nothing: { contains: ["x"] } }, "match.nothing", "поле не объявлено"]]) {
      const res = await full.call("POST", "/rules", textRule(src, match));
      assert.status(res, 422, "VALIDATION_FAILED", msg);
      assert.eq([res.body.field, res.body.params.reason], [field, "text"], msg);
    }
    const cam = await full.call("POST", "/rules", onEvent({ triggers: [trig("face.list", camA.id, { age: { contains: ["1"] } })] }));
    assert.status(cam, 422, "VALIDATION_FAILED", "{contains} у числового поля");
    const wait = await full.call("POST", "/rules", blank({ steps: [step, { control: "waitEvent", event: { source: "unit", kinds: ["eventsrc"], event: "text", target: dev(src.uid), match: { line: { contains: ["a"] } } }, sec: 30, yes: [], no: [] }] }));
    assert.status(wait, 201, null, "{contains} в шаге waitEvent проходит");
    const waitEmpty = await full.call("POST", "/rules", blank({ steps: [step, { control: "waitEvent", event: { source: "unit", kinds: ["eventsrc"], event: "text", target: dev(src.uid), match: { line: { contains: [" "] } } }, sec: 30, yes: [], no: [] }] }));
    assert.status(waitEmpty, 422, "VALIDATION_FAILED", "пустое слово в шаге waitEvent");
    assert.eq(waitEmpty.body.params?.reason, "text", "пустое слово в шаге waitEvent — reason text");
    // Прежние запросы: равенство и слово word — как раньше; {} и объект с другими ключами — обычное значение
    for (const match of [{ line: "x" }, { word: "x" }, { line: { contains: ["x"], other: 1 } }, { line: {} }])
      assert.status(await full.call("POST", "/rules", textRule(src, match)), 201, null, `прежний запрос ${JSON.stringify(match)}`);
    const ref = await full.ok("GET", "/reference");
    const env = await makeEnv({ fixturePatch: { reference: { ruleFeatures: (ref.ruleFeatures || []).filter((f) => f !== "matchText") } } });
    const res = await env.call("POST", "/rules", textRule(src, { line: { contains: ["a"] } }));
    assert.status(res, 422, "NOT_SUPPORTED", "{contains} без признака");
    assert.eq([res.body.params?.issue?.code, res.body.params?.issue?.params?.feature], ["rule.featureNotDeclared", "matchText"], "причина — признак matchText");
    const waitNo = await env.call("POST", "/rules", blank({ steps: [step, { control: "waitEvent", event: { source: "unit", kinds: ["eventsrc"], event: "text", target: dev(src.uid), match: { line: { contains: ["a"] } } }, sec: 30, yes: [], no: [] }] }));
    assert.status(waitNo, 422, "NOT_SUPPORTED", "{contains} в шаге waitEvent без признака");
    assert.status(await env.call("POST", "/rules", textRule(src, { line: "x" })), 201, null, "равенство без признака — как раньше");
  }, { needs: ["kind:eventsrc", "kind:camera", "createRule", "ruleFeature:matchText", "ruleEvent:camera.face.list"] });

  // Данные видов 0.73.0: событие output.off, архив у записи, пресет у поворотной камеры, строка line у текста
  test("Данные видов (0.73.0): relay.output.off рядом с output.on; archiveId (x-ref на архивы) у rec.started и rec.stopped; preset от 1 у ptz.moved и ptz.failed, у ptz.manual нет; line у text", async () => {
    const env = await makeEnv();
    const ev = (desc, id) => (desc.events || []).find((e) => e.id === id);
    const props = (desc, id) => ((ev(desc, id) || {}).params || { properties: {} }).properties;
    const relay = await env.ok("GET", "/kinds/relay"), camera = await env.ok("GET", "/kinds/camera"), text = await env.ok("GET", "/kinds/eventsrc");
    if (!ev(relay, "output.on")) return "система не объявила output.on";
    assert.ok(ev(relay, "output.off") && !ev(relay, "output.off").ends && !ev(relay, "output.off").params, "output.off есть, без ends и params");
    for (const id of ["rec.started", "rec.stopped"]) assert.eq([props(camera, id).archiveId?.type, props(camera, id).archiveId?.["x-ref"]?.implements], ["string", ["vms.archive/1"]], `${id}: archiveId — ссылка на архив`);
    for (const id of ["ptz.moved", "ptz.failed"]) assert.eq([props(camera, id).preset?.type, props(camera, id).preset?.minimum], ["integer", 1], `${id}: preset — целое от 1`);
    assert.ok(!ev(camera, "ptz.manual").params, "ptz.manual без поля");
    assert.eq(props(text, "text").line?.type, "string", "text: line — строка");
    // Поля работают как равенство: правило с archiveId и preset слышит только своё
    const arch = (FX.units || []).find((x) => x.kind === "archive.local");
    if (arch) {
      const r = await env.ok("POST", "/rules", onEvent({ triggers: [trig("rec.started", camA.id, { archiveId: arch.uid })] }));
      assert.status(await unitEvent(env, camA.id, "rec.started", { archiveId: "other" }), 200);
      assert.status(await unitEvent(env, camA.id, "rec.started", { archiveId: arch.uid }), 200);
      assert.eq((await fireList(env, r.id)).length, 1, "rec.started: слышит только свой архив");
    }
    const p = await env.ok("POST", "/rules", onEvent({ triggers: [trig("ptz.moved", camA.id, { preset: 3 })] }));
    assert.status(await unitEvent(env, camA.id, "ptz.moved", { preset: 2 }), 200);
    assert.status(await unitEvent(env, camA.id, "ptz.moved", { preset: 3 }), 200);
    assert.eq((await fireList(env, p.id)).length, 1, "ptz.moved: слышит только свой пресет");
  }, { needs: ["kind:camera", "kind:relay", "kind:eventsrc", "testEvent", "createRule", "listRules"] });

  // Пункт DX1: каталог переменных шаблона
  test("Переменные шаблона (0.45.0): reference.templateVars — имя и подпись; переменная каталога в тексте действия проходит, чужая — 422 RULE_INVALID action.unknownVar", async () => {
    const env = await makeEnv();
    const r = await env.ok("GET", "/reference");
    if (!r.templateVars) return "система не объявила каталог переменных";
    const names = r.templateVars.map((v) => v.name);
    ["камера", "устройство", "событие", "время", "правило"].forEach((x) => assert.ok(names.includes(x), `пять прежних переменных в каталоге: ${x}`));
    assert.ok(names.length >= 25 && new Set(names).size === names.length, "каталог: около 30 имён без повторов");
    assert.ok(r.templateVars.every((v) => v.name && v.label && v.label.text), "у переменной — имя и подпись");
    assert.ok(r.templateVars.some((v) => (v.events || []).includes("face.list")) && r.templateVars.some((v) => (v.kinds || []).includes("server")), "есть переменные по событиям и по видам");
    // Действие с шаблоном: письмо; у системы без письма — тревога камеры (text — шаблон)
    const mailed = r.ruleActions.some((x) => x.source === "ntf" && x.action === "email");
    const mail = (subject) => blank({ steps: [mailed ? { source: "ntf", action: "email", to: "a@b.c", subject } : act("alarm", dev(camA.id), { text: subject })] });
    assert.status(await env.call("POST", "/rules", mail("{камера}: {age}, {cpuUsage}, {dateTime@%Y-%m-%d@}")), 201, null, "переменные каталога");
    const bad = await env.call("POST", "/rules", mail("Привет, {несуществует}"));
    assert.status(bad, 422, "RULE_INVALID");
    assert.eq([issue(bad), bad.body.params.issue.params.name], ["action.unknownVar", "несуществует"], "чужая переменная");
  }, { needs: ["createRule", "getReference", "kind:camera"] });

  // Решение владельца по просьбе w2c (ответ на 134301Z, п. 2)
  test("Переменные шаблона (0.68.0): система не объявила reference.templateVars — незнакомая подстановка не отклоняется", async () => {
    const env = await makeEnv({ fixturePatch: { reference: { templateVars: null } } });
    if ((await env.ok("GET", "/reference")).templateVars) return "система объявила каталог переменных";
    assert.status(await env.call("POST", "/rules", blank({ steps: [act("alarm", dev(camA.id), { text: "Привет, {несуществует}" })] })), 201, null, "подстановка остаётся текстом");
  }, { needs: ["createRule", "getReference", "kind:camera"] });

  // Пункты D10, DX2, D11, D16 (профиль vms.camera/1 1.10): команды камеры для правил
  test("Команды камеры для правил (профиль vms.camera/1 1.10): export с агентом, режимами, файлом и отметками; export.stop; enable; disable без срока; alarm со случайной камерой", async () => {
    const env = await makeEnv();
    const acts = (await env.ok("GET", "/kinds/camera")).actions;
    const byId = (id) => acts.find((a) => a.id === id);
    if (!byId("export.stop") || !byId("enable")) return "система не объявила новые команды камеры";
    const agent = (await env.list("/units?kind=export"))[0];
    const sched = (await env.list("/schedules"))[0];
    const made = async (action, params, msg) => assert.status(await env.call("POST", "/rules", blank({ steps: [act(action, dev(camA.id), params)] })), 201, null, msg);
    const refused = async (action, params, field, msg) => {
      const res = await env.call("POST", "/rules", blank({ steps: [act(action, dev(camA.id), params)] }));
      assert.status(res, 422, "RULE_INVALID", msg);
      assert.eq([issue(res), res.body.params.issue.params.field], ["action.field", field], msg);
    };
    await made("export", { mode: "clip", beforeSec: 5, afterSec: 20 }, "прежние поля export — как раньше");
    await made("export", Object.assign({ mode: "clip", until: "time", archive: "Основной", offsetSec: 10, fileName: "{startTime}-{cameraName}", comment: "Тревога: {событие}", mask: "hide", bookmarks: true }, agent ? { exportAgent: agent.uid } : {}), "export: агент, файл, комментарий, маска, отметки");
    await made("export", { mode: "clip", until: "schedule", scheduleId: sched.id, offsetSec: 172800 }, "export по расписанию");
    await made("export", { mode: "clip", until: "endEvent", endEvents: [{ event: "motion" }] }, "export до события");
    await refused("export", { mode: "clip", until: "schedule" }, "scheduleId", "по расписанию без расписания");
    await refused("export", { mode: "clip", until: "endEvent" }, "endEvents", "до события без событий");
    const badMask = await env.call("POST", "/rules", blank({ steps: [act("export", dev(camA.id), { mask: "blur" })] }));
    assert.status(badMask, 422, "NOT_SUPPORTED", "значение mask вне перечня");
    await made("export.stop", {}, "остановить экспорт");
    await made("enable", {}, "включить камеру");
    await made("disable", { minutes: 15 }, "disable с минутами — как раньше");
    await made("disable", {}, "disable без срока");
    await made("disable", { minutes: 0 }, "disable: 0 — без срока");
    await made("alarm", { priority: "high", text: "Тревога", randomCamera: true, recordToArchive: true }, "alarm: случайная камера и запись в архив");
    await made("alarm", { priority: "normal" }, "alarm без новых полей — как раньше");
  }, { needs: ["kind:camera", "createRule", "listSchedules"], layer: "profile:vms.camera/1", since: "1.10" });

  // Пункт D16: встроенный сервер раньше поднимал тревогу у всех камер цели. Как выбирает настоящая система — её дело
  test("Тревога «одна случайная камера» (vms.camera/1 1.10): в запуске — одна из камер цели, без поля — все", async () => {
    const env = await makeEnv();
    if (!env.builtin) ApiTest.skip("выбор камеры проверяется у встроенного сервера");
    const two = [camA.id, camB.id].map((uid) => ({ uid }));
    const run = async (params, at) => {
      const rule = blank({ enabled: false, steps: [act("alarm", { include: two, exclude: [], gone: [], fromEvent: false }, params)] });
      const f = await env.ok("POST", "/rules/test", { ruleId: null, rule, events: [], at: at || null, branches: {}, log: false });
      return f.steps.filter((x) => x.action && x.action.action === "alarm").map((x) => x.deviceId);
    };
    // Запуск каждые 10 минут, как по расписанию: тревогу поднимают обе камеры, по одной за раз
    const picks = [];
    for (let i = 0; i < 12; i++) picks.push(await run({ randomCamera: true }, new Date(env.now + i * 600000).toISOString()));
    assert.ok(picks.every((x) => x.length === 1), "за запуск — одна камера: " + JSON.stringify(picks));
    assert.eq([...new Set(picks.flat())].sort(), [camA.id, camB.id].sort(), "за 12 запусков — обе");
    assert.eq((await run({ randomCamera: false })).sort(), [camA.id, camB.id].sort(), "false — обе");
    assert.eq((await run({})).sort(), [camA.id, camB.id].sort(), "без поля — обе, как раньше");
  }, { needs: ["kind:camera", "testRule"], layer: "profile:vms.camera/1" });

  // Пункт D11 (профиль vms.detector/1 1.11) и вход
  test("Включить и выключить детектор и вход из правила (профиль vms.detector/1 1.11): disable без срока и со сроком, enable", async () => {
    const env = await makeEnv();
    const det = (await env.list("/units?kind=det"))[0], sensor = (await env.list("/units?kind=sensor"))[0];
    const dk = await env.ok("GET", "/kinds/det");
    if (!dk.actions.some((a) => a.id === "disable" && a.ruleAction)) return "система не объявила disable у детектора";
    const made = async (uid, action, params, msg) => assert.status(await env.call("POST", "/rules", blank({ steps: [act(action, dev(uid), params)] })), 201, null, msg);
    await made(det.uid, "disable", {}, "детектор: выключить без срока");
    await made(det.uid, "disable", { minutes: 30 }, "детектор: выключить на 30 минут");
    await made(det.uid, "enable", {}, "детектор: включить");
    if (sensor) {
      await made(sensor.uid, "disable", {}, "вход: выключить без срока");
      await made(sensor.uid, "disable", { minutes: 5 }, "вход: выключить на 5 минут");
      await made(sensor.uid, "enable", {}, "вход: включить");
    }
    const tooLong = await env.call("POST", "/rules", blank({ steps: [act("disable", dev(det.uid), { minutes: -1 })] }));
    assert.ok(tooLong.status === 422, "отрицательный срок — отказ");
  }, { needs: ["kind:det", "createRule"], layer: "profile:vms.detector/1", since: "1.11" });

  // Пункты D14, DX2 (профиль vms.talk/1 1.3): звук на устройстве
  test("Звук на устройстве (профиль vms.talk/1 1.3): play с until time и endEvent, stop; без until — как раньше", async () => {
    const env = await makeEnv();
    const spk = (await env.list("/units?kind=spk"))[0];
    const acts = (await env.ok("GET", "/kinds/spk")).actions;
    if (!acts.some((a) => a.id === "stop")) return "система не объявила stop у динамика";
    const made = async (action, params, msg) => assert.status(await env.call("POST", "/rules", blank({ steps: [act(action, dev(spk.uid), params)] })), 201, null, msg);
    await made("play", { file: "alarm.wav" }, "play без until — как раньше");
    await made("play", { file: "alarm.wav", until: "file" }, "до конца файла");
    await made("play", { file: "alarm.wav", until: "time", seconds: 30 }, "30 секунд");
    await made("play", { file: "siren.wav", until: "endEvent", endEvents: [{ event: "io.input", deviceId: spk.uid }] }, "до события");
    await made("stop", {}, "остановить звук");
    const bad = async (params, field, msg) => {
      const res = await env.call("POST", "/rules", blank({ steps: [act("play", dev(spk.uid), params)] }));
      assert.status(res, 422, "RULE_INVALID", msg);
      assert.eq([issue(res), res.body.params.issue.params.field], ["action.field", field], msg);
    };
    await bad({ file: "a.wav", until: "time" }, "seconds", "время без секунд");
    await bad({ file: "a.wav", until: "endEvent" }, "endEvents", "событие без событий");
  }, { needs: ["kind:spk", "createRule"], layer: "profile:vms.talk/1", since: "1.3" });

  // Пункт DX2 (профиль vms.talk/1 1.4): таймер или событие, ещё после события
  test("Конец звука (профиль vms.talk/1 1.4): timeOrEvent — нужны seconds и endEvents; afterSec после события", async () => {
    const env = await makeEnv();
    const spk = (await env.list("/units?kind=spk"))[0];
    const play = (await env.ok("GET", "/kinds/spk")).actions.find((a) => a.id === "play");
    if (!play || !play.params.properties.until.enum.includes("timeOrEvent")) return "система не объявила timeOrEvent у звука";
    const send = (params) => env.call("POST", "/rules", blank({ steps: [act("play", dev(spk.uid), Object.assign({ file: "a.wav" }, params))] }));
    const endEvents = [{ event: "motion", deviceId: camA.id }];
    assert.status(await send({ until: "timeOrEvent", seconds: 30, endEvents }), 201, null, "время или событие");
    assert.status(await send({ until: "endEvent", endEvents, afterSec: 10 }), 201, null, "ещё 10 секунд после события");
    for (const [params, field] of [[{ until: "timeOrEvent", endEvents }, "seconds"], [{ until: "timeOrEvent", seconds: 30 }, "endEvents"], [{ until: "endEvent", endEvents, afterSec: -1 }, "afterSec"]]) {
      const res = await send(params);
      assert.status(res, 422, "RULE_INVALID", field);
      assert.eq([issue(res), res.body.params.issue.params.field], ["action.field", field], field);
    }
  }, { needs: ["kind:spk", "kind:camera", "createRule"], layer: "profile:vms.talk/1", since: "1.4" });

  // Пункт F283 (профиль vms.talk/1 1.5): звук с микрофона на динамик
  test("Звук с микрофона (профиль vms.talk/1 1.5): play с source mic — нужны micId и конец звука; until stop; без source — как раньше, file обязателен", async () => {
    const env = await makeEnv();
    const spk = (await env.list("/units?kind=spk"))[0], mic = (await env.list("/units?kind=mic"))[0];
    const play = (await env.ok("GET", "/kinds/spk")).actions.find((a) => a.id === "play");
    assert.eq(play.params.properties.micId["x-ref"].kinds, ["mic"], "micId ссылается на микрофон");
    const send = (params) => env.call("POST", "/rules", blank({ steps: [act("play", dev(spk.uid), params)] }));
    const made = await send({ source: "mic", micId: mic.uid, until: "time", seconds: 60 });
    assert.status(made, 201, null, "микрофон на минуту");
    assert.eq([made.body.steps[0].params.source, made.body.steps[0].params.micId], ["mic", mic.uid], "источник и микрофон сохранены");
    assert.status(await send({ source: "mic", micId: mic.uid, until: "stop" }), 201, null, "микрофон до команды stop");
    assert.status(await send({ source: "mic", micId: mic.uid, until: "endEvent", endEvents: [{ event: "motion", deviceId: camA.id }] }), 201, null, "микрофон до события");
    assert.status(await send({ file: "a.wav" }), 201, null, "файл без source — как раньше");
    assert.status(await send({ source: "file", file: "a.wav", until: "stop" }), 201, null, "файл до команды stop");
    for (const [params, field] of [[{}, "file"], [{ source: "file" }, "file"], [{ source: "mic", until: "stop" }, "micId"], [{ source: "mic", micId: mic.uid }, "until"], [{ source: "mic", micId: mic.uid, until: "file" }, "until"]]) {
      const res = await send(params), what = JSON.stringify(params);
      assert.status(res, 422, "RULE_INVALID", what);
      assert.eq([issue(res), res.body.params.issue.params.field], ["action.field", field], what);
    }
  }, { needs: ["kind:spk", "kind:mic", "kind:camera", "createRule", "action:spk/play/source=mic", "action:spk/play/until=stop"], layer: "profile:vms.talk/1", since: "1.5" });

  // Пункт F276 (профиль vms.camera/1 1.21): удержание управления у обхода
  test("Обход поворотной камеры (профиль vms.camera/1 1.21): holdSec у ptz.tour — 0…86400; без него и без обхода — как раньше", async () => {
    const env = await makeEnv();
    const send = (params) => env.call("POST", "/rules", blank({ steps: [act("ptz.tour", dev(camA.id), params)] }));
    const made = await send({ command: "start", tour: "t1", holdSec: 30 });
    assert.status(made, 201, null, "обход с удержанием");
    assert.eq(made.body.steps[0].params.holdSec, 30, "holdSec сохранён");
    assert.status(await send({ command: "start", tour: "t1", holdSec: 0 }), 201, null, "0 — не удерживать");
    assert.status(await send({ command: "start", tour: "t1" }), 201, null, "без holdSec — как раньше");
    assert.status(await send({ command: "stop" }), 201, null, "остановить обход, который идёт");
    for (const holdSec of [-1, 86401]) {
      const res = await send({ command: "start", tour: "t1", holdSec });
      assert.status(res, 422, "RULE_INVALID", `holdSec ${holdSec}`);
      assert.eq([issue(res), res.body.params.issue.params.field], ["action.field", "holdSec"], `holdSec ${holdSec}`);
    }
  }, { needs: ["kind:camera", "createRule", "action:camera/ptz.tour/holdSec"], layer: "profile:vms.camera/1", since: "1.21" });

  // Пункты F280, D15: поля каталога у действий клиента
  test("Программа и карта на рабочем месте оператора: client.program — args и executeOnInitiator; client.view — mapId ссылается на карту; без новых полей — как раньше", async () => {
    const env = await makeEnv();
    const r = await env.ok("GET", "/reference"), role = FX.access.roles[0];
    const fields = (action) => (r.ruleActions.find((x) => x.source === "client" && x.action === action) || {}).fields || [];
    const post = (step) => env.call("POST", "/rules", blank({ steps: [Object.assign({ source: "client", roleId: role.id }, step)] }));
    const hasArgs = fields("program").some((f) => f.id === "args"), mapId = fields("view").find((f) => f.id === "mapId");
    // Каталог действий у каждой системы свой; встроенный сервер объявляет всё, иначе тест прошёл бы и без новых полей
    if (env.builtin) assert.eq([hasArgs, !!(mapId && mapId.schema["x-ref"])], [true, true], "набор объявляет параметры запуска и карту");
    if (hasArgs) {
      assert.status(await post({ action: "program", path: "C:\\Tools\\report.exe" }), 201, null, "путь и роль — как раньше");
      const full = await post({ action: "program", path: "C:\\Tools\\report.exe", args: "--today", executeOnInitiator: true });
      assert.status(full, 201, null, "с параметрами запуска, только у инициатора");
      assert.eq([full.body.steps[0].args, full.body.steps[0].executeOnInitiator], ["--today", true], "поля сохранены");
      assert.ok(fields("program").filter((f) => ["args", "executeOnInitiator"].includes(f.id)).every((f) => f.optional), "новые поля необязательны");
    }
    if (mapId && mapId.schema && mapId.schema["x-ref"]) {
      assert.eq(mapId.schema["x-ref"].kinds, ["monitor.map"], "карту выбирают из карт домена");
      const map = (await env.list("/units?kind=monitor.map"))[0];
      if (map) assert.eq((await post({ action: "view", view: "map", mapId: map.uid })).body.steps[0].mapId, map.uid, "карта сохранена");
    }
    assert.status(await post({ action: "view", view: "map" }), 201, null, "карта не выбрана — как раньше");
  }, { needs: ["createRule", "getReference", "ruleAction:client.program", "ruleAction:client.view"] });

  // Пункты D14, D15, D17: действия клиента и письма
  test("Действия клиента и письма (0.45.0): client.sound.stop, client.voice.stop, client.view — новые значения и поля карты, ntf.email — оповещатель, агент экспорта, вложение, «всё в одном письме»", async () => {
    const env = await makeEnv();
    const r = await env.ok("GET", "/reference");
    const has = (a) => r.ruleActions.some((x) => x.source === a[0] && x.action === a[1]);
    if (!has(["client", "sound.stop"])) return "система не объявила client.sound.stop";
    const role = FX.access.roles[0];
    if (!has(["client", "view"]) || !has(["ntf", "email"])) return "система не исполняет действия клиента и письмо";
    const view = r.ruleActions.find((x) => x.source === "client" && x.action === "view").fields.find((f) => f.id === "view").schema.enum;
    ["stopSlideshow", "search", "select", "map", "slideshow"].forEach((v) => assert.ok(view.includes(v), `view: ${v}`));
    const made = async (step, msg) => {
      const res = await env.call("POST", "/rules", blank({ steps: [step] }));
      assert.status(res, 201, null, msg);
      return res.body;
    };
    await made({ source: "client", action: "sound.stop", roleId: role.id }, "остановить звук на клиенте");
    await made({ source: "client", action: "voice.stop", roleId: role.id }, "остановить голосовое оповещение");
    await made({ source: "client", action: "view", view: "stopSlideshow", roleId: role.id }, "остановить слайд-шоу");
    await made({ source: "client", action: "view", view: "search", roleId: role.id }, "результаты поиска");
    const map = await made({ source: "client", action: "view", view: "map", roleId: role.id, mapId: role.id, monitorNo: 2, lat: 51.89722, lon: -8.47, zoom: 12 }, "карта с монитором и координатами");
    assert.eq([map.steps[0].monitorNo, map.steps[0].lat, map.steps[0].zoom], [2, 51.89722, 12], "поля карты сохранены");
    assert.status(await env.call("POST", "/rules", blank({ steps: [{ source: "client", action: "view", view: "map", roleId: role.id, lat: 100 }] })), 422, "VALIDATION_FAILED", "широта вне −90…90");
    const mail = { source: "ntf", action: "email", to: "a@b.c", subject: "Тревога: {камера}", attach: "video" };
    await made(mail, "письмо без новых полей — как раньше");
    const email = (await env.list("/units?kind=email"))[0], agent = (await env.list("/units?kind=export"))[0];
    if (email) {
      const full = await made(Object.assign({}, mail, { notifier: email.uid, exportAgent: agent ? agent.uid : undefined, attachCameraId: camA.id, attachArchive: "Основной", videoSec: 30, videoOffsetSec: 10, oneLetter: true }), "письмо: оповещатель, агент, камера и архив вложения, длина и сдвиг, всё в одном письме");
      assert.eq([full.steps[0].notifier, full.steps[0].videoSec, full.steps[0].oneLetter], [email.uid, 30, true], "поля письма сохранены");
      const other = await env.call("POST", "/rules", blank({ steps: [Object.assign({}, mail, { notifier: camA.id })] }));
      assert.status(other, 422, "RULE_INVALID", "оповещатель — не объект вида email");
      assert.eq(issue(other), "action.noNotifier", "причина");
    }
    assert.status(await env.call("POST", "/rules", blank({ steps: [Object.assign({}, mail, { videoSec: 0 })] })), 422, "VALIDATION_FAILED", "длина видео меньше секунды");
  }, { needs: ["createRule", "getReference", "kind:camera"] });

  // Пункты DX1, D13, D17, F283: SMS, вложение у push, динамик у голоса, переменные только для экспорта
  test("Сообщения (0.110.0): ntf.sms — номер, текст, оповещатель вида sms; у ntf.push — поля вложения письма; у client.voice — speakerId; templateVars[].actions — только подсказка", async () => {
    const env = await makeEnv();
    const r = await env.ok("GET", "/reference");
    const ids = (source, action) => ((r.ruleActions.find((x) => x.source === source && x.action === action) || {}).fields || []).map((f) => f.id);
    const post = (step) => env.call("POST", "/rules", blank({ steps: [step] }));
    if (ids("ntf", "sms").length) {
      const sms = { source: "ntf", action: "sms", to: "+70000000000", text: "{камера}: {время}" };
      const via = (await env.list("/units?kind=sms"))[0], mail = (await env.list("/units?kind=email"))[0];
      if (via) {
        assert.status(await post(sms), 201, null, "без оповещателя — первый объект вида sms");
        const own = await post(Object.assign({}, sms, { notifier: via.uid }));
        assert.status(own, 201, null, "SMS через названный оповещатель");
        assert.eq([own.body.steps[0].to, own.body.steps[0].notifier], [sms.to, via.uid], "поля сохранены");
        if (mail) assert.eq(issue(await post(Object.assign({}, sms, { notifier: mail.uid }))), "action.noNotifier", "оповещатель другого вида");
        assert.eq(issue(await post(Object.assign({}, sms, { to: "" }))), "action.field", "нет номера");
        assert.eq(issue(await post(Object.assign({}, sms, { text: "{нетТакой}" }))), "action.unknownVar", "незнакомая переменная");
      }
    }
    const role = FX.access.roles[0];
    if (ids("ntf", "push").includes("exportAgent")) {
      const push = { source: "ntf", action: "push", to: "admin", subject: "Тревога", attach: "video" };
      assert.status(await post(push), 201, null, "push без новых полей — как раньше");
      const full = await post(Object.assign({}, push, { attachCameraId: camA.id, videoSec: 20, videoOffsetSec: 5, oneLetter: true }));
      assert.status(full, 201, null, "push с полями вложения");
      assert.eq([full.body.steps[0].videoSec, full.body.steps[0].oneLetter], [20, true], "поля push сохранены");
      assert.status(await post(Object.assign({}, push, { videoSec: 0 })), 422, "VALIDATION_FAILED", "длина видео меньше секунды");
    }
    if (ids("client", "voice").includes("speakerId")) {
      const speaker = (await env.list("/units?kind=spk"))[0];
      assert.status(await post({ source: "client", action: "voice", roleId: role.id }), 201, null, "голос без динамика — как раньше");
      if (speaker) assert.eq((await post({ source: "client", action: "voice", roleId: role.id, speakerId: speaker.uid })).body.steps[0].speakerId, speaker.uid, "динамик сохранён");
    }
    // Подсказка, а не запрет: {startTime} в письме сервер принимает, как раньше
    const start = (r.templateVars || []).find((v) => v.name === "startTime");
    if (start && start.actions) {
      assert.eq(start.actions, ["export"], "команды переменной");
      if (ids("ntf", "email").length) assert.status(await post({ source: "ntf", action: "email", to: "a@b.c", subject: "Тревога", body: "{startTime}" }), 201, null, "переменная экспорта в другом тексте");
    }
  }, { needs: ["createRule", "getReference", "kind:camera"] });

  /* ----- Действие «Запись в журнал» (с 0.101.0) ----- */

  const JW = ["createRule", "listJournal", "kind:camera", "ruleAction:journal.write"];
  const note = (text, over) => Object.assign({ source: "journal", action: "write", text }, over || {});
  const onMotion = (over) => blank(Object.assign({ start: "event", runMode: "always", ratePerMinute: 60, triggers: [{ source: "unit", kinds: ["camera"], event: "motion", target: dev(cam.id), match: {} }] }, over));
  const motion = (env) => env.call("POST", "/test/events", { type: "unit.event", deviceId: cam.id, eventId: "motion", match: {} });
  // Записи, которые сделало правило
  const notes = async (env, id) => (await env.list("/journal?limit=1000&kind=rule.journal")).filter((e) => e.fields.ruleId === id);
  const firesOf = async (env, id) => (await env.list(`/rules/${id}/fires`)).length;

  test("Запись в журнал (0.101.0): событие — запись с подставленным текстом, важностью, правилом, запуском и объектом события; в потоке — journal.event; умолчание level — info", async () => {
    const env = await makeEnv();
    const r = await env.ok("POST", "/rules", onMotion({ name: "Пишет в журнал", steps: [note("Движение: {камера}, правило {правило}", { level: "alarm" }), note("Без важности")] }));
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "journal.event" && m.payload.kind === "rule.journal" && seen.push(m), [cam.id]);
    await ApiTest.settle();
    assert.status(await motion(env), 200);
    await ApiTest.settle();
    stop();
    const got = (await notes(env, r.id)).sort((a, b) => a.fields.step.localeCompare(b.fields.step));
    const [f] = await env.list(`/rules/${r.id}/fires`);
    const name = (await env.ok("GET", `/units/${cam.id}`)).name;
    assert.eq(got.map((e) => [e.text, e.level, e.category, e.deviceId, e.cameraId, e.actor, e.fields.fireId, e.fields.step]), [
      [`Движение: ${name}, правило Пишет в журнал`, "alarm", "alarm", cam.id, cam.id, "система", f.id, "0"],
      ["Без важности", "info", "info", cam.id, cam.id, "система", f.id, "1"]], "записи");
    assert.eq(f.steps.map((x) => x.state), ["ok", "ok"], "шаги выполнены");
    assert.eq(seen.map((m) => m.payload.id).sort(), got.map((e) => e.id).sort(), "обе записи — в потоке");
    assert.ok((await env.list("/journal/kinds")).some((k) => k.id === "rule.journal"), "вид записи — в каталоге");
  }, { needs: [...JW, "testEvent", "listRuleFires", "ruleEvent:camera.motion"] });

  test("Запись в журнал (0.101.0): правила она не запускает — один запуск и одна запись на событие, и после хода часов", async () => {
    const env = await makeEnv();
    const a = await env.ok("POST", "/rules", onMotion({ name: "Первое", steps: [note("Раз")] }));
    const b = await env.ok("POST", "/rules", onMotion({ name: "Второе", triggers: [{ source: "unit", event: "motion", target: area("domain", cam.domainId), match: {} }], steps: [note("Два", { level: "alarm" })] }));
    assert.status(await motion(env), 200);
    await env.ok("POST", "/test/clock", { advanceSec: 120 });
    for (const r of [a, b]) assert.eq([await firesOf(env, r.id), (await notes(env, r.id)).length], [1, 1], r.name);
  }, { needs: [...JW, "testEvent", "clock", "listRuleFires", "ruleEvent:camera.motion"] });

  test("Запись в журнал (0.101.0): «Только журнал» и пробный запуск записи не делают — шаг would", async () => {
    const env = await makeEnv();
    const r = await env.ok("POST", "/rules", onMotion({ logOnly: true, steps: [note("Не писать")] }));
    assert.status(await motion(env), 200);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq(f.steps.map((x) => x.state), ["would"], "«Только журнал»");
    const t = await env.ok("POST", "/rules/test", { ruleId: null, rule: onMotion({ steps: [note("Не писать")] }), events: [{ source: "unit", event: "motion", match: {}, deviceId: cam.id }], at: null, branches: {}, log: false });
    assert.eq(t.steps.map((x) => x.state), ["would"], "пробный запуск");
    assert.eq((await env.list("/journal?limit=1000&kind=rule.journal")).length, 0, "записей нет");
  }, { needs: [...JW, "testEvent", "testRule", "listRuleFires", "ruleEvent:camera.motion"] });

  test("Запись в журнал (0.101.0): повтор невыполненного шага не удваивает запись, которая удалась", async () => {
    const env = await makeEnv();
    const other = FX.devices.find((d) => d.type === "camera" && d.online && d.enabled && !d.parentId && d.id !== cam.id);
    if (!other) ApiTest.skip("в наборе нет второй камеры на связи");
    const r = await env.ok("POST", "/rules", onMotion({ steps: [note("Один раз"), at_(step, dev(other.id))] }));
    const link = async (online) => assert.status(await env.call("POST", "/test/events", { type: "device.signal", deviceId: other.id, online }), 200);
    await link(false);
    assert.status(await motion(env), 200);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq(f.steps.map((x) => x.state), ["ok", "fail"], "запись удалась, камера без связи");
    await link(true);
    const again = await env.call("POST", `/rules/${r.id}/fires/${f.id}/retry`, { idempotencyKey: ApiTest.key() });
    assert.status(again, 201);
    assert.eq(again.body.steps.map((x) => [x.action.action, x.state]), [["record", "ok"]], "повторён только отказавший шаг");
    assert.eq((await notes(env, r.id)).length, 1, "запись одна");
  }, { needs: [...JW, "testEvent", "listRuleFires", "retryRuleFire", "ruleEvent:camera.motion"] });

  test("Запись в журнал (0.101.0): вопрос после записи — ответ её не повторяет, запись из ветки появляется; автор — кто запустил вручную", async () => {
    const env = await envWith({ steps: [note("До вопроса"), ask({ yes: [note("После ответа")], no: [] })] });
    const texts = async () => (await notes(env, base.id)).map((e) => e.text).sort();
    await run(env);
    assert.eq(await texts(), ["До вопроса"], "запуск ждёт ответа");
    const [p] = await env.list("/rule-prompts");
    assert.status(await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 202);
    assert.eq(await texts(), ["До вопроса", "После ответа"], "по одной записи");
    assert.eq((await notes(env, base.id)).map((e) => [e.actor, "deviceId" in e]), [[guard.login, false], [guard.login, false]], "автор — человек, объекта события нет");
  }, { needs: [...JW, ...PROMPTS] });

  test("Запись в журнал (0.101.0): пустой текст, незнакомая подстановка, важность не из каталога, лишнее поле — 422; система без journal.write — NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    const bad = async (s, code, why, name) => {
      const res = await env.call("POST", "/rules", blank({ steps: [s] }));
      assert.status(res, 422, code, name);
      assert.eq(issue(res), why, name);
    };
    await bad(note(" "), "RULE_INVALID", "action.field", "пустой текст");
    await bad(note("{нетТакой}"), "RULE_INVALID", "action.unknownVar", "незнакомая подстановка");
    await bad(note("Текст", { level: "audit" }), "NOT_SUPPORTED", "action.fieldNotDeclared", "аудит — только действия людей");
    await bad(note("Текст", { roleId: guardRole }), "NOT_SUPPORTED", "action.fieldNotDeclared", "лишнее поле");
    const old = await makeEnv({ fixturePatch: noAction("write") });
    const res = await old.call("POST", "/rules", blank({ steps: [note("Текст")] }));
    assert.status(res, 422, "NOT_SUPPORTED", "действия нет в каталоге");
    assert.eq(issue(res), "action.notDeclared", "причина");
  }, { needs: JW });

  test("Запись в журнал (0.101.0): вложенное правило за время вопроса изменили или его проверка судится иначе — второй записи нет, трасса прежняя", async () => {
    for (const how of ["проверка", "правка"]) {
      const env = await makeEnv();
      const inner = await env.ok("POST", "/rules", blank({ name: "Вложенное", steps: how === "правка" ? [note("Однажды")] : [check("online", dev(cam.id), [note("Однажды")], [note("Нет связи")])] }));
      const me = roleOf((x) => x.global.unr).id;
      const outer = await env.ok("POST", "/rules", blank({ name: "Внешнее", steps: [{ source: "rule", action: "runrule", ruleId: inner.id }, ask({ roleId: me, yes: [note("Ответ")], no: [] })] }));
      const f = await run(env, outer.id);
      const chained = (x) => x.steps.slice(0, x.steps.findIndex((y) => y.label && y.label.code === "ctl.ask"));
      assert.eq([f.result, (await notes(env, inner.id)).map((e) => e.text)], ["waiting", ["Однажды"]], `${how}: до ответа`);
      if (how === "правка") assert.status(await env.call("PUT", `/rules/${inner.id}`, Object.assign(body(inner), { steps: [{ control: "wait", sec: 1 }, note("Однажды")] }), { "If-Match": `"${inner.version}"` }), 200);
      else assert.status(await env.call("POST", "/test/events", { type: "device.signal", deviceId: cam.id, online: false }), 200);
      const p = (await env.list("/rule-prompts")).find((x) => x.fireId === f.id);
      assert.status(await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 202);
      const [e, ...more] = await notes(env, inner.id), after = (await env.list(`/rules/${outer.id}/fires`))[0];
      assert.eq([more.length, e.text, e.fields.fireId], [0, "Однажды", f.id], `${how}: запись одна; fireId — запуск внешнего правила`);
      assert.eq(chained(after), chained(f), `${how}: строки вложенного правила те же`);
      assert.eq((await notes(env, outer.id)).map((x) => x.text), ["Ответ"], `${how}: запуск пошёл дальше`);
    }
  }, { needs: [...JW, "putRule", "testEvent", "listRuleFires", "ruleCheck:online", ...PROMPTS] });

  test("Запись в журнал (0.101.0): запущенное правило стало писать, пока внешнее ждало ответа, — пройденный шаг записи не даёт", async () => {
    const env = await makeEnv();
    const inner = await env.ok("POST", "/rules", blank({ name: "Вложенное", steps: [step] }));
    const me = roleOf((x) => x.global.unr).id;
    const outer = await env.ok("POST", "/rules", blank({ name: "Внешнее", steps: [{ source: "rule", action: "runrule", ruleId: inner.id }, ask({ roleId: me, yes: [], no: [] })] }));
    const f = await run(env, outer.id);
    await env.ok("PUT", `/rules/${inner.id}`, Object.assign(body(inner), { steps: [note("Поздно")] }), { "If-Match": `"${inner.version}"` });
    const p = (await env.list("/rule-prompts")).find((x) => x.fireId === f.id);
    assert.status(await env.call("POST", `/rule-prompts/${p.id}/answer`, { answer: "yes" }), 202);
    assert.eq((await notes(env, inner.id)).length, 0, "записей нет");
  }, { needs: [...JW, "putRule", ...PROMPTS] });

  test("Запись в журнал (0.101.0): вид rule.journal в каталоге видов — только у системы с действием journal.write", async () => {
    const has = async (env) => (await env.list("/journal/kinds")).some((k) => k.id === "rule.journal");
    assert.eq([await has(await makeEnv()), await has(await makeEnv({ fixturePatch: noAction("write") }))], [true, false], "с действием и без него");
  }, { needs: JW });

  /* ----- Объект по ссылке объекта из события: RuleTarget.eventRef (с 0.101.0) ----- */

  const REF = ["createRule", "patchUnit", "testEvent", "listRuleFires", "kind:camera", "kind:acfa_lock", "ruleEvent:acfa_lock.unit", "ruleAction:camera.record"];
  const fromEvent = (eventRef) => Object.assign({ include: [], exclude: [], gone: [], fromEvent: true }, eventRef ? { eventRef } : {});
  const declared = () => { if (!((ref.ruleTargets || {}).eventRefs || []).includes("cameras")) ApiTest.skip("система не объявила eventRefs: cameras"); };
  // Замок с двумя камерами его домена: первая — основная
  const lockWith = async (env, n) => {
    const lock = (await env.pages("/units?kind=acfa_lock&limit=1000"))[0];
    const cams2 = (await env.pages("/units?kind=camera&limit=1000")).filter((c) => c.domainId === lock.domainId && !c.parentId && c.properties.enabled && (c.status || {}).link === "online").slice(0, 2);
    const u = await env.ok("PATCH", `/units/${lock.uid}`, { properties: { cameras: cams2.slice(0, n).map((c) => c.uid) } }, { "If-Match": `"${lock.version}"` });
    return { lock: u, cams2 };
  };
  const onLock = (lock, over) => blank(Object.assign({ start: "event", runMode: "always", ratePerMinute: 60, triggers: [{ source: "unit", event: "unit", target: dev(lock.uid), match: {} }] }, over));
  const lockEv = async (env, lock) => assert.status(await env.call("POST", "/test/events", { type: "unit.event", deviceId: lock.uid, eventId: "unit", match: { word: "forced" } }), 200);
  const recOn = (target) => at_(step, target);

  test("Цель eventRef (0.101.0): команда камеры по событию замка идёт на первую камеру его cameras; камер нет — шаг fail target.noEventRef", async () => {
    declared();
    const env = await makeEnv();
    const { lock, cams2 } = await lockWith(env, 2);
    const r = await env.ok("POST", "/rules", onLock(lock, { steps: [recOn(fromEvent("cameras"))] }));
    assert.eq(r.steps[0].target, fromEvent("cameras"), "поле сохранено");
    await lockEv(env, lock);
    let [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq([f.result, f.steps.map((x) => [x.deviceId, x.state])], ["ok", [[cams2[0].uid, "ok"]]], "только основная камера");
    const bare = await env.ok("PATCH", `/units/${lock.uid}`, { properties: { cameras: [] } }, { "If-Match": `"${lock.version}"` });
    const r2 = await env.ok("POST", "/rules", onLock(bare, { steps: [recOn(fromEvent("cameras"))] }));
    await lockEv(env, bare);
    [f] = await env.list(`/rules/${r2.id}/fires`);
    assert.eq([f.result, f.steps.map((x) => [x.deviceId, x.state, x.reason])], ["fail", [[null, "fail", { code: "target.noEventRef", params: { eventRef: "cameras", deviceId: lock.uid } }]]], "своя причина");
  }, { needs: REF });

  test("Цель eventRef (0.101.0): шаг check проверяет камеру замка; камер нет — ветка «нет»", async () => {
    declared();
    const env = await makeEnv();
    const { lock, cams2 } = await lockWith(env, 1);
    const r = await env.ok("POST", "/rules", onLock(lock, { steps: [check("online", fromEvent("cameras"), [recB()], [])] }));
    await lockEv(env, lock);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq([f.steps[0].note.code, f.steps[0].deviceId], ["check.yes", cams2[0].uid], "камера замка на связи");
    const bare = await env.ok("PATCH", `/units/${lock.uid}`, { properties: { cameras: [] } }, { "If-Match": `"${lock.version}"` });
    const t = await env.ok("POST", "/rules/test", { ruleId: null, rule: body(r), events: [{ source: "unit", event: "unit", match: {}, deviceId: bare.uid }], at: null, branches: {}, log: false });
    assert.eq(t.steps[0].note.code, "check.none", "проверять нечего");
  }, { needs: [...REF, "testRule", "ruleCheck:online"] });

  test("Цель eventRef (0.101.0): отказы — без fromEvent, в событии, условии и ожидании, имя вне каталога, событие без такой ссылки; система без eventRefs", async () => {
    declared();
    const env = await makeEnv();
    const { lock } = await lockWith(env, 1);
    const good = fromEvent("cameras"), loose = Object.assign(dev(cam.id), { eventRef: "cameras" });
    const place = async (over, field, reason) => {
      for (const enabled of [true, false]) {
        const res = await env.call("POST", "/rules", onLock(lock, Object.assign({ enabled }, over)));
        assert.status(res, 422, "VALIDATION_FAILED", `${field}, enabled: ${enabled}`);
        assert.eq([res.body.field, res.body.params.reason], [field, reason], `${field}, enabled: ${enabled}`);
      }
    };
    await place({ steps: [step, recOn(loose)] }, "steps/1/target/eventRef", "fromEvent");
    await place({ steps: [check("online", good, [recOn(loose)], [])] }, "steps/0/yes/0/target/eventRef", "fromEvent");
    await place({ triggers: [{ source: "unit", event: "unit", target: Object.assign(dev(lock.uid), { eventRef: "cameras" }), match: {} }] }, "triggers/0/target/eventRef", "place");
    await place({ conditions: [{ kind: "online", target: good }] }, "conditions/0/target/eventRef", "place");
    await place({ steps: [{ control: "waitEvent", sec: 5, event: { source: "unit", event: "motion", target: good, match: {} }, yes: [], no: [] }] }, "steps/0/event/target/eventRef", "place");
    const draft = await env.call("POST", "/rules/test", { ruleId: null, rule: onLock(lock, { steps: [recOn(loose)] }), events: [], at: null, branches: {}, log: false });
    assert.status(draft, 422, "VALIDATION_FAILED", "пробный запуск");
    const refused = async (e, rule, code, want, name) => {
      const res = await e.call("POST", "/rules", rule);
      assert.status(res, 422, code, name);
      assert.eq(res.body.params.issue, want, name);
    };
    const unknown = onLock(lock, { steps: [recOn(fromEvent("neighbours"))] });
    await refused(env, unknown, "NOT_SUPPORTED", { code: "target.notDeclared", params: { eventRef: "neighbours" } }, "имя вне каталога");
    assert.status(await env.call("POST", "/rules", Object.assign({}, unknown, { enabled: false })), 201, null, "выключенное хранится, как прочее вне каталога");
    // У события камеры ссылки cameras нет; у замка есть, но ведёт на камеру, а команда unit — у единиц СКУД
    await refused(env, onMotion({ steps: [recOn(good)] }), "RULE_INVALID", { code: "action.noEventRef", params: { action: "record", eventRef: "cameras" } }, "у вида события нет ссылки");
    await refused(env, onMotion({ steps: [step, check("online", good)] }), "RULE_INVALID", { code: "control.noEventRef", params: { control: "check", eventRef: "cameras" } }, "то же у шага check");
    await refused(env, onLock(lock, { steps: [act("unit", good, { operation: "open" })] }), "RULE_INVALID", { code: "action.noEventRef", params: { action: "unit", eventRef: "cameras" } }, "ссылка ведёт не на тот вид");
    const old = await makeEnv({ fixturePatch: { reference: { ruleTargets: { eventRefs: [] } } } });
    await refused(old, onLock(lock, { steps: [recOn(good)] }), "NOT_SUPPORTED", { code: "target.notDeclared", params: { eventRef: "cameras" } }, "система не объявила eventRefs");
  }, { needs: [...REF, "testRule", "ruleCheck:online", "ruleEvent:camera.motion"] });

  test("Цель «объект из события» без eventRef — как до 0.101.0: событие замка и команда камеры — без устройства, поля eventRef в ответе нет", async () => {
    const env = await makeEnv();
    const { lock } = await lockWith(env, 1);
    const alone = await env.call("POST", "/rules", onLock(lock, { steps: [recOn(fromEvent())] }));
    assert.status(alone, 422, "RULE_INVALID", "среди событий нет события камеры");
    assert.eq(alone.body.params.issue, { code: "action.noEventDevice", params: { action: "record" } }, "прежняя причина");
    const both = onLock(lock, { steps: [recOn(fromEvent())], whenLogic: "any" });
    both.triggers.push({ source: "unit", kinds: ["camera"], event: "motion", target: dev(cam.id), match: {} });
    const r = await env.ok("POST", "/rules", both);
    assert.eq(r.steps[0].target, fromEvent(), "цель — без новых полей");
    await lockEv(env, lock);
    let fires = await env.list(`/rules/${r.id}/fires`);
    assert.eq(fires[0].steps.map((x) => [x.deviceId, x.state, x.reason]), [[null, "fail", { code: "target.noEventDevice", params: {} }]], "событие замка");
    assert.status(await motion(env), 200);
    fires = await env.list(`/rules/${r.id}/fires`);
    assert.ok(fires.length === 2 && fires.some((f) => f.steps.some((x) => x.deviceId === cam.id && x.state === "ok")), "событие камеры — сама камера");
  }, { needs: [...REF, "ruleFeature:whenAny", "ruleEvent:camera.motion"] });

  test("Цель eventRef (0.101.0): право автора судится на камере замка, как у прямой цели, — и когда цель события — система СКУД или область; роль запуска — на найденной камере", async () => {
    declared();
    // Роль: события СКУД — можно, камеры — нельзя
    const roles = runnable(FX.access.roles).map((r) => (r.id === guardRole ? Object.assign({}, r, { kindAccess: Object.assign({}, r.kindAccess, { acfa: "MANAGE", cam: "FORBID" }), folderAccess: {}, objectAccess: {} }) : r));
    const env = await makeEnv({ fixturePatch: { access: { roles } } });
    const { lock, cams2 } = await lockWith(env, 1);
    const steps = [recOn(fromEvent("cameras"))];
    const r = await env.ok("POST", "/rules", onLock(lock, { runAsRoleId: guardRole, steps }));
    await lockEv(env, lock);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq(f.steps.map((x) => [x.deviceId, x.state, x.reason]), [[cams2[0].uid, "fail", { code: "role.denied", params: { roleId: guardRole, deviceId: cams2[0].uid } }]], "у роли запуска нет права на камеру");
    const setCams = async (cameras) => { const u = await env.ok("GET", `/units/${lock.uid}`); await env.ok("PATCH", `/units/${lock.uid}`, { properties: { cameras } }, { "If-Match": `"${u.version}"` }); };
    await setCams([]);
    await lockEv(env, lock);
    const lost = (await env.list(`/rules/${r.id}/fires`)).find((x) => x.steps[0].reason.code === "target.noEventRef");
    await setCams([cams2[0].uid]);
    const again = await env.ok("POST", `/rules/${r.id}/fires/${lost.id}/retry`, { idempotencyKey: ApiTest.key() });
    assert.eq(again.steps.map((x) => [x.deviceId, x.state, x.reason.code]), [[cams2[0].uid, "fail", "role.denied"]], "повтор нашёл камеру, право роли судится и там");
    await env.ok("POST", "/test/act-as", { login: guard.login });
    const refused = async (rule, target, name) => {
      const res = await env.call("POST", "/rules", rule);
      assert.status(res, 403, "PERMISSION_DENIED", name);
      assert.eq(res.body.params.target, target, name);
    };
    const camera = { uid: cams2[0].uid }, on = (target) => [{ source: "unit", kinds: ["acfa_lock"], event: "unit", target, match: {} }];
    await refused(onLock(lock, { steps: [recOn(dev(camera.uid))] }), camera, "прямая цель");
    await refused(onLock(lock, { steps }), camera, "цель eventRef");
    await refused(onLock(lock, { enabled: false, steps: [check("online", dev(lock.uid), steps, [])] }), camera, "в ветке и у выключенного правила");
    let root = await env.ok("GET", `/units/${lock.uid}`);
    while (root.parentId) root = await env.ok("GET", `/units/${root.parentId}`);
    const under = await env.call("POST", "/rules", onLock(lock, { triggers: on(dev(root.uid)), steps }));
    assert.status(under, 403, "PERMISSION_DENIED", "событие слышно от замков под системой");
    assert.ok(FX.devices.some((d) => d.type === "camera" && d.id === under.body.params.target.uid), "названа камера одного из них");
    if ((ref.ruleTargets || {}).areaRight) await refused(onLock(lock, { triggers: on(area("domain", lock.domainId)), steps }), { area: "domain", uid: lock.domainId }, "область — правом areaRight");
    // Проверка права не требует ни у прямой цели, ни у ссылки
    for (const t of [dev(camera.uid), fromEvent("cameras")]) assert.status(await env.call("POST", "/rules", onLock(lock, { steps: [check("online", t, [act("unit", dev(lock.uid), { operation: "open" })], [])] })), 201, null, "шаг check");
  }, { needs: [...REF, "retryRuleFire", "ruleField:runAsRoleId", "ruleCheck:online", "ruleAction:acfa_lock.unit"] });

  test("Правило на несколько доменов (0.109.0): правило в состоянии refused из-за rule.crossDomain вручную не запускают — 409 NOT_RUNNABLE", async () => {
    const cams = (d) => FX.devices.filter((x) => x.type === "camera" && x.domainId === d.id);
    const [a, b] = FX.domains.filter((d) => cams(d).length).map((d) => cams(d)[0]);
    if (!b) ApiTest.skip("камер двух доменов нет");
    // Правило из набора: система, где запись на несколько доменов не объявлена (ruleCrossDomainActions без record)
    const rule = Object.assign(JSON.parse(JSON.stringify(FX.rules[0])), { id: "7fff0109-0000-4000-8000-000000000001", name: "Запись в двух доменах", steps: [at_(step, dev(a.id)), at_(step, dev(b.id))] });
    const env = await makeEnv({ fixturePatch: { reference: { ruleCrossDomainActions: ["preset"] }, rules: FX.rules.concat([rule]) } });
    const got = await env.ok("GET", `/rules/${rule.id}`);
    if (!got.status || got.status.state !== "refused") ApiTest.skip("система правило из набора не судит");
    const run = await env.call("POST", `/rules/${rule.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.status(run, 409, "NOT_RUNNABLE", "ручной запуск");
    assert.eq(((run.body.params || {}).reason || {}).code, "rule.crossDomain", "причина — как в Rule.status");
  }, { needs: ["runRule", "kind:camera", "cap:domain:create"] });

  test("Цель eventRef (0.101.0): камера чужого домена у системы с ruleCrossDomainActions не подходит — target.noEventRef; без списка — как прямая цель", async () => {
    declared();
    for (const only of [["email"], null, ["record"]]) {
      const env = await makeEnv(only ? { fixturePatch: { reference: { ruleCrossDomainActions: only } } } : {});
      const ctl = (await env.pages("/units?kind=security_controller%2FCONTROLLER&limit=1000"))[0];
      const far = (await env.pages("/units?kind=camera&limit=1000")).find((c) => c.domainId !== ctl.domainId && !c.parentId && c.properties.enabled && (c.status || {}).link === "online");
      if (!far) ApiTest.skip("в наборе нет камеры другого домена");
      await env.ok("PATCH", `/units/${ctl.uid}`, { properties: { cameras: [far.uid] } }, { "If-Match": `"${ctl.version}"` });
      const rule = (steps) => blank({ start: "event", runMode: "always", triggers: [{ source: "unit", event: "ONLINE", target: dev(ctl.uid), match: {} }], steps });
      const direct = await env.call("POST", "/rules", rule([recOn(dev(far.uid))])), closed = !!only && only[0] === "email";
      assert.eq([direct.status, closed ? issue(direct) : null], closed ? [422, "rule.crossDomain"] : [201, null], `прямая цель: ${only}`);
      const r = await env.ok("POST", "/rules", rule([recOn(fromEvent("cameras"))]));
      assert.status(await env.call("POST", "/test/events", { type: "unit.event", deviceId: ctl.uid, eventId: "ONLINE", match: {} }), 200);
      const [f] = await env.list(`/rules/${r.id}/fires`);
      assert.eq(f.steps.map((x) => [x.deviceId, x.state, x.reason]), closed ? [[null, "fail", { code: "target.noEventRef", params: { eventRef: "cameras", deviceId: ctl.uid } }]] : [[far.uid, "ok", null]], `ссылка: ${only}`);
    }
  }, { needs: ["createRule", "patchUnit", "testEvent", "listRuleFires", "kind:camera", "kind:security_controller/CONTROLLER", "ruleEvent:security_controller/CONTROLLER.ONLINE", "ruleAction:camera.record"] });

  test("Цель eventRef (0.101.0): в отказе — объект события, у вида которого есть ссылка; камера есть не у всех — без отказа; «Повторить» ищет камеру заново", async () => {
    declared();
    const env = await makeEnv();
    const { lock, cams2 } = await lockWith(env, 0);
    const steps = [recOn(fromEvent("cameras"))];
    const ev = (event, id) => ({ source: "unit", event, match: {}, deviceId: id });
    const both = { whenLogic: "all", windowSec: 30, steps };
    const tried = async (triggers, events) => (await env.ok("POST", "/rules/test", { ruleId: null, rule: onLock(lock, Object.assign({ triggers }, both)), events, at: null, branches: {}, log: false })).steps.map((x) => [x.deviceId, x.state, x.reason]);
    const onUnit = (u) => ({ source: "unit", event: "unit", target: dev(u), match: {} });
    const none = { code: "target.noEventRef", params: { eventRef: "cameras", deviceId: lock.uid } };
    assert.eq(await tried([{ source: "unit", kinds: ["camera"], event: "motion", target: dev(cam.id), match: {} }, onUnit(lock.uid)], [ev("motion", cam.id), ev("unit", lock.uid)]), [[null, "fail", none]], "первым пришло событие камеры, назван замок");
    const next = (await env.pages("/units?kind=acfa_lock&limit=1000")).find((u) => u.uid !== lock.uid && u.domainId === lock.domainId);
    if (next) {
      await env.ok("PATCH", `/units/${next.uid}`, { properties: { cameras: [cams2[1].uid] } }, { "If-Match": `"${next.version}"` });
      assert.eq(await tried([onUnit(lock.uid), onUnit(next.uid)], [ev("unit", lock.uid), ev("unit", next.uid)]), [[cams2[1].uid, "would", null]], "замок без камеры шага не даёт");
    }
    const r = await env.ok("POST", "/rules", onLock(lock, { steps }));
    await lockEv(env, lock);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    const retry = async (id) => { const x = await env.ok("POST", `/rules/${r.id}/fires/${id}/retry`, { idempotencyKey: ApiTest.key() }); return { id: x.id, result: x.result, steps: x.steps.map((y) => [y.deviceId, y.state, y.reason]) }; };
    const early = await retry(f.id);
    assert.eq([early.result, early.steps], ["fail", [[null, "fail", none]]], "камеры ещё нет");
    await env.ok("PATCH", `/units/${lock.uid}`, { properties: { cameras: [cams2[0].uid] } }, { "If-Match": `"${lock.version}"` });
    for (const id of [f.id, early.id]) {
      const x = await retry(id);
      assert.eq([x.result, x.steps], ["ok", [[cams2[0].uid, "ok", null]]], id === f.id ? "камеру назначили" : "повтор повтора");
    }
  }, { needs: [...REF, "testRule", "retryRuleFire", "ruleEvent:camera.motion"] });

  test("Запись в журнал (СКУД 1.6): {событие} у события unit — подпись слова из eventNames шаблона, нет подписи — слово, нет слова — код; в вопросе оператору — код, как раньше", async () => {
    const env = await makeEnv();
    const parents = (await env.pages("/units?kind=acfa&limit=1000")).filter((u) => u.properties.unitOptions);
    const lock = (await env.pages("/units?kind=acfa_lock&limit=1000")).find((u) => parents.some((p) => p.uid === u.parentId && p.properties.unitOptions.some((o) => o.model === u.properties.model && o.type === u.kind && o.eventNames)));
    if (!lock) ApiTest.skip("в наборе нет замка с подписями событий");
    const names = parents.find((p) => p.uid === lock.parentId).properties.unitOptions.find((o) => o.model === lock.properties.model && o.type === lock.kind).eventNames, [word] = Object.keys(names);
    const me = roleOf((x) => x.global.unr).id;
    const r = await env.ok("POST", "/rules", onLock(lock, { steps: [note("[{событие}]"), ask({ roleId: me, text: "[{событие}]", yes: [], no: [] })], repeat: "restart" }));
    for (const match of [{ word }, { word: "нетПодписи" }, {}]) assert.status(await env.call("POST", "/test/events", { type: "unit.event", deviceId: lock.uid, eventId: "unit", match }), 200);
    assert.eq((await notes(env, r.id)).map((e) => e.text).sort(), [`[${names[word]}]`, "[нетПодписи]", "[unit]"].sort(), "тексты записей");
    assert.eq((await env.list("/rule-prompts")).filter((p) => p.ruleId === r.id).map((p) => p.text), ["[unit]"], "текст вопроса");
  }, { needs: [...JW, "testEvent", "kind:acfa", "kind:acfa_lock", "ruleEvent:acfa_lock.unit", ...PROMPTS], layer: "profile:vms.acs/1", since: "1.6" });

  ApiTest.loaded("api-automation.js");
})();
