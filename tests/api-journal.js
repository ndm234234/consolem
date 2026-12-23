/* Тесты API: поиск в журнале (0.8.0, возможность journalSearch) — текст, списки и «скрыть», группа и автор,
   страница вокруг записи, счётчики по полям, каталог видов. Записи — набора и стенда (stand.journal), если он есть. */
(() => {
  ApiTest.fileLayer("mechanism");
  const { test, makeEnv, assert, FX } = ApiTest;
  const LEVELS = ["alarm", "error", "audit", "info", "service"];
  const levelOf = (e) => (LEVELS.includes(e.level) ? e.level : e.category === "audit" ? "audit" : e.category === "alarm" ? "alarm" : "info");
  const ids = (list) => list.map((e) => e.id);
  // Запись набора с текстом из нескольких слов: по ней проверяется синтаксис q
  const SAMPLE = FX.journal.find((e) => e.text.split(" ").length >= 3) || FX.journal[0];

  test("Журнал: q — слова (И), «|» (ИЛИ), фраза в кавычках, «-слово», регистр и «ё»", async () => {
    const env = await makeEnv();
    const [w1, w2] = SAMPLE.text.split(" ");
    const has = async (q) => ids(await env.list(`/journal?limit=1000&q=${encodeURIComponent(q)}`)).includes(SAMPLE.id);
    assert.ok(await has(`${w1} ${w2}`), `оба слова: «${w1} ${w2}»`);
    assert.ok(await has(`${w1.toUpperCase()} ${w2.replace(/е/g, "ё")}`), "регистр и «ё» не важны");
    assert.ok(await has(`"${w1} ${w2}"`), "фраза по порядку");
    assert.ok(!(await has(`"${w2} ${w1}"`)), "фраза в обратном порядке не находится");
    assert.ok(!(await has(`${w1} -${w2}`)), "«-слово» убирает запись");
    assert.ok(await has(`нетакогослова|${w1} ${w2}`), "ИЛИ: вторая группа находит");
    assert.ok(!(await has(`нетакогослова ${w1}`)), "И: лишнее слово не находит");
    const found = await env.list(`/journal?limit=1000&q=${encodeURIComponent(w1)}`);
    assert.ok(found.length > 0, "что-то найдено");
  }, { needs: ["feature:journalSearch", "listJournal"] });

  test("Журнал: списки через запятую и «скрыть» у category, kind, level; deviceMatch=exact", async () => {
    const env = await makeEnv();
    const two = await env.list("/journal?limit=1000&category=audit,alarm");
    assert.ok(two.length && two.every((e) => ["audit", "alarm"].includes(e.category)), "category: audit или alarm");
    assert.ok(two.some((e) => e.category === "audit") && two.some((e) => e.category === "alarm"), "есть обе");
    const notAudit = await env.list("/journal?limit=1000&categoryNot=audit");
    assert.ok(notAudit.length && notAudit.every((e) => e.category !== "audit"), "categoryNot");
    const all = await env.list("/journal?limit=1000");
    assert.eq(two.length + notAudit.filter((e) => e.category !== "alarm").length, all.length, "части дают целое");
    const kinds = [...new Set(all.map((e) => e.kind).filter(Boolean))].slice(0, 2);
    const byKind = await env.list(`/journal?limit=1000&kind=${kinds.join(",")}`);
    assert.eq(byKind.length, all.filter((e) => kinds.includes(e.kind)).length, `kind=${kinds.join(",")}`);
    const noKind = await env.list(`/journal?limit=1000&kindNot=${kinds[0]}`);
    assert.eq(noKind.length, all.filter((e) => e.kind !== kinds[0]).length, "kindNot");
    assert.ok(all.every((e) => LEVELS.includes(e.level)), "level у каждой записи из перечня");
    const lv = await env.list("/journal?limit=1000&level=audit,error");
    assert.eq(lv.length, all.filter((e) => ["audit", "error"].includes(levelOf(e))).length, "level списком");
    const noService = await env.list("/journal?limit=1000&levelNot=service");
    assert.ok(noService.every((e) => levelOf(e) !== "service"), "levelNot");
    const devs = [...new Set(all.map((e) => e.deviceId).filter(Boolean))].slice(0, 2);
    const exact = await env.list(`/journal?limit=1000&deviceMatch=exact&deviceId=${devs.join(",")}`);
    assert.eq(exact.length, all.filter((e) => devs.includes(e.deviceId)).length, "deviceId списком, точно");
    const notDev = await env.list(`/journal?limit=1000&deviceIdNot=${devs[0]}`);
    assert.eq(notDev.length, all.filter((e) => e.deviceId !== devs[0]).length, "deviceIdNot");
  }, { needs: ["feature:journalSearch", "listJournal"] });

  test("Журнал: автор у каждой записи — логин или «система», не пустой (0.14.0)", async () => {
    const env = await makeEnv();
    const all = await env.list("/journal?limit=1000");
    assert.ok(all.length > 0, "в журнале есть записи");
    const bad = all.filter((e) => typeof e.actor !== "string" || !e.actor);
    assert.eq(bad.length, 0, `записи без автора: ${bad.slice(0, 3).map((e) => e.id).join(", ")}`);
  }, { needs: ["listJournal"] });

  // С 0.81.0 (запрос ngp 172612Z): журнал собран из истории серверов, часть не ответила — 200 с unavailable, у выгрузки — X-Unavailable.
  // Запрос ngp 181909Z: у системы источники бывают без связи и до пометки (one-domain: серверы offline) — сравнение с исходным ответом;
  // пометка стенда заменяет настоящий список; у выгрузки нет limit — базовый отбор category
  test("Журнал: не все серверы ответили — unavailable у GET /journal на каждой странице, X-Unavailable у выгрузки; пометку сняли — как было", async () => {
    const env = await makeEnv();
    const header = (res) => Object.entries(res.headers || {}).find(([k]) => k.toLowerCase() === "x-unavailable")?.[1];
    const gone = [{ what: "server", id: "srv-x", reason: "Нет связи" }];
    const exports = (await env.ok("GET", "/reference")).capabilities.operations.includes("exportJournal");
    const csv = async (msg) => {
      const file = await env.call("GET", "/journal/export?category=audit");
      assert.status(file, 200, null, msg);
      return header(file);
    };
    const was = JSON.stringify((await env.ok("GET", "/journal?limit=2")).unavailable);
    const wasHeader = exports ? await csv("выгрузка до пометки") : undefined;
    assert.status(await env.call("POST", "/test/partial", { unavailable: gone }), 204, null, "пометка включена");
    const first = await env.ok("GET", "/journal?limit=2");
    assert.eq(JSON.stringify(first.unavailable), JSON.stringify(gone), "первая страница: что не ответило — список пометки");
    assert.ok(first.items.length > 0, "записи, что пришли, есть");
    if (first.nextCursor) {
      const next = await env.ok("GET", `/journal?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`);
      assert.eq(JSON.stringify(next.unavailable), JSON.stringify(gone), "следующая страница — тоже");
    }
    if (exports) assert.eq(await csv("выгрузка с пометкой"), "server:srv-x", "выгрузка: X-Unavailable — what:id");
    assert.status(await env.call("POST", "/test/partial", { unavailable: [] }), 204, null, "пометка снята");
    assert.eq(JSON.stringify((await env.ok("GET", "/journal?limit=2")).unavailable), was, "снова как до пометки");
    if (exports) assert.eq(await csv("выгрузка после пометки"), wasHeader, "выгрузка: заголовок как до пометки");
  }, { needs: ["listJournal", "testPartial"] });

  test("Журнал: автор — поле actor, отбор actor и actorNot", async () => {
    const env = await makeEnv();
    const all = await env.list("/journal?limit=1000");
    const who = all.find((e) => e.actor);
    if (!who) return assert.ok(true, "записей с автором в наборе нет — проверять нечего");
    assert.ok(all.every((e) => typeof e.actor === "string" && e.actor), "actor — непустая строка");
    const mine = await env.list(`/journal?limit=1000&actor=${encodeURIComponent(who.actor)}`);
    assert.eq(mine.length, all.filter((e) => e.actor === who.actor).length, `actor=${who.actor}`);
    const other = await env.list(`/journal?limit=1000&actorNot=${encodeURIComponent(who.actor)}`);
    assert.eq(other.length, all.length - mine.length, "actorNot");
  }, { needs: ["feature:journalSearch", "listJournal"] });

  test("Журнал: around — страница вокруг записи, запись входит при любом отборе; нет записи — 404", async () => {
    const env = await makeEnv();
    const all = await env.list("/journal?limit=1000");
    const mid = all[Math.floor(all.length / 2)];
    const page = await env.ok("GET", `/journal?around=${mid.id}&limit=5`);
    assert.eq(ids(page.items), ids(all.slice(all.indexOf(mid) - 2, all.indexOf(mid) + 3)), "по две записи с каждой стороны");
    assert.ok(!page.nextCursor, "курсора нет");
    const top = await env.ok("GET", `/journal?around=${all[0].id}&limit=5`);
    assert.eq(ids(top.items), ids(all.slice(0, 5)), "у края — сколько есть");
    const other = mid.category === "audit" ? "alarm" : "audit";
    const f = await env.ok("GET", `/journal?around=${mid.id}&limit=7&category=${other}`);
    assert.ok(ids(f.items).includes(mid.id), "запись вне отбора входит");
    assert.ok(f.items.every((e) => e.id === mid.id || e.category === other), "остальные — по отбору");
    const none = await env.call("GET", "/journal?around=c9999999-0000-4000-8000-000000000000");
    assert.eq(none.status, 404, "нет записи");
  }, { needs: ["feature:journalSearch", "listJournal"] });

  test("Журнал: счётчики — total как у списка, поле без своего условия, periodTotal, facetLimit", async () => {
    const env = await makeEnv();
    const all = await env.list("/journal?limit=1000");
    const q = "level=audit,info";
    const f = await env.ok("GET", `/journal/facets?${q}`);
    assert.eq(f.total, (await env.list(`/journal?limit=1000&${q}`)).length, "total = записей списка");
    const byLevel = Object.fromEntries(f.facets.level.map((x) => [x.value, x.count]));
    LEVELS.forEach((l) => assert.eq(byLevel[l] || 0, all.filter((e) => levelOf(e) === l).length, `level ${l} — без условия на level`));
    assert.eq(f.periodTotal, all.filter((e) => levelOf(e) !== "service").length, "periodTotal: service скрыт условием level");
    assert.eq((await env.ok("GET", "/journal/facets")).periodTotal, all.length, "periodTotal без level — все");
    const kindSum = f.facets.kind.reduce((s, x) => s + x.count, 0);
    assert.eq(kindSum, f.total - all.filter((e) => ["audit", "info"].includes(levelOf(e)) && !e.kind).length, "сумма по kind — записи с kind");
    assert.ok(f.facets.kind.every((x, i, a) => !i || a[i - 1].count >= x.count), "больше — первыми");
    const k0 = f.facets.kind[0].value, fk = await env.ok("GET", `/journal/facets?${q}&kind=${encodeURIComponent(k0)}`);
    assert.eq(JSON.stringify(fk.facets.kind), JSON.stringify(f.facets.kind), "kind — без условия на kind");
    assert.eq(fk.total, f.facets.kind[0].count, "total — с условием на kind");
    const bad = await env.list("/journal?limit=1000&from=garbage");
    assert.eq(bad.length, 0, "from не дата — записей нет, как до 0.8.0");
    const cut = await env.ok("GET", "/journal/facets?facetLimit=1");
    assert.ok(Object.values(cut.facets).every((a) => a.length <= 1), "facetLimit режет");
    const kinds = new Set(all.map((e) => e.kind).filter(Boolean)).size;
    if (kinds > 1) assert.eq(cut.more.kind, kinds - 1, "more — сколько не вошло");
    assert.eq((await env.call("GET", "/journal/facets?facetLimit=0")).status, 422, "facetLimit=0 — 422");
  }, { needs: ["feature:journalSearch", "listJournalFacets"] });

  test("Журнал: каталог видов — код, подпись Text, группа; коды не повторяются", async () => {
    const env = await makeEnv();
    const list = (await env.ok("GET", "/journal/kinds")).items;
    assert.ok(list.length > 0, "каталог не пуст");
    assert.eq(new Set(list.map((k) => k.id)).size, list.length, "коды не повторяются");
    assert.ok(list.every((k) => k.label && typeof k.label.text === "string" && k.label.text && LEVELS.includes(k.level)), "подпись и группа");
    const known = new Set(list.map((k) => k.id));
    const events = FX.kinds.flatMap((k) => (k.events || []).map((e) => e.id));
    assert.ok(events.every((id) => known.has(id)), "события видов объектов — в каталоге");
  }, { needs: ["listJournalKinds"] });

  test("Журнал: страницы назад — prevCursor и offset (0.9.0)", async () => {
    const env = await makeEnv();
    const all = await env.list("/journal?limit=1000&level=audit,info");
    const p1 = await env.ok("GET", "/journal?limit=5&level=audit,info");
    assert.ok(!p1.prevCursor, "у первой страницы prevCursor нет");
    if (p1.offset !== undefined) assert.eq(p1.offset, 0, "offset первой страницы");
    const p2 = await env.ok("GET", `/journal?limit=5&level=audit,info&cursor=${encodeURIComponent(p1.nextCursor)}`);
    const p3 = await env.ok("GET", `/journal?limit=5&level=audit,info&cursor=${encodeURIComponent(p2.nextCursor)}`);
    assert.eq(ids(p3.items), ids(all.slice(10, 15)), "третья страница по nextCursor");
    if (p3.offset !== undefined) assert.eq(p3.offset, 10, "offset третьей страницы");
    assert.ok(p3.prevCursor, "у третьей страницы есть prevCursor");
    const back = await env.ok("GET", `/journal?limit=5&level=audit,info&cursor=${encodeURIComponent(p3.prevCursor)}`);
    assert.eq(ids(back.items), ids(p2.items), "prevCursor — предыдущая страница");
    const first = await env.ok("GET", `/journal?limit=5&level=audit,info&cursor=${encodeURIComponent(back.prevCursor)}`);
    assert.eq(ids(first.items), ids(p1.items), "назад до первой");
    assert.ok(!first.prevCursor, "у первой — без prevCursor");
    const wide = await env.ok("GET", `/journal?limit=12&level=audit,info&cursor=${encodeURIComponent(p3.prevCursor)}`);
    assert.eq(ids(wide.items), ids(all.slice(0, 12)), "назад у начала — первая страница целиком");
  }, { needs: ["feature:journalSearch", "feature:journalAudit", "listJournal"] });

  test("Журнал: аудит — изменение через API даёт запись: кто, адрес, операция, «было → стало» (0.9.0)", async () => {
    const env = await makeEnv();
    const me = await env.ok("GET", "/me");
    const all = await env.list("/journal?limit=1000");
    assert.ok(all.every((e) => typeof e.actor === "string" && e.actor), "автор у каждой записи");
    const cam = (await env.ok("GET", "/units?kind=camera&limit=1")).items[0];
    await env.ok("PATCH", `/units/${cam.uid}`, { name: `${cam.name} (проба)` }, { "If-Match": `"${cam.version}"` });
    const top = (await env.ok("GET", "/journal?limit=1")).items[0];
    assert.eq(top.kind, "api.patchUnit", "вид записи — операция");
    assert.eq(top.level, "audit", "группа — аудит");
    assert.eq(top.actor, me.login, "кто — пользователь запроса");
    assert.eq(top.deviceId, cam.uid, "объект записи");
    assert.ok(top.fields && top.fields.ip, "адрес запроса");
    assert.eq(top.fields.operation, "patchUnit", "operation");
    assert.eq(JSON.stringify(top.fields.change), JSON.stringify({ field: "Имя", before: cam.name, after: `${cam.name} (проба)` }), "было → стало");
    const kinds = (await env.ok("GET", "/journal/kinds")).items;
    assert.ok(kinds.some((k) => k.id === "api.patchUnit" && k.level === "audit"), "вид записи — в каталоге");
    const mine = await env.list(`/journal?limit=1000&actor=${encodeURIComponent(me.login)}&kind=api.patchUnit`);
    assert.ok(mine.some((e) => e.id === top.id), "отбор по автору находит запись");
  }, { needs: ["feature:journalSearch", "feature:journalAudit", "listJournal", "patchUnit", "kind:camera"] });

  test("Журнал: аудит — секреты не попадают в запись и в CSV; каждое удаление — своя запись с именем (0.9.0)", async () => {
    const env = await makeEnv();
    // Секреты — в шаге «HTTP-запрос» правила. Система, у которой в каталоге правил его нет (one-domain), эту часть пропускает
    const ref = await env.ok("GET", "/reference");
    if ((ref.ruleActions || []).some((a) => a.source === "net" && a.action === "http")) {
      const r = (await env.ok("GET", "/rules?limit=1")).items[0];
      const got = await env.call("GET", `/rules/${r.id}`);
      const body = JSON.parse(JSON.stringify(got.body));
      ["id", "version", "status", "createdAt", "createdBy", "changedAt", "changedBy", "mute", "order"].forEach((k) => delete body[k]);
      body.steps = [{ source: "net", action: "http", method: "POST", url: "https://admin:S3cr3tPw@hook.example/x?token=abc123", auth: "bearer", headers: "Authorization: Bearer TOPSECRET" }];
      await env.ok("PUT", `/rules/${r.id}`, body, { "If-Match": `"${got.body.version}"` });
      const top = (await env.ok("GET", "/journal?limit=1")).items[0];
      assert.eq(top.kind, "api.putRule", "запись о правиле");
      assert.eq(top.fields.ruleId, r.id, "ссылка на правило");
      const csv = await env.call("GET", "/journal/export?level=audit");
      const text = JSON.stringify(top) + (csv.status === 200 ? csv.body : "");
      assert.ok(!/S3cr3tPw|TOPSECRET|abc123/.test(text), "пароль в адресе, заголовок и токен скрыты");
    }
    const sched = (await env.ok("GET", "/schedules?limit=3")).items.slice(0, 2);
    for (const x of sched) await env.ok("DELETE", `/schedules/${x.id}`, undefined, { "If-Match": `"${x.version}"` });
    const del = (await env.ok("GET", "/journal?limit=5&kind=api.deleteSchedule")).items;
    assert.eq(del.length, sched.length, "каждое удаление — своя запись");
    assert.ok(sched.every((x) => del.some((e) => e.text.includes(x.name))), "в записи — имя удалённого");
  }, { needs: ["feature:journalSearch", "feature:journalAudit", "listJournal", "getRule", "putRule", "deleteSchedule", "exportJournal"] });

  test("Журнал: выгрузка CSV — весь отбор, время со смещением пояса, «Кто», защита от формул (0.9.0)", async () => {
    const env = await makeEnv();
    // Базовый отбор category, а не level: выгрузка не зависит от journalSearch (запрос ngp 213953Z)
    // Живой журнал растёт между чтениями: список и выгрузку держит одно окно to — время последней записи, по часам
    // сервера (запрос ngp 105945Z, п. 4)
    const last = (await env.ok("GET", "/journal?limit=1&category=audit")).items[0];
    const win = `category=audit&to=${encodeURIComponent(last.occurredAt || last.at)}`;
    const list = await env.list(`/journal?limit=1000&${win}`);
    const res = await env.call("GET", `/journal/export?${win}&tz=Asia/Tokyo&delimiter=%3B&lang=en`);
    assert.eq(res.status, 200, "ответ 200");
    assert.ok(/text\/csv/.test(res.headers["content-type"] || ""), "тип text/csv");
    assert.ok(/attachment; filename="journal-\d{8}-\d{4}\.csv"/.test(res.headers["content-disposition"] || ""), "имя файла");
    const lines = res.body.replace(/^\ufeff/, "").split("\r\n").filter(Boolean);
    assert.eq(lines.length, list.length + 1, "заголовок и все записи отбора");
    assert.eq(lines[0].split(";")[0], "ID", "заголовок по lang");
    const row = lines[1].split(";");
    assert.eq(row[0], list[0].id, "новые первыми");
    assert.ok(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/.test(row[1]), `время со смещением tz: ${row[1]}`);
    // В CSV — целые секунды, в JSON могут быть доли: доли отброшены, а не округлены (п. 2)
    assert.eq(Date.parse(row[1]), Math.floor(Date.parse(list[0].occurredAt || list[0].at) / 1000) * 1000, "та же секунда");
    assert.ok(lines.slice(1).every((l) => !/^[=+@-]/.test(l.split(";").pop())), "описание не начинается с формулы");
    // Запись есть, когда ответ выгрузки дочитан; на живом журнале она не обязательно первая (пп. 3, 4)
    const known = new Set(list.map((e) => e.id));
    const fresh = (await env.ok("GET", "/journal?limit=200&category=audit")).items.filter((e) => !known.has(e.id));
    assert.ok(fresh.some((e) => e.kind === "jexport"), "выгрузка — запись аудита, видна сразу после ответа");
    assert.eq((await env.call("GET", "/journal/export?tz=Mars/Base")).status, 422, "неизвестный пояс — 422");
  }, { needs: ["listJournal", "exportJournal"] });

  /* ----- Аудит по объектам (0.104.0, возможность journalAuditObjects) ----- */

  const OBJ = ["feature:journalAudit", "feature:journalAuditObjects", "listJournal"];
  const copy = (x) => JSON.parse(JSON.stringify(x));
  // Записи, которых не было до действия fn, — новые первыми; api — записи о запросах, rows — по объектам
  async function made(env, fn) {
    const read = () => env.list("/journal?limit=1000&category=audit");
    const known = new Set(ids(await read()));
    const res = await fn();
    const fresh = (await read()).filter((e) => !known.has(e.id));
    return { res, all: fresh, api: fresh.filter((e) => e.kind.startsWith("api.")), rows: fresh.filter((e) => !e.kind.startsWith("api.")), of: (kind) => fresh.filter((e) => e.kind === kind) };
  }
  const patchUnit = async (env, uid, body) => env.ok("PATCH", `/units/${uid}`, body, { "If-Match": await env.etag(`/units/${uid}`) });
  const camOf = async (env) => (await env.ok("GET", "/units?kind=camera&limit=1")).items[0];

  test("Аудит по объектам (0.104.0): правка камеры — запись о запросе как раньше и запись cam.set с узлом, ролью и связью", async () => {
    const env = await makeEnv();
    const me = await env.ok("GET", "/me"), cam = await camOf(env);
    const got = await made(env, () => patchUnit(env, cam.uid, { name: `${cam.name} (проба)` }));
    const top = (await env.ok("GET", "/journal?limit=1")).items[0];
    assert.eq([top.kind, top.fields.operation, top.fields.change.after], ["api.patchUnit", "patchUnit", `${cam.name} (проба)`], "первая — запись о запросе, поля прежние");
    assert.eq(got.all.map((e) => e.kind), ["api.patchUnit", "cam.set"], "две записи: о запросе и об объекте");
    const row = got.of("cam.set")[0], f = row.fields;
    assert.eq([row.category, row.level, row.actor, row.deviceId, row.cameraId], ["audit", "audit", me.login, cam.uid, cam.uid], "группа, автор и объект");
    assert.eq(f.requestId, top.id, "requestId — id записи о запросе");
    assert.eq(f.change, { field: "Имя", before: cam.name, after: `${cam.name} (проба)` }, "было → стало");
    assert.ok(f.ip, "адрес запроса");
    assert.ok(typeof f.role === "string" && f.role, "роль автора");
    const server = await env.ok("GET", `/units/${f.node.id}`);
    assert.eq([server.kind, server.name], ["server", f.node.name], "узел — сервер домена, с именем");
    assert.eq([top.fields.role, top.fields.node.id], [f.role, f.node.id], "роль и узел — и у записи о запросе");
    assert.ok(row.text.includes(cam.name), "имя объекта — в тексте");
  }, { needs: [...OBJ, "patchUnit", "kind:camera"] });

  test("Аудит по объектам: hideDetailedRequests убирает запись о запросе у списка, счётчиков и CSV; без параметра — все записи", async () => {
    const env = await makeEnv();
    const cam = await camOf(env);
    const got = await made(env, () => patchUnit(env, cam.uid, { name: `${cam.name} (проба)` }));
    const [api] = got.api, [row] = got.rows;
    const last = (await env.ok("GET", "/journal?limit=1")).items[0], win = `to=${encodeURIComponent(last.occurredAt || last.at)}`;
    const all = ids(await env.list(`/journal?limit=1000&${win}`)), off = ids(await env.list(`/journal?limit=1000&${win}&hideDetailedRequests=false`)), brief = ids(await env.list(`/journal?limit=1000&${win}&hideDetailedRequests=true`));
    assert.ok(all.includes(api.id) && all.includes(row.id), "без параметра — обе записи");
    assert.eq(off, all, "false — как без параметра");
    assert.ok(!brief.includes(api.id) && brief.includes(row.id), "true — только запись об объекте");
    assert.ok(brief.every((id) => all.includes(id)), "новых записей параметр не добавляет");
    if ((await env.ok("GET", "/reference")).capabilities.operations.includes("listJournalFacets")) {
      const f = await env.ok("GET", `/journal/facets?${win}&hideDetailedRequests=true`);
      assert.eq([f.total, f.periodTotal], [brief.length, brief.length], "счётчики — те же записи");
      assert.eq((await env.ok("GET", `/journal/facets?${win}`)).total, all.length, "счётчики без параметра — все");
    }
    if ((await env.ok("GET", "/reference")).capabilities.operations.includes("exportJournal")) {
      const csv = (await env.call("GET", `/journal/export?${win}&category=audit&hideDetailedRequests=true`)).body;
      assert.ok(!csv.includes(api.id) && csv.includes(row.id), "CSV — те же записи");
    }
    // Запрос без записей по объектам остаётся
    const s = (await env.ok("GET", "/schedules?limit=1")).items[0];
    const del = await made(env, () => env.ok("DELETE", `/schedules/${s.id}`, undefined, { "If-Match": `"${s.version}"` }));
    assert.ok(ids(await env.list("/journal?limit=1000&category=audit&hideDetailedRequests=true")).includes(del.api[0].id), "запись о запросе без записей по объектам видна");
  }, { needs: [...OBJ, "patchUnit", "deleteSchedule", "kind:camera"] });

  test("Аудит по объектам: отказ запроса и пустая правка записей по объектам не дают", async () => {
    const env = await makeEnv();
    const cam = await camOf(env);
    const bad = await made(env, () => env.call("PATCH", `/units/${cam.uid}`, { name: "" }, { "If-Match": `"${cam.version}"` }));
    assert.ok(bad.res.status >= 400, "отказ");
    assert.eq(bad.all.length, 0, "записей нет");
    const stale = await made(env, () => env.call("PATCH", `/units/${cam.uid}`, { name: "Другое" }, { "If-Match": '"stale"' }));
    assert.eq([stale.res.status, stale.all.length], [412, 0], "старая версия: записей нет");
    const same = await made(env, () => patchUnit(env, cam.uid, { name: cam.name }));
    assert.eq(same.rows.length, 0, "ничего не изменилось — записи об объекте нет");
  }, { needs: [...OBJ, "patchUnit", "kind:camera"] });

  test("Аудит по объектам: запись камеры — arch.bind, папка — folder.include и folder.exclude; секрет скрыт", async () => {
    const env = await makeEnv();
    const cam = await env.ok("GET", `/units/${(await camOf(env)).uid}`);
    const bind = await made(env, () => patchUnit(env, cam.uid, { properties: { retentionDays: (cam.properties.retentionDays || 10) + 3 } }));
    assert.eq(bind.rows.map((e) => e.kind), ["arch.bind"], "срок записи — запись в архив, не cam.set");
    // Своего срока у камеры нет: «было» — срок хранилища, а не прочерк
    const terms = new Map();
    for (const kind of ["archive.network", "archive.local"]) for (const x of await env.pages(`/units?kind=${kind}&limit=100`)) if (x.properties.retentionDays) terms.set(x.uid, x.properties.retentionDays);
    const online = new Set((await env.pages("/units?kind=server&limit=100")).filter((x) => x.status?.link === "online").map((x) => x.uid));
    const plain = (await env.pages("/units?kind=camera&limit=200")).find((c) => online.has(c.properties.serverId) && c.properties.retentionDays == null && terms.has(c.properties.archiveId));
    assert.ok(plain, "камера без своего срока");
    const days = terms.get(plain.properties.archiveId);
    const own = await made(env, () => patchUnit(env, plain.uid, { properties: { retentionDays: days + 1 } }));
    assert.eq(own.of("arch.bind")[0].fields.change, { field: own.of("arch.bind")[0].fields.change.field, before: `${days} (как у хранилища)`, after: String(days + 1) }, "было — срок хранилища");
    const secret = await made(env, () => patchUnit(env, cam.uid, { properties: { password: "S3cr3t-Pw" } }));
    assert.eq(secret.of("cam.set")[0].fields.change.after, "••••", "пароль — точками");
    assert.ok(!JSON.stringify(secret.all).includes("S3cr3t-Pw"), "значения пароля в журнале нет");
    const folders = (await env.pages("/units?kind=folder&limit=200")).filter((f) => f.domainId === cam.domainId);
    await patchUnit(env, cam.uid, { folders: [folders[0].uid] });
    const move = await made(env, () => patchUnit(env, cam.uid, { folders: [folders[1].uid] }));
    assert.eq(move.rows.map((e) => [e.kind, e.fields.folderId]).sort(), [["folder.exclude", folders[0].uid], ["folder.include", folders[1].uid]], "по записи на папку");
  }, { needs: [...OBJ, "patchUnit", "kind:camera", "kind:folder"] });

  test("Аудит по объектам: дополнительный архив с репликацией — arch.bind и arch.repl", async () => {
    const env = await makeEnv();
    const cam = (await env.pages("/units?kind=camera&limit=200")).find((c) => c.properties.archiveId && c.properties.recordMode === "always" && !(c.properties.extraArchives || []).length);
    const net = (await env.pages("/units?kind=archive.network&limit=50")).find((a) => a.domainId === cam.domainId && a.uid !== cam.properties.archiveId);
    assert.ok(net, "второе хранилище домена");
    const repl = await made(env, () => patchUnit(env, cam.uid, { properties: { extraArchives: [{ archiveId: net.uid, recordMode: "replica", replicaFrom: cam.properties.archiveId }] } }));
    assert.eq(repl.rows.map((e) => e.kind).sort(), ["arch.bind", "arch.repl"], "дополнительный архив и его репликация");
    assert.ok(repl.of("arch.repl")[0].fields.change.field.includes(net.name), "в поле — имя хранилища");
  }, { needs: [...OBJ, "patchUnit", "kind:camera", "kind:archive.network", "prop:camera.replicaFrom"] });

  test("Аудит по объектам: детектор — det.add, зона — det.zone.add, set, del, детектор — det.set и det.del", async () => {
    const env = await makeEnv();
    const cam = await camOf(env);
    const add = await made(env, () => env.ok("POST", "/units", { items: [{ kind: "det", name: "Проба", parentId: cam.uid, domainId: cam.domainId, properties: { detectorKind: "motion" } }] }));
    const uid = add.of("det.add")[0].deviceId;
    assert.eq(add.of("det.add")[0].cameraId, cam.uid, "камера детектора — в записи");
    const zone = (points) => ({ type: "ex", name: "Дерево", points }), tri = [[0.1, 0.1], [0.3, 0.1], [0.2, 0.3]];
    const z1 = await made(env, () => patchUnit(env, uid, { properties: { extraZones: [zone(tri)] } }));
    assert.eq(z1.rows.map((e) => [e.kind, e.fields.zone]), [["det.zone.add", "Дерево"]], "зона добавлена");
    const z2 = await made(env, () => patchUnit(env, uid, { properties: { extraZones: [zone(tri.concat([[0.1, 0.3]]))] } }));
    assert.eq(z2.rows.map((e) => [e.kind, e.fields.change.before, e.fields.change.after]), [["det.zone.set", "точек: 3", "точек: 4"]], "зона изменена");
    const z3 = await made(env, () => patchUnit(env, uid, { properties: { extraZones: [] } }));
    assert.eq(z3.rows.map((e) => [e.kind, e.fields.zone]), [["det.zone.del", "Дерево"]], "зона удалена");
    const off = await made(env, () => patchUnit(env, uid, { name: "Проба 2" }));
    assert.eq(off.rows.map((e) => e.kind), ["det.set"], "детектор изменён");
    const del = await made(env, async () => env.ok("DELETE", `/units/${uid}`, undefined, { "If-Match": await env.etag(`/units/${uid}`) }));
    assert.eq(del.rows.map((e) => [e.kind, e.deviceId]), [["det.del", uid]], "детектор удалён");
    assert.ok(del.rows[0].text.includes("Проба 2"), "имя удалённого — в тексте");
  }, { needs: [...OBJ, "patchUnit", "createUnits", "deleteUnit", "kind:camera", "kind:det", "prop:det.extraZones"] });

  test("Аудит по объектам: сброс к умолчаниям — det.reset и dev.reset, та же правка без команды defaults — det.set", async () => {
    const env = await makeEnv();
    const dets = (await env.pages("/units?kind=det&limit=200")).filter((d) => d.properties.detectorKind === "motion");
    const det = await env.ok("GET", `/units/${dets[0].uid}`);
    const values = (r) => r.result.properties;
    const now = Number(det.properties.sensitivity) || 50, other = now === 61 ? 62 : 61;
    const set = await made(env, () => patchUnit(env, det.uid, { properties: { sensitivity: other } }));
    assert.eq(set.rows.map((e) => e.kind), ["det.set"], "обычная правка");
    const def = values(await env.ok("POST", `/units/${det.uid}/actions/defaults`, {}));
    const reset = await made(env, () => patchUnit(env, det.uid, { properties: def }));
    assert.eq(reset.rows.map((e) => e.kind), ["det.reset"], "умолчания применены — сброс");
    const cam = await camOf(env);
    const streams = (await env.ok("POST", `/units/${cam.uid}/actions/defaults`, {})).result.streams;
    const st = streams.find((s) => s.uid), { uid, streamId, ...v } = st;
    await patchUnit(env, uid, { properties: { fps: v.fps === 7 ? 8 : 7 } });
    await env.ok("POST", `/units/${cam.uid}/actions/defaults`, {});
    const back = await made(env, () => patchUnit(env, uid, { properties: v }));
    assert.eq(back.rows.map((e) => [e.kind, e.deviceId, e.fields.partId]), [["dev.reset", cam.uid, uid]], "поток камеры: запись о камере, partId — поток");
  }, { needs: [...OBJ, "patchUnit", "runUnitAction", "kind:camera", "kind:det", "kind:stream"] });

  test("Аудит по объектам: групповая операция — запись на каждый выполненный шаг, с groupOperationId; неудачный шаг записи не даёт", async () => {
    const env = await makeEnv();
    const cams = (await env.ok("GET", "/units?kind=camera&limit=50")).items.slice(0, 2);
    const items = cams.map((c, i) => ({ uid: c.uid, patch: { name: `Шаг ${i}` } }));
    const got = await made(env, async () => {
      const op = await env.ok("POST", "/operations", { idempotencyKey: ApiTest.key(), items, expectedVersions: Object.fromEntries(cams.map((c) => [c.uid, c.version])) });
      return env.finished(op.id);
    });
    const ok = got.res.items.filter((x) => x.state === "ok").map((x) => x.targetId);
    assert.ok(ok.length > 0, "есть выполненный шаг");
    assert.eq(got.of("cam.set").map((e) => e.deviceId).sort(), ok.slice().sort(), "по записи на выполненный шаг");
    assert.ok(got.of("cam.set").every((e) => e.fields.groupOperationId === got.res.id && e.fields.requestId === got.of("api.createOperation")[0].id), "операция и запрос — в записи");
    assert.ok(got.of("cam.set").every((e) => e.actor === got.of("api.createOperation")[0].actor), "автор — кто запустил операцию");
    const cam = await env.ok("GET", `/units/${cams[0].uid}`);
    const now = await made(env, () => env.ok("POST", "/operations", { idempotencyKey: ApiTest.key(), wait: true, items: [{ uid: cam.uid, patch: { name: "Шаг сразу" } }], expectedVersions: { [cam.uid]: cam.version } }));
    assert.eq(now.rows.map((e) => [e.kind, e.fields.groupOperationId, e.fields.requestId]), [["cam.set", now.res.id, now.api[0].id]], "wait: шаг в самом запросе — та же связь");
  }, { needs: [...OBJ, "createOperation", "kind:camera"] });

  test("Аудит по объектам: код скрипта журнал не пересказывает — только число строк; секрет из кода в журнал не попадает", async () => {
    const env = await makeEnv();
    const srv = (await env.pages("/units?kind=server")).find((x) => (x.status || {}).link === "online");
    const add = await made(env, () => env.ok("POST", "/units", { idempotencyKey: ApiTest.key(), items: [{ kind: "script", name: "Проба", parentId: srv.uid, properties: { body: "TOKEN = 'q1w2e3'" } }] }));
    const uid = add.res.done[0].units[0].uid;
    const more = await made(env, () => patchUnit(env, uid, { properties: { body: "TOKEN = 'q1w2e3'\nprint(1)\n" } }));
    const same = await made(env, () => patchUnit(env, uid, { properties: { body: "TOKEN = 'z9x8c7'\nprint(1)\n" } }));
    const lines = (r) => r.rows.flatMap((e) => e.fields.changes || [e.fields.change]).filter(Boolean).map((c) => [c.field, c.before, c.after]);
    assert.eq([lines(more), lines(same)], [[["Текст скрипта", "строк: 1", "строк: 3"]], [["Текст скрипта", "строк: 3", "изменено"]]], "правка кода");
    const leaks = [add, more, same].flatMap((r) => r.rows.concat(r.api)).filter((e) => /q1w2e3|z9x8c7/.test(JSON.stringify(e)));
    assert.eq(leaks, [], "кода в журнале нет");
  }, { needs: [...OBJ, "createUnits", "patchUnit", "kind:script"], layer: "profile:vms.script/1" });

  test("Аудит по объектам: домен — срок и очистка журнала, водяной знак — отдельные виды; остальное — domain.set", async () => {
    const env = await makeEnv();
    const dom = await env.ok("GET", `/units/${(await env.ok("GET", "/units?kind=domain&limit=1")).items[0].uid}`);
    const keep = Object.assign({}, dom.properties.keep, { sysLogDays: 45, sysLogCleanHours: 24 });
    const got = await made(env, () => patchUnit(env, dom.uid, { name: `${dom.name} (проба)`, properties: { keep, watermarkPreset: "large" } }));
    assert.eq(got.rows.map((e) => e.kind).sort(), ["domain.set", "syslog.clean", "syslog.keep", "wmark.set"], "виды записей");
    assert.eq(got.of("syslog.keep")[0].fields.change.after, "45 сут", "значение с единицей");
    assert.ok(!/large/.test(JSON.stringify(got.of("wmark.set"))), "вид водяного знака — подписью, не кодом");
  }, { needs: [...OBJ, "patchUnit", "kind:domain", "prop:domain.keep", "prop:domain.watermarkPreset"] });

  test("Аудит по объектам: домен — поставщик карт: добавили и удалили строкой «— → название», новые настройки без «было», умолчания схемы — не правка", async () => {
    const env = await makeEnv();
    const uid = (await env.ok("GET", "/units?kind=domain&limit=1")).items[0].uid;
    const types = (await env.ok("GET", "/kinds")).items.find((k) => k.kind === "domain").schema.properties.mapProviders.properties;
    const id = Object.keys(types).find((x) => types[x].properties.zoomDefault);
    if (!id) ApiTest.skip("масштаб есть только у слоёв");
    const zoom = types[id].properties.zoomDefault.default + 1, lines = (r) => r.of("domain.set").flatMap((e) => e.fields.changes || [e.fields.change]).map((c) => [c.before, c.after]);
    await patchUnit(env, uid, { properties: { mapProviders: { [id]: null } } });
    const add = await made(env, () => patchUnit(env, uid, { properties: { mapProviders: { [id]: { name: "Город", enabled: true, zoomDefault: zoom } } } }));
    assert.eq(lines(add), [["—", "Город"], ["—", String(zoom)]], "добавили");
    const del = await made(env, () => patchUnit(env, uid, { properties: { mapProviders: { [id]: null } } }));
    assert.eq(lines(del), [["Город", "—"]], "удалили");
    // Секрет, который задали до запуска журнала, — тоже строка: «было» и «стало» без значений
    const dom = (await env.pages("/units?kind=domain")).find((d) => (d.secrets || {}).mapGoogleKey && (d.properties.mapProviders || {}).google);
    if (dom) {
      const gone = await made(env, () => patchUnit(env, dom.uid, { properties: { mapProviders: { google: null } } }));
      assert.eq(lines(gone).map((c) => c[1]), ["—", "—"], "ключ стёрт, поставщик удалён");
    }
  }, { needs: [...OBJ, "patchUnit", "kind:domain", "prop:domain.mapProviders"] });

  // Правило с командами охраны камеры: запускается только вручную
  const guard = (uid, serverId) => {
    const act = (action, params) => ({ type: "unitAction", action, target: { include: [{ uid }], exclude: [], gone: [], fromEvent: false }, params: params || {} });
    return { name: "Охрана", enabled: true, logOnly: false, logOnlySince: null, start: "manual", runMode: "manual", operatorMenu: false, ratePerMinute: 6, windowSec: 0, runAt: null, repeat: "skip", triggers: [], conditions: [],
      steps: [act("arm"), act("alarm", { priority: "high", text: "Проба" }), act("alarmclose", { resolution: "false" }), act("disarm")], owner: "admin", purpose: "", serverId, runAsRoleId: null, allowChain: true };
  };

  test("Аудит по объектам: правило — rule.add, rule.set, rule.del; его команды — охрана, тревога и её оценка", async () => {
    const env = await makeEnv();
    const cam = await env.ok("GET", `/units/${(await camOf(env)).uid}`);
    const add = await made(env, () => env.ok("POST", "/rules", guard(cam.uid, cam.properties.serverId || null)));
    const id = add.res.id;
    assert.eq(add.rows.map((e) => [e.kind, e.fields.ruleId]), [["rule.add", id]], "правило добавлено");
    const run = await made(env, () => env.ok("POST", `/rules/${id}/run`, { idempotencyKey: ApiTest.key() }));
    const steps = run.res.steps.filter((x) => x.state === "ok").length;
    if (steps === 4) assert.eq(run.rows.filter((e) => e.fields.fireId === run.res.id).map((e) => e.kind).reverse(), ["zone.arm", "al.raise", "al.false", "zone.disarm"], "команды по порядку");
    assert.ok(run.rows.every((e) => e.deviceId === cam.uid && e.fields.ruleId === id), "объект и правило — в записи");
    const got = await env.ok("GET", `/rules/${id}`), body = copy(got);
    ["id", "version", "status", "createdAt", "createdBy", "changedAt", "changedBy", "mute", "order"].forEach((k) => delete body[k]);
    const set = await made(env, () => env.ok("PUT", `/rules/${id}`, Object.assign(body, { name: "Охрана 2", logOnly: true }), { "If-Match": `"${got.version}"` }));
    assert.eq(set.rows.map((e) => [e.kind, e.fields.changes.map((c) => c.field)]), [["rule.set", ["Имя", "Состояние"]]], "изменённые поля");
    const quiet = await made(env, () => env.ok("POST", `/rules/${id}/run`, { idempotencyKey: ApiTest.key() }));
    assert.eq(quiet.rows.length, 0, "«Только журнал»: команд не было — записей о них нет");
    const ver = (await env.ok("GET", `/rules/${id}`)).version;
    const del = await made(env, () => env.ok("POST", "/objects/delete", { idempotencyKey: ApiTest.key(), items: [{ id, version: ver }] }));
    assert.eq(del.rows.map((e) => [e.kind, e.fields.ruleId]), [["rule.del", id]], "правило удалено");
  }, { needs: [...OBJ, "createRule", "putRule", "runRule", "deleteObjects", "action:camera/arm", "action:camera/disarm", "action:camera/alarm", "action:camera/alarmclose"] });

  test("Аудит по объектам: права — пользователь, роль, группа, каталог; назначение и снятие роли — отдельные записи; пароли скрыты", async () => {
    const env = await makeEnv();
    const roles = (await env.ok("GET", "/access")).roles.filter((r) => !(r.global || {}).unr), ID = (n) => `bbbbbbb${n}-0000-4000-8000-000000000000`;
    const apply = async (changes, status) => { const { version } = await env.ok("GET", "/access"), r = await env.call("POST", "/access/apply", { version, changes, history: [], cellHistory: [] }); assert.status(r, status || 200, undefined, JSON.stringify(r.body).slice(0, 200)); return r.body; };
    const user = { id: ID(1), login: "proba", name: "Проба", email: "", enabled: true, roleIds: [roles[0].id], roleUntil: {}, lastLoginDate: null, expiresDate: null, webSessions: 0, mobileSessions: 0, catalogId: null };
    const put = (value) => ({ kind: "user", id: value.id, op: "set", value });
    const add = await made(env, () => apply([put(Object.assign({ password: "S3cr3t-Pw-1" }, user))]));
    assert.eq(add.rows.map((e) => [e.kind, e.fields.userId]).sort(), [["role.assign", ID(1)], ["user.add", ID(1)]], "новый пользователь и его роль");
    const set = await made(env, () => apply([put(Object.assign({ password: "S3cr3t-Pw-2" }, user, { name: "Проба 2", roleIds: [roles[1].id] }))]));
    assert.eq(set.rows.map((e) => e.kind).sort(), ["role.assign", "role.unassign", "user.set"], "роль сменили, имя и пароль изменили");
    assert.eq(set.of("role.unassign")[0].fields.roleId, roles[0].id, "какую роль сняли");
    assert.eq(set.of("user.set")[0].fields.changes, [{ field: "Имя", before: "Проба", after: "Проба 2" }, { field: "Пароль", before: "••••", after: "••••" }], "поля пользователя");
    const group = { id: ID(2), name: "Проба", comment: "", roleIds: [], rolesUntil: null, memberIds: [ID(1)], source: null };
    const g1 = await made(env, () => apply([{ kind: "group", id: group.id, op: "set", value: group }]));
    assert.eq(g1.rows.map((e) => [e.kind, e.fields.groupId]), [["usergroup.add", ID(2)]], "группа");
    const g2 = await made(env, () => apply([{ kind: "group", id: group.id, op: "set", value: Object.assign({}, group, { memberIds: [] }) }]));
    assert.eq(g2.of("usergroup.set")[0].fields.change, { field: "Участники: удалено", before: "proba", after: "—" }, "кто ушёл из группы");
    const role = copy(roles[0]);
    role.global.feat = role.global.feat.includes("EXPORT") ? role.global.feat.filter((x) => x !== "EXPORT") : role.global.feat.concat("EXPORT");
    const r1 = await made(env, () => apply([{ kind: "role", id: role.id, op: "set", value: role }]));
    assert.eq(r1.rows.map((e) => e.kind), ["role.set"], "роль изменена");
    assert.ok(!/EXPORT/.test(JSON.stringify(r1.rows)), "функция — подписью, не кодом");
    const gone = await made(env, () => apply([{ kind: "group", id: group.id, op: "delete" }, { kind: "user", id: user.id, op: "delete" }]));
    assert.eq(gone.rows.map((e) => e.kind).sort(), ["user.del", "usergroup.del"], "удаление: снятых ролей отдельно нет");
    assert.ok(!JSON.stringify([add.all, set.all]).includes("S3cr3t"), "пароля в журнале нет");
    const dry = await made(env, async () => { const { version } = await env.ok("GET", "/access"); return env.call("POST", "/access/apply", { version, dryRun: true, changes: [put(user)], history: [], cellHistory: [] }); });
    assert.eq(dry.rows.length, 0, "dryRun ничего не меняет — записей об объектах нет");
  }, { needs: [...OBJ, "applyAccess"] });

  test("Аудит по объектам: сервер — node.exclude и node.include; уровень журнала и очистка — node.set", async () => {
    const env = await makeEnv();
    const list = (await env.pages("/units?kind=server&limit=100")).filter((x) => x.status?.link === "online" && x.properties.allocated !== false && !x.properties.class);
    const srv = list.find((x) => x.properties.role !== "primary") || list[0], U = `/units/${srv.uid}`;
    const move = async (body) => env.ok("POST", `${U}/move`, body, { "If-Match": await env.etag(U) });
    const out = await made(env, () => move({ parentId: null }));
    assert.eq(out.rows.map((e) => [e.kind, e.deviceId, e.fields.change.after]), [["node.exclude", srv.uid, "—"]], "исключили из домена, домен у сервера прежний");
    const fingerprint = (await env.ok("GET", U)).properties.fingerprint;
    const back = await made(env, () => move(Object.assign({ parentId: srv.domainId }, fingerprint ? { params: { fingerprint } } : {})));
    assert.eq(back.rows.map((e) => [e.kind, e.deviceId, e.fields.change.before]), [["node.include", srv.uid, "—"]], "приняли в домен");
    const act = (action, params) => env.ok("POST", `${U}/actions/${action}`, { params });
    const level = await made(env, () => act("setLogLevel", { level: "DEBUG" }));
    assert.eq(level.rows.map((e) => [e.kind, e.fields.change.after]), [["node.set", "DEBUG"]], "уровень журнала");
    const clean = await made(env, () => act("clearLogs", {}));
    assert.eq(clean.rows.map((e) => [e.kind, e.fields.change.after]), [["node.set", "0"]], "журналы очищены");
  }, { needs: [...OBJ, "moveUnit", "action:server/setLogLevel", "action:server/clearLogs"] });

  test("Аудит по объектам: команда в шаге операции без записи об объекте — запись о запросе с hideDetailedRequests видна", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const cam = await env.ok("GET", `/units/${(await camOf(env)).uid}`), other = (await env.ok("GET", "/units?kind=camera&limit=2")).items[1];
    const run = (items, version) => made(env, async () => { await env.ok("POST", "/operations", { idempotencyKey: `audit-step-${items.length}-${cam.uid}`, items, expectedVersions: { [cam.uid]: version } }); await env.advance(60); });
    const brief = async () => ids(await env.list("/journal?limit=1000&category=audit&hideDetailedRequests=true"));
    const name = { uid: cam.uid, patch: { name: `${cam.name} 2` } };
    const both = await run([name, { uid: other.uid, action: "defaults", params: {} }], cam.version);
    assert.eq(both.rows.map((e) => e.kind), ["cam.set"], "команда defaults объект не меняет");
    assert.ok((await brief()).includes(both.api[0].id), "о команде говорит только запись о запросе — она остаётся");
    const now = await env.ok("GET", `/units/${cam.uid}`);
    const one = await run([{ uid: cam.uid, patch: { name: cam.name } }], now.version);
    assert.ok(!(await brief()).includes(one.api[0].id), "все шаги с записями — запись о запросе скрыта");
  }, { needs: [...OBJ, "createOperation", "action:camera/defaults", "clock"] });

  test("Аудит по объектам: пресет камеры — cam.set, форматирование тома — arch.set", async () => {
    const env = await makeEnv();
    const cam = await camOf(env), P = `/units/${cam.uid}/presets/9`;
    const put = await made(env, () => env.ok("PUT", P, { name: "Ворота" }));
    assert.eq(put.rows.map((e) => [e.kind, e.cameraId, e.fields.change]), [["cam.set", cam.uid, { field: "Предустановка PTZ", before: "—", after: "Ворота" }]], "задали пресет");
    const del = await made(env, () => env.ok("DELETE", P));
    assert.eq(del.rows.map((e) => [e.kind, e.fields.change.before]), [["cam.set", "Ворота"]], "удалили пресет");
    const online = new Set((await env.pages("/units?kind=server&limit=100")).filter((x) => x.status?.link === "online").map((x) => x.uid));
    const arc = (await env.pages("/units?kind=archive.local&limit=100")).find((x) => online.has(x.parentId));
    const vol = arc && (await env.ok("GET", `/units?parentId=${arc.uid}&kind=volume&limit=1`)).items[0];
    if (!vol) return;
    const fmt = await made(env, () => env.ok("POST", `/units/${vol.uid}/actions/format`, { params: {} }));
    assert.eq(fmt.rows.map((e) => [e.kind, e.deviceId, e.fields.partId]), [["arch.set", arc.uid, vol.uid]], "том отформатирован: запись о хранилище");
  }, { needs: [...OBJ, "putUnitPreset", "deleteUnitPreset", "action:volume/format"] });

  test("Аудит по объектам: отметка на шкале архива — bookmark.add", async () => {
    const env = await makeEnv();
    const cam = await camOf(env);
    const got = await made(env, () => env.ok("POST", `/units/${cam.uid}/bookmarks`, { note: "Разгрузка" }));
    assert.eq(got.rows.map((e) => [e.kind, e.deviceId, e.fields.requestId]), [["bookmark.add", cam.uid, got.api[0].id]], "запись о камере, связь с запросом");
    assert.ok(got.rows[0].text.includes("«Разгрузка»"), "заметка — в тексте");
  }, { needs: [...OBJ, "createUnitBookmark", "kind:camera"] });

  test("Аудит по объектам: порядок, пауза и режим правила — rule.set", async () => {
    const env = await makeEnv();
    const [a, b] = (await env.ok("GET", "/rules?limit=50")).items.filter((r) => r.order != null);
    const order = await made(env, () => env.ok("POST", "/rules/reorder", { items: [{ ruleId: a.id, version: a.version, order: b.order }, { ruleId: b.id, version: b.version, order: a.order }] }));
    assert.eq(order.rows.map((e) => [e.kind, e.fields.ruleId]).sort(), [["rule.set", a.id], ["rule.set", b.id]].sort(), "по записи на правило");
    const update = async (set, n) => { const r = await env.ok("GET", `/rules/${a.id}`); return env.ok("POST", "/rules/update", { idempotencyKey: `audit-rule-${n}`, items: [{ ruleId: a.id, version: r.version, set }] }); };
    await update({ enabled: false }, 1);
    const off = await made(env, async () => update({ logOnly: !(await env.ok("GET", `/rules/${a.id}`)).logOnly }, 2));
    assert.eq(off.rows.map((e) => [e.kind, e.fields.change.field]), [["rule.set", "Только журнал"]], "режим выключенного правила");
    const until = (h) => new Date(env.now + h * 36e5).toISOString();
    await update({ mute: { until: until(1), reason: "Ремонт" } }, 3);
    const mute = await made(env, () => update({ mute: { until: until(2), reason: "Ремонт" } }, 4));
    assert.eq(mute.rows.map((e) => [e.kind, e.fields.change.field]), [["rule.set", "Пауза"]], "срок паузы");
  }, { needs: [...OBJ, "reorderRules", "updateRules"] });

  test("Аудит по объектам: каталог LDAP — dryRun с паролем без записи; удалённая роль — только role.del; сессии пользователя — user.set", async () => {
    const env = await makeEnv();
    const access = await env.ok("GET", "/access"), cat = copy(access.catalogs[0]);
    delete cat.hasPassword;
    delete cat.lastResult;
    const apply = async (changes, more) => { const { version } = await env.ok("GET", "/access"); return env.ok("POST", "/access/apply", Object.assign({ version, changes, history: [], cellHistory: [] }, more)); };
    const dry = await made(env, () => apply([{ kind: "catalog", id: cat.id, op: "set", value: Object.assign({ password: "S3cr3t-Pw" }, cat) }], { dryRun: true }));
    assert.eq(dry.rows.length, 0, "проверка ничего не меняет");
    const role = Object.assign(copy(access.roles.find((r) => !r.global.unr)), { id: "0c0c0c0c-0000-4000-8000-000000000009", name: "Проба" });
    delete role.builtIn;
    await apply([{ kind: "role", id: role.id, op: "set", value: role }, { kind: "catalog", id: cat.id, op: "set", value: Object.assign({}, cat, { rolesForNewUsers: [role.id] }) }]);
    const gone = await made(env, () => apply([{ kind: "role", id: role.id, op: "delete" }]));
    assert.eq(gone.rows.map((e) => e.kind), ["role.del"], "каталог человек не менял");
    if (!(await env.ok("GET", "/reference")).capabilities.features.includes("accessSessions")) return;
    const user = copy((await env.ok("GET", "/access/users?limit=5")).items.find((u) => u.login !== "root"));
    delete user.hasPassword;
    const lim = await made(env, () => apply([{ kind: "user", id: user.id, op: "set", value: Object.assign({}, user, { webSessions: (user.webSessions || 0) + 2 }) }]));
    assert.eq(lim.rows.map((e) => [e.kind, e.fields.change.after]), [["user.set", String((user.webSessions || 0) + 2)]], "предел сессий");
  }, { needs: [...OBJ, "applyAccess", "listAccessUsers", "feature:accessCatalogPassword"] });

  test("Аудит по объектам: пароль и токен в адресе и в имени объекта — точками", async () => {
    const env = await makeEnv();
    const cam = await camOf(env);
    const got = await made(env, () => patchUnit(env, cam.uid, { name: "rtsp://10.0.0.5/live?user=admin&pass=Qw7-1&access_token=Zx9-2&key=Ab5-3" }));
    assert.eq(got.of("cam.set").length, 1, "запись есть");
    assert.ok(!/Qw7-1|Zx9-2|Ab5-3/.test(JSON.stringify(got.all)), "секретов нет ни в тексте, ни в «было — стало»");
    const next = await made(env, () => patchUnit(env, cam.uid, { name: "rtsp://admin:Qw7-1@10.0.0.5/live" }));
    assert.ok(!JSON.stringify(next.all).includes("Qw7-1"), "имя и пароль в адресе");
  }, { needs: [...OBJ, "patchUnit", "kind:camera"] });

  test("Аудит по объектам: синхронизация LDAP — начало и конец с итогом; остановка — stopped; по расписанию автор — «система»", async () => {
    const env = await makeEnv();
    const cat = (await env.ok("GET", "/access")).catalogs[0], me = (await env.ok("GET", "/me")).login;
    const stop = await made(env, async () => { await env.ok("POST", `/access/catalogs/${cat.id}/sync`, { groupId: null }); return env.ok("POST", `/access/catalogs/${cat.id}/sync/stop`); });
    assert.eq(stop.rows.map((e) => [e.kind, e.fields.catalogId, e.fields.outcome]), [["ldap.sync.stop", cat.id, "stopped"], ["ldap.sync.start", cat.id, undefined]], "остановили");
    const done = await made(env, async () => { await env.ok("POST", `/access/catalogs/${cat.id}/sync`, { groupId: null }); await env.advance(60); });
    const end = done.of("ldap.sync.stop")[0];
    assert.eq([end.actor, end.fields.outcome, end.fields.requestId], [me, "done", done.of("api.syncCatalog")[0].id], "закончилась: автор — кто запустил");
    assert.ok(done.rows.filter((e) => /^user/.test(e.kind)).every((e) => e.fields.requestId === end.fields.requestId), "люди, которых изменила синхронизация, — той же связью");
    const value = copy(cat);
    delete value.hasPassword;
    delete value.lastResult;
    value.schedule = Object.assign({}, value.schedule, { enabled: true, periodMinutes: 60 });
    const { version } = await env.ok("GET", "/access");
    const saved = await made(env, () => env.ok("POST", "/access/apply", { version, changes: [{ kind: "catalog", id: cat.id, op: "set", value }], history: [], cellHistory: [] }));
    assert.eq(saved.rows.map((e) => [e.kind, e.fields.change.after]), [["ldap.set", "Каждые 60 мин"]], "расписание каталога");
    const auto = await made(env, () => env.advance(3700));
    assert.eq(auto.of("ldap.sync.start").concat(auto.of("ldap.sync.stop")).map((e) => [e.actor, e.fields.requestId]), [["система", undefined], ["система", undefined]], "по расписанию");
  }, { needs: [...OBJ, "applyAccess", "syncCatalog", "stopCatalogSync", "listCatalogUsers", "clock"] });

  test("Аудит по объектам: блокировка после неверных паролей — user.locked, автор «система»; снятие блокировки — user.set", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const login = (await env.ok("GET", "/me")).login;
    await env.ok("PATCH", "/access/policy", { lockAfterFails: 3, lockMinutes: 10 }, { "If-Match": await env.etag("/access/policy") });
    const got = await made(env, async () => { for (let i = 0; i < 4; i++) await env.call("POST", "/signin", { login, password: `wrong-${i}`, domains: [{ address: "10.0.11.30" }] }); });
    assert.eq(got.of("user.locked").map((e) => [e.actor, e.fields.attempts]), [["система", 3]], "одна запись на блокировку");
    const userId = got.of("user.locked")[0].fields.userId;
    const ghost = await made(env, async () => { for (let i = 0; i < 4; i++) await env.call("POST", "/signin", { login: "nobody", password: `wrong-${i}`, domains: [{ address: "10.0.11.30" }] }); });
    assert.eq(ghost.of("user.locked").length, 0, "неизвестный логин: журнал не говорит о пользователе, которого нет");
    const open = await made(env, () => env.ok("POST", `/access/users/${userId}/unlock`));
    assert.eq(open.rows.map((e) => [e.kind, e.fields.change.field, e.fields.change.after]), [["user.set", "Блокировка", "Нет"]], "разблокировали");
  }, { needs: [...OBJ, "signIn", "patchAccessPolicy", "unlockAccessUser"] });

  test("Настройки клиента (0.104.0): POST /journal/client-settings — запись client.set с автором сеанса; равные значения — без записи; секреты скрыты", async () => {
    const env = await makeEnv();
    const send = (changes) => env.call("POST", "/journal/client-settings", { changes });
    const got = await made(env, () => send([{ field: "Тема", before: "Светлая", after: "Тёмная" }, { field: "Пароль прокси", before: "abc-old", after: "abc-new" }, { field: "Язык", before: "Русский", after: "Русский" }]));
    assert.eq(got.res.status, 204, "без тела");
    assert.eq(got.all.map((e) => [e.kind, e.actor]), [["client.set", (await env.ok("GET", "/me")).login]], "одна запись, без записи о запросе; автор — человек сеанса");
    assert.eq(got.all[0].fields.changes, [{ field: "Тема", before: "Светлая", after: "Тёмная" }, { field: "Пароль прокси", before: "••••", after: "••••" }], "поля; секрет — точками");
    assert.ok(got.all[0].fields.ip && got.all[0].fields.role && got.all[0].fields.node, "адрес, роль и узел ставит сервер");
    const same = await made(env, () => send([{ field: "Тема", before: "Тёмная", after: "Тёмная" }]));
    assert.eq([same.res.status, same.all.length], [204, 0], "ничего не изменилось — записи нет");
    assert.status(await send([]), 422, "VALIDATION_FAILED", "пустой список");
    const long = await made(env, () => send([{ field: "Тема", before: "а", after: "б".repeat(201) }]));
    assert.status(long.res, 422, "VALIDATION_FAILED", "значение длиннее 200 знаков");
    assert.eq(long.all.length, 0, "отказ — без записи");
    assert.status(await send(Array.from({ length: 21 }, (_, i) => ({ field: `Поле ${i}`, before: "а", after: "б" }))), 422, "VALIDATION_FAILED", "больше 20 строк");
    assert.status(await env.call("POST", "/journal/client-settings", { changes: [{ field: "Тема", before: "а", after: "б" }], actor: "root" }), 422, "VALIDATION_FAILED", "автора клиент не называет");
  }, { needs: [...OBJ, "recordClientSettings"] });

  test("Аудит по объектам: каждый вид записи — в каталоге видов, с подписью; коды прежних видов на месте", async () => {
    const env = await makeEnv();
    const list = (await env.ok("GET", "/journal/kinds")).items, byId = new Map(list.map((k) => [k.id, k]));
    const want = ["cam.set", "dev.add", "dev.del", "dev.reset", "det.add", "det.set", "det.del", "det.reset", "det.zone.add", "det.zone.set", "det.zone.del", "rule.add", "rule.set", "rule.del", "folder.include", "folder.exclude", "node.include", "node.exclude",
      "user.add", "user.set", "user.del", "user.locked", "role.add", "role.set", "role.del", "role.assign", "role.unassign", "ldap.sync.start", "ldap.sync.stop", "arch.bind", "arch.repl", "syslog.keep", "syslog.clean", "wmark.set", "zone.arm", "zone.disarm",
      "al.raise", "al.confirmed", "al.suspicious", "al.false", "al.postpone", "al.taken", "layout.view", "bookmark.add", "bookmark.set", "bookmark.del", "comment.add", "comment.set", "comment.del", "arch.cut", "client.set"];
    if (env.builtin) assert.eq(want.filter((id) => !byId.has(id)), [], "видов нет в каталоге");
    const all = await env.list("/journal?limit=1000&category=audit");
    assert.eq([...new Set(all.map((e) => e.kind))].filter((id) => id && !byId.has(id)), [], "записи с видом вне каталога");
    assert.ok(want.filter((id) => byId.has(id)).every((id) => byId.get(id).level === "audit" && byId.get(id).label.text !== id), "группа и подпись");
  }, { needs: [...OBJ, "listJournalKinds"] });

  /* ----- Отбор по серверу и домену (0.106.0, возможность journalByServer) ----- */

  const PLACE = ["feature:journalByServer", "listJournal"];
  // Камеры со своим сервером — по одной на сервер
  async function camsByServer(env) {
    const out = new Map();
    for (const c of await env.pages("/units?kind=camera&limit=200")) if (c.properties.serverId && !out.has(c.properties.serverId)) out.set(c.properties.serverId, c);
    return [...out.values()];
  }

  test("Отбор по серверу (0.106.0): serverId — записи с узлом на этом сервере и события его объектов, списком — ИЛИ", async () => {
    const env = await makeEnv();
    const all = await env.list("/journal?limit=1000"), last = all[0], win = `to=${encodeURIComponent(last.occurredAt || last.at)}`;
    const cams = new Map((await env.pages("/units?kind=camera&limit=200")).map((c) => [c.uid, c.properties.serverId]));
    // Сервер записи, который видно без правил сервера: узел или serverId камеры
    const seen = (e) => e.fields?.node?.id || cams.get(e.deviceId) || null;
    const base = await env.list(`/journal?limit=1000&${win}`);
    const servers = [...new Set(base.map(seen).filter(Boolean))].slice(0, 2);
    assert.ok(servers.length > 0, "в журнале есть записи с сервером");
    const parts = [];
    for (const id of servers) {
      const got = await env.list(`/journal?limit=1000&${win}&serverId=${id}`), has = new Set(ids(got));
      const miss = base.filter((e) => seen(e) === id && !has.has(e.id)), extra = got.filter((e) => seen(e) && seen(e) !== id);
      assert.eq([ids(miss), ids(extra)], [[], []], `serverId=${id}: все его записи и ни одной чужой`);
      assert.ok(got.length < base.length || servers.length === 1, "остальные записи не вошли");
      parts.push(...ids(got));
    }
    const both = ids(await env.list(`/journal?limit=1000&${win}&serverId=${servers.join(",")}`));
    assert.eq(both.slice().sort(), parts.slice().sort(), "список — ИЛИ, запись стоит у одного сервера");
    assert.eq((await env.list("/journal?limit=10&serverId=00000000-0000-4000-8000-000000000000")).length, 0, "незнакомый сервер — пусто, а не отказ");
  }, { needs: [...PLACE, "kind:camera", "kind:server"] });

  test("Отбор по серверу (0.106.0): правка камеры — у своего сервера, не у чужого; счётчики и CSV — те же записи; с остальными условиями — И", async () => {
    const env = await makeEnv();
    const [a, b] = await camsByServer(env);
    if (!b) ApiTest.skip("камеры только на одном сервере");
    const got = await made(env, () => patchUnit(env, a.uid, { name: `${a.name} (проба)` }));
    const row = got.rows[0] || got.api[0], node = row.fields.node ? row.fields.node.id : a.properties.serverId;
    const other = node === b.properties.serverId ? a.properties.serverId : b.properties.serverId;
    const of = async (q) => ids(await env.list(`/journal?limit=1000&category=audit&${q}`));
    assert.ok((await of(`serverId=${node}`)).includes(row.id), "у сервера, который выполнил правку");
    assert.ok(!(await of(`serverId=${other}`)).includes(row.id), "у другого сервера записи нет");
    const fresh = new Set(ids(got.all));
    assert.eq((await of(`serverId=${other}&deviceId=${a.uid}`)).filter((id) => fresh.has(id)), [], "сервер и объект — И");
    const top = (await env.ok("GET", "/journal?limit=1")).items[0], win = `to=${encodeURIComponent(top.occurredAt || top.at)}`;
    const ops = (await env.ok("GET", "/reference")).capabilities.operations;
    if (ops.includes("listJournalFacets")) {
      const list = await env.ok("GET", `/journal/facets?${win}&serverId=${node}`), whole = await env.ok("GET", `/journal/facets?${win}`);
      assert.eq(list.total, ids(await env.list(`/journal?limit=1000&${win}&serverId=${node}`)).length, "total — столько же записей");
      assert.eq(list.periodTotal, whole.periodTotal, "periodTotal — без условия на сервер");
      assert.eq(list.facets.level.reduce((n, x) => n + x.count, 0), list.total, "счётчики полей — тоже по серверу");
    }
    if (ops.includes("exportJournal")) {
      const csv = async (id) => (await env.call("GET", `/journal/export?${win}&category=audit&serverId=${id}`)).body;
      assert.ok((await csv(node)).includes(row.id) && !(await csv(other)).includes(row.id), "CSV — те же записи");
    }
  }, { needs: [...PLACE, "feature:journalAudit", "patchUnit", "kind:camera", "kind:server"] });

  test("Отбор по домену (0.106.0): domainId — записи об объектах домена и о самом домене; объекта нет — домен узла", async () => {
    const env = await makeEnv();
    const domains = await env.pages("/units?kind=domain&limit=100");
    const cams = await env.pages("/units?kind=camera&limit=200"), a = cams[0], b = cams.find((c) => c.domainId !== a.domainId);
    const got = await made(env, () => patchUnit(env, a.uid, { name: `${a.name} (проба)` }));
    const gone = await made(env, async () => env.ok("DELETE", `/units/${cams.at(-1).uid}`, undefined, { "If-Match": await env.etag(`/units/${cams.at(-1).uid}`) }));
    const own = await made(env, () => patchUnit(env, a.domainId, { name: `${domains.find((d) => d.uid === a.domainId).name} (проба)` }));
    const row = got.rows[0] || got.api[0], dom = own.rows[0] || own.api[0];
    const inside = ids(await env.list(`/journal?limit=1000&category=audit&domainId=${a.domainId}`));
    assert.ok(inside.includes(row.id) && inside.includes(dom.id), "правка камеры и правка домена — у своего домена");
    const rest = domains.filter((d) => d.uid !== a.domainId).map((d) => d.uid);
    if (rest.length) {
      const out = ids(await env.list(`/journal?limit=1000&category=audit&domainId=${rest.join(",")}`));
      assert.ok(!out.includes(row.id) && !out.includes(dom.id), "у остальных доменов их нет");
    }
    const by = new Map(cams.map((c) => [c.uid, c.domainId])), list = await env.list(`/journal?limit=1000&domainId=${a.domainId}`);
    assert.eq(ids(list.filter((e) => by.has(e.deviceId) && by.get(e.deviceId) !== a.domainId)), [], "камер других доменов нет");
    if (b) assert.eq(ids(await env.list(`/journal?limit=1000&domainId=${a.domainId}&serverId=${b.properties.serverId}&deviceId=${b.uid}&deviceMatch=exact`)), [], "домен, сервер и объект — И");
    // Объекта у записи нет (вход, экспорт) или он удалён: домен — у узла
    const free = (await env.list("/journal?limit=1000&category=audit")).find((e) => !e.deviceId && e.fields?.node);
    for (const [e, what] of [[free, "запись без объекта"], [gone.all.find((x) => x.fields?.node), "запись об удалённом объекте"]]) {
      if (!e) continue;
      const at = await env.ok("GET", `/units/${e.fields.node.id}`), others = domains.filter((d) => d.uid !== at.domainId).map((d) => d.uid);
      assert.ok(ids(await env.list(`/journal?limit=1000&category=audit&domainId=${at.domainId}`)).includes(e.id), `${what} — в домене узла`);
      if (others.length) assert.ok(!ids(await env.list(`/journal?limit=1000&category=audit&domainId=${others.join(",")}`)).includes(e.id), `${what} — не в других доменах`);
    }
  }, { needs: [...PLACE, "feature:journalAudit", "patchUnit", "deleteUnit", "kind:camera", "kind:domain"] });

  ApiTest.loaded("api-journal.js");
})();
