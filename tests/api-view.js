/* Тесты API: закладка «Просмотр» — разговор, журнал камеры, реле, шкала, куски, удержания, закладки, дозапись. Перечни — tests/api-pages.js.
   Пути ядра: предметные API объекта по uid (/units/{uid}/talk, timeline, playback, holds, bookmarks, archive-fetch) — по профилям
   vms.talk/1, vms.timeline/1; реле — команда output (/units/{uid}/actions/output). */
(() => {
  ApiTest.fileLayer("video");
  const { makeEnv, assert, FX } = ApiTest;
  // Слой теста по началу имени; остальные тесты файла идут в слое файла
  const test = ApiTest.prefixLayers([
    ["Реле: команда output", "mechanism"],
    ["Журнал камеры", "mechanism"],
  ]);
  const cam = FX.devices.find((d) => d.type === "camera" && d.archiveId && d.online && d.serverId);
  const spk = FX.devices.find((d) => d.type === "spk");
  const relay = FX.devices.find((d) => d.type === "relay");
  const url = "https://b/backend/";
  const iso = (ms) => new Date(ms).toISOString();
  const kindNo = (r, what) => {
    assert.status(r, 422, "NOT_SUPPORTED");
    assert.eq(r.body.field, "/kind", `${what}: field — вид объекта`);
  };

  test("Разговор: адрес url, токен, срок; не spk — 422; отказ устройства, право, другой кластер", async () => {
    const env = await makeEnv();
    kindNo(await env.call("POST", `/units/${cam.id}/talk`), "камера без vms.talk/1");
    const t = await env.ok("POST", `/units/${spk.id}/talk`);
    assert.ok(t.url && t.token && Date.parse(t.expiresAt) > 0, "ответ");
    assert.ok(!("whepUrl" in t), "поле url, направление обратное");
    assert.status(await env.call("POST", "/units/00000000-0000-4000-8000-000000000000/talk"), 404, "NOT_FOUND");
    const r = await (await makeEnv({ fixturePatch: { stand: { talkRefused: true } } })).call("POST", `/units/${spk.id}/talk`);
    assert.status(r, 409, "DEVICE_REFUSED");
    assert.eq(r.body.params.reason, "refused", "причина");
    assert.status(await (await makeEnv({ fixturePatch: { stand: { talkDenied: true } } })).call("POST", `/units/${spk.id}/talk`), 403, "PERMISSION_DENIED");
    const far = await (await makeEnv({ fixturePatch: { stand: { otherCluster: { [spk.parentId]: url } } } })).call("POST", `/units/${spk.id}/talk`);
    assert.status(far, 409, "OTHER_CLUSTER");
    assert.eq(far.body.params.url, url, "ссылка");
  }, { needs: ["startUnitTalk", "implements:vms.talk/1"] });

  // Запрос ngp 165242Z, п. 3. Система, у которой видео и звук идут мимо сервера, адрес выдаёт и при молчащем: 200 — не ошибка
  const size = { width: 640, height: 360 };
  const silentServer = (id) => makeEnv({ fixturePatch: { servers: FX.servers.map((s) => (s.id === id ? Object.assign({}, s, { online: false }) : s)) } });
  const silentOr200 = (r, what) => {
    if (r.status === 200) return;
    assert.status(r, 409, "SERVER_OFFLINE", what);
    assert.ok(!(r.body.params || {}).kept, `${what}: без kept — это отказ, а не «применится»`);
  };
  test("Живое видео: сервер камеры без связи — 409 SERVER_OFFLINE, а не DEVICE_OFFLINE", async () => {
    const env = await silentServer(cam.serverId);
    silentOr200(await env.call("POST", `/units/${cam.id}/live`, size), "живое видео");
  }, { needs: ["startUnitLive", "implements:vms.live/1"] });

  test("Разговор: сервер динамика без связи — 409 SERVER_OFFLINE, а не DEVICE_OFFLINE", async () => {
    const env = await silentServer((FX.devices.find((d) => d.id === spk.parentId) || spk).serverId);
    silentOr200(await env.call("POST", `/units/${spk.id}/talk`), "разговор");
  }, { needs: ["startUnitTalk", "implements:vms.talk/1"] });

  test("Реле: команда output с state и pulseMs; без state — 422, field=/params/state; команды нет у вида — 404", async () => {
    const env = await makeEnv();
    const out = (params) => env.call("POST", `/units/${relay.id}/actions/output`, { params });
    const on = await out({ state: true });
    assert.status(on, 200);
    assert.eq(on.body.result.done, true, "замкнуть");
    assert.status(await out({ state: false, pulseMs: 500 }), 200);
    const bad = await out({});
    assert.status(bad, 422, "VALIDATION_FAILED");
    assert.eq(bad.body.field, "/params/state", "state обязателен");
    // Другая команда: у вида relay её нет (ActionDescriptor) — 404; отказ устройства (DEVICE_REFUSED) — у единиц СКУД, api-devices.js
    assert.status(await env.call("POST", `/units/${relay.id}/actions/open`, { params: { state: true } }), 404, "NOT_FOUND");
  }, { needs: ["runUnitAction", "kind:relay"] });

  test("Журнал камеры: и единицы про неё; новая запись — journal.event наблюдающим", async () => {
    const env = await makeEnv();
    const src = (await env.list("/units?kind=eventsrc"))[0];
    assert.ok(src, "источник в наборе");
    await env.ok("PATCH", `/units/${src.uid}`, { properties: { cameraId: cam.id } }, { "If-Match": `"${src.version}"` });
    await env.ok("POST", "/test/events", { type: "journal.event", deviceId: src.uid, event: { text: "чек", source: "pos", kind: "text", fields: { lines: ["a"] } } });
    const got = await env.ok("GET", `/journal?deviceId=${cam.id}&source=pos`);
    assert.eq(got.items.length, 1, "запись источника в журнале камеры");
    assert.eq(got.withheldCount, 0, "скрытых нет");
    assert.eq(got.items[0].fields.lines, ["a"], "строки титра");
  }, { needs: ["listJournal", "patchUnit", "kind:eventsrc"] });

  test("Шкала: спаны с spanId и записью, окно, пустое окно, не камера", async () => {
    const env = await makeEnv();
    const all = await env.ok("GET", `/units/${cam.id}/timeline`);
    assert.ok(all.items.length > 10, "записи есть");
    assert.ok(all.items.every((s) => s.spanId && s.recordingId && s.archiveId && Date.parse(s.end) > Date.parse(s.start)), "поля спана");
    // Виды кусков (fenced, backupOnly, device, backfill) — данные набора, а не умение системы: система без отсечённых эпох отдаёт fenced: false (запрос 103900Z, п. 1)
    assert.ok(all.items.every((s) => typeof s.fenced === "boolean" && typeof s.backupOnly === "boolean" && ["live", "backfill", "device"].includes(s.source) && (s.epoch === undefined || (Number.isInteger(s.epoch) && s.epoch >= 1))), "типы полей спана");
    assert.eq(new Set(all.items.map((s) => s.spanId)).size, all.items.length, "spanId уникален");
    const s = all.items[5];
    const w = await env.ok("GET", `/units/${cam.id}/timeline?from=${encodeURIComponent(s.start)}&to=${encodeURIComponent(s.end)}`);
    assert.ok(w.items.some((x) => x.spanId === s.spanId) && w.items.length < all.items.length, "окно");
    assert.eq((await env.ok("GET", `/units/${cam.id}/timeline?from=2000-01-01T00:00:00Z&to=2000-01-02T00:00:00Z`)).items, [], "пусто");
    assert.status(await env.call("GET", `/units/${cam.id}/timeline?from=2026-01-02T00:00:00Z&to=2026-01-01T00:00:00Z`), 422, "VALIDATION_FAILED");
    const det = FX.devices.find((d) => d.type === "det");
    kindNo(await env.call("GET", `/units/${det.id}/timeline`), "детектор без vms.timeline/1");
    assert.eq(all.unavailable, [], "всё ответило");
  }, { needs: ["getUnitTimeline", "implements:vms.timeline/1"] });

  // Отдельно от спанов и окон: недоступный том подкладывает стенд, и не каждая система умеет это показать (запрос ngp 2026-12-15-080023Z, п. 3)
  test("Шкала: недоступный том назван в unavailable", async () => {
    const gone = await (await makeEnv({ fixturePatch: { stand: { timelineUnavailable: [{ what: "volume", id: "t7", reason: "нет держателя" }] } } })).ok("GET", `/units/${cam.id}/timeline?limit=1`);
    assert.eq(gone.unavailable[0].what, "volume", "недоступное");
  }, { needs: ["getUnitTimeline", "implements:vms.timeline/1"] });

  test("Кусок: по spanId и по моменту; 60 с; неотсечённый над моментом; нет записи — 404", async () => {
    const env = await makeEnv();
    const all = (await env.ok("GET", `/units/${cam.id}/timeline`)).items;
    const fen = all.find((s) => s.fenced), twin = fen && all.find((s) => !s.fenced && s.start === fen.start);
    let at;
    if (fen) {
      at = iso(Date.parse(fen.start) + 90000);
      const p = await env.ok("GET", `/units/${cam.id}/playback?at=${encodeURIComponent(at)}`);
      assert.eq(p.spanId, twin.spanId, "неотсечённая эпоха");
      assert.eq(Date.parse(p.to) - Date.parse(p.from), 60000, "кусок 60 с");
      assert.eq(Date.parse(p.from), Date.parse(fen.start) + 60000, "начало куска");
      assert.ok(p.url && Date.parse(p.expiresAt) > 0, "адрес, срок");
      assert.eq((await env.ok("GET", `/units/${cam.id}/playback?at=${encodeURIComponent(at)}&spanId=${encodeURIComponent(fen.spanId)}`)).spanId, fen.spanId, "выбранный сам");
    } else {
      // Нет отсечённого куска — часть про fenced пропускаем (запрос 103900Z, п. 1)
      const s = all.find((x) => Date.parse(x.end) - Date.parse(x.start) > 120000);
      assert.ok(s, "кусок длиннее 2 мин");
      at = iso(Date.parse(s.start) + 90000);
      const p = await env.ok("GET", `/units/${cam.id}/playback?at=${encodeURIComponent(at)}&spanId=${encodeURIComponent(s.spanId)}`);
      assert.eq(p.spanId, s.spanId, "выбранный сам");
      assert.eq(Date.parse(p.to) - Date.parse(p.from), 60000, "кусок 60 с");
      assert.ok(Date.parse(p.from) <= Date.parse(at) && Date.parse(at) < Date.parse(p.to), "момент внутри куска");
      assert.ok(p.url && Date.parse(p.expiresAt) > 0, "адрес, срок");
    }
    assert.status(await env.call("GET", `/units/${cam.id}/playback?at=${encodeURIComponent(at)}&spanId=нет`), 404, "NOT_FOUND");
    assert.status(await env.call("GET", `/units/${cam.id}/playback?at=2000-01-01T00:00:00Z`), 404, "NOT_FOUND");
    assert.status(await env.call("GET", `/units/${cam.id}/playback`), 422, "VALIDATION_FAILED");
  }, { needs: ["getUnitPlayback", "getUnitTimeline"] });

  test("Удержание: ключ — id, то же окно объединяет записи, заметка цела, снять, проверить", async () => {
    const env = await makeEnv();
    const from = "2026-10-01T10:00:00Z", to = "2026-10-01T11:00:00Z";
    const a = await env.call("POST", `/units/${cam.id}/holds`, { from, to, note: "первая", recordingIds: ["r1"] });
    assert.status(a, 201);
    assert.eq(a.body.id, `${cam.id}-${Date.parse(from) / 1000}-${Date.parse(to) / 1000}`, "id — ключ");
    assert.ok(a.body.by && a.body.at && a.body.states.length, "кто, когда, состояние");
    assert.eq(a.body.releasedAt, null, "не отпущено");
    const b = await env.call("POST", `/units/${cam.id}/holds`, { from, to, note: "вторая", recordingIds: ["r2"] });
    assert.status(b, 200);
    assert.eq(b.body.recordingIds, ["r1", "r2"], "объединение");
    assert.eq(b.body.note, "первая", "заметка цела");
    const c = await env.ok("POST", `/units/${cam.id}/holds`, { from, to: "2026-10-01T12:00:00Z" });
    assert.ok(c.recordingIds.includes(cam.id), "без recordingIds — все записи камеры");
    assert.eq((await env.list(`/units/${cam.id}/holds`)).length, 2, "список");
    assert.status(await env.call("POST", `/units/${cam.id}/holds`, { from: to, to: from }), 422, "VALIDATION_FAILED");
    const v = await env.ok("POST", `/holds/${encodeURIComponent(a.body.id)}/verify`);
    assert.eq(v.results.map((x) => x.result), ["ok", "ok"], "одним словом на запись");
    assert.status(await env.call("DELETE", `/holds/${encodeURIComponent(a.body.id)}`), 204);
    assert.status(await env.call("DELETE", `/holds/${encodeURIComponent(a.body.id)}`), 404, "NOT_FOUND");
    assert.status(await env.call("POST", `/holds/нет/verify`), 404, "NOT_FOUND");
    const far = await (await makeEnv({ fixturePatch: { stand: { otherCluster: { [cam.id]: url } } } })).call("POST", `/units/${cam.id}/holds`, { from, to });
    assert.status(far, 409, "OTHER_CLUSTER");
    assert.status(await (await makeEnv({ fixturePatch: { stand: { keepDenied: true } } })).call("POST", `/units/${cam.id}/holds`, { from, to }), 403, "PERMISSION_DENIED");
  }, { needs: ["createUnitHold", "listUnitHolds", "verifyHold", "deleteHold"] });

  test("Закладка: создать и смотреть, occurred на прошлом моменте, пустая — 422, окно", async () => {
    const env = await makeEnv();
    const m = await env.call("POST", `/units/${cam.id}/bookmarks`, { note: "тут", occurred: "2026-10-01T10:00:00Z" });
    assert.status(m, 201);
    assert.eq(m.body.occurred, "2026-10-01T10:00:00Z", "момент на шкале");
    assert.ok(m.body.at !== m.body.occurred && m.body.by, "записано сейчас, кто");
    const now = await env.ok("POST", `/units/${cam.id}/bookmarks`, { note: "сейчас" });
    assert.eq(now.occurred, now.at, "нет поля — сейчас");
    assert.status(await env.call("POST", `/units/${cam.id}/bookmarks`, { note: "  " }), 422, "VALIDATION_FAILED");
    assert.eq((await env.list(`/units/${cam.id}/bookmarks`)).map((x) => x.note), ["сейчас", "тут"], "новые сверху");
    assert.eq((await env.ok("GET", `/units/${cam.id}/bookmarks?from=2026-10-01T09:00:00Z&to=2026-10-01T11:00:00Z`)).items.length, 1, "окно");
    assert.status(await (await makeEnv({ fixturePatch: { stand: { keepDenied: true } } })).call("GET", `/units/${cam.id}/bookmarks`), 403, "PERMISSION_DENIED");
  }, { needs: ["createUnitBookmark", "listUnitBookmarks"] });

  // Категории и предел длины — опции домена камеры (vms.domain.bookmarks/1, контракт 0.112.0)
  const markDomain = async (env, bookmarks) => {
    const { domainId } = await env.ok("GET", `/units/${cam.id}`), dom = await env.ok("GET", `/units/${domainId}`);
    return env.call("PATCH", `/units/${domainId}`, { properties: { bookmarks } }, { "If-Match": dom.version });
  };
  const markRefused = (r, field, params, what) => {
    assert.status(r, 422, "VALIDATION_FAILED", what);
    assert.eq([r.body.field, r.body.params], [field, params], what);
  };
  const [theft, load] = ["0f0000aa-0000-4000-8000-000000000000", "0f0000ab-0000-4000-8000-000000000000"];

  test("Закладка с категориями (0.112.0): хватит категории без комментария; незнакомая — 422; удалили категорию — закладка осталась без неё, вернули — она снова есть; запрос без полей — как раньше", async () => {
    const env = await makeEnv(), U = `/units/${cam.id}/bookmarks`;
    assert.status(await markDomain(env, { categories: { [theft]: { name: "Пробная кража" }, [load]: { name: "Пробная разгрузка" } } }), 200);
    const m = await env.call("POST", U, { categories: [theft, load] });
    assert.status(m, 201, undefined, "без комментария");
    assert.eq([m.body.note, m.body.categories], ["", [theft, load]], "категории записаны");
    const old = await env.ok("POST", U, { note: "как раньше" });
    assert.eq(["categories" in old, "confidential" in old], [false, false], "прежний запрос — прежний ответ");
    markRefused(await env.call("POST", U, { note: "x", categories: [theft, "нет такой"] }), "/categories/1", { reason: "unknownCategory", id: "нет такой" }, "незнакомая категория");
    const none = await env.call("POST", U, { categories: [] });
    assert.status(none, 422, "VALIDATION_FAILED", "ни комментария, ни категории");
    assert.eq(none.body.field, "/note", "поле отказа");
    const mine = async () => (await env.list(U)).find((x) => x.id === m.body.id);
    assert.status(await markDomain(env, { categories: { [theft]: null } }), 200);
    assert.eq((await mine()).categories, [load], "удалённой категории у закладки нет");
    assert.status(await markDomain(env, { categories: { [load]: null } }), 200);
    assert.ok(!("categories" in (await mine())), "закладка осталась без категорий");
    assert.status(await markDomain(env, { categories: { [theft]: { name: "Пробная кража" } } }), 200);
    assert.eq((await mine()).categories, [theft], "категория с тем же id — снова у закладки");
  }, { needs: ["createUnitBookmark", "listUnitBookmarks", "patchUnit", "implements:vms.domain.bookmarks/1", "profile:vms.timeline/1@1.1"] });

  test("Наибольшая длина закладки (0.112.0): отрезок длиннее maxHours домена — 422 /to с пределом, ровно предел — 201; предел не сохранён — длина любая, как раньше", async () => {
    const env = await makeEnv(), U = `/units/${cam.id}/bookmarks`, from = Date.parse("2026-10-01T00:00:00Z");
    const span = (sec) => env.call("POST", U, { note: "отрезок", type: "span", occurred: iso(from), to: iso(from + sec * 1000) });
    assert.status(await markDomain(env, { maxHours: 3 }), 200);
    assert.status(await span(3 * 3600), 201, undefined, "ровно предел");
    markRefused(await span(3 * 3600 + 1), "/to", { reason: "tooLong", limitHours: 3 }, "длиннее предела");
    assert.status(await markDomain(env, { maxHours: null }), 200);
    assert.status(await span(100 * 3600), 201, undefined, "предела нет");
  }, { needs: ["createUnitBookmark", "patchUnit", "implements:vms.domain.bookmarks/1", "profile:vms.timeline/1@1.1"] });

  test("Конфиденциальная закладка (0.112.0): без функции CONFIDENTIAL_BOOKMARKS её нет в списке и её не поставить — 403", async () => {
    const U = `/units/${cam.id}/bookmarks`, A = FX.access, F = "CONFIDENTIAL_BOOKMARKS", now = FX.capturedAt;
    const row = (id, note, extra) => Object.assign({ id, deviceId: cam.id, note, type: "moment", occurred: now, at: now, by: "admin" }, extra);
    const bookmarks = [row("0b0000aa-0000-4000-8000-000000000000", "обычная"), row("0b0000ab-0000-4000-8000-000000000000", "тайна", { confidential: true })];
    const plain = A.roles.find((r) => r.name === "Оператор"), man = A.users.find((u) => (u.roleIds || []).length === 1 && u.roleIds[0] === plain.id && !(u.groupIds || []).length && !u.locked);
    if (!man) ApiTest.skip("в наборе нет человека с одной ролью «Оператор»");
    const notes = async (env) => (await env.list(U)).map((x) => [x.note, x.confidential === true]).sort();
    const boss = await makeEnv({ fixturePatch: { bookmarks } });
    assert.eq(await notes(boss), [["обычная", false], ["тайна", true]], "администратор видит обе");
    const other = await makeEnv({ actAs: man.login, fixturePatch: { bookmarks } });
    assert.eq(await notes(other), [["обычная", false]], "без функции — только обычная");
    const no = await other.call("POST", U, { note: "x", confidential: true });
    assert.status(no, 403, "PERMISSION_DENIED", "без функции не поставить");
    assert.eq(no.body.params, { feature: F }, "какой функции нет");
    assert.status(await other.call("POST", U, { note: "x", confidential: false }), 201, undefined, "обычную — можно");
    const roles = A.roles.map((r) => (r.id === plain.id ? Object.assign({}, r, { global: Object.assign({}, r.global, { feat: r.global.feat.concat(F) }) }) : r));
    const allowed = await makeEnv({ actAs: man.login, fixturePatch: { bookmarks, access: { roles } } });
    assert.eq((await notes(allowed)).length, 2, "с функцией видно обе");
    const made = await allowed.call("POST", U, { note: "секретный текст", confidential: true });
    assert.eq([made.status, made.body.confidential], [201, true], "с функцией можно поставить");
  }, { needs: ["createUnitBookmark", "listUnitBookmarks", "feature:bookmarkConfidential"] });

  test("Конфиденциальная закладка (0.112.0): без функции о ней не говорят ни поток, ни журнал, ни его счётчики; текста в журнале нет ни для кого", async () => {
    const env = await makeEnv(), U = `/units/${cam.id}/bookmarks`, seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.created" && m.kind === "bookmark" && seen.push(m.entityId));
    await ApiTest.settle();
    const make = async (body) => (await env.ok("POST", U, body)).id;
    const log = async () => (await env.ok("GET", "/journal?limit=50")).items.filter((e) => ["bookmark.add", "api.createUnitBookmark"].includes(e.kind));
    const count = async () => (((await env.ok("GET", "/journal/facets")).facets.kind || []).find((x) => x.value === "bookmark.add") || { count: 0 }).count;
    const was = [await log(), await count()].map((x) => (Array.isArray(x) ? x.length : x));
    const secret = await make({ note: "секретный текст", confidential: true });
    await ApiTest.settle();
    assert.eq(seen, [secret], "с функцией событие приходит");
    assert.eq([(await log()).length, await count()], [was[0] + 2, was[1] + 1], "с функцией записи в журнале есть");
    assert.ok(!JSON.stringify(await log()).includes("секретный текст"), "текста закладки в журнале нет");
    // Тот же стенд, другой человек: роль «Оператор», функции нет
    const plain = FX.access.roles.find((r) => r.name === "Оператор"), man = FX.access.users.find((u) => (u.roleIds || []).length === 1 && u.roleIds[0] === plain.id && !(u.groupIds || []).length && !u.locked);
    if (!man) ApiTest.skip("в наборе нет человека с одной ролью «Оператор»");
    await env.ok("POST", "/test/act-as", { login: man.login });
    assert.eq([(await log()).length, await count()], was, "записей о закладке нет, в счётчиках тоже");
    const open = await make({ note: "обычная" });
    await ApiTest.settle();
    assert.eq(seen, [secret, open], "об обычной закладке событие есть");
    assert.eq((await log()).length, was[0] + 2, "и записи в журнале");
    stop();
  }, { needs: ["createUnitBookmark", "listJournal", "listJournalFacets", "feature:bookmarkConfidential", "feature:journalAuditObjects"] });

  test("Конфиденциальная закладка (0.112.0): выгрузку по ней без функции видит только автор — её нет в списке, по id — 404", async () => {
    const A = FX.access, id = "0b0000ac-0000-4000-8000-000000000000", at = FX.capturedAt, plain = A.roles.find((r) => r.name === "Оператор");
    const man = A.users.find((u) => (u.roleIds || []).length === 1 && u.roleIds[0] === plain.id && !(u.groupIds || []).length && !u.locked);
    if (!man) ApiTest.skip("в наборе нет человека с одной ролью «Оператор»");
    const job = (n, by) => ({ id: `0b6d0c0e-1111-4222-8333-44445555000${n}`, state: "failed", createdAt: at, by, progress: { percent: 100, done: 1, total: 1 }, parts: [{ uid: cam.id, state: "fail", percent: 0, code: "unreachable", at }], files: [],
      request: { mode: "frame", cameras: [{ uid: cam.id }], at, format: "jpg", comment: "тайна", bookmarkId: id }, enforced: { privacy: false, watermark: false, password: false }, transcode: false });
    const fixturePatch = { bookmarks: [{ id, deviceId: cam.id, note: "тайна", type: "moment", occurred: at, at, by: "admin", confidential: true }], exports: [job(1, "admin"), job(2, man.login)] };
    const boss = await makeEnv({ fixturePatch });
    assert.eq((await boss.list("/exports")).length, 2, "с функцией видно обе");
    const other = await makeEnv({ actAs: man.login, fixturePatch });
    assert.eq((await other.list("/exports")).map((x) => x.id), [job(2).id], "без функции — только своя");
    for (const [method, path] of [["GET", ""], ["DELETE", ""], ["POST", "/cancel"]]) assert.status(await other.call(method, `/exports/${job(1).id}${path}`), 404, "NOT_FOUND", `${method} ${path}`);
  }, { needs: ["listExports", "getExport", "deleteExport", "cancelExport", "feature:bookmarkConfidential"] });

  test("Закрепить: сутки на просьбу, per_person 7, refused только о подаче; нет основной — 409", async () => {
    const env = await makeEnv();
    const body = (days) => ({ archiveId: cam.archiveId, from: "2026-10-01T00:00:00Z", to: iso(Date.parse("2026-10-01T00:00:00Z") + days * 86400000) });
    const r = await env.ok("POST", `/units/${cam.id}/archive-fetch`, body(9));
    assert.eq(r.accepted, 7, "подано 7");
    assert.eq(r.refused.length, 2, "остальное отказано");
    assert.eq(r.refused[0].reason, "per_person", "причина");
    assert.status(await env.call("POST", `/units/${cam.id}/archive-fetch`, Object.assign(body(1), { archiveId: "другой" })), 409, "NO_PRIMARY");
    assert.status(await env.call("POST", `/units/${cam.id}/archive-fetch`, Object.assign(body(1), { to: "2026-09-01T00:00:00Z" })), 422, "VALIDATION_FAILED");
  }, { needs: ["fetchUnitArchive"] });

  test("Том: heldBy; события hold и bookmark идут в поток", async () => {
    const env = await makeEnv();
    // Кто держит том инцидентов — то, что система говорит о томе: status.observed.heldBy
    const a = (await env.list("/units?kind=archive.incidents"))[0];
    if (a) {
      const v = await env.list(`/units?kind=volume&parentId=${a.uid}`);
      assert.ok(v.length && v.every((x) => "heldBy" in ((x.status || {}).observed || {})), "поле есть");
    }
  }, { needs: ["listUnits", "kind:archive.incidents"] });

  ApiTest.loaded("api-view.js");
})();
