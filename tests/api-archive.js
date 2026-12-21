/* Тесты API: виды хранилищ от сервера, архив на весь сервер, запись камеры по виду, том.
   Пути ядра: хранилище — объект вида archive.<вид> под сервером (POST /units с томом-дочерним), том — volume, камера и карта
   камеры w2c — camera и storage; запись камеры — её свойства (properties), состояние записи — status.observed. Поле отказа —
   JSON Pointer (/properties/<имя>). Обход и скан архива — свои пути (/archive-watches, /archive-scans), камера — по uid. */
(() => {
  ApiTest.fileLayer("profile:vms.camera/1");
  const { makeEnv, assert, key, FX, fixtureName } = ApiTest;
  // Слой теста по началу имени; остальные тесты файла идут в слое файла
  const test = ApiTest.prefixLayers([
    ["Виды:", "profile:vms.archive/1"],
    ["Карта сервера:", "profile:vms.archive/1"],
    ["Том:", "profile:vms.volume/1"],
    ["Карта камеры w2c:", "profile:vms.edge/1"],
    ["Скан и обход", "video"],
    ["Обход архива", "video"],
    ["Скан архива", "video"],
    ["Проходки", "video"],
    ["Запись камеры w2c: приёмник", "video"],
    ["Настройки: сроки", "mechanism"],
  ]);
  const GB = 1024 ** 3;
  const v = (rec) => ({ "If-Match": `"${rec.version}"` });
  const U = (uid) => `/units/${uid}`;
  // Версия записи набора — из API перед правкой и удалением (у чужой системы версия своя); v — для записей, прочитанных из API
  const cur = async (env, rec) => ({ "If-Match": await env.etag(U(rec.uid || rec.id)) });
  const of = (kind) => FX.archives.find((a) => a.kind === kind);
  const edge = of("edge");
  const backup = of("backup");
  const incidents = of("incidents");
  const local = FX.archives.find((a) => a.kind === "local" && a.serverId === (backup || {}).serverId);
  const camOn = (sid) => FX.devices.find((d) => d.type === "camera" && d.serverId === sid && !d.extraArchives);
  const cam = backup && camOn(backup.serverId);
  const edgeCam = edge && camOn(edge.serverId);
  const emptySrv = FX.servers.find((s) => s.allocated && s.online && !FX.archives.some((a) => a.kind === "edge" && a.serverId === s.id) && s.disks.some((d) => !d.system && !FX.volumes.some((x) => x.disk === d.disk && FX.archives.some((a) => a.id === x.archiveId && a.serverId === s.id))));
  const freeDisk = (s) => s.disks.find((d) => !d.system && !FX.volumes.some((x) => x.disk === d.disk && FX.archives.some((a) => a.id === x.archiveId && a.serverId === s.id))).disk;
  // Карта сервера строкой UnitCreate: хранилище archive.edge под сервером, первый том — дочерний той же строки
  const card = (props, over) => Object.assign({ kind: "archive.edge", parentId: emptySrv.id, name: "Карта",
    properties: Object.assign({ storage: "block", encrypted: false, retentionDays: 3, provider: null }, props),
    children: [{ kind: "volume", name: "D", properties: { disk: freeDisk(emptySrv), sizeBytes: 64 * GB, mode: "dir", dir: "D:\\Edge" } }] }, over);
  const create = (env, ...items) => env.ok("POST", "/units", { idempotencyKey: key(), items });
  const refused = async (env, spec) => (await create(env, spec)).failed.map((x) => [x.code, x.field]);
  const field = (res, code, name, msg) => { assert.status(res, 422, code, msg); assert.eq(res.body.field, name, `${msg}: поле`); };
  const P = (name) => `/properties/${name}`;
  const put = (env, u, properties) => env.call("PATCH", U(u.uid), { properties }, v(u));
  const set = (env, u, properties) => env.ok("PATCH", U(u.uid), { properties }, v(u));
  const get = (env, uid) => env.ok("GET", U(uid));
  // Виды хранилищ и детекторов — в описаниях видов: x-archive видов archive.<вид>, перечень detectorKind вида det
  const archiveKind = (kind) => (FX.kinds.find((k) => k.kind === `archive.${kind}`) || {})["x-archive"];
  const DET_KINDS = ((((FX.kinds.find((k) => k.kind === "det") || {}).schema || {}).properties || {}).detectorKind || {}).enum;
  // Потоки камеры — дочерние объекты вида stream, основной — первый
  const streams = async (env, uid) => (await env.list(`/units?parentId=${uid}&kind=stream`)).sort((a, b) => (a.uid < b.uid ? -1 : 1)).map((s) => s.properties.streamId);
  const lastOp = async (env) => (await env.ok("GET", "/operations")).items[0];

  test("Виды: описания archive.<вид> с x-archive; вид вне списка — 422 NOT_SUPPORTED, field: /kind", async () => {
    const env = await makeEnv();
    const ref = await env.ok("GET", "/reference");
    const archives = (await env.ok("GET", "/kinds")).items.filter((k) => (k.implements || []).includes("vms.archive/1"));
    assert.ok(archives.every((k) => k["x-archive"] && Array.isArray(k["x-archive"].recordModes) && Array.isArray(k["x-archive"].archiveModes)), "у каждого вида — x-archive");
    assert.ok(!("archiveKinds" in ref), "справочника archiveKinds нет — виды в /kinds");
    // Эталонный набор — шесть видов с «Облачным» (запрос mockup 2026-11-03), профиль как у w2c — пять, cloud не объявляется
    const kinds = ["backup", "edge", "incidents", "local", "network"].concat(fixtureName === "demo" ? ["cloud"] : []).map((k) => `archive.${k}`).sort();
    assert.eq(archives.map((x) => x.kind).sort(), kinds, fixtureName === "demo" ? "шесть видов с cloud" : "пять видов, cloud не объявляется");
    assert.ok(archives.some((k) => k["x-archive"].recordModes.includes("backup")), "значение backup — в x-archive.recordModes вида хранилища");
    assert.eq(await refused(env, card({}, { kind: "archive.tape" })), [["NOT_SUPPORTED", "/kind"]], "вид вне списка");
    // Проверка тома — команда check вида хранилища; у edge её нет
    assert.status(await env.call("POST", `${U(edge.id)}/actions/check`, { params: { volume: { name: "x", disk: "D:", sizeBytes: GB } } }), 404, "NOT_FOUND", "у edge проверки нет");
  }, { needs: ["createUnits", "kind:archive.edge"] });

  test("Карта сервера: сервер обязателен, одна на сервер, режим из archiveModes, шифрования нет", async () => {
    const env = await makeEnv();
    assert.eq(await refused(env, card({}, { parentId: null, domainId: FX.domains[0].id })), [["PARENT_MISMATCH", "/parentId"]], "без сервера");
    assert.eq(await refused(env, card({ recordMode: "motion" })), [["VALIDATION_FAILED", P("recordMode")]], "значения нет в схеме");
    // Шифрования у вида нет — схема вида (const false): VALIDATION_FAILED, как у прочих запретов схемы ядра
    assert.eq(await refused(env, card({ encrypted: true })), [["VALIDATION_FAILED", P("encrypted")]], "шифрования нет");
    const [made] = (await create(env, card())).done[0].units;
    assert.ok(!("recordMode" in made.properties), "нет в теле — нет поля: режим «Авто»");
    const twice = card();
    twice.children[0].properties.dir = "D:\\Edge2";
    assert.eq(await refused(env, twice), [["VALIDATION_FAILED", "/parentId"]], "вторая на сервере");
    const local2 = await set(env, made, { recordMode: "always" });
    assert.eq(local2.properties.recordMode, "always", "режим правится");
    const a = FX.archives.find((x) => x.kind === "local");
    field(await env.call("PATCH", U(a.id), { properties: { recordMode: "always" } }, await cur(env, a)), "VALIDATION_FAILED", P("recordMode"), "у локального поля нет");
    // «Авто»: null снимает поле, откат возвращает значение, откат «вернуть режим» — снова отсутствие поля
    assert.eq(archiveKind("edge").archiveModeDefault, "backup", "вид предлагает «при сбое»");
    const auto = await set(env, local2, { recordMode: null });
    assert.ok(!("recordMode" in auto.properties), "null снимает поле");
    const back = await env.finished((await env.ok("POST", `/operations/${(await lastOp(env)).id}/revert`)).id);
    assert.eq(back.ok, 1, "откат прошёл");
    assert.eq((await get(env, made.uid)).properties.recordMode, "always", "откат вернул значение");
    const again = await env.finished((await env.ok("POST", `/operations/${(await env.ok("GET", "/operations")).items.find((o) => !o.revertOf && o.revertible).id}/revert`)).id);
    assert.eq(again.ok, 1, "откат установки режима");
    assert.ok(!("recordMode" in (await get(env, made.uid)).properties), "откат вернул отсутствие поля");
  }, { needs: ["createUnits", "patchUnit", "kind:archive.edge"] });

  test("Карта сервера: строка у всех камер сервера только для чтения, запись — отказ, правка и удаление меняют камеры", async () => {
    const env = await makeEnv();
    const c = await get(env, edgeCam.id);
    const row = (c.properties.extraArchives || []).find((x) => x.archiveId === edge.id);
    assert.eq([row.recordMode, row.readOnly], ["backup", true], "строка");
    assert.ok(!(await get(env, cam.id)).properties.extraArchives, "у камеры другого сервера строки нет");
    field(await put(env, c, { extraArchives: [{ archiveId: edge.id, recordMode: "backup", stream: "main" }] }), "NOT_SUPPORTED", P("extraArchives"), "строку не посылают");
    await env.ok("PATCH", U(edge.id), { properties: { recordMode: "always" } }, await cur(env, edge));
    const c2 = await get(env, c.uid);
    assert.eq(c2.properties.extraArchives.find((x) => x.archiveId === edge.id).recordMode, "always", "строка показывает режим архива");
    assert.ok(c2.version !== c.version, "видимое изменилось — версия тоже");
    const fresh = await get(env, edge.id);
    assert.status(await env.call("DELETE", U(edge.id), undefined, v(fresh)), 204);
    assert.ok(!((await get(env, c.uid)).properties.extraArchives || []).some((x) => x.archiveId === edge.id), "архив снят — строки нет");
  }, { needs: ["patchUnit", "deleteUnit", "kind:archive.edge", "kind:camera"] });

  test("Запись камеры по виду: backup — только дополнительный на виде backup, инциденты не привязываются", async () => {
    const env = await makeEnv();
    const c = await get(env, cam.id);
    field(await put(env, c, { recordMode: "backup" }), "NOT_SUPPORTED", P("recordMode"), "основная не бывает backup");
    field(await put(env, c, { archiveId: backup.id, recordMode: "always" }), "NOT_SUPPORTED", P("archiveId"), "архив резерва основным не бывает");
    field(await put(env, c, { extraArchives: [{ archiveId: backup.id, recordMode: "always", stream: "main" }] }), "NOT_SUPPORTED", P("recordMode"), "на архиве резерва только backup");
    field(await put(env, c, { extraArchives: [{ archiveId: local.id, recordMode: "backup", stream: "main" }] }), "NOT_SUPPORTED", P("recordMode"), "backup — только на виде backup");
    field(await put(env, c, { extraArchives: [{ archiveId: incidents.id, recordMode: "always", stream: "main" }] }), "NOT_SUPPORTED", P("extraArchives"), "инциденты");
    const ok = await set(env, c, { extraArchives: [{ archiveId: backup.id, recordMode: "backup", stream: "main" }] });
    assert.eq(ok.properties.extraArchives.map((x) => [x.archiveId, x.recordMode]), [[backup.id, "backup"]], "резерв записан");
  }, { needs: ["patchUnit", "kind:camera"] });

  test("Создание камеры: те же правила записи", async () => {
    const env = await makeEnv();
    const row = { kind: "camera", name: "Новая", domainId: FX.domains[0].id, properties: { vendor: "Axis", model: "M3106", archiveId: backup.id, recordMode: "backup" } };
    const res = await create(env, row);
    assert.eq([res.done.length, res.failed.map((f) => [f.code, f.field])], [0, [["NOT_SUPPORTED", P("recordMode")]]], "отказ по строке");
  }, { needs: ["createUnits", "kind:camera"] });

  test("Хранилище снято: резерв на сбой основным не становится", async () => {
    const env = await makeEnv();
    const c = await get(env, cam.id);
    const a = await get(env, c.properties.archiveId);
    await set(env, c, { extraArchives: [{ archiveId: backup.id, recordMode: "backup", stream: "main" }] });
    assert.status(await env.call("DELETE", U(a.uid), undefined, v(a)), 204);
    const now = (await get(env, c.uid)).properties;
    assert.eq([now.archiveId ?? null, now.recordMode, now.extraArchives.length], [null, "none", 1], "основной нет, резерв остался дополнительным");
  }, { needs: ["patchUnit", "deleteUnit", "kind:camera"] });

  test("Архив не принимает записи: новая привязка — отказ, инциденты всегда false", async () => {
    const env = await makeEnv();
    assert.eq(incidents.admits, false, "инциденты");
    field(await env.call("PATCH", U(incidents.id), { properties: { admits: true } }, await cur(env, incidents)), "VALIDATION_FAILED", P("admits"), "инциденты всегда false");
    const off = await env.ok("PATCH", U(local.id), { properties: { admits: false } }, await cur(env, local));
    assert.eq(off.properties.admits, false, "выключено");
    const free = FX.devices.find((d) => d.type === "camera" && d.serverId === local.serverId && d.archiveId !== local.id);
    if (free) field(await put(env, await get(env, free.id), { archiveId: local.id, recordMode: "always" }), "VALIDATION_FAILED", P("archiveId"), "новая камера");
    const old = FX.devices.find((d) => d.type === "camera" && d.archiveId === local.id && d.recordMode !== "replica");
    assert.status(await put(env, await get(env, old.id), { preRecordSec: 7 }), 200, null, "прежняя запись живёт");
    assert.status(await put(env, await get(env, old.id), { recordMode: "motion" }), 200, null, "и правится");
  }, { needs: ["patchUnit", "kind:camera"] });

  test("Том: меньший объём — второе подтверждение, то же число; не хранится", async () => {
    const env = await makeEnv();
    const vol = FX.volumes.find((x) => x.sizeBytes > 2 * GB && x.shrinkPendingBytes == null);
    const less = vol.sizeBytes - GB;
    const patch = async (properties, rec) => env.call("PATCH", U(vol.id), { properties }, rec ? v(rec) : await cur(env, vol));
    field(await patch({ sizeBytes: less }), "VALIDATION_FAILED", P("sizeBytes"), "без подтверждения");
    field(await patch({ sizeBytes: less, confirmShrinkBytes: less + 1 }), "VALIDATION_FAILED", P("confirmShrinkBytes"), "другое число");
    const res = (await patch({ sizeBytes: less, confirmShrinkBytes: less })).body;
    assert.eq([res.properties.sizeBytes, "confirmShrinkBytes" in res.properties], [less, false], "применено");
    // Шаг операции по uid судит выполнение: то же правило — отказ шага
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: vol.id, patch: { properties: { sizeBytes: less - GB } } }], expectedVersions: { [vol.id]: res.version } });
    assert.eq([op.items[0].state, op.items[0].code, op.items[0].params.field], ["fail", "VALIDATION_FAILED", P("sizeBytes")], "в операции то же правило");
  }, { needs: ["patchUnit", "kind:volume"] });

  test("Том: объявленное уменьшение ждёт подтверждения; выключение — состояние off", async () => {
    const env = await makeEnv();
    const vol = FX.volumes.find((x) => x.shrinkPendingBytes != null);
    const n = vol.shrinkPendingBytes;
    const res = await env.ok("PATCH", U(vol.id), { properties: { sizeBytes: n, confirmShrinkBytes: n } }, await cur(env, vol));
    assert.eq([res.properties.sizeBytes, "shrinkPendingBytes" in ((res.status || {}).observed || {})], [n, false], "подтверждено, ожидания нет");
    const off = await env.ok("PATCH", U(vol.id), { properties: { enabled: false } }, v(res));
    assert.eq([off.properties.enabled, off.properties.state], [false, "off"], "выключен");
    const back = await env.finished((await env.ok("POST", `/operations/${(await lastOp(env)).id}/revert`)).id);
    assert.eq(back.ok, 1, "выключение откатывается");
    const on = (await get(env, vol.id)).properties;
    assert.eq([on.state, on.enabled ?? true], ["ready", true], "снова готов");
  }, { needs: ["patchUnit", "kind:volume"] });

  test("Том: с записями (профиль 1.3) — findVolumes называет тома, attachExisting подключает без форматирования; без поля — как раньше; нет тома или не тот тип — 422", async () => {
    const env = await makeEnv();
    const srv = FX.servers.find((s) => s.allocated && s.online && s.disks.filter((d) => !d.system && !FX.volumes.some((x) => x.disk === d.disk && FX.archives.some((a) => a.id === x.archiveId && a.serverId === s.id))).length >= 2);
    const find = async (kind, params) => (await env.ok("POST", `/kinds/${kind}/actions/findVolumes`, { params })).result.items;
    const items = await find("archive.local", { serverId: srv.id });
    assert.ok(items.length > 0 && items.every((f) => f.recordsFrom && f.recordsTo && f.archiveName && f.serverName && typeof f.recordsVisible === "boolean"), "тома с периодом, прежним хранилищем и сервером записи");
    const usedAt = (f) => FX.volumes.some((x) => x.disk === f.disk && (x.mode || "file") === f.mode && (x.dir || "") === (f.dir || "") && (x.file || "") === (f.file || "") && FX.archives.some((a) => a.id === x.archiveId && a.serverId === srv.id));
    assert.ok(!items.some(usedAt), "подключённых томов в списке нет");
    const part = items.find((f) => f.mode === "part"), obj = items.find((f) => f.storage === "object");
    const arch = (vol, storage) => ({ kind: "archive.local", parentId: srv.id, name: "С записями", properties: { storage: storage || "block", encrypted: false, retentionDays: 30, provider: null },
      children: [{ kind: "volume", name: vol.disk, properties: Object.assign({ disk: vol.disk, sizeBytes: GB, mode: vol.mode }, vol.dir ? { dir: vol.dir } : {}, vol.file ? { file: vol.file } : {}, vol.attach ? { attachExisting: true } : {}) }] });
    // Чужой адрес и не тот тип хранения — общий 422 с причиной
    const bad = await create(env, arch({ disk: part.disk, mode: "dir", dir: "Z:\\Нет", attach: true }));
    assert.eq([bad.failed[0].code, bad.failed[0].field, (bad.failed[0].params || {}).reason], ["VALIDATION_FAILED", "/children/0/properties/attachExisting", "notFound"], "нет тома по адресу");
    const mis = await create(env, arch(Object.assign({}, obj, { attach: true }), "block"));
    assert.eq([mis.failed[0].code, mis.failed[0].field, (mis.failed[0].params || {}).reason], ["VALIDATION_FAILED", "/children/0/properties/attachExisting", "storageMismatch"], "объектный том у блочного");
    // С полем — «Готов», объём и период тома, поле не хранится
    const made = await create(env, arch(Object.assign({}, part, { attach: true })));
    assert.eq(made.failed.length, 0, "хранилище с томом создано");
    const vol = made.done[0].units.find((u) => u.kind === "volume");
    const got = await get(env, vol.uid);
    assert.eq([got.properties.state, got.properties.sizeBytes, got.properties.recordsFrom, got.properties.recordsTo, "attachExisting" in got.properties], ["ready", part.sizeBytes, part.recordsFrom, part.recordsTo, false], "том с записями: не unfmt, период тома");
    assert.ok(!(await find("archive.local", { serverId: srv.id })).some((f) => f.disk === part.disk), "подключённый том больше не найден");
    // Без поля — раздел подключается неотформатированным, как раньше
    const other = (await find("archive.local", { serverId: srv.id })).find((f) => f.mode === "part");
    if (other) {
      const plain = await create(env, arch(other));
      assert.eq((await get(env, plain.done[0].units.find((u) => u.kind === "volume").uid)).properties.state, "unfmt", "без attachExisting — unfmt");
    }
    // Форматирование стирает записи и период
    await env.ok("POST", `${U(vol.uid)}/actions/format`, { params: {} });
    const fm = await get(env, vol.uid);
    assert.eq(["recordsFrom" in fm.properties, "recordsTo" in fm.properties], [false, false], "после форматирования периода нет");
    // NAS: путь и учётная запись обязательны; файлы .afs — блочные
    assert.status(await env.call("POST", "/kinds/archive.network/actions/findVolumes", { params: { disk: "\\\\nas01\\vms" } }), 422, "VALIDATION_FAILED", "NAS без учётной записи");
    const nas = await find("archive.network", { disk: "\\\\nas01\\old", login: "svc", serverId: srv.id });
    assert.ok(nas.some((f) => f.file && f.storage === "block") && nas.some((f) => f.mode === "dir" && f.storage === "object"), "в папке NAS — файлы .afs и папка объектного");
    assert.status(await env.call("POST", "/kinds/archive.local/actions/findVolumes", { params: {} }), 422, "VALIDATION_FAILED", "локальное без сервера");
  }, { needs: ["createUnits", "runKindAction", "runUnitAction", "kind:volume", "kind:archive.local", "action:archive.local/findVolumes", "prop:volume.attachExisting"], since: "1.3" });

  // Пробел F92: том с записями ищут в папке, которую назвал человек (профиль 1.4, параметр path)
  test("Том: findVolumes с папкой (профиль 1.4) — только тома в папке и в подпапках; корень диска — все тома диска; без папки — как раньше", async () => {
    const env = await makeEnv();
    const srv = FX.servers.find((s) => s.allocated && s.online && s.disks.filter((d) => !d.system).length >= 2);
    const find = async (params) => (await env.ok("POST", "/kinds/archive.local/actions/findVolumes", { params })).result.items;
    const all = await find({ serverId: srv.id });
    const f = all.find((x) => x.mode === "file"), disk = f.disk;
    const inDir = await find({ serverId: srv.id, path: f.dir });
    assert.ok(inDir.length > 0 && inDir.every((x) => x.mode === "file" && x.dir === f.dir), "в папке файла — только файлы этой папки");
    const root = await find({ serverId: srv.id, path: disk + "\\" });
    assert.eq(root.length, all.filter((x) => x.disk === disk).length, "корень диска — все тома этого диска");
    assert.eq((await find({ serverId: srv.id, path: f.dir.toLowerCase() + "\\" })).length, inDir.length, "регистр и косая черта в конце не важны");
    assert.eq((await find({ serverId: srv.id, path: disk })).length, root.length, "«D:» без косой черты — корень диска");
    assert.eq((await find({ serverId: srv.id, path: f.dir.replace(/\\/g, "/") })).length, inDir.length, "прямая косая черта — тот же путь");
    assert.eq((await find({ serverId: srv.id, path: disk + "\\Нет такой папки" })).length, 0, "пустая папка — пустой список");
    assert.eq((await find({ serverId: srv.id, path: "" })).length, all.length, "пустой path — все тома, как раньше");
  }, { needs: ["runKindAction", "kind:archive.local", "action:archive.local/findVolumes"], layer: "profile:vms.volume/1", since: "1.4" });

  // Пробел F94: папки NAS по учётной записи (профиль 1.5, команда listFolders вида archive.network)
  test("Том: listFolders (профиль 1.5) — общие папки NAS, подпапки по алфавиту, папка с томом хранилища — с archiveId, неверный путь и нет учётной записи — 422", async () => {
    const env = await makeEnv();
    const run = (params) => env.call("POST", "/kinds/archive.network/actions/listFolders", { params });
    const list = async (params) => (await env.ok("POST", "/kinds/archive.network/actions/listFolders", { params })).result.items;
    const shares = await list({ disk: "\\\\nas01", login: "svc" });
    assert.ok(shares.length > 0 && shares.every((f) => f.path === "\\\\nas01\\" + f.name), "у сервера NAS — общие папки, путь — сервер и имя");
    const sub = await list({ disk: "\\\\nas01\\vms\\", login: "svc", password: "x" });
    assert.ok(sub.length > 0 && sub.every((f) => f.path === "\\\\nas01\\vms\\" + f.name), "подпапки: путь без косой черты в конце");
    assert.eq(sub.map((f) => f.name), sub.map((f) => f.name).slice().sort((a, b) => a.localeCompare(b, "ru")), "по алфавиту");
    assert.ok((await list({ disk: "//nas01/vms", login: "svc" })).every((f) => f.path.startsWith("//nas01/vms/")), "прямая косая черта — ответ в той же записи");
    // Каждая папка, где лежит том хранилища NAS, — с archiveId хранилища, чей том там лежит; регистр пути не важен
    const nasVols = FX.volumes.filter((v) => FX.archives.some((a) => a.id === v.archiveId && a.kind === "network") && /^\\\\[^\\]+\\.+/.test(v.disk || ""));
    assert.ok(nasVols.length > 0, "в наборе есть тома NAS");
    for (const v of nasVols) {
      const at = v.disk.replace(/[\\]+$/, ""), parent = at.replace(/\\[^\\]+$/, "");
      const hit = (await list({ disk: parent.toUpperCase(), login: "svc" })).find((f) => f.path.toLowerCase() === at.toLowerCase());
      assert.ok(hit && FX.volumes.some((x) => x.archiveId === hit.archiveId && x.disk.replace(/[\\]+$/, "").toLowerCase() === at.toLowerCase()), `папка ${at} — с archiveId хранилища, чей том в ней`);
    }
    assert.ok((await list({ disk: "\\\\nas01\\vms", login: "svc" })).every((f) => !f.archiveId), "в папке без томов — без archiveId");
    for (const disk of ["nas01\\vms", "D:\\Axxon", "\\\\", ""]) {
      const r = await run({ disk, login: "svc" });
      assert.status(r, 422, "VALIDATION_FAILED", `неверный путь «${disk}»`);
      if (disk) assert.eq([r.body.field, (r.body.params || {}).reason], ["/params/disk", "format"], `неверный путь «${disk}»: поле и причина`);
    }
    for (const login of [undefined, "  "]) {
      const r = await run(Object.assign({ disk: "\\\\nas01\\vms" }, login == null ? {} : { login }));
      assert.status(r, 422, "VALIDATION_FAILED", "без учётной записи");
      assert.ok(/login/.test(String(r.body.field)), `без учётной записи: поле login, а не ${r.body.field}`);
    }
    assert.status(await env.call("POST", "/kinds/archive.local/actions/listFolders", { params: { disk: "\\\\nas01", login: "svc" } }), 404, "NOT_FOUND", "у локального команды нет");
  }, { needs: ["runKindAction", "kind:archive.network", "action:archive.network/listFolders"], layer: "profile:vms.volume/1", since: "1.5" });

  test("Том: «только чтение» (профиль 1.2) — writeStopped хранится, состояние не меняется, откат возвращает запись", async () => {
    const env = await makeEnv();
    const vol = FX.volumes.find((x) => x.state === "ready" && x.enabled !== false && !x.writeStopped && x.shrinkPendingBytes == null);
    const ro = await env.ok("PATCH", U(vol.id), { properties: { writeStopped: true } }, await cur(env, vol));
    assert.eq([ro.properties.writeStopped, ro.properties.state, ro.properties.enabled ?? true], [true, "ready", true], "только чтение: том включён и готов");
    assert.eq((await get(env, vol.id)).properties.writeStopped, true, "сервер хранит значение");
    const back = await env.finished((await env.ok("POST", `/operations/${(await lastOp(env)).id}/revert`)).id);
    assert.eq(back.ok, 1, "откатывается");
    assert.eq((await get(env, vol.id)).properties.writeStopped ?? false, false, "запись снова идёт");
  }, { needs: ["patchUnit", "kind:volume", "prop:volume.writeStopped"], since: "1.2" });

  // replica: источник — встроенное хранилище или другой архив этой камеры
  const devs = FX.devices;
  const hasStorage = (d) => devs.some((x) => x.type === "storage" && x.parentId === d.id);
  const free = devs.find((d) => d.type === "camera" && d.archiveId && !d.extraArchives && !d.parentId && hasStorage(d) && d.recordMode === "always" && d.streams?.length > 1) || null;
  const bare = devs.find((d) => d.type === "camera" && d.archiveId && !d.parentId && !hasStorage(d) && !d.extraArchives && d.streams?.length) || null;
  const second = (d) => FX.archives.find((a) => a.id !== d.archiveId && a.domainId === d.domainId && a.kind === "network" && a.admits !== false);
  const needs = { needs: ["patchUnit", "kind:storage", "kind:camera"] };

  test("replica: со встроенного — основной поток, поток sub — 422 NOT_SUPPORTED, field: /properties/stream", async () => {
    const env = await makeEnv();
    const c = await get(env, free.id);
    const [main, sub] = await streams(env, c.uid);
    const ok = await set(env, c, { recordMode: "replica", replicaFrom: null });
    assert.eq([ok.properties.recordMode, ok.properties.replicaFrom ?? null], ["replica", null], "основная забирает со встроенного");
    field(await put(env, ok, { stream: sub }), "NOT_SUPPORTED", P("stream"), "второй поток");
    const a = second(free);
    field(await put(env, ok, { extraArchives: [{ archiveId: a.id, recordMode: "replica", stream: sub, replicaFrom: null }] }), "NOT_SUPPORTED", P("stream"), "в строке так же");
    assert.status(await put(env, ok, { extraArchives: [{ archiveId: a.id, recordMode: "replica", stream: main, replicaFrom: null }] }), 200, null, "основной поток можно");
  }, needs);

  test("replica: другой архив камеры, тот же поток; чужой архив, сам у себя, цикл, резерв — 422 VALIDATION_FAILED", async () => {
    const env = await makeEnv();
    const c = await get(env, free.id);
    const [main, sub] = await streams(env, c.uid);
    const a = second(free), row = (over) => ({ archiveId: a.id, recordMode: "replica", stream: main, replicaFrom: free.archiveId, ...over });
    const b = FX.archives.find((x) => x.kind === "backup" && x.serverId === free.serverId) || backup;
    assert.status(await put(env, c, { extraArchives: [row()] }), 200, null, "из основного архива");
    const c2 = await get(env, c.uid);
    assert.eq(c2.properties.extraArchives[0].replicaFrom, free.archiveId, "источник записан");
    field(await put(env, c2, { extraArchives: [row({ stream: sub })] }), "VALIDATION_FAILED", P("stream"), "другой поток");
    field(await put(env, c2, { extraArchives: [row({ replicaFrom: FX.archives.find((x) => x.id !== free.archiveId && x.id !== a.id && x.kind === "local").id })] }), "VALIDATION_FAILED", P("replicaFrom"), "архив не этой камеры");
    field(await put(env, c2, { extraArchives: [row({ replicaFrom: a.id })] }), "VALIDATION_FAILED", P("replicaFrom"), "сам у себя");
    field(await put(env, c2, { recordMode: "replica", replicaFrom: a.id }), "VALIDATION_FAILED", P("replicaFrom"), "забирают друг у друга");
    field(await put(env, c2, { extraArchives: [{ archiveId: b.id, recordMode: "backup", stream: main }, row({ replicaFrom: b.id })] }), "VALIDATION_FAILED", P("replicaFrom"), "резерв источником не бывает");
  }, needs);

  test("replica: без встроенного хранилища — только из другого архива; источник сняли — запись ждёт и говорит причину", async () => {
    const env = await makeEnv();
    const c = await get(env, bare.id);
    const a = second(bare);
    field(await put(env, c, { recordMode: "replica" }), "VALIDATION_FAILED", P("replicaFrom"), "забирать неоткуда");
    const [main] = await streams(env, c.uid);
    assert.status(await put(env, c, { extraArchives: [{ archiveId: a.id, recordMode: "replica", stream: main, replicaFrom: bare.archiveId }] }), 200, null, "из основного архива");
    const c2 = await get(env, c.uid);
    // Сняли основной архив: строка осталась, источник пропал (x-ref replicaFrom — onDelete: keep)
    const src = await get(env, bare.archiveId);
    assert.status(await env.call("DELETE", U(src.uid), undefined, v(src)), 204);
    const c3 = await get(env, c.uid);
    const obs = (c3.status || {}).observed || {};
    assert.eq([obs.recordState === "waiting" || (c3.properties.extraArchives || []).some((x) => x.state === "waiting"), /Источник снят/.test(JSON.stringify(c3))], [true, true], "запись ждёт, причина словами");
    assert.ok(c2.version !== c3.version, "камера изменилась");
  }, { needs: ["patchUnit", "deleteUnit", "kind:camera"] });

  test("replica в наборе: источник из архива, отставание, слово о потере и журнал; план по шагам проверяется целиком", async () => {
    const env = await makeEnv();
    const list = await env.pages("/units?kind=camera&limit=1000");
    const lag = list.find((u) => (u.properties.extraArchives || []).some((x) => x.recordMode === "replica" && x.replicaFrom && x.replicaLagSec != null));
    const row = lag.properties.extraArchives.find((x) => x.replicaFrom);
    assert.ok(row.replicaLagSec > 0 && row.replicaFrom === lag.properties.archiveId, "строка забирает из основного");
    const obs = (u) => (u.status || {}).observed || {};
    const lost = list.find((u) => u.properties.recordMode === "replica" && /Потеряно/.test(obs(u).recordReason || ""));
    assert.ok(lost && obs(lost).replicaLagSec > 0, "слово о потере и отставание у камеры");
    const j = await env.ok("GET", `/journal?deviceId=${lost.uid}`);
    assert.ok(j.items.some((e) => e.kind === "replica.lost"), "потеря — в журнале");
    // Шаги одного плана: сначала режим, потом источник. Проверка — по итогу, а не по шагу
    const a = second(free);
    const c = await get(env, bare.id);
    const [main] = await streams(env, c.uid);
    const step = (properties) => ({ uid: c.uid, patch: { properties } });
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      step({ extraArchives: [{ archiveId: a.id, recordMode: "always", stream: main }] }),
      step({ recordMode: "replica" }),
      step({ replicaFrom: a.id }),
    ], expectedVersions: { [c.uid]: c.version } });
    assert.eq(op.ok, 3, "план выполнен");
    assert.eq((await get(env, c.uid)).properties.replicaFrom, a.id, "источник на месте");
  }, { needs: [...needs.needs, "listJournal", "createOperation"] });

  test("replica по запросу (профиль 1.14, B13, F110): replicaOnDemand true — запись ждёт команды, отставания нет; без поля — как раньше; при другом режиме поле не мешает; replicateFrom забирает записи камеры", async () => {
    const env = await makeEnv();
    const c = (await env.pages("/units?kind=camera&limit=1000")).find((u) => (u.properties.extraArchives || []).some((x) => x.recordMode === "replica" && x.replicaFrom && x.replicaLagSec != null && x.state === "running" && !x.readOnly));
    if (!c) return "в наборе нет строки replica из архива с отставанием";
    const was = c.properties.extraArchives.find((x) => x.recordMode === "replica" && x.replicaFrom && x.replicaLagSec != null);
    // Тело строки — без полей сервера, как его шлёт консоль
    const body = (over) => c.properties.extraArchives.filter((x) => !x.readOnly).map((x) => {
      const r = Object.assign({}, x, x.archiveId === was.archiveId ? over : {});
      ["state", "reason", "replicaLagSec", "depthDays", "readOnly"].forEach((k) => delete r[k]);
      return r;
    });
    const rowOf = (u) => u.properties.extraArchives.find((x) => x.archiveId === was.archiveId);
    // Прежний запрос без поля: ответ как раньше
    const old = await set(env, c, { extraArchives: body({}) });
    const r0 = rowOf(old);
    assert.eq(["replicaOnDemand" in r0, r0.state, r0.reason, r0.replicaLagSec], [false, "running", was.reason, was.replicaLagSec], "без поля — постоянная репликация, как раньше");
    // По запросу: хранится и читается, запись ждёт команды
    const on = await set(env, old, { extraArchives: body({ replicaOnDemand: true }) });
    const back = await get(env, c.uid);
    [rowOf(on), rowOf(back)].forEach((r, i) => {
      const where = i ? "при чтении" : "в ответе";
      assert.eq([r.replicaOnDemand, r.state, "replicaLagSec" in r, r.replicaFrom], [true, "waiting", false, was.replicaFrom], `по запросу ${where}: ждёт, отставания нет, источник тот же`);
      assert.ok(/по запросу/i.test(r.reason || ""), `по запросу ${where}: причина словами`);
    });
    // Команда replicateFrom хранилища-цели забирает записи этой камеры из источника, как раньше
    const res = await env.call("POST", `${U(was.archiveId)}/actions/replicateFrom`, { params: { sourceId: was.replicaFrom, cameraIds: [c.uid] } });
    assert.status(res, 200, null, "забор по команде");
    assert.eq([res.body.result.state, res.body.result.cameras], ["done", 1], "забрана камера по запросу");
    // false — снова постоянная репликация
    const off = rowOf(await set(env, back, { extraArchives: body({ replicaOnDemand: false }) }));
    assert.eq([off.replicaOnDemand, off.state, off.replicaLagSec], [false, "running", was.replicaLagSec], "false — постоянно, отставание снова есть");
    // Другой режим: поле принимается без нового отказа, в ответе его нет (как replicaFrom)
    const cur = await get(env, c.uid);
    const always = rowOf(await set(env, cur, { extraArchives: body({ recordMode: "always", replicaOnDemand: true }) }));
    assert.eq([always.recordMode, "replicaOnDemand" in always, "replicaFrom" in always], ["always", false, false], "режим не replica: поля нет в ответе");
  }, { needs: ["patchUnit", "runUnitAction", "kind:camera", "action:archive.network/replicateFrom", "prop:camera.replicaOnDemand"], since: "1.14" });

  test("replica по запросу (профиль 1.14): основная запись из другого архива — recordState waiting с причиной, replicaLagSec нет; без поля — как раньше", async () => {
    const env = await makeEnv();
    const a = bare && second(bare);
    if (!a) return "в наборе нет камеры без встроенного хранилища и второго архива";
    const c = await get(env, bare.id);
    const [main] = await streams(env, c.uid);
    const obs = (u) => (u.status || {}).observed || {};
    const plan = (over) => Object.assign({ extraArchives: [{ archiveId: a.id, recordMode: "always", stream: main }], recordMode: "replica", replicaFrom: a.id }, over);
    const old = await set(env, c, plan({}));
    assert.eq(["replicaOnDemand" in old.properties, /по запросу/i.test(obs(old).recordReason || "")], [false, false], "без поля — постоянная репликация, как раньше");
    const on = await set(env, old, plan({ replicaOnDemand: true }));
    const back = await get(env, c.uid);
    const quiet = obs(old).recordState === undefined || obs(old).recordState === "running";
    [on, back].forEach((u, i) => {
      const where = i ? "при чтении" : "в ответе";
      assert.eq(u.properties.replicaOnDemand, true, `поле хранится ${where}`);
      if (quiet) assert.eq([obs(u).recordState, /по запросу/i.test(obs(u).recordReason || ""), "replicaLagSec" in obs(u)], ["waiting", true, false], `основная запись ждёт команды ${where}`);
      else assert.eq(obs(u).recordState, obs(old).recordState, `другое состояние сервера главнее ${where}`);
    });
  }, { needs: ["patchUnit", "kind:camera", "prop:camera.replicaOnDemand"], since: "1.14" });

  test("Режим не replica: источника и отставания в записи нет; поля сервера правка строки не стирает", async () => {
    const env = await makeEnv();
    const c = (await env.pages("/units?kind=camera&limit=1000")).find((u) => (u.properties.extraArchives || []).some((x) => x.replicaLagSec != null && !x.readOnly));
    const rows = c.properties.extraArchives.filter((x) => !x.readOnly);
    const res = await set(env, c, { preRecordSec: 9, extraArchives: rows.map((x) => ({ archiveId: x.archiveId, recordMode: x.recordMode, stream: x.stream, replicaFrom: x.replicaFrom, labels: ["gpu"] })) });
    const r = res.properties.extraArchives.find((x) => x.replicaLagSec != null);
    assert.ok(r && r.labels.length === 1, "отставание осталось, метка записана");
    const row = (await set(env, res, { extraArchives: rows.map((x) => ({ archiveId: x.archiveId, recordMode: x.recordMode === "replica" ? "always" : x.recordMode, stream: x.stream })) })).properties.extraArchives;
    assert.ok(row.every((x) => x.recordMode !== "always" || (!("replicaFrom" in x) && !("replicaLagSec" in x))), "у другого режима этих полей нет");
  }, needs);

  // Отказы скана и обхода — отдельно: система может объявить скан без обхода (профиль one-domain), запрос ngp 132524Z, п. 4
  const lowEnv = () => {
    const feats = (u) => u.roleIds.concat(...FX.access.groups.filter((g) => g.memberIds.includes(u.id)).map((g) => g.roleIds)).flatMap((id) => { const r = FX.access.roles.find((x) => x.id === id); return r.global.unr ? ["ADMIN"] : r.global.feat; });
    const reader = FX.access.users.find((u) => u.enabled && !feats(u).includes("ADMIN") && !feats(u).includes("DEVICES_SETUP"));
    return makeEnv({ actAs: reader.login });
  };
  test("Скан архива: archiveJobs false — 422 deviceId; снятие без права на камеру — 403", async () => {
    const env = await makeEnv();
    const off = FX.devices.find((d) => d.archiveJobs === false);
    const body = { deviceId: off.id, archiveId: off.archiveId, detectorKind: DET_KINDS[0], from: new Date(env.now - 7200000).toISOString().replace(/\.\d{3}Z$/, "Z"), to: new Date(env.now - 3600000).toISOString().replace(/\.\d{3}Z$/, "Z") };
    const scan = await env.call("POST", "/archive-scans", body);
    assert.status(scan, 422, "NOT_SUPPORTED", "скан");
    assert.eq(scan.body.field, "deviceId", "поле");
    const low = await lowEnv();
    const x = FX.archiveScans[0];
    assert.status(await low.call("DELETE", `/archive-scans/${x.id}`), 403, "PERMISSION_DENIED", "снятие скана");
    assert.ok((await low.list("/archive-scans")).some((y) => y.id === x.id), "скан на месте");
  }, { needs: ["createArchiveScan"] });

  test("Обход архива: archiveJobs false — 422 deviceId; правка и снятие без права на камеру — 403", async () => {
    const env = await makeEnv();
    const off = FX.devices.find((d) => d.archiveJobs === false);
    const watch = await env.call("POST", "/archive-watches", { deviceId: off.id, detectorKind: DET_KINDS[0] });
    assert.status(watch, 422, "NOT_SUPPORTED", "обход");
    assert.eq(watch.body.field, "deviceId", "поле");
    const low = await lowEnv();
    const w = FX.archiveWatches[0];
    assert.status(await low.call("PATCH", `/archive-watches/${w.id}`, { enabled: !w.enabled }, { "If-Match": `"${w.version}"` }), 403, "PERMISSION_DENIED", "правка обхода");
    assert.status(await low.call("DELETE", `/archive-watches/${w.id}`, undefined, { "If-Match": `"${w.version}"` }), 403, "PERMISSION_DENIED", "снятие обхода");
    assert.ok((await low.list("/archive-watches")).some((y) => y.id === w.id), "обход на месте");
  }, { needs: ["createArchiveWatch"] });

  // Что правится у объекта сейчас — Unit.writable: у карты камеры w2c — recordMode, sizeBytes; у обычного встроенного — ничего
  // Правка карты камеры w2c — recordMode и sizeBytes; replication и name (vms.edge/1 1.6) правятся у любого встроенного хранилища
  const writable = (u) => (u.writable || []).some((k) => k !== "replication" && k !== "name");

  test("Карта камеры w2c: уменьшение только с подтверждением; поле не хранится; откат объёма не возвращает, как у тома", async () => {
    const env = await makeEnv();
    const cardRec = (await env.list("/units?kind=storage")).find((u) => writable(u));
    const size = cardRec.properties.sizeBytes, less = size - 1024 ** 3;
    field(await put(env, cardRec, { sizeBytes: less }), "VALIDATION_FAILED", P("sizeBytes"), "меньше без подтверждения");
    field(await put(env, cardRec, { sizeBytes: less, confirmShrinkBytes: less + 1 }), "VALIDATION_FAILED", P("confirmShrinkBytes"), "другое число");
    const small = await set(env, cardRec, { sizeBytes: less, confirmShrinkBytes: less });
    assert.eq([small.properties.sizeBytes, "confirmShrinkBytes" in small.properties], [less, false], "применено, поле не хранится");
    const big = await set(env, small, { sizeBytes: size });
    assert.eq(big.properties.sizeBytes, size, "больше — без подтверждения");
    const back = await env.finished((await env.ok("POST", `/operations/${(await lastOp(env)).id}/revert`, {})).id);
    assert.eq([back.failed, back.items[0].code], [1, "NOT_SUPPORTED"], "шаг отказал, сервер не упал");
    assert.eq((await get(env, cardRec.uid)).properties.sizeBytes, size, "объём на месте");
  }, { needs: ["patchUnit", "kind:storage"] });

  test("Карта камеры w2c: запись storage, recordMode и sizeBytes правятся, остальное — нет; обычная только чтение", async () => {
    const env = await makeEnv();
    const list = await env.list("/units?kind=storage");
    const cardRec = list.find((u) => writable(u));
    assert.eq([cardRec.writable, list.filter((u) => writable(u)).length], [["recordMode", "sizeBytes", "replication"], 1], "одна карта в наборе");
    assert.ok(list.every((u) => !("writableFields" in ((u.status || {}).observed || {}))), "в status.observed списка правок нет");
    const res = await set(env, cardRec, { recordMode: "always", sizeBytes: cardRec.properties.sizeBytes * 2 });
    assert.eq([res.properties.recordMode, res.properties.sizeBytes], ["always", cardRec.properties.sizeBytes * 2], "режим и объём");
    field(await put(env, res, { recordMode: "motion" }), "VALIDATION_FAILED", P("recordMode"), "только постоянно или при сбое");
    field(await env.call("PATCH", U(res.uid), { name: "Другая" }, v(res)), "NOT_SUPPORTED", "/name", "имя постоянное");
    const plain = list.find((u) => !writable(u));
    assert.ok(plain.writable.includes("replication") && !plain.writable.includes("sizeBytes") && !plain.writable.includes("recordMode"), "у обычного встроенного — репликация, не объём и режим");
    field(await put(env, plain, { sizeBytes: GB }), "NOT_SUPPORTED", P("sizeBytes"), "обычное — только чтение");
    assert.ok(!(await env.list("/units?implements=vms.archive/1")).some((a) => a.uid === cardRec.uid), "среди хранилищ её нет");
  }, needs);

  // Запись по расписанию, срок и глубина строки, микрофон
  const plainCam = () => FX.devices.find((d) => d.type === "camera" && d.archiveId && d.recordMode === "always" && !d.extraArchives && !d.parentId);

  test("По расписанию: recordScheduleId обязателен, неизвестный — отказ; расписание сняли — запись ждёт", async () => {
    const env = await makeEnv();
    const c = await get(env, plainCam().id);
    const sc = FX.schedules.find((s) => !s.builtin && !s.owner);
    field(await put(env, c, { recordMode: "sched" }), "VALIDATION_FAILED", P("recordScheduleId"), "без расписания");
    field(await put(env, c, { recordMode: "sched", recordScheduleId: "f0009999-0000-4000-8000-000000000000" }), "VALIDATION_FAILED", P("recordScheduleId"), "неизвестное");
    const ok = await set(env, c, { recordMode: "sched", recordScheduleId: sc.id });
    assert.eq(ok.properties.recordScheduleId, sc.id, "записано");
    const fresh = await env.ok("GET", `/schedules/${sc.id}`);
    assert.status(await env.call("DELETE", `/schedules/${sc.id}`, undefined, v(fresh)), 204);
    const now = await get(env, c.uid);
    const obs = (now.status || {}).observed || {};
    assert.eq([obs.recordState, /Расписание снято/.test(obs.recordReason)], ["waiting", true], "запись ждёт, причина словами");
    assert.status(await put(env, now, { preRecordSec: 3 }), 200, null, "прочие правки идут");
  }, { needs: ["patchUnit", "getSchedule", "deleteSchedule", "kind:camera"] });

  test("Срок и глубина: у записи свои, глубина больше срока — отказ; срок архива их не трогает", async () => {
    const env = await makeEnv();
    const c = await get(env, plainCam().id);
    const a = await get(env, c.properties.archiveId);
    const res = await set(env, c, { retentionDays: 10, minDepthDays: 5 });
    assert.eq([res.properties.retentionDays, res.properties.minDepthDays], [10, 5], "основная запись");
    field(await put(env, res, { minDepthDays: 11 }), "VALIDATION_FAILED", P("minDepthDays"), "глубина больше срока");
    await env.ok("PATCH", U(a.uid), { properties: { retentionDays: 3 } }, v(a));
    assert.eq((await get(env, c.uid)).properties.retentionDays, 10, "срок записи не изменился");
    const other = FX.archives.find((x) => x.id !== c.properties.archiveId && x.kind === "network" && x.domainId === c.domainId && x.admits !== false);
    const fresh = await get(env, c.uid);
    const row = await set(env, fresh, { extraArchives: [{ archiveId: other.id, recordMode: "always", stream: "main", retentionDays: 90, minDepthDays: 30 }] });
    assert.eq([row.properties.extraArchives[0].retentionDays, row.properties.extraArchives[0].minDepthDays], [90, 30], "строка");
  }, { needs: ["patchUnit", "kind:camera"] });

  test("Предзапись (0.7.0): у строки extraArchives своя; строка без поля берёт preRecordSec камеры", async () => {
    const env = await makeEnv();
    const c = await get(env, plainCam().id);
    const others = FX.archives.filter((x) => x.id !== c.properties.archiveId && x.domainId === c.domainId && x.admits !== false && ["network", "local"].includes(x.kind)).slice(0, 2);
    assert.eq(others.length, 2, "в наборе есть два других архива");
    const res = await set(env, c, { preRecordSec: 5, extraArchives: [{ archiveId: others[0].id, recordMode: "always", stream: "main", preRecordSec: 12 }, { archiveId: others[1].id, recordMode: "always", stream: "main" }] });
    const rows = res.properties.extraArchives;
    assert.eq([res.properties.preRecordSec, rows[0].preRecordSec, "preRecordSec" in rows[1]], [5, 12, false], "своя у строки, у камеры — основной архив");
    const again = await set(env, res, { preRecordSec: 7 });
    assert.eq([again.properties.preRecordSec, again.properties.extraArchives[0].preRecordSec], [7, 12], "правка камеры строку не трогает");
    field(await put(env, again, { extraArchives: [{ archiveId: others[0].id, recordMode: "always", stream: "main", preRecordSec: -1 }] }), "VALIDATION_FAILED", "/properties/extraArchives/0/preRecordSec", "меньше нуля — отказ");
    const plain = await set(env, again, { extraArchives: [{ archiveId: others[0].id, recordMode: "always", stream: "main" }] });
    assert.ok(!("preRecordSec" in plain.properties.extraArchives[0]), "строка без поля — своя предзапись снята, строка берёт значение камеры");
  }, { needs: ["patchUnit", "kind:camera"] });

  test("Прореживание и дни записи (профиль 1.3): decimation своё у камеры и строки; depthDays пишет сервер и переносит с архивом", async () => {
    const env = await makeEnv();
    const d = FX.devices.find((x) => x.type === "camera" && x.depthDays != null && (x.extraArchives || []).some((y) => y.depthDays != null && !y.readOnly));
    assert.ok(d, "в наборе есть камера с днями записи у основной записи и у строки");
    const c = await get(env, d.id);
    const row = c.properties.extraArchives.find((y) => y.depthDays != null && !y.readOnly);
    const mainDays = c.status.observed.depthDays, rowDays = row.depthDays;
    const rows = (over) => c.properties.extraArchives.filter((y) => !y.readOnly).map((y) => {
      const r = Object.assign({}, y);
      ["state", "reason", "replicaLagSec", "depthDays", "readOnly"].forEach((k) => delete r[k]);
      return y.archiveId === row.archiveId ? Object.assign(r, over) : r;
    });
    const res = await set(env, c, { decimation: "keyframes", extraArchives: rows({ decimation: "60s", depthDays: 999 }) });
    const r1 = res.properties.extraArchives.find((y) => y.archiveId === row.archiveId);
    assert.eq([res.properties.decimation, r1.decimation, r1.depthDays, res.status.observed.depthDays], ["keyframes", "60s", rowDays, mainDays], "прореживание своё у камеры и строки; дни записи от клиента сервер не берёт");
    field(await put(env, res, { decimation: "15s" }), "VALIDATION_FAILED", P("decimation"), "незнакомое прореживание — отказ");
    assert.status(await put(env, res, { depthDays: 1 }), 422, "VALIDATION_FAILED", "дни записи — поле сервера, не свойство камеры");
    const plain = await set(env, res, { decimation: null });
    assert.ok(!("decimation" in plain.properties), "null — все кадры, поля нет");
    // Основной архив и строка меняются местами: дни записи идут вместе со своим архивом
    const oldMain = plain.properties.archiveId, back = plain.properties.extraArchives.find((y) => y.archiveId === row.archiveId);
    const swapRows = plain.properties.extraArchives.filter((y) => !y.readOnly && y.archiveId !== row.archiveId).map((y) => ({ archiveId: y.archiveId, recordMode: y.recordMode, stream: y.stream }))
      .concat([{ archiveId: oldMain, recordMode: plain.properties.recordMode === "replica" ? "always" : plain.properties.recordMode, stream: plain.properties.stream || "main" }]);
    const sw = await set(env, plain, { archiveId: row.archiveId, recordMode: back.recordMode === "replica" ? "always" : back.recordMode, replicaFrom: null, extraArchives: swapRows });
    const was = sw.properties.extraArchives.find((y) => y.archiveId === oldMain);
    assert.eq([sw.status.observed.depthDays, was && was.depthDays], [rowDays, mainDays], "дни записи перешли вместе с архивом");
  }, { needs: ["patchUnit", "kind:camera", "prop:camera.decimation", "profileProp:vms.camera/1.depthDays"], layer: "profile:vms.camera/1", since: "1.3" });

  test("Микрофон записи: запись mic этой камеры, null — первый", async () => {
    const env = await makeEnv();
    const c = FX.devices.find((d) => d.type === "camera" && FX.devices.filter((x) => x.type === "mic" && x.parentId === d.id).length > 1);
    if (!c) ApiTest.skip("нужна камера с двумя микрофонами");
    const fresh = await get(env, c.id);
    const mics = FX.devices.filter((x) => x.type === "mic" && x.parentId === c.id);
    assert.eq(fresh.properties.audioDeviceId, mics[1].id, "в наборе — второй");
    const res = await set(env, fresh, { audioDeviceId: mics[0].id });
    assert.eq(res.properties.audioDeviceId, mics[0].id, "выбран");
    field(await put(env, res, { audioDeviceId: FX.devices.find((x) => x.type === "mic" && x.parentId !== c.id).id }), "VALIDATION_FAILED", P("audioDeviceId"), "чужой микрофон");
    assert.ok(!("audioDeviceId" in (await set(env, res, { audioDeviceId: null })).properties), "null — поля нет, первый");
  }, { needs: ["patchUnit", "kind:camera"] });

  test("Настройки: сроки событий и тревог", async () => {
    const env = await makeEnv();
    const s = await env.ok("GET", "/settings");
    assert.eq([s.values["events.retentionDays"], s.values["alarms.retentionDays"]], [90, 365], "в наборе");
    const res = await env.ok("PATCH", "/settings", { values: { "events.retentionDays": 30 } }, v(s));
    assert.eq(res.values["events.retentionDays"], 30, "записано");
    assert.status(await env.call("PATCH", "/settings", { values: { "alarms.retentionDays": -1 } }, v(res)), 422, "VALIDATION_FAILED");
  }, { needs: ["getSettings", "patchSettings"] });

  // Обход и скан
  const watched = FX.archiveWatches?.[0];
  const wbody = (over) => ({ deviceId: free.id, detectorKind: "lpr", ...over });

  test("Обход архива: завести, умолчания, правка, снять; отказы", async () => {
    const env = await makeEnv();
    const list = (await env.ok("GET", `/archive-watches?deviceId=${watched.deviceId}`)).items;
    assert.eq([list.length, list[0].through, list[0].overrunSec], [1, list[0].through, 120], "в наборе: дошёл, стёрто 120 с");
    const w = await env.ok("POST", "/archive-watches", wbody({ params: "plate=ru", alarms: ["lpr"], labels: ["gpu"], mask: { shape: "rect", points: [[0, 0], [1, 1]] } }));
    assert.eq([w.start, w.keep, w.preSec, w.postSec, w.joinSec, w.enabled, w.through, w.overrunSec, w.params, w.mask.shape, w.alarms, w.labels], ["now", "none", 5, 5, 30, true, null, 0, "plate=ru", "rect", ["lpr"], ["gpu"]], "умолчания и поля");
    field(await env.call("POST", "/archive-watches", wbody()), "VALIDATION_FAILED", "detectorKind", "тот же вид у той же камеры");
    field(await env.call("POST", "/archive-watches", wbody({ detectorKind: "tape" })), "VALIDATION_FAILED", "detectorKind", "нет такого вида");
    field(await env.call("POST", "/archive-watches", wbody({ detectorKind: "motion", keep: "hits" })), "VALIDATION_FAILED", "archiveId", "сохранять некуда");
    field(await env.call("POST", "/archive-watches", wbody({ detectorKind: "motion", keep: "hits", archiveId: FX.archives.find((a) => a.id !== free.archiveId && a.kind === "local").id })), "VALIDATION_FAILED", "archiveId", "архив не этой камеры");
    field(await env.call("POST", "/archive-watches", wbody({ detectorKind: "motion", mask: { shape: "rect", points: [[0, 0]] } })), "VALIDATION_FAILED", "mask", "маска");
    field(await env.call("POST", "/archive-watches", wbody({ detectorKind: "motion", alarms: ["нет"] })), "VALIDATION_FAILED", "alarms", "вид события");
    field(await env.call("POST", "/archive-watches", wbody({ deviceId: bare.id, detectorKind: "motion" })), "NOT_SUPPORTED", "deviceId", "нет архива устройства");
    const up = await env.ok("PATCH", `/archive-watches/${w.id}`, { keep: "hits", archiveId: free.archiveId, enabled: false }, v(w));
    assert.eq([up.keep, up.archiveId, up.enabled], ["hits", free.archiveId, false], "правка");
    assert.status(await env.call("PATCH", `/archive-watches/${w.id}`, { deviceId: bare.id }, v(up)), 422, "VALIDATION_FAILED", "камера не меняется");
    assert.status(await env.call("PATCH", `/archive-watches/${w.id}`, { enabled: true }, v(w)), 412, "VERSION_MISMATCH");
    assert.status(await env.call("DELETE", `/archive-watches/${w.id}`), 428, "PRECONDITION_REQUIRED");
    assert.status(await env.call("DELETE", `/archive-watches/${w.id}`, undefined, v(up)), 204);
    assert.ok(!(await env.ok("GET", "/archive-watches")).items.some((x) => x.id === w.id), "снят");
  }, { needs: ["createArchiveWatch", "kind:storage"] });

  test("Обход архива: снята камера — снят и он; снят архив — только ищет", async () => {
    const env = await makeEnv();
    const a = await get(env, watched.archiveId);
    assert.status(await env.call("DELETE", U(a.uid), undefined, v(a)), 204);
    const w = (await env.ok("GET", "/archive-watches")).items[0];
    assert.eq([w.keep, w.archiveId], ["none", null], "сохранять некуда");
    const c = await get(env, watched.deviceId);
    assert.status(await env.call("DELETE", U(c.uid), undefined, v(c)), 204);
    assert.eq((await env.ok("GET", "/archive-watches")).items.length, 0, "обхода нет");
  }, { needs: ["createArchiveWatch", "deleteUnit", "kind:storage"] });

  test("Скан архива: итог приходит по часам, поля задачи, отказы, отмена", async () => {
    const env = await makeEnv();
    const c = FX.devices.find((d) => d.type === "camera" && d.archiveId && d.online);
    const span = { deviceId: c.id, archiveId: c.archiveId, detectorKind: "motion", from: "2026-10-28T10:00:00Z", to: "2026-10-28T12:00:00Z" };
    const x = await env.ok("POST", "/archive-scans", { ...span, params: "p", alarms: ["motion"], labels: ["gpu"], mask: { shape: "rect", points: [[0, 0], [1, 1]] } });
    assert.eq([x.state, x.result, x.params, x.alarms, x.labels, x.mask.shape], ["running", null, "p", ["motion"], ["gpu"], "rect"], "идёт");
    if (env.frozen) {
      const fired = await env.advance(2);
      assert.ok(fired.some((f) => f.kind === "archiveScan" && f.id === x.id), "итог в ответе часов");
    }
    const done = await env.until(async () => {
      const it = (await env.ok("GET", `/archive-scans?deviceId=${c.id}`)).items.find((y) => y.id === x.id);
      return it.state !== "running" && it;
    }, "скан закончился");
    // Итог по форме: на настоящей системе находок столько, сколько в её архиве (запрос ngp 132524Z, п. 2). Нет partial — запись
    // полная. Ровно 12 — формула встроенного сервера: 1 событие на 10 минут
    const { end, asked, covered, events } = done.result;
    assert.eq([done.state, end, asked], ["done", "done", 7200], "итог");
    assert.ok(Number.isInteger(covered) && covered >= 0 && covered <= asked, "covered ≤ asked");
    assert.ok(Number.isInteger(events) && events >= 0, "events ≥ 0");
    if (env.builtin) assert.eq([covered, events], [7200, 12], "встроенный сервер: всё покрыто, 1 событие на 10 минут");
    field(await env.call("POST", "/archive-scans", { ...span, archiveId: FX.archives.find((a) => a.id !== c.archiveId).id }), "VALIDATION_FAILED", "archiveId", "архив не этой камеры");
    field(await env.call("POST", "/archive-scans", { ...span, to: span.from }), "VALIDATION_FAILED", "to", "пустой отрезок");
    field(await env.call("POST", "/archive-scans", { ...span, detectorKind: "tape" }), "VALIDATION_FAILED", "detectorKind", "нет такого вида");
    assert.status(await env.call("DELETE", `/archive-scans/${x.id}`), 204);
    assert.status(await env.call("DELETE", `/archive-scans/${x.id}`), 404, "NOT_FOUND");
  }, { needs: ["kind:camera"] });

  test("Запись камеры w2c: приёмник — PUT /units/{uid}/recording-target, ответ — объект; снять; сервера нет — 422; вид без vms.camera/1 — /kind", async () => {
    const d1 = FX.domains[0];
    const server = FX.servers.find((s) => s.allocated && s.online && s.domainId === d1.id);
    const id = "39999999-0000-4000-8000-000000000000";
    const w2c = { id, type: "camera", parentId: null, domainId: d1.id, name: "Камера w2c", online: true, enabled: true, direct: false, writableFields: ["name", "enabled"], version: "1" };
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.concat(w2c) } });
    const put = (b, uid = id) => env.call("PUT", `${U(uid)}/recording-target`, b);
    const res = await put({ serverId: server.id, copies: [] });
    assert.status(res, 200);
    // Приёмник записи — в status.observed (так его описывает схема вида), сервер — свойство камеры
    const seen = (r) => (r.body.status || {}).observed || {};
    assert.eq([res.body.uid, seen(res).recordingTarget, res.body.properties.serverId], [id, { serverId: server.id, copies: [] }, server.id], "назначено");
    assert.status(await put({ serverId: "20009999-0000-4000-8000-000000000000", copies: [] }), 422, "VALIDATION_FAILED");
    const off = await put({ serverId: null, copies: [] });
    assert.ok(!("recordingTarget" in seen(off)) && !("serverId" in off.body.properties), "снято");
    field(await put({ serverId: server.id, copies: [] }, FX.devices.find((x) => x.type === "det").id), "NOT_SUPPORTED", "/kind", "не камера");
  }, { needs: ["putUnitRecordingTarget"] });

  // Пункт B1 (профиль 1.9): архив тревог оператора — один из архивов записи камеры
  test("Архив тревог alarmArchiveId (профиль 1.9): один из архивов записи камеры, другой — 422; правка архивов, которая снимает его, проходит, и значения нет; без поля — как раньше", async () => {
    const env = await makeEnv();
    const d = FX.devices.find((x) => x.type === "camera" && x.archiveId && (x.extraArchives || []).length);
    let c = await get(env, d.id);
    assert.ok(!("alarmArchiveId" in c.properties), "без поля — тревоги в основной архив");
    const extra = d.extraArchives[0].archiveId;
    const other = FX.archives.find((a) => a.id !== d.archiveId && !d.extraArchives.some((x) => x.archiveId === a.id)).id;
    const no = await env.call("PATCH", U(d.id), { properties: { alarmArchiveId: other } }, v(c));
    field(no, "VALIDATION_FAILED", P("alarmArchiveId"), "архив, куда камера не пишет");
    c = await env.ok("PATCH", U(d.id), { properties: { alarmArchiveId: extra } }, v(c));
    assert.eq(c.properties.alarmArchiveId, extra, "архив тревог — дополнительный архив камеры");
    c = await env.ok("PATCH", U(d.id), { properties: { alarmArchiveId: d.archiveId } }, v(c));
    assert.eq(c.properties.alarmArchiveId, d.archiveId, "или основной");
    c = await env.ok("PATCH", U(d.id), { properties: { alarmArchiveId: extra } }, v(c));
    const rows = d.extraArchives.filter((x) => x.archiveId !== extra).map((x) => JSON.parse(JSON.stringify(x)));
    c = await env.ok("PATCH", U(d.id), { properties: { extraArchives: rows } }, v(c));
    assert.ok(!("alarmArchiveId" in (await get(env, d.id)).properties), "архив сняли с камеры — архива тревог нет, тревоги в основной");
  }, { needs: ["patchUnit", "prop:camera.alarmArchiveId"], since: "1.9" });

  test("Архив тревог alarmArchiveId (профиль 1.9): архив сняли с камеры и вернули — архивом тревог он сам не становится", async () => {
    const env = await makeEnv();
    const d = FX.devices.find((x) => x.type === "camera" && x.archiveId && (x.extraArchives || []).length);
    const extra = d.extraArchives[0].archiveId;
    const all = JSON.parse(JSON.stringify(d.extraArchives));
    let c = await env.ok("PATCH", U(d.id), { properties: { alarmArchiveId: extra } }, v(await get(env, d.id)));
    c = await env.ok("PATCH", U(d.id), { properties: { extraArchives: all.filter((x) => x.archiveId !== extra) } }, v(c));
    c = await env.ok("PATCH", U(d.id), { properties: { extraArchives: all } }, v(c));
    assert.ok((c.properties.extraArchives || []).some((x) => x.archiveId === extra), "архив снова у камеры");
    assert.ok(!("alarmArchiveId" in (await get(env, d.id)).properties), "архива тревог нет, тревоги в основной");
  }, { needs: ["patchUnit", "prop:camera.alarmArchiveId"], since: "1.9" });

  // Проходки архива (0.83.0, запрос владельца 180324Z, ответы mockup и w2c): быстрый скан, сработки, разметка человека
  const scanSpan = (c) => ({ deviceId: c.id, archiveId: c.archiveId, detectorKind: "motion", from: "2026-10-28T10:00:00Z", to: "2026-10-28T12:00:00Z" });
  const scanCam = () => FX.devices.find((d) => d.type === "camera" && d.archiveId && d.online);
  const scanDone = (env, id) => env.until(async () => {
    const it = (await env.list(`/archive-scans?deviceId=${scanCam().id}`)).find((y) => y.id === id);
    return it && it.state !== "running" && it;
  }, "скан закончился");
  test("Скан архива: быстрый режим (0.83.0) — maxEvents, stopReason, recordRejected, снимок settings, продолжение в ту же проходку; отказы", async () => {
    const env = await makeEnv();
    const c = scanCam();
    field(await env.call("POST", "/archive-scans", { ...scanSpan(c), maxEvents: -1 }), "VALIDATION_FAILED", "maxEvents", "предел меньше 0");
    const both = await env.call("POST", "/archive-scans", { ...scanSpan(c), params: "p", settings: { sensitivity: 5 } });
    field(both, "VALIDATION_FAILED", "settings", "settings вместе с params");
    assert.eq(both.body.params.with, "params", "с чем");
    const unk = await env.call("POST", "/archive-scans", { ...scanSpan(c), settings: { нетТакого: 1 } });
    field(unk, "VALIDATION_FAILED", "settings", "свойства нет у вида det");
    assert.eq(unk.body.params.property, "нетТакого", "какое");
    const x = await env.ok("POST", "/archive-scans", { ...scanSpan(c), localOnly: true, maxEvents: 3, recordRejected: true, alarms: [], settings: { sensitivity: 5, showMask: true } });
    assert.eq([x.localOnly, x.maxEvents, x.recordRejected, x.settings.sensitivity], [true, 3, true, 5], "поля быстрого скана");
    assert.ok(typeof x.passId === "string", "у скана проходка");
    const done = await scanDone(env, x.id);
    assert.eq([done.result.stopReason, done.result.events], ["max_events", 3], "остановился на третьей зачтённой");
    assert.ok(done.result.covered < done.result.asked, "covered — до последней зачтённой");
    let ps = await env.ok("GET", `/archive-passes/${x.passId}`);
    assert.eq([ps.source, ps.scanId, ps.state, ps.stopReason, ps.counts.hits, ps.detector.settings.sensitivity], ["scan", x.id, "done", "max_events", 3, 5], "проходка скана");
    const sum = ps.covered.reduce((s, [a, b]) => s + (Date.parse(b) - Date.parse(a)) / 1000, 0);
    assert.eq(sum, ps.coveredSec, "coveredSec — сумма covered");
    const counted = await env.list(`/archive-passes/${ps.id}/hits?counted=true`);
    assert.eq(counted.length, 3, "зачтённых сработок — столько, сколько events");
    assert.ok(counted.every((h) => h.counted && h.at && h.event), "поля сработки");
    if (env.builtin) assert.ok((await env.list(`/archive-passes/${ps.id}/hits?counted=false`)).every((h) => h.vlmVerdict === "rejected"), "отклонённые VLM записаны с вердиктом");
    const more = await env.ok("POST", `/archive-scans/${x.id}/continue`, {});
    assert.eq([more.state, more.maxEvents, more.passId], ["running", 0, x.passId], "продолжение — в ту же проходку");
    const all = await scanDone(env, x.id);
    assert.ok(!all.result.stopReason && all.result.covered === all.result.asked, "досмотрел до конца");
    ps = await env.ok("GET", `/archive-passes/${x.passId}`);
    const again = await env.list(`/archive-passes/${ps.id}/hits?counted=true`);
    assert.eq([again.length, ps.counts.hits], [all.result.events, all.result.events], "сработки — все, без повторов на стыке");
    assert.eq(new Set(again.map((h) => h.id)).size, again.length, "номера не повторяются");
    assert.ok(counted.every((h) => again.some((g) => g.id === h.id)), "прежние сработки на месте");
    field(await env.call("POST", `/archive-scans/${x.id}/continue`, {}), "VALIDATION_FAILED", "stopReason", "дошёл до конца — продолжать нечего");
    if (env.builtin) assert.eq(all.result.events, 12, "встроенный сервер: 1 зачтённая на 10 минут");
  }, { needs: ["createArchiveScan", "getArchivePass", "listArchivePassHits", "continueArchiveScan"] });
  test("Проходки: разметка человека — одна на прогон, отметка заменяет прежнюю, счётчики, выборка, кадры; снятый скан проходку не снимает", async () => {
    const env = await makeEnv();
    const c = scanCam();
    const x = await env.ok("POST", "/archive-scans", { ...scanSpan(c), recordRejected: true, detectorUid: "det-test" });
    await scanDone(env, x.id);
    const base = await env.ok("GET", `/archive-passes/${x.passId}`);
    const hits = await env.list(`/archive-passes/${base.id}/hits`);
    assert.ok(hits.filter((h) => h.counted).length >= 2, "есть что размечать");
    field(await env.call("POST", "/archive-passes", { basedOn: "00000000-0000-4000-8000-000000000000" }), "VALIDATION_FAILED", "basedOn", "нет проходки детектора");
    const hp = await env.ok("POST", "/archive-passes", { basedOn: base.id, name: "Разметка" });
    assert.eq([hp.source, hp.basedOn, hp.state, hp.coveredSec], ["human", base.id, "done", base.coveredSec], "проходка человека");
    const twice = await env.call("POST", "/archive-passes", { basedOn: base.id });
    field(twice, "VALIDATION_FAILED", "basedOn", "вторая разметка того же прогона");
    assert.eq(twice.body.params.id, hp.id, "ссылка на первую");
    assert.ok((await env.list(`/archive-passes?basedOn=${base.id}`)).map((p) => p.id).includes(hp.id), "отбор basedOn");
    assert.ok((await env.list("/archive-passes?detectorUid=det-test")).some((p) => p.id === base.id), "отбор detectorUid");
    const [h1, h2] = hits.filter((h) => h.counted);
    const put = (h, verdict) => env.ok("PUT", `/archive-passes/${hp.id}/verdicts/${h.id}`, { verdict });
    const v1 = await put(h1, "yes");
    assert.eq([v1.hitId, v1.at, v1.counted, v1.verdict], [h1.id, h1.at, true, "yes"], "отметка");
    assert.ok(v1.by && v1.markedAt, "автор и время");
    await put(h2, "no");
    await put(h1, "no");
    const vs = await env.list(`/archive-passes/${hp.id}/verdicts`);
    assert.eq(vs.map((y) => [y.hitId, y.verdict]), [[h1.id, "no"], [h2.id, "no"]], "одна отметка на сработку, новая заменяет прежнюю");
    let now = await env.ok("GET", `/archive-passes/${hp.id}`);
    assert.eq([now.counts.yes, now.counts.no], [0, 2], "счётчики");
    const rej = hits.find((h) => !h.counted);
    if (rej) {
      await put(rej, "yes");
      now = await env.ok("GET", `/archive-passes/${hp.id}`);
      assert.eq([now.counts.yes, now.counts.rejectedYes], [0, 1], "отметка отклонённой VLM — отдельно");
    }
    assert.status(await env.call("DELETE", `/archive-passes/${hp.id}/verdicts/${h2.id}`), 204);
    assert.status(await env.call("DELETE", `/archive-passes/${hp.id}/verdicts/${h2.id}`), 404, "NOT_FOUND");
    assert.eq((await env.ok("GET", `/archive-passes/${hp.id}`)).counts.no, 1, "снята");
    assert.status(await env.call("PUT", `/archive-passes/${hp.id}/verdicts/нет`, { verdict: "yes" }), 404, "NOT_FOUND");
    field(await env.call("PUT", `/archive-passes/${base.id}/verdicts/${h1.id}`, { verdict: "yes" }), "VALIDATION_FAILED", "id", "отметки — только у проходки человека");
    field(await env.call("GET", `/archive-passes/${hp.id}/hits`), "VALIDATION_FAILED", "id", "сработки — у проходки детектора");
    const s1 = await env.list(`/archive-passes/${base.id}/hits?sample=3`);
    const s2 = await env.list(`/archive-passes/${base.id}/hits?sample=3`);
    assert.eq([s1.length, s1.map((h) => h.id)], [3, s2.map((h) => h.id)], "выборка постоянная");
    assert.ok(s1.every((h) => h.counted), "выборка — из зачтённых");
    field(await env.call("GET", `/archive-passes/${base.id}/hits?sample=3&counted=false`), "VALIDATION_FAILED", "sample", "выборка без отборов");
    const fl = await env.ok("POST", `/archive-passes/${hp.id}/frame-links`, { hitIds: [h1.id, h2.id] });
    assert.eq(fl.items.map((y) => y.hitId), [h1.id, h2.id], "ссылки по порядку");
    assert.ok(fl.items.every((y) => (y.url && y.expiresAt) || y.code === "NO_RECORDING"), "ссылка со сроком или «нет записи»");
    field(await env.call("POST", `/archive-passes/${base.id}/frame-links`, { hitIds: ["нет"] }), "VALIDATION_FAILED", "hitIds", "чужая сработка");
    assert.status(await env.call("DELETE", `/archive-scans/${x.id}`), 204);
    const kept = await env.ok("GET", `/archive-passes/${base.id}`);
    assert.eq([kept.scanId, kept.counts.hits], [null, base.counts.hits], "скан убрали — проходка с находками осталась");
    assert.status(await env.call("DELETE", `/archive-passes/${base.id}`), 204);
    assert.status(await env.call("GET", `/archive-passes/${base.id}`), 404, "NOT_FOUND");
    assert.eq((await env.ok("GET", `/archive-passes/${hp.id}`)).counts.no, 1, "разметка осталась с отметками");
  }, { needs: ["createArchiveScan", "createArchivePass", "putArchivePassVerdict", "createArchivePassFrameLinks", "deleteArchivePass"] });

  test("Проходки: новые первыми; между страницами создали новую и удалили старую — строки не теряются и не повторяются", async () => {
    const env = await makeEnv();
    const c = scanCam(), uid = "det-order";
    const scan = async () => {
      const x = await env.ok("POST", "/archive-scans", { ...scanSpan(c), detectorUid: uid });
      await scanDone(env, x.id);
      return x.passId;
    };
    const made = [];
    for (let i = 0; i < 5; i++) made.unshift(await scan());
    const page = (cursor) => env.ok("GET", `/archive-passes?detectorUid=${uid}&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    const ids = (r) => r.items.map((p) => p.id);
    assert.eq(ids(await env.ok("GET", `/archive-passes?detectorUid=${uid}`)), made, "новые первыми");
    const first = await page();
    assert.eq(ids(first), made.slice(0, 2), "первая страница — две новые");
    const late = await scan();
    assert.eq(ids(await page(first.nextCursor)), made.slice(2, 4), "новая проходка страницу не сдвинула");
    assert.status(await env.call("DELETE", `/archive-passes/${made[4]}`), 204);
    assert.eq(ids(await page(first.nextCursor)), made.slice(2, 4), "удаление старой страницу не сдвинуло");
    const human = await env.ok("POST", "/archive-passes", { basedOn: made[3] });
    assert.eq(ids(await env.ok("GET", `/archive-passes?detectorUid=${uid}`)), [human.id, late, ...made.slice(0, 4)], "разметка человека — тоже первой");
  }, { needs: ["createArchiveScan", "createArchivePass", "listArchivePasses", "deleteArchivePass"] });

  test("Проходки: снятие — автор или администратор камеры, идущий скан — 409 BUSY", async () => {
    const env = await makeEnv();
    const x = await env.ok("POST", "/archive-scans", scanSpan(scanCam()));
    const busy = await env.call("DELETE", `/archive-passes/${x.passId}`);
    if (busy.status === 409) assert.eq([busy.body.code, busy.body.params.targetId], ["BUSY", x.id], "скан идёт — какой скан");
    await scanDone(env, x.id);
    const feats = (u) => u.roleIds.concat(...FX.access.groups.filter((g) => g.memberIds.includes(u.id)).map((g) => g.roleIds)).flatMap((id) => { const r = FX.access.roles.find((y) => y.id === id); return r.global.unr ? ["ADMIN"] : r.global.feat; });
    const reader = FX.access.users.find((u) => u.enabled && !feats(u).includes("ADMIN") && !feats(u).includes("DEVICES_SETUP"));
    // Сменить пользователя на том же стенде: служебная операция необязательна (0.80.0)
    if ((await env.call("POST", "/test/act-as", { login: reader.login })).status !== 200) return;
    assert.status(await env.call("DELETE", `/archive-passes/${x.passId}`), 403, "PERMISSION_DENIED", "чужая проходка");
    assert.status(await env.call("DELETE", `/archive-scans/${x.id}`), 403, "PERMISSION_DENIED", "чужой скан");
    const mine = await env.ok("POST", "/archive-scans", scanSpan(scanCam()));
    assert.eq(mine.createdBy, reader.login, "автор");
    await scanDone(env, mine.id);
    assert.status(await env.call("DELETE", `/archive-scans/${mine.id}`), 204, undefined, "свой скан снимает автор");
    assert.status(await env.call("DELETE", `/archive-passes/${mine.passId}`), 204, undefined, "свою проходку — тоже");
  }, { needs: ["createArchiveScan", "deleteArchivePass"] });

  // Шаг 2 проходок (0.84.0): сравнение прогонов, пропуски детектора, перенос разметки, проходки в ходе ассистента.
  // Порог settings.confidence встроенный сервер считает: сработки с уверенностью ниже порога прогон не находит
  // Свойства confidence у вида det нет (набор без него) — второй прогон без порога: сравнение то же, только всё совпадает
  async function scanStrict(env, c) {
    const r = await env.call("POST", "/archive-scans", { ...scanSpan(c), settings: { confidence: 75 } });
    if (r.status === 201) return { x: r.body, thr: true };
    return { x: await env.ok("POST", "/archive-scans", scanSpan(c)), thr: false };
  }
  // Профиль vms.detector/1 1.25: черновик составного детектора проверяют на архиве тем же полем settings
  test("Составной детектор на архиве: settings с правилом (vms.detector/1 1.25) — снимок в скане и в проходке", async () => {
    const env = await makeEnv(), c = scanCam();
    const settings = { detectorKind: "other", analyticsKind: "rulePipeline", confidence: 40, zone: { shape: "rect", points: [[0.1, 0.1], [0.9, 0.9]] },
      pipeline: { prompts: ["person"], attribute: { prompt: "helmet", present: false }, dwellSec: 10 } };
    const x = await env.ok("POST", "/archive-scans", { ...scanSpan(c), localOnly: true, alarms: [], settings });
    assert.eq(x.settings, settings, "снимок в скане");
    assert.eq((await env.ok("GET", `/archive-passes/${x.passId}`)).detector.settings, settings, "снимок в проходке");
  }, { needs: ["createArchiveScan", "getArchivePass", "prop:det.pipeline"], layer: "profile:vms.detector/1", since: "1.25" });

  test("Проходки: сравнение двух прогонов (0.84.0) — общие куски, совпадение ±2 с, отметки разметки в строках; отказы", async () => {
    const env = await makeEnv();
    const c = scanCam();
    const a = await env.ok("POST", "/archive-scans", scanSpan(c));
    const { x: b, thr } = await scanStrict(env, c);
    await scanDone(env, a.id);
    await scanDone(env, b.id);
    const cmp = await env.ok("GET", `/archive-passes/${a.passId}/compare?with=${b.passId}&limit=1000`);
    assert.eq([cmp.id, cmp.with], [a.passId, b.passId], "что с чем");
    const n = cmp.counts;
    assert.eq(cmp.items.length, n.both + n.here + n.there, "строк столько, сколько в счётчиках");
    const hitsA = (await env.list(`/archive-passes/${a.passId}/hits?counted=true`)).map((h) => h.id);
    assert.ok(cmp.items.filter((r) => r.kind !== "there").every((r) => hitsA.includes(r.hitId)), "hitId — сработки этой проходки");
    assert.ok(cmp.items.filter((r) => r.kind === "both").every((r) => r.withHitId && Math.abs(r.dtSec) <= 2), "both — пара не дальше 2 с");
    assert.ok(cmp.items.filter((r) => r.kind === "here").every((r) => !r.withHitId), "here — без пары");
    assert.ok(cmp.commonSec > 0 && cmp.common.length >= 1, "общие куски");
    if (env.builtin) assert.eq([n.both, n.here, n.there], thr ? [6, 6, 0] : [12, 0, 0], "встроенный сервер: порог 75 убирает половину сработок");
    const hp = await env.ok("POST", "/archive-passes", { basedOn: a.passId });
    const here = cmp.items.filter((r) => r.kind === "here");
    for (const r of here.slice(0, 2)) await env.ok("PUT", `/archive-passes/${hp.id}/verdicts/${r.hitId}`, { verdict: "no" });
    const marked = await env.ok("GET", `/archive-passes/${a.passId}/compare?with=${b.passId}&kind=here`);
    assert.ok(marked.items.every((r) => r.kind === "here"), "отбор kind");
    assert.eq([marked.counts.both, marked.counts.hereNo], [n.both, Math.min(2, here.length)], "счётчики — по всем строкам; ложные, которые новый прогон убрал");
    assert.eq(marked.items.filter((r) => r.verdict === "no").length, Math.min(2, here.length), "отметка разметки в строке");
    if (n.both + n.here > 2) {
      const p1 = await env.ok("GET", `/archive-passes/${a.passId}/compare?with=${b.passId}&limit=2`);
      assert.ok(p1.nextCursor && p1.items.length === 2, "страница");
      const p2 = await env.ok("GET", `/archive-passes/${a.passId}/compare?with=${b.passId}&limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`);
      assert.ok(p2.items[0].at >= p1.items[1].at, "вторая страница — дальше по времени");
    }
    field(await env.call("GET", `/archive-passes/${a.passId}/compare?with=${a.passId}`), "VALIDATION_FAILED", "with", "сама с собой");
    field(await env.call("GET", `/archive-passes/${a.passId}/compare?with=${hp.id}`), "VALIDATION_FAILED", "with", "with — разметка");
    field(await env.call("GET", `/archive-passes/${a.passId}/compare?with=00000000-0000-4000-8000-000000000000`), "VALIDATION_FAILED", "with", "нет такой");
    field(await env.call("GET", `/archive-passes/${hp.id}/compare?with=${b.passId}`), "VALIDATION_FAILED", "id", "сравнивают проходки детектора");
  }, { needs: ["createArchiveScan", "compareArchivePasses", "createArchivePass", "putArchivePassVerdict"] });

  test("Проходки: пропуски детектора и перенос разметки на новый прогон (0.84.0) — отметки на совпавшие сработки, найденный пропуск — «да»", async () => {
    const env = await makeEnv();
    const c = scanCam();
    const { x: old, thr } = await scanStrict(env, c);
    await scanDone(env, old.id);
    const ho = await env.ok("POST", "/archive-passes", { basedOn: old.passId, name: "Порог 75" });
    const oh = await env.list(`/archive-passes/${old.passId}/hits?counted=true`);
    assert.ok(oh.length >= 2, "есть что размечать");
    await env.ok("PUT", `/archive-passes/${ho.id}/verdicts/${oh[0].id}`, { verdict: "yes", note: "без каски" });
    await env.ok("PUT", `/archive-passes/${ho.id}/verdicts/${oh[1].id}`, { verdict: "no" });
    // Пропуск — первая сработка прогона без порога (10:05, рамка как у неё); без порога там уже сработка — пропуск между ними
    const miss = { at: thr ? "2026-10-28T10:05:00Z" : "2026-10-28T10:30:00Z", label: "person", bbox: [0.1, 0.2, 0.3, 0.7], note: "детектор не увидел" };
    field(await env.call("POST", `/archive-passes/${ho.id}/misses`, { at: "2026-10-28T13:00:00Z" }), "VALIDATION_FAILED", "at", "вне просмотренного");
    field(await env.call("POST", `/archive-passes/${ho.id}/misses`, { at: miss.at, to: "2026-10-28T10:00:00Z" }), "VALIDATION_FAILED", "to", "конец раньше начала");
    field(await env.call("POST", `/archive-passes/${old.passId}/misses`, miss), "VALIDATION_FAILED", "id", "пропуски — у разметки");
    const extra = await env.ok("POST", `/archive-passes/${ho.id}/misses`, { at: "2026-10-28T11:59:00Z" });
    assert.status(await env.call("DELETE", `/archive-passes/${ho.id}/misses/${extra.id}`), 204);
    assert.status(await env.call("DELETE", `/archive-passes/${ho.id}/misses/${extra.id}`), 404, "NOT_FOUND");
    const m = await env.ok("POST", `/archive-passes/${ho.id}/misses`, miss);
    assert.eq([m.at, m.label, m.note, !!m.by, !!m.markedAt], [miss.at, "person", miss.note, true, true], "пропуск");
    assert.eq((await env.list(`/archive-passes/${ho.id}/misses`)).map((x) => x.id), [m.id], "список пропусков");
    assert.eq((await env.ok("GET", `/archive-passes/${ho.id}`)).counts.missed, 1, "счётчик пропусков");
    const neu = await env.ok("POST", "/archive-scans", scanSpan(c));
    await scanDone(env, neu.id);
    field(await env.call("POST", "/archive-passes", { basedOn: neu.passId, carryFrom: old.passId }), "VALIDATION_FAILED", "carryFrom", "переносят разметку, а не прогон");
    const hn = await env.ok("POST", "/archive-passes", { basedOn: neu.passId, carryFrom: ho.id });
    assert.eq(hn.carryFrom, ho.id, "откуда перенесено");
    const vs = await env.list(`/archive-passes/${hn.id}/verdicts`);
    const nh = await env.list(`/archive-passes/${neu.passId}/hits?counted=true`);
    assert.ok(vs.length >= 1 && vs.every((v) => v.carried && nh.some((h) => h.id === v.hitId)), "перенесены на сработки нового прогона");
    const kept = vs.find((v) => v.note === "без каски");
    assert.ok(kept && kept.verdict === "yes" && kept.markedAt, "отметка с прежней заметкой и временем");
    const left = await env.list(`/archive-passes/${hn.id}/misses`);
    const found = vs.find((v) => v.note === miss.note);
    assert.ok(found ? found.verdict === "yes" && left.length === 0 : left.length === 1 && left[0].carried, "пропуск: новый прогон нашёл — «да», нет — пропуск перенесён");
    if (env.builtin && thr) assert.eq([vs.length, (await env.ok("GET", `/archive-passes/${hn.id}`)).counts.carried, !!found], [3, 3, true], "встроенный сервер: две отметки и найденный пропуск");
    const re = await env.ok("PUT", `/archive-passes/${hn.id}/verdicts/${vs[0].hitId}`, { verdict: "skip" });
    assert.ok(!re.carried, "новая отметка — уже не перенесённая");
    assert.status(await env.call("DELETE", `/archive-passes/${ho.id}`), 204);
    assert.status(await env.call("GET", `/archive-passes/${ho.id}/misses`), 404, "NOT_FOUND");
  }, { needs: ["createArchiveScan", "createArchivePass", "putArchivePassVerdict", "createArchivePassMiss", "deleteArchivePassMiss"] });

  test("Проходки в ходе ассистента (0.84.0, П-К7): passIds — номера, служба читает сама; отказы", async () => {
    const env = await makeEnv();
    const x = await env.ok("POST", "/archive-scans", scanSpan(scanCam()));
    await scanDone(env, x.id);
    const hp = await env.ok("POST", "/archive-passes", { basedOn: x.passId });
    const got = await env.stream("/assist/turns", { text: "уточни правило: много ложных", passIds: [x.passId, hp.id] });
    const end = got[got.length - 1];
    assert.ok(["answer", "plan", "question", "refused"].includes(end.type), "ход закончился ответом");
    if (env.builtin) assert.ok(/сработ/.test(end.text) && /Разметка/.test(end.text), "встроенный сервер: сводка прогона и разметки");
    field(await env.call("POST", "/assist/turns", { text: "уточни", passIds: ["00000000-0000-4000-8000-000000000000"] }), "VALIDATION_FAILED", "passIds", "нет такой проходки");
    field(await env.call("POST", "/assist/turns", { text: "уточни", passIds: Array(11).fill(x.passId) }), "VALIDATION_FAILED", "passIds", "больше 10");
  }, { needs: ["createArchiveScan", "createArchivePass", "assistTurn"] });

  ApiTest.loaded("api-archive.js");
})();
