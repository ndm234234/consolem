/* Стенд тестов API: окружение, проверки, запуск и отчёт.
   Тесты говорят с сервером только запросами из api/openapi.json — как интерфейс и бэкенд. Каждый тест
   начинает с POST /test/reset (набор ?fixture=, по умолчанию эталонный demo; часы остановлены), время
   сдвигает POST /test/clock. С ?clock=real часы идут по-настоящему, /test/clock не вызывается: тест ждёт
   результат, пока он не наступит, а тесты, которым нужны остановленные часы, пропускаются.
   Что система умеет — GET /reference → capabilities: тесты неподдержанного пропускаются (SKIP), покрытие
   считается по объявленным операциям, необъявленные обязаны отвечать 404 NO_ROUTE.
   Поэтому один и тот же набор проходит:
   - встроенный сервер прототипа (по умолчанию: tests/api.html);
   - тестовый стенд бэкенда: tests/api.html?api=https://адрес — нужны служебные операции /test/… и CORS;
   - петля: tests/api.html?api=loopback со страницы по http — тот же встроенный сервер, но за сетевым
     клиентом: fetch, заголовки, поток SSE (tests/loopback-sw.js).
   Ответы сверяются со схемами контракта, покрытие — по операциям контракта.
   Отчёт: <pre id="apitest-log">, итог — data-apitest="pass|fail" у <html>. */
