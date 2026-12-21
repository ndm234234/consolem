/* Тесты API: хранилища и тома. Пути ядра (/units): смысл — хуки профилей vms.archive/1 и vms.volume/1. */
(() => {
  ApiTest.fileLayer("profile:vms.archive/1");
  const { makeEnv, assert, key, FX } = ApiTest;
  // Слой теста по началу имени; остальные тесты файла идут в слое файла
  const test = ApiTest.prefixLayers([
    ["Том:", "profile:vms.volume/1"],
    ["Том только", "profile:vms.volume/1"],
    ["Том во время", "profile:vms.volume/1"],
    ["Встроенное хранилище", "profile:vms.edge/1"],
    ["Хранилища сервера", "profile:vms.server/1"],
  ]);
  const GB = 1024 ** 3;
  const v = (rec) => ({ "If-Match": `"${rec.version}"` });
  const U = (uid) => `/units/${uid}`;
  // Версия записи набора — из API перед правкой и удалением (у чужой системы версия своя); v — для записей, прочитанных из API
  const cur = async (env, rec) => ({ "If-Match": await env.etag(U(rec.uid || rec.id)) });
  // Версии — из API перед операцией, а не из набора: у чужой системы версия своя и непрозрачная
  const vers = async (env, ids) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, (await env.ok("GET", U(id))).version])));
  // Свободный диск сервера: на нём нет томов локальных хранилищ этого сервера
  const usedDisks = (sid) =>
    new Set(FX.volumes.filter((x) => FX.archives.some((a) => a.id === x.archiveId && a.kind === "local" && a.serverId === sid)).map((x) => x.disk));
  // Сервер, у которого свободных дисков хватит на три тома
  const srv = FX.servers.find((s) => s.allocated && s.online && s.disks.filter((d) => !d.system && !usedDisks(s.id).has(d.disk)).length >= 3);
  const freeDisks = !srv ? [] : srv.disks.filter((d) => !d.system && !usedDisks(srv.id).has(d.disk)).map((d) => d.disk);
  const localArch = srv && FX.archives.find((a) => a.kind === "local" && a.serverId === srv.id) || null;
  const offlineArch = FX.archives.find((a) => a.serverId && !FX.servers.find((s) => s.id === a.serverId).online);
  const otherDomain = srv && FX.domains.find((d) => d.id !== srv.domainId);
  // Шифрование — необязательная возможность: без неё хранилища создаются нешифрованными
  const enc = () => ApiTest.can("feature:archiveEncryption");
  // Том строкой UnitCreate: под хранилищем той же строки или под parentId
  const vol = (disk, over, props) => Object.assign({ kind: "volume", name: disk, properties: Object.assign({ disk, sizeBytes: GB, mode: "dir" }, props) }, over);
  // Локальное хранилище на сервере srv с первым томом — дочерним той же строки
  const local = (props, first, over) => Object.assign({ kind: "archive.local", parentId: srv.id, name: "Хранилище — тест",
    properties: Object.assign({ storage: "object", encrypted: enc(), retentionDays: 14, provider: null }, props),
    children: [first || vol(freeDisks[0], { name: `${freeDisks[0]}\\AxxonArchive\\Тест` }, { sizeBytes: 500 * GB, dir: `${freeDisks[0]}\\AxxonArchive\\Тест` })] }, over);
  const cloud = (first) => ({ kind: "archive.cloud", domainId: FX.domains[0].id, name: "Облако", properties: { storage: "block", encrypted: enc(), retentionDays: 30, provider: "s3" },
    children: [first || { kind: "volume", name: "s3://b/v", properties: { disk: "s3", sizeBytes: 10240 * GB, bucket: "b", region: "eu-central-1", path: "v", keyId: "AKIA", secret: "s" } }] });
  const create = (env, ...items) => env.ok("POST", "/units", { idempotencyKey: key(), items });
  async function made(env, spec) {
    const res = await create(env, spec);
    assert.eq(res.failed.map((x) => [x.code, x.field]), [], `создан ${spec.kind}`);
    return res.done[0].units;
  }
  const refused = async (env, spec) => (await create(env, spec)).failed.map((x) => [x.code, x.field]);

  test("Хранилище: создать локальное с первым томом — 200, оба в списках", async () => {
    const env = await makeEnv();
    const [archive, volume] = await made(env, local());
    assert.eq([archive.kind, archive.properties.storage, archive.properties.encrypted, archive.parentId, volume.parentId, volume.properties.state, volume.status.observed.usedPercent],
      ["archive.local", "object", enc(), srv.id, archive.uid, "ready", 0], "объекты");
    assert.ok((await env.list(`/units?kind=archive.local&parentId=${srv.id}`)).some((a) => a.uid === archive.uid), "хранилище в списке");
    assert.eq((await env.ok("GET", U(volume.uid))).parentId, archive.uid, "том под хранилищем");
  }, { needs: ["createUnits", "implements:vms.archive/1", "implements:vms.volume/1"] });

  test("Хранилище: блочное не шифруется; бакет — всегда объектное; раздел целиком — неотформатирован", async () => {
    const env = await makeEnv();
    const [block, part] = await made(env, local({ storage: "block" }, vol(freeDisks[0], {}, { sizeBytes: 4096 * GB, mode: "part" })));
    assert.eq([block.properties.encrypted, part.properties.state], [false, "unfmt"], "блочное, раздел");
    const [bucket, first] = await made(env, cloud());
    assert.eq([bucket.properties.storage, bucket.properties.encrypted, first.secrets && first.secrets.secret, "secret" in first.properties], ["object", enc(), true, false], "облачное, секрет скрыт");
  }, { needs: ["createUnits", "kind:archive.cloud"] });

  test("Хранилище: отказы — нет имени, домен не сервера, локальное без сервера, облако без бакета, чужой диск", async () => {
    const env = await makeEnv();
    assert.eq(await refused(env, local({}, null, { name: " " })), [["NAME_REQUIRED", "/name"]], "без имени");
    if (otherDomain) assert.eq(await refused(env, local({}, null, { domainId: otherDomain.id })), [["VALIDATION_FAILED", "/domainId"]], "домен не тот, что у сервера");
    assert.eq(await refused(env, local({}, null, { parentId: null, domainId: FX.domains[0].id })), [["PARENT_MISMATCH", "/parentId"]], "локальное — на сервере");
    assert.eq(await refused(env, cloud({ kind: "volume", name: "x", properties: { disk: "s3", sizeBytes: GB } })), [["VALIDATION_FAILED", "/children/0/properties/bucket"]], "без бакета");
    assert.eq(await refused(env, local({}, vol("Z:"))), [["VALIDATION_FAILED", "/children/0/properties/disk"]], "нет такого диска");
    assert.eq(await refused(env, local({}, null, { parentId: "20009999-0000-4000-8000-000000000000" })), [["VALIDATION_FAILED", "/parentId"]], "сервера нет");
  }, { needs: ["createUnits", "kind:archive.cloud"] });

  test("Том только с новым хранилищем (createParents пуст): хранилище с первым томом создаётся, том под существующим — NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/volume");
    if ((kind.createParents || []).length) return "тома у этой системы заводятся и под существующим хранилищем";
    // create у тома может быть снят (профиль «один домен»): первый том всё равно идёт дочерней строкой хранилища
    const [archive, first] = await made(env, local());
    assert.eq([archive.kind, first.kind, first.parentId], ["archive.local", "volume", archive.uid], "хранилище с первым томом");
    assert.eq(await refused(env, vol(freeDisks[1], { parentId: archive.uid })), [["NOT_SUPPORTED", "/kind"]], "том под существующим хранилищем");
    const step = await env.runOperation({ idempotencyKey: key(), items: [{ uid: archive.uid, createUnit: vol(freeDisks[1]) }], expectedVersions: {} });
    assert.eq(step.items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "шаг createUnit — тоже");
  }, { needs: ["createUnits", "getKind", "createOperation", "implements:vms.volume/1"] });

  test("Том: добавить на свободный диск; тот же диск в этом хранилище и раздел на занятом диске — DISK_TAKEN", async () => {
    const env = await makeEnv();
    const [archive] = await made(env, local());
    const second = freeDisks[1];
    await made(env, vol(second, { parentId: archive.uid }, { sizeBytes: 500 * GB, dir: `${second}\\A` }));
    assert.eq(await refused(env, vol(second, { parentId: archive.uid })), [["DISK_TAKEN", "/properties/disk"]], "тот же диск");
    const [other] = await made(env, local({}, vol(freeDisks[2]), { name: "Второе" }));
    assert.eq(await refused(env, vol(second, { parentId: other.uid }, { mode: "part" })), [["DISK_TAKEN", "/properties/disk"]], "раздел на диске с томами");
    assert.eq(await refused(env, vol("x", { parentId: "20009999-0000-4000-8000-000000000000" })), [["VALIDATION_FAILED", "/parentId"]], "хранилища нет");
  }, { needs: ["createUnits", "under:volume"] });

  test("Новое хранилище с двумя томами на одном диске одной строкой — DISK_TAKEN у второго тома, ничего не создано", async () => {
    const env = await makeEnv();
    const d = freeDisks[0];
    const two = local({}, vol(d, { name: `${d}\\A` }, { sizeBytes: GB, dir: `${d}\\A` }));
    two.children.push(vol(d, { name: `${d}\\B` }, { sizeBytes: GB, dir: `${d}\\B` }));
    assert.eq(await refused(env, two), [["DISK_TAKEN", "/children/1/properties/disk"]], "второй том на том же диске");
    two.children[1] = vol(freeDisks[1], { name: `${freeDisks[1]}\\B` }, { sizeBytes: GB, dir: `${freeDisks[1]}\\B` });
    const [archive, a, b] = await made(env, two);
    assert.eq([a.parentId, b.parentId, a.properties.disk, b.properties.disk], [archive.uid, archive.uid, d, freeDisks[1]], "разные диски — создано");
  }, { needs: ["createUnits", "implements:vms.archive/1", "implements:vms.volume/1"] });

  test("Хранилище и том: PATCH с версией; пароль NAS — только запись", async () => {
    const env = await makeEnv();
    const a = FX.archives.find((x) => x.kind === "network");
    const res = await env.call("PATCH", U(a.id), { name: "NAS — главный", properties: { retentionDays: 90 } }, await cur(env, a));
    assert.status(res, 200);
    assert.eq([res.body.name, res.body.properties.retentionDays], ["NAS — главный", 90], "хранилище");
    assert.ok(res.body.version !== a.version, "версия изменилась");
    assert.status(await env.call("PATCH", U(a.id), { kind: "archive.local" }, { "If-Match": res.headers.etag }), 422, "VALIDATION_FAILED", "вид не меняют");
    const vl = FX.volumes.find((x) => x.archiveId === a.id);
    const pv = await env.ok("PATCH", U(vl.id), { properties: { login: "VMS\\svc2", password: "p@ss", sizeBytes: 2048 * GB, confirmShrinkBytes: 2048 * GB } }, await cur(env, vl));
    assert.eq([pv.properties.login, pv.secrets.password, "password" in pv.properties, pv.properties.sizeBytes, "confirmShrinkBytes" in pv.properties], ["VMS\\svc2", true, false, 2048 * GB, false], "том; подтверждение не хранится");
    assert.status(await env.call("PATCH", U(vl.id), { properties: { state: "ready" } }, { "If-Match": `"${pv.version}"` }), 422, "VALIDATION_FAILED", "состояние — только «Форматировать»");
    assert.status(await env.call("PATCH", U(vl.id), { name: "x" }), 428, "PRECONDITION_REQUIRED");
  }, { needs: ["patchUnit", "implements:vms.archive/1", "implements:vms.volume/1"] });

  test("Том: форматировать (команда format) — сразу format, через 1,5 с ready и 0%; повторно во время — 409", async () => {
    const env = await makeEnv();
    const vl = FX.volumes.find((x) => x.usedPercent > 0);
    const res = await env.call("POST", `${U(vl.id)}/actions/format`, {});
    assert.status(res, 202);
    assert.eq((await env.ok("GET", U(vl.id))).properties.state, "format", "начато");
    assert.status(await env.call("POST", `${U(vl.id)}/actions/format`, {}), 409, "BUSY");
    if (env.frozen) {
      const fired = await env.advance(2);
      assert.ok(fired.some((f) => f.kind === "volume" && f.id === vl.id), "в ответе часов — форматирование завершилось");
    }
    const done = await env.until(async () => {
      const x = await env.ok("GET", U(vl.id));
      return x.properties.state === "ready" && x;
    }, "форматирование закончилось");
    assert.eq([done.properties.state, done.status.observed.usedPercent], ["ready", 0], "готов, пуст");
    assert.eq((await env.finished(res.body.id)).items.map((x) => x.state), ["ok"], "операция команды закончилась");
  }, { needs: ["runUnitAction", "implements:vms.volume/1"] });

  test("Том: удалить — 204, его нет; хранилище остаётся", async () => {
    const env = await makeEnv();
    const vl = FX.volumes[0];
    assert.status(await env.call("DELETE", U(vl.id), undefined, await cur(env, vl)), 204);
    assert.status(await env.call("GET", U(vl.id)), 404, "NOT_FOUND");
    assert.status(await env.call("GET", U(vl.archiveId)), 200, null, "хранилище на месте");
  }, { needs: ["deleteUnit", "cap:volume:delete"] });

  // Консоль другого администратора перечитывает только ветки из tree.changed: чего сервер не назвал, то у него на экране прежнее
  test("Том: удалили — tree.changed называет его хранилище", async () => {
    const env = await makeEnv();
    const vl = FX.volumes.find((x) => FX.volumes.some((y) => y !== x && y.archiveId === x.archiveId));
    if (!vl) return ApiTest.skip("нет хранилища с двумя томами");
    const h = await cur(env, vl);
    await env.treeTold([vl.archiveId], async () => assert.status(await env.call("DELETE", U(vl.id), undefined, h), 204));
  }, { needs: ["deleteUnit", "cap:volume:delete", "listKinds", "getTreeChildren"] });

  test("Хранилище: удалили — tree.changed называет место, где оно стояло: сервер или домен", async () => {
    const env = await makeEnv();
    const own = localArch || FX.archives.find((x) => x.serverId);
    const h = await cur(env, own);
    await env.treeTold([own.serverId], async () => assert.status(await env.call("DELETE", U(own.id), undefined, h), 204));
    // Сетевое — группой: у /objects/delete тот же смысл, что у DELETE
    const net = FX.archives.find((x) => !x.serverId);
    if (!net || !ApiTest.can("deleteObjects")) return;
    const { domainId, version } = await env.ok("GET", U(net.id));
    await env.treeTold([domainId], async () => {
      const res = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: net.id, version }] });
      assert.eq(res.done, [net.id], "сетевое удалено");
    });
  }, { needs: ["deleteUnit", "implements:vms.archive/1", "listKinds", "getTreeChildren"] });

  test("Хранилище: удалить — тома удалены, камеры остаются: основным — следующее, без него запись выключена", async () => {
    const env = await makeEnv();
    const a = localArch || FX.archives.find((x) => x.serverId);
    const other = FX.archives.find((x) => x.id !== a.id);
    const cams = FX.devices.filter((d) => d.type === "camera" && d.archiveId === a.id);
    assert.ok(cams.length >= 2, `камер, которые пишут в «${a.name}»: ${cams.length}`);
    await env.ok("PATCH", U(cams[0].id), { properties: { preRecordSec: 5, extraArchives: [{ archiveId: other.id, recordMode: "motion", stream: "sub", preRecordSec: 12 }] } }, await cur(env, cams[0]));
    assert.status(await env.call("DELETE", U(a.id), undefined, await cur(env, a)), 204);
    const [c0, c1] = await Promise.all([cams[0], cams[1]].map((c) => env.ok("GET", U(c.id)).then((u) => u.properties)));
    assert.eq([c0.archiveId, c0.recordMode, c0.stream, c0.extraArchives], [other.id, "motion", "sub", []], "следующее стало основным");
    assert.eq(c0.preRecordSec, 12, "своя предзапись строки (0.7.0) перешла к камере");
    assert.eq([c1.archiveId == null, c1.recordMode], [true, "none"], "без хранилищ — не пишет");
    assert.eq((await env.list(`/units?parentId=${a.id}`)).length, 0, "томов нет");
    assert.eq((await env.list("/units?kind=camera")).length, FX.devices.filter((d) => d.type === "camera").length, "камеры на месте");
  }, { needs: ["deleteUnit", "patchUnit", "implements:vms.archive/1"] });

  test("Проверка подключения (команда check): NAS без пользователя и облако без бакета — не подключились", async () => {
    const env = await makeEnv();
    const nasArch = FX.archives.find((x) => x.kind === "network");
    const check = (uid, params) => env.ok("POST", `${U(uid)}/actions/check`, { params }).then((r) => r.result);
    const nas = { name: "\\\\nas\\v", disk: "\\\\nas\\v", sizeBytes: GB };
    assert.eq(await check(nasArch.id, { volume: { ...nas, login: "svc" } }), { ok: true, code: null }, "NAS");
    assert.eq(await check(nasArch.id, { provider: null, volume: nas }), { ok: false, code: "CONNECTION_FAILED" }, "NAS без пользователя");
    if (ApiTest.can("kind:archive.cloud")) {
      const [bucket] = await made(env, cloud());
      assert.eq((await check(bucket.uid, { provider: "s3", volume: { name: "x", disk: "s3", sizeBytes: GB } })).ok, false, "бакета нет");
    }
    assert.status(await env.call("POST", `${U(localArch.id)}/actions/check`, { params: { volume: nas } }), 404, "NOT_FOUND", "у локального проверки нет");
  }, { needs: ["runUnitAction", "implements:vms.archive/1"] });

  test("Операция: план карточек хранилища и тома; хранилище сервера без связи — fail SERVER_OFFLINE", async () => {
    const env = await makeEnv();
    const a = FX.archives.find((x) => x.kind === "network");
    const vl = FX.volumes.find((x) => x.archiveId === a.id);
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      { uid: a.id, patch: { properties: { retentionDays: 120 } } },
      { uid: vl.id, patch: { properties: { sizeBytes: 100 * GB, confirmShrinkBytes: 100 * GB } } },
      { uid: offlineArch.id, patch: { properties: { retentionDays: 1 } } },
    ], expectedVersions: await vers(env, [a.id, vl.id, offlineArch.id]) });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null], ["ok", null], ["fail", "SERVER_OFFLINE"]], "по шагам");
    assert.eq((await env.ok("GET", U(vl.id))).properties.sizeBytes, 100 * GB, "том изменён");
  }, { needs: ["createOperation", "implements:vms.archive/1"] });

  test("Хранилище: удалить путём ядра — replicaFrom (onDelete: keep) остаётся, запись ждёт: waiting, SOURCE_GONE; удаление назад не вернуть", async () => {
    const env = await makeEnv();
    const cam = FX.devices.find((d) => d.type === "camera" && (d.extraArchives || []).some((x) => x.replicaFrom === d.archiveId));
    if (!cam) return "в наборе нет камеры, которая забирает из своего основного хранилища";
    const a = FX.archives.find((x) => x.id === cam.archiveId);
    const kind = await env.ok("GET", "/kinds/camera");
    assert.eq(kind.schema.properties.replicaFrom["x-ref"].onDelete, "keep", "у replicaFrom камеры — onDelete: keep");
    assert.status(await env.call("DELETE", U(a.id), undefined, await cur(env, a)), 204);
    const p = (await env.ok("GET", U(cam.id))).properties;
    assert.ok(p.archiveId !== a.id, "основное — следующее (хук хранилища)");
    assert.ok(p.replicaFrom === a.id || (p.extraArchives || []).some((x) => x.replicaFrom === a.id), "ссылка на снятый источник осталась");
    // Состояние записи считает профиль камеры: что система говорит о записи — status.observed
    const seen = (await env.ok("GET", U(cam.id))).status.observed || {};
    assert.eq([seen.recordState, /Источник снят/.test(seen.recordReason || "")], ["waiting", true], "запись ждёт, причина словами");
    const back = await undo(env, await top(env));
    assert.eq(back.items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "хранилище не возвращается");
  }, { needs: ["deleteUnit", "revertOperation", "implements:vms.archive/1"] });

  test("Хранилище: удалить путём ядра — ссылка без keep (onDelete по умолчанию — clear) снимается", async () => {
    const env = await makeEnv();
    // Вид без профиля со ссылкой на хранилище: хук хранилища про неё не знает, снимает общая очистка
    const desc = await env.ok("GET", "/kinds/test.unknown");
    desc.schema.properties.store = { type: ["string", "null"], "x-ref": { implements: ["vms.archive/1"] }, "x-label": { key: "test.store", text: "Хранилище", lang: "ru" } };
    assert.status(await env.call("PUT", "/test/kinds/test.unknown", desc), 200, null, "поле-ссылка добавлено");
    const a = FX.archives.find((x) => x.kind === "network");
    const t = (await env.list("/units?kind=test.unknown"))[0];
    const set = await env.ok("PATCH", U(t.uid), { properties: { store: a.id } }, { "If-Match": `"${t.version}"` });
    assert.eq(set.properties.store, a.id, "ссылается на хранилище");
    assert.status(await env.call("DELETE", U(a.id), undefined, await cur(env, a)), 204);
    const after = await env.ok("GET", U(t.uid));
    assert.eq([after.properties.store, after.version !== set.version], [null, true], "ссылка снята, версия изменилась");
  }, { needs: ["deleteUnit", "kind:test.unknown"] });

  test("Удаление хранилища путём ядра: entity.deleted несёт вид хранилища (archive.network), а не archive", async () => {
    const env = await makeEnv();
    const a = FX.archives.find((x) => x.kind === "network");
    const u = await env.ok("GET", U(a.id));
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => seen.push(m), [u.domainId]);
    await ApiTest.settle();
    assert.status(await env.call("DELETE", U(a.id), undefined, v(u)), 204);
    await ApiTest.settle();
    stop();
    const gone = seen.filter((m) => m.type === "entity.deleted" && m.entityId === a.id);
    assert.eq(gone.map((m) => m.kind), [u.kind], "вид в событии");
    assert.eq(u.kind, "archive.network", "вид хранилища");
  }, { needs: ["deleteUnit", "kind:archive.network"] });

  test("Том во время format — как в базе: не занят, правится и удаляется (DELETE, /objects/delete, шаг delete); повторный format — 409 BUSY", async () => {
    const env = await makeEnv();
    const vols = FX.volumes.filter((x) => x.usedPercent > 0).slice(0, 3);
    for (const vl of vols) await env.ok("POST", `${U(vl.id)}/actions/format`, {});
    const [a, b, c] = await Promise.all(vols.map((vl) => env.ok("GET", U(vl.id))));
    assert.eq([a, b, c].map((x) => x.properties.state), ["format", "format", "format"], "форматируются");
    assert.status(await env.call("POST", `${U(a.uid)}/actions/format`, {}), 409, "BUSY", "повторный format");
    // Правка во время форматирования — как PATCH /volumes базы: проходит
    const renamed = await env.call("PATCH", U(a.uid), { name: "Том — во время format" }, v(a));
    assert.status(renamed, 200, null, "PATCH во время format");
    assert.eq(renamed.body.properties.state, "format", "форматирование идёт дальше");
    assert.status(await env.call("DELETE", U(a.uid), undefined, { "If-Match": renamed.headers.etag }), 204, null, "DELETE /units/{uid}");
    const res = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: b.uid, version: b.version }] });
    assert.eq([res.done, res.failed], [[b.uid], []], "/objects/delete");
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: c.uid, delete: true }], expectedVersions: { [c.uid]: c.version } });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null]], "шаг delete");
    await env.advance(2);
    for (const vl of vols) assert.status(await env.call("GET", U(vl.id)), 404, "NOT_FOUND", "тома нет");
  }, { needs: ["runUnitAction", "deleteUnit", "deleteObjects", "createOperation", "clock", "cap:volume:delete"] });

  test("Том: format шагом групповой операции — шаг ok, том сразу format, по часам — ready", async () => {
    const env = await makeEnv();
    const vl = FX.volumes.find((x) => x.usedPercent > 0);
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: vl.id, action: "format" }], expectedVersions: {} });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null]], "шаг выполнен, не BUSY");
    assert.eq((await env.ok("GET", U(vl.id))).properties.state, "format", "форматируется");
    const done = await env.until(async () => {
      const x = await env.ok("GET", U(vl.id));
      return x.properties.state === "ready" && x;
    }, "форматирование закончилось");
    assert.eq(done.status.observed.usedPercent, 0, "пуст");
  }, { needs: ["createOperation", "implements:vms.volume/1"] });

  // Откат: правки хранилищ и томов — в той же стопке, что правки устройств
  const undo = async (env, op) => env.finished((await env.ok("POST", `/operations/${op.id}/revert`)).id);
  // Верхняя в стопке: самая новая строка списка может быть сам откат
  const top = async (env) => (await env.ok("GET", "/operations")).items.find((x) => x.revertible);

  test("Откат: правка хранилища и имени тома — одиночные операции, значения возвращаются", async () => {
    const env = await makeEnv();
    const a = FX.archives.find((x) => x.kind === "network");
    const vl = FX.volumes.find((x) => x.archiveId === a.id);
    await env.ok("PATCH", U(a.id), { properties: { retentionDays: 90 } }, await cur(env, a));
    const opA = await top(env);
    assert.eq([opA.single, opA.revertible, opA.items[0].targetId], [true, true, a.id], "правка хранилища — в стопке");
    await env.ok("PATCH", U(vl.id), { name: "Том — другое имя" }, await cur(env, vl));
    const opV = await top(env);
    assert.eq([opV.single, opV.items[0].targetId], [true, vl.id], "правка тома — в стопке");
    assert.eq((await undo(env, opV)).ok, 1, "имя тома возвращено");
    assert.eq((await env.ok("GET", U(vl.id))).name, vl.name, "имя как было");
    assert.eq((await undo(env, opA)).ok, 1, "срок возвращён");
    assert.eq((await env.ok("GET", U(a.id))).properties.retentionDays, a.retentionDays, "срок как был");
  }, { needs: ["patchUnit", "revertOperation"] });

  test("Откат: адрес и размер тома — шаг fail NOT_SUPPORTED; прочие шаги той же операции идут", async () => {
    const env = await makeEnv();
    const a = FX.archives.find((x) => x.kind === "network");
    const vl = FX.volumes.find((x) => x.archiveId === a.id);
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      { uid: a.id, patch: { properties: { retentionDays: 120 } } },
      { uid: vl.id, patch: { properties: { disk: "\\\\nas99\\vms" } } },
      { uid: vl.id, patch: { properties: { login: "VMS\\svc9" } } },
    ], expectedVersions: await vers(env, [a.id, vl.id]) });
    assert.eq(op.items.map((x) => x.state), ["ok", "ok", "ok"], "выполнено");
    const back = await undo(env, op);
    assert.eq(back.items.map((x) => [x.state, x.code]), [["ok", null], ["fail", "NOT_SUPPORTED"], ["ok", null]], "по шагам, назад");
    const now = await env.ok("GET", U(vl.id));
    assert.eq([now.properties.disk, now.properties.login], ["\\\\nas99\\vms", vl.login], "адрес остался, логин вернулся");
    assert.eq((await env.ok("GET", U(a.id))).properties.retentionDays, a.retentionDays, "срок вернулся");
    const big = await env.ok("PATCH", U(vl.id), { properties: { sizeBytes: now.properties.sizeBytes + GB } }, { "If-Match": `"${now.version}"` });
    const size = await undo(env, await top(env));
    assert.eq(size.items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "размер не возвращается");
    assert.eq((await env.ok("GET", U(vl.id))).properties.sizeBytes, big.properties.sizeBytes, "размер остался");
  }, { needs: ["createOperation", "revertOperation"] });

  test("Откат: созданное хранилище и том снимаются; с записью камеры или изменённое — NOT_SUPPORTED", async () => {
    const env = await makeEnv();
    const [archive, first] = await made(env, local());
    const [added] = await made(env, vol(freeDisks[1], { parentId: archive.uid }, { dir: `${freeDisks[1]}\\A` }));
    assert.eq((await undo(env, await top(env))).ok, 1, "том снят");
    assert.status(await env.call("GET", U(added.uid)), 404, "NOT_FOUND", "тома нет");
    assert.eq((await undo(env, await top(env))).ok, 1, "хранилище снято");
    assert.status(await env.call("GET", U(archive.uid)), 404, "NOT_FOUND", "хранилища нет");
    assert.status(await env.call("GET", U(first.uid)), 404, "NOT_FOUND", "и его первого тома");
    // Хранилище, в которое уже пишет камера, откат не снимает: привязка не откатилась — шаг менял пароль
    const [second] = await made(env, local({}, null, { name: "С камерой" }));
    const create = await top(env);
    const cam = FX.devices.find((d) => d.type === "camera" && !d.archiveId && !d.parentId);
    await env.ok("PATCH", U(cam.id), { properties: { archiveId: second.uid, recordMode: "always", password: "новый" } }, await cur(env, cam));
    assert.eq((await undo(env, await top(env))).items.map((x) => x.code), ["NOT_SUPPORTED"], "пароль не возвращается");
    assert.eq((await undo(env, create)).items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "камера всё ещё пишет туда");
    assert.status(await env.call("GET", U(second.uid)), 200, null, "хранилище на месте");
    // Созданное меняли: откат правки вернул значение, но объект уже не тот, что создан
    const [third] = await made(env, local({}, vol(freeDisks[2], {}, { dir: `${freeDisks[2]}\\A` }), { name: "Третье" }));
    const make = await top(env);
    await env.ok("PATCH", U(third.uid), { properties: { retentionDays: 3 } }, { "If-Match": `"${third.version}"` });
    await undo(env, await top(env));
    assert.eq((await undo(env, make)).items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "изменённое не снимается");
  }, { needs: ["createUnits", "patchUnit", "revertOperation", "under:volume"] });

  test("Откат: удаление хранилища — в стопке, шаг fail NOT_SUPPORTED; форматирование в стопку не попадает", async () => {
    const env = await makeEnv();
    const vl = FX.volumes.find((x) => x.usedPercent > 0 && x.archiveId !== FX.volumes[0].archiveId);
    const fmt = await env.ok("POST", `${U(vl.id)}/actions/format`, {});
    const done = await env.finished(fmt.id);
    assert.eq(done.revertible, false, "записи не возвращаются: откатить нечего");
    assert.status(await env.call("POST", `/operations/${fmt.id}/revert`), 409, "NOT_REVERTIBLE");
    const a = FX.archives.find((x) => x.kind === "network");
    assert.status(await env.call("DELETE", U(a.id), undefined, await cur(env, a)), 204);
    assert.eq((await undo(env, await top(env))).items.map((x) => x.code), ["NOT_SUPPORTED"], "хранилище не возвращается");
  }, { needs: ["runUnitAction", "deleteUnit", "revertOperation"] });

  // Пробел F92: свободное место дисков сервера (vms.server/1 1.3, status.disks[].freeBytes). Новый том хранилища
  // этого сервера на диске уменьшает свободное место на свой объём
  test("Диски сервера: freeBytes — не больше размера диска; новый том уменьшает его на свой объём", async () => {
    assert.ok(srv && localArch, "в наборе есть сервер со свободными дисками и локальное хранилище");
    const env = await makeEnv();
    const disks = async () => (await env.ok("GET", U(srv.id))).status.observed.disks;
    const before = await disks();
    // freeBytes — необязательное поле диска: система, которая его не отдаёт, тест пропускает (запрос владельца 134653Z, п. 2)
    if (!before.length || before.some((d) => d.freeBytes === undefined)) ApiTest.skip("система не отдаёт freeBytes у дисков сервера");
    before.forEach((d) => assert.ok(Number.isInteger(d.freeBytes) && d.freeBytes >= 0 && d.freeBytes <= d.sizeBytes, `${d.disk}: freeBytes от 0 до sizeBytes`));
    const disk = freeDisks[0], was = before.find((d) => d.disk === disk).freeBytes, size = 100 * GB;
    assert.ok(was >= size, `на ${disk} свободно не меньше 100 ГБ`);
    // Путь тома — в записи системы диска: «/…» у Linux, «D:\\…» у Windows
    const dir = disk.startsWith("/") ? `${disk.replace(/\/$/, "")}/AxxonArchive/F92` : `${disk}\\AxxonArchive\\F92`;
    await made(env, vol(disk, { parentId: localArch.id, name: dir }, { sizeBytes: size, mode: "file", dir }));
    assert.eq((await disks()).find((d) => d.disk === disk).freeBytes, was - size, "свободно меньше на объём тома");
  }, { needs: ["createUnits", "under:volume", "implements:vms.server/1", "implements:vms.volume/1"], layer: "profile:vms.server/1", since: "1.3" });

  // Пробел F92, отказ NO_SPACE (контракт 0.56.0; правило — профиль vms.volume/1 1.8): том на диске сервера больше свободного
  // места — 422 NO_SPACE, params {freeBytes, disk}; у тома на диске к свободному месту прибавлен его объём; раздел целиком — без проверки
  test("Том: больше свободного места диска — 422 NO_SPACE (создание с хранилищем, увеличение, шаги операции); ровно свободное место и раздел целиком — можно", async () => {
    assert.ok(srv, "в наборе есть сервер со свободными дисками");
    const env = await makeEnv();
    const disk = freeDisks[0];
    const freeOf = async () => (await env.ok("GET", U(srv.id))).status.observed.disks.find((d) => d.disk === disk).freeBytes;
    const free = await freeOf();
    // Создание: хранилище с первым томом больше свободного места — отказ, ни хранилища, ни тома
    const big = await create(env, local({}, vol(disk, { name: "Big" }, { sizeBytes: free + GB, dir: `${disk}\\NoSpace\\Big` }), { name: "NoSpace" }));
    assert.eq(big.failed.map((x) => x.code), ["NO_SPACE"], "том больше свободного места");
    assert.eq(big.failed[0].field, "/children/0/properties/sizeBytes", "поле — sizeBytes тома");
    assert.eq([big.failed[0].params && big.failed[0].params.freeBytes, big.failed[0].params && big.failed[0].params.disk], [free, disk], "params: свободное место и диск");
    assert.eq(await freeOf(), free, "место не занято");
    // Раздел целиком — объём весь диск, отказа нет
    const [pa] = await made(env, local({ storage: "block" }, vol(disk, { name: "Part" }, { sizeBytes: free + GB, mode: "part" }), { name: "Part" }));
    assert.status(await env.call("DELETE", U(pa.uid), undefined, await cur(env, pa)), 204, null, "раздел убран");
    // Ровно свободное место — можно; увеличение сверх места диска — отказ, до «свободно + свой объём» — можно
    const [, a] = await made(env, local({}, vol(disk, { name: "Fit" }, { sizeBytes: GB, dir: `${disk}\\NoSpace\\Fit` }), { name: "Fit" }));
    const room = free;
    const grow = await env.call("PATCH", U(a.uid), { properties: { sizeBytes: room + GB } }, v(a));
    assert.status(grow, 422, "NO_SPACE", "увеличение сверх места");
    assert.eq([grow.body.field, grow.body.params && grow.body.params.freeBytes, grow.body.params && grow.body.params.disk], ["/properties/sizeBytes", room, disk], "поле и params: свободно вместе с объёмом тома");
    // Шаг patch операции — fail NO_SPACE
    const op = await env.runOperation({ idempotencyKey: key(), items: [{ uid: a.uid, patch: { properties: { sizeBytes: room + GB } } }], expectedVersions: { [a.uid]: a.version } });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["fail", "NO_SPACE"]], "шаг patch");
    const fit = await env.ok("PATCH", U(a.uid), { properties: { sizeBytes: room } }, await cur(env, a));
    assert.eq(fit.properties.sizeBytes, room, "ровно свободное место вместе с объёмом тома");
    // Шаг createUnit — там, где том заводят под существующим хранилищем
    const kind = await env.ok("GET", "/kinds/volume");
    if ((kind.createParents || []).length) {
      const arch = (await env.ok("GET", U(a.uid))).parentId;
      const step = await env.runOperation({ idempotencyKey: key(), items: [{ uid: arch, createUnit: vol(freeDisks[1], { name: "Step" }, { sizeBytes: (await env.ok("GET", U(srv.id))).status.observed.disks.find((d) => d.disk === freeDisks[1]).freeBytes + GB, dir: `${freeDisks[1]}\\NoSpace\\Step` }) }], expectedVersions: {} });
      assert.eq(step.items.map((x) => [x.state, x.code]), [["fail", "NO_SPACE"]], "шаг createUnit");
    }
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "createOperation", "getKind", "implements:vms.server/1", "profile:vms.server/1@1.3"], since: "1.8" });

  /* ----- Пункты B5, B3, B13, BX2 (контракт 0.44.0; профили vms.archive/1 1.2, vms.volume/1 1.6) ----- */
  // Тома с записями на дисках сервера srv; оставленные файлы хранилища — строки с его именем
  const found = async (env) => (await env.ok("POST", "/kinds/archive.local/actions/findVolumes", { params: { serverId: srv.id } })).result.items;
  const leftOf = async (env, name) => (await found(env)).filter((f) => f.archiveName === name);
  // Хранилище с двумя томами на двух свободных дисках: тома в своих папках, папки по имени хранилища
  const two = (name, propsA) => local({}, null, { name, children: [
    vol(freeDisks[0], { name: `${name} A` }, Object.assign({ dir: `${freeDisks[0]}\\${name}\\A` }, propsA)),
    vol(freeDisks[1], { name: `${name} B` }, { dir: `${freeDisks[1]}\\${name}\\B` })] });
  const DEL_NEEDS = ["createUnits", "deleteUnit", "runKindAction", "kind:archive.local", "action:archive.local/findVolumes", "cap:volume:delete"];

  test("Том: удалить с keepFiles (профиль 1.6) — файлы остаются и видны в findVolumes, их подключает новое хранилище; без параметра — удалены, как раньше; последний том — 422 LAST_VOLUME; чужой параметр и не boolean — 422", async () => {
    const env = await makeEnv();
    const [arch, a, b] = await made(env, two("Keep"));
    const bad = async (query, name, msg) => {
      const res = await env.call("DELETE", `${U(a.uid)}?${query}`, undefined, v(a));
      assert.status(res, 422, "VALIDATION_FAILED", msg);
      assert.eq(res.body.field, name, `${msg}: поле — имя параметра`);
    };
    await bad("keepFiles=yes", "keepFiles", "значение не true и не false");
    await bad("wipe=true", "wipe", "незнакомый параметр");
    assert.status(await env.call("DELETE", `${U(a.uid)}?keepFiles=true`, undefined, v(a)), 204, null, "том с keepFiles удалён");
    const left = await leftOf(env, arch.name);
    assert.eq(left.map((f) => [f.disk, f.mode, f.dir, f.storage, f.sizeBytes]), [[freeDisks[0], "dir", a.properties.dir, "object", GB]], "файлы тома видны в findVolumes");
    // Последний том хранилища удалить нельзя: удаляют хранилище целиком
    const last = await env.call("DELETE", `${U(b.uid)}?keepFiles=true`, undefined, v(b));
    assert.status(last, 422, "LAST_VOLUME", "последний том");
    assert.eq(last.body.field, "/uid", "LAST_VOLUME: поле");
    assert.status(await env.call("GET", U(b.uid)), 200, null, "последний том на месте");
    // Новое хранилище подключает оставленные файлы, и в списке их больше нет
    const f = left[0];
    const [, attached] = await made(env, local({}, { kind: "volume", name: f.disk, properties: { disk: f.disk, sizeBytes: GB, mode: f.mode, dir: f.dir, attachExisting: true } }, { name: "Подключил" }));
    assert.eq(attached.properties.state, "ready", "подключён без форматирования");
    assert.eq(await leftOf(env, arch.name), [], "подключённые файлы больше не найдены");
    // Без параметра — как раньше: файлы удалены, в findVolumes их нет
    const [plain, p] = await made(env, two("Plain"));
    assert.status(await env.call("DELETE", U(p.uid), undefined, v(p)), 204, null, "том без параметра удалён");
    assert.eq(await leftOf(env, plain.name), [], "без keepFiles файлов нет");
  }, { needs: DEL_NEEDS, since: "1.6" });

  test("Хранилище: удалить с keepFiles (профиль 1.2) — признак действует на каждый том; хранилище с томами одной группой — без LAST_VOLUME; все тома без хранилища — отказ на последнем; options и шаг delete — как DELETE", async () => {
    const env = await makeEnv();
    const [x] = await made(env, two("WholeKeep"));
    assert.status(await env.call("DELETE", `${U(x.uid)}?keepFiles=true`, undefined, v(x)), 204, null, "хранилище с keepFiles удалено");
    assert.eq((await leftOf(env, x.name)).length, 2, "файлы обоих томов видны");
    const [y] = await made(env, two("WholeDrop"));
    assert.status(await env.call("DELETE", U(y.uid), undefined, v(y)), 204, null, "хранилище без параметра удалено");
    assert.eq(await leftOf(env, y.name), [], "без keepFiles файлов томов нет");
    // Группой: тома первыми, хранилище тем же запросом — запрет на последний том не действует
    const [g, ga, gb] = await made(env, two("Group"));
    const group = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [ga, gb, g].map((u) => ({ id: u.uid, version: u.version, options: { keepFiles: false } })) });
    assert.eq([group.done.slice().sort(), group.failed], [[g.uid, ga.uid, gb.uid].sort(), []], "хранилище с томами одной группой");
    // Все тома без хранилища — отказ на последнем, по общим правилам группового удаления
    const [z, za, zb] = await made(env, two("Vols"));
    const vols = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [za, zb].map((u) => ({ id: u.uid, version: u.version, options: { keepFiles: true } })) });
    assert.eq([vols.done, vols.failed], [[za.uid], [{ id: zb.uid, code: "LAST_VOLUME" }]], "отказ на последнем томе");
    assert.eq((await leftOf(env, z.name)).length, 1, "options.keepFiles в группе — файлы первого тома видны");
    const zb2 = await env.ok("GET", U(zb.uid));
    const odd = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: z.uid, version: z.version, options: { keepFiles: "yes" } }] });
    assert.eq(odd.failed.map((f) => f.code), ["VALIDATION_FAILED"], "options не по схеме");
    assert.status(await env.call("GET", U(zb2.uid)), 200, null, "ничего не удалено");
    // Шаг delete операции: параметры удаления — в params
    const [w, wa] = await made(env, two("Step"));
    const wrong = await env.runOperation({ idempotencyKey: key(), items: [{ uid: wa.uid, delete: true, params: { wipe: true } }], expectedVersions: { [wa.uid]: wa.version } });
    assert.eq(wrong.items.map((s) => [s.state, s.code]), [["fail", "VALIDATION_FAILED"]], "шаг с незнакомым параметром");
    const step = await env.runOperation({ idempotencyKey: key(), items: [{ uid: wa.uid, delete: true, params: { keepFiles: true } }], expectedVersions: { [wa.uid]: wa.version } });
    assert.eq(step.items.map((s) => [s.state, s.code]), [["ok", null]], "шаг delete с params.keepFiles");
    assert.eq((await leftOf(env, w.name)).length, 1, "шаг оставил файлы, как DELETE");
  }, { needs: [...DEL_NEEDS, "deleteObjects", "createOperation"], since: "1.2" });

  test("Хранилище: последний том и хранилище одной группой, хранилище не удалено — том не удалён, 422 LAST_VOLUME; удалено — удалён и том (POST /objects/delete и шаги операции)", async () => {
    const env = await makeEnv();
    const alive = async (u) => (await env.call("GET", U(u.uid))).status;
    // Группа: том первым, у хранилища старая версия — хранилище не удалено, его последний том на месте
    const [a, av] = await made(env, local({}, vol(freeDisks[0], { name: "Stale A" }, { dir: `${freeDisks[0]}\\Stale\\A` }), { name: "Stale" }));
    const stale = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [{ id: av.uid, version: av.version }, { id: a.uid, version: a.version + "x" }] });
    assert.eq([stale.done, stale.failed.slice().sort((x, y) => (x.id < y.id ? -1 : 1))], [[], [{ id: av.uid, code: "LAST_VOLUME" }, { id: a.uid, code: "VERSION_MISMATCH" }].sort((x, y) => (x.id < y.id ? -1 : 1))], "хранилище не удалено — отказ на последнем томе");
    assert.eq([await alive(a), await alive(av)], [200, 200], "хранилище и том на месте");
    // Та же группа с верной версией — удалены оба
    const fine = await env.ok("POST", "/objects/delete", { idempotencyKey: key(), items: [av, a].map((u) => ({ id: u.uid, version: u.version })) });
    assert.eq([fine.done.slice().sort(), fine.failed], [[a.uid, av.uid].sort(), []], "хранилище удалено — том удалён с ним");
    assert.eq([await alive(a), await alive(av)], [404, 404], "обоих нет");
    // Операция: шаг тома первым, шаг хранилища не выполнен (незнакомый параметр) — шаг тома 422 LAST_VOLUME, том на месте
    const [b, bv] = await made(env, local({}, vol(freeDisks[0], { name: "StepFail A" }, { dir: `${freeDisks[0]}\\StepFail\\A` }), { name: "StepFail" }));
    const bad = await env.runOperation({ idempotencyKey: key(), items: [{ uid: bv.uid, delete: true }, { uid: b.uid, delete: true, params: { wipe: true } }], expectedVersions: { [b.uid]: b.version, [bv.uid]: bv.version } });
    assert.eq(bad.items.map((s) => [s.index, s.state, s.code]), [[0, "fail", "LAST_VOLUME"], [1, "fail", "VALIDATION_FAILED"]], "шаг хранилища не выполнен — отказ на последнем томе");
    assert.eq([await alive(b), await alive(bv)], [200, 200], "хранилище и том на месте после операции");
    // Операция: шаги обоих томов первыми, шаг хранилища выполнен — все шаги выполнены
    const [c, ca, cb] = await made(env, two("StepOk"));
    const good = await env.runOperation({ idempotencyKey: key(), items: [ca, cb, c].map((u) => ({ uid: u.uid, delete: true })), expectedVersions: Object.fromEntries([ca, cb, c].map((u) => [u.uid, u.version])) });
    assert.eq(good.items.map((s) => [s.index, s.state, s.code]), [[0, "ok", null], [1, "ok", null], [2, "ok", null]], "все шаги выполнены");
    assert.eq([await alive(c), await alive(ca), await alive(cb)], [404, 404, 404], "хранилища и томов нет");
  }, { needs: [...DEL_NEEDS, "deleteObjects", "createOperation"], since: "1.2" });

  test("Том: шифрование (профиль 1.6) — generateKey, свой ключ только на запись; блочный том — 422 NOT_SUPPORTED, без ключа — 422; перенесённый диск — keyRequired, чужой ключ — 422, свой — том читается", async () => {
    const env = await makeEnv();
    const gen = async () => (await env.ok("POST", "/kinds/volume/actions/generateKey", { params: {} })).result.key;
    const KEY = await gen();
    assert.ok(/^[0-9a-f]{64}$/.test(KEY), "ключ — 32 байта, 64 знака hex");
    assert.ok(KEY !== (await gen()), "каждый раз новый ключ");
    const WRONG = KEY.replace(/^./, (c) => (c === "0" ? "1" : "0"));
    const withVol = (props, archProps) => local(archProps, vol(freeDisks[0], {}, Object.assign({ dir: `${freeDisks[0]}\\Crypt\\X` }, props)));
    assert.eq(await refused(env, withVol({ encrypted: true, encryptionKey: KEY }, { storage: "block" })), [["NOT_SUPPORTED", "/children/0/properties/encrypted"]], "блочный том не шифруется");
    assert.eq(await refused(env, withVol({ encrypted: true })), [["VALIDATION_FAILED", "/children/0/properties/encryptionKey"]], "включить без ключа");
    const [arch, a, b] = await made(env, two("Crypt", { encrypted: true, encryptionKey: KEY }));
    const got = await env.ok("GET", U(a.uid));
    assert.eq([got.properties.encrypted, (got.secrets || {}).encryptionKey, "encryptionKey" in got.properties], [true, true, false], "зашифрован, ключ только на запись");
    const off = await env.call("PATCH", U(b.uid), { properties: { encrypted: true } }, v(b));
    assert.status(off, 422, "VALIDATION_FAILED", "второй том без ключа");
    assert.eq([off.body.field, (off.body.params || {}).reason], ["/properties/encryptionKey", "keyRequired"], "поле и причина");
    // Перенесённый диск: том удалён с файлами, новое хранилище его подключает
    assert.status(await env.call("DELETE", `${U(a.uid)}?keepFiles=true`, undefined, v(got)), 204, null, "зашифрованный том удалён с keepFiles");
    const f = (await leftOf(env, arch.name))[0];
    assert.eq(f.encrypted, true, "findVolumes: том зашифрован");
    const move = (props) => local({}, { kind: "volume", name: f.disk, properties: Object.assign({ disk: f.disk, sizeBytes: GB, mode: f.mode, dir: f.dir, attachExisting: true }, props) }, { name: "Перенос" });
    assert.eq(await refused(env, move({ encryptionKey: WRONG })), [["VALIDATION_FAILED", "/children/0/properties/encryptionKey"]], "чужой ключ при подключении");
    const [, moved] = await made(env, move({}));
    const m = await env.ok("GET", U(moved.uid));
    assert.eq([m.properties.state, m.properties.encrypted, m.status.observed.keyRequired], ["ready", true, true], "подключён без ключа: записи не читаются");
    const mis = await env.call("PATCH", U(m.uid), { properties: { encryptionKey: WRONG } }, v(m));
    assert.status(mis, 422, "VALIDATION_FAILED", "чужой ключ");
    assert.eq((mis.body.params || {}).reason, "keyMismatch", "причина — keyMismatch");
    assert.status(await env.call("PATCH", U(m.uid), { properties: { encryptionKey: KEY } }, v(m)), 200, null, "свой ключ");
    assert.ok(!("keyRequired" in ((await env.ok("GET", U(m.uid))).status.observed || {})), "ключ введён — том читается");
  }, { needs: [...DEL_NEEDS, "patchUnit", "action:volume/generateKey", "prop:volume.encryptionKey"], since: "1.6" });

  test("Том: шифрование (профиль 1.6) — ключ, которого ждёт перенесённый том, — у этого тома: том удалён — новый том по тому же адресу свой ключ меняет без keyMismatch", async () => {
    const env = await makeEnv();
    const gen = async () => (await env.ok("POST", "/kinds/volume/actions/generateKey", { params: {} })).result.key;
    const KEY = await gen();
    const [arch, a] = await made(env, two("WantGone", { encrypted: true, encryptionKey: KEY }));
    assert.status(await env.call("DELETE", `${U(a.uid)}?keepFiles=true`, undefined, v(a)), 204, null, "зашифрованный том удалён с keepFiles");
    const f = (await leftOf(env, arch.name))[0];
    const [moveArch, moved] = await made(env, local({}, { kind: "volume", name: f.disk, properties: { disk: f.disk, sizeBytes: GB, mode: f.mode, dir: f.dir, attachExisting: true } }, { name: "Перенос и снятие" }));
    assert.eq((await env.ok("GET", U(moved.uid))).status.observed.keyRequired, true, "перенесённый том ждёт ключ");
    // Хранилище с перенесённым томом удалено без файлов: ключа больше никто не ждёт
    assert.status(await env.call("DELETE", U(moveArch.uid), undefined, v(moveArch)), 204, null, "хранилище удалено");
    const [, fresh] = await made(env, local({}, vol(f.disk, { name: "Новый по тому же адресу" }, { dir: f.dir, encrypted: true, encryptionKey: await gen() }), { name: "Новое", properties: { storage: "object", encrypted: true, retentionDays: 14, provider: null } }));
    const cur = await env.ok("GET", U(fresh.uid));
    assert.status(await env.call("PATCH", U(fresh.uid), { properties: { encryptionKey: await gen() } }, v(cur)), 200, null, "новый том меняет свой ключ");
  }, { needs: [...DEL_NEEDS, "patchUnit", "action:volume/generateKey", "prop:volume.encryptionKey"], since: "1.6" });

  // Пробел F100: том-раздел на съёмном диске (vms.server/1 1.12, disks[].removable; vms.volume/1 1.10)
  test("Том: раздел целиком на съёмном диске — 422, reason removable, при создании и при переносе; папка на нём и раздел на обычном диске — как раньше", async () => {
    const at = (d) => (d.removable === true);
    const s = FX.servers.find((x) => x.allocated && x.online && x.disks.some((d) => at(d) && !usedDisks(x.id).has(d.disk)) && x.disks.some((d) => !at(d) && !d.system && !usedDisks(x.id).has(d.disk)));
    if (!s) ApiTest.skip("в наборе нет сервера со съёмным диском");
    const env = await makeEnv();
    const live = await env.ok("GET", U(s.id));
    if (!((live.status.observed || {}).disks || []).some(at)) ApiTest.skip("стенд не называет съёмные диски");
    const usb = s.disks.find(at).disk, plain = s.disks.find((d) => !at(d) && !d.system && !usedDisks(s.id).has(d.disk));
    const on = (child, name) => local({ storage: "block" }, child, { parentId: s.id, name });
    const part = (disk, sizeBytes) => vol(disk, {}, { sizeBytes, mode: "part" });
    assert.eq(await refused(env, on(part(usb, GB), "Съёмный")), [["VALIDATION_FAILED", "/children/0/properties/mode"]], "раздел на съёмном диске");
    await made(env, on(vol(usb, {}, { mode: "file", dir: `${usb}\\Axxon`, file: "a.afs" }), "Файл на съёмном"));
    const [, v1] = await made(env, on(part(plain.disk, plain.sizeBytes), "Раздел на обычном"));
    const kept = await refused(env, on(vol(usb, {}, { sizeBytes: GB, mode: "part", attachExisting: true }), "Раздел с записями"));
    assert.eq(kept.filter((x) => x[1] === "/children/0/properties/mode"), [], "раздел с записями подключают, а не создают");
    const moved = await env.call("PATCH", U(v1.uid), { properties: { disk: usb } }, v(v1));
    assert.status(moved, 422, "VALIDATION_FAILED", "раздел перенесли на съёмный диск");
    assert.eq([moved.body.field, moved.body.params], ["/properties/mode", { reason: "removable", disk: usb }], "поле и причина");
  }, { needs: ["createUnits", "patchUnit", "kind:archive.local"], since: "1.10" });

  // Пробел F101: том ещё подключается — 409 TRY_LATER. Какой том отвечает так, задаёт стенд (stand.volumes.connecting)
  test("Том: смена объёма (0.102.0), пока сервер подключает том, — TRY_LATER в PATCH и в шаге операции, проверка правки его не знает, другие поля меняются, повтор проходит", async () => {
    const uid = Object.keys(((FX.stand || {}).volumes || {}).connecting || {})[0];
    if (!FX.volumes.some((x) => x.id === uid)) ApiTest.skip("в наборе нет тома, который подключается");
    const read = (env) => env.ok("GET", U(uid));
    const less = (u) => ({ properties: { sizeBytes: u.properties.sizeBytes - GB, confirmShrinkBytes: u.properties.sizeBytes - GB } });
    const one = await makeEnv(), a = await read(one);
    const check = await one.ok("POST", "/units/validate", { items: [{ uid, patch: less(a) }] });
    assert.eq(check.items[0].ok, true, "проверка правки");
    assert.status(await one.call("PATCH", U(uid), { properties: { writeStopped: true } }, v(a)), 200, null, "другое поле");
    const b = await read(one), later = await one.call("PATCH", U(uid), less(b), v(b));
    if (later.status === 200) ApiTest.skip("стенд не изображает подключение тома");
    assert.status(later, 409, "TRY_LATER", "объём");
    assert.eq(later.body.field, "/properties/sizeBytes", "поле");
    assert.eq((await read(one)).properties.sizeBytes, b.properties.sizeBytes, "объём прежний");
    assert.status(await one.call("PATCH", U(uid), less(b), v(b)), 200, null, "повтор");
    const two = await makeEnv(), c = await read(two);
    const run = () => two.runOperation({ idempotencyKey: key(), items: [{ uid, patch: less(c) }], expectedVersions: { [uid]: c.version } });
    assert.eq((await run()).items.map((x) => [x.state, x.code]), [["fail", "TRY_LATER"]], "шаг операции");
    assert.eq((await run()).items.map((x) => x.state), ["ok"], "шаг прошёл со второго раза");
  }, { needs: ["patchUnit", "validateUnits"], since: "1.10" });

  test("Том: в наборе с keyRequired ждёт свой ключ: чужой — 422 keyMismatch, свой снимает keyRequired", async () => {
    const [uid, want] = Object.entries(((FX.stand || {}).volumes || {}).keys || {})[0] || [];
    if (!FX.volumes.some((x) => x.id === uid)) ApiTest.skip("в наборе нет тома без ключа");
    const env = await makeEnv(), u = await env.ok("GET", U(uid));
    if (((u.status || {}).observed || {}).keyRequired !== true) ApiTest.skip("стенд не изображает том без ключа");
    assert.eq(u.properties.encrypted, true, "том зашифрован");
    const bad = await env.call("PATCH", U(uid), { properties: { encryptionKey: "f".repeat(64) } }, v(u));
    if (bad.status === 200) ApiTest.skip("стенд не берёт ключи из stand.volumes.keys");
    assert.status(bad, 422, "VALIDATION_FAILED", "чужой ключ");
    assert.eq(bad.body.params.reason, "keyMismatch", "причина");
    assert.status(await env.call("PATCH", U(uid), { properties: { encryptionKey: want } }, v(u)), 200, null, "свой ключ");
    assert.ok(!("keyRequired" in (await env.ok("GET", U(uid))).status.observed), "записи читаются");
  }, { needs: ["patchUnit", "prop:volume.encryptionKey"], since: "1.10" });

  test("Хранилище: replicateFrom (профиль 1.2) — «архив → архив» по запросу: replication.started и replication.done в журнале цели; нет источника, то же хранилище, вид без replicaSource, чужая камера, конец раньше начала — 422; сервер источника без связи — replication.failed", async () => {
    const env = await makeEnv();
    const ARCH = ["local", "network", "cloud"];
    const writesTo = (aid) => FX.devices.filter((d) => d.archiveId === aid || (d.extraArchives || []).some((x) => x.archiveId === aid));
    const online = (a) => !a.serverId || !!(FX.servers.find((s) => s.id === a.serverId) || {}).online;
    const src = FX.archives.find((a) => ARCH.includes(a.kind) && online(a) && writesTo(a.id).length);
    const dst = FX.archives.find((a) => ARCH.includes(a.kind) && online(a) && a.id !== src.id);
    const run = (params) => env.call("POST", `${U(dst.id)}/actions/replicateFrom`, { params });
    const no = async (params, code, name, reason, msg) => {
      const res = await run(params);
      assert.status(res, 422, code, msg);
      assert.eq([res.body.field, reason ? (res.body.params || {}).reason : undefined], [name, reason || undefined], `${msg}: поле и причина`);
    };
    await no({ sourceId: "50009999-0000-4000-8000-000000000000" }, "VALIDATION_FAILED", "/params/sourceId", "notFound", "нет источника");
    await no({ sourceId: dst.id }, "VALIDATION_FAILED", "/params/sourceId", "same", "то же хранилище");
    const noSource = FX.archives.find((a) => a.kind === "backup" || a.kind === "incidents");
    if (noSource) await no({ sourceId: noSource.id }, "NOT_SUPPORTED", "/params/sourceId", null, "вид без replicaSource");
    const stranger = FX.devices.find((d) => d.type === "camera" && !writesTo(src.id).includes(d));
    if (stranger) await no({ sourceId: src.id, cameraIds: [stranger.id] }, "VALIDATION_FAILED", "/params/cameraIds", "notInSource", "камера не пишет в источник");
    await no({ sourceId: src.id, from: "2026-11-02T00:00:00Z", to: "2026-11-01T00:00:00Z" }, "VALIDATION_FAILED", "/params/to", "order", "конец раньше начала");
    const res = await run({ sourceId: src.id, from: "2026-11-01T00:00:00Z" });
    assert.status(res, 200, null, "забор запущен");
    assert.eq([res.body.result.state, res.body.result.cameras], ["done", writesTo(src.id).length], "забраны все камеры источника");
    const j = (await env.list(`/journal?deviceId=${dst.id}&limit=200`)).filter((e) => e.kind && e.kind.startsWith("replication."));
    assert.ok(["replication.started", "replication.done"].every((k) => j.some((e) => e.kind === k && e.fields && e.fields.sourceId === src.id)), "в журнале цели — начало и конец, источник назван");
    const down = FX.archives.find((a) => ARCH.includes(a.kind) && !online(a) && a.id !== dst.id);
    if (down) {
      const fail = await run({ sourceId: down.id });
      assert.eq([fail.body.result.state, fail.body.result.reason], ["failed", "no_link"], "сервер источника без связи");
      const jf = (await env.list(`/journal?deviceId=${dst.id}&limit=200`)).filter((e) => e.kind === "replication.failed");
      assert.ok(jf.some((e) => e.fields && e.fields.reason === "no_link" && e.fields.sourceId === down.id), "в журнале — replication.failed с причиной");
    }
  }, { needs: ["runUnitAction", "listJournal", "action:archive.local/replicateFrom", "kind:archive.local"], since: "1.2" });

  test("Хранилище: replicateFrom (профиль 1.3, F112) — heldOnly копирует удержания камер источника: copiedHolds в результате, pushed с archiveId цели в Hold.states; без heldOnly ответ прежний; depthSec вместе с from — 422 withPeriod", async () => {
    const env = await makeEnv();
    const ARCH = ["local", "network", "cloud"];
    const writesTo = (aid) => FX.devices.filter((d) => d.archiveId === aid || (d.extraArchives || []).some((x) => x.archiveId === aid));
    const online = (a) => !a.serverId || !!(FX.servers.find((s) => s.id === a.serverId) || {}).online;
    const src = FX.archives.find((a) => ARCH.includes(a.kind) && online(a) && writesTo(a.id).some((d) => d.type === "camera"));
    const dst = FX.archives.find((a) => ARCH.includes(a.kind) && online(a) && a.id !== src.id);
    const cam = writesTo(src.id).find((d) => d.type === "camera");
    const run = (params) => env.call("POST", `${U(dst.id)}/actions/replicateFrom`, { params });
    const hold = await env.ok("POST", `/units/${cam.id}/holds`, { from: "2026-11-01T10:00:00Z", to: "2026-11-01T10:05:00Z" });
    const plain = await run({ sourceId: src.id, from: "2026-11-01T00:00:00Z" });
    assert.status(plain, 200, null, "без heldOnly — забор запущен");
    assert.eq("copiedHolds" in plain.body.result, false, "без heldOnly в результате нет copiedHolds");
    const no = await run({ sourceId: src.id, depthSec: 600, from: "2026-11-01T00:00:00Z" });
    assert.status(no, 422, "VALIDATION_FAILED", "глубина вместе с периодом");
    assert.eq([no.body.field, (no.body.params || {}).reason], ["/params/depthSec", "withPeriod"], "поле и причина");
    const res = await run({ sourceId: src.id, cameraIds: [cam.id], heldOnly: true, from: "2026-11-01T00:00:00Z", to: "2026-11-02T00:00:00Z" });
    assert.status(res, 200, null, "копия удержанных запущена");
    assert.ok(res.body.result.copiedHolds >= 1, "в результате — число скопированных удержаний");
    const h = (await env.list(`/units/${cam.id}/holds`)).find((x) => x.id === hold.id);
    assert.ok(h.states.some((s) => s.archiveId === dst.id && s.state === "pushed"), "у удержания — копия в хранилище-цели");
    const again = await run({ sourceId: src.id, cameraIds: [cam.id], heldOnly: true, from: "2026-11-01T00:00:00Z", to: "2026-11-02T00:00:00Z" });
    assert.eq(again.body.result.copiedHolds, 0, "копию прежнего запуска сервер не повторяет");
    // Мимо отбора: снятое удержание, камера вне cameraIds, удержание вне периода
    const gone = await env.ok("POST", `/units/${cam.id}/holds`, { from: "2026-11-03T10:00:00Z", to: "2026-11-03T10:05:00Z" });
    await env.ok("DELETE", `/holds/${gone.id}`);
    const late = await env.ok("POST", `/units/${cam.id}/holds`, { from: "2026-11-05T10:00:00Z", to: "2026-11-05T10:05:00Z" });
    const edge = await env.ok("POST", `/units/${cam.id}/holds`, { from: "2026-11-03T23:58:00Z", to: "2026-11-04T00:03:00Z" });
    const other = writesTo(src.id).find((d) => d.type === "camera" && d.id !== cam.id);
    const sel = await run({ sourceId: src.id, cameraIds: other ? [other.id] : [], heldOnly: true, from: "2026-11-04T00:00:00Z", to: "2026-11-05T00:00:00Z" });
    assert.eq(sel.body.result.copiedHolds, 0, "камера вне cameraIds — удержание не скопировано");
    const win = await run({ sourceId: src.id, cameraIds: [cam.id], heldOnly: true, from: "2026-11-04T00:00:00Z", to: "2026-11-05T00:00:00Z" });
    assert.eq(win.body.result.copiedHolds, 1, "в периоде — только удержание, которое его пересекает");
    const hs = await env.list(`/units/${cam.id}/holds`), copied = (id) => ((hs.find((x) => x.id === id) || {}).states || []).some((s) => s.archiveId === dst.id && s.state === "pushed");
    assert.eq([copied(edge.id), copied(late.id), copied(gone.id)], [true, false, false], "пересекает период — да; позже — нет; снятое — нет");
    for (const bad of [59, 604801]) assert.status(await run({ sourceId: src.id, heldOnly: true, depthSec: bad }), 422, "VALIDATION_FAILED", `глубина ${bad} вне пределов`);
    const deep = await run({ sourceId: src.id, heldOnly: true, depthSec: 600 });
    assert.status(deep, 200, null, "глубина без периода");
    assert.ok(Number.isInteger(deep.body.result.copiedHolds), "глубина без периода — число скопированных удержаний");
  }, { needs: ["runUnitAction", "listUnitHolds", "createUnitHold", "action:archive.local/replicateFrom", "kind:archive.local"], since: "1.3" });

  // Пробелы B8, F96, F98, F107 (прототип 181): цвет хранилища, usedBytes и protectedBytes тома, временный архив резервного сервера, диски сервера
  const COLOR = "#4C8DFF";
  test("Хранилище: цвет (vms.archive/1 1.4) — задаётся при создании и в PATCH, null снимает, неверная строка — 422 по схеме, без color всё как раньше", async () => {
    const env = await makeEnv();
    const [plain] = await made(env, local());
    assert.ok(!plain.properties.color, "без color цвета нет");
    const [a] = await made(env, local({ color: COLOR }, null, { name: "Цветное" }));
    assert.eq(a.properties.color, COLOR, "цвет при создании");
    const other = await env.ok("PATCH", U(a.uid), { properties: { color: "#e5484d" } }, v(a));
    assert.eq(other.properties.color, "#e5484d", "цвет сменён, регистр букв любой");
    const name = await env.ok("PATCH", U(a.uid), { name: "Цветное — новое" }, v(other));
    assert.eq(name.properties.color, "#e5484d", "правка без color цвет не трогает");
    const bad = await env.call("PATCH", U(a.uid), { properties: { color: "красный" } }, v(name));
    assert.status(bad, 422, "VALIDATION_FAILED", "неверная строка");
    assert.eq(bad.body.field, "/properties/color", "поле");
    assert.status(await env.call("PATCH", U(a.uid), { properties: { color: "#12345" } }, v(name)), 422, "VALIDATION_FAILED", "короткая строка");
    assert.eq((await env.ok("GET", U(a.uid))).properties.color, "#e5484d", "после отказов цвет прежний");
    const cleared = await env.ok("PATCH", U(a.uid), { properties: { color: null } }, v(name));
    assert.ok(!cleared.properties.color, "null снял цвет");
    assert.eq(await refused(env, local({ color: "blue" }, null, { name: "Неверный цвет" })), [["VALIDATION_FAILED", "/properties/color"]], "неверный цвет при создании");
    if (ApiTest.can("kind:archive.cloud")) {
      const [bucket] = await made(env, Object.assign(cloud(), { properties: { storage: "block", encrypted: enc(), retentionDays: 30, provider: "s3", color: "#A56EFF" } }));
      assert.eq(bucket.properties.color, "#A56EFF", "цвет у облачного хранилища");
      assert.status(await env.call("PATCH", U(bucket.uid), { properties: { color: "#zzzzzz" } }, v(bucket)), 422, "VALIDATION_FAILED", "неверный цвет у облачного");
    }
  }, { needs: ["createUnits", "patchUnit", "kind:archive.local", "profileProp:vms.archive/1.color"], since: "1.4" });

  // Временный архив: сервер ведёт его сам, всё, что человек мог бы сделать с ним и его томом, — 422 NOT_SUPPORTED; обычные объекты работают как раньше
  const failoverOf = async (env) => {
    const fo = (await env.list("/units?kind=archive.local")).find((x) => x.status && x.status.observed && x.status.observed.failover === true);
    if (!fo) ApiTest.skip("в наборе нет временного архива резервного сервера");
    const vols = (await env.list("/units?kind=volume")).filter((x) => x.parentId === fo.uid);
    return [fo, vols[0]];
  };
  const FO_NEEDS = { needs: ["createUnits", "patchUnit", "kind:archive.local", "profileProp:vms.archive/1.failover"], since: "1.4" };
  test("Хранилище: временный архив резервного сервера (vms.archive/1 1.4) читается, failover: true, writable пуст; правка — 422 NOT_SUPPORTED, обычное хранилище правится", async () => {
    const env = await makeEnv(), [u] = await failoverOf(env);
    assert.eq([u.status.observed.failover, u.writable], [true, []], "признак и пустой writable");
    for (const patch of [{ name: "Другое имя" }, { properties: { admits: false } }, { properties: { color: COLOR } }]) {
      const res = await env.call("PATCH", U(u.uid), patch, v(u));
      assert.status(res, 422, "NOT_SUPPORTED", `правка ${JSON.stringify(patch)}`);
    }
    assert.eq((await env.ok("GET", U(u.uid))).version, u.version, "версия прежняя");
    const [normal] = await made(env, local());
    assert.ok(!(normal.status && normal.status.observed && normal.status.observed.failover), "у обычного хранилища признака нет");
    assert.status(await env.call("PATCH", U(normal.uid), { name: "Новое имя" }, v(normal)), 200, null, "обычное хранилище правится");
  }, FO_NEEDS);

  test("Хранилище: временный архив нельзя удалить; его том нельзя править, форматировать, удалять и добавлять; удаление обычного хранилища и тома — как раньше", async () => {
    const env = await makeEnv(), [fo, vl] = await failoverOf(env);
    if (!vl) ApiTest.skip("у временного архива нет тома");
    assert.status(await env.call("DELETE", U(fo.uid), undefined, v(fo)), 422, "NOT_SUPPORTED", "удаление архива");
    assert.status(await env.call("PATCH", U(vl.uid), { properties: { sizeBytes: vl.properties.sizeBytes + GB } }, v(vl)), 422, "NOT_SUPPORTED", "правка тома");
    assert.status(await env.call("POST", `${U(vl.uid)}/actions/format`, {}), 422, "NOT_SUPPORTED", "форматирование тома");
    assert.status(await env.call("DELETE", U(vl.uid), undefined, v(vl)), 422, "NOT_SUPPORTED", "удаление тома");
    const add = await create(env, { kind: "volume", parentId: fo.uid, name: "C:", properties: { disk: "C:", sizeBytes: GB, mode: "dir", dir: "C:\\x" } });
    assert.ok(add.failed.length === 1 && ["NOT_SUPPORTED", "PARENT_MISMATCH"].includes(add.failed[0].code), "том под временным архивом");
    assert.eq((await env.ok("GET", U(vl.uid))).version, vl.version, "том прежний");
    const [normal, first] = await made(env, local());
    assert.status(await env.call("PATCH", U(first.uid), { properties: { writeStopped: true } }, v(first)), 200, null, "том обычного хранилища правится");
    assert.status(await env.call("DELETE", U(normal.uid), undefined, await cur(env, normal)), 204, null, "обычное хранилище удаляется");
  }, { needs: ["createUnits", "patchUnit", "runUnitAction", "kind:archive.local", "prop:volume.writeStopped", "profileProp:vms.archive/1.failover"], since: "1.4" });

  test("Хранилище: камеру на временный архив резервного сервера не привязать — основным и дополнительным; обычное хранилище принимает", async () => {
    const env = await makeEnv(), [fo] = await failoverOf(env);
    const cam = (await env.list("/units?kind=camera")).find((x) => x.properties.archiveId && !x.parentId && x.properties.recordMode === "always" && !x.properties.extraArchives);
    if (!cam) ApiTest.skip("в наборе нет подходящей камеры");
    const main = await env.call("PATCH", U(cam.uid), { properties: { archiveId: fo.uid } }, v(cam));
    assert.status(main, 422, "NOT_SUPPORTED", "основной архив");
    const extra = await env.call("PATCH", U(cam.uid), { properties: { extraArchives: [{ archiveId: fo.uid, recordMode: "always", stream: "main" }] } }, v(cam));
    assert.status(extra, 422, "NOT_SUPPORTED", "дополнительный архив");
    const [normal] = await made(env, local({}, null, { name: "Принимает камеру" }));
    assert.status(await env.call("PATCH", U(cam.uid), { properties: { extraArchives: [{ archiveId: normal.uid, recordMode: "always", stream: "main" }] } }, v(cam)), 200, null, "обычное хранилище");
  }, { needs: ["createUnits", "patchUnit", "kind:archive.local", "kind:camera", "profileProp:vms.archive/1.failover"], since: "1.4" });

  test("Том: usedBytes и protectedBytes (1.11) — есть у тома набора, согласованы с usedPercent; создание и форматирование дают usedBytes 0; уменьшение объёма обрезает usedBytes", async () => {
    const env = await makeEnv();
    const withBytes = (await env.list("/units?kind=volume")).filter((x) => x.status && x.status.observed && x.status.observed.usedBytes != null);
    if (!withBytes.length) ApiTest.skip("в наборе нет тома с usedBytes");
    withBytes.forEach((x) => {
      const o = x.status.observed;
      assert.ok(Number.isInteger(o.usedBytes) && o.usedBytes >= 0 && o.usedBytes <= x.properties.sizeBytes, `${x.name}: usedBytes в пределах объёма`);
      assert.eq(Math.round((100 * o.usedBytes) / x.properties.sizeBytes), o.usedPercent, `${x.name}: usedBytes и usedPercent согласованы`);
      if (o.protectedBytes != null) assert.ok(Number.isInteger(o.protectedBytes) && o.protectedBytes >= 0 && o.protectedBytes <= o.usedBytes, `${x.name}: protectedBytes не больше usedBytes`);
    });
    const [, fresh] = await made(env, local());
    assert.eq([fresh.status.observed.usedPercent, fresh.status.observed.usedBytes], [0, 0], "новый том");
    const vl = withBytes[0];
    assert.status(await env.call("POST", `${U(vl.uid)}/actions/format`, {}), 202);
    if (env.frozen) await env.advance(2);
    const done = await env.until(async () => {
      const x = await env.ok("GET", U(vl.uid));
      return x.properties.state === "ready" && x;
    }, "форматирование закончилось");
    assert.eq([done.status.observed.usedPercent, done.status.observed.usedBytes], [0, 0], "после форматирования");
    if (done.status.observed.protectedBytes != null) assert.eq(done.status.observed.protectedBytes, 0, "защищённого нет");
    const shrink = withBytes.find((x) => x.uid !== vl.uid && x.status.observed.usedBytes > 2 * GB && x.properties.sizeBytes > x.status.observed.usedBytes + GB);
    if (shrink) {
      const size = shrink.status.observed.usedBytes - GB, small = await env.ok("PATCH", U(shrink.uid), { properties: { sizeBytes: size, confirmShrinkBytes: size } }, v(shrink));
      assert.eq(small.properties.sizeBytes, size, "объём уменьшен");
      assert.ok(small.status.observed.usedBytes <= size, "usedBytes не больше нового объёма");
      assert.eq(small.status.observed.usedPercent, Math.round((100 * small.status.observed.usedBytes) / size), "usedPercent следует за байтами");
      if (small.status.observed.protectedBytes != null) assert.ok(small.status.observed.protectedBytes <= small.status.observed.usedBytes, "protectedBytes не больше usedBytes");
    }
  }, { needs: ["createUnits", "patchUnit", "runUnitAction", "kind:archive.local", "profileProp:vms.volume/1.usedBytes"], since: "1.11" });

  test("Том: рост объёма не меняет usedBytes, usedPercent пересчитан; том без usedBytes их не получает ни при смене объёма, ни при форматировании", async () => {
    const env = await makeEnv(), all = await env.list("/units?kind=volume");
    const has = (x) => x.status && x.status.observed && x.status.observed.usedBytes != null;
    const withBytes = all.filter(has), without = all.find((x) => !has(x) && x.properties.state === "ready" && x.properties.mode !== "part" && x.status && x.status.observed && x.status.observed.usedPercent != null);
    if (!withBytes.length || !without) ApiTest.skip("в наборе нет тома с usedBytes и тома без него");
    const vl = withBytes[0], size = vl.properties.sizeBytes + 100 * GB, grown = await env.call("PATCH", U(vl.uid), { properties: { sizeBytes: size } }, v(vl));
    if (grown.status === 422) ApiTest.skip("на диске нет места для роста");
    assert.status(grown, 200, null, "рост объёма");
    assert.eq([grown.body.status.observed.usedBytes, grown.body.status.observed.usedPercent], [vl.status.observed.usedBytes, Math.round((100 * vl.status.observed.usedBytes) / size)], "байты прежние, процент по новому объёму");
    const bigger = await env.ok("PATCH", U(without.uid), { properties: { sizeBytes: without.properties.sizeBytes + GB } }, v(without));
    assert.ok(!("usedBytes" in bigger.status.observed) && !("protectedBytes" in bigger.status.observed), "после смены объёма байт у тома нет");
    assert.status(await env.call("POST", `${U(without.uid)}/actions/format`, {}), 202);
    if (env.frozen) await env.advance(2);
    const done = await env.until(async () => {
      const x = await env.ok("GET", U(without.uid));
      return x.properties.state === "ready" && x;
    }, "форматирование закончилось");
    assert.eq([done.status.observed.usedPercent, "usedBytes" in done.status.observed], [0, false], "после форматирования процент 0, байт нет");
  }, { needs: ["patchUnit", "runUnitAction", "profileProp:vms.volume/1.usedBytes"], since: "1.11" });


  test("Встроенное хранилище: имя правится (rename, vms.edge/1 1.6) — PATCH name, пустое имя 422, имя остаётся после групповой правки", async () => {
    const env = await makeEnv();
    const list = (await env.list("/units?kind=storage")), st = list.find((x) => (x.writable || []).includes("replication") && !(x.writable || []).includes("sizeBytes"));
    if (!st) ApiTest.skip("в наборе нет обычного встроенного хранилища");
    assert.eq(st.writable, ["name", "replication"], "у обычного встроенного правятся имя и настройка");
    const kind = await env.ok("GET", "/kinds/storage");
    assert.ok((kind.capabilities || []).includes("rename"), "у вида есть rename");
    const empty = await env.call("PATCH", U(st.uid), { name: " " }, v(st));
    assert.status(empty, 422, "NAME_REQUIRED", "пустое имя");
    const res = await env.ok("PATCH", U(st.uid), { name: "Карта в шкафу" }, v(st));
    assert.eq(res.name, "Карта в шкафу", "имя новое");
    assert.eq((await env.ok("GET", U(st.uid))).name, "Карта в шкафу", "имя не стёрто");
    const other = list.find((x) => x.uid !== st.uid);
    const items = [{ uid: st.uid, patch: { name: "Карта в шкафу — 2" } }].concat(other ? [{ uid: other.uid, patch: { name: "Второе имя" } }] : []);
    const fresh = await vers(env, items.map((x) => x.uid));
    const run = await env.runOperation({ idempotencyKey: key(), items, expectedVersions: fresh });
    assert.eq(run.items.map((x) => x.state), items.map(() => "ok"), "групповая правка прошла");
    assert.eq((await env.ok("GET", U(st.uid))).name, "Карта в шкафу — 2", "имя после групповой правки");
  }, { needs: ["patchUnit", "kind:storage", "implements:vms.edge/1"], since: "1.6" });

  test("Хранилища сервера: у каждого диска тома и свободное место не больше размера диска (F98)", async () => {
    const env = await makeEnv();
    if (!env.builtin) ApiTest.skip("свободное место считает встроенный сервер, у другой системы оно своё");
    const servers = (await env.list("/units?kind=server")).filter((s) => ((s.status || {}).observed || {}).disks);
    const withFree = servers.filter((s) => s.status.observed.disks.some((d) => d.freeBytes != null));
    if (!withFree.length) ApiTest.skip("в наборе нет серверов с местом на дисках");
    const archives = (await env.list("/units?kind=archive.local")).concat(await env.list("/units?kind=archive.backup"), await env.list("/units?kind=archive.edge"), await env.list("/units?kind=archive.incidents"));
    const volumes = await env.list("/units?kind=volume");
    if (!volumes.some((x) => x.status && x.status.observed && x.status.observed.usedBytes != null)) ApiTest.skip("набор без согласования дисков и томов (профиль томов 1.11)");
    withFree.forEach((s) => {
      const mine = new Set(archives.filter((a) => a.parentId === s.uid).map((a) => a.uid));
      s.status.observed.disks.filter((d) => d.freeBytes != null).forEach((d) => {
        const used = volumes.filter((x) => mine.has(x.parentId) && x.properties.disk === d.disk).reduce((n, x) => n + (x.properties.sizeBytes || 0), 0);
        assert.ok(used + d.freeBytes <= d.sizeBytes, `${s.name}, ${d.disk}: тома ${used} + свободно ${d.freeBytes} больше размера ${d.sizeBytes}`);
      });
    });
  }, { needs: ["implements:vms.server/1", "implements:vms.volume/1"] });

  ApiTest.loaded("api-storage.js");
})();
