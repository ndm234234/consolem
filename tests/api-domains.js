/* Тесты API: «Оборудование» — домены, серверы, папки. Пути ядра (/units): смысл — хуки профилей механизма core.domain/1
   (область системы), core.folder/1 (папка) и профиля vms.server/1. */
(() => {
  ApiTest.fileLayer("profile:vms.server/1");
  const { makeEnv, assert, key, FX, AREA, FOLDER } = ApiTest;
  // Слой теста по началу имени; остальные тесты файла идут в слое файла
  const test = ApiTest.prefixLayers([
    // Область и папка — профили механизма core.domain/1, core.folder/1 (с 0.28.0): их тесты — механизм
    ["Домен:", "mechanism"],
    ["Папка:", "mechanism"],
    // Семейства лицензий детекторов (C19) — строки VMS и detectorKind: слой профиля детектора (ответ владельца на 170936Z, п. 4)
    ["Лицензии детекторов", "profile:vms.detector/1"],
    ["Лицензии", "mechanism"],
  ]);
  const UNKNOWN_DOMAIN = "10009999-0000-4000-8000-000000000000";
  const [d1, d2] = FX.domains;
  const unalloc = FX.servers.find((s) => !s.allocated && s.domainId === d1.id && s.class !== "camera");
  const unalloc2 = FX.servers.find((s) => !s.allocated && s.domainId === d1.id && s.class !== "camera" && s.id !== unalloc.id);
  const inDomain = FX.servers.find((s) => s.allocated && s.domainId === d1.id && s.online);
  const offlineServer = FX.servers.find((s) => s.allocated && !s.online);
  const rootFolder = FX.folders.find((f) => f.domainId === d1.id && !f.parentId && FX.folders.some((x) => x.parentId === f.id));
  // v — версия записи, которую тест прочёл из API; cur — версия записи набора: её читают из API перед правкой, удалением,
  // переносом и операцией (у чужой системы версия своя и непрозрачная). «Версия не изменилась» — с прочитанной в начале теста
  const v = (rec) => ({ "If-Match": `"${rec.version}"` });
  const U = (uid) => `/units/${uid}`;
  const ver = async (env, id) => (await env.ok("GET", U(id))).version;
  const vers = async (env, ids) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await ver(env, id)])));
  const cur = async (env, rec) => ({ "If-Match": await env.etag(U(rec.id || rec.uid)) });
  // Создание путём ядра: строка — UnitCreate; ответ — объекты строки или отказы строки [code, field]
  const create = (env, ...items) => env.ok("POST", "/units", { idempotencyKey: key(), items });
  async function made(env, spec) {
    const res = await create(env, spec);
    assert.eq(res.failed.map((x) => [x.code, x.field]), [], `создан ${spec.kind}`);
    return res.done[0].units[0];
  }
  const refused = async (env, spec) => (await create(env, spec)).failed.map((x) => [x.code, x.field]);
  const units = (env, query) => env.list(`/units?${query}`);
  // Устройства — объекты видов устройств набора
  const DEVICE_KINDS = [...new Set(FX.devices.map((d) => d.type))].sort().join(",");
  const deviceCount = async (env) => (await units(env, `kind=${DEVICE_KINDS}`)).length;
  const move = async (env, rec, parentId, params) => env.call("POST", `${U(rec.id)}/move`, Object.assign({ parentId }, params ? { params } : {}), await cur(env, rec));

  /* ===== Домены ===== */

  // Область системы (домен) — часть системы, у которой свои объекты, права и лицензии. У VMS это домен, у оркестратора агентов —
  // рабочее пространство. Бэкенд узнаёт область по профилю core.domain/1, а не по коду вида
  test("Область системы: вид области объявляет core.domain/1; области — верх дерева в каждой раскладке", async () => {
    const env = await makeEnv();
    const { items, layouts } = await env.ok("GET", "/kinds");
    const areaKinds = items.filter((k) => (k.implements || []).includes(AREA)).map((k) => k.kind);
    assert.ok(areaKinds.length > 0, `вид с ${AREA} есть`);
    const areas = (await env.pages(`/units?implements=${AREA}&limit=1000`)).map((u) => u.uid).sort();
    assert.ok(areas.length > 0, "объекты области есть");
    for (const l of layouts || []) {
      const top = await env.pages(`/tree/children?layout=${encodeURIComponent(l.id)}&limit=1000`);
      assert.eq(top.map((n) => n.id).sort(), areas, `${l.id}: верх дерева — ровно области`);
      assert.ok(top.every((n) => areaKinds.includes(n.kind)), `${l.id}: вид узла верха — вид области`);
    }
    if (ApiTest.fixtureName === "agents") {
      const old = items.filter((k) => (k.implements || []).some((p) => p === "vms.domain/1" || p === "vms.folder/1")).map((k) => k.kind);
      assert.eq(old, [], "agents: vms.domain/1 и vms.folder/1 не объявляет ни один вид");
    }
    return `видов области ${areaKinds.length}, раскладок ${(layouts || []).length}`;
  }, { needs: ["listKinds", "listUnits", "getTreeChildren"], layer: "mechanism" });

  test("Домен: создать — 200, имя занято (без учёта регистра) — NAME_TAKEN, пустое — NAME_REQUIRED", async () => {
    const env = await makeEnv();
    const d = await made(env, { kind: "domain", name: "  Домен Тест ", properties: {} });
    assert.eq([d.name, d.parentId, d.domainId], ["Домен Тест", null, null], "домен — корень без domainId, имя без пробелов по краям");
    assert.eq((await env.call("GET", U(d.uid))).headers.etag, `"${d.version}"`, "версия в ETag");
    assert.ok((await units(env, "kind=domain")).some((x) => x.uid === d.uid), "в списке");
    assert.eq(await refused(env, { kind: "domain", name: d1.name.toUpperCase(), properties: {} }), [["NAME_TAKEN", "/name"]], "имя занято");
    assert.eq(await refused(env, { kind: "domain", name: "  ", properties: {} }), [["NAME_REQUIRED", "/name"]], "имя пустое");
  }, { needs: ["createUnits", "cap:domain:create"] });

  // С 0.38.0 вид называет правила имени (UnitKind.nameSchema): у домена — до 100 знаков, как у отображаемого имени Axxon One
  test("Домен: вид называет правила имени — nameSchema.maxLength 100; имена доменов набора в него входят", async () => {
    const env = await makeEnv();
    const kind = (await env.list("/kinds")).find((k) => k.kind === "domain");
    // nameSchema необязательно: нет поля — правил нет, проверять нечего (запрос владельца 151202Z, п. 1)
    if (!("nameSchema" in kind)) ApiTest.skip("у вида domain нет nameSchema");
    assert.eq(kind.nameSchema, { maxLength: 100 }, "nameSchema вида domain");
    assert.ok(FX.domains.every((d) => [...String(d.name).trim()].length <= 100), "имена доменов набора не длиннее 100 знаков");
  }, { needs: ["listKinds"] });

  // С 0.52.0 сервер вправе отклонить имя вне nameSchema своего вида: 422 VALIDATION_FAILED, field /name, keyword — правило.
  // «Вправе», а не «обязан»: сервер без проверки имя принимает — тест возвращает прежнее имя и сверяет только форму отказа
  test("Домен: имя длиннее nameSchema.maxLength — если сервер отказывает, то 422 VALIDATION_FAILED /name, keyword maxLength; 100 знаков — можно", async () => {
    const env = await makeEnv();
    const kind = (await env.list("/kinds")).find((k) => k.kind === "domain");
    const max = (kind.nameSchema || {}).maxLength;
    if (!Number.isInteger(max)) ApiTest.skip("у вида domain нет nameSchema.maxLength");
    const d = await env.ok("GET", U(FX.domains[0].id));
    const long = await env.call("PATCH", U(d.uid), { name: "Д".repeat(max + 1) }, v(d));
    if (long.status === 200) {
      const back = await env.call("PATCH", U(d.uid), { name: d.name }, v(long.body));
      assert.status(back, 200, undefined, "сервер без проверки имени: прежнее имя вернулось");
    } else {
      assert.status(long, 422, "VALIDATION_FAILED", `${max + 1} знаков — отказ`);
      assert.eq([long.body.field, (long.body.params || {}).keyword], ["/name", "maxLength"], "поле и правило");
    }
    const cur = await env.ok("GET", U(d.uid));
    const ok = await env.call("PATCH", U(d.uid), { name: "Д".repeat(max) }, v(cur));
    assert.status(ok, 200, undefined, `${max} знаков — можно`);
    assert.status(await env.call("PATCH", U(d.uid), { name: d.name }, v(ok.body)), 200, undefined, "прежнее имя");
  }, { needs: ["listKinds", "getUnit", "patchUnit", "cap:domain:rename"] });

  // Свойство license жило в vms.domain/1 и снято с ним в 0.32.0: лицензии домена — License.* (/licenses, /licenses/keys)
  test("Домен: свойства license нет (снято в 0.32.0) — ни в схеме вида, ни у нового домена; PATCH license — 422", async () => {
    const env = await makeEnv();
    const kind = (await env.list("/kinds")).find((k) => k.kind === "domain");
    assert.eq(Object.keys((kind.schema && kind.schema.properties) || {}).includes("license"), false, "в схеме вида нет license");
    const d = await made(env, { kind: "domain", name: "Домен без лицензии", properties: {} });
    assert.eq("license" in ((await env.ok("GET", U(d.uid))).properties || {}), false, "у нового домена нет license");
    const res = await env.call("PATCH", U(d.uid), { properties: { license: "LIC-1" } }, { "If-Match": `"${d.version}"` });
    assert.status(res, 422, "VALIDATION_FAILED");
  }, { needs: ["listKinds", "createUnits", "patchUnit", "cap:domain:create"] });

  test("Домен: переименовать — PATCH с версией; чужое имя — 409, без версии — 428, старая версия — 412", async () => {
    const env = await makeEnv();
    const v0 = await ver(env, d1.id);
    const res = await env.call("PATCH", U(d1.id), { name: "Центральный" }, v({ version: v0 }));
    assert.status(res, 200);
    assert.eq(res.body.name, "Центральный", "имя изменено");
    assert.ok(res.body.version !== v0, "версия изменилась");
    if (d2) {
      const taken = await env.call("PATCH", U(d1.id), { name: d2.name }, { "If-Match": res.headers.etag });
      assert.status(taken, 409, "NAME_TAKEN");
      assert.eq(taken.body.field, "/name", "field — указатель");
    }
    assert.status(await env.call("PATCH", U(d1.id), { name: "x" }), 428, "PRECONDITION_REQUIRED");
    assert.status(await env.call("PATCH", U(d1.id), { name: "x" }, v({ version: v0 })), 412, "VERSION_MISMATCH");
  }, { needs: ["patchUnit", `implements:${AREA}`, "cap:domain:rename"] });

  // Область и папку сервер узнаёт только по профилям механизма core.domain/1, core.folder/1 (с 0.32.0): профили vms.domain/1,
  // vms.folder/1 сняты. Вид, который объявил только их, для сервера не область и не папка: верх дерева без его объектов
  test("Область системы: вид только со снятыми vms.domain/1 и vms.folder/1 — не область и не папка", async () => {
    const old = { domain: ["vms.domain/1"], folder: ["vms.folder/1"] };
    const kinds = FX.kinds.map((k) => (old[k.kind] ? Object.assign({}, k, { implements: old[k.kind] }) : k));
    const env = await makeEnv({ fixturePatch: { kinds } });
    const top = await env.pages("/tree/children?layout=folders&limit=1000");
    const ids = new Set(FX.domains.map((d) => d.id));
    assert.eq(top.filter((n) => ids.has(n.id)).map((n) => n.id), [], "верх дерева — без объектов вида со снятым vms.domain/1");
    assert.eq((await env.pages(`/units?implements=${AREA}&limit=1000`)).length, 0, `объектов с ${AREA} нет`);
    // Вид папки объявил только снятый vms.folder/1 — его объекты для сервера не папки
    assert.eq((await env.pages(`/units?implements=${FOLDER}&limit=1000`)).length, 0, `объектов с ${FOLDER} нет`);
  }, { needs: ["listKinds", "getTreeChildren", "listUnits"], layer: "mechanism" });

  test("Домен: удалить с переносом — серверы нераспределённые в целевом, папки, устройства, хранилища и найденное — там же", async () => {
    const env = await makeEnv();
    const before = { servers: FX.servers.filter((s) => s.domainId === d1.id).length, folders: FX.folders.filter((f) => f.domainId === d1.id).length,
      devices: FX.devices.filter((d) => d.domainId === d1.id).length, archives: FX.archives.filter((a) => a.domainId === d1.id).length };
    const h = await cur(env, d1);
    const empty = await env.call("DELETE", U(d1.id), undefined, h);
    assert.status(empty, 422, "DOMAIN_NOT_EMPTY", "без moveTo");
    assert.eq(empty.body.field, "/moveTo", "field — указатель на moveTo");
    assert.status(await env.call("DELETE", `${U(d1.id)}?moveTo=${d1.id}`, undefined, h), 422, "DOMAIN_NOT_EMPTY", "в себя же");
    assert.status(await env.call("DELETE", `${U(d1.id)}?moveTo=${d2.id}`, undefined, h), 204);
    assert.status(await env.call("GET", U(d1.id)), 404, "NOT_FOUND", "домена нет");
    const servers = await units(env, `kind=server&domainId=${d2.id}`);
    const moved = servers.filter((s) => FX.servers.find((x) => x.id === s.uid).domainId === d1.id);
    assert.eq([moved.length, moved.every((s) => !s.properties.allocated)], [before.servers, true], "серверы — нераспределённые в целевом");
    assert.eq((await units(env, `kind=folder&domainId=${d1.id}`)).length, 0, "папок старого домена нет");
    assert.eq((await units(env, `domainId=${d1.id}`)).length, 0, "устройств, хранилищ и прочего старого домена нет");
    if (ApiTest.can("getDiscovery") && ApiTest.can("implements:vms.discovery/1")) {
      const disc = await env.ok("GET", `${U(d2.id)}/discovery`);
      const old = FX.discovery.find((x) => x.domainId === d1.id).candidateIds;
      assert.ok(old.every((c) => disc.candidates.some((x) => x.id === c)), "найденное поиском перенесено");
    }
    return `перенесено: серверов ${before.servers}, папок ${before.folders}, устройств ${before.devices}, хранилищ ${before.archives}`;
  }, { needs: ["deleteUnit", "cap:domain:delete"] });

  test("Домен: пустой удаляется без moveTo; последний — 409 LAST_DOMAIN", async () => {
    const env = await makeEnv();
    const fresh = await made(env, { kind: "domain", name: "Пустой", properties: {} });
    assert.status(await env.call("DELETE", U(fresh.uid), undefined, { "If-Match": `"${fresh.version}"` }), 204, null, "пустой");
    const only = await makeEnv({ fixturePatch: { domains: [d1], servers: [], devices: [], folders: [], archives: [], volumes: [], discovery: [] } });
    assert.status(await only.call("DELETE", U(d1.id), undefined, await cur(only, d1)), 409, "LAST_DOMAIN");
  }, { needs: ["createUnits", "deleteUnit", "cap:domain:create", "cap:domain:delete"] });

  // Консоль другого администратора перечитывает только ветки из tree.changed: чего сервер не назвал, то у него на экране прежнее
  test("Домен: удалили с переносом — tree.changed называет новый домен и его группы", async () => {
    const env = await makeEnv();
    const { layouts } = await env.ok("GET", "/kinds");
    const groups = layouts.flatMap((l) => (l.groups || []).map((g) => `${g.id}:${d2.id}`));
    const h = await cur(env, d1);
    const changed = await env.treeTold([d2.id, ...groups], async () => assert.status(await env.call("DELETE", `${U(d1.id)}?moveTo=${d2.id}`, undefined, h), 204));
    return `сменились ветки: ${changed.length}`;
  }, { needs: ["deleteUnit", "cap:domain:delete", "listKinds", "getTreeChildren"] });

  /* ===== Серверы ===== */

  test("Серверы: принять в домен и исключить — перенос (move): версия +1", async () => {
    const env = await makeEnv();
    const v0 = await ver(env, unalloc.id);
    const res = await move(env, unalloc, d1.id, { fingerprint: unalloc.fingerprint });
    assert.status(res, 200);
    assert.eq([res.body.properties.allocated, res.body.domainId, res.body.parentId], [true, d1.id, null], "принят: распределён в домене, остаётся корнем");
    assert.ok(res.body.version !== v0, "версия изменилась");
    assert.ok((await units(env, `implements=vms.server/1&domainId=${d1.id}`)).some((u) => u.uid === unalloc.id && u.properties.allocated), "в списке серверов домена — распределённым");
    const back = await move(env, inDomain, null);
    assert.status(back, 200);
    assert.eq([back.body.properties.allocated, back.body.domainId], [false, d1.id], "исключён — нераспределённый в том же домене");
    if (unalloc2 && unalloc2.fingerprint) assert.status(await move(env, unalloc2, d1.id, { fingerprint: "не тот" }), 409, "FINGERPRINT_MISMATCH");
    const folder = FX.folders.find((f) => f.domainId === d1.id);
    assert.status(await move(env, unalloc2 || unalloc, folder.id), 422, "PARENT_MISMATCH", "сервер принимают только в домен");
  }, { needs: ["moveUnit", "implements:vms.server/1"] });

  test("Серверы: исключили, приняли, перенесли в другой домен — tree.changed называет прежнее и новое место", async () => {
    const env = await makeEnv();
    const { layouts } = await env.ok("GET", "/kinds");
    const areas = d2 ? [d1.id, d2.id] : [d1.id];
    const at = areas.concat(layouts.flatMap((l) => (l.groups || []).flatMap((g) => areas.map((id) => `${g.id}:${id}`))));
    const to = (parentId, params) => env.treeTold(at, async () => assert.status(await move(env, inDomain, parentId, params), 200));
    await to(null);
    await to(d1.id, inDomain.fingerprint ? { fingerprint: inDomain.fingerprint } : undefined);
    if (d2) await to(d2.id);
  }, { needs: ["moveUnit", "implements:vms.server/1", "listKinds", "getTreeChildren"] });

  // Пробел F85: исключение удаляет то, что создали на сервере (status.observed.ownConfig, профиль 1.2), и закрывает вход через
  // сервер сессии (Me.serverId, контракт 0.39.0). Откат возвращает сервер в домен, но не настройки
  test("Серверы: ownConfig — исключение обнуляет числа, откат их не возвращает", async () => {
    const env = await makeEnv();
    const s = FX.servers.find((x) => x.allocated && x.ownConfig && Object.values(x.ownConfig).some((n) => n > 0));
    assert.ok(s, "в наборе есть сервер с ownConfig");
    const before = (await env.ok("GET", U(s.id))).status.observed.ownConfig;
    // ownConfig — необязательное поле: система без источника чисел его не отдаёт и тест пропускает (запрос ngp 150535Z, п. 4)
    if (before === undefined) ApiTest.skip("система не отдаёт status.observed.ownConfig");
    assert.eq(Object.keys(before).sort(), ["groups", "layouts", "macros", "maps", "roles", "users"], "виды настроек");
    assert.status(await move(env, s, null), 200);
    const after = (await env.ok("GET", U(s.id))).status.observed.ownConfig;
    assert.eq(Object.values(after).filter((n) => n !== 0), [], "после исключения все числа 0");
    const op = (await env.ok("GET", "/operations")).items[0];
    await env.finished((await env.ok("POST", `/operations/${op.id}/revert`, {})).id);
    const back = await env.ok("GET", U(s.id));
    assert.eq([back.properties.allocated, Object.values(back.status.observed.ownConfig).filter((n) => n !== 0)], [true, []], "откат: снова в домене, настройки не вернулись");
  }, { needs: ["moveUnit", "revertOperation", "implements:vms.server/1"], since: "1.2" });

  // Пробел F305: целостность системы — состояние последней проверки файлов (профиль 1.11) и событие в журнале
  test("Серверы: целостность (F305) — state, время, манифест; нарушена — файлы с причинами; в порядке — без файлов; правка сервера её не меняет", async () => {
    const env = await makeEnv();
    const all = (await env.pages("/units?kind=server&limit=1000")).map((s) => [s, ((s.status || {}).observed || {}).integrity]).filter(([, x]) => x !== undefined);
    if (!all.length) ApiTest.skip("система не отдаёт status.observed.integrity");
    for (const [s, x] of all) {
      assert.ok(["unknown", "compromised", "trusted"].includes(x.state), `${s.name}: состояние`);
      if (x.state === "trusted") assert.eq([x.files || [], x.manifest ?? "trusted"], [[], "trusted"], `${s.name}: в порядке — нарушений нет`);
      if (x.state === "compromised") assert.ok((x.files || []).length > 0 || (x.manifest ?? "trusted") !== "trusted", `${s.name}: нарушена — названа причина`);
    }
    // Правка, которую система принимает: метки, а если они только для чтения — имя (запрос ngp 113217Z, п. 4); нет обеих — без этой части
    const [s, x] = all[0];
    const desc = await env.ok("GET", `/kinds/${s.kind}`);
    const labels = (((desc.schema || {}).properties || {}).labels || null);
    const patch = labels && !labels.readOnly ? { properties: { labels: ["целостность"] } }
      : (desc.capabilities || []).includes("rename") ? { name: `${s.name} (целостность)` } : null;
    if (!patch) return "у сервера не правятся ни метки, ни имя: часть с правкой пропущена";
    const res = await env.call("PATCH", U(s.uid), patch, v(s));
    assert.status(res, 200, undefined, "прежняя правка");
    assert.eq(res.body.status.observed.integrity, x, "состояние прежнее");
    if (patch.name) await env.ok("PATCH", U(s.uid), { name: s.name }, v(res.body));
  }, { needs: ["patchUnit", "implements:vms.server/1"], layer: "profile:vms.server/1", since: "1.11" });

  test("Серверы: нарушение целостности в журнале (F305) — событие integrity.violation с причиной и файлом на каждый файл из status.observed.integrity", async () => {
    const env = await makeEnv();
    const bad = (await env.pages("/units?kind=server&limit=1000")).filter((s) => (((s.status || {}).observed || {}).integrity || {}).state === "compromised");
    if (!bad.length) ApiTest.skip("в системе нет сервера с нарушенной целостностью");
    const REASON = { notFound: "fileNotFound", modified: "fileModified", forbidden: "fileForbidden" };
    // files необязателен; подписанный список не trusted — своя запись manifestSignature (запрос ngp 113217Z, п. 3)
    for (const s of bad) {
      const x = s.status.observed.integrity;
      const rows = (await env.pages(`/journal?kind=integrity.violation&deviceId=${s.uid}`)).map((e) => [(e.fields || {}).path, (e.fields || {}).reason]);
      for (const f of x.files || []) assert.ok(rows.some(([path, reason]) => path === f.path && reason === REASON[f.error]), `${s.name}: ${f.path} — запись журнала`);
      if ((x.manifest ?? "trusted") !== "trusted") assert.ok(rows.some(([, reason]) => reason === "manifestSignature"), `${s.name}: список ${x.manifest} — запись manifestSignature`);
    }
  }, { needs: ["listJournal", "feature:journalSearch", "kindEvent:server.integrity.violation", "implements:vms.server/1"], layer: "profile:vms.server/1", since: "1.11" });

  // Me.serverId (контракт 0.39.0) — отдельно от ownConfig: система без ownConfig отдаёт сервер сессии (запрос ngp 150535Z, п. 4)
  test("Серверы: Me.serverId — сервер сессии, объект вида server", async () => {
    const env = await makeEnv();
    const me = await env.ok("GET", "/me");
    if (FX.me.serverId) assert.eq(me.serverId, FX.me.serverId, "Me.serverId — сервер сессии из набора");
    if (me.serverId === undefined) ApiTest.skip("система не отдаёт Me.serverId");
    assert.eq((await env.ok("GET", U(me.serverId))).kind, "server", "Me.serverId — объект вида server");
  }, { needs: ["implements:vms.server/1"], since: "1.2" });

  test("Серверы: групповой перенос — частичный успех; чужая версия и неизвестный сервер — отказ до выполнения", async () => {
    const env = await makeEnv();
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      { uid: unalloc.id, move: d1.id, params: { fingerprint: unalloc.fingerprint } },
      { uid: offlineServer.id, move: UNKNOWN_DOMAIN },
    ], expectedVersions: await vers(env, [unalloc.id, offlineServer.id]) });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null], ["fail", "NOT_FOUND"]], "по шагам: неизвестный домен — отказ шага");
    assert.eq((await env.ok("GET", U(unalloc.id))).properties.allocated, true, "выполнено");
    // Устаревшая версия — вся операция 412: ничего не выполняется
    const staleV = (await ver(env, inDomain.id)) === "stale" ? "stale2" : "stale";
    const stale = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: inDomain.id, move: null }], expectedVersions: { [inDomain.id]: staleV } });
    assert.status(stale, 412, "VERSION_MISMATCH");
    assert.eq((await env.ok("GET", U(inDomain.id))).properties.allocated, true, "устаревшая версия — не тронут");
    const nobody = "20009999-0000-4000-8000-000000000000";
    assert.status(await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: nobody, move: d1.id }], expectedVersions: { [nobody]: "1" } }), 422, "VALIDATION_FAILED", "неизвестный сервер: объекта шага нет");
  }, { needs: ["createOperation", "implements:vms.server/1"] });

  // Пункт F90 (контракт 0.62.0): приём недоступного сервера ждёт связи — флаг waitLink шага move. Без флага — как раньше
  const offUnalloc = FX.servers.filter((s) => !s.allocated && s.online === false && s.domainId === d1.id && s.class !== "camera");
  const fp = (s) => (s.fingerprint ? { fingerprint: s.fingerprint } : {});
  test("Серверы: приём с waitLink (0.62.0) — сервер без связи: шаг ждёт (waitsFor link), остальные шаги выполнены, объект занят; отмена — cancel, сервер не принят; без waitLink — сразу, как раньше", async () => {
    const [off, off2] = offUnalloc;
    if (!off2) return "в наборе нет двух нераспределённых серверов без связи";
    const env = await makeEnv();
    const ev = await vers(env, [off.id, inDomain.id, off2.id]);
    // waitLink и checkLicense — только у переноса; проверяем флаги, которые система объявила (0.70.0)
    const feats = ApiTest.caps().features || [];
    for (const flag of ["waitLink", "checkLicense"].filter((f) => feats.includes(f === "waitLink" ? "moveWaitLink" : "moveCheckLicense"))) {
      const bad = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: inDomain.id, patch: { name: "x" }, [flag]: true }], expectedVersions: { [inDomain.id]: ev[inDomain.id] } });
      assert.status(bad, 422, "VALIDATION_FAILED", `${flag} без move`);
      assert.eq(bad.body.field, `/items/0/${flag}`, `${flag}: указатель`);
    }
    // С wait: мгновенный шаг выполнен в запросе, шаг приёма ждёт связи — 202, операция идёт
    const res = await env.call("POST", "/operations", { idempotencyKey: key(), wait: true, items: [
      { uid: off.id, move: d1.id, params: fp(off), waitLink: true },
      { uid: inDomain.id, patch: { name: "Сервер — пока ждём" } },
    ], expectedVersions: { [off.id]: ev[off.id], [inDomain.id]: ev[inDomain.id] } });
    assert.status(res, 202, null, "шаг ждёт связи: 202");
    const op = res.body;
    assert.eq([op.state, op.items.map((x) => [x.state, x.waitsFor || null])], ["running", [["wait", "link"], ["ok", null]]], "операция идёт, шаг приёма ждёт связи, правка выполнена");
    await env.wait(3);
    const still = await env.ok("GET", `/operations/${op.id}`);
    assert.eq([still.state, still.items[0].state, still.items[0].waitsFor, still.done], ["running", "wait", "link", 1], "связи нет — шаг всё ещё ждёт");
    assert.eq((await env.ok("GET", U(off.id))).properties.allocated, false, "пока ждёт — не принят");
    const busy = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: off.id, patch: { name: "x" } }], expectedVersions: { [off.id]: ev[off.id] } });
    assert.status(busy, 409, "BUSY", "сервер, который ждёт связи, занят");
    const cancelled = await env.ok("POST", `/operations/${op.id}/cancel`, {});
    assert.eq([cancelled.state, cancelled.items[0].state, "waitsFor" in cancelled.items[0], cancelled.items[1].state], ["done", "cancel", false, "ok"], "отмена: шаг приёма — cancel, правка осталась");
    assert.eq((await env.ok("GET", U(off.id))).properties.allocated, false, "отменён — не принят");
    // Тот же запрос без waitLink — как до 0.62.0: сервер без связи принят сразу
    const old = await env.call("POST", "/operations", { idempotencyKey: key(), wait: true, items: [{ uid: off2.id, move: d1.id, params: fp(off2) }], expectedVersions: { [off2.id]: ev[off2.id] } });
    assert.status(old, 200, null, "без waitLink: 200, операция законченная");
    assert.eq([old.body.state, old.body.items.map((x) => [x.state, x.code, "waitsFor" in x])], ["done", [["ok", null, false]]], "шаг выполнен сразу");
    assert.eq((await env.ok("GET", U(off2.id))).properties.allocated, true, "без waitLink — принят без связи");
  }, { needs: ["feature:moveWaitLink", "createOperation", "getOperation", "cancelOperation", "implements:vms.server/1"] });

  test("Серверы: приём с waitLink (0.62.0) — связь появилась (unit.link): шаг выполняется, operation.progress, сервер принят", async () => {
    const [off] = offUnalloc;
    if (!off) return "в наборе нет нераспределённого сервера без связи";
    const env = await makeEnv();
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => seen.push(m));
    await ApiTest.settle();
    const res = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: off.id, move: d1.id, params: fp(off), waitLink: true }], expectedVersions: await vers(env, [off.id]) });
    assert.status(res, 202, null, "POST /operations");
    await env.wait(3);
    const waiting = await env.ok("GET", `/operations/${res.body.id}`);
    assert.eq([waiting.state, waiting.items[0].state, waiting.items[0].waitsFor], ["running", "wait", "link"], "ждёт связи");
    assert.eq(await env.ok("POST", "/test/events", { type: "unit.link", deviceId: off.id, online: true }), { applied: true }, "связь появилась");
    const done = await env.finished(res.body.id);
    assert.eq([done.items[0].state, done.items[0].code, "waitsFor" in done.items[0]], ["ok", null, false], "шаг выполнен");
    const s = await env.ok("GET", U(off.id));
    assert.eq([s.properties.allocated, s.domainId, s.status.link], [true, d1.id, "online"], "сервер на связи и принят");
    await ApiTest.settle();
    stop();
    assert.ok(seen.some((m) => m.type === "operation.progress" && m.entityId === res.body.id && m.payload.item.state === "ok"), "operation.progress шага");
  }, { needs: ["feature:moveWaitLink", "createOperation", "getOperation", "testEvent", "implements:vms.server/1"] });

  // Пункт F89 (контракт 0.62.0): функция лицензии servers — серверы, принятые в домен; checkLicense шага move проверяет место
  const licRow = async (env, dom) => (await env.list(`/licenses?domainId=${dom}`)).find((l) => l.kind === "servers");
  // Домен ключа с функцией servers без места и домен с местом — по строкам /licenses?domainId=
  async function licDomains(env) {
    const doms = (await units(env, "kind=domain")).map((u) => u.uid);
    const rows = await Promise.all(doms.map((d) => licRow(env, d)));
    return {
      full: doms.find((d, i) => rows[i] && rows[i].total != null && rows[i].used >= rows[i].total),
      free: doms.find((d, i) => rows[i] && (rows[i].total == null || rows[i].used < rows[i].total)),
    };
  }
  const licStep = (s, dom, extra) => ({ uid: s.id, move: dom, params: fp(s), ...extra });
  const spareServers = FX.servers.filter((s) => !s.allocated && s.online !== false && s.class !== "camera");
  test("Серверы: приём с checkLicense (0.62.0) — в домене без места в лицензии servers отказ LICENSE_EXCEEDED; камера w2c и уже принятый — без проверки; retry-failed после освобождения места — принят; без флага — принят, как раньше; /licenses считает серверы домена", async () => {
    const env = await makeEnv();
    const { full, free } = await licDomains(env);
    if (!full || !free) return "в наборе нет домена с лицензией servers без места и домена с местом";
    const [a, b, e] = spareServers;
    if (!e) return "в наборе нет трёх нераспределённых серверов на связи";
    const before = await licRow(env, full);
    assert.eq(before.ownersTotal, before.used, "used — серверы, принятые в домен");
    const run = async (items) => env.runOperation({ idempotencyKey: key(), items, expectedVersions: await vers(env, items.map((x) => x.uid)) });
    const refused = await run([licStep(a, full, { checkLicense: true })]);
    assert.eq([refused.items[0].state, refused.items[0].code, refused.items[0].params], ["fail", "LICENSE_EXCEEDED", { kind: "servers", used: before.used, total: before.total }], "места нет: отказ шага");
    assert.eq((await env.ok("GET", U(a.id))).properties.allocated, false, "сервер не принят");
    assert.eq((await licRow(env, full)).used, before.used, "занято не изменилось");
    // Сервер вида camera (камера w2c) после приёма — камера: места сервера не занимает, проверки нет
    const cam = FX.servers.find((s) => !s.allocated && s.class === "camera");
    if (cam) {
      const op = await run([licStep(cam, full, { checkLicense: true })]);
      assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null]], "камера w2c принята и без места в лицензии");
      assert.eq((await licRow(env, full)).used, before.used, "камера w2c места сервера не заняла");
    }
    // Уже принятый в этот домен сервер места не добавляет: проверки нет
    const mine = (await units(env, `implements=vms.server/1&domainId=${full}`)).find((u) => u.properties.allocated && u.status.link === "online" && before.owners.includes(u.uid));
    const fpOf = (u) => (u.properties.fingerprint ? { fingerprint: u.properties.fingerprint } : {});
    let op = await run([{ uid: mine.uid, move: full, params: fpOf(mine), checkLicense: true }]);
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null]], "уже принятый — без проверки");
    // Место освободилось — retry-failed повторяет шаг move с тем же флагом
    op = await run([{ uid: mine.uid, move: null }]);
    assert.eq(op.items.map((x) => x.state), ["ok"], "сервер исключён");
    assert.eq((await licRow(env, full)).used, before.used - 1, "место освободилось");
    const again = await env.call("POST", `/operations/${refused.id}/retry-failed`, {});
    assert.status(again, 202, null, "retry-failed");
    const retried = await env.finished(again.body.id);
    assert.eq(retried.items.map((x) => [x.state, x.code]), [["ok", null]], "повтор шага move — принят");
    assert.eq([(await env.ok("GET", U(a.id))).properties.allocated, (await licRow(env, full)).used], [true, before.used], "сервер принят, место занято");
    // Шаг move без новых флагов retry-failed не повторяет — как до 0.62.0
    const lost = await run([licStep(b, UNKNOWN_DOMAIN)]);
    assert.eq(lost.items.map((x) => [x.state, x.code]), [["fail", "NOT_FOUND"]], "перенос без флагов: отказ шага");
    const oldRetry = await env.call("POST", `/operations/${lost.id}/retry-failed`, {});
    assert.status(oldRetry, 202, null, "retry-failed шага без флагов");
    assert.eq((await env.finished(oldRetry.body.id)).items.map((x) => [x.state, x.code]), [["fail", "NOT_SUPPORTED"]], "шаг move без флагов — NOT_SUPPORTED, как раньше");
    // Тот же шаг без checkLicense — как до 0.62.0: лицензию перенос не проверяет
    op = await run([licStep(b, full)]);
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null]], "без флага — принят");
    const after = await licRow(env, full);
    assert.eq([after.used, after.owners.includes(b.id)], [before.used + 1, true], "занято в домене выросло, сервер — среди владельцев");
    // Домен с местом — принят и с флагом
    const freeBefore = await licRow(env, free);
    op = await run([licStep(e, free, { checkLicense: true })]);
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null]], "место есть — принят");
    assert.eq((await licRow(env, free)).used, freeBefore.used + 1, "занято в домене выросло");
    const sys = (await env.list("/licenses")).find((l) => l.kind === "servers");
    const keys = await env.list("/licenses/keys");
    assert.eq(sys.used, keys.flatMap((k) => k.features.filter((f) => f.code === "servers")).reduce((n, f) => n + f.used, 0), "система: сумма ключей");
  }, { needs: ["feature:moveCheckLicense", "createOperation", "getOperation", "retryFailedOperation", "listLicenses", "listLicenseKeys", "listUnits", "implements:vms.server/1"] });

  test("Серверы: приём с checkLicense (0.62.0) — пул ключа занят: отказ LICENSE_EXCEEDED с занятым и всего по пулу, хотя в строке домена место есть", async () => {
    const probe = await makeEnv();
    const { free } = await licDomains(probe);
    const keys = await probe.list("/licenses/keys");
    const k = keys.find((x) => x.domainIds.includes(free) && x.features.some((f) => f.code === "servers"));
    const s = spareServers[0];
    if (!k || !s || !(FX.licenseKeys || []).some((x) => x.id === k.id)) return "в наборе нет ключа с функцией servers";
    const pool = k.features.find((f) => f.code === "servers").used;
    // Пул ключа — ровно занятое: строка домена без лимита показывает место, пул — нет
    const licenseKeys = FX.licenseKeys.map((x) => (x.id !== k.id ? x : Object.assign({}, x, { features: x.features.map((f) => (f.code === "servers" ? Object.assign({}, f, { total: pool }) : f)) })));
    const env = await makeEnv({ fixturePatch: { licenseKeys } });
    const row = await licRow(env, free);
    if (row.total != null && row.used >= row.total) return "в домене ключа нет места и по строке домена";
    const op = await env.runOperation({ idempotencyKey: key(), items: [licStep(s, free, { checkLicense: true })], expectedVersions: await vers(env, [s.id]) });
    assert.eq([op.items[0].state, op.items[0].code, op.items[0].params], ["fail", "LICENSE_EXCEEDED", { kind: "servers", used: pool, total: pool }], "пул занят: отказ, params — пул");
    assert.eq((await env.ok("GET", U(s.id))).properties.allocated, false, "сервер не принят");
  }, { needs: ["feature:moveCheckLicense", "createOperation", "listLicenses", "listLicenseKeys", "implements:vms.server/1"] });

  test("Серверы: приём с waitLink (0.62.0) — пауза и продолжение операции ожидание не снимают; связь появилась — шаг выполнен", async () => {
    const [off] = offUnalloc;
    if (!off) return "в наборе нет нераспределённого сервера без связи";
    const env = await makeEnv();
    const res = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: off.id, move: d1.id, params: fp(off), waitLink: true }], expectedVersions: await vers(env, [off.id]) });
    assert.status(res, 202, null, "POST /operations");
    const paused = await env.ok("POST", `/operations/${res.body.id}/pause`, {});
    assert.eq([paused.state, paused.items[0].state, paused.items[0].waitsFor], ["paused", "wait", "link"], "пауза: шаг ждёт связи");
    await env.ok("POST", "/test/events", { type: "unit.link", deviceId: off.id, online: true });
    await env.wait(3);
    assert.eq((await env.ok("GET", `/operations/${res.body.id}`)).state, "paused", "на паузе шаг не выполняется и при связи");
    await env.ok("POST", "/test/events", { type: "unit.link", deviceId: off.id, online: false });
    const resumed = await env.ok("POST", `/operations/${res.body.id}/resume`, {});
    assert.eq([resumed.state, resumed.items[0].state, resumed.items[0].waitsFor], ["running", "wait", "link"], "продолжение: шаг снова ждёт связи");
    await env.wait(3);
    assert.eq((await env.ok("GET", `/operations/${res.body.id}`)).state, "running", "связи нет — операция идёт");
    await env.ok("POST", "/test/events", { type: "unit.link", deviceId: off.id, online: true });
    const done = await env.finished(res.body.id);
    assert.eq(done.items.map((x) => [x.state, x.code]), [["ok", null]], "связь появилась — шаг выполнен");
    // unit.link — только у сервера: связь устройства меняет device.signal
    const dev = FX.devices[0];
    assert.status(await env.call("POST", "/test/events", { type: "unit.link", deviceId: dev.id, online: false }), 422, "NOT_SUPPORTED", "unit.link у устройства");
  }, { needs: ["feature:moveWaitLink", "createOperation", "getOperation", "pauseOperation", "resumeOperation", "testEvent", "implements:vms.server/1"] });

  test("Серверы: повтор операции с тем же idempotencyKey — тот же ответ, второй раз не выполняется", async () => {
    const env = await makeEnv();
    const body = { idempotencyKey: key(), items: [{ uid: unalloc.id, move: d1.id, params: { fingerprint: unalloc.fingerprint } }], expectedVersions: await vers(env, [unalloc.id]) };
    const a = await env.ok("POST", "/operations", body);
    const b = await env.ok("POST", "/operations", body);
    assert.eq(b, a, "тот же ответ");
    const done = await env.finished(a.id);
    assert.eq((await env.ok("GET", U(unalloc.id))).version, done.items[0].version, "изменение одно: версия — из шага операции");
  }, { needs: ["createOperation", "implements:vms.server/1"] });

  test("Серверы: опрос адресов (команда probe) — в домене, найден, не отвечает; лишние адреса — 422", async () => {
    const env = await makeEnv();
    const probe = (targets) => env.call("POST", `${U(inDomain.id)}/actions/probe`, { params: { targets } });
    const targets = [{ ip: inDomain.ip, port: inDomain.port }, { ip: unalloc.ip, port: unalloc.port }];
    for (let i = 1; i < 40; i++) targets.push({ ip: `10.77.0.${i}`, port: 20111 });
    const res = await probe(targets);
    assert.status(res, 200);
    const items = res.body.result.items;
    assert.eq([items[0].status, items[0].serverId, items[0].domainId], ["in-domain", inDomain.id, inDomain.domainId], "в домене");
    assert.eq([items[1].status, items[1].serverId], ["found", unalloc.id], "заведён, но нераспределённый");
    const fresh = items.slice(2);
    assert.ok(fresh.some((x) => x.status === "dead") && fresh.some((x) => x.status === "found" && !x.serverId), "новые: часть отвечает, часть нет");
    assert.eq((await probe(targets)).body.result.items, items, "ответ повторяется");
    // Предел адресов — Discovery.ipScanMax области (с 0.30.0); система без поиска в сети — предел стенда.
    // С 0.54.0 поле необязательно: нет поля — предела нет, проверять нечего
    const max = ApiTest.can("getDiscovery") ? (await env.ok("GET", `${U(inDomain.domainId)}/discovery`)).ipScanMax : FX.stand.ipScanMax;
    if (Number.isInteger(max)) {
      const many = Array.from({ length: max + 1 }, (_, i) => ({ ip: `10.78.${i >> 8}.${i & 255}`, port: 20111 }));
      assert.status(await probe(many), 422, "IP_RANGE_TOO_LARGE");
    }
  }, { needs: ["runUnitAction", "implements:vms.server/1"] });

  test("Серверы: завести по адресу — нераспределённый в домене; тот же адрес — ADDRESS_TAKEN; неверный — INVALID_IP", async () => {
    const env = await makeEnv();
    const s = await made(env, { kind: "server", domainId: d1.id, properties: { ip: "10.77.0.2", port: 20111 } });
    assert.eq([s.properties.allocated, s.domainId, s.properties.role, s.properties.port, s.name], [false, d1.id, "node", 20111, "Сервер — 10.77.0.2"], "объект");
    assert.eq(await refused(env, { kind: "server", domainId: d1.id, properties: { ip: "10.77.0.2", port: 20111 } }), [["ADDRESS_TAKEN", "/properties/ip"]], "тот же адрес");
    assert.eq(await refused(env, { kind: "server", domainId: d1.id, properties: { ip: "10.77 0.3", port: 20111 } }), [["INVALID_IP", "/properties/ip"]], "неверный адрес");
    assert.eq(await refused(env, { kind: "server", domainId: UNKNOWN_DOMAIN, properties: { ip: "10.77.0.4", port: 20111 } }), [["VALIDATION_FAILED", "/domainId"]], "домена нет");
    const probe = (await env.ok("POST", `${U(inDomain.id)}/actions/probe`, { params: { targets: [{ ip: "10.77.0.2", port: 20111 }] } })).result.items[0];
    assert.eq([probe.status, probe.serverId], ["found", s.uid], "опрос его видит");
  }, { needs: ["createUnits", "runUnitAction", "implements:vms.server/1"] });

  test("Сервер: PATCH — имя, роль и сеть (если система их умеет); неизвестная роль — 422", async () => {
    const env = await makeEnv();
    // Роль и сеть — необязательные возможности (capabilities.features)
    const props = Object.assign({}, ApiTest.can("feature:serverRoles") ? { role: "standby" } : {}, ApiTest.can("feature:serverNetwork") ? { netmask: "255.255.0.0" } : {});
    const res = await env.call("PATCH", U(inDomain.id), { name: "Сервер — Главный", properties: props }, await cur(env, inDomain));
    assert.status(res, 200);
    assert.eq([res.body.name].concat(Object.keys(props).map((k) => res.body.properties[k])), ["Сервер — Главный"].concat(Object.values(props)), "изменено: name " + Object.keys(props).join(" "));
    const role = await env.call("PATCH", U(inDomain.id), { properties: { role: "boss" } }, { "If-Match": res.headers.etag });
    assert.status(role, 422, "VALIDATION_FAILED");
    assert.eq(role.body.field, "/properties/role", "field — указатель");
    assert.status(await env.call("PATCH", U(inDomain.id), { properties: { allocated: false } }, { "If-Match": res.headers.etag }), 422, "VALIDATION_FAILED", "домен — через move");
  }, { needs: ["patchUnit", "implements:vms.server/1"] });

  test("Операция: план карточки сервера и домена; сервер без связи — fail SERVER_OFFLINE", async () => {
    const env = await makeEnv();
    const op = await env.runOperation({ idempotencyKey: key(), items: [
      { uid: inDomain.id, patch: { name: "Сервер — план" } },
      { uid: d1.id, patch: { name: "Домен — план" } },
      { uid: offlineServer.id, patch: { name: "не примется" } },
    ], expectedVersions: await vers(env, [inDomain.id, d1.id, offlineServer.id]) });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["ok", null], ["ok", null], ["fail", "SERVER_OFFLINE"]], "по шагам");
    assert.eq((await env.ok("GET", U(d1.id))).name, "Домен — план", "домен");
    // Смысл профиля судит шаг при выполнении: занятое имя домена — отказ шага. Папки сервера — как шаг folderIds базы: в
    // папках только устройства, отказ до запуска всей операции
    const sv = (await env.ok("GET", U(inDomain.id))).version;
    if (d2) {
      const bad = await env.runOperation({ idempotencyKey: key(), items: [{ uid: d1.id, patch: { name: d2.name } }], expectedVersions: { [d1.id]: (await env.ok("GET", U(d1.id))).version } });
      assert.eq(bad.items.map((x) => [x.state, x.code]), [["fail", "NAME_TAKEN"]], "занятое имя домена");
    }
    const res = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: inDomain.id, patch: { name: "x" } }, { uid: inDomain.id, folders: [] }], expectedVersions: { [inDomain.id]: sv } });
    assert.status(res, 422, "NOT_SUPPORTED", "в папках только устройства");
    assert.eq([res.body.field, res.body.params.targetId], ["/items/1/folders", inDomain.id], "указатель и объект шага");
    assert.eq((await env.ok("GET", U(inDomain.id))).version, sv, "ничего не применено");
  }, { needs: ["createOperation", "implements:vms.server/1", `implements:${AREA}`] });

  test("Порядок доменов и серверов по профилю — как /domains и /servers базы: порядок таблицы, принятый и исключённый сервер — последним", async () => {
    const env = await makeEnv();
    const list = async () => (await env.pages(`/units?implements=${AREA},vms.server/1&limit=1000`)).map((u) => u.uid);
    const hidden = new Set(FX.stand && FX.stand.hiddenIds || []);
    assert.eq(await list(), FX.domains.map((d) => d.id).concat(FX.servers.map((s) => s.id)).filter((id) => !hidden.has(id)), "сначала домены, потом серверы — в порядке набора");
    const s = await env.ok("GET", U(unalloc.id));
    const got = await env.runOperation({ idempotencyKey: key(), items: [Object.assign({ uid: s.uid, move: d1.id }, unalloc.fingerprint ? { params: { fingerprint: unalloc.fingerprint } } : {})], expectedVersions: { [s.uid]: s.version } });
    assert.eq(got.items[0].state, "ok", "принят");
    let now = await list();
    assert.eq(now[now.length - 1], unalloc.id, "принятый — последним");
    const page = await env.ok("GET", "/units?implements=vms.server/1&limit=2");
    assert.ok(!page.items.some((u) => u.uid === unalloc.id), "на первой странице его нет");
    const out = await env.runOperation({ idempotencyKey: key(), items: [{ uid: inDomain.id, move: null }], expectedVersions: await vers(env, [inDomain.id]) });
    assert.eq(out.items[0].state, "ok", "исключён");
    now = await list();
    assert.eq(now.slice(-2), [unalloc.id, inDomain.id], "исключённый — тоже последним, как в базе");
  }, { needs: ["createOperation", "implements:vms.server/1", `implements:${AREA}`] });

  /* ===== Папки ===== */

  test("Папка: создать корневую и вложенную; родитель в другом домене — 422", async () => {
    const env = await makeEnv();
    const root = await made(env, { kind: "folder", name: "Новая папка", domainId: d1.id, properties: {} });
    const sub = await made(env, { kind: "folder", name: "Вложенная", parentId: root.uid, properties: {} });
    assert.eq([sub.parentId, sub.domainId, "deviceIds" in sub.properties, (await units(env, `folderId=${sub.uid}`)).length], [root.uid, d1.id, false, 0], "вложенная, состава в объекте нет");
    if (d2) assert.eq(await refused(env, { kind: "folder", name: "x", domainId: d2.id, parentId: root.uid, properties: {} }), [["VALIDATION_FAILED", "/domainId"]], "родитель в другом домене");
    assert.eq(await refused(env, { kind: "folder", name: " ", domainId: d1.id, properties: {} }), [["NAME_REQUIRED", "/name"]], "без имени");
    assert.eq(await refused(env, { kind: "folder", name: "x", domainId: UNKNOWN_DOMAIN, properties: {} }), [["VALIDATION_FAILED", "/domainId"]], "домена нет");
  }, { needs: ["createUnits", `implements:${FOLDER}`] });

  test("Папка: переименовать, очистить, задать состав (Unit.folders); устройство чужого домена — отказ", async () => {
    const env = await makeEnv();
    const f = FX.folders.find((x) => x.deviceIds.length > 2);
    const v0 = await ver(env, f.id);
    const res = await env.ok("PATCH", U(f.id), { name: "Переименованная" }, v({ version: v0 }));
    assert.eq(res.name, "Переименованная", "переименована");
    assert.ok(res.version !== v0, "версия изменилась");
    // Состав — у объектов: папки объекта целиком (шаг folders)
    const step = async (ids, fn) => {
      const all = await Promise.all(ids.map((id) => env.ok("GET", U(id))));
      return env.runOperation({ idempotencyKey: key(), items: all.map((u) => ({ uid: u.uid, folders: fn(u.folders || []) })), expectedVersions: Object.fromEntries(all.map((u) => [u.uid, u.version])) });
    };
    const clear = await step(f.deviceIds, (fs) => fs.filter((x) => x !== f.id));
    assert.eq([clear.ok, (await units(env, `folderId=${f.id}`)).length], [f.deviceIds.length, 0], "очищена");
    await step(f.deviceIds.slice(0, 2), (fs) => fs.concat(f.id));
    assert.eq((await units(env, `folderId=${f.id}`)).map((u) => u.uid).sort(), f.deviceIds.slice(0, 2).sort(), "состав задан");
    assert.status(await env.call("PATCH", U(f.id), { properties: { deviceIds: [] } }, { "If-Match": `"${res.version}"` }), 422, "VALIDATION_FAILED", "состав — не свойство папки");
    // Устройство чужого домена — как POST /folders/{id}/devices базы: вся операция отклонена, ничего не применено
    const alien = FX.devices.find((d) => d.domainId !== f.domainId && d.type === "camera");
    if (alien) {
      const mine = await env.ok("GET", U(f.deviceIds[2]));
      const a = await env.ok("GET", U(alien.id));
      const res = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: mine.uid, folders: (mine.folders || []).concat(f.id) }, { uid: a.uid, folders: (a.folders || []).concat(f.id) }],
        expectedVersions: { [mine.uid]: mine.version, [a.uid]: a.version } });
      assert.status(res, 422, "VALIDATION_FAILED", "чужой домен");
      assert.eq(res.body.params.targetId, alien.id, "чей шаг");
      assert.ok(!(await units(env, `folderId=${f.id}`)).some((u) => u.uid === mine.uid), "шаг своего устройства не применён");
    }
    assert.eq(await deviceCount(env), FX.devices.length, "устройства на месте");
  }, { needs: ["patchUnit", "createOperation", `implements:${FOLDER}`, "kind:camera"] });

  test("Папка: удалить вместе с подпапками, устройства остаются; без версии — 428", async () => {
    const env = await makeEnv();
    const kids = FX.folders.filter((x) => x.parentId === rootFolder.id).map((x) => x.id);
    assert.status(await env.call("DELETE", U(rootFolder.id)), 428, "PRECONDITION_REQUIRED");
    const h = await cur(env, rootFolder);
    assert.status(await env.call("DELETE", U(rootFolder.id), undefined, h), 204);
    const left = (await units(env, "kind=folder")).map((x) => x.uid);
    assert.ok(!left.includes(rootFolder.id) && kids.every((k) => !left.includes(k)), "папка и подпапки удалены");
    assert.eq(await deviceCount(env), FX.devices.length, "устройства на месте");
    assert.status(await env.call("DELETE", U(rootFolder.id), undefined, h), 404, "NOT_FOUND", "второй раз");
  }, { needs: ["deleteUnit", `implements:${FOLDER}`, "kind:camera"] });

  test("Папка: удалили — tree.changed называет ветку, где она лежала: у вложенной папку, у корневой домен", async () => {
    if (!rootFolder) return ApiTest.skip("нет папки с подпапкой");
    const env = await makeEnv();
    const nested = FX.folders.find((x) => x.parentId === rootFolder.id);
    const drop = async (f) => {
      const h = await cur(env, f);
      return env.treeTold([d1.id, rootFolder.id], async () => assert.status(await env.call("DELETE", U(f.id), undefined, h), 204));
    };
    assert.ok((await drop(nested)).some(([, id]) => id === rootFolder.id), "вложенная ушла из папки");
    assert.ok((await drop(rootFolder)).some(([, id]) => id === d1.id), "корневая ушла из домена");
  }, { needs: ["deleteUnit", `implements:${FOLDER}`, "listKinds", "getTreeChildren", "layout:folders"] });

  // Перенос папки с подпапками (пробел F72 против Axxon One): возможность move вида папки. Родителя, цикл и домен судит ядро
  test("Папка: перенести с подпапками в другую папку и в корень домена; под свою подпапку и в чужой домен — 422", async () => {
    const env = await makeEnv();
    const kids = FX.folders.filter((x) => x.parentId === rootFolder.id).map((x) => x.id);
    const to = await made(env, { kind: "folder", name: "Куда", domainId: d1.id, properties: {} });
    assert.status(await env.call("POST", `${U(rootFolder.id)}/move`, { parentId: to.uid }), 428, "PRECONDITION_REQUIRED", "без If-Match");
    const v0 = await ver(env, rootFolder.id);
    const res = await move(env, rootFolder, to.uid);
    assert.status(res, 200, null, "в другую папку");
    assert.eq([res.body.parentId, res.body.domainId], [to.uid, d1.id], "под новой папкой, в своём домене");
    assert.ok(res.body.version !== v0 && res.headers.etag === `"${res.body.version}"`, "новая версия — в ETag");
    const under = (await units(env, `parentId=${rootFolder.id}&kind=folder`)).map((x) => x.uid).sort();
    assert.eq(under, kids.slice().sort(), "подпапки — с ней");
    const tree = await env.pages(`/tree/children?layout=folders&parentId=${to.uid}`);
    assert.ok(tree.some((n) => n.id === rootFolder.id), "в раскладке folders — под новой папкой");
    const rec = { id: rootFolder.id, version: res.body.version };
    if (kids.length) {
      const cyc = await move(env, rec, kids[0]);
      assert.status(cyc, 422, "PARENT_MISMATCH", "под свою подпапку");
      assert.eq(cyc.body.field, "/parentId", "указатель — на родителя");
    }
    const alien = d2 && FX.folders.find((x) => x.domainId === d2.id);
    if (alien) assert.status(await move(env, rec, alien.id), 422, "VALIDATION_FAILED", "папка другого домена");
    const back = await move(env, rec, null);
    assert.status(back, 200, null, "в корень");
    assert.eq([back.body.parentId, back.body.domainId], [null, d1.id], "в корне своего домена");
  }, { needs: ["moveUnit", "createUnits", "layout:folders", `implements:${FOLDER}`, "cap:folder:move"] });

  // Откат переноса папки (запрос ngp 150535Z, п. 1): успешный перенос откатывается на прежнего родителя, подпапки — с ней.
  // Состав папок (folders) вне отката — другое правило (тест «Папка: состав — шаги folders …», tests/api-pages.js)
  test("Папка: откат переноса возвращает папку к прежнему родителю вместе с подпапками", async () => {
    const env = await makeEnv();
    const kids = FX.folders.filter((x) => x.parentId === rootFolder.id).map((x) => x.id).sort();
    const to = await made(env, { kind: "folder", name: "Куда", domainId: d1.id, properties: {} });
    assert.status(await move(env, rootFolder, to.uid), 200, null, "перенос");
    const op = (await env.ok("GET", "/operations")).items[0];
    const undo = await env.finished((await env.ok("POST", `/operations/${op.id}/revert`, {})).id);
    assert.eq(undo.items.map((x) => x.state), ["ok"], "шаг отката выполнен");
    const back = await env.ok("GET", U(rootFolder.id));
    assert.eq([back.parentId, back.domainId], [rootFolder.parentId || null, d1.id], "снова у прежнего родителя");
    assert.eq((await units(env, `parentId=${rootFolder.id}&kind=folder`)).map((x) => x.uid).sort(), kids, "подпапки — с ней");
  }, { needs: ["moveUnit", "createUnits", "revertOperation", `implements:${FOLDER}`, "cap:folder:move"] });

  test("Метки сервера: PATCH; детектор просит метку, сервера нет — faultText", async () => {
    const env = await makeEnv();
    const s = FX.servers.find((x) => x.allocated && x.online);
    const res = await env.ok("PATCH", U(s.id), { properties: { labels: ["hall"] } }, await cur(env, s));
    assert.eq(res.properties.labels, ["hall"], "метка на сервере");
    const c = FX.devices.find((d) => d.type === "camera" && d.domainId === s.domainId);
    const det = await made(env, { kind: "det", name: "Метка", domainId: c.domainId, parentId: c.id, properties: { detectorKind: "motion", labels: ["нет-такой"] } });
    assert.ok(/нет-такой/.test(((det.status || {}).observed || {}).faultText || ""), "причина словами");
    const auto = await made(env, { kind: "det", name: "Без меток", domainId: c.domainId, parentId: c.id, properties: { detectorKind: "motion" } });
    assert.eq(auto.properties.labels, ["gpu"], "по умолчанию просит gpu");
  }, { needs: ["patchUnit", "createUnits", "implements:vms.server/1", "kind:det"] });

  // Ретрансляторы — путь профиля vms.relays/1 у объекта области (с 0.29.0; прежний путь /domains/{id}/relays снят в 0.32.0)
  test("Ретрансляторы: список домена и кто за ретранслятором — GET /units/{uid}/relays", async () => {
    const d = FX.domains.find((x) => FX.relays && FX.relays[x.id]);
    if (!d) return "ретрансляторов в наборе нет";
    const env = await makeEnv();
    const relays = (await env.ok("GET", `${U(d.id)}/relays`)).items;
    assert.ok(relays.length > 0, "ретранслятор есть");
    const one = await env.ok("GET", `${U(d.id)}/relays/${encodeURIComponent(relays[0].name)}`);
    assert.eq(one.members, one.members.slice().sort(), "имена по возрастанию");
    assert.status(await env.call("GET", `${U(d.id)}/relays/нет`), 404, "NOT_FOUND");
  }, { needs: ["listRelays", "getRelay"], layer: "profile:vms.relays/1" });

  test("Домен: потеря связи — только свой кластер, чужое не удалено, stream.reset", async () => {
    const d = FX.domains.find((x) => FX.relays && FX.relays[x.id]);
    if (!d) return "ретрансляторов в наборе нет";
    const env = await makeEnv();
    // Без связи с доменом сервер входа видит только свой кластер
    const servers = () => units(env, "implements=vms.server/1");
    const all = await servers();
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => seen.push(m));
    await ApiTest.settle();
    await env.ok("POST", "/test/events", { type: "domain.link", domainId: d.id, online: false });
    await ApiTest.settle();
    assert.ok(seen.some((m) => m.type === "stream.reset"), "stream.reset");
    assert.ok(!seen.some((m) => m.type === "entity.deleted"), "это не удаление");
    assert.eq((await env.ok("GET", U(d.id))).status.link, "offline", "status.link домена");
    const part = await servers();
    assert.ok(part.length < all.length && part.length > 0, "только свой кластер");
    await env.ok("POST", "/test/events", { type: "domain.link", domainId: d.id, online: true });
    assert.eq((await servers()).length, all.length, "связь вернулась");
    stop();
  }, { needs: ["listUnits", "implements:vms.server/1"] });

  /* ===== Пути профилей области: поиск в сети, сценарии, ретрансляторы (с 0.29.0) ===== */

  // uid — объект области, вид которого объявил профиль; объект другого вида — 422 NOT_SUPPORTED, объекта нет — 404
  test("Пути профилей: объект без профиля — 422 NOT_SUPPORTED, объекта нет — 404", async () => {
    const env = await makeEnv();
    const cam = FX.devices.find((x) => x.type === "camera");
    const notArea = await env.call("GET", `${U(cam.id)}/scenarios`);
    assert.status(notArea, 422, "NOT_SUPPORTED", "камера — не объект с vms.scenarios/1");
    assert.eq(notArea.body.field, "/kind", "field — вид объекта");
    assert.status(await env.call("GET", `${U(UNKNOWN_DOMAIN)}/scenarios`), 404, "NOT_FOUND", "объекта нет");
    if (ApiTest.can("getDiscovery") && ApiTest.can("implements:vms.discovery/1")) {
      assert.status(await env.call("GET", `${U(cam.id)}/discovery`), 422, "NOT_SUPPORTED", "поиск у камеры");
      assert.status(await env.call("GET", `${U(UNKNOWN_DOMAIN)}/discovery`), 404, "NOT_FOUND", "поиск: объекта нет");
    }
    if (ApiTest.can("listRelays") && ApiTest.can("implements:vms.relays/1")) {
      assert.status(await env.call("GET", `${U(cam.id)}/relays`), 422, "NOT_SUPPORTED", "ретрансляторы у камеры");
      assert.status(await env.call("GET", `${U(UNKNOWN_DOMAIN)}/relays`), 404, "NOT_FOUND", "ретрансляторы: объекта нет");
    }
  }, { needs: ["getScenarios", "implements:vms.scenarios/1", "kind:camera"], layer: "profile:vms.scenarios/1" });

  test("Сервер между доменами: откат переноса возвращает в исходный домен и состояние; исключить в другой домен — params.domainId", async () => {
    const env = await makeEnv();
    const last = async () => (await env.ok("GET", "/operations")).items[0];
    const revert = async () => env.finished((await env.ok("POST", `/operations/${(await last()).id}/revert`, {})).id);
    const place = async (s) => {
      const u = await env.ok("GET", U(s.id));
      return [u.domainId, u.properties.allocated];
    };
    // Нераспределённый в первом домене — принят во второй — откат: снова нераспределённый в первом
    const acc = await move(env, unalloc, d2.id, { fingerprint: unalloc.fingerprint });
    assert.status(acc, 200);
    assert.eq([acc.body.domainId, acc.body.properties.allocated], [d2.id, true], "принят в другой домен");
    assert.eq((await revert()).failed, 0, "откат приёма");
    assert.eq(await place(unalloc), [d1.id, false], "снова нераспределённый в исходном домене");
    // Распределённый в первом — во второй — откат: снова распределён в первом
    const m = await move(env, inDomain, d2.id);
    assert.eq([m.body.domainId, m.body.properties.allocated], [d2.id, true], "перенесён в другой домен");
    assert.eq((await revert()).failed, 0, "откат переноса");
    assert.eq(await place(inDomain), [d1.id, true], "снова распределён в исходном домене");
    // Исключить сразу в другой домен: parentId null, params.domainId
    const etag = await env.etag(U(inDomain.id));
    const ex = await env.call("POST", `${U(inDomain.id)}/move`, { parentId: null, params: { domainId: d2.id } }, { "If-Match": etag });
    assert.status(ex, 200);
    assert.eq([ex.body.domainId, ex.body.properties.allocated], [d2.id, false], "нераспределённый в другом домене");
    assert.eq((await revert()).failed, 0, "откат исключения");
    assert.eq(await place(inDomain), [d1.id, true], "снова распределён в исходном домене");
    const now = await env.etag(U(inDomain.id));
    assert.status(await env.call("POST", `${U(inDomain.id)}/move`, { parentId: null, params: { domainId: UNKNOWN_DOMAIN } }, { "If-Match": now }), 404, "NOT_FOUND", "домена нет");
    assert.status(await env.call("POST", `${U(inDomain.id)}/move`, { parentId: d2.id, params: { domainId: d2.id } }, { "If-Match": now }), 422, "VALIDATION_FAILED", "domainId — только при исключении");
  }, { needs: ["moveUnit", "revertOperation", "implements:vms.server/1", "cap:domain:create"] });

  /* ----- Лицензии 0.20.0: ключи /licenses/keys, счётчики домена, событие license.changed ----- */
  const KEYS = "/licenses/keys", K = (id) => `${KEYS}/${encodeURIComponent(id)}`;
  const domainUids = async (env) => (await units(env, "kind=domain")).map((u) => u.uid);

  test("Лицензии 0.20.0: ключи — пул, домены, лимиты, observedAt; /licenses — сумма ключей, с domainId — счётчики домена с owners", async () => {
    const env = await makeEnv();
    const keys = await env.list(KEYS);
    assert.ok(keys.length > 0, "ключи есть");
    const doms = await domainUids(env);
    for (const k of keys) {
      assert.ok(["active", "expiring", "expired", "mismatch"].includes(k.state), `состояние ключа ${k.serial}`);
      const one = await env.call("GET", K(k.id));
      assert.eq([one.status, one.headers.etag, one.body], [200, `"${k.version}"`, k], "ключ по id — как в списке, ETag — версия");
      for (const f of k.features) {
        assert.eq(f.used, f.domains.reduce((s, d) => s + d.used, 0), `${k.serial} ${f.code}: занято в пуле — сумма доменов`);
        assert.eq(f.domains.map((d) => d.domainId), k.domainIds, `${k.serial} ${f.code}: разбивка по доменам ключа`);
        assert.ok(f.domains.every((d) => !Number.isNaN(Date.parse(d.observedAt))), "observedAt у каждого домена");
      }
    }
    const named = keys.flatMap((k) => k.domainIds);
    assert.eq(named.length, new Set(named).size, "домен — не больше чем на одном ключе");
    // Вся система — сумма ключей по коду функции
    const sys = await env.list("/licenses");
    for (const l of sys) {
      const fs = keys.flatMap((k) => k.features.filter((f) => f.code === l.kind));
      assert.eq([l.used, l.total], [fs.reduce((s, f) => s + f.used, 0), fs.some((f) => f.total == null) ? null : fs.reduce((s, f) => s + f.total, 0)], `система: ${l.kind}`);
      assert.ok(!("owners" in l), "без domainId владельцев нет");
    }
    // Домен ключа: занято в домене, всего — лимит или пул, владельцы
    const k = keys.find((x) => x.features.some((f) => f.domains.some((d) => d.limit != null)));
    const f = k.features.find((x) => x.domains.some((d) => d.limit != null)), d = f.domains.find((x) => x.limit != null);
    const mine = (await env.list(`/licenses?domainId=${d.domainId}`)).find((x) => x.kind === f.code);
    assert.eq([mine.used, mine.total], [d.used, d.limit], "домен с лимитом: total — лимит");
    assert.ok(mine.owners.length <= mine.ownersTotal && mine.owners.every((uid) => typeof uid === "string"), "owners — uid, не больше ownersTotal");
    for (const uid of mine.owners.slice(0, 3)) assert.eq((await env.ok("GET", U(uid))).domainId, d.domainId, "владелец — объект этого домена");
    const free = doms.find((x) => !named.includes(x));
    if (free) assert.eq(await env.list(`/licenses?domainId=${free}`), [], "домен без ключа — пустой список");
    assert.status(await env.call("GET", `/licenses?domainId=${UNKNOWN_DOMAIN}`), 404, "NOT_FOUND", "нет домена");
    assert.status(await env.call("GET", K("нет-ключа")), 404, "NOT_FOUND", "нет ключа");
  }, { needs: ["listLicenseKeys", "getLicenseKey", "listLicenses", "getUnit"] });

  test("Лицензии 0.20.0: добавить ключ номером и файлом, назначить домены и лимиты одним PATCH (домен уходит с прежнего ключа), снять ключ; license.changed", async () => {
    const env = await makeEnv();
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => seen.push(m));
    await ApiTest.settle();
    const before = await env.list(KEYS);
    const res = await env.call("POST", KEYS, { serial: "AX-PRO-TEST-0100" });
    assert.status(res, 201, null, "ключ по номеру");
    const k = res.body;
    assert.eq([k.serial, k.domainIds, res.headers.etag], ["AX-PRO-TEST-0100", [], `"${k.version}"`], "номер, доменов нет, ETag");
    assert.ok(k.product && k.features.length && k.features.every((f) => f.used === 0 && f.domains.length === 0), "что сервер прочёл из ключа");
    assert.status(await env.call("POST", KEYS, { serial: "AX-PRO-TEST-0100" }), 409, "IDENTIFIER_TAKEN", "тот же номер");
    assert.status(await env.call("POST", KEYS, {}), 422, "VALIDATION_FAILED", "ни номера, ни файла");
    assert.status(await env.call("POST", KEYS, { serial: "X", fileId: "y" }), 422, "VALIDATION_FAILED", "и номер, и файл");
    assert.status(await env.call("POST", KEYS, { fileId: "нет-файла" }), 422, "VALIDATION_FAILED", "файла нет");
    // Домен с другого ключа и новый лимит — одним вызовом
    const old = before.find((x) => x.domainIds.length > 1);
    const moved = old.domainIds[old.domainIds.length - 1], f0 = k.features[0].code;
    assert.status(await env.call("PATCH", K(k.id), { domainIds: [moved] }), 428, "PRECONDITION_REQUIRED", "без If-Match");
    assert.status(await env.call("PATCH", K(k.id), { domainIds: [moved] }, { "If-Match": '"old"' }), 412, "VERSION_MISMATCH", "чужая версия");
    const bad = await env.call("PATCH", K(k.id), { domainIds: [moved], limits: [{ domainId: UNKNOWN_DOMAIN, feature: f0, limit: 1 }] }, v(k));
    assert.eq([bad.status, bad.body.field], [422, "limits.0"], "лимит не своему домену");
    assert.eq((await env.call("PATCH", K(k.id), { domainIds: [UNKNOWN_DOMAIN] }, v(k))).body.field, "domainIds.0", "нет домена");
    const k2 = await env.ok("PATCH", K(k.id), { domainIds: [moved], limits: [{ domainId: moved, feature: f0, limit: 5 }] }, v(k));
    assert.eq([k2.domainIds, k2.features[0].domains.map((d) => [d.domainId, d.limit])], [[moved], [[moved, 5]]], "домен и лимит");
    const was = await env.ok("GET", K(old.id));
    assert.ok(!was.domainIds.includes(moved) && was.version !== old.version, "прежний ключ отдал домен, версия новая");
    assert.ok(was.features.every((f) => f.domains.every((d) => d.domainId !== moved)), "в разбивке прежнего ключа домена нет");
    // Файл ключа: сервер забирает файл себе; ключ снят — файл снова временный, ключ можно вернуть тем же fileId
    if (ApiTest.can("uploadFile")) {
      const file = (await env.ok("POST", "/files?name=ключ.lic", new Blob(["KEY"], { type: "text/plain" }), { "Content-Type": "text/plain" }));
      const fk = (await env.call("POST", KEYS, { fileId: file.id }));
      assert.status(fk, 201, null, "ключ из файла");
      assert.eq(fk.body.fileId, file.id, "ключ называет файл");
      assert.status(await env.call("POST", KEYS, { fileId: file.id }), 409, "IDENTIFIER_TAKEN", "тот же файл второй раз");
      if (env.frozen) {
        await env.advance(Math.ceil((Date.parse(file.expiresAt) - env.now) / 1000) + 60);
        assert.status(await env.call("GET", K(fk.body.id)), 200, null, "срок файла прошёл, ключ на месте");
      }
      assert.status(await env.call("DELETE", K(fk.body.id), undefined, v(fk.body)), 204, null, "ключ из файла снят");
      assert.status(await env.call("POST", KEYS, { fileId: file.id }), 201, null, "вернуть ключ тем же файлом");
    }
    assert.status(await env.call("DELETE", K(k.id)), 428, "PRECONDITION_REQUIRED", "снять без If-Match");
    assert.status(await env.call("DELETE", K(k.id), undefined, v(k2)), 204, null, "ключ снят");
    assert.status(await env.call("GET", K(k.id)), 404, "NOT_FOUND", "ключа нет");
    assert.eq(await env.list(`/licenses?domainId=${moved}`), [], "домен остался без ключа");
    await ApiTest.settle();
    stop();
    const ev = seen.filter((m) => m.type === "license.changed");
    assert.ok(ev.some((m) => m.entityId === k.id && m.payload.reason === "added"), "событие: добавлен");
    assert.ok(ev.some((m) => m.entityId === old.id && m.payload.reason === "changed" && m.version), "событие: прежний ключ отдал домен");
    assert.ok(ev.some((m) => m.entityId === k.id && m.payload.reason === "removed" && !m.version), "событие: снят, без версии");
    if ((ApiTest.caps().features || []).includes("journalAudit")) {
      const audit = await env.list("/journal?limit=1000&category=audit");
      assert.ok(["createLicenseKey", "patchLicenseKey", "deleteLicenseKey"].every((op) => audit.some((j) => j.kind === `api.${op}`)), "журнал аудита: добавить, назначить, снять");
    }
  }, { needs: ["listLicenseKeys", "createLicenseKey", "getLicenseKey", "patchLicenseKey", "deleteLicenseKey", "listLicenses", "listUnits"] });

  // Пункт A32 отчёта о пробелах, запрос 135752Z и ответ владельца (контракт 0.60.0): файл запроса активации, редакция ключа, файл ключа
  test("Лицензии 0.60.0: файл запроса активации — с номером и без (бесплатная версия), пустой номер — 422, номер существующего ключа — 409; edition — строка", async () => {
    const env = await makeEnv();
    const keys = await env.list(KEYS);
    if (FX.licenseKeys && FX.licenseKeys.some((k) => k.edition)) assert.ok(keys.some((k) => typeof k.edition === "string"), "ключ набора с edition отдаёт её");
    keys.filter((k) => "edition" in k).forEach((k) => assert.ok(typeof k.edition === "string" && k.edition.length > 0, `${k.id}: edition — непустая строка`));
    const file = (b) => env.call("POST", "/licenses/activation-request", b);
    // Без номера — запрос бесплатной версии: его делает любая система с этой операцией
    const free = await file({});
    assert.status(free, 201, null, "без номера — запрос бесплатной версии");
    const f = free.body;
    assert.ok(f.id && f.name && f.type && f.size > 0 && !isNaN(Date.parse(f.expiresAt)), "файл: id, имя, тип, размер, срок");
    assert.ok(typeof f.url === "string" && f.url.length > 0, "ссылка на файл");
    // Выдуманный номер: система, которая сверяет номера, вправе ответить unknownSerial
    const withSerial = await file({ serial: "AX-PRO-ACT-0600" });
    if (withSerial.status === 201) assert.ok(withSerial.body.id !== f.id && withSerial.body.url, "файл по номеру — другой, со ссылкой");
    else {
      assert.status(withSerial, 422, "VALIDATION_FAILED", "номер, которого система не знает");
      assert.eq([withSerial.body.field, (withSerial.body.params || {}).reason], ["serial", "unknownSerial"], "поле и причина");
    }
    const empty = await file({ serial: " " });
    assert.status(empty, 422, "VALIDATION_FAILED", "пустой номер");
    assert.eq(empty.body.field, "serial", "поле — serial");
    if (keys.length) {
      const taken = await file({ serial: keys[0].serial });
      assert.status(taken, 409, "IDENTIFIER_TAKEN", "ключ с этим номером уже есть");
      assert.eq(taken.body.field, "serial", "поле — serial");
    }
  }, { needs: ["listLicenseKeys", "requestLicenseActivation"] });

  // Запрос mockup по документации Axxon One 3.0 (контракт 0.61.0): обычный запрос активации без номера — по домену;
  // бесплатная версия — edition: free, и в файле запроса, и через интернет без файла
  test("Лицензии 0.61.0: файл запроса активации — по домену без номера, бесплатная версия через edition; нет домена — 422, edition с номером — 422", async () => {
    const env = await makeEnv();
    const file = (b) => env.call("POST", "/licenses/activation-request", b);
    const byDomain = await file({ domainId: FX.domains[0].id });
    // Сервер домена без связи — файл не собрать: система вправе ответить 409 SERVER_OFFLINE
    if (byDomain.status === 201) assert.ok(byDomain.body.id && byDomain.body.url && byDomain.body.size > 0, "файл запроса домена: id, ссылка, размер");
    else {
      assert.status(byDomain, 409, "SERVER_OFFLINE", "сервер домена без связи");
      assert.eq(byDomain.body.field, "domainId", "поле — domainId");
    }
    const noDomain = await file({ domainId: UNKNOWN_DOMAIN });
    assert.status(noDomain, 422, "VALIDATION_FAILED", "домена нет");
    assert.eq(noDomain.body.field, "domainId", "поле — domainId");
    assert.status(await file({ edition: "free" }), 201, null, "запрос бесплатной версии — edition: free");
    const both = await file({ edition: "free", serial: "AX-PRO-ACT-0610" });
    assert.status(both, 422, "VALIDATION_FAILED", "бесплатная версия с номером");
    assert.eq(both.body.field, "edition", "поле — edition");
  }, { needs: ["requestLicenseActivation"] });

  test("Лицензии 0.61.0: бесплатная версия через интернет — POST /licenses/keys {edition: free} без номера и файла; два способа сразу — 422", async () => {
    const env = await makeEnv();
    const made = await env.call("POST", KEYS, { edition: "free" });
    assert.status(made, 201, null, "ключ бесплатной версии");
    assert.eq([made.body.edition, made.body.domainIds], ["free", []], "edition free, доменов нет");
    assert.ok(typeof made.body.serial === "string" && made.body.serial.length > 0, "номер ключа дал сервер");
    assert.status(await env.call("POST", KEYS, { edition: "free", serial: "AX-PRO-ACT-0611" }), 422, "VALIDATION_FAILED", "редакция и номер сразу");
    assert.status(await env.call("DELETE", K(made.body.id), undefined, { "If-Match": `"${made.body.version}"` }), 204, null, "ключ снят");
  }, { needs: ["listLicenseKeys", "createLicenseKey", "deleteLicenseKey"] });

  test("Лицензии 0.60.0: ссылка на файл ключа — url и срок; нет ключа — 404", async () => {
    const env = await makeEnv();
    const keys = await env.list(KEYS);
    assert.ok(keys.length > 0, "в наборе есть ключи");
    const link = await env.ok("GET", `${K(keys[0].id)}/file`);
    assert.ok(typeof link.url === "string" && link.url.length > 0, "ссылка");
    assert.ok(!isNaN(Date.parse(link.expiresAt)), "срок ссылки — дата");
    assert.status(await env.call("GET", `${K("lk-net-takogo")}/file`), 404, "NOT_FOUND", "нет ключа");
  }, { needs: ["listLicenseKeys", "getLicenseKeyFile"] });

  // Профиль vms.server/1 1.4 (пробелы A22–A25): версии и состояние сервера, журнал, сеть. Серверы берутся из системы, а не номерами набора
  const serverList = (env) => env.list("/units?kind=server");
  const liveServer = async (env) => (await serverList(env)).find((s) => s.status && s.status.link === "online" && (s.properties || {}).allocated !== false);
  const runCmd = (env, u, action, params) => env.call("POST", `${U(u.uid)}/actions/${action}`, { params: params || {} });

  test("Версии и состояние сервера (1.4): только чтение, состояние уточняет связь, свойства нельзя править", async () => {
    const env = await makeEnv();
    const list = await serverList(env);
    const props = ["version", "clientVersion", "driversPackVersion", "detectorPackVersion", "hostname", "state", "stateText"];
    const sch = (await env.ok("GET", "/kinds/server")).schema.properties;
    props.forEach((n) => assert.ok(sch[n] && sch[n].readOnly === true, `${n} — только чтение`));
    assert.eq(sch.state.enum, ["active", "starting", "stopped", "noLink"], "состояния");
    for (const s of list) {
      const p = s.properties;
      props.forEach((n) => assert.eq(typeof p[n], "string", `${s.name}: ${n} — строка`));
      assert.ok(sch.state.enum.includes(p.state), `${s.name}: состояние ${p.state} — из перечня`);
      if (s.status.link === "online") assert.ok(["active", "starting"].includes(p.state), `${s.name}: на связи — не noLink и не stopped`);
      else assert.ok(["noLink", "stopped"].includes(p.state), `${s.name}: без связи — noLink или stopped`);
    }
    assert.ok(new Set(list.map((s) => s.properties.hostname)).size > 1, "имя компьютера у каждого своё");
    const s = await liveServer(env);
    const res = await env.call("PATCH", U(s.uid), { properties: { version: "9.9.9" } }, v(s));
    assert.status(res, 422, "VALIDATION_FAILED", "версию правит только бэкенд");
    assert.eq(res.body.field, "/properties/version", "поле отказа");
    assert.status(await env.call("PATCH", U(s.uid), { properties: { state: "stopped" } }, v(s)), 422, "VALIDATION_FAILED", "состояние — только чтение");
  }, { needs: ["listUnits", "patchUnit", "prop:server.version", "prop:server.state"], layer: "profile:vms.server/1", since: "1.4" });

  test("Уровень журнала сервера (1.4): setLogLevel меняет уровень сейчас, не меняя уровень после перезапуска; clearLogs — удаление с вводом числа, запись в аудите", async () => {
    const env = await makeEnv();
    const kind = await env.ok("GET", "/kinds/server");
    const set = kind.actions.find((a) => a.id === "setLogLevel"), clear = kind.actions.find((a) => a.id === "clearLogs");
    assert.eq(set.params.properties.level.enum, ["TRACE", "DEBUG", "INFO", "WARN", "ERROR"], "setLogLevel: уровни");
    assert.eq([clear.confirm.typeCount, clear.execution], [true, "instant"], "clearLogs: подтверждение вводом числа файлов, итог сразу");
    ["logLevel", "logLevelBase", "logFiles", "logBytes", "logOldestAt"].forEach((n) => assert.ok(kind.schema.properties[n].readOnly === true, `${n} — только чтение`));
    const s0 = await liveServer(env);
    assert.ok(s0.properties.logFiles > 0 && s0.properties.logBytes > 0 && Date.parse(s0.properties.logOldestAt) < env.now, "у сервера есть журналы");
    assert.eq(s0.properties.logLevel, s0.properties.logLevelBase, "до команды уровень сейчас — базовый");
    let res = await runCmd(env, s0, "setLogLevel", { level: "DEBUG" });
    assert.status(res, 200, null, "setLogLevel");
    assert.eq(res.body.result, { level: "DEBUG" }, "result");
    const s1 = await env.ok("GET", U(s0.uid));
    assert.eq([s1.properties.logLevel, s1.properties.logLevelBase, s1.version !== s0.version], ["DEBUG", s0.properties.logLevelBase, true], "уровень сейчас сменился, после перезапуска — прежний; версия новая");
    res = await runCmd(env, s1, "setLogLevel", { level: "LOUD" });
    assert.status(res, 422, "VALIDATION_FAILED", "уровня LOUD нет");
    assert.eq(res.body.field, "/params/level", "поле отказа");
    assert.status(await env.call("PATCH", U(s1.uid), { properties: { logLevel: "ERROR" } }, v(s1)), 422, "VALIDATION_FAILED", "свойством уровень не меняют");
    // Очистка: сервер удаляет файлы; итог — сколько удалено
    res = await runCmd(env, s1, "clearLogs");
    assert.status(res, 200, null, "clearLogs");
    assert.eq([res.body.result.removed, res.body.result.freedBytes], [s0.properties.logFiles, s0.properties.logBytes], "result: сколько файлов и байт удалено");
    const s2 = await env.ok("GET", U(s0.uid));
    assert.eq([s2.properties.logFiles, s2.properties.logBytes, s2.properties.logOldestAt], [0, 0, null], "журналов нет");
    assert.eq(s2.properties.logLevel, "DEBUG", "очистка уровень не трогает");
    assert.eq((await runCmd(env, s2, "clearLogs")).body.result, { removed: 0, freedBytes: 0 }, "повторная очистка — 0");
    // Запись в журнале аудита (возможность journalAudit)
    if ((ApiTest.caps().features || []).includes("journalAudit")) {
      const audit = await env.list("/journal?limit=1000&category=audit");
      assert.ok(audit.some((j) => j.deviceId === s0.uid && j.fields && /\/actions\/clearLogs$/.test(j.fields.path)), "журнал аудита: очистка журналов сервера");
    }
    const off = (await serverList(env)).find((s) => s.status.link === "offline" && s.properties.allocated !== false);
    if (off) assert.status(await runCmd(env, off, "clearLogs"), 409, "DEVICE_OFFLINE", "сервер без связи: команда не дойдёт");
  }, { needs: ["listUnits", "patchUnit", "runUnitAction", "prop:server.logLevel"], layer: "profile:vms.server/1", since: "1.4" });

  test("Сеть сервера (1.4): интерфейс, размер диапазона портов, публичный IP — правка, null снимает, пределы", async () => {
    const env = await makeEnv();
    const s = await liveServer(env);
    const sch = (await env.ok("GET", "/kinds/server")).schema.properties;
    assert.eq([sch.portRangeSize.minimum, sch.portRangeSize.maximum, sch.portRangeSize.default, sch.networkInterfaces.readOnly], [1, 1000, 10, true], "схема: размер диапазона 1–1000, перечень интерфейсов — только чтение");
    assert.ok(s.properties.networkInterfaces.length > 0 && s.properties.networkInterfaces.every((n) => typeof n.name === "string"), "перечень интерфейсов компьютера");
    assert.eq(s.properties.portRangeSize, 10, "нет поля — 10");
    const nic = s.properties.networkInterfaces[s.properties.networkInterfaces.length - 1].name;
    const res = await env.call("PATCH", U(s.uid), { properties: { networkInterface: nic, portRangeSize: 25, publicIp: "203.0.113.7" } }, v(s));
    assert.status(res, 200, null, "PATCH сети");
    assert.eq([res.body.properties.networkInterface, res.body.properties.portRangeSize, res.body.properties.publicIp, res.body.properties.port], [nic, 25, "203.0.113.7", s.properties.port], "поля записаны, базовый порт — прежний");
    const cleared = await env.call("PATCH", U(s.uid), { properties: { networkInterface: null, publicIp: null, portRangeSize: null } }, v(res.body));
    assert.status(cleared, 200, null, "null снимает");
    assert.eq([cleared.body.properties.networkInterface ?? null, cleared.body.properties.publicIp ?? null, cleared.body.properties.portRangeSize], [null, null, 10], "интерфейс и IP сняты, диапазон — снова 10");
    for (const n of [0, 1001]) {
      const bad = await env.call("PATCH", U(s.uid), { properties: { portRangeSize: n } }, v(cleared.body));
      assert.status(bad, 422, "VALIDATION_FAILED", `размер диапазона ${n}`);
      assert.eq(bad.body.field, "/properties/portRangeSize", "поле отказа");
    }
    assert.status(await env.call("PATCH", U(s.uid), { properties: { networkInterfaces: [] } }, v(cleared.body)), 422, "VALIDATION_FAILED", "перечень интерфейсов — только чтение");
  }, { needs: ["listUnits", "patchUnit", "prop:server.portRangeSize"], layer: "profile:vms.server/1", since: "1.4" });

  // Пункт C19: счётчики лицензий по семействам детекторов — строки License с подписью, владельцы — детекторы семейства
  test("Лицензии детекторов (C19): семейства детекторов — свои строки с подписью; с domainId владельцы — детекторы этого семейства в домене", async () => {
    const env = await makeEnv();
    const FAM = { lpr: ["lpr"], videoAnalytics: ["linecross", "abandoned", "disappeared", "crowd"], privacyMasking: ["privacy"] };
    const sys = (await env.list("/licenses")).filter((l) => l.kind in FAM);
    if (ApiTest.fixtureName === "demo") assert.eq(sys.map((l) => l.kind).sort(), Object.keys(FAM).sort(), "в наборе demo — три семейства");
    assert.ok(sys.every((l) => l.label && l.label.text && Number.isInteger(l.used)), "у строки — подпись и счётчик");
    const doms = (await units(env, "kind=domain")).map((u) => u.uid);
    for (const dom of doms) {
      for (const l of (await env.list(`/licenses?domainId=${dom}`)).filter((x) => x.kind in FAM)) {
        assert.ok(l.owners.length <= l.ownersTotal, `${l.kind}: owners не больше ownersTotal`);
        for (const uid of l.owners) {
          const u = await env.ok("GET", U(uid));
          assert.ok(u.domainId === dom && FAM[l.kind].includes(u.properties.detectorKind), `${l.kind}: владелец — детектор семейства в домене`);
        }
      }
    }
  }, { needs: ["listLicenses", "getUnit", "kind:det"], layer: "profile:vms.detector/1", since: "1.11" });

  // Пункт A10 (профиль vms.ptz/1 1.4): строка лицензии Tag&Track Pro — занимают PTZ-камеры со включённым слежением
  test("Лицензия Tag&Track Pro (A10): строка tagTrackPro с подписью; с domainId владельцы — PTZ-камеры со слежением в домене", async () => {
    const env = await makeEnv();
    const row = (await env.list("/licenses")).find((l) => l.kind === "tagTrackPro");
    if (!row) return "система не объявила лицензию tagTrackPro";
    assert.ok(row.label && row.label.text && Number.isInteger(row.used), "подпись и счётчик");
    for (const dom of (await units(env, "kind=domain")).map((u) => u.uid)) {
      const l = (await env.list(`/licenses?domainId=${dom}`)).find((x) => x.kind === "tagTrackPro");
      if (!l) continue;
      for (const uid of l.owners) {
        const u = await env.ok("GET", U(uid));
        assert.ok(u.domainId === dom && u.properties.ptz && u.properties.tagTrack && u.properties.tagTrack.mode !== "off", "владелец — PTZ-камера домена со включённым слежением");
      }
    }
  }, { needs: ["listLicenses", "getUnit", "kind:camera"], layer: "profile:vms.ptz/1", since: "1.4" });

  // Пункт F110: лицензия на репликацию архивов — занимает камера с записью replica (основной или строкой extraArchives)
  test("Лицензия на репликацию (F110): строка archiveReplication с подписью; с domainId владельцы — камеры домена с записью replica, ownersTotal — как used", async () => {
    const env = await makeEnv();
    const row = (await env.list("/licenses")).find((l) => l.kind === "archiveReplication");
    if (!row) return "система не объявила лицензию archiveReplication";
    assert.ok(row.label && row.label.text && Number.isInteger(row.used), "подпись и счётчик");
    for (const dom of (await units(env, "kind=domain")).map((u) => u.uid)) {
      const l = (await env.list(`/licenses?domainId=${dom}`)).find((x) => x.kind === "archiveReplication");
      if (!l) continue;
      assert.eq(l.ownersTotal, l.used, "владельцев столько, сколько занято");
      for (const uid of l.owners) {
        const p = (await env.ok("GET", U(uid))).properties;
        assert.ok(p.recordMode === "replica" || (p.extraArchives || []).some((x) => x.recordMode === "replica"), "владелец — камера с записью replica");
      }
    }
  }, { needs: ["listLicenses", "getUnit", "kind:camera"], layer: "profile:vms.camera/1", since: "1.14" });

  /* Опции домена — свойства вида domain (0.46.0; профили vms.domain.storage/1 … vms.domain.export/1 1.0): PATCH /units/{uid} домена, группы x-ui-group.
     Пункты B16, B20, D53, F56, F352, F383 отчёта против Axxon One */
  const domPatch = async (env, properties) => {
    const u = await env.ok("GET", U(d1.id));
    return env.call("PATCH", U(d1.id), { properties }, v(u));
  };
  const optField = async (env, properties, field, reason) => {
    const res = await domPatch(env, properties);
    assert.status(res, 422, "VALIDATION_FAILED", JSON.stringify(properties));
    assert.eq(res.body.field, field, "поле");
    if (reason) assert.eq(res.body.params.reason, reason, "причина");
  };

  // С 0.52.0 AccessPolicy.privacyMask снято (устарело в 0.47.0): у каждого домена своё значение, политика его не знает
  test("Опции домена: маска приватности (профиль vms.domain.video/1) — privacyMask домена, по умолчанию mosaic; у каждого домена своё значение; вне перечня — 422", async () => {
    const env = await makeEnv();
    const prop = (await env.ok("GET", "/kinds")).items.find((k) => k.kind === "domain").schema.properties.privacyMask;
    assert.eq([prop.enum, prop.default], [["mosaic", "black"], "mosaic"], "перечень и умолчание");
    const before = {};
    for (const d of FX.domains) before[d.id] = (await env.ok("GET", U(d.id))).properties.privacyMask || "mosaic";
    const res = await domPatch(env, { privacyMask: "black" });
    assert.status(res, 200);
    assert.eq(res.body.properties.privacyMask, "black", "записано у домена");
    for (const d of FX.domains)
      if (d.id !== res.body.uid) assert.eq((await env.ok("GET", U(d.id))).properties.privacyMask || "mosaic", before[d.id], `домен ${d.name} — своё значение`);
    assert.status(await domPatch(env, { privacyMask: "blur" }), 422, "VALIDATION_FAILED", "вид вне перечня");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.video/1", since: "1.0" });

  test("Водяной знак домена (F335, профиль 1.2): status.observed.watermarkPresets — пять наборов с подписью и размерами; watermarkPreset — medium по умолчанию, значение вне перечня — 422; прежняя правка его не трогает", async () => {
    const env = await makeEnv();
    const schema = (await env.ok("GET", "/kinds/domain")).schema.properties.watermarkPreset;
    const dom = await env.ok("GET", U(d1.id)), presets = (dom.status.observed || {}).watermarkPresets;
    // Список необязателен: сервер без наборов его не отдаёт, консоль выбор прячет
    if (presets === undefined) ApiTest.skip("система не отдаёт watermarkPresets");
    assert.eq([presets.map((p) => p.id).sort(), schema.default], [schema.enum.slice().sort(), "medium"], "перечень — те же id, умолчание");
    assert.eq(presets.map((p) => [p.id, p.opacity, p.textHeightPx, p.verticalGapPx, p.horizontalGapPx, p.rotateDeg]), [
      ["smallDense", 0.3, 20, 40, 116, -30], ["smallSparse", 0.3, 24, 81, 85, -30], ["medium", 0.4, 36, 81, 19, -30], ["large", 0.3, 64, 80, 80, -30], ["largeBright", 0.6, 64, 50, 50, -30],
    ], "наборы Axxon One");
    assert.ok(presets.every((p) => p.label.text && p.label.key === schema["x-enum-labels"][p.id].key), "подпись набора — с тем же ключом, что у значения в схеме вида");
    // Встроенный сервер: список записан у одного домена набора, остальным его отдаёт хук — наборы те же
    if (env.builtin) for (const d of FX.domains) assert.eq((await env.ok("GET", U(d.id))).status.observed.watermarkPresets, presets, `домен ${d.name}`);
    assert.eq(dom.properties.watermarkPreset ?? "medium", "medium", "по умолчанию");
    const old = await domPatch(env, { privacyMask: "black" });
    assert.status(old, 200, undefined, "прежняя правка");
    assert.eq([old.body.properties.privacyMask, old.body.properties.watermarkPreset ?? "medium"], ["black", "medium"], "прежняя правка вид знака не трогает");
    const res = await domPatch(env, { watermarkPreset: "largeBright" });
    assert.status(res, 200);
    assert.eq([res.body.properties.watermarkPreset, res.body.properties.privacyMask, res.body.status.observed.watermarkPresets], ["largeBright", "black", presets], "записан только вид знака");
    await optField(env, { watermarkPreset: "huge" }, "/properties/watermarkPreset");
    assert.eq((await env.ok("GET", U(d1.id))).properties.watermarkPreset, "largeBright", "отказ ничего не записал");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.video/1", since: "1.2" });

  test("Закладки домена (vms.domain.bookmarks/1): наибольшая длина 1–60 часов, 2 по умолчанию; категории — id и название: добавить, переименовать, удалить; пустое и повторное название — 422", async () => {
    const env = await makeEnv(), at = (id) => `/properties/bookmarks/categories/${id}/name`;
    const [a, b] = ["0f0000ba-0000-4000-8000-000000000000", "0f0000bb-0000-4000-8000-000000000000"];
    const { maxHours } = (await env.ok("GET", "/kinds/domain")).schema.properties.bookmarks.properties;
    assert.eq([maxHours.minimum, maxHours.maximum, maxHours.default], [1, 60, 2], "пределы и умолчание");
    const own = async () => (await env.ok("GET", U(d1.id))).properties.bookmarks || {}, was = (await own()).categories || {};
    const put = (bookmarks) => domPatch(env, { bookmarks });
    assert.status(await put({ maxHours: 24 }), 200);
    for (const n of [0, 61]) await optField(env, { bookmarks: { maxHours: n } }, "/properties/bookmarks/maxHours");
    assert.status(await put({ categories: { [a]: { name: "Проба один" } } }), 200);
    assert.status(await put({ categories: { [b]: { name: "Проба два" } } }), 200, undefined, "вторая правка первую не стирает");
    assert.eq(await own(), { maxHours: 24, categories: Object.assign({}, was, { [a]: { name: "Проба один" }, [b]: { name: "Проба два" } }) }, "обе на месте, прежние тоже");
    const no = async (name, reason, what) => {
      const r = await put({ categories: { [b]: { name } } });
      assert.status(r, 422, "VALIDATION_FAILED", what);
      assert.eq([r.body.field, (r.body.params || {}).reason], [at(b), reason], what);
    };
    await no(" ПРОБА один ", "duplicate", "то же название без учёта регистра и пробелов");
    await no("   ", "blank", "название из пробелов");
    await no("", "blank", "пустое название");
    for (const value of [{ name: "Проба три" }, null]) await optField(env, { bookmarks: { categories: { constructor: value } } }, "/properties/bookmarks/categories/constructor", "badId");
    await optField(env, { bookmarks: { categories: { [b]: { name: "я".repeat(65) } } } }, at(b));
    assert.status(await put({ categories: { [a]: null, [b]: { name: "Проба один" } } }), 200, undefined, "название удалённой свободно");
    assert.eq((await own()).categories, Object.assign({}, was, { [b]: { name: "Проба один" } }), "удалена и переименована");
  }, { needs: ["getUnit", "patchUnit", "getKind"], layer: "profile:vms.domain.bookmarks/1", since: "1.0" });

  test("Закладки домена: операция удаляет категорию, откат возвращает её с тем же id", async () => {
    const env = await makeEnv(), id = "0f0000bc-0000-4000-8000-000000000000";
    const own = async () => ((await env.ok("GET", U(d1.id))).properties.bookmarks || {}).categories || {};
    assert.status(await domPatch(env, { bookmarks: { categories: { [id]: { name: "Проба отката" } } } }), 200);
    const { version } = await env.ok("GET", U(d1.id)), patch = { properties: { bookmarks: { categories: { [id]: null } } } };
    const op = await env.ok("POST", "/operations", { idempotencyKey: key(), items: [{ uid: d1.id, patch }], expectedVersions: { [d1.id]: version } });
    assert.eq((await env.finished(op.id)).failed, 0, "удалена операцией");
    assert.ok(!(id in (await own())), "категории нет");
    assert.eq((await env.finished((await env.ok("POST", `/operations/${op.id}/revert`, {})).id)).failed, 0, "откат прошёл");
    assert.eq((await own())[id], { name: "Проба отката" }, "вернулась с тем же id");
  }, { needs: ["getUnit", "patchUnit", "createOperation", "revertOperation"], layer: "profile:vms.domain.bookmarks/1", since: "1.0" });

  test("Закладки домена: в журнале по строке на категорию — названия, а не id; предел сняли — «—»", async () => {
    const env = await makeEnv(), [a, b] = ["0f0000bd-0000-4000-8000-000000000000", "0f0000be-0000-4000-8000-000000000000"];
    const last = async () => { const f = (await env.ok("GET", "/journal?limit=20")).items.find((e) => e.deviceId === d1.id && !e.kind.startsWith("api.")).fields; return (f.changes || [f.change]).map((c) => [c.before, c.after]); };
    assert.status(await domPatch(env, { bookmarks: { categories: { [a]: { name: "Проба один" }, [b]: { name: "Проба два" } } } }), 200);
    assert.eq(await last(), [["—", "Проба один"], ["—", "Проба два"]], "добавлены");
    assert.status(await domPatch(env, { bookmarks: { categories: { [a]: null, [b]: { name: "Проба три" } } } }), 200);
    assert.eq(await last(), [["Проба один", "—"], ["Проба два", "Проба три"]], "удалена и переименована");
    assert.status(await domPatch(env, { bookmarks: { maxHours: 3 } }), 200);
    assert.status(await domPatch(env, { bookmarks: { maxHours: null } }), 200);
    const [[was, now]] = await last();
    assert.ok(was.startsWith("3") && now === "—", `предел снят: ${was} → ${now}`);
  }, { needs: ["getUnit", "patchUnit", "listJournal", "feature:journalAuditObjects"], layer: "profile:vms.domain.bookmarks/1", since: "1.0" });

  test("Опции домена: прочитанные properties целиком принимаются обратно — 200, значения прежние", async () => {
    const env = await makeEnv();
    const { properties } = await env.ok("GET", U(d1.id));
    const res = await domPatch(env, properties);
    assert.status(res, 200);
    assert.eq(res.body.properties, properties, "свойства прежние");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.video/1", since: "1.0" });

  test("Опции домена: хранение данных (B16) — сроки, сетевая папка метаданных; пароль папки только на запись — secrets.keepMetaPassword; пределы — 422", async () => {
    const env = await makeEnv();
    const groups = (await env.ok("GET", "/kinds")).items.find((k) => k.kind === "domain").schema.properties;
    assert.eq(groups.keep["x-ui-group"].text, "Хранение данных", "группа раздела «Опции»");
    const res = await domPatch(env, { keep: { metaDays: 0, metaPath: "\\\\nas\\meta", metaUser: "svc", sysLogDays: 1000 }, keepMetaPassword: "Secret12" });
    assert.status(res, 200);
    assert.eq([res.body.properties.keep.metaDays, res.body.properties.keep.metaPath, res.body.properties.keep.metaUser, res.body.properties.keep.sysLogDays], [0, "\\\\nas\\meta", "svc", 1000], "значения записаны");
    assert.eq(["keepMetaPassword" in res.body.properties, (res.body.secrets || {}).keepMetaPassword], [false, true], "пароль — только признак");
    assert.eq(res.body.properties.keep.sysLogCleanHours, (await env.ok("GET", U(d1.id))).properties.keep.sysLogCleanHours, "правка сливается с прежним");
    for (const keep of [{ sysLogDays: -1 }, { metaDays: 1001 }, { sysLogCleanHours: 1001 }]) await optField(env, { keep }, `/properties/keep/${Object.keys(keep)[0]}`);
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.storage/1", since: "1.0" });

  test("Опции домена: обработка тревог (D53) — время на реакцию и на раскладке до 96 ч или «не задано» (null); тревога на весь домен — коды UnitKind.events, иначе 422", async () => {
    const env = await makeEnv();
    assert.status(await domPatch(env, { alarm: { reactMin: 5760, onLayoutMin: 0 } }), 200, undefined, "96 часов и 0");
    const none = await domPatch(env, { alarm: { reactMin: null, onLayoutMin: null } });
    assert.status(none, 200, undefined, "не задано");
    assert.eq([none.body.properties.alarm.reactMin, none.body.properties.alarm.onLayoutMin].map((x) => x == null), [true, true], "значения сняты");
    await optField(env, { alarm: { reactMin: 5761 } }, "/properties/alarm/reactMin");
    await optField(env, { alarm: { reactMin: 1 } }, "/properties/alarm/reactMin");
    await optField(env, { alarm: { onLayoutMin: 5761 } }, "/properties/alarm/onLayoutMin");
    const code = (await env.ok("GET", "/kinds")).items.flatMap((k) => (k.events || []).filter((e) => e.alarm !== false).map((e) => e.id))[0];
    const ok = await domPatch(env, { alarm: { domainEvents: [code], commentRequired: ["confirmed", "false"] } });
    assert.status(ok, 200);
    assert.eq([ok.body.properties.alarm.domainEvents, ok.body.properties.alarm.commentRequired], [[code], ["confirmed", "false"]], "записано");
    await optField(env, { alarm: { domainEvents: ["нет такого"] } }, "/properties/alarm/domainEvents");
    assert.status(await domPatch(env, { alarm: { commentRequired: ["maybe"] } }), 422, "VALIDATION_FAILED", "оценка вне списка");
  }, { needs: ["getUnit", "patchUnit", "listKinds"], layer: "profile:vms.domain.alarms/1", since: "1.0" });

  test("Опции домена: срок системного журнала 0 (F348, профиль 1.2) — записан как число; ниже 0 — 422", async () => {
    const env = await makeEnv();
    const res = await domPatch(env, { keep: { sysLogDays: 0 } });
    assert.status(res, 200);
    assert.eq(res.body.properties.keep.sysLogDays, 0, "0 записан");
    await optField(env, { keep: { sysLogDays: -1 } }, "/properties/keep/sysLogDays");
    assert.eq((await env.ok("GET", U(d1.id))).properties.keep.sysLogDays, 0, "отказ ничего не записал");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.storage/1", since: "1.2" });

  test("Опции домена: сроки тревоги (D53, профиль 1.1) — поле есть всегда, «не задано» — null, а не умолчание; откат возвращает прежнее", async () => {
    const env = await makeEnv();
    const terms = (u) => [u.properties.alarm.reactMin, u.properties.alarm.onLayoutMin];
    const first = await env.ok("GET", U(d1.id)), was = terms(first);
    const isTerm = (x) => x === null || Number.isInteger(x);
    assert.ok(was.every(isTerm), `число или null: ${JSON.stringify(was)}`);
    const none = await domPatch(env, { alarm: { reactMin: null } });
    assert.status(none, 200, undefined, "время на реакцию не задано");
    assert.eq(terms(none.body), [null, was[1]], "null записан, второй срок прежний");
    const other = await domPatch(env, { alarm: { commentRequired: ["false"] } });
    assert.status(other, 200);
    assert.eq(terms(await env.ok("GET", U(d1.id))), [null, was[1]], "правка другого поля группы null не стирает");
    const both = await domPatch(env, { alarm: { reactMin: 7, onLayoutMin: null } });
    assert.eq(terms(both.body), [7, null], "снова число; камера без срока");
    const zero = await domPatch(env, { alarm: { onLayoutMin: 0 } });
    assert.eq(terms(zero.body), [7, 0], "0 — это срок, а не «не задано»");
    // Другие домены правка не трогает
    for (const d of FX.domains) if (d.id !== d1.id) assert.ok(terms(await env.ok("GET", U(d.id))).every(isTerm), `домен ${d.name}: поля есть`);
    if (!ApiTest.can("revertOperation") || !ApiTest.can("listOperations")) return;
    // Откат по стопке: 0 → null, 7 → null, комментарий, null → прежнее число
    const undo = async () => {
      const { items } = await env.ok("GET", "/operations");
      const op = await env.finished((await env.ok("POST", `/operations/${items.find((o) => o.revertible).id}/revert`, {})).id);
      assert.eq(op.failed, 0, "шаг отменён");
      return terms(await env.ok("GET", U(d1.id)));
    };
    assert.eq(await undo(), [7, null], "отмена вернула «не задано»");
    assert.eq(await undo(), [null, was[1]], "отмена правки двух сроков");
    assert.eq(await undo(), [null, was[1]], "отмена правки другого поля сроки не трогает");
    assert.eq(await undo(), was, "отмена первой правки вернула прежние сроки");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.alarms/1", since: "1.1" });

  test("Опции домена: вовлечённость оператора в тревогу (профиль 1.2) — none, medium, max; умолчание medium; другое — 422; остальные поля группы и другие домены прежние", async () => {
    const env = await makeEnv();
    const alarm = async (id) => (await env.ok("GET", U(id))).properties.alarm;
    const field = (await env.ok("GET", "/kinds")).items.find((k) => k.kind === "domain").schema.properties.alarm.properties.engagement;
    assert.eq([field.enum, field.default], [["none", "medium", "max"], "medium"], "значения и умолчание в схеме вида");
    const { engagement: first = field.default, ...rest } = await alarm(d1.id), others = FX.domains.filter((d) => d.id !== d1.id);
    const before = await Promise.all(others.map((d) => alarm(d.id)));
    for (const level of ["none", "max", "medium"]) {
      const res = await domPatch(env, { alarm: { engagement: level } });
      assert.status(res, 200, undefined, level);
      const { engagement, ...now } = res.body.properties.alarm;
      assert.eq([engagement, now], [level, rest], `${level} записан, остальное прежнее`);
    }
    await optField(env, { alarm: { engagement: "high" } }, "/properties/alarm/engagement");
    assert.eq((await alarm(d1.id)).engagement, "medium", "отказ ничего не записал");
    assert.eq(await Promise.all(others.map((d) => alarm(d.id))), before, "другие домены прежние");
    if (!ApiTest.can("revertOperation") || !ApiTest.can("listOperations")) return;
    const undo = async () => {
      const { items } = await env.ok("GET", "/operations");
      assert.eq((await env.finished((await env.ok("POST", `/operations/${items.find((o) => o.revertible).id}/revert`, {})).id)).failed, 0, "шаг отменён");
      return (await alarm(d1.id)).engagement ?? field.default;
    };
    assert.eq([await undo(), await undo(), await undo()], ["max", "none", first], "отмена возвращает прежние уровни");
  }, { needs: ["getUnit", "patchUnit", "listKinds"], layer: "profile:vms.domain.alarms/1", since: "1.2" });

  test("Опции домена: проверка без записи (D53) — validateUnits и отклонённая правка объект не меняют, и прежнюю правку можно отменить", async () => {
    const env = await makeEnv();
    const alarm = async () => (await env.ok("GET", U(d1.id))).properties.alarm;
    assert.status(await domPatch(env, { alarm: { commentRequired: ["false"], reactMin: 20 } }), 200);
    const was = await alarm();
    assert.status(await domPatch(env, { alarm: null }), 200, undefined, "сроки сняты: действуют умолчания");
    const { items } = await env.ok("GET", "/operations"), { id } = items.find((o) => o.revertible);
    const check = await env.ok("POST", "/units/validate", { items: [{ uid: d1.id, patch: { properties: { alarm: { reactMin: 9 } } } }] });
    assert.eq(check.items[0].ok, true, "правка годится");
    assert.status(await domPatch(env, { alarm: { domainEvents: ["nope"] } }), 422, undefined, "правка отклонена");
    assert.eq((await env.finished((await env.ok("POST", `/operations/${id}/revert`, {})).id)).failed, 0, "отмена прошла");
    assert.eq(await alarm(), was, "значения прежние");
  }, { needs: ["getUnit", "patchUnit", "validateUnits", "listOperations", "revertOperation"], layer: "profile:vms.domain.alarms/1", since: "1.1" });

  test("Опции домена: PTZ (F56) и время (F352, F383) — бездействие 1 с–96 ч, кто управляет; NTP: включение, период 15–10 080 мин, IP-устройства; пределы — 422", async () => {
    const env = await makeEnv();
    const res = await domPatch(env, { ptz: { idleSec: 345600, showOwner: false }, ntp: { enabled: true, server: "time.local", intervalMin: 15, devices: true } });
    assert.status(res, 200);
    const { ptz, ntp } = res.body.properties;
    assert.eq([ptz.idleSec, ptz.showOwner, ntp.enabled, ntp.server, ntp.intervalMin, ntp.devices], [345600, false, true, "time.local", 15, true], "записано");
    assert.status(await domPatch(env, { ptz: { idleSec: 1 } }), 200, undefined, "одна секунда");
    await optField(env, { ptz: { idleSec: 0 } }, "/properties/ptz/idleSec");
    await optField(env, { ptz: { idleSec: 345601 } }, "/properties/ptz/idleSec");
    await optField(env, { ntp: { intervalMin: 14 } }, "/properties/ntp/intervalMin");
    await optField(env, { ntp: { intervalMin: 10081 } }, "/properties/ntp/intervalMin");
  }, { needs: ["getUnit", "patchUnit", "profile:vms.domain.time/1"], layer: "profile:vms.domain.ptz/1", since: "1.0" });

  test("Опции домена: время — правка одного поля ntp не трогает остальные", async () => {
    const env = await makeEnv();
    assert.status(await domPatch(env, { ntp: { server: "time.local", intervalMin: 60 } }), 200);
    const res = await domPatch(env, { ntp: { intervalMin: 120 } });
    assert.status(res, 200);
    assert.eq([res.body.properties.ntp.server, res.body.properties.ntp.intervalMin], ["time.local", 120], "изменился только интервал");
  }, { needs: ["getUnit", "patchUnit", "profile:vms.domain.time/1"], layer: "profile:vms.domain.time/1", since: "1.0" });

  test("Опции домена: PTZ (F56) — чувствительность джойстика 5–100, по умолчанию 50", async () => {
    const env = await makeEnv();
    assert.status(await domPatch(env, { ptz: { joystickSensitivity: 100 } }), 200, undefined, "верхний предел");
    assert.status(await domPatch(env, { ptz: { joystickSensitivity: 5 } }), 200, undefined, "нижний предел");
    await optField(env, { ptz: { joystickSensitivity: 4 } }, "/properties/ptz/joystickSensitivity");
    await optField(env, { ptz: { joystickSensitivity: 101 } }, "/properties/ptz/joystickSensitivity");
    const kind = await env.ok("GET", "/kinds/domain");
    assert.eq(kind.schema.properties.ptz.properties.joystickSensitivity.default, 50, "умолчание");
  }, { needs: ["getUnit", "patchUnit", "profile:vms.domain.ptz/1"], layer: "profile:vms.domain.ptz/1", since: "1.1" });

  test("Опции домена: карты — поставщик, масштабы по порядку (иначе 422 zoomOrder), центр; ключ API только на запись — secrets.mapApiKey", async () => {
    const env = await makeEnv();
    const res = await domPatch(env, { map: { provider: "google", zoomMin: 2, zoomDefault: 10, zoomMax: 18, center: { lat: 55.75, lon: 37.62 } }, mapApiKey: "KEY-1" });
    assert.status(res, 200);
    assert.eq([res.body.properties.map.provider, res.body.properties.map.center, "mapApiKey" in res.body.properties, (res.body.secrets || {}).mapApiKey], ["google", { lat: 55.75, lon: 37.62 }, false, true], "записано, ключ скрыт");
    await optField(env, { map: { zoomDefault: 1 } }, "/properties/map", "zoomOrder");
    await optField(env, { map: { zoomMax: 20 } }, "/properties/map/zoomMax");
    assert.status(await domPatch(env, { map: { provider: "bing" } }), 422, "VALIDATION_FAILED", "поставщик вне списка");
    const renamed = await env.call("PATCH", U(d1.id), { name: "Домен с картой" }, v(await env.ok("GET", U(d1.id))));
    assert.status(renamed, 200, undefined, "правка имени группу не проверяет");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.maps/1", since: "1.0" });

  /* Поставщики карт (vms.domain.maps/1 1.1): система объявляет только типы, которые умеет, — тесты берут их из схемы вида */
  const MAPS11 = { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.maps/1", since: "1.1" };
  const MAP_KEYS = { osm: ["mapOsmKey", "mapOsmDadataToken", "mapOsmDadataSecret"], google: ["mapGoogleKey"], yandex: ["mapYandexKey", "mapYandexGeocodeKey", "mapYandexSuggestKey"], "2gis": ["map2gisKey", "map2gisGeocodeKey"] };
  const mapTypes = async (env) => {
    const P = (await env.ok("GET", "/kinds")).items.find((k) => k.kind === "domain").schema.properties, types = P.mapProviders.properties;
    return { types, ids: Object.keys(types), keysOf: (id) => MAP_KEYS[id].filter((n) => P[n]) };
  };

  test("Опции домена: поставщики карт — добавить, настроить, удалить; остальных правка не трогает; прежние map и mapApiKey — сами по себе", async () => {
    const env = await makeEnv();
    const { ids } = await mapTypes(env);
    assert.status(await domPatch(env, { mapProviders: null, map: { provider: "osm" }, mapApiKey: "KEY-0" }), 200);
    const all = Object.fromEntries(ids.map((id) => [id, { name: `Карта ${id}` }]));
    let res = await domPatch(env, { mapProviders: all });
    assert.status(res, 200);
    assert.eq(res.body.properties.mapProviders, all, "записано");
    const [gone, ...rest] = ids;
    res = await domPatch(env, { mapProviders: { [gone]: null } });
    assert.status(res, 200);
    assert.eq(res.body.properties.mapProviders || {}, Object.fromEntries(rest.map((id) => [id, all[id]])), "удалён один, остальные прежние");
    assert.eq([res.body.properties.map, (res.body.secrets || {}).mapApiKey], [{ provider: "osm" }, true], "прежние поля не тронуты");
    for (const id of ["bing", "constructor"]) await optField(env, { mapProviders: { [id]: {} } }, `/properties/mapProviders/${id}`);
  }, MAPS11);

  test("Опции домена: поставщики карт — порядок масштабов у поставщика и у слоя, с умолчаниями схемы (422 zoomOrder); адреса, масштаб и центр — по схеме", async () => {
    const env = await makeEnv();
    const { types, ids } = await mapTypes(env);
    assert.status(await domPatch(env, { mapProviders: null }), 200);
    for (const id of ids) {
      const layers = (types[id].properties.layers || {}).properties;
      // Поля масштаба — у самого поставщика или у каждого его слоя
      for (const [part, P] of layers ? Object.entries(layers).map(([n, l]) => [n, l.properties]) : [[null, types[id].properties]]) {
        const at = `/properties/mapProviders/${id}${part ? `/layers/${part}` : ""}`, own = (value) => ({ mapProviders: { [id]: part ? { layers: { [part]: value } } : value } });
        await optField(env, own({ zoomMin: 5, zoomDefault: 4 }), at, "zoomOrder");
        await optField(env, own({ zoomMin: P.zoomDefault.default + 1 }), at, "zoomOrder");
        await optField(env, own({ zoomMax: P.zoomMax.maximum + 1 }), `${at}/zoomMax`);
        await optField(env, own({ center: { lat: 91, lon: 0 } }), `${at}/center/lat`);
        for (const n of ["tileUrl", "geocodingUrl", "suggestUrl"].filter((x) => P[x])) await optField(env, own({ [n]: "maps.local" }), `${at}/${n}`);
        if (P.tileUrl) await optField(env, own({ tileUrl: "https://tiles.local/{z}/{x}.png" }), `${at}/tileUrl`);
      }
    }
    assert.eq((await env.ok("GET", U(d1.id))).properties.mapProviders, undefined, "отказ ничего не записал");
  }, MAPS11);

  test("Опции домена: ключи поставщика карт — только на запись, в ответах и в журнале их нет; удалили поставщика — сервер стёр его ключи, чужие остались", async () => {
    const env = await makeEnv();
    const { ids, keysOf } = await mapTypes(env);
    const [first, second] = ids.filter((id) => keysOf(id).length);
    if (!second) ApiTest.skip("поставщиков с ключами меньше двух");
    const mine = keysOf(first), other = keysOf(second), flags = (u, names) => names.every((n) => (u.secrets || {})[n] === true), none = (u, names) => names.every((n) => !(u.secrets || {})[n]);
    const keys = Object.fromEntries([...mine, ...other].map((n) => [n, `SECRET-${n}`])), start = await env.ok("GET", U(d1.id));
    let res = await domPatch(env, { mapProviders: { [first]: {}, [second]: {} }, ...keys });
    assert.status(res, 200);
    assert.eq([flags(res.body, mine), flags(res.body, other)], [true, true], "ключи заданы");
    const texts = [JSON.stringify(res.body)];
    res = await domPatch(env, { mapProviders: { [first]: null }, [mine[0]]: "SECRET-late" });
    assert.status(res, 200);
    assert.eq([none(res.body, mine), flags(res.body, other)], [true, true], "ключи удалённого стёрты, даже присланный с удалением");
    res = await domPatch(env, { mapProviders: { [first]: {} } });
    assert.eq([none(res.body, mine), flags(res.body, other)], [true, true], "добавили снова — ключей нет");
    const stale = await env.call("PATCH", U(d1.id), { properties: { [mine[0]]: "SECRET-stale" } }, v(start));
    assert.status(stale, 412);
    texts.push(JSON.stringify(stale.body), JSON.stringify(await env.call("GET", "/journal?limit=200&category=audit")));
    assert.eq(texts.some((x) => x.includes("SECRET-")), false, "значений нет ни в ответе, ни в 412, ни в журнале");
  }, MAPS11);

  test("Опции домена: удалить поставщика карт операцией — ключи стёрты; «Отменить» возвращает поставщика, только если ключей не было", async () => {
    const env = await makeEnv();
    const { ids, keysOf } = await mapTypes(env);
    const id = ids.find((x) => keysOf(x).length);
    if (!id) ApiTest.skip("поставщика с ключом нет");
    const [key] = keysOf(id);
    const plan = async (properties) => {
      const u = await env.ok("GET", U(d1.id));
      const op = await env.ok("POST", "/operations", { idempotencyKey: ApiTest.key(), items: [{ uid: d1.id, patch: { properties } }], expectedVersions: { [d1.id]: u.version }, wait: true });
      assert.eq(op.items[0].state, "ok", "шаг выполнен");
      return op;
    };
    const undo = async (op) => { const r = await env.ok("POST", `/operations/${op.id}/revert`); return env.finished(r.id); };
    assert.status(await domPatch(env, { mapProviders: { ...Object.fromEntries(ids.map((x) => [x, null])) } }), 200);
    assert.status(await domPatch(env, { mapProviders: { [id]: { name: "Город" } } }), 200);
    // Без ключа: удаление отменяется целиком
    let back = await undo(await plan({ mapProviders: { [id]: null } }));
    assert.eq([back.items[0].state, (await env.ok("GET", U(d1.id))).properties.mapProviders], ["ok", { [id]: { name: "Город" } }], "вернулся");
    // С ключом: сервер ключа не отдаёт и не вернёт — отмены нет, состояние прежнее
    assert.status(await domPatch(env, { [key]: "SECRET-1" }), 200);
    const op = await plan({ mapProviders: { [id]: null } });
    let after = await env.ok("GET", U(d1.id));
    assert.eq([(after.properties.mapProviders || {})[id], (after.secrets || {})[key]], [undefined, undefined], "операция стирает ключ");
    back = await undo(op);
    after = await env.ok("GET", U(d1.id));
    assert.eq([back.items[0].state, back.items[0].code, (after.properties.mapProviders || {})[id]], ["fail", "NOT_SUPPORTED", undefined], "отмены нет");
  }, { needs: ["getUnit", "patchUnit", "createOperation", "revertOperation"], layer: "profile:vms.domain.maps/1", since: "1.1" });

  const MAPS12 = Object.assign({}, MAPS11, { since: "1.2" });
  test("Опции домена: OpenStreetMap — пустой адрес сервиса поиска или подсказок (обычный поиск) сервер принимает", async () => {
    const env = await makeEnv();
    const osm = ((await mapTypes(env)).types.osm || {}).properties || {}, names = ["geocodingUrl", "suggestUrl"].filter((n) => osm[n]);
    if (!names.length) ApiTest.skip("адресов поиска у osm нет");
    const empty = Object.fromEntries(names.map((n) => [n, ""]));
    const res = await domPatch(env, { mapProviders: { osm: empty } });
    assert.status(res, 200);
    assert.eq(Object.fromEntries(names.map((n) => [n, res.body.properties.mapProviders.osm[n]])), empty, "записано");
  }, MAPS12);

  test("Опции домена: система больше не объявляет поставщика карт — сервер его отдаёт, правка соседа проходит, снова добавить нельзя, null удаляет вместе с ключами", async () => {
    const gone = "yandex", old = { [gone]: { name: "Город" } };
    const env = await makeEnv({ fixturePatch: { units: FX.units.map((u) => (u.uid === d1.id ? Object.assign({}, u, { properties: Object.assign({}, u.properties, { mapProviders: old }), secrets: { mapYandexKey: true } }) : u)) } });
    assert.eq((await env.ok("GET", U(d1.id))).properties.mapProviders, old, "сохранённое видно");
    const { ids } = await mapTypes(env), [near] = ids;
    if (ids.includes(gone)) ApiTest.skip("система объявляет этого поставщика");
    let res = await domPatch(env, { mapProviders: { [near]: { name: "Сосед" } } });
    assert.status(res, 200);
    assert.eq(res.body.properties.mapProviders, Object.assign({ [near]: { name: "Сосед" } }, old), "правка соседа проходит");
    await optField(env, { mapProviders: { [gone]: { name: "Другой" } } }, `/properties/mapProviders/${gone}`);
    res = await domPatch(env, { mapProviders: { [gone]: null } });
    assert.status(res, 200);
    assert.eq([(res.body.properties.mapProviders || {})[gone], (res.body.secrets || {}).mapYandexKey], [undefined, undefined], "удалён вместе с ключом");
    await optField(env, { mapProviders: { [gone]: {} } }, `/properties/mapProviders/${gone}`);
  }, MAPS12);

  test("Опции домена: ключ карт, которого система больше не объявляет, — null стирает его и отдельно; записать новый нельзя; операцию, которая стёрла такой ключ, не отменить", async () => {
    const gone = "yandex", key = "mapYandexKey", other = "mapYandexSuggestKey";
    const env = await makeEnv({ fixturePatch: { units: FX.units.map((u) => (u.uid === d1.id ? Object.assign({}, u, { properties: Object.assign({}, u.properties, { mapProviders: { [gone]: { name: "Город" } } }), secrets: { [key]: true, [other]: true } }) : u)) } });
    if ((await mapTypes(env)).ids.includes(gone)) ApiTest.skip("система объявляет этого поставщика");
    await optField(env, { [key]: "SECRET-1" }, `/properties/${key}`);
    const res = await domPatch(env, { [key]: null });
    assert.status(res, 200);
    assert.eq([(res.body.secrets || {})[key], (res.body.secrets || {})[other]], [undefined, true], "стёрт только он");
    const u = await env.ok("GET", U(d1.id));
    const op = await env.ok("POST", "/operations", { idempotencyKey: ApiTest.key(), items: [{ uid: d1.id, patch: { properties: { mapProviders: { [gone]: null } } } }], expectedVersions: { [d1.id]: u.version }, wait: true });
    assert.eq(op.items[0].state, "ok", "операция удаляет поставщика");
    const back = await env.finished((await env.ok("POST", `/operations/${op.id}/revert`)).id), after = await env.ok("GET", U(d1.id));
    assert.eq([back.items[0].state, back.items[0].code, (after.properties.mapProviders || {})[gone], (after.secrets || {})[other]], ["fail", "NOT_SUPPORTED", undefined, undefined], "отмены нет: ключа сервер не вернёт");
  }, { needs: ["getUnit", "patchUnit", "createOperation", "revertOperation"], layer: "profile:vms.domain.maps/1", since: "1.2" });

  test("Опции домена: шаблон экспорта (B20) — ориентация, шрифт, цвет, водяной знак; область — 422 area; неизвестный файл фона — отказ", async () => {
    const env = await makeEnv();
    const res = await domPatch(env, { export: { orientation: "landscape", font: "Arial", fontSize: 36, color: "#1A2B3C", watermarkOpacity: 40, watermarkArea: { left: 10, top: 10, right: 90, bottom: 60 } } });
    assert.status(res, 200);
    assert.eq([res.body.properties.export.orientation, res.body.properties.export.fontSize, res.body.properties.export.color, res.body.properties.export.watermarkArea], ["landscape", 36, "#1A2B3C", { left: 10, top: 10, right: 90, bottom: 60 }], "записано");
    await optField(env, { export: { watermarkArea: { left: 50, top: 0, right: 50, bottom: 100 } } }, "/properties/export/watermarkArea", "area");
    await optField(env, { export: { fontSize: 5 } }, "/properties/export/fontSize");
    await optField(env, { export: { color: "red" } }, "/properties/export/color");
    await optField(env, { export: { backgroundFileId: "нет-такого" } }, "/properties/export/backgroundFileId");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.export/1", since: "1.0" });

  test("Опции домена: шаблон экспорта (B20) — файлы фона и водяного знака: id из POST /files, тип и срок проверяются", async () => {
    const env = await makeEnv();
    const png = await env.ok("POST", "/files?name=fon.png", new Blob(["PNG"], { type: "image/png" }), { "Content-Type": "image/png" });
    const txt = await env.ok("POST", "/files?name=fon.txt", new Blob(["TXT"], { type: "text/plain" }), { "Content-Type": "text/plain" });
    await optField(env, { export: { backgroundFileId: txt.id } }, "/properties/export/backgroundFileId", "fileType");
    const set = await domPatch(env, { export: { backgroundFileId: png.id, watermarkFileId: png.id } });
    assert.status(set, 200, undefined, "файлы PNG");
    assert.eq([set.body.properties.export.backgroundFileId, set.body.properties.export.watermarkFileId], [png.id, png.id], "домен называет файл");
    if (env.frozen) {
      await env.advance(Math.ceil((Date.parse(png.expiresAt) - env.now) / 1000) + 60);
      assert.status(await domPatch(env, { export: { backgroundFileId: png.id } }), 200, undefined, "срок прошёл, но сервер забрал файл себе");
      assert.status(await domPatch(env, { export: { watermarkFileId: txt.id } }), 410, "FILE_EXPIRED", "срок файла, который никто не забрал, вышел");
    }
  }, { needs: ["getUnit", "patchUnit", "uploadFile"], layer: "profile:vms.domain.export/1", since: "1.0" });

  test("Опции домена: шаблон экспорта (B20) — начертание шрифта и места трёх блоков PDF (комментарий, кадр, дата и время); блок с левой границей не меньше правой — 422 area", async () => {
    const env = await makeEnv();
    const blocks = { comment: { left: 0, top: 0, right: 100, bottom: 10 }, frame: { left: 0, top: 10, right: 100, bottom: 90 }, time: { left: 70, top: 90, right: 100, bottom: 100 } };
    const res = await domPatch(env, { export: { fontStyle: "boldItalic", blocks } });
    assert.status(res, 200);
    assert.eq([res.body.properties.export.fontStyle, res.body.properties.export.blocks.frame, res.body.properties.export.blocks.time], ["boldItalic", blocks.frame, blocks.time], "записано");
    await optField(env, { export: { blocks: { time: { left: 90, top: 90, right: 80, bottom: 100 } } } }, "/properties/export/blocks/time", "area");
    await optField(env, { export: { blocks: { frame: { left: 0, top: 0, right: 101, bottom: 50 } } } }, "/properties/export/blocks/frame/right");
    assert.status(await domPatch(env, { export: { blocks: { title: blocks.frame } } }), 422, "VALIDATION_FAILED", "блока «title» нет");
    assert.status(await domPatch(env, { export: { fontStyle: "underline" } }), 422, "VALIDATION_FAILED", "начертание вне списка");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.export/1", since: "1.0" });

  // С 1.1 (прототип 130): места блоков по умолчанию в схеме вида и шрифты сервера — status.observed.exportFonts домена
  test("Шаблон экспорта 1.1: умолчание мест блоков — три блока в схеме вида, каждый внутри страницы; шрифты сервера — список строк", async () => {
    const env = await makeEnv();
    const blocks = (await env.ok("GET", "/kinds/domain")).schema.properties.export.properties.blocks;
    assert.eq(Object.keys(blocks.default || {}).sort(), ["comment", "frame", "time"], "умолчание мест — три блока");
    for (const [id, b] of Object.entries(blocks.default))
      assert.ok(b.left >= 0 && b.top >= 0 && b.right <= 100 && b.bottom <= 100 && b.left < b.right && b.top < b.bottom, `блок ${id} внутри страницы`);
    // Поле необязательное: нет его — консоль даёт ввести имя шрифта текстом
    const fonts = ((await env.ok("GET", U(d1.id))).status.observed || {}).exportFonts;
    if (fonts !== undefined) assert.ok(Array.isArray(fonts) && fonts.every((f) => typeof f === "string" && f.length > 0), "шрифты сервера — список непустых строк");
  }, { needs: ["getUnit", "patchUnit"], layer: "profile:vms.domain.export/1", since: "1.1" });

  test("Шаблон экспорта 1.1: файл BMP годится для водяного знака", async () => {
    const env = await makeEnv();
    const bmp = await env.ok("POST", "/files?name=znak.bmp", new Blob(["BM"], { type: "image/bmp" }), { "Content-Type": "image/bmp" });
    assert.status(await domPatch(env, { export: { watermarkFileId: bmp.id } }), 200, undefined, "водяной знак BMP");
  }, { needs: ["getUnit", "patchUnit", "uploadFile"], layer: "profile:vms.domain.export/1", since: "1.1" });

  test("Файлы 0.63.0: ссылка на свой загруженный файл — url, срок, имя, тип, размер; неизвестный — 404; срок вышел — 410 FILE_EXPIRED", async () => {
    const env = await makeEnv();
    const png = await env.ok("POST", "/files?name=fon.png", new Blob(["PNG"], { type: "image/png" }), { "Content-Type": "image/png" });
    const res = await env.call("GET", `/files/${png.id}/link`);
    assert.status(res, 200);
    const link = res.body;
    assert.ok(typeof link.url === "string" && link.url.length > 0, "ссылка");
    assert.ok(!isNaN(Date.parse(link.expiresAt)), "срок ссылки — дата");
    assert.eq([link.name, link.type, link.size], ["fon.png", "image/png", png.size], "имя, тип и размер — как у файла");
    const h = res.headers || {}, cc = typeof h.get === "function" ? h.get("Cache-Control") : h["Cache-Control"] || h["cache-control"];
    assert.ok(/no-store/.test(cc || ""), "ссылку не кэшируют: Cache-Control: no-store");
    assert.status(await env.call("GET", "/files/net-takogo/link"), 404, "NOT_FOUND", "неизвестный файл");
    if (env.frozen) {
      await env.advance(Math.ceil((Date.parse(png.expiresAt) - env.now) / 1000) + 60);
      assert.status(await env.call("GET", `/files/${png.id}/link`), 410, "FILE_EXPIRED", "срок файла вышел");
    }
  }, { needs: ["uploadFile", "getFileLink"], layer: "mechanism" });

  test("Шаблон экспорта 1.1: файл фона, который забрал домен, ссылка отдаёт и после срока загрузки", async () => {
    const env = await makeEnv();
    const png = await env.ok("POST", "/files?name=fon.png", new Blob(["PNG"], { type: "image/png" }), { "Content-Type": "image/png" });
    assert.status(await domPatch(env, { export: { backgroundFileId: png.id } }), 200, undefined, "домен забрал файл фона");
    assert.status(await env.call("GET", `/files/${png.id}/link`), 200, undefined, "ссылка на файл домена");
    if (env.frozen) {
      await env.advance(Math.ceil((Date.parse(png.expiresAt) - env.now) / 1000) + 60);
      assert.status(await env.call("GET", `/files/${png.id}/link`), 200, undefined, "файл домена — срок не выходит");
    }
  }, { needs: ["uploadFile", "getFileLink", "getUnit", "patchUnit"], layer: "profile:vms.domain.export/1", since: "1.1" });

  test("Сервер: serialPorts.list (1.10) — имя подходит полю comPort", async () => {
    const env = await makeEnv();
    const srv = (await env.list("/units?kind=server")).find((x) => x.status && x.status.link === "online");
    if (!srv) ApiTest.skip("нет сервера на связи");
    const { result } = await env.ok("POST", `${U(srv.uid)}/actions/serialPorts.list`, { params: {} });
    assert.ok(Array.isArray(result.items) && result.items.every((x) => typeof x.name === "string" && x.name.length > 0 && x.name.length <= 64), "у порта есть имя до 64 знаков");
    assert.eq(new Set(result.items.map((x) => x.name)).size, result.items.length, "имена не повторяются");
  }, { needs: ["runUnitAction", "kind:server", "action:server/serialPorts.list"], layer: "profile:vms.server/1", since: "1.10" });

  // С профиля vms.server/1 1.7 (пробел F81): команда files.list — папки и файлы сервера так, как их видит служба сервера.
  // Дерево стенда — stand.serverFiles набора (D:\Video — 450 файлов, D:\Certs, D:\Secret без права читать, C:\AxxonSoft\POS),
  // тома и файлы нейросетей сервера; сетевые папки — те же, что у listFolders (\\nas09 — нет связи, пароль wrong — не принят)
  const filesNeeds = ["runUnitAction", "kind:server", "action:server/files.list"];
  // Сервер на связи, у которого есть папка D:\Video стенда
  async function filesServer(env) {
    const all = await env.list("/units?kind=server");
    for (const u of all.filter((x) => x.status && x.status.link === "online")) {
      const r = await env.call("POST", `${U(u.uid)}/actions/files.list`, { params: { path: "D:\\Video", limit: 1 } });
      if (r.status === 200) return u;
    }
    return null;
  }
  const filesCall = (env, uid, params) => env.call("POST", `${U(uid)}/actions/files.list`, { params });
  const filesOk = async (env, uid, params) => { const r = await filesCall(env, uid, params); assert.status(r, 200, null, `files.list ${JSON.stringify(params)}`); return r.body.result; };
  const filesBad = async (env, uid, params, status, code, field, reason, msg) => {
    const r = await filesCall(env, uid, params);
    assert.status(r, status, code, msg);
    assert.eq([r.body.field, (r.body.params || {}).reason], [field, reason], `${msg}: поле и причина`);
    return r;
  };
  const byName = (a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), "ru") || a.localeCompare(b);
  const ordered = (items) => { const rank = { drive: 0, folder: 1, file: 2 }; return items.every((x, i) => !i || rank[items[i - 1].type] < rank[x.type] || (rank[items[i - 1].type] === rank[x.type] && byName(items[i - 1].name, x.name) <= 0)); };

  test("Сервер: files.list (1.7) — корни с местом дисков, папка, порядок, место, отбор type, extensions и q; отказы пути format, notFound, notFolder, denied", async () => {
    const env = await makeEnv();
    const s = await filesServer(env);
    assert.ok(s, "в наборе есть сервер на связи с папкой D:\\Video стенда");
    const roots = await filesOk(env, s.uid, {});
    assert.eq([roots.path, roots.parentPath, roots.nextCursor], ["", null, null], "корни: путь пустой, выше ничего нет");
    const disks = (s.status.observed || {}).disks || [];
    for (const d of disks) {
      const r = roots.items.find((x) => x.name === d.disk);
      assert.ok(r && r.type === "drive" && r.path === `${d.disk}\\`, `диск ${d.disk} в корнях`);
      assert.eq(r.freeBytes, d.freeBytes, `место диска ${d.disk} — как status.observed.disks`);
    }
    assert.ok(roots.items.every((x) => x.type === "drive"), "в корнях только диски");
    const dRoot = await filesOk(env, s.uid, { path: "D:" });
    assert.eq([dRoot.path, dRoot.parentPath], ["D:\\", ""], "корень диска: D:\\, выше — корни");
    assert.ok(dRoot.space && dRoot.space.capacityBytes > 0 && dRoot.space.freeBytes >= 0, "место файловой системы папки");
    assert.ok(ordered(dRoot.items), "папки, затем файлы, по имени без учёта регистра");
    assert.eq((dRoot.items.find((x) => x.name === "Secret") || {}).access, "none", "папку D:\\Secret служба сервера не читает");
    const video = await filesOk(env, s.uid, { path: "d:/video/", limit: 5 });
    assert.eq([video.path, video.parentPath, video.total, video.items.length], ["D:\\Video", "D:\\", 450, 5], "регистр и косая черта не важны; путь — в записи сервера");
    assert.ok(video.items.every((x) => x.type === "file" && x.sizeBytes > 0 && x.modifiedAt && x.path === `D:\\Video\\${x.name}`), "файлы: размер, дата, полный путь");
    // Отбор
    const onlyFolders = await filesOk(env, s.uid, { path: "D:\\", type: "folder" });
    assert.ok(onlyFolders.items.length && onlyFolders.items.every((x) => x.type === "folder"), "type: folder — только папки");
    const certs = await filesOk(env, s.uid, { path: "D:\\Certs", type: "file" });
    assert.eq(certs.items.map((x) => x.name), ["fullchain.pem", "old.crt", "privkey.pem"], "type: file — только файлы, по имени");
    const pem = await filesOk(env, s.uid, { path: "D:\\Certs", extensions: [".PEM"] });
    assert.eq(pem.items.map((x) => x.name), ["fullchain.pem", "privkey.pem"], "extensions без учёта регистра");
    const pemD = await filesOk(env, s.uid, { path: "D:\\", extensions: [".pem"] });
    assert.ok(pemD.items.some((x) => x.type === "folder") && pemD.items.every((x) => x.type !== "file"), "папки идут всегда, файлов .pem в корне нет");
    const pos = await filesOk(env, s.uid, { path: "C:\\AxxonSoft\\POS", extensions: [".prl", ".txt"] });
    assert.eq(pos.items.map((x) => x.name), ["pos_kassa.prl", "pos_xml.txt"], "файлы парсера кассы");
    const q = await filesOk(env, s.uid, { path: "D:\\Video", q: "CAM_04" });
    assert.eq([q.total, q.items.every((x) => x.name.toLowerCase().includes("cam_04"))], [10, true], "q — часть имени без учёта регистра");
    // Файлы нейросетей — те же, что у neural.listModels
    const models = await env.call("POST", `${U(s.uid)}/actions/neural.listModels`, { params: {} });
    if (models.status === 200 && models.body.result.items.length) {
      const m = models.body.result.items[0], dir = m.path.slice(0, m.path.lastIndexOf("/"));
      const ann = await filesOk(env, s.uid, { path: dir, extensions: [".ann"] });
      assert.eq(ann.items.filter((x) => x.type === "file").map((x) => x.path).sort(), models.body.result.items.map((x) => x.path).sort(), "папка моделей — файлы neural.listModels");
    }
    // Отказы пути
    await filesBad(env, s.uid, { path: "abc" }, 422, "VALIDATION_FAILED", "/params/path", "format", "не путь");
    await filesBad(env, s.uid, { path: "D:\\Nope" }, 422, "VALIDATION_FAILED", "/params/path", "notFound", "папки нет");
    await filesBad(env, s.uid, { path: "Z:\\" }, 422, "VALIDATION_FAILED", "/params/path", "notFound", "диска нет");
    await filesBad(env, s.uid, { path: "D:\\Certs\\old.crt" }, 422, "VALIDATION_FAILED", "/params/path", "notFolder", "это файл");
    await filesBad(env, s.uid, { path: "D:\\Secret" }, 422, "VALIDATION_FAILED", "/params/path", "denied", "нет права читать");
    await filesBad(env, s.uid, { path: "D:\\", extensions: ["pem"] }, 422, "VALIDATION_FAILED", "/params/extensions", "format", "окончание без точки");
    assert.status(await filesCall(env, s.uid, { path: "D:\\", limit: 1001 }), 422, "VALIDATION_FAILED", "limit больше 1000");
  }, { needs: filesNeeds, layer: "profile:vms.server/1", since: "1.7" });

  test("Сервер: files.list (1.7) — страницы по cursor без повторов и пропусков; курсор другой папки, другого отбора и испорченный — 422 INVALID_CURSOR", async () => {
    const env = await makeEnv();
    const s = await filesServer(env);
    assert.ok(s, "в наборе есть сервер на связи с папкой D:\\Video стенда");
    const names = [];
    let page = await filesOk(env, s.uid, { path: "D:\\Video" }), pages = 1;
    assert.eq([page.items.length, page.total], [200, 450], "по умолчанию — 200 строк");
    names.push(...page.items.map((x) => x.name));
    while (page.nextCursor) {
      page = await filesOk(env, s.uid, { path: "D:\\Video", cursor: page.nextCursor });
      names.push(...page.items.map((x) => x.name));
      pages++;
    }
    assert.eq([pages, names.length, new Set(names).size], [3, 450, 450], "три страницы, без повторов");
    assert.eq(names, names.slice().sort(byName), "порядок по имени через все страницы");
    const first = await filesOk(env, s.uid, { path: "D:\\Video", limit: 10 });
    await filesBad(env, s.uid, { path: "D:\\Certs", cursor: first.nextCursor }, 422, "INVALID_CURSOR", "/params/cursor", undefined, "курсор другой папки");
    await filesBad(env, s.uid, { path: "D:\\Video", q: "cam_1", cursor: first.nextCursor }, 422, "INVALID_CURSOR", "/params/cursor", undefined, "курсор с другим отбором");
    await filesBad(env, s.uid, { path: "D:\\Video", cursor: "не-курсор" }, 422, "INVALID_CURSOR", "/params/cursor", undefined, "испорченный курсор");
    const next = await filesOk(env, s.uid, { path: "D:\\Video", limit: 10, cursor: first.nextCursor });
    assert.eq(next.items[0].name, names[10], "та же папка и отбор — следующая страница");
  }, { needs: filesNeeds, layer: "profile:vms.server/1", since: "1.7" });

  test("Сервер: files.list (1.7) — сетевые папки как у listFolders, неверный пароль — CONNECTION_FAILED auth, нет связи — unreachable; пароль не в ответе и не в журнале; сервер без связи, команда у чужого вида", async () => {
    const env = await makeEnv();
    const s = await filesServer(env);
    assert.ok(s, "в наборе есть сервер на связи с папкой D:\\Video стенда");
    const PASS = "pw-files-MARKER-7731";
    const shares = await filesOk(env, s.uid, { path: "\\\\nas01", login: "svc", password: PASS });
    assert.eq([shares.path, shares.parentPath], ["\\\\nas01", ""], "сервер сети: его общие папки");
    assert.ok(["backup", "public", "vms", "exp"].every((n) => shares.items.some((x) => x.name === n && x.type === "folder")), "общие папки и папка exp");
    if (ApiTest.can("runKindAction") && ApiTest.can("action:archive.network/listFolders")) {
      // Одно правило записи с listFolders: путь — как в запросе (VMS), имена ниже — как у сервера сети
      for (const disk of ["\\\\nas01\\vms", "\\\\NAS01\\VMS\\"]) {
        const lf = await env.ok("POST", "/kinds/archive.network/actions/listFolders", { params: { disk, login: "svc" } });
        const fl = await filesOk(env, s.uid, { path: disk, login: "svc", password: PASS });
        assert.eq(fl.items.map((x) => x.path), lf.result.items.map((x) => x.path), `те же папки и та же запись пути, что у listFolders: ${disk}`);
        assert.eq(fl.path, disk.replace(/\\+$/, ""), `путь папки — как в запросе: ${disk}`);
      }
    }
    assert.ok(!("space" in shares) && "space" in (await filesOk(env, s.uid, { path: "\\\\nas01\\vms" })), "у одного имени сервера сети места нет, у общей папки — есть");
    const slash = await filesOk(env, s.uid, { path: "//nas01/vms/" });
    assert.eq([slash.path, slash.parentPath], ["//nas01/vms", "//nas01"], "запись //сервер/папка сохраняется, без косой черты в конце");
    await filesBad(env, s.uid, { path: "\\\\nas01\\vms", login: "svc", password: "wrong" }, 422, "CONNECTION_FAILED", "/params/password", "auth", "неверный пароль");
    await filesBad(env, s.uid, { path: "\\\\nas09\\share", login: "svc", password: PASS }, 422, "CONNECTION_FAILED", "/params/path", "unreachable", "нет связи с сервером сети");
    await filesBad(env, s.uid, { path: "\\\\nas01\\nope", login: "svc", password: PASS }, 422, "VALIDATION_FAILED", "/params/path", "notFound", "нет такой общей папки");
    // У местного пути login и password сервер не берёт
    assert.status(await filesCall(env, s.uid, { path: "D:\\", login: "svc", password: "wrong" }), 200, null, "местный путь: пароль не судится");
    // Пароль не хранится, не отдаётся, не пишется в журнал
    const leak = (x, where) => assert.ok(!JSON.stringify(x).includes(PASS), `пароля нет: ${where}`);
    leak(shares, "ответ команды");
    leak(await env.ok("GET", "/journal?limit=200"), "GET /journal");
    leak(await env.ok("GET", U(s.uid)), "GET /units/{uid}");
    const desc = (await env.ok("GET", "/kinds/server")).actions.find((a) => a.id === "files.list");
    assert.eq([desc.params.properties.password.writeOnly, (desc.right || {}).level, desc.scope, desc.direct], [true, "admin", ["unit"], true], "описание: пароль writeOnly, право admin, команда объекта, только прямым вызовом");
    // direct: шагом операции нельзя — операция хранила бы пароль и повторяла бы его в retry-failed
    if (ApiTest.can("createOperation")) {
      const step = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid: s.uid, action: "files.list", params: { path: "\\\\nas01\\vms", login: "svc", password: PASS } }], expectedVersions: {} });
      assert.status(step, 422, "NOT_SUPPORTED", "files.list шагом операции");
      assert.eq([step.body.field, step.body.params.reason], ["/items/0/action", "direct"], "поле и причина: direct");
    }
    if (ApiTest.can("listOperations")) leak(await env.ok("GET", "/operations?limit=50"), "GET /operations");
    // Сервер без связи — как любая команда объекта; у вида без команды — 404
    const off = (await env.list("/units?kind=server")).find((u) => u.status && u.status.link === "offline");
    if (off) assert.status(await filesCall(env, off.uid, {}), 409, "DEVICE_OFFLINE", "сервер без связи");
    const cam = (await env.list("/units?kind=camera"))[0];
    if (cam) assert.status(await filesCall(env, cam.uid, {}), 404, "NOT_FOUND", "у камеры команды files.list нет");
  }, { needs: filesNeeds, layer: "profile:vms.server/1", since: "1.7" });

  /* ===== Подключение домена к облаку (vms.cloud/1, пробелы F346, F347) ===== */

  // Настоящего облака у тестов нет. Исход попытки у встроенного сервера задают слова стенда: reject и internal в токене, хост
  // *.invalid и хост drop.* (BACKEND.md, «Подключение домена к облаку»). Тесты, которым нужен исход, идут только на нём (cloudStand)
  const CLOUD = { needs: ["runUnitAction"], layer: "profile:vms.cloud/1" };
  const cloudStand = (env) => { if (!env.builtin) ApiTest.skip("исход подключения к облаку задают слова стенда"); };
  const cloudAct = (env, uid, action, params) => env.call("POST", `${U(uid)}/actions/${action}`, { params: params || {} });
  const bind = (env, uid, params) => cloudAct(env, uid, "cloud.bind", Object.assign({ token: "token-ok" }, params));
  const unbind = (env, uid) => cloudAct(env, uid, "cloud.unbind");
  const cloudOf = async (env, uid) => (await env.ok("GET", U(uid))).status.observed.cloud;
  const cloudBad = (res, field, keyword, msg) => {
    assert.status(res, 422, "VALIDATION_FAILED", msg);
    assert.eq([res.body.field, res.body.params.keyword], [field, keyword], `${msg}: поле и слово схемы`);
  };
  const cloudIn = (env, uid, state) => env.until(async () => { const c = await cloudOf(env, uid); return c.state === state && c; }, `состояние ${state}`);
  // Домен на связи, не подключённый к облаку: из набора, иначе — отключить подключённый
  const cloudDomain = async (env) => {
    const all = (await env.list(`/units?implements=${encodeURIComponent("vms.cloud/1")}`)).filter((u) => u.status.link !== "offline" && u.status.observed.cloud);
    const free = all.find((u) => u.status.observed.cloud.state === "disconnected");
    if (free) return free.uid;
    const linked = all.find((u) => u.status.observed.cloud.state === "connected") || ApiTest.skip("нет домена на связи с известным состоянием облака");
    assert.status(await unbind(env, linked.uid), 200, null, "отключить домен набора");
    await cloudIn(env, linked.uid, "disconnected");
    return linked.uid;
  };
  // Что поток сказал о домене: поля событий domain.cloudChanged и число entity.changed с payload.status. Сообщения приходят не сразу
  const cloudHeard = (uid) => {
    const seen = [], stop = ApiTest.subscribeForTest((m) => m.entityId === uid && seen.push(m), [uid]);
    return {
      stop, seen,
      told: async () => (await ApiTest.settle(), seen).filter((m) => m.type === "journal.event" && m.payload.kind === "domain.cloudChanged").map((m) => m.payload.fields),
      changed: async () => (await ApiTest.settle(), seen).filter((m) => m.type === "entity.changed" && (m.payload || {}).status === true).length,
    };
  };

  test("Облако: описание — команды direct и instant, секреты writeOnly, событие не тревога и не триггер правила; состояние каждого домена по схеме", async () => {
    const env = await makeEnv();
    for (const k of (await env.list("/kinds")).filter((x) => (x.implements || []).includes("vms.cloud/1"))) {
      const act = (id) => (k.actions || []).find((a) => a.id === id) || {};
      for (const id of ["cloud.bind", "cloud.unbind"]) assert.eq([act(id).direct, act(id).execution, !!act(id).ruleAction], [true, "instant", false], `${k.kind}: ${id}`);
      const p = act("cloud.bind").params.properties;
      assert.eq([p.token.writeOnly, p.proxy.properties.password.writeOnly], [true, true], "токен и пароль прокси — writeOnly");
      const ev = (k.events || []).find((e) => e.id === "domain.cloudChanged") || {};
      assert.eq([ev.rule, ev.alarm], [false, false], "событие: не триггер, не тревога");
      const field = k.statusSchema.properties.cloud;
      assert.ok(field["x-label"].text && /^https?:/.test(field.properties.cloudUrl.default), "имя облака и адрес по умолчанию — в схеме вида");
      const states = [];
      for (const u of await env.list(`/units?kind=${encodeURIComponent(k.kind)}`)) {
        const c = u.status.observed.cloud;
        if (!c) continue;
        assert.eq(ConsolemContract.validate(field, c, "/cloud", { dir: "read" }), [], u.name);
        assert.ok(c.state === "disconnected" || !c.errorCode, `${u.name}: errorCode — только у disconnected`);
        states.push(c.state);
      }
      if (env.builtin && ["demo", "intellect-x"].includes(ApiTest.fixtureName)) assert.eq(states.slice().sort(), ["connected", "connected", "connectionLost", "disconnected"], "состояния доменов набора");
    }
  }, { needs: ["listKinds", "listUnits"], layer: "profile:vms.cloud/1" });

  test("Облако: подключить — сразу connecting, по часам connected; адрес и прокси сохранены; событие и entity.changed; отключить — disconnecting, disconnected, настройки остались", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const uid = await cloudDomain(env), was = await env.ok("GET", U(uid)), heard = cloudHeard(uid);
    try {
      const proxy = { type: "socks5", address: "proxy.local:1080", user: "svc", password: "p1" }, shown = { type: "socks5", address: "proxy.local:1080", user: "svc", hasPassword: true };
      const res = await bind(env, uid, { cloudUrl: "https://cloud.local/api", proxy });
      assert.status(res, 200, null, "подключить");
      assert.eq(res.body.result, { state: "connecting" }, "итог команды");
      const mid = res.body.unit.status.observed.cloud;
      assert.eq([mid.state, mid.cloudUrl, mid.proxy, mid.errorCode], ["connecting", "https://cloud.local/api", shown, undefined], "объект в ответе");
      assert.eq([await heard.told(), await heard.changed()], [[], 1], "о connecting — только entity.changed");
      const on = await cloudIn(env, uid, "connected");
      assert.eq([on.cloudUrl, on.proxy], ["https://cloud.local/api", shown], "настройки сохранены");
      assert.ok(Date.parse(on.since) > Date.parse(mid.since), "since — новое");
      assert.eq([await heard.told(), await heard.changed()], [[{ state: "connected" }], 2], "о connected — событие и entity.changed");
      assert.eq((await env.ok("GET", U(uid))).version, was.version, "состояние версию не меняет");
      const off = await unbind(env, uid);
      assert.status(off, 200, null, "отключить");
      assert.eq(off.body.result, { state: "disconnecting" }, "итог отключения");
      const end = await cloudIn(env, uid, "disconnected");
      assert.eq([end.cloudUrl, end.proxy, end.errorCode], ["https://cloud.local/api", shown, undefined], "адрес и прокси остались, причины отказа нет");
      assert.eq([(await heard.told()).map((f) => f.state), await heard.changed()], [["connected", "disconnected"], 4], "событие об отключении — одно");
      // Уже отключён: ничего не меняется
      const again = await unbind(env, uid);
      assert.status(again, 200, null, "отключить ещё раз");
      assert.eq([again.body.result, await cloudOf(env, uid), await heard.changed()], [{ state: "disconnected" }, end, 4], "состояние прежнее, событий нет");
      const rows = (await env.list("/journal?kind=domain.cloudChanged")).filter((e) => e.deviceId === uid);
      assert.eq(rows.slice(0, 2).map((e) => e.fields.state), ["disconnected", "connected"], "событие — в журнале");
    } finally { heard.stop(); }
  }, CLOUD);

  test("Облако: отказы — tokenRejected, configError, unreachable (облако и прокси): снова disconnected, адрес остаётся; новая попытка снимает причину", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const uid = await cloudDomain(env), heard = cloudHeard(uid);
    const CASES = [
      [{ token: "x-reject-x", cloudUrl: "https://one.local" }, "tokenRejected"], [{ token: "x-internal-x" }, "configError"],
      [{ cloudUrl: "http://cloud.invalid:8443/x" }, "unreachable"], [{ cloudUrl: "https://two.local", proxy: { type: "http", address: "proxy.invalid:3128" } }, "unreachable"],
    ];
    try {
      for (const [params, code] of CASES) {
        const res = await bind(env, uid, params);
        assert.status(res, 200, null, `попытка: ${code}`);
        assert.eq([res.body.unit.status.observed.cloud.state, res.body.unit.status.observed.cloud.errorCode], ["connecting", undefined], "причина прежнего отказа снята");
        const c = await cloudIn(env, uid, "disconnected");
        assert.eq(c.errorCode, code, "причина");
        if (params.cloudUrl) assert.eq(c.cloudUrl, params.cloudUrl, "адрес сохранён и после отказа");
      }
      assert.eq(await heard.told(), CASES.map(([, errorCode]) => ({ state: "disconnected", errorCode })), "событие с причиной на каждый отказ");
    } finally { heard.stop(); }
    assert.eq((await cloudOf(env, uid)).proxy, { type: "http", address: "proxy.invalid:3128" }, "прокси без пароля — без признака");
  }, CLOUD);

  test("Облако: связь пропала — connectionLost; подключён или идёт переход — 409 BUSY с причиной; отмена во время подключения — сразу disconnected", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const uid = await cloudDomain(env), heard = cloudHeard(uid);
    const busy = async (reason) => {
      const res = await bind(env, uid);
      assert.status(res, 409, "BUSY", reason);
      assert.eq(res.body.params, { targetId: uid, reason }, "причина");
    };
    try {
      assert.status(await bind(env, uid, { cloudUrl: "https://drop.local" }), 200);
      await busy("inProgress");
      await cloudIn(env, uid, "connected");
      await busy("alreadyBound");
      await cloudIn(env, uid, "connectionLost");
      await busy("alreadyBound");
      assert.eq((await heard.told()).map((f) => f.state), ["connected", "connectionLost"], "события");
      assert.eq((await unbind(env, uid)).body.result, { state: "disconnecting" }, "отключить домен без связи с облаком");
      await busy("inProgress");
      await cloudIn(env, uid, "disconnected");
      assert.status(await bind(env, uid, { cloudUrl: "https://cloud.local" }), 200);
      assert.eq((await unbind(env, uid)).body.result, { state: "disconnected" }, "отмена попытки");
      if (env.frozen) await env.advance(30);
      assert.eq((await cloudOf(env, uid)).state, "disconnected", "отменённая попытка не подключает домен позже");
      assert.eq((await heard.told()).map((f) => f.state), ["connected", "connectionLost", "disconnected", "disconnected"], "события");
    } finally { heard.stop(); }
  }, CLOUD);

  test("Облако: параметры — токен, адрес облака и прокси проверяются до попытки: 422 с полем, состояние прежнее", async () => {
    const env = await makeEnv();
    const uid = await cloudDomain(env), was = await cloudOf(env, uid);
    // Управляющие знаки и знаки направления письма: на экране они прячут или переставляют часть адреса
    const ODD = ["\u0000", "\u001f", "\u007f", "\u200e", "\u200f", "\u202a", "\u202e", "\u2066", "\u2069"];
    for (const [params, field, keyword] of [
      [{ token: " \n " }, "/params/token", "pattern"], [{ token: "t".repeat(4097) }, "/params/token", "maxLength"], [{ token: undefined }, "/params/token", "required"],
      ...["ftp://cloud.local", "cloud.local", "https://user:pass@cloud.local", "https://cloud.local/?token=1", "https://cloud.local/#x", "https://cloud .local", "https://", "https://cloud.local:70000", "https://cloud.local\\@evil.local"].map((cloudUrl) => [{ cloudUrl }, "/params/cloudUrl", "pattern"]),
      [{ proxy: {} }, "/params/proxy/type", "required"], [{ proxy: { type: "ftp", address: "a" } }, "/params/proxy/type", "enum"], [{ proxy: { type: "http" } }, "/params/proxy/address", "required"],
      ...["http://10.0.0.1:3128", "u:p@10.0.0.1", "10.0.0.1:0", "10.0.0.1:65536", "10.0 .0.1", ""].map((address) => [{ proxy: { type: "http", address } }, "/params/proxy/address", "pattern"]),
      ...ODD.flatMap((ch) => [[{ cloudUrl: `https://a${ch}b` }, "/params/cloudUrl", "pattern"], [{ cloudUrl: `https://a.local/x${ch}` }, "/params/cloudUrl", "pattern"],
        [{ proxy: { type: "http", address: `a${ch}` } }, "/params/proxy/address", "pattern"], [{ proxy: { type: "http", address: "a", user: `svc${ch}` } }, "/params/proxy/user", "pattern"]]),
      [{ extra: 1 }, "/params/extra", "additionalProperties"],
    ]) cloudBad(await bind(env, uid, params), field, keyword, JSON.stringify(params).slice(0, 80));
    const empty = await bind(env, uid, { token: "" });
    assert.status(empty, 422, "VALIDATION_FAILED", "пустой токен");
    assert.eq(empty.body.field, "/params/token", "пустой токен: поле");
    cloudBad(await cloudAct(env, uid, "cloud.unbind", { force: true }), "/params/force", "additionalProperties", "у отключения параметров нет");
    assert.eq(await cloudOf(env, uid), was, "состояние прежнее");
    if (!env.builtin) return;
    for (const params of [{ cloudUrl: "http://10.0.0.5:8080/api@x" }, { cloudUrl: "https://[fd00::1]:8443" }, { proxy: { type: "https", address: "[fd00::2]:65535" } }, { proxy: { type: "socks5", address: "proxy.local" } }]) {
      assert.status(await bind(env, uid, params), 200, null, JSON.stringify(params));
      await unbind(env, uid);
    }
  }, CLOUD);

  test("Облако: пароль прокси — действует при прежнем прокси; другой адрес, имя или тип без пароля — 422 x-bound-to; пустая строка и none снимают его", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const uid = await cloudDomain(env), base = { type: "http", address: "proxy.local:3128", user: "svc" };
    // Попытка и её отмена: прокси сохраняется до попытки
    const save = async (proxy) => {
      const res = await bind(env, uid, proxy === undefined ? {} : { proxy });
      assert.status(res, 200, null, JSON.stringify(proxy));
      await unbind(env, uid);
      return res.body.unit.status.observed.cloud.proxy;
    };
    const kept = Object.assign({ hasPassword: true }, base);
    assert.eq(await save(Object.assign({ password: "p1" }, base)), kept, "пароль задан");
    assert.eq(await save(undefined), kept, "прокси не прислан — сохранённый");
    assert.eq(await save(base), kept, "тот же прокси без пароля — сохранённый пароль");
    for (const [change, field] of [[{ address: "other.local:3128" }, "address"], [{ user: "root" }, "user"], [{ user: undefined }, "user"], [{ type: "socks5" }, "type"]]) {
      const res = await bind(env, uid, { cloudUrl: "https://other.local", proxy: Object.assign({}, base, change) });
      cloudBad(res, "/params/proxy/password", "x-bound-to", `сменился ${field}`);
      assert.eq(res.body.params.field, field, "какое поле сменилось");
    }
    const same = await cloudOf(env, uid);
    assert.eq([same.state, same.proxy, same.cloudUrl === "https://other.local"], ["disconnected", kept, false], "отказ ничего не сохранил");
    assert.eq(await save({ type: "http", address: "other.local:3128", user: "svc", password: "" }), { type: "http", address: "other.local:3128", user: "svc" }, "пустая строка — без пароля");
    assert.eq(await save(base), base, "пароля больше нет: новый адрес его не требует");
    assert.eq(await save(Object.assign({ password: "p2" }, base)), kept, "пароль задан снова");
    assert.ok(["none", undefined].includes(((await save({ type: "none" })) || {}).type), "без прокси");
    assert.eq(await save(base), base, "none стёр пароль: тот же прокси — без него");
  }, CLOUD);

  test("Облако: право — функция SETTINGS_SETUP, как у свойств домена: без неё 403 раньше проверки параметров и связи, и Unit.denied называет обе команды; с ней команда идёт; домен без связи — 409 DEVICE_OFFLINE", async () => {
    const boss = await makeEnv();
    const off = (await boss.list(`/units?implements=${encodeURIComponent("vms.cloud/1")}`)).find((u) => u.status.link === "offline");
    if (off) for (const act of [bind, unbind]) assert.status(await act(boss, off.uid), 409, "DEVICE_OFFLINE", "домен без связи");
    // denied необязательно: система без него тест проходит. Встроенный сервер его отдаёт
    const deniedCloud = (u) => (u.denied || []).filter((d) => /^action:cloud\./.test(d.ability)).sort((a, b) => (a.ability < b.ability ? -1 : 1));
    assert.eq((await boss.ok("GET", U(await cloudDomain(boss)))).denied, undefined, "администратору ничего не запрещено");
    const A = FX.access, plain = new Set(A.roles.filter((r) => !r.global.unr).map((r) => r.id));
    const user = A.users.find((u) => u.enabled && u.roleIds.length && u.roleIds.every((id) => plain.has(id)) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some((id) => !plain.has(id))));
    if (!user) ApiTest.skip("в наборе нет человека без неограниченной роли");
    for (const [feat, allowed] of [["DEVICES_SETUP", false], ["SETTINGS_SETUP", true]]) {
      const roles = A.roles.map((r) => (r.global.unr ? r : Object.assign({}, r, { global: Object.assign({}, r.global, { feat: ["WEB_UI_LOGIN", feat] }) })));
      const env = await makeEnv({ fixturePatch: { access: { roles } } });
      const uid = await cloudDomain(env), was = await cloudOf(env, uid);
      await env.ok("POST", "/test/act-as", { login: user.login });
      const seen = await env.ok("GET", U(uid));
      if (env.builtin || seen.denied) assert.eq(deniedCloud(seen), allowed ? [] : ["cloud.bind", "cloud.unbind"].map((id) => ({ ability: `action:${id}`, feature: "SETTINGS_SETUP" })), `${feat}: denied`);
      // Право судят первым: роль без функции не узнаёт ни о параметрах, ни о связи
      if (!allowed) for (const [where, res] of [["пустой токен", await bind(env, uid, { token: "" })], ["лишний параметр", await cloudAct(env, uid, "cloud.unbind", { force: true })], ...(off ? [["домен без связи", await bind(env, off.uid)]] : [])]) {
        assert.status(res, 403, "PERMISSION_DENIED", where);
        assert.eq(res.body.params, { feature: "SETTINGS_SETUP" }, where);
      }
      for (const act of [unbind, bind]) {
        const res = await act(env, uid);
        if (allowed) { assert.status(res, 200, null, feat); continue; }
        assert.status(res, 403, "PERMISSION_DENIED", feat);
        assert.eq(res.body.params, { feature: "SETTINGS_SETUP" }, "какой функции нет");
      }
      if (!allowed) assert.eq(await cloudOf(env, uid), was, "состояние прежнее");
    }
  }, { needs: ["runUnitAction", "testActAs"], layer: "profile:vms.cloud/1" });

  test("Облако: команда — не шаг операции и не шаг правила; событие — не триггер включённого правила", async () => {
    const env = await makeEnv();
    const uid = await cloudDomain(env), SECRET = "token-MARKER-step", texts = [];
    if (ApiTest.can("createOperation")) {
      const step = await env.call("POST", "/operations", { idempotencyKey: key(), items: [{ uid, action: "cloud.bind", params: { token: SECRET } }], expectedVersions: {} });
      assert.status(step, 422, "NOT_SUPPORTED", "шагом операции");
      assert.eq([step.body.field, step.body.params.reason], ["/items/0/action", "direct"], "поле и причина");
      texts.push(step.body);
      if (ApiTest.can("listOperations")) texts.push(await env.ok("GET", "/operations?limit=50"));
    }
    if (ApiTest.can("createRule")) {
      const target = { include: [{ uid }], exclude: [], gone: [], fromEvent: false };
      const rule = (over) => Object.assign({ name: "Облако по правилу", enabled: false, logOnly: false, logOnlySince: null, start: "manual", runMode: "manual", operatorMenu: false, ratePerMinute: 6,
        windowSec: 0, runAt: null, repeat: "skip", triggers: [], conditions: [], owner: "admin", purpose: "", serverId: null, runAsRoleId: null, allowChain: true, steps: [] }, over);
      const byStep = await env.call("POST", "/rules", rule({ steps: [{ type: "unitAction", action: "cloud.bind", target, params: { token: SECRET } }] }));
      assert.status(byStep, 422, "NOT_SUPPORTED", "шагом правила, и выключенного");
      assert.eq(byStep.body.params.reason, "direct", "причина");
      texts.push(byStep.body, await env.list("/rules"));
    }
    assert.ok(!JSON.stringify(texts).includes(SECRET), "токена нет ни в отказах, ни в списках");
    assert.eq((await cloudOf(env, uid)).state, "disconnected", "домен не подключён");
  }, CLOUD);

  test("Облако: журнал действий — кто подключил и отключил домен: адрес облака и прокси, без имени пользователя прокси", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const uid = await cloudDomain(env), t = env.now;
    const rows = async () => (await env.list("/journal?category=audit&kind=domain.set")).filter((e) => e.deviceId === uid && Date.parse(e.at) >= t && /облак/.test(e.text));
    const before = (await rows()).length;
    assert.status(await bind(env, uid, { cloudUrl: "https://cloud.local", proxy: { type: "http", address: "proxy.local:3128", user: "svc-MARKER" } }), 200);
    await cloudIn(env, uid, "connected");
    assert.status(await unbind(env, uid), 200);
    await cloudIn(env, uid, "disconnected");
    await unbind(env, uid);
    const got = await rows(), login = FX.access.users.find((u) => u.id === FX.me.userId).login;
    assert.eq(got.length - before, 2, "две записи: повторное отключение ничего не меняло");
    assert.ok(/отключение от облака/.test(got[0].text) && /подключение к облаку/.test(got[1].text), "что сделали");
    got.slice(0, 2).forEach((e) => {
      assert.eq(e.actor, login, "автор");
      assert.ok(e.text.includes("https://cloud.local") && e.text.includes("http proxy.local:3128"), "адрес облака и прокси");
      assert.ok(!JSON.stringify(e).includes("svc-MARKER"), "имени пользователя прокси нет");
    });
    // Длинный адрес облака не вытесняет прокси
    assert.status(await bind(env, uid, { cloudUrl: `https://c.local/${"a".repeat(300)}`, proxy: { type: "http", address: "proxy.local:3128" } }), 200);
    const long = (await rows())[0].text;
    assert.ok(long.includes("https://c.local/aaa") && long.includes("a…") && long.includes("http proxy.local:3128"), `длинный адрес сокращён, прокси назван: ${long}`);
  }, { needs: ["runUnitAction", "feature:journalAuditObjects"], layer: "profile:vms.cloud/1" });

  test("Облако: домен потерял связь во время подключения — состояние последнее известное; связь вернулась — connected, затем и остальное", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const uid = await cloudDomain(env), link = (online) => env.ok("POST", "/test/events", { type: "domain.link", domainId: uid, online });
    assert.status(await bind(env, uid, { cloudUrl: "https://drop.local" }), 200);
    const was = await cloudOf(env, uid), heard = cloudHeard(uid);
    try {
      await link(false);
      await env.wait(10);
      assert.eq([(await env.ok("GET", U(uid))).status.link, await cloudOf(env, uid), await heard.told()], ["offline", was, []], "связи нет: состояние прежнее, событий нет");
      await link(true);
      await cloudIn(env, uid, "connected");
      await cloudIn(env, uid, "connectionLost");
      assert.eq((await heard.told()).map((f) => f.state), ["connected", "connectionLost"], "события — по порядку, каждое один раз");
    } finally { heard.stop(); }
  }, { needs: ["runUnitAction", "testEvent"], layer: "profile:vms.cloud/1" });

  test("Облако: новый домен — не подключён; удалили домен во время подключения — событий о нём больше нет", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const d = await made(env, { kind: "domain", name: "Домен для облака", properties: {} });
    assert.eq(d.status.observed.cloud.state, "disconnected", "новый домен");
    assert.status(await bind(env, d.uid), 200);
    assert.status(await env.call("DELETE", U(d.uid), undefined, v(await env.ok("GET", U(d.uid)))), 204, null, "удалён");
    const heard = cloudHeard(d.uid);
    try {
      await env.wait(5);
      await ApiTest.settle();
      assert.eq(heard.seen, [], "о нём сервер молчит");
    } finally { heard.stop(); }
  }, { needs: ["runUnitAction", "createUnits", "deleteUnit", "cap:domain:create", "cap:domain:delete"], layer: "profile:vms.cloud/1" });

  test("Облако: токена и пароля прокси нет ни в ответах и отказах, ни в событиях, ни в журнале, ни в операциях", async () => {
    const env = await makeEnv();
    cloudStand(env);
    const uid = await cloudDomain(env), TOKEN = "tok-MARKER-51c7", PASS = "pw-MARKER-88e2";
    const said = [], stop = ApiTest.subscribeForTest((m) => said.push(m), [uid]);
    const texts = [], keep = (where, x) => texts.push([where, JSON.stringify(x)]);
    const proxy = { type: "http", address: "proxy.local:3128", user: "svc", password: PASS };
    const read = async (when) => {
      keep(`${when}: объект`, await env.call("GET", U(uid)));
      keep(`${when}: список доменов`, await env.list("/units?kind=domain"));
      keep(`${when}: журнал`, await env.pages("/journal?limit=1000"));
      if (ApiTest.can("listOperations")) keep(`${when}: операции`, await env.pages("/operations"));
    };
    const call = async (where, params, status, more) => {
      const res = await env.call("POST", `${U(uid)}/actions/cloud.bind`, Object.assign({ params }, more));
      assert.status(res, status, null, where);
      keep(where, res);
    };
    try {
      // Отказы проверки: негодно само значение секрета или соседнее поле
      await call("токен длиннее предела", { token: TOKEN.repeat(400), proxy }, 422);
      await call("токен не строка", { token: [TOKEN], proxy }, 422);
      await call("пароль длиннее предела", { token: TOKEN, proxy: Object.assign({}, proxy, { password: PASS.repeat(30) }) }, 422);
      await call("пароль не строка", { token: TOKEN, proxy: Object.assign({}, proxy, { password: { value: PASS } }) }, 422);
      await call("негодный адрес облака", { token: TOKEN, cloudUrl: "ftp://x", proxy }, 422);
      // Отказ облака, затем успех; повтор с тем же ключом и с другим телом
      await call("отказ облака", { token: `${TOKEN}-reject`, proxy }, 200);
      await cloudIn(env, uid, "disconnected");
      await read("после отказа");
      const idempotencyKey = key();
      await call("успех", { token: ` ${TOKEN} `, proxy }, 200, { idempotencyKey });
      await call("повтор ключа", { token: ` ${TOKEN} `, proxy }, 200, { idempotencyKey });
      await call("ключ с другим телом", { token: `${TOKEN}-2`, proxy }, 422, { idempotencyKey });
      await call("уже идёт", { token: TOKEN, proxy }, 409);
      await cloudIn(env, uid, "connected");
      await call("уже подключён", { token: TOKEN, proxy }, 409);
      keep("отключение", await unbind(env, uid));
      await cloudIn(env, uid, "disconnected");
      await call("прокси сменился", { token: TOKEN, proxy: { type: "http", address: "other.local" } }, 422);
      await read("в конце");
      await ApiTest.settle();
    } finally { stop(); }
    assert.ok(said.length > 0, "поток шёл");
    keep("поток", said);
    assert.eq(texts.filter(([, x]) => x.includes("MARKER")).map(([where]) => where), [], "секретов нет");
  }, CLOUD);

  ApiTest.loaded("api-domains.js");
})();
