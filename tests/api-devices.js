/* Тесты API: добавление устройств, групповое изменение, удаление, детекторы, поиск в сети.
   Пути ядра: устройство — объект своего вида (camera, det, sensor, acfa_lock…), поток камеры — дочерний объект вида stream;
   создание — POST /units (дочерние — children, папки — folders), правка — PATCH /units/{uid}, удаление — DELETE /units/{uid},
   команды — /units/{uid}/actions/… (probe, output, команды единиц СКУД), живое видео и PTZ — /units/{uid}/live, ptz, presets.
   Поле отказа — JSON Pointer. */
(() => {
  ApiTest.fileLayer("profile:vms.camera/1");
  const { makeEnv, assert, key, FX } = ApiTest;
  // Слой теста по началу имени; остальные тесты файла идут в слое файла
  const test = ApiTest.prefixLayers([
    ["Добавить:", "mechanism"],
    ["Добавить из найденного", "mechanism"],
    ["Удалить камеру: строки незнакомых видов", "mechanism"],
    ["Детектор из карточки камеры", "mechanism"],
    ["Профиль при добавлении", "mechanism"],
    ["Поиск в сети", "profile:vms.discovery/1"],
    ["Схемы видов:", "mechanism"],
    ["Потоки:", "profile:vms.stream/1"],
    ["Разрешение:", "profile:vms.stream/1"],
    ["Адрес RTSP у потока", "profile:vms.stream/1"],
    ["Живое видео", "video"],
    ["Переразместить", "video"],
    ["Пресеты", "video"],
    ["Аренда PTZ", "video"],
    ["Поддетектор", "profile:vms.subdetector/1"],
    ["Удаление детектора удаляет поддетекторы", "profile:vms.subdetector/1"],
    ["План одной операцией", "profile:vms.subdetector/1"],
    ["/tree/children: у трекера", "profile:vms.subdetector/1"],
    ["Правило по subdet.triggered", "profile:vms.subdetector/1"],
    ["Встроенный детектор", "profile:vms.detector/1"],
    ["Несовместимые", "profile:vms.detector/1"],
    ["Зона:", "profile:vms.detector/1"],
    ["Детектор без полей", "profile:vms.detector/1"],
    ["objectSize", "profile:vms.detector/1"],
    ["extraZones", "profile:vms.detector/1"],
    ["direction", "profile:vms.detector/1"],
    ["recordMask", "profile:vms.detector/1"],
    ["analyticsKind", "profile:vms.detector/1"],
    ["Свойства детектора и поддетектора", "profile:vms.detector/1"],
    ["Списки лиц и номеров у детектора", "profile:vms.detector/1"],
    ["Записи списков лиц и номеров", "mechanism"],
    ["Счётчик посетителей", "profile:vms.detector/1"],
    ["Файл нейросети", "profile:vms.detector/1"],
    ["Источник:", "profile:vms.pos/1"],
    ["Источник событий", "profile:vms.pos/1"],
    ["Правило: событие text", "profile:vms.pos/1"],
    ["Единица СКУД", "profile:vms.acs/1"],
    ["Реле: в СКУД", "profile:vms.acs/1"],
    ["Команда единицы", "profile:vms.acs/1"],
    ["Правило: действие unit", "profile:vms.acs/1"],
  ]);
  const d1 = FX.domains[0];
  const folder = FX.folders.find((f) => f.domainId === d1.id && !f.parentId);
  const cam = FX.devices.find((d) => d.type === "camera" && d.name === "Главный вход");
  const v = (rec) => ({ "If-Match": `"${rec.version}"` });
  const U = (uid) => `/units/${uid}`;
  const P = (name) => `/properties/${name}`;
  const create = (env, ...items) => env.ok("POST", "/units", { idempotencyKey: key(), items });
  const made = async (env, item) => {
    const res = await create(env, item);
    assert.eq(res.failed.map((x) => [x.code, x.field]), [], `создан ${item.kind}`);
    return res.done[0].units;
  };
  const failedOf = async (env, item) => (await create(env, item)).failed.map((x) => [x.code, x.field]);
  const newCam = (props, over) => Object.assign({ kind: "camera", name: "Камера — тест", domainId: d1.id,
    properties: Object.assign({ ip: "10.9.9.9", port: 80, vendor: "Hikvision", model: "DS-2CD2143G2", login: "admin", password: "x" }, props) }, over);
  const obs = (u) => (u.status || {}).observed || {};
  const get = (env, uid) => env.ok("GET", U(uid));
  const patch = (env, u, body) => env.call("PATCH", U(u.uid), body, v(u));
  const props = (env, u, properties) => patch(env, u, { properties });
  const field = (res, code, name, msg, status = 422) => { assert.status(res, status, code, msg); assert.eq(res.body.field, name, `${msg}: поле`); };
  const ofKind = async (env, kind, more) => (await env.list(`/units?kind=${kind}`)).find((u) => !more || more(u));
  const inFolder = async (env, folderId) => (await env.pages(`/units?folderId=${folderId}&limit=1000`)).map((u) => u.uid);
  const devCount = async (env, kinds) => (await env.pages(`/units?kind=${kinds}&limit=1000`)).length;
  // Потоки камеры — дочерние объекты вида stream (основной — первый по uid)
  const streamsOf = async (env, uid) => (await env.list(`/units?parentId=${uid}&kind=stream`)).sort((a, b) => (a.uid < b.uid ? -1 : 1));

  test("Добавить: камера с папкой — номер выдал сервер, пароль скрыт, в папке, дочерний детектор создан", async () => {
    const env = await makeEnv();
    const before = await devCount(env, "camera,det");
    const [c, det] = await made(env, newCam({ recordMode: "motion" }, { folders: [folder.id], children: [{ kind: "det", name: "Детектор движения", properties: { builtin: true } }] }));
    const max = Math.max(...FX.devices.filter((d) => ["camera", "ipsrv", "eventsrc", "acfa"].includes(d.type)).map((d) => Number(d.identifier || (/^\d+$/.test(d.short || "") ? d.short : 0)) || 0));
    assert.eq([c.properties.identifier, c.secrets && c.secrets.password, "password" in c.properties, c.properties.login, c.properties.enabled, c.status.link], [String(max + 1), true, false, "admin", true, "online"], "камера: пароль скрыт, логин читается");
    assert.eq([det.kind, det.parentId, det.domainId], ["det", c.uid, d1.id], "детектор под камерой");
    assert.ok((await inFolder(env, folder.id)).includes(c.uid), "в папке");
    assert.eq(await devCount(env, "camera,det"), before + 2, "в списке");
    assert.eq((await streamsOf(env, c.uid)).map((s) => s.properties.streamId), ["main"], "основной поток — дочерний объект stream");
  }, { needs: ["createUnits", "kind:camera", "kind:det"] });

  test("Добавить: частичный успех — занятый номер, родитель другого домена, папка другого домена", async () => {
    const env = await makeEnv();
    // Родитель другого домена и папка другого домена — только если в наборе есть второй домен
    const d2 = FX.domains[1];
    const alien = FX.folders.find((f) => f.domainId !== d1.id);
    const rows = [
      [newCam({}, { name: "ок" }), null],
      [newCam({ identifier: cam.identifier }), ["IDENTIFIER_TAKEN", P("identifier")]],
    ];
    // Домен дочернего — домен родителя: другой в строке — VALIDATION_FAILED /domainId (у старого пути — PARENT_MISMATCH)
    if (d2) rows.push([{ kind: "det", name: "Детектор", domainId: d2.id, parentId: cam.id, properties: {} }, ["VALIDATION_FAILED", "/domainId"]]);
    if (alien) rows.push([newCam({}, { folders: [alien.id] }), ["VALIDATION_FAILED", "/folders/0"]]);
    const res = await create(env, ...rows.map((r) => r[0]));
    assert.eq(res.done.map((x) => x.index), [0], "выполнено");
    assert.eq(res.failed.map((x) => [x.index, x.code, x.field]), rows.map((r, i) => [i].concat(r[1] || [])).slice(1), "отказы");
  }, { needs: ["createUnits", "kind:camera"] });

  test("Добавить: дочерний объект под камерой и служба сервера; повтор с тем же ключом — второй раз не создаёт", async () => {
    const env = await makeEnv();
    const s = FX.servers.find((x) => x.allocated && x.online);
    // Дочерний — детектор: датчики находит сервер; служба — если есть email-оповещатели
    const rows = [{ kind: "det", name: "Детектор — тест", parentId: cam.id, properties: { detectorKind: "motion" } }];
    const mail = ApiTest.can("type:email") && ApiTest.can("kind:email");
    if (mail) rows.push({ kind: "email", name: "Email — тест", domainId: s.domainId, properties: { serverId: s.id, smtp: "smtp.local" } });
    const before = await devCount(env, "det,email");
    const body = { idempotencyKey: key(), items: rows };
    const a = await env.ok("POST", "/units", body);
    const b = await env.ok("POST", "/units", body);
    assert.eq(b, a, "тот же ответ");
    assert.eq(a.done[0].units[0].parentId, cam.id, "дочерний — под камерой");
    if (mail) assert.eq(a.done[1].units[0].properties.serverId, s.id, "служба — на сервере");
    assert.eq(await devCount(env, "det,email"), before + rows.length, "создано один раз");
  }, { needs: ["createUnits", "kind:det"] });

  test("Добавить из найденного: строка уходит из итога поиска, MAC — из находки", async () => {
    const env = await makeEnv();
    const disc = FX.discovery[0];
    const c = FX.network.find((x) => x.id === disc.candidateIds[0]);
    const [u] = await made(env, newCam({ ip: c.ip, mac: c.mac }, { domainId: disc.domainId, candidateId: c.id }));
    const now = await env.ok("GET", `/units/${disc.domainId}/discovery`);
    assert.ok(!now.candidates.some((x) => x.id === c.id), "добавленное — не в найденных");
    assert.eq(u.properties.mac, c.mac, "MAC из поиска сохранён");
  }, { needs: ["getDiscovery", "createUnits", "implements:vms.discovery/1"] });

  test("Определить модель: команда probe камеры и регистратора; повторяется; неизвестный производитель — null", async () => {
    const env = await makeEnv();
    const probe = async (uid, params) => (await env.ok("POST", `${U(uid)}/actions/probe`, { params })).result;
    const m = await probe(cam.id, { ip: "10.1.2.3", port: 80, vendor: "Axis" });
    // Модели производителя — allOf вида камеры: if vendor = Axis → then model.examples (с 0.30.0)
    const axis = ((await env.ok("GET", "/kinds/camera")).schema.allOf || []).find((x) => x.if && x.if.properties && x.if.properties.vendor && x.if.properties.vendor.const === "Axis");
    assert.ok(axis && axis.then.properties.model.examples.includes(m.model), `модель Axis: ${m.model}`);
    assert.eq(await probe(cam.id, { ip: "10.1.2.3", port: 80, vendor: "Axis" }), m, "повторяется");
    assert.eq((await probe(cam.id, { ip: "10.1.2.3", port: 80, vendor: "Noname" })).model, null, "неизвестный");
    const nvr = FX.devices.find((d) => d.type === "ipsrv" && d.online !== false);
    if (nvr) assert.eq(await probe(nvr.id, { ip: "10.1.2.3", port: 80, vendor: "Axis" }), m, "у регистратора — та же команда");
    const bad = await env.call("POST", `${U(cam.id)}/actions/probe`, { params: { port: 80 } });
    assert.status(bad, 422, "VALIDATION_FAILED", "адрес обязателен");
  }, { needs: ["runUnitAction", "kind:camera"] });

  test("Удалить устройство: вместе с дочерними, из папок и из записи по детекторам; события — с видом объекта", async () => {
    const env = await makeEnv();
    const kids = FX.devices.filter((d) => d.parentId === cam.id);
    const det = kids.find((d) => d.type === "det");
    const other = await get(env, FX.devices.find((d) => d.type === "camera" && d.id !== cam.id).id);
    await env.ok("PATCH", U(other.uid), { properties: { recordDetectorIds: [det.id] } }, v(other));
    assert.status(await env.call("DELETE", U(det.id)), 428, "PRECONDITION_REQUIRED");
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.deleted" && seen.push([m.entityId, m.kind]), [cam.id]);
    await ApiTest.settle();
    assert.status(await env.call("DELETE", U(cam.id), undefined, v(await get(env, cam.id))), 204);
    await ApiTest.settle();
    stop();
    const ids = new Set((await env.pages("/units?limit=1000")).map((u) => u.uid));
    assert.ok(!ids.has(cam.id) && kids.every((k) => !ids.has(k.id)), `удалено с дочерними: ${kids.length}`);
    for (const f of FX.folders.filter((x) => x.deviceIds.includes(cam.id))) assert.ok(!(await inFolder(env, f.id)).includes(cam.id), "в папках нет");
    assert.eq((await get(env, other.uid)).properties.recordDetectorIds, [], "запись по детектору — без него");
    assert.ok(seen.some(([id, k]) => id === cam.id && k === "camera"), "entity.deleted камеры — вид camera");
    if (det) assert.ok(seen.some(([id, k]) => id === det.id && k === "det"), "каскад — со своим видом");
    assert.status(await env.call("DELETE", U(cam.id), undefined, v(cam)), 404, "NOT_FOUND");
  }, { needs: ["deleteUnit", "patchUnit", "kind:camera"] });

  test("Удалить камеру: строки незнакомых видов под ней уходят с ней — и DELETE, и групповым удалением", async () => {
    const env = await makeEnv();
    const all = await env.pages("/units?limit=1000");
    const kindsOf = new Map((await env.ok("GET", "/kinds")).items.map((k) => [k.kind, k]));
    const byUid = new Map(all.map((u) => [u.uid, u]));
    const isCam = (u) => !!u && (kindsOf.get(u.kind) || {}).implements?.includes("vms.camera/1");
    const rows = all.filter((u) => isCam(byUid.get(u.parentId)) && !FX.devices.some((d) => d.id === u.uid) && u.kind !== "stream");
    if (rows.length < 1) return "строк незнакомых видов под камерами в наборе нет";
    const under = (c) => all.filter((u) => u.parentId === c && rows.includes(u)).map((u) => u.uid);
    const [one, two] = [...new Set(rows.map((u) => u.parentId))];
    const gone = under(one);
    assert.status(await env.call("DELETE", U(one), undefined, v(byUid.get(one))), 204, null, "камера путём ядра");
    for (const uid of gone) assert.status(await env.call("GET", U(uid)), 404, "NOT_FOUND", "строка ушла с камерой");
    if (two) {
      const left = under(two);
      const res = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: two, version: (await get(env, two)).version }] });
      assert.eq(res.done, [two], "камера групповым удалением");
      for (const uid of left) assert.status(await env.call("GET", U(uid)), 404, "NOT_FOUND", "и групповым удалением");
    }
  }, { needs: ["deleteUnit", "listKinds", "implements:vms.camera/1"] });

  test("Детектор из карточки камеры: шаг createUnit, «Отменить» удаляет созданное", async () => {
    const env = await makeEnv();
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: cam.id, createUnit: { kind: "det", name: "Новый детектор", properties: { detectorKind: "motion", sensitivity: 12 } } }], expectedVersions: {} });
    const id = op.items[0].createdId;
    assert.eq([op.ok, (await get(env, id)).parentId], [1, cam.id], "создан под камерой");
    const back = await env.ok("POST", `/operations/${op.id}/revert`);
    assert.eq((await env.finished(back.id)).ok, 1, "откат выполнен");
    assert.status(await env.call("GET", U(id)), 404, "NOT_FOUND", "созданного нет");
    assert.status(await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: cam.id, createUnit: { kind: "det", name: "x" }, patch: { name: "y" } }], expectedVersions: { [cam.id]: (await get(env, cam.id)).version } }), 422, "VALIDATION_FAILED", "createUnit вместе с patch");
  }, { needs: ["kind:det"] });

  test("Поиск в сети: найденное по одному в своём порядке, итог заменяет прежний; во время — 409; остановка", async () => {
    const env = await makeEnv();
    const did = d1.id;
    // Без тела — все серверы области, IP-устройства (category нет — ip; с 0.36.0)
    const expect = FX.network.filter((c) => c.domainIds.includes(did) && (c.category || "ip") === "ip").map((c) => c.id);
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.kind === "discovery" && m.entityId === did && seen.push(m.type));
    await ApiTest.settle();
    const res = await env.call("POST", `/units/${did}/discovery`);
    assert.status(res, 202);
    // Первая находка — сразу или позже, событием discovery.progress (запрос ngp 203041Z, п. 2); прежнего итога в ответе нет
    const first = res.body.candidates.map((c) => c.id);
    assert.ok(first.length <= 1, "в ответе на запуск — не больше одной находки: прежний итог сброшен");
    assert.eq([res.body.state, first], ["searching", expect.slice(0, first.length)], "начат; находка, если уже есть, — первая по порядку");
    assert.status(await env.call("POST", `/units/${did}/discovery`), 409, "BUSY");
    const done = await env.until(async () => {
      const x = await env.ok("GET", `/units/${did}/discovery`);
      return x.state === "done" && x;
    }, "поиск закончился");
    assert.eq([done.state, done.progress, done.candidates.map((c) => c.id)], ["done", 100, expect], "найдено всё, по порядку");
    await ApiTest.settle();
    stop();
    assert.eq([seen.filter((t) => t === "discovery.progress").length, seen.filter((t) => t === "discovery.finished").length], [expect.length, 1], "в потоке");
    await env.ok("POST", `/units/${did}/discovery`);
    const stopped = await env.ok("DELETE", `/units/${did}/discovery`);
    assert.eq(stopped.state, "stopped", "остановлен");
    assert.status(await env.call("DELETE", "/units/10009999-0000-4000-8000-000000000000/discovery"), 404, "NOT_FOUND");
  }, { needs: ["startDiscovery", "getDiscovery", "stopDiscovery"] });

  test("Поиск в сети: сервер и категория в теле (с 0.36.0) — только сеть сервера и своя категория; чужой сервер — 422", async () => {
    const env = await makeEnv();
    const did = d1.id;
    const own = FX.servers.filter((x) => x.domainId === did).map((x) => x.id);
    const other = FX.servers.find((x) => x.domainId !== did);
    const sees = (c, sid, cat) => c.domainIds.includes(did) && (c.category || "ip") === cat && (!sid || !c.serverIds || c.serverIds.includes(sid));
    // Сервер, который видит не всё: фильтр заметен
    const sid = own.find((s) => { const n = FX.network.filter((c) => sees(c, s, "ip")).length; return n > 0 && n < FX.network.filter((c) => sees(c, null, "ip")).length; });
    const run = async (body) => {
      const res = await env.call("POST", `/units/${did}/discovery`, body);
      assert.status(res, 202);
      return env.until(async () => { const x = await env.ok("GET", `/units/${did}/discovery`); return x.state === "done" && x; }, "поиск закончился");
    };
    if (sid) {
      const byServer = await run({ serverId: sid });
      assert.eq([byServer.serverId, byServer.candidates.map((c) => c.id)], [sid, FX.network.filter((c) => sees(c, sid, "ip")).map((c) => c.id)], "только сеть сервера");
      assert.ok(byServer.candidates.every((c) => c.serverId === sid), "находку видит сервер поиска");
    }
    const cats = [...new Set(FX.network.filter((c) => c.domainIds.includes(did)).map((c) => c.category || "ip"))].filter((c) => c !== "ip");
    for (const cat of cats) {
      const x = await run({ category: cat });
      assert.eq([x.category, x.candidates.map((c) => c.id)], [cat, FX.network.filter((c) => sees(c, null, cat)).map((c) => c.id)], `категория ${cat}`);
      assert.ok(x.candidates.every((c) => c.category === cat), `у находок категория ${cat}`);
    }
    if (other) {
      const foreign = await env.call("POST", `/units/${did}/discovery`, { serverId: other.id });
      assert.status(foreign, 422, "VALIDATION_FAILED", "сервер другой области");
      assert.eq(foreign.body.field, "/serverId", "поле отказа — сервер");
    }
    const badCat = await env.call("POST", `/units/${did}/discovery`, { category: "camera" });
    assert.status(badCat, 422, "VALIDATION_FAILED", "неизвестная категория");
    assert.eq(badCat.body.field, "/category", "поле отказа — категория");
    const extra = await env.call("POST", `/units/${did}/discovery`, { domainId: did });
    assert.status(extra, 422, "VALIDATION_FAILED", "чужое поле");
    const plain = await run(undefined);
    assert.eq([plain.serverId ?? null, plain.category ?? "ip", plain.candidates.map((c) => c.id)], [null, "ip", FX.network.filter((c) => sees(c, null, "ip")).map((c) => c.id)], "без тела — как раньше: все серверы, ip");
  }, { needs: ["startDiscovery", "getDiscovery"], since: "1.1" });

  /* ===== Виды, которые находит сервер ===== */

  const kindTest = (kind, name, fn) => test(name, fn, { needs: [`kind:${kind}`, "createUnits", "patchUnit"] });

  kindTest("sensor", "Находки сервера: не создаются и не удаляются, 422 NOT_SUPPORTED, field: /kind", async () => {
    const env = await makeEnv();
    const parent = await ofKind(env, "camera");
    const one = await failedOf(env, { kind: "sensor", name: "Датчик", parentId: parent.uid, properties: { channel: 3 } });
    assert.eq(one, [["NOT_SUPPORTED", "/kind"]], "строкой в failed");
    const nested = await failedOf(env, newCam({}, { children: [{ kind: "mic", name: "Микрофон", properties: {} }] }));
    assert.eq(nested, [["NOT_SUPPORTED", "/children/0/kind"]], "и в children");
    // Шаг createUnit судит выполнение: отказ шага
    const step = await env.runOperation({ idempotencyKey: key(), items: [{ uid: parent.uid, createUnit: { kind: "relay", name: "Реле", properties: {} } }], expectedVersions: {} });
    assert.eq(step.items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "шаг createUnit");
    const s = await ofKind(env, "sensor");
    field(await env.call("DELETE", U(s.uid), undefined, v(s)), "NOT_SUPPORTED", "/kind", "DELETE");
    const bulk = await env.runOperation({ idempotencyKey: key(), items: [{ uid: s.uid, delete: true }], expectedVersions: { [s.uid]: s.version } });
    assert.eq(bulk.items[0].code, "NOT_SUPPORTED", "шагом операции");
  });

  kindTest("sensor", "Находки сервера: правится только то, что не readOnly в схеме и есть в Unit.writable; у вида без полей — отказ", async () => {
    const env = await makeEnv();
    const s = await ofKind(env, "sensor");
    // Поле, которое ведёт сервер, — readOnly схемы вида: VALIDATION_FAILED с keyword
    const bad = await props(env, s, { channel: 9 });
    field(bad, "VALIDATION_FAILED", P("channel"), "номер не правится");
    assert.eq(bad.body.params.keyword, "readOnly", "слово схемы");
    const ok = await env.ok("PATCH", U(s.uid), { name: "Ворота", properties: { enabled: false, norm: "closed" } }, v(s));
    assert.eq([ok.name, ok.properties.enabled, ok.properties.norm], ["Ворота", false, "closed"], "имя, включение, norm");
    const ch = await ofKind(env, "channel");
    field(await patch(env, ch, { name: "x" }), "NOT_SUPPORTED", "/name", "имя канала не правится");
    const st = await ofKind(env, "storage", (u) => u.writable && u.writable.includes("replication") && !u.writable.includes("sizeBytes"));
    assert.status(await props(env, st, { enabled: false }), 422, null, "у хранилища enabled не правится");
  });

  kindTest("channel", "Канал ввода-вывода: включение правится (enable), номер и имя — нет", async () => {
    const env = await makeEnv();
    const ch = await ofKind(env, "channel");
    // До 0.36.0 enabled канала было только для чтения: такой системе проверять нечего (запрос владельца 151202Z, п. 1)
    const en = (((await env.ok("GET", "/kinds/channel")).schema || {}).properties || {}).enabled;
    if (!en || en.readOnly) ApiTest.skip("enabled канала только для чтения");
    assert.ok(!ch.writable || ch.writable.includes("enabled"), "Unit.writable не закрывает enabled");
    const off = await env.ok("PATCH", U(ch.uid), { properties: { enabled: false } }, v(ch));
    assert.eq(off.properties.enabled, false, "канал выключен");
    const on = await env.ok("PATCH", U(ch.uid), { properties: { enabled: true } }, v(off));
    assert.eq(on.properties.enabled, true, "канал включён");
    field(await props(env, on, { channel: 9 }), "VALIDATION_FAILED", P("channel"), "номер не правится");
    field(await patch(env, on, { name: "x" }), "NOT_SUPPORTED", "/name", "имя не правится");
  });

  test("Схемы видов: параметров pulse, debounce, gain, vol, acodec нет; у входа и выхода — norm", async () => {
    const env = await makeEnv();
    const schema = async (kind) => ((await env.ok("GET", `/kinds/${encodeURIComponent(kind)}`)).schema || {}).properties || {};
    const odd = ["pulse", "debounce", "gain", "vol", "acodec"];
    for (const kind of ["sensor", "relay", "mic", "spk"].filter((k) => ApiTest.can(`kind:${k}`))) {
      const p = await schema(kind);
      assert.eq(odd.filter((n) => n in p), [], `${kind}: лишних параметров нет`);
      if (kind === "sensor" || kind === "relay") assert.eq(p.norm.enum, ["open", "closed"], `${kind}: norm`);
    }
    assert.ok(!("deviceParams" in (await env.ok("GET", "/reference"))), "справочника deviceParams нет — параметры в схемах видов");
  }, { needs: ["getKind", "kind:sensor"] });

  kindTest("ipsrv", "ipsrv: с записью устройства создаётся, правится своими полями, DELETE оставляет камеры без родителя", async () => {
    const env = await makeEnv();
    const nvr = await ofKind(env, "ipsrv", (u) => !obs(u).derived && u.properties.subtype === "nvr");
    const cams = (await env.list(`/units?parentId=${nvr.uid}&kind=camera`));
    assert.ok(cams.length > 0, "у регистратора есть камеры");
    const bad = await props(env, nvr, { ip: "10.0.0.1" });
    assert.status(bad, 422, "VALIDATION_FAILED", "адрес не правится");
    assert.eq(bad.body.field, P("ip"), "поле");
    const same = await env.ok("PATCH", U(nvr.uid), { properties: { lat: 55.1, mac: "00:11:22:33:44:66" } }, v(nvr));
    assert.eq([same.properties.lat, same.properties.mac], [55.1, "00:11:22:33:44:66"], "координаты и mac");
    assert.status(await env.call("DELETE", U(nvr.uid), undefined, v(same)), 204);
    assert.eq((await get(env, cams[0].uid)).parentId, null, "камера осталась без родителя");
    assert.status(await env.call("GET", U(nvr.uid)), 404, "NOT_FOUND", "записи нет");
    const [io] = await made(env, { kind: "ipsrv", name: "Блок входов", domainId: nvr.domainId, properties: { subtype: "io", ip: "10.0.0.2", port: 80 } });
    assert.eq(io.kind, "ipsrv", "создаётся");
  });

  kindTest("ipsrv", "ipsrv без записи: PATCH, DELETE, папки — 422 NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    const nvr = await ofKind(env, "ipsrv", (u) => obs(u).derived);
    assert.status(await patch(env, nvr, { name: "x" }), 422, "NOT_SUPPORTED", "PATCH");
    assert.status(await env.call("DELETE", U(nvr.uid), undefined, v(nvr)), 422, "NOT_SUPPORTED", "DELETE");
    const step = await env.runOperation({ idempotencyKey: key(), items: [{ uid: nvr.uid, folders: [] }], expectedVersions: { [nvr.uid]: nvr.version } });
    assert.eq(step.items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "папки");
  });

  kindTest("ipsrv", "Записи появляются и пропадают сами, у камеры меняется родитель", async () => {
    const env = await makeEnv();
    const c = await ofKind(env, "camera", (u) => !u.parentId);
    const res = await env.ok("POST", "/test/events", { type: "device.found", deviceId: c.uid, found: { type: "sensor", name: "Вход 7", channel: 7 } });
    assert.eq((await get(env, res.deviceId)).properties.channel, 7, "запись появилась, номер с пропуском");
    await env.ok("POST", "/test/events", { type: "device.lost", deviceId: res.deviceId });
    assert.status(await env.call("GET", U(res.deviceId)), 404, "NOT_FOUND", "пропала");
    const nvr = await ofKind(env, "ipsrv");
    await env.ok("POST", "/test/events", { type: "device.parent", deviceId: c.uid, parentId: nvr.uid });
    assert.eq((await get(env, c.uid)).parentId, nvr.uid, "родитель сменился");
  });

  test("Адрес камеры: без rtspUrl и без vendor, model — 422, rtspUrl читается и пишется, снять последний адрес нельзя", async () => {
    const env = await makeEnv();
    const row = (name, properties) => ({ kind: "camera", name, domainId: d1.id, properties });
    assert.eq(await failedOf(env, row("Без адреса", { ip: "10.1.1.1", port: 80 })), [["VALIDATION_FAILED", P("rtspUrl")]], "нужен адрес");
    const [c] = await made(env, row("По адресу", { rtspUrl: "rtsp://10.1.1.1/main" }));
    assert.eq(c.properties.rtspUrl, "rtsp://10.1.1.1/main", "адрес в записи");
    field(await props(env, c, { rtspUrl: null }), "VALIDATION_FAILED", P("rtspUrl"), "адрес один, снять нельзя");
    const next = await env.ok("PATCH", U(c.uid), { properties: { rtspUrl: "rtsp://10.1.1.2/main" } }, v(c));
    assert.eq(next.properties.rtspUrl, "rtsp://10.1.1.2/main", "правится");
  }, { needs: ["createUnits", "patchUnit", "kind:camera"] });

  test("MAC камеры — только из поиска: без candidateId не хранится, PATCH — 422", async () => {
    const env = await makeEnv();
    const [c] = await made(env, newCam({ mac: "00:11:22:33:44:77" }));
    assert.eq(c.properties.mac, undefined, "принят и не сохранён");
    // Только при создании — x-immutable схемы вида (у старого пути — NOT_SUPPORTED)
    const bad = await props(env, c, { mac: "00:11:22:33:44:88" });
    field(bad, "VALIDATION_FAILED", P("mac"), "правки нет");
    assert.eq(bad.body.params.keyword, "x-immutable", "слово схемы");
  }, { needs: ["createUnits", "patchUnit", "kind:camera"] });

  /* ===== Потоки, разрешение, живое видео ===== */

  const camWith = async (env, more) => {
    const all = await env.pages("/units?kind=camera&limit=1000");
    for (const c of all) {
      const st = await streamsOf(env, c.uid);
      if (more(c, st)) return [c, st];
    }
    return [null, []];
  };

  test("Потоки: добавить, изменить, удалить; основной — это res и fps камеры; запись ссылается на код потока", async () => {
    const env = await makeEnv();
    const [c, streams] = await camWith(env, (u, st) => st.length >= 2 && u.status.link !== "offline");
    const [st] = await made(env, { kind: "stream", parentId: c.uid, name: "Для облака", properties: { res: "1280x720", fps: 10 } });
    assert.eq([st.name, st.properties.width, st.properties.height, st.properties.fps, st.parentId], ["Для облака", 1280, 720, 10, c.uid], "поток с размером");
    const code = st.properties.streamId;
    const named = await env.ok("PATCH", U(st.uid), { name: "Облако" }, v(st));
    assert.eq(named.name, "Облако", "имя");
    const main = streams[0];
    await env.ok("PATCH", U(main.uid), { properties: { fps: 15 } }, v(main));
    const cam15 = await get(env, c.uid);
    assert.eq(cam15.properties.fps, 15, "основной поток — это fps камеры");
    const again = await env.ok("PATCH", U(c.uid), { properties: { fps: 20 } }, v(cam15));
    assert.eq((await get(env, main.uid)).properties.fps, 20, "и наоборот");
    field(await props(env, again, { stream: "нет-такого" }), "VALIDATION_FAILED", P("stream"), "неизвестный поток");
    const used = await env.ok("PATCH", U(c.uid), { properties: { stream: code } }, v(again));
    field(await env.call("DELETE", U(st.uid), undefined, v(named)), "VALIDATION_FAILED", P("stream"), "по потоку идёт запись");
    await env.ok("PATCH", U(c.uid), { properties: { stream: main.properties.streamId } }, v(used));
    assert.status(await env.call("DELETE", U(st.uid), undefined, v(named)), 204, null, "удалён");
    assert.eq((await streamsOf(env, c.uid)).length, streams.length, "потоков снова столько же");
    const fresh = await get(env, main.uid);
    field(await env.call("DELETE", U(main.uid), undefined, v(fresh)), "NOT_SUPPORTED", P("streamId"), "основной остаётся");
    assert.status(await env.call("DELETE", U("30009999-0000-4000-8000-000000000000"), undefined, v(fresh)), 404, "NOT_FOUND");
    const det = await ofKind(env, "det");
    assert.eq(await failedOf(env, { kind: "stream", parentId: det.uid, name: "x", properties: {} }), [["PARENT_MISMATCH", "/parentId"]], "только у камеры");
    assert.eq(await failedOf(env, { kind: "stream", parentId: c.uid, properties: {} }), [["NAME_REQUIRED", "/name"]], "имя обязательно");
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "kind:stream"] });

  test("Адрес RTSP у потока (vms.stream/1 1.3): необязательный, хранится и правится; у камеры остаётся свой", async () => {
    const env = await makeEnv();
    const [c, streams] = await camWith(env, (u, st) => u.properties.rtspUrl && st.some((s) => s.properties.rtspUrl));
    // Тест не полагается на наш набор (запрос ngp 113736Z, п. 1): у чужой системы такой камеры может и не быть
    if (!c) ApiTest.skip("в системе нет камеры с потоком со своим адресом");
    const own = streams.find((s) => s.properties.rtspUrl);
    assert.eq(/^rtsp:\/\//.test(own.properties.rtspUrl) && own.properties.rtspUrl !== c.properties.rtspUrl, true, "в наборе у второго потока свой адрес");
    assert.eq(streams[0].properties.rtspUrl, undefined, "у основного поля нет: он идёт по адресу камеры");
    const url = c.properties.rtspUrl.replace(/\d+$/, "103");
    const [st] = await made(env, { kind: "stream", parentId: c.uid, name: "Третий", properties: { rtspUrl: url } });
    assert.eq(st.properties.rtspUrl, url, "адрес при создании");
    const next = await env.ok("PATCH", U(st.uid), { properties: { rtspUrl: url + "?tcp" } }, v(st));
    assert.eq((await get(env, next.uid)).properties.rtspUrl, url + "?tcp", "адрес правится");
    assert.eq((await get(env, c.uid)).properties.rtspUrl, c.properties.rtspUrl, "адрес камеры не меняется");
    assert.status(await env.call("PATCH", U(st.uid), { properties: { rtspUrl: 5 } }, v(next)), 422, "VALIDATION_FAILED", "строка");
  }, { needs: ["createUnits", "patchUnit", "kind:stream", "prop:stream.rtspUrl"], since: "1.3" });

  test("Разрешение: латинская x, из resOptions; нет списка — ввод руками; codec только чтение, у потока откат", async () => {
    const env = await makeEnv();
    const list = await env.pages("/units?kind=camera&limit=1000");
    const c = list.find((u) => u.properties.resOptions);
    assert.status(await props(env, c, { res: "1920×1080" }), 422, "VALIDATION_FAILED", "кириллический знак умножения не проходит");
    assert.status(await props(env, c, { res: "7680x4320" }), 422, "VALIDATION_FAILED", "вне вариантов");
    const bad = await props(env, c, { codec: "H.265" });
    field(bad, "VALIDATION_FAILED", P("codec"), "кодек только чтение");
    const free = list.find((u) => !u.properties.resOptions && u.status.link !== "offline");
    assert.eq((await env.ok("PATCH", U(free.uid), { properties: { res: "1024x768" } }, v(free))).properties.res, "1024x768", "руками");
    const before = (await streamsOf(env, free.uid)).length;
    await made(env, { kind: "stream", parentId: free.uid, name: "Новый", properties: {} });
    const op = (await env.ok("GET", "/operations")).items[0];
    await env.finished((await env.ok("POST", `/operations/${op.id}/revert`)).id);
    assert.eq((await streamsOf(env, free.uid)).length, before, "создание потока откатывается");
  }, { needs: ["createUnits", "patchUnit", "kind:stream"] });

  const kindNo = (res, msg) => field(res, "NOT_SUPPORTED", "/kind", msg);
  const size = { width: 640, height: 360 };

  test("Живое видео: адрес, токен, срок; без связи — 409 DEVICE_OFFLINE; вид без vms.live/1 — 422, field /kind", async () => {
    const env = await makeEnv();
    const list = await env.pages("/units?kind=camera&limit=1000");
    const c = list.find((u) => u.status.link === "online");
    const live = await env.ok("POST", `${U(c.uid)}/live`, size);
    assert.ok(live.whepUrl && live.token && Date.parse(live.expiresAt) > 0, "ответ");
    // Камера молчит, а её сервер на связи: у камеры молчащего сервера код другой — SERVER_OFFLINE (tests/api-view.js)
    const silent = new Set(FX.servers.filter((s) => s.online === false).map((s) => s.id));
    const off = list.find((u) => u.status.link === "offline" && !silent.has(u.properties.serverId));
    assert.status(await env.call("POST", `${U(off.uid)}/live`, size), 409, "DEVICE_OFFLINE");
    const det = await ofKind(env, "det");
    kindNo(await env.call("POST", `${U(det.uid)}/live`, size), "не камера");
    assert.status(await env.call("POST", `${U("30009999-0000-4000-8000-000000000000")}/live`, size), 404, "NOT_FOUND");
  }, { needs: ["startUnitLive", "implements:vms.live/1"] });

  test("Живое видео: сеть, поток, шлюз; раздача для другой сети — 409 с params.labels, переразмещение, срок раздачи", async () => {
    const env = await makeEnv();
    const [c, streams] = await camWith(env, (u, st) => u.status.link === "online" && st.length > 1);
    const local = await env.ok("POST", `${U(c.uid)}/live`, size);
    assert.ok(local.gateway, "шлюз назван");
    assert.ok(!local.whepUrl.includes("stream="), "поток выбирает сервер");
    const second = streams[1].properties.streamId;
    const one = await env.ok("POST", `${U(c.uid)}/live`, Object.assign({ streamId: second, network: "local" }, size));
    assert.ok(one.whepUrl.includes(`stream=${second}`), "выбранный поток");
    field(await env.call("POST", `${U(c.uid)}/live`, Object.assign({ streamId: "нет" }, size)), "VALIDATION_FAILED", "/streamId", "нет такого потока");
    assert.status(await env.call("POST", `${U(c.uid)}/live`, Object.assign({ network: "везде" }, size)), 422, "VALIDATION_FAILED");
    const other = await env.call("POST", `${U(c.uid)}/live`, Object.assign({ network: "outside" }, size));
    assert.status(other, 409, "OTHER_NETWORK");
    assert.eq(other.body.params.labels, [], "метки раздачи");
    assert.status(await env.call("PUT", `${U(c.uid)}/live`, { network: "outside" }), 204);
    assert.ok((await env.ok("POST", `${U(c.uid)}/live`, Object.assign({ network: "outside" }, size))).gateway, "после переразмещения извне");
    const back = await env.call("POST", `${U(c.uid)}/live`, size);
    assert.status(back, 409, "OTHER_NETWORK");
    assert.eq(back.body.params.labels, ["public-address"], "метки раздачи извне");
    if (env.frozen) {
      await env.advance(61);
      await env.ok("POST", `${U(c.uid)}/live`, size);
    }
  }, { needs: ["startUnitLive", "moveUnitLive", "kind:stream"] });

  test("Переразместить: право, без связи, вид без vms.live/1, другой кластер", async () => {
    const list = await (await makeEnv()).pages("/units?kind=camera&limit=1000");
    const c = list.find((u) => u.status.link === "online"), off = list.find((u) => u.status.link === "offline");
    const det = FX.devices.find((d) => d.type === "det");
    const env = await makeEnv({ fixturePatch: { stand: { liveMoveDenied: true } } });
    assert.status(await env.call("PUT", `${U(c.uid)}/live`, { network: "outside" }), 403, "PERMISSION_DENIED");
    const free = await makeEnv({ fixturePatch: { stand: { otherCluster: { [c.uid]: "https://b/backend/" } } } });
    assert.status(await free.call("PUT", `${U(c.uid)}/live`, { network: "outside" }), 409, "OTHER_CLUSTER");
    assert.status(await free.call("PUT", `${U(off.uid)}/live`, { network: "outside" }), 409, "DEVICE_OFFLINE");
    kindNo(await free.call("PUT", `${U(det.id)}/live`, { network: "outside" }), "не камера");
  }, { needs: ["moveUnitLive"] });

  /* ===== Детекторы ===== */

  // Камера со встроенными детекторами, где включённый tmpl.face не встретит включённый серверный из своих serverConflicts
  // (vms.camera/1 1.17): тесты ниже включают его. Порядок камер в списке не важен
  const optsCam = async (env) => {
    const cams = (await env.pages("/units?kind=camera&limit=1000")).filter((u) => u.properties.detectorOptions);
    for (const u of cams) {
      const sc = ((u.properties.detectorOptions.find((o) => o.template === "tmpl.face") || {}).serverConflicts) || [];
      const dets = await env.list(`/units?parentId=${u.uid}&kind=det`);
      if (!dets.some((d) => d.properties.enabled !== false && !d.properties.builtin && [d.properties.detectorKind, d.properties.analyticsKind].some((x) => x && sc.includes(x)))) return u;
    }
    return cams[0];
  };
  const det = (c, name, properties) => ({ kind: "det", name, parentId: c.uid, properties });
  const addDet = async (env, c, name, properties) => (await made(env, det(c, name, properties)))[0];

  test("Встроенный детектор: шаблон из detectorOptions, без них — 422; чувствительность по диапазону, нет настройки — 422", async () => {
    const env = await makeEnv();
    const c = await optsCam(env);
    assert.eq(await failedOf(env, det(c, "Нет такого", { builtin: true, template: "нет" })), [["VALIDATION_FAILED", P("template")]], "шаблона нет");
    const noOpts = (await env.pages("/units?kind=camera&limit=1000")).find((u) => !u.properties.detectorOptions);
    assert.eq(await failedOf(env, det(noOpts, "Нельзя", { builtin: true })), [["NOT_SUPPORTED", P("builtin")]], "камера не умеет");
    const d = await addDet(env, c, "Лица", { builtin: true, template: "tmpl.face", detectorKind: "other", sensitivity: 50, enabled: false });
    field(await props(env, d, { sensitivity: 95 }), "VALIDATION_FAILED", P("sensitivity"), "вне диапазона");
    const t = (await env.list("/units?kind=det")).find((x) => x.properties.template === "tmpl.tamper");
    field(await props(env, t, { sensitivity: 5 }), "NOT_SUPPORTED", P("sensitivity"), "настройки нет");
  }, { needs: ["createUnits", "patchUnit", "kind:det"] });

  test("Несовместимые детекторы: включение — 409 BUSY с params.reason, шаг операции — fail BUSY", async () => {
    const env = await makeEnv();
    const c = await optsCam(env);
    const t = (await env.list(`/units?parentId=${c.uid}&kind=det`)).find((x) => x.properties.template === "tmpl.tamper") || (await addDet(env, c, "Корпус", { builtin: true, template: "tmpl.tamper", detectorKind: "other" }));
    const face = await addDet(env, c, "Лица", { builtin: true, template: "tmpl.face", detectorKind: "other", enabled: false });
    const res = await props(env, face, { enabled: true });
    field(res, "BUSY", P("enabled"), "вместе нельзя", 409);
    assert.eq([res.body.params.reason, res.body.params.with], ["incompatible", [t.uid]], "причина и с кем (с 0.22.0 — массив)");
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: face.uid, patch: { properties: { enabled: true } } }], expectedVersions: { [face.uid]: face.version } });
    assert.eq([op.items[0].code, op.items[0].params.reason], ["BUSY", "incompatible"], "по шагу");
    const off = await env.ok("PATCH", U(t.uid), { properties: { enabled: false } }, v(t));
    assert.eq(off.properties.enabled, false, "выключили первый");
    assert.eq((await env.ok("PATCH", U(face.uid), { properties: { enabled: true } }, v(face))).properties.enabled, true, "теперь можно");
  }, { needs: ["createUnits", "patchUnit", "kind:det"] });

  // С 0.30.0 несовместимые виды — x-conflicts {значение: [значения]} у свойства analyticsKind вида (расширение vms.detector/1);
  // reference.analyticsConflicts снят в 0.32.0. Связь двусторонняя: у всех видов детектора — те же пары без порядка
  test("Несовместимые детекторы: x-conflicts у analyticsKind — значения analyticsKind, у видов детектора те же пары", async () => {
    const env = await makeEnv();
    const pairs = (list) => [...new Set(list.flatMap(([a, cs]) => cs.map((b) => [a, b].sort().join("|"))))].sort();
    const dets = (await env.ok("GET", "/kinds")).items.filter((k) => (k.implements || []).includes("vms.detector/1"));
    let want = null;
    for (const k of dets) {
      const ak = k.schema.properties.analyticsKind;
      if (!ak || !ak["x-conflicts"]) continue;
      const xc = ak["x-conflicts"];
      if (want === null) want = pairs(Object.entries(xc));
      assert.eq(pairs(Object.entries(xc)), want, `${k.kind}: x-conflicts — те же пары`);
      Object.entries(xc).forEach(([a, cs]) => [a, ...cs].forEach((x) => assert.ok(ak.enum.includes(x), `${k.kind}: ${x} — значение analyticsKind`)));
    }
    // x-conflicts необязательно: система без несовместимых видов (набор one-domain) его не объявляет. Тест тогда ничего
    // не проверяет и говорит об этом в строке PASS
    if (want === null) return `x-conflicts нет ни у одного из ${dets.length} видов детектора — проверять нечего`;
    assert.ok(want.length > 0, "x-conflicts объявлено — в нём есть пары");
    return `пар ${want.length}`;
  }, { needs: ["listKinds", "implements:vms.detector/1"] });

  test("Несовместимые виды серверных детекторов (с 0.21.0): x-conflicts у analyticsKind; на одном сервере — 409 BUSY, params.with — массив; на другом сервере — можно", async () => {
    const env = await makeEnv();
    const xc = (((await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind || {})["x-conflicts"]) || {};
    assert.ok((xc.faceTV || []).includes("faceVA") || (xc.faceVA || []).includes("faceTV"), "лица TV и VA — в x-conflicts");
    const FACE = ["faceTV", "faceVA", "faceVL"];
    // Чистый стенд: включённые детекторы лиц из набора выключены
    for (const d of (await env.pages("/units?kind=det&limit=1000")).filter((u) => FACE.includes(u.properties.analyticsKind) && u.properties.enabled !== false)) {
      await env.ok("PATCH", U(d.uid), { properties: { enabled: false } }, v(d));
    }
    const up = new Set(FX.servers.filter((x) => x.allocated && x.online).map((x) => x.id));
    const cams = (await env.pages("/units?kind=camera&limit=1000")).filter((u) => up.has(u.properties.serverId) && u.status.link === "online");
    const a = cams[0], same = cams.find((u) => u !== a && u.properties.serverId === a.properties.serverId), other = cams.find((u) => u.properties.serverId !== a.properties.serverId);
    assert.ok(same && other, "две камеры одного сервера и камера другого");
    const face = (ak, extra) => Object.assign({ detectorKind: "other", analyticsKind: ak }, extra);
    const va = await addDet(env, a, "Лица VA", face("faceVA"));
    // Создание включённого рядом с включённым несовместимым
    const res = await create(env, det(same, "Лица TV", face("faceTV")));
    assert.eq(res.failed.map((x) => [x.code, x.field]), [["BUSY", P("analyticsKind")]], "создать нельзя");
    assert.eq([res.failed[0].params.reason, res.failed[0].params.with], ["incompatible", [va.uid]], "причина и кто мешает");
    // Выключенный создаётся, включить нельзя: запрос и шаг операции
    const tvOff = await addDet(env, same, "Лица TV", face("faceTV", { enabled: false }));
    const on = await props(env, tvOff, { enabled: true });
    field(on, "BUSY", P("enabled"), "включить нельзя", 409);
    assert.eq([on.body.params.reason, on.body.params.with], ["incompatible", [va.uid]], "включение: причина и кто мешает");
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: tvOff.uid, patch: { properties: { enabled: true } } }], expectedVersions: { [tvOff.uid]: tvOff.version } });
    assert.eq([op.items[0].code, op.items[0].params.reason, op.items[0].params.with], ["BUSY", "incompatible", [va.uid]], "по шагу");
    // Смена вида включённого детектора на несовместимый
    const meta = await addDet(env, same, "Мета", face("meta"));
    field(await props(env, meta, { analyticsKind: "faceVL" }), "BUSY", P("analyticsKind"), "сменить вид нельзя", 409);
    // Новая камера с детектором в той же строке: сервер — serverId камеры
    const kid = (ak) => ({ kind: "det", name: "Лица", properties: face(ak) });
    const fresh = await create(env, newCam({ ip: "10.9.9.31", serverId: a.properties.serverId }, { children: [kid("faceTV")] }));
    assert.eq([fresh.failed.map((x) => x.code), (fresh.failed[0] || {}).params], [["BUSY"], { reason: "incompatible", with: [va.uid] }], "новая камера того же сервера: детектор лиц TV не заводится");
    // Два несовместимых детектора в одной строке новой камеры: второй не заводится, with пуст — у соседа ещё нет uid
    const pair = await create(env, newCam({ ip: "10.9.9.32", serverId: other.properties.serverId }, { children: [kid("faceVL"), kid("faceTV")] }));
    assert.eq([pair.failed.map((x) => x.code), ((pair.failed[0] || {}).params || {}).with], [["BUSY"], []], "два пакета в одной строке");
    // На другом сервере пакет свой
    const far = await addDet(env, other, "Лица TV", face("faceTV"));
    assert.eq(far.properties.enabled !== false, true, "на другом сервере — можно");
    // Перенос камеры на сервер, где работает другой пакет
    const moved = await props(env, other, { serverId: a.properties.serverId });
    field(moved, "BUSY", P("serverId"), "камеру с детектором лиц TV не перенести к детектору лиц VA", 409);
    assert.eq(moved.body.params.with, [va.uid], "перенос: кто мешает");
    // Выключили мешающий — теперь можно
    await env.ok("PATCH", U(va.uid), { properties: { enabled: false } }, v(va));
    assert.eq((await env.ok("PATCH", U(tvOff.uid), { properties: { enabled: true } }, v(tvOff))).properties.enabled, true, "мешающий выключен — включили");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "prop:det.analyticsKind"] });

  test("Зона: rect, polygon, line в долях кадра, неверная — 422 field: /properties/zone; два детектора одного вида; stream и params серверного", async () => {
    const env = await makeEnv();
    const c = await optsCam(env);
    const [main] = await streamsOf(env, c.uid);
    const a = await addDet(env, c, "Линия 1", { detectorKind: "linecross", zone: { shape: "line", points: [[0.1, 0.1], [0.9, 0.9]] } });
    const b = await addDet(env, c, "Линия 2", Object.assign({ detectorKind: "linecross", params: "a=1" }, main ? { stream: main.properties.streamId } : {}));
    assert.eq([a.properties.zone.shape, b.properties.params], ["line", "a=1"], "две записи одного вида, у каждой своё");
    field(await props(env, a, { zone: { shape: "polygon", points: [[0, 0], [1, 1]] } }), "VALIDATION_FAILED", P("zone"), "мало точек");
    // Точка за кадром — отказ схемы вида: указатель ведёт внутрь зоны
    const out = await props(env, a, { zone: { shape: "line", points: [[0, 0], [1.2, 1]] } });
    assert.status(out, 422, "VALIDATION_FAILED", "за кадром");
    assert.ok(String(out.body.field).startsWith(P("zone")), `за кадром: поле ${out.body.field}`);
    const z = await env.ok("PATCH", U(a.uid), { properties: { zone: { shape: "rect", points: [[0.2, 0.2], [0.4, 0.4]] } } }, v(a));
    assert.eq(z.properties.zone.shape, "rect", "сохранена");
    assert.eq((await env.ok("PATCH", U(a.uid), { properties: { zone: null } }, v(z))).properties.zone, undefined, "сброшена");
  }, { needs: ["createUnits", "patchUnit", "kind:det"] });

  /* ===== Настройки детектора и поддетекторы (контракт 0.12.0) ===== */

  const camU = { uid: cam && cam.id };
  const NEW_DET = ["analyticsKind", "extraZones", "direction", "objectSize", "classes", "confidence", "minDurationSec", "plateWidth", "crowdMin", "crowdHoldSec", "stillSec"];
  const TRI = [[0.2, 0.2], [0.5, 0.2], [0.5, 0.5]];
  const tracker = (c, name, over) => det(c, name || "Трекер", Object.assign({ detectorKind: "other", analyticsKind: "tracker", sensitivity: 60 }, over));
  const sub = (parent, kind, over, name) => ({ kind: "subdet", name: name || `Поддетектор ${kind}`, parentId: parent.uid,
    properties: Object.assign({ subdetectorKind: kind, zone: { shape: kind === "line" ? "line" : "polygon", points: kind === "line" ? [[0.1, 0.1], [0.9, 0.9]] : TRI } }, over) });
  const addSub = async (env, parent, kind, over, name) => (await made(env, sub(parent, kind, over, name)))[0];
  const kidsOf = (env, uid) => env.list(`/units?parentId=${uid}&kind=subdet`);

  test("Детектор без полей 0.12.0 — как раньше: новых ключей нет, чувствительность и зона правятся", async () => {
    const env = await makeEnv();
    const d = await addDet(env, camU, "Старый клиент", { detectorKind: "motion", sensitivity: 10 });
    assert.eq(NEW_DET.filter((n) => n in d.properties), [], "новых свойств в ответе нет");
    const s = await env.ok("PATCH", U(d.uid), { properties: { sensitivity: 20 } }, v(d));
    const z = await env.ok("PATCH", U(d.uid), { properties: { zone: { shape: "rect", points: [[0.1, 0.1], [0.6, 0.6]] } } }, v(s));
    assert.eq([z.properties.sensitivity, z.properties.zone.shape, NEW_DET.filter((n) => n in z.properties)], [20, "rect", []], "правка как раньше");
    const again = await get(env, d.uid);
    assert.eq(NEW_DET.filter((n) => n in again.properties), [], "и после правки");
  }, { needs: ["createUnits", "patchUnit", "kind:det"] });

  // kind:subdet в needs — знак, что сервер знает 0.12.0: без него этих свойств det нет, и тест пропускается
  test("objectSize, plateWidth: min выше max — 422 /properties/<имя>/min, reason minAboveMax; верные сохраняются; null снимает", async () => {
    const env = await makeEnv();
    const d = await addDet(env, camU, "Размеры", { detectorKind: "lpr", sensitivity: 10 });
    const bad = await props(env, d, { objectSize: { min: [0.5, 0.1], max: [0.2, 0.9] } });
    field(bad, "VALIDATION_FAILED", P("objectSize/min"), "ширина min выше max");
    assert.eq(bad.body.params.reason, "minAboveMax", "причина");
    field(await props(env, d, { objectSize: { min: [0.1, 0.5], max: [0.9, 0.2] } }), "VALIDATION_FAILED", P("objectSize/min"), "высота min выше max");
    const pw = await props(env, d, { plateWidth: { min: 0.3, max: 0.1 } });
    field(pw, "VALIDATION_FAILED", P("plateWidth/min"), "номер: min выше max");
    assert.eq(pw.body.params.reason, "minAboveMax", "причина у номера");
    const ok = await env.ok("PATCH", U(d.uid), { properties: { objectSize: { min: [0.05, 0.1], max: [0.5, 0.6] }, plateWidth: { min: 0.1, max: 0.3 } } }, v(d));
    assert.eq([ok.properties.objectSize, ok.properties.plateWidth], [{ min: [0.05, 0.1], max: [0.5, 0.6] }, { min: 0.1, max: 0.3 }], "верные сохранены");
    // Merge Patch: судится запись целиком, а не кусок
    field(await props(env, ok, { objectSize: { max: [0.01, 0.6] } }), "VALIDATION_FAILED", P("objectSize/min"), "max ниже сохранённого min");
    const half = await env.ok("PATCH", U(d.uid), { properties: { objectSize: { min: null } } }, v(ok));
    assert.eq(half.properties.objectSize, { max: [0.5, 0.6] }, "часть снята: без ограничения снизу");
    const gone = await env.ok("PATCH", U(d.uid), { properties: { objectSize: null, plateWidth: null } }, v(half));
    assert.eq(["objectSize" in gone.properties, "plateWidth" in gone.properties], [false, false], "null снимает");
    assert.eq(await failedOf(env, det(camU, "Новый", { detectorKind: "motion", objectSize: { min: [0.9, 0.9], max: [0.1, 0.1] } })), [["VALIDATION_FAILED", P("objectSize/min")]], "и при создании");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet"] });

  // kind:subdet в needs — знак, что сервер знает 0.12.0: без него этих свойств det нет, и тест пропускается
  test("extraZones: in и ex сохраняются, zone не меняется; две точки — 422 /properties/extraZones/0/points; null снимает", async () => {
    const env = await makeEnv();
    const zone = { shape: "polygon", points: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]] };
    const d = await addDet(env, camU, "Зоны", { detectorKind: "motion", sensitivity: 10, zone });
    const extra = [{ type: "in", points: TRI }, { type: "ex", points: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]] }];
    const ok = await env.ok("PATCH", U(d.uid), { properties: { extraZones: extra } }, v(d));
    assert.eq([ok.properties.extraZones, ok.properties.zone], [extra, zone], "добавочные сохранены, zone прежняя");
    const short = await props(env, ok, { extraZones: [{ type: "ex", points: [[0.1, 0.1], [0.2, 0.2]] }] });
    field(short, "VALIDATION_FAILED", P("extraZones/0/points"), "две точки");
    assert.eq(short.body.params.keyword, "minItems", "слово схемы");
    field(await props(env, ok, { extraZones: [{ type: "in", points: TRI }, { type: "x", points: TRI }] }), "VALIDATION_FAILED", P("extraZones/1/type"), "тип зоны");
    field(await props(env, ok, { extraZones: [{ type: "in", points: [[0, 0], [1.5, 0], [1, 1]] }] }), "VALIDATION_FAILED", P("extraZones/0/points/1/0"), "точка за кадром");
    const same = await get(env, d.uid);
    assert.eq(same.properties.extraZones, extra, "отказ ничего не менял");
    const gone = await env.ok("PATCH", U(d.uid), { properties: { extraZones: null, zone: null } }, v(same));
    assert.eq(["extraZones" in gone.properties, "zone" in gone.properties], [false, false], "обе сняты: вся картинка");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet"] });

  // kind:subdet в needs — знак, что сервер знает 0.12.0: без него этих свойств det нет, и тест пропускается
  test("direction, classes, confidence, minDurationSec, crowdMin, crowdHoldSec, stillSec: вне допустимого — 422 со словом схемы; верные сохраняются", async () => {
    const env = await makeEnv();
    const d = await addDet(env, camU, "Настройки", { detectorKind: "motion", sensitivity: 10 });
    const bad = [
      [{ direction: "up" }, "direction", "enum"], [{ classes: ["tank"] }, "classes/0", "enum"],
      [{ confidence: 9 }, "confidence", "minimum"], [{ confidence: 100 }, "confidence", "maximum"],
      [{ minDurationSec: 31 }, "minDurationSec", "maximum"], [{ minDurationSec: -1 }, "minDurationSec", "minimum"],
      [{ crowdMin: 1 }, "crowdMin", "minimum"], [{ crowdMin: 51 }, "crowdMin", "maximum"],
      [{ crowdHoldSec: 0 }, "crowdHoldSec", "minimum"], [{ crowdHoldSec: 601 }, "crowdHoldSec", "maximum"],
      [{ stillSec: 4 }, "stillSec", "minimum"], [{ stillSec: 1801 }, "stillSec", "maximum"],
    ];
    for (const [p, name, keyword] of bad) {
      const res = await props(env, d, p);
      field(res, "VALIDATION_FAILED", P(name), JSON.stringify(p));
      assert.eq(res.body.params.keyword, keyword, `${JSON.stringify(p)}: слово схемы`);
    }
    const good = { direction: "ba", classes: ["person", "car", "bike"], confidence: 99, minDurationSec: 30, crowdMin: 50, crowdHoldSec: 600, stillSec: 5 };
    const ok = await env.ok("PATCH", U(d.uid), { properties: good }, v(d));
    assert.eq(Object.keys(good).map((n) => ok.properties[n]), Object.values(good), "верные сохранены");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet"] });

  // prop:det.recordTracks в needs — знак, что сервер знает 0.13.0: без него этих свойств det нет, и тест пропускается
  test("recordMask, recordTracks, showMask, showTracks, showTrackLifespan (0.13.0): нет поля — нет ключа; true и false сохраняются; не boolean — 422 type; null снимает", async () => {
    const env = await makeEnv();
    const REC = ["recordMask", "recordTracks", "showMask", "showTracks", "showTrackLifespan"];
    const d = await addDet(env, camU, "Запись и показ", { detectorKind: "motion", sensitivity: 10 });
    assert.eq(REC.filter((n) => n in d.properties), [], "без полей — ключей нет: действуют умолчания");
    for (const n of REC) {
      const res = await props(env, d, { [n]: "yes" });
      field(res, "VALIDATION_FAILED", P(n), `${n}: строка`);
      assert.eq(res.body.params.keyword, "type", `${n}: слово схемы`);
    }
    const good = { recordMask: false, recordTracks: false, showMask: false, showTracks: true, showTrackLifespan: true };
    const ok = await env.ok("PATCH", U(d.uid), { properties: good }, v(d));
    assert.eq(REC.map((n) => ok.properties[n]), REC.map((n) => good[n]), "сохранены");
    const again = await get(env, d.uid);
    assert.eq(REC.map((n) => again.properties[n]), REC.map((n) => good[n]), "и при чтении");
    const gone = await env.ok("PATCH", U(d.uid), { properties: Object.fromEntries(REC.map((n) => [n, null])) }, v(again));
    assert.eq(REC.filter((n) => n in gone.properties), [], "null снимает: снова умолчания");
    const tr = await addDet(env, camU, "Трекер с записью", { detectorKind: "other", analyticsKind: "tracker", sensitivity: 60, recordTracks: false, showTracks: true });
    assert.eq([tr.properties.recordTracks, tr.properties.showTracks], [false, true], "и при создании");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "prop:det.recordTracks"] });

  // kind:subdet в needs — знак, что сервер знает 0.12.0: без него этих свойств det нет, и тест пропускается
  test("analyticsKind: только при detectorKind other — иначе 422; detectorKind: motion у трекера проходит, поле остаётся без действия", async () => {
    const env = await makeEnv();
    assert.eq(await failedOf(env, tracker(camU, "Не other", { detectorKind: "linecross" })), [["VALIDATION_FAILED", P("analyticsKind")]], "при создании: field");
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker", sensitivity: 60 });
    assert.eq([t.properties.detectorKind, t.properties.analyticsKind], ["other", "tracker"], "трекер создан");
    const m = await env.ok("PATCH", U(t.uid), { properties: { detectorKind: "motion" } }, v(t));
    assert.eq([m.properties.detectorKind, m.properties.analyticsKind], ["motion", "tracker"], "старый клиент сменил вид: поле не тронуто");
    field(await props(env, m, { analyticsKind: "neural" }), "VALIDATION_FAILED", P("analyticsKind"), "задать при motion — отказ");
    const back = await env.ok("PATCH", U(t.uid), { properties: { detectorKind: "other", analyticsKind: "neural" } }, v(m));
    assert.eq(back.properties.analyticsKind, "neural", "вид и поле вместе");
    const off = await env.ok("PATCH", U(t.uid), { properties: { detectorKind: "motion", analyticsKind: null } }, v(back));
    assert.eq(["analyticsKind" in off.properties, off.properties.detectorKind], [false, "motion"], "новый клиент снимает поле вместе с видом");
    field(await props(env, off, { analyticsKind: "robot" }), "VALIDATION_FAILED", P("analyticsKind"), "незнакомый код — отказ схемы");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet"] });

  // С 0.40.0 (vms.detector/1 1.3): серверные семейства Axxon One — значения analyticsKind; x-events {значение: [коды событий камеры]}
  // у свойства analyticsKind говорит, какие события камеры поднимает детектор этого вида сверх other (пункты C5, F209, F210, F223)
  const FAMILIES = ["neuralCounter", "pose", "ppe", "fight", "fireSmoke", "audio", "queue", "waterLevel", "barcode", "heatmap", "sceneChange", "unattendedMoney", "floatingObjects", "operatorControl"];
  test("analyticsKind: семейства серверных детекторов (с 0.40.0) — значение с подписью, x-events называет события камеры; детектор каждого семейства создаётся", async () => {
    const env = await makeEnv();
    const ak = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind;
    const camEv = new Set((await env.ok("GET", "/kinds/camera")).events.map((e) => e.id));
    const xe = ak["x-events"] || {};
    for (const f of FAMILIES) {
      assert.ok(ak.enum.includes(f), `${f} — значение analyticsKind`);
      assert.ok(ak["x-enum-labels"] && ak["x-enum-labels"][f] && ak["x-enum-labels"][f].text, `${f} — подпись`);
    }
    Object.entries(xe).forEach(([a, evs]) => {
      assert.ok(ak.enum.includes(a), `x-events: ${a} — значение analyticsKind`);
      evs.forEach((e) => assert.ok(camEv.has(e), `x-events ${a}: ${e} — событие вида camera`));
    });
    assert.eq(xe.fireSmoke, ["fire", "smoke"], "дым и огонь — два события");
    assert.eq(xe.sceneChange, ["tamper"], "изменение сцены — tamper");
    for (const f of FAMILIES) {
      const d = await addDet(env, camU, `Семейство ${f}`, { detectorKind: "other", analyticsKind: f });
      assert.eq([d.properties.detectorKind, d.properties.analyticsKind], ["other", f], `${f}: детектор создан`);
    }
    return `семейств ${FAMILIES.length}, с событиями ${Object.values(xe).filter((e) => e.length).length}`;
  }, { needs: ["createUnits", "kind:det", "kind:camera", "prop:det.analyticsKind"], layer: "profile:vms.detector/1", since: "1.3" });

  test("analyticsKind: событие детектора семейства (с 0.40.0) — коды из x-events и other проходят, чужой код — 422 field eventId; match.detector пишет сервер", async () => {
    const env = await makeEnv();
    const ev = (deviceId, eventId) => env.call("POST", "/test/events", Object.assign({ type: "unit.event", deviceId, match: {} }, eventId ? { eventId } : {}));
    const fs = await addDet(env, camU, "Дым и огонь", { detectorKind: "other", analyticsKind: "fireSmoke" });
    for (const id of ["fire", "smoke", "other", null]) assert.status(await ev(fs.uid, id), 200, null, `fireSmoke: ${id || "без eventId"}`);
    const bad = await ev(fs.uid, "pose");
    assert.status(bad, 422, "VALIDATION_FAILED", "fireSmoke не поднимает pose");
    assert.eq(bad.body.field, "eventId", "field — eventId");
    const tr = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    assert.status(await ev(tr.uid, "fire"), 422, "VALIDATION_FAILED", "у трекера x-events нет — fire не проходит, как раньше");
    const mo = await addDet(env, camU, "Движение", { detectorKind: "motion", analyticsKind: undefined });
    assert.status(await ev(mo.uid, "fire"), 422, "VALIDATION_FAILED", "детектор не other — x-events не действует");
    const hm = await addDet(env, camU, "Тепловая карта", { detectorKind: "other", analyticsKind: "heatmap" });
    assert.status(await ev(hm.uid, null), 200, null, "heatmap: без eventId — other");
    assert.status(await ev(hm.uid, "fire"), 422, "VALIDATION_FAILED", "heatmap: пустая строка x-events — только other");
  }, { needs: ["createUnits", "kind:det", "kind:camera", "prop:det.analyticsKind", "testEvent"], layer: "profile:vms.detector/1", since: "1.3" });

  test("Поддетектор: под трекером и движением — создан, entity.created kind subdet; под другим видом — 422 NOT_SUPPORTED /parentId; abandoned только под трекером", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const n = await addDet(env, camU, "Нейро", { detectorKind: "other", analyticsKind: "neural" });
    const mo = await addDet(env, camU, "Движение", { detectorKind: "motion" });
    const lc = await addDet(env, camU, "Линия", { detectorKind: "linecross" });
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.created" && seen.push([m.kind, m.entityId]), [cam.id, t.uid]);
    await ApiTest.settle();
    const s = await addSub(env, t, "dwell", { timeSec: 20 }, "Долго");
    await ApiTest.settle();
    stop();
    assert.eq([s.kind, s.parentId, s.domainId, s.name, s.properties.subdetectorKind], ["subdet", t.uid, d1.id, "Долго", "dwell"], "поддетектор под трекером");
    assert.ok(seen.some(([k, id]) => k === "subdet" && id === s.uid), "entity.created с видом subdet");
    assert.eq((await kidsOf(env, t.uid)).map((x) => x.uid), [s.uid], "виден по parentId");
    await addSub(env, n, "enter");
    await addSub(env, mo, "exit");
    for (const host of [lc, await addDet(env, camU, "Обычный", { detectorKind: "other" })]) {
      const res = await create(env, sub(host, "enter"));
      assert.eq(res.failed.map((x) => [x.code, x.field, x.params.reason]), [["NOT_SUPPORTED", "/parentId", "noSubdetectors"]], `под ${host.properties.detectorKind}`);
    }
    assert.eq(await failedOf(env, sub(n, "abandoned", { timeSec: 30 })), [["NOT_SUPPORTED", P("subdetectorKind")]], "abandoned под нейросетевым");
    assert.eq(await failedOf(env, sub(mo, "abandoned", { timeSec: 30 })), [["NOT_SUPPORTED", P("subdetectorKind")]], "abandoned под движением");
    await addSub(env, t, "abandoned", { timeSec: 30 });
    // Родитель из той же строки POST /units судится по его свойствам
    const rows = await create(env, Object.assign(det(camU, "Новый трекер", { detectorKind: "other", analyticsKind: "tracker" }), { children: [{ kind: "subdet", name: "Сразу", properties: sub(t, "stop", { timeSec: 5 }).properties }] }));
    assert.eq(rows.failed.map((x) => [x.code, x.field]), [], "дочерняя строка под новым трекером");
    const bad = await create(env, Object.assign(det(camU, "Новая линия", { detectorKind: "linecross" }), { children: [{ kind: "subdet", properties: sub(t, "enter").properties }] }));
    assert.eq(bad.failed.map((x) => [x.code, x.field]), [["NOT_SUPPORTED", "/children/0/parentId"]], "и под новой линией — отказ");
  }, { needs: ["createUnits", "kind:det", "kind:subdet"] });

  // С 0.40.0 (vms.subdetector/1 1.1, пункт F223): контроль оператора принимает только dwell, enter, line; GET /units/{uid}/creatable
  // у детектора отдаёт схему вида subdet с subdetectorKind, суженным под этот детектор
  test("Поддетектор: контроль оператора (с 0.40.0) — dwell, enter, line созданы, другой вид — 422 NOT_SUPPORTED /properties/subdetectorKind; creatable сужает subdetectorKind", async () => {
    const env = await makeEnv();
    const oc = await addDet(env, camU, "Контроль оператора", { detectorKind: "other", analyticsKind: "operatorControl" });
    for (const k of ["dwell", "enter", "line"]) {
      const s = await addSub(env, oc, k, k === "dwell" ? { timeSec: 20 } : {});
      assert.eq([s.parentId, s.properties.subdetectorKind], [oc.uid, k], `${k} под контролем оператора`);
    }
    const res = await create(env, sub(oc, "stop", { timeSec: 5 }));
    assert.eq(res.failed.map((x) => [x.code, x.field]), [["NOT_SUPPORTED", P("subdetectorKind")]], "stop — отказ");
    const kindsUnder = async (u) => {
      const row = (await env.ok("GET", `/units/${u.uid}/creatable`)).items.find((x) => x.kind === "subdet") || {};
      return row.schema?.properties?.subdetectorKind?.enum;
    };
    assert.eq(await kindsUnder(oc), ["line", "enter", "dwell"], "creatable: только допустимые, в порядке схемы вида");
    const tr = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const mo = await addDet(env, camU, "Движение", { detectorKind: "motion" });
    const all = (await env.ok("GET", "/kinds/subdet")).schema.properties.subdetectorKind.enum;
    assert.eq(await kindsUnder(tr), all, "трекер — все виды");
    assert.eq(await kindsUnder(mo), all.filter((k) => k !== "abandoned"), "движение — все, кроме abandoned");
    const ne = await addDet(env, camU, "Нейро", { detectorKind: "other", analyticsKind: "neural" });
    assert.eq(await kindsUnder(ne), all.filter((k) => k !== "abandoned"), "нейросетевой трекер — все, кроме abandoned");
    const under = (await env.ok("GET", `/units/${cam.id}/creatable`)).items;
    assert.ok(under.every((x) => !("schema" in x)), "под камерой схему не сужают");
  }, { needs: ["createUnits", "getCreatable", "kind:det", "kind:subdet", "prop:det.analyticsKind"], layer: "profile:vms.subdetector/1", since: "1.1" });

  // С профиля vms.subdetector/1 1.2 (пункт F122): поддетекторы принимают номера, позы, СИЗ и штрихкод — все виды, кроме abandoned;
  // детекторы лиц — только line, enter, dwell. creatable сужает subdetectorKind под каждым
  test("Поддетектор: номера, позы, СИЗ, штрихкод и лица (с профиля 1.2) — созданы; у лиц только line, enter, dwell, другой вид — 422 NOT_SUPPORTED /properties/subdetectorKind; creatable сужает subdetectorKind", async () => {
    const env = await makeEnv();
    const kindsUnder = async (u) => {
      const row = (await env.ok("GET", `/units/${u.uid}/creatable`)).items.find((x) => x.kind === "subdet") || {};
      return row.schema?.properties?.subdetectorKind?.enum;
    };
    const all = (await env.ok("GET", "/kinds/subdet")).schema.properties.subdetectorKind.enum;
    const full = [["Номера", { detectorKind: "lpr" }], ["Позы", { detectorKind: "other", analyticsKind: "pose" }],
      ["СИЗ", { detectorKind: "other", analyticsKind: "ppe" }], ["Штрихкод", { detectorKind: "other", analyticsKind: "barcode" }]];
    for (const [name, p] of full) {
      const d = await addDet(env, camU, name, p);
      const s = await addSub(env, d, "stop", { timeSec: 5 });
      assert.eq([s.parentId, s.properties.subdetectorKind], [d.uid, "stop"], `stop под «${name}»`);
      assert.eq(await kindsUnder(d), all.filter((k) => k !== "abandoned"), `«${name}»: все виды, кроме abandoned`);
      assert.eq(await failedOf(env, sub(d, "abandoned", { timeSec: 30 })), [["NOT_SUPPORTED", P("subdetectorKind")]], `abandoned под «${name}»`);
    }
    for (const ak of ["faceTV", "faceVA", "faceVL"]) {
      const env2 = await makeEnv();
      // Выключен: на сервере набора уже есть детектор лиц, а виды лиц несовместимы (x-conflicts)
      const f = await addDet(env2, camU, "Лица", { detectorKind: "other", analyticsKind: ak, enabled: false });
      for (const k of ["line", "enter", "dwell"]) {
        const s = await addSub(env2, f, k, k === "dwell" ? { timeSec: 20 } : {});
        assert.eq([s.parentId, s.properties.subdetectorKind], [f.uid, k], `${k} под ${ak}`);
      }
      const res = await create(env2, sub(f, "exit"));
      assert.eq(res.failed.map((x) => [x.code, x.field]), [["NOT_SUPPORTED", P("subdetectorKind")]], `exit под ${ak} — отказ`);
      assert.eq(await kindsUnder(f), ["line", "enter", "dwell"], `creatable под ${ak}: только допустимые, в порядке схемы вида`);
    }
    const fight = await addDet(env, camU, "Драка", { detectorKind: "other", analyticsKind: "fight" });
    const res = await create(env, sub(fight, "enter"));
    assert.eq(res.failed.map((x) => [x.code, x.field, x.params.reason]), [["NOT_SUPPORTED", "/parentId", "noSubdetectors"]], "драка поддетекторов не принимает, как раньше");
    const row = (await env.ok("GET", `/units/${fight.uid}/creatable`)).items.find((x) => x.kind === "subdet");
    assert.eq(row && [row.allowed, row.reason], [false, "NOT_SUPPORTED"], "creatable под дракой: subdet — allowed false, NOT_SUPPORTED");
  }, { needs: ["createUnits", "getCreatable", "kind:det", "kind:subdet", "prop:det.analyticsKind"], layer: "profile:vms.subdetector/1", since: "1.2" });

  // С профиля vms.subdetector/1 1.3 (vms.detector/1 1.7, пункт F122): трекер людей (humanTracker, Human tracker VL в Axxon One) —
  // значение analyticsKind с подписью, событий сверх other нет; принимает все виды поддетектора, кроме abandoned
  test("Поддетектор: трекер людей (с 1.3) — значение analyticsKind humanTracker с подписью, x-events пуст; stop создан, abandoned — 422, creatable — все виды, кроме abandoned", async () => {
    const env = await makeEnv();
    const ak = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind;
    assert.ok(ak.enum.includes("humanTracker") && ak["x-enum-labels"]?.humanTracker?.text, "humanTracker — значение с подписью");
    assert.eq((ak["x-events"] || {}).humanTracker || [], [], "событий сверх other нет");
    const h = await addDet(env, camU, "Трекер людей", { detectorKind: "other", analyticsKind: "humanTracker" });
    const s = await addSub(env, h, "stop", { timeSec: 5 });
    assert.eq([s.parentId, s.properties.subdetectorKind], [h.uid, "stop"], "stop под трекером людей");
    assert.eq(await failedOf(env, sub(h, "abandoned", { timeSec: 30 })), [["NOT_SUPPORTED", P("subdetectorKind")]], "abandoned под трекером людей");
    const all = (await env.ok("GET", "/kinds/subdet")).schema.properties.subdetectorKind.enum;
    const row = (await env.ok("GET", `/units/${h.uid}/creatable`)).items.find((x) => x.kind === "subdet") || {};
    assert.eq(row.schema?.properties?.subdetectorKind?.enum, all.filter((k) => k !== "abandoned"), "creatable: все виды, кроме abandoned");
  }, { needs: ["createUnits", "getCreatable", "kind:det", "kind:subdet", "prop:det.analyticsKind"], layer: "profile:vms.subdetector/1", since: "1.3" });

  test("Поддетектор: вид родителя сменили после создания — поддетектор правится; правило родителя — только при создании и при subdetectorKind в правке", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const ab = await addSub(env, t, "abandoned", { timeSec: 30 }, "Сумка");
    const en = await addSub(env, t, "enter", {}, "Вход");
    // Старый клиент сменил вид: трекер стал движением, потом линией
    const m = await env.ok("PATCH", U(t.uid), { properties: { detectorKind: "motion" } }, v(t));
    const ab2 = await env.ok("PATCH", U(ab.uid), { properties: { timeSec: 45 } }, v(ab));
    assert.eq(ab2.properties.timeSec, 45, "abandoned под движением: правка прошла");
    await env.ok("PATCH", U(t.uid), { properties: { detectorKind: "linecross" } }, v(m));
    const en2 = await env.ok("PATCH", U(en.uid), { name: "Вход 2", properties: { enabled: false } }, v(en));
    assert.eq([en2.name, en2.properties.enabled], ["Вход 2", false], "под линией: имя и enabled правятся");
    field(await props(env, ab2, { subdetectorKind: "abandoned" }), "NOT_SUPPORTED", P("subdetectorKind"), "subdetectorKind в правке — правило родителя");
    field(await props(env, en2, { zone: { shape: "line", points: [[0.1, 0.1], [0.9, 0.9]] } }), "VALIDATION_FAILED", P("zone"), "правила формы — как раньше");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet"] });

  test("Поддетектор: геометрия по виду (line — line, a2a — rect/polygon и zoneTo, остальные — rect/polygon); speed min выше max — 422; subdetectorKind не меняется", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const line = { shape: "line", points: [[0.1, 0.1], [0.9, 0.9]] };
    assert.eq(await failedOf(env, sub(t, "line", { zone: { shape: "polygon", points: TRI } })), [["VALIDATION_FAILED", P("zone")]], "линия: нужна line");
    assert.eq(await failedOf(env, sub(t, "enter", { zone: line })), [["VALIDATION_FAILED", P("zone")]], "область: line нельзя");
    const shape = await create(env, sub(t, "enter", { zone: line }));
    assert.eq(shape.failed[0].params.reason, "shape", "reason shape");
    assert.eq(await failedOf(env, sub(t, "enter", { zone: { shape: "rect", points: [[0.1, 0.1], [0.2, 0.2], [0.3, 0.3]] } })), [["VALIDATION_FAILED", P("zone")]], "rect — две точки");
    assert.eq(await failedOf(env, sub(t, "a2a")), [["VALIDATION_FAILED", P("zoneTo")]], "a2a без zoneTo");
    assert.eq(await failedOf(env, sub(t, "enter", { zoneTo: { points: TRI } })), [["VALIDATION_FAILED", P("zoneTo")]], "zoneTo не у a2a");
    assert.eq(await failedOf(env, sub(t, "stop")), [["VALIDATION_FAILED", P("timeSec")]], "stop без времени");
    assert.eq(await failedOf(env, sub(t, "abandoned", { timeSec: 0 })), [["VALIDATION_FAILED", P("timeSec")]], "abandoned: 0 с");
    assert.eq(await failedOf(env, sub(t, "move", { speed: { min: 300, max: 100 } })), [["VALIDATION_FAILED", P("speed/min")]], "speed min выше max");
    const a2a = await addSub(env, t, "a2a", { zoneTo: { points: [[0.6, 0.6], [0.9, 0.6], [0.9, 0.9]] } });
    const ln = await addSub(env, t, "line", { direction: "ab" });
    const mv = await addSub(env, t, "move", { speed: { min: 10, max: 100 }, offset: { x: 5, y: 5 }, group: { count: 3, waitSec: 5 }, classes: ["car"], minObjects: 2 });
    assert.eq([a2a.properties.zoneTo.points.length, ln.properties.direction, mv.properties.speed], [3, "ab", { min: 10, max: 100 }], "верные сохранены");
    field(await props(env, mv, { speed: { min: 200 } }), "VALIDATION_FAILED", P("speed/min"), "правка: min выше сохранённого max");
    field(await props(env, ln, { zone: { shape: "polygon", points: TRI } }), "VALIDATION_FAILED", P("zone"), "правка: линия стала областью");
    field(await props(env, a2a, { zoneTo: null }), "VALIDATION_FAILED", P("zoneTo"), "правка: a2a без zoneTo");
    const kind = await props(env, mv, { subdetectorKind: "stop" });
    assert.status(kind, 422, "VALIDATION_FAILED", "subdetectorKind не меняется");
    const ren = await env.ok("PATCH", U(mv.uid), { name: "Новое имя", properties: { enabled: false, timeMode: "lt", timeSec: 7 } }, v(mv));
    assert.eq([ren.name, ren.properties.enabled, ren.properties.timeMode, ren.properties.timeSec], ["Новое имя", false, "lt", 7], "имя, enabled и время правятся");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet"] });

  /* ===== Свойства детектора и поддетектора (контракт 0.15.0) ===== */

  // prop:det.scanWindow и prop:subdet.lostObjectType в needs — знак, что сервер знает 0.15.0: без них тест пропускается
  test("Свойства детектора и поддетектора 0.15.0: без полей — как раньше; новые сохраняются; null снимает; frontEdge и шаг окна проверяются", async () => {
    const env = await makeEnv();
    const NEW = ["detectUnattendedObjects", "humanSize", "speedCalibArea", "cameraPosition", "similarSearch", "similarTrackSec", "minTriggers", "scanWindow"];
    const t = await addDet(env, camU, "Трекер 0.15", { detectorKind: "other", analyticsKind: "tracker", sensitivity: 60 });
    assert.eq(NEW.filter((n) => n in t.properties), [], "без полей — ключей нет");
    const good = { detectUnattendedObjects: false, humanSize: [0.05, 0.2], speedCalibArea: [[0.1, 0.6], [0.9, 0.6], [0.8, 0.9], [0.2, 0.9]], cameraPosition: "ceiling",
      similarSearch: true, similarTrackSec: 4, minTriggers: 4, scanWindow: { width: 640, height: 480, stepWidth: 320 } };
    const ok = await env.ok("PATCH", U(t.uid), { properties: good }, v(t));
    assert.eq(NEW.map((n) => ok.properties[n]), NEW.map((n) => good[n]), "сохранены");
    field(await props(env, ok, { cameraPosition: "floor" }), "VALIDATION_FAILED", P("cameraPosition"), "незнакомое положение");
    field(await props(env, ok, { speedCalibArea: good.speedCalibArea.slice(0, 3) }), "VALIDATION_FAILED", P("speedCalibArea"), "три точки");
    field(await props(env, ok, { minTriggers: 1 }), "VALIDATION_FAILED", P("minTriggers"), "меньше двух");
    const step = await props(env, ok, { scanWindow: { width: 100, height: 100, stepWidth: null, stepHeight: 200 } });
    field(step, "VALIDATION_FAILED", P("scanWindow/stepHeight"), "шаг выше окна");
    assert.eq(step.body.params.reason, "stepAboveWindow", "reason шага");
    // Зоны: ломаная, название, передняя сторона, пересечение границы
    const poly = { shape: "polyline", points: [[0.1, 0.5], [0.4, 0.4], [0.7, 0.6], [0.9, 0.5]], name: "Забор" };
    const zoned = await env.ok("PATCH", U(ok.uid), { properties: { zone: poly, direction: "ab", extraZones: [{ type: "in", points: TRI, name: "Касса", description: "У входа", frontEdge: 2, crossing: "in" }] } }, v(ok));
    assert.eq([zoned.properties.zone, zoned.properties.extraZones[0].frontEdge, zoned.properties.extraZones[0].crossing], [poly, 2, "in"], "ломаная и свойства зоны сохранены");
    const fe = await props(env, zoned, { extraZones: [{ type: "in", points: TRI, frontEdge: 3 }] });
    field(fe, "VALIDATION_FAILED", P("extraZones/0/frontEdge"), "сторона за числом точек");
    assert.eq(fe.body.params.reason, "frontEdge", "reason frontEdge");
    field(await props(env, zoned, { zone: { shape: "polygon", points: TRI, frontEdge: 5 } }), "VALIDATION_FAILED", P("zone/frontEdge"), "и у zone");
    const long = { shape: "polyline", points: Array.from({ length: 65 }, (_, i) => [i / 100, 0.5]) };
    field(await props(env, zoned, { zone: long }), "VALIDATION_FAILED", P("zone"), "ломаная из 65 точек");
    const gone = await env.ok("PATCH", U(zoned.uid), { properties: Object.fromEntries(NEW.map((n) => [n, null])) }, v(zoned));
    assert.eq(NEW.filter((n) => n in gone.properties), [], "null снимает");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "prop:det.scanWindow"] });

  // Профиль vms.detector/1 1.4, пункт C1: параметры детектора по семействам. prop:det.objectSpeed в needs — знак, что сервер знает 1.4
  test("Параметры детектора по семействам (1.4): без полей — как раньше; новые сохраняются; пределы и min выше max — 422; null снимает", async () => {
    const env = await makeEnv();
    const NEW = ["alarmEndSec", "analysisFps", "frameWidth", "abandonedSensitivity", "objectSpeed"];
    const t = await addDet(env, camU, "Трекер 1.4", { detectorKind: "other", analyticsKind: "tracker", sensitivity: 60 });
    assert.eq(NEW.filter((n) => n in t.properties), [], "без полей — ключей нет");
    const good = { alarmEndSec: 30, analysisFps: 6.5, frameWidth: 640, abandonedSensitivity: 20, objectSpeed: { min: 10, max: 200 } };
    const ok = await env.ok("PATCH", U(t.uid), { properties: good }, v(t));
    assert.eq(NEW.map((n) => ok.properties[n]), NEW.map((n) => good[n]), "сохранены");
    field(await props(env, ok, { alarmEndSec: 601 }), "VALIDATION_FAILED", P("alarmEndSec"), "задержка больше 600");
    field(await props(env, ok, { analysisFps: 0 }), "VALIDATION_FAILED", P("analysisFps"), "0 кадров");
    field(await props(env, ok, { frameWidth: 800 }), "VALIDATION_FAILED", P("frameWidth"), "ширина вне перечня");
    field(await props(env, ok, { abandonedSensitivity: 0 }), "VALIDATION_FAILED", P("abandonedSensitivity"), "чувствительность 0");
    field(await props(env, ok, { objectSpeed: { max: 501 } }), "VALIDATION_FAILED", P("objectSpeed/max"), "скорость выше 500");
    const sp = await props(env, ok, { objectSpeed: { min: 300, max: 100 } });
    field(sp, "VALIDATION_FAILED", P("objectSpeed/min"), "min выше max");
    assert.eq(sp.body.params.reason, "minAboveMax", "reason скорости");
    const gone = await env.ok("PATCH", U(ok.uid), { properties: Object.fromEntries(NEW.map((n) => [n, null])) }, v(ok));
    assert.eq(NEW.filter((n) => n in gone.properties), [], "null снимает");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "prop:det.objectSpeed"], layer: "profile:vms.detector/1", since: "1.4" });

  // Профиль vms.detector/1 1.5, пункт C17: checkLists и lists. kind:facelist в needs — знак, что система объявила списки
  test("Списки лиц и номеров у детектора (1.5): детектор лиц — списки лиц, номеров — списки номеров; другой вид, чужой uid, другое семейство — 422; список удалён — uid уходит", async () => {
    const env = await makeEnv();
    const [f1, f2] = await env.pages("/units?kind=facelist&limit=100");
    const [p1] = await env.pages("/units?kind=platelist&limit=100");
    const L = (n) => `/properties/lists/${n}`;
    // Выключенные: включённый детектор лиц того же сервера ответил бы 409 BUSY
    const face = await addDet(env, camU, "Лица со списками", { detectorKind: "other", analyticsKind: "faceVA", enabled: false });
    assert.eq(["lists", "checkLists"].filter((n) => n in face.properties), [], "без полей — ключей нет");
    const ok = await env.ok("PATCH", U(face.uid), { properties: { checkLists: true, lists: [f1.uid, f2.uid] } }, v(face));
    assert.eq([ok.properties.checkLists, ok.properties.lists], [true, [f1.uid, f2.uid]], "сохранены");
    const wrong = await props(env, ok, { lists: [f1.uid, p1.uid] });
    field(wrong, "VALIDATION_FAILED", L(1), "список номеров у детектора лиц");
    assert.eq([wrong.body.params.reason, wrong.body.params.kind], ["wrongKind", "facelist"], "reason и ожидаемый вид");
    const ghost = await props(env, ok, { lists: ["00000000-0000-4000-8000-000000000000"] });
    field(ghost, "VALIDATION_FAILED", L(0), "нет такого uid");
    assert.eq(ghost.body.params.reason, "unknownList", "reason неизвестного списка");
    field(await props(env, ok, { lists: [cam.id] }), "VALIDATION_FAILED", L(0), "uid камеры вместо списка");
    assert.eq(await failedOf(env, det(camU, "Новый с чужим списком", { detectorKind: "other", analyticsKind: "faceVL", enabled: false, lists: [p1.uid] })), [["VALIDATION_FAILED", L(0)]], "и при создании");
    // Номера
    const lpr = await addDet(env, camU, "Номера со списками", { detectorKind: "lpr", sensitivity: 10, checkLists: true, lists: [p1.uid] });
    assert.eq(lpr.properties.lists, [p1.uid], "детектор номеров: список номеров");
    field(await props(env, lpr, { lists: [f1.uid] }), "VALIDATION_FAILED", L(0), "список лиц у детектора номеров");
    // Другие семейства списков не имеют
    const mo = await addDet(env, camU, "Движение без списков", { detectorKind: "motion", sensitivity: 10 });
    field(await props(env, mo, { lists: [f1.uid] }), "VALIDATION_FAILED", P("lists"), "детектор движения со списком");
    const fam = await props(env, mo, { checkLists: true });
    field(fam, "VALIDATION_FAILED", P("checkLists"), "детектор движения проверяет по спискам");
    assert.eq(fam.body.params.reason, "notFamily", "reason семейства");
    const off = await env.ok("PATCH", U(mo.uid), { properties: { checkLists: false } }, v(mo));
    assert.eq(off.properties.checkLists, false, "checkLists: false — у любого семейства");
    // checkLists без lists — все списки своего вида: не ошибка
    const all = await addDet(env, camU, "Все списки", { detectorKind: "lpr", sensitivity: 10, checkLists: true });
    assert.eq([all.properties.checkLists, "lists" in all.properties], [true, false], "checkLists: true без lists — сохранено");
    const empty = await env.ok("PATCH", U(all.uid), { properties: { lists: [] } }, v(all));
    assert.eq([empty.properties.checkLists, empty.properties.lists], [true, []], "пустой lists — не ошибка");
    // Смена семейства (старый клиент шлёт detectorKind и analyticsKind: null) не отказывает; хранимые списки остаются как есть
    const moved = await env.ok("PATCH", U(ok.uid), { properties: { detectorKind: "motion", analyticsKind: null } }, v(ok));
    assert.eq([moved.properties.detectorKind, moved.properties.lists], ["motion", [f1.uid, f2.uid]], "семейство сменено, lists на месте");
    await env.ok("PATCH", U(ok.uid), { properties: { detectorKind: "other", analyticsKind: "faceVA" } }, v(moved));
    // Список удалён: uid уходит из lists, как любая ссылка x-ref. Консоль списки не удаляет: стенд на время даёт виду delete
    const dropList = async (name, list) => {
      const kind = await env.ok("GET", `/kinds/${name}`);
      assert.status(await env.call("PUT", `/test/kinds/${name}`, Object.assign({}, kind, { capabilities: ["delete"] })), 200, null, "стенд дал виду delete");
      const del = await env.call("DELETE", U(list.uid), undefined, v(list));
      assert.ok([200, 202, 204].includes(del.status), "список удалён: " + del.status);
      assert.status(await env.call("PUT", `/test/kinds/${name}`, kind), 200, null, "стенд вернул описание вида");
      await ApiTest.settle();
    };
    await dropList("facelist", f1);
    assert.eq((await get(env, face.uid)).properties.lists, [f2.uid], "uid удалённого списка снят из lists");
    // Сужение до одного списка, и его удалили: пустой lists значил бы «все списки» — checkLists снимается, детектор не переходит на все
    const narrow = await env.ok("PATCH", U(lpr.uid), { properties: { checkLists: true, lists: [p1.uid] } }, v(await get(env, lpr.uid)));
    assert.eq([narrow.properties.checkLists, narrow.properties.lists], [true, [p1.uid]], "сужено до одного списка");
    await dropList("platelist", p1);
    const after = (await get(env, lpr.uid)).properties;
    assert.eq([after.checkLists, after.lists], [false, []], "выбранный список удалён: lists пуст, checkLists снят");
    // Без сужения (checkLists без lists) удаление списка детектор не меняет
    assert.eq([(await get(env, all.uid)).properties.checkLists], [true], "детектор без lists: checkLists остался");
    const cleared = await env.ok("PATCH", U(face.uid), { properties: { checkLists: null, lists: null } }, v(await get(env, face.uid)));
    assert.eq(["lists", "checkLists"].filter((n) => n in cleared.properties), [], "null снимает");
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "kind:det", "kind:facelist", "kind:platelist", "prop:det.lists"], layer: "profile:vms.detector/1", since: "1.5" });
  // Профиль vms.detector/1 1.6, замечания det-760 и det-761: трекер для поддетектора «Оставленный предмет». prop:det.longTimeIdleSec в needs — знак, что сервер знает 1.6
  test("Трекер для оставленных предметов (1.6): без полей — как раньше; новые сохраняются; время покоя вне 15–1800 — 422; null снимает", async () => {
    const env = await makeEnv();
    const NEW = ["autoSensitivity", "longTimeUnattended", "longTimeIdleSec"];
    const t = await addDet(env, camU, "Трекер 1.6", { detectorKind: "other", analyticsKind: "tracker" });
    assert.eq(NEW.filter((n) => n in t.properties), [], "без полей — ключей нет");
    const good = { autoSensitivity: true, longTimeUnattended: true, longTimeIdleSec: 120 };
    const ok = await env.ok("PATCH", U(t.uid), { properties: good }, v(t));
    assert.eq(NEW.map((n) => ok.properties[n]), NEW.map((n) => good[n]), "сохранены");
    field(await props(env, ok, { longTimeIdleSec: 14 }), "VALIDATION_FAILED", P("longTimeIdleSec"), "время покоя меньше 15");
    field(await props(env, ok, { longTimeIdleSec: 1801 }), "VALIDATION_FAILED", P("longTimeIdleSec"), "время покоя больше 1800");
    field(await props(env, ok, { autoSensitivity: "да" }), "VALIDATION_FAILED", P("autoSensitivity"), "не логическое");
    const gone = await env.ok("PATCH", U(ok.uid), { properties: Object.fromEntries(NEW.map((n) => [n, null])) }, v(ok));
    assert.eq(NEW.filter((n) => n in gone.properties), [], "null снимает");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "prop:det.longTimeIdleSec"], layer: "profile:vms.detector/1", since: "1.6" });

  // Контракт 0.42.0: GET /units/{uid}/entries. Необязательный путь: система без listUnitEntries читает properties.entries, как в 0.41.0
  test("Записи списков лиц и номеров (0.42.0): страницы по offset и по cursor, total, q, ids, entryCount; отказы", async () => {
    const env = await makeEnv();
    const lists = await env.pages("/units?kind=facelist,platelist&limit=100");
    const faces = lists.find((l) => l.name === "Сотрудники"), plates = lists.find((l) => l.name === "Автопарк");
    const E = (l, qs) => `/units/${l.uid}/entries${qs ? "?" + qs : ""}`;
    // Страницы по offset: total — всех записей списка, offset — индекс первой записи страницы
    const all = (await get(env, faces.uid)).properties.entries;
    const p0 = await env.ok("GET", E(faces, "limit=100"));
    assert.eq([p0.items.length, p0.total, p0.offset, typeof p0.nextCursor], [100, 240, 0, "string"], "первая страница");
    const p2 = await env.ok("GET", E(faces, "limit=100&offset=200"));
    assert.eq([p2.items.length, p2.total, p2.offset, "nextCursor" in p2], [40, 240, 200, false], "последняя страница: 40 записей, курсора нет");
    assert.eq(p2.items, all.slice(200), "записи страницы — те же, что в properties.entries");
    const dflt = await env.ok("GET", E(faces));
    assert.eq([dflt.items.length, dflt.offset], [200, 0], "limit по умолчанию 200");
    const past = await env.ok("GET", E(faces, "offset=5000"));
    assert.eq([past.items, past.total, past.offset], [[], 240, 5000], "смещение за концом — пустые items, не ошибка");
    // Обход по cursor даёт те же записи, что обход по offset
    const byCursor = [];
    let page = await env.ok("GET", E(faces, "limit=70"));
    for (let n = 0; n < 10; n++) {
      byCursor.push(...page.items);
      if (!page.nextCursor) break;
      page = await env.ok("GET", E(faces, `limit=70&cursor=${encodeURIComponent(page.nextCursor)}`));
    }
    const byOffset = [];
    for (let o = 0; o < 240; o += 70) byOffset.push(...(await env.ok("GET", E(faces, `limit=70&offset=${o}`))).items);
    assert.eq([byCursor.length, byCursor], [240, byOffset], "обход по cursor равен обходу по offset");
    assert.eq(new Set(byCursor.map((x) => x.id)).size, 240, "id записей не повторяются");
    // Поиск лиц: имя без учёта регистра, id целиком
    const first = all[0];
    const up = await env.ok("GET", E(faces, `q=${encodeURIComponent(first.name.toUpperCase())}&limit=1000`));
    const lo = await env.ok("GET", E(faces, `q=${encodeURIComponent(first.name.toLowerCase())}&limit=1000`));
    const want = all.filter((x) => x.name.toLowerCase().includes(first.name.toLowerCase()));
    assert.eq([up.items.map((x) => x.id), lo.total], [want.map((x) => x.id), want.length], "q: регистр не важен");
    assert.eq((await env.ok("GET", E(faces, "q=f-0102"))).items.map((x) => x.id), ["f-0102"], "q равен id");
    assert.eq((await env.ok("GET", E(faces, "q=f-010"))).total, 0, "часть id — не совпадение");
    const sp = await env.ok("GET", E(faces, "q=%20%20"));
    assert.eq(sp.total, 240, "q из пробелов — без отбора");
    const miss = await env.ok("GET", E(faces, "q=%D0%AF%D0%AF%D0%AF%D0%AF"));
    assert.eq([miss.items, miss.total, miss.offset], [[], 0, 0], "ничего не нашлось");
    const sub = await env.ok("GET", E(faces, `q=${encodeURIComponent(first.name.toLowerCase())}&limit=1&offset=${want.length - 1}`));
    assert.eq([sub.total, sub.offset, sub.items.map((x) => x.id)], [want.length, want.length - 1, [want[want.length - 1].id]], "offset считают в отобранном наборе");
    // Номера: кириллица и латиница, пробелы и дефисы
    const pl = (await get(env, plates.uid)).properties.entries;
    assert.eq((await env.ok("GET", E(plates))).total, 120, "в списке номеров 120 записей");
    const norm = (v) => String(v).replace(/[\s-]+/g, "").toUpperCase().replace(/[АВЕКМНОРСТУХ]/g, (c) => "ABEKMHOPCTYX"["АВЕКМНОРСТУХ".indexOf(c)]);
    const wantP = pl.filter((x) => norm(x.plate).includes("A123BC")).map((x) => x.id);
    assert.ok(wantP.includes("p-0101"), "ожидание: А123ВС77 подходит");
    for (const qq of ["A123BC", "а123вс", "a 123-bc", "А123ВС 77", "a123bc77"]) {
      const r = await env.ok("GET", E(plates, `q=${encodeURIComponent(qq)}&limit=1000`));
      const wantQ = pl.filter((x) => norm(x.plate).includes(norm(qq))).map((x) => x.id);
      assert.eq([r.items.map((x) => x.id), r.total], [wantQ, wantQ.length], `номер по q «${qq}»`);
      assert.ok(r.items.some((x) => x.id === "p-0101"), `«${qq}» находит p-0101`);
      assert.eq(r.items.find((x) => x.id === "p-0101").plate, "А123ВС77", "plate записи без изменений");
    }
    assert.eq("plate" in (await env.ok("GET", E(faces, "limit=1"))).items[0], false, "у списка лиц plate нет");
    assert.eq((await env.ok("GET", E(faces, "q=A123BC"))).total, 0, "у списка лиц номер не ищут");
    // ids: в порядке списка, неизвестные пропущены
    const ids = await env.ok("GET", E(faces, "ids=f-0103,f-0101,нет-такой"));
    assert.eq([ids.items.map((x) => x.id), ids.total], [["f-0101", "f-0103"], 2], "ids: только названные, в порядке списка");
    const tooMany = await env.call("GET", E(faces, "ids=" + Array.from({ length: 201 }, (_, i) => "x" + i).join(",")));
    assert.status(tooMany, 422, "VALIDATION_FAILED");
    assert.eq(tooMany.body.field, "ids", "field ids");
    assert.eq((await env.ok("GET", E(faces, "ids=" + all.slice(0, 200).map((x) => x.id).join(",") + "&limit=1000"))).total, 200, "200 id — можно");
    // Отказы
    const both = await env.call("GET", E(faces, `limit=10&offset=10&cursor=${encodeURIComponent(p0.nextCursor)}`));
    assert.status(both, 422, "VALIDATION_FAILED");
    assert.eq([both.body.field, both.body.params.reason], ["offset", "withCursor"], "offset вместе с cursor");
    assert.status(await env.call("GET", E(faces, "cursor=чужой")), 422, "INVALID_CURSOR");
    assert.status(await env.call("GET", E(faces, `limit=100&q=zzz&cursor=${encodeURIComponent(p0.nextCursor)}`)), 422, "INVALID_CURSOR");
    assert.status(await env.call("GET", E(faces, "limit=0")), 422, "VALIDATION_FAILED");
    assert.status(await env.call("GET", E(faces, "offset=-1")), 422, "VALIDATION_FAILED");
    const other = await env.call("GET", `/units/${cam.id}/entries`);
    assert.status(other, 422, "NOT_SUPPORTED");
    assert.eq(other.body.field, "/kind", "field /kind у камеры");
    assert.status(await env.call("GET", "/units/00000000-0000-4000-8000-000000000000/entries"), 404, "NOT_FOUND");
    // entryCount равен total без q
    for (const l of lists) {
      const u = await get(env, l.uid), n = (await env.ok("GET", E(l))).total;
      assert.eq([u.properties.entryCount, u.properties.entryCount === (u.properties.entries || []).length], [n, true], `entryCount «${l.name}» равен total`);
    }
    assert.eq(lists.map((l) => l.properties.entryCount), lists.map((l) => (l.properties.entries || []).length), "entryCount и в перечне /units");
  }, { needs: ["listUnitEntries", "kind:facelist", "kind:platelist"] });

  // Контракт 0.43.0 (пробел F125): схема объекта детектора по семейству — чужие поля x-hidden, группы, x-ui-manual.
  // x-ui-manual — отметка для интерфейса: детектор без такого поля создаётся и правится, как раньше
  test("Схема объекта детектора по семейству (0.43.0): чужие поля скрыты, группы и подсказки, x-ui-manual без отказа", async () => {
    const env = await makeEnv();
    const kd = await env.ok("GET", "/kinds/det");
    if (!kd.schemaPerUnit) return;
    assert.ok(!kd.schema.required || !kd.schema.required.includes("humanSize"), "схема вида не требует humanSize");
    const m = await addDet(env, camU, "Движение F125", { detectorKind: "motion", sensitivity: 10 });
    const sm = await env.ok("GET", U(m.uid) + "/schema");
    assert.ok(!sm.allOf && !sm.if, "схема объекта — без allOf и if");
    assert.eq([!!sm.properties.plateWidth["x-hidden"], !!sm.properties.crowdMin["x-hidden"], !!sm.properties.sensitivity["x-hidden"]], [true, true, false], "у движения скрыты поля номеров и скопления");
    assert.ok(sm.properties.sensitivity["x-ui-group"] && sm.properties.sensitivity["x-ui-group"].text && typeof sm.properties.sensitivity["x-ui-order"] === "number", "у поля группа и порядок");
    const c = await addDet(env, camU, "Скопление F125", { detectorKind: "crowd", crowdMin: 5 });
    const sc = await env.ok("GET", U(c.uid) + "/schema");
    assert.eq([sc.properties.humanSize["x-ui-manual"], !!sc.properties.humanSize["x-hidden"], !!sm.properties.humanSize["x-ui-manual"]], [true, false, false], "humanSize — вручную у скопления, не у движения");
    const p = await env.ok("PATCH", U(c.uid), { properties: { crowdMin: 6 } }, v(c));
    assert.eq(p.properties.crowdMin, 6, "правка без humanSize — без отказа");
  }, { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:camera", "kind:det", "prop:det.humanSize", "prop:det.crowdMin", "prop:det.plateWidth"], layer: "profile:vms.detector/1" });

  // С профиля vms.detector/1 1.8 (пункт F121): счётчик посетителей — секторы zone (область 1) и zoneTo (область 2),
  // счёт людей в помещении; события visitor.in, visitor.out, indoor.over из x-events
  test("Счётчик посетителей (1.8): секторы zone и zoneTo, счёт людей в помещении; у другого семейства — 422 notCounter, зона линией — 422 shape; события входа и выхода", async () => {
    const env = await makeEnv();
    const ak = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind;
    assert.ok(ak.enum.includes("visitorsCounter") && ak["x-enum-labels"].visitorsCounter.text, "visitorsCounter — значение с подписью");
    assert.eq(ak["x-events"].visitorsCounter, ["visitor.in", "visitor.out", "indoor.over"], "x-events: вход, выход, порог");
    const camEv = new Set((await env.ok("GET", "/kinds/camera")).events.map((e) => e.id));
    ["visitor.in", "visitor.out", "indoor.over"].forEach((e) => assert.ok(camEv.has(e), `${e} — событие вида camera`));
    const a = { shape: "polygon", points: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.5], [0.2, 0.5]] }, b = { points: [[0.2, 0.5], [0.8, 0.5], [0.8, 0.8], [0.2, 0.8]] };
    const vc = await addDet(env, camU, "Счётчик", { detectorKind: "other", analyticsKind: "visitorsCounter", zone: a, zoneTo: b, indoorCount: true, indoorMax: 50, indoorStart: 3 });
    assert.eq([vc.properties.zoneTo, vc.properties.indoorCount, vc.properties.indoorMax, vc.properties.indoorStart], [b, true, 50, 3], "создан с секторами и счётом");
    // Смена секторов местами — обмен точками
    const sw = await env.ok("PATCH", U(vc.uid), { properties: { zone: { shape: "polygon", points: b.points }, zoneTo: { points: a.points } } }, v(vc));
    assert.eq([sw.properties.zone.points, sw.properties.zoneTo.points], [b.points, a.points], "секторы поменялись местами");
    const line = await props(env, sw, { zone: { shape: "line", points: [[0.1, 0.5], [0.9, 0.5]] } });
    field(line, "VALIDATION_FAILED", P("zone"), "зона счётчика линией");
    assert.eq(line.body.params.reason, "shape", "reason: shape");
    field(await props(env, sw, { zoneTo: { points: [[0, 0], [1, 1]] } }), "VALIDATION_FAILED", P("zoneTo/points"), "две точки — отказ схемы", 422);
    field(await props(env, sw, { indoorMax: 100001 }), "VALIDATION_FAILED", P("indoorMax"), "порог выше 100000 — отказ схемы");
    // Другое семейство
    const mo = await addDet(env, camU, "Движение без секторов", { detectorKind: "motion", sensitivity: 10 });
    for (const [name, val] of [["zoneTo", b], ["indoorCount", true], ["indoorMax", 10], ["indoorStart", 0]]) {
      const r = await props(env, mo, { [name]: val });
      field(r, "VALIDATION_FAILED", P(name), `${name} у детектора движения`);
      assert.eq(r.body.params.reason, "notCounter", `${name}: reason notCounter`);
    }
    assert.eq(await failedOf(env, det(camU, "Трекер с сектором", { detectorKind: "other", analyticsKind: "tracker", zoneTo: b })), [["VALIDATION_FAILED", P("zoneTo")]], "и при создании");
    // Смена семейства хранимые секторы не трогает
    const moved = await env.ok("PATCH", U(sw.uid), { properties: { analyticsKind: "queue" } }, v(sw));
    assert.eq(moved.properties.zoneTo, { points: a.points }, "семейство сменено, zoneTo на месте");
    // События входа, выхода и порога; чужой код — 422
    const vc2 = await addDet(env, camU, "Счётчик 2", { detectorKind: "other", analyticsKind: "visitorsCounter" });
    for (const id of ["visitor.in", "visitor.out", "indoor.over", "other"]) assert.status(await env.call("POST", "/test/events", { type: "unit.event", deviceId: vc2.uid, eventId: id, match: {} }), 200, null, id);
    assert.status(await env.call("POST", "/test/events", { type: "unit.event", deviceId: vc2.uid, eventId: "fire", match: {} }), 422, "VALIDATION_FAILED", "fire у счётчика — отказ");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:det.zoneTo", "testEvent"], layer: "profile:vms.detector/1", since: "1.8" });

  // С профиля vms.detector/1 1.15 (пробелы F239, F207, F150): счётчик людей — прямоугольник с секторами peopleZone;
  // детектор уровня воды — шкала и линии waterGauge. Только у своего семейства; смена семейства хранимое не трогает
  test("Счётчик людей и уровень воды (1.15): peopleZone и waterGauge; у другого семейства — 422 notPeopleCounter и notWater; пустой прямоугольник — emptyRect, равные лучи — sameRays; границы шкалы — minAboveMax, видимые границы — visibleAboveMax", async () => {
    const env = await makeEnv();
    const ak = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind;
    assert.ok(ak.enum.includes("peopleCounter") && ak["x-enum-labels"].peopleCounter.text, "peopleCounter — значение с подписью");
    assert.eq(ak["x-events"].peopleCounter, ["visitor.in", "visitor.out"], "x-events: вход и выход");
    const pz = { rect: [[0.3, 0.6], [0.62, 0.97]], entryDeg: [270, 90] };
    const pc = await addDet(env, camU, "Счётчик людей", { detectorKind: "other", analyticsKind: "peopleCounter", peopleZone: pz });
    assert.eq(pc.properties.peopleZone, pz, "создан с прямоугольником и секторами");
    const turned = await env.ok("PATCH", U(pc.uid), { properties: { peopleZone: { rect: pz.rect, entryDeg: [300, 60] } } }, v(pc));
    assert.eq(turned.properties.peopleZone.entryDeg, [300, 60], "лучи повёрнуты");
    const flat = await props(env, turned, { peopleZone: { rect: [[0.3, 0.6], [0.3, 0.9]], entryDeg: [0, 180] } });
    field(flat, "VALIDATION_FAILED", P("peopleZone"), "прямоугольник без ширины");
    assert.eq(flat.body.params.reason, "emptyRect", "reason: emptyRect");
    field(await props(env, turned, { peopleZone: { rect: pz.rect, entryDeg: [360, 0] } }), "VALIDATION_FAILED", P("peopleZone/entryDeg/0"), "угол 360 — отказ схемы");
    const same = await props(env, turned, { peopleZone: { rect: pz.rect, entryDeg: [90, 90] } });
    field(same, "VALIDATION_FAILED", P("peopleZone/entryDeg"), "равные лучи");
    assert.eq(same.body.params.reason, "sameRays", "reason: sameRays");
    const wg = { scale: [[0.8, 0.26], [0.84, 0.26], [0.84, 0.62], [0.8, 0.62]], eventLine: [[0.72, 0.34], [0.92, 0.34]], warningLine: [[0.72, 0.47], [0.92, 0.47]], max: 20, min: 0, step: 1, visibleMin: 0, visibleMax: 1 };
    const wl = await addDet(env, camU, "Уровень воды", { detectorKind: "other", analyticsKind: "waterLevel", waterGauge: wg });
    assert.eq(wl.properties.waterGauge, wg, "создан со шкалой и линиями");
    const lo = await props(env, wl, { waterGauge: Object.assign({}, wg, { min: 30 }) });
    field(lo, "VALIDATION_FAILED", P("waterGauge/min"), "наименьшее выше наибольшего");
    assert.eq(lo.body.params.reason, "minAboveMax", "reason: minAboveMax");
    const vis = await props(env, wl, { waterGauge: Object.assign({}, wg, { visibleMin: 5, visibleMax: 1 }) });
    field(vis, "VALIDATION_FAILED", P("waterGauge/visibleMin"), "видимый низ выше видимого верха");
    assert.eq(vis.body.params.reason, "visibleAboveMax", "reason: visibleAboveMax");
    field(await props(env, wl, { waterGauge: Object.assign({}, wg, { scale: wg.scale.slice(0, 3) }) }), "VALIDATION_FAILED", P("waterGauge/scale"), "три угла шкалы — отказ схемы");
    // Другое семейство
    const mo = await addDet(env, camU, "Движение без шкалы", { detectorKind: "motion", sensitivity: 10 });
    for (const [name, val, why] of [["peopleZone", pz, "notPeopleCounter"], ["waterGauge", wg, "notWater"]]) {
      const r = await props(env, mo, { [name]: val });
      field(r, "VALIDATION_FAILED", P(name), `${name} у детектора движения`);
      assert.eq(r.body.params.reason, why, `${name}: reason ${why}`);
    }
    // Смена семейства хранимое не трогает
    const moved = await env.ok("PATCH", U(turned.uid), { properties: { analyticsKind: "queue" } }, v(turned));
    assert.eq(moved.properties.peopleZone.entryDeg, [300, 60], "семейство сменено, peopleZone на месте");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:det.analyticsKind", "prop:det.peopleZone", "prop:det.waterGauge"], layer: "profile:vms.detector/1", since: "1.15" });

  // С профиля vms.detector/1 1.9 (пробел CX2): файл нейросети. neuralNet — у нейросетевого трекера, neuralFilter — у трекера объектов.
  // Файлы и проверка пути — команды вида server neural.listModels и neural.checkModel (профиль vms.server/1 1.4)
  test("Файл нейросети (1.9): neuralNet и neuralFilter; список и проверка файлов — команды сервера; отказы — нейрофильтр без файла, файл и процессор, сервер Windows", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/det");
    const nn = kind.schema.properties.neuralNet.properties, nf = kind.schema.properties.neuralFilter.properties;
    assert.eq([nn.standard.enum.slice(0, 4), nn.processor.enum, nf.enabled.type], [["person", "personTop", "vehicle", "personVehicle"], ["cpu", "gpu", "npu"], "boolean"], "схема вида");
    const servers = await env.list("/units?kind=server");
    const linux = servers.find((s) => s.status.link === "online" && s.properties.os !== "windows" && s.properties.allocated !== false);
    const windows = servers.find((s) => s.properties.os === "windows" && s.status.link === "online");
    const call = (u, a, params) => env.call("POST", `/units/${u.uid}/actions/${a}`, { params: params || {} });
    // Перечень и проверка пути
    const list = await call(linux, "neural.listModels");
    assert.status(list, 200, null, "neural.listModels");
    const files = list.body.result.items;
    assert.ok(files.length >= 3 && files.every((f) => f.path && f.name && f.size > 0 && f.modifiedAt), "файлы с путём, именем, размером и датой");
    assert.eq(files.map((f) => f.name), files.map((f) => f.name).sort((a, b) => a.localeCompare(b)), "по имени");
    const both = files.find((f) => f.processors && f.processors.includes("cpu") && f.processors.includes("gpu"));
    const gpuOnly = files.find((f) => f.processors && !f.processors.includes("cpu"));
    assert.ok(both && gpuOnly, "в перечне есть файл на CPU и GPU и файл без CPU");
    const check = await call(linux, "neural.checkModel", { path: gpuOnly.path });
    assert.status(check, 200, null, "neural.checkModel");
    assert.eq(check.body.result, gpuOnly, "то же описание файла, что в перечне");
    let bad = await call(linux, "neural.checkModel", { path: "/models/missing.ann" });
    field(bad, "VALIDATION_FAILED", "/params/path", "файла нет");
    assert.eq(bad.body.params.reason, "notFound", "reason notFound");
    bad = await call(linux, "neural.checkModel", { path: "/models/model.onnx" });
    field(bad, "VALIDATION_FAILED", "/params/path", "не *.ann");
    assert.eq(bad.body.params.reason, "badFormat", "reason badFormat");
    // Нейросетевой трекер: стандартная нейросеть, свой файл, процессор
    const net = await addDet(env, camU, "Нейросеть", { detectorKind: "other", analyticsKind: "neural", neuralNet: { standard: "personTop", processor: "gpu" } });
    assert.eq(net.properties.neuralNet, { standard: "personTop", processor: "gpu" }, "создан со стандартной нейросетью");
    let r = await props(env, net, { neuralNet: { file: gpuOnly.path } });
    assert.status(r, 200, null, "свой файл на GPU");
    assert.eq(r.body.properties.neuralNet, { standard: "personTop", processor: "gpu", file: gpuOnly.path }, "слияние по полям: standard и processor остались");
    // Файл не работает на выбранном процессоре
    r = await props(env, r.body, { neuralNet: { processor: "cpu" } });
    field(r, "VALIDATION_FAILED", "/properties/neuralNet/processor", "файл без CPU на CPU");
    assert.eq([r.body.params.reason, r.body.params.processors], ["processor", gpuOnly.processors], "params.processors — процессоры файла");
    r = await props(env, await env.ok("GET", U(net.uid)), { neuralNet: { file: null } });
    assert.status(r, 200, null, "file: null — снова стандартная нейросеть");
    assert.eq(r.body.properties.neuralNet.file ?? null, null, "файла нет");
    assert.eq((await props(env, r.body, { neuralNet: { file: both.path, processor: "cpu" } })).status, 200, "файл на CPU и GPU — на CPU работает");
    // Нейрофильтр у трекера объектов
    const trk = await addDet(env, camU, "Трекер с нейрофильтром", { detectorKind: "other", analyticsKind: "tracker" });
    field(await props(env, trk, { neuralFilter: { enabled: true } }), "VALIDATION_FAILED", "/properties/neuralFilter/file", "включён без файла");
    assert.eq((await props(env, trk, { neuralFilter: { enabled: false } })).status, 200, "выключенному файл не нужен");
    r = await props(env, await env.ok("GET", U(trk.uid)), { neuralFilter: { enabled: true, file: both.path, processor: "cpu" } });
    assert.status(r, 200, null, "включён с файлом");
    r = await props(env, r.body, { neuralFilter: { processor: "cpu", file: gpuOnly.path } });
    field(r, "VALIDATION_FAILED", "/properties/neuralFilter/processor", "файл нейрофильтра не работает на процессоре");
    assert.eq(r.body.params.processors, gpuOnly.processors, "params.processors");
    assert.eq(await failedOf(env, det(camU, "Нейрофильтр без файла", { detectorKind: "other", analyticsKind: "tracker", neuralFilter: { enabled: true } })), [["VALIDATION_FAILED", "/properties/neuralFilter/file"]], "и при создании");
    // Сервер Windows: списка и проверки нет, в схеме объекта нет поля file, запись file — 422 NOT_SUPPORTED
    if (windows) {
      for (const a of ["neural.listModels", "neural.checkModel"]) {
        const res = await call(windows, a, a === "neural.checkModel" ? { path: both.path } : {});
        field(res, "NOT_SUPPORTED", "/action", `${a} на сервере Windows`);
        assert.eq(res.body.params.reason, "os", "reason os");
      }
      const wnet = await addDet(env, camU, "Нейросеть Windows", { detectorKind: "other", analyticsKind: "neural", serverId: windows.uid });
      const wsch = await env.ok("GET", `/units/${wnet.uid}/schema`), lsch = await env.ok("GET", `/units/${net.uid}/schema`);
      assert.ok(!("file" in wsch.properties.neuralNet.properties), "у детектора на сервере Windows поля file нет в схеме объекта");
      assert.ok("standard" in wsch.properties.neuralNet.properties && "file" in lsch.properties.neuralNet.properties, "остальные поля на месте, на сервере Linux file есть");
      const w = await props(env, wnet, { neuralNet: { file: both.path } });
      field(w, "NOT_SUPPORTED", "/properties/neuralNet/file", "запись file на сервере Windows");
      assert.eq((await props(env, wnet, { neuralNet: { standard: "vehicle" } })).status, 200, "стандартная нейросеть на сервере Windows — можно");
      assert.eq(await failedOf(env, det(camU, "Нейрофильтр Windows", { detectorKind: "other", analyticsKind: "tracker", serverId: windows.uid, neuralFilter: { enabled: true, file: both.path } })), [["NOT_SUPPORTED", "/properties/neuralFilter/file"]], "и при создании");
    }
  }, { needs: ["createUnits", "patchUnit", "runUnitAction", "kind:det", "prop:det.analyticsKind", "kind:server", "prop:det.neuralNet", "prop:det.neuralFilter"], layer: "profile:vms.detector/1", since: "1.9" });

  // С профиля vms.detector/1 1.22 (пробел CX2): neuralNet — и у детектора поз, нейросчётчика и остановившегося объекта, neuralFilter — и у нейросетевого трекера и детектора поз
  const NEURAL_122 = { needs: ["createUnits", "patchUnit", "runUnitAction", "getUnitSchema", "kind:det", "prop:det.analyticsKind", "kind:server", "prop:det.neuralNet", "prop:det.neuralFilter"], layer: "profile:vms.detector/1", since: "1.22" };
  const linuxServer = (servers) => servers.find((s) => s.status.link === "online" && s.properties.os !== "windows" && s.properties.allocated !== false);
  // Файл из перечня сервера, который работает на GPU и не работает на CPU
  const gpuModel = async (env) => {
    const files = (await env.ok("POST", `/units/${linuxServer(await env.list("/units?kind=server")).uid}/actions/neural.listModels`, { params: {} })).result.items;
    const f = files.find((x) => x.processors && x.processors.includes("gpu") && !x.processors.includes("cpu"));
    assert.ok(f, "в перечне есть файл без CPU");
    return f;
  };
  const NEURAL_FIELDS = { neuralNet: ["pose", "neuralCounter", "stoppedObject"], neuralFilter: ["neural", "pose"] };
  Object.entries(NEURAL_FIELDS).forEach(([name, kinds]) => kinds.forEach((ak) => test(`Файл нейросети (1.22): ${name} у ${ak} — прежние запросы отвечают 200: файл не на этом процессоре${name === "neuralFilter" ? ", нейрофильтр включён без файла" : ""}; отказ — только свой файл на сервере Windows`, async () => {
    const env = await makeEnv(), gpuOnly = await gpuModel(env);
    const windows = (await env.list("/units?kind=server")).find((s) => s.properties.os === "windows" && s.status.link === "online");
    const on = name === "neuralFilter" ? { enabled: true } : {}, at = P(name), kind = { detectorKind: "other", analyticsKind: ak };
    // Детектор без поля: создаётся и правится, сервер поле не добавляет
    const d = await addDet(env, camU, `${ak} без поля`, kind);
    let r = await props(env, d, { sensitivity: 40 });
    assert.status(r, 200, null, "правка другого поля");
    assert.eq(name in r.body.properties, false, "поля нет");
    assert.ok(!(await env.ok("GET", `/units/${d.uid}/schema`)).properties[name]["x-hidden"], "в схеме объекта поле не скрыто");
    // Свой файл
    r = await props(env, r.body, { [name]: { ...on, file: gpuOnly.path, processor: "gpu" } });
    assert.status(r, 200, null, "файл на своём процессоре");
    assert.eq(r.body.properties[name], { ...on, file: gpuOnly.path, processor: "gpu" }, "значение записано");
    // Прежний запрос отвечает, как до 1.22: процессор файла сервер у этого вида не судит (отказ 1.22 снят в 1.23)
    r = await props(env, r.body, { [name]: { processor: "cpu" } });
    assert.status(r, 200, null, "файл без CPU на CPU — отказа нет");
    assert.eq(r.body.properties[name], { ...on, file: gpuOnly.path, processor: "cpu" }, "значение записано");
    assert.eq(await failedOf(env, det(camU, "Не тот процессор", { ...kind, [name]: { ...on, file: gpuOnly.path, processor: "cpu" } })), [], "и при создании");
    if (name === "neuralFilter") {
      assert.status(await props(env, await env.ok("GET", U(d.uid)), { neuralFilter: { file: null } }), 200, null, "включён, а файл сняли — отказа нет");
      assert.eq(await failedOf(env, det(camU, "Без файла", { ...kind, neuralFilter: { enabled: true } })), [], "включён без файла при создании");
    }
    if (windows) {
      const w = await addDet(env, camU, `${ak} Windows`, { ...kind, serverId: windows.uid });
      const no = await props(env, w, { [name]: { ...on, file: gpuOnly.path, processor: "gpu" } });
      field(no, "NOT_SUPPORTED", `${at}/file`, "свой файл на сервере Windows");
      assert.eq(no.body.params.reason, "os", "reason os");
    }
  }, NEURAL_122)));

  // Виды вне списка: поле хранится без проверок файла и процессора, как до 1.22
  test("Файл нейросети: вид, который поле не использует, — отказа нет (neuralNet у tracker, neuralFilter без файла у neuralCounter)", async () => {
    const env = await makeEnv(), gpuOnly = await gpuModel(env);
    const net = { file: gpuOnly.path, processor: "cpu" };
    const trk = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker", neuralNet: net });
    assert.eq(trk.properties.neuralNet, net, "tracker создан с neuralNet");
    const cnt = await addDet(env, camU, "Нейросчётчик", { detectorKind: "other", analyticsKind: "neuralCounter" });
    const r = await props(env, cnt, { neuralFilter: { enabled: true } });
    assert.status(r, 200, null, "neuralCounter: нейрофильтр без файла");
    assert.eq(r.body.properties.neuralFilter, { enabled: true }, "значение записано");
  }, NEURAL_122);

  test("Файл нейросети (1.22): смена вида на pose с хранимым neuralNet, файл которого не работает на процессоре, — 200, как до 1.22", async () => {
    const env = await makeEnv(), gpuOnly = await gpuModel(env);
    const trk = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker", neuralNet: { file: gpuOnly.path, processor: "cpu" } });
    const r = await props(env, trk, { analyticsKind: "pose" });
    assert.status(r, 200, null, "смена вида на pose");
    assert.eq(r.body.properties.analyticsKind, "pose", "вид новый");
    assert.status(await props(env, r.body, { sensitivity: 40 }), 200, null, "хранимое значение другой правке не мешает");
  }, NEURAL_122);

  test("Файл нейросети (1.22): схема объекта скрывает поле, которое вид не использует; у pose описание neuralNet называет standard", async () => {
    const env = await makeEnv();
    const want = { neural: [false, false], pose: [false, false], neuralCounter: [false, true], stoppedObject: [false, true], tracker: [true, false] };
    for (const [ak, hidden] of Object.entries(want)) {
      const d = await addDet(env, camU, `Схема ${ak}`, { detectorKind: "other", analyticsKind: ak });
      const sp = (await env.ok("GET", `/units/${d.uid}/schema`)).properties;
      assert.eq([!!sp.neuralNet["x-hidden"], !!sp.neuralFilter["x-hidden"]], hidden, `${ak}: скрыты ли neuralNet и neuralFilter`);
      if (ak === "pose") assert.ok(/standard/.test(sp.neuralNet.description), "pose: описание говорит о standard");
    }
  }, NEURAL_122);

  // С профиля vms.detector/1 1.23 (группа 7 отчёта против Axxon One): свойства видов аналитики — запись, пределы ветки схемы, чужой вид
  const KIND_123 = { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:det", "prop:det.analyticsKind", "prop:det.confirmFrames"], layer: "profile:vms.detector/1", since: "1.23" };
  const kindOf123 = (ak) => (ak === "privacy" ? { detectorKind: "privacy" } : { detectorKind: "other", analyticsKind: ak });
  test("x-events (1.23): первое событие вида — главное: у нейросетевого трекера neural.triggered, у средств защиты ppe", async () => {
    const env = await makeEnv(), xe = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind["x-events"];
    assert.eq([xe.neural[0], xe.ppe[0]], ["neural.triggered", "ppe"], "первые события");
  }, KIND_123);

  // [вид, поле, годное значение, [негодные значения]] — пределы вида из схемы объекта (ветка), не только базы
  const FIELDS_123 = [
    ["fireSmoke", "fireTarget", "fire", ["both2", 1]], ["fireSmoke", "scanMode", true, ["да"]], ["fireSmoke", "ignoreMonochrome", true, [1]],
    ["fireSmoke", "confirmFrames", 7, [4, 21]], ["fireSmoke", "analysisSensitivity", 50, [0, 100]],
    ["pose", "poseModel", "nano", ["huge"]],
    ["neuralCounter", "alarmCount", 12, [-1, 101]], ["neuralCounter", "countTrigger", "lte", ["eq"]], ["neuralCounter", "recognitionThreshold", 0.05, [0.04, 101]],
    ["neuralCounter", "objectClasses", [1, 10], [[10000], [-1], Array.from({ length: 33 }, (_, i) => i)]], ["neuralCounter", "showObjects", true, ["да"]], ["neuralCounter", "confirmFrames", 1, [0, 21]],
    ["ppe", "onePerItem", false, ["нет"]], ["ppe", "minPersonSize", [0.05, 0.1], [[2, 0.1], [0.1]]], ["ppe", "ppeNets", { standardInvert: "vest" }, [{ standardInvert: "all2" }]], ["ppe", "confirmFrames", 2, [0]],
    ["fight", "trackingFps", 10.5, [0.5, 51]], ["fight", "repeatPauseSec", 60, [10000, -1]], ["fight", "fightThreshold", 70, [0, 101]], ["fight", "distanceSensitivity", 40, [-1, 101]], ["fight", "recognitionThreshold", 50, [0.5, 101]],
    ["audio", "soundEvent", "signal", ["loud"]], ["audio", "noiseShare", 5.5, [-1, 101]],
    ["queue", "queueMax", 8, [1, 21]], ["queue", "reportSec", 60, [601]], ["queue", "personSizePct", 5.5, [0.2, 11]], ["queue", "analysisSensitivity", 0.75, [0, 1.5]],
    ["barcode", "codeType", "qr", ["ean13"]], ["waterLevel", "waterNeural", false, ["нет"]],
    ["sceneChange", "sceneChecks", ["blur", "noise"], [["mist"]]], ["sceneChange", "sceneHoldSec", 30, [4, 1201]], ["sceneChange", "keyFramesOnly", false, ["да"]], ["sceneChange", "analysisSensitivity", 100, [101]],
    ["humanTracker", "lostFrames", 20, [0, 10001]], ["humanTracker", "gapFrames", 8, [0]], ["humanTracker", "minDetections", 2, [0]], ["humanTracker", "recognitionThreshold", 70, [0.5]],
    ["unattendedMoney", "personAwaySec", 10, [3601, -1]], ["unattendedMoney", "repeatPauseSec", 6, [10000]], ["unattendedMoney", "showObjects", true, ["да"]], ["unattendedMoney", "recognitionThreshold", 40, [0.5]],
    ["floatingObjects", "colorThreshold", 40.5, [0.5, 101]], ["floatingObjects", "colorOnly", true, ["да"]], ["floatingObjects", "objectColor", "red", ["pink"]], ["floatingObjects", "recognitionThreshold", 25, [0.5]],
    ["objectPresence", "scanMode", true, ["да"]], ["objectPresence", "confirmFrames", 6, [4]], ["objectPresence", "analysisSensitivity", 40, [100]], ["objectPresence", "objectClasses", [5], [[10000]]],
    ["privacy", "confirmFrames", 4, [21]], ["faceVA", "sendFaceImages", true, ["да"]]];
  const refused123 = (res, name, msg) => {
    assert.status(res, 422, "VALIDATION_FAILED", msg);
    assert.ok(res.body.field.startsWith(P(name)), `${msg}: поле ${res.body.field}`);
  };
  test("Свойства видов (1.23): новое поле у своего вида — записывается и читается; значение вне пределов вида — 422 по этому полю", async () => {
    const env = await makeEnv(), made = {};
    for (const [ak, name, ok, bad] of FIELDS_123) {
      made[ak] = made[ak] || await addDet(env, camU, `Поля ${ak}`, kindOf123(ak));
      let u = await get(env, made[ak].uid);
      const r = await props(env, u, { [name]: ok });
      assert.status(r, 200, null, `${ak}.${name}: годное значение`);
      assert.eq(r.body.properties[name], ok, `${ak}.${name}: записано`);
      for (const v of bad) {
        u = await get(env, made[ak].uid);
        refused123(await props(env, u, { [name]: v }), name, `${ak}.${name} = ${JSON.stringify(v)}`);
      }
      assert.eq((await get(env, made[ak].uid)).properties[name], ok, `${ak}.${name}: после отказа прежнее значение`);
    }
  }, KIND_123);

  test("Свойства видов (1.23): поле чужого вида — 422 reason notThisKind; null (сброс) — можно; при создании тоже", async () => {
    const env = await makeEnv();
    const trk = await addDet(env, camU, "Трекер 1.23", { detectorKind: "other", analyticsKind: "tracker" });
    const names = [...new Set(FIELDS_123.map((r) => r[1]))];
    for (const name of names) {
      const row = FIELDS_123.find((r) => r[1] === name), u = await get(env, trk.uid);
      const r = await props(env, u, { [name]: row[2] });
      refused123(r, name, `${name} у трекера`);
      assert.eq(r.body.params.reason, "notThisKind", `${name}: reason`);
      assert.status(await props(env, await get(env, trk.uid), { [name]: null }), 200, null, `${name}: null у чужого вида`);
    }
    // Чужой вид из списка: поле дыма и огня у детектора поз; confirmFrames у очереди
    const pose = await addDet(env, camU, "Поза 1.23", kindOf123("pose"));
    assert.eq((await props(env, pose, { fireTarget: "smoke" })).body.params.reason, "notThisKind", "fireTarget у pose");
    assert.eq(await failedOf(env, det(camU, "Лишнее", { ...kindOf123("queue"), confirmFrames: 3 })), [["VALIDATION_FAILED", P("confirmFrames")]], "при создании");
    assert.eq(await failedOf(env, det(camU, "Лица", { ...kindOf123("faceVA"), sendFaceImages: true })), [], "sendFaceImages при создании детектора лиц");
  }, KIND_123);

  test("Свойства видов (1.23): старые запросы отвечают как раньше — sensitivity 100, confidence и analysisFps у дыма и огня; neuralNet.standard у вида без него; frameWidth по виду", async () => {
    const env = await makeEnv();
    const fire = await addDet(env, camU, "Дым 1.23", kindOf123("fireSmoke"));
    for (const body of [{ sensitivity: 100 }, { confidence: 80 }, { analysisFps: 12 }, { analysisFps: 0.016 }, { frameWidth: 1280 }, { neuralNet: { standard: "person" } }]) {
      const r = await props(env, await get(env, fire.uid), body);
      assert.status(r, 200, null, `fireSmoke: ${JSON.stringify(body)}`);
    }
    refused123(await props(env, await get(env, fire.uid), { analysisFps: 0.01 }), "analysisFps", "ниже 0,016");
    // frameWidth: новые значения — у очереди, воды и трекера людей; у движения и трекеров список прежний
    const q = await addDet(env, camU, "Очередь 1.23", kindOf123("queue"));
    for (const w of [960, 2560, 15360]) assert.status(await props(env, await get(env, q.uid), { frameWidth: w }), 200, null, `queue ${w}`);
    const mot = await addDet(env, camU, "Движение 1.23", { detectorKind: "motion" });
    refused123(await props(env, mot, { frameWidth: 2560 }), "frameWidth", "motion 2560");
    assert.status(await props(env, await get(env, mot.uid), { frameWidth: 1920 }), 200, null, "motion 1920");
    const ht = await addDet(env, camU, "Трекер людей 1.23", kindOf123("humanTracker"));
    // 0 Axxon One у трекера людей не предлагает, но запрос с 0 до 1.23 отвечал 200: сервер принимает
    assert.status(await props(env, ht, { frameWidth: 0 }), 200, null, "humanTracker 0");
    assert.status(await props(env, await get(env, ht.uid), { frameWidth: 640 }), 200, null, "humanTracker 640");
    // neuralNet.standard — новые значения у нейросетевого трекера и нейросчётчика
    for (const ak of ["neural", "neuralCounter"]) {
      const d = await addDet(env, camU, `Сеть ${ak}`, kindOf123(ak));
      assert.status(await props(env, d, { neuralNet: { standard: "personTopNano" } }), 200, null, `${ak}: personTopNano`);
    }
  }, KIND_123);

  test("Свойства видов (1.23): схема объекта — виду видны свои поля, чужие скрыты; пределы, умолчания и список нейросети — по ветке вида", async () => {
    const env = await makeEnv(), news = [...new Set(FIELDS_123.map((r) => r[1]))];
    const sch = async (ak) => (await env.ok("GET", `/units/${(await addDet(env, camU, `Схема ${ak}`, kindOf123(ak))).uid}/schema`)).properties;
    const kinds = ["fireSmoke", "pose", "neuralCounter", "ppe", "fight", "audio", "queue", "barcode", "waterLevel", "sceneChange", "humanTracker", "unattendedMoney", "floatingObjects", "objectPresence", "privacy", "faceVA", "tracker", "neural", "stoppedObject", "peopleCounter", "wrongDirection"];
    const sp = {};
    for (const ak of kinds) sp[ak] = await sch(ak);
    for (const ak of kinds) {
      for (const name of news) {
        const own = FIELDS_123.some((r) => r[1] === name && r[0] === ak);
        assert.eq(!sp[ak][name]["x-hidden"], own, `${ak}.${name}: виден только своему виду`);
      }
    }
    const f = sp.fireSmoke, q = sp.queue, h = sp.humanTracker, fi = sp.fight;
    assert.eq([f.confirmFrames.minimum, f.confirmFrames.default, f.analysisSensitivity.maximum, f.analysisFps.default, f.recordMask.default], [5, 5, 99, 0.1, true], "дым и огонь: пределы и умолчания ветки");
    assert.eq([q.analysisSensitivity.minimum, q.analysisSensitivity.maximum, q.analysisSensitivity.default, q.frameWidth.default], [0.01, 1, 0.5, 1920], "очередь");
    assert.eq([h.frameWidth.enum.includes(0), h.frameWidth.default, h.recognitionThreshold.default], [true, 640, 60], "трекер людей");
    assert.eq([fi.recognitionThreshold.default, fi.recognitionThreshold.minimum, !!fi.processor["x-hidden"]], [undefined, 1, false], "драка: порога умолчания нет, процессор виден");
    assert.eq(!!sp.audio.stream["x-hidden"] && !!sp.audio.decoder["x-hidden"] && !!sp.audio.analysisFps["x-hidden"], true, "звук: потока, декодера и кадров в секунду нет");
    assert.eq([!!sp.pose.scanWindow["x-hidden"], !!sp.neuralCounter.scanWindow["x-hidden"]], [false, false], "сканирующее окно видно у позы и нейросчётчика");
    assert.eq(sp.fireSmoke.neuralNet.properties.standard, undefined, "дым и огонь: у нейросети нет standard");
    assert.ok(sp.neuralCounter.neuralNet.properties.standard.enum.includes("personVehicleLarge"), "нейросчётчик: новые значения standard");
    assert.eq(sp.tracker.frameWidth.enum, [0, 640, 1280, 1920], "трекер: список сжатия прежний");
    assert.eq([sp.tracker.analysisFps.minimum, sp.fireSmoke.analysisFps.minimum], [0.1, 0.016], "кадров в секунду: у трекера прежний минимум");
    assert.eq(["pose", "humanTracker"].map((ak) => ["levelingRods", "objectCalibration", "showTracks"].map((n) => !!sp[ak][n]["x-hidden"])), [[false, false, false], [false, false, false]], "калибровка и треки открыты у pose и трекера людей");
    for (const ak of ["ppe", "barcode"]) assert.eq(!!sp[ak].showTracks["x-hidden"], false, `${ak}: showTracks виден рядом с showTrackLifespan`);
    assert.eq([sp.neuralCounter.neuralNet.properties.standard.enum.length, sp.pose.neuralNet.properties.standard.enum.length], [10, 4], "standard: у нейросчётчика десять, у детектора поз прежние четыре");
    assert.eq([sp.faceVA.sendFaceImages["x-hidden"], sp.privacy.neuralNet["x-hidden"], sp.privacy.confirmFrames.default], [undefined, undefined, 3], "лица и маскирование по людям");
    // Новых значений нет там, где вид их не знал: сжатие кадра и standard
    for (const ak of ["privacy", "peopleCounter", "wrongDirection", "tracker", "neural"]) assert.eq(sp[ak].frameWidth.enum, [0, 640, 1280, 1920], `${ak}: сжатие кадра прежнее`);
    for (const ak of ["stoppedObject", "peopleCounter", "wrongDirection", "pose"]) assert.eq(sp[ak].neuralNet.properties.standard.enum, ["person", "personTop", "vehicle", "personVehicle"], `${ak}: standard прежний`);
    for (const ak of ["queue", "waterLevel"]) assert.ok(sp[ak].frameWidth.enum.includes(15360), `${ak}: сжатие кадра — новые значения`);
  }, KIND_123);

  test("Дым и огонь (1.24): схема объекта прячет scanWindow, его заменяет scanMode; запись scanWindow сервер принимает, как раньше", async () => {
    const env = await makeEnv(), fire = await addDet(env, camU, "Дым 1.24", kindOf123("fireSmoke"));
    const sp = (await env.ok("GET", `/units/${fire.uid}/schema`)).properties;
    assert.eq([!!sp.scanWindow["x-hidden"], !!sp.scanMode["x-hidden"]], [true, false], "scanWindow скрыт, scanMode виден");
    assert.status(await props(env, fire, { scanWindow: { width: 640, height: 480 } }), 200, null, "запись scanWindow");
  }, { ...KIND_123, since: "1.24" });

  const NEURAL_123 = { ...NEURAL_122, since: "1.23", needs: [...NEURAL_122.needs, "prop:det.confirmFrames"] };
  // Прежние виды, у которых neuralNet появился в схеме с 1.23: запрос, на который отвечало 200, отвечает 200 — и файл без CPU, и явный processor, и смена вида.
  // Отказ только там, где был: свой файл на сервере Windows (NOT_SUPPORTED — у любого вида, как до 1.23)
  ["fireSmoke", "barcode", "waterLevel", "objectPresence", "unattendedMoney", "privacy"].forEach((ak) => test(`Файл нейросети (1.23): neuralNet у ${ak} — файл без CPU и явный processor не дают отказа ни при создании, ни при правке, ни при смене вида; Windows — как раньше`, async () => {
    const env = await makeEnv(), gpuOnly = await gpuModel(env);
    const windows = (await env.list("/units?kind=server")).find((s) => s.properties.os === "windows" && s.status.link === "online");
    const kind = kindOf123(ak), at = P("neuralNet");
    for (const nn of [{ file: gpuOnly.path }, { file: gpuOnly.path, processor: "cpu" }]) {
      assert.eq(await failedOf(env, det(camU, `${ak} создание`, { ...kind, neuralNet: nn })), [], `создание с ${JSON.stringify(nn)}`);
      const d = await addDet(env, camU, `${ak} правка`, kind);
      const r = await props(env, d, { neuralNet: nn });
      assert.status(r, 200, null, `правка: ${JSON.stringify(nn)}`);
      assert.eq(r.body.properties.neuralNet, nn, "значение записано");
      // Смена вида при хранимом neuralNet
      const q = await addDet(env, camU, `${ak} из очереди`, { detectorKind: "other", analyticsKind: "queue", neuralNet: nn });
      const sw = await props(env, q, ak === "privacy" ? { detectorKind: "privacy", analyticsKind: null } : { analyticsKind: ak });
      assert.status(sw, 200, null, `смена вида на ${ak}`);
    }
    if (windows) {
      const w = await addDet(env, camU, `${ak} Windows`, { ...kind, serverId: windows.uid });
      const no = await props(env, w, { neuralNet: { file: gpuOnly.path, processor: "gpu" } });
      field(no, "NOT_SUPPORTED", `${at}/file`, "свой файл на сервере Windows");
      assert.eq(no.body.params.reason, "os", "reason os");
    }
  }, NEURAL_123));

  test("Файл нейросети (1.23): ppeNets — файл сегментации и до пяти файлов классификации; те же проверки процессора и сервера Windows для каждого файла", async () => {
    const env = await makeEnv(), gpuOnly = await gpuModel(env);
    const windows = (await env.list("/units?kind=server")).find((s) => s.properties.os === "windows" && s.status.link === "online");
    const kind = kindOf123("ppe"), at = P("ppeNets");
    const d = await addDet(env, camU, "СИЗ", kind);
    const nets = { segmentation: gpuOnly.path, classification: [{ file: gpuOnly.path, invert: true }, { file: gpuOnly.path }], standardInvert: "helmet", processor: "gpu" };
    let r = await props(env, d, { ppeNets: nets });
    assert.status(r, 200, null, "файлы на своём процессоре");
    assert.eq(r.body.properties.ppeNets, nets, "значение записано");
    let bad = await props(env, r.body, { ppeNets: { processor: "cpu" } });
    field(bad, "VALIDATION_FAILED", `${at}/processor`, "файл без CPU на CPU");
    assert.eq(bad.body.params.reason, "processor", "reason processor");
    // Файл классификации проверяется так же, как файл сегментации
    const only = await addDet(env, camU, "СИЗ, только классификация", kind);
    bad = await props(env, only, { ppeNets: { classification: [{ file: gpuOnly.path }], processor: "cpu" } });
    field(bad, "VALIDATION_FAILED", `${at}/processor`, "файл классификации без CPU");
    assert.eq(await failedOf(env, det(camU, "Не тот процессор", { ...kind, ppeNets: { segmentation: gpuOnly.path, processor: "cpu" } })), [["VALIDATION_FAILED", `${at}/processor`]], "и при создании");
    refused123(await props(env, await get(env, d.uid), { ppeNets: { classification: Array.from({ length: 6 }, () => ({ file: gpuOnly.path })), processor: "gpu" } }), "ppeNets", "шесть файлов классификации");
    assert.status(await props(env, await get(env, d.uid), { ppeNets: { standardInvert: "all", classification: [] } }), 200, null, "без своих файлов");
    if (windows) {
      const w = await addDet(env, camU, "СИЗ Windows", { ...kind, serverId: windows.uid });
      let no = await props(env, w, { ppeNets: { segmentation: gpuOnly.path } });
      field(no, "NOT_SUPPORTED", `${at}/segmentation`, "сегментация на сервере Windows");
      no = await props(env, w, { ppeNets: { classification: [{ file: gpuOnly.path }] } });
      field(no, "NOT_SUPPORTED", `${at}/classification/0/file`, "классификация на сервере Windows");
      assert.eq(no.body.params.reason, "os", "reason os");
      const sp = (await env.ok("GET", `/units/${w.uid}/schema`)).properties.ppeNets.properties;
      assert.eq([sp.segmentation, sp.classification, !!sp.standardInvert], [undefined, undefined, true], "в схеме объекта на Windows файлов нет");
    }
  }, { ...NEURAL_123, needs: [...NEURAL_123.needs, "prop:det.ppeNets"] });

  // S1 ревью: смена вида при хранимых полях другого вида не даёт отказа по полю, которого нет в запросе
  const MOVES_123 = [
    ["fireSmoke", "analysisSensitivity", 50, ["queue"]], ["objectPresence", "analysisSensitivity", 40, ["queue"]],
    ["queue", "analysisSensitivity", 0.75, ["fireSmoke", "objectPresence"]], ["sceneChange", "analysisSensitivity", 0, ["fireSmoke", "objectPresence", "queue"]],
    ["ppe", "confirmFrames", 2, ["fireSmoke", "objectPresence"]],
    ["neuralCounter", "recognitionThreshold", 0.05, ["fight", "unattendedMoney", "floatingObjects", "humanTracker"]],
    ["queue", "frameWidth", 2560, ["tracker", "neural", "motion", "privacy"]], ["waterLevel", "frameWidth", 3840, ["tracker", "neural", "motion", "peopleCounter"]],
    ["humanTracker", "frameWidth", 15360, ["tracker", "neural", "motion"]]];
  test("Свойства видов (1.23): смена вида при хранимом значении другого вида — 200, значение остаётся, правка другого поля потом тоже 200; в запросе то же значение — отказ", async () => {
    const env = await makeEnv();
    for (const [from, name, value, tos] of MOVES_123) for (const to of tos) {
      const d = await addDet(env, camU, `${from} → ${to} ${name}`, kindOf123(from));
      let r = await props(env, d, { [name]: value });
      assert.status(r, 200, null, `${from}.${name} = ${value}`);
      r = await patch(env, r.body, { properties: to === "motion" ? { detectorKind: "motion", analyticsKind: null } : to === "privacy" ? { detectorKind: "privacy", analyticsKind: null } : { analyticsKind: to } });
      assert.status(r, 200, null, `${from} → ${to}: смена вида при хранимом ${name}`);
      assert.eq(r.body.properties[name], value, `${from} → ${to}: ${name} хранится`);
      assert.status(await props(env, r.body, { sensitivity: 40 }), 200, null, `${from} → ${to}: правка другого поля`);
    }
  }, KIND_123);

  test("Свойства видов (1.23): пределы вида судят только заданное запросом поле — в схеме объекта они есть, в описании вида ветки пределов нет", async () => {
    const env = await makeEnv();
    const kd = (await env.ok("GET", "/kinds/det")).schema, narrowed = [];
    for (const part of kd.allOf.slice(1)) for (const [n, v] of Object.entries(part.then.properties)) if ("minimum" in v || "maximum" in v || "enum" in v) narrowed.push(n);
    assert.eq(narrowed, [], "ветки описания вида не сужают пределы");
    const q = await addDet(env, camU, "Очередь пределы", kindOf123("queue"));
    refused123(await props(env, q, { analysisSensitivity: 1.5 }), "analysisSensitivity", "очередь: 1,5");
    const m = await addDet(env, camU, "Движение пределы", { detectorKind: "motion" });
    refused123(await props(env, m, { analysisFps: 0.05 }), "analysisFps", "движение: прежний минимум 0,1");
    assert.status(await props(env, await get(env, m.uid), { analysisFps: 0.1 }), 200, null, "движение: 0,1");
  }, KIND_123);

  test("Свойства видов (1.23): сброс null у своего вида при непустом значении; defaults со всеми новыми полями", async () => {
    const env = await makeEnv();
    const d = await addDet(env, camU, "Сброс 1.23", kindOf123("fireSmoke"));
    const set = { fireTarget: "fire", scanMode: true, ignoreMonochrome: true, confirmFrames: 9, analysisSensitivity: 60 };
    let r = await props(env, d, set);
    assert.status(r, 200, null, "значения записаны");
    r = await props(env, r.body, { confirmFrames: null });
    assert.status(r, 200, null, "null у своего поля");
    assert.eq("confirmFrames" in r.body.properties, false, "поле снято");
    assert.eq(r.body.properties.fireTarget, "fire", "остальные на месте");
    const res = await env.ok("POST", `/units/${d.uid}/actions/defaults`, { params: { mode: "all" } });
    for (const n of ["fireTarget", "scanMode", "ignoreMonochrome", "analysisSensitivity"]) assert.eq(res.result.properties[n], null, `defaults: ${n} сбрасывается`);
    const done = await props(env, await get(env, d.uid), res.result.properties);
    assert.status(done, 200, null, "сброс одной правкой");
    for (const n of Object.keys(set)) assert.eq(n in done.body.properties, false, `после сброса ${n} нет`);
  }, KIND_123);

  test("Файл нейросети (1.23): смена вида на fireSmoke и privacy при хранимом neuralNet с файлом не на этом процессоре — 200, как до 1.23", async () => {
    const env = await makeEnv(), gpuOnly = await gpuModel(env);
    const bad = { file: gpuOnly.path, processor: "cpu" };
    const trk = await addDet(env, camU, "Трекер → дым", { detectorKind: "other", analyticsKind: "tracker", neuralNet: bad });
    assert.status(await props(env, trk, { analyticsKind: "fireSmoke" }), 200, null, "смена вида на fireSmoke");
    const lpr = await addDet(env, camU, "Номера → маскирование", { detectorKind: "lpr", neuralNet: bad });
    assert.status(await props(env, lpr, { detectorKind: "privacy" }), 200, null, "смена detectorKind на privacy");
  }, NEURAL_123);

  test("Файл нейросети (1.23): ppeNets.classification — invert у пятого файла принимается и хранится (в Axxon One он у первых четырёх, у пятого не действует)", async () => {
    const env = await makeEnv(), gpuOnly = await gpuModel(env);
    const d = await addDet(env, camU, "СИЗ invert", kindOf123("ppe"));
    const five = Array.from({ length: 5 }, () => ({ file: gpuOnly.path, invert: true }));
    const r = await props(env, d, { ppeNets: { classification: five, processor: "gpu" } });
    assert.status(r, 200, null, "пять файлов с invert");
    assert.eq(r.body.properties.ppeNets.classification[4], { file: gpuOnly.path, invert: true }, "invert пятого хранится");
  }, { ...NEURAL_123, needs: [...NEURAL_123.needs, "prop:det.ppeNets"] });

  // Записи набора: у каждого нового вида есть детектор (группа 7)
  test("Свойства видов (1.23): в наборе есть по детектору каждого вида группы 7", async () => {
    const want = {
      fireSmoke: "30000038-0085-4000-8000-000000000001", ppe: "30000044-0086-4000-8000-000000000001", audio: "30000041-0087-4000-8000-000000000001",
      neuralCounter: "30000041-0088-4000-8000-000000000001", queue: "30000043-0089-4000-8000-000000000001", barcode: "30000038-0090-4000-8000-000000000001",
      sceneChange: "30000044-0091-4000-8000-000000000001", humanTracker: "30000041-0092-4000-8000-000000000001", unattendedMoney: "30000043-0093-4000-8000-000000000001",
      floatingObjects: "30000038-0094-4000-8000-000000000001", heatmap: "30000044-0095-4000-8000-000000000001" };
    if (!FX.devices.some((x) => x.id === want.fireSmoke)) return "в наборе нет детекторов эталонного набора";
    const env = await makeEnv();
    for (const [ak, uid] of Object.entries(want)) {
      const u = await get(env, uid);
      assert.eq([u.kind, u.properties.detectorKind, u.properties.analyticsKind], ["det", "other", ak], `${ak}: детектор набора`);
    }
  }, KIND_123);

  test("Поддетектор 0.15.0: stripe — линия или ломаная; свой objectSize; диапазон multi; lostObjectType; свои extraZones; direction у a2a", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер 0.15", { detectorKind: "other", analyticsKind: "tracker" });
    const poly = { shape: "polyline", points: [[0.1, 0.5], [0.5, 0.4], [0.9, 0.5]] };
    const st = await addSub(env, t, "stripe", { zone: poly, width: 7.5, showLine: false, direction: "ba" });
    assert.eq([st.properties.subdetectorKind, st.properties.width, st.properties.showLine, st.properties.zone.shape], ["stripe", 7.5, false, "polyline"], "полоса на ломаной");
    const ln = await addSub(env, t, "line", { zone: poly });
    assert.eq(ln.properties.zone.shape, "polyline", "линия — тоже ломаной");
    assert.eq(await failedOf(env, sub(t, "stripe", { zone: { shape: "polygon", points: TRI } })), [["VALIDATION_FAILED", P("zone")]], "полоса: нужна линия");
    assert.eq(await failedOf(env, sub(t, "enter", { zone: poly })), [["VALIDATION_FAILED", P("zone")]], "область: ломаную нельзя");
    const ab = await addSub(env, t, "abandoned", { timeSec: 10, lostObjectType: "taken", objectSize: { min: [0.01, 0.01], max: [0.2, 0.2] },
      extraZones: [{ type: "ex", points: TRI }] });
    assert.eq([ab.properties.lostObjectType, ab.properties.objectSize.max, ab.properties.extraZones.length], ["taken", [0.2, 0.2], 1], "свой размер и исключения");
    field(await props(env, ab, { objectSize: { min: [0.5, 0.5], max: [0.1, 0.1] } }), "VALIDATION_FAILED", P("objectSize/min"), "размер: min выше max");
    field(await props(env, ab, { lostObjectType: "lost" }), "VALIDATION_FAILED", P("lostObjectType"), "незнакомый тип");
    const mu = await addSub(env, t, "multi", { minObjects: 2, maxObjects: 10, rangeMode: "out", cooldownSec: 5, confirmFrames: 3, extraZones: [{ type: "in", points: TRI }] });
    assert.eq([mu.properties.maxObjects, mu.properties.rangeMode, mu.properties.cooldownSec, mu.properties.confirmFrames], [10, "out", 5, 3], "диапазон multi");
    const rng = await props(env, mu, { maxObjects: 1 });
    field(rng, "VALIDATION_FAILED", P("minObjects"), "конец ниже начала");
    assert.eq(rng.body.params.reason, "minAboveMax", "reason диапазона");
    const a2a = await addSub(env, t, "a2a", { zoneTo: { points: [[0.6, 0.6], [0.9, 0.6], [0.9, 0.9]] }, direction: "both" });
    assert.eq(a2a.properties.direction, "both", "направление между зонами");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet", "prop:subdet.lostObjectType"] });

  test("Поддетектор: правка без If-Match — 428, чужая версия — 412 с current", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const s = await addSub(env, t, "enter");
    assert.status(await env.call("PATCH", U(s.uid), { properties: { enabled: false } }), 428, "PRECONDITION_REQUIRED");
    const old = await env.ok("PATCH", U(s.uid), { properties: { enabled: false } }, v(s));
    const res = await env.call("PATCH", U(s.uid), { properties: { enabled: true } }, v(s));
    assert.status(res, 412, "VERSION_MISMATCH", "версия устарела");
    assert.eq([res.body.current.uid, res.body.current.version], [s.uid, old.version], "current — свежий поддетектор");
    assert.status(await env.call("DELETE", U(s.uid)), 428, "PRECONDITION_REQUIRED", "и удаление");
    assert.status(await env.call("DELETE", U(s.uid), undefined, v(old)), 204, null, "удалён");
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "kind:det", "kind:subdet"] });

  test("Удаление детектора удаляет поддетекторы: entity.deleted от детей, и DELETE, и шагом операции; поддетектор шагом — «Отменить» возвращает его", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const a = await addSub(env, t, "enter"), b = await addSub(env, t, "line");
    // Один поддетектор: шаг delete и откат
    const one = await env.runOperation({ idempotencyKey: key(), items: [{ uid: a.uid, delete: true }], expectedVersions: { [a.uid]: a.version } });
    assert.eq([one.ok, (await kidsOf(env, t.uid)).map((x) => x.uid)], [1, [b.uid]], "шаг delete снял поддетектор");
    const back = await env.ok("POST", `/operations/${one.id}/revert`);
    assert.eq((await env.finished(back.id)).ok, 1, "откат выполнен");
    assert.eq((await kidsOf(env, t.uid)).map((x) => x.name).sort(), [a.name, b.name].sort(), "поддетектор вернулся");
    // Детектор целиком: дети уходят с ним
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.deleted" && seen.push([m.kind, m.entityId]), [cam.id, t.uid]);
    await ApiTest.settle();
    const fresh = await get(env, t.uid);
    assert.status(await env.call("DELETE", U(t.uid), undefined, v(fresh)), 204);
    await ApiTest.settle();
    stop();
    for (const x of [t, a, b]) assert.status(await env.call("GET", U(x.uid)), 404, "NOT_FOUND", `${x.name} удалён`);
    assert.ok([a, b].every((x) => seen.some(([k, id]) => k === "subdet" && id === x.uid)), "entity.deleted от каждого поддетектора, вид subdet");
    // То же шагом операции
    const t2 = await addDet(env, camU, "Трекер 2", { detectorKind: "other", analyticsKind: "tracker" });
    const c = await addSub(env, t2, "exit");
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: t2.uid, delete: true }], expectedVersions: { [t2.uid]: t2.version } });
    assert.eq(op.ok, 1, "шаг delete детектора выполнен");
    assert.status(await env.call("GET", U(c.uid)), 404, "NOT_FOUND", "поддетектор ушёл с детектором");
  }, { needs: ["createUnits", "deleteUnit", "createOperation", "revertOperation", "kind:det", "kind:subdet", "cap:subdet:restore"] });

  test("План одной операцией: patch детектора, createUnit, patch и delete поддетектора — все шаги ok, в любом порядке; откат возвращает всё", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker", sensitivity: 60 });
    const keep = await addSub(env, t, "enter", {}, "Остаётся");
    const drop = await addSub(env, t, "exit", {}, "Уйдёт");
    const steps = [
      { uid: t.uid, patch: { properties: { sensitivity: 70, objectSize: { min: [0.02, 0.04], max: [0.5, 0.6] } } } },
      { uid: t.uid, createUnit: { kind: "subdet", name: "Новый", properties: sub(t, "dwell", { timeSec: 15 }).properties } },
      { uid: keep.uid, patch: { name: "Переименован", properties: { enabled: false } } },
      { uid: drop.uid, delete: true },
    ];
    // Порядок шагов не должен мешать: шаг по детектору ждёт операцию, а шаги потомков проверяются «кроме своей операции»
    for (const order of [[0, 1, 2, 3], [3, 2, 1, 0], [1, 3, 0, 2]]) {
      const env2 = await makeEnv();
      const t2 = await addDet(env2, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker", sensitivity: 60 });
      const k2 = await addSub(env2, t2, "enter", {}, "Остаётся");
      const d2 = await addSub(env2, t2, "exit", {}, "Уйдёт");
      const map = { [t.uid]: t2.uid, [keep.uid]: k2.uid, [drop.uid]: d2.uid };
      const items = order.map((i) => {
        const s = JSON.parse(JSON.stringify(steps[i]));
        s.uid = map[s.uid];
        if (s.createUnit) s.createUnit.parentId = undefined;
        return s;
      });
      const run = await env2.runOperation({ idempotencyKey: key(), items, expectedVersions: { [t2.uid]: t2.version, [k2.uid]: k2.version, [d2.uid]: d2.version } });
      assert.eq(run.items.map((x) => x.state || x.status || (x.ok ? "ok" : "fail")), items.map(() => "ok"), `порядок ${order}: шаги`);
      const kids = await kidsOf(env2, t2.uid);
      assert.eq(kids.map((x) => x.name).sort(), ["Новый", "Переименован"], `порядок ${order}: состав поддетекторов`);
      assert.eq((await get(env2, t2.uid)).properties.objectSize.max, [0.5, 0.6], `порядок ${order}: правка детектора`);
      const back = await env2.ok("POST", `/operations/${run.id}/revert`);
      assert.eq((await env2.finished(back.id)).ok, items.length, `порядок ${order}: откат всех шагов`);
      assert.eq((await kidsOf(env2, t2.uid)).map((x) => x.name).sort(), ["Остаётся", "Уйдёт"], `порядок ${order}: после отката как было`);
      const det2 = (await get(env2, t2.uid)).properties, kept = await get(env2, k2.uid);
      assert.eq([det2.sensitivity, "objectSize" in det2], [60, false], `порядок ${order}: откат вернул детектор`);
      assert.eq([kept.name, kept.properties.enabled !== false], ["Остаётся", true], `порядок ${order}: откат вернул поддетектор`);
    }
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "createOperation", "revertOperation", "kind:det", "kind:subdet", "cap:subdet:restore"] });

  // С 0.51.0 (запрос ngp 074420Z, delete-revert-scope): удаление откатывается только у вида с restore (UnitKind.capabilities).
  // С restore — детектор возвращается целиком, с прежним uid и поддетекторами; без — шаг отката fail NOT_SUPPORTED
  test("Удаление детектора det и откат: с restore у вида — возвращается целиком, с прежним uid; без restore — шаг отката fail NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    // Трекер с поддетектором — если система заводит поддетекторы: откат возвращает и его; иначе — детектор движения
    const subs = ApiTest.can("kind:subdet");
    const t = await addDet(env, camU, "Для отката", subs ? { detectorKind: "other", analyticsKind: "tracker" } : { detectorKind: "motion", sensitivity: 5 });
    const a = subs ? await addSub(env, t, "enter") : null;
    assert.status(await env.call("DELETE", U(t.uid), undefined, v(await get(env, t.uid))), 204, null, "детектор удалён");
    const del = (await env.ok("GET", "/operations")).items[0];
    assert.eq(del.items.map((x) => x.targetId), [t.uid], "удаление — верх стопки");
    const back = await env.finished((await env.ok("POST", `/operations/${del.id}/revert`)).id);
    if (ApiTest.can("cap:det:restore")) {
      assert.eq(back.items.map((x) => x.state), ["ok"], "откат выполнен");
      const again = await get(env, t.uid);
      assert.eq([again.uid, again.name, again.parentId, again.properties.detectorKind], [t.uid, t.name, t.parentId, t.properties.detectorKind], "тот же uid, имя, место, свойства");
      if (a) assert.eq((await kidsOf(env, t.uid)).map((x) => x.uid), [a.uid], "поддетектор вернулся с прежним uid");
    } else {
      assert.eq(back.items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "без restore шаг отката не выполнен");
      assert.status(await env.call("GET", U(t.uid)), 404, "NOT_FOUND", "детектор не вернулся");
    }
  }, { needs: ["createUnits", "deleteUnit", "listOperations", "revertOperation", "kind:det"], layer: "mechanism" });

  test("/tree/children: у трекера hasChildren, дети в раскладках detectors и servers — вид subdet", async () => {
    const env = await makeEnv();
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const a = await addSub(env, t, "enter", {}, "Вход"), b = await addSub(env, t, "line", {}, "Линия");
    const plain = await addDet(env, camU, "Без детей", { detectorKind: "motion" });
    for (const layout of ["detectors", "servers"]) {
      const under = (await env.pages(`/tree/children?layout=${layout}&parentId=${cam.id}&limit=1000`)).find((x) => x.id === t.uid);
      assert.eq(under && under.hasChildren, true, `${layout}: у трекера есть дети`);
      const kids = await env.pages(`/tree/children?layout=${layout}&parentId=${t.uid}&limit=1000`);
      assert.eq(kids.map((x) => [x.kind, x.id]).sort(), [["subdet", a.uid], ["subdet", b.uid]].sort(), `${layout}: дети — поддетекторы`);
      assert.eq(kids.every((x) => x.implements.includes("vms.subdetector/1") && x.hasChildren === false), true, `${layout}: профиль, листья`);
      const flat = (await env.pages(`/tree/children?layout=${layout}&parentId=${cam.id}&limit=1000`)).find((x) => x.id === plain.uid);
      assert.eq(flat && flat.hasChildren, false, `${layout}: у детектора без детей их нет`);
    }
  }, { needs: ["createUnits", "kind:det", "kind:subdet", "getTreeChildren", "layout:detectors", "layout:servers"] });

  test("Правило по subdet.triggered (kinds: [subdet]) проходит проверку; событие не тревога и не в «Что считать тревогой»", async () => {
    const env = await makeEnv();
    const k = await env.ok("GET", "/kinds/subdet");
    const ev = k.events.find((e) => e.id === "subdet.triggered");
    assert.eq([ev && ev.alarm, k.implements], [false, ["vms.subdetector/1"]], "событие объявлено, не тревога");
    const t = await addDet(env, camU, "Трекер", { detectorKind: "other", analyticsKind: "tracker" });
    const s = await addSub(env, t, "dwell", { timeSec: 20 });
    const rule = { name: "Долго у входа — запись", enabled: false, logOnly: false, logOnlySince: null, start: "event", runMode: "always", operatorMenu: false, ratePerMinute: 6, windowSec: 0,
      runAt: null, repeat: "skip", triggers: [{ source: "unit", kinds: ["subdet"], event: "subdet.triggered", target: { include: [{ uid: s.uid }], exclude: [], gone: [], fromEvent: false }, match: {} }], conditions: [],
      steps: [{ type: "unitAction", action: "record", target: { include: [{ uid: cam.id }], exclude: [], gone: [], fromEvent: false }, params: { duration: "min", minutes: 5 } }],
      owner: "admin", purpose: "", serverId: null, runAsRoleId: null, allowChain: true };
    const res = await env.call("POST", "/rules", rule);
    assert.status(res, 201, null, "правило сохранено");
    assert.eq(res.body.triggers[0].kinds, ["subdet"], "триггер по виду subdet");
    const settings = await env.ok("GET", "/settings");
    const bad = await env.call("PATCH", "/settings", { values: { "alarms.domain": ["subdet.triggered"] } }, { "If-Match": `"${settings.version}"` });
    assert.status(bad, 422, "VALIDATION_FAILED", "subdet.triggered — не тревога");
  }, { needs: ["createUnits", "kind:det", "kind:subdet", "patchSettings"] });

  /* ===== PTZ ===== */

  const ptzCam = async (env) => (await env.pages("/units?kind=camera&limit=1000")).find((u) => u.properties.ptz && u.status.link === "online" && (u.properties.presetMax == null || u.properties.presetMax >= 9));
  const presets = (u) => u.properties.presets || [];
  // Номер и имя пресета: поля профиля 1.2 (savedOnDevice, pan, tilt, zoom) судит свой тест
  const nn = (p) => p && { n: p.n, name: p.name };

  test("Пресеты: задать, переименовать, удалить, откат; камера без PTZ — 422 field /properties/ptz", async () => {
    const env = await makeEnv();
    const c = await ptzCam(env);
    const was = presets(c).length;
    const at = (r, n) => presets(r).find((x) => x.n === n);
    const put = (uid, n, body) => env.ok("PUT", `${U(uid)}/presets/${n}`, body);
    // PUT {} сохраняет положение и создаёт запись без подписи; ответ — объект камеры
    const pos = await put(c.uid, 9, {});
    assert.eq([pos.uid, nn(at(pos, 9))], [c.uid, { n: 9, name: "" }], "сохранённый без имени виден");
    assert.ok(c.properties.presetMax >= 9, "предел в записи");
    const set = await put(c.uid, 9, { name: "Ворота" });
    assert.eq(nn(presets(set).at(-1)), { n: 9, name: "Ворота" }, "имя задано, номера по порядку");
    assert.ok(set.version !== c.version, "версия объекта изменилась");
    const same = await put(c.uid, 9, {});
    assert.eq(at(same, 9).name, "Ворота", "без имени — положение, имя прежнее");
    const blank = await put(c.uid, 9, { name: "" });
    assert.eq(nn(at(blank, 9)), { n: 9, name: "" }, "пустое снимает подпись, запись остаётся");
    const made8 = await put(c.uid, 8, { name: "" });
    assert.eq(nn(at(made8, 8)), { n: 8, name: "" }, "PUT {name} создаёт запись, пустое имя тоже");
    assert.status(await env.call("PUT", `${U(c.uid)}/presets/${c.properties.presetMax + 1}`, {}), 404, "NOT_FOUND", "выше предела");
    assert.status(await env.call("DELETE", `${U(c.uid)}/presets/${c.properties.presetMax + 1}`), 404, "NOT_FOUND", "и удаление");
    await env.ok("DELETE", `${U(c.uid)}/presets/8`);
    const gone = await env.ok("DELETE", `${U(c.uid)}/presets/9`);
    assert.eq(presets(gone).length, was, "снимает запись только DELETE");
    assert.eq(presets(await env.ok("DELETE", `${U(c.uid)}/presets/9`)).length, was, "записи нет — отказа нет");
    const op = (await env.ok("GET", "/operations")).items[0];
    assert.eq(op.single && op.items[0].targetId, c.uid, "правка пресетов — в стопке отката");
    const flat = (await env.pages("/units?kind=camera&limit=1000")).find((u) => !u.properties.ptz);
    field(await env.call("PUT", `${U(flat.uid)}/presets/1`, {}), "NOT_SUPPORTED", P("ptz"), "без PTZ");
    assert.eq(presets(await put(flat.uid, 1, { name: "Без PTZ" }))[0].name, "Без PTZ", "имя ptz не судит");
    assert.status(await env.call("PUT", `${U(flat.uid)}/presets/1`, { name: "" }), 200);
    assert.eq(presets(await env.ok("DELETE", `${U(flat.uid)}/presets/1`)).length, 0, "DELETE снимает запись и без ptz");
    kindNo(await env.call("PUT", `${U(FX.devices.find((d) => d.type === "det").id)}/presets/1`, {}), "вид без vms.ptz/1");
    const offline = await env.ok("POST", "/test/events", { type: "device.signal", deviceId: c.uid, online: false });
    assert.eq(offline.applied, true, "камера без связи");
    assert.status(await env.call("PUT", `${U(c.uid)}/presets/7`, {}), 409, "DEVICE_OFFLINE", "положение судит связь");
    assert.status(await env.call("PUT", `${U(c.uid)}/presets/7`, { name: "Ночь" }), 200);
    assert.status(await env.call("DELETE", `${U(c.uid)}/presets/7`), 200);
  }, { needs: ["putUnitPreset", "deleteUnitPreset", "implements:vms.ptz/1"] });

  test("Аренда PTZ: срок от ttlSec, продление, стоп, скорости от -1 до 1", async () => {
    const env = await makeEnv();
    const c = await ptzCam(env);
    const a = await env.ok("PUT", `${U(c.uid)}/ptz`, { pan: 0.5, tilt: -0.5, ttlSec: 3 });
    assert.ok(Date.parse(a.expiresAt) > 0, "срок");
    assert.status(await env.call("PUT", `${U(c.uid)}/ptz`, { pan: 2, ttlSec: 3 }), 422, "VALIDATION_FAILED", "скорость вне диапазона");
    assert.status(await env.call("PUT", `${U(c.uid)}/ptz`, { zoom: 1 }), 422, "VALIDATION_FAILED", "срок обязателен");
    assert.status(await env.call("DELETE", `${U(c.uid)}/ptz`), 204);
    assert.status(await env.call("DELETE", `${U(c.uid)}/ptz`), 204, null, "аренды нет — тоже стоп");
    await env.ok("POST", "/test/events", { type: "device.signal", deviceId: c.uid, online: false, fault: "conn" });
    assert.status(await env.call("PUT", `${U(c.uid)}/ptz`, { pan: 1, ttlSec: 1 }), 409, "DEVICE_OFFLINE", "без связи");
  }, { needs: ["putUnitPtz", "deleteUnitPtz", "implements:vms.ptz/1"] });

  test("PTZ выключен (ptzEnabled: false) — аренда и положение пресета 422 field /properties/ptzEnabled; телеметрия через порт хранится", async () => {
    const env = await makeEnv();
    const c = await ptzCam(env);
    const srv = (await env.pages("/units?kind=server&limit=10"))[0];
    const r = await patch(env, c, { properties: { ptzEnabled: false, ptzSource: "port", ptzPort: { unitId: srv.uid, port: "COM1" }, ptzProtocol: "Pelco-D", ptzAddress: 3 } });
    assert.status(r, 200);
    const off = r.body;
    assert.eq([off.properties.ptzEnabled, off.properties.ptzSource, off.properties.ptzPort, off.properties.ptzAddress], [false, "port", { unitId: srv.uid, port: "COM1" }, 3], "поля телеметрии хранятся");
    field(await env.call("PUT", `${U(c.uid)}/ptz`, { pan: 0.5, ttlSec: 3 }), "NOT_SUPPORTED", P("ptzEnabled"), "аренда при выключенном");
    field(await env.call("PUT", `${U(c.uid)}/presets/1`, {}), "NOT_SUPPORTED", P("ptzEnabled"), "положение при выключенном");
    assert.status(await env.call("PUT", `${U(c.uid)}/presets/1`, { name: "Вход" }), 200, null, "подпись пресета — правка, ptzEnabled её не судит");
    assert.status(await patch(env, await get(env, c.uid), { properties: { ptzAddress: 256 } }), 422, "VALIDATION_FAILED", "адрес до 255");
    const on = await patch(env, await get(env, c.uid), { properties: { ptzEnabled: true } });
    assert.status(on, 200);
    assert.ok(Date.parse((await env.ok("PUT", `${U(c.uid)}/ptz`, { pan: 0.5, ttlSec: 3 })).expiresAt) > 0, "включён — аренда снова есть");
  }, { needs: ["patchUnit", "putUnitPtz", "putUnitPreset", "implements:vms.ptz/1", "kind:server"], layer: "profile:vms.ptz/1", since: "1.1" });

  test("Пресет: savedOnDevice и записанное положение (pan, tilt, zoom); диафрагма в аренде движения", async () => {
    const env = await makeEnv();
    const c = await ptzCam(env);
    const at = (r, n) => presets(r).find((x) => x.n === n);
    const inRange = (p) => ["pan", "tilt"].every((k) => p[k] == null || (p[k] >= -1 && p[k] <= 1)) && (p.zoom == null || (p.zoom >= 0 && p.zoom <= 1));
    // Только имя: положение не записано — savedOnDevice не true, положения нет
    const named = at(await env.ok("PUT", `${U(c.uid)}/presets/9`, { name: "Только имя" }), 9);
    assert.ok(named.savedOnDevice !== true && named.pan == null, "запись только с именем — без положения");
    // Движение с диафрагмой: поле iris принимается, вне диапазона — отказ. С 0.68.0 без диафрагмы — 422 NOT_SUPPORTED, field /iris
    const iris = await env.call("PUT", `${U(c.uid)}/ptz`, { pan: 0.5, iris: 0.5, ttlSec: 3 });
    const noIris = iris.status === 422 && iris.body.code === "NOT_SUPPORTED";
    if (noIris) assert.eq(iris.body.field, "/iris", "диафрагмы нет — поле отказа");
    else { assert.status(iris, 200); assert.ok(Date.parse(iris.body.expiresAt) > 0, "iris в аренде"); }
    if (noIris) await env.ok("PUT", `${U(c.uid)}/ptz`, { pan: 0.5, ttlSec: 3 });
    else assert.status(await env.call("PUT", `${U(c.uid)}/ptz`, { iris: 2, ttlSec: 3 }), 422, "VALIDATION_FAILED", "iris вне диапазона");
    await env.advance(2);
    assert.status(await env.call("DELETE", `${U(c.uid)}/ptz`), 204);
    // Запомнить положение: savedOnDevice true, имя прежнее, положение в диапазоне
    const saved = at(await env.ok("PUT", `${U(c.uid)}/presets/9`, {}), 9);
    assert.eq([saved.name, saved.savedOnDevice], ["Только имя", true], "положение записано, имя прежнее");
    assert.ok(inRange(saved), "pan, tilt от -1 до 1, zoom от 0 до 1");
    // Подпись не трогает положение
    const renamed = at(await env.ok("PUT", `${U(c.uid)}/presets/9`, { name: "Вход 2" }), 9);
    assert.eq([renamed.savedOnDevice, renamed.pan, renamed.tilt, renamed.zoom], [saved.savedOnDevice, saved.pan, saved.tilt, saved.zoom], "имя не меняет положение");
    await env.ok("DELETE", `${U(c.uid)}/presets/9`);
  }, { needs: ["putUnitPreset", "deleteUnitPreset", "putUnitPtz", "deleteUnitPtz", "clock", "implements:vms.ptz/1"], layer: "profile:vms.ptz/1", since: "1.2" });

  test("Туры PTZ (tours): сохранить, изменить, удалить; повтор id, второй тур с idleStartSec и пределы камеры — 422 field /properties/tours", async () => {
    const env = await makeEnv();
    const c = await ptzCam(env);
    const st = (preset, dwellSec, speed) => Object.assign({ preset, dwellSec }, speed ? { speed } : {});
    const a = { id: "a", name: "Вход и двор", steps: [st(1, 10, 50), st(2, 15)], order: "seq", pauseSec: 5, onManual: "pause", resumeSec: 20, resumeFrom: "first", idleStartSec: 120 };
    const r = await patch(env, c, { properties: { tours: [a] } });
    assert.status(r, 200);
    assert.eq(r.body.properties.tours, [a], "тур хранится как есть");
    const b = { id: "b", name: "Ночь", steps: [st(2, 30, 100)], onManual: "stop" };
    const two = await patch(env, r.body, { properties: { tours: [a, b] } });
    assert.status(two, 200);
    assert.eq(two.body.properties.tours.map((t) => t.id), ["a", "b"], "второй тур добавлен, порядок как в запросе");
    // Смысл туров (reason) — поле /properties/tours; ошибка схемы — путь до самого поля внутри tours
    const bad = async (tours, reason, msg, at) => {
      const res = await patch(env, await get(env, c.uid), { properties: { tours } });
      if (reason) { field(res, "VALIDATION_FAILED", P("tours"), msg); assert.eq(res.body.params && res.body.params.reason, reason, `${msg}: причина`); return; }
      field(res, "VALIDATION_FAILED", P(`tours/${at}`), msg);
    };
    await bad([a, Object.assign({}, b, { id: "a" })], "duplicateId", "повтор id");
    await bad([a, Object.assign({}, b, { idleStartSec: 60 })], "idleTwice", "второй тур с запуском без оператора");
    const cur = (await get(env, c.uid)).properties;
    if (cur.tourStepsMax != null) await bad([Object.assign({}, b, { steps: Array.from({ length: cur.tourStepsMax + 1 }, (_, i) => st(1 + (i % 2), 5)) })], "tourStepsMax", "точек больше предела");
    if (cur.tourMax != null) await bad(Array.from({ length: cur.tourMax + 1 }, (_, i) => Object.assign({}, b, { id: `t${i}` })), "tourMax", "туров больше предела");
    await bad([Object.assign({}, b, { steps: [{ preset: 1 }] })], null, "точка без dwellSec", "0/steps/0/dwellSec");
    await bad([Object.assign({}, b, { onManual: "resume" })], null, "onManual вне перечня", "0/onManual");
    const one = await patch(env, await get(env, c.uid), { properties: { tours: [Object.assign({}, b, { name: "Ночь, долго" })] } });
    assert.status(one, 200);
    assert.eq(one.body.properties.tours, [Object.assign({}, b, { name: "Ночь, долго" })], "тур изменён, тур a удалён");
    const none = await patch(env, one.body, { properties: { tours: [] } });
    assert.eq(none.body.properties.tours, [], "пустой список — туров нет");
  }, { needs: ["patchUnit", "implements:vms.ptz/1"], layer: "profile:vms.ptz/1", since: "1.3" });

  // Пункт A10 (профиль vms.ptz/1 1.4): слежение Tag&Track Pro — обзорные камеры и точки калибровки
  test("Tag&Track Pro (tagTrack): сохранить обзорную камеру с 6 точками; меньше 6 точек, точки на одной линии, сама камера, PTZ-камера и неизвестная камера — 422 с field", async () => {
    const env = await makeEnv();
    const c = await ptzCam(env);
    const all = await env.pages("/units?kind=camera&limit=1000");
    const ov = all.find((u) => !u.properties.ptz && u.uid !== c.uid);
    const pt = (x, y, pan, tilt, zoom) => ({ x, y, pan, tilt, zoom });
    const good = [pt(0.15, 0.2, -0.8, -0.1, 0.1), pt(0.5, 0.15, -0.3, -0.05, 0.2), pt(0.85, 0.2, 0.2, -0.1, 0.1), pt(0.2, 0.7, -0.7, 0.3, 0.3), pt(0.55, 0.8, -0.1, 0.4, 0.4), pt(0.9, 0.65, 0.5, 0.25, 0.3)];
    const tt = (overviews, over) => Object.assign({ mode: "auto", objectTimeSec: 20, overviews }, over || {});
    const set = async (value) => patch(env, await get(env, c.uid), { properties: { tagTrack: value } });
    const saved = await set(tt([{ uid: ov.uid, points: good, checkedAt: "2026-11-20T09:30:00Z" }]));
    assert.status(saved, 200);
    assert.eq([saved.body.properties.tagTrack.mode, saved.body.properties.tagTrack.objectTimeSec, saved.body.properties.tagTrack.overviews[0].points.length], ["auto", 20, 6], "настройки сохранены");
    const bad = async (value, at, reason, msg) => {
      const res = await set(value);
      field(res, "VALIDATION_FAILED", P(`tagTrack/overviews/0/${at}`), msg);
      if (reason) assert.eq(res.body.params && res.body.params.reason, reason, `${msg}: причина`);
    };
    await bad(tt([{ uid: ov.uid, points: good.slice(0, 5) }]), "points", null, "пять точек");
    await bad(tt([{ uid: ov.uid, points: good.concat([pt(0.3, 0.3, 0, 0, 0)]).concat(good.slice(0, 4)) }]), "points", null, "больше десяти точек");
    await bad(tt([{ uid: ov.uid, points: good.map((p, i) => pt(0.1 * (i + 1), 0.1 * (i + 1), p.pan, p.tilt, p.zoom)) }]), "points", "collinear", "точки в кадре на одной линии");
    await bad(tt([{ uid: ov.uid, points: good.map((p, i) => pt(p.x, p.y, -0.5 + 0.2 * i, 0.1 + 0.1 * i, p.zoom)) }]), "points", "collinear", "положения PTZ на одной линии");
    await bad(tt([{ uid: c.uid, points: good }]), "uid", "self", "обзорная камера — сама камера");
    const other = all.find((u) => u.properties.ptz && u.uid !== c.uid);
    if (other) await bad(tt([{ uid: other.uid, points: good }]), "uid", "ptz", "обзорная камера — PTZ");
    await bad(tt([{ uid: "9a9a9a9a-0000-4000-8000-000000000000", points: good }]), "uid", null, "камеры нет");
    assert.eq((await get(env, c.uid)).properties.tagTrack.overviews[0].uid, ov.uid, "отказ ничего не менял");
    assert.status(await set({ mode: "bogus" }), 422, "VALIDATION_FAILED", "порядок слежения вне перечня");
    const off = await set({ mode: "off" });
    assert.status(off, 200, null, "слежение выключено, обзорных камер нет");
  }, { needs: ["patchUnit", "implements:vms.ptz/1", "prop:camera.tagTrack"], layer: "profile:vms.ptz/1", since: "1.4" });

  test("Tag&Track Pro (tagTrack): новая камера (POST /units) — те же проверки, что у правки: неизвестная обзорная камера — 422, reason unknown; известная — камера создана", async () => {
    const env = await makeEnv();
    const ov = (await env.pages("/units?kind=camera&limit=1000")).find((u) => !u.properties.ptz);
    const pt = (x, y, pan, tilt, zoom) => ({ x, y, pan, tilt, zoom });
    const good = [pt(0.15, 0.2, -0.8, -0.1, 0.1), pt(0.5, 0.15, -0.3, -0.05, 0.2), pt(0.85, 0.2, 0.2, -0.1, 0.1), pt(0.2, 0.7, -0.7, 0.3, 0.3), pt(0.55, 0.8, -0.1, 0.4, 0.4), pt(0.9, 0.65, 0.5, 0.25, 0.3)];
    const tt = (uid) => ({ mode: "auto", objectTimeSec: 20, overviews: [{ uid, points: good }] });
    const res = await create(env, newCam({ tagTrack: tt("9a9a9a9a-0000-4000-8000-000000000000") }, { name: "Слежение — нет обзорной" }));
    assert.eq(res.failed.map((x) => [x.code, x.field, (x.params || {}).reason]), [["VALIDATION_FAILED", P("tagTrack/overviews/0/uid"), "unknown"]], "обзорной камеры нет");
    const [c] = await made(env, newCam({ tagTrack: tt(ov.uid) }, { name: "Слежение — есть обзорная" }));
    assert.eq(c.properties.tagTrack.overviews[0].uid, ov.uid, "камера создана с обзорной камерой");
  }, { needs: ["createUnits", "implements:vms.ptz/1", "prop:camera.tagTrack"], layer: "profile:vms.ptz/1", since: "1.4" });

  test("Номер потока на устройстве (streamingId, F51): номер, занятый другим потоком камеры, меняется местами в той же правке; свободный номер — без обмена; номер не из списка — 422", async () => {
    const env = await makeEnv();
    const cam = "30000013-0000-4000-8000-000000000000";
    const get = (n) => env.ok("GET", U(`${cam.slice(0, 9)}000${n}${cam.slice(13)}`));
    const [a, b] = [await get(1), await get(2)];
    assert.eq([a.properties.streamingId, b.properties.streamingId, a.properties.streamingIdOptions], [1, 2, [1, 2, 3, 4]], "исходные номера");
    const done = await patch(env, a, { properties: { streamingId: 2 } });
    assert.status(done, 200, undefined, "первому поставили номер второго");
    assert.eq(done.body.properties.streamingId, 2, "в ответе — новый номер");
    const b2 = await get(2);
    assert.eq([(await get(1)).properties.streamingId, b2.properties.streamingId], [2, 1], "второй получил прежний номер первого");
    assert.ok(b2.version !== b.version, "обмен поднял версию второго потока");
    assert.status(await patch(env, b, { properties: { enabled: true } }), 412, "VERSION_MISMATCH", "правка второго потока по прежней версии");
    assert.status(await patch(env, await get(1), { properties: { streamingId: 4 } }), 200, undefined, "свободный номер");
    assert.eq([(await get(1)).properties.streamingId, (await get(2)).properties.streamingId], [4, 1], "обмена нет");
    const bad = await patch(env, await get(1), { properties: { streamingId: 99 } });
    assert.status(bad, 422, "VALIDATION_FAILED", "номера нет в streamingIdOptions");
    assert.eq([bad.body.field, (bad.body.params || {}).reason], ["/properties/streamingId", "notOption"], "поле и причина отказа");
    assert.status(await patch(env, await get(1), { properties: { streamingIdOptions: [9] } }), 422, "VALIDATION_FAILED", "streamingIdOptions — только чтение");
  }, { needs: ["patchUnit", "kind:stream", "prop:stream.streamingId"], layer: "profile:vms.stream/1", since: "1.4" });

  test("Шрифты сервера (fonts, F54): список шрифтов — только чтение", async () => {
    const env = await makeEnv();
    const s = (await env.pages("/units?kind=server&limit=1000"))[0];
    assert.ok(Array.isArray(s.properties.fonts) && s.properties.fonts.includes("Arial"), "сервер отдаёт список шрифтов");
    assert.status(await patch(env, s, { properties: { fonts: [] } }), 422, "VALIDATION_FAILED", "fonts — только чтение");
  }, { needs: ["patchUnit", "kind:server", "prop:server.fonts"], layer: "profile:vms.server/1", since: "1.6" });

  test("Часовой пояс сервера (F375, профиль 1.13): timezones.list называет пояса его системы, timezoneId — только из них; daylightSavingOff — только у Windows; чужие правки пояс не трогают; откат возвращает прежний", async () => {
    const env = await makeEnv();
    const servers = (await env.list("/units?kind=server")).filter((s) => s.status.link === "online" && s.properties.allocated !== false && s.properties.timezoneId !== undefined);
    if (!servers.length) ApiTest.skip("серверы не сообщают часовой пояс");
    const zones = async (s) => {
      const r = await env.call("POST", `${U(s.uid)}/actions/timezones.list`, { params: {} });
      assert.status(r, 200, undefined, "timezones.list");
      return r.body.result.items;
    };
    const patch = async (s, properties) => env.call("PATCH", U(s.uid), { properties }, { "If-Match": `"${(await env.ok("GET", U(s.uid))).version}"` });
    const revert = ApiTest.can("revertOperation") && ApiTest.can("listOperations");
    const undo = async () => {
      const { items } = await env.ok("GET", "/operations");
      assert.eq((await env.finished((await env.ok("POST", `/operations/${items.find((o) => o.revertible).id}/revert`, {})).id)).failed, 0, "шаг отменён");
    };
    const linux = servers.find((s) => s.properties.os !== "windows"), windows = servers.find((s) => s.properties.os === "windows");
    for (const s of [linux, windows].filter(Boolean)) {
      const list = await zones(s), was = s.properties.timezoneId;
      assert.ok(list.length > 1 && list.every((z) => z.id && z.name), "у пояса есть id и название");
      assert.eq(new Set(list.map((z) => z.id)).size, list.length, "id не повторяются");
      assert.ok(list.some((z) => z.id === was), `пояс сервера есть в списке: ${was}`);
      const minutes = ({ name }) => { const m = /UTC([+-])(\d\d):(\d\d)/.exec(name); return m ? Number(`${m[1]}1`) * (m[2] * 60 + Number(m[3])) : 0; };
      assert.ok(list.every((z, i) => !i || minutes(list[i - 1]) <= minutes(z)), "пояса идут по смещению от UTC");
      const next = list.find((z) => z.id !== was).id;
      if (revert) {
        await patch(s, { timezoneId: next });
        await undo();
        assert.eq((await env.ok("GET", U(s.uid))).properties.timezoneId, was, "отмена вернула прежний пояс");
      }
      const res = await patch(s, { timezoneId: next });
      assert.status(res, 200, undefined, "пояс из списка");
      assert.eq(res.body.properties.timezoneId, next, "записан");
      assert.eq((await patch(s, { labels: s.properties.labels || [] })).body.properties.timezoneId, next, "правка другого поля пояс не трогает");
      const bad = await patch(s, { timezoneId: "Nowhere/City" });
      assert.status(bad, 422, "VALIDATION_FAILED", "пояса нет в списке");
      assert.eq(bad.body.field, "/properties/timezoneId", "поле отказа");
      assert.status(await patch(s, { timezoneId: null }), 422, "VALIDATION_FAILED", "без пояса сервер не бывает");
      assert.eq((await env.ok("GET", U(s.uid))).properties.timezoneId, next, "отказ ничего не записал");
    }
    if (windows) {
      assert.eq(typeof windows.properties.daylightSavingOff, "boolean", "у сервера Windows поле есть");
      const res = await patch(windows, { daylightSavingOff: true });
      assert.status(res, 200, undefined, "переход на летнее время выключен");
      assert.eq(res.body.properties.daylightSavingOff, true, "записано");
      if (revert) {
        await undo();
        assert.eq((await env.ok("GET", U(windows.uid))).properties.daylightSavingOff, windows.properties.daylightSavingOff, "отмена вернула прежнее");
      }
    }
    if (linux) {
      assert.ok(!("daylightSavingOff" in linux.properties), "у сервера Linux поля нет");
      const res = await patch(linux, { daylightSavingOff: true });
      assert.status(res, 422, "NOT_SUPPORTED", "сервер Linux");
      assert.eq([res.body.field, res.body.params.reason], ["/properties/daylightSavingOff", "os"], "поле и причина отказа");
    }
  }, { needs: ["listUnits", "getUnit", "patchUnit", "runUnitAction", "kind:server", "prop:server.timezoneId", "action:server/timezones.list"], layer: "profile:vms.server/1", since: "1.13" });

  test("Часовой пояс нового сервера (F375, профиль 1.13): создание и его проверка отклоняют пояс, которого система не знает, и daylightSavingOff у Linux", async () => {
    const env = await makeEnv();
    const row = (properties) => ({ kind: "server", domainId: FX.domains[0].id, properties: { ip: "10.9.9.9", port: 20111, ...properties } });
    for (const [properties, code, field] of [
      [{ timezoneId: "Nowhere/City" }, "VALIDATION_FAILED", "timezoneId"],
      [{ daylightSavingOff: true }, "NOT_SUPPORTED", "daylightSavingOff"],
    ]) {
      const { failed } = await env.ok("POST", "/units", { items: [row(properties)] });
      assert.eq(failed.map((x) => [x.code, x.field]), [[code, `/properties/${field}`]], `создание: ${field}`);
    }
    const { failed } = await env.ok("POST", "/units", { items: [row({ timezoneId: "Europe/Samara" })] });
    assert.eq(failed, [], "пояс из списка");
  }, { needs: ["createUnits", "kind:server", "prop:server.timezoneId"], layer: "profile:vms.server/1", since: "1.13" });

  test("Самодиагностика сервера (selfDiag, A34): значения по умолчанию, правка selfDiag, selfDiagRules — только чтение; прежняя правка selfDiag не трогает", async () => {
    const env = await makeEnv();
    const s = (await env.pages("/units?kind=server&limit=1000"))[0];
    assert.eq(s.properties.selfDiag, true, "служба включена");
    const rules = s.properties.selfDiagRules;
    assert.ok(Array.isArray(rules) && rules.length >= 5 && rules.every((r) => r.id && r.name && r.when && "action" in r), "правила: id, name, when, action");
    const old = await patch(env, s, { name: `${s.name} (проба)` });
    assert.status(old, 200, undefined, "прежняя правка без selfDiag");
    const again = await env.ok("GET", U(s.uid));
    assert.eq([again.properties.selfDiag, again.properties.selfDiagRules], [true, rules], "после чтения selfDiag и правила прежние");
    const off = await patch(env, again, { properties: { selfDiag: false } });
    assert.status(off, 200, undefined, "выключение");
    assert.eq([off.body.properties.selfDiag, off.body.properties.selfDiagRules], [false, rules], "выключено, правила прежние");
    assert.status(await patch(env, off.body, { properties: { selfDiagRules: [] } }), 422, "VALIDATION_FAILED", "selfDiagRules — только чтение");
    assert.status(await patch(env, off.body, { properties: { selfDiag: "no" } }), 422, "VALIDATION_FAILED", "selfDiag — логическое");
    const back = await patch(env, off.body, { properties: { selfDiag: null } });
    assert.status(back, 200, undefined, "null снимает значение");
    assert.eq((await env.ok("GET", U(s.uid))).properties.selfDiag, true, "после null служба снова включена");
  }, { needs: ["listUnits", "patchUnit", "kind:server", "prop:server.selfDiag", "prop:server.selfDiagRules"], layer: "profile:vms.server/1", since: "1.8" });

  test("Надписи камеры 1.11 (F64, F54): до 100 надписей; height, fontName, underline и strikeout хранятся; прежние перечни font и style не меняются", async () => {
    const env = await makeEnv();
    const cam = await env.ok("GET", U("30000013-0000-4000-8000-000000000000"));
    const text = (i) => ({ text: `Т${i}`, pos: [0.1, 0.1], height: 0.2, font: "Arial", fontName: "Tahoma", underline: true });
    const mk = (n) => ({ properties: { overlayTexts: Array.from({ length: n }, (_, i) => text(i)) } });
    assert.status(await patch(env, cam, mk(100)), 200, undefined, "100 надписей");
    const now = await env.ok("GET", U(cam.uid));
    const t0 = now.properties.overlayTexts[0];
    assert.eq([now.properties.overlayTexts.length, t0.height, t0.fontName, t0.underline], [100, 0.2, "Tahoma", true], "сохранились height, fontName, underline");
    assert.status(await patch(env, now, mk(101)), 422, "VALIDATION_FAILED", "101 надпись");
    assert.status(await patch(env, now, { properties: { overlayTexts: [Object.assign(text(0), { height: 1.5 })] } }), 422, "VALIDATION_FAILED", "height больше 1");
    assert.status(await patch(env, now, { properties: { overlayTexts: [Object.assign(text(0), { fontName: "F".repeat(65) })] } }), 422, "VALIDATION_FAILED", "fontName длиннее 64 знаков");
    assert.status(await patch(env, now, { properties: { overlayTexts: [Object.assign(text(0), { style: "underline" })] } }), 422, "VALIDATION_FAILED", "underline — флажок, а не значение style");
    assert.status(await patch(env, now, { properties: { overlayTexts: [Object.assign(text(0), { strikeout: true, style: "bold" })] } }), 200, undefined, "strikeout поверх bold");
  }, { needs: ["patchUnit", "prop:camera.overlayTexts"], layer: "profile:vms.camera/1", since: "1.11" });

  test("Калибровка «рыбьего глаза» (fisheyeCircles, A13): окружность вне 0–1 — 422", async () => {
    const env = await makeEnv();
    const cam = (await env.pages("/units?kind=camera&limit=1000")).find((u) => (u.properties.fisheyeCircles || []).length);
    assert.ok(cam, "в наборе есть камера с калибровкой");
    const c = (r) => ({ properties: { fisheyeCircles: [{ streamId: "main", x: 0.5, y: 0.5, r }] } });
    assert.status(await patch(env, cam, c(0.27)), 200, undefined, "окружность в пределах кадра");
    assert.status(await patch(env, await env.ok("GET", U(cam.uid)), c(1.2)), 422, "VALIDATION_FAILED", "r больше 1");
  }, { needs: ["patchUnit", "prop:camera.fisheyeCircles"], layer: "profile:vms.camera/1", since: "1.11" });

  test("Режим регистратора (1.12, запрос 151202Z, п. 3): streamsMode IP-сервера сервер копирует в камеры каналов; у камеры канала и у регистратора RTSP поле только для чтения", async () => {
    const env = await makeEnv();
    const nvr = await ofKind(env, "ipsrv", (u) => !obs(u).derived && u.properties.subtype === "nvr");
    const chans = () => env.list(`/units?parentId=${nvr.uid}&kind=camera`);
    assert.ok((await chans()).length > 1, "у регистратора несколько камер каналов");
    const set = async (mode) => {
      const now = await get(env, nvr.uid);
      assert.status(await props(env, now, { streamsMode: mode }), 200, undefined, `регистратор: ${mode} — одной правкой`);
      assert.eq([...new Set((await chans()).map((c) => c.properties.streamsMode))], [mode], `камеры каналов получили ${mode}`);
    };
    await set("console");
    const [c] = await chans();
    field(await props(env, c, { streamsMode: "device" }), "VALIDATION_FAILED", P("streamsMode"), "правка поля у камеры канала");
    const [fresh] = await made(env, newCam({ streamsMode: "device" }, { parentId: nvr.uid, domainId: nvr.domainId }));
    assert.eq((await get(env, fresh.uid)).properties.streamsMode, "console", "новая камера канала получила режим регистратора");
    assert.status(await props(env, await get(env, c.uid), { streamsMode: "console" }), 200, undefined, "значение регистратора у камеры канала проходит");
    await set("device");
    const free = await ofKind(env, "camera", (u) => !u.parentId && u.properties.vendor !== "RTSP");
    assert.status(await props(env, free, { streamsMode: "console" }), 200, undefined, "камера не под регистратором правит поле, как раньше");
    const [rtsp] = await made(env, { kind: "ipsrv", name: "Регистратор RTSP", domainId: nvr.domainId, properties: { subtype: "nvr", vendor: "RTSP", ip: "10.7.7.7", port: 554 } });
    field(await props(env, rtsp, { streamsMode: "console" }), "VALIDATION_FAILED", P("streamsMode"), "регистратор RTSP: флажок не включается");
  }, { needs: ["patchUnit", "createUnits", "kind:ipsrv", "kind:camera", "prop:camera.streamsMode", "prop:ipsrv.streamsMode"], layer: "profile:vms.camera/1", since: "1.12" });

  test("Титры кассы (overlayFontStyle, overlayFontHeight, F54): начертание — из перечня; высота — 0,02–0,5", async () => {
    const env = await makeEnv();
    const p = (await env.pages("/units?kind=eventsrc&limit=1000")).find((u) => u.properties.overlayFontStyle);
    assert.ok(p, "в наборе есть касса с начертанием титров");
    assert.status(await patch(env, p, { properties: { overlayFontStyle: ["bold", "underline"], overlayFontHeight: 0.1 } }), 200, undefined, "начертание и высота титров");
    assert.status(await patch(env, await env.ok("GET", U(p.uid)), { properties: { overlayFontStyle: ["shadow"] } }), 422, "VALIDATION_FAILED", "начертания shadow нет");
    assert.status(await patch(env, await env.ok("GET", U(p.uid)), { properties: { overlayFontHeight: 0.9 } }), 422, "VALIDATION_FAILED", "высота больше 0,5");
  }, { needs: ["patchUnit", "kind:eventsrc", "prop:eventsrc.overlayFontStyle"], layer: "profile:vms.pos/1", since: "1.5" });

  /* ===== Источник событий ===== */

  const pos = (over) => ({ kind: "eventsrc", name: "Касса", domainId: d1.id, properties: Object.assign({ vendor: "PosXml", model: "PosXml Device", ip: "10.3.3.3", port: 2600 }, over) });

  test("Команда ptz.test (A12): PTZ-камера — 200; камера без PTZ — 422 NOT_SUPPORTED; PTZ выключен — 422 NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    const run = (uid) => env.call("POST", `/units/${uid}/actions/ptz.test`, {});
    // Камеры — у системы, а не номера набора demo: в one-domain камеры без PTZ с номером из demo нет (запрос владельца 184500Z, п. 3)
    const cams = (await env.pages("/units?kind=camera&limit=1000")).filter((u) => (u.status || {}).link !== "offline");
    const ptzCam = cams.find((u) => u.properties.ptz === true && u.properties.ptzEnabled !== false), plain = cams.find((u) => !u.properties.ptz);
    if (!ptzCam || !plain) ApiTest.skip("нужны камера с PTZ и камера без PTZ на связи");
    assert.status(await run(ptzCam.uid), 200, undefined, "PTZ-камера");
    assert.status(await run(plain.uid), 422, "NOT_SUPPORTED", "камера без PTZ");
    const cam = await env.ok("GET", `/units/${ptzCam.uid}`);
    assert.status(await patch(env, cam, { properties: { ptzEnabled: false } }), 200, undefined, "выключили PTZ");
    assert.status(await run(cam.uid), 422, "NOT_SUPPORTED", "PTZ выключен");
  }, { needs: ["runUnitAction", "listUnits", "implements:vms.ptz/1"], layer: "profile:vms.ptz/1", since: "1.5" });

  test("Источник: 0.0.0.0 и :: — 422 field: /properties/ip; без сервера выбирает система и предупреждает; второй на порт не запустится", async () => {
    const env = await makeEnv();
    assert.eq(await failedOf(env, pos({ ip: "0.0.0.0" })), [["VALIDATION_FAILED", P("ip")]], "все адреса");
    assert.eq(await failedOf(env, pos({ ip: "::" })), [["VALIDATION_FAILED", P("ip")]], "и в IPv6");
    const [a] = await made(env, pos());
    assert.ok(a.properties.serverId && obs(a).faultText, "сервер выбран, предупреждение есть");
    field(await props(env, a, { ip: "::" }), "VALIDATION_FAILED", P("ip"), "и при правке");
    const s = FX.servers.find((x) => x.allocated && x.online && x.id !== a.properties.serverId) || FX.servers.find((x) => x.id === a.properties.serverId);
    const [b] = await made(env, pos({ serverId: a.properties.serverId }));
    assert.eq([b.status.link, /занят/.test(obs(b).faultText)], ["offline", true], "второй на порт — причина в состоянии");
    const moved = await env.ok("PATCH", U(a.uid), { properties: { serverId: s.id } }, v(a));
    assert.eq(moved.properties.serverId, s.id, "сервер источника — свойство");
  }, { needs: ["createUnits", "patchUnit", "kind:eventsrc"] });

  test("Правило: событие text у источника, уточнение по слову; номера нет", async () => {
    const env = await makeEnv();
    const kinds = (await env.ok("GET", "/kinds")).items;
    const has = kinds.filter((k) => (k.events || []).some((e) => e.id === "text")).map((k) => k.kind);
    const e = kinds.find((k) => k.kind === "eventsrc").events.find((x) => x.id === "text");
    assert.eq([has, Object.keys(e.params.properties).sort()], [["eventsrc"], ["line", "word"]], "событие — у вида источника: слово word и (с 0.73.0) строка line, номера нет");
  }, { needs: ["kind:eventsrc"] });

  /* ===== Единицы СКУД ===== */

  const opsOf = (u) => u.properties.operations || obs(u).operations || [];
  const acs = async (env) => {
    const list = await env.pages("/units?limit=1000");
    return { list, root: list.find((u) => u.kind === "acfa" && !u.parentId), lock: list.find((u) => u.kind === "acfa_lock" && opsOf(u).length) };
  };
  const unitRow = (kind, name, properties, parent, over) => Object.assign({ kind, name, parentId: parent.uid, properties }, over);
  const inAcs = { needs: ["createUnits", "patchUnit", "implements:vms.acs/1"] };

  test("Единица СКУД: шаблон из unitOptions, адрес path, правка model — 422; в папку нельзя; родитель — acfa, камера, ipsrv", async () => {
    const env = await makeEnv();
    const { root, list } = await acs(env);
    const [d] = await made(env, unitRow("acfa_lock", "Дверь", { model: "tmpl.door", path: "door/9" }, root));
    assert.eq([d.properties.model, d.properties.path], ["tmpl.door", "door/9"], "создана");
    field(await props(env, d, { model: "tmpl.zone" }), "VALIDATION_FAILED", P("model"), "шаблон не правится");
    assert.eq((await env.ok("PATCH", U(d.uid), { properties: { path: "door/10", properties: { mode: "locked" } } }, v(d))).properties.path, "door/10", "адрес правится");
    assert.eq(await failedOf(env, unitRow("acfa_lock", "Нет шаблона", { model: "нет" }, root)), [["VALIDATION_FAILED", P("model")]], "шаблона нет");
    const f = FX.folders.find((x) => x.domainId === root.domainId);
    assert.eq((await failedOf(env, unitRow("acfa_sensor", "В папку", {}, root, { folders: [f.id] })))[0], ["NOT_SUPPORTED", "/folders"], "папки нет");
    const cam1 = list.find((x) => x.kind === "camera");
    await made(env, unitRow("acfa_sensor", "Считыватель", {}, cam1));
    const ip = list.find((x) => x.kind === "ipsrv" && !obs(x).derived);
    await made(env, unitRow("acfa_lock", "Замок", {}, ip));
    const sensor = list.find((x) => x.kind === "sensor");
    assert.eq(await failedOf(env, unitRow("acfa_lock", "Нельзя", {}, sensor)), [["PARENT_MISMATCH", "/parentId"]], "под датчиком — нет");
  }, inAcs);

  test("Реле: в СКУД заводит оператор, вне СКУД — 422; контроллер: acfa с родителем, без своего подключения, снимается с вложенным", async () => {
    const env = await makeEnv();
    const { root, lock, list } = await acs(env);
    await made(env, unitRow("relay", "Реле двери", { path: "r/1" }, lock));
    const cam1 = list.find((x) => x.kind === "camera");
    assert.eq(await failedOf(env, unitRow("relay", "Реле", {}, cam1)), [["NOT_SUPPORTED", "/kind"]], "под камерой — находка сервера");
    assert.eq(await failedOf(env, unitRow("acfa", "Контроллер", { ip: "10.0.0.5" }, root)), [["NOT_SUPPORTED", P("ip")]], "адреса нет");
    const [c] = await made(env, unitRow("acfa", "Контроллер", { path: "c/1" }, root));
    field(await props(env, c, { vendor: "x" }), "NOT_SUPPORTED", P("vendor"), "подключения нет");
    const [kid] = await made(env, unitRow("acfa_lock", "Дверь", {}, c));
    assert.status(await env.call("DELETE", U(c.uid), undefined, v(c)), 204);
    assert.status(await env.call("GET", U(kid.uid)), 404, "NOT_FOUND", "вложенное снято");
  }, inAcs);

  test("СКУД: Unit.writable — у контроллера без подключения, у системы без адреса; адрес контроллера правится (vms.acs/1 1.6)", async () => {
    const env = await makeEnv();
    const { root } = await acs(env);
    const [c] = await made(env, unitRow("acfa", "Контроллер", { path: "c/2" }, root));
    const link = ["ip", "port", "vendor"];
    assert.ok(Array.isArray(c.writable) && c.writable.includes("name") && c.writable.includes("path"), "имя и адрес контроллера правятся");
    assert.eq(link.filter((k) => c.writable.includes(k)), [], "подключения у контроллера нет");
    const moved = await env.ok("PATCH", U(c.uid), { properties: { path: "c/3" } }, v(c));
    assert.eq(moved.properties.path, "c/3", "адрес контроллера записан");
    field(await props(env, moved, { port: 1 }), "NOT_SUPPORTED", P("port"), "порт контроллера не правится");
    const system = await get(env, root.uid);
    assert.eq([link.filter((k) => !system.writable.includes(k)), system.writable.includes("path")], [[], false], "у системы СКУД подключение правится, адреса нет");
    field(await props(env, system, { path: "x" }), "NOT_SUPPORTED", P("path"), "адрес системы не правится");
  }, Object.assign({ layer: "profile:vms.acs/1", since: "1.7" }, inAcs));

  // Профиль vms.acs/1 1.8 (идея И-35): без команд у новой единицы человек не закончит правило с командой
  test("СКУД (1.8): команды новой единицы и их параметры — из её шаблона; нет шаблона или команд в нём — нет и команд; команды в запросе — 422", async () => {
    const env = await makeEnv();
    const { root } = await acs(env);
    const templates = root.properties.unitOptions || [];
    const same = async (parent, t, label) => {
      const [u] = await made(env, unitRow(t.type, "По шаблону", { model: t.model }, parent));
      const read = await get(env, u.uid);
      const known = (await env.ok("GET", `/kinds/${t.type}`)).schema.properties;
      ["operations", "commands"].forEach((n) => {
        const want = known[n] && (t[n] || []).length ? t[n] : [];
        assert.eq([u.properties[n] || [], read.properties[n] || []], [want, want], `${label}: ${n}`);
      });
      return read;
    };
    const lockT = templates.find((t) => t.type === "acfa_lock" && (t.operations || []).length);
    if (!lockT) ApiTest.skip("у системы СКУД нет шаблона двери с командами");
    const door = await same(root, lockT, "дверь");
    const fenceT = templates.find((t) => t.type === "acfa_fence" && (t.operations || []).length);
    if (fenceT) await same(root, fenceT, "шлейф");
    const relayT = templates.find((t) => t.type === "relay" && (t.operations || []).length);
    if (relayT) await same(door, relayT, "реле под дверью");
    const muteT = templates.find((t) => t.type === "acfa_sensor" && !(t.operations || []).length);
    if (muteT) await same(root, muteT, "считыватель без команд");
    // Дочерняя строка под новым контроллером: шаблоны — у системы выше
    const [box, inner] = await made(env, unitRow("acfa", "Контроллер", {}, root, { children: [{ kind: "acfa_lock", name: "Дверь", properties: { model: lockT.model } }] }));
    assert.eq([inner.parentId, inner.properties.operations, inner.properties.commands || []], [box.uid, lockT.operations, lockT.commands || []], "дочерняя строка");
    const [bare] = await made(env, unitRow("acfa_lock", "Без шаблона", {}, root));
    assert.eq([opsOf(bare), bare.properties.commands || []], [[], []], "шаблона нет — команд нет");
    assert.eq((await failedOf(env, unitRow("acfa_lock", "Свои команды", { model: lockT.model, operations: ["fly"] }, root)))[0][1], P("operations"), "команды только для чтения");
  }, Object.assign({ layer: "profile:vms.acs/1", since: "1.8" }, inAcs));

  test("Команда единицы: выполняется; нет у единицы — 409 DEVICE_REFUSED; нет у вида — 404; без связи — 409 DEVICE_OFFLINE", async () => {
    // Замок, у которого из команд вида осталась одна: остальные объявлены видом, но у единицы их нет (шаблон)
    const lock0 = FX.devices.find((d) => d.type === "acfa_lock" && (d.operations || []).length > 1);
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.map((d) => (d.id === lock0.id ? Object.assign({}, d, { operations: d.operations.slice(0, 1) }) : d)) } });
    const lock = await get(env, lock0.id);
    const run = (uid, id) => env.call("POST", `${U(uid)}/actions/${id}`, {});
    assert.eq(opsOf(lock), lock0.operations.slice(0, 1), "у единицы одна команда");
    const ok = await run(lock.uid, opsOf(lock)[0]);
    assert.status(ok, 200);
    assert.eq(ok.body.result.done, true, "выполнено");
    // Команды вида — из описания (ActionDescriptor); у этой единицы — свои из шаблона (operations)
    const declared = ((await env.ok("GET", "/kinds/acfa_lock")).actions || []).map((a) => a.id);
    const missing = declared.find((id) => !opsOf(lock).includes(id));
    assert.ok(missing, `у вида есть команда, которой нет у единицы: ${declared}`);
    const no = await run(lock.uid, missing);
    assert.status(no, 409, "DEVICE_REFUSED", "у единицы такой команды нет");
    assert.eq([no.body.params.reason, no.body.params.operation], ["noOperation", missing], "причина");
    assert.status(await run(lock.uid, "fly"), 404, "NOT_FOUND", "у вида такой команды нет");
    // Реле: у вида одна команда output, другая — 404 до хука, если и реле её своей не называет
    const relay = await ofKind(env, "relay");
    assert.status(await run(relay.uid, "open"), 404, "NOT_FOUND", "у реле команд СКУД нет");
    const cam1 = await ofKind(env, "camera");
    assert.status(await run(cam1.uid, "open"), 404, "NOT_FOUND", "у камеры команд СКУД нет");
    await env.ok("POST", "/test/events", { type: "device.signal", deviceId: lock.uid, online: false, fault: "conn" });
    assert.status(await run(lock.uid, opsOf(lock)[0]), 409, "DEVICE_OFFLINE");
  }, { needs: ["runUnitAction", "getKind", "kind:acfa_lock"] });

  // Профиль vms.acs/1 1.9 (идея И-39): вид relay общий и знает только output, а реле под дверью называет своими on и off
  test("СКУД (1.9): реле под дверью выполняет команды из своих operations — запросом и шагом операции; чужая — 404; без связи — 409 DEVICE_OFFLINE", async () => {
    const env = await makeEnv();
    const { root } = await acs(env);
    const run = (uid, id, body) => env.call("POST", `${U(uid)}/actions/${id}`, body || {});
    const templates = root.properties.unitOptions || [];
    const lockT = templates.find((t) => t.type === "acfa_lock"), relayT = templates.find((t) => t.type === "relay" && (t.operations || []).length);
    if (!lockT || !relayT) ApiTest.skip("у системы СКУД нет шаблона реле с командами");
    const [door] = await made(env, unitRow("acfa_lock", "Дверь", { model: lockT.model }, root));
    const [relay] = await made(env, unitRow("relay", "Реле", { model: relayT.model }, door));
    const old = FX.devices.find((d) => d.type === "relay" && (d.operations || []).some((x) => x !== "output"));
    for (const uid of [relay.uid].concat(old ? [old.id] : [])) {
      const own = opsOf(await get(env, uid));
      assert.ok(own.length, "у реле есть свои команды");
      for (const id of own) {
        const res = await run(uid, id);
        assert.status(res, 200, null, `реле СКУД: ${id}`);
        assert.eq([res.body.result.done, res.body.unit.uid], [true, uid], `${id}: выполнено`);
      }
    }
    const op = await env.runOperation({ idempotencyKey: key(), items: opsOf(relay).map((action) => ({ uid: relay.uid, action })), expectedVersions: {} });
    assert.eq(op.items.map((x) => x.state), opsOf(relay).map(() => "ok"), "шаги операции");
    assert.status(await run(relay.uid, "open"), 404, "NOT_FOUND", "команды двери у реле нет");
    // Обычное реле своих команд не называет, output — как раньше
    const plain = await ofKind(env, "relay", (u) => !opsOf(u).length);
    if (plain) {
      assert.status(await run(plain.uid, opsOf(relay)[0]), 404, "NOT_FOUND", "обычное реле: команды СКУД нет");
      assert.status(await run(plain.uid, "output", { params: { state: true } }), 200, null, "обычное реле: output");
    }
    // Своя команда, которой не описал вид, у другого объекта СКУД — итог или отказ устройства, но не «нет такой команды» (404)
    const stray = opsOf(root)[0];
    if (stray) {
      const res = await run(root.uid, stray);
      assert.ok(res.status === 200 || (res.status === 409 && res.body.code === "DEVICE_REFUSED"), `система СКУД: ${stray} — ${res.status}`);
      // Встроенный сервер даёт её только правилом
      if (!ApiTest.external) assert.eq([res.status, (res.body.params || {}).reason], [409, "noOperation"], `встроенный сервер: ${stray} у системы СКУД`);
    }
    await env.ok("POST", "/test/events", { type: "device.signal", deviceId: relay.uid, online: false, fault: "conn" });
    assert.status(await run(relay.uid, opsOf(relay)[0]), 409, "DEVICE_OFFLINE", "реле без связи");
  }, Object.assign({ layer: "profile:vms.acs/1", since: "1.9" }, inAcs, { needs: inAcs.needs.concat("runUnitAction", "createOperation") }));

  test("Камера за NAT: правка путём ядра отложена — 409 SERVER_OFFLINE с kept; применяется по часам, событие — с видом camera", async () => {
    const id = "39999999-0000-4000-8000-000000000000";
    const w2c = { id, type: "camera", parentId: null, domainId: d1.id, name: "Камера w2c", online: true, enabled: true, direct: false, writableFields: ["name", "enabled"], version: "1" };
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.concat(w2c) } });
    if (!env.frozen) return "часы системы не остановить: срок отложенной правки не промотать";
    const before = await get(env, id);
    const first = await env.call("PATCH", U(id), { name: "Новое имя" }, v(before));
    assert.status(first, 409, "SERVER_OFFLINE", "принята, срок вышел");
    assert.ok(first.body.params.kept, "имя отложенной правки");
    assert.eq((await get(env, id)).name, before.name, "ещё не применена");
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.changed" && m.entityId === id && seen.push(m.kind), [id]);
    await ApiTest.settle();
    await env.advance(61);
    const done = await get(env, id);
    await ApiTest.settle();
    stop();
    assert.eq(done.name, "Новое имя", "применена с периодом камеры");
    assert.ok(seen.length > 0 && seen.every((k) => k === "camera"), `entity.changed — вид camera, не device: ${seen}`);
  }, { needs: ["patchUnit"] });

  test("Правило: действие unit с operation, событие unit с word; output на реле двери — 422 NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    const lockKind = await env.ok("GET", "/kinds/acfa_lock");
    assert.ok(lockKind.events.some((x) => x.id === "unit") && lockKind.actions.some((x) => x.id === "unit" && x.ruleAction && x.ruleOnly), "объявлены у вида единицы");
    const { list } = await acs(env);
    const by = new Map(list.map((u) => [u.uid, u]));
    const relay = list.find((u) => u.kind === "relay" && by.get(u.parentId)?.kind === "acfa_lock");
    const cur = (await env.list("/rules"))[0];
    const CONTENT = ["name", "enabled", "logOnly", "logOnlySince", "start", "runMode", "operatorMenu", "ratePerMinute", "windowSec", "runAt", "repeat", "triggers", "conditions", "steps", "owner", "purpose", "serverId", "runAsRoleId", "allowChain"];
    const body = (steps) => Object.assign(Object.fromEntries(CONTENT.map((k) => [k, cur[k]])), { steps });
    const target = { include: [{ uid: relay.uid }], exclude: [], gone: [], fromEvent: false };
    const res = await env.call("PUT", `/rules/${cur.id}`, body([{ type: "unitAction", action: "output", target, params: { state: true, pulseMs: 500 } }]), { "If-Match": `"${cur.version}"` });
    assert.status(res, 422, "NOT_SUPPORTED", "команда идёт операцией");
    await env.ok("PUT", `/rules/${cur.id}`, body([{ type: "unitAction", action: "unit", target, params: { operation: "on" } }]), { "If-Match": `"${cur.version}"` });
  }, { needs: ["implements:vms.acs/1"] });

  /* ===== Профиль при добавлении ===== */

  test("Профиль при добавлении: разовый выбор (x-transient), в объекте его нет; default — умолчания; template — копия с камеры той же модели", async () => {
    const env = await makeEnv();
    const [cur] = await made(env, newCam({ configMode: "current" }));
    assert.eq([cur.properties.configMode, cur.properties.res], [undefined, undefined], "current: ничего не меняет, в ответе поля нет");
    const bad = await props(env, cur, { configMode: "default" });
    field(bad, "VALIDATION_FAILED", P("configMode"), "PATCH");
    assert.eq(bad.body.params.keyword, "x-immutable", "только при создании");
    const [def] = await made(env, newCam({ configMode: "default" }));
    assert.ok(def.properties.res && def.properties.fps, "default: умолчания модели");
    assert.eq(await failedOf(env, { kind: "camera", name: "Только адрес", domainId: d1.id, properties: { rtspUrl: "rtsp://1", configMode: "default" } }), [["VALIDATION_FAILED", P("configMode")]], "без модели — нельзя");
    const [src, srcStreams] = await camWith(env, (u, st) => st.length > 1 && u.properties.vendor && u.properties.model && !u.parentId);
    const [good] = await made(env, newCam({ vendor: src.properties.vendor, model: src.properties.model, configMode: "template", templateId: src.uid }));
    const gp = good.properties;
    assert.eq([gp.res, gp.fps, (await streamsOf(env, good.uid)).length, gp.templateId], [src.properties.res, src.properties.fps, srcStreams.length, undefined], "копия потоков, связи нет");
    assert.ok(gp.ip !== src.properties.ip && good.name !== src.name && !gp.recordDetectorIds, "адрес, имя, записи не копируются");
    assert.eq(await failedOf(env, newCam({ model: "Другая", configMode: "template", templateId: src.uid })), [["VALIDATION_FAILED", P("templateId")]], "другая модель");
    assert.eq(await failedOf(env, newCam({ configMode: "template" })), [["VALIDATION_FAILED", P("templateId")]], "нет источника");
  }, { needs: ["createUnits", "patchUnit", "kind:camera"] });

  /* ----- Источник событий (vms.pos/1, контракт 0.5.0): камеры титров, вид титров, разбор чека, приём данных, строки от кассы ----- */

  const posTest = (name, fn, more, since) => test(name, fn, Object.assign({ needs: ["kind:eventsrc", "implements:vms.pos/1", "patchUnit", "createUnits"].concat(more || []) }, since ? { layer: "profile:vms.pos/1", since } : {}));
  const area = (x, y, w, h) => ({ x, y, w, h });
  const posCams = async (env) => (await env.list("/units?kind=camera&limit=1000")).filter((u) => !u.parentId).slice(0, 3);
  const posSrc = (env) => ofKind(env, "eventsrc");

  posTest("Источник событий в папках: свой источник домена — да, источник под IP-сервером — 422 (vms.pos/1 1.10)", async () => {
    const env = await makeEnv();
    const folder = (await env.pages("/units?kind=folder&limit=1000")).find((f) => f.domainId === d1.id);
    const [src] = await made(env, { kind: "eventsrc", name: "POS — в папку", domainId: d1.id, properties: { vendor: "PosXml", ip: "10.9.9.13", port: 2603 } });
    const free = async () => (await env.pages("/units?kind=eventsrc&noFolder=true&limit=1000")).map((u) => u.uid);
    assert.ok((await free()).includes(src.uid), "источник без папки — в отборе noFolder");
    const put = await env.ok("PATCH", U(src.uid), { folders: [folder.uid] }, v(src));
    assert.eq(put.folders, [folder.uid], "источник домена лёг в папку");
    assert.ok(!(await free()).includes(src.uid), "и ушёл из отбора noFolder");
    const child = (await env.pages("/units?kind=eventsrc&limit=1000")).find((u) => u.parentId);
    if (child) field(await patch(env, child, { folders: [folder.uid] }), "NOT_SUPPORTED", "/folders", "источник под IP-сервером ведёт драйвер");
  }, ["kind:folder"], "1.10");

  posTest("Источник событий: несколько камер титров, cameraId (устарело) — первая камера списка", async () => {
    const env = await makeEnv();
    const [a, b, c] = await posCams(env);
    const kind = await env.ok("GET", "/kinds/eventsrc");
    assert.ok(kind.schema.properties.cameraId.deprecated === true && /overlays/.test(kind.schema.properties.cameraId.description), "cameraId помечен устаревшим, описание называет overlays");
    let src = await posSrc(env);
    const list = [{ cameraId: a.uid, area: area(0.1, 0.2, 0.5, 0.4) }, { cameraId: b.uid, area: area(0, 0, 1, 0.3) }];
    src = await env.ok("PATCH", U(src.uid), { properties: { overlays: list } }, v(src));
    assert.eq([src.properties.overlays, src.properties.cameraId], [list, a.uid], "список принят, cameraId — первая камера");
    src = await env.ok("PATCH", U(src.uid), { properties: { cameraId: c.uid } }, v(src));
    assert.eq(src.properties.overlays.map((o) => o.cameraId), [c.uid, b.uid], "cameraId заменил первую камеру, вторая осталась");
    assert.eq(src.properties.overlays[0].area, list[0].area, "камера берёт зону прежней первой");
    src = await env.ok("PATCH", U(src.uid), { properties: { cameraId: b.uid } }, v(src));
    assert.eq(src.properties.overlays.map((o) => o.cameraId), [b.uid], "камера, что уже была в списке, встала первой без повтора");
    assert.eq(src.properties.overlays[0].area, list[0].area, "и взяла зону прежней первой, а не свою");
    field(await props(env, src, { cameraId: src.uid }), "VALIDATION_FAILED", P("cameraId"), "cameraId не камеры");
    src = await env.ok("PATCH", U(src.uid), { properties: { cameraId: a.uid, overlays: [{ cameraId: c.uid, area: area(0, 0, 0.5, 0.5) }] } }, v(src));
    assert.eq([src.properties.overlays.map((o) => o.cameraId), src.properties.cameraId], [[c.uid], c.uid], "оба поля в правке — действует overlays");
    src = await env.ok("PATCH", U(src.uid), { properties: { cameraId: null } }, v(src));
    assert.eq([src.properties.overlays, src.properties.cameraId], [[], null], "cameraId: null очищает список");
    const bad = (properties, msg) => patch(env, src, { properties }).then((res) => field(res, "VALIDATION_FAILED", P("overlays"), msg));
    await bad({ overlays: [list[0], list[0]] }, "камера дважды");
    await bad({ overlays: [{ cameraId: a.uid, area: area(0.6, 0, 0.5, 0.5) }] }, "зона за кадром по x");
    await bad({ overlays: [{ cameraId: a.uid, area: area(0, 0.9, 0.5, 0.2) }] }, "зона за кадром по y");
    await bad({ overlays: [{ cameraId: src.uid, area: area(0, 0, 0.5, 0.5) }] }, "не камера");
    assert.status(await props(env, src, { overlays: [{ cameraId: a.uid, area: area(0, 0, 0, 0.5) }] }), 422, "VALIDATION_FAILED", "ширина 0");
    assert.status(await props(env, src, { overlays: [{ cameraId: a.uid }] }), 422, "VALIDATION_FAILED", "нет зоны");
    const [fresh] = await made(env, newCam({}));
    src = await env.ok("PATCH", U(src.uid), { properties: { overlays: [{ cameraId: fresh.uid, area: area(0, 0, 0.5, 0.5) }, list[0]] } }, v(src));
    const about = async (cam) => (await env.ok("GET", `/journal?deviceId=${cam}&limit=100`)).items.filter((e) => e.deviceId === src.uid).map((e) => e.text);
    await env.ok("POST", "/test/events", { type: "journal.event", deviceId: src.uid, event: { text: "Чек 1", kind: "text", source: "pos" } });
    assert.eq([(await about(fresh.uid)).includes("Чек 1"), (await about(a.uid)).includes("Чек 1")], [true, true], "событие источника видно по каждой камере списка");
    await env.ok("DELETE", U(fresh.uid), undefined, v(fresh));
    await env.ok("POST", "/test/events", { type: "journal.event", deviceId: src.uid, event: { text: "Чек 2", kind: "text", source: "pos" } });
    assert.eq(((await env.ok("GET", "/journal?limit=200")).items.find((e) => e.text === "Чек 2") || {}).cameraId, a.uid, "после удаления первой камеры событие несёт следующую");
    src = await get(env, src.uid);
    assert.eq([src.properties.overlays.map((o) => o.cameraId), src.properties.cameraId], [[a.uid], a.uid], "удалённая камера снята из списка, cameraId — следующая");
    const [created] = await made(env, { kind: "eventsrc", name: "POS — тест", domainId: d1.id, properties: { ip: "10.9.9.10", port: 2600, cameraId: a.uid } });
    assert.eq(created.properties.overlays.map((o) => o.cameraId), [a.uid], "создан со старым cameraId — список из одной камеры");
  });

  posTest("Источник событий: вид титров, разбор чека, флажки слов — хранятся, границы значений", async () => {
    const env = await makeEnv();
    let src = await posSrc(env);
    const set = { overlayFont: "Consolas", overlayFontSize: 14, overlayColor: "#ffee00", overlayBg: "#001122", overlayBgTransparency: 60,
      receiptStartWords: ["ЧЕК"], receiptEndWords: ["ИТОГО", "СПАСИБО"], receiptSplit: "none", ignoreCase: false, billsOnly: true, eraseOnEnd: true,
      overlayDurationSec: 0, words: [{ msg: "ОТМЕНА", color: "#ff4444", bg: "#000000", caseSensitive: true, wholeLine: true, bgEnabled: false }] };
    src = await env.ok("PATCH", U(src.uid), { properties: set }, v(src));
    assert.eq(Object.keys(set).map((k) => src.properties[k]), Object.values(set), "всё сохранено и читается как записано");
    const cases = [["overlayFontSize", 5], ["overlayFontSize", 73], ["overlayColor", "red"], ["overlayBg", "#12345"], ["overlayBgTransparency", 101], ["overlayBgTransparency", -1],
      ["receiptSplit", "both"], ["receiptStartWords", [""]], ["receiptStartWords", [1]], ["ignoreCase", "yes"], ["overlayDurationSec", -1],
      ["words", [{ msg: "A", wholeLine: "да" }]], ["words", [{ msg: "A", other: 1 }]]];
    for (const [name, value] of cases) field(await props(env, src, { [name]: value }), "VALIDATION_FAILED", name === "words" ? P("words/0/" + Object.keys(value[0]).find((k) => k !== "msg")) : name === "receiptStartWords" ? P("receiptStartWords/0") : P(name), `${name} = ${JSON.stringify(value)}`);
    assert.status(await props(env, src, { receiptStartWords: Array.from({ length: 33 }, (_, i) => `w${i}`) }), 422, "VALIDATION_FAILED", "больше 32 слов");
    src = await env.ok("PATCH", U(src.uid), { properties: { overlayDurationSec: null, receiptEndWords: null } }, v(src));
    assert.eq([src.properties.overlayDurationSec, src.properties.receiptEndWords], [undefined, undefined], "null снимает значение");
  });

  posTest("Источник событий: приём данных — RS-232 требует порт и скорость, чужие поля в той же правке — 422, при смене протокола прежние поля снимаются", async () => {
    const env = await makeEnv();
    let src = await posSrc(env);
    assert.status(await props(env, src, { protocol: "rs232" }), 422, "VALIDATION_FAILED", "rs232 без comPort и baudRate");
    assert.status(await props(env, src, { protocol: "rs232", comPort: "COM3" }), 422, "VALIDATION_FAILED", "rs232 без baudRate");
    src = await env.ok("PATCH", U(src.uid), { properties: { protocol: "rs232", comPort: "COM3", baudRate: 19200, parity: "even", encoding: "dos2win" } }, v(src));
    assert.eq([src.properties.comPort, src.properties.baudRate, src.properties.parity, src.properties.encoding], ["COM3", 19200, "even", "dos2win"], "RS-232 сохранён");
    src = await env.ok("PATCH", U(src.uid), { properties: { protocol: "tcp" } }, v(src));
    assert.eq(["comPort", "baudRate", "parity"].map((k) => src.properties[k]), [undefined, undefined, undefined], "при смене протокола поля RS-232 сняты");
    field(await props(env, src, { comPort: "COM1" }), "VALIDATION_FAILED", P("comPort"), "comPort у tcp");
    field(await props(env, src, { protocol: "udp", parity: "odd" }), "VALIDATION_FAILED", P("parity"), "parity у udp");
    field(await props(env, src, { udpMaxPacket: 1024 }), "VALIDATION_FAILED", P("udpMaxPacket"), "udpMaxPacket у tcp");
    src = await env.ok("PATCH", U(src.uid), { properties: { protocol: "udp", udpMaxPacket: 1024 } }, v(src));
    assert.eq(src.properties.udpMaxPacket, 1024, "udpMaxPacket у udp");
    src = await env.ok("PATCH", U(src.uid), { properties: { protocol: "tcp" } }, v(src));
    assert.eq(src.properties.udpMaxPacket, undefined, "udpMaxPacket снят вместе с udp");
    for (const [name, value] of [["protocol", "serial"], ["baudRate", 1234], ["encoding", "koi8"], ["udpMaxPacket", 0], ["parserFile", "шаблон.xml"], ["processing", "xml"], ["timeoutMs", 5], ["timeoutMs", 3001], ["timeOffsetMs", 5001], ["retalix", 1]])
      field(await props(env, src, { [name]: value }), "VALIDATION_FAILED", P(name), `${name} = ${JSON.stringify(value)}`);
    const ok = { terminalType: "XML PROTOCOL", parserFile: "pos_kassa3.prl", processing: "event", timeoutMs: 250, timeOffsetMs: -300, retalix: true };
    src = await env.ok("PATCH", U(src.uid), { properties: ok }, v(src));
    assert.eq(Object.keys(ok).map((k) => src.properties[k]), Object.values(ok), "разбор данных хранится как записан");
    const [made1] = await made(env, { kind: "eventsrc", name: "POS — RS-232", domainId: d1.id, properties: { vendor: "POSLegacy", protocol: "rs232", comPort: "COM1", baudRate: 9600 } });
    assert.eq(made1.properties.protocol, "rs232", "создан с RS-232");
    assert.eq(await failedOf(env, { kind: "eventsrc", name: "POS — без порта", domainId: d1.id, properties: { vendor: "POSLegacy", protocol: "rs232" } }).then((x) => x[0][0]), "VALIDATION_FAILED", "создание rs232 без comPort");
  });

  const parse = (env, uid, params) => env.call("POST", `${U(uid)}/actions/pos.parse`, { params: params || {} });
  const parsed = async (env, uid, params) => { const r = await parse(env, uid, params); assert.status(r, 200, null, `pos.parse ${JSON.stringify(params)}`); return r.body.result; };
  const parseNeeds = ["action:eventsrc/pos.parse", "runUnitAction"];

  posTest("Источник событий: pos.parse (1.9) — кодировка и режим обработки меняют строки, настройки запроса не сохраняются, pos/raw прежний", async () => {
    const env = await makeEnv();
    const [src] = await made(env, { kind: "eventsrc", name: "POS — разбор", domainId: d1.id, properties: { vendor: "PosXml", ip: "10.9.9.11", port: 2601 } });
    await env.ok("POST", "/test/events", { type: "pos.raw", deviceId: src.uid, text: "ЧЕК 1" });
    await env.ok("POST", "/test/events", { type: "pos.raw", deviceId: src.uid, text: '{"titles":{"text_message":"ИТОГО 10"}}' });
    const raw = await env.ok("GET", `${U(src.uid)}/pos/raw`);
    const line = await parsed(env, src.uid);
    assert.eq([line.parser, line.problem, line.skipped, line.items.map((x) => x.text)], [null, null, 0, raw.items.map((x) => x.text)], "без парсера построчно — строки как пришли");
    assert.ok(Number.isInteger(line.receiptLinesMax) && line.receiptLinesMax > 0, "предел строк чека");
    // В какой кодировке строка из POST /test/events доходит до драйвера, контракт не говорит: стенд — Windows-1251
    if (env.builtin) assert.ok((await parsed(env, src.uid, { encoding: "utf8" })).items[0].text !== "ЧЕК 1", "не та кодировка — текст испорчен");
    const json = await parsed(env, src.uid, { processing: "json" });
    assert.eq([json.items.map((x) => x.text), json.skipped], [["ИТОГО 10"], 1], "JSON: строка не в JSON не передана");
    assert.eq((await parsed(env, src.uid, { limit: 1 })).items.length, 1, "limit — последние строки");
    const now = await get(env, src.uid);
    assert.eq([now.version, now.properties.encoding, now.properties.processing], [src.version, src.properties.encoding, src.properties.processing], "команда ничего не сохранила");
    assert.eq(await env.ok("GET", `${U(src.uid)}/pos/raw`), raw, "сырые строки прежние");
    assert.status(await parse(env, src.uid, { encoding: "koi8" }), 422, "VALIDATION_FAILED", "нет такой кодировки");
    assert.status(await parse(env, src.uid, { parserFile: "a.xml" }), 422, "VALIDATION_FAILED", "не .txt и не .prl");
    assert.status(await parse(env, src.uid, { limit: 201 }), 422, "VALIDATION_FAILED", "limit больше 200");
  }, parseNeeds, "1.9");

  posTest("Источник событий: pos.parse (1.9) — файл парсера: функции и границы чека, причины отказа; сам путь сервер принимает без проверки", async () => {
    const env = await makeEnv();
    const dir = "C:\\AxxonSoft\\POS\\";
    const src = (await env.pages("/units?kind=eventsrc&limit=1000")).find((u) => u.uid.startsWith("30000338"));
    if (!src || !env.builtin) ApiTest.skip("файлы парсера и источник 30000338 есть только у стенда с набором demo");
    const ok = await parsed(env, src.uid, { encoding: "utf8", parserFile: `${dir}pos_xml.txt` });
    assert.eq([ok.problem, ok.parser.format, ok.parser.functions, ok.parser.start, ok.parser.end], [null, "xml", 4, ["2000"], ["2001"]], "парсер прочитан");
    assert.eq(ok.items.map((x) => [x.text, x.mark]), [["ЧЕК 4512   КАССИР Иванова", "start"], ["Молоко 3,2% 1 л   89,90", undefined], ["Хлеб бородинский   54,00", undefined], ["ИТОГО 143,90", undefined], ["КОНЕЦ ЧЕКА 4512", "end"]], "строки по шаблону");
    assert.eq(ok.skipped, 1, "функция, которой парсер не знает, пропущена");
    const why = async (params) => ((await parsed(env, src.uid, params)).problem || {}).reason;
    assert.eq(await why({ parserFile: "C:\\AxxonSoft\\POS (черновики)\\pos_xml_no_end.txt" }), "noEpilog", "нет EPILOG");
    assert.eq(await why({ parserFile: `${dir}nofile.txt` }), "notFound", "нет файла");
    assert.eq(await why({ parserFile: "pos_kassa3.txt" }), "format", "имя без папки");
    assert.eq(await why({ parserFile: `${dir}pos_kassa.prl` }), "driver", "PosXml не читает .prl");
    assert.eq(await why({ vendor: "POSLegacy", terminalType: "None", parserFile: `${dir}pos_xml.txt` }), "terminalType", "XML — только с типом XML PROTOCOL");
    assert.eq(await why({ vendor: "POSLegacy", terminalType: "XML PROTOCOL", parserFile: `${dir}pos_xml.txt` }), undefined, "POSLegacy с XML PROTOCOL читает .txt");
    assert.eq(await why({ vendor: "POSLegacy", terminalType: "None", parserFile: `${dir}pos_kassa.prl` }), undefined, "POSLegacy читает .prl");
    const saved = await env.ok("PATCH", U(src.uid), { properties: { parserFile: `${dir}nofile.txt` } }, v(src));
    assert.eq([saved.properties.parserFile, await why()], [`${dir}nofile.txt`, "notFound"], "путь сохранён без проверки, причину называет команда");
  }, parseNeeds, "1.9");

  posTest("Источник событий: pos.parse (1.9) — права: свои строки — уровень SEARCH, другой файл парсера — ещё и edit на сервер источника", async () => {
    const base = FX.access.roles.find((r) => !r.global.unr && !Object.keys(r.folderAccess).length);
    const src = FX.devices.find((x) => x.type === "eventsrc" && x.serverId);
    if (!base || !src) ApiTest.skip("нет роли без прав на папки или источника с сервером");
    const asRole = (pos) => {
      const role = Object.assign(JSON.parse(JSON.stringify(base)), { id: "8fff0169-0000-4000-8000-000000000003", name: "Кассы", kindAccess: Object.assign({}, base.kindAccess, { pos }) });
      const user = Object.assign(JSON.parse(JSON.stringify(FX.access.users.find((u) => u.id !== FX.me.userId))), { id: "9fff0169-0000-4000-8000-000000000004", login: "pos-view", roleIds: [role.id], roleUntil: {} });
      return makeEnv({ actAs: user.login, fixturePatch: { access: { roles: FX.access.roles.concat([role]), users: FX.access.users.concat([user]) } } });
    };
    assert.status(await parse(await asRole("TITLES"), src.id), 403, "PERMISSION_DENIED", "титры без поиска");
    const env = await asRole("SEARCH");
    assert.status(await parse(env, src.id, { processing: "json" }), 200, null, "свои строки");
    assert.status(await parse(env, src.id, { parserFile: "C:\\чужая\\папка\\x.txt" }), 403, "PERMISSION_DENIED", "чужой файл сервера");
    assert.status(await parse(env, src.id, { parserFile: null }), 200, null, "без парсера");
  }, parseNeeds, "1.9");

  posTest("Источник событий: удаление (1.9) — сам по себе удаляется, под IP-сервером его ведёт драйвер", async () => {
    const env = await makeEnv();
    const all = await env.pages("/units?kind=eventsrc&limit=1000");
    const [one] = await made(env, { kind: "eventsrc", name: "POS — удалить", domainId: d1.id, properties: { vendor: "PosXml", ip: "10.9.9.12", port: 2602 } });
    assert.status(await env.call("DELETE", U(one.uid), undefined, v(one)), 204, undefined, "источник удалён");
    assert.status(await env.call("GET", U(one.uid)), 404, undefined, "его больше нет");
    const [two] = await made(env, { kind: "eventsrc", name: "POS — удалить 2", domainId: d1.id, properties: { vendor: "PosXml", ip: "10.9.9.12", port: 2602 } });
    const res = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: two.uid, version: two.version }] });
    assert.eq([res.done, res.failed], [[two.uid], []], "группой — тоже");
    const inside = all.find((u) => u.parentId);
    if (inside) assert.status(await env.call("DELETE", U(inside.uid), undefined, v(inside)), 422, "NOT_SUPPORTED", "источник IP-сервера не удаляется");
  }, ["deleteUnit", "deleteObjects"], "1.9");

  posTest("Источник событий: последние сырые строки кассы — порядок, limit, кладёт POST /test/events", async () => {
    const env = await makeEnv();
    const src = await posSrc(env);
    const raw = (q) => env.ok("GET", `${U(src.uid)}/pos/raw${q || ""}`);
    const first = (await raw()).items;
    assert.ok(first.length > 0 && first.every((x) => typeof x.text === "string" && !Number.isNaN(Date.parse(x.at))), "у каждой строки at и text");
    assert.ok(first.every((x, i) => !i || Date.parse(x.at) >= Date.parse(first[i - 1].at)), "от старых к новым");
    assert.eq((await raw("?limit=3")).items, first.slice(-3), "limit — последние строки");
    await env.ok("POST", "/test/events", { type: "pos.raw", deviceId: src.uid, text: "ЧЕК 777  ИТОГО 10,00" });
    const last = (await raw("?limit=1")).items[0];
    assert.eq(last.text, "ЧЕК 777  ИТОГО 10,00", "подложенная строка — последняя");
    await env.ok("POST", "/test/events", { type: "pos.raw", deviceId: src.uid, text: "Старая", at: "2020-01-01T00:00:00Z" });
    const ord = (await raw("?limit=200")).items;
    assert.eq([ord[0].text, ord.at(-1).text, ord.length], ["Старая", "ЧЕК 777  ИТОГО 10,00", 2], "первая подложенная строка начала список с пустого (пример чека не хранится); строка со старым at — в начало");
    await env.ok("POST", "/test/events", { type: "pos.raw", deviceId: src.uid, clear: true });
    assert.eq((await raw()).items, [], "clear: true — строк нет, примера чека нет");
    for (let i = 0; i < 210; i++) await env.ok("POST", "/test/events", { type: "pos.raw", deviceId: src.uid, text: `строка ${i}` });
    const kept = (await raw("?limit=200")).items;
    assert.eq([kept.length, kept[0].text, kept[199].text], [200, "строка 10", "строка 209"], "сервер хранит последние 200 строк");
    for (const q of ["?limit=0", "?limit=201", "?limit=abc"]) field(await env.call("GET", `${U(src.uid)}/pos/raw${q}`), "VALIDATION_FAILED", "/limit", `limit${q}`);
    field(await env.call("POST", "/test/events", { type: "pos.raw", deviceId: src.uid, text: "" }), "VALIDATION_FAILED", "text", "пустая строка");
    const [camera] = await posCams(env);
    field(await env.call("GET", `${U(camera.uid)}/pos/raw`), "NOT_SUPPORTED", "/kind", "камера не источник событий");
    field(await env.call("POST", "/test/events", { type: "pos.raw", deviceId: camera.uid, text: "x" }), "NOT_SUPPORTED", "/kind", "строку камере не подложить");
    assert.status(await env.call("GET", `${U("30009999-0000-4000-8000-000000000000")}/pos/raw`), 404, "NOT_FOUND", "нет объекта");
  }, ["listUnitPosRaw"]);

  test("Метки, тревожные виды, строка записи: хранятся; состояние только чтение", async () => {
    const env = await makeEnv();
    const c = (await env.pages("/units?kind=camera&limit=1000")).find((u) => u.properties.archiveId);
    const res = await env.ok("PATCH", U(c.uid), { properties: { labels: ["gpu"], alarmKinds: ["motion"] } }, v(c));
    assert.eq([res.properties.labels, res.properties.alarmKinds], [["gpu"], ["motion"]], "камера");
    const srv = (await env.ok("GET", "/kinds")).items.find((k) => (k.implements || []).includes("vms.server/1"));
    const labels = srv ? (((srv.schema.properties.labels || {}).items || {}).examples || []) : [];
    assert.ok((await env.ok("GET", "/kinds/camera")).events.some((e) => e.id === "motion") && labels.length > 0, "варианты: события вида, метки — examples у labels сервера");
    const a = FX.archives.find((x) => x.id !== c.properties.archiveId);
    const x = await env.ok("PATCH", U(c.uid), { properties: { extraArchives: [{ archiveId: a.id, recordMode: "always", labels: ["archive"] }] } }, v(res));
    assert.eq(x.properties.extraArchives[0].labels, ["archive"], "метка строки записи");
    field(await props(env, x, { recordState: "ok" }), "VALIDATION_FAILED", P("recordState"), "состояние — status.observed, не свойство");
  }, { needs: ["patchUnit", "kind:camera", "testEvent"] });

  // С профиля vms.detector/1 1.10 (пробелы C7, C9): калибровка перспективы нивелирными рейками; декодер и процессор из устройств сервера
  test("Рейки, декодер и процессор (1.10): levelingRods — три рейки не на одной прямой, не трекер — 422; processor — из устройств сервера, enum в схеме объекта; decoder gpu и npu — только с устройством", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/det"), lr = kind.schema.properties.levelingRods;
    assert.eq([lr.maxItems, lr.items.required, kind.schema.properties.decoder.enum], [32, ["points", "heightM"], ["auto", "cpu", "gpu", "npu"]], "схема вида");
    const rod = (x0, y0, x1, y1, h) => ({ points: [[x0, y0], [x1, y1]], heightM: h || 1.7 });
    const good = [rod(0.2, 0.9, 0.2, 0.7), rod(0.8, 0.8, 0.8, 0.6), rod(0.5, 0.4, 0.5, 0.3, 1.8)];
    const trk = await addDet(env, camU, "Трекер с рейками", { detectorKind: "other", analyticsKind: "tracker", objectCalibration: true, levelingRods: good });
    assert.eq([trk.properties.objectCalibration, trk.properties.levelingRods], [true, good], "создан с тремя рейками");
    let r = await props(env, trk, { levelingRods: good.slice(0, 2) });
    field(r, "VALIDATION_FAILED", P("levelingRods"), "две рейки");
    assert.eq(r.body.params.reason, "fewRods", "reason fewRods");
    r = await props(env, trk, { levelingRods: [rod(0.1, 0.9, 0.1, 0.7), rod(0.5, 0.9, 0.5, 0.7), rod(0.9, 0.9, 0.9, 0.7)] });
    field(r, "VALIDATION_FAILED", P("levelingRods"), "основания на одной прямой");
    assert.eq(r.body.params.reason, "collinear", "reason collinear");
    field(await props(env, trk, { levelingRods: [rod(0.2, 0.9, 0.2, 0.7, 11), good[1], good[2]] }), "VALIDATION_FAILED", P("levelingRods/0/heightM"), "высота рейки выше 10 м");
    field(await props(env, trk, { levelingRods: [{ points: [[0.2, 0.9]], heightM: 1.7 }, good[1], good[2]] }), "VALIDATION_FAILED", P("levelingRods/0/points"), "у рейки одна точка");
    assert.eq((await props(env, trk, { levelingRods: [] })).status, 200, "пустой список снимает рейки");
    const mo = await addDet(env, camU, "Движение без реек", { detectorKind: "motion", sensitivity: 10 });
    r = await props(env, mo, { levelingRods: good });
    field(r, "VALIDATION_FAILED", P("levelingRods"), "рейки у детектора движения");
    assert.eq(r.body.params.reason, "notCalibration", "reason notCalibration");
    field(await props(env, mo, { objectCalibration: true }), "VALIDATION_FAILED", P("objectCalibration"), "калибровка у детектора движения");
    // Семейство: у движения поле скрыто, у трекера — нет
    const sm = await env.ok("GET", U(mo.uid) + "/schema"), st = await env.ok("GET", U(trk.uid) + "/schema");
    assert.eq([!!sm.properties.levelingRods["x-hidden"], !!st.properties.levelingRods["x-hidden"], st.properties.levelingRods["x-ui-group"].text], [true, false, "Калибровка"], "x-hidden по семейству");
    // Устройства сервера: processor — id из computeDevices, decoder gpu и npu — только если такое устройство есть
    const servers = (await env.list("/units?kind=server")).filter((x) => x.status.link === "online" && x.properties.allocated !== false);
    const dev = (x) => x.properties.computeDevices || [];
    const withGpu = servers.find((x) => dev(x).some((d) => d.kind === "gpu")), noNpu = servers.find((x) => !dev(x).some((d) => d.kind === "npu"));
    assert.ok(servers.every((x) => dev(x).some((d) => d.id === "cpu")), "у каждого сервера есть cpu");
    assert.ok(withGpu && noNpu, "в наборе есть сервер с видеокартой и сервер без нейропроцессора");
    const on = await addDet(env, camU, "Нейросеть на сервере", { detectorKind: "other", analyticsKind: "neural", serverId: withGpu.uid, processor: "gpu0", decoder: "gpu" });
    assert.eq([on.properties.processor, on.properties.decoder], ["gpu0", "gpu"], "gpu0 и декодер gpu на сервере с видеокартой");
    const sc = await env.ok("GET", U(on.uid) + "/schema");
    assert.eq(sc.properties.processor.enum, dev(withGpu).map((d) => d.id), "enum у processor — id устройств сервера детектора");
    r = await props(env, on, { processor: "tpu9" });
    field(r, "VALIDATION_FAILED", P("processor"), "нет такого устройства");
    assert.eq([r.body.params.reason, r.body.params.devices], ["unknownDevice", dev(withGpu).map((d) => d.id)], "reason и devices");
    const other = await addDet(env, camU, "Нейросеть на другом сервере", { detectorKind: "other", analyticsKind: "neural", serverId: noNpu.uid, decoder: "cpu" });
    r = await props(env, other, { decoder: "npu" });
    field(r, "VALIDATION_FAILED", P("decoder"), "декодер npu без нейропроцессора");
    assert.eq(r.body.params.reason, "noDevice", "reason noDevice");
    assert.eq((await props(env, other, { decoder: "auto" })).status, 200, "auto — всегда");
    assert.eq(await failedOf(env, det(camU, "Нейросеть без устройства", { detectorKind: "other", analyticsKind: "neural", serverId: noNpu.uid, processor: "npu" })), [["VALIDATION_FAILED", P("processor")]], "и при создании");
  }, { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:det", "prop:det.analyticsKind", "kind:server", "prop:det.levelingRods", "prop:det.processor"], layer: "profile:vms.detector/1", since: "1.10" });

  // С профиля vms.server/1 1.5 (пробел C9): computeDevices — только чтение
  test("Вычислительные устройства сервера (1.5): computeDevices — id, вид, имя; только чтение", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/server");
    assert.eq([kind.schema.properties.computeDevices.readOnly, kind.schema.properties.computeDevices.items.properties.kind.enum], [true, ["cpu", "gpu", "intel", "npu"]], "схема вида");
    const servers = await env.list("/units?kind=server");
    const s = servers.find((x) => x.status.link === "online" && (x.properties.computeDevices || []).length > 1);
    assert.ok(s, "есть сервер с несколькими устройствами");
    assert.ok(s.properties.computeDevices.every((d) => d.id && d.kind && d.name), "у устройства id, вид и имя");
    assert.eq(s.properties.computeDevices[0], { id: "cpu", kind: "cpu", name: "CPU" }, "первым — процессор");
    assert.status(await env.call("PATCH", U(s.uid), { properties: { computeDevices: [] } }, v(s)), 422, "VALIDATION_FAILED", "только чтение");
  }, { needs: ["patchUnit", "kind:server", "prop:server.computeDevices"], layer: "profile:vms.server/1", since: "1.5" });

  // С профиля vms.detector/1 1.10 (пробел C18): поля детекторов лиц и номеров по семейству
  test("Детекторы лиц и номеров (1.10): liveness, faceAttributes, repeatFilter, countries, vehicleAttributes — по семейству; чужое семейство — 422", async () => {
    const env = await makeEnv();
    const live = { algorithm: "photo2", threshold: 40 }, attrs = { ageGender: true, algorithm: "fast" }, rep = { enabled: true, similarity: 90, periodSec: 300 };
    const face = await addDet(env, camU, "Лица", { detectorKind: "other", analyticsKind: "faceVA", liveness: live, faceAttributes: attrs, repeatFilter: rep });
    assert.eq([face.properties.liveness, face.properties.faceAttributes, face.properties.repeatFilter], [live, attrs, rep], "детектор лиц создан");
    const plate = await addDet(env, camU, "Номера", { detectorKind: "lpr", sensitivity: 10, countries: ["RU", "BY"], vehicleAttributes: true, repeatFilter: { enabled: true, periodSec: 60 } });
    assert.eq([plate.properties.countries, plate.properties.vehicleAttributes], [["RU", "BY"], true], "детектор номеров создан");
    // Чужое семейство
    const cases = [[plate, { liveness: live }, "notFace"], [plate, { faceAttributes: attrs }, "notFace"], [face, { countries: ["RU"] }, "notPlate"], [face, { vehicleAttributes: true }, "notPlate"]];
    for (const [d, set, reason] of cases) {
      const r = await props(env, d, set);
      field(r, "VALIDATION_FAILED", P(Object.keys(set)[0]), `${Object.keys(set)[0]} не у своего семейства`);
      assert.eq(r.body.params.reason, reason, `reason ${reason}`);
    }
    const mo = await addDet(env, camU, "Движение без повторов", { detectorKind: "motion", sensitivity: 10 });
    assert.eq((await props(env, mo, { repeatFilter: rep })).body.params.reason, "notRepeat", "repeatFilter у движения");
    // Пределы схемы
    field(await props(env, plate, { countries: ["ru"] }), "VALIDATION_FAILED", P("countries/0"), "код страны — две заглавные буквы");
    field(await props(env, face, { liveness: { threshold: 0 } }), "VALIDATION_FAILED", P("liveness/threshold"), "порог живости 1–100");
    field(await props(env, face, { repeatFilter: { periodSec: 0 } }), "VALIDATION_FAILED", P("repeatFilter/periodSec"), "период повторов от 1 с");
    // x-hidden по семейству
    const sf = await env.ok("GET", U(face.uid) + "/schema"), sp = await env.ok("GET", U(plate.uid) + "/schema");
    assert.eq([!!sf.properties.liveness["x-hidden"], !!sf.properties.countries["x-hidden"], !!sp.properties.countries["x-hidden"], !!sp.properties.liveness["x-hidden"]], [false, true, false, true], "поля видны только своему семейству");
  }, { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:det", "prop:det.analyticsKind", "prop:det.liveness", "prop:det.countries"], layer: "profile:vms.detector/1", since: "1.10" });

  // С профиля vms.detector/1 1.10 (пробел C25): маскирование по людям — значение detectorKind privacy и поле камеры maskPeople
  test("Маскирование по людям (1.10): detectorKind privacy, maskParts; у камеры maskPeople; maskParts у другого вида — 422", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/det");
    assert.ok(kind.schema.properties.detectorKind.enum.includes("privacy") && kind.schema.properties.detectorKind["x-enum-labels"].privacy.text, "privacy — значение detectorKind с подписью");
    const pm = await addDet(env, camU, "Маска по людям", { detectorKind: "privacy", maskParts: ["head", "hands"], recordMask: true });
    assert.eq([pm.properties.detectorKind, pm.properties.maskParts, pm.properties.recordMask], ["privacy", ["head", "hands"], true], "детектор создан");
    field(await props(env, pm, { maskParts: ["head", "wings"] }), "VALIDATION_FAILED", P("maskParts/1"), "часть тела вне перечня");
    const mo = await addDet(env, camU, "Движение без маски", { detectorKind: "motion", sensitivity: 10 });
    const r = await props(env, mo, { maskParts: ["head"] });
    field(r, "VALIDATION_FAILED", P("maskParts"), "maskParts у движения");
    assert.eq(r.body.params.reason, "notPrivacy", "reason notPrivacy");
    const sp = await env.ok("GET", U(pm.uid) + "/schema");
    assert.eq([!!sp.properties.maskParts["x-hidden"], !!sp.properties.zoneTo["x-hidden"], !!sp.properties.sensitivity["x-hidden"]], [false, true, true], "у маскирования видны свои поля");
    // Камера: поле отдельное от областей privacyMasks
    const c = await get(env, camU.uid);
    assert.ok((await env.ok("GET", "/kinds/camera")).schema.properties.privacyMasks, "privacyMasks камеры на месте");
    const done = await env.ok("PATCH", U(c.uid), { properties: { maskPeople: true } }, v(c));
    assert.eq([done.properties.maskPeople, done.properties.privacyMasks], [true, c.properties.privacyMasks], "maskPeople сохранён, области не тронуты");
    field(await props(env, done, { maskPeople: "да" }), "VALIDATION_FAILED", P("maskPeople"), "maskPeople — логическое");
  }, { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:det", "prop:det.recordMask", "kind:camera", "prop:det.maskParts", "prop:camera.maskPeople"], layer: "profile:vms.detector/1", since: "1.10" });

  // С профиля vms.detector/1 1.10 (пробел C15): команда defaults вида det
  test("Сброс детектора (1.10): defaults — all, visual, config; отдаёт записанные поля как null, ничего не меняет; применяется правкой", async () => {
    const env = await makeEnv();
    const act = (await env.ok("GET", "/kinds/det")).actions.find((a) => a.id === "defaults");
    assert.eq([act.execution, act.scope, act.params.properties.mode.enum, !!act.group], ["instant", ["unit"], ["all", "visual", "config"], true], "описание команды");
    const d = await addDet(env, camU, "Для сброса", { detectorKind: "motion", sensitivity: 17, minDurationSec: 3, zone: { shape: "rect", points: [[0.1, 0.1], [0.9, 0.9]] }, objectSize: { min: [0.02, 0.04], max: [0.5, 0.6] }, showTracks: true });
    const run = (params) => env.call("POST", `/units/${d.uid}/actions/defaults`, { params });
    const keys = async (params) => { const r = await run(params); assert.status(r, 200, null, `defaults ${JSON.stringify(params)}`); return r.body.result; };
    const all = await keys({}), vis = await keys({ mode: "visual" }), cfg = await keys({ mode: "config" });
    assert.eq(all.mode, "all", "нет mode — all");
    assert.eq(Object.keys(vis.properties).sort(), ["objectSize", "zone"], "visual — то, что рисуют на кадре");
    assert.eq(Object.keys(cfg.properties).sort(), ["minDurationSec", "showTracks"], "config — остальное записанное; чувствительность, вид и поток не сбрасываются");
    assert.eq(Object.keys(all.properties).sort(), ["minDurationSec", "objectSize", "showTracks", "zone"], "all — оба набора");
    assert.ok(Object.values(all.properties).every((x) => x === null), "значения — null");
    assert.eq((await get(env, d.uid)).properties.minDurationSec, 3, "команда ничего не меняет");
    field(await run({ mode: "everything" }), "VALIDATION_FAILED", "/params/mode", "незнакомый режим");
    // Интерфейс применяет результат правкой: null снимает значение
    const back = await env.ok("PATCH", U(d.uid), { properties: vis.properties }, v(await get(env, d.uid)));
    assert.eq([back.properties.zone, back.properties.objectSize, back.properties.minDurationSec], [undefined, undefined, 3], "правка null сняла рисунки, настройки остались");
    assert.eq(Object.keys((await keys({ mode: "visual" })).properties), [], "после сброса visual пуст");
  }, { needs: ["createUnits", "patchUnit", "runUnitAction", "kind:det", "prop:det.objectSize", "prop:det.minDurationSec", "prop:det.showTracks"], layer: "profile:vms.detector/1", since: "1.10" });

  // С профиля vms.detector/1 1.10 (пробел C22): событие det.triggered вида det и история сработок детектора в журнале
  test("События детектора (1.10): det.triggered с концом; сервер пишет его в журнал с deviceId детектора; история — GET /journal с deviceMatch=exact", async () => {
    const env = await makeEnv();
    const ev = (await env.ok("GET", "/kinds/det")).events.find((e) => e.id === "det.triggered");
    assert.ok(ev && ev.ends === true && ev.label.text, "у вида det есть событие det.triggered с концом");
    assert.ok((await env.ok("GET", "/journal/kinds")).items.some((k) => k.id === "det.triggered"), "вид записи есть в /journal/kinds");
    const a = await addDet(env, camU, "Детектор А", { detectorKind: "motion", sensitivity: 10 }), b = await addDet(env, camU, "Детектор Б", { detectorKind: "motion", sensitivity: 10 });
    const fire = (u, match) => env.call("POST", "/test/events", { type: "unit.event", deviceId: u.uid, eventId: "det.triggered", match: match || {} });
    assert.status(await fire(a, { event: "motion" }), 200, null, "событие детектора А");
    assert.status(await fire(a), 200, null, "второе");
    assert.status(await fire(b), 200, null, "событие детектора Б");
    field(await env.call("POST", "/test/events", { type: "unit.event", deviceId: a.uid, eventId: "det.nope", match: {} }), "VALIDATION_FAILED", "eventId", "чужое событие — отказ");
    const q = (u) => env.ok("GET", `/journal?deviceId=${u.uid}&deviceMatch=exact&kind=det.triggered&limit=50`);
    const ja = await q(a), jb = await q(b);
    assert.eq([ja.items.length, jb.items.length], [2, 1], "у каждого детектора — свои сработки");
    assert.ok(ja.items.every((e) => e.deviceId === a.uid && e.kind === "det.triggered" && e.source === "det" && e.cameraId === camU.uid), "запись: deviceId детектора, вид, источник, камера");
    assert.eq(ja.items.map((e) => (e.fields || {}).event || null).sort(), ["motion", null], "match события — в fields");
    const cam = await env.ok("GET", `/journal?deviceId=${camU.uid}&kind=det.triggered&limit=50`);
    assert.ok(cam.items.length >= 3, "в журнале камеры (related) сработки её детекторов видны");
  }, { needs: ["createUnits", "testEvent", "listJournal", "listJournalKinds", "feature:journalSearch", "kind:det", "kind:camera"], layer: "profile:vms.detector/1", since: "1.10" });

  // Записи набора (пробел C22): у детектора есть сработки за последний час. Время записей стенд сдвигает к «сейчас»
  test("События детектора в наборе: GET /journal по детектору за последний час — все его сработки с камерой и событием своего вида, новые первыми", async () => {
    const mine = FX.journal.filter((e) => e.kind === "det.triggered"), dets = [...new Set(mine.map((e) => e.deviceId))];
    // Своего набора у системы это не требует: записи есть там, где есть детектор «Нейросетевой трекер» эталонного набора
    if (!dets.length && !FX.devices.some((x) => x.id === "30000027-0002-4000-8000-000000000000")) return "в наборе нет детекторов эталонного набора";
    assert.ok(dets.length, "в наборе есть сработки детекторов");
    const env = await makeEnv();
    // Точка отсчёта — самая новая запись набора на стенде: часы стенда и страницы могут расходиться
    const at = (e) => Date.parse(e.occurredAt || e.at);
    const first = (await env.ok("GET", `/journal?deviceId=${dets.join(",")}&deviceMatch=exact&kind=det.triggered&limit=1`)).items[0];
    const from = new Date(at(first) - 3600000).toISOString();
    const camEv = (await env.ok("GET", "/kinds/camera")).events.map((e) => e.id);
    const byKind = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind?.["x-events"] || {};
    for (const uid of dets) {
      const want = mine.filter((e) => e.deviceId === uid), u = await env.ok("GET", U(uid));
      const got = (await env.ok("GET", `/journal?deviceId=${uid}&deviceMatch=exact&kind=det.triggered&from=${from}&limit=50`)).items;
      assert.eq(got.map((e) => e.id), want.map((e) => e.id), `${u.name}: все сработки набора за последний час`);
      assert.ok(got.every((e) => e.deviceId === uid && e.cameraId === u.parentId && e.source === "det"), `${u.name}: детектор и его камера`);
      // У вида other события называет x-events, у остальных (lpr) — вид камеры
      const own = u.properties.detectorKind === "other" ? byKind[u.properties.analyticsKind] || [] : camEv;
      assert.eq([...new Set(got.map((e) => e.fields.event))].filter((x) => !own.includes(x) || !camEv.includes(x)), [], `${u.name}: событие своего вида`);
      assert.eq(got.map(at), got.map(at).sort((a, b) => b - a), `${u.name}: новые первыми`);
    }
    return `детекторов ${dets.length}, сработок ${mine.length}`;
  }, { needs: ["listJournal", "feature:journalSearch", "kind:det", "kind:camera"], layer: "profile:vms.detector/1", since: "1.22" });

  // С профиля vms.detector/1 1.10 (пробелы D3, F230): каталог событий детекторов; x-events у семейств
  test("Каталог событий детекторов (1.10): события камеры из каталога Axxon One, парные — ends; object.attributes у нейротрекера; x-events по семействам", async () => {
    const env = await makeEnv();
    const camEv = new Map((await env.ok("GET", "/kinds/camera")).events.map((e) => [e.id, e]));
    for (const id of ["neural.triggered", "neural.similar", "object.attributes", "meta.match", "face.detected", "face.mask", "plate.recognized", "plate.unknown", "vehicle.recognized", "audio.lost", "audio.noise", "audio.signal", "audio.aggression", "audio.gunshot", "ppe.head", "ppe.legs", "person.sitting", "person.down", "hands.up", "shooter", "handrail", "people.close", "light.changed", "object.presence"])
      assert.ok(camEv.has(id) && camEv.get(id).label.text, `${id} — событие камеры`);
    const paired = ["object.presence", "meta.match", "face.mask", "audio.lost", "audio.noise", "audio.signal", "person.sitting", "person.down", "hands.up", "shooter", "handrail", "people.close"];
    assert.eq(paired.filter((id) => camEv.get(id).ends !== true), [], "парные события — ends: true");
    assert.ok(["neural.triggered", "object.attributes", "audio.gunshot"].every((id) => !camEv.get(id).ends), "одиночные — без ends");
    const ak = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind["x-events"];
    assert.ok(ak.neural.includes("object.attributes") && ak.faceVA.includes("face.mask") && ak.pose.includes("person.down") && ak.audio.includes("audio.noise"), "x-events называет новые события");
    const ids = (await env.ok("GET", "/kinds/camera")).events.map((e) => e.id);
    assert.eq(ids.length, new Set(ids).size, "коды событий камеры не повторяются");
    // Нейротрекер поднимает «Распознаны атрибуты»; события чужого семейства — отказ
    const nt = await addDet(env, camU, "Нейротрекер", { detectorKind: "other", analyticsKind: "neural" });
    const ev = (eventId) => env.call("POST", "/test/events", { type: "unit.event", deviceId: nt.uid, eventId, match: {} });
    assert.status(await ev("object.attributes"), 200, null, "object.attributes у нейротрекера");
    field(await ev("audio.noise"), "VALIDATION_FAILED", "eventId", "шум у нейротрекера");
  }, { needs: ["createUnits", "testEvent", "kind:det", "prop:det.analyticsKind", "kind:camera"], layer: "profile:vms.detector/1", since: "1.10" });

  // С профиля vms.subdetector/1 1.4 (пробел D3): события стандартных поддетекторов
  test("Поддетектор: события стандартных поддетекторов (1.4) — вид subdet объявляет 18 событий, парные с ends; subdet.triggered остаётся", async () => {
    const env = await makeEnv();
    const ev = new Map((await env.ok("GET", "/kinds/subdet")).events.map((e) => [e.id, e]));
    const ids = ["line", "loiter", "loiter.group", "loiter.short", "loiter.short.group", "loiter.long", "loiter.long.group", "stop", "stop.group", "abandoned", "move", "move.group", "enter", "enter.group", "exit", "exit.group", "multi", "a2a"].map((i) => "subdet." + i);
    assert.eq(ids.filter((id) => !ev.has(id) || !ev.get(id).label.text), [], "все 18 событий объявлены");
    assert.ok(ev.has("subdet.triggered"), "subdet.triggered остаётся");
    assert.eq(["subdet.loiter.group", "subdet.move", "subdet.multi"].filter((id) => ev.get(id).ends !== true), [], "парные — ends: true");
    assert.ok(["subdet.line", "subdet.enter", "subdet.a2a"].every((id) => !ev.get(id).ends), "одиночные — без ends");
  }, { needs: ["kind:subdet"], layer: "profile:vms.subdetector/1", since: "1.4" });

  /* ===== Пачка 3 пробелов против Axxon One: входы, платы ввода-вывода, замена IP-сервера, динамик, перенос, пульты, POS, зоны СКУД ===== */

  const server1 = FX.servers.find((s) => s.domainId === d1.id && s.allocated && s.online);
  const act = (env, u, id, params) => env.call("POST", `${U(u.uid)}/actions/${id}`, { params: params || {} });
  const sameDomainCams = () => FX.devices.filter((x) => x.type === "camera" && x.domainId === d1.id);
  // Несколько объектов — по одному запросу: следующий видит номера предыдущего
  const madeEach = async (env, items) => {
    const out = [];
    for (const it of items) out.push((await made(env, it))[0]);
    return out;
  };

  // Пробел A5: виртуальные входы. Вид sensor можно создать у IP-сервера; «Время сброса тревоги» 0–100 с; номер входа выдаёт сервер
  test("Вход (A5): создаётся у IP-сервера, номер выдаёт сервер, alarmResetSec 0–100; у камеры — 422 NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/sensor");
    assert.ok(kind.capabilities.includes("create") && kind.createParents.join() === "ipsrv", "create у sensor, родитель — ipsrv");
    const [box] = await made(env, { kind: "ipsrv", name: "Виртуальные входы", domainId: d1.id, properties: { subtype: "io", vendor: "HttpListener", ip: "10.0.0.9", port: 8080 } });
    const four = await madeEach(env, [1, 2, 3, 4].map((n) => ({ kind: "sensor", name: `Вход ${n}`, parentId: box.uid, properties: n === 2 ? { alarmResetSec: 30 } : {} })));
    assert.eq(four.map((x) => x.properties.channel), [1, 2, 3, 4], "номера входов — по порядку");
    assert.eq(four.map((x) => x.properties.alarmResetSec), [undefined, 30, undefined, undefined], "время сброса хранится как записано");
    const s = await env.ok("PATCH", U(four[0].uid), { properties: { alarmResetSec: 100 } }, v(four[0]));
    assert.eq(s.properties.alarmResetSec, 100, "правка");
    for (const bad of [101, -1, 1.5]) field(await props(env, s, { alarmResetSec: bad }), "VALIDATION_FAILED", P("alarmResetSec"), `alarmResetSec = ${bad}`);
    const cam1 = await ofKind(env, "camera");
    assert.eq(await failedOf(env, { kind: "sensor", name: "Вход у камеры", parentId: cam1.uid, properties: {} }), [["NOT_SUPPORTED", "/kind"]], "у камеры входы находит сервер");
  }, { needs: ["createUnits", "patchUnit", "kind:sensor", "prop:sensor.alarmResetSec", "cap:sensor:create"], layer: "mechanism" });

  // Пробел A16: платы ввода-вывода Tibbo и AGRG. Настройки — у ipsrv с vendor Tibbo или AGRG; модели — allOf в описании вида
  test("Плата ввода-вывода (A16): модели Tibbo и AGRG в описании вида, период опроса и допуски каналов только у платы", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/ipsrv");
    const models = (name) => ((kind.schema.allOf || []).find((x) => x.if && x.if.properties.vendor && x.if.properties.vendor.const === name && x.then.properties.model) || { then: { properties: { model: {} } } }).then.properties.model.examples || [];
    assert.eq([models("Tibbo").includes("Fine TCP-TB041"), models("AGRG").includes("AGRG-IO-16/8-WD-DS")], [true, true], "модели Tibbo и AGRG");
    const probed = (await env.ok("POST", "/kinds/ipsrv/actions/probe", { params: { ip: "10.0.0.5", port: 80, vendor: "Tibbo" } })).result;
    assert.eq(probed.model, "Fine TCP-TB041", "определить модель платы — по списку вида");
    const ranges = [{ channel: 1, temperature: { min: 15, max: 30 }, humidity: { min: 20, max: 60 } }, { channel: 2, temperature: { min: 10, max: 40 } }];
    const [board] = await made(env, { kind: "ipsrv", name: "Плата Tibbo", domainId: d1.id, properties: { subtype: "io", vendor: "Tibbo", model: "Fine TCP-TB041", ip: "10.0.0.6", port: 80, pollPeriodMs: 1000, reportAllSensors: true, channelRanges: ranges } });
    assert.eq([board.properties.pollPeriodMs, board.properties.reportAllSensors, board.properties.channelRanges], [1000, true, ranges], "хранится как записано");
    const upd = await env.ok("PATCH", U(board.uid), { properties: { pollPeriodMs: 250 } }, v(board));
    assert.eq(upd.properties.pollPeriodMs, 250, "период опроса правится");
    field(await props(env, upd, { pollPeriodMs: 99 }), "VALIDATION_FAILED", P("pollPeriodMs"), "период меньше 100 мс");
    field(await props(env, upd, { channelRanges: [{ channel: 1, humidity: { min: 0, max: 101 } }] }), "VALIDATION_FAILED", `${P("channelRanges")}/0/humidity/max`, "влажность больше 100 %");
    field(await props(env, upd, { channelRanges: [{ channel: 0 }] }), "VALIDATION_FAILED", `${P("channelRanges")}/0/channel`, "канал 0");
    const dup = await props(env, upd, { channelRanges: [{ channel: 1 }, { channel: 1 }] });
    field(dup, "VALIDATION_FAILED", P("channelRanges"), "канал дважды");
    assert.eq(dup.body.params.reason, "duplicateChannel", "причина — канал дважды");
    const inv = await props(env, upd, { channelRanges: [{ channel: 1, temperature: { min: 30, max: 20 } }] });
    assert.eq([inv.status, inv.body.params.reason], [422, "minAboveMax"], "нижняя граница выше верхней");
    const nvr = await ofKind(env, "ipsrv", (u) => !obs(u).derived && u.properties.subtype === "nvr");
    const no = await props(env, nvr, { pollPeriodMs: 500 });
    field(no, "VALIDATION_FAILED", P("pollPeriodMs"), "у регистратора");
    assert.eq(no.body.params.reason, "notIoBoard", "причина — не плата");
    assert.eq(await failedOf(env, { kind: "ipsrv", name: "Не плата", domainId: d1.id, properties: { subtype: "io", vendor: "Dahua", ip: "10.0.0.8", port: 80, channelRanges: [] } }), [["VALIDATION_FAILED", P("channelRanges")]], "при создании то же");
  }, { needs: ["createUnits", "patchUnit", "getKind", "runKindAction", "kind:ipsrv", "prop:ipsrv.pollPeriodMs"], layer: "mechanism" });

  // Пробел A9: замена IP-сервера. Поля ip, port, vendor, model, identifier — x-immutable при обычной правке; команда replace меняет их, объект тот же
  test("IP-сервер (A9): команда replace меняет адрес, модель и номер, камеры остаются; отказы — адрес 0.0.0.0, пустой запрос, занятый номер", async () => {
    const env = await makeEnv();
    const nvr = await ofKind(env, "ipsrv", (u) => !obs(u).derived && u.properties.subtype === "nvr");
    const kids = await env.list(`/units?parentId=${nvr.uid}`);
    assert.ok(kids.length > 0, "у регистратора есть дочерние объекты");
    const desc = (await env.ok("GET", "/kinds/ipsrv")).actions.find((a) => a.id === "replace");
    assert.ok(desc && desc.direct === true && desc.scope.join() === "unit", "команда replace в описании вида: direct, у объекта");
    field(await props(env, nvr, { ip: "10.9.9.9" }), "VALIDATION_FAILED", P("ip"), "обычная правка адреса по-прежнему отказ");
    const other = (await env.list("/units?kind=ipsrv")).find((u) => u.uid !== nvr.uid && u.properties.identifier);
    const taken = await act(env, nvr, "replace", { identifier: other.properties.identifier });
    assert.eq([taken.status, taken.body.code], [409, "IDENTIFIER_TAKEN"], "номер занят");
    assert.status(await act(env, nvr, "replace", {}), 422, "VALIDATION_FAILED", "пустой запрос");
    field(await act(env, nvr, "replace", { ip: "0.0.0.0" }), "VALIDATION_FAILED", "/params/ip", "адрес 0.0.0.0");
    assert.status(await act(env, nvr, "replace", { port: 70000 }), 422, "VALIDATION_FAILED", "порт");
    const res = await act(env, nvr, "replace", { ip: "10.8.8.8", port: 8000, model: "NVR5232", identifier: "7771", login: "root", password: "новый" });
    assert.status(res, 200);
    assert.eq(res.body.result.replaced, ["ip", "port", "model", "identifier", "login", "password"], "что изменилось");
    assert.eq(res.body.result.children, kids.length, "дочерние объекты остались");
    const after = await get(env, nvr.uid);
    assert.eq([after.uid, after.properties.ip, after.properties.port, after.properties.model, after.properties.identifier, after.properties.login], [nvr.uid, "10.8.8.8", 8000, "NVR5232", "7771", "root"], "объект тот же, поля новые");
    assert.ok(after.version !== nvr.version && after.secrets && after.secrets.password === true && !JSON.stringify(after).includes("новый"), "версия выросла, пароль скрыт");
    assert.eq((await env.list(`/units?parentId=${nvr.uid}`)).map((x) => x.uid).sort(), kids.map((x) => x.uid).sort(), "те же дочерние объекты у того же регистратора");
    assert.status(await act(env, after, "replace", { ip: "10.8.8.8" }), 422, "VALIDATION_FAILED", "то же значение — нечего менять");
  }, { needs: ["createUnits", "patchUnit", "getKind", "runUnitAction", "kind:ipsrv", "action:ipsrv/replace"], layer: "mechanism" });

  // Пробел A14: динамик. Профиль vms.talk/1 1.2
  test("Динамик (A14, 1.2): аудиофайлы, режим, громкость, кодек, проверка звука; динамик сервера — один и без кодека", async () => {
    const env = await makeEnv();
    const files = [{ path: "C:\\audio\\alarm.wav", name: "alarm.wav", sizeBytes: 1024, extension: "wav" }, { path: "C:\\audio\\gong.mp3" }];
    const [own] = await made(env, { kind: "spk", name: "Динамик сервера", parentId: server1.id, properties: { audioFiles: files, playbackMode: "server", volume: 80 } });
    assert.eq([own.parentId, own.properties.audioFiles, own.properties.playbackMode, own.properties.volume], [server1.id, files, "server", 80], "динамик сервера создан");
    const second = await create(env, { kind: "spk", name: "Второй", parentId: server1.id, properties: {} });
    assert.eq(second.failed.map((x) => [x.code, x.field]), [["VALIDATION_FAILED", "/parentId"]], "у сервера один динамик");
    const codec = await props(env, own, { audioCodec: "g711_with_bitrate" });
    field(codec, "VALIDATION_FAILED", P("audioCodec"), "кодек у динамика сервера");
    assert.eq(codec.body.params.reason, "serverSpeaker", "причина");
    field(await props(env, own, { volume: 101 }), "VALIDATION_FAILED", P("volume"), "громкость 101");
    field(await props(env, own, { volume: -1 }), "VALIDATION_FAILED", P("volume"), "громкость −1");
    field(await props(env, own, { playbackMode: "both" }), "VALIDATION_FAILED", P("playbackMode"), "режим");
    field(await props(env, own, { audioFiles: [{ name: "без пути" }] }), "VALIDATION_FAILED", `${P("audioFiles")}/0/path`, "файл без пути");
    const ok = await act(env, own, "check", {});
    assert.status(ok, 200);
    assert.eq(ok.body.result, { file: "C:\\audio\\alarm.wav", mode: "server" }, "проигран первый файл");
    assert.eq(obs(ok.body.unit).check.result.file, "C:\\audio\\alarm.wav", "итог — в status.observed.check");
    const off = await env.ok("PATCH", U(own.uid), { properties: { playbackMode: "disabled" } }, v(ok.body.unit));
    const refused = await act(env, off, "check", {});
    assert.eq([refused.status, refused.body.code, refused.body.params.reason], [409, "DEVICE_REFUSED", "noMode"], "режим отключён");
    const clean = await env.ok("PATCH", U(own.uid), { properties: { playbackMode: "client", audioFiles: [] } }, v(off));
    assert.eq((await act(env, clean, "check", {})).body.params.reason, "noAudio", "нет файлов");
    const spk = await ofKind(env, "spk", (u) => u.uid !== own.uid && u.parentId !== server1.id);
    const ip = await env.ok("PATCH", U(spk.uid), { properties: { audioCodec: "g711_with_bitrate", bitrate: 64000, compression: "ulaw" } }, v(spk));
    assert.eq([ip.properties.audioCodec, ip.properties.bitrate, ip.properties.compression], ["g711_with_bitrate", 64000, "ulaw"], "кодек динамика камеры");
    field(await props(env, ip, { compression: "gsm" }), "VALIDATION_FAILED", P("compression"), "сжатие");
    const mv = await env.call("POST", `${U(spk.uid)}/move`, { parentId: server1.id }, v(ip));
    assert.eq([mv.status, mv.body.code], [422, "VALIDATION_FAILED"], "под сервер, где динамик уже есть, не перенести");
  }, { needs: ["createUnits", "patchUnit", "moveUnit", "runUnitAction", "kind:spk", "prop:spk.playbackMode"], layer: "profile:vms.talk/1", since: "1.2" });

  // Пробел A15: перенос микрофона, динамика, входа и выхода к другой камере
  test("Перенос (A15): mic, spk, sensor, relay — к другой камере через POST /units/{uid}/move; микрофон уносит запись звука", async () => {
    const env = await makeEnv();
    const cams = sameDomainCams();
    for (const kindName of ["mic", "spk", "sensor", "relay"]) {
      assert.ok(((await env.ok("GET", `/kinds/${kindName}`)).capabilities || []).includes("move"), `${kindName}: возможность move`);
      const u = (await env.list(`/units?kind=${kindName}`)).find((x) => cams.some((c) => c.id === x.parentId));
      assert.ok(u, `${kindName} у камеры есть в наборе`);
      const to = cams.find((c) => c.id !== u.parentId);
      assert.status(await env.call("POST", `${U(u.uid)}/move`, { parentId: to.id }), 428, "PRECONDITION_REQUIRED", `${kindName}: без If-Match`);
      const res = await env.call("POST", `${U(u.uid)}/move`, { parentId: to.id }, v(u));
      assert.status(res, 200);
      assert.eq([res.body.parentId, res.body.uid], [to.id, u.uid], `${kindName}: у другой камеры, тот же объект`);
      assert.status(await env.call("POST", `${U(u.uid)}/move`, { parentId: u.uid }, v(res.body)), 422, "PARENT_MISMATCH", `${kindName}: под самого себя`);
      assert.status(await env.call("POST", `${U(u.uid)}/move`, { parentId: u.parentId }, v(res.body)), 200, null, `${kindName}: назад`);
    }
    // Запись звука: камера писала этот микрофон — после переноса её пишет другая камера; обратный перенос возвращает всё как было
    const mic = (await env.list("/units?kind=mic")).find((m) => cams.some((c) => c.id === m.parentId) && (cams.find((c) => c.id === m.parentId) || {}).audioDeviceId === m.uid);
    assert.ok(mic, "в наборе есть микрофон, который камера пишет в архив");
    const from = await get(env, mic.parentId);
    const to = await get(env, cams.find((c) => c.id !== from.uid && !(c.audioDeviceId)).id);
    const moved = await env.call("POST", `${U(mic.uid)}/move`, { parentId: to.uid }, v(mic));
    assert.status(moved, 200);
    assert.eq([(await get(env, from.uid)).properties.audioDeviceId, (await get(env, to.uid)).properties.audioDeviceId], [null, mic.uid], "запись звука ушла вместе с микрофоном");
    assert.status(await env.call("POST", `${U(mic.uid)}/move`, { parentId: from.uid }, v(moved.body)), 200, null, "микрофон вернулся");
    assert.eq([(await get(env, from.uid)).properties.audioDeviceId, (await get(env, to.uid)).properties.audioDeviceId], [mic.uid, null], "запись звука вернулась");
  }, { needs: ["moveUnit", "kind:mic", "kind:spk", "kind:sensor", "kind:relay", "cap:mic:move"], layer: "mechanism" });

  // Пробел F63: виды recognizer.ext и tracker.global под сервером — не в профиле, слой механизма
  test("Внешний распознаватель и мультикамерный трекер (F63): виды под сервером, умолчания, пределы, пароль не отдаётся, источники очищаются при удалении детектора", async () => {
    const env = await makeEnv();
    const srvKind = await env.ok("GET", "/kinds/server");
    assert.ok(srvKind.children.includes("recognizer.ext") && srvKind.children.includes("tracker.global"), "оба вида — дети сервера");
    const rk = await env.ok("GET", "/kinds/recognizer.ext");
    assert.eq(rk.parents, ["server"], "внешний распознаватель — при сервере");
    const rec = await get(env, (await made(env, { kind: "recognizer.ext", name: "FaceCube+", parentId: server1.id, properties: { login: "operator", password: "secret" } }))[0].uid);
    const rp = rk.schema.properties;
    assert.eq([rp.enabled.default, rp.address.default, rp.port.default, rp.recognizerType.default, rp.listMinimalScore.default], [false, "127.0.0.1", 10111, 0, 0], "умолчания Axxon One — в схеме вида");
    assert.ok(rec.properties.password === undefined || rec.properties.password === null || rec.properties.password === "", "пароль только на запись");
    field(await props(env, rec, { port: 0 }), "VALIDATION_FAILED", P("port"), "порт от 1");
    field(await props(env, rec, { port: 70000 }), "VALIDATION_FAILED", P("port"), "порт до 65535");
    field(await props(env, rec, { listMinimalScore: 101 }), "VALIDATION_FAILED", P("listMinimalScore"), "оценка до 100");
    field(await props(env, rec, { recognizerType: 5 }), "VALIDATION_FAILED", P("recognizerType"), "тип — из списка");
    const camList = await env.pages("/units?kind=det&limit=1000");
    const dets = camList.filter((u) => ["tracker", "neural"].includes(u.properties.analyticsKind || "")).slice(0, 2);
    assert.ok(dets.length === 2, "в наборе есть два трекера");
    const tr = (await made(env, { kind: "tracker.global", name: "Трекер здания", parentId: server1.id, properties: { sources: dets.map((d) => d.uid) } }))[0];
    assert.eq(tr.properties.sources, dets.map((d) => d.uid), "трекер создан с источниками");
    const one = await props(env, tr, { sources: [dets[0].uid] });
    assert.status(one, 200, null, "список источников заменяется целиком");
    assert.status(await env.call("DELETE", U(dets[0].uid), undefined, v(await get(env, dets[0].uid))), 204, null, "детектор удалён");
    assert.eq((await get(env, tr.uid)).properties.sources, [], "удалённый детектор ушёл из источников");
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "getKind", "kind:recognizer.ext", "kind:tracker.global", "kind:det"], layer: "mechanism" });

  // Связь внешнего распознавателя (F63): включённый с адресом — online, выключенный — unknown; меняется только status
  test("Внешний распознаватель (F63): созданный выключенным — связь unknown, включённый — online, снова выключенный или без адреса — unknown", async () => {
    const env = await makeEnv();
    const rec = (await made(env, { kind: "recognizer.ext", name: "FaceCube+ связь", parentId: server1.id, properties: { address: "10.0.0.5", enabled: false } }))[0];
    assert.eq((await get(env, rec.uid)).status.link, "unknown", "создан выключенным");
    let r = await props(env, await get(env, rec.uid), { enabled: true });
    assert.status(r, 200, null, "включён");
    assert.eq((await get(env, rec.uid)).status.link, "online", "включённый с адресом");
    assert.eq((await get(env, rec.uid)).properties.address, "10.0.0.5", "свойства прежние");
    r = await props(env, await get(env, rec.uid), { enabled: false });
    assert.eq((await get(env, rec.uid)).status.link, "unknown", "снова выключен");
    const on = (await made(env, { kind: "recognizer.ext", name: "FaceCube+ сразу включён", parentId: server1.id, properties: { enabled: true, address: "10.0.0.6" } }))[0];
    assert.eq((await get(env, on.uid)).status.link, "online", "создан включённым");
  }, { needs: ["createUnits", "patchUnit", "kind:recognizer.ext"], layer: "mechanism" });

  // С профиля vms.detector/1 1.12 (пробел F63): externalRecognizer — внешний сервер распознавания у детектора лиц
  test("Внешний сервер распознавания у детектора лиц (1.12): ссылка на recognizer.ext, null — встроенный; у другого семейства — 422", async () => {
    const env = await makeEnv();
    const rec = (await made(env, { kind: "recognizer.ext", name: "FaceCube+", parentId: server1.id, properties: {} }))[0];
    const face = await addDet(env, camU, "Лица", { detectorKind: "other", analyticsKind: "faceVA" });
    assert.ok(face.properties.externalRecognizer == null, "по умолчанию — встроенный распознаватель");
    const set = await props(env, face, { externalRecognizer: rec.uid });
    assert.status(set, 200, null, "внешний распознаватель назначен");
    assert.eq(set.body.properties.externalRecognizer, rec.uid, "значение сохранено");
    const back = await props(env, set.body, { externalRecognizer: null });
    assert.status(back, 200, null, "null возвращает встроенный");
    const bad = await props(env, await get(env, face.uid), { externalRecognizer: face.uid });
    field(bad, "VALIDATION_FAILED", P("externalRecognizer"), "ссылка — только на recognizer.ext");
    assert.eq(bad.body.params.reason, "unknownRecognizer", "reason unknownRecognizer");
    const mo = await addDet(env, camU, "Движение", { detectorKind: "motion", sensitivity: 10 });
    const nf = await props(env, mo, { externalRecognizer: rec.uid });
    field(nf, "VALIDATION_FAILED", P("externalRecognizer"), "поле только у детектора лиц");
    assert.eq(nf.body.params.reason, "notFace", "reason notFace");
    const sf = await env.ok("GET", U(face.uid) + "/schema"), sm = await env.ok("GET", U(mo.uid) + "/schema");
    assert.eq([!!sf.properties.externalRecognizer["x-hidden"], !!sm.properties.externalRecognizer["x-hidden"]], [false, true], "поле видно только детектору лиц");
  }, { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:det", "kind:recognizer.ext", "prop:det.externalRecognizer"], layer: "profile:vms.detector/1", since: "1.12" });

  // Пробелы F197, F232 (прототип 148): карты домена — только чтение; трекер хранит mapIds; старый запрос без mapIds — как раньше
  test("Карты и мультикамерный трекер (F197): вид monitor.map только для чтения, камеры с калибровкой; mapIds хранится и заменяется целиком; sources без mapIds — как раньше", async () => {
    const env = await makeEnv();
    const mk = await env.ok("GET", "/kinds/monitor.map");
    assert.eq(mk.capabilities || [], [], "карту не создать, не переименовать и не удалить");
    assert.ok(mk.schema.properties.cameras.readOnly === true, "камеры на карте — только для чтения");
    const type = mk.schema.properties.mapType;
    assert.ok(type ? (type.readOnly === true && ["plan", "geo"].every((x) => type.enum.includes(x))) : !env.builtin, "тип карты (пункт D15) — только для чтения: план или карта местности");
    const maps = await env.pages("/units?kind=monitor.map&limit=1000");
    // Данные набора у каждой системы свои: проверяем вид записи, а не число карт и калибровку стенда
    assert.ok(maps.length >= 1 && maps.every((m) => Array.isArray(m.properties.cameras)), "в наборе есть карта со списком камер");
    const cams = maps.flatMap((m) => m.properties.cameras);
    assert.ok(cams.every((c) => typeof c.camera === "string" && (c.calibrated == null || typeof c.calibrated === "boolean")), "камера на карте — uid и признак калибровки");
    const tk = await env.ok("GET", "/kinds/tracker.global");
    assert.eq(tk.schema.properties.mapIds.items["x-ref"].kinds, ["monitor.map"], "mapIds ссылается на карты");
    const dets = (await env.pages("/units?kind=det&limit=1000")).filter((u) => (u.properties.analyticsKind || "") === "neural").slice(0, 1);
    const tr = (await made(env, { kind: "tracker.global", name: "Трекер карты", parentId: server1.id, properties: { sources: dets.map((d) => d.uid) } }))[0];
    assert.ok(tr.properties.mapIds == null || tr.properties.mapIds.length === 0, "без mapIds карт нет");
    assert.eq(tr.properties.sources, dets.map((d) => d.uid), "sources без mapIds — как раньше");
    const two = await props(env, tr, { mapIds: maps.slice(0, 2).map((m) => m.uid) });
    assert.status(two, 200, null, "карты выбраны");
    assert.eq(two.body.properties.mapIds, maps.slice(0, 2).map((m) => m.uid), "mapIds сохранён");
    const last = maps[maps.length - 1].uid;
    const one = await props(env, two.body, { mapIds: [last] });
    assert.eq(one.body.properties.mapIds, [last], "список карт заменяется целиком");
    assert.eq(one.body.properties.sources, dets.map((d) => d.uid), "смена карт на сервере не трогает sources");
  }, { needs: ["createUnits", "patchUnit", "getKind", "kind:monitor.map", "kind:tracker.global", "kind:det"], layer: "mechanism" });

  // С профиля vms.detector/1 1.17 (пробел F233): biometricData — собирает ли детектор лиц признаки
  test("Биометрические данные у детектора лиц (1.17): нет поля — true; false хранится; поле видно только детектору лиц", async () => {
    const env = await makeEnv();
    const face = await addDet(env, camU, "Лица", { detectorKind: "other", analyticsKind: "faceVA" });
    assert.ok(face.properties.biometricData == null || face.properties.biometricData === true, "по умолчанию признаки собирает");
    const off = await props(env, face, { biometricData: false });
    assert.status(off, 200, null, "false принят");
    assert.eq(off.body.properties.biometricData, false, "значение сохранено");
    const mo = await addDet(env, camU, "Движение", { detectorKind: "motion", sensitivity: 10 });
    const sf = await env.ok("GET", U(face.uid) + "/schema"), sm = await env.ok("GET", U(mo.uid) + "/schema");
    assert.eq([!!sf.properties.biometricData["x-hidden"], !!sm.properties.biometricData["x-hidden"]], [false, true], "поле видно только детектору лиц");
  }, { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:det", "prop:det.analyticsKind", "prop:det.biometricData"], layer: "profile:vms.detector/1", since: "1.17" });

  // Пробел F57: источник событий под IP-сервером
  test("Текстовый источник под IP-сервером (F57): его заводит сервер по признаку модели hasTextEventSources; вручную под IP-сервер не создать", async () => {
    const env = await makeEnv();
    // Признака hasTextEventSources или связи видов нет у системы — проверять нечего (запрос владельца 151202Z, п. 1).
    // Производитель и модель — из признака
    const ek = await env.ok("GET", "/kinds/eventsrc"), ik = await env.ok("GET", "/kinds/ipsrv");
    const trait = ((ik.schema || {}).allOf || []).find((x) => x.then && x.then.properties && x.then.properties.hasTextEventSources);
    if (!trait || !(ek.parents || []).includes("ipsrv")) ApiTest.skip("у вида ipsrv нет признака модели hasTextEventSources");
    assert.ok((ik.children || []).includes("eventsrc"), "виды разрешают связь");
    assert.ok(!(ek.createParents || []).includes("ipsrv"), "оператор под IP-сервером источник не создаёт");
    const tp = trait.if.properties, textModel = tp.model.const, textVendor = tp.vendor ? tp.vendor.const : "Dahua";
    if (ApiTest.fixtureName === "demo") assert.eq([textVendor, textModel], ["Dahua", "NVR5216"], "признак задан у модели в справочнике");
    const mk = (model, name) => made(env, { kind: "ipsrv", name, domainId: d1.id, properties: { subtype: "nvr", vendor: textVendor, model, ip: "10.4.4.4", port: 80 } }).then((x) => x[0]);
    const withText = await mk(textModel, "Регистратор с кассой");
    const kids = await env.pages(`/units?parentId=${withText.uid}&kind=eventsrc&limit=100`);
    assert.ok(kids.length >= 1, "драйвер завёл источник");
    if (ApiTest.fixtureName === "demo") assert.eq(kids.map((x) => x.name), ["Текстовый канал 1"], "имя источника в наборе demo");
    // Модель без признака — модель набора demo
    if (ApiTest.fixtureName === "demo") {
      const plain = await mk("NVR5232", "Регистратор без кассы");
      assert.eq((await env.pages(`/units?parentId=${plain.uid}&kind=eventsrc&limit=100`)).length, 0, "у модели без признака источников нет");
      assert.status(await act(env, plain, "replace", { model: textModel, identifier: "9101" }), 200);
      assert.eq((await env.pages(`/units?parentId=${plain.uid}&kind=eventsrc&limit=100`)).length, 1, "замена на такую модель завела источник");
    }
    const manual = await create(env, { kind: "eventsrc", name: "Вручную", parentId: withText.uid, properties: { vendor: "PosXml", model: "PosXml Device", ip: "10.3.3.4", port: 2600 } });
    assert.ok(manual.failed.length === 1, "создание вручную под IP-сервером — отказ");
  }, { needs: ["createUnits", "runUnitAction", "kind:eventsrc", "kind:ipsrv", "action:ipsrv/replace"], layer: "mechanism" });

  // Пробелы A17 и F18: пульт CCTV. Профиль vms.input/1: вид input.keyboard при сервере, назначения кнопок проверяет сервер
  const keyboard = (env, over) => made(env, { kind: "input.keyboard", name: "Пульт поста", parentId: server1.id, properties: Object.assign({ model: "axis", port: "USB" }, over) }).then((x) => x[0]);
  test("Пульт (A17, F18): вид input.keyboard — модели с описанием, каталог действий и кнопки по модели в схеме; создание под сервером", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/input.keyboard");
    assert.eq(kind.parents, ["server"], "дочерний к серверу");
    assert.ok(kind.implements.includes("vms.input/1") && (await env.ok("GET", "/kinds")).profiles.some((p) => p.id === "vms.input/1"), "профиль vms.input/1");
    const model = kind.schema.properties.model;
    assert.eq(model.enum.length, 10, "десять моделей Axxon One");
    assert.ok(model.enum.every((m) => model["x-enum-labels"][m].text), "у каждой модели подпись");
    assert.ok(/ch — CH VM-Desktop: подключение — USB[^;]*; кнопки не переназначаются/.test(model.description), "способы подключения и «кнопки не переназначаются» — в описании модели");
    const cat = kind.schema.properties.actionCatalog.default;
    assert.eq([cat.length, [...new Set(cat.map((a) => a.function))]], [51, ["global", "live", "archive", "alarms"]], "каталог: 51 действие в четырёх функциях");
    assert.ok(cat.find((a) => a.id === "cams").defaultKey === "F4" && cat.find((a) => a.id === "esc").fixed === true, "клавиша по умолчанию и признак fixed");
    const u = await keyboard(env, {});
    assert.eq([u.parentId, u.properties.enabled, (u.status || {}).link, u.properties.bindings.play, u.properties.bindings.afalse], [server1.id, true, "online", "K4", "K5"], "создан: включён, на связи, назначения Axis по умолчанию");
    const sch = await env.ok("GET", `${U(u.uid)}/schema`);
    assert.ok(sch.properties.bindings.additionalProperties.enum.includes("Jog ←") && !sch.properties.bindings.readOnly, "схема объекта: кнопки Axis");
    const hik = await keyboard(env, { model: "hik1100", port: "COM3" });
    assert.eq(hik.properties.bindings.layprev, "F1", "кнопки по умолчанию переведены на модель (K1 → F1)");
    assert.ok((await env.ok("GET", `${U(hik.uid)}/schema`)).properties.bindings.additionalProperties.enum.includes("Win"), "схема объекта: кнопки Hikvision");
    assert.eq(await failedOf(env, { kind: "input.keyboard", name: "Без модели", parentId: server1.id, properties: {} }), [["VALIDATION_FAILED", P("model")]], "модель обязательна");
    assert.eq(await failedOf(env, { kind: "input.keyboard", name: "Не из списка", parentId: server1.id, properties: { model: "nope" } }), [["VALIDATION_FAILED", P("model")]], "модель из списка");
    field(await props(env, u, { model: "dahua" }), "VALIDATION_FAILED", P("model"), "модель после создания не меняется");
    const cam1 = await ofKind(env, "camera");
    assert.ok((await failedOf(env, { kind: "input.keyboard", name: "У камеры", parentId: cam1.uid, properties: { model: "axis" } })).length === 1, "у камеры пульта нет");
  }, { needs: ["createUnits", "patchUnit", "getKind", "getUnitSchema", "kind:input.keyboard"], layer: "profile:vms.input/1" });

  test("Пульт (A17): назначения bindings — кнопки модели, общая функция, одна кнопка на действие; сброс; чувствительность джойстика", async () => {
    const env = await makeEnv();
    const u = await keyboard(env, {});
    const ref = async (patch) => env.call("PATCH", U(u.uid), { properties: patch }, v(await get(env, u.uid)));
    const bad = async (patch, reason, where, msg) => {
      const r = await ref(patch);
      field(r, "VALIDATION_FAILED", `${P("bindings")}/${where}`, msg);
      assert.eq(r.body.params.reason, reason, `${msg}: причина`);
    };
    const ok = await ref({ bindings: { pL: "1", pR: "2" } });
    assert.status(ok, 200);
    assert.eq([ok.body.properties.bindings.pL, ok.body.properties.bindings.pR, ok.body.properties.bindings.play], ["1", "2", "K4"], "назначения слиты с прежними");
    await bad({ bindings: { foo: "K1" } }, "unknownAction", "foo", "действия нет в каталоге");
    await bad({ bindings: { pU: "K1" } }, "globalButton", "pU", "K1 занята в «Общих» (layprev)");
    await bad({ bindings: { pD: "1" } }, "duplicate", "pD", "1 уже у «Повернуть влево» в той же функции");
    field(await ref({ bindings: { pU: "Z9" } }), "VALIDATION_FAILED", `${P("bindings")}/pU`, "кнопки нет у модели");
    const good = await ref({ bindings: { afalse: "9", asusp: null } });
    assert.status(good, 200);
    assert.eq([good.body.properties.bindings.afalse, "asusp" in good.body.properties.bindings], ["9", false], "null снимает кнопку у действия");
    const reset = await ref({ bindings: null });
    assert.status(reset, 200);
    assert.eq([reset.body.properties.bindings.pL, reset.body.properties.bindings.afalse, reset.body.properties.bindings.play], [undefined, "K5", "K4"], "bindings: null — назначения по умолчанию");
    for (const x of [4, 101]) field(await ref({ joystickSensitivity: x }), "VALIDATION_FAILED", P("joystickSensitivity"), `чувствительность ${x}`);
    assert.eq((await ref({ joystickSensitivity: 50 })).body.properties.joystickSensitivity, 50, "чувствительность 5–100");
    assert.eq((await create(env, { kind: "input.keyboard", name: "Дубль", parentId: server1.id, properties: { model: "axis", bindings: { pL: "1", pR: "1" } } })).failed.map((x) => [x.code, x.field]), [["VALIDATION_FAILED", `${P("bindings")}/pR`]], "при создании то же");
  }, { needs: ["createUnits", "patchUnit", "kind:input.keyboard"], layer: "profile:vms.input/1" });

  test("Пульт (A17): модель с неизменяемыми кнопками (CH VM-Desktop) — назначения по умолчанию, правка и сброс — 422 fixed", async () => {
    const env = await makeEnv();
    const u = await keyboard(env, { model: "ch" });
    assert.eq([u.properties.bindings.afalse, u.properties.bindings.tolive], ["C1", "B2"], "назначения модели");
    assert.ok((await env.ok("GET", `${U(u.uid)}/schema`)).properties.bindings.readOnly === true, "схема объекта: bindings только для чтения");
    for (const patch of [{ bindings: { afalse: "C2" } }, { bindings: null }]) {
      const r = await env.call("PATCH", U(u.uid), { properties: patch }, v(u));
      field(r, "VALIDATION_FAILED", P("bindings"), JSON.stringify(patch));
    }
    assert.eq((await create(env, { kind: "input.keyboard", name: "CH со своими", parentId: server1.id, properties: { model: "ch", bindings: { afalse: "C2" } } })).failed.map((x) => x.field), [P("bindings")], "при создании со своими назначениями — отказ");
    assert.status(await env.call("PATCH", U(u.uid), { properties: { port: "USB2", joystickSensitivity: 70 } }, v(u)), 200, null, "порт и джойстик у такой модели правятся");
  }, { needs: ["createUnits", "patchUnit", "getUnitSchema", "kind:input.keyboard"], layer: "profile:vms.input/1" });

  // Пробелы F285, F286, F291, F292: скрипт сервера (профиль vms.script/1) — код на Python, который сервер держит запущенным
  const scriptNeeds = ["createUnits", "patchUnit", "kind:script"], scriptLayer = "profile:vms.script/1";
  const newScript = (over, props) => Object.assign({ kind: "script", name: "Проверка связи", parentId: server1.id, properties: Object.assign({}, props) }, over);
  test("Скрипт сервера: вид под сервером, умолчания, источник после создания не меняется; текст — только у «body», путь — только у «file» и обязателен", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/script");
    assert.ok(kind.implements.includes("vms.script/1") && (await env.ok("GET", "/kinds")).profiles.some((p) => p.id === "vms.script/1"), "профиль vms.script/1");
    assert.eq([kind.parents, kind.createParents], [["server"], ["server"]], "только под сервером");
    assert.ok((await failedOf(env, newScript({ parentId: (await ofKind(env, "camera")).uid }))).length === 1, "у камеры скрипта нет");
    const s = await get(env, (await made(env, newScript()))[0].uid);
    assert.eq([s.properties.enabled, s.properties.sourceType, s.properties.body, "path" in s.properties], [false, "body", "", false], "новый — выключен, с пустым текстом");
    const text = "import time\n\nwhile True:\n    time.sleep(1)  # «проверка»\n";
    const next = await env.ok("PATCH", U(s.uid), { name: "Проверка", properties: { enabled: true, body: text } }, v(s));
    assert.eq([next.name, next.properties.enabled, next.properties.body], ["Проверка", true, text], "имя, включён и текст — как записали");
    field(await props(env, next, { sourceType: "file" }), "VALIDATION_FAILED", P("sourceType"), "источник не меняется");
    field(await props(env, next, { path: "/opt/a.py" }), "VALIDATION_FAILED", P("path"), "у текста пути нет");
    assert.eq(await failedOf(env, newScript({}, { sourceType: "file" })), [["VALIDATION_FAILED", P("path")]], "файлу нужен путь");
    assert.eq(await failedOf(env, newScript({}, { sourceType: "file", path: "/opt/a.py", body: "x" })), [["VALIDATION_FAILED", P("body")]], "у файла текста нет");
    assert.eq(await failedOf(env, newScript({}, { sourceType: "url" })), [["VALIDATION_FAILED", P("sourceType")]], "источник — из списка");
    const f = await get(env, (await made(env, newScript({ name: "Из файла" }, { sourceType: "file", path: "/opt/a.py" })))[0].uid);
    assert.eq([f.properties.path, "body" in f.properties], ["/opt/a.py", false], "скрипт из файла");
    field(await props(env, f, { path: " " }), "VALIDATION_FAILED", P("path"), "путь не стирают");
    field(await props(env, f, { path: null }), "VALIDATION_FAILED", P("path"), "и null");
    field(await props(env, f, { body: "x" }), "VALIDATION_FAILED", P("body"), "текст файлу не пишут");
    assert.status(await props(env, f, { body: "" }), 200, null, "пустой текст — не ошибка");
    const same = await get(env, f.uid);
    assert.ok(!("body" in same.properties), "и не хранится");
    assert.status(await props(env, same, { path: "/opt/b.py", enabled: true }), 200, null, "путь меняют");
    assert.status(await env.call("DELETE", U(s.uid), undefined, v(await get(env, s.uid))), 204, null, "удалён");
    assert.status(await env.call("GET", U(s.uid)), 404, undefined, "его больше нет");
  }, { needs: scriptNeeds.concat("deleteUnit", "getKind"), layer: scriptLayer });

  // Скрипт исполняет код на сервере: право — не ниже права команды program (admin на сервер) вместе с функцией «Программирование»
  test("Скрипт сервера: завести, править, включить и удалить — только с PROGRAMMING_SETUP и admin на его сервер; без права кода в ответе нет", async () => {
    const base = FX.access.roles.find((r) => !r.global.unr && !Object.keys(r.folderAccess).length), someone = FX.access.users.find((u) => u.id !== FX.me.userId);
    if (!base || !someone) ApiTest.skip("нет роли без прав на папки или второго пользователя");
    const root = await makeEnv();
    const as = (feat, server) => {
      const copy = (x, over) => Object.assign(JSON.parse(JSON.stringify(x)), over);
      const role = copy(base, { id: "8fff0285-0000-4000-8000-000000000001", name: "Скрипты", kindAccess: Object.assign({}, base.kindAccess, server ? { server } : {}), objectAccess: {} });
      role.global.feat = ["WEB_UI_LOGIN"].concat(feat);
      const user = copy(someone, { id: "9fff0285-0000-4000-8000-000000000002", login: "script-view", roleIds: [role.id], roleUntil: {} });
      const units = FX.units.concat([{ uid: "7fff0285-0000-4000-8000-000000000003", kind: "script", parentId: server1.id, domainId: d1.id, name: "Секретный", version: "1", properties: { enabled: false, sourceType: "body", body: "PASSWORD = 'q1w2'" } }]);
      return makeEnv({ actAs: user.login, fixturePatch: { units, access: { roles: FX.access.roles.concat([role]), users: FX.access.users.concat([user]) } } });
    };
    if (!root.builtin) ApiTest.skip("роль и скрипт в набор кладёт только стенд");
    const uid = "7fff0285-0000-4000-8000-000000000003";
    for (const [feat, server, denied] of [[["DEVICES_SETUP", "DOMAIN_MANAGING_OPS"], "admin", { feature: "PROGRAMMING_SETUP" }], [["PROGRAMMING_SETUP", "DEVICES_SETUP"], null, { right: { class: "server", level: "admin" } }], [["PROGRAMMING_SETUP"], "edit", { right: { class: "server", level: "admin" } }]]) {
      const env = await as(feat, server), name = `${feat.join("+")}, сервер ${server}`;
      const s = await get(env, uid);
      assert.ok(!("body" in s.properties), `${name}: код не отдан`);
      assert.eq(s.denied.map((x) => x.ability).sort(), ["delete", "edit"], `${name}: запреты названы`);
      const listed = (await env.pages("/units?kind=script&limit=1000")).find((x) => x.uid === uid);
      assert.ok(listed && !("body" in listed.properties), `${name}: и в списке`);
      for (const p of [{ body: "import os" }, { enabled: true }]) assert.status(await props(env, s, p), 403, "PERMISSION_DENIED", `${name}: правка`);
      assert.status(await env.call("DELETE", U(uid), undefined, v(s)), 403, "PERMISSION_DENIED", `${name}: удаление`);
      const c = await create(env, newScript({}, { body: "import os" }));
      assert.eq(c.failed.map((x) => x.code), ["PERMISSION_DENIED"], `${name}: создание`);
      assert.eq(Object.assign({}, c.failed[0].params, { ability: undefined }), Object.assign({}, denied, { ability: undefined }), `${name}: чего не хватает`);
      const op = await env.runOperation({ idempotencyKey: ApiTest.key(), items: [{ uid, patch: { properties: { enabled: true } } }], expectedVersions: { [uid]: s.version } });
      assert.eq(op.items.map((x) => [x.state, x.code]), [["fail", "PERMISSION_DENIED"]], `${name}: шаг операции`);
    }
    // Право завести сервер не даёт завести с ним скрипт
    for (const server of [null, "admin"]) {
      const dev = await as(["DEVICES_SETUP", "DOMAIN_MANAGING_OPS", "PROGRAMMING_SETUP"], server);
      const row = (over) => Object.assign({ kind: "server", name: "Новый сервер", domainId: d1.id, properties: { ip: "10.9.9.9", port: 20111 } }, over);
      const both = await create(dev, row({ children: [{ kind: "script", name: "Дочерний", properties: { body: "import os", enabled: true } }] }));
      assert.eq([both.done.length, both.failed.map((x) => [x.code, x.field])], [0, [["PERMISSION_DENIED", "/children/0/kind"]]], `сервер ${server}: сервер вместе со скриптом`);
      assert.eq((await create(dev, row())).failed, [], `сервер ${server}: один сервер создан`);
    }
    // Догадку о скрытом коде ответ не подтверждает, план ассистента кода не показывает
    const blind = await as(["DEVICES_SETUP"], null), hidden = await get(blind, uid);
    assert.status(await props(blind, hidden, { body: "PASSWORD = 'q1w2'" }), 403, "PERMISSION_DENIED", "то же значение — тоже отказ");
    const turn = await blind.call("POST", "/assist/turns", { text: "у скриптов смени текст скрипта на abc" });
    assert.ok(turn.status < 300 && !JSON.stringify(turn.body).includes("q1w2"), `план ассистента без кода: ${JSON.stringify(turn.body).slice(0, 300)}`);
    const may = await as(["PROGRAMMING_SETUP"], "admin"), s = await get(may, uid);
    assert.eq([s.properties.body, s.denied], ["PASSWORD = 'q1w2'", undefined], "с правом код виден");
    assert.status(await props(may, s, { enabled: true }), 200, null, "и правится");
    assert.eq((await create(may, newScript({}, { body: "x" }))).failed, [], "и создаётся");
  }, { needs: scriptNeeds.concat("deleteUnit", "createOperation"), layer: scriptLayer });

  test("Скрипт сервера: откат удаления и создания после потери права — отказ; чужую операцию со скриптом retry-failed не повторяет", async () => {
    const base = FX.access.roles.find((r) => !r.global.unr && !Object.keys(r.folderAccess).length), someone = FX.access.users.find((u) => u.id !== FX.me.userId);
    if (!base || !someone) ApiTest.skip("нет роли без прав на папки или второго пользователя");
    if (!(await makeEnv()).builtin) ApiTest.skip("роль в набор кладёт только стенд");
    const copy = (x, over) => Object.assign(JSON.parse(JSON.stringify(x)), over), admin = FX.access.users.find((u) => u.id === FX.me.userId).login;
    const role = (feat, server) => { const r = copy(base, { id: "8fff0285-0000-4000-8000-000000000001", name: "Скрипты", kindAccess: server ? { server } : {}, objectAccess: {} }); r.global.feat = ["WEB_UI_LOGIN"].concat(feat); return r; };
    const user = copy(someone, { id: "9fff0285-0000-4000-8000-000000000002", login: "script-view", roleIds: ["8fff0285-0000-4000-8000-000000000001"], roleUntil: {} });
    const start = (r) => makeEnv({ actAs: user.login, fixturePatch: { access: { roles: FX.access.roles.concat([r]), users: FX.access.users.concat([user]) } } });
    const as = (env, login) => env.ok("POST", "/test/act-as", { login });
    const lose = async (env) => {
      await as(env, admin);
      const { version, roles } = await env.ok("GET", "/access"), value = copy(roles.find((r) => r.id === role([]).id), { kindAccess: {} });
      value.global.feat = ["WEB_UI_LOGIN", "DEVICES_SETUP"];
      await env.ok("POST", "/access/apply", { version, changes: [{ kind: "role", id: value.id, op: "set", value }], history: [], cellHistory: [] });
      await as(env, user.login);
    };
    const lastOp = async (env) => (await env.ok("GET", "/operations")).items[0].id;
    for (const what of ["удаления", "создания"]) {
      const env = await start(role(["PROGRAMMING_SETUP"], "admin"));
      const made = (await create(env, newScript({}, { body: "import os", enabled: true }))).done[0].units[0];
      if (what === "удаления") assert.status(await env.call("DELETE", U(made.uid), undefined, v(await get(env, made.uid))), 204, null, "удалён");
      const id = await lastOp(env);
      await lose(env);
      const back = await env.finished((await env.ok("POST", `/operations/${id}/revert`)).id);
      assert.eq(back.items.map((x) => [x.state, x.code]), [["fail", "PERMISSION_DENIED"]], `откат ${what}`);
      assert.status(await env.call("GET", U(made.uid)), what === "удаления" ? 404 : 200, undefined, `откат ${what}: ничего не изменилось`);
    }
    const env = await start(role(["DEVICES_SETUP"]));
    const op = await env.runOperation({ idempotencyKey: ApiTest.key(), items: [{ uid: server1.id, createUnit: { kind: "script", name: "Чужой", properties: { enabled: true, body: "import os" } } }], expectedVersions: {} });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["fail", "PERMISSION_DENIED"]], "шаг без права");
    await as(env, admin);
    assert.status(await env.call("POST", `/operations/${op.id}/retry-failed`), 403, "PERMISSION_DENIED", "администратор чужой код не повторяет");
    assert.ok(!(await env.pages("/units?kind=script&limit=1000")).some((x) => x.name === "Чужой"), "скрипта нет");
    // Операция идёт, а вошёл уже другой: шаг со скриптом судят правом автора
    const step = (name) => ({ idempotencyKey: ApiTest.key(), items: [{ uid: server1.id, createUnit: { kind: "script", name, properties: { enabled: true, body: "import os" } } }], expectedVersions: {} });
    for (const [r, state, code] of [[role(["DEVICES_SETUP"]), "fail", "PERMISSION_DENIED"], [role(["PROGRAMMING_SETUP"], "admin"), "ok", null]]) {
      const run = await start(r), begun = await run.ok("POST", "/operations", step("По праву автора"));
      assert.eq(begun.items[0].state, "wait", "шаг ещё не выполнен");
      await as(run, admin);
      assert.eq((await run.finished(begun.id)).items.map((x) => [x.state, x.code]), [[state, code]], `автор ${state === "ok" ? "с правом" : "без права"}, вошёл администратор`);
      assert.eq((await run.pages("/units?kind=script&limit=1000")).some((x) => x.name === "По праву автора"), state === "ok", "скрипт на сервере");
      assert.eq((await run.ok("GET", "/me")).login, admin, "вошедший остался прежним");
    }
  }, { needs: scriptNeeds.concat("deleteUnit", "createOperation", "revertOperation", "retryFailedOperation", "applyAccess"), layer: scriptLayer });

  test("Скрипт сервера: сервер без связи — правка и удаление SERVER_OFFLINE, скрипт прежний", async () => {
    const env = await makeEnv(), off = new Set((await env.list("/units?kind=server&limit=1000")).filter((x) => x.status && x.status.link === "offline").map((x) => x.uid));
    const s = (await env.pages("/units?kind=script&limit=1000")).find((x) => off.has(x.parentId));
    if (!s) ApiTest.skip("нет скрипта на сервере без связи");
    assert.status(await props(env, s, { enabled: !s.properties.enabled }), 409, "SERVER_OFFLINE", "правка");
    assert.status(await env.call("DELETE", U(s.uid), undefined, v(s)), 409, "SERVER_OFFLINE", "удаление: скрипт на сервере ещё идёт");
    assert.eq((await get(env, s.uid)).properties, s.properties, "скрипт прежний");
  }, { needs: ["listUnits", "patchUnit", "deleteUnit", "kind:script"], layer: scriptLayer });

  // Пробел F281: действие правила «Запустить скрипт» берёт файл из папки UserScripts сервера (vms.server/1 1.14)
  test("Сервер: scripts.list (1.14) — файлы папки UserScripts по системе сервера, без вложенных папок и чужих окончаний; шаг правила script — только имя файла", async () => {
    const env = await makeEnv();
    const online = (await env.list("/units?kind=server")).filter((x) => x.status && x.status.link === "online");
    if (!online.length) ApiTest.skip("нет сервера на связи");
    for (const srv of online) {
      const { result } = await env.ok("POST", `${U(srv.uid)}/actions/scripts.list`, { params: {} });
      const ext = srv.properties.os === "windows" ? ".bat" : ".sh";
      assert.ok(result.folder && result.items.every((x) => x.file.toLowerCase() === `${x.name.toLowerCase()}${ext}` && !/[\\/]/.test(x.file)), `${srv.name}: имя без окончания и файл`);
      assert.eq(new Set(result.items.map((x) => x.name.toLowerCase())).size, result.items.length, "имена не повторяются");
    }
    if (env.builtin && FX.units.some((x) => x.kind === "script")) {
      const names = async (uid) => (await env.ok("POST", `${U(uid)}/actions/scripts.list`, { params: {} })).result.items.map((x) => x.file);
      assert.eq(await names("20000001-0000-4000-8000-000000000000"), ["backup-config.sh", "restart-printer.sh", "send-report.sh"], "без README.txt и папки old");
      assert.eq(await names("20000011-0000-4000-8000-000000000000"), ["backup-config.bat", "sync-plates.bat"], "сервер Windows");
      assert.eq(await names("20000002-0000-4000-8000-000000000000"), [], "папки нет — пустой список");
    }
    const uid = online[0].uid;
    const rule = (params, enabled = true) => env.call("POST", "/rules", { name: "Запуск скрипта", enabled, logOnly: false, logOnlySince: null, start: "manual", runMode: "manual", operatorMenu: false, ratePerMinute: 6, windowSec: 0,
      runAt: null, repeat: "skip", triggers: [], conditions: [], owner: "admin", purpose: "", serverId: null, runAsRoleId: null, allowChain: true, steps: [{ type: "unitAction", action: "script", params, target: { include: [{ uid }], exclude: [], gone: [], fromEvent: false } }] });
    for (const script of ["../../bin/sh", "a\\b", "", undefined]) assert.status(await rule({ script }), 422, undefined, `имя ${script}: только имя файла`);
    assert.status(await rule({ script: "../../bin/sh" }, false), 422, "VALIDATION_FAILED", "путь не хранит и выключенное правило");
    const rec = await rule({ script: "backup-config", args: "--full" });
    assert.status(rec, 201, undefined, "правило с именем файла и параметрами запуска");
    const fire = await env.ok("POST", `/rules/${rec.body.id}/run`, { idempotencyKey: ApiTest.key() });
    assert.eq(fire.steps.map((x) => [x.action.action, ApiTest.outcome(x)]), [["script", "ok"]], "шаг выполнен");
    assert.status(await env.call("POST", `${U(uid)}/actions/script`, { params: { script: "backup-config" } }), 404, undefined, "прямого вызова у действия нет: только шаг правила");
  }, { needs: ["runUnitAction", "createRule", "kind:server", "action:server/scripts.list"], layer: "profile:vms.server/1", since: "1.14" });

  // Пробелы C33 и C34: источник событий — типы терминала по драйверу, «Использовать настройки устройства», «Разрывать неиспользуемые соединения»
  test("Источник событий (C33, C34, 1.3): типы терминала по драйверу в схеме объекта; streamsMode и breakUnusedConnections", async () => {
    const env = await makeEnv();
    assert.ok((await env.ok("GET", "/kinds/eventsrc")).schemaPerUnit === true, "схема eventsrc — на объект");
    const [legacy] = await made(env, { kind: "eventsrc", name: "POS — POSLegacy", domainId: d1.id, properties: { vendor: "POSLegacy", model: "POSLegacy Device", ip: "10.1.2.3", port: 2555 } });
    const sch = await env.ok("GET", `${U(legacy.uid)}/schema`);
    const types = sch.properties.terminalType.examples;
    assert.ok(types.length >= 60 && ["SUPERMAG UKM", "XML PROTOCOL", "BOUNDARY", "None"].every((x) => types.includes(x)), "у POSLegacy около 60 типов");
    const [xml] = await made(env, pos({}));
    assert.eq((await env.ok("GET", `${U(xml.uid)}/schema`)).properties.terminalType.examples, ["XML PROTOCOL"], "у PosXml — один тип");
    const upd = await env.ok("PATCH", U(legacy.uid), { properties: { terminalType: "СВОЙ ТИП", breakUnusedConnections: true, streamsMode: "console" } }, v(legacy));
    assert.eq([upd.properties.terminalType, upd.properties.breakUnusedConnections, upd.properties.streamsMode], ["СВОЙ ТИП", true, "console"], "значение вне списка принимается, как раньше; флажки хранятся");
    field(await props(env, upd, { streamsMode: "both" }), "VALIDATION_FAILED", P("streamsMode"), "streamsMode");
    field(await props(env, upd, { breakUnusedConnections: "yes" }), "VALIDATION_FAILED", P("breakUnusedConnections"), "breakUnusedConnections");
  }, { needs: ["createUnits", "patchUnit", "getKind", "getUnitSchema", "kind:eventsrc", "prop:eventsrc.streamsMode"], layer: "profile:vms.pos/1", since: "1.3" });

  // Пробел C35: виды СКУД «Зона» и «Группа зон»
  test("СКУД (C35, 1.2): зона собирает считыватели, группа — зоны; повтор и чужой вид — 422; удалённая зона уходит из группы", async () => {
    const env = await makeEnv();
    const root = await ofKind(env, "acfa", (u) => !u.parentId);
    const readers = await env.list(`/units?parentId=${root.uid}&kind=acfa_sensor`);
    assert.ok(readers.length >= 2, "у системы СКУД есть считыватели");
    const kids = (await env.ok("GET", "/kinds/acfa")).children;
    assert.ok(kids.includes("acfa_zone") && kids.includes("acfa_zonegroup"), "виды зоны и группы — дочерние к системе СКУД");
    const [zone] = await made(env, { kind: "acfa_zone", name: "Серверная зона", parentId: root.uid, properties: { readers: [readers[0].uid, readers[1].uid] } });
    assert.eq([zone.parentId, zone.properties.readers], [root.uid, [readers[0].uid, readers[1].uid]], "зона создана со считывателями");
    const dup = await props(env, zone, { readers: [readers[0].uid, readers[0].uid] });
    field(dup, "VALIDATION_FAILED", P("readers"), "считыватель дважды");
    assert.eq(dup.body.params.reason, "duplicate", "причина");
    const lock = await ofKind(env, "acfa_lock");
    field(await props(env, zone, { readers: [lock.uid] }), "VALIDATION_FAILED", P("readers"), "замок — не считыватель");
    field(await props(env, zone, { readers: ["30009999-0000-4000-8000-000000000000"] }), "VALIDATION_FAILED", P("readers"), "неизвестный uid");
    const [group] = await made(env, { kind: "acfa_zonegroup", name: "Группа этажа", parentId: root.uid, properties: { zones: [zone.uid] } });
    assert.eq(group.properties.zones, [zone.uid], "группа собрана из зон");
    field(await props(env, group, { zones: [readers[0].uid] }), "VALIDATION_FAILED", P("zones"), "в группу входят зоны");
    assert.status(await env.call("DELETE", U(zone.uid), undefined, v(zone)), 204);
    assert.eq((await get(env, group.uid)).properties.zones, [], "удалённая зона ушла из группы");
    const left = await env.ok("PATCH", U(readers[0].uid), { name: "Считыватель 0" }, v(readers[0]));
    assert.eq(left.name, "Считыватель 0", "считыватель остался");
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "kind:acfa_zone", "kind:acfa_zonegroup"], layer: "profile:vms.acs/1", since: "1.2" });

  // Профиль vms.acs/1 1.4 (прототип 175): шаблоны зон (C35), ссылка в настройке шаблона (F248), камеры объекта СКУД (G1)
  const acs14 = { layer: "profile:vms.acs/1", since: "1.4" };
  const rootWith = async (env, fits) => (await env.list("/units?kind=acfa")).find((u) => !u.parentId && (u.properties.unitOptions || []).some(fits));

  test("СКУД (1.4, C35): шаблоны зоны и группы зон — /creatable их разрешает, зона и группа создаются по шаблону", async () => {
    const env = await makeEnv();
    const root = await rootWith(env, (o) => o.type === "acfa_zone");
    if (!root) ApiTest.skip("у систем СКУД нет шаблона зоны");
    const tmpl = (type) => root.properties.unitOptions.find((o) => o.type === type);
    const allowed = (await env.ok("GET", `${U(root.uid)}/creatable`)).items.filter((x) => x.allowed).map((x) => x.kind);
    assert.ok(allowed.includes("acfa_zone"), `зону можно завести: ${allowed}`);
    const readers = (await env.list(`/units?parentId=${root.uid}&kind=acfa_sensor`)).filter((u) => u.properties.model === "tmpl.reader");
    const [zone] = await made(env, { kind: "acfa_zone", name: "Зона по шаблону", parentId: root.uid, properties: { model: tmpl("acfa_zone").model, readers: readers.slice(0, 1).map((u) => u.uid) } });
    assert.eq(zone.properties.model, tmpl("acfa_zone").model, "шаблон зоны");
    if (tmpl("acfa_zonegroup")) {
      const [group] = await made(env, { kind: "acfa_zonegroup", name: "Группа по шаблону", parentId: root.uid, properties: { model: tmpl("acfa_zonegroup").model, zones: [zone.uid] } });
      assert.eq(group.properties.zones, [zone.uid], "группа по шаблону");
    }
    assert.eq(await failedOf(env, { kind: "acfa_zone", name: "Чужой шаблон", parentId: root.uid, properties: { model: "tmpl.door" } }), [["VALIDATION_FAILED", P("model")]], "шаблон другого вида");
  }, Object.assign({ needs: ["createUnits", "getCreatable", "kind:acfa_zone"] }, acs14));

  test("СКУД (1.4, F248): ссылка в настройке шаблона — цель под контроллером; чужой шаблон, вне контроллера, сам на себя, нет объекта — 422; удалённая цель снимается", async () => {
    const env = await makeEnv();
    const pick = (o) => o.type === "acfa_lock" && (o.properties || []).some((x) => x.ref && x.ref.under === "acfa" && (x.ref.models || []).length && !x.multiple);
    const root = await rootWith(env, pick);
    if (!root) ApiTest.skip("у систем СКУД нет шаблона двери со ссылкой на считыватель контроллера");
    const door = root.properties.unitOptions.find(pick), row = door.properties.find((x) => x.ref && x.ref.under === "acfa");
    const reader = root.properties.unitOptions.find((o) => o.model === row.ref.models[0]);
    const [ctrl] = await made(env, unitRow("acfa", "Контроллер — тест", { path: "c/77" }, root));
    const [r1] = await made(env, unitRow(reader.type, "Считыватель — тест", { model: reader.model, path: "c/77/r/1" }, ctrl));
    const [far] = await made(env, unitRow(reader.type, "Считыватель вне контроллера", { model: reader.model, path: "r/77" }, root));
    const [d] = await made(env, unitRow("acfa_lock", "Дверь — тест", { model: door.model, properties: { [row.key]: r1.uid } }, ctrl));
    assert.eq(d.properties.properties[row.key], r1.uid, "ссылка сохранена");
    const at = `/properties/properties/${row.key}`;
    const refused = async (value, reason, msg) => {
      const res = await props(env, await get(env, d.uid), { properties: { [row.key]: value } });
      field(res, "VALIDATION_FAILED", at, msg);
      assert.eq(res.body.params.reason, reason, `${msg}: причина`);
    };
    await refused(far.uid, "outside", "считыватель другого контроллера");
    await refused(d.uid, "self", "сама на себя");
    await refused(ctrl.uid, "wrongModel", "не тот шаблон");
    await refused("30009999-0000-4000-8000-000000000000", "unknown", "объекта нет");
    await refused([r1.uid], "type", "одна ссылка — не список");
    assert.eq(await failedOf(env, unitRow("acfa_lock", "Дверь вне", { model: door.model, properties: { [row.key]: far.uid } }, ctrl)), [["VALIDATION_FAILED", at]], "создание судится так же");
    // Прежняя правка настроек без ссылки — как раньше
    const kept = await env.ok("PATCH", U(d.uid), { properties: { properties: { mode: "locked" } } }, v(await get(env, d.uid)));
    assert.eq([kept.properties.properties.mode, kept.properties.properties[row.key]], ["locked", r1.uid], "настройка без ссылки правится, ссылка на месте");
    assert.status(await env.call("DELETE", U(r1.uid), undefined, v(r1)), 204);
    assert.eq((await get(env, d.uid)).properties.properties, { mode: "locked" }, "удалённый считыватель снят со ссылки");
  }, Object.assign({ needs: ["createUnits", "patchUnit", "deleteUnit", "implements:vms.acs/1"] }, acs14));

  test("СКУД (1.4, G1): камеры объекта СКУД — ?ref камеры находит объект, не камера, повтор и камера другого домена — 422, удалённая камера уходит из списка", async () => {
    const env = await makeEnv();
    const lockKind = await env.ok("GET", "/kinds/acfa_lock");
    if (!(lockKind.schema.properties || {}).cameras) ApiTest.skip("у объектов СКУД нет камер");
    const { lock } = await acs(env);
    const [c] = await made(env, newCam({}, { domainId: lock.domainId }));
    const other = await ofKind(env, "camera", (u) => u.uid !== c.uid && u.domainId === lock.domainId);
    const linked = await env.ok("PATCH", U(lock.uid), { properties: { cameras: [c.uid, other.uid] } }, v(lock));
    assert.eq(linked.properties.cameras, [c.uid, other.uid], "камеры по порядку: первая — основная");
    const found = await env.list(`/units?ref=${c.uid}&implements=${encodeURIComponent("vms.acs/1")}`);
    assert.ok(found.some((u) => u.uid === lock.uid), "объект СКУД камеры — по ref");
    const refused = async (list, reason, msg) => {
      const res = await props(env, await get(env, lock.uid), { cameras: list });
      field(res, "VALIDATION_FAILED", P("cameras"), msg);
      if (reason) assert.eq(res.body.params.reason, reason, `${msg}: причина`);
    };
    await refused([c.uid, c.uid], "duplicate", "камера дважды");
    await refused([lock.uid], "notCamera", "не камера");
    await refused(["30009999-0000-4000-8000-000000000000"], "unknown", "объекта нет");
    // Камера другого домена (x-ref scope: domain) — правкой, шагом операции и при создании
    const far = await ofKind(env, "camera", (u) => u.domainId !== lock.domainId);
    if (far) {
      await refused([c.uid, far.uid], "otherDomain", "камера другого домена");
      const now = await get(env, lock.uid);
      const step = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: lock.uid, patch: { properties: { cameras: [far.uid] } } }], expectedVersions: { [lock.uid]: now.version } });
      assert.status(step, 202, null, "операция принята");
      const [it] = (await env.finished(step.body.id)).items;
      assert.eq([it.state, it.code, (it.params || {}).field, (it.params || {}).reason], ["fail", "VALIDATION_FAILED", "/properties/cameras", "otherDomain"], "шаг операции: камера другого домена");
      const born = await create(env, { kind: lock.kind, name: "Замок — чужая камера", parentId: lock.parentId, properties: Object.assign({}, { model: lock.properties.model, path: "t/77", cameras: [far.uid] }) });
      assert.eq(born.failed.map((x) => [x.code, String(x.field).endsWith("/properties/cameras"), (x.params || {}).reason]), [["VALIDATION_FAILED", true, "otherDomain"]], "создание: камера другого домена");
    }
    const many = await props(env, await get(env, lock.uid), { cameras: Array(17).fill(other.uid) });
    field(many, "VALIDATION_FAILED", P("cameras"), "больше 16 камер");
    assert.eq(many.body.params.keyword, "maxItems", "больше 16 камер: maxItems");
    // Прежняя правка без cameras камер не трогает
    const renamed = await env.ok("PATCH", U(lock.uid), { name: "Замок с камерами" }, v(await get(env, lock.uid)));
    assert.eq(renamed.properties.cameras, [c.uid, other.uid], "правка имени камер не трогает");
    assert.status(await env.call("DELETE", U(c.uid), undefined, v(c)), 204);
    assert.eq((await get(env, lock.uid)).properties.cameras, [other.uid], "удалённая камера ушла, основная — следующая");
  }, Object.assign({ needs: ["createUnits", "patchUnit", "deleteUnit", "kind:camera", "kind:acfa_lock"] }, acs14));

  test("СКУД (1.4, G1): камера списка, что уже в другом домене, не мешает правке — убрать другую камеру можно; вернуть её после удаления — otherDomain", async () => {
    const lock = FX.devices.find((d) => d.type === "acfa_lock");
    const near = lock && FX.devices.find((d) => d.type === "camera" && d.domainId === lock.domainId);
    const far = lock && FX.devices.find((d) => d.type === "camera" && d.domainId !== lock.domainId);
    if (!near || !far) ApiTest.skip("нет камер в двух доменах");
    // Набор, где камера far уже в списке замка: так бывает, если камеру перенесли в другой домен после привязки
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.map((d) => (d.id === lock.id ? Object.assign({}, d, { cameras: [near.id, far.id] }) : d)) } });
    const was = await get(env, lock.id);
    if (!(was.properties.cameras || []).includes(far.id)) ApiTest.skip("набор не принял камеры замка");
    const less = await env.ok("PATCH", U(lock.id), { properties: { cameras: [far.id] } }, v(was));
    assert.eq(less.properties.cameras, [far.id], "убрали камеру своего домена — правка принята");
    const back = await env.ok("PATCH", U(lock.id), { properties: { cameras: [far.id, near.id] } }, v(less));
    assert.eq(back.properties.cameras, [far.id, near.id], "добавили камеру своего домена — правка принята");
    const only = await env.ok("PATCH", U(lock.id), { properties: { cameras: [near.id] } }, v(back));
    const res = await props(env, only, { cameras: [near.id, far.id] });
    field(res, "VALIDATION_FAILED", P("cameras"), "камеру другого домена вернули в список");
    assert.eq(res.body.params.reason, "otherDomain", "причина — otherDomain");
  }, Object.assign({ needs: ["patchUnit", "kind:acfa_lock", "kind:camera"] }, acs14));

  // Шаблон единицы, у которого есть строка-ссылка по условию fits, и система СКУД с ним
  const refTemplate = async (env, fits) => {
    const root = await rootWith(env, (o) => (o.properties || []).some((x) => x.ref && fits(x)));
    if (!root) return {};
    const t = root.properties.unitOptions.find((o) => (o.properties || []).some((x) => x.ref && fits(x)));
    const row = t.properties.find((x) => x.ref && fits(x));
    return { root, t, row, target: root.properties.unitOptions.find((o) => o.model === row.ref.models[0]) };
  };
  // Объект СКУД другой системы: под другим корнем acfa
  const otherSystemUnit = async (env, root, kind) => {
    const roots = new Set((await env.list("/units?kind=acfa")).filter((u) => !u.parentId && u.uid !== root.uid).map((u) => u.uid));
    return (await env.pages(`/units?kind=${kind}&limit=1000`)).find((u) => roots.has(u.parentId));
  };

  test("СКУД (1.4, F248): список ссылок (multiple) — не список, повтор, не тот вид, другая система — 422; удалённая цель уходит из списка", async () => {
    const env = await makeEnv();
    const { root, t, row, target } = await refTemplate(env, (x) => x.multiple && (x.ref.models || []).length && (x.ref.kinds || []).length && !x.ref.under);
    if (!root) ApiTest.skip("у систем СКУД нет шаблона со списком ссылок");
    const [r1] = await made(env, unitRow(target.type, "Считыватель 1 — тест", { model: target.model, path: "r/81" }, root));
    const [r2] = await made(env, unitRow(target.type, "Считыватель 2 — тест", { model: target.model, path: "r/82" }, root));
    const [f] = await made(env, unitRow(t.type, "Объект со списком", { model: t.model, properties: { [row.key]: [r1.uid, r2.uid] } }, root));
    assert.eq(f.properties.properties[row.key], [r1.uid, r2.uid], "список сохранён");
    const at = `/properties/properties/${row.key}`;
    const refused = async (value, reason, msg) => {
      const res = await props(env, await get(env, f.uid), { properties: { [row.key]: value } });
      field(res, "VALIDATION_FAILED", at, msg);
      assert.eq(res.body.params.reason, reason, `${msg}: причина`);
    };
    await refused(r1.uid, "type", "один uid вместо списка");
    await refused([r1.uid, r1.uid], "duplicate", "объект дважды");
    const lock = (await env.list(`/units?parentId=${root.uid}&kind=acfa_lock`))[0];
    if (lock && !row.ref.kinds.includes("acfa_lock")) await refused([lock.uid], "wrongKind", "не тот вид");
    const cam1 = await ofKind(env, "camera");
    await refused([cam1.uid], "wrongKind", "не объект СКУД");
    const alien = await otherSystemUnit(env, root, row.ref.kinds[0]);
    if (alien) await refused([alien.uid], "otherSystem", "объект другой системы");
    assert.status(await env.call("DELETE", U(r1.uid), undefined, v(r1)), 204);
    assert.eq((await get(env, f.uid)).properties.properties[row.key], [r2.uid], "удалённый считыватель ушёл из списка");
  }, Object.assign({ needs: ["createUnits", "patchUnit", "deleteUnit", "implements:vms.acs/1"] }, acs14));

  test("СКУД (1.4, F248): откат удаления цели возвращает ссылку в настройке единицы", async () => {
    // Цель, удаление которой откатывается, — зона (возможность restore); строку-ссылку на зону шаблону шлейфа добавляет тест
    const root0 = FX.devices.find((d) => d.type === "acfa" && !d.parentId && (d.unitOptions || []).some((o) => o.type === "acfa_fence"));
    if (!root0 || !ApiTest.can("cap:acfa_zone:restore")) ApiTest.skip("нет системы СКУД с шаблоном шлейфа или зона не откатывается");
    const fenceT = root0.unitOptions.find((o) => o.type === "acfa_fence");
    const unitOptions = root0.unitOptions.map((o) => (o === fenceT ? Object.assign({}, o, { properties: (o.properties || []).concat({ key: "zone", ref: { kinds: ["acfa_zone"] } }) }) : o));
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.map((d) => (d.id === root0.id ? Object.assign({}, d, { unitOptions }) : d)) } });
    const [z] = await made(env, { kind: "acfa_zone", name: "Зона — откат", parentId: root0.id, properties: {} });
    const [f] = await made(env, unitRow("acfa_fence", "Шлейф зоны", { model: fenceT.model, properties: { zone: z.uid } }, { uid: root0.id }));
    assert.eq(f.properties.properties.zone, z.uid, "ссылка на зону");
    assert.status(await env.call("DELETE", U(z.uid), undefined, v(z)), 204);
    assert.eq("zone" in (await get(env, f.uid)).properties.properties, false, "удалённая зона снята со ссылки");
    const del = (await env.ok("GET", "/operations")).items[0];
    const back = await env.finished((await env.ok("POST", `/operations/${del.id}/revert`)).id);
    assert.eq(back.items.map((x) => x.state), ["ok"], "откат удаления выполнен");
    assert.eq((await get(env, f.uid)).properties.properties.zone, z.uid, "откат вернул ссылку");
  }, Object.assign({ needs: ["createUnits", "deleteUnit", "listOperations", "revertOperation", "kind:acfa_zone", "kind:acfa_fence"] }, acs14));

  test("СКУД (1.4, F248): ссылка в дочерней строке под новым контроллером — цель вне нового контроллера, нет объекта — 422; список без under — по системе нового контроллера", async () => {
    const env = await makeEnv();
    const one = await refTemplate(env, (x) => x.ref.under === "acfa" && !x.multiple && (x.ref.models || []).length);
    if (!one.root) ApiTest.skip("у систем СКУД нет шаблона со ссылкой на объект контроллера");
    const { root, t, row, target } = one;
    const [r] = await made(env, unitRow(target.type, "Считыватель системы", { model: target.model, path: "r/91" }, root));
    const ctrl = (children) => ({ kind: "acfa", name: "Новый контроллер", parentId: root.uid, properties: { path: "c/91" }, children });
    const child = (value) => ({ kind: t.type, name: "Дверь нового контроллера", properties: { model: t.model, properties: { [row.key]: value } } });
    const failed = async (rowSpec, reason, msg, name = row.key) => {
      const res = await create(env, rowSpec);
      assert.eq(res.failed.length, 1, `${msg}: отказ`);
      const [x] = res.failed;
      assert.ok(x.code === "VALIDATION_FAILED" && String(x.field).endsWith(`/properties/properties/${name}`), `${msg}: ${x.code} ${x.field}`);
      if (x.params && x.params.reason) assert.eq(x.params.reason, reason, `${msg}: причина`);
    };
    await failed(ctrl([child(r.uid)]), "outside", "под новым контроллером существующих объектов нет");
    await failed(ctrl([child("30009999-0000-4000-8000-000000000000")]), "unknown", "объекта нет");
    const list = await refTemplate(env, (x) => x.multiple && !x.ref.under && (x.ref.models || []).includes(target.model));
    if (list.root && list.root.uid === root.uid) {
      const kid = { kind: list.t.type, name: "Шлейф нового контроллера", properties: { model: list.t.model, properties: { [list.row.key]: [r.uid] } } };
      const res = await create(env, ctrl([kid]));
      assert.eq(res.failed, [], "список без under — объект той же системы");
      const alien = await otherSystemUnit(env, root, list.row.ref.kinds ? list.row.ref.kinds[0] : target.type);
      if (alien) await failed(Object.assign(ctrl([Object.assign({}, kid, { properties: { model: list.t.model, properties: { [list.row.key]: [alien.uid] } } })]), { name: "Контроллер 2" }), "otherSystem", "объект другой системы", list.row.key);
    }
  }, Object.assign({ needs: ["createUnits", "implements:vms.acs/1"] }, acs14));

  test("СКУД (1.4, F248): единицы на камерах — система по камере: считыватель той же камеры подходит, другой камеры — otherSystem, сама камера — wrongKind", async () => {
    const host = FX.devices.find((d) => d.type === "camera" && (d.unitOptions || []).some((o) => o.type === "acfa_lock") && (d.unitOptions || []).some((o) => o.type === "acfa_sensor"));
    if (!host) ApiTest.skip("в наборе нет камеры с шаблонами единиц СКУД");
    const lockT = host.unitOptions.find((o) => o.type === "acfa_lock"), readerT = host.unitOptions.find((o) => o.type === "acfa_sensor");
    const unitOptions = host.unitOptions.map((o) => (o === lockT ? Object.assign({}, o, { properties: (o.properties || []).concat({ key: "readerIn", ref: { models: [readerT.model] } }) }) : o));
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.map((d) => (d.id === host.id ? Object.assign({}, d, { unitOptions }) : d)) } });
    const other = FX.devices.find((d) => d.type === "camera" && d.id !== host.id && !d.unitOptions);
    const [mine] = await made(env, unitRow("acfa_sensor", "Считыватель камеры", { model: readerT.model }, { uid: host.id }));
    const [far] = await made(env, unitRow("acfa_sensor", "Считыватель другой камеры", { model: readerT.model }, { uid: other.id }));
    const [d] = await made(env, unitRow("acfa_lock", "Замок камеры", { model: lockT.model, properties: { readerIn: mine.uid } }, { uid: host.id }));
    assert.eq(d.properties.properties.readerIn, mine.uid, "считыватель той же камеры");
    for (const [uid, reason] of [[far.uid, "otherSystem"], [host.id, "wrongKind"]]) {
      const res = await props(env, await get(env, d.uid), { properties: { readerIn: uid } });
      field(res, "VALIDATION_FAILED", "/properties/properties/readerIn", reason);
      assert.eq(res.body.params.reason, reason, `${reason}: причина`);
    }
  }, Object.assign({ needs: ["createUnits", "patchUnit", "kind:acfa_lock", "kind:camera"] }, acs14));

  test("СКУД (1.4, C35): у каждой системы СКУД с шаблонами /creatable разрешает виды шаблонов; у корня — login и port, пароль в ответе не виден", async () => {
    const env = await makeEnv();
    const roots = (await env.list("/units?kind=acfa")).filter((u) => !u.parentId && (u.properties.unitOptions || []).length);
    if (!roots.length) ApiTest.skip("систем СКУД с шаблонами нет");
    for (const root of roots) {
      const items = (await env.ok("GET", `${U(root.uid)}/creatable`)).items;
      const types = [...new Set(root.properties.unitOptions.map((o) => o.type))].filter((k) => items.some((x) => x.kind === k));
      assert.eq(types.filter((k) => !items.find((x) => x.kind === k).allowed), [], `${root.name}: виды шаблонов разрешены`);
    }
    const kind = await env.ok("GET", "/kinds/acfa");
    if (!["login", "password", "port"].every((n) => (kind.schema.properties || {})[n])) return "у корня СКУД нет login, password, port";
    const serverId = roots[0].properties.serverId;
    const [r] = await made(env, { kind: "acfa", name: "Система — тест", domainId: roots[0].domainId, properties: Object.assign({ vendor: "MQTT", ip: "10.9.9.84", port: 1883, login: "svc", password: "секрет" }, serverId ? { serverId } : {}) });
    const again = await get(env, r.uid);
    for (const x of [r, again]) {
      assert.eq([x.properties.login, x.properties.port, "password" in x.properties, (x.secrets || {}).password], ["svc", 1883, false, true], "логин и порт видны, пароль — только secrets.password");
      assert.ok(!JSON.stringify(x).includes("секрет"), "значения пароля в ответе нет");
    }
  }, Object.assign({ needs: ["createUnits", "getCreatable", "implements:vms.acs/1"] }, acs14));

  // Профиль vms.acs/1 1.5 (прототип 177): параметры команд (F251) и событие unit с шаблоном, фазой и деталями (F265)
  const acs15 = { layer: "profile:vms.acs/1", since: "1.5" };
  const acsRule = (over) => Object.assign({ name: "СКУД — тест", enabled: true, logOnly: false, logOnlySince: null, start: "event", runMode: "always", operatorMenu: false,
    ratePerMinute: 60, windowSec: 0, runAt: null, repeat: "skip", triggers: [], conditions: [], steps: [], owner: "admin", purpose: "", serverId: null, runAsRoleId: null, allowChain: true }, over);
  const one = (uid) => ({ include: [{ uid }], exclude: [], gone: [], fromEvent: false });
  const onUnit = (uid, match, kinds) => Object.assign({ source: "unit", event: "unit", target: one(uid), match: match || {} }, kinds ? { kinds } : {});
  const unitStep = (target, operation, parameters) => ({ type: "unitAction", action: "unit", target, params: Object.assign({ operation }, parameters ? { parameters } : {}) });
  const unitEv = (env, uid, match) => env.call("POST", "/test/events", { type: "unit.event", deviceId: uid, eventId: "unit", match });
  const firesOf = async (env, id) => (await env.list(`/rules/${id}/fires`)).length;
  // Единица с командой, у которой есть числовой параметр с пределами, и её система (корень СКУД)
  const withParams = async (env) => {
    const list = await env.pages("/units?limit=1000");
    const by = new Map(list.map((u) => [u.uid, u]));
    const rootOf = (u) => { for (let x = u, i = 0; x && i < 32; i++, x = by.get(x.parentId)) if (x.kind === "acfa" && !x.parentId) return x; return null; };
    for (const u of list) {
      const cmd = (u.properties.commands || []).find((c) => c.params.some((p) => p.type === "number" && p.max != null));
      if (u.kind !== "acfa" && cmd && rootOf(u)) return { u, cmd, num: cmd.params.find((p) => p.type === "number" && p.max != null), root: rootOf(u), list };
    }
    return null;
  };

  test("СКУД (1.5): прежнее правило без новых полей — шаг unit без parameters сохраняется, триггер по word срабатывает, как раньше", async () => {
    const env = await makeEnv();
    const { lock } = await acs(env);
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(lock.uid, { word: "forced" })], steps: [unitStep(one(lock.uid), opsOf(lock)[0])] }));
    assert.status(await unitEv(env, lock.uid, { word: "opened" }), 200);
    assert.eq(await firesOf(env, r.id), 0, "другое слово — не слышит");
    assert.status(await unitEv(env, lock.uid, { word: "forced" }), 200);
    const fires = await env.list(`/rules/${r.id}/fires`);
    assert.eq([fires.length, fires[0].result, fires[0].steps.map((x) => [x.deviceId, x.state])], [1, "ok", [[lock.uid, "ok"]]], "запуск по слову, шаг выполнен");
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "kind:acfa_lock"] }, acs15));

  test("СКУД (1.5, F251): параметры шага unit — по commands цели; не описан, не тот тип, вне предела, нет в options, пусто при required — 422 с reason", async () => {
    const env = await makeEnv();
    const got = await withParams(env);
    if (!got) ApiTest.skip("в наборе нет единицы с числовым параметром команды");
    const { u, cmd, num, list } = got;
    const at = (key) => `steps/0/params/parameters/${key}`;
    const refused = async (target, op, parameters, reason, key, msg) => {
      const res = await env.call("POST", "/rules", acsRule({ triggers: [onUnit(u.uid)], steps: [unitStep(one(target.uid), op, parameters)] }));
      field(res, "VALIDATION_FAILED", at(key), msg);
      assert.eq([res.body.params.reason, res.body.params.param, res.body.params.uid], [reason, key, target.uid], `${msg}: причина`);
    };
    const ok = await env.call("POST", "/rules", acsRule({ triggers: [onUnit(u.uid)], steps: [unitStep(one(u.uid), cmd.id, { [num.key]: num.max })] }));
    assert.status(ok, 201, null, "значение на границе — принято");
    await refused(u, cmd.id, { nope: 1 }, "unknown", "nope", "ключ не описан");
    await refused(u, cmd.id, { [num.key]: String(num.max) }, "type", num.key, "строка вместо числа");
    await refused(u, cmd.id, { [num.key]: num.max + 1 }, "range", num.key, "выше предела");
    // options и required — у параметра с вариантами и обязательного (шлейф: режим охраны)
    const req = list.map((x) => ({ x, c: (x.properties.commands || []).find((c) => c.params.some((p) => p.required && (p.options || []).length)) })).find((y) => y.c);
    if (!req) return "в наборе нет обязательного параметра с вариантами: option и required не проверены";
    const p = req.c.params.find((y) => y.required && (y.options || []).length);
    await refused(req.x, req.c.id, { [p.key]: `${p.options[0]}-нет` }, "option", p.key, "значения нет в options");
    await refused(req.x, req.c.id, {}, "required", p.key, "обязательный пуст");
    // Шаг без parameters — как раньше, required не судится; выключенное правило не судится, как прочие проверки каталога, —
    // отказ при включении
    assert.status(await env.call("POST", "/rules", acsRule({ triggers: [onUnit(u.uid)], steps: [unitStep(one(req.x.uid), req.c.id)] })), 201, null, "без parameters — как раньше");
    const off = await env.call("POST", "/rules", acsRule({ enabled: false, triggers: [onUnit(u.uid)], steps: [unitStep(one(u.uid), cmd.id, { nope: 1 })] }));
    assert.status(off, 201, null, "выключенное сохраняется");
    field(await env.call("PUT", `/rules/${off.body.id}`, Object.assign(acsRule({ triggers: off.body.triggers, steps: off.body.steps }), { enabled: true }), { "If-Match": `"${off.body.version}"` }), "VALIDATION_FAILED", at("nope"), "включение");
  }, Object.assign({ needs: ["createRule", "prop:acfa_lock.commands"] }, acs15));

  test("СКУД (1.5, F251): POST /rules/update — включение правила с плохими parameters: строка failed с VALIDATION_FAILED; хорошее правило пачки — done", async () => {
    const env = await makeEnv();
    const got = await withParams(env);
    if (!got) ApiTest.skip("в наборе нет единицы с числовым параметром команды");
    const { u, cmd, num } = got;
    const make = (parameters) => env.ok("POST", "/rules", acsRule({ enabled: false, triggers: [onUnit(u.uid)], steps: [unitStep(one(u.uid), cmd.id, parameters)] }));
    const bad = await make({ [num.key]: num.max + 1 }), good = await make({ [num.key]: num.max });
    const up = await env.ok("POST", "/rules/update", { idempotencyKey: ApiTest.key(), items: [bad, good].map((r) => ({ ruleId: r.id, version: r.version, set: { enabled: true } })) });
    assert.eq(up.failed, [{ ruleId: bad.id, code: "VALIDATION_FAILED" }], "плохое правило — failed");
    assert.eq(up.done.map((r) => [r.id, r.enabled]), [[good.id, true]], "хорошее правило — done");
    assert.eq((await env.ok("GET", `/rules/${bad.id}`)).enabled, false, "плохое правило осталось выключенным");
  }, Object.assign({ needs: ["createRule", "updateRules", "prop:acfa_lock.commands"] }, acs15));

  test("СКУД (1.5, F251): шаг с parameters при запуске — объект из события с чужим значением: шаг fail, unit.parameter с причиной", async () => {
    const env = await makeEnv();
    const got = await withParams(env);
    if (!got) ApiTest.skip("в наборе нет единицы с числовым параметром команды");
    const { u, cmd, num } = got;
    const fromEvent = { include: [], exclude: [], gone: [], fromEvent: true };
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(u.uid, {}, [u.kind])], steps: [unitStep(fromEvent, cmd.id, { [num.key]: num.max + 1 })] }));
    assert.status(await unitEv(env, u.uid, {}), 200);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq([f.result, f.steps[0].state, f.steps[0].reason], ["fail", "fail", { code: "unit.parameter", params: { reason: "range", param: num.key, deviceId: u.uid } }], "шаг отклонён с причиной");
    if (!ApiTest.can("retryRuleFire")) return "повтор не проверен: системе он не объявлен";
    const again = await env.ok("POST", `/rules/${r.id}/fires/${f.id}/retry`, { idempotencyKey: key() });
    assert.eq(again.steps.map((x) => [x.state, x.reason && x.reason.code]), [["fail", "unit.parameter"]], "повтор отклонён так же");
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "prop:acfa_lock.commands"] }, acs15));

  test("СКУД (1.5, F265): событие unit несёт model единицы и phase momentary; phase, state и детали стенда — как есть", async () => {
    const env = await makeEnv();
    const { lock } = await acs(env);
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(lock.uid, { word: "forced" })], steps: [unitStep(one(lock.uid), opsOf(lock)[0])] }));
    assert.status(await unitEv(env, lock.uid, { word: "forced" }), 200);
    assert.status(await unitEv(env, lock.uid, { word: "forced", phase: "began", state: "alarm", card: "0042" }), 200);
    const got = (await env.list(`/rules/${r.id}/fires`)).map((f) => f.events[0].match).sort((a, b) => Object.keys(a).length - Object.keys(b).length);
    assert.eq(got, [{ word: "forced", model: lock.properties.model, phase: "momentary" }, { word: "forced", model: lock.properties.model, phase: "began", state: "alarm", card: "0042" }], "model и phase от сервера, остальное — от стенда");
    const ev = (await env.ok("GET", "/kinds/acfa_lock")).events.find((e) => e.id === "unit");
    assert.eq([ev.params.properties.phase.enum, ev.params.properties.state.enum], [["momentary", "began", "ended", "periodical"], ["normal", "warning", "alarm", "failure"]], "фаза и состояние — в описании события");
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "kind:acfa_lock"] }, acs15));

  test("СКУД (1.5, F265): триггер с match {model, phase} и деталью диапазоном — срабатывает только на своём", async () => {
    const env = await makeEnv();
    const roots = (await env.list("/units?kind=acfa")).filter((x) => !x.parentId);
    let host = null, tmpl = null, detail = null;
    for (const x of roots) for (const o of x.properties.unitOptions || []) {
      const d = (o.eventParams || []).find((p) => p.type === "number");
      if (!host && d) [host, tmpl, detail] = [x, o, d];
    }
    if (!host) ApiTest.skip("в наборе нет шаблона с числовой деталью события");
    const u = (await env.list(`/units?parentId=${host.uid}`)).find((x) => x.properties.model === tmpl.model);
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(u.uid, { model: tmpl.model, phase: "began", [detail.key]: { min: 10, max: 20 } })], steps: [unitStep(one(host.uid), "alarm")] }));
    const fired = async (match) => { const was = await firesOf(env, r.id); assert.status(await unitEv(env, u.uid, match), 200); return (await firesOf(env, r.id)) - was; };
    assert.eq(await fired({ [detail.key]: 15 }), 0, "фаза по умолчанию momentary — не began");
    assert.eq(await fired({ phase: "began", [detail.key]: 25 }), 0, "деталь вне диапазона");
    assert.eq(await fired({ phase: "began", [detail.key]: 15, model: "tmpl.other" }), 0, "другой шаблон");
    assert.eq(await fired({ phase: "began", [detail.key]: 15 }), 1, "шаблон, фаза и деталь — свои");
    const bad = await env.call("POST", "/rules", acsRule({ triggers: [onUnit(u.uid, { [detail.key]: { contains: ["1"] } })], steps: [unitStep(one(host.uid), "alarm")] }));
    field(bad, "VALIDATION_FAILED", `match.${detail.key}`, "«содержит» у числовой детали");
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "ruleFeature:matchRange", "ruleFeature:matchText", "ruleEvent:acfa.unit"] }, acs15));

  test("СКУД (1.5, F265): триггер на системе СКУД ловит событие unit её замка (в пределах kinds) и самой системы; замок другой системы — нет", async () => {
    const env = await makeEnv();
    const { root, list } = await acs(env);
    const under = (u, top) => { for (let x = u, i = 0; x && i < 32; i++, x = list.find((y) => y.uid === x.parentId)) if (x.parentId === top.uid) return true; return false; };
    const mine = root && list.find((x) => x.kind === "acfa_lock" && under(x, root));
    if (!mine) ApiTest.skip("в наборе нет системы СКУД с замком");
    const sensor = list.find((x) => x.kind === "acfa_sensor" && under(x, root));
    const alien = list.find((x) => x.kind === "acfa_lock" && !under(x, root));
    const any = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(root.uid)], steps: [unitStep(one(root.uid), "alarm")] }));
    const locks = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(root.uid, {}, ["acfa_lock"])], steps: [unitStep(one(root.uid), "alarm")] }));
    const counts = () => Promise.all([any, locks].map((r) => firesOf(env, r.id)));
    assert.status(await unitEv(env, mine.uid, { word: "forced" }), 200);
    assert.eq(await counts(), [1, 1], "замок системы");
    if (sensor) {
      assert.status(await unitEv(env, sensor.uid, { word: "granted" }), 200);
      assert.eq(await counts(), [2, 1], "считыватель — не из kinds второго правила");
    }
    assert.status(await unitEv(env, root.uid, {}), 200);
    const n = await counts();
    assert.eq(n, [sensor ? 3 : 2, 2], "событие самой системы: цель — сама система, оба правила слышат, как раньше");
    if (alien) {
      assert.status(await unitEv(env, alien.uid, { word: "forced" }), 200);
      assert.eq(await counts(), n, "замок другой системы не слышен");
    }
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "ruleEvent:acfa.unit", "kind:acfa_lock"] }, acs15));

  test("СКУД (1.5): цель-область не раскрывает систему СКУД для unit — триггер и шаг на домене, как до 1.5; kinds: [acfa] — раскрывает", async () => {
    const env = await makeEnv();
    const { root, lock } = await acs(env);
    if (!root || !lock) ApiTest.skip("в наборе нет системы СКУД с замком");
    const area = { include: [{ area: "domain", uid: root.domainId }], exclude: [], gone: [], fromEvent: false };
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [{ source: "unit", event: "unit", target: area, match: {} }], steps: [unitStep(area, opsOf(lock)[0])] }));
    assert.status(await unitEv(env, root.uid, {}), 200);
    assert.eq(await firesOf(env, r.id), 0, "событие системы область не слышит");
    assert.status(await unitEv(env, lock.uid, {}), 200);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.ok(f && !f.steps.some((x) => x.deviceId === root.uid), "шаг на области не идёт на систему");
    // Вид acfa, названный в kinds триггера, область раскрывает: такое правило до 1.5 написать было нельзя
    const named = await env.ok("POST", "/rules", acsRule({ triggers: [{ source: "unit", kinds: ["acfa"], event: "unit", target: area, match: {} }], steps: [unitStep(one(root.uid), "alarm")] }));
    assert.status(await unitEv(env, root.uid, {}), 200);
    assert.eq(await firesOf(env, named.id), 1, "kinds: [acfa] — область слышит систему");
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "ruleEvent:acfa.unit", "kind:acfa_lock"] }, acs15));

  test("СКУД (1.5): триггер на области с kinds [acfa, acfa_sensor, acfa_lock, acfa_fence] (так ставит консоль) не слышит событие самой системы; замок — слышит", async () => {
    const env = await makeEnv();
    const { root, lock } = await acs(env);
    if (!root || !lock) ApiTest.skip("в наборе нет системы СКУД с замком");
    const area = { include: [{ area: "domain", uid: root.domainId }], exclude: [], gone: [], fromEvent: false };
    const kinds = ["acfa", "acfa_sensor", "acfa_lock", "acfa_fence"];
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [{ source: "unit", kinds, event: "unit", target: area, match: {} }], steps: [unitStep(one(lock.uid), opsOf(lock)[0])] }));
    assert.status(await unitEv(env, root.uid, {}), 200);
    assert.eq(await firesOf(env, r.id), 0, "kinds вперемешку — область не раскрывает систему");
    assert.status(await unitEv(env, lock.uid, {}), 200);
    assert.eq(await firesOf(env, r.id), 1, "замок области — слышит");
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "ruleEvent:acfa.unit", "kind:acfa_lock", "kind:acfa_sensor", "kind:acfa_fence"] }, acs15));

  test("СКУД (1.5, F251): шаг unit на системе СКУД — команда alarm с parameters.text выполняется; у системы — operations и commands", async () => {
    const env = await makeEnv();
    const { root, lock } = await acs(env);
    assert.ok((root.properties.operations || []).includes("alarm") && (root.properties.commands || []).some((c) => c.id === "alarm" && c.params.some((p) => p.key === "text")), "команда alarm и её параметр text — у системы");
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(lock.uid)], steps: [unitStep(one(root.uid), "alarm", { text: "Взлом двери" })] }));
    assert.status(await unitEv(env, lock.uid, {}), 200);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq([f.result, f.steps.map((x) => [x.action.action, x.action.params, x.deviceId, x.state])], ["ok", [["unit", { operation: "alarm", parameters: { text: "Взлом двери" } }, root.uid, "ok"]]], "шаг на системе выполнен");
    field(await env.call("POST", "/rules", acsRule({ triggers: [onUnit(lock.uid)], steps: [unitStep(one(root.uid), "alarm", { text: 1 })] })), "VALIDATION_FAILED", "steps/0/params/parameters/text", "текст — строка");
  }, Object.assign({ needs: ["createRule", "listRuleFires", "testEvent", "prop:acfa.commands"] }, acs15));

  test("СКУД (1.6): подписи событий шаблона eventNames — только у слов из events; в правиле и в событии остаётся слово", async () => {
    const env = await makeEnv();
    const { list, lock } = await acs(env);
    const tmpls = list.flatMap((u) => (u.properties.unitOptions || []).filter((o) => o.eventNames));
    if (!tmpls.length) ApiTest.skip("в наборе нет подписей событий");
    for (const o of tmpls) assert.ok(Object.keys(o.eventNames).every((w) => (o.events || []).includes(w)) && Object.values(o.eventNames).every((x) => typeof x === "string" && x.trim()), `${o.model}: подписи — только у слов из events`);
    const r = await env.ok("POST", "/rules", acsRule({ triggers: [onUnit(lock.uid, { word: "granted" })], steps: [unitStep(one(lock.uid), opsOf(lock)[0])] }));
    assert.eq(r.triggers[0].match.word, "granted", "в правиле — слово");
    assert.status(await unitEv(env, lock.uid, { word: "granted" }), 200);
    const [f] = await env.list(`/rules/${r.id}/fires`);
    assert.eq(f.events[0].match.word, "granted", "в событии — слово");
  }, { needs: ["createRule", "listRuleFires", "testEvent", "kind:acfa_lock"], layer: "profile:vms.acs/1", since: "1.6" });


  // С профиля vms.camera/1 1.17 (мастер создания детекторов, прототип 147): detectorLimits — сколько одинаковых детекторов на потоке
  // камеры. Одинаковые серверные — тот же detectorKind и analyticsKind и тот же поток; встроенные — тот же template
  const limitCams = async (env) => (await env.pages("/units?kind=camera&limit=1000")).filter((u) => (u.properties.detectorLimits || []).length);
  const sameDets = async (env, c, match) => (await env.list(`/units?parentId=${c.uid}&kind=det`)).filter((d) => match(d.properties));
  test("Предел одинаковых детекторов (1.17): последний по detectorLimits проходит, следующий — 409 BUSY reason limit; другой поток, вид не из списка — без предела", async () => {
    const env = await makeEnv();
    const cams = await limitCams(env);
    const c = cams.find((u) => u.properties.detectorLimits.some((r) => r.detectorKind === "motion" && !r.template && r.max > 0));
    if (!c) return "нет камеры с detectorLimits для motion — проверять нечего";
    const row = c.properties.detectorLimits.find((r) => r.detectorKind === "motion" && !r.template && r.max > 0);
    const main = (await streamsOf(env, c.uid))[0], sub = (await streamsOf(env, c.uid))[1];
    const first = (p) => p.detectorKind === "motion" && !p.builtin && (p.stream == null || (main && p.stream === main.properties.streamId));
    let have = await sameDets(env, c, first);
    assert.ok(have.length <= row.max, "на потоке не больше предела");
    while (have.length < row.max) have.push(await addDet(env, c, `Движение ${have.length + 1}`, { detectorKind: "motion", sensitivity: 10 }));
    const over = await create(env, det(c, "Сверх предела", { detectorKind: "motion", sensitivity: 10 }));
    assert.eq(over.failed.map((x) => [x.code, x.field]), [["BUSY", P("detectorKind")]], "сверх предела — BUSY");
    assert.eq([over.failed[0].params.reason, over.failed[0].params.max, [...over.failed[0].params.with].sort()], ["limit", row.max, have.map((d) => d.uid).sort()], "причина, предел и кто уже есть");
    // Выключенный сверх предела тоже не заводится: считаются включённые и выключенные
    assert.eq((await create(env, det(c, "Выключенный", { detectorKind: "motion", sensitivity: 10, enabled: false }))).failed.map((x) => x.code), ["BUSY"], "выключенный считается");
    // Правка: детектор другого потока переносят на заполненный
    if (sub) {
      const other = await addDet(env, c, "Второй поток", { detectorKind: "motion", sensitivity: 10, stream: sub.properties.streamId });
      const moved = await props(env, other, { stream: null });
      field(moved, "BUSY", P("stream"), "перенос на заполненный поток", 409);
      assert.eq(moved.body.params.reason, "limit", "перенос: reason limit");
    }
    // Вид, которого нет в списке, не проверяется: как раньше, второй проходит
    const free = ["disappeared", "crowd", "abandoned"].find((k) => !c.properties.detectorLimits.some((r) => r.detectorKind === k && !r.template));
    await addDet(env, c, "Без строки 1", { detectorKind: free, sensitivity: 10 });
    const b2 = await addDet(env, c, "Без строки 2", { detectorKind: free, sensitivity: 10 });
    // Правка вида: детектор вида без строки становится motion на заполненном потоке — сверх предела
    const km = await props(env, b2, { detectorKind: "motion" });
    field(km, "BUSY", P("detectorKind"), "смена вида на заполненный поток", 409);
    assert.eq(km.body.params.reason, "limit", "смена вида: reason limit");
    return `предел ${row.max}`;
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:camera.detectorLimits"], since: "1.17" });

  test("Предел одинаковых детекторов (1.17): встроенные по template; шаги группы считаются по очереди; камера без detectorLimits — как раньше", async () => {
    const env = await makeEnv();
    const cams = await limitCams(env);
    const room = async (u) => { const r = u.properties.detectorLimits.find((x) => x.template === "tmpl.motion" && x.max > 0); return r ? r.max - (await sameDets(env, u, (p) => p.builtin === true && p.template === "tmpl.motion")).length : 0; };
    let c = null;
    for (const u of cams) if (!c && (await room(u)) > 0) c = u;
    if (!c) return "нет камеры с пределом встроенного шаблона и свободным местом — проверять нечего";
    const max = c.properties.detectorLimits.find((r) => r.template === "tmpl.motion").max;
    const mine = (p) => p.builtin === true && p.template === "tmpl.motion";
    let have = await sameDets(env, c, mine);
    // Группа: шаги одной операции считаются по очереди — свободных мест столько, сколько шагов проходит, следующий — fail BUSY
    const free = Math.max(max - have.length, 0);
    const step = (i) => ({ uid: c.uid, createUnit: { kind: "det", name: `Шаг ${i + 1}`, properties: { builtin: true, template: "tmpl.motion", detectorKind: "motion", sensitivity: 10 } } });
    const op = await env.runOperation({ idempotencyKey: key(), items: Array.from({ length: free + 1 }, (_, i) => step(i)), expectedVersions: {} });
    const last = op.items[op.items.length - 1];
    assert.eq([last.code, (last.params || {}).reason, (last.params || {}).max], ["BUSY", "limit", max], "последний шаг группы — сверх предела");
    assert.eq(op.items.slice(0, -1).every((x) => x.createdId), true, `первые ${free} шагов созданы`);
    have = await sameDets(env, c, mine);
    assert.eq(have.length, max, "камера заполнена шагами группы");
    const over = await create(env, det(c, "Сверх", { builtin: true, template: "tmpl.motion", detectorKind: "motion", sensitivity: 10 }));
    assert.eq(over.failed.map((x) => [x.code, x.field]), [["BUSY", P("template")]], "встроенный сверх предела");
    assert.eq([over.failed[0].params.reason, over.failed[0].params.max], ["limit", max], "reason и предел");
    // Другой шаблон камеры предела не имеет
    const tl = await addDet(env, c, "Линия", { builtin: true, template: "tmpl.line", detectorKind: "linecross" });
    assert.eq(tl.properties.template, "tmpl.line", "шаблон без строки — проходит");
    // Камера без detectorLimits — без предела, как раньше
    const plain = (await env.pages("/units?kind=camera&limit=1000")).find((u) => u.properties.detectorOptions && !u.properties.detectorLimits);
    assert.ok(plain, "в наборе есть камера со встроенными детекторами и без detectorLimits");
    const t0 = plain.properties.detectorOptions.find((o) => !(o.conflicts || []).length) || plain.properties.detectorOptions[0];
    for (let i = 0; i < 3; i++) await addDet(env, plain, `Без предела ${i}`, { builtin: true, template: t0.template, detectorKind: t0.kind, enabled: false });
    for (let i = 0; i < 3; i++) await addDet(env, plain, `Движение без предела ${i}`, { detectorKind: "motion", sensitivity: 10 });
    return `предел ${max}`;
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:camera.detectorLimits"], since: "1.17" });

  // С профиля vms.camera/1 1.17: serverConflicts у detectorOptions[] — встроенный детектор шаблона и серверный из списка вместе
  // не включаются, в обе стороны. Шаблон без поля — без проверки
  test("Встроенный шаблон с serverConflicts (1.17): встроенный и серверный из списка вместе не включаются — в обе стороны, 409 BUSY incompatible", async () => {
    const env = await makeEnv();
    const c = (await env.pages("/units?kind=camera&limit=1000")).find((u) => (u.properties.detectorOptions || []).some((o) => (o.serverConflicts || []).length));
    if (!c) return "нет шаблона с serverConflicts — проверять нечего";
    const o = c.properties.detectorOptions.find((x) => (x.serverConflicts || []).length);
    const sv = o.serverConflicts[0];
    const srv = (extra) => Object.assign({ detectorKind: "other", analyticsKind: sv }, extra);
    // Чистая камера: включённые детекторы из списка и встроенные этого шаблона выключаем
    for (const d of await env.list(`/units?parentId=${c.uid}&kind=det`)) {
      const p = d.properties;
      if (p.enabled !== false && ((p.builtin && p.template === o.template) || (!p.builtin && (o.serverConflicts.includes(p.detectorKind) || o.serverConflicts.includes(p.analyticsKind))))) await env.ok("PATCH", U(d.uid), { properties: { enabled: false } }, v(d));
    }
    // Серверный вид sv не должен встретить на сервере свой несовместимый вид (x-conflicts): данные бэкенда могут быть не demo
    const xc = (((await env.ok("GET", "/kinds")).items.find((k) => k.kind === "det") || {}).schema || {}).properties?.analyticsKind?.["x-conflicts"]?.[sv] || [];
    for (const d of xc.length ? await env.pages("/units?kind=det&limit=1000") : []) {
      const p = d.properties;
      if (p.enabled !== false && !p.builtin && xc.includes(p.analyticsKind)) await env.ok("PATCH", U(d.uid), { properties: { enabled: false } }, v(d));
    }
    const builtin = await addDet(env, c, "Встроенный", { builtin: true, template: o.template, detectorKind: o.kind });
    const res = await create(env, det(c, "Серверный", srv()));
    assert.eq(res.failed.map((x) => [x.code, x.field]), [["BUSY", P("enabled")]], "серверный рядом с включённым встроенным");
    assert.eq([res.failed[0].params.reason, res.failed[0].params.with], ["incompatible", [builtin.uid]], "причина и кто мешает");
    const off = await addDet(env, c, "Серверный выключен", srv({ enabled: false }));
    const on = await props(env, off, { enabled: true });
    field(on, "BUSY", P("enabled"), "включить серверный нельзя", 409);
    assert.eq([on.body.params.reason, on.body.params.with], ["incompatible", [builtin.uid]], "включение: причина и кто мешает");
    const opOn = await env.runOperation({ idempotencyKey: key(), items: [{ uid: off.uid, patch: { properties: { enabled: true } } }], expectedVersions: { [off.uid]: off.version } });
    assert.eq([opOn.items[0].code, opOn.items[0].params.reason], ["BUSY", "incompatible"], "по шагу");
    // Смена вида включённого серверного на вид из списка — тот же отказ
    const mo = await addDet(env, c, "Движение рядом", { detectorKind: "motion", sensitivity: 10 });
    const re = await props(env, mo, { detectorKind: "other", analyticsKind: sv });
    assert.eq([re.status, re.body.code, re.body.params.reason], [409, "BUSY", "incompatible"], "смена вида на несовместимый");
    assert.ok(re.body.params.with.includes(builtin.uid), "смена вида: мешает встроенный");
    // Другая сторона: выключили встроенный — серверный заводится, встроенный включить нельзя
    await env.ok("PATCH", U(builtin.uid), { properties: { enabled: false } }, v(builtin));
    const server = await addDet(env, c, "Серверный", srv());
    const back = await props(env, await get(env, builtin.uid), { enabled: true });
    field(back, "BUSY", P("enabled"), "включить встроенный нельзя", 409);
    assert.eq([back.body.params.reason, back.body.params.with], ["incompatible", [server.uid]], "встроенный: причина и кто мешает");
    const noList = (c.properties.detectorOptions || []).find((x) => !(x.serverConflicts || []).length && !(x.conflicts || []).length && x.template !== o.template);
    if (noList) assert.eq((await addDet(env, c, "Шаблон без serverConflicts", { builtin: true, template: noList.template, detectorKind: noList.kind })).properties.enabled !== false, true, "шаблон без поля — без проверки");
    return `шаблон ${o.template}, серверный ${sv}`;
  // Серверный детектор из списка заводится с analyticsKind: системе без семейств аналитики проверять нечего
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:camera.detectorOptions", "prop:det.analyticsKind"], since: "1.17" });

  // С профиля vms.detector/1 1.16: ruleParams — настройки правила ONVIF Profile M по ruleSchema шаблона камеры
  test("Настройки правила Profile M (1.16): ruleParams по ruleSchema шаблона; вне схемы — 422 с ключом; у детектора не Profile M — notProfileM", async () => {
    const env = await makeEnv();
    const c = (await env.pages("/units?kind=camera&limit=1000")).find((u) => (u.properties.detectorOptions || []).some((o) => o.profileM && o.ruleSchema));
    if (!c) return "нет шаблона Profile M — проверять нечего";
    const o = c.properties.detectorOptions.find((x) => x.profileM && x.ruleSchema), sch = o.ruleSchema.properties;
    const key0 = Object.keys(sch).find((k) => sch[k].type === "integer" && typeof sch[k].maximum === "number");
    const rule = await addDet(env, c, "Правило", { builtin: true, template: o.template, detectorKind: o.kind, enabled: false });
    let okv = await env.ok("PATCH", U(rule.uid), { properties: { ruleParams: { [key0]: sch[key0].default } } }, v(rule));
    assert.eq(okv.properties.ruleParams, { [key0]: sch[key0].default }, "значение по схеме принято");
    // JSON Merge Patch: другая настройка дописывается к прежней, null сбрасывает настройку к значению устройства
    const key1 = Object.keys(sch).find((k) => k !== key0 && sch[k].default !== undefined);
    if (key1) {
      const both = await env.ok("PATCH", U(rule.uid), { properties: { ruleParams: { [key1]: sch[key1].default } } }, v(okv));
      assert.eq(both.properties.ruleParams, { [key0]: sch[key0].default, [key1]: sch[key1].default }, "частичная правка сливается");
      const reset = await env.ok("PATCH", U(rule.uid), { properties: { ruleParams: { [key1]: null } } }, v(both));
      assert.eq(reset.properties.ruleParams, { [key0]: sch[key0].default }, "null сбрасывает одну настройку");
      okv = reset;
    }
    const hi = await props(env, okv, { ruleParams: { [key0]: sch[key0].maximum + 1 } });
    field(hi, "VALIDATION_FAILED", P(`ruleParams/${key0}`), "выше maximum");
    field(await props(env, okv, { ruleParams: { [key0]: "много" } }), "VALIDATION_FAILED", P(`ruleParams/${key0}`), "не тот тип");
    field(await props(env, okv, { ruleParams: { НетТакого: 1 } }), "VALIDATION_FAILED", P("ruleParams/НетТакого"), "неизвестный ключ");
    const en = Object.keys(sch).find((k) => Array.isArray(sch[k].enum));
    if (en) field(await props(env, okv, { ruleParams: { [en]: "вне перечня" } }), "VALIDATION_FAILED", P(`ruleParams/${en}`), "вне enum");
    // Создание со значением: то же
    const made1 = await addDet(env, c, "Правило со значением", { builtin: true, template: o.template, detectorKind: o.kind, enabled: false, ruleParams: Object.assign({ [key0]: sch[key0].minimum }, key1 ? { [key1]: null } : {}) });
    assert.eq(made1.properties.ruleParams[key0], sch[key0].minimum, "создан со значением");
    if (key1) assert.ok(made1.properties.ruleParams[key1] == null, "null при создании — значение устройства");
    const bad = await create(env, det(c, "Правило вне схемы", { builtin: true, template: o.template, detectorKind: o.kind, enabled: false, ruleParams: { [key0]: sch[key0].minimum - 1 } }));
    assert.eq(bad.failed.map((x) => [x.code, x.field]), [["VALIDATION_FAILED", P(`ruleParams/${key0}`)]], "создать вне схемы нельзя");
    // Не Profile M: серверный детектор и встроенный шаблон без profileM
    const srv = await addDet(env, c, "Движение", { detectorKind: "motion", sensitivity: 10 });
    const no = await props(env, srv, { ruleParams: { [key0]: 1 } });
    field(no, "VALIDATION_FAILED", P("ruleParams"), "у серверного детектора");
    assert.eq(no.body.params.reason, "notProfileM", "reason: notProfileM");
    const plain = c.properties.detectorOptions.find((x) => !x.profileM);
    if (plain) {
      const b = await addDet(env, c, "Встроенный без Profile M", { builtin: true, template: plain.template, detectorKind: plain.kind, enabled: false });
      assert.eq((await props(env, b, { ruleParams: { x: 1 } })).body.params.reason, "notProfileM", "встроенный не Profile M");
    }
    return `шаблон ${o.template}, поле ${key0}`;
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:det.ruleParams"], layer: "profile:vms.detector/1", since: "1.16" });

  // С профиля vms.detector/1 1.16: analyticsKind vehicleRR — распознавание ТС RR
  test("Распознавание ТС RR (1.16): vehicleRR — значение с подписью и событием; создаётся со stream, recordTracks, direction, countries; поля чужого семейства — отказ", async () => {
    const env = await makeEnv();
    const ak = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind;
    assert.ok(ak.enum.includes("vehicleRR") && ak["x-enum-labels"].vehicleRR.text, "vehicleRR — значение с подписью");
    assert.eq(ak["x-events"].vehicleRR, ["vehicle.recognized"], "x-events: vehicle.recognized");
    const cams = await env.pages("/units?kind=camera&limit=1000");
    const c = cams.find((u) => u.uid === camU.uid) || cams[0];
    const sub = (await streamsOf(env, c.uid))[1];
    const d = await addDet(env, c, "ТС RR", Object.assign({ detectorKind: "other", analyticsKind: "vehicleRR", recordTracks: true, direction: "ab", countries: ["RU", "BY"] }, sub ? { stream: sub.properties.streamId } : {}));
    assert.eq([d.properties.analyticsKind, d.properties.recordTracks, d.properties.direction, d.properties.countries], ["vehicleRR", true, "ab", ["RU", "BY"]], "создан со своими полями");
    if (sub) assert.eq(d.properties.stream, sub.properties.streamId, "поток записан");
    const kz = await env.ok("PATCH", U(d.uid), { properties: { countries: ["KZ"] } }, v(d));
    assert.eq(kz.properties.countries, ["KZ"], "страны правятся");
    // Страны у другого семейства — как раньше
    const mo = await addDet(env, c, "Движение", { detectorKind: "motion", sensitivity: 10 });
    const r = await props(env, mo, { countries: ["RU"] });
    field(r, "VALIDATION_FAILED", P("countries"), "страны у движения");
    assert.eq(r.body.params.reason, "notPlate", "reason: notPlate");
    // Остальные поля чужих семейств — тоже отказ
    assert.eq((await props(env, kz, { vehicleAttributes: true })).body.params.reason, "notPlate", "vehicleAttributes у vehicleRR — только у номеров");
    assert.eq((await props(env, kz, { peopleZone: { rect: [[0, 0], [1, 1]], entryDeg: [0, 90] } })).body.params.reason, "notPeopleCounter", "peopleZone у vehicleRR");
    // Событие распознавания есть в каталоге событий камеры
    const camEv = new Set(((await env.ok("GET", "/kinds/camera")).events || []).map((e) => e.id));
    assert.ok(camEv.has("vehicle.recognized"), "vehicle.recognized — событие камеры");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:det.analyticsKind"], layer: "profile:vms.detector/1", since: "1.16" });

  // С профиля vms.detector/1 1.18: виды objectPresence, stoppedObject, wrongDirection и shape у extraZones
  test("Зоны других видов (1.18): новые виды с подписью; shape: rect у extraZones — четыре точки по осям, иначе 422; без shape — как раньше", async () => {
    const env = await makeEnv();
    const sc = (await env.ok("GET", "/kinds/det")).schema.properties;
    const ak = sc.analyticsKind, KINDS = ["objectPresence", "stoppedObject", "wrongDirection"];
    assert.ok(KINDS.every((k) => ak.enum.includes(k) && ak["x-enum-labels"][k].text), "три новых вида — значения с подписью");
    assert.eq(ak["x-events"].objectPresence, ["object.presence"], "x-events: object.presence");
    assert.eq(sc.extraZones.items.properties.shape.enum, ["rect", "polygon"], "shape у extraZones: rect | polygon");
    const cams = await env.pages("/units?kind=camera&limit=1000");
    const c = cams.find((u) => u.uid === camU.uid) || cams[0];
    const RECT = [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.1, 0.5]];
    const d = await addDet(env, c, "Нейроклассификатор 1.18", { detectorKind: "other", analyticsKind: "objectPresence", zone: { shape: "rect", points: [[0.1, 0.1], [0.4, 0.4]] }, extraZones: [{ type: "in", shape: "rect", points: RECT }, { type: "in", shape: "polygon", points: TRI }] });
    assert.eq(d.properties.extraZones.map((z) => z.shape), ["rect", "polygon"], "rect и polygon сохранены");
    // Не по осям, не четыре точки, нулевая ширина — 422 по номеру зоны
    const skew = await props(env, d, { extraZones: [{ type: "in", points: TRI }, { type: "in", shape: "rect", points: [[0.1, 0.1], [0.5, 0.2], [0.5, 0.5], [0.1, 0.5]] }] });
    field(skew, "VALIDATION_FAILED", P("extraZones/1"), "rect не по осям");
    assert.eq(skew.body.params.reason, "rectZone", "reason rectZone");
    field(await props(env, d, { extraZones: [{ type: "in", shape: "rect", points: TRI }] }), "VALIDATION_FAILED", P("extraZones/0"), "rect из трёх точек");
    field(await props(env, d, { extraZones: [{ type: "in", shape: "rect", points: [[0.1, 0.1], [0.1, 0.1], [0.5, 0.5], [0.5, 0.5]] }] }), "VALIDATION_FAILED", P("extraZones/0"), "rect не по осям: углы совпали");
    field(await props(env, d, { extraZones: [{ type: "in", shape: "rect", points: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.5, 0.1]] }] }), "VALIDATION_FAILED", P("extraZones/0"), "rect: третий угол повторяет второй");
    // Незнакомое shape — отказ схемы; многоугольник из четырёх точек не по осям без shape — как раньше
    assert.ok((await props(env, d, { extraZones: [{ type: "in", shape: "circle", points: RECT }] })).status >= 400, "shape: circle — отказ");
    const old = await env.ok("PATCH", U(d.uid), { properties: { extraZones: [{ type: "ex", points: [[0.1, 0.1], [0.5, 0.2], [0.5, 0.5], [0.1, 0.6]] }] } }, v(d));
    assert.eq(old.properties.extraZones[0].shape, undefined, "без shape — многоугольник, как раньше");
    // Другие виды берут зоны, линию и направление
    const wd = await addDet(env, c, "Направление 1.18", { detectorKind: "other", analyticsKind: "wrongDirection", direction: "ab", zone: { shape: "line", points: [[0.2, 0.5], [0.8, 0.5]] }, extraZones: [{ type: "in", points: RECT }] });
    assert.eq([wd.properties.zone.shape, wd.properties.direction, wd.properties.extraZones[0].type], ["line", "ab", "in"], "wrongDirection: линия, направление, область");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:det.analyticsKind", "prop:det.extraZones"], layer: "profile:vms.detector/1", since: "1.18" });

  // С профиля vms.detector/1 1.25: составной детектор (запрос 192440Z) — analyticsKind rulePipeline, настройки в pipeline
  const RULE_125 = { needs: ["createUnits", "patchUnit", "kind:det", "kind:camera", "prop:det.analyticsKind", "prop:det.pipeline"], layer: "profile:vms.detector/1", since: "1.25" };
  const RULE_KIND = { detectorKind: "other", analyticsKind: "rulePipeline" };
  const CRANE = { prompts: ["person"], attribute: { prompt: "helmet", present: false, threshold: 60 }, dwellSec: 10, maxGapSec: 1.5, cooldownSec: 60,
    verify: { enabled: false, mode: "uncertain", question: "Is the person without a helmet?", lowScore: 40, highScore: 70, onError: "mark" } };
  const refusedRule = (res, path, reason, msg) => {
    field(res, "VALIDATION_FAILED", P(path), msg);
    if (reason) assert.eq(res.body.params.reason, reason, `${msg}: reason`);
  };
  test("Составной детектор (1.25): вид с подписью, pipeline записывается и правится по полям, null снимает часть; схема объекта показывает своё", async () => {
    const env = await makeEnv();
    const ak = (await env.ok("GET", "/kinds/det")).schema.properties.analyticsKind;
    assert.ok(ak.enum.includes("rulePipeline") && ak["x-enum-labels"].rulePipeline.text, "значение с подписью");
    const zone = { shape: "polygon", points: TRI };
    const d = await addDet(env, camU, "Каска у крана", { ...RULE_KIND, zone, confidence: 40, pipeline: CRANE });
    assert.eq([d.properties.pipeline, d.properties.zone, d.properties.confidence], [CRANE, zone, 40], "настройки, зона и порог записаны");
    let r = await env.ok("PATCH", U(d.uid), { properties: { pipeline: { dwellSec: 20, verify: { mode: "always" } } } }, v(d));
    assert.eq([r.properties.pipeline.dwellSec, r.properties.pipeline.prompts, r.properties.pipeline.verify.mode, r.properties.pipeline.verify.question], [20, ["person"], "always", CRANE.verify.question], "слияние по полям");
    r = await env.ok("PATCH", U(d.uid), { properties: { pipeline: { attribute: null } } }, v(r));
    assert.eq("attribute" in r.properties.pipeline, false, "null снимает проверку признака");
    const sp = (await env.ok("GET", `/units/${d.uid}/schema`)).properties;
    assert.eq(["pipeline", "zone", "confidence", "extraZones", "params", "stopTimeSec"].map((n) => !!sp[n] && !sp[n]["x-hidden"]), [true, true, true, false, false, false], "видны свои поля");
    const trk = await addDet(env, camU, "Трекер 1.25", { detectorKind: "other", analyticsKind: "tracker" });
    assert.eq((await env.ok("GET", `/units/${trk.uid}/schema`)).properties.pipeline["x-hidden"], true, "у трекера pipeline скрыт");
  }, { ...RULE_125, needs: [...RULE_125.needs, "getUnitSchema"] });

  test("Составной детектор (1.25): отказы 422 называют поле — лишний ключ, пределы, обязательное, границы, чужой вид, params, линия; отказ ничего не меняет", async () => {
    const env = await makeEnv(), d = await addDet(env, camU, "Отказы 1.25", { ...RULE_KIND, pipeline: CRANE });
    const at = (pipeline) => props(env, d, { pipeline });
    for (const [body, path] of [[{ лишнее: 1 }, "pipeline/лишнее"], [{ attribute: { extra: 1 } }, "pipeline/attribute/extra"], [{ verify: { model: "m" } }, "pipeline/verify/model"],
      [{ prompts: [] }, "pipeline/prompts"], [{ prompts: Array(9).fill("person") }, "pipeline/prompts"], [{ prompts: ["person", ""] }, "pipeline/prompts/1"], [{ prompts: null }, "pipeline/prompts"],
      [{ attribute: { prompt: null } }, "pipeline/attribute/prompt"], [{ attribute: { threshold: 0 } }, "pipeline/attribute/threshold"], [{ dwellSec: 3601 }, "pipeline/dwellSec"],
      [{ maxGapSec: 61 }, "pipeline/maxGapSec"], [{ cooldownSec: 86401 }, "pipeline/cooldownSec"], [{ verify: { highScore: 101 } }, "pipeline/verify/highScore"],
      [{ verify: { mode: "never" } }, "pipeline/verify/mode"], [{ verify: { onError: "skip" } }, "pipeline/verify/onError"]]) refusedRule(await at(body), path, null, JSON.stringify(body).slice(0, 60));
    refusedRule(await at({ detectBackend: "нет-такого" }), "pipeline/detectBackend", "unknownBackend", "движок поиска");
    refusedRule(await at({ attribute: { backend: "toString" } }), "pipeline/attribute/backend", "unknownBackend", "движок признака");
    refusedRule(await at({ verify: { lowScore: 71 } }), "pipeline/verify/lowScore", "minAboveMax", "границы");
    refusedRule(await at({ verify: { lowScore: 71, highScore: null } }), "pipeline/verify/lowScore", "minAboveMax", "граница выше умолчания");
    refusedRule(await props(env, d, { params: "{}" }), "params", "notThisKind", "params");
    refusedRule(await props(env, d, { zone: { shape: "line", points: [[0.1, 0.1], [0.9, 0.9]] } }), "zone", "shape", "линия вместо зоны");
    assert.eq((await get(env, d.uid)).properties, d.properties, "отказы ничего не меняли");
    assert.status(await at({ verify: { mode: "always", lowScore: 90 } }), 200, null, "mode always: границы не действуют");
    // Порог входа выше lowScore — не отказ
    assert.status(await props(env, await get(env, d.uid), { pipeline: { attribute: { threshold: 90 }, verify: { mode: "uncertain", lowScore: 40 } } }), 200, null, "порог признака выше lowScore");
    const trk = await addDet(env, camU, "Чужой вид 1.25", { detectorKind: "other", analyticsKind: "tracker", params: "{}" });
    refusedRule(await props(env, trk, { pipeline: CRANE }), "pipeline", "notThisKind", "pipeline у трекера");
    assert.status(await props(env, trk, { pipeline: null }), 200, null, "null у чужого вида");
    assert.eq(await failedOf(env, det(camU, "Без целей", { ...RULE_KIND, pipeline: { dwellSec: 1 } })), [["VALIDATION_FAILED", P("pipeline/prompts")]], "создание без prompts");
    assert.eq(await failedOf(env, det(camU, "Чужой", { detectorKind: "motion", pipeline: CRANE })), [["VALIDATION_FAILED", P("pipeline")]], "создание у движения");
  }, RULE_125);

  test("Составной детектор (1.25): проверка через VLM — вопрос обязателен; нет модели — 422 при включении, у записанного — faultText, другие правки проходят", async () => {
    const on = { ...CRANE, verify: { ...CRANE.verify, enabled: true } };
    const env = await makeEnv({ fixturePatch: { stand: { vlm: true } } });
    const d = await addDet(env, camU, "VLM есть", { ...RULE_KIND, pipeline: on });
    assert.eq([d.properties.pipeline.verify.enabled, obs(d).faultText], [true, undefined], "модель есть — включено, сбоя нет");
    refusedRule(await props(env, d, { pipeline: { verify: { question: null } } }), "pipeline/verify/question", "required", "включена без вопроса");
    const empty = await addDet(env, camU, "Без правила", RULE_KIND);
    assert.ok(/^rule_pipeline: /.test(obs(empty).faultText || ""), "без pipeline — причина словами");
    const no = await makeEnv({ fixturePatch: { stand: { vlm: false } } });
    assert.eq(await failedOf(no, det(camU, "VLM нет", { ...RULE_KIND, pipeline: on })), [["VALIDATION_FAILED", P("pipeline/verify/enabled")]], "создание");
    const off = await addDet(no, camU, "VLM выключена", { ...RULE_KIND, pipeline: CRANE });
    assert.eq(obs(off).faultText, undefined, "проверка выключена — сбоя нет");
    refusedRule(await props(no, off, { pipeline: { verify: { enabled: true } } }), "pipeline/verify/enabled", "noModel", "включение");
    // Модель пропала после записи: правило, включённое у другого вида, остаётся; причина — в faultText
    const base = FX.units.find((u) => u.kind === "det" && !u.properties.builtin);
    const stale = { ...base, properties: { ...base.properties, ...RULE_KIND, enabled: true, labels: [], pipeline: on } };
    const lost = await makeEnv({ fixturePatch: { units: FX.units.map((u) => (u.uid === base.uid ? stale : u)), stand: { vlm: false } } });
    const u = await get(lost, base.uid);
    assert.ok(/^rule_pipeline: .*VLM/.test(obs(u).faultText || ""), "причина словами");
    assert.status(await props(lost, u, { pipeline: { dwellSec: 5 } }), 200, null, "другая правка проходит");
    assert.status(await props(lost, await get(lost, base.uid), { pipeline: { ...on, dwellSec: 20 } }), 200, null, "и pipeline целиком: проверка уже была включена");
    assert.status(await props(lost, await get(lost, base.uid), { pipeline: { verify: { enabled: false } } }), 200, null, "выключить можно");
    refusedRule(await props(lost, await get(lost, base.uid), { pipeline: { verify: { enabled: true } } }), "pipeline/verify/enabled", "noModel", "включить снова — нет");
  }, RULE_125);


  test("Предел объектов поддетекторов (1.19): trackedObjectsMax у родителя — multi выше предела 422 aboveTracked, в пределе проходит; у детектора без поля — как раньше", async () => {
    const capped = { uid: "3f154000-0000-4000-8000-000000000001", kind: "det", parentId: cam.id, domainId: d1.id, name: "Трекер с пределом", version: "1",
      properties: { builtin: false, detectorKind: "other", analyticsKind: "tracker", sensitivity: 60, enabled: true, trackedObjectsMax: 25 }, status: { link: "online" } };
    const env = await makeEnv({ fixturePatch: { units: FX.units.concat([capped]) } });
    const multi = (parent, over) => sub(parent, "multi", over, "Люди");
    assert.eq((await get(env, capped.uid)).properties.trackedObjectsMax, 25, "предел читается");
    // Создание: в пределе — проходит; выше — 422 с пределом
    const ok = await addSub(env, capped, "multi", { minObjects: 2, maxObjects: 25 });
    const hi = await create(env, multi(capped, { minObjects: 2, maxObjects: 26 }));
    assert.eq(hi.failed.map((x) => [x.code, x.field]), [["VALIDATION_FAILED", P("maxObjects")]], "maxObjects выше предела");
    assert.eq([hi.failed[0].params.reason, hi.failed[0].params.max], ["aboveTracked", 25], "reason и предел");
    const lo = await create(env, multi(capped, { minObjects: 30 }));
    assert.eq(lo.failed.map((x) => [x.code, x.field]), [["VALIDATION_FAILED", P("minObjects")]], "minObjects выше предела");
    // Правка
    const bad = await props(env, ok, { maxObjects: 40 });
    field(bad, "VALIDATION_FAILED", P("maxObjects"), "правка выше предела");
    assert.eq([bad.body.params.reason, bad.body.params.max], ["aboveTracked", 25], "reason правки");
    // Другие виды предел не трогает
    const line = await addSub(env, capped, "line");
    assert.eq(line.properties.subdetectorKind, "line", "line под тем же родителем");
    // Детектор без поля: тот же запрос — как раньше
    const free = await addDet(env, camU, "Трекер без предела", { detectorKind: "other", analyticsKind: "tracker", sensitivity: 60 });
    assert.eq("trackedObjectsMax" in free.properties, false, "поля нет");
    const wide = await addSub(env, free, "multi", { minObjects: 2, maxObjects: 90 });
    assert.eq(wide.properties.maxObjects, 90, "без предела — 90 сохранено");
    const more = await env.ok("PATCH", U(wide.uid), { properties: { maxObjects: 100 } }, v(wide));
    assert.eq(more.properties.maxObjects, 100, "правка без предела");
  }, { needs: ["createUnits", "patchUnit", "kind:det", "kind:subdet", "prop:det.trackedObjectsMax", "prop:subdet.minObjects", "prop:subdet.maxObjects"], layer: "profile:vms.detector/1", since: "1.19" });

  test("Предел объектов (1.19): другая правка поддетектора предел не судит; правка с subdetectorKind — судит; сброс настроек детектора не отдаёт trackedObjectsMax", async () => {
    const capped = { uid: "3f154000-0000-4000-8000-000000000002", kind: "det", parentId: cam.id, domainId: d1.id, name: "Трекер с пределом", version: "1",
      properties: { builtin: false, detectorKind: "other", analyticsKind: "tracker", sensitivity: 60, enabled: true, trackedObjectsMax: 25, labels: ["gpu"] }, status: { link: "online" } };
    const old = (uid, kind, props) => ({ uid, kind: "subdet", parentId: capped.uid, domainId: d1.id, name: "Старый " + kind, version: "1",
      properties: Object.assign({ subdetectorKind: kind, enabled: true, zone: { shape: "polygon", points: TRI } }, props), status: { link: "online" } });
    const wide = old("3f154000-0000-4000-8000-000000000003", "multi", { minObjects: 2, maxObjects: 90 });
    const env = await makeEnv({ fixturePatch: { units: FX.units.concat([capped, wide]) } });
    // multi уже выше предела (создан до предела): правка enabled проходит, правка maxObjects выше предела — 422
    const off = await env.ok("PATCH", U(wide.uid), { properties: { enabled: false } }, v(await get(env, wide.uid)));
    assert.eq(off.properties.enabled, false, "enabled: false — 200");
    const bad = await props(env, off, { maxObjects: 95 });
    field(bad, "VALIDATION_FAILED", P("maxObjects"), "maxObjects 95 выше предела");
    assert.eq(bad.body.params.reason, "aboveTracked", "reason");
    // subdetectorKind неизменяем (x-immutable): правка с тем же значением — ветка «вид в правке», предел судится и в ней
    const kind = await props(env, off, { subdetectorKind: "multi" });
    field(kind, "VALIDATION_FAILED", P("maxObjects"), "subdetectorKind в правке — предел судится");
    assert.eq([kind.body.params.reason, kind.body.params.max], ["aboveTracked", 25], "reason правки с видом");
    // Сброс настроек: у детектора с пределом trackedObjectsMax нет среди ключей, и результат уходит правкой
    const run = await env.ok("POST", `/units/${capped.uid}/actions/defaults`, { params: {} });
    assert.eq("trackedObjectsMax" in run.result.properties, false, "readOnly-поля в defaults нет");
    const back = await env.call("PATCH", U(capped.uid), { properties: run.result.properties }, v(await get(env, capped.uid)));
    assert.status(back, 200, null, "PATCH результата defaults проходит");
  }, { needs: ["createUnits", "patchUnit", "runUnitAction", "kind:det", "kind:subdet", "prop:det.trackedObjectsMax", "prop:subdet.minObjects", "prop:subdet.maxObjects"], layer: "profile:vms.detector/1", since: "1.19" });

  test("Отбор noArchive (0.103.0): камеры без хранилища; камера с хранилищем и режимом none в нём не стоит, в noRecord стоит", async () => {
    const env = await makeEnv();
    const bare = (u) => !u.properties.archiveId && !(u.properties.extraArchives || []).some((x) => !x.readOnly);
    const uids = (list) => list.map((u) => u.uid).sort();
    const cams = await env.pages("/units?implements=vms.camera/1&limit=1000");
    const cam = cams.find((u) => u.properties.archiveId && u.properties.recordMode === "always" && !(u.properties.extraArchives || []).length);
    assert.ok(cam, "в наборе есть камера с одним хранилищем и записью «всегда»");
    await env.ok("PATCH", `/units/${cam.uid}`, { properties: { recordMode: "none" } }, { "If-Match": `"${cam.version}"` });
    const now = await env.pages("/units?implements=vms.camera/1&limit=1000");
    const want = uids(now.filter(bare));
    assert.ok(want.length > 0 && want.length < now.length, "камеры без хранилища есть, но не все");
    assert.eq(uids(await env.pages("/units?noArchive=true&limit=1000")), want, "noArchive=true — без хранилища");
    assert.eq(uids(await env.pages("/units?implements=vms.camera/1&noArchive=true&limit=1000")), want, "то же вместе с implements");
    const inDomain = uids(now.filter((u) => bare(u) && u.domainId === cam.domainId));
    assert.eq(uids(await env.pages(`/units?kind=${cam.kind}&domainId=${cam.domainId}&noArchive=true&limit=1000`)), inDomain.filter((id) => now.find((u) => u.uid === id).kind === cam.kind), "то же вместе с kind и domainId");
    assert.ok(!want.includes(cam.uid), "камера с хранилищем и режимом none — не без хранилища");
    assert.ok(uids(await env.pages("/units?noRecord=true&limit=1000")).includes(cam.uid), "noRecord — как раньше");
    assert.eq((await env.pages("/units?noArchive=false&implements=vms.camera/1&limit=1000")).length, now.length, "false — без отбора");
    // Своя строка extraArchives без основного хранилища — тоже хранилище камеры
    const alone = now.filter((u) => bare(u) && !u.parentId && !(u.properties.extraArchives || []).length);
    const peerOf = (u) => now.find((x) => x.domainId === u.domainId && x.kind === u.kind && !x.parentId && x.properties.archiveId && x.properties.serverId);
    const free = alone.find(peerOf);
    assert.ok(free, "есть камера без хранилища, а в её домене — камера с хранилищем");
    const { archiveId, serverId } = peerOf(free).properties;
    await env.ok("PATCH", `/units/${free.uid}`, { properties: { serverId, extraArchives: [{ archiveId, recordMode: "none", stream: "main" }] } }, { "If-Match": `"${free.version}"` });
    assert.eq(uids(await env.pages("/units?noArchive=true&limit=1000")), want.filter((id) => id !== free.uid), "камера со своей строкой extraArchives — не без хранилища");
    const nope = await env.call("GET", "/units?noArchive=yes");
    assert.status(nope, 422, "VALIDATION_FAILED");
    assert.eq(nope.body.field, "noArchive", "поле");
    return `без хранилища ${want.length} из ${now.length}`;
  }, { needs: ["feature:unitsNoArchive", "patchUnit"] });

  ApiTest.loaded("api-devices.js");
})();
