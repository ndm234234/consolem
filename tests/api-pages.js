/* Тесты API: страницы и дерево по запросу. Общее правило страницы на каждом перечне, фильтры /units, краткий объект,
   дерево, папки, поток с наблюдением, итог домена, предел выбора. */
(() => {
  ApiTest.fileLayer("mechanism");
  const { test, makeEnv, assert, FX, FOLDER } = ApiTest;
  const did = FX.domains[0].id;
  const noServer = ({ serverId, ...d }) => d;
  const q = (path, params) => path + (path.includes("?") ? "&" : "?") + new URLSearchParams(params).toString();
  // Перечень → как читается. У каждого из таблицы предложения: limit, cursor, порядок не меняется, чужой курсор отвергается
  const LISTS = [
    ["/units"], ["/units?kind=folder"], ["/units?kind=archive.network"], ["/units?kind=volume"], ["/journal"], ["/operations"],
    ["/access/users"], ["/access/groups", "listAccessGroups"], ["/access/history"], ["/access/cell-history"],
    ["/archive-watches", "listArchiveWatches"], ["/archive-scans", "listArchiveScans"],
  ];
  async function allPages(env, path, limit) {
    const got = [];
    let cursor = null;
    let guard = 0;
    do {
      const res = await env.ok("GET", q(path, Object.assign({ limit }, cursor ? { cursor } : {})));
      assert.ok(res.items.length <= limit, `${path}: не больше limit`);
      got.push(...res.items);
      cursor = res.nextCursor || null;
      assert.ok(++guard < 2000, `${path}: страницы кончаются`);
    } while (cursor);
    return got;
  }

  test("Страницы: каждый перечень из таблицы — limit, cursor, обход целиком, чужой и просроченный курсор", async () => {
    const env = await makeEnv();
    for (const [path, op] of LISTS) {
      if (op && !ApiTest.can(op)) continue;
      const whole = await allPages(env, path, 1000);
      const small = await allPages(env, path, 3);
      const key = (x) => x.id || x.uid || x.objectId;
      assert.eq(small.map(key), whole.map(key), `${path}: мелкие страницы дают то же и в том же порядке`);
      const first = await env.ok("GET", q(path, { limit: 1 }));
      if (whole.length > 1) {
        assert.ok(first.nextCursor, `${path}: есть продолжение`);
        assert.status(await env.call("GET", q(path, { limit: 1, cursor: "чужой" })), 422, "INVALID_CURSOR", `${path}: чужой курсор`);
        const other = await env.ok("GET", q(LISTS.find(([p]) => p !== path)[0], { limit: 1 }));
        if (other.nextCursor) assert.status(await env.call("GET", q(path, { limit: 1, cursor: other.nextCursor })), 422, "INVALID_CURSOR", `${path}: курсор другого перечня`);
      } else assert.ok(!first.nextCursor, `${path}: конец — без nextCursor`);
      assert.status(await env.call("GET", q(path, { limit: 0 })), 422, "VALIDATION_FAILED", `${path}: limit 0`);
      assert.status(await env.call("GET", q(path, { limit: 1001 })), 422, "VALIDATION_FAILED", `${path}: limit 1001`);
    }
  });

  test("Страницы: курсор живёт круг вида, просроченный — 422 INVALID_CURSOR", async () => {
    const env = await makeEnv();
    const first = await env.ok("GET", "/units?limit=1");
    await env.advance(21 * 60);
    assert.status(await env.call("GET", q("/units", { limit: 1, cursor: first.nextCursor })), 422, "INVALID_CURSOR");
  }, { needs: ["clock"] });

  test("Страницы: вставка не сдвигает, строки не теряются и не повторяются", async () => {
    const env = await makeEnv();
    const a = await env.ok("GET", "/units?kind=folder&limit=2");
    const made = await env.ok("POST", "/units", { idempotencyKey: ApiTest.key(), items: [{ kind: "folder", name: "Новая", domainId: did, properties: {} }] });
    assert.eq(made.failed, [], "папка создана");
    const rest = await env.pages(q("/units?kind=folder", { limit: 3, cursor: a.nextCursor }));
    const ids = a.items.concat(rest).map((f) => f.uid);
    assert.eq(new Set(ids).size, ids.length, "без повторов");
    assert.ok(FX.folders.every((f) => ids.includes(f.id)), "ни одна не потеряна");
  }, { needs: ["kind:camera"] });

  test("Страницы: отбор только по implements — по индексу вида, страницы полные, порядок прежний; kind — проход, как type у /devices", async () => {
    const env = await makeEnv();
    for (const filter of ["implements=vms.camera/1", `implements=vms.camera/1,${FOLDER}`, `implements=vms.camera/1&domainId=${did}`]) {
      const whole = await env.pages(`/units?${filter}&limit=1000`);
      assert.ok(whole.length > 6, `${filter}: строк больше страницы`);
      const sizes = [];
      const walked = [];
      let cursor = null;
      do {
        const page = await env.ok("GET", q("/units?" + filter, Object.assign({ limit: 4 }, cursor ? { cursor } : {})));
        sizes.push(page.items.length);
        page.items.forEach((u) => walked.push(u.uid));
        cursor = page.nextCursor || null;
      } while (cursor);
      assert.eq(walked, whole.map((u) => u.uid), `${filter}: обход курсором равен порядку без разбивки`);
      assert.eq(new Set(walked).size, walked.length, `${filter}: без повторов`);
      assert.ok(sizes.slice(0, -1).every((n) => n === 4) && sizes[sizes.length - 1] >= 1, `${filter}: страницы полные до конца (${sizes.join(",")})`);
    }
    // kind= — как type у /devices в базе: ограниченный проход в порядке разделов. Встроенный сервер дописывает страницу до
    // limit или бюджета времени (api/README.md, «Страницы ограниченного прохода»): на demo все камеры — первой страницей.
    // Бэкенд вправе отдать её короче, с nextCursor
    const all = await env.pages("/units?implements=vms.camera/1&limit=1000");
    const first = await env.ok("GET", "/units?kind=camera&limit=200");
    if (!ApiTest.external) assert.ok(all.length < 200 && first.items.length === all.length && !first.nextCursor, `kind=camera: первая страница дописана до конца (${first.items.length} из ${all.length})`);
    assert.eq(first.items.map((u) => u.uid), all.slice(0, first.items.length).map((u) => u.uid), "kind=camera: те же строки в том же порядке, что по индексу");
    assert.eq((await env.pages("/units?kind=camera&limit=200")).map((u) => u.uid), all.map((u) => u.uid), "kind=camera: обход курсором находит всё");
    // kind= вместе с domainId — по индексу вида: страница полная, хранилище на месте, порядок прежний
    const arch = await env.ok("GET", `/units?kind=archive.incidents&domainId=${did}&limit=1`);
    const archAll = await env.pages(`/units?implements=vms.archive/1&domainId=${did}&limit=1000`);
    const wantA = archAll.filter((u) => u.kind === "archive.incidents").map((u) => u.uid);
    assert.ok(wantA.length >= 1 && arch.items.length === 1 && arch.items[0].kind === "archive.incidents", "kind+domainId: полная страница с хранилищем");
    assert.eq((await env.pages(`/units?kind=archive.incidents,camera&domainId=${did}&limit=3`)).filter((u) => u.kind === "archive.incidents").map((u) => u.uid), wantA, "kind+domainId: несколько видов, обход курсором");
  }, { needs: ["kind:camera"] });

  test("Поиск q без fields — как /devices?q= базы: имя, короткое имя, номер, адрес, производитель, модель; часть uid не ищется", async () => {
    const env = await makeEnv();
    const norm = (s) => String(s).toLowerCase().replace(/ё/g, "е");
    const textHit = (text, ...vals) => vals.some((v) => v != null && norm(v).includes(norm(text).trim()));
    const devs = new Set(FX.devices.map((d) => d.id));
    for (const text of ["1", "Склад", "192.168", "Hik"]) {
      // Ожидание — правило /devices?q= базы над записями устройств набора
      const want = FX.devices.filter((d) => textHit(text, d.name, d.short, d.identifier, d.ip, d.vendor, d.model)).map((d) => d.id).sort();
      const got = await allPages(env, q("/units", { q: text }), 200);
      assert.eq(got.filter((u) => devs.has(u.uid)).map((u) => u.uid).sort(), want, `«${text}»: те же устройства`);
      assert.ok(got.every((u) => u.match && u.match.field !== "uid"), `«${text}»: по части uid не находится`);
    }
    // Весь uid — находится, match.field — uid
    const one = FX.devices.find((d) => d.type === "camera");
    assert.eq((await allPages(env, q("/units", { q: one.id }), 200)).map((u) => [u.uid, u.match.field]), [[one.id, "uid"]], "uid целиком");
  }, { needs: ["listUnits", "kind:camera"] });

  test("Объекты: total только без фильтра, папки объекта — Unit.folders по uid", async () => {
    const env = await makeEnv();
    const page = await env.ok("GET", "/units?limit=5");
    assert.eq(page.total, (await env.pages("/units")).length, "total без фильтра");
    const inFolder = FX.folders.find((f) => f.deviceIds.length);
    assert.ok((await env.ok("GET", `/units/${inFolder.deviceIds[0]}`)).folders.includes(inFolder.id), "folders");
    assert.ok(!("total" in (await env.ok("GET", q("/units", { q: "а" })))), "с фильтром total нет");
  }, { needs: ["kind:camera"] });

  // Обход отбора страницами: найденное, число запросов, пустые страницы с nextCursor
  async function walk(env, params, limit) {
    let cursor = null, found = [], empties = 0, n = 0, sizes = [];
    do {
      const res = await env.ok("GET", q("/units", Object.assign({}, params, limit ? { limit } : {}, cursor ? { cursor } : {})));
      if (!res.items.length && res.nextCursor) empties++;
      found.push(...res.items.map((u) => u.uid));
      sizes.push(res.items.length);
      cursor = res.nextCursor || null;
      assert.ok(++n < 2000, "страницы кончаются");
    } while (cursor);
    return { found, empties, n, sizes };
  }

  test("Объекты: фильтр идёт ограниченным проходом — страница дописывается до limit, бюджета времени или конца разделов", async () => {
    const env = await makeEnv();
    const lim = (await env.ok("GET", "/reference")).limits.scanPartsMax;
    assert.ok(lim > 0, "scanPartsMax объявлен");
    const cam = FX.devices.find((d) => d.type === "camera");
    const rare = await walk(env, { q: cam.name, domainId: cam.domainId });
    assert.ok(rare.found.includes(cam.id), "нашлась");
    // Дописывание — рекомендация бэкенду (api/README.md, «Страницы ограниченного прохода»), а не норма: числа запросов — у
    // встроенного сервера. demo мал: весь домен — в бюджете одного запроса, хотя разделов больше scanPartsMax
    if (!ApiTest.external) assert.eq([rare.n, rare.empties], [1, 0], "встроенный сервер: редкое имя — одной страницей, без пустых");
    // Частый отбор с малым limit: страницы полные, короче — только последняя; ничего не теряется и не повторяется
    const all = await walk(env, { q: "1" }, 200);
    const small = await walk(env, { q: "1" }, 7);
    assert.eq(small.found, all.found, "limit 7: те же объекты в том же порядке");
    if (!ApiTest.external) assert.ok(small.sizes.slice(0, -1).every((x) => x === 7), `встроенный сервер: страницы полные, кроме последней: ${small.sizes.join(" ")}`);
  }, { needs: ["kind:camera"] });

  test("Объекты: бэкенд вправе страницу не дописывать — пустая страница с nextCursor законна, обход находит всё", async () => {
    // Образец порядка — с дописыванием; makeEnv сбрасывает стенд, поэтому сначала он
    const all = await walk(await makeEnv(), { q: "1" }, 7);
    // stand.sparsePages — встроенный сервер как бэкенд, который не дописывает: ровно scanPartsMax разделов на запрос
    const env = await makeEnv({ fixturePatch: { stand: { sparsePages: true } } });
    const cam = FX.devices.find((d) => d.type === "camera");
    const rare = await walk(env, { q: cam.name, domainId: cam.domainId });
    assert.ok(rare.found.includes(cam.id), "нашлась");
    if (!ApiTest.external) {
      assert.ok(rare.n > 1, "за один запрос весь домен не просмотрен");
      assert.ok(rare.empties > 0, "пустая страница с nextCursor");
    }
    const sparse = await walk(env, { q: "1" }, 7);
    assert.eq(sparse.found, all.found, "те же объекты в том же порядке, что и с дописыванием");
  }, { needs: ["kind:camera"] });

  test("Объекты: status и kind — ИЛИ внутри себя", async () => {
    const env = await makeEnv();
    const both = await env.pages(q("/units", { status: "off,license", kind: "camera,ipsrv" }));
    const off = (u) => u.properties.enabled === false || ((u.status || {}).observed || {}).licenseExceeded === true;
    assert.ok(both.length && both.every((u) => ["camera", "ipsrv"].includes(u.kind) && off(u)), "status и kind — это ИЛИ внутри себя");
  }, { needs: ["kind:camera"] });

  test("Объекты: один член — порядок по имени; ids — до idsMax; папка — постоянная цена, скрытое не показывается", async () => {
    const hidden = FX.folders.find((f) => f.deviceIds.length > 2);
    const env = await makeEnv({ fixturePatch: { stand: { hiddenIds: hidden.deviceIds.slice(0, 2) } } });
    const s = FX.devices.find((d) => d.serverId && !d.parentId).serverId;
    const names = (await env.pages(q("/units", { serverId: s }))).map((u) => u.name);
    assert.eq(names, names.slice().sort(), "по имени внутри сервера");
    const ids = FX.devices.slice(0, 3).map((d) => d.id);
    assert.eq((await env.ok("GET", q("/units", { ids: ids.join(",") }))).items.map((u) => u.uid), ids, "ids");
    const many = Array.from({ length: 201 }, () => ids[0]).join(",");
    assert.status(await env.call("GET", q("/units", { ids: many })), 422, "VALIDATION_FAILED", "больше idsMax");
    const page = await env.ok("GET", q("/units", { folderId: hidden.id, limit: 1 }));
    assert.ok(page.items.length <= 1, "страница короче");
    const shown = await env.folderIds(hidden.id);
    assert.eq(shown.length, hidden.deviceIds.length - 2, "без права view не показаны");
    const arch = FX.archives[0].id;
    assert.ok((await env.pages(q("/units", { archiveId: arch }))).every((u) => u.properties.archiveId === arch || (u.properties.extraArchives || []).some((x) => x.archiveId === arch)), "хранилище");
  }, { needs: ["kind:camera"] });

  test("Камера-кластер: без сервера и родителя, hasChildren — «может быть»; в дереве — под доменом", async () => {
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.map((d) => (d.type === "camera" && !d.parentId && d.name === "Главный вход" ? noServer(d) : d)) } });
    const cam = FX.devices.find((d) => d.name === "Главный вход");
    const [u] = (await env.ok("GET", q("/units", { ids: cam.id }))).items;
    assert.eq([u.properties.serverId == null, u.parentId, u.hasChildren], [true, null, true], "поля");
    const tree = await env.pages(q("/tree/children", { layout: "servers", parentId: cam.domainId }));
    assert.ok(tree.some((n) => n.id === cam.id && n.kind === "camera"), "под доменом");
    assert.ok(!(await env.pages(q("/tree/children", { layout: "detectors", parentId: cam.domainId }))).some((n) => n.id === cam.id), "в detectors сводного списка нет");
  }, { needs: ["kind:camera", "layout:servers", "layout:detectors"] });

  // Сервер размещения приходит и в status.observed.serverId (камера w2c): такая камера не кластер — стрелка как у камеры со
  // свойством serverId
  test("Камера-кластер: сервер в status.observed.serverId — не кластер, hasChildren как у камеры со свойством serverId", async () => {
    // Камера сервера без детей: у неё стрелки нет
    const plain = (await (await makeEnv()).pages(q("/units", { kind: "camera" }))).find((u) => !u.parentId && typeof u.properties.serverId === "string" && u.hasChildren === false);
    assert.ok(plain, "камера сервера без детей в наборе");
    const cam = FX.units.find((u) => u.uid === plain.uid);
    const { serverId, ...rest } = cam.properties;
    const moved = Object.assign({}, cam, { properties: rest, status: Object.assign({}, cam.status, { observed: Object.assign({}, (cam.status || {}).observed, { serverId }) }) });
    const env = await makeEnv({ fixturePatch: { units: FX.units.map((u) => (u.uid === cam.uid ? moved : u)) } });
    const [u] = (await env.ok("GET", q("/units", { ids: cam.uid }))).items;
    assert.eq([u.properties.serverId === undefined, u.hasChildren], [true, false], "hasChildren");
  }, { needs: ["kind:camera"], layer: "profile:vms.camera/1" });

  test("/objects/delete: version — Unit.version, правка любого поля её двигает; предел selectMax", async () => {
    const pick = FX.devices.filter((d) => d.type === "camera" && !d.parentId && d.archiveId).slice(0, 2);
    const off = pick.map((d) => d.id);
    const env = await makeEnv({ fixturePatch: { devices: FX.devices.map((d) => (off.includes(d.id) ? noServer(d) : d)) } });
    const del = (id, version) => env.ok("POST", "/objects/delete", { idempotencyKey: ApiTest.key(), items: [{ id, version }] });
    assert.eq((await del(pick[0].id, (await env.ok("GET", `/units/${pick[0].id}`)).version)).done, [pick[0].id], "Unit.version");
    const was = await env.ok("GET", `/units/${pick[1].id}`);
    await env.ok("PATCH", `/units/${was.uid}`, { properties: { retentionDays: 3 } }, { "If-Match": `"${was.version}"` });
    assert.eq((await del(pick[1].id, was.version)).failed[0].code, "VERSION_MISMATCH", "правка свойства останавливает");
    const items = Array.from({ length: 501 }, (x, i) => ({ id: FX.devices[i % FX.devices.length].id, version: "1" }));
    assert.status(await env.call("POST", "/objects/delete", { idempotencyKey: ApiTest.key(), items }), 422, "VALIDATION_FAILED", "больше selectMax");
  }, { needs: ["deleteObjects", "patchUnit", "kind:camera"] });

  test("Раскладки: GET /kinds отдаёт layouts — id уникальны, у каждой label и place; раскладка не из списка — 422", async () => {
    const env = await makeEnv();
    const { layouts } = await env.ok("GET", "/kinds");
    assert.ok(Array.isArray(layouts) && layouts.length > 0, "layouts — непустой массив");
    const ids = layouts.map((l) => l.id);
    assert.eq(new Set(ids).size, ids.length, "id уникальны");
    layouts.forEach((l) => assert.ok(l.label && l.label.text && Array.isArray(l.place) && l.place.length > 0, `${l.id}: label.text и place`));
    for (const [path, op] of [["/tree/children", "getTreeChildren"], ["/tree/paths?ids=x", "getTreePaths"]]) {
      if (!ApiTest.can(op)) continue;
      const res = await env.call("GET", q(path, { layout: "нет" }));
      assert.status(res, 422, "VALIDATION_FAILED", `${path}: раскладка не из списка`);
      assert.eq(res.body.field, "layout", `${path}: field — layout`);
    }
    const expect = { demo: ["folders", "servers", "archives", "detectors"], agents: ["folders", "agent.pipelines", "agent.models"] }[ApiTest.fixtureName];
    if (expect) assert.eq(ids, expect, `раскладки набора ${ApiTest.fixtureName}`);
  }, { needs: ["listKinds", "getTreeChildren"], layer: "mechanism" });

  test("Раскладки: другая раскладка — другой ETag у GET /kinds и GET /kinds/{kind}, прежний If-None-Match — 200", async () => {
    const env = await makeEnv();
    const res = await env.call("GET", "/kinds");
    const tag = res.headers.etag;
    const kind = res.body.items[0].kind;
    const one = (await env.call("GET", `/kinds/${encodeURIComponent(kind)}`)).headers.etag;
    const layouts = res.body.layouts.map((l, i) => (i ? l : Object.assign({}, l, { label: Object.assign({}, l.label, { text: l.label.text + " (другая)" }) })));
    const env2 = await makeEnv({ fixturePatch: { layouts } });
    const res2 = await env2.call("GET", "/kinds");
    assert.eq(res2.body.layouts[0].label.text, layouts[0].label.text, "стенд отдаёт изменённую раскладку");
    assert.ok(res2.headers.etag && res2.headers.etag !== tag, "ETag списка изменился");
    assert.ok((await env2.call("GET", `/kinds/${encodeURIComponent(kind)}`)).headers.etag !== one, "ETag вида изменился");
    assert.status(await env2.call("GET", "/kinds", undefined, { "If-None-Match": tag }), 200, null, "прежний ETag — описания целиком");
  }, { needs: ["listKinds", "getKind", "getTreeChildren"], layer: "mechanism" });

  // Дети узла в раскладке: все страницы /tree/children
  const treeKidsOf = (env, layout, parentId) => env.pages(q("/tree/children", Object.assign({ layout }, parentId ? { parentId } : {})));

  test("Раскладки: путь /tree/paths сходится с /tree/children у каждой объявленной раскладки; узел группы — group: true", async () => {
    const env = await makeEnv();
    const { layouts } = await env.ok("GET", "/kinds");
    for (const L of layouts) {
      const groups = new Set((L.groups || []).map((g) => g.id));
      const pairs = []; // [узел, ближайший узел-объект над ним в дереве или null]
      const top = await treeKidsOf(env, L.id, null);
      top.forEach((n) => pairs.push([n, null]));
      for (const area of top.slice(0, 5)) {
        const objs = [];
        for (const n of await treeKidsOf(env, L.id, area.id)) {
          if (!n.unit) {
            assert.eq([n.group, groups.has(n.kind), n.id, n.parentId, n.hasChildren], [true, true, `${n.kind}:${area.id}`, area.id, true], `${L.id}: узел группы ${n.id}`);
            (await treeKidsOf(env, L.id, n.id)).forEach((c) => { pairs.push([c, area.id]); objs.push(c); });
          } else {
            assert.ok(!n.group, `${L.id}: узел объекта ${n.id} — не группа`);
            pairs.push([n, area.id]);
            objs.push(n);
          }
        }
        for (const n of objs.filter((x) => x.hasChildren).slice(0, 10)) (await treeKidsOf(env, L.id, n.id)).forEach((c) => pairs.push([c, n.id]));
      }
      const ids = [...new Set(pairs.map(([n]) => n.id))];
      const chains = new Map();
      for (let i = 0; i < ids.length; i += 100) {
        const res = await env.ok("GET", q("/tree/paths", { layout: L.id, ids: ids.slice(i, i + 100).join(",") }));
        res.items.forEach((x) => chains.set(x.id, x.chains));
      }
      pairs.forEach(([n, above]) => {
        const got = chains.get(n.id) || [];
        assert.ok(got.some((c) => c[c.length - 1].id === n.id && (above === null || c.some((s) => s.id === above))), `${L.id}: путь ${n.name} (${n.id}) через ${above}`);
      });
    }
  }, { needs: ["listKinds", "getTreeChildren", "getTreePaths"], layer: "mechanism" });

  test("Раскладка по ссылке: агент под своей моделью, без модели — под областью, правка модели — tree.changed по обоим местам", async () => {
    const env = await makeEnv();
    const L = "agent.models";
    const { layouts } = await env.ok("GET", "/kinds");
    const agents = await env.pages(q("/units", { kind: "agent.agent" }));
    const models = await env.pages(q("/units", { kind: "agent.model" }));
    assert.ok(models.length >= 2, "две модели");
    const idsOf = (list) => list.map((n) => n.id).sort();
    for (const m of models) assert.eq(idsOf(await treeKidsOf(env, L, m.uid)), agents.filter((a) => a.properties.modelId === m.uid).map((a) => a.uid).sort(), `дети модели ${m.name}`);
    for (const a of agents.filter((x) => x.properties.modelId == null)) assert.ok((await treeKidsOf(env, L, a.domainId)).some((n) => n.id === a.uid), `${a.name} без модели — под областью`);
    const [A, B] = models;
    const ag = agents.find((a) => a.properties.modelId === A.uid);
    assert.ok(ag, "агент модели A");
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => seen.push(m), []);
    await ApiTest.settle();
    const patch = async (modelId) => env.ok("PATCH", `/units/${ag.uid}`, { properties: { modelId } }, { "If-Match": await env.etag(`/units/${ag.uid}`) });
    await patch(B.uid);
    await env.wait(1);
    await env.ok("GET", "/me");
    await ApiTest.settle();
    const tree = seen.filter((m) => m.type === "tree.changed");
    const at = new Set(tree.filter((m) => m.layout === L).flatMap((m) => m.parentIds));
    assert.ok(at.has(A.uid) && at.has(B.uid), `tree.changed ${L}: прежнее и новое место — ${[...at].join(", ")}`);
    const declared = new Set(layouts.map((l) => l.id));
    assert.ok(tree.every((m) => declared.has(m.layout)), `tree.changed — только по объявленным раскладкам: ${[...new Set(tree.map((m) => m.layout))].join(", ")}`);
    assert.ok((await treeKidsOf(env, L, B.uid)).some((n) => n.id === ag.uid) && !(await treeKidsOf(env, L, A.uid)).some((n) => n.id === ag.uid), "агент — под новой моделью");
    await patch(null);
    assert.ok((await treeKidsOf(env, L, ag.domainId)).some((n) => n.id === ag.uid), "без модели — под областью");
    stop();
  }, { needs: ["patchUnit", "layout:agent.models", "kind:agent.agent"], layer: "mechanism" });

  test("Раскладка show и hide: в detectors видны только камеры с детекторами, потоков нет ни в одной раскладке", async () => {
    const env = await makeEnv();
    const { layouts } = await env.ok("GET", "/kinds");
    const det = (n) => (n.implements || []).some((p) => p === "vms.detector/1" || p === "vms.subdetector/1");
    let cams = 0;
    for (const area of await treeKidsOf(env, "detectors", null)) for (const s of (await treeKidsOf(env, "detectors", area.id)).filter((n) => n.unit)) {
      for (const n of await treeKidsOf(env, "detectors", s.id)) {
        if (!(n.implements || []).includes("vms.camera/1")) continue;
        cams++;
        assert.ok((await treeKidsOf(env, "detectors", n.id)).some(det), `${n.name}: под камерой есть детектор`);
      }
    }
    assert.ok(cams > 0, "камеры в detectors есть");
    // Поток — ребёнок камеры: обойти каждую раскладку на три уровня вниз, не больше 300 раскрытий
    for (const L of layouts) {
      let level = await treeKidsOf(env, L.id, null), opened = 0;
      for (let depth = 0; depth < 4 && level.length; depth++) {
        level.forEach((n) => assert.ok(n.kind !== "stream" && !(n.implements || []).includes("vms.stream/1"), `${L.id}: поток ${n.id} в дереве`));
        const next = [];
        for (const n of level.filter((x) => x.hasChildren)) {
          if (++opened > 300) break;
          next.push(...(await treeKidsOf(env, L.id, n.id)));
        }
        level = next;
      }
    }
  }, { needs: ["getTreeChildren", "layout:detectors", "implements:vms.detector/1"], layer: "mechanism" });

  test("Дерево: верхний уровень, дети, порядок, parentCount, узла нет — 404", async () => {
    const env = await makeEnv();
    const top = await env.pages(q("/tree/children", { layout: "servers" }));
    assert.eq(top.map((n) => n.kind), FX.domains.map(() => "domain"), "домены");
    const res = await env.ok("GET", q("/tree/children", { layout: "servers", parentId: did, limit: 2 }));
    assert.ok(res.nextCursor && res.parentCount > 2, "страницы и parentCount");
    const kids = await env.pages(q("/tree/children", { layout: "servers", parentId: did }));
    assert.ok(kids.some((n) => n.kind === "server") && kids.some((n) => n.kind === "unalloc"), "серверы и нераспределённые");
    const un = kids.find((n) => n.kind === "unalloc");
    assert.ok((await env.pages(q("/tree/children", { layout: "servers", parentId: un.id }))).every((n) => n.kind === "server"), "внутри — серверы");
    const srv = FX.devices.find((d) => d.serverId && !d.parentId).serverId;
    const devs = await env.pages(q("/tree/children", { layout: "servers", parentId: srv }));
    assert.ok(devs.length && devs.every((n) => n.unit && n.kind === n.unit.kind && n.unit.uid === n.id), "узлы с кратким объектом, вид узла — вид объекта");
    const f = FX.folders.find((x) => x.deviceIds.length);
    const inside = await env.pages(q("/tree/children", { layout: "folders", parentId: f.id }));
    assert.ok(f.deviceIds.every((id) => inside.some((n) => n.id === id)), "состав папки");
    const parent = FX.devices.find((d) => d.parentId).parentId;
    assert.ok((await env.pages(q("/tree/children", { layout: "servers", parentId: parent }))).every((n) => n.unit.parentId === parent), "дети устройства — любых видов");
    assert.status(await env.call("GET", q("/tree/children", { layout: "servers", parentId: "нет" })), 404, "NOT_FOUND");
    assert.status(await env.call("GET", q("/tree/children", { layout: "другая" })), 422, "VALIDATION_FAILED");
    const a = FX.archives.find((x) => FX.volumes.some((v) => v.archiveId === x.id));
    assert.ok((await env.pages(q("/tree/children", { layout: "archives", parentId: a.id }))).every((n) => n.kind === "volume"), "тома");
  }, { needs: ["kind:camera", "layout:servers", "layout:folders", "layout:archives"] });

  test("Дерево: цепочки от корня; камера в нескольких папках — несколько; до idsMax", async () => {
    const env = await makeEnv();
    const twice = FX.devices.find((d) => FX.folders.filter((f) => f.deviceIds.includes(d.id)).length > 1) || FX.devices.find((d) => FX.folders.some((f) => f.deviceIds.includes(d.id)));
    const n = FX.folders.filter((f) => f.deviceIds.includes(twice.id)).length;
    const res = await env.ok("GET", q("/tree/paths", { layout: "folders", ids: twice.id }));
    assert.eq(res.items[0].chains.length, n, "цепочек столько же, сколько папок");
    res.items[0].chains.forEach((c) => assert.eq([c[0].kind, c[c.length - 1].id], ["domain", twice.id], "от домена до объекта"));
    const srv = await env.ok("GET", q("/tree/paths", { layout: "servers", ids: twice.id }));
    assert.ok(srv.items[0].chains[0].some((x) => x.kind === "server") || !twice.serverId, "через сервер");
    assert.eq((await env.ok("GET", q("/tree/paths", { layout: "servers", ids: "нет" }))).items, [], "нет объекта — нет строки");
    assert.status(await env.call("GET", q("/tree/paths", { layout: "servers", ids: Array(201).fill(twice.id).join(",") })), 422, "VALIDATION_FAILED");
  }, { needs: ["kind:camera", "layout:folders", "layout:servers"] });

  test("Папка: состав — шаги folders (Unit.folders) одной операции, откат папок — fail NOT_SUPPORTED, предел selectMax", async () => {
    const env = await makeEnv();
    const f = FX.folders.find((x) => x.deviceIds.length > 1);
    const add = FX.devices.find((d) => d.domainId === f.domainId && d.type === "camera" && !d.parentId && !f.deviceIds.includes(d.id));
    const [a, r] = await Promise.all([add.id, f.deviceIds[0]].map((id) => env.ok("GET", `/units/${id}`)));
    const run = await env.runOperation({ idempotencyKey: ApiTest.key(), items: [
      { uid: a.uid, folders: (a.folders || []).concat(f.id) },
      { uid: r.uid, folders: (r.folders || []).filter((x) => x !== f.id) },
    ], expectedVersions: { [a.uid]: a.version, [r.uid]: r.version } });
    assert.eq(run.items.map((x) => x.state), ["ok", "ok"], "шаги выполнены");
    const folder = await env.ok("GET", `/units/${f.id}`);
    assert.ok(!("deviceIds" in folder.properties), "состава в папке нет");
    const ids = (await env.pages(`/units?folderId=${f.id}`)).map((u) => u.uid);
    assert.ok(ids.includes(add.id) && !ids.includes(f.deviceIds[0]), "добавлено и убрано");
    const [op] = await env.pages("/operations?limit=1");
    assert.eq(op.items.length, 2, "одна операция на два шага");
    const back = await env.finished((await env.ok("POST", `/operations/${op.id}/revert`)).id, 100);
    assert.eq(back.items.map((x) => [x.state, x.code, x.params && x.params.reason]), [["fail", "NOT_SUPPORTED", "folders"], ["fail", "NOT_SUPPORTED", "folders"]], "папки вне отката: шаг говорит словом");
    assert.ok((await env.pages(`/units?folderId=${f.id}`)).some((u) => u.uid === add.id), "состав не вернулся");
    // Предел выбора за раз: шагов по папкам (folders, patch только с folders) в одной операции — до selectMax, как у состава
    // папки в базе; прочим шагам предела нет
    const max = (await env.ok("GET", "/reference")).limits.selectMax;
    const ver = { [add.id]: (await env.ok("GET", `/units/${add.id}`)).version };
    const ops = (step) => env.call("POST", "/operations", { idempotencyKey: ApiTest.key(), items: Array.from({ length: max + 1 }, (x, i) => step(i)), expectedVersions: ver });
    const big = await ops(() => ({ uid: add.id, folders: [f.id] }));
    assert.status(big, 422, "VALIDATION_FAILED", "шагов folders больше selectMax");
    assert.eq(big.body.field, "items", "поле");
    assert.status(await ops(() => ({ uid: add.id, patch: { folders: [f.id] } })), 422, "VALIDATION_FAILED", "шагов patch {folders} больше selectMax");
    assert.status(await ops((i) => ({ uid: add.id, patch: { name: `Имя ${i}` } })), 202, null, "шагов patch не по папкам больше selectMax — проходит");
  }, { needs: ["kind:camera"] });

  test("Домен: status.observed.stateSummary — числа не пересекаются, выключенные вне total, отставание на круг, unread, нет круга — нет поля", async () => {
    const env = await makeEnv();
    const cams = FX.devices.filter((d) => d.domainId === did && d.type === "camera");
    // Итог круга — поле профиля vms.camera/1 (AreaStateSummary, 0.35.0) у объекта области в status.observed; считает его хук
    // core.domain/1 встроенного сервера
    const summary = async (e) => ((await e.ok("GET", `/units/${did}`)).status.observed || {}).stateSummary;
    const s = await summary(env);
    assert.eq(s.total, cams.filter((d) => d.enabled !== false).length, "выключенные вне total");
    assert.ok(s.offline + s.silent <= s.total, "не пересекаются");
    assert.ok(Date.parse(s.at) > 0 && !("unread" in s), "время есть, unread нет");
    // Круг идёт одним проходом на все домены: у каждого домена — свои камеры, как при прямом подсчёте
    for (const dom of FX.domains) {
      const own = FX.devices.filter((d) => d.domainId === dom.id && d.type === "camera" && d.enabled !== false);
      const got = ((await env.ok("GET", `/units/${dom.id}`)).status.observed || {}).stateSummary;
      assert.eq(got && [got.total, got.offline + got.silent], [own.length, own.filter((d) => d.online === false || d.licenseExceeded).length], `итог домена «${dom.name}» — его камеры`);
    }
    const cam = cams.find((d) => d.enabled !== false && d.online !== false);
    await env.ok("POST", "/test/events", { type: "device.signal", deviceId: cam.id, online: false });
    assert.eq((await summary(env)).offline, s.offline, "отстаёт на круг");
    if (env.frozen) {
      await env.advance(21 * 60);
      assert.eq((await summary(env)).offline, s.offline + 1, "новый круг");
    }
    const part = await makeEnv({ fixturePatch: { stand: { unread: 3 } } });
    assert.eq((await summary(part)).unread, 3, "unread");
    const none = await makeEnv({ fixturePatch: { stand: { summaryOff: true } } });
    assert.eq(await summary(none), undefined, "круг не прошёл — поля нет");
  }, { needs: ["kind:camera", "testEvent"], layer: "profile:vms.camera/1" });

  test("Поток: stream.hello первым, события устройств — только по наблюдению и детям, tree.changed, предел watchMax", async () => {
    const env = await makeEnv();
    const cam = FX.devices.find((d) => d.type === "camera" && !d.parentId && d.serverId);
    const other = FX.devices.find((d) => d.type === "camera" && !d.parentId && d.serverId && d.serverId !== cam.serverId);
    const seen = [];
    let hello = null;
    const stop = ApiTest.subscribeForTest((m) => {
      if (m.type === "stream.hello") hello = m;
      seen.push(m);
    }, [cam.id]);
    await ApiTest.settle();
    assert.ok(hello && hello.clientId && seen[0] === hello, "hello первым");
    const rename = async (d, name) => env.ok("PATCH", `/units/${d.id}`, { name }, { "If-Match": await env.etag(`/units/${d.id}`) });
    await rename(cam, "А");
    await rename(other, "Б");
    await env.ok("GET", "/me");
    await ApiTest.settle();
    const dev = seen.filter((m) => m.type === "entity.changed").map((m) => m.entityId);
    assert.ok(dev.includes(cam.id) && !dev.includes(other.id), "только наблюдаемое");
    // tree.changed копится и уходит не чаще раза в секунду (BACKEND.md), стенд отправляет накопленное по запросу:
    // при идущих часах ждать его, а не одного ответа. Каждый круг — запрос GET /me
    await env.until(async () => {
      await env.ok("GET", "/me");
      await ApiTest.settle();
      return seen.some((m) => m.type === "tree.changed" && m.layout === "servers" && m.parentIds.includes(other.serverId));
    }, "ветка вне наблюдения — tree.changed", 10);
    // PUT наблюдения может прийти на другой экземпляр бэкенда — тогда 404 NOT_FOUND (BACKEND.md, «Поток»): клиент переоткрывает
    // поток со списком в запросе. Предел watchMax на PUT проверяется, только если PUT дошёл до своего экземпляра
    const big = await env.call("PUT", `/stream/${hello.clientId}/watch`, { ids: Array.from({ length: 201 }, (x, i) => String(i)) });
    if (big.status !== 404) assert.status(big, 422, "VALIDATION_FAILED", "больше watchMax");
    assert.status(await env.call("PUT", "/stream/нет/watch", { ids: [] }), 404, "NOT_FOUND");
    const put = await env.call("PUT", `/stream/${hello.clientId}/watch`, { ids: [cam.serverId] });
    if (put.status === 404) {
      assert.status(put, 404, "NOT_FOUND", "PUT наблюдения");
      stop.reopen([cam.serverId]);
    } else assert.status(put, 204, null, "PUT наблюдения");
    await ApiTest.settle();
    seen.length = 0;
    await rename(cam, "В");
    await ApiTest.settle();
    assert.ok(seen.some((m) => m.type === "entity.changed" && m.entityId === cam.id), "дети наблюдаемого");
    stop();
  }, { needs: ["kind:camera"] });

  // С 0.51.0 стенд открывает поток со списком в запросе (GET /stream?watch=…) и сам PUT не шлёт: PUT наблюдения проверяет
  // этот тест — без камер, на любой системе (набор agents тоже)
  test("Поток: PUT наблюдения — свой поток 204 (или 404, если поток на другом экземпляре), неизвестный clientId — 404, больше watchMax — 422 field ids", async () => {
    const env = await makeEnv();
    let hello = null;
    ApiTest.subscribeForTest((m) => {
      if (m.type === "stream.hello") hello = m;
    });
    await ApiTest.settle();
    assert.ok(hello && hello.clientId, "hello пришёл");
    const put = await env.call("PUT", `/stream/${hello.clientId}/watch`, { ids: [] });
    if (put.status === 404) assert.status(put, 404, "NOT_FOUND", "PUT наблюдения");
    else {
      assert.status(put, 204, null, "PUT наблюдения");
      const big = await env.call("PUT", `/stream/${hello.clientId}/watch`, { ids: Array.from({ length: 201 }, (x, i) => String(i)) });
      assert.status(big, 422, "VALIDATION_FAILED", "больше watchMax");
      assert.eq(big.body.field, "ids", "поле");
    }
    assert.status(await env.call("PUT", "/stream/нет/watch", { ids: [] }), 404, "NOT_FOUND", "неизвестный clientId");
  });

  test("Поток: PUT не тому экземпляру — 404, новый поток держит список из запроса открытия, предел watch", async () => {
    const env = await makeEnv();
    const cam = FX.devices.find((d) => d.type === "camera" && !d.parentId && d.serverId);
    const other = FX.devices.find((d) => d.type === "camera" && !d.parentId && d.serverId && d.serverId !== cam.serverId);
    const seen = [], hellos = [];
    const stop = ApiTest.subscribeForTest((m) => {
      if (m.type === "stream.hello") hellos.push(m.clientId);
      seen.push(m);
    });
    await ApiTest.settle();
    assert.status(await env.call("GET", `/stream?watch=${Array.from({ length: 201 }, (x, i) => i).join(",")}`), 422, "VALIDATION_FAILED", "больше watchMax");
    const big = await env.call("GET", `/stream?watch=${Array.from({ length: 201 }, (x, i) => i).join(",")}`);
    assert.eq(big.body.field, "watch", "поле");
    assert.status(await env.call("POST", "/test/stream-elsewhere"), 204);
    assert.status(await env.call("PUT", `/stream/${hellos[0]}/watch`, { ids: [cam.id] }), 404, "NOT_FOUND", "поток на другом экземпляре");
    stop.reopen([cam.id]);
    await ApiTest.settle();
    assert.eq(hellos.length, 2, "новый поток — новый hello");
    assert.ok(hellos[1] !== hellos[0], "новый clientId");
    seen.length = 0;
    const rename = async (d, name) => env.ok("PATCH", `/units/${d.id}`, { name }, { "If-Match": await env.etag(`/units/${d.id}`) });
    await rename(cam, "А");
    await rename(other, "Б");
    await ApiTest.settle();
    const dev = seen.filter((m) => m.type === "entity.changed").map((m) => m.entityId);
    assert.ok(dev.includes(cam.id) && !dev.includes(other.id), "список из запроса работает без PUT");
    // PUT на другой экземпляр — 404 NOT_FOUND, это разрешено (клиент переоткрыл бы поток); иначе — 204
    const put = await env.call("PUT", `/stream/${hellos[1]}/watch`, { ids: [other.id] });
    if (put.status === 404) assert.status(put, 404, "NOT_FOUND", "PUT наблюдения");
    else assert.status(put, 204, null, "PUT наблюдения");
    stop();
  }, { needs: ["kind:camera", "testStreamElsewhere"] });

  test("Права: снимок без людей, перечни страницами, объекты роли, apply изменениями, чужая правка — 412", async () => {
    const env = await makeEnv();
    const acc = await env.ok("GET", "/access");
    assert.ok(acc.roles.every((r) => typeof r.objectAccessCount === "number" && !("objectAccess" in r)), "счёт вместо списка");
    const role = FX.access.roles.find((r) => Object.keys(r.objectAccess).length);
    if (role) {
      const objs = await env.pages(`/access/roles/${role.id}/objects`);
      assert.eq(objs.length, Object.keys(role.objectAccess).length, "объекты роли");
      assert.eq(acc.roles.find((r) => r.id === role.id).objectAccessCount, objs.length, "счёт совпал");
    }
    assert.status(await env.call("GET", "/access/roles/нет/objects"), 404, "NOT_FOUND");
    const u = FX.access.users.find((x) => x.login);
    assert.ok((await env.pages(q("/access/users", { q: u.login }))).some((x) => x.id === u.id), "поиск");
    const target = FX.access.users.find((x) => x.id !== FX.me.userId && !x.catalogId);
    const res = await env.ok("POST", "/access/apply", { version: acc.version, changes: [{ kind: "user", id: target.id, op: "set", value: Object.assign({}, target, { name: "Изменён" }) }], history: [], cellHistory: [] });
    assert.ok(res.access.version !== acc.version, "новая версия");
    assert.status(await env.call("POST", "/access/apply", { version: acc.version, changes: [], history: [], cellHistory: [] }), 412, "VERSION_MISMATCH", "чужая правка");
    assert.eq((await env.pages(q("/access/users", { q: "Изменён" }))).map((x) => x.id), [target.id], "записано");
    assert.ok((await env.pages("/access/users")).length === FX.access.users.length, "остальные на месте");
  }, { needs: ["kind:camera"] });

  test("Поиск в сети: страницы у candidates", async () => {
    const env = await makeEnv();
    const did2 = FX.discovery[0].domainId;
    const res = await env.ok("GET", `/units/${did2}/discovery?limit=1`);
    assert.ok(res.candidates.length <= 1 && res.total >= res.candidates.length, "страница");
    if (res.total > 1) assert.eq((await env.ok("GET", `/units/${did2}/discovery?limit=1&cursor=${encodeURIComponent(res.nextCursor)}`)).candidates.length, 1, "вторая");
    // Параметр адреса — не тело: field отказа остаётся именем параметра, как у GET /units
    const bad = await env.call("GET", `/units/${did2}/discovery?cursor=bad`);
    assert.status(bad, 422, "INVALID_CURSOR", "чужой курсор");
    assert.eq(bad.body.field, "cursor", "field курсора — имя параметра");
    const zero = await env.call("GET", `/units/${did2}/discovery?limit=0`);
    assert.status(zero, 422, null, "limit вне границ");
    assert.eq(zero.body.field, "limit", "field limit — имя параметра");
  }, { needs: ["getDiscovery"], layer: "profile:vms.discovery/1" });

  test("Запуски правила: страницы", async () => {
    const env = await makeEnv();
    const f = FX.ruleFires[0];
    const all = await env.pages(`/rules/${f.ruleId}/fires`);
    assert.eq(all.length, FX.ruleFires.filter((x) => x.ruleId === f.ruleId).length, "все");
    assert.ok((await env.ok("GET", `/rules/${f.ruleId}/fires?limit=1`)).items.length === 1, "одна");
  }, { needs: ["kind:camera"] });
  const SCEN = ["getScenarios", "putScenarios", "getScenariosStatus"];
  const scen = (over) => {
    const cams = FX.devices.filter((d) => d.type === "camera" && d.domainId === did);
    return Object.assign({ name: "Ворота — двор", when: { deviceId: cams[0].id, kind: "motion" }, then: { deviceId: cams[1].id, action: "preset", n: 3 }, enabled: true }, over);
  };
  test("Документ V/07.5: чтение, запись целиком, версия, 412 на чужую правку, отказы формы, состояние из пульса", async () => {
    const env = await makeEnv();
    const doc = await env.ok("GET", `/units/${did}/scenarios`);
    assert.eq(doc.items, [], "пусто");
    const put = (items, version) => env.call("PUT", `/units/${did}/scenarios`, { items }, { "If-Match": `"${version}"` });
    const one = await put([scen()], doc.version);
    assert.status(one, 200);
    assert.ok(one.body.version !== doc.version && one.headers.etag === `"${one.body.version}"`, "новая версия в ETag");
    assert.status(await put([scen()], doc.version), 412, "VERSION_MISMATCH", "чужая правка");
    assert.status(await env.call("PUT", `/units/${did}/scenarios`, { items: [] }), 428, "PRECONDITION_REQUIRED");
    const v = one.body.version;
    const twice = await put([scen(), scen()], v);
    assert.status(twice, 409, "NAME_TAKEN", "повтор имени");
    assert.eq(twice.body.field, "/items/1/name", "field — JSON Pointer в теле");
    assert.status(await put([scen({ then: { deviceId: scen().then.deviceId, action: "preset", n: 1, port: 2 } })], v), 422, "VALIDATION_FAILED", "n и port вместе");
    assert.status(await put([scen({ then: { deviceId: scen().then.deviceId, action: "output" } })], v), 422, "VALIDATION_FAILED", "нет номера");
    const notCam = FX.devices.find((d) => d.type !== "camera");
    assert.status(await put([scen({ then: { deviceId: notCam.id, action: "preset", n: 1 } })], v), 422, "VALIDATION_FAILED", "цель не камера");
    assert.status(await put([scen({ when: { deviceId: scen().when.deviceId, kind: "нет" } })], v), 422, "VALIDATION_FAILED", "нет такого вида");
    assert.status(await put([scen({ then: { deviceId: scen().then.deviceId, action: "preset", n: 1, validForSec: 5 } })], v), 422, "VALIDATION_FAILED", "срок вне границ");
    assert.eq((await env.ok("GET", `/units/${did}/scenarios/status`)).items, [], "в пульсе нет — строки нет");
    const status = { name: "Ворота — двор", phase: "running", asked: 2, outcomes: { performed: 1, refused: 1, expired: 0, unknown: 0 } };
    await env.ok("POST", "/test/events", { type: "scenario.outcome", domainId: did, name: status.name, status });
    assert.eq((await env.ok("GET", `/units/${did}/scenarios/status`)).items[0].asked, 2, "состояние");
    assert.eq((await env.ok("GET", `/units/${did}/scenarios`)).version, v, "состояние версию не двигает");
    assert.eq((await env.pages("/operations")).length, 0, "вне отката, /operations не пишется");
  }, { needs: SCEN, layer: "profile:vms.scenarios/1" });
  test("Документ V/07.5: без admin домена — 403, без связи с доменом — 409", async () => {
    const adm = FX.access.roles.find((r) => r.global.unr);
    const reader = FX.access.users.find((u) => u.enabled && !u.roleIds.includes(adm.id) && !FX.access.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
    const env = await makeEnv({ actAs: reader.login });
    const doc = await env.ok("GET", `/units/${did}/scenarios`);
    assert.status(await env.call("PUT", `/units/${did}/scenarios`, { items: [] }, { "If-Match": `"${doc.version}"` }), 403, "PERMISSION_DENIED");
    const off = await makeEnv({ fixturePatch: { domains: FX.domains.map((d) => (d.id === did ? Object.assign({}, d, { online: false }) : d)) } });
    const dd = await off.ok("GET", `/units/${did}/scenarios`);
    assert.status(await off.call("PUT", `/units/${did}/scenarios`, { items: [] }, { "If-Match": `"${dd.version}"` }), 409, "SERVER_OFFLINE");
  }, { needs: SCEN, layer: "profile:vms.scenarios/1" });

  ApiTest.loaded("api-pages.js");
})();