(() => {
  const tests = [];
  const params = new URLSearchParams(location.search);
  const apiBase = params.get("api");
  const spec = window.CONSOLEM_OPENAPI;
  const fixtureName = params.get("fixture") || "demo";
  // Набор как есть уходит встроенному серверу. Тестам — он же, а старые разделы (domains, servers, devices, folders, archives,
  // volumes), которых в наборе универсальной модели нет, выведены из units тем же переводом, что у сервера: тесты выбирают по
  // ним записи набора и подменяют их (fixturePatch), а запросы шлют путями ядра
  const RAW = (window.CONSOLEM_FIXTURES || {})[fixtureName] || null;
  const FX = RAW && window.ConsolemServer && window.ConsolemServer.legacyFixture ? window.ConsolemServer.legacyFixture(RAW) : RAW;
  // Часы стенда: остановлены (по умолчанию) или идут по-настоящему (?clock=real)
  const frozen = params.get("clock") !== "real";
  // Что умеет система — из GET /reference, читается перед тестами
  let CAPS = null;
  // Виды и профили системы — из GET /kinds (если система его объявила): для needs "kind:<вид>", "implements:<профиль>"
  let KINDS = null;
  // Справочник системы — GET /reference: для needs "ruleAction:<source>.<action>"
  let REF = null;

  let api = null;
  async function connect() {
    if (apiBase === "loopback") {
      if (location.protocol === "file:" || !("serviceWorker" in navigator)) {
        throw new Error("петля работает только со страницы по http(s): python3 tools/check_loopback.py");
      }
      await navigator.serviceWorker.register("loopback-sw.js");
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
      return ConsolemApi.create({ baseUrl: new URL("loopback-api", location.href).href });
    }
    if (apiBase) return ConsolemApi.create({ baseUrl: apiBase });
    // learn — каталог обучения для учебных ссылок заглушки ассистента: его ставит тест (api-assist.js), у стенда его нет
    return ConsolemApi.create({ server: ConsolemServer.create({ fixture: RAW, fixtures: window.CONSOLEM_FIXTURES, openapi: spec, autoTick: !frozen, testSupport: true, learn: () => window.ApiTestLearnCatalog || null }) });
  }

  // Каждый ответ запоминается вместе с операцией контракта — для сверки схем и покрытия
  const recorded = [];
  async function raw(method, path, body, headers) {
    const res = await api.raw(method, path, body, headers);
    const found = ConsolemContract.operationOf(spec, method, path);
    // 404 на адрес, которого нет в контракте, — правильный ответ, сверять нечего
    if (found || res.status !== 404) {
      recorded.push({ method, template: found ? found.template : path.split("?")[0], status: res.status, body: res.body, headers: res.headers || {}, kind: "http" });
    }
    return res;
  }

  class Failure extends Error {}
  // Тесту нечего проверить у этой системы (нет подходящего объекта): ApiTest.skip(причина) — строка SKIP, а не провал
  class Skip extends Error {}
  const skip = (reason) => {
    throw new Skip(reason);
  };
  // Тест вызвал операцию, которой нет в capabilities.operations, и не назвал её в needs. Служебные вызовы harness
  // (поток watch, /test/…, /reference, /kinds) идут через raw мимо защиты: ловится только то, что делает тест
  class Undeclared extends Error {
    constructor(op) {
      super(op);
      this.op = op;
    }
  }
  function guard(method, path) {
    const op = CAPS && ConsolemTestLayers.undeclaredOperation(spec, CAPS, method, path);
    if (op) throw new Undeclared(op);
  }
  // Служебная операция стенда (тег test-support), кроме POST /test/reset, — необязательна: стенд, чья система её не умеет,
  // отвечает 404 NO_ROUTE, как на любую необъявленную операцию, и тест пропускается (запрос ngp 142914Z). 404 NOT_FOUND —
  // маршрут есть, нет вида или объекта: это ответ, а не пропуск
  async function guardedCall(method, path, body, headers) {
    guard(method, path);
    const res = await raw(method, path, body, headers);
    if (res.status === 404 && res.body && res.body.code === "NO_ROUTE") {
      const found = ConsolemContract.operationOf(spec, method, path);
      const op = found && found.op;
      if (op && (op.tags || []).includes("test-support") && op.operationId !== "testReset") skip(`стенд не умеет служебную операцию ${op.operationId} (404 NO_ROUTE)`);
    }
    return res;
  }
  const fmt = (v) => JSON.stringify(v);
  // assert.eq сравнивает значения, а не запись: порядок ключей объекта в JSON ничего не значит (бэкенд на Go отдаёт их по
  // алфавиту), порядок элементов массива — значит (запрос ngp 202940Z). Ключи объектов — по алфавиту, на любой глубине
  const canon = (v) => v && typeof v.toJSON === "function" ? canon(v.toJSON()) : Array.isArray(v) ? v.map(canon)
    : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
  const assert = {
    ok(cond, msg) {
      if (!cond) throw new Failure(msg || "условие не выполнено");
    },
    eq(actual, expected, msg) {
      if (fmt(canon(actual)) !== fmt(canon(expected))) throw new Failure(`${msg || "значение"}: ${fmt(actual)} вместо ${fmt(expected)}`);
    },
    status(res, status, code, msg) {
      const got = `${res.status}${res.body && res.body.code ? " " + res.body.code : ""}`;
      const want = `${status}${code ? " " + code : ""}`;
      if (res.status !== status || (code && (!res.body || res.body.code !== code))) {
        throw new Failure(`${msg || "ответ"}: ${got} вместо ${want}${res.body && res.body.message ? ` — ${res.body.message}` : ""}`);
      }
    },
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const resetBody = (opts) => ({
    fixture: fixtureName,
    fixturePatch: (opts && opts.fixturePatch) || undefined,
    freezeClock: frozen ? undefined : false,
    actAs: (opts && opts.actAs) || undefined,
  });

  // Тест, который идёт сейчас: его потоки закрываются, когда он закончился; окружение снятого по пределу времени теста
  // больше не ходит к серверу (иначе его запоздалые запросы попали бы в следующий тест)
  let running = null;
  // Окружение теста: стенд сброшен, часы стоят (или идут с ?clock=real). fixturePatch — изменения набора на этот тест
  async function makeEnv(opts) {
    const owner = running;
    const guarded = (method, path, body, headers) => {
      if (owner && owner.over) throw new Failure(`тест уже снят по пределу времени: ${method} ${path} не отправлен`);
      return guardedCall(method, path, body, headers);
    };
    if (owner && owner.over) throw new Failure("тест уже снят по пределу времени");
    const reset = await raw("POST", "/test/reset", resetBody(opts));
    if (reset.status !== 200) throw new Error(`Тестовый стенд не сбросился: POST /test/reset → ${reset.status}`);
    const env = {
      frozen,
      // Встроенный сервер (без ?api= или петлёй): формулы стенда — только ему, у настоящей системы данные свои
      builtin: !apiBase || apiBase === "loopback",
      now: Date.parse(reset.body.now),
      call: (method, path, body, headers) => guarded(method, path, body, headers),
      async ok(method, path, body, headers) {
        const res = await guarded(method, path, body, headers);
        if (res.status >= 400) throw new Failure(`${method} ${path} → ${res.status} ${res.body && res.body.code} ${res.body && res.body.message}`);
        return res.body;
      },
      // Поток ответа на POST: сообщения по порядку; каждое сверяется со схемой
      async stream(path, body) {
        const got = [];
        guard("POST", path);
        await api.stream(path, body, (m) => {
          got.push(m);
          recorded.push({ method: "POST", template: path, status: 200, body: m, kind: "sse" });
        });
        return got;
      },
      // Перечень целиком: тесту можно дочитать его до конца, форме нельзя
      async pages(path) {
        const out = [];
        let cursor = null;
        do {
          const sep = path.includes("?") ? "&" : "?";
          const res = await env.ok("GET", path + (cursor ? `${sep}cursor=${encodeURIComponent(cursor)}` : ""));
          out.push(...res.items);
          cursor = res.nextCursor || null;
        } while (cursor);
        return out;
      },
      // Объекты /units — строки и есть объекты целиком: дочитывать нечего
      list: (path) => env.pages(path),
      // Состав папки — объекты папки (Unit.folders) страницами
      folderIds: async (id) => (await env.pages(`/units?folderId=${id}&limit=1000`)).map((u) => u.uid),
      // Права целиком: снимок и его перечни. Для проверок, которые смотрят всё сразу
      async access() {
        const a = JSON.parse(JSON.stringify(await env.ok("GET", "/access")));
        // Группы — только у системы, которая объявила listAccessGroups (с 0.77.0): без неё групп нет
        const [users, groups, history, cellHistory] = await Promise.all(["users", "groups", "history", "cell-history"]
          .map((k) => (k === "groups" && !can("listAccessGroups") ? [] : env.pages(`/access/${k}`))));
        const roles = await Promise.all(a.roles.map(async ({ objectAccessCount, ...r }) => {
          const objs = await env.pages(`/access/roles/${r.id}/objects`);
          return Object.assign(r, { objectAccess: Object.fromEntries(objs.map((x) => [x.objectId, x.levels])) });
        }));
        return Object.assign(a, { roles, users, groups, history, cellHistory });
      },
      // Версия записи для If-Match — из ETag свежего чтения, как у клиента, который только что её открыл
      async etag(path) {
        const res = await guarded("GET", path);
        if (res.status !== 200) throw new Failure(`GET ${path} → ${res.status}`);
        if (!res.headers.etag) throw new Failure(`GET ${path}: нет заголовка ETag`);
        return res.headers.etag;
      },
      // Время идёт вперёд, сервер выполняет всё, что за это время должно было сработать. Только при
      // остановленных часах: тест, который его вызывает, объявляет needs: ["clock"] или проверяет env.frozen
      async advance(sec) {
        if (!frozen) throw new Failure("часы идут по-настоящему: /test/clock не вызывается — тесту нужно needs: [\"clock\"]");
        const res = await guarded("POST", "/test/clock", { advanceSec: sec });
        if (res.status !== 200) throw new Failure(`POST /test/clock → ${res.status}`);
        env.now = Date.parse(res.body.now);
        return res.body.fired;
      },
      // Пусть пройдёт время: часы стоят — сдвинуть, идут — подождать
      wait: (sec) => (frozen ? env.advance(sec) : sleep(sec * 1000)),
      // Ждать результата: fn() вернула не пустое — это и есть ответ. Часы стоят — сдвигать по секунде,
      // идут — спрашивать четыре раза в секунду. Не дождались за maxSec — провал с тем, чего ждали
      async until(fn, what, maxSec = 60) {
        for (let waited = 0; ; ) {
          const got = await fn();
          if (got) return got;
          if (waited >= maxSec) throw new Failure(`не дождались за ${maxSec} с: ${what}`);
          if (frozen) {
            await env.advance(1);
            waited += 1;
          } else {
            await sleep(250);
            waited += 0.25;
          }
        }
      },
      // Правка act() — и каждую ветку, у которой сменились дети, назвал tree.changed (BACKEND.md, «tree.changed»): клиент
      // перечитывает только названные. ids — ветки, за которыми следить: uid объектов и узлы групп; какие из них сменились,
      // показывает GET /tree/children до и после. Ответ — эти ветки, [раскладка, ветка]
      async treeTold(ids, act) {
        const { layouts } = await env.ok("GET", "/kinds");
        const at = layouts.flatMap((l) => ids.map((id) => [l.id, id]));
        const kids = ([layout, id]) => `/tree/children?layout=${encodeURIComponent(layout)}&parentId=${encodeURIComponent(id)}&limit=1000`;
        const read = async () => {
          const out = [];
          for (const b of at) out.push((await env.call("GET", kids(b))).status === 404 ? null : (await env.pages(kids(b))).map((n) => n.id).join());
          return out;
        };
        const before = await read();
        const told = new Set();
        const stop = subscribeForTest((m) => m.type === "tree.changed" && m.parentIds.forEach((id) => told.add(`${m.layout} ${id}`)), []);
        await settle();
        await act();
        const after = await read();
        const changed = at.filter((b, i) => before[i] !== null && after[i] !== null && before[i] !== after[i]);
        assert.ok(changed.length, `ни одна ветка не сменилась: ${ids.join(", ")}`);
        // Сервер копит ветки и шлёт их не чаще раза в секунду; встроенный — вместе с ответом на следующий запрос
        const missed = () => changed.map((b) => b.join(" ")).filter((x) => !told.has(x));
        for (let n = 0; n < 10; n++) {
          await env.ok("GET", "/me");
          await settle();
          if (!missed().length) break;
          await env.wait(1);
        }
        stop();
        assert.eq(missed(), [], "дети сменились, а tree.changed ветку не назвал");
        return changed;
      },
      // Операция завершилась
      finished: (id, maxSec) =>
        env.until(async () => {
          const op = await env.ok("GET", `/operations/${id}`);
          return op.state === "done" && op;
        }, `операция ${id} завершилась`, maxSec),
      // Операция до конца: запустить и дождаться
      async runOperation(body) {
        const res = await guarded("POST", "/operations", body);
        assert.status(res, 202, null, "POST /operations");
        return env.finished(res.body.id, 100);
      },
    };
    return env;
  }

  let keySeq = 0;
  const key = () => `test-${Date.now().toString(36)}-${++keySeq}`;

  // needs — что тесту нужно от системы: operationId, "type:<вид устройства>", "feature:<возможность>",
  // "kind:<вид объекта>", "implements:<профиль>", "prop:<вид>.<свойство>" (по GET /kinds), "clock" — остановленные часы,
  // "layout:<id>" — система объявила раскладку дерева (GET /kinds → layouts),
  // "section:<id>" — система объявила раздел приложения (GET /reference → capabilities.sections; поля нет — раздела нет),
  // "ruleAction:<source>.<action>" — действие правила есть в каталоге системы (GET /reference → ruleActions),
  // "ruleFeature:<имя>" — логика правила есть у системы (GET /reference → ruleFeatures),
  // "profile:<id>[@M.m]" — профиль объявлен (и его версия не младше M.m),
  // "profileProp:<id>.<поле>" — поле есть в списке профиля у системы (GET /kinds → profiles[].properties или status; система
  // вправе отдать список короче файла профиля). У теста слоя профиля prop:<вид>.<поле> требует и этого, если поле — из файла
  // профиля. Чего нет — тест пропускается (SKIP) и не
  // считается провалом. file — файл теста: ?only= отбирает и по имени теста, и по файлу (api-units).
  // layer — чью договорённость проверяет тест: "mechanism", "video" или "profile:<id>"; без него — слой файла (fileLayer).
  // Слой профиля добавляет в needs условие profile:<id> (с @since, если задан since)
  const scriptFile = () => (document.currentScript ? (document.currentScript.getAttribute("src") || "").split("/").pop().replace(/\.js$/, "") : "");
  const fileLayers = {};
  // Слой по умолчанию для тестов файла; один вызов на файл, до первого test()
  function fileLayer(layer) {
    const file = scriptFile();
    if (Object.prototype.hasOwnProperty.call(fileLayers, file)) throw new Error("fileLayer: слой файла уже задан");
    fileLayers[file] = layer;
  }
  function test(name, fn, opts) {
    const file = scriptFile();
    const layer = (opts && opts.layer) || fileLayers[file] || null;
    const since = (opts && opts.since) || null;
    const needs = ((opts && opts.needs) || []).slice();
    const parsed = layer && ConsolemTestLayers.parseLayer(layer);
    if (parsed && parsed.type === "profile") {
      const cond = since ? `${layer}@${since}` : layer;
      if (!needs.includes(cond)) needs.push(cond);
    }
    tests.push({ name, fn, needs, file, layer, since });
  }
  // test с таблицей префиксов [[начало имени, слой]…]: слой теста — по началу имени; остальные — слой файла.
  // Явный opts.layer сильнее префикса; если оба есть и различаются — ошибка при загрузке файла (имя теста в тексте)
  function prefixLayers(table) {
    return (name, fn, opts) => {
      const hit = table.find(([prefix]) => name.startsWith(prefix));
      if (hit && opts && opts.layer && opts.layer !== hit[1]) throw new Error(`prefixLayers: у теста «${name}» слой ${opts.layer} расходится со слоем ${hit[1]} по префиксу «${hit[0]}»`);
      test(name, fn, hit && !(opts && opts.layer) ? Object.assign({}, opts, { layer: hit[1] }) : opts);
    };
  }
  // Реестр тестов без запуска: needs — уже с условием profile:; files — слой каждого файла (null — не задан)
  const registry = () => ({
    files: Object.assign({}, fileLayers),
    tests: tests.map(({ name, file, layer, since, needs }) => ({ name, file, layer, since, needs: needs.slice() })),
  });
  // Профили системы (GET /kinds) — строятся после чтения видов
  let DECLARED = new Map();
  // Вид, с которым тест может работать: система его объявила (GET /kinds), и объект этого вида можно завести (create) или он
  // есть в наборе. Вид, объявленный только ради каталога правил (профиль «один домен»: события датчика, источника, единиц
  // СКУД и выход реле, а объектов нет и завести их нельзя), тестам объектов не годится
  const usableKind = (code) => !!KINDS && KINDS.items.some((k) => k.kind === code && ((k.capabilities || []).includes("create") || ((RAW && RAW.units) || []).some((u) => u.kind === code)));
  function lacks(needs) {
    return needs.filter((n) => {
      if (n === "clock") return !frozen;
      // type:<вид> — вид, который объявила система (GET /kinds): видов устройств в capabilities у универсальной модели нет
      if (n.startsWith("type:")) return !usableKind(n.slice(5));
      if (n.startsWith("feature:")) return !CAPS.features.includes(n.slice(8));
      // ruleField:<свойство> — необязательное свойство правила система исполняет: оно в reference.ruleFields или списка нет (0.90.0)
      if (n.startsWith("ruleField:")) return !!(REF && REF.ruleFields) && !REF.ruleFields.includes(n.slice(10));
      // policyField:<поле> — поле политики входа система исполняет: оно в reference.access.policyFields или списка нет (0.90.0)
      if (n.startsWith("policyField:")) {
        const list = REF && REF.access && REF.access.policyFields;
        return !!list && !list.includes(n.slice(12));
      }
      if (n.startsWith("kind:")) return !usableKind(n.slice(5));
      // action:<вид>/<команда> — команду объявил вид (UnitKind.actions): команды, добавленные позже (defaults и readConfig
      // камеры с 0.10.0), у системы без них — SKIP, а не провал. action:<вид>/<команда>/<параметр>[=<значение>] — и параметр
      // команды объявлен (params.properties), со значением — и оно в его enum: у record камеры набора one-domain duration — только
      // min, правило «до конца события» система не исполняет
      if (n.startsWith("action:")) {
        const [k, a, f] = n.slice(7).split("/");
        const [name, value] = (f || "").split("=");
        const x = KINDS && KINDS.items.find((i) => i.kind === k);
        const has = (y) => { const s = ((y.params || {}).properties || {})[name]; return !!s && (value === undefined || !s.enum || s.enum.includes(value)); };
        return !x || !(x.actions || []).some((y) => y.id === a && (!f || has(y)));
      }
      // cap:<вид>:<capability> — что система умеет с видом (UnitKind.capabilities): завести, удалить домен или том
      if (n.startsWith("cap:")) {
        const at = n.lastIndexOf(":");
        const k = KINDS && KINDS.items.find((x) => x.kind === n.slice(4, at));
        return !k || !(k.capabilities || []).includes(n.slice(at + 1));
      }
      // under:<вид> — вид заводится под существующим объектом (createParents не пуст), а не только с новым родителем
      if (n.startsWith("under:")) return !KINDS || !KINDS.items.some((k) => k.kind === n.slice(6) && (k.createParents || []).length);
      // class:<класс> — класс доступа, который объявляет хоть один вид (access.class или access.also[].class): в профиле «один домен» нет tel
      if (n.startsWith("class:")) return !KINDS || !KINDS.items.some((k) => k.access && [k.access.class].concat((k.access.also || []).map((x) => x.class)).includes(n.slice(6)));
      // prop:<вид>.<свойство> — свойство есть в схеме вида (GET /kinds): свойства, добавленные позже (запись треков det с 0.13.0),
      // у системы без них — SKIP, а не провал
      // У теста слоя профиля (в needs — profile:<id>) свойство профиля — ещё и в списке профиля у системы (GET /kinds →
      // profiles[].properties): система вправе отдать список короче файла профиля (ответ на запрос ngp 193101Z), тогда — SKIP
      if (n.startsWith("prop:")) {
        const [k, f] = n.slice(5).split(".");
        const x = KINDS && KINDS.items.find((i) => i.kind === k);
        if (!x || !usableKind(k) || !(((x.schema || {}).properties || {})[f])) return true;
        return needs.some((c) => c.startsWith("profile:") && profileFieldMissing(c.slice(8).split("@")[0], f, "properties"));
      }
      // profileProp:<профиль>.<поле> — поле есть в списке профиля у системы: GET /kinds → profiles[].properties или status
      if (n.startsWith("profileProp:")) {
        const m = /^profileProp:(.+\/\d+)\.(.+)$/.exec(n);
        return !m || !serverProfile(m[1]) || (profileFieldMissing(m[1], m[2], "properties") && profileFieldMissing(m[1], m[2], "status"));
      }
      if (n.startsWith("profile:")) return !!ConsolemTestLayers.profileLack(n, DECLARED);
      if (n.startsWith("implements:")) return !KINDS || !KINDS.items.some((k) => (k.implements || []).includes(n.slice(11)) && usableKind(k.kind));
      // layout:<id> — раскладку дерева объявила система (GET /kinds → layouts): тесты раскладок VMS на системе без них — SKIP
      if (n.startsWith("layout:")) return !KINDS || !(KINDS.layouts || []).some((l) => l.id === n.slice(7));
      // ruleAction:<source>.<action> — действие правила есть в каталоге системы (GET /reference → ruleActions): раскладки клиента
      // client.layout на системе без них — SKIP
      // ruleAction:<вид>.<команда> (с 0.78.0) — команда вида с ruleAction: true (detect, scan камеры): система без неё — SKIP
      if (n.startsWith("ruleAction:")) {
        const [src, act] = n.slice(11).split(".");
        if (REF && (REF.ruleActions || []).some((a) => a.source === src && a.action === act)) return false;
        const k = KINDS && KINDS.items.find((i) => i.kind === src);
        return !k || !(k.actions || []).some((a) => a.id === act && a.ruleAction);
      }
      // ruleCheck:<what> (с 0.78.0) — проверку шага check объявила система (GET /reference → ruleChecks)
      if (n.startsWith("ruleCheck:")) return !REF || !(REF.ruleChecks || []).some((c) => c.what === n.slice(10));
      // ruleEvent:<вид>.<событие> (с 0.78.0) — событие вида годится триггером правила (UnitKind.events, rule не false):
      // система, где событие только для журнала, — SKIP
      if (n.startsWith("ruleEvent:")) {
        const at = n.indexOf(".", 10), k = KINDS && KINDS.items.find((i) => i.kind === n.slice(10, at));
        return !k || !(k.events || []).some((e) => e.id === n.slice(at + 1) && e.rule !== false);
      }
      // kindEvent:<вид>.<событие> — событие объявлено у вида (UnitKind.events), в том числе только для журнала (rule: false):
      // система, которая событие не шлёт и не объявила, — SKIP (запрос ngp 113217Z)
      if (n.startsWith("kindEvent:")) {
        const at = n.indexOf(".", 10), k = KINDS && KINDS.items.find((i) => i.kind === n.slice(10, at));
        return !k || !(k.events || []).some((e) => e.id === n.slice(at + 1));
      }
      // ruleFeature:<имя> — логику правила объявила система (GET /reference → ruleFeatures): диапазон в match (matchRange, с 0.58.0)
      if (n.startsWith("ruleFeature:")) return !REF || !(REF.ruleFeatures || []).includes(n.slice(12));
      // section:<id> — раздел приложения объявила система (capabilities.sections): без объявления тест пропускается
      if (n.startsWith("section:")) return !((CAPS.sections || []).some((x) => x.id === n.slice(8)));
      // Служебные операции стенда (testEvent, testStreamElsewhere) в capabilities не входят: до вызова считаются доступными (не умеет — 404 NO_ROUTE и SKIP в guardedCall), а в needs
      // их называют ради покрытия — тест, который не шёл (нет вида), освобождает и их
      if (allOps().some((o) => o.test && o.id === n)) return false;
      return !CAPS.operations.includes(n);
    });
  }
  const can = (need) => !lacks([need]).length;
  // Профиль, как его объявила система (GET /kinds → profiles), и профиль из файла (раздел profiles набора: api/profiles/)
  const serverProfile = (id) => (KINDS && (KINDS.profiles || []).find((p) => p.id === id)) || null;
  const fileProfile = (id) => ((RAW && RAW.profiles) || []).find((p) => p.id === id) || null;
  // Поле профиля, которого нет в списке системы. Поле не из файла профиля (своё у вида) — не в счёт; профиль не объявлен —
  // это скажет условие profile:
  function profileFieldMissing(id, field, list) {
    const own = serverProfile(id);
    if (!own) return false;
    const file = fileProfile(id);
    if (list === "properties" && file && !(file.properties || []).includes(field)) return false;
    return !(own[list] || []).includes(field);
  }

  // Операции контракта, которые тесты не обязаны вызывать (пусто — покрыто всё). Выход (signOut) на внешнем бэкенде
  // тесты не вызывают: он закрыл бы сессию самого прогона (0.108.0, запрос ngp 212537Z, п. 7)
  const NOT_COVERED = apiBase && apiBase !== "loopback" ? ["DELETE /session"] : [];

  // layerLines — строки LAYER (итог по слоям): в #apitest-layers, в консоль и в тело ?report= перед итогом
  function finish(lines, layerLines, summary, failed) {
    const reportTo = params.get("report");
    if (reportTo) fetch(reportTo, { method: "POST", body: lines.concat(layerLines, summary, `RESULT ${failed ? "fail" : "pass"}`).join("\n") }).catch(() => {});
    document.documentElement.dataset.apitest = failed ? "fail" : "pass";
    lines.forEach((l) => console.log(`APITEST ${l}`));
    layerLines.forEach((l) => console.log(`APITEST ${l}`));
    console.log(`APITEST ${summary}`);
    document.getElementById("apitest-summary").textContent = summary;
    const box = document.getElementById("apitest-layers");
    if (box) box.textContent = layerLines.join("\n");
    document.getElementById("apitest-log").textContent = lines.join("\n");
  }

  const declared = new Set();
  const loaded = (name) => declared.add(name);

  async function run() {
    const lines = [`INFO  Сервер: ${apiBase === "loopback" ? "петля: встроенный сервер по сети" : apiBase || "встроенный сервер прототипа"}; набор ${fixtureName}; часы ${frozen ? "остановлены" : "идут по-настоящему"}`];
    let failed = 0;
    if (!FX) {
      lines.push(`FAIL  Набор ${fixtureName} есть — в api/fixture.js только: ${Object.keys(window.CONSOLEM_FIXTURES || {}).join(", ")}`);
      return finish(lines, [], "Тесты API не запущены: нет набора", true);
    }
    try {
      api = await connect();
    } catch (err) {
      lines.push(`FAIL  Тестовый стенд доступен — ${err.message}`);
      return finish(lines, [], "Тесты API не запущены: стенд недоступен", true);
    }
    // Поток стенда наблюдает весь набор: сверка схем должна видеть и события устройств. Список — сразу в запросе открытия
    // (GET /stream?watch=…), а не PUT наблюдения на hello: PUT мог бы уйти на другой экземпляр бэкенда и получить 404
    openStream((message) => recorded.push({ method: "GET", template: "/stream", status: 200, body: message, kind: "stream" }), FX.domains.map((d) => d.id).concat(FX.servers.map((s) => s.id)).slice(0, 200));
    const probe = await api.raw("POST", "/test/reset", resetBody()).catch((err) => ({ status: 0, error: err }));
    if (probe.status !== 200) {
      const why =
        probe.status === 0
          ? `сервер не ответил: нет сети, неверный адрес или бэкенд не разрешает запросы со страницы (CORS)${location.protocol === "file:" ? ". Страница открыта с диска: браузер шлёт Origin: null или Origin: file:// (зависит от браузера и его версии) — стенд должен пускать оба (BACKEND.md, CORS)" : ""}`
          : `POST /test/reset → ${probe.status}${probe.body && probe.body.message ? ` (${probe.body.message})` : ""}: на сервере нет служебных операций тестового стенда, набора ${fixtureName}${frozen ? " или остановки часов (?clock=real)" : ""}`;
      lines.push(`FAIL  Тестовый стенд доступен — ${why}`);
      return finish(lines, [], "Тесты API не запущены: стенд недоступен", true);
    }
    const ref = await api.raw("GET", "/reference");
    CAPS = ref.status === 200 && ref.body && ref.body.capabilities;
    REF = ref.status === 200 ? ref.body : null;
    if (!CAPS) {
      lines.push(`FAIL  Система объявляет возможности — GET /reference → ${ref.status}, нет capabilities`);
      return finish(lines, [], "Тесты API не запущены: неизвестно, что умеет система", true);
    }
    if (CAPS.operations.includes("listKinds")) {
      const kinds = await api.raw("GET", "/kinds");
      KINDS = kinds.status === 200 ? kinds.body : null;
    }
    DECLARED = ConsolemTestLayers.declaredProfiles(KINDS, usableKind);
    const undeclared = allOps().filter((op) => !op.test && !CAPS.operations.includes(op.id));
    lines.push(`INFO  Возможности: операций ${CAPS.operations.length}, видов ${KINDS ? KINDS.items.length : 0}, необязательных ${CAPS.features.length}${undeclared.length ? `; не поддержаны: ${undeclared.map((o) => o.id).join(", ")}` : ""}`);
    // Файлы тестов загрузились целиком: каждый в конце объявляет себя (loaded)
    const files = [...document.scripts].map((x) => (x.getAttribute("src") || "").split("/").pop()).filter((n) => /^api-.+\.js$/.test(n));
    const broken = files.filter((n) => !declared.has(n)).map((n) => `${n} не загрузился целиком`).concat(window.API_LOAD_ERRORS || []);
    if (broken.length) {
      failed += 1;
      lines.push(`FAIL  Файлы тестов загрузились — ${broken.join("; ")}`);
    } else lines.push(`PASS  Файлы тестов загрузились — ${files.length}`);
    let cross = 1; // сквозные проверки, у которых есть строка в отчёте: число идёт в итог
    const only = params.get("only");
    const layerParam = params.get("layer");
    const wanted = layerParam ? layerParam.split(",").map((x) => x.trim()).filter(Boolean) : [];
    const unlayered = tests.filter((t) => !t.layer || !ConsolemTestLayers.parseLayer(t.layer)).map((t) => t.name);
    if (unlayered.length) {
      failed += 1;
      lines.push(`FAIL  У каждого теста есть слой — без слоя: ${unlayered.join("; ")}`);
    } else lines.push(`PASS  У каждого теста есть слой — ${tests.length} тестов`);
    cross += 1;
    // Отбор слоёв: неизвестный слой или слой без тестов — отказ до прогона
    const bad = wanted.find((x) => !ConsolemTestLayers.parseLayer(x));
    const empty = bad === undefined ? wanted.find((x) => !tests.some((t) => t.layer === x)) : undefined;
    if (bad !== undefined || empty !== undefined) {
      lines.push(bad !== undefined ? `FAIL  Отбор слоёв — неизвестный слой «${bad}»` : `FAIL  Отбор слоёв — нет тестов слоя ${empty}`);
      return finish(lines, [], `Тесты API не запущены: ${bad !== undefined ? "неизвестный слой" : "слой без тестов"}`, true);
    }
    // Тесты вне отбора не идут и строк не дают; ?only= и ?layer= действуют вместе
    const selected = tests.filter((t) => (!only || t.name === only || t.file === only) && (!wanted.length || wanted.includes(t.layer)));
    const stats = new Map();
    const stat = (t) => {
      if (!stats.has(t.layer)) stats.set(t.layer, { pass: 0, fail: 0, skip: 0 });
      return stats.get(t.layer);
    };
    const mark = (t) => `[${ConsolemTestLayers.layerTitle(t.layer)}] `;
    let skipped = 0;
    let slowest = null;
    // Операции из needs пропущенных тестов: тест не шёл, потому что системе нечего показать (нет вида, профиля или возможности), — покрытие их не требует
    const waived = new Set();
    for (const t of selected) {
      const missing = lacks(t.needs);
      if (missing.length) {
        skipped += 1;
        stat(t).skip += 1;
        if (missing.some((n) => /^(kind|implements|under|cap|profile|profileProp|feature):/.test(n))) t.needs.forEach((n) => waived.add(n));
        // Не хватило условия profile: — причина из profileLack, иначе прежнее «система не умеет»
        const lack = missing.find((n) => n.startsWith("profile:"));
        const word = (n) => {
          if (n === "clock") return "остановленные часы";
          const pp = /^profileProp:(.+\/\d+)\.(.+)$/.exec(n);
          if (pp) return `${n} (поля ${pp[2]} нет в списке профиля ${pp[1]} у системы)`;
          return n;
        };
        lines.push(`SKIP  ${mark(t)}${t.name} — ${lack ? ConsolemTestLayers.profileLack(lack, DECLARED) : `система не умеет: ${missing.map(word).join(", ")}`}`);
        continue;
      }
      const run = { streams: [], over: false };
      running = run;
      const started = Date.now();
      let timer = null;
      try {
        // Предел времени одного теста: превышение — FAIL этого теста, прогон идёт дальше
        const limit = new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            run.over = true;
            reject(new Failure(`тест не закончился за ${TEST_LIMIT_SEC} с — снят по пределу времени (api/TESTS.md, «Предел времени теста»)`));
          }, TEST_LIMIT_SEC * 1000);
        });
        const note = await Promise.race([Promise.resolve().then(() => t.fn()), limit]);
        stat(t).pass += 1;
        lines.push(`PASS  ${mark(t)}${t.name}${note ? ` — ${note}` : ""}`);
      } catch (err) {
        if (err instanceof Skip) {
          skipped += 1;
          stat(t).skip += 1;
          t.needs.forEach((n) => waived.add(n));
          lines.push(`SKIP  ${mark(t)}${t.name} — ${err.message}`);
          continue;
        }
        if (err instanceof Undeclared) {
          if (!apiBase || apiBase === "loopback") {
            // Встроенный сервер объявляет всё, что умеет: необъявленный вызов — ошибка теста
            failed += 1;
            stat(t).fail += 1;
            lines.push(`FAIL  ${mark(t)}${t.name} — тест вызвал операцию ${err.op}, которую система не объявила; назвать её в needs`);
          } else {
            // Стенд бэкенда умеет не всё: тест пропускается, как при нехватке needs
            skipped += 1;
            stat(t).skip += 1;
            t.needs.forEach((n) => waived.add(n));
            lines.push(`SKIP  ${mark(t)}${t.name} — система не объявила операцию ${err.op}; тест не назвал её в needs`);
          }
          continue;
        }
        failed += 1;
        stat(t).fail += 1;
        lines.push(`FAIL  ${mark(t)}${t.name} — ${err instanceof Failure ? err.message : err && err.stack ? err.stack.split("\n").slice(0, 2).join(" ") : JSON.stringify(err)}`);
      } finally {
        // Потоки, которые тест открыл (subscribeForTest), закрываются при любом исходе: незакрытые заняли бы соединения
        // браузера к стенду (по HTTP/1.1 их не больше шести), и следующий тест ждал бы свободного без конца
        clearTimeout(timer);
        running = null;
        run.streams.forEach((stop) => {
          try {
            stop();
          } catch (e) {
            /* поток уже закрыт */
          }
        });
        const took = (Date.now() - started) / 1000;
        if (!slowest || took > slowest.sec) slowest = { sec: took, name: t.name };
      }
    }
    if (slowest) lines.push(`INFO  Самый долгий тест — ${slowest.sec.toFixed(1)} с: ${slowest.name}; предел одного теста — ${TEST_LIMIT_SEC} с`);
    // Итог по слоям: механизм, профили по id, API видео; слой — если в прогоне был хоть один его тест
    const layerLines = [];
    const order = (l) => (l === "mechanism" ? "0" : l === "video" ? "2" : `1${l}`);
    [...stats.keys()].sort((a, b) => (order(a) < order(b) ? -1 : 1)).forEach((l) => {
      const st = stats.get(l);
      const parsed = ConsolemTestLayers.parseLayer(l);
      const title = ConsolemTestLayers.layerTitle(l);
      if (parsed.type === "profile" && !DECLARED.has(parsed.profile)) {
        layerLines.push(`LAYER ${title} — не объявлен, пропущено ${st.skip}`);
        return;
      }
      const version = parsed.type === "profile" && DECLARED.get(parsed.profile).version;
      layerLines.push(`LAYER ${title}${version ? ` ${version}` : ""} — прошли ${st.pass}, не прошли ${st.fail}, пропущено ${st.skip}`);
    });
    // Поток: последние сообщения могли ещё не дойти
    await new Promise((resolve) => setTimeout(resolve, 50));
    const problems = ConsolemContract.problems(spec, recorded);
    if (problems.length) {
      failed += 1;
      lines.push(`FAIL  Ответы соответствуют openapi.json — расхождений ${problems.length}: ${problems.slice(0, 12).join("; ")}`);
    } else lines.push(`PASS  Ответы соответствуют openapi.json — ${recorded.length} ответов и сообщений потока`);
    cross += 1;
    if (only) return finish(lines, layerLines, failed ? `Тесты API: ${failed} не прошли` : "Тесты API: прошли", failed);
    // Необъявленные операции — 404 NO_ROUTE до разбора тела и адреса: клиент так узнаёт «не поддержано»
    const wrongRoute = [];
    for (const op of undeclared) {
      const res = await api.raw(op.method, op.path.replace(/\{\w+\}/g, "00000000-0000-4000-8000-000000000000"), op.method === "GET" || op.method === "DELETE" ? undefined : {});
      if (res.status !== 404 || !res.body || res.body.code !== "NO_ROUTE") wrongRoute.push(`${op.id} → ${res.status} ${(res.body && res.body.code) || ""}`);
    }
    if (wrongRoute.length) {
      failed += 1;
      lines.push(`FAIL  Неподдержанные операции отвечают 404 NO_ROUTE — ${wrongRoute.join("; ")}`);
    } else lines.push(`PASS  Неподдержанные операции отвечают 404 NO_ROUTE — ${undeclared.length ? undeclared.length : "система объявила все операции"}`);
    cross += 1;
    if (wanted.length) {
      lines.push("INFO  Покрытие операций проверяется только при полном прогоне");
      const total = selected.length - skipped + cross;
      const skip = skipped ? `, пропущено ${skipped} — система этого не умеет` : "";
      return finish(lines, layerLines, failed ? `Тесты API: ${failed} из ${total} не прошли${skip}` : `Тесты API: все ${total} прошли${skip}`, failed);
    }
    // Покрытие — по объявленным операциям; служебные стенда — те, что нужны в этом режиме часов
    const called = new Set(recorded.map((r) => `${r.method} ${r.template}`));
    const ops = allOps().filter((op) => (op.test ? op.id !== "testClock" || frozen : CAPS.operations.includes(op.id))).map((op) => `${op.method} ${op.path}`);
    const opId = new Map(allOps().map((o) => [`${o.method} ${o.path}`, o.id]));
    const uncovered = ops.filter((op) => !called.has(op) && !NOT_COVERED.includes(op) && !waived.has(opId.get(op)));
    if (uncovered.length) {
      failed += 1;
      lines.push(`FAIL  Каждая объявленная операция покрыта тестами — без тестов: ${uncovered.join(", ")}`);
    } else {
      // Операции, которых не вызвал ни один прошедший тест: их освободили пропущенные тесты (нет вида, профиля, возможности)
      const waivedOnly = ops.filter((op) => !called.has(op) && !NOT_COVERED.includes(op));
      lines.push(`PASS  Каждая объявленная операция покрыта тестами — ${ops.length - NOT_COVERED.length} операций${NOT_COVERED.length ? `, исключения: ${NOT_COVERED.join(", ")}` : ""}; только по освобождению пропущенным тестом: ${waivedOnly.length}${waivedOnly.length ? ` (${waivedOnly.join(", ")})` : ""}`);
    }
    cross += 1;
    const total = selected.length - skipped + cross;
    const skip = skipped ? `, пропущено ${skipped} — система этого не умеет` : "";
    finish(lines, layerLines, failed ? `Тесты API: ${failed} из ${total} не прошли${skip}` : `Тесты API: все ${total} прошли${skip}`, failed);
  }

  // Операции контракта: метод, путь, operationId, служебная ли (test-support)
  function allOps() {
    return Object.entries(spec.paths).flatMap(([path, item]) =>
      Object.entries(item)
        .filter(([m]) => ["get", "post", "put", "patch", "delete"].includes(m))
        .map(([m, o]) => ({ method: m.toUpperCase(), path, id: o.operationId, test: (o.tags || []).includes("test-support") }))
    );
  }

  // Поток со списком наблюдаемых в запросе открытия: GET /stream?watch=<ids>. Клиент (api/client.js) открывает поток без
  // списка, а reopen(ids) — заново, со списком; первый поток закрыт до подключения. У встроенного сервера hello первого потока
  // уже поставлен в очередь — его пропускаем, чтобы тест видел один hello
  function openStream(fn, watch) {
    const ids = (watch || []).filter(Boolean);
    let stale = 0;
    const stop = api.subscribe((m) => {
      if (m.type === "stream.hello" && stale > 0) {
        stale -= 1;
        return;
      }
      fn(m);
    });
    if (ids.length) {
      stop.reopen(ids);
      if (!apiBase) stale = 1;
    }
    return stop;
  }
  // Сообщения потока для одного теста; возвращает «отписаться» (с reopen(ids) — переоткрыть со списком). По сети поток
  // подключается не сразу, а события до подключения не досылаются: settle() — дождаться подключения (и доставки после
  // действий). watch — какие объекты наблюдать: их события приходят только наблюдающим; список уходит в запросе открытия.
  // Поток закрывает сам стенд, когда тест закончился (успех, отказ или предел времени); stop() в тесте можно не звать
  const subscribeForTest = (fn, watch) => {
    const stop = openStream(fn, watch);
    if (running) running.streams.push(stop);
    return stop;
  };
  // Предел времени одного теста, с (api/TESTS.md, «Предел времени теста»). Самый долгий тест по сети — 3,6 с при остановленных
  // часах и 15,3 с при идущих (замер 2026-12-02). С ?clock=real тест сам ждёт итог до 60 с (until) и операцию до 100 с
  // (runOperation): предел выше, чтобы провал называл то, чего не дождались, а не предел
  const TEST_LIMIT_SEC = Number(params.get("testLimit")) || 120;
  // Исход шага запуска. Чужая система вправе не сообщать ход правила: шаг остаётся waiting с note fire.noTrace (0.78.0) —
  // судить по нему нечего, и тест проверяет остальное. Встроенный сервер ход сообщает всегда
  const outcome = (s) => (apiBase && apiBase !== "loopback" && s.state === "waiting" && s.note && s.note.code === "fire.noTrace" ? "ok" : s.state);
  const settle = () => new Promise((r) => setTimeout(r, apiBase ? 400 : 20));
  // Профили механизма: область системы и папка (с 0.28.0; vms.domain/1, vms.folder/1 сняты в 0.32.0)
  const AREA = "core.domain/1", FOLDER = "core.folder/1";

  window.ApiTest = { test, skip, prefixLayers, fileLayer, registry, layers: ConsolemTestLayers, loaded, run, makeEnv, assert, key, subscribeForTest, settle, outcome, FX, spec, can, caps: () => CAPS, frozen, fixtureName, external: Boolean(apiBase), AREA, FOLDER };
})();
