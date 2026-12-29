/* Встроенный сервер прототипа. Отвечает на запросы ровно по контракту api/openapi.json и хранит всё,
   что в продукте хранит бэкенд: оборудование, хранилища, правила, права, опции, журнал. Интерфейс
   разговаривает с ним только через api/client.js — теми же запросами, что с настоящим бэкендом.
   Работает в той же вкладке: страница открывается и с диска (file://), и с сайта.

   Данные — эталонный набор api/fixtures/demo.json (api/fixture.js): его же загружает бэкенд на тестовом
   стенде. Записи хранятся в том виде, в каком уходят в ответах.

   Параметры create(): fixture — набор, с которым сервер стартует; fixtures — наборы по имени для
   POST /test/reset (по умолчанию { demo: fixture }); openapi — контракт (api/openapi.js): по нему
   проверяются тела запросов и находится operationId запроса; now — часы; autoTick: false — шаги операций
   не выполняются сами, только по /test/clock; testSupport: true — служебные операции тестового стенда /test/….

   Что система умеет — reference.capabilities набора: операции не из списка отвечают 404 NO_ROUTE,
   виды устройств и необязательные настройки не из списка — 422 NOT_SUPPORTED. Так один сервер
   изображает и систему со всем контрактом (demo), и систему с его частью (one-domain). */
(() => {
  // Изменения на один прогон стенда — JSON Merge Patch (RFC 7396): объекты сливаются, null удаляет поле,
  // массивы и значения заменяются целиком. Исходник не меняется
  function mergePatch(target, patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) return clone(patch);
    const out = target && typeof target === "object" && !Array.isArray(target) ? clone(target) : {};
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null) delete out[key];
      else out[key] = mergePatch(out[key], value);
    });
    return out;
  }
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const DAY = 86400000;
  const DATE = /^\d{4}-\d\d-\d\d$/;
  const MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;

  // Набор снят в capturedAt: каждая дата и каждый момент сдвигаются на «сейчас − capturedAt», даты — на
  // целые сутки. Так «вошёл вчера» и «истекает через неделю» остаются правдой в любой день. Момент года 9999 — «без срока»
  // (AccessUser.lockedUntil): его не сдвигают
  function shiftTimes(node, ms) {
    const days = Math.round(ms / DAY);
    const walk = (v) => {
      if (typeof v === "string") {
        if (MOMENT.test(v) && v.startsWith("9999-")) return v;
        if (MOMENT.test(v)) return new Date(Date.parse(v) + ms).toISOString().replace(/\.\d{3}Z$/, "Z");
        if (DATE.test(v)) return new Date(Date.parse(v + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);
        return v;
      }
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [walk(k), walk(x)]));
      return v;
    };
    return walk(node);
  }

  /* 2FA (0.98.0): код приложения Google Authenticator — TOTP (RFC 6238: HMAC-SHA-1, 6 цифр, шаг 30 с). Реализация своя:
     по HTTP у браузера нет crypto.subtle, а в Node и в браузере код должен быть один. Верность — векторы RFC 6238 (tests/api-access.js) */
  function sha1(bytes) {
    const n = bytes.length, data = new Uint8Array(((n + 8) >> 6) * 64 + 64), view = new DataView(data.buffer);
    data.set(bytes);
    data[n] = 0x80;
    view.setUint32(data.length - 4, n * 8);
    const rol = (x, k) => (x << k) | (x >>> (32 - k)), h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], w = new Int32Array(80);
    for (let at = 0; at < data.length; at += 64) {
      for (let i = 0; i < 80; i++) w[i] = i < 16 ? view.getInt32(at + i * 4) : rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      let [a, b, c, d, e] = h;
      for (let i = 0; i < 80; i++) {
        const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
        [a, b, c, d, e] = [(rol(a, 5) + f + e + k + w[i]) | 0, a, rol(b, 30), c, d];
      }
      [a, b, c, d, e].forEach((x, i) => (h[i] = (h[i] + x) | 0));
    }
    const out = new DataView(new ArrayBuffer(20));
    h.forEach((x, i) => out.setInt32(i * 4, x));
    return new Uint8Array(out.buffer);
  }
  function hmacSha1(key, bytes) {
    const block = new Uint8Array(64);
    block.set(key.length > 64 ? sha1(key) : key);
    const pad = (x, tail) => sha1(Uint8Array.from([...block.map((b) => b ^ x), ...tail]));
    return pad(0x5c, pad(0x36, bytes));
  }
  const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const base32 = (bytes) => [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("").match(/.{1,5}/g).map((x) => BASE32[parseInt(x.padEnd(5, "0"), 2)]).join("");
  // Ключ Base32 без заполнения → байты; null — не Base32: чужой знак или длина, какой у целых байтов не бывает
  function unbase32(text) {
    if (!/^[A-Z2-7]+$/.test(text) || [1, 3, 6].includes(text.length % 8)) return null;
    const bits = [...text].map((c) => BASE32.indexOf(c).toString(2).padStart(5, "0")).join("");
    return Uint8Array.from(bits.match(/.{8}/g), (x) => parseInt(x, 2));
  }
  // Код для шага времени: счётчик — 8 байт, старшие вперёд
  function totpCode(key, step) {
    const counter = new DataView(new ArrayBuffer(8));
    counter.setUint32(0, Math.floor(step / 2 ** 32));
    counter.setUint32(4, step % 2 ** 32);
    const mac = hmacSha1(key, new Uint8Array(counter.buffer));
    return String((new DataView(mac.buffer).getUint32(mac[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
  }
  // Допуск — один шаг в каждую сторону: часы телефона и сервера расходятся
  const totpFits = (key, code, ms) => [-1, 0, 1].some((d) => totpCode(key, Math.floor(ms / 30000) + d) === code);

  // Вид записи — первая цифра UUID (api/README.md, «Идентификаторы»): сервер продолжает номера набора
  const KIND = { operation: "0", domain: "1", server: "2", device: "3", folder: "4", archive: "5", volume: "6", rule: "7", user: "9", fire: "d", history: "e",
    // «Автоматизация»: первая цифра «f», вид — во второй группе UUID
    schedule: "f-0001", dayGroup: "f-0002", mode: "f-0003", window: "f-0004", ruleVersion: "f-0005", archiveWatch: "f-0006", archiveScan: "f-0007", prompt: "f-0008", journal: "c", bookmark: "f-0009", export: "f-000a", archivePass: "f-000b" };
  const TABLES = { domains: "domain", servers: "server", devices: "device", folders: "folder", archives: "archive", volumes: "volume", rules: "rule" };
  // Ответ на запрос с ключом повтора помнится 10 минут: повтор получает его же и ничего не выполняет снова
  const IDEMPOTENCY_MS = 10 * 60 * 1000;
  // Движок «Автоматизации» (api/rule-engine.js): расписания, режим объекта, запуски правил
  const Engine = typeof window !== "undefined" && window.ConsolemRuleEngine ? window.ConsolemRuleEngine : require("./rule-engine.js");
  // Вложенные шаги шага правила: ветки, исходы runWork, тело цикла
  const subSteps = Engine.subSteps, stepEvents = Engine.stepEvents;
  // Реестр описаний видов (api/kinds.js) и склад объектов (api/units.js)
  const Kinds = typeof window !== "undefined" && window.ConsolemKinds ? window.ConsolemKinds : require("./kinds.js");
  const Units = typeof window !== "undefined" && window.ConsolemUnits ? window.ConsolemUnits : require("./units.js");
  // Хуки профилей vms.* (api/profiles.js): смысл известных видов — общий код старых путей и путей ядра
  const Profiles = typeof window !== "undefined" && window.ConsolemProfiles ? window.ConsolemProfiles : require("./profiles.js");
  // Содержимое правила: то, что правит администратор и что хранят версии истории
  const RULE_CONTENT = ["name", "enabled", "logOnly", "logOnlySince", "start", "runMode", "operatorMenu", "ratePerMinute", "windowSec", "whenLogic", "condLogic", "runAt", "repeat",
    "triggers", "conditions", "steps", "owner", "purpose", "serverId", "runAsRoleId", "allowChain", "labels", "validForSec"];
  const STREAM_DEPTH = 500;
  // Запусков одного правила на строке хода: идущий и очередь (repeat: queue), сверх — как skip
  const RUNS_MAX = 16;
  // Стопка отката: сколько операций и как долго сервер помнит, что вернуть
  const UNDO_KEEP = 50;
  const UNDO_MS = 7 * 86400000;

  /* ===== Старые таблицы — представления склада =====
     Сервер живёт на складе объектов (units.js): набор хранит только units. Старые маршруты (/domains, /servers, /devices,
     /folders, /archives, /volumes) сняты; их код, перенесённый в хуки профилей, работает с db.domains … db.volumes, как раньше,
     но это представления: запись — Proxy над объектом склада, её поля читаются и пишутся в поля объекта (не копия). Тот же
     перевод для инструментов и тестов (fixturePatch старыми разделами) — tools/generic_legacy.py.
     Запись ↔ объект: id ↔ uid, type ↔ kind (у хранилища kind ↔ archive.<kind>), online ↔ status.link, состояние, которое
     система назначает сама (OBSERVED), ↔ status.observed, hasPassword/hasSecret ↔ secrets, остальное ↔ properties.
     Хранилище: serverId ↔ parentId (domainId записи — только у хранилища домена); том: archiveId ↔ parentId; папка: deviceIds ↔
     Unit.folders устройств; потоки камеры (streams) ↔ дочерние объекты вида stream. Порядок полей записи — свой. */
  const OLD_TABLES = ["domains", "servers", "devices", "folders", "archives", "volumes"];
  const DEVICE_TYPES = new Set(["camera", "ipsrv", "channel", "mic", "spk", "sensor", "relay", "storage", "det", "eventsrc", "acfa", "acfa_sensor", "acfa_lock",
    "acfa_fence", "export", "email", "sms"]);
  const tableOf = (kind) =>
    DEVICE_TYPES.has(kind) ? "devices" : String(kind).startsWith("archive.") ? "archives" : { domain: "domains", server: "servers", folder: "folders", volume: "volumes" }[kind] || null;
  const OBSERVED = {
    devices: ["fault", "faultText", "licenseExceeded", "recordState", "recordReason", "replicaLagSec", "depthDays", "armed", "disabledByRuleId", "disabledByRuleAt", "archiveJobs",
      "direct", "recordingTarget", "detectorKinds", "derived"],
    servers: ["telemetry", "gpu", "disks", "class", "fingerprint", "webCertificate", "webReservedPorts", "ownConfig", "integrity"],
    domains: ["stateSummary", "watermarkPresets", "cloud"],
    volumes: ["usedPercent", "usedBytes", "protectedBytes", "shrinkPendingBytes", "heldBy", "incidentsLost", "incidentsAtRisk"],
    archives: ["failover"],
    folders: [],
    streams: [],
  };
  const SECRET_FLAGS = { devices: { hasPassword: "password" }, volumes: { hasPassword: "password", hasSecret: "secret" } };
  // uid потока: uid камеры с номером потока во второй группе (30000013-0001-…)
  const streamUid = (cam, n) => `${cam.slice(0, 9)}${String(n).padStart(4, "0")}${cam.slice(13)}`;
  const streamNo = (uid) => parseInt(uid.slice(9, 13), 10) || 0;

  // hooks: version() — новая версия объекта потока; refKey(kind, key) — поле со ссылкой (переиндексировать); touched(unit)
  function Legacy(store, hooks) {
    hooks = hooks || {};
    const viewOf = new WeakMap();
    const unitOf = new WeakMap();
    const tables = {};
    const touched = (u) => (hooks.touched ? hooks.touched(u) : store.get(u.uid) === u && store.reindex(u.uid));
    const status = (u) => u.status || (u.status = {});
    const observed = (u) => (u.status && u.status.observed) || {};
    const setObserved = (u, key, value) => {
      const s = status(u);
      (s.observed || (s.observed = {}))[key] = value;
    };
    const delObserved = (u, key) => {
      const o = u.status && u.status.observed;
      if (!o) return;
      delete o[key];
      if (!Object.keys(o).length) delete u.status.observed;
    };
    const secretSet = (u, name, on) => {
      if (on) (u.secrets || (u.secrets = {}))[name] = true;
      else if (u.secrets) {
        delete u.secrets[name];
        if (!Object.keys(u.secrets).length) delete u.secrets;
      }
    };
    const field = (get, set, has) => ({ get, set, has: has || (() => true) });
    const link = field((u) => u.status.link === "online", (u, v) => (v === undefined ? u.status && delete u.status.link : (status(u).link = v ? "online" : "offline")), (u) => !!u.status && "link" in u.status);
    const plain = (key, then) => field((u) => u[key], (u, v) => {
      u[key] = v === undefined ? null : v;
      if (then) then(u, v);
    });
    const reindexed = (u) => touched(u);
    // Версия меняется после каждой правки записи (bump): тогда же склад переиндексирует объект — и вложенные ссылки тоже
    const version = plain("version", reindexed);
    const children = (u) => store.byParent(u.uid).filter((s) => s.kind === "stream").sort((a, b) => (a.uid < b.uid ? -1 : 1));
    // Домен объекта переходит на всех его потомков по parentId: потоки и дочерние устройства, хранилища сервера и их тома,
    // объекты незнакомых видов. Иначе /units?domainId= и права по домену разошлись бы со старым путём
    const cascadeDomain = (u) => {
      store.byParent(u.uid).forEach((c) => {
        if (c.domainId !== u.domainId) {
          c.domainId = u.domainId;
          touched(c);
        }
        cascadeDomain(c);
      });
    };
    const domainOf = plain("domainId", (u) => {
      reindexed(u);
      cascadeDomain(u);
    });
    const secretFlag = (name) => field(() => true, (u, v) => secretSet(u, name, !!v), (u) => !!(u.secrets && u.secrets[name]));
    // Поля записи, у которых своё место в объекте; порядок — порядок полей записи. "*props" — свойства, "*observed" — состояние
    const SPECIAL = {
      domains: { id: plain("uid"), name: plain("name"), "*props": 0, online: link, "*observed": 0, version },
      servers: { id: plain("uid"), name: plain("name"), domainId: domainOf, "*props": 0, online: link, "*observed": 0, version },
      folders: {
        id: plain("uid"), name: plain("name"), domainId: domainOf, parentId: plain("parentId", reindexed),
        deviceIds: field((u) => store.byFolder(u.uid).filter((d) => DEVICE_TYPES.has(d.kind)).map((d) => d.uid), (u, v) => setMembers(u, v || [])),
        version,
      },
      archives: {
        id: plain("uid"), name: plain("name"),
        kind: field((u) => u.kind.slice("archive.".length), (u, v) => {
          u.kind = `archive.${v}`;
          reindexed(u);
        }),
        "*props": 0,
        serverId: field((u) => u.parentId, (u, v) => {
          u.parentId = v || null;
          const s = v && store.get(v);
          if (s) u.domainId = s.domainId;
          reindexed(u);
          cascadeDomain(u);
        }),
        domainId: field((u) => (u.parentId ? null : u.domainId), (u, v) => {
          if (!u.parentId && v != null) u.domainId = v;
          reindexed(u);
          cascadeDomain(u);
        }),
        version,
      },
      volumes: {
        id: plain("uid"),
        archiveId: field((u) => u.parentId, (u, v) => {
          u.parentId = v || null;
          const a = v && store.get(v);
          if (a) u.domainId = a.domainId;
          reindexed(u);
          cascadeDomain(u);
        }),
        name: plain("name"), "*props": 0, online: link, "*observed": 0, hasPassword: secretFlag("password"), hasSecret: secretFlag("secret"), version,
      },
      devices: {
        id: plain("uid"), type: plain("kind", reindexed), parentId: plain("parentId", reindexed), domainId: domainOf, name: plain("name"), online: link,
        "*props": 0, "*observed": 0, hasPassword: secretFlag("password"), version,
        // Что правится у записи сейчас — Unit.writable
        writableFields: field((u) => u.writable, (u, v) => (v == null ? delete u.writable : (u.writable = v.slice())), (u) => Array.isArray(u.writable)),
        streams: field((u) => children(u).map(view), (u, v) => setStreams(u, v || []), (u) => children(u).length > 0),
      },
      streams: {
        id: field((u) => u.properties.streamId, (u, v) => (u.properties.streamId = v)), name: plain("name"), "*props": 0, online: link,
      },
    };
    const HIDDEN = { streams: new Set(["streamId"]) };
    const tableOfUnit = (u) => (u.kind === "stream" ? "streams" : tableOf(u.kind));

    function handler(t) {
      const special = SPECIAL[t], obs = new Set(OBSERVED[t]), hidden = HIDDEN[t] || new Set();
      const own = (u, key) => {
        if (typeof key !== "string") return false;
        const s = special[key];
        if (s) return s.has(u);
        if (key.startsWith("*") || hidden.has(key)) return false;
        return (u.properties && key in u.properties) || key in observed(u);
      };
      const get = (u, key) => {
        if (typeof key !== "string") return undefined;
        const s = special[key];
        if (s) return s.has(u) ? s.get(u) : undefined;
        if (key.startsWith("*") || hidden.has(key)) return undefined;
        if (obs.has(key)) return observed(u)[key];
        if (u.properties && key in u.properties) return u.properties[key];
        return observed(u)[key];
      };
      const set = (u, key, value) => {
        const s = special[key];
        if (s) return s.set(u, value), true;
        if (obs.has(key) || (!(key in (u.properties || {})) && key in observed(u))) setObserved(u, key, value);
        else (u.properties || (u.properties = {}))[key] = value;
        if (hooks.refKey && hooks.refKey(u.kind, key)) touched(u);
        return true;
      };
      return {
        get,
        set: (u, key, value) => (typeof key === "string" ? set(u, key, value) : true),
        has: own,
        deleteProperty(u, key) {
          if (typeof key !== "string") return true;
          const s = special[key];
          if (s) s.set(u, undefined);
          else if (u.properties && key in u.properties) delete u.properties[key];
          else delObserved(u, key);
          if (hooks.refKey && hooks.refKey(u.kind, key)) touched(u);
          return true;
        },
        ownKeys(u) {
          const out = [];
          Object.keys(special).forEach((key) => {
            if (key === "*props") Object.keys(u.properties || {}).forEach((k) => !hidden.has(k) && !special[k] && out.push(k));
            else if (key === "*observed") Object.keys(observed(u)).forEach((k) => !special[k] && !out.includes(k) && out.push(k));
            else if (special[key].has(u)) out.push(key);
          });
          return out;
        },
        getOwnPropertyDescriptor: (u, key) => (own(u, key) ? { value: get(u, key), writable: true, enumerable: true, configurable: true } : undefined),
        defineProperty: (u, key, desc) => ("value" in desc ? set(u, key, desc.value) : true),
      };
    }
    const HANDLERS = {};
    Object.keys(SPECIAL).forEach((t) => (HANDLERS[t] = handler(t)));
    // Запись объекта: всегда одна и та же — код старых путей сравнивает записи по ссылке
    function view(u) {
      if (!u) return null;
      let v = viewOf.get(u);
      if (!v) {
        v = new Proxy(u, HANDLERS[tableOfUnit(u)]);
        viewOf.set(u, v);
        unitOf.set(v, u);
      }
      return v;
    }

    // Запись → объект склада (новая запись старого кода, набор со старыми разделами)
    const split = (rec, t, skip) => {
      const props = {}, obs = {}, st = {};
      const special = SPECIAL[t], o = new Set(OBSERVED[t]);
      Object.keys(rec).forEach((k) => {
        if (special[k] || skip.includes(k) || k === "folderIds") return;
        if (o.has(k)) obs[k] = rec[k];
        else props[k] = rec[k];
      });
      if ("online" in rec && special.online) st.link = rec.online === false ? "offline" : "online";
      if (Object.keys(obs).length) st.observed = obs;
      return { props, st };
    };
    function toUnit(t, rec) {
      const { props, st } = split(rec, t, []);
      const u = { uid: rec.id, kind: null, parentId: null, domainId: null, name: rec.name };
      if (t === "domains") u.kind = "domain";
      else if (t === "servers") Object.assign(u, { kind: "server", domainId: rec.domainId });
      else if (t === "folders") Object.assign(u, { kind: "folder", parentId: rec.parentId || null, domainId: rec.domainId });
      else if (t === "archives") {
        const s = rec.serverId && store.get(rec.serverId);
        Object.assign(u, { kind: `archive.${rec.kind}`, parentId: rec.serverId || null, domainId: rec.domainId || (s ? s.domainId : null) });
      } else if (t === "volumes") {
        const a = store.get(rec.archiveId);
        Object.assign(u, { kind: "volume", parentId: rec.archiveId, domainId: a ? a.domainId : null });
      } else Object.assign(u, { kind: rec.type, parentId: rec.parentId || null, domainId: rec.domainId });
      u.version = rec.version;
      u.properties = props;
      const flags = SECRET_FLAGS[t] || {};
      Object.keys(flags).forEach((f) => rec[f] && secretSet(u, flags[f], true));
      if (t === "devices" && Array.isArray(rec.writableFields)) u.writable = rec.writableFields.slice();
      if (Object.keys(st).length) u.status = st;
      return u;
    }
    function streamUnit(cam, rec, n) {
      const { props, st } = split(rec, "streams", []);
      return Object.assign({ uid: streamUid(cam.uid, n), kind: "stream", parentId: cam.uid, domainId: cam.domainId, name: rec.name, version: hooks.version ? hooks.version() : cam.version,
        properties: Object.assign({ streamId: rec.id }, props) }, Object.keys(st).length ? { status: st } : {});
    }
    // Новый состав потоков камеры: объекты потоков по коду потока правятся на месте, новых — новые номера, лишние уходят
    function setStreams(cam, next) {
      const was = children(cam);
      const byCode = new Map(was.map((s) => [s.properties.streamId, s]));
      const kept = new Set();
      let n = was.reduce((m, s) => Math.max(m, streamNo(s.uid)), 0);
      next.forEach((x) => {
        const own = unitOf.get(x);
        const s = own && own.parentId === cam.uid ? own : byCode.get(x.id);
        if (s && !kept.has(s)) {
          kept.add(s);
          if (own === s) return;
          const fresh = streamUnit(cam, x, streamNo(s.uid));
          Object.keys(s).forEach((k) => delete s[k]);
          Object.assign(s, fresh);
          touched(s);
          return;
        }
        const made = streamUnit(cam, unitOf.has(x) ? JSON.parse(JSON.stringify(x)) : x, ++n);
        kept.add(made);
        store.put(made);
      });
      was.filter((s) => !kept.has(s)).forEach((s) => store.remove(s.uid));
    }
    // Состав папки: только устройства, объекты незнакомых видов в папке остаются как были
    function setMembers(folder, ids) {
      const want = new Set(ids);
      store.byFolder(folder.uid).forEach((d) => {
        if (!DEVICE_TYPES.has(d.kind) || want.has(d.uid)) return;
        d.folders = d.folders.filter((f) => f !== folder.uid);
        if (!d.folders.length) delete d.folders;
        touched(d);
      });
      ids.forEach((id) => {
        const d = store.get(id);
        if (!d || (d.folders || []).includes(folder.uid)) return;
        d.folders = (d.folders || []).concat(folder.uid);
        touched(d);
      });
    }
    // Запись в склад: объект, его потоки, состав папки. Возвращает запись-представление
    function put(t, rec) {
      if (unitOf.has(rec)) {
        const u = unitOf.get(rec);
        if (!store.has(u.uid)) store.put(u);
        return rec;
      }
      const u = store.put(toUnit(t, rec));
      if (t === "devices" && rec.streams) setStreams(u, rec.streams);
      if (t === "folders" && rec.deviceIds) setMembers(u, rec.deviceIds);
      return view(u);
    }
    function drop(u) {
      if (tableOf(u.kind) === "devices") children(u).forEach((s) => store.remove(s.uid));
      store.remove(u.uid);
    }
    function rebuild() {
      OLD_TABLES.forEach((t) => (tables[t] = []));
      for (const u of store.all()) {
        const t = tableOf(u.kind);
        if (t) tables[t].push(view(u));
      }
    }
    // Старые разделы набора (fixturePatch тестов старых путей) заменяют объекты своих таблиц. Состав папок — из
    // folders[].deviceIds, без раздела folders — прежний. Объекты незнакомых видов без родителя или домена уходят
    function importTables(given) {
      const order = ["domains", "servers", "folders", "archives", "volumes", "devices"].filter((t) => Array.isArray(given[t]));
      if (!order.length) return;
      const memberOf = new Map();
      for (const u of store.all()) if (u.folders && !(given.folders && DEVICE_TYPES.has(u.kind))) memberOf.set(u.uid, u.folders.slice());
      order.forEach((t) => {
        [...store.all()].filter((u) => tableOf(u.kind) === t).forEach(drop);
        given[t].forEach((rec) => put(t, rec));
      });
      memberOf.forEach((folders, uid) => {
        const u = store.get(uid);
        const live = folders.filter((f) => store.has(f));
        if (!u || !live.length) return;
        u.folders = [...new Set((u.folders || []).concat(live))];
        touched(u);
      });
      for (let gone = true; gone; ) {
        gone = false;
        [...store.all()].forEach((u) => {
          if (tableOf(u.kind) || ((!u.parentId || store.has(u.parentId)) && (!u.domainId || store.has(u.domainId)))) return;
          drop(u);
          gone = true;
        });
      }
    }
    // Присваивание таблицы целиком (db.devices = db.devices.filter(…)): чего нет — уходит со склада, новое — приходит
    function setTable(t, list) {
      const next = list.map((x) => put(t, x));
      const keep = new Set(next.map((v) => unitOf.get(v)));
      (tables[t] || []).forEach((v) => {
        const u = unitOf.get(v);
        if (!keep.has(u) && store.get(u.uid) === u) drop(u);
      });
      tables[t] = next;
    }
    // Объект пришёл на склад или ушёл с него не через таблицу (пути ядра): таблица догоняет
    function attach(u) {
      const t = tableOf(u.kind);
      if (t && tables[t] && !tables[t].includes(view(u))) tables[t].push(view(u));
    }
    function detach(u) {
      const t = tableOf(u.kind);
      if (t && tables[t]) tables[t] = tables[t].filter((v) => unitOf.get(v) !== u);
    }
    return {
      view,
      unitOf: (rec) => unitOf.get(rec) || null,
      table: (t) => tables[t],
      setTable,
      add(t, rec) {
        const v = put(t, rec);
        if (!tables[t].includes(v)) tables[t].push(v);
        return v;
      },
      importTables,
      rebuild,
      attach,
      detach,
    };
  }

  // Набор со старыми разделами для тестов и инструментов старых путей: выведены из units, исходный набор не меняется
  function legacyFixture(fixture) {
    if (!fixture || !fixture.units || OLD_TABLES.every((t) => t in fixture)) return fixture;
    const Units = typeof window !== "undefined" && window.ConsolemUnits ? window.ConsolemUnits : require("./units.js");
    const store = Units.create();
    store.load(JSON.parse(JSON.stringify(fixture.units)));
    const legacy = Legacy(store, {});
    legacy.rebuild();
    const out = Object.assign({}, fixture);
    OLD_TABLES.forEach((t) => {
      if (!(t in out)) out[t] = JSON.parse(JSON.stringify(legacy.table(t)));
    });
    return out;
  }

  function create(opts) {
    const SPEC = opts.openapi || null;
    const FIXTURES = opts.fixtures || { demo: opts.fixture };
    const FIXTURE = opts.fixture || FIXTURES.demo;
    // operationId по методу и шаблону пути контракта: {deviceId} и {id} — одно и то же
    const shape = (template) => template.replace(/\{\w+\}/g, "{}");
    const OPERATION = {};
    if (SPEC)
      Object.entries(SPEC.paths).forEach(([path, item]) =>
        Object.entries(item).forEach(([m, o]) => o && o.operationId && (OPERATION[`${m.toUpperCase()} ${shape(path)}`] = o.operationId))
      );
    // Параметры адреса (in: query) операции по методу и шаблону пути: их field отказа остаётся именем, а не JSON Pointer
    const QUERY_PARAMS = {};
    if (SPEC)
      Object.entries(SPEC.paths).forEach(([path, item]) =>
        Object.entries(item).forEach(([m, o]) => {
          if (!o || !o.operationId) return;
          QUERY_PARAMS[`${m.toUpperCase()} ${shape(path)}`] = new Set((o.parameters || []).filter((x) => x && x.in === "query").map((x) => x.name));
        })
      );
    // Подпись операции для записи аудита — summary контракта; методы, которые меняют систему, — для каталога видов журнала
    const OP_SUMMARY = new Map(), OP_WRITES = [];
    if (SPEC)
      Object.entries(SPEC.paths).forEach(([path, item]) =>
        Object.entries(item).forEach(([m, o]) => {
          if (!o || !o.operationId) return;
          OP_SUMMARY.set(o.operationId, o.summary || o.operationId);
          if (["post", "put", "patch", "delete"].includes(m) && !path.startsWith("/test/")) OP_WRITES.push(o.operationId);
        })
      );
    const testSupport = !!opts.testSupport;

    // Часы. Тестовый стенд их останавливает и сдвигает (/test/clock), иначе идут вместе с настоящими
    const realNow = opts.now || (() => Date.now());
    const clock = { frozenAt: null, offset: 0 };
    const now = () => (clock.frozenAt != null ? clock.frozenAt : realNow() + clock.offset);
    const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

    let db = null;
    let me = null;
    // Вход (0.100.0): выход ставит signedOut — пути с сессией отвечают 401 до следующего входа. Попытки — id → попытка;
    // неудачи — id пользователя (неизвестный логин — «login:<логин>») → число неверных паролей и кодов подряд
    // (AccessPolicy.lockAfterFails); блокировки неизвестных логинов — логин → до какого момента: ответ не выдаёт, есть ли
    // логин. signinSession — id попытки, которая поставила сессию: newPassword в доменах done — только с ней. Только в памяти
    let signedOut = false, signinAttempts = new Map(), signinFails = new Map(), signinGhosts = new Map(), signinSession = null;
    // Загруженные файлы (POST /files): id → {id, name, type, size, data, owner, expiresAt (мс), claimed}. Только в памяти
    let files = new Map(), fileSeq = 0;
    // Склад объектов, описания видов и старые таблицы над складом — собираются в load()
    let kinds = null, store = null, legacy = null, kindList = null;
    // Состояние хуков профилей (итоги круга домена…): сбрасывается в load()
    let profileState = {};
    // Расписание с интервалом: с какого момента правило видит сервер (/test/reset очищает)
    const schedSeen = new Map();
    /* Хуки профилей (profiles.js) и то, что они видят у сервера: склад, описания видов, старые таблицы и общие помощники старых
       путей. Помощники — обёртки: сами функции объявлены ниже, хук зовёт их, когда сервер уже собран */
    const HOOKS = Profiles.HOOKS;
    const hFolder = HOOKS["core.folder/1"];
    // Область и папку сервер узнаёт по профилю механизма (core.domain/1, core.folder/1), а не по коду вида
    const isArea = (kind) => kinds.profileOf(kind, "core.domain/1");
    const isFolder = (kind) => kinds.profileOf(kind, "core.folder/1");
    const hDevice = Profiles.DEVICE, hCamera = HOOKS["vms.camera/1"], hDetector = HOOKS["vms.detector/1"], hAcs = HOOKS["vms.acs/1"];
    const hLive = HOOKS["vms.live/1"], hPtz = HOOKS["vms.ptz/1"], hTalk = HOOKS["vms.talk/1"], hTimeline = HOOKS["vms.timeline/1"], hPos = HOOKS["vms.pos/1"], hEdge = HOOKS["vms.edge/1"];
    // Хуки, у которых время идёт само: срок вопроса агента, пауза учётной записи ИИ, подключение домена к облаку, состояние демо-плагина
    const timed = [hEdge, HOOKS["agent.question/1"], HOOKS["agent.account/1"], HOOKS["vms.cloud/1"], Profiles.KINDS["demo_gateway/GATEWAY"]];
    const pctx = {
      get units() { return store; },
      get kinds() { return kinds; },
      get db() { return db; },
      get state() { return profileState; },
      get formatting() { return formatting; },
      get VIEW_ROUND_MS() { return VIEW_ROUND_MS; },
      get FORMAT_MS() { return FORMAT_MS; },
      legacy: {
        view: (u) => legacy.view(u),
        unitOf: (rec) => legacy.unitOf(rec),
        add: (t, rec) => legacy.add(t, rec),
        isDevice: (u) => tableOf(u.kind) === "devices",
      },
      problem: (status, code, message, extra) => problem(status, code, message, extra),
      // seen — кому событие видно; нет — всем
      send: (type, fields, seen) => send(type, fields, seen),
      now: () => now(),
      // Момент загрузки набора (POST /test/reset, запуск): от него — то, что не должно сдвигаться с каждым запросом
      loadedAt: () => loadedAt,
      iso: (ms) => iso(ms),
      byId: (table, id) => byId(table, id),
      uuid: (kind) => uuid(kind),
      newVersion: () => newVersion(),
      bump: (rec) => bump(rec),
      changed: (kind, rec) => changed(kind, rec),
      lockedProblem: (ids, test) => lockedProblem(ids, test),
      // Занятость «кроме своей операции»: внутри шага операции — кроме неё самой (heldNow), иначе — любая
      // Право вошедшего на другой объект (команда источника читает файл сервера): null или 403
      rightProblem: (u, right, text) => rightProblem(u, right, text),
      held: (id) => (heldNow || held)(id),
      isAdmin: () => holdsAdmin(db.access, me),
      // Есть ли у вошедшего функция роли; у администратора есть все
      hasFeature: (feature) => mine().admin || mine().roles.some((r) => r.global.feat.includes(feature)),
      domainDown: (id) => domainDown(id),
      featureProblem: (kind, patch) => featureProblem(kind, patch),
      folderable: (d) => folderable(d),
      specOf: (a) => specOf(a),
      kindSpec: (kind) => kindSpec(kind),
      serverWideChanged: (a) => serverWideChanged(a),
      // С 0.50.0: хук сменил запись камеры (удаление хранилища) — своё автоправило камеры, которая больше не пишет по движению, снять
      autoRulesCheck: (uid) => autoRulesCheck(uid),
      // Секрет объекта, которого нет в его свойствах (закрытый ключ веб-сервера): хранится с паролями, в ответах его нет; null — снять
      secret: (uid, name, value) => (value == null ? secrets.delete(secretKey(uid, name)) : secrets.set(secretKey(uid, name), value)),
      // Значение секрета объекта (ключ шифрования тома, профиль vms.volume/1 1.6): хук сверяет его, в ответы оно не идёт
      secretOf: (uid, name) => secrets.get(secretKey(uid, name)),
      // Что ещё удаляет тот же запрос (POST /objects/delete, шаги delete операции): uid. Хранилище с томами — не «последний том»
      get deleting() { return deletingNow; },
      // Устройства (DEVICE, vms.camera/1…): то, что старые пути делают с записью устройства
      applyPatch: (rec, patch) => applyPatch(rec, patch),
      withChildren: (id) => withChildren(id),
      removeDevice: (id) => removeDevice(id),
      copiesProblem: (s, copies) => copiesProblem(s, copies),
      myLogin: () => myLogin(),
      pageList: (q, name, rows, key, show, extra) => pageList(q, name, rows, key, show, extra),
      // Вид объекта в событии: на путях ядра — вид объекта (camera, archive.local), на старых — вид таблицы (evKind)
      evKind: (kind, x) => evKind(kind, x),
      // Шаг операции: всё, что план меняет у этого объекта (правки этого и следующих шагов, слитые), — камера сверяет запись целиком
      get plan() { return planNow; },
      get planSteps() { return planSteps; },
      // Идёт запрос пути ядра или шаг по uid: событие — с видом объекта (решение 5)
      get core() { return coreMode; },
      // Событие объекта изнутри сервера (репликация): запись журнала и запуск правил, что его слушают
      unitEvent: (u, eventId, match, fields) => unitEvent(u, eventId, match, fields),
      // Ближайший запуск правила по расписанию с командой replicate на эту камеру (ISO) или null
      nextReplication: (cam) => nextReplication(cam),
      // Коды событий видов, которые могут быть тревогой (как у alarms.domain в /settings): опции домена vms.domain.alarms/1
      eventCodes: () => eventCodes(),
      // Загруженный файл (POST /files) того, кто делает запрос, или файл, который сервер уже забрал себе (его видит любой
      // администратор: другой администратор шлёт тот же шаблон экспорта): {id, name, type, size, expired} или null; claim — сервер
      // забирает файл себе, срок больше не действует (шаблон экспорта домена, vms.domain.export/1)
      fileOf: (id) => {
        const x = files.get(id);
        return x && (x.claimed || x.owner === me) ? { id: x.id, name: x.name, type: x.type, size: x.size, expired: !x.claimed && x.expiresAt <= now() } : null;
      },
      // С 0.63.0 файл, который забрало свойство объекта, отдаёт и ссылка GET /files/{fileId}/link (shown): его видит каждый,
      // кто читает объект. Файл ключа лицензии сервер забирает сам (keyCreate) — по этой ссылке его нет
      // Сценарии задач (с 0.85.0): запуск и отмена работы, кто зовёт шаг, чей сценарий, проверка параметров по paramsSchema
      workStart: (u) => workStart(u),
      workCancel: (u) => workCancel(u),
      tasksOf: (ruleId) => tasksOf(ruleId),
      rulesWithStep: (uid) => rulesWithStep(uid),
      usedByRule: (x) => usedByRule(x),
      workParamBad: (schema, params) => engine.workParamBad(schema, params),
      // Аудит по объектам (0.104.0): хук меняет другой объект — запомнить его до правки; объект стал другим (найденная камера w2c)
      auditTouch: (u) => audTouch(u),
      // Команда меняет не свойства объекта (подключение домена к облаку): запись «Изменение …» его вида. Секретов в тексте нет,
      // длинные значения режет хук: общий предел вытеснил бы конец текста
      auditNote: (u, text) => audNote(audFamily(u.kind).set, `${audName(u)}, ${auditText(text)}`, { node: audNode(u), deviceId: u.uid }),
      auditBecame: (uid, next) => { if (!aud) return; aud.units.set(uid, { skip: true }); audMade([store.get(next)]); },
      unitMake: (spec, parent) => { const made = unitMake(spec, parent); audMade(made); return made; },
      // Система сама убирает объект со склада (закрытый вопрос агента, профиль agent.question/1): с потомками, ссылки на него сняты
      unitRemove: (u) => unitRemoveTree(u),
      fileClaim: (id) => { const x = files.get(id); if (x) Object.assign(x, { claimed: true, shown: true }); },
    };
    // Хуки вида — по его профилям (implements), только те, что сервер знает. У устройств (таблица devices) первыми — общие
    // хуки устройства (DEVICE: система, папки, ссылки, сервер-исполнитель, удаление), затем — профилей. Последний — хук вида стенда
    // без профиля по коду вида (Profiles.KINDS: демо-плагин набора); у остальных видов его нет. Хуки профилей главнее: actionRun
    // и hookOf берут первый подходящий, KINDS только добавляет то, чего у профилей вида нет
    const hooksOf = (kind) => {
      const own = [...new Set(((kinds.get(kind) || {}).implements || []).map((p) => HOOKS[p]).filter(Boolean))];
      const mine = kinds.get(kind) && Object.hasOwn(Profiles.KINDS || {}, kind) ? [Profiles.KINDS[kind]] : [];
      return (tableOf(kind) === "devices" && kinds.get(kind) ? [hDevice].concat(own) : own).concat(mine);
    };
    // Что уходит и что меняется с объектом — по всем его хукам (dependents): у камеры — дочерние, строки незнакомых видов
    // под ней, камеры, что пишут по её детекторам
    function dependentsOf(u) {
      const remove = new Set(), detach = new Set();
      hooksOf(u.kind).forEach((h) => {
        if (!h.dependents) return;
        const d = h.dependents(u, pctx);
        (d.remove || []).forEach((x) => remove.add(x));
        (d.detach || []).forEach((x) => detach.add(x));
      });
      return { remove: [...remove], detach: [...detach].filter((x) => !remove.has(x)) };
    }
    let planNow = null;
    // Шаг операции: правки свойств этого и следующих шагов по тому же uid, по порядку (хук сливает их сам, вглубь)
    let planSteps = null;
    const hookOf = (kind, name) => hooksOf(kind).find((h) => h[name]) || null;
    let heldNow = null;
    let deletingNow = null;
    // Шаг операции: правила, которые удаление в шаге оставило без цели (rulesGone) или удалило (своё автоправило камеры, с 0.50.0), —
    // id → {name, change}; вне шага null
    let rulesHit = null;
    // Пароли — отдельно от записей: в ответах их нет, только hasPassword
    let secrets = new Map();
    // Ключи 2FA (0.98.0): id пользователя → ключ Base32. Отдельно от db.access: ни снимок прав, ни список пользователей,
    // ни аудит их не видят, наружу — только признак twoFactorEnabled. Ключи набора — stand.twoFactorKeys
    let twoFactorKeys = new Map();
    // Ключи, которые выдал POST /access/two-factor/secret (0.109.0): ключ → {userId, until}
    let twoFactorIssued = new Map();
    const seq = {};
    let ops = new Map();
    // Стопки повтора — своя у каждого пользователя (с 0.51.0): логин → отменённые операции, последняя отменённая — в конце
    let redoStacks = new Map();
    const answered = new Map();
    // Прогрев стенда (POST /test/warmup): до этого момента по часам стенда чтения индекса отвечают 503 (reason: starting)
    let warmUntil = 0;
    const WARM_READS = new Set(["listUnits", "getUnit", "getTreeChildren", "getTreePaths"]);
    // Частичный ответ стенда (POST /test/partial, с 0.65.0): пока список не пустой, ответы 200 этих чтений несут unavailable
    let partialGone = [];
    // С 0.81.0 — и журнал (запрос ngp 172612Z); у выгрузки — заголовок X-Unavailable
    const PARTIAL_READS = new Set(["listUnits", "getTreeChildren", "getTreePaths", "listJournal"]);
    // Момент загрузки набора: то, что сервер считает от «сейчас» сам (самый старый файл журнала сервера), считается от него —
    // данные не меняются между двумя одинаковыми чтениями, хотя часы идут
    let loadedAt = 0;

    function load(fixture) {
      loadedAt = now();
      warmUntil = 0;
      partialGone = [];
      db = shiftTimes(clone(fixture), loadedAt - Date.parse(fixture.capturedAt));
      // Расписания и особые дни — календарь (праздники, даты ярмарки): их даты не сдвигаются
      db.schedules = clone(fixture.schedules || []);
      db.dayGroups = clone(fixture.dayGroups || []);
      lastMode = undefined;
      (db.modes.items || []).forEach(modeNorm);
      me = db.me.userId;
      signedOut = false;
      signinAttempts = new Map();
      signinFails = new Map();
      signinGhosts = new Map();
      signinSession = null;
      ruleRuns = [];
      workLimits.clear();
      prompts = [];
      secrets = new Map();
      pwdUsed = new Map();
      files = new Map();
      ops = new Map();
      redoStacks = new Map();
      expWork = new Map();
      formatting = new Map();
      applying = new Map();
      profileState = {};
      schedSeen.clear();
      scanning = new Map();
      rankNo = new Map();
      db.archiveWatches = db.archiveWatches || [];
      db.archiveScans = db.archiveScans || [];
      // Проходки (0.83.0): сработки и отметки — по id проходки
      db.archivePasses = db.archivePasses || [];
      db.passHits = db.passHits || {};
      db.passVerdicts = db.passVerdicts || {};
      db.passMisses = db.passMisses || {};
      db.accessKeys = db.accessKeys || [];
      db.stand = db.stand || {};
      twoFactorIssued = new Map();
      twoFactorKeys = new Map(db.access.users.map((u) => [u.id, (db.stand.twoFactorKeys || {})[u.id]]).filter(([, key]) => key));
      delete db.stand.twoFactorKeys;
      // Склад — из units набора; старые разделы, если набор их принёс (fixturePatch тестов старых путей), заменяют объекты
      // своих таблиц. db.domains … db.volumes дальше — представления склада
      // Новое описание вида (PUT /test/kinds/{kind}) меняет набор ссылок x-ref: объекты вида переиндексируются
      kindList = null;
      kinds = Kinds.create(db.kinds || [], db.profiles || [], { onPut: (kind) => { kindList = null; if (store) store.byKind(kind).forEach((u) => store.reindex(u.uid)); } });
      store = Units.create({ refs: unitRefs, onMembers: (uid, added) => partsMember(uid, added) });
      store.load(db.units || []);
      legacy = Legacy(store, { version: () => newVersion(), refKey: (kind, key) => kinds.refNames(kind).has(key) });
      const given = {};
      OLD_TABLES.forEach((t) => {
        if (Array.isArray(db[t])) given[t] = db[t];
        delete db[t];
      });
      ["units", "kinds", "profiles"].forEach((k) => delete db[k]);
      legacy.importTables(given);
      legacy.rebuild();
      OLD_TABLES.forEach((t) => Object.defineProperty(db, t, { get: () => legacy.table(t), set: (list) => legacy.setTable(t, list), enumerable: true, configurable: true }));
      if (db.stand.large) expandLarge(db.stand.large);
      unitPartsWarm();
      treePending = {};
      searches = new Map();
      syncing = new Map();
      answered.clear();
      // Номера новых id — после самых больших в наборе
      Object.keys(seq).forEach((k) => delete seq[k]);
      // Объекты склада без старой таблицы (незнакомые виды) — по uid: их номера тоже заняты
      const idsOf = (node) => JSON.stringify(node).replace(/"u?id":"([0-9a-f])(\d{7})-(\d{4})-4000-8000-0{12}"/g, (m, kind, n, sub) => {
        const k = sub === "0000" ? kind : `${kind}-${sub}`;
        seq[k] = Math.max(seq[k] || 0, Number(n));
        return "";
      });
      // Большой набор строкой целиком не разбирается: устройства — номером последнего
      if (db.stand.large) {
        idsOf(Object.assign({}, db, { devices: [] }));
        seq[KIND.device] = db.devices.length + 1000;
      } else idsOf(Object.assign({}, db, { units: [...store.all()].filter((u) => !tableOf(u.kind)) }));
      journalInit();
    }
    const uuid = (kind) => {
      const k = KIND[kind];
      const [first, sub] = k.split("-");
      seq[k] = (seq[k] || 0) + 1;
      return `${first}${String(seq[k]).padStart(7, "0")}-${sub || "0000"}-4000-8000-000000000000`;
    };
    // Движок правил — на складе объектов и описаниях видов. Список видов — тот же, пока его не сменило новое описание (onPut).
    // Каталог — reference системы; условия и проверки профилей — хуки вида (hooksOf), действия профилей — Profiles.RULE_ACTIONS;
    // область цели — вся ветка раскладки (layoutDescendants без предела, раздел «Дерево»)
    const engine = Engine.create({
      tz: () => db.timezone, store: () => store, kinds: () => kindList || (kindList = kinds.list()),
      rules: () => db.rules, schedules: () => db.schedules, dayGroups: () => db.dayGroups, modes: () => db.modes, manualMode: () => db.modeManual,
      windows: () => db.maintenanceWindows, roles: () => db.access.roles, users: () => db.access.users,
      reference: () => db.reference, hooks: (kind) => hooksOf(kind), ruleActions: () => Profiles.RULE_ACTIONS || [],
      layoutDescendants: (id, uid, limit) => {
        const l = layoutOf(id);
        return l ? layoutDescendants(l, uid, limit) : null;
      },
    });
    let lastMode;   // ключ «режим|источник» на прошлом шаге часов; undefined — ещё не считали
    // Записи старых таблиц — по складу: объект по uid и его запись-представление, если он из этой таблицы
    const byId = (table, id) => {
      if (!OLD_TABLES.includes(table)) return db[table].find((r) => r.id === id) || null;
      const u = id == null ? null : store.get(id);
      return u && tableOf(u.kind) === table ? legacy.view(u) : null;
    };
    // Ссылки объекта для индекса склада: свойства с x-ref и сервер размещения из status.observed
    function unitRefs(u) {
      const out = kinds.refsOf(u).map((r) => r.uid);
      const s = u.status && u.status.observed && u.status.observed.serverId;
      if (typeof s === "string") out.push(s);
      return out;
    }
    // Возможности системы — из набора: так же их объявляет бэкенд в GET /reference
    const caps = () => db.reference.capabilities;
    // Журнал камеры — она и единицы про неё: дети и источник событий, привязанный к ней
    const journalAbout = (e, id) => {
      if (e.deviceId === id) return true;
      const rec = e.deviceId && byId("devices", e.deviceId);
      return !!rec && (rec.parentId === id || rec.cameraId === id || (rec.overlays || []).some((o) => o.cameraId === id));
    };

    /* ----- Журнал: поиск, счётчики, каталог видов (0.8.0) ----- */

    // Порядок записи — номером записи: место в массиве (indexOf) на 200 000 записей дало бы квадрат.
    // Новая запись — только через journalAdd: она получает следующий номер
    let jSeq = new WeakMap(), jNext = 0;
    const jRank = (e) => {
      let n = jSeq.get(e);
      if (n === undefined) { n = ++jNext; jSeq.set(e, n); }
      return String(1e12 - n).padStart(13, "0");
    };
    // Кто сделал (0.9.0): у каждой записи. Запись в ходе запроса — пользователь запроса, иначе «система»
    let reqActor = null, reqIp = null;
    const J_SYSTEM = "система";
    function journalAdd(e) {
      if (!e.level) e.level = jLevelOf(e);
      if (!e.actor) e.actor = reqActor || J_SYSTEM;
      db.journal.unshift(e);
      jSeq.set(e, ++jNext);
    }
    // Конфиденциальная закладка (0.112.0): без функции роли человек не узнаёт о ней ниоткуда — ни из журнала, ни из потока, ни из
    // выгрузки. withheldCount скрытых записей не считает: число само выдало бы закладку
    const seesSecretMarks = () => pctx.hasFeature("CONFIDENTIAL_BOOKMARKS");
    let jSecret = new WeakSet();
    const jSeen = () => (seesSecretMarks() ? db.journal : db.journal.filter((e) => !jSecret.has(e)));
    const J_LEVELS = ["alarm", "error", "audit", "info", "service"];
    const jLevelOf = (e) => (J_LEVELS.includes(e.level) ? e.level : e.category === "audit" ? "audit" : e.category === "alarm" ? "alarm" : "info");
    // Уровень события вида (EventDescriptor.severity) → группа журнала
    const jLevelOfSeverity = (s) => (["alarm", "critical"].includes(s) ? "alarm" : ["error", "warning"].includes(s) ? "error" : "info");
    // Время записи для отбора — occurredAt, иначе at; число в памяти, а не разбор строки на каждом запросе
    let jTime = new WeakMap();
    const jWhen = (e) => {
      let t = jTime.get(e);
      if (t === undefined) { t = Date.parse(e.occurredAt || e.at); jTime.set(e, t); }
      return t;
    };
    // Виды событий стенда без объекта и с ним (stand.journal); подписи событий объектов — из описаний видов
    const J_STAND_KINDS = [
      ["det.start", "service", "Детектор: начало"], ["det.end", "service", "Детектор: конец"], ["rule.fire", "service", "Срабатывание правила"],
      ["rec.start", "info", "Начало записи"], ["rec.stop", "info", "Конец записи"], ["cam.online", "info", "Камера в сети"],
      ["ntp", "info", "Синхронизация времени"], ["srv.start", "info", "Запуск сервера"],
      ["al.motion", "alarm", "Тревога: движение"], ["al.line", "alarm", "Тревога: пересечение линии"], ["al.tamper", "alarm", "Тревога: вскрытие корпуса"], ["al.ack", "alarm", "Оценка тревоги"],
      ["cam.offline", "error", "Камера не в сети"], ["rec.lost", "error", "Потеря записи"], ["disk.full", "error", "Хранилище заполнено"], ["cam.auth", "error", "Ошибка входа камеры"],
      ["login", "audit", "Вход в систему"], ["logout", "audit", "Выход из системы"], ["login.fail", "audit", "Неудачный вход"], ["cam.set", "audit", "Изменение камеры"],
      ["dev.add", "audit", "Добавление устройства"], ["dev.del", "audit", "Удаление устройства"], ["rule.set", "audit", "Изменение правила"], ["role.set", "audit", "Изменение роли"],
      ["arch.view", "audit", "Просмотр архива"], ["live.view", "audit", "Просмотр видео"], ["export", "audit", "Экспорт видео"], ["ptz", "audit", "Управление PTZ"], ["jexport", "audit", "Экспорт журнала"],
    ];
    // Каталог: события стенда, события видов объектов, общие коды записей набора (audit, alarm, info). Первое имя кода — главное
    function journalKinds() {
      const out = new Map();
      const put = (id, text, level, key) => { if (!out.has(id)) out.set(id, { id, label: { key: key || `journal.kind.${id}`, text, lang: "ru" }, level }); };
      J_STAND_KINDS.forEach(([id, level, text]) => put(id, text, level));
      if (audOn()) J_AUDIT_KINDS.forEach(([id, text]) => put(id, text, "audit"));
      kinds.list().forEach((k) => (k.events || []).forEach((ev) => put(ev.id, (ev.label || {}).text || ev.id, jLevelOfSeverity(ev.severity), (ev.label || {}).key)));
      if ((db.reference.ruleActions || []).some((a) => a.source === "journal" && a.action === "write")) put("rule.journal", "Запись правила", "info");
      put("audit", "Аудит", "audit"); put("alarm", "Тревога", "alarm"); put("info", "Информация", "info");
      OP_WRITES.filter((op) => !AUDIT_SKIP.has(op)).forEach((op) => put(`api.${op}`, OP_SUMMARY.get(op), "audit"));
      return [...out.values()];
    }
    let jKindText = null;
    const jKindLabel = (id) => {
      if (!jKindText) jKindText = new Map(journalKinds().map((k) => [k.id, k.label.text]));
      return jKindText.get(id) || "";
    };
    // Текст для поиска: запись, подпись вида, группа, автор, адрес. Имя объекта — отдельно: его могут переименовать
    let jHay = new WeakMap();
    const J_LEVEL_TEXT = { alarm: "Тревога", error: "Ошибка", audit: "Аудит", info: "Информация", service: "Служебное" };
    const jHayOf = (e) => {
      let h = jHay.get(e);
      if (h === undefined) { h = normText(`${e.text || ""} ${jKindLabel(e.kind)} ${J_LEVEL_TEXT[jLevelOf(e)]} ${e.actor || ""} ${(e.fields && e.fields.ip) || ""}`); jHay.set(e, h); }
      return h;
    };
    // q: «|» — ИЛИ между группами, пробел — И, кавычки — фраза, «-слово» — без него
    function jParseQ(s) {
      s = normText(String(s || "").trim());
      if (!s) return null;
      const parts = [], groups = [], neg = [];
      let cur = "", quote = false;
      for (const ch of s) {
        if (ch === '"') { quote = !quote; cur += ch; } else if (ch === "|" && !quote) { parts.push(cur); cur = ""; } else cur += ch;
      }
      parts.push(cur);
      parts.forEach((g) => {
        const terms = [];
        g.replace(/(-?)"([^"]*)"|(\S+)/g, (m, minus, phrase, word) => {
          let x = phrase !== undefined ? phrase.trim() : word, no = !!minus;
          if (phrase === undefined && x.length > 1 && x[0] === "-") { no = true; x = x.slice(1); }
          if (x && x !== "-") (no ? neg : terms).push(x);
          return m;
        });
        if (terms.length) groups.push(terms);
      });
      return groups.length || neg.length ? { groups, neg } : null;
    }
    const jList = (v) => { const a = String(v == null ? "" : v).split(",").map((x) => x.trim()).filter(Boolean); return a.length ? new Set(a) : null; };
    function jWhere(q) {
      return {
        cat: jList(q.category), catNot: jList(q.categoryNot), source: q.source || null,
        from: q.from ? Date.parse(q.from) : null, to: q.to ? Date.parse(q.to) : null, text: jParseQ(q.q),
        level: jList(q.level), levelNot: jList(q.levelNot), kind: jList(q.kind), kindNot: jList(q.kindNot),
        dev: jList(q.deviceId), devNot: jList(q.deviceIdNot), exact: q.deviceMatch === "exact", actor: jList(q.actor), actorNot: jList(q.actorNot),
        // Без записей о запросе, у которых есть записи по объектам (с 0.104.0)
        brief: String(q.hideDetailedRequests) === "true" && audOn(),
        // Сервер и домен записи (с 0.106.0)
        srv: can("journalByServer") ? jList(q.serverId) : null, dom: can("journalByServer") ? jList(q.domainId) : null,
      };
    }
    // Имя объекта записи для поиска — один раз за запрос
    function jNameOf() {
      const memo = new Map();
      return (id) => {
        if (!id) return "";
        let n = memo.get(id);
        if (n === undefined) { const u = store.get(id); n = u ? normText(u.name || "") : ""; memo.set(id, n); }
        return n;
      };
    }
    // Сервер и домен записи — один раз на объект за запрос. Сервер — узел записи, без него — сервер объекта по правилу узла;
    // домен — объекта, без него — узла. Объекта уже нет — его сервер и домен неизвестны
    function jPlaceOf() {
      const memo = new Map();
      const of = (id) => {
        let p = memo.get(id);
        if (p === undefined) {
          const u = store.get(id), at = u ? audNode(u) : null;
          p = { server: at ? at.id : null, domain: u ? (isArea(u.kind) ? u.uid : u.domainId || null) : null };
          memo.set(id, p);
        }
        return p;
      };
      return {
        server: (e) => (e.fields && e.fields.node ? e.fields.node.id : e.deviceId ? of(e.deviceId).server : null),
        domain: (e) => (e.deviceId && of(e.deviceId).domain) || (e.fields && e.fields.node ? of(e.fields.node.id).domain : null),
      };
    }
    const jTextOk = (t, h, name) => {
      const has = (x) => h.includes(x) || (!!name && name.includes(x));
      if (t.neg.some(has)) return false;
      return !t.groups.length || t.groups.some((g) => g.every(has));
    };
    // Общие условия (время, подсистема, категория, сервер, домен, текст) и по полю: level, kind, deviceId, actor
    function jPasser(w) {
      const name = jNameOf(), place = jPlaceOf();
      const base = (e) => {
        if (w.brief && jDetailed.has(e.id) && !jWhole.has(e.id)) return false;
        if (w.from !== null || w.to !== null) { const t = jWhen(e); if ((w.from !== null && !(t >= w.from)) || (w.to !== null && !(t <= w.to))) return false; }
        if (w.source && e.source !== w.source) return false;
        if ((w.cat && !w.cat.has(e.category)) || (w.catNot && w.catNot.has(e.category))) return false;
        if ((w.srv && !w.srv.has(place.server(e))) || (w.dom && !w.dom.has(place.domain(e)))) return false;
        return !w.text || jTextOk(w.text, jHayOf(e), name(e.deviceId));
      };
      const level = (e) => { const l = jLevelOf(e); return (!w.level || w.level.has(l)) && !(w.levelNot && w.levelNot.has(l)); };
      const kind = (e) => (!w.kind || w.kind.has(e.kind)) && !(w.kindNot && w.kindNot.has(e.kind));
      const dev = (e) => (!w.dev || (w.exact ? w.dev.has(e.deviceId) : [...w.dev].some((id) => journalAbout(e, id)))) && !(w.devNot && w.devNot.has(e.deviceId));
      const actor = (e) => (!w.actor || w.actor.has(e.actor)) && !(w.actorNot && w.actorNot.has(e.actor));
      return { base, level, kind, dev, actor, all: (e) => base(e) && level(e) && kind(e) && dev(e) && actor(e) };
    }
    const jShow = (e) => { const o = clone(e); o.level = jLevelOf(e); return o; };
    // Счётчики: поле считается без своего условия; periodTotal — за период, служебные — если их не скрывают
    function journalFacets(q) {
      const w = jWhere(q), P = jPasser(w);
      const cnt = { level: new Map(), kind: new Map(), deviceId: new Map(), actor: new Map() };
      const inc = (m, v) => { if (v) m.set(v, (m.get(v) || 0) + 1); };
      const serviceHidden = (w.level && !w.level.has("service")) || (w.levelNot && w.levelNot.has("service"));
      let total = 0, periodTotal = 0;
      for (const e of jSeen()) {
        if (w.brief && jDetailed.has(e.id) && !jWhole.has(e.id)) continue;
        if (w.from !== null || w.to !== null) { const t = jWhen(e); if ((w.from !== null && !(t >= w.from)) || (w.to !== null && !(t <= w.to))) continue; }
        const lv = jLevelOf(e);
        if (!(serviceHidden && lv === "service")) periodTotal++;
        if (!P.base(e)) continue;
        const ok = [P.level(e), P.kind(e), P.dev(e), P.actor(e)], fails = ok.filter((x) => !x).length;
        if (fails === 0) { total++; inc(cnt.level, lv); inc(cnt.kind, e.kind); inc(cnt.deviceId, e.deviceId); inc(cnt.actor, e.actor); } else if (fails === 1) {
          if (!ok[0]) inc(cnt.level, lv); else if (!ok[1]) inc(cnt.kind, e.kind); else if (!ok[2]) inc(cnt.deviceId, e.deviceId); else inc(cnt.actor, e.actor);
        }
      }
      const lim = q.facetLimit === undefined ? null : Number(q.facetLimit);
      if (lim !== null && !(Number.isInteger(lim) && lim >= 1)) return problem(422, "VALIDATION_FAILED", "facetLimit — целое от 1", { field: "facetLimit" });
      const facets = {}, more = {};
      Object.entries(cnt).forEach(([f, m]) => {
        const all = [...m].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : 1));
        facets[f] = lim ? all.slice(0, lim) : all;
        if (lim && all.length > lim) more[f] = all.length - lim;
      });
      return { status: 200, body: Object.assign({ total, periodTotal, facets }, Object.keys(more).length ? { more } : {}) };
    }
    function journalList(q) {
      const w = jWhere(q), P = jPasser(w);
      if (q.around !== undefined) {
        const all = jSeen(), a = all.find((e) => e.id === q.around);
        if (!a) return notFound("Запись журнала");
        const limit = limitOf(q);
        if (limit === null) return limitBad();
        const hit = all.filter((e) => e === a || P.all(e));
        const i = hit.indexOf(a), from = Math.max(0, Math.min(i - Math.floor((limit - 1) / 2), hit.length - limit));
        return { status: 200, body: { items: hit.slice(from, from + limit).map(jShow), truncated: hit.length > limit, withheldCount: 0 } };
      }
      // Встроенный сервер прав на журнал не проверяет; скрывает он только записи о конфиденциальных закладках (jSeen).
      // Страница по ключу записи, как pageList: вставка новых записей не сдвигает. prevCursor (0.9.0) — страница перед
      // первой записью этой; offset — сколько записей отбора перед страницей («Записи 101–200 из N»)
      const limit = limitOf(q);
      if (limit === null) return limitBad();
      const scope = scopeOf("journal", q), cur = cursorRead(q, scope);
      if (cur.bad) return cur.bad;
      const rows = jSeen().filter(P.all);
      let start = 0;
      if (cur.at !== null) {
        let i = rows.findIndex((e) => (cur.back ? !(jRank(e) < cur.at) : jRank(e) > cur.at));
        if (i < 0) i = rows.length;
        start = cur.back ? Math.max(0, i - limit) : i;
      }
      const page = rows.slice(start, start + limit), more = start + page.length < rows.length;
      const body = { items: page.map(jShow), truncated: more, withheldCount: 0, offset: start };
      if (more && page.length) body.nextCursor = cursorMake(scope, jRank(page[page.length - 1]), cur.exp);
      if (start > 0 && page.length) body.prevCursor = cursorMake(scope, jRank(page[0]), cur.exp, true);
      return { status: 200, body };
    }
    // Время ISO 8601 со смещением пояса tz: 2026-11-11T13:02:05+03:00. Смещение — одно на час, по кэшу
    function jIsoIn(tz) {
      const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset", year: "numeric" }), memo = new Map();
      const offOf = (t) => {
        const h = Math.floor(t / 36e5);
        let o = memo.get(h);
        if (o === undefined) {
          const m = (f.formatToParts(new Date(h * 36e5)).find((x) => x.type === "timeZoneName") || {}).value || "GMT";
          const g = m.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
          o = g ? (g[1] === "-" ? -1 : 1) * (Number(g[2]) * 60 + Number(g[3] || 0)) : 0;
          memo.set(h, o);
        }
        return o;
      };
      const p2 = (x) => String(x).padStart(2, "0");
      return (t) => {
        const o = offOf(t), d = new Date(t + o * 6e4), a = Math.abs(o);
        return `${d.toISOString().slice(0, 19)}${o < 0 ? "-" : "+"}${p2(Math.floor(a / 60))}:${p2(a % 60)}`;
      };
    }
    // Выгрузка CSV (0.9.0): записи отбора GET /journal целиком, без курсора и предела. Время — в поясе tz (умолчание —
    // Me.timezone), со смещением. Заголовки — lang (ru, en); разделитель — delimiter. Значение с «=», «+», «-», «@» в начале —
    // с апострофом: иначе Excel выполнит его как формулу. Выгрузка сама — запись аудита «Экспорт журнала»
    const J_LEVEL_EN = { alarm: "Alarm", error: "Error", audit: "Audit", info: "Information", service: "Service" };
    function journalExport(q) {
      const tz = q.tz || db.timezone || "UTC";
      try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch (e) { return problem(422, "VALIDATION_FAILED", "tz — имя часового пояса IANA, например Europe/Moscow", { field: "tz" }); }
      const sep = q.delimiter === undefined ? "," : q.delimiter;
      if (sep !== "," && sep !== ";") return problem(422, "VALIDATION_FAILED", "delimiter — «,» или «;»", { field: "delimiter" });
      if (q.lang !== undefined && !["ru", "en"].includes(q.lang)) return problem(422, "VALIDATION_FAILED", "lang — ru или en", { field: "lang" });
      const en = q.lang === "en", P = jPasser(jWhere(q)), at = jIsoIn(tz);
      const cell = (x) => { x = String(x == null ? "" : x); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return /["\n\r,;]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
      const head = en ? ["ID", "Occurred", "Recorded", "Group", "Event code", "Event", "Object", "Object ID", "Who", "IP address", "Change", "Description"]
        : ["ID", "Случилось", "Записано", "Группа", "Код события", "Событие", "Объект", "ID объекта", "Кто", "IP-адрес", "Было → стало", "Описание"];
      const out = ["\ufeff" + head.map(cell).join(sep)], names = new Map();
      const nameOf = (id) => { if (!id) return ""; if (!names.has(id)) { const u = store.get(id); names.set(id, u ? u.name || "" : ""); } return names.get(id); };
      let n = 0;
      for (const e of jSeen()) {
        if (!P.all(e)) continue;
        n++;
        const lv = jLevelOf(e), f = e.fields || {}, ch = f.change, t = Date.parse(e.occurredAt || e.at);
        out.push([e.id, at(t), at(Date.parse(e.at)), en ? J_LEVEL_EN[lv] : J_LEVEL_TEXT[lv], e.kind || "", jKindLabel(e.kind) || "", nameOf(e.deviceId), e.deviceId || "",
          e.actor || J_SYSTEM, f.ip || "", ch ? `${ch.field}: ${ch.before} → ${ch.after}` : "", e.text].map(cell).join(sep));
      }
      const stamp = at(now()).slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
      journalAdd({ id: uuid("journal"), at: iso(now()), occurredAt: iso(now()), category: "audit", level: "audit", kind: "jexport", source: "backend",
        text: `Экспорт журнала в CSV: ${n} ${n % 10 === 1 && n % 100 !== 11 ? "запись" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "записи" : "записей"}`,
        fields: Object.assign({ rows: n, operation: "exportJournal" }, reqIp ? { ip: reqIp } : {}, audWho(me, null)) });
      return { status: 200, body: out.join("\r\n") + "\r\n", headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="journal-${stamp}.csv"` } };
    }
    /* Аудит (0.9.0): каждый запрос, который меняет систему (POST, PUT, PATCH, DELETE с ответом 2xx), — запись журнала:
       кто (логин пользователя запроса), откуда (ip), операция контракта и для PUT и PATCH — «было → стало» по чтению того же
       пути до и после. Не пишутся: разговор с ассистентом, наблюдение потока, проверки без записи. Частые команды (PTZ,
       живое видео, разговор) того же пользователя по тому же пути за 30 с — одна запись; остальные — каждая.
       Секреты не попадают в журнал: ключи с паролем, токеном, заголовками — «••••», в адресе — без имени и пароля,
       в тексте — «Authorization: ••••» */
    // Вход и выход (0.100.0) пишут свои записи login, login.fail, logout: без тела запроса, в нём пароль
    const AUDIT_SKIP = new Set(["assistTurn", "uploadFile", "putStreamWatch", "validateUnits", "checkExport", "testRule", "createTwoFactorSecret",
      "getSignIn", "signIn", "probeSignIn", "continueSignIn", "signOut",
      // Свою запись client.set пишет сама операция (0.104.0)
      "recordClientSettings"]);
    const AUDIT_SAME_MS = 30000;
    const AUDIT_SAME_OPS = new Set(["putUnitPtz", "deleteUnitPtz", "startUnitLive", "moveUnitLive", "startUnitTalk"]);
    const AUDIT_HIDE = /pass(word)?|secret|token|apikey|api_key|private|credential|authorization|cookie|headers/i;
    const AUDIT_SKIP_KEYS = new Set(["version", "denied", "status", "hasChildren", "updatedAt", "createdAt", "createdBy", "changedAt", "changedBy", "etag", "links"]);
    const AUDIT_MASK = "••••";
    // Адрес без секретов: //имя:пароль@ и параметры ?pass=…, &access_token=…, &key=… Для имён объектов — только он: слово «Token» в имени — не секрет
    const auditAddress = (v) => String(v).replace(/(\/\/)[^/\s:@]+:[^/\s@]+@/g, `$1${AUDIT_MASK}@`)
      .replace(/(^|[?&;\s])([\w-]*(?:pass|passwd|password|pwd|token|secret|key|sig|signature))=[^\s,;&"']+/gi, `$1$2=${AUDIT_MASK}`);
    // Строка без секретов: имя и пароль в адресе, «Authorization: …», «Bearer …», «password=…»
    const auditText = (v) => auditAddress(v)
      .replace(/\b(authorization|bearer|password|passwd|pwd|token|secret|api[-_]?key)(\s*[:=]\s*|\s+)(?:bearer\s+|basic\s+)?[^\s,;&"']+/gi, `$1$2${AUDIT_MASK}`);
    // Значение без секретов: ключи секретов — «••••», строки — через auditText, вглубь объектов и массивов
    const auditMask = (v, key) => {
      if (key && AUDIT_HIDE.test(key) && v !== null && v !== undefined && v !== "") return AUDIT_MASK;
      if (typeof v === "string") return auditText(v);
      if (Array.isArray(v)) return v.map((x) => auditMask(x));
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, auditMask(x, k)]));
      return v;
    };
    function auditSnap(path) {
      const r = compiled.filter((x) => x.method === "GET" && !x.test && x.re.test(path)).sort((a, b) => a.names.length - b.names.length)[0];
      if (!r) return null;
      const m = path.match(r.re), params = {};
      r.names.forEach((name, i) => (params[name] = decodeURIComponent(m[i + 1])));
      const was = coreMode;
      coreMode = /^\/units(\/|$)/.test(path);
      try {
        const res = r.fn(params, {}, {}, {});
        return res && res.status === 200 && res.body && typeof res.body === "object" && !Array.isArray(res.body.items) ? clone(res.body) : null;
      } catch (e) {
        return null;
      } finally {
        coreMode = was;
      }
    }
    // Плоский вид для сравнения: путь → значение; вглубь объектов и массивов (steps[0].url), глубже 4 — целиком, без секретов
    function auditFlat(o, pre, out, depth) {
      Object.entries(o || {}).forEach(([k, v]) => {
        if (!pre && AUDIT_SKIP_KEYS.has(k)) return;
        if (/Options$/.test(k)) return;
        const key = pre ? (Array.isArray(o) ? `${pre}[${k}]` : `${pre}.${k}`) : k;
        if (AUDIT_HIDE.test(k) && v !== null && v !== undefined && v !== "" && !(v && typeof v === "object" && !Object.keys(v).length)) out.set(key, { $secret: JSON.stringify(v) });
        else if (v && typeof v === "object" && depth < 4 && Object.keys(v).length) auditFlat(v, key, out, depth + 1);
        else out.set(key, auditMask(v));
      });
      return out;
    }
    function auditDiff(before, after) {
      if (!before || !after) return [];
      const a = auditFlat(before, "", new Map(), 0), b = auditFlat(after, "", new Map(), 0), out = [];
      const schema = (((kinds && after.kind && kinds.get(after.kind)) || {}).schema || {}).properties || {};
      const LABEL = { name: "Имя", parentId: "Родитель", folders: "Папки", enabled: "Включено" };
      const show = (v) => (v === undefined || v === null || v === "" ? "—" : typeof v === "string" ? v : JSON.stringify(v)).slice(0, 200);
      // Код скрипта — только число строк: в коде бывают адреса и пароли
      const lines = (v) => (typeof v === "string" && v ? `строк: ${v.split("\n").length}` : "—");
      new Set([...a.keys(), ...b.keys()]).forEach((k) => {
        if (out.length >= 20 || JSON.stringify(a.get(k)) === JSON.stringify(b.get(k))) return;
        const prop = k.startsWith("properties.") ? schema[k.slice(11).split(/[.[]/)[0]] : null;
        const hide = (x) => (x && x.$secret !== undefined) || (prop && prop.writeOnly);
        const val = (x) => (hide(x) ? (x === undefined || x === null ? "—" : AUDIT_MASK) : show(x));
        const field = (prop && prop["x-label"] && prop["x-label"].text) || LABEL[k] || k.replace(/^properties\./, "");
        if (k === "properties.body" && kinds && kinds.profileOf(after.kind, "vms.script/1")) {
          const x = lines(a.get(k)), y = lines(b.get(k));
          return out.push({ field, before: x, after: x === y ? "изменено" : y });
        }
        out.push({ field, before: val(a.get(k)), after: val(b.get(k)) });
      });
      return out;
    }
    function auditAdd(operationId, method, path, params, body, res, before, after, ctx) {
      const summary = OP_SUMMARY.get(operationId) || operationId, kind = `api.${operationId}`, actor = reqActor || J_SYSTEM;
      const uid = params.uid || (res.body && typeof res.body.uid === "string" ? res.body.uid : null);
      const u = uid ? store.get(uid) : null;
      const pick = (o) => (o && typeof o.name === "string" ? o.name : "");
      const name = (u && u.name) || pick(after) || pick(before) || pick(res.body) || pick(body) || res.about;
      const changes = method === "PUT" || method === "PATCH" ? auditDiff(before, after) : [];
      const top = db.journal[0];
      if (AUDIT_SAME_OPS.has(operationId) && top && top.kind === kind && top.actor === actor && top.fields && top.fields.path === path && now() - Date.parse(top.at) < AUDIT_SAME_MS) return;
      const at = iso(now());
      const ruleId = params.ruleId || (/^\/rules\/[^/]+/.test(path) && params.id) || null;
      const fields = Object.assign({ operation: operationId, method, path }, reqIp ? { ip: reqIp } : {}, ruleId ? { ruleId } : {}, audWho(me, u, ctx && uid && !u ? ((ctx.units.get(uid) || {}).was || {}).node : null),
        changes.length ? { change: changes[0] } : {}, changes.length > 1 ? { changes } : {});
      const entry = Object.assign({ id: ctx ? ctx.id : uuid("journal"), at, occurredAt: at, category: "audit", level: "audit", kind, source: "backend", actor,
        text: name ? `${summary}: ${auditAddress(name)}` : summary, fields }, uid ? { deviceId: uid } : {}, u && u.kind === "camera" ? { cameraId: uid } : {});
      if (operationId === "createUnitBookmark" && (res.body || {}).confidential) jSecret.add(entry);
      journalAdd(entry);
    }
    /* Аудит по объектам (с 0.104.0, возможность journalAuditObjects). Запись о запросе api.<операция> говорит, что сделал клиент;
       записи по объектам — что изменилось: по одной на объект, с видом по смыслу (cam.set, det.del, user.locked…), узлом
       (fields.node), ролью автора (fields.role) и «было → стало». Связь — fields.requestId, у шага групповой операции ещё
       fields.groupOperationId.
       Отрезок аудита (aud) открывают запрос и каждый шаг операции. Место, которое меняет объект, правило или права, помечает
       его до правки (audTouch, audMade, audGone, audRule), в конце отрезка audFlush сравнивает «было» и «стало». Неудача запроса
       или шага записей не даёт. Следствия (снятые ссылки, правило без цели) своих записей не имеют: они — часть действия */
    const AUD_MAX = 20;
    // [код, подпись]: категория и группа — audit
    const J_AUDIT_KINDS = [
      ["dev.set", "Изменение устройства"], ["dev.reset", "Сброс настроек устройства"],
      ["det.add", "Добавление детектора"], ["det.set", "Изменение детектора"], ["det.del", "Удаление детектора"], ["det.reset", "Сброс настроек детектора"],
      ["det.zone.add", "Добавление зоны детектора"], ["det.zone.set", "Изменение зоны детектора"], ["det.zone.del", "Удаление зоны детектора"],
      ["rule.add", "Добавление правила"], ["rule.del", "Удаление правила"],
      ["notifier.add", "Добавление оповещателя"], ["notifier.set", "Изменение оповещателя"], ["notifier.del", "Удаление оповещателя"],
      ["exportagent.add", "Добавление агента экспорта"], ["exportagent.set", "Изменение агента экспорта"], ["exportagent.del", "Удаление агента экспорта"],
      ["folder.add", "Добавление папки"], ["folder.set", "Изменение папки"], ["folder.del", "Удаление папки"], ["folder.include", "Включение в папку"], ["folder.exclude", "Исключение из папки"],
      ["node.include", "Включение сервера в домен"], ["node.exclude", "Исключение сервера из домена"], ["node.set", "Изменение сервера"],
      ["domain.add", "Добавление домена"], ["domain.set", "Изменение домена"], ["domain.del", "Удаление домена"],
      ["user.add", "Добавление пользователя"], ["user.set", "Изменение пользователя"], ["user.del", "Удаление пользователя"], ["user.locked", "Блокировка пользователя"],
      ["role.add", "Добавление роли"], ["role.del", "Удаление роли"], ["role.assign", "Назначение роли"], ["role.unassign", "Снятие роли"],
      ["usergroup.add", "Добавление группы пользователей"], ["usergroup.set", "Изменение группы пользователей"], ["usergroup.del", "Удаление группы пользователей"],
      ["ldap.add", "Добавление каталога LDAP"], ["ldap.set", "Изменение каталога LDAP"], ["ldap.del", "Удаление каталога LDAP"], ["ldap.sync.start", "Начало синхронизации LDAP"], ["ldap.sync.stop", "Конец синхронизации LDAP"],
      ["arch.add", "Добавление хранилища"], ["arch.set", "Изменение хранилища"], ["arch.del", "Удаление хранилища"], ["arch.bind", "Изменение записи в архив"], ["arch.repl", "Изменение репликации архива"],
      ["syslog.keep", "Изменение срока хранения журнала"], ["syslog.clean", "Изменение периода очистки журнала"], ["wmark.set", "Изменение водяного знака"],
      ["zone.arm", "Постановка на охрану"], ["zone.disarm", "Снятие с охраны"], ["al.raise", "Запуск тревоги"],
      ["al.confirmed", "Тревога подтверждена"], ["al.suspicious", "Тревога подозрительная"], ["al.false", "Тревога ложная"], ["al.close", "Тревога закрыта без оценки"], ["al.postpone", "Оценка тревоги отложена"], ["al.taken", "Тревога взята в обработку"],
      ["layout.view", "Просмотр раскладки"], ["bookmark.add", "Добавление закладки"], ["bookmark.set", "Изменение закладки"], ["bookmark.del", "Удаление закладки"],
      ["comment.add", "Добавление комментария в архив"], ["comment.set", "Изменение комментария в архиве"], ["comment.del", "Удаление комментария из архива"], ["arch.cut", "Удаление отрезка архива"],
      ["client.set", "Изменение настроек клиента"],
      ["unit.add", "Добавление объекта"], ["unit.set", "Изменение объекта"], ["unit.del", "Удаление объекта"],
    ];
    const audOn = () => can("journalAuditObjects");
    // Роль и узел записи, у которой автор — человек userId (вход, выход, запрос, экспорт журнала)
    function audWho(userId, u, node) {
      if (!audOn()) return {};
      const role = audRole(userId), at = node || audNode(u);
      return Object.assign({}, role ? { role } : {}, at ? { node: at } : {});
    }
    // Запросы, у которых есть записи по объектам: их скрывает hideDetailedRequests
    let aud = null, jDetailed = new Set();
    // Команда в шаге операции, о которой записи по объекту нет (открыть дверь, опросить устройство): запись о запросе не скрывать
    let jWhole = new Set();
    const audNew = (o) => Object.assign({ units: new Map(), rules: new Map(), notes: [], access: null, catalogPasswords: new Set() }, o);
    // Работа fn в отрезке ctx: удалась (ok) — записи по объектам. Сбой аудита действие не ломает
    function audRun(ctx, fn, ok) {
      const was = aud;
      aud = ctx;
      try {
        const res = fn();
        if (ctx && ok(res)) try { audFlush(ctx); } catch (e) { console.error("аудит:", e); }
        return res;
      } finally {
        aud = was;
      }
    }
    // Роли человека на этот момент: имена через запятую; нет ролей или человека — null
    const audRole = (userId) => roleIdsOf(userId).map((id) => (db.access.roles.find((r) => r.id === id) || {}).name).filter(Boolean).join(", ") || null;
    // Синхронизацию каталога ведёт сервер из его расписания, иначе — главный
    const audCatalogNode = (c) => audNode((c.schedule && c.schedule.serverId && store.get(c.schedule.serverId)) || null);
    // Узел: сервер, который выполняет изменение объекта, — он сам, его serverId, сервер-исполнитель или сервер родителя;
    // иначе и у действия без объекта — главный сервер домена
    function audNode(u) {
      let s = null;
      for (let x = u, n = 0; x && !s && n < 8; n++, x = x.parentId ? store.get(x.parentId) : null) {
        if (kinds.profileOf(x.kind, "vms.server/1")) s = x;
        else if (props(x).serverId) s = store.get(props(x).serverId);
        else { const ex = store.has(x.uid) ? executorOf(x) : null; s = ex ? store.get(ex.id) : null; }
      }
      if (!s) {
        const dom = u ? (isArea(u.kind) ? u.uid : u.domainId) : (store.byKind("domain")[0] || {}).uid;
        const all = store.byKind("server").filter((x) => x.domainId === dom);
        s = all.find((x) => props(x).role === "primary") || all[0] || null;
      }
      return s ? { id: s.uid, name: s.name } : null;
    }
    // Объект как он есть: свойства, папки, место, секреты (их сравнивают в памяти, в запись они не идут), имя камеры-владельца
    function audUnit(u) {
      const cam = audCamera(u), own = clone(props(u));
      // Журнал сервера профиль считает при чтении: до первой команды своих значений у объекта нет
      if (kinds.profileOf(u.kind, "vms.server/1")) { const shown = unitView(u).properties; ["logLevel", "logFiles"].forEach((n) => shown[n] !== undefined && (own[n] = shown[n])); }
      return { uid: u.uid, kind: u.kind, name: u.name, parentId: u.parentId || null, domainId: u.domainId || null, folders: (u.folders || []).slice(), properties: own,
        // У секрета из набора есть только признак «задан»: без него журнал не увидит, что секрет стёрли
        secrets: Object.fromEntries(secretNamesOf(u).map((n) => [n, secrets.get(secretKey(u.uid, n)) || !!(u.secrets && u.secrets[n]) || undefined])), node: audNode(u), camera: cam ? { uid: cam.uid, name: cam.name } : null,
        parent: u.parentId && store.get(u.parentId) ? store.get(u.parentId).name : null, domain: u.domainId && store.get(u.domainId) ? store.get(u.domainId).name : null };
    }
    function audCamera(u) {
      for (let x = u, n = 0; x && n < 6; n++, x = x.parentId ? store.get(x.parentId) : null) if (kinds.profileOf(x.kind, "vms.camera/1")) return x;
      return null;
    }
    const audTouch = (u) => { if (aud && u && !aud.units.has(u.uid)) aud.units.set(u.uid, { was: audUnit(u) }); };
    // Созданное: запись — о первом, остальные — числом children
    const audMade = (list) => { if (aud) list.forEach((u, i) => aud.units.set(u.uid, i ? { skip: true } : { made: true, children: list.length - 1 })); };
    function audGone(u, children, note) {
      if (!aud) return;
      const had = aud.units.get(u.uid) || {};
      if (had.made) aud.units.delete(u.uid);
      else if (!had.skip) aud.units.set(u.uid, { was: had.was || audUnit(u), gone: true, children, note });
    }
    // Правило: made — новое, gone — удалённое; by — «система» у автоправила
    function audRule(r, mark, by) {
      if (!aud) return;
      const had = aud.rules.get(r.id);
      if (had && mark === "gone" && had.made) return aud.rules.delete(r.id);
      if (!had || mark === "gone") aud.rules.set(r.id, Object.assign({ was: had ? had.was : clone(r), by: by || null }, mark ? { [mark]: true } : {}));
    }
    const AUD_ACCESS = new Set(["applyAccess", "unlockAccessUser", "enableTwoFactor", "disableTwoFactor"]);
    const audAccess = () => ({ users: clone(db.access.users), roles: clone(db.access.roles), groups: clone(db.access.groups), catalogs: clone(db.access.catalogs), pwd: new Map(pwdUsed), keys: new Set(twoFactorKeys.keys()) });

    /* ----- Записи ----- */

    const audRoleOf = (login) => { const u = db.access.users.find((x) => x.login === login), role = u ? audRole(u.id) : null; return role ? { role } : {}; };
    // Кто, откуда, роль и связь — из отрезка; by — автор не из отрезка («система» или человек, чьё действие идёт позже запроса)
    function audWrite(ctx, kind, text, o) {
      const at = iso(now()), by = o.by || ctx.actor || J_SYSTEM, mine = by === ctx.actor, ch = o.changes || [];
      const fields = Object.assign({}, mine && ctx.ip ? { ip: ctx.ip } : {}, mine && ctx.role ? { role: ctx.role } : !mine && by !== J_SYSTEM ? audRoleOf(by) : {}, o.node ? { node: o.node } : {},
        ctx.id ? { requestId: ctx.id } : {}, ctx.groupOperationId ? { groupOperationId: ctx.groupOperationId } : {}, o.fields || {},
        ch.length ? { change: ch[0] } : {}, ch.length > 1 ? { changes: ch } : {});
      const one = ch.length === 1 ? `, ${ch[0].field}: ${ch[0].before} → ${ch[0].after}` : ch.length ? `, изменено полей: ${ch.length === AUD_MAX ? `${AUD_MAX} и больше` : ch.length}` : "";
      const entry = Object.assign({ id: uuid("journal"), at, occurredAt: at, category: "audit", level: "audit", kind, source: "backend", actor: by, text: `${audKindText(kind)}: ${text}${one}`, fields },
        o.deviceId ? { deviceId: o.deviceId } : {}, o.cameraId ? { cameraId: o.cameraId } : {});
      if (o.secret) jSecret.add(entry);
      journalAdd(entry);
      ctx.wrote = true;
      if (ctx.id) jDetailed.add(ctx.id);
    }
    const AUD_TEXT = new Map(J_STAND_KINDS.map(([id, , text]) => [id, text]).concat(J_AUDIT_KINDS));
    const audKindText = (id) => AUD_TEXT.get(id) || id;
    const audWord = (s) => (/^\S\p{Lu}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
    // «камера «Вход»», «детектор «Движение», камера «Вход»»
    function audName(x) {
      const label = (((kinds.get(x.kind) || {}).label || {}).text || "Объект").split(":")[0];
      return `${audWord(label)} «${auditAddress(x.name)}»${x.camera && x.camera.uid !== x.uid ? `, камера «${auditAddress(x.camera.name)}»` : ""}`;
    }
    // Семейство кодов вида. Потоки камеры и тома хранилища — часть владельца (owner)
    function audFamily(kind) {
      const is = (p) => !!kinds.profileOf(kind, p);
      if (is("vms.camera/1")) return { add: "dev.add", set: "cam.set", del: "dev.del", reset: "dev.reset" };
      if (is("vms.stream/1")) return { add: "cam.set", set: "cam.set", del: "cam.set", reset: "dev.reset", part: "Поток" };
      if (is("vms.detector/1") || is("vms.subdetector/1")) return { add: "det.add", set: "det.set", del: "det.del", reset: "det.reset" };
      if (is("vms.archive/1")) return { add: "arch.add", set: "arch.set", del: "arch.del" };
      if (is("vms.volume/1")) return { add: "arch.set", set: "arch.set", del: "arch.set", part: "Том" };
      if (is("vms.server/1")) return { add: "node.include", set: "node.set", del: "node.exclude" };
      if (isArea(kind)) return { add: "domain.add", set: "domain.set", del: "domain.del" };
      if (kind === "folder") return { add: "folder.add", set: "folder.set", del: "folder.del" };
      if (kind === "email" || kind === "sms") return { add: "notifier.add", set: "notifier.set", del: "notifier.del" };
      if (kind === "export") return { add: "exportagent.add", set: "exportagent.set", del: "exportagent.del" };
      const dev = is("vms.acs/1") || is("vms.edge/1") || is("vms.pos/1") || ["ipsrv", "channel", "mic", "spk", "sensor", "relay"].includes(kind) || /^(security_controller|demo_gateway)\//.test(kind);
      return dev ? { add: "dev.add", set: "dev.set", del: "dev.del" } : { add: "unit.add", set: "unit.set", del: "unit.del" };
    }

    /* ----- «Было → стало» ----- */

    const audSame = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    const audObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
    const audCut = (s) => { s = auditText(s); return s.length > 200 ? `${s.slice(0, 199)}…` : s; };
    const audPoints = (v) => Array.isArray(v) && v.length > 0 && v.every(Array.isArray);
    const AUD_CODES = { keyframes: "Только опорные кадры", part: "Раздел целиком", file: "Файл", dir: "Папка", block: "Блочное", object: "Объектное", vhost: "Поддоменом", path: "Путём" };
    // Значение словами: подпись перечня, имя объекта по ссылке, единица, «Да» и «Нет»
    function audValue(s, v) {
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return "—";
      if (typeof v === "boolean") return v ? "Да" : "Нет";
      const word = ((s["x-enum-labels"] || {})[v] || {}).text;
      if (word) return word;
      // Перечень без подписей в схеме: код — словами здесь
      if (s.enum && AUD_CODES[v]) return AUD_CODES[v];
      if (s.enum && /^\d+s$/.test(v)) return `Кадр каждые ${parseInt(v, 10)} с`;
      // Код скрипта журнал не пересказывает: только число строк (linesOnly ставит audSchema)
      if (s.linesOnly && typeof v === "string") return `строк: ${v.split("\n").length}`;
      if (typeof v === "string") { const u = s["x-ref"] ? store.get(v) : null; return audCut(u ? u.name : v); }
      if (typeof v === "number") return `${v}${s["x-ui-unit"] ? ` ${s["x-ui-unit"]}` : ""}`;
      if (audPoints(v)) return `точек: ${v.length}`;
      if (Array.isArray(v)) return v.some(audObj) ? `строк: ${v.length}` : audCut(v.map((x) => audValue(s.items || {}, x)).join(", "));
      return "задано";
    }
    // Ключ строк массива объектов: поле, значения которого есть у каждой строки и не повторяются
    const audRowKey = (...lists) => ["archiveId", "id", "uid", "n", "key", "name", "streamId", "ip"].find((k) => lists.every((l) => l.every((x) => x[k] != null) && new Set(l.map((x) => x[k])).size === l.length));
    // Разница двух значений по схеме, вглубь. field — подпись места; words — схемы с подписями для полей, у которых в самой схеме подписи нет
    function audDiff(s, a, b, field, out, words, key) {
      s = s || {};
      if (a === undefined && s.default !== undefined) a = s.default;
      if (b === undefined && s.default !== undefined) b = s.default;
      if (s.readOnly || audSame(a, b)) return;
      const put = (before, after) => out.push({ field: audCut(field).slice(0, 120), before, after });
      if (s.writeOnly || (key && AUDIT_HIDE.test(key))) return put(a == null || a === "" ? "—" : AUDIT_MASK, b == null || b === "" ? "—" : AUDIT_MASK);
      if ((audObj(a) || a == null) && (audObj(b) || b == null)) {
        const P = s.properties || {}, rest = [];
        [...new Set(Object.keys(a || {}).concat(Object.keys(b || {})))].forEach((k) => {
          const S = Object.assign({}, (words || {})[k], P[k]), label = (S["x-label"] || {}).text, x = (a || {})[k], y = (b || {})[k];
          if (label || AUDIT_HIDE.test(k)) audDiff(S, x, y, label ? `${field} — ${label}` : field, out, null, k);
          else if (!S.readOnly && !audSame(x, y)) rest.push(k);
        });
        // Поля без подписи — одной строкой: код поля человеку ничего не говорит
        if (rest.length) put(a == null ? "—" : "задано", b == null ? "—" : a == null ? "задано" : "изменено");
        return;
      }
      const rows = (v) => v == null || (Array.isArray(v) && v.every(audObj)), rowKey = rows(a) && rows(b) ? audRowKey(a || [], b || []) : null;
      if (rowKey) {
        const I = s.items || {}, name = (x) => { const u = I.properties && (I.properties[rowKey] || {})["x-ref"] ? store.get(x[rowKey]) : null; return audCut(u ? u.name : x.name || x[rowKey]); };
        const was = new Map((a || []).map((x) => [x[rowKey], x])), next = new Map((b || []).map((x) => [x[rowKey], x]));
        const before = out.length;
        was.forEach((x, k) => next.has(k) || put(name(x), "—"));
        next.forEach((x, k) => (was.has(k) ? audDiff(I, was.get(k), x, `${field} «${name(x)}»`, out, words) : put("—", name(x))));
        if (out.length === before) put("задано", "изменён порядок");
        return;
      }
      const x = audValue(s, a), y = audValue(s, b);
      put(x, x === y ? "изменено" : y);
    }
    // Схема вида для этих свойств; у единиц СКУД настройки (properties) подписывает шаблон её контроллера
    function audSchema(u) {
      const s = kinds.unitSchema(u.kind, u.properties) || {}, P = Object.assign({}, s.properties);
      if (P.body && kinds.profileOf(u.kind, "vms.script/1")) P.body = Object.assign({}, P.body, { linesOnly: true });
      if (kinds.profileOf(u.kind, "vms.acs/1") && u.parentId) {
        const host = store.get(u.parentId), t = host && (props(host).unitOptions || []).find((o) => o.model === u.properties.model && o.type === u.kind);
        if (t) P.properties = Object.assign({}, P.properties, { properties: Object.fromEntries((t.properties || []).filter((r) => r.name).map((r) => [r.key, Object.assign({ "x-label": { text: r.name } }, r.ref ? { "x-ref": {}, items: { "x-ref": {} } } : {})])) });
      }
      return P;
    }
    const AUD_BIND = new Set(["archiveId", "extraArchives", "recordMode", "recordScheduleId", "preRecordSec", "recordDetectorIds", "alarmArchiveId", "retentionDays", "minDepthDays"]);
    const AUD_ZONES = ["zone", "zoneTo", "extraZones", "peopleZone", "speedCalibArea"];
    const AUD_ZONE_WORDS = { points: { "x-label": { text: "Точки" } }, name: { "x-label": { text: "Имя" } }, type: { "x-label": { text: "Тип зоны" }, "x-enum-labels": { in: { text: "Контроль" }, ex: { text: "Исключение" } } } };
    // Подписи полей дополнительного архива — у одноимённых полей камеры; её умолчания к архиву не относятся
    const audExtraWords = (P) => Object.fromEntries(["archiveId", ...AUD_BIND, "decimation"].filter((k) => P[k]).map((k) => { const w = Object.assign({}, P[k]); delete w.default; return [k, w]; }));
    // Свой срок не задан — действует срок хранилища: в «было — стало» он и нужен, а не прочерк
    const audTerm = (x) => {
      const arc = x.archiveId ? store.get(x.archiveId) : null, out = Object.assign({}, x);
      ["retentionDays", "minDepthDays"].forEach((n) => { const v = arc && props(arc)[n]; if (out[n] == null && v != null) out[n] = `${v} (как у хранилища)`; });
      return out;
    };
    const audNoRepl = (l) => (Array.isArray(l) ? l.map((x) => { const y = Object.assign({}, x); ["replicaFrom", "replicaOnDemand", "replicaLagSec", "state", "reason", "readOnly", "depthDays"].forEach((k) => delete y[k]); return y; }) : l);
    // Репликация камеры: у основного хранилища и у каждого дополнительного — своя
    const audRepl = (p) => new Map([["", p]].concat((p.extraArchives || []).map((x) => [x.archiveId, x])).map(([id, x]) => [id, { replicaFrom: x.replicaFrom || null, replicaOnDemand: x.replicaOnDemand === true }]));
    // Зоны детектора до и после: [{name, was, now}]; дополнительные сверяются по названию, потом по порядку
    function audZones(P, a, b) {
      const out = [], label = (n) => ((P[n] || {})["x-label"] || {}).text || "Зона", title = (z, d) => (audObj(z) && z.name) || d;
      AUD_ZONES.filter((n) => n !== "extraZones").forEach((n) => {
        const was = a[n] == null || (Array.isArray(a[n]) && !a[n].length) ? null : a[n], next = b[n] == null || (Array.isArray(b[n]) && !b[n].length) ? null : b[n];
        if (!audSame(was, next)) out.push({ name: title(next, title(was, label(n))), schema: P[n], was, now: next });
      });
      let x = (a.extraZones || []).map((z, i) => ({ z, i })), y = (b.extraZones || []).map((z, i) => ({ z, i }));
      const item = (P.extraZones || {}).items, name = (r) => title(r.z, `Дополнительная зона ${r.i + 1}`);
      const pair = (fits, put) => { x = x.filter((p) => { const i = y.findIndex((q) => fits(p, q)); if (i < 0) return true; const [q] = y.splice(i, 1); if (put) out.push({ name: name(q), schema: item, was: p.z, now: q.z }); return false; }); };
      pair((p, q) => audSame(p.z, q.z), false);
      pair((p, q) => !!p.z.name && p.z.name === q.z.name, true);
      if ((a.extraZones || []).length === (b.extraZones || []).length) pair((p, q) => p.i === q.i, true);
      x.forEach((p) => out.push({ name: name(p), schema: item, was: p.z, now: null }));
      y.forEach((q) => out.push({ name: name(q), schema: item, was: null, now: q.z }));
      return out;
    }
    // Последний ответ команды defaults: правка, которая только возвращает эти умолчания, — сброс
    const AUD_RESET_MS = 30 * 6e4;
    let audDefaults = new Map();
    function audKeepDefaults(u, result) {
      if (!aud || !result) return;
      const put = (uid, values) => audDefaults.set(`${aud.actor} ${uid}`, { at: now(), values });
      if (audObj(result.properties)) put(u.uid, result.properties);
      (result.streams || []).forEach(({ uid, streamId, ...values }) => uid && put(uid, values));
    }
    function audIsReset(ctx, was, next, changed) {
      const d = audDefaults.get(`${ctx.actor} ${was.uid}`);
      if (!d || now() - d.at > AUD_RESET_MS || !changed.length) return false;
      return changed.every((n) => n in d.values) && Object.entries(d.values).every(([n, v]) => audSame(next.properties[n], v));
    }

    // Поля только для чтения, которые меняет действие человека (setLogLevel, clearLogs, PUT …/ptz/presets/{n}): их разница — тоже правка объекта
    const AUD_BY_COMMAND = new Set(["logLevel", "logFiles", "presets"]), AUD_LABEL = { presets: "Предустановка PTZ" };
    function audUnitSet(ctx, was, u) {
      const next = audUnit(u), P = audSchema(next), a = was.properties, b = next.properties, F = audFamily(u.kind), cam = kinds.profileOf(u.kind, "vms.camera/1"), det = F.add === "det.add";
      const owner = F.part ? store.get(u.parentId) : null, about = owner ? audName({ kind: owner.kind, name: owner.name }) : audName(next);
      const base = { node: next.node, deviceId: (owner || u).uid, cameraId: next.camera ? next.camera.uid : null };
      const write = (kind, changes, o) => audWrite(ctx, kind, `${about}${F.part ? `, ${audWord(F.part)} «${next.name}»` : ""}${o && o.text ? `, ${o.text}` : ""}`,
        Object.assign({ changes: changes.slice(0, AUD_MAX) }, base, { fields: Object.assign({}, F.part ? { partId: u.uid } : {}, (o || {}).fields) }));
      const label = (n) => ((P[n] || {})["x-label"] || {}).text || AUD_LABEL[n] || "Настройки";
      const names = [...new Set(Object.keys(a).concat(Object.keys(b)))].filter((n) => (!(P[n] || {}).readOnly || AUD_BY_COMMAND.has(n)) && !audSame(a[n], b[n]));
      AUD_BY_COMMAND.forEach((n) => { if (P[n]) P[n] = Object.assign({}, P[n], { readOnly: false }); });
      const take = (list) => { const got = []; list.forEach((n) => { const i = names.indexOf(n); if (i >= 0) { names.splice(i, 1); got.push(n); } }); return got; };
      const all = names.slice();
      // Папки: по записи на каждую
      const folder = (kind, id) => { const f = store.get(id); write(kind, [], { text: `папка «${f ? f.name : "удалена"}»`, fields: { folderId: id } }); };
      was.folders.filter((id) => !next.folders.includes(id)).forEach((id) => folder("folder.exclude", id));
      next.folders.filter((id) => !was.folders.includes(id)).forEach((id) => folder("folder.include", id));
      const rest = [];
      if (was.name !== next.name) rest.push({ field: "Имя", before: auditAddress(was.name), after: auditAddress(next.name) });
      const domain = { field: "Домен", before: was.domain || "—", after: next.domain || "—" };
      // Сервер в домене, пока он распределён: приём — включение, исключение — исключение, другой домен — оба; у остальных — новое место
      if (F.set === "node.set") {
        const home = (x) => (x.properties.allocated === false ? null : x.domainId), from = home(was), to = home(next);
        if (from !== to) {
          if (from) write("node.exclude", [{ field: "Домен", before: was.domain || "—", after: "—" }]);
          if (to) write("node.include", [{ field: "Домен", before: "—", after: next.domain || "—" }]);
        }
      }
      else if (was.parentId !== next.parentId) rest.push({ field: "Родитель", before: was.parent || "—", after: next.parent || "—" });
      else if (was.domainId !== next.domainId) rest.push(domain);
      // Секрет, которого вид больше не объявляет, после стирания в next не попадает; подписи у него нет — в записи его имя
      Object.keys(Object.assign({}, was.secrets, next.secrets)).filter((n) => was.secrets[n] !== next.secrets[n]).forEach((n) => rest.push({ field: P[n] ? label(n) : n, before: was.secrets[n] ? AUDIT_MASK : "—", after: next.secrets[n] ? AUDIT_MASK : "—" }));
      if (F.reset && !rest.length && audIsReset(ctx, was, next, all)) {
        const ch = [];
        all.forEach((n) => audDiff(P[n], a[n], b[n], label(n), ch, null, n));
        return write(F.reset, ch);
      }
      if (cam) {
        const bind = [], repl = [], ta = audTerm(a), tb = audTerm(b), lines = (l) => audNoRepl(Array.isArray(l) ? l.map(audTerm) : l);
        take([...AUD_BIND]).forEach((n) => (n === "extraArchives" ? audDiff(P[n], lines(a[n]), lines(b[n]), label(n), bind, audExtraWords(P), n) : audDiff(P[n], ta[n], tb[n], label(n), bind, null, n)));
        const ra = audRepl(a), rb = audRepl(b), none = { replicaFrom: null, replicaOnDemand: false };
        take(["replicaFrom", "replicaOnDemand"]);
        new Set([...ra.keys(), ...rb.keys()]).forEach((id) => ["replicaFrom", "replicaOnDemand"].forEach((n) => {
          const arc = id ? store.get(id) : null;
          audDiff(P[n], (ra.get(id) || none)[n], (rb.get(id) || none)[n], `${label(n)}${id ? `, хранилище «${arc ? arc.name : "удалено"}»` : ""}`, repl, null, n);
        }));
        const at = { fields: b.archiveId ? { archiveId: b.archiveId } : {} };
        if (bind.length) write("arch.bind", bind, at);
        if (repl.length) write("arch.repl", repl, at);
      }
      if (det && take(AUD_ZONES).length) audZones(P, a, b).forEach((z) => {
        // Имя зоны уже в тексте: у поля остаётся только его подпись
        const ch = [], pre = `${z.name} — `;
        if (z.was && z.now) audDiff(z.schema, z.was, z.now, z.name, ch, AUD_ZONE_WORDS);
        ch.forEach((c) => { if (c.field.startsWith(pre)) c.field = c.field.slice(pre.length); });
        write(!z.was ? "det.zone.add" : !z.now ? "det.zone.del" : "det.zone.set", ch, { text: `зона «${audCut(z.name)}»`, fields: { zone: audCut(z.name) } });
      });
      if (isArea(u.kind)) {
        const K = ((P.keep || {}).properties) || {}, ka = a.keep || {}, kb = b.keep || {}, own = { sysLogDays: "syslog.keep", sysLogCleanHours: "syslog.clean" };
        Object.entries(own).forEach(([k, kind]) => { const ch = []; audDiff(K[k], ka[k], kb[k], ((K[k] || {})["x-label"] || {}).text || label("keep"), ch, null, k); if (ch.length) write(kind, ch); });
        if (take(["keep"]).length) { const cut = (x) => { const y = Object.assign({}, x); Object.keys(own).forEach((k) => delete y[k]); return y; }; audDiff(P.keep, cut(ka), cut(kb), label("keep"), rest, null, "keep"); }
        // Поставщика карт добавили или удалили — одна строка: сравнение с умолчаниями схемы читалось бы как правка его полей
        if (take(["mapProviders"]).length) {
          const M = (P.mapProviders || {}).properties || {}, ma = a.mapProviders || {}, mb = b.mapProviders || {}, name = (v) => (v ? audCut(v.name || "задано") : "—");
          new Set([...Object.keys(ma), ...Object.keys(mb)]).forEach((id) => {
            const field = `${label("mapProviders")} — ${((M[id] || {})["x-label"] || {}).text || id}`;
            if (ma[id] && mb[id]) audDiff(M[id], ma[id], mb[id], field, rest, null, id);
            else rest.push({ field, before: name(ma[id]), after: name(mb[id]) });
            // Настройки нового поставщика — без «было»: до правки их не было
            if (!ma[id] && mb[id]) { const ch = []; audDiff(M[id], {}, Object.assign({}, mb[id], { name: undefined }), field, ch, null, id); ch.forEach((c) => rest.push(Object.assign(c, { before: "—" }))); }
          });
        }
        // Категории закладок — по строке на каждую: id категории человеку ничего не говорит
        if (take(["bookmarks"]).length) {
          const ba = a.bookmarks || {}, bb = b.bookmarks || {}, ca = ba.categories || {}, cb = bb.categories || {}, cut = (x) => { const y = Object.assign({}, x); delete y.categories; return y; };
          const field = `${label("bookmarks")} — ${(((((P.bookmarks || {}).properties || {}).categories || {})["x-label"]) || {}).text || "Категории"}`, name = (c) => (c ? audCut(c.name) : "—");
          // Без умолчания: предел сняли — сервер длину больше не проверяет, и «2 ч» было бы неправдой
          const own = P.bookmarks || {}, limit = Object.assign({}, (own.properties || {}).maxHours, { default: undefined });
          audDiff(Object.assign({}, own, { properties: Object.assign({}, own.properties, { maxHours: limit }) }), cut(ba), cut(bb), label("bookmarks"), rest, null, "bookmarks");
          new Set([...Object.keys(ca), ...Object.keys(cb)]).forEach((id) => { if (!audSame(ca[id], cb[id])) rest.push({ field, before: name(ca[id]), after: name(cb[id]) }); });
        }
        if (take(["watermarkPreset"]).length) { const ch = [], word = (id) => (((((u.status || {}).observed || {}).watermarkPresets || []).find((x) => x.id === id) || {}).label || {}).text; audDiff(P.watermarkPreset, a.watermarkPreset, b.watermarkPreset, label("watermarkPreset"), ch); ch.forEach((c) => { c.before = word(c.before) || c.before; c.after = word(c.after) || c.after; }); if (ch.length) write("wmark.set", ch); }
      }
      names.forEach((n) => audDiff(P[n], a[n], b[n], label(n), rest, null, n));
      if (rest.length) write(F.set, rest);
    }
    function audUnitMark(ctx, x, u, mark) {
      const F = audFamily(x.kind), owner = F.part && x.parentId ? store.get(x.parentId) : null;
      const kids = u.children > 0 ? { children: u.children } : {};
      const o = { node: x.node, deviceId: owner ? owner.uid : x.uid, cameraId: x.camera ? x.camera.uid : null, fields: Object.assign({}, kids, F.part ? { partId: x.uid } : {}) };
      if (F.part) return audWrite(ctx, F[mark], owner ? audName({ kind: owner.kind, name: owner.name }) : audName(x), Object.assign(o, { changes: [{ field: F.part, before: mark === "del" ? audCut(x.name) : "—", after: mark === "del" ? "—" : audCut(x.name) }] }));
      audWrite(ctx, F[mark], `${audName(x)}${u.children > 0 ? `, вложенных объектов: ${u.children}` : ""}${u.note ? `, ${u.note}` : ""}`, o);
    }

    /* ----- Правила ----- */

    const audSteps = (l) => (l || []).reduce((n, a) => n + 1 + audSteps(subSteps(a)), 0);
    const AUD_RULE = {
      start: ["Запуск", { event: "По событию", schedule: "По расписанию", manual: "Вручную", work: "По задаче" }], runMode: ["Запускать только вручную", { always: "Нет", manual: "Да" }],
      operatorMenu: ["Кнопка оператора"], ratePerMinute: ["Запусков в минуту, не больше"], windowSec: ["Окно событий, с"], whenLogic: ["Связка событий", { any: "Любое", all: "Все" }],
      condLogic: ["Связка условий", { any: "Любое", all: "Все" }], repeat: ["Новое событие во время запуска", { skip: "Пропустить", restart: "Начать заново", queue: "Поставить в очередь" }],
      owner: ["Ответственный"], purpose: ["Назначение"], allowChain: ["Запуск от других правил"], labels: ["Метки серверов"], validForSec: ["Срок действия, с"],
    };
    const audTime = (t) => `${iso(Date.parse(t)).slice(0, 16).replace("T", " ")} UTC`;
    // Состояние — одной строкой: включено, «Только журнал», приостановлено
    const audRuleState = (r) => (!r.enabled ? "Выключено" : r.mute ? "Приостановлено" : r.logOnly ? "Только журнал" : "Работает");
    const audRunAt = (x) => (x ? `${x.time || "—"}, дней: ${(x.days || []).length}${x.everyMin ? `, каждые ${x.everyMin} мин` : x.everySec ? `, каждые ${x.everySec} с` : ""}` : "—");
    function audRuleDiff(a, b) {
      const out = [], put = (field, x, y) => out.push({ field, before: x, after: x === y ? "изменено" : y }), role = (id) => (db.access.roles.find((r) => r.id === id) || {}).name || "—", srv = (id) => (store.get(id) || {}).name || "—";
      if (a.name !== b.name) put("Имя", audCut(a.name), audCut(b.name));
      if (audRuleState(a) !== audRuleState(b)) put("Состояние", audRuleState(a), audRuleState(b));
      // То, чего в состоянии не видно: у выключенного правила — режим и пауза, у приостановленного — срок и причина паузы
      if (!a.logOnly !== !b.logOnly && !(a.enabled && b.enabled && !a.mute && !b.mute)) put("Только журнал", a.logOnly ? "Да" : "Нет", b.logOnly ? "Да" : "Нет");
      const pause = (r) => (r.mute ? `${r.mute.until ? `до ${audTime(r.mute.until)}` : "Без срока"}${r.mute.reason ? `, ${audCut(r.mute.reason)}` : ""}` : "Нет");
      if (pause(a) !== pause(b)) put("Пауза", pause(a), pause(b));
      if ((a.order || 0) !== (b.order || 0)) put("Место в списке", String(a.order || 0), String(b.order || 0));
      Object.entries(AUD_RULE).forEach(([k, [field, words]]) => {
        // Нет поля у правила — его умолчание: связка «Все», срок 30 с
        const usual = { whenLogic: "all", condLogic: "all", validForSec: 30, labels: [] }[k], x = a[k] == null ? usual : a[k], y = b[k] == null ? usual : b[k];
        if (!audSame(x, y)) put(field, words ? words[x] || "—" : audValue({}, x), words ? words[y] || "—" : audValue({}, y));
      });
      if (!audSame(a.runAt, b.runAt)) put("Дни и время запуска", audRunAt(a.runAt), audRunAt(b.runAt));
      if (!audSame(a.serverId, b.serverId)) put("Сервер", srv(a.serverId), srv(b.serverId));
      if (!audSame(a.runAsRoleId, b.runAsRoleId)) put("От имени роли", role(a.runAsRoleId), role(b.runAsRoleId));
      // Шаги — числом: в них бывают адреса, заголовки и токены
      [["triggers", "События"], ["conditions", "Условия"]].forEach(([k, field]) => audSame(a[k], b[k]) || put(field, `всего: ${(a[k] || []).length}`, `всего: ${(b[k] || []).length}`));
      if (!audSame(a.steps, b.steps)) put("Действия", `всего: ${audSteps(a.steps)}`, `всего: ${audSteps(b.steps)}`);
      return out;
    }
    function audRules(ctx) {
      ctx.rules.forEach((x, id) => {
        const r = byId("rules", id), kind = x.gone || !r ? "rule.del" : x.made ? "rule.add" : "rule.set", at = r && !x.gone ? r : x.was;
        const changes = kind === "rule.set" ? audRuleDiff(x.was, r) : [];
        if (kind === "rule.set" && !changes.length) return;
        const srv = at.serverId ? store.get(at.serverId) : null;
        audWrite(ctx, kind, `правило «${audCut(at.name)}»`, { by: x.by, changes: changes.slice(0, AUD_MAX), node: audNode(srv), fields: { ruleId: id } });
      });
    }

    /* ----- Права ----- */

    // Подписи функций, видов и уровней прав — для «было → стало» роли
    const AUD_FEAT = {
      ADD_CAMERA_TO_LAYOUT_IN_MONITORING: "Добавлять камеру на раскладку в реальном времени", ALLOW_BUTTON_MENU_CAMERA: "Меню камеры", ALLOW_DELETE_RECORDS: "Удалять записи", ALLOW_SHOW_FACES_IN_LIVE: "Лица в реальном времени",
      ALLOW_SHOW_PRIVACY_VIDEO_IN_ARCHIVE: "Просмотр видео без масок приватности", ALLOW_SHOW_TITLES: "Показывать титры", ALLOW_UNPROTECTED_EXPORT: "Экспорт без защиты", ARCHIVES_SETUP: "Настройка архивов", CHANGING_LAYOUTS: "Редактировать раскладки",
      COMMENT: "Комментарии в архиве", CONFIDENTIAL_BOOKMARKS: "Конфиденциальные закладки", DETECTORS_SETUP: "Настройка детекторов", DEVICES_SETUP: "Настройка устройств", DOMAIN_MANAGING_OPS: "Управление доменом", EDIT_PTZ_PRESETS: "Править предустановки PTZ",
      EXPORT: "Экспорт", GROUP_PANEL: "Панель папок", IS_GUARD_ROLE: "Роль охранника: клиент в режиме поста", LAYOUTS_TAB: "Раскладки", MINMAX_BUTTON_ALLOWED: "Сворачивать клиент в трей", OBJECT_PANEL_AND_CAMERA_SEARCH_PANEL: "Панель объектов и поиск камер",
      PROGRAMMING_SETUP: "Настройка автоматизации", REALTIME_RECOGNITION_SETUP: "Настройка распознавания в реальном времени", SEARCH: "Поиск в архиве", SETTINGS_SETUP: "Настройки системы", SHOW_ERROR_MESSAGES: "Показывать системные сообщения",
      SYSTEM_JOURNAL: "Журнал событий", USERS_RIGHTS_SETUP: "Настройка прав пользователей", WEB_UI_LOGIN: "Вход в веб-интерфейс",
    };
    const AUD_RESTR = { noClientOpts: "Запрет спецнастроек клиента", noFaces: "Запрет распознавания лиц", noLpr: "Запрет распознавания номеров", noPwdChange: "Запрет смены пароля", noSimilar: "Запрет поиска похожих", noVehicles: "Запрет распознавания транспорта", watermark: "Водяной знак с логином на видео" };
    const AUD_CLASS = { acfa: "СКУД", arch: "Архивы", cam: "Камеры", macro: "Правила автоматизации", mic: "Микрофоны", plug: "Плагины", pos: "POS и источники событий", relay: "Реле", sens: "Датчики", spk: "Динамики", tel: "Телеметрия", vw: "Видеостены", map: "Карты", alert: "Тревоги", bm: "Закладки", ur: "Права на права пользователей" };
    const AUD_LEVEL = {
      acfa: { FORBID: "Нет доступа", VIEW: "Просмотр", MANAGE: "Просмотр и управление", CONF: "Просмотр, управление и настройка" }, arch: { FORBID: "Нет доступа", FULL: "Полный доступ" },
      cam: { FORBID: "Нет доступа", ONLY_ARCHIVE: "Просмотр архива", MON_PROT: "Просмотр на охране", MON: "Просмотр", ARCHIVE: "Просмотр и архив", ARCH_MANAGE: "Просмотр и управление архивом", FULL: "Полный" },
      macro: { FORBID: "Запуск запрещён", FULL: "Запуск разрешён" }, mic: { FORBID: "Нет доступа", MON: "Прослушивание", FULL: "Прослушивание и архив" }, plug: { FORBID: "Нет доступа", READ: "Чтение", WRITE: "Чтение и запись" },
      pos: { FORBID: "Нет доступа", TITLES: "Титры", SEARCH: "Титры и поиск по чекам" }, relay: { FORBID: "Нет доступа", VIEW: "Состояние", MANAGE: "Управление" }, sens: { FORBID: "Нет доступа", VIEW: "Состояние", MANAGE: "Управление" },
      spk: { FORBID: "Нет воспроизведения", PLAY: "Воспроизведение" }, tel: { NO: "Нет управления", LOWEST: "Самый низкий приоритет", LOW: "Низкий приоритет", NORMAL: "Обычный приоритет", HIGH: "Высокий приоритет", HIGHEST: "Самый высокий приоритет" },
      vw: { FORBID: "Нет управления", FULL: "Управление" }, map: { FORBID: "Нет", VIEW: "Просмотр", SCALE: "Просмотр и масштаб", FULL: "Полный" }, alert: { FORBID: "Нет", VIEW: "Просмотр", FULL: "Обработка" },
      bm: { NO: "Нет", CREATE: "Создавать", PROTECT: "Создавать и защищать", EDIT: "Создавать, защищать, править и удалять" }, ur: { NO: "Нет", DEV: "Права на папки и объекты", ALL: "Все" },
    };
    const audLevel = (cls, v) => (v == null ? "—" : (AUD_LEVEL[cls] || {})[v] || String(v));
    const audList = (l) => (l.length ? audCut(l.join(", ")) : "—");
    // Что ушло и что пришло в списке: две строки «Добавлено», «Удалено» короче списка целиком
    function audSets(out, field, a, b, name) {
      const gone = a.filter((x) => !b.includes(x)), come = b.filter((x) => !a.includes(x));
      if (come.length) out.push({ field: `${field}: добавлено`, before: "—", after: audList(come.map(name)) });
      if (gone.length) out.push({ field: `${field}: удалено`, before: audList(gone.map(name)), after: "—" });
    }
    // Поля записи по таблице [ключ, подпись, значение словами]
    const audFields = (rows, a, b) => rows.filter(([k]) => !audSame(a[k], b[k])).map(([k, field, show]) => { const f = show || ((v) => audValue({}, v)), x = f(a[k], a), y = f(b[k], b); return { field, before: x, after: x === y ? "изменено" : y }; });
    function audRoleDiff(a, b, W) {
      const roleName = (id) => ((W.next.roles.find((r) => r.id === id) || W.was.roles.find((r) => r.id === id)) || {}).name || "—", out = [];
      out.push(...audFields([["name", "Имя"], ["comment", "Описание"], ["twoFactorRequired", "Обязательная 2FA"], ["loginSchedule", "Расписание входа", (v) => ["В любое время", "Рабочие дни 08:00–20:00", "Ночная смена 20:00–08:00"][v || 0] || `№ ${v}`],
        ["scheduleId", "Расписание входа", (v) => (db.schedules.find((s) => s.id === v) || {}).name || "—"], ["supervision", "Подтверждение супервизором", (v) => (v && v.roleId ? `${roleName(v.roleId)}${v.login ? ", вход" : ""}${v.export ? ", экспорт" : ""}` : "—")]], a, b));
      const g = a.global || {}, h = b.global || {};
      audSets(out, "Функции", g.feat || [], h.feat || [], (f) => AUD_FEAT[f] || f);
      audSets(out, "Ограничения", Object.keys(g.restr || {}).filter((k) => g.restr[k]), Object.keys(h.restr || {}).filter((k) => h.restr[k]), (k) => AUD_RESTR[k] || k);
      ["ur", "map", "alert", "bm"].forEach((k) => audSame(g[k], h[k]) || out.push({ field: AUD_CLASS[k], before: audLevel(k, g[k]), after: audLevel(k, h[k]) }));
      if ((g.depth || 0) !== (h.depth || 0)) out.push({ field: "Глубина архива", before: g.depth ? `${g.depth} ч` : "Без ограничения", after: h.depth ? `${h.depth} ч` : "Без ограничения" });
      const levels = (x, y, name) => new Set(Object.keys(x || {}).concat(Object.keys(y || {}))).forEach((k) => audSame((x || {})[k], (y || {})[k]) || out.push({ field: name(k), before: audLevel(k, (x || {})[k]), after: audLevel(k, (y || {})[k]) }));
      levels(a.kindAccess, b.kindAccess, (k) => AUD_CLASS[k] || k);
      const thing = (id) => { const own = String(id).match(/^(plug|macro|vw):(.*)$/); if (own) return own[1] === "macro" ? `правило «${(byId("rules", own[2]) || {}).name || "удалено"}»` : own[1] === "plug" ? `плагин «${own[2]}»` : "видеостена"; const u = store.get(id); return u ? audName({ kind: u.kind, name: u.name }) : "удалённый объект"; };
      ["folderAccess", "objectAccess"].forEach((part) => new Set(Object.keys(a[part] || {}).concat(Object.keys(b[part] || {}))).forEach((id) => out.length < AUD_MAX && levels((a[part] || {})[id], (b[part] || {})[id], (k) => `${AUD_CLASS[k] || k}, ${thing(id)}`)));
      return out;
    }
    function audAccessFlush(ctx) {
      const was = ctx.access, next = db.access, W = { was, next }, node = audNode(null);
      const both = (l, m) => { const x = new Map(l.map((y) => [y.id, y])), z = new Map(m.map((y) => [y.id, y])); return [...new Set([...z.keys(), ...x.keys()])].map((id) => [x.get(id), z.get(id)]).filter(([p, q]) => !p || !q || !audSame(p, q)); };
      const roleOf = (id) => ((next.roles.find((r) => r.id === id) || was.roles.find((r) => r.id === id)) || {}).name || "—", catalogOf = (id) => ((next.catalogs.find((c) => c.id === id) || was.catalogs.find((c) => c.id === id)) || {}).name || "—";
      const write = (kind, text, fields, changes) => audWrite(ctx, kind, text, { node, fields, changes: (changes || []).slice(0, AUD_MAX) });
      // Назначения: роль, которой не стало, своих записей «Снятие роли» не даёт — её удаление уже в журнале
      const assign = (key, id, who, a, b) => {
        b.filter((r) => !a.includes(r)).forEach((r) => write("role.assign", `роль «${roleOf(r)}», ${who}`, { [key]: id, roleId: r }));
        a.filter((r) => !b.includes(r) && next.roles.some((x) => x.id === r)).forEach((r) => write("role.unassign", `роль «${roleOf(r)}», ${who}`, { [key]: id, roleId: r }));
      };
      both(was.roles, next.roles).forEach(([a, b]) => {
        const at = b || a, ch = a && b ? audRoleDiff(a, b, W) : [];
        if (!a || !b || ch.length) write(!a ? "role.add" : !b ? "role.del" : "role.set", `роль «${audCut(at.name)}»`, { roleId: at.id }, ch);
      });
      const pwd = (u) => pwdUsed.get(u.id) !== was.pwd.get(u.id), key = (u) => twoFactorKeys.has(u.id) !== was.keys.has(u.id);
      const users = new Map(both(was.users, next.users).map((x) => [(x[1] || x[0]).id, x]));
      next.users.filter((u) => !users.has(u.id) && (pwd(u) || key(u))).forEach((u) => users.set(u.id, [u, u]));
      users.forEach(([a, b]) => {
        const at = b || a, who = `пользователь «${audCut(at.login)}»`;
        if (!a || !b) write(a ? "user.del" : "user.add", who, { userId: at.id });
        else {
          const ch = audFields([["login", "Логин"], ["name", "Имя"], ["email", "Эл. почта"], ["enabled", "Включён"], ["expiresDate", "Срок действия"], ["catalogId", "Каталог LDAP", (v) => (v ? catalogOf(v) : "—")],
            ["ldapLink", "Запись каталога", (v) => (v ? audCut(v.login) : "—")], ["mustChangePassword", "Сменить пароль при входе"], ["webSessions", "Сессий в браузере, не больше"], ["mobileSessions", "Сессий в мобильном клиенте, не больше"], ["twoFactorRule", "Требование 2FA", (v) => ({ required: "Требовать", exempt: "Не требовать" })[v] || "Как в ролях"],
            ["lockedUntil", "Блокировка", (v) => (v && Date.parse(v) > now() ? "Заблокирован" : "Нет")]], a, b);
          if (pwd(at) && pwdUsed.has(at.id)) ch.push({ field: "Пароль", before: a.hasPassword ? AUDIT_MASK : "—", after: AUDIT_MASK });
          if (key(at)) ch.push({ field: "Двухфакторная аутентификация", before: was.keys.has(at.id) ? "Да" : "Нет", after: twoFactorKeys.has(at.id) ? "Да" : "Нет" });
          (b.roleIds || []).filter((r) => (a.roleIds || []).includes(r) && ((a.roleUntil || {})[r] || null) !== ((b.roleUntil || {})[r] || null)).forEach((r) => ch.push({ field: `Срок роли «${roleOf(r)}»`, before: (a.roleUntil || {})[r] || "Без срока", after: (b.roleUntil || {})[r] || "Без срока" }));
          if (ch.length) write("user.set", who, { userId: at.id }, ch);
        }
        if (b) assign("userId", b.id, who, a ? a.roleIds || [] : [], b.roleIds || []);
      });
      const login = (id) => ((next.users.find((u) => u.id === id) || was.users.find((u) => u.id === id)) || {}).login || "—";
      both(was.groups, next.groups).forEach(([a, b]) => {
        const at = b || a, who = `группа «${audCut(at.name)}»`;
        if (!a || !b) write(a ? "usergroup.del" : "usergroup.add", who, { groupId: at.id });
        else {
          const ch = audFields([["name", "Имя"], ["comment", "Описание"], ["rolesUntil", "Срок ролей", (v) => v || "Без срока"]], a, b);
          // Состояние синхронизации группы каталога ведёт сервер
          const src = (g) => (g.source ? `${catalogOf(g.source.catalogId)}: ${g.source.dn}` : "—");
          if (src(a) !== src(b)) ch.push({ field: "Группа каталога", before: audCut(src(a)), after: audCut(src(b)) });
          // Удалённый пользователь уходит из групп сам
          audSets(ch, "Участники", a.memberIds.filter((id) => next.users.some((u) => u.id === id)), b.memberIds, login);
          if (ch.length) write("usergroup.set", who, { groupId: at.id }, ch);
        }
        if (b) assign("groupId", b.id, who, a ? a.roleIds || [] : [], b.roleIds || []);
      });
      const DAYS = (l) => (!l || l.length === 7 ? "" : `, дней: ${l.length}`);
      const plan = (s) => (!s || s.enabled === false ? "Выключена" : s.periodMinutes ? `Каждые ${s.periodMinutes} мин` : `${s.at || "—"}${DAYS(s.days)}${s.tz ? `, ${s.tz}` : ""}`) + (s && s.serverId ? `, сервер «${(store.get(s.serverId) || {}).name || "удалён"}»` : "");
      const catalogs = new Map(both(was.catalogs, next.catalogs).map((x) => [(x[1] || x[0]).id, x]));
      next.catalogs.filter((c) => ctx.catalogPasswords.has(c.id) && !catalogs.has(c.id)).forEach((c) => catalogs.set(c.id, [c, c]));
      catalogs.forEach(([a, b]) => {
        // Удалённая роль уходит из каталога сама
        const old = a && a.rolesForNewUsers ? Object.assign({}, a, { rolesForNewUsers: a.rolesForNewUsers.filter((r) => next.roles.some((x) => x.id === r)) }) : a;
        const at = b || a, ch = !a || !b ? [] : audFields([["name", "Имя"], ["host", "Сервер"], ["port", "Порт"], ["ssl", "Защищённое подключение"], ["bindDn", "Учётная запись"], ["baseDn", "Где искать"], ["filter", "Фильтр пользователей"], ["groupFilter", "Фильтр групп"],
          ["loginAttr", "Атрибут логина"], ["nameAttr", "Атрибут имени"], ["dnAttr", "Атрибут DN"], ["importOthers", "Добавлять новых пользователей"], ["searchMode", "Что искать", (v) => ({ users: "Пользователи", usersInGroups: "Пользователи в группах", usersAndUsersInGroups: "Пользователи и участники групп" })[v] || "Группы"], ["rolesForNewUsers", "Роли новых пользователей", (v) => audList((v || []).map(roleOf))],
          ["schedule", "Синхронизация", plan]], old, b);
        if (a && b && ctx.catalogPasswords.has(at.id)) ch.push({ field: "Пароль", before: a.hasPassword ? AUDIT_MASK : "—", after: AUDIT_MASK });
        if (!a || !b || ch.length) write(!a ? "ldap.add" : !b ? "ldap.del" : "ldap.set", `каталог «${audCut(at.name)}»`, { catalogId: at.id }, ch);
      });
    }
    // Записи отрезка: объекты, правила, права, команды — в этом порядке
    function audFlush(ctx) {
      ctx.units.forEach((x, uid) => {
        if (x.skip) return;
        const u = store.get(uid);
        if (x.made) { if (u) audUnitMark(ctx, audUnit(u), x, "add"); } else if (x.gone || !u) audUnitMark(ctx, x.was, x, "del");
        else audUnitSet(ctx, x.was, u);
      });
      audRules(ctx);
      if (ctx.access) audAccessFlush(ctx);
      ctx.notes.forEach(([kind, text, o]) => audWrite(ctx, kind, text, o));
    }
    // Запись о том, что не меняет хранимое: в отрезке — в его конце, вне его (часы, расписание) — сразу, автор — «система»
    function audNote(kind, text, o) {
      if (!audOn()) return;
      if (aud && !o.by) aud.notes.push([kind, text, o]);
      else audWrite({ actor: null }, kind, text, Object.assign({ by: J_SYSTEM }, o));
    }
    // Команды охраны и тревоги. Прямая команда — автор запроса; шаг правила — кто запустил правило вручную, иначе «система»
    function audCommand(u, action, params, o) {
      const id = String(action).toLowerCase(), cam = kinds.profileOf(u.kind, "vms.camera/1");
      const kind = id === "arm" ? "zone.arm" : id === "disarm" ? "zone.disarm" : cam && id === "alarm" ? "al.raise"
        : cam && id === "alarmclose" ? { confirmed: "al.confirmed", suspicious: "al.suspicious", false: "al.false" }[String((params || {}).resolution)] || "al.close" : null;
      // Форматирование тома стирает записи: свойств оно не меняет
      if (id === "format" && kinds.profileOf(u.kind, "vms.volume/1")) {
        const arc = u.parentId ? store.get(u.parentId) : null;
        return audNote("arch.set", `${arc ? audName({ kind: arc.kind, name: arc.name }) : audName(u)}, том «${audCut(u.name)}», форматирование`, { node: audNode(u), deviceId: (arc || u).uid, fields: { partId: u.uid } });
      }
      if (!kind) return;
      const rule = o && o.ruleId ? byId("rules", o.ruleId) : null, owner = audCamera(u);
      audNote(kind, `${audName({ uid: u.uid, kind: u.kind, name: u.name, camera: owner ? { uid: owner.uid, name: owner.name } : null })}${rule ? `, правило «${audCut(rule.name)}»` : ""}`,
        Object.assign({ node: audNode(u), deviceId: u.uid, cameraId: owner ? owner.uid : null, fields: o && o.ruleId ? Object.assign({ ruleId: o.ruleId }, o.fireId ? { fireId: o.fireId } : {}) : {} }, o && o.by ? { by: o.by } : {}));
    }
    // Выполненные шаги запуска правила; seen — уже записанные (запуск после ожидания считается заново)
    function audFire(rec, actor, seen) {
      if (rec.logOnly || !audOn()) return;
      rec.steps.filter((x) => !x.control && x.state === "ok" && x.deviceId && x.action && x.action.type === "unitAction").forEach((x) => {
        const key = `cmd:${x.path}@${x.round || 0}:${x.deviceId}`, u = store.get(x.deviceId);
        if (!u || (seen && (seen.has(key) || !seen.add(key)))) return;
        audCommand(u, x.action.action, x.action.params, Object.assign({ ruleId: rec.ruleId, fireId: rec.id }, aud && actor && actor === aud.actor ? {} : { by: actor || J_SYSTEM }));
      });
    }
    // Настройки клиента (POST /journal/client-settings, с 0.104.0): значения присылает клиент, вид, автора и текст ставит сервер
    const AUD_SECRET_WORD = /парол|секрет|токен|(?<!\p{L})ключ[аиеуо]?(?!\p{L})|password|passphrase|secret|token|(?<!\p{L})keys?(?!\p{L})/iu;
    function clientSettings(list) {
      if (list.length > AUD_MAX) return problem(422, "VALIDATION_FAILED", "Слишком много строк", { field: "/changes", params: { keyword: "maxItems", limit: AUD_MAX } });
      const long = list.flatMap((c, i) => [["field", 120], ["before", 200], ["after", 200]].filter(([k, max]) => c[k].length > max).map(([k, max]) => [`/changes/${i}/${k}`, max]))[0];
      if (long) return problem(422, "VALIDATION_FAILED", "Значение слишком длинное", { field: long[0], params: { keyword: "maxLength", limit: long[1] } });
      const changes = list.map((c) => ({ field: audCut(c.field.trim()), before: audCut(c.before), after: audCut(c.after) })).filter((c) => c.field && c.before !== c.after)
        .map((c) => (AUD_SECRET_WORD.test(c.field) ? Object.assign(c, { before: c.before ? AUDIT_MASK : "—", after: c.after ? AUDIT_MASK : "—" }) : Object.assign(c, { before: c.before || "—", after: c.after || "—" })));
      if (changes.length) audWrite({ actor: reqActor, ip: reqIp, role: audRole(me) }, "client.set", "рабочее место", { node: audNode(null), changes });
      return { status: 204, body: null };
    }
    // Записи стенда (stand.journal: count, days, seed): события камер, серверов, правил и людей за days суток до «сейчас».
    // Как бэкенд с большим журналом: набор в файле не растёт. Записи набора остаются, всё вместе — по времени, новые первыми
    function journalStand(J) {
      const n = Math.max(0, Math.floor(J.count || 0));
      if (!n) return [];
      let s = (J.seed >>> 0) || 1;
      const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
      const pick = (a) => a[Math.floor(r() * a.length)];
      const MIN = 6e4, DAY = 864e5;
      const cams = store.byKind("camera").slice(0, 400), srvs = store.byKind("server").slice(0, 100), rules = (db.rules || []).slice(0, 50);
      if (!cams.length) return [];
      const srvName = (c) => (audNode(c) || srvs[0] || {}).name || "";
      const logins = [...new Set(["root", "admin", ...db.access.users.map((u) => u.login)])].slice(0, 40);
      const ipOf = (i) => `10.20.${1 + ((i * 7) % 40)}.${5 + ((i * 37) % 240)}`;
      const STO = ["Хранилище — Офис", "Хранилище — Склад", "Хранилище — Парковка"];
      const CAM_SET = [["Разрешение", "1920×1080", "2560×1440"], ["Частота кадров", "25 к/с", "15 к/с"], ["Битрейт", "4 Мбит/с", "2 Мбит/с"], ["Режим записи", "Постоянно", "По движению"], ["Звук", "Выключен", "Включён"]];
      const RULE_SET = [["Расписание", "Всегда", "Рабочие часы"], ["Состояние", "Работает", "Выключено"]];
      const ROLE_SET = [["Экспорт видео", "запрещено", "разрешено"], ["Управление PTZ", "разрешено", "запрещено"], ["Просмотр архива", "запрещено", "разрешено"]];
      const hm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
      const flip = ([p, a, b]) => (r() < 0.5 ? { field: p, before: a, after: b } : { field: p, before: b, after: a });
      // [вид, на чём, вес, автор?, текст и подробности]
      const K = [
        ["det.start", "cam", 14, 0, (v) => [`Детектор движения камеры «${v.o}» начал срабатывание`]],
        ["det.end", "cam", 14, 0, (v) => [`Детектор движения камеры «${v.o}» закончил срабатывание`]],
        ["rule.fire", "rule", 8, 0, (v) => [`Правило «${v.o}» запустило действие «${pick(["Запись", "Тревога", "Письмо охране"])}»`]],
        ["rec.start", "cam", 10, 0, (v) => { const x = pick(STO); return [`Камера «${v.o}» начала запись в «${x}»`, { storage: x }]; }],
        ["rec.stop", "cam", 8, 0, (v) => { const x = pick(STO); return [`Камера «${v.o}» закончила запись в «${x}»`, { storage: x }]; }],
        ["cam.online", "cam", 3, 0, (v) => [`Сервер «${v.s}» восстановил связь с камерой «${v.o}»`]],
        ["ntp", "srv", 2, 0, (v) => [`Сервер «${v.o}» сверил время с NTP, сдвиг ${3 + Math.floor(r() * 40)} мс`]],
        ["al.motion", "cam", 6, 0, (v) => [`Детектор движения камеры «${v.o}» поднял тревогу`, { detector: "motion" }]],
        ["al.line", "cam", 3, 0, (v) => { const x = pick(["внутрь", "наружу"]); return [`Объект пересёк линию на камере «${v.o}», направление ${x}`, { detector: "line", direction: x }]; }],
        ["al.tamper", "cam", 0.5, 0, (v) => [`Камера «${v.o}» сообщила о вскрытии корпуса`]],
        ["al.ack", "cam", 3, 1, (v) => { const x = pick(["подтверждённая", "ложная", "ложная", "подозрительная"]); return [`Оценка тревоги камеры «${v.o}»: ${x}`, { verdict: x }]; }],
        ["cam.offline", "cam", 2, 0, (v) => [`Сервер «${v.s}» потерял связь с камерой «${v.o}»`]],
        ["rec.lost", "cam", 0.8, 0, (v) => { const m = 2 + Math.floor(r() * 30), x = pick(STO); return [`Камера «${v.o}» не записала ${m} мин: хранилище «${x}» не отвечало`, { lostMin: m, storage: x }]; }],
        ["disk.full", "srv", 0.4, 0, (v) => [`Хранилище «${pick(STO)}» сервера «${v.o}» заполнено на ${95 + Math.floor(r() * 5)}%`]],
        ["cam.auth", "cam", 0.6, 0, (v) => [`Камера «${v.o}» отклонила имя и пароль сервера «${v.s}»`]],
        ["login", "none", 3, 1, (v) => [`Вход ${v.u} с адреса ${v.ip}`, { ip: v.ip }]],
        ["logout", "none", 2.6, 1, (v) => [`Выход ${v.u}`]],
        ["login.fail", "none", 0.5, 1, (v) => [`Неверный пароль для ${v.u}, адрес ${v.ip}`, { ip: v.ip }]],
        ["cam.set", "cam", 1.2, 1, (v) => { const c = flip(pick(CAM_SET)); return [`Камера «${v.o}», ${c.field}: ${c.before} → ${c.after}`, { change: c }]; }],
        ["rule.set", "rule", 0.5, 1, (v) => { const c = flip(pick(RULE_SET)); return [`Правило «${v.o}», ${c.field}: ${c.before} → ${c.after}`, { change: c }]; }],
        ["role.set", "none", 0.2, 1, () => { const c = flip(pick(ROLE_SET)), role = pick(["Операторы", "Охрана", "Администраторы"]); return [`Роль «${role}», право «${c.field}»: ${c.before} → ${c.after}`, { change: c, roleName: role }]; }],
        ["arch.view", "cam", 4, 1, (v) => { const b = (5 + Math.floor(r() * 600)) * MIN; return [`Архив камеры «${v.o}» за ${hm(v.t - b)}–${hm(v.t - b + 15 * MIN)}`]; }],
        ["live.view", "cam", 5, 1, (v) => [`Живое видео камеры «${v.o}»`]],
        ["export", "cam", 0.5, 1, (v) => [`Камера «${v.o}», фрагмент в файл MP4 ${20 + Math.floor(r() * 900)} МБ`]],
        ["ptz", "cam", 1, 1, (v) => [`Камера «${v.o}» повернулась к предустановке «${pick(["Ворота", "Касса", "Вход", "Парковка"])}»`]],
        ["jexport", "none", 0.05, 1, () => [`Файл CSV, ${100 + Math.floor(r() * 50000)} строк`]],
      ];
      const LV = new Map(J_STAND_KINDS.map(([id, level]) => [id, level]));
      const CAT = { alarm: "alarm", error: "alarm", audit: "audit", info: "info", service: "info" };
      const cum = (w) => { let t = 0; return w.map((x) => (t += x)); };
      const bs = (a, x) => { let lo = 0, hi = a.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; };
      const kc = cum(K.map((k) => k[2])), cc = cum(cams.map((c, i) => (i % 8 === 3 ? 5 : 1))), uc = cum(logins.map((u, i) => (i === 0 ? 6 : i === 1 ? 4 : i < 5 ? 2 : 1)));
      // Роль автора и узел (0.104.0): сервер камеры, у остального — главный сервер домена
      const who = new Map(audOn() ? db.access.users.map((u) => [u.login, audRole(u.id)]) : []), nodes = new Map(), main = audOn() ? audNode(null) : null;
      const nodeOf = (id) => { if (!id) return main; if (!nodes.has(id)) nodes.set(id, audNode(store.get(id))); return nodes.get(id); };
      const sign = (login, id) => (audOn() ? Object.assign({}, who.get(login) ? { role: who.get(login) } : {}, nodeOf(id) ? { node: nodeOf(id) } : {}) : {});
      const end = now(), step = ((J.days || 30) * DAY) / n, out = new Array(n);
      let t = end - r() * MIN;
      for (let i = 0; i < n; i++) {
        t -= step * -Math.log(1 - r() * 0.999);
        if (t < end - (J.days || 30) * DAY) t = end - r() * (J.days || 30) * DAY;
        const k = K[bs(kc, r() * kc[kc.length - 1])];
        const v = { t, o: "", s: "", u: "", ip: "" };
        let deviceId = null, cameraId = null, ruleId = null;
        if (k[1] === "cam") { const c = cams[bs(cc, r() * cc[cc.length - 1])]; v.o = c.name; v.s = srvName(c); deviceId = cameraId = c.uid; } else if (k[1] === "srv" && srvs.length) { const c = pick(srvs); v.o = c.name; deviceId = c.uid; } else if (k[1] === "rule" && rules.length) { const x = pick(rules); v.o = x.name; ruleId = x.id; } else if (k[1] !== "none") { v.o = "—"; }
        if (k[3]) { const ui = bs(uc, r() * uc[uc.length - 1]); v.u = logins[ui]; v.ip = ipOf(ui); }
        const [text, extra] = k[4](v), at = iso(t), level = LV.get(k[0]);
        out[i] = Object.assign({ id: uuid("journal"), at, occurredAt: at, category: CAT[level], level, text, source: k[1] === "none" || k[1] === "rule" ? "backend" : k[1] === "srv" ? "rec" : "cam", kind: k[0] },
          deviceId ? { deviceId } : {}, cameraId ? { cameraId } : {}, k[3] ? { actor: v.u } : {}, { fields: Object.assign({}, extra || {}, k[3] ? Object.assign({ ip: v.ip }, sign(v.u, deviceId)) : {}, ruleId ? { ruleId } : {}) });
      }
      return out;
    }
    // После загрузки набора: группы, номера записи; записи стенда — вместе с записями набора, новые первыми
    function journalInit() {
      jSeq = new WeakMap(); jTime = new WeakMap(); jHay = new WeakMap(); jSecret = new WeakSet(); jKindText = null; jNext = 0;
      const all = (db.journal || []).concat(db.stand.journal ? journalStand(db.stand.journal) : []);
      all.forEach((e) => { if (!e.level) e.level = jLevelOf(e); if (!e.actor) e.actor = J_SYSTEM; });
      if (db.stand.journal) all.sort((a, b) => jWhen(b) - jWhen(a));
      db.journal = all;
      aud = null; audDefaults = new Map(); jDetailed = new Set(); jWhole = new Set();
      all.forEach((e) => { if (e.fields && e.fields.requestId) jDetailed.add(e.fields.requestId); });
      for (let i = all.length - 1; i >= 0; i--) jSeq.set(all[i], ++jNext);
    }
    const can = (feature) => caps().features.includes(feature);

    /* ===== Поток событий ===== */

    let seqEvent = 0;
    const history = [];
    let clientSeq = 0;
    const clients = new Map();
    // Кто рядом с устройством: оно, родитель, сервер, папки; домен — только у лежащих прямо под ним
    function nearOf(rec) {
      const out = [rec.id];
      if (rec.parentId) out.push(rec.parentId);
      if (rec.serverId) out.push(rec.serverId);
      if (!rec.parentId && !rec.serverId) out.push(rec.domainId);
      foldersOf(rec.id).forEach((f) => out.push(f));
      return out;
    }
    const goneNear = new Map();
    // События устройств — только наблюдающим его или родителя. Операции, правила, права и домен — всем
    const wants = (c, m) => maySee(m) && (!m.near || m.near.some((id) => c.watch.has(id)));
    // Событие, которое видно не всем (seen у send): право смотрят, когда событие уходит, и в досылке тоже
    const maySee = (m) => !m.seen || m.seen();
    function send(type, fields, seen) {
      const message = Object.assign({ id: String(++seqEvent), type, at: iso(now()) }, fields || {});
      if (seen) Object.defineProperty(message, "seen", { value: seen, enumerable: false });
      if (message.kind === "device" || DEVICE_TYPES.has(message.kind)) {
        const rec = byId("devices", message.entityId);
        const near = rec ? nearOf(rec) : goneNear.get(message.entityId) || [message.entityId];
        Object.defineProperty(message, "near", { value: near, enumerable: false });
        if (rec) treeTouch(store.get(rec.id), null);
      }
      if (message.type === "journal.event") {
        const rec = byId("devices", message.entityId);
        Object.defineProperty(message, "near", { value: [message.entityId, rec && rec.parentId, rec && rec.cameraId].concat(rec && Array.isArray(rec.overlays) ? rec.overlays.map((o) => o.cameraId) : []).filter(Boolean), enumerable: false });
      }
      history.push(message);
      if (history.length > STREAM_DEPTH) history.shift();
      clients.forEach((c) => setTimeout(() => wants(c, message) && c.fn(clone(message)), 0));
    }
    // Ветка изменилась: tree.changed копится и уходит одним сообщением на раскладку, частота от размера домена не зависит.
    // treeTouch(after, before) — объект после правки и до неё (до — зовут прежде, чем его менять): по каждой объявленной
    // раскладке в tree.changed идут его места (placeOf), у места-группы — и область, а у раскладки с show — и места
    // родителя: видимость родителя зависит от детей
    let treePending = {};
    let treeSentAt = 0;
    const TREE_EVERY_MS = 1000;
    function treeTouch(after, before) {
      (db.layouts || []).forEach((layout) => {
        const add = (id) => id && (treePending[layout.id] || (treePending[layout.id] = new Set())).add(id);
        const addAt = (at) => {
          add(at);
          const g = groupAt(layout, at);
          if (g) add(g.area.uid);
        };
        [after, before].forEach((u) => {
          const p = u && placeOf(layout, u);
          if (!p) return;
          p.at.forEach((at) => {
            addAt(at);
            const up = layout.show && !groupAt(layout, at) ? placeOf(layout, store.get(at)) : null;
            if (up) up.at.forEach(addAt);
          });
        });
      });
    }
    function treeFlush() {
      const layouts = Object.keys(treePending);
      if (!layouts.length || (clock.frozenAt == null && now() - treeSentAt < TREE_EVERY_MS)) return;
      treeSentAt = now();
      const pending = treePending;
      treePending = {};
      layouts.forEach((layout) => send("tree.changed", { layout, parentIds: [...pending[layout]] }));
    }
    const changed = (kind, rec) => send("entity.changed", { kind: evKind(kind, rec), entityId: rec.id, version: rec.version });
    // Запрос пути ядра (/units…) и шаг операции по uid: событие об объекте несёт вид объекта (camera, archive.local), в том числе
    // о том, что сделали хуки и помощники моста (changed("device", …)). Вне запроса (события стенда /test/events, часы) — вид
    // таблицы (device, archive)
    let coreMode = false;
    const evKind = (kind, x) => {
      if (!coreMode || !x) return kind;
      if (x.uid && x.kind) return x.kind;
      const u = x.id ? store.get(x.id) : null;
      return u ? u.kind : kind;
    };
    // Переподключение с Last-Event-ID: пропущенное досылается; если его уже нет — stream.reset,
    // и клиент перечитывает всё
    // watch — список наблюдаемых из запроса открытия, GET /stream?watch=…
    // close — закрыть поток со стороны сервера: выход (DELETE /session) закрывает потоки сессии
    function subscribe(fn, lastEventId, watch, close) {
      const clientId = `c${(++clientSeq).toString(36)}`;
      const client = { fn, watch: new Set(watch || []), close };
      setTimeout(() => fn({ id: String(seqEvent), type: "stream.hello", at: iso(now()), clientId }), 0);
      if (lastEventId != null && lastEventId !== "") {
        const i = history.findIndex((m) => m.id === String(lastEventId));
        const missed = i >= 0 ? history.slice(i + 1) : [{ id: String(seqEvent), type: "stream.reset", at: iso(now()), payload: {} }];
        // Досылка — всё подряд: наблюдение у нового потока ещё не задано, лишнее клиент пропускает
        missed.filter(maySee).forEach((m) => setTimeout(() => fn(clone(m)), 0));
      }
      clients.set(clientId, client);
      return () => clients.delete(clientId);
    }

    // Ключ доступа к потоку (0.53.0): id — имя в адресе потока, секрет — случайный, сервер отдаёт его один раз и хранит только хеш
    let secretSeq = 0;
    const randomBytes = (n) => {
      const b = new Uint8Array(n);
      if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(b);
      else b.forEach((x, i) => (b[i] = Math.floor(Math.random() * 256)));
      return b;
    };
    const newSecret = () => btoa(String.fromCharCode(...randomBytes(24))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const KEYS_PER_USER = 5;
    const newKeyId = () => `key-${(now() % 2176782336).toString(36)}${(++secretSeq).toString(36)}`;

    /* ===== Ответы ===== */

    function problem(status, code, message, extra) {
      return { status, body: Object.assign({ code, message }, extra || {}) };
    }
    // Версия записи — непрозрачная строка (контракт): клиенты сравнивают её только на равенство. Встроенный
    // сервер берёт её из общего счётчика: у одной записи она растёт скачками и никогда не повторяется — так
    // никто не опирается на «+1», а старая версия не совпадёт с новой
    let versionSeq = 0;
    const newVersion = () => `v${(++versionSeq).toString(36)}`;
    const bump = (rec) => (rec.version = newVersion());
    const etag = (rec) => `"${rec.version}"`;
    const one = (rec, status) => ({ status: status || 200, body: rec, headers: { ETag: etag(rec) } });
    const items = (list) => ({ status: 200, body: { items: list } });
    const parseMatch = (h) => (h == null ? null : String(h).replace(/^W\//, "").replace(/"/g, "").trim());
    // Версия из If-Match: нет заголовка — 428, не совпала — 412 с актуальной записью; над записью идёт
    // групповая операция — 409 BUSY
    function precondition(rec, headers) {
      const v = parseMatch(headers["if-match"]);
      if (v == null || v === "") return problem(428, "PRECONDITION_REQUIRED", "Нужен заголовок If-Match с версией записи");
      if (v !== rec.version) return problem(412, "VERSION_MISMATCH", "Запись изменилась с момента чтения", { current: clone(rec) });
      return lockedProblem([rec.id]);
    }
    // Объекты групповой операции, пока она не завершена, другим запросам не меняются: первый занятый из ids — 409
    // test — busy для правок; held для удалений: там занято и то, на что ссылается ждущий шаг
    function lockedProblem(ids, test = busy) {
      const at = ids.findIndex(test);
      return at >= 0 ? problem(409, "BUSY", "Над объектом выполняется групповая операция", { params: { targetId: ids[at] } }) : null;
    }

    /* ===== Устройства ===== */

    /* ----- Смысл устройств — в хуках profiles.js (DEVICE, vms.camera/1, vms.stream/1, vms.detector/1, vms.acs/1): старые
       пути зовут тот же код, что пути ядра ----- */
    const serverWideRows = (rec) => hCamera.serverWideRows(rec, pctx);
    const serverWideChanged = (a) => hCamera.serverWideChanged(a, pctx);
    const hasBuiltIn = (rec) => hCamera.hasBuiltIn(rec, pctx);
    const rowOf = (rec, archiveId) => hCamera.archiveRowOf(rec, archiveId);
    const keptTick = () => hDevice.keptTick(pctx);
    const unitType = (type) => hDevice.unitKind(type, pctx);
    const isUnit = (d) => hDevice.isUnit(d, pctx);
    const folderable = (d) => hDevice.folderable(d, pctx);
    const goneWith = (rec) => hDevice.goneWith(rec, pctx);
    const zoneProblem = (z) => hDetector.zoneProblem(z, pctx);
    /* ----- Виды хранилищ: что отдал сервер ----- */

    // Вид хранилища (local, network…) — из описания вида archive.<вид>: x-archive (адрес, режимы, шифрование); вида нет — null
    const kindSpec = (kind) => {
      const k = kinds.get(`archive.${kind}`);
      return k && k["x-archive"] ? Object.assign({ kind }, k["x-archive"]) : null;
    };
    const NO_KIND = { address: "disk", recordModes: [], archiveModes: [], serverWide: false, encryption: false, admits: true };
    const specOf = (a) => kindSpec(a.kind) || NO_KIND;
    const archiveWrites = (d, id) => d.archiveId === id || (d.extraArchives || []).some((x) => x.archiveId === id);
    // Команда на реле двери идёт операцией единицы (unitAction unit), а не выходом
    function doorRelayIssue(c) {
      const hit = (t) => (t ? t.include : []).some((x) => {
        const d = !x.area ? byId("devices", x.uid) : null;
        return !!d && d.type === "relay" && isUnit(d);
      });
      const walk = (l) => l.some((a) => (a.type === "unitAction" && a.action === "output" && hit(a.target)) || walk(subSteps(a)));
      return walk(c.steps) ? problem(422, "NOT_SUPPORTED", "Реле двери управляется операцией единицы", { field: "steps" }) : null;
    }

    // Папки ведёт центр домена
    const domainDown = (id) => (byId("domains", id) || {}).online === false;
    // Новый состав пресетов — одиночная правка в стопке, шаг по uid: откат — правкой properties.presets
    function setPresets(rec, next) {
      const presets = next.sort((a, b) => a.n - b.n);
      const before = applyPatch(rec, { presets });
      changed("device", rec);
      const u = store.get(rec.id), patch = { properties: { presets: clone(presets) } };
      recordSingle([{ targetId: u.uid, version: u.version, before: { unitPatch: { properties: { presets: before.presets } } }, after: unitFieldsOf(u, patch), secret: false, req: { uid: u.uid, patch } }]);
    }

    /* ===== Тома ===== */

    // Форматирование идёт по часам сервера: том → когда закончится
    const FORMAT_MS = 1500;
    let formatting = new Map();
    // Скан кончается по часам сервера: задача → когда закончится
    const SCAN_MS = 1500;
    let scanning = new Map();
    // Необязательные настройки, которых в системе нет (capabilities.features), менять нельзя
    const FEATURE_FIELDS = { server: { role: "serverRoles", netmask: "serverNetwork", gateway: "serverNetwork", dns: "serverNetwork" } };
    function featureProblem(kind, patch) {
      const field = Object.keys(patch).find((k) => FEATURE_FIELDS[kind] && FEATURE_FIELDS[kind][k] && !can(FEATURE_FIELDS[kind][k]));
      if (field) return problem(422, "NOT_SUPPORTED", `Система не поддерживает: ${field}`, { field });
      if (kind === "archive" && patch.encrypted === true && !can("archiveEncryption")) return problem(422, "NOT_SUPPORTED", "Система не поддерживает шифрование хранилищ", { field: "encrypted" });
      return null;
    }
    // Значения до изменения — для отката: поля, которых не было, — null
    // Что говорит о строке записи сервер, правка строки не стирает; в запись это не попадает
    const keepRows = (rec, patch) => hCamera.keepRows(rec, patch);
    function applyPatch(rec, patch) {
      const before = {};
      Object.entries(keepRows(rec, patch)).forEach(([k, v]) => {
        if (k === "password" || k === "secret") {
          const sk = k === "password" ? rec.id : rec.id + ":secret";
          before[k] = secrets.has(sk) ? secrets.get(sk) : null;
          if (v === null || v === "") secrets.delete(sk);
          else secrets.set(sk, v);
          return;
        }
        before[k] = k in rec ? clone(rec[k]) : null;
        if (v === null) delete rec[k];
        else rec[k] = clone(v);
      });
      bump(rec);
      return before;
    }

    /* ===== Устройства: создание и удаление ===== */

    // Вместе с дочерними; ссылки на него убираются из папок и из записи по детекторам
    function removeDevice(id) {
      const gone = goneWith(byId("devices", id));
      // Строки незнакомых видов под камерой (w2c.example/rows и потомки) уходят с ней — dependents профиля vms.camera/1
      const rows = dependentsOf(store.get(id)).remove.filter((x) => !gone.has(x) && store.has(x) && tableOf(store.get(x).kind) !== "devices");
      // Вид удалённого — до удаления: на путях ядра событие несёт его (camera, det)
      const kindOf = new Map([...gone].map((x) => [x, (store.get(x) || {}).kind]));
      gone.forEach((x) => { const d = byId("devices", x); if (d) { goneNear.set(x, nearOf(d)); treeTouch(null, store.get(x)); } });
      db.devices.filter((d) => d.parentId === id && !gone.has(d.id)).forEach((c) => {
        c.parentId = null;
        bump(c);
        changed("device", c);
      });
      const names = new Map(db.devices.filter((d) => gone.has(d.id)).map((d) => [d.id, d.name]));
      db.devices = db.devices.filter((d) => !gone.has(d.id));
      db.archiveWatches.filter((w) => gone.has(w.deviceId)).forEach(dropWatch);
      db.archiveScans.filter((x) => gone.has(x.deviceId)).forEach(dropScan);
      db.archivePasses.filter((x) => gone.has(x.deviceId)).forEach(dropPass);
      rulesGone(names);
      db.folders.forEach((f) => {
        if (!f.deviceIds.some((x) => gone.has(x))) return;
        f.deviceIds = f.deviceIds.filter((x) => !gone.has(x));
        bump(f);
        changed("folder", f);
      });
      db.devices.forEach((d) => {
        if (!(d.recordDetectorIds || []).some((x) => gone.has(x))) return;
        d.recordDetectorIds = d.recordDetectorIds.filter((x) => !gone.has(x));
        bump(d);
        changed("device", d);
      });
      rows.slice().reverse().forEach((x) => {
        const u = store.get(x);
        store.remove(x);
        legacy.detach(u);
        applying.delete(x);
        [...secrets.keys()].filter((key) => secretOfUnit(x, key)).forEach((key) => secrets.delete(key));
        send("entity.deleted", { kind: u.kind, entityId: x });
      });
      // Прочие ссылки x-ref на удалённое — как у удаления путями ядра (refsCleanup)
      refsCleanup(new Set([...gone, ...rows]));
      gone.forEach((x) => {
        // Пароль (ключ — id) и прочие секреты объекта (логин путей ядра: id#login)
        [...secrets.keys()].filter((key) => secretOfUnit(x, key)).forEach((key) => secrets.delete(key));
        wasRemoved.add(x);
        send("entity.deleted", { kind: evKind("device", { uid: x, kind: kindOf.get(x) }), entityId: x });
        goneNear.delete(x);
      });
    }

    // Новое правило (POST /rules, шаг createRule операции, автоправило записи): тело уже проверено. by — автор, по умолчанию
    // тот, кто вошёл; автоправило пишет сервер (J_SYSTEM) с пометкой auto (Rule.auto, с 0.57.0)
    function ruleAdd(body, by, auto) {
      const at = iso(now()), who = by || myLogin();
      const r = Object.assign({ id: uuid("rule") }, content(body), { createdAt: at, createdBy: who, changedAt: at, changedBy: who }, auto ? { auto: true } : {}, { mute: null,
        order: Math.max(0, ...db.rules.map((x) => x.order)) + 1, version: newVersion() });
      db.rules.push(r);
      audRule(r, "made", r.auto ? J_SYSTEM : null);
      pushVersion(r, { code: "created", params: {} });
      send("entity.created", { kind: "rule", entityId: r.id, version: r.version });
      return r;
    }

    /* ── Автоправило записи по движению (с 0.49.0, как автоправила Axxon One; с 0.50.0 — только по флагу autoRules) ── */
    // Запрос с флагом autoRules=true (POST /operations, POST /units, PATCH /units/{uid}): после каждой правки или создания
    // камеры сервер судит, нужно ли ей автоправило, как Axxon One на каждом ChangeConfig. Камера пишет по движению
    // (recordMode или строка extraArchives — motion), и её не пишет по движению ни одно включённое правило (её, папки, сервера,
    // домена) — сервер создаёт своё правило «движение — запись». Камера не пишет по движению — сервер удаляет своё правило этой
    // камеры. Без флага сервер автоправил не создаёт и по правке не удаляет: клиенты до 0.50.0 видят прежнее поведение.
    // Своё правило — с пометкой auto (Rule.auto, с 0.57.0; «система» в createdBy и changedBy — подпись): правило, которое пользователь изменил, уже его,
    // трогает. Удаление камеры и смена её записи при удалении хранилища снимают своё правило всегда (без флага такого правила
    // нет). Итог — в rules шага или строки: created, removed
    const recByMotion = (u) => !!u && !!kinds.profileOf(u.kind, "vms.camera/1") && ((u.properties || {}).recordMode === "motion" || ((u.properties || {}).extraArchives || []).some((x) => x && x.recordMode === "motion"));
    // Флаг запроса: autoRules=true в строке запроса. С 0.57.0 — только у системы с возможностью autoRules: без неё флаг
    // сервер пропускает (клиент создаёт правило сам)
    // Шаг createRule и OperationItem.rules (created, broken) — по возможности ruleSteps (с 0.57.0, решение владельца на
    // уведомление 170936Z, п. 2). Без неё шаг createRule — отказ NOT_SUPPORTED, правило клиент создаёт POST /rules
    const ruleStepsOn = () => (caps().features || []).includes("ruleSteps");
    const autoOn = (q) => !!q && (q.autoRules === true || q.autoRules === "true") && (caps().features || []).includes("autoRules");
    // Автоправило камеры: пометка Rule.auto (с 0.57.0; её ставит сервер, правка пользователя снимает); одно событие motion
    // ровно на эту камеру. «система» в createdBy и changedBy — подпись
    const autoRuleOf = (r, uid) => r.auto === true && r.triggers.length === 1 && r.triggers[0].event === "motion" && !!r.triggers[0].target &&
      r.triggers[0].target.include.length === 1 && !r.triggers[0].target.include[0].area && r.triggers[0].target.include[0].uid === uid;
    // Правило пишет камеру по движению: включено, запуск по событию, motion этой камеры (и через папку, сервер, домен), шаг record
    // на камере события или на цели, где камера есть. Правило в состоянии refused не срабатывает, значит и не пишет
    const recordsByMotion = (r, uid) => r.enabled && !r.logOnly && r.start === "event" && r.triggers.some((t) => engine.hears(t, "motion", uid) &&
      r.steps.some((a) => a.type === "unitAction" && a.action === "record" && !!a.target && ((a.target.fromEvent && !a.target.eventRef) || engine.hears(Object.assign({}, t, { target: a.target }), "motion", uid)))) && !engine.refusal(r, db.reference);
    // Тело — как у правила, которое консоль создавала до 0.49.0: событие motion камеры → «Записывать» камеру события до конца
    // события и 10 с после
    function autoRuleBody(u) {
      const ex = executorOf(u);
      return { name: `${u.name} — запись по движению`, enabled: true, logOnly: false, logOnlySince: null, start: "event", runMode: "always", operatorMenu: false,
        ratePerMinute: 6, windowSec: 0, runAt: null, repeat: "skip",
        triggers: [{ source: "unit", kinds: ["camera"], event: "motion", target: { include: [{ uid: u.uid }], exclude: [], gone: [], fromEvent: false }, match: {} }],
        conditions: [], steps: [{ type: "unitAction", action: "record", target: { include: [], exclude: [], gone: [], fromEvent: true }, params: { duration: "event", afterSec: 10 } }],
        owner: myLogin(), purpose: "", serverId: ex ? ex.id : null, runAsRoleId: null, allowChain: true };
    }
    // Вернуть удалённое правило как было (откат шага): тот же id, новая версия
    function ruleRestore(snap) {
      if (byId("rules", snap.id)) return null;
      const r = clone(snap);
      bump(r);
      db.rules.push(r);
      audRule(r, "made", r.auto ? J_SYSTEM : null);
      pushVersion(r, { code: "created", params: {} });
      send("entity.created", { kind: "rule", entityId: r.id, version: r.version });
      return r;
    }
    // Снять свои автоправила камеры. Итог — [{id, name, change: removed, rule}]: rule — снимок для отката
    const autoDrop = (uid) => db.rules.filter((r) => autoRuleOf(r, uid)).map((r) => {
      const snap = clone(r);
      removeRule(r, J_SYSTEM);
      return { id: r.id, name: r.name, change: "removed", rule: snap };
    });
    // Нужно ли камере автоправило — после правки или создания по запросу с флагом. back — что сделал откатываемый шаг
    // (autoRules исходного шага): удалённое правило откат и повтор возвращают тем же. Итог — [{id, name, change, rule?}]
    function autoRules(u, back) {
      if (!u || !kinds.profileOf(u.kind, "vms.camera/1") || !caps().operations.includes("createRule")) return [];
      if (!recByMotion(u)) return autoDrop(u.uid);
      if (db.rules.some((r) => autoRuleOf(r, u.uid))) return [];
      // Откат шага, который снял автоправило, возвращает его тем же, даже если камеру пишет и другое правило
      const gone = (back || []).find((x) => x.change === "removed" && x.rule && autoRuleOf(x.rule, u.uid));
      if (gone) {
        const r = ruleRestore(gone.rule);
        if (r) return [{ id: r.id, name: r.name, change: "created" }];
      }
      if (db.rules.some((r) => recordsByMotion(r, u.uid))) return [];
      const body = autoRuleBody(u);
      // Правило вне каталога системы (нет motion, record или его duration event, как у набора one-domain) сервер не создаёт
      if (ruleProblem(body)) return [];
      const r = ruleAdd(body, J_SYSTEM, true);
      return [{ id: r.id, name: r.name, change: "created" }];
    }
    const autoView = (list) => list.map((x) => ({ id: x.id, name: x.name, change: x.change }));
    // Автоправила объектов, которые запрос с флагом создал (POST /units, шаг createUnit): камера, созданная с записью по движению
    const autoRulesMade = (made) => made.flatMap((u) => autoRules(u));
    // Хук хранилища сменил запись камеры (удаление хранилища: основным — следующее, без него запись выключена): камера больше
    // не пишет по движению — своё правило снимается. Внутри шага операции его называет шаг (rulesHit)
    function autoRulesCheck(uid) {
      const u = store.get(uid);
      if (!u || recByMotion(u)) return;
      autoDrop(uid).forEach((x) => { if (rulesHit) rulesHit.set(x.id, { name: x.name, change: "removed" }); });
    }
    // Правило — с историей версий и своими расписаниями, если они больше нигде не используются;
    // журнал его запусков остаётся
    // by — «система», когда правило снимает сам сервер (автоправило)
    function removeRule(r, by) {
      audRule(r, "gone", by);
      db.rules = db.rules.filter((x) => x !== r);
      db.ruleVersions = db.ruleVersions.filter((v) => v.ruleId !== r.id);
      runsStop(r.id);
      send("entity.deleted", { kind: "rule", entityId: r.id });
      // Режимы больше не называют удалённое правило
      if (db.modes.items.some((m) => m.off.ruleIds.includes(r.id))) {
        db.modes.items.forEach((m) => (m.off.ruleIds = m.off.ruleIds.filter((x) => x !== r.id)));
        bump(db.modes);
        send("entity.changed", { kind: "modes", version: db.modes.version });
      }
      db.schedules.filter((sc) => sc.owner && sc.owner.kind === "rule" && sc.owner.id === r.id && !scheduleUsed(sc.id)).forEach(removeSchedule);
    }
    function dropWatch(w) {
      db.archiveWatches = db.archiveWatches.filter((x) => x !== w);
      send("entity.deleted", { kind: "archiveWatch", entityId: w.id });
    }
    function dropScan(x) {
      scanning.delete(x.id);
      db.archiveScans = db.archiveScans.filter((y) => y !== x);
      send("entity.deleted", { kind: "archiveScan", entityId: x.id });
      // Проходка остаётся (0.83.0): идущий скан — отменён с найденным до отмены
      const ps = passOf(x);
      if (!ps) return;
      if (ps.state === "running") ps.state = "cancelled";
      ps.scanId = null;
      bump(ps);
      send("entity.changed", { kind: "archivePass", entityId: ps.id, version: ps.version });
    }
    function dropPass(ps) {
      db.archivePasses = db.archivePasses.filter((y) => y !== ps);
      delete db.passHits[ps.id];
      delete db.passVerdicts[ps.id];
      delete db.passMisses[ps.id];
      db.archiveScans.forEach((x) => { if (x.passId === ps.id) { x.passId = null; bump(x); } });
      send("entity.deleted", { kind: "archivePass", entityId: ps.id });
    }
    /* ----- Обход и скан архива ----- */

    const fieldBad = (field, text) => problem(422, "VALIDATION_FAILED", text, { field });
    // Коды событий из описаний видов (UnitKind.events): что бывает тревогой
    // alarm:false — событие в тревоги не берут (other, segment.lost)
    const eventCodes = () => new Set(kinds.list().flatMap((k) => (k.events || []).filter((e) => e.alarm !== false).map((e) => e.id)));
    // Вид детектора — из перечня detectorKind схемы вида det
    const kindKnown = (k) => ((((kinds.get("det") || {}).schema || {}).properties || {}).detectorKind || {}).enum?.includes(k) || false;
    const cameraArchive = (cam, id) => !!rowOf(cam, id) || serverWideRows(cam).some((x) => x.archiveId === id);
    function jobProblem(x) {
      if (x.mask && zoneProblem(x.mask)) return fieldBad("mask", "Маска задана неверно");
      const known = eventCodes();
      if ((x.alarms || []).some((a) => !known.has(a))) return fieldBad("alarms", "Нет такого вида события");
      return null;
    }
    function watchProblem(w, was) {
      const cam = byId("devices", w.deviceId);
      if (!cam || cam.type !== "camera") return fieldBad("deviceId", "Обход — у камеры");
      if (cam.archiveJobs === false) return problem(422, "NOT_SUPPORTED", "Запись камеры хранится в другом кластере", { field: "deviceId" });
      if (!hasBuiltIn(cam)) return problem(422, "NOT_SUPPORTED", "У камеры нет архива устройства", { field: "deviceId" });
      if (!kindKnown(w.detectorKind)) return fieldBad("detectorKind", "Нет такого вида детектора");
      if (db.archiveWatches.some((x) => x !== was && x.deviceId === w.deviceId && x.detectorKind === w.detectorKind)) return fieldBad("detectorKind", "Такой обход у камеры уже есть");
      if (w.keep === "hits" && (!w.archiveId || !cameraArchive(cam, w.archiveId))) return fieldBad("archiveId", "Найденное сохраняется в архив этой камеры");
      return jobProblem(w);
    }
    function scanProblem(b) {
      const cam = byId("devices", b.deviceId);
      if (!cam || cam.type !== "camera") return fieldBad("deviceId", "Скан — по записи камеры");
      if (cam.archiveJobs === false) return problem(422, "NOT_SUPPORTED", "Запись камеры хранится в другом кластере", { field: "deviceId" });
      if (!cameraArchive(cam, b.archiveId)) return fieldBad("archiveId", "Архив не этой камеры");
      if (!kindKnown(b.detectorKind)) return fieldBad("detectorKind", "Нет такого вида детектора");
      if (!(Date.parse(b.from) < Date.parse(b.to))) return fieldBad("to", "Конец отрезка раньше начала");
      if (b.maxEvents !== undefined && !(Number.isInteger(b.maxEvents) && b.maxEvents >= 0)) return fieldBad("maxEvents", "Предел — целое от 0");
      return settingsProblem(b) || jobProblem(b);
    }
    // Снимок настроек скана (0.83.0): вместо params и mask; свойства — вида det, показ и имя пропускаются
    const SETTINGS_SKIP = new Set(["name", "enabled", "showMask", "showTracks", "showTrackLifespan", "recordMask", "recordTracks"]);
    function settingsProblem(b) {
      if (b.settings === undefined) return null;
      if (!b.settings || typeof b.settings !== "object" || Array.isArray(b.settings)) return fieldBad("settings", "Настройки — объект свойств детектора");
      const w = ["params", "mask"].find((k) => b[k] !== undefined && b[k] !== null);
      if (w) return problem(422, "VALIDATION_FAILED", "Настройки — либо settings, либо params и mask", { field: "settings", params: { with: w } });
      const known = (((kinds.get("det") || {}).schema || {}).properties) || {};
      const bad = Object.keys(b.settings).find((k) => !SETTINGS_SKIP.has(k) && !(k in known));
      if (bad) return problem(422, "VALIDATION_FAILED", "Такого свойства у детектора нет", { field: "settings", params: { property: bad } });
      if (b.settings.zone && zoneProblem(b.settings.zone)) return problem(422, "VALIDATION_FAILED", "Зона задана неверно", { field: "settings", params: { property: "zone" } });
      return null;
    }
    const passOf = (x) => (x && x.passId && db.archivePasses.find((ps) => ps.id === x.passId)) || null;
    const passById = (id) => db.archivePasses.find((ps) => ps.id === id) || null;
    // Сработки, на которые смотрит проходка: своя — у детектора, basedOn — у человека
    const passHitsOf = (ps) => db.passHits[ps.source === "human" ? ps.basedOn : ps.id] || [];
    const mineOrAdmin = (x) => cameraAdmin() || (!!x.createdBy && x.createdBy === myLogin());
    function recount(ps) {
      const by = new Map(passHitsOf(ps).map((h) => [h.id, h]));
      const c = { yes: 0, no: 0, skip: 0, rejectedYes: 0, rejectedNo: 0 };
      const misses = db.passMisses[ps.id] || [];
      let carried = misses.filter((m) => m.carried).length;
      Object.values(db.passVerdicts[ps.id] || {}).forEach((v) => {
        const h = by.get(v.hitId);
        if (v.carried) carried++;
        if (h && !h.counted) { if (v.verdict === "yes") c.rejectedYes++; else if (v.verdict === "no") c.rejectedNo++; }
        else c[v.verdict]++;
      });
      c.missed = misses.length;
      if (ps.carryFrom) c.carried = carried;
      ps.counts = c;
    }
    // Постоянная выборка: порядок по хешу id проходки и сработки, затем по времени
    const passSample = (ps, n) => passHitsOf(ps).filter((h) => h.counted).map((h) => [hashOf(ps.id + "/" + h.id), h]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    // Встроенный сервер записей не смотрит: итог считается от длины отрезка, камера без связи — неудача.
    // Сработки (0.83.0): зачтённая — одна на 10 минут, в середине куска; у recordRejected ещё отклонённая VLM на каждом третьем
    // куске, через 2 минуты после зачтённой. maxEvents — стоп на N-й зачтённой, covered — до неё. Продолжение — с конца covered
    const PASS_HITS_MAX = 5000;
    // Сравнение проходок (0.84.0): одна сработка — |Δat| ≤ 2 с и, если рамки есть у обеих, IoU ≥ 0,5 у объектов с одной меткой
    const MATCH_MS = 2000, MATCH_IOU = 0.5;
    function iouOf(a, b) {
      const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (w <= 0 || h <= 0) return 0;
      const i = w * h, u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
      return u > 0 ? i / u : 0;
    }
    // Лучшее перекрытие: null — рамок нет у одной из сторон (совпадение по времени), 0 — рамки есть, но меток общих нет
    function boxesIou(a, b) {
      const oa = (a || []).filter((o) => o.bbox), ob = (b || []).filter((o) => o.bbox);
      if (!oa.length || !ob.length) return null;
      let best = 0;
      // Метки нет у одной стороны (пропуск без label) — рамка сравнивается с любой
      oa.forEach((x) => ob.forEach((y) => { if (!x.label || !y.label || x.label === y.label) best = Math.max(best, iouOf(x.bbox, y.bbox)); }));
      return best;
    }
    const spans = (cov) => cov.map((c) => [Date.parse(c[0]), Date.parse(c[1])]);
    const inSpans = (sp, t) => sp.some((c) => t >= c[0] && t <= c[1]);
    function spansCross(a, b) {
      const out = [];
      a.forEach((x) => b.forEach((y) => { const f = Math.max(x[0], y[0]), e = Math.min(x[1], y[1]); if (f < e) out.push([f, e]); }));
      return out.sort((x, y) => x[0] - y[0]);
    }
    // Пары один к одному, первыми ближайшие по времени; a, b — [{at: ms, objects, ref}]
    function matchPairs(a, b) {
      const cand = [];
      a.forEach((x, i) => b.forEach((y, j) => {
        const dt = y.at - x.at;
        if (Math.abs(dt) > MATCH_MS) return;
        const iou = boxesIou(x.objects, y.objects);
        if (iou !== null && iou < MATCH_IOU) return;
        cand.push({ i, j, dt, iou });
      }));
      cand.sort((p, q) => Math.abs(p.dt) - Math.abs(q.dt) || p.i - q.i || p.j - q.j);
      const ua = new Set(), ub = new Set(), pairs = [];
      cand.forEach((c) => { if (!ua.has(c.i) && !ub.has(c.j)) { ua.add(c.i); ub.add(c.j); pairs.push(c); } });
      return pairs;
    }
    const hitPoints = (ps, sp) => passHitsOf(ps).filter((h) => h.counted && inSpans(sp, Date.parse(h.at))).map((h) => ({ at: Date.parse(h.at), objects: h.objects, h }));
    // Перенос разметки (0.84.0): отметки — на совпавшие сработки; пропуск, который новый прогон нашёл, — отметка «да»
    function carryMarks(from, ps, base) {
      const sp = spans(base.covered);
      const oldBy = new Map(passHitsOf(from).map((h) => [h.id, h]));
      const olds = Object.values(db.passVerdicts[from.id] || {}).filter((v) => v.counted && oldBy.has(v.hitId))
        .map((v) => ({ at: Date.parse(v.at), objects: oldBy.get(v.hitId).objects, v }));
      const news = hitPoints(base, sp);
      const marks = db.passVerdicts[ps.id];
      const keep = (v, h) => { marks[h.id] = Object.assign({ hitId: h.id, at: h.at, counted: true, verdict: v.verdict }, v.note !== undefined ? { note: v.note } : {}, { by: v.by, markedAt: v.markedAt, carried: true }); };
      matchPairs(olds, news).forEach((c) => keep(olds[c.i].v, news[c.j].h));
      const free = news.filter((n) => !marks[n.h.id]);
      const misses = (db.passMisses[from.id] || []).filter((m) => inSpans(sp, Date.parse(m.at)));
      const found = new Set();
      matchPairs(misses.map((m) => ({ at: Date.parse(m.at), objects: m.bbox ? [{ label: m.label, bbox: m.bbox }] : [] })), free)
        .forEach((c) => { const m = misses[c.i]; found.add(m.id); keep({ verdict: "yes", note: m.note, by: m.by, markedAt: m.markedAt }, free[c.j].h); });
      db.passMisses[ps.id] = misses.filter((m) => !found.has(m.id)).map((m) => Object.assign(clone(m), { carried: true }));
    }
    const humanOf = (ps) => db.archivePasses.find((x) => x.source === "human" && x.basedOn === ps.id) || null;
    function finishScan(x) {
      const from = Date.parse(x.from), to = Date.parse(x.to);
      const asked = (to - from) / 1000;
      const cam = byId("devices", x.deviceId);
      const off = !cam || cam.online === false;
      const ps = passOf(x);
      const hits = ps ? db.passHits[ps.id] || (db.passHits[ps.id] = []) : [];
      const covered = ps ? ps.covered.slice() : [];
      const start = covered.length ? Date.parse(covered[covered.length - 1][1]) : from;
      const prevHits = hits.filter((h) => h.counted).length, prevRejected = (ps && ps.counts.rejected) || 0;
      let counted = prevHits, rejected = prevRejected, recorded = hits.filter((h) => !h.counted).length, end = to, stop = null;
      const cap = x.maxEvents > 0 ? x.maxEvents : 0, rejCap = cap || 500;
      const event = (x.alarms || [])[0] || "motion";
      const conf = Number((x.settings || {}).confidence) || 0;
      if (!off) {
        for (let i = Math.floor((start - from) / 600000); from + i * 600000 + 300000 < to && hits.length < PASS_HITS_MAX; i++) {
          const at = from + i * 600000 + 300000;
          // Порог settings.confidence (0.84.0): сработки с уверенностью ниже порога детектор не находит
          if (at > start && !(conf && (6 + (i % 4)) * 10 < conf)) {
            counted++;
            const n = hits.length + 1;
            hits.push(Object.assign({ id: `h${String(n).padStart(5, "0")}`, at: iso(at), event, counted: true,
              objects: [{ label: "person", score: 0.6 + (i % 4) / 10, bbox: [0.1 + (i % 5) / 10, 0.2, 0.3 + (i % 5) / 10, 0.7] }], trackId: `t${i}`, dwellSec: 10 + (i % 7) },
              x.recordRejected ? { vlmVerdict: "confirmed", vlmReason: "Человек в зоне без каски" } : {}));
            if (cap && counted - prevHits >= cap) { end = at; stop = "max_events"; break; }
          }
          if (x.recordRejected && i % 3 === 2 && at + 120000 > start && at + 120000 < to) {
            rejected++;
            if (recorded < rejCap) {
              recorded++;
              hits.push({ id: `h${String(hits.length + 1).padStart(5, "0")}`, at: iso(at + 120000), event, counted: false,
                objects: [{ label: "person", score: 0.45, bbox: [0.5, 0.2, 0.7, 0.8] }], trackId: `r${i}`, vlmVerdict: "rejected", vlmReason: "Каска на месте" });
            }
          }
        }
        if (start < end) covered.push([iso(start), iso(end)]);
      }
      const coveredSec = covered.reduce((s, c) => s + (Date.parse(c[1]) - Date.parse(c[0])) / 1000, 0);
      x.state = off ? "failed" : "done";
      x.result = off
        ? { end: "failed", covered: coveredSec, asked, events: counted, partial: [], why: "Камера без связи" }
        : Object.assign({ end: "done", covered: coveredSec, asked, events: counted, partial: [] }, stop ? { stopReason: stop } : {}, x.recordRejected ? { rejected } : {});
      bump(x);
      send("entity.changed", { kind: "archiveScan", entityId: x.id, version: x.version });
      if (!ps) return;
      Object.assign(ps, { covered, coveredSec, state: x.state, stopReason: stop, counts: Object.assign({ hits: counted }, x.recordRejected ? { rejected } : {}) });
      if (off) ps.why = "Камера без связи";
      bump(ps);
      send("entity.changed", { kind: "archivePass", entityId: ps.id, version: ps.version });
    }
    // Запись с потомками по parentId: устройство — с дочерними, папка — с подпапками
    function subtree(table, id) {
      const all = new Set([id]);
      for (let grew = true; grew; ) {
        grew = false;
        db[table].forEach((x) => {
          if (x.parentId && all.has(x.parentId) && !all.has(x.id)) {
            all.add(x.id);
            grew = true;
          }
        });
      }
      return all;
    }
    const withChildren = (id) => subtree("devices", id);
    // Что меняет удаление записи (для проверки на групповую операцию): устройство — с дочерними и камеры, что
    // записывают по его детекторам; папка — состав, то есть папки лежащих в ней устройств; хранилище — с томами
    // и камерами, что в него пишут
    function touchedBy(table, rec) {
      if (table === "devices") {
        const d = dependentsOf(legacy.unitOf(rec));
        return d.remove.concat(d.detach);
      }
      if (table === "folders" || table === "archives") {
        const d = hookOf(legacy.unitOf(rec).kind, "dependents").dependents(legacy.unitOf(rec), pctx);
        return d.remove.concat(d.detach);
      }
      return [rec.id];
    }

    /* ===== Автоматизация ===== */

    // Правило в ответе: умолчание годности, состояние — только у включённого, в версию не входит
    const ruleView = (r) => Object.assign(clone(r), { validForSec: r.validForSec ?? 30 }, r.enabled ? { status: engine.status(r, db.reference, now()) } : {});
    const content = (r) => Object.fromEntries(RULE_CONTENT.map((k) => [k, clone(r[k])]));
    const myLogin = () => (db.access.users.find((u) => u.id === me) || {}).login || "";
    // Цели правила (и вложенные — в шагах, ожидаемом событии): fn(target) → новая цель
    function eachTarget(c, fn) {
      c.triggers.forEach((t) => (t.target = fn(t.target)));
      c.conditions.forEach((x) => "target" in x && (x.target = fn(x.target)));
      const walk = (l) => l.forEach((a) => {
        if ("target" in a) a.target = fn(a.target);
        stepEvents(a).forEach((e) => (e.target = fn(e.target)));
        walk(subSteps(a));
      });
      walk(c.steps);
    }
    // Удалённый объект остаётся в цели битым элементом — по имени; исключение удалённого просто снимается.
    // В версиях истории — так же, иначе «Сравнить» покажет удаление как правку
    // eventsOnly — только ссылки событий (match), без целей: так вызывает удаление объектов, у которых нет старого пути цели.
    // Возвращает затронутые правила; внутри шага операции они же — в rulesHit (с 0.48.0 шаг называет их в OperationItem.rules)
    function rulesGone(names, eventsOnly) {
      if (!names.size) return [];
      // С 0.50.0: своё автоправило удалённой камеры сервер удаляет, а не оставляет без цели (removed, не broken)
      [...names.keys()].forEach((uid) => autoDrop(uid).forEach((x) => { if (rulesHit) rulesHit.set(x.id, { name: x.name, change: "removed" }); }));
      const hit = [];
      const fix = (t) => {
        if (!t) return t;
        const hit = t.include.filter((x) => !x.area && names.has(x.uid));
        if (!hit.length && !t.exclude.some((x) => names.has(x))) return t;
        return Object.assign({}, t, { include: t.include.filter((x) => !hit.includes(x)), exclude: t.exclude.filter((x) => !names.has(x)),
          gone: [...t.gone, ...hit.map((x) => names.get(x.uid))] });
      };
      // С 0.18.0: событие одного детектора (match.detector) — удалённый детектор уходит в gone цели этого события.
      // С 0.41.0 так же список события списка (match.listId): уходят и listId, и entryId (запись принадлежит списку)
      const byRef = (t, keys) => {
        const d = t && t.match && t.match[keys[0]];
        if (!d || !names.has(d)) return;
        keys.forEach((k) => delete t.match[k]);
        // Камеру события удалили вместе с детектором: в gone идёт только камера (её запишет fix цели)
        if (t.target && t.target.include.some((x) => !x.area && names.has(x.uid))) return;
        const g = t.target || { include: [], exclude: [], gone: [], fromEvent: false };
        t.target = Object.assign({}, g, { gone: [...g.gone, names.get(d)] });
      };
      const byDetector = (t) => { byRef(t, ["detector"]); byRef(t, ["listId", "entryId"]); };
      const eachEvent = (c) => {
        c.triggers.forEach(byDetector);
        const walk = (l) => l.forEach((a) => { stepEvents(a).forEach(byDetector); walk(subSteps(a)); });
        walk(c.steps || []);
      };
      db.rules.forEach((r) => {
        const was = JSON.stringify(r);
        eachEvent(r);
        if (!eventsOnly) eachTarget(r, fix);
        if (JSON.stringify(r) === was) return;
        bump(r);
        runsStop(r.id);
        changed("rule", r);
        hit.push(r);
        if (rulesHit) rulesHit.set(r.id, { name: r.name, change: "broken" });
      });
      db.ruleVersions.forEach((v) => { eachEvent(v.rule); if (!eventsOnly) eachTarget(v.rule, fix); });
      return hit;
    }
    // Версия истории: что стало после изменения. undo убирает версию, которую отменяет, если она последняя
    // was — кто и когда менял правило и с какого дня оно «в наблюдении» до этой правки. «Отменить»
    // правки возвращает их: отменённое изменение не считается изменением (версия записи — всё равно новая)
    const ruleMeta = (r) => ({ changedAt: r.changedAt, changedBy: r.changedBy, logOnlySince: r.logOnlySince });
    function pushVersion(r, note, was) {
      const h = db.ruleVersions.filter((v) => v.ruleId === r.id);
      if (note && note.code === "undo") {
        const last = h[h.length - 1];
        if (last && last.number === note.params.number) {
          db.ruleVersions = db.ruleVersions.filter((v) => v !== last);
          if (last.was) Object.assign(r, last.was);
          return;
        }
      }
      db.ruleVersions.push({ id: uuid("ruleVersion"), ruleId: r.id, number: h.length ? h[h.length - 1].number + 1 : 1, at: iso(now()), by: myLogin(), note: note || null, rule: content(r), was: was || null });
    }
    const versionView = (v) => { const out = clone(v); delete out.was; return out; };
    // Номер входа и выхода — в записи. Поле правила, если оно есть, значит то же самое
    function portIssue(c) {
      const off = (target, port) => (target ? target.include : []).some((x) => {
        const d = !x.area ? byId("devices", x.uid) : null;
        return !!d && d.channel != null && d.channel !== Number(port);
      });
      if (c.triggers.some((t) => t.event === "io.input" && t.match.port != null && off(t.target, t.match.port))) return "trigger.portMismatch";
      const port = (a) => (a.type === "unitAction" && a.action === "output" && a.params && a.params.port != null ? a.params.port : null);
      const walk = (l) => l.some((a) => (port(a) != null && off(a.target, port(a))) || walk(subSteps(a)));
      return walk(c.steps) ? "action.portMismatch" : null;
    }
    // Живые роли человека: личные и через группы
    function roleIdsOf(id) {
      const a = db.access, t = today(), live = (until) => !until || until >= t, u = a.users.find((x) => x.id === id);
      if (!u) return [];
      return [...new Set([...u.roleIds.filter((r) => live((u.roleUntil || {})[r])), ...a.groups.filter((g) => g.memberIds.includes(id) && live(g.rolesUntil)).flatMap((g) => g.roleIds)])];
    }
    const myRoleIds = () => roleIdsOf(me);
    // Ручной запуск и повтор (с 0.79.0): право macro FULL на правило у одной из живых ролей человека — исключение
    // macro:<id правила>, иначе умолчание роли (kindAccess.macro); «Администратор» может всё. Запуск по событию и расписанию
    // права человека не проверяет: человека в нём нет
    function ruleRunProblem(r) {
      const lvl = (role) => (role.objectAccess[`macro:${r.id}`] || {}).macro || (role.kindAccess || {}).macro;
      const ok = myRoleIds().some((id) => { const role = db.access.roles.find((x) => x.id === id); return !!role && (role.global.unr || lvl(role) === "FULL"); });
      return ok ? null : problem(403, "PERMISSION_DENIED", "Нет права запускать это правило", { params: { right: { class: "macro", level: "FULL" } } });
    }
    // Автор отвечает за всё, что правило называет: иначе правило стало бы способом командовать чужой камерой
    function ruleRightProblem(c) {
      const bad = engine.forbidden(c, myRoleIds(), db.reference);
      return bad ? problem(403, "PERMISSION_DENIED", "Нет права на то, что называет правило", { params: { target: clone(bad) } }) : null;
    }
    // Тип поля шага unitAction — по схеме params команды вида (ActionDescriptor.params) у видов, где команда — действие правила.
    // Не тот тип — 422 VALIDATION_FAILED и у выключенного правила: такое значение не исполнит никто. Поле вне схемы, значение
    // вне enum — забота каталога (action.fieldNotDeclared, только у включённого)
    function stepTypeProblem(c) {
      const is = (x, v) => (x === "integer" ? Number.isInteger(v) : x === "number" ? typeof v === "number" : x === "null" ? v === null : x === "array" ? Array.isArray(v) :
        x === "object" ? !!v && typeof v === "object" && !Array.isArray(v) : typeof v === x);
      const typeOk = (sch, v) => { const t = [].concat(sch.type || []); return !t.length || t.some((x) => is(x, v)); };
      const props = (a, n) => kinds.list().map((k) => (k.actions || []).find((x) => x.id === a.action && x.ruleAction)).filter(Boolean)
        .map((d) => ((d.params || {}).properties || {})[n]).filter(Boolean);
      // Действие системы (с 0.54.0 вариант открыт): тип поля — по schema поля в каталоге reference.ruleActions
      const sysProp = (a, n) => { const k = (db.reference.ruleActions || []).find((x) => x.source === a.source && x.action === a.action);
        const f = k && (k.fields || []).find((x) => x.id === n); return f && f.schema ? [f.schema] : []; };
      const bad = (a) => a.type === "unitAction" ? Object.entries(a.params || {}).find(([n, v]) => { const l = props(a, n); return l.length && !l.some((x) => typeOk(x, v)); })
        : !!a.source && !!a.action && Object.entries(a).find(([n, v]) => { const l = v == null || v === "" ? [] : sysProp(a, n); return l.length && !l.some((x) => typeOk(x, v)); });
      let hit = null;
      const walk = (l) => l.some((a) => (hit = bad(a)) || walk(subSteps(a)));
      return walk(c.steps) ? problem(422, "VALIDATION_FAILED", `Поле ${hit[0]} — не того типа, что в описании команды`, { field: "steps", params: { keyword: "type", param: hit[0] } }) : null;
    }
    // С 0.23.0: match.detector события правила — объект профиля vms.detector/1; цель события — одна камера, тогда детектор — её.
    // Цель — группа, несколько камер или из события: проверяем только первое. Удалённый позже детектор правило не роняет: rulesGone
    function detectorProblem(c) {
      const bad = (msg, d) => problem(422, "VALIDATION_FAILED", msg, { field: "match.detector", params: { uid: d } });
      const check = (t) => {
        const d = t && t.match && t.match.detector;
        if (d == null) return null;
        const u = typeof d === "string" ? store.get(d) : null;
        if (!u || !kinds.profileOf(u.kind, "vms.detector/1")) return bad(`Детектора ${d} нет`, d);
        const inc = ((t.target || {}).include || []).filter((x) => !x.area);
        const cam = inc.length === 1 && !(t.target.include || []).some((x) => x.area) && !t.target.fromEvent ? store.get(inc[0].uid) : null;
        if (cam && kinds.profileOf(cam.kind, "vms.camera/1") && u.parentId !== cam.uid) return bad(`Детектор «${u.name}» стоит на другой камере`, d);
        return null;
      };
      let hit = null;
      (c.triggers || []).some((t) => (hit = check(t)));
      const walk = (l) => (l || []).some((a) => stepEvents(a).some((e) => (hit = check(e))) || walk(subSteps(a)));
      if (!hit) walk(c.steps);
      return hit;
    }
    // С 0.41.0: match.listId, match.entryId и presence: none события списка (face.list, plate.list). Список — объект вида из x-ref
    // параметра listId описания события, запись — элемент entries списка. Событие без параметра listId и пустые значения не судим.
    // Удалённый позже список правило не роняет: rulesGone
    function listProblem(c) {
      const bad = (field, msg, params) => problem(422, "VALIDATION_FAILED", msg, { field, params });
      const set = (v) => v != null && v !== "";
      const paramsOf = (ev) => {
        for (const k of kinds.list()) {
          const e = (k.events || []).find((x) => x.id === ev);
          if (e && e.params && (e.params.properties || {}).listId) return e.params.properties;
        }
        return null;
      };
      const check = (t) => {
        const m = t && t.match, pr = m && t.event && paramsOf(t.event);
        if (!pr) return null;
        let list = null;
        if (set(m.listId)) {
          list = typeof m.listId === "string" ? store.get(m.listId) : null;
          const want = (((pr.listId || {})["x-ref"] || {}).kinds || [])[0];
          if (!list) return bad("match.listId", `Списка ${m.listId} нет`, { uid: m.listId, reason: "unknownList", kind: want });
          if (!(((pr.listId || {})["x-ref"] || {}).kinds || []).includes(list.kind)) return bad("match.listId", `«${list.name}» — не тот вид списка: у этого события нужен ${want}`, { uid: m.listId, reason: "wrongKind", kind: want });
        }
        if (set(m.entryId)) {
          if (!list) return bad("match.entryId", "Запись выбирают в списке: нужен match.listId", { reason: "needsList" });
          if (!(props(list).entries || []).some((x) => x.id === m.entryId)) return bad("match.entryId", `В списке «${list.name}» нет записи ${m.entryId}`, { uid: list.uid, entryId: m.entryId });
        }
        if (m.presence === "none" && list) return bad("match.presence", "«Нет ни в одном списке» не сочетается с выбранным списком", { reason: "noneWithList" });
        return null;
      };
      let hit = null;
      (c.triggers || []).some((t) => (hit = check(t)));
      const walk = (l) => (l || []).some((a) => stepEvents(a).some((e) => (hit = check(e))) || walk(subSteps(a)));
      if (!hit) walk(c.steps);
      return hit;
    }
    // С 0.45.0 (пункт D4): значение match — число или диапазон {min, max}. Диапазон — только у поля, которое событие объявило числом
    // (EventDescriptor.params, integer или number); границы — числа, min не больше max. Иначе 422 VALIDATION_FAILED, field match.<поле>
    function rangeProblem(c) {
      const numeric = (t, k) => kinds.list().some((kd) => (!(t.kinds || []).length || t.kinds.includes(kd.kind)) && (kd.events || []).some((e) => e.id === t.event &&
        [].concat((((e.params || {}).properties || {})[k] || {}).type || []).some((x) => x === "integer" || x === "number")));
      const text = (t, k) => kinds.list().some((kd) => (!(t.kinds || []).length || t.kinds.includes(kd.kind)) && (kd.events || []).some((e) => e.id === t.event &&
        [].concat((((e.params || {}).properties || {})[k] || {}).type || []).some((x) => x === "string")));
      // С профиля vms.acs/1 1.5 (пункт F265): деталь события unit — по eventParams шаблонов СКУД (в описании события вида её нет)
      const detail = (t, k, type) => t.event === "unit" && hAcs.eventParamIs(k, type, t.kinds, pctx);
      const check = (t) => {
        for (const [k, v] of Object.entries((t && t.match) || {})) {
          // С 0.73.0 (пробел F266): {contains: [...]} — только у поля, которое событие объявило строкой; с 0.75.0 — непустой
          // список непустых слов (строка 0.73.0 — отказ)
          if (engine.isContains(v)) {
            if (!(text(t, k) || detail(t, k, "string")) || !engine.containsWords(v.contains).length)
              return problem(422, "VALIDATION_FAILED", `Слова {contains} у поля ${k}: нужно строковое поле события и непустой список непустых слов`, { field: `match.${k}`, params: { reason: "text", param: k } });
            continue;
          }
          if (!engine.isRange(v)) continue;
          const num = (x) => x == null || (typeof x === "number" && Number.isFinite(x));
          const out = !("outside" in v) || (typeof v.outside === "boolean" && (v.min != null || v.max != null));   // outside — boolean и хотя бы одна граница
          if (!(numeric(t, k) || detail(t, k, "number")) || !num(v.min) || !num(v.max) || !out || (v.min != null && v.max != null && v.min > v.max))
            return problem(422, "VALIDATION_FAILED", `Диапазон {min, max} у поля ${k}: нужно числовое поле события и min не больше max`, { field: `match.${k}`, params: { reason: "range", param: k } });
        }
        return null;
      };
      let hit = null;
      (c.triggers || []).some((t) => (hit = check(t)));
      const walk = (l) => (l || []).some((a) => stepEvents(a).some((e) => (hit = check(e))) || walk(subSteps(a)));
      if (!hit) walk(c.steps);
      return hit;
    }
    // Обход шагов правила с путём: fn(шаг, "steps/0/yes/1") — первый непустой ответ
    function stepHit(list, pre, fn) {
      let hit = null;
      (list || []).some((a, i) => {
        const at = `${pre}/${i}`, go = (l, b) => Array.isArray(l) && !!(hit = stepHit(l, `${at}/${b}`, fn));
        return !!(hit = fn(a, at)) || ["yes", "no", "steps", "onExhausted"].some((b) => go(a && a[b], b)) || Object.entries((a && a.on) || {}).some(([b, l]) => go(l, `on/${b}`));
      });
      return hit;
    }
    // С 0.101.0: RuleTarget.eventRef — только у цели команды объекта и шага check и только с fromEvent: true. Поле новое, поэтому
    // отказ и у выключенного правила; имя из каталога (reference.ruleTargets.eventRefs) судит движок, у включённого
    function eventRefProblem(c) {
      const bad = (t, at, here) => (!t || t.eventRef == null || (here && t.fromEvent) ? null
        : problem(422, "VALIDATION_FAILED", here ? "eventRef — только вместе с fromEvent: true" : "eventRef — только у цели команды объекта и шага check", { field: `${at}/eventRef`, params: { reason: here ? "fromEvent" : "place", param: "eventRef" } }));
      const each = (list, name) => (list || []).map((x, i) => bad(x && x.target, `${name}/${i}/target`, false)).find(Boolean);
      return each(c.triggers, "triggers") || each(c.conditions, "conditions") ||
        stepHit(c.steps, "steps", (a, at) => bad(a && a.target, `${at}/target`, !!a && (a.type === "unitAction" || a.control === "check")) || stepEvents(a).map((e, i) => bad(e && e.target, i ? `${at}/moreEvents/${i - 1}/target` : `${at}/event/target`, false)).find(Boolean));
    }
    // С профиля vms.acs/1 1.5 (пункт F251): шаг unit с params.parameters — по commands каждого объекта цели (объекты по uid; область
    // и «объект из события» судит запуск шага). Отказ — 422 VALIDATION_FAILED, field steps/<n>/…/params/parameters/<ключ>,
    // params.reason: unknown, type, range, option, required; param — ключ, uid — объект. Шаг без parameters не судится, как раньше;
    // выключенное правило — тоже, как прочие проверки каталога: оно судится при включении
    function unitParamsProblem(c) {
      return stepHit(c.steps, "steps", (a, at) => {
        const p = (a && a.type === "unitAction" && a.action === "unit" && a.params) || {};
        if (p.parameters == null || typeof p.parameters !== "object" || Array.isArray(p.parameters) || !a.target || a.target.fromEvent) return null;
        for (const x of a.target.include || []) {
          const u = x.area ? null : store.get(x.uid);
          if (!u || !kinds.profileOf(u.kind, "vms.acs/1")) continue;
          const bad = hAcs.commandParamsProblem(props(u).commands, p.operation, p.parameters);
          if (bad) return problem(422, "VALIDATION_FAILED", `Параметр ${bad.key} команды ${p.operation} не по описанию объекта «${u.name}»`, { field: `${at}/params/parameters/${bad.key}`, params: { reason: bad.reason, param: bad.key, uid: u.uid } });
        }
        return null;
      });
    }
    // Шаг «Запустить скрипт» (vms.server/1 1.14) — только имя файла из папки UserScripts: путь в имени не принимают ни у
    // включённого правила, ни у выключенного. Имени ещё нет — забота движка. Чужой вид с командой того же кода не судим
    function scriptNameProblem(c) {
      const alien = (t) => { const l = (t && t.include) || []; return l.length > 0 && l.every((x) => { const u = x.area ? null : store.get(x.uid); return !!u && !kinds.profileOf(u.kind, "vms.server/1"); }); };
      return stepHit(c.steps, "steps", (a, at) => {
        const name = a && a.type === "unitAction" && a.action === "script" ? (a.params || {}).script : null;
        if (name == null || name === "" || Profiles.scriptNameOk(name) || alien(a.target)) return null;
        return problem(422, "VALIDATION_FAILED", "Нужно имя файла из папки UserScripts, без пути", { field: `${at}/params/script`, params: { keyword: "pattern" } });
      });
    }
    // Необязательные свойства правила (с 0.90.0): чего нет в reference.ruleFields, у того только значение «нет». Нет списка — есть всё
    const RULE_FIELD_OFF = {
      logOnly: (c) => !c.logOnly && !c.logOnlySince,
      operatorMenu: (c) => !c.operatorMenu,
      validForSec: (c) => c.validForSec == null || c.validForSec === 30,
      runAsRoleId: (c) => !c.runAsRoleId,
      labels: (c) => !(c.labels || []).length,
    };
    // Ещё события шага waitEvent (с 0.111.0): вместе с event — 8, как событий конца у записи
    const MORE_EVENTS_MAX = 7;
    const ruleFieldOn = (name) => !db.reference.ruleFields || db.reference.ruleFields.includes(name);
    function ruleProblem(c) {
      if (!String(c.name || "").trim()) return problem(422, "NAME_REQUIRED", "Укажите название правила", { field: "name" });
      const extra = Object.keys(RULE_FIELD_OFF).find((name) => !ruleFieldOn(name) && !RULE_FIELD_OFF[name](c));
      if (extra) return problem(422, "NOT_SUPPORTED", `Система этого не исполняет: ${extra}`, { field: extra });
      // С 0.111.0: интервал — одним полем. Поле everySec новое, поэтому отказ и у выключенного правила
      if (c.runAt && c.runAt.everyMin != null && c.runAt.everySec != null) return problem(422, "VALIDATION_FAILED", "Интервал задают одним полем: everyMin или everySec", { field: "runAt/everySec", params: { reason: "both" } });
      const many = stepHit(c.steps, "steps", (a, at) => (a && (a.moreEvents || []).length > MORE_EVENTS_MAX
        ? problem(422, "VALIDATION_FAILED", `Событий в ожидании — не больше ${MORE_EVENTS_MAX + 1}`, { field: `${at}/moreEvents`, params: { max: MORE_EVENTS_MAX } }) : null));
      if (many) return many;
      const det = detectorProblem(c) || listProblem(c) || rangeProblem(c) || eventRefProblem(c);
      if (det) return det;
      if (c.runAsRoleId && !db.access.roles.some((x) => x.id === c.runAsRoleId)) return problem(422, "VALIDATION_FAILED", `Роли ${c.runAsRoleId} нет`, { field: "runAsRoleId" });
      // С 0.54.0 вариант «действие системы» открыт: шаг с control или type — не действие системы, source и action ему не дают
      // пройти мимо своей схемы (шаг управления, команда объекта)
      const mixed = (l) => (l || []).find((a) => (a && a.source !== undefined && (a.control !== undefined || a.type !== undefined)) || (a && mixed(subSteps(a))));
      if (mixed(c.steps)) return problem(422, "VALIDATION_FAILED", "Шаг с control или type — не действие системы: поле source ему не описано", { field: "steps", params: { keyword: "additionalProperties", param: "source" } });
      const typed = stepTypeProblem(c);
      if (typed) return typed;
      // Команда с секретом в params (ActionDescriptor.direct, webcert.set) — не шаг правила, и выключенного тоже: правило и его
      // история уходят в ответы GET /rules
      const isDirect = (a) => a.type === "unitAction" && kinds.list().some((k) => (k.actions || []).some((x) => x.id === a.action && x.direct));
      let direct = null;
      const walkDirect = (l) => (l || []).some((a) => (isDirect(a) && (direct = a)) || walkDirect(subSteps(a)));
      if (walkDirect(c.steps)) return problem(422, "NOT_SUPPORTED", `Команду ${direct.action} дают только прямым вызовом POST /units/{uid}/actions/${direct.action}`, { field: "steps", params: { reason: "direct" } });
      const door = doorRelayIssue(c);
      if (door) return door;
      const file = scriptNameProblem(c);
      if (file) return file;
      const port = portIssue(c);
      if (port) return problem(422, "RULE_INVALID", "Номер входа или выхода не совпал с записью", { params: { issue: { code: port, params: {} } } });
      if (c.enabled) {
        const params = unitParamsProblem(c);
        if (params) return params;
        const out = engine.undeclared(c, db.reference);
        if (out) return problem(422, "NOT_SUPPORTED", "Система этого не исполняет: правило вне каталога", { field: out.field, params: { issue: out.issue } });
        const cross = engine.crossDomain(c, db.reference);
        if (cross) return problem(422, "NOT_SUPPORTED", "Правило с целями из нескольких доменов этого не исполняет", { field: "steps", params: { issue: cross } });
        const home = c.serverId ? byId("servers", c.serverId) : null, doms = engine.domainsOf(c);
        if (home && doms.length === 1 && doms[0] !== home.domainId) return problem(422, "VALIDATION_FAILED", "Цели правила — в другом домене, чем его сервер", { field: "serverId" });
        const why = engine.issue(Object.assign({ id: null }, c));
        if (why) return problem(422, "RULE_INVALID", "Правило с ошибкой нельзя включить: исправьте ошибку или выключите правило", { params: { issue: why } });
      }
      return null;
    }
    const stateNote = (r) => ({ code: "state", params: { mode: !r.enabled ? "off" : r.logOnly ? "watch" : "on" } });
    const sysToday = () => engine.stamp(now()).slice(0, 10);
    /* ----- Ход правил: запуски, которые ждут человека, и вопросы им (ask, escalate) -----
       Запуск встал — запись RuleFire с result: waiting и строка в ruleRuns. Ответ или срок решают шаг: запуск
       считается заново тем же движком с записанными исходами, запись обновляется. Настоящий бэкенд держит
       это в строке запуска и переживает перезапуск; здесь — в памяти до /test/reset */
    let ruleRuns = [], prompts = [];
    // Срок работы, которую запустило обычное правило: uid → {until, sec}
    const workLimits = new Map();
    const runRec = (run) => db.ruleFires.find((x) => x.id === run.fireId);
    // Память о закрытом вопросе: имя запуска живёт в done, потом — 404 вместо 409. Срок стенда условный: в нормах это
    // вытеснение из done, а не часы
    const PROMPT_KEEP_MS = 86400000;
    // Роль без строк грантов не видна двери ответа: предел, ADR-0112 доп. (9) п. 4. Встроенный сервер судит это по строкам роли
    const roleSeen = (id) => {
      const r = db.access.roles.find((x) => x.id === id);
      return !!r && (r.global.unr || Object.keys(r.folderAccess || {}).length + Object.keys(r.objectAccess || {}).length > 0);
    };
    const mayAnswer = (p) => myRoleIds().includes(p.roleId) && roleSeen(p.roleId);
    const promptView = (p) => ({ id: p.id, ruleId: p.ruleId, fireId: p.fireId, step: p.step, kind: p.kind, text: p.text, roleId: p.roleId, level: p.level,
      openedAt: p.openedAt, until: p.until, canAnswer: mayAnswer(p) });
    function promptOpen(run, f) {
      const p = Object.assign({ id: uuid("prompt"), ruleId: run.ruleId, fireId: run.fireId, step: run.pause.path, openedAt: iso(now()), until: iso(run.pause.until), closed: null }, f);
      prompts.push(p);
      send("prompt.opened", { kind: "rulePrompt", entityId: p.id, payload: { ruleId: p.ruleId, fireId: p.fireId, step: p.step, roleId: p.roleId, level: p.level } });
    }
    function promptsClose(run, reason, extra) {
      prompts.filter((p) => p.fireId === run.fireId && !p.closed).forEach((p) => {
        p.closed = reason;
        p.closedAt = now();
        send("prompt.closed", { kind: "rulePrompt", entityId: p.id, payload: Object.assign({ ruleId: p.ruleId, fireId: p.fireId, step: p.step, reason }, extra || {}) });
      });
    }
    function runPause(run, pause) {
      const c = pause.control, t = now();
      run.pause = { key: pause.key, path: pause.path, control: c };
      if (c.control === "runWork") return workStep(run);
      // «Только журнал» никого не трогает: срок идёт, вопроса нет, ask кончается веткой default, escalate — последним уровнем
      const silent = runRec(run).logOnly;
      if (c.control === "ask") {
        run.pause.until = t + c.sec * 1000;
        if (silent) return null;
        return promptOpen(run, { kind: "ask", text: engine.fillText(c.text, run.rule, runRec(run)), roleId: c.roleId, level: null });
      }
      let at = t;
      run.pause.levels = c.levels.map((l) => {
        const x = { at, roleId: l.roleId };
        at += l.waitMin * 60000;
        return x;
      });
      run.pause.until = at;
      run.pause.reached = silent ? run.pause.levels.length : 0;
      runLevels(run);
    }
    // Уровни, до которых дошло время: вопрос прежнего остаётся открытым до конца эскалации
    function runLevels(run) {
      const p = run.pause;
      while (p.reached < p.levels.length && now() >= p.levels[p.reached].at) {
        p.reached += 1;
        promptOpen(run, { kind: "escalate", text: "", roleId: p.levels[p.reached - 1].roleId, level: p.reached });
      }
    }
    // Шаг решён: запуск идёт дальше до следующего ожидания или до конца
    function runDecide(run, outcome, who) {
      run.br[run.pause.key] = outcome;
      if (who) run.who[run.pause.key] = who;
      run.pause = null;
      runGo(run);
    }
    function runGo(run) {
      const rec = runRec(run);
      const f = engine.fire(run.rule, { via: run.via, by: rec.by, at: run.at, now: true, i: 0, live: true, br: run.br, who: run.who, works: run.works, why: run.why, ran: run.ran, workMake, workId: run.workId, events: run.events, src: run.src, checks: rec.checks, watch: rec.logOnly });
      Object.assign(rec, { at: f.at, steps: f.steps, result: f.result });
      ["round", "maxRounds"].forEach((k) => (f[k] === undefined ? delete rec[k] : (rec[k] = f[k])));
      send("entity.changed", { kind: "ruleFire", entityId: rec.id, payload: { ruleId: rec.ruleId } });
      journalDo(run, rec, f);
      if (run.workId) workDo(run, rec);
      if (f.pause) return runPause(run, f.pause);
      ruleRuns = ruleRuns.filter((x) => x !== run);
      if (run.workId) return workEnd(run, rec);
      const next = ruleRuns.find((x) => x.ruleId === run.ruleId && x.queued);
      if (next && !ruleRuns.some((x) => x.ruleId === run.ruleId && !x.queued)) {
        next.queued = false;
        next.at = now();
        runGo(next);
      }
    }
    // Запуск снят правкой правила или repeat: restart: итог — по тому, что успело выполниться
    function runStop(run) {
      promptsClose(run, "stopped");
      ruleRuns = ruleRuns.filter((x) => x !== run);
      const rec = runRec(run);
      rec.steps = rec.steps.map((s) => (s.state === "waiting" ? Object.assign({}, s, { state: "skip", reason: { code: "run.stopped", params: {} } }) : s));
      rec.result = run.queued ? "skip" : engine.outcome(rec.steps, rec.logOnly);
      send("entity.changed", { kind: "ruleFire", entityId: rec.id, payload: { ruleId: rec.ruleId } });
    }
    // Правка и выключение снимают идущие запуски, кроме сценариев задач (workId): начатая работа доходит по той версии
    // сценария, с которой стартовала (с 0.85.0)
    const runsStop = (ruleId) => ruleRuns.filter((x) => x.ruleId === ruleId && !x.workId).forEach(runStop);
    function runDue() {
      return [...workLimits.values()].map((x) => x.until).concat(ruleRuns.filter((x) => x.pause).flatMap((x) => [...(x.pause.until == null ? [] : [x.pause.until]), ...(x.pause.levels || []).slice(x.pause.reached).map((l) => l.at)]));
    }
    function runTick() {
      ruleRuns.slice().forEach((run) => {
        const p = run.pause;
        if (!p) return;
        if (p.levels) runLevels(run);
        if (p.until == null || now() < p.until) return;
        // Срок дочерней работы вышел: исход failed, причина — срок
        if (p.workUid) return workFinish(p.workUid, "failed", { code: "work.timeout", params: { sec: p.sec } });
        promptsClose(run, "expired");
        runDecide(run, "none", p.levels ? { level: p.levels.length, at: iso(now()) } : null);
      });
      [...workLimits].forEach(([uid, x]) => now() >= x.until && workFinish(uid, "failed", { code: "work.timeout", params: { sec: x.sec } }));
    }
    // Новый запуск: repeat судит идущий, запуск встаёт на первом ожидании (V/07.4)
    function ruleStart(r, o) {
      const busy = ruleRuns.filter((x) => x.ruleId === r.id), rp = r.repeat || "skip";
      const over = rp === "queue" && busy.length >= RUNS_MAX, queued = !!busy.length && rp === "queue" && !over;
      if (busy.length && rp === "restart") busy.forEach(runStop);
      const rule = clone(r), at = now();
      // Исходы шагов запуска: ответы людей и проверки check, судимые один раз; работы шагов runWork; пройденные шаги runrule
      const br = {}, works = {}, why = {}, ran = new Map();
      const f = engine.fire(rule, Object.assign({ at, now: true, i: 0, live: true, br, works, why, ran, workMake, busy: !!busy.length, busyAs: over ? "skip" : undefined, queued }, o));
      const rec = storeFire(f);
      const run = { ruleId: r.id, fireId: rec.id, rule, via: o.via, at, events: rec.events, src: rec.sourceDeviceIds, br, works, why, ran, who: {}, noted: new Set(), actor: o.via === "manual" ? reqActor : null, pause: null, queued };
      journalDo(run, rec, f);
      if (!queued && !f.pause) return rec;
      ruleRuns.push(run);
      if (f.pause) runPause(run, f.pause);
      return rec;
    }
    // Шаги journal.write (с 0.101.0): запись в журнал. Запуск после ожидания считается заново, поэтому запись — одна на ключ
    // шага (run.noted). «Только журнал», пробный и пропущенный запуск записей не дают (f.notes движка), повтор запуска берёт
    // только невыполненные шаги. Правила журнал не слышат: запись никого не запускает. Автор — кто запустил вручную, иначе «система»
    function journalDo(run, rec, f) {
      audFire(rec, run.actor, run.noted);
      (f.notes || []).filter((x) => !run.noted.has(x.key)).forEach((x) => {
        run.noted.add(x.key);
        const at = iso(now()), u = run.src.length ? store.get(run.src[0]) : null, cam = [u, u && u.parentId ? store.get(u.parentId) : null].find((c) => c && c.kind === "camera");
        const e = Object.assign({ id: uuid("journal"), at, occurredAt: at, category: x.level === "alarm" ? "alarm" : "info", level: x.level, text: x.text, source: "rule", kind: "rule.journal",
          actor: run.actor || J_SYSTEM, fields: { ruleId: x.ruleId, fireId: rec.id, step: x.step } }, u ? { deviceId: u.uid } : {}, cam ? { cameraId: cam.uid } : {});
        journalAdd(e);
        if (u) send("journal.event", { entityId: u.uid, payload: clone(e) }); // поток — наблюдающим объект
      });
    }
    /* ----- Сценарий задачи (start: work, с 0.85.0): профили core.task/1, core.step/1, core.work/1 -----
       Корневая работа (объект core.work/1 без родителя) запускает сценарий своей задачи — запуск RuleFire с workId. Шаг runWork
       заводит дочернюю работу (parentId — корневая) и ждёт её исхода. Исход сообщает исполнитель: на стенде — POST /test/events
       work.outcome. Настоящий бэкенд держит ход в базе и переживает перезапуск; здесь — в памяти до /test/reset */
    const isWork = (u) => !!u && kinds.profileOf(u.kind, "core.work/1");
    const tasksOf = (ruleId) => kinds.implementers("core.task/1").flatMap((k) => store.byKind(k)).filter((t) => props(t).scenarioId === ruleId);
    const callsStep = (steps, uid) => (steps || []).some((a) => (a.control === "runWork" && a.kind === uid) || callsStep(subSteps(a), uid));
    const rulesWithStep = (uid) => db.rules.filter((x) => callsStep(x.steps, uid));
    const usedByRule = (x) => ({ kind: "rule", id: x.id, name: x.name });
    const usedByUnit = (u) => ({ kind: u.kind, id: u.uid, name: u.name });
    function workSet(u, observed) {
      const st = u.status || (u.status = {}), was = (st.observed || {}).state;
      st.observed = Object.assign({}, st.observed, observed);
      if (observed.state !== undefined && observed.state !== was) hooksOf(u.kind).forEach((h) => h.workState && h.workState(u, was, pctx));
      send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
    }
    // Шаг runWork обычного правила: корневая работа по шагу, её конца правило не ждёт. {uid} или {reason}
    function workMake(c) {
      const step = engine.stepUnit(c.kind), kind = kinds.implementers("core.work/1")[0];
      if (!step || !kind) return { reason: { code: "work.gone", params: {} } };
      const params = clone(c.params || {}), bad = engine.workParamBad(props(step).paramsSchema, params);
      if (bad) return { reason: { code: "work.params", params: { field: bad } } };
      const [w] = unitMake({ kind, name: step.name, domainId: step.domainId, properties: { kind: step.uid, params } }, null);
      const sec = engine.workSec(c);
      if (sec) workLimits.set(w.uid, { until: now() + sec * 1000, sec });
      return { uid: w.uid };
    }
    // Корневую работу создали: сценарий есть и включён — запуск. Нет сценария или он выключен — работа ждёт (queued).
    // Работа по шагу (её создаёт обычное правило) сразу идёт: сценария у неё нет
    function workStart(u) {
      workSet(u, { state: "queued", outcome: null, reason: null });
      if (engine.stepUnit(props(u).kind)) return workSet(u, { state: "running" });
      const task = store.get(props(u).kind), r = task ? byId("rules", props(task).scenarioId) : null;
      if (!r || !r.enabled || r.start !== "work" || engine.undeclared(r, db.reference) || engine.issue(r)) return;
      const at = now(), rule = clone(r), run = { ruleId: r.id, workId: u.uid, rule, via: "work", at, events: [], src: [], br: {}, who: {}, works: {}, why: {}, ran: new Map(), did: new Set(), noted: new Set(), pause: null, queued: false };
      const f = engine.fire(rule, { via: "work", at, now: true, i: 0, live: true, br: run.br, works: run.works, why: run.why, ran: run.ran, workMake, workId: u.uid, events: [], src: [] });
      const rec = storeFire(f);
      run.fireId = rec.id;
      // «Только журнал» работу не ведёт: она остаётся в очереди
      if (rec.logOnly) return;
      journalDo(run, rec, f);
      workDo(run, rec);
      if (!f.pause) return workEnd(run, rec);
      ruleRuns.push(run);
      workSet(u, { state: "running" });
      runPause(run, f.pause);
    }
    // Команды объектам из сценария: запуск считается заново после каждого шага, поэтому каждая — один раз
    function workDo(run, rec) {
      const fresh = rec.steps.filter((x) => !x.control && x.state === "ok").filter((x) => {
        const key = `${x.path}@${x.round || 0}:${x.deviceId}`;
        return !run.did.has(key) && run.did.add(key);
      });
      fireDo({ logOnly: rec.logOnly, steps: fresh });
    }
    // Запуск встал на runWork: дочерняя работа под корневой, срок — шага сценария или шага задачи
    function workStep(run) {
      const p = run.pause, c = p.control, root = store.get(run.workId), step = engine.stepUnit(c.kind), sec = engine.workSec(c);
      // Шага или корневой работы больше нет: ждать нечего
      if (!root || !step) {
        run.why[p.key] = { code: "work.gone", params: {} };
        return runDecide(run, "failed");
      }
      const [w] = unitMake({ kind: root.kind, name: step.name, properties: { kind: step.uid, params: clone(c.params || {}) } }, root);
      run.works[p.key] = w.uid;
      Object.assign(p, { workUid: w.uid, sec, until: sec ? now() + sec * 1000 : null });
      const rec = runRec(run), s = rec.steps.find((x) => x.state === "waiting" && x.path === p.path);
      if (s) s.deviceId = w.uid;
      workSet(w, { state: "running", outcome: null, reason: null });
      send("entity.changed", { kind: "ruleFire", entityId: rec.id, payload: { ruleId: rec.ruleId } });
    }
    // Исход работы: сценарий, который её ждёт, идёт дальше. state — done или cancelled (отменил человек: для сценария это failed)
    function workFinish(uid, outcome, reason, state) {
      const u = store.get(uid);
      workLimits.delete(uid);
      if (u) workSet(u, { state: state || "done", outcome, reason: reason || null });
      const run = ruleRuns.find((x) => x.pause && x.pause.workUid === uid);
      if (!run) return;
      if (reason) run.why[run.pause.key] = reason;
      runDecide(run, outcome);
    }
    // Сценарий дошёл до конца: исход корневой работы — по итогу запуска
    function workEnd(run, rec) {
      const root = store.get(run.workId);
      if (root) workSet(root, rec.result === "fail" || rec.result === "skip" ? { state: "done", outcome: "failed", reason: { code: "work.scenario", params: { fireId: rec.id } } } : { state: "done", outcome: "ok", reason: null });
    }
    // Отмена работы (команда cancel): дочерняя — исход failed, корневая — снимает активный шаг и весь запуск (cancelled)
    function workCancel(u) {
      const state = ((u.status || {}).observed || {}).state, why = { code: "work.cancelled", params: { login: myLogin() } };
      if (state !== "running" && state !== "queued") return problem(409, "NOT_RUNNABLE", "Работа уже закончена", { params: { reason: { code: "over", params: {} } } });
      if (u.parentId) {
        workFinish(u.uid, "failed", why, "cancelled");
        return { result: {} };
      }
      const run = ruleRuns.find((x) => x.workId === u.uid);
      if (run) {
        const rec = runRec(run), child = run.pause && run.pause.workUid ? store.get(run.pause.workUid) : null;
        promptsClose(run, "stopped");
        ruleRuns = ruleRuns.filter((x) => x !== run);
        if (child) workSet(child, { state: "cancelled", outcome: null, reason: why });
        rec.steps = rec.steps.map((s) => (s.state === "waiting" ? Object.assign({}, s, { state: "skip", reason: clone(why) }) : s));
        rec.result = "cancelled";
        send("entity.changed", { kind: "ruleFire", entityId: rec.id, payload: { ruleId: rec.ruleId } });
      }
      workLimits.delete(u.uid);
      workSet(u, { state: "cancelled", outcome: null, reason: why });
      return { result: {} };
    }
    // Правило, к которому привязана задача (start: work), нельзя удалить и нельзя сменить ему запуск: 409 IN_USE
    function scenarioHeld(r) {
      const held = tasksOf(r.id).map(usedByUnit);
      return held.length ? problem(409, "IN_USE", "Сценарий привязан к задаче: сначала смените сценарий задачи", { params: { usedBy: held } }) : null;
    }

    /* Событие объекта, которое сервер заметил сам (репликация встроенного хранилища: replication.done, failed, segment.lost
       камеры): запись журнала (journal.event) и запуск включённых правил с этим событием, как POST /test/events unit.event.
       У хранилища камеры в записи — камера, у хранилища регистратора — камера из fields.cameraId, иначе регистратор */
    function unitEvent(u, eventId, match, fields) {
      const ev = ((kinds.get(u.kind) || {}).events || []).find((e) => e.id === eventId);
      if (!ev) return;
      if (kinds.profileOf(u.kind, "vms.acs/1")) match = hAcs.eventFill(u, eventId, clone(match || {}));
      const at = iso(now()), owner = u.parentId ? store.get(u.parentId) : null;
      const cameraId = u.kind === "camera" ? u.uid : (fields && fields.cameraId) || (owner && owner.kind === "camera" ? owner.uid : null);
      const e = Object.assign({ id: uuid("journal"), at, occurredAt: at, category: ["alarm", "critical", "error"].includes(ev.severity) ? "alarm" : "info", level: jLevelOfSeverity(ev.severity),
        text: `${(ev.label || {}).text || ev.id}: ${u.name}`, deviceId: u.uid, source: u.kind, kind: eventId }, cameraId ? { cameraId } : {}, fields && Object.keys(fields).length ? { fields: clone(fields) } : {});
      journalAdd(e);
      send("journal.event", { entityId: u.uid, payload: clone(e) });
      // Правила слышат событие не сразу, а из очереди: событие, которое сервер поднял, пока шагал запуск правила (replicate →
      // replication.failed), не запускает правила внутри шага. Событие из очереди — цепочка: правило с allowChain: false его
      // не слышит; всего за один разбор не больше EV_DRAIN_MAX событий; частоту держит ratePerMinute правила
      evQueue.push({ u, eventId, occurred: { source: "unit", event: eventId, match: clone(match || {}), deviceId: u.uid, at }, chain: evDraining });
      evDrain();
    }
    const EV_DRAIN_MAX = 50;
    const evQueue = [];
    let evDraining = false;
    function evDrain() {
      if (evDraining) return;
      evDraining = true;
      try {
        for (let n = 0; evQueue.length && n < EV_DRAIN_MAX; n++) {
          const { u, eventId, occurred, chain } = evQueue.shift();
          const fits = (t) => Object.entries(t.match || {}).every(([k, v]) => k in occurred.match && engine.same(v, occurred.match[k]));
          db.rules.filter((r) => !(chain && r.allowChain === false) && ruleHears(r, (t) => engine.hears(t, eventId, u.uid) && fits(t)))
            .forEach((r) => fireDo(ruleStart(r, { via: "event", events: [occurred], src: [u.uid] })));
        }
      } finally {
        evQueue.length = 0;
        evDraining = false;
      }
    }
    // Правило-расписание с командой replicate, цель которого называет камеру: когда оно запустится в следующий раз
    function nextReplication(cam) {
      const hit = (t) => !!t && !t.fromEvent && (t.include || []).some((x) => (x.area ? areaHas(x, cam) : x.uid === cam.uid)) && !(t.exclude || []).includes(cam.uid);
      const steps = (l) => l.flatMap((a) => [a].concat(steps(subSteps(a))));
      let best = null;
      db.rules.forEach((r) => {
        // Только то, что сервер запустит сам (schedOn): правило-расписание без интервала он не запускает, времени у него нет
        if (!schedOn(r) || !steps(r.steps || []).some((a) => a.type === "unitAction" && a.action === "replicate" && hit(a.target))) return;
        const at = schedNext(r, now(), (schedSeen.get(r.id) || {}).base);
        if (at != null && (best == null || at < best)) best = at;
      });
      return best == null ? null : iso(best);
    }
    const areaHas = (x, cam) => {
      const p = props(cam), parent = cam.parentId ? store.get(cam.parentId) : null;
      if (x.area === "server") return (p.serverId || (parent && props(parent).serverId)) === x.uid;
      if (x.area === "folder") return (cam.folders || []).includes(x.uid);
      // Хранилище — камеры, которые в него пишут (основной архив или строка extraArchives): движок берёт их по ссылке на хранилище
      if (x.area === "archive") return p.archiveId === x.uid || (p.extraArchives || []).some((e) => e.archiveId === x.uid);
      return x.area === "domain" && cam.domainId === x.uid;
    };
    // Выполнить шаги запуска, которые движок счёл выполненными: команды объектов (unitAction) — как POST /units/{uid}/actions/…
    // Только мгновенные команды вида и не «Только журнал»; итог — в status.observed объекта
    function fireDo(f) {
      if (!f || f.logOnly) return;
      f.steps.forEach((x) => {
        if (x.state !== "ok" || !x.action || x.action.type !== "unitAction" || !x.deviceId) return;
        const u = store.get(x.deviceId), desc = u && unitCommand(u.kind, x.action.action);
        // Команда только для правила (ruleOnly) с поведением у хука профиля исполняется (replicate); без хука — только запись запуска
        // Хук называет команду сам (actions[id]); общий "*" (единицы СКУД) сюда не входит
        const own = u && !desc ? kinds.action(u.kind, x.action.action) : null;
        const hook = own ? hooksOf(u.kind).find((h) => h.actions && h.actions[own.id]) : null;
        if (own && own.ruleOnly && own.execution !== "longRunning" && hook) return hook.actions[own.id](u, clone(x.action.params || {}), pctx, own.id);
        if (!desc || desc.execution === "longRunning") return;
        const params = clone(x.action.params || {}), run = actionRun(u.kind, desc.id);
        if (run) run(u, params, pctx, desc.id);
        else runAction(u, desc, params);
      });
    }
    function storeFire(f) {
      const rec = Object.assign({ id: uuid("fire") }, f);
      db.ruleFires.push(rec);
      send("entity.created", { kind: "ruleFire", entityId: rec.id, payload: { ruleId: rec.ruleId } });
      return rec;
    }
    // Событие запускает правило: включённое, по событию, не «только вручную», с одним событием или whenLogic: any (любое из
    // событий запускает само). Несколько событий в окне (all) встроенный сервер не собирает: они проверяются пробным запуском.
    // Правило в состоянии refused не срабатывает (RuleStatus): удалённый детектор уходит из match, и событие ловило бы любой
    const ruleHears = (r, fits) => r.enabled && r.start === "event" && r.runMode !== "manual" && (r.triggers.length === 1 || r.whenLogic === "any") && r.triggers.some(fits) && !engine.refusal(r, db.reference);

    /* ----- Расписание с интервалом: runAt.everyMin, everySec (с 0.111.0), randomShift -----
       Встроенный сервер запускает по часам только правила с интервалом (/test/clock двигает часы, запрос тоже). Правило без интервала
       запускают вручную и по истории набора, как раньше. Правило в состоянии refused часы не запускают (RuleStatus).
       Запуск — не раньше, чем правило увидел сервер: прошлое не догоняется.
       Сдвиг randomShift случаен, но постоянен для (правило, день, номер запуска): повтор прогона даёт те же минуты */
    const schedHash = (s) => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
      return h >>> 0;
    };
    const schedOn = (r) => r.enabled && r.start === "schedule" && r.runMode !== "manual" && r.runAt && (r.runAt.everyMin > 0 || r.runAt.everySec > 0) && !engine.refusal(r, db.reference);
    // Первый запуск правила позже момента after (мс) или null. base — прежний запуск без сдвига (интервал длиннее суток)
    const schedNext = (r, after, base) => (r.runAt.everySec > 0 ? (schedSec(r, after, base) || {}).at ?? null : schedMin(r, after));
    // Интервал в секундах: до суток — сетка от time до полуночи, каждые сутки заново; длиннее — от прежнего запуска base, первый —
    // в time ближайшего выбранного дня. Ответ — {at, base}: момент запуска и он же без случайного сдвига
    function schedSec(r, after, base) {
      const ra = r.runAt, step = ra.everySec, from = Number(ra.time.slice(0, 2)) * 60 + Number(ra.time.slice(3)), on = (d) => ra.days.includes(d.getUTCDay() || 7);
      const rnd = (key, n) => (ra.randomShift ? (schedHash(`${r.id}|${key}`) % Math.max(1, n)) * 1000 : 0);
      // Интервал длиннее суток: сдвиг — до конца того же дня, иначе запуск ушёл бы в невыбранный день
      const inDay = (own) => own + rnd(own, 86400 - (engine.wall(own).getTime() % DAY) / 1000);
      if (step > 86400 && base != null) {
        // Момент попал в невыбранный день — ближайший выбранный день в time
        let d = new Date(engine.wall(base).getTime() + step * 1000);
        for (let k = 1; !on(d) && k < 8; k++) d = new Date(Math.floor(d.getTime() / DAY) * DAY + DAY + from * 60000);
        const own = engine.fromWall(d), at = inDay(own);
        if (at > after) return { at, base: own };
      }
      const day0 = engine.wall(after);
      for (let k = 0; k < 9; k++) {
        const day = new Date(Date.UTC(day0.getUTCFullYear(), day0.getUTCMonth(), day0.getUTCDate() + k));
        if (!on(day)) continue;
        const start = engine.fromWall(new Date(day.getTime() + from * 60000)), end = engine.fromWall(new Date(day.getTime() + DAY)), date = day.toISOString().slice(0, 10);
        // Запусков за сутки бывает 86400: начинаем рядом с after, а не с начала дня
        for (let n = Math.max(0, Math.floor((after - start) / (step * 1000)) - 1); start + n * step * 1000 < end; n++) {
          const own = start + n * step * 1000, at = step > 86400 ? inDay(own) : Math.min(own + rnd(`${date}|${n}`, step), end - 1000);
          if (at > after) return { at, base: own };
          if (step > 86400) break;
        }
      }
      return null;
    }
    function schedMin(r, after) {
      const ra = r.runAt, step = ra.everyMin, [h, m] = ra.time.split(":").map(Number), from = h * 60 + m;
      const day0 = engine.wall(after);
      for (let k = 0; k < 9; k++) {
        const day = new Date(Date.UTC(day0.getUTCFullYear(), day0.getUTCMonth(), day0.getUTCDate() + k));
        if (!ra.days.includes(day.getUTCDay() || 7)) continue;
        for (let n = 0; from + n * step < 1440; n++) {
          const shift = ra.randomShift ? schedHash(`${r.id}|${day.toISOString().slice(0, 10)}|${n}`) % step : 0;
          const at = engine.fromWall(new Date(day.getTime() + Math.min(from + n * step + shift, 1439) * 60000));
          if (at > after) return at;
        }
      }
      return null;
    }
    // Ближайший запуск по расписанию с интервалом — часам /test/clock: дойти до него и запустить
    // Правило вышло из расписания с интервалом (выключено, ручное, без интервала, refused) — прошлое не догоняется, когда вернётся
    // Итог — правила, которые часы запускают
    const schedSync = () => db.rules.filter((r) => schedOn(r) || (schedSeen.delete(r.id), false));
    function schedDue() {
      const out = [];
      schedSync().forEach((r) => {
        const key = JSON.stringify([r.enabled, r.runMode, r.runAt]);
        let s = schedSeen.get(r.id);
        if (!s || s.key !== key) schedSeen.set(r.id, (s = { key, from: now() }));
        const at = schedNext(r, s.from, s.base);
        if (at != null) out.push(at);
      });
      return out;
    }
    // Запуск с интервалом в секундах: он бывает чаще ratePerMinute, лишний пропускается (rateHit). Счёт — выполненные запуски за
    // последнюю минуту: пропущенные в него не идут, а запуски, которые часы догоняют разом, идут все
    function schedFire(s, r) {
      const at = now();
      s.done = (s.done || []).filter((t) => t > at - 60000);
      const f = ruleStart(r, Object.assign({ via: "sched" }, s.done.length >= r.ratePerMinute ? { rateHit: true } : { rateN: s.done.length + 1 }));
      if (f.result !== "skip") s.done.push(at);
      return f;
    }
    function schedTick() {
      schedSync().forEach((r) => {
        const key = JSON.stringify([r.enabled, r.runMode, r.runAt]);
        let s = schedSeen.get(r.id);
        if (!s || s.key !== key) schedSeen.set(r.id, (s = { key, from: now() }));
        for (let at = schedNext(r, s.from, s.base), n = 0; at != null && at <= now() && n < 100; at = schedNext(r, s.from, s.base), n++) {
          const sec = r.runAt.everySec > 0;
          if (sec) s.base = schedSec(r, s.from, s.base).base;
          s.from = at;
          fireDo(sec ? schedFire(s, r) : ruleStart(r, { via: "sched" }));
        }
        s.from = Math.max(s.from, now());
      });
    }

    // Владелец расписания — существующее окно обслуживания или правило
    const ownerProblem = (o) =>
      o && !byId(o.kind === "rule" ? "rules" : "maintenanceWindows", o.id) ? problem(422, "VALIDATION_FAILED", `Владельца расписания ${o.id} нет`, { field: "owner" }) : null;
    // Где используется расписание: режимы, условия «Время», окна обслуживания, вход ролей
    const scheduleUsed = (id) =>
      db.modes.items.some((m) => m.scheduleId === id) || db.maintenanceWindows.some((w) => w.scheduleId === id) ||
      db.rules.some((r) => r.conditions.some((c) => c.kind === "time" && c.scheduleId === id)) ||
      db.devices.some((d) => d.recordScheduleId === id) || db.access.roles.some((r) => r.scheduleId === id);
    const never = () => (db.schedules.find((s) => s.builtin && s.kind === "never") || {}).id || null;
    function removeSchedule(sc) {
      db.schedules = db.schedules.filter((x) => x !== sc);
      send("entity.deleted", { kind: "schedule", entityId: sc.id });
      if (db.modes.items.some((m) => m.scheduleId === sc.id)) {
        db.modes.items.forEach((m) => m.scheduleId === sc.id && (m.scheduleId = null));
        bump(db.modes);
        send("entity.changed", { kind: "modes", version: db.modes.version });
      }
      db.rules.forEach((r) => {
        const hit = r.conditions.filter((c) => c.kind === "time" && c.scheduleId === sc.id);
        if (!hit.length) return;
        hit.forEach((c) => (c.scheduleId = never()));
        bump(r);
        runsStop(r.id);
        changed("rule", r);
      });
      db.maintenanceWindows.forEach((w) => {
        if (w.scheduleId !== sc.id) return;
        w.scheduleId = never();
        bump(w);
        changed("maintenanceWindow", w);
      });
      // Вход роли закрывается, а не открывается: «в любое время» дало бы больше, чем было
      const held = db.access.roles.filter((r) => r.scheduleId === sc.id);
      if (held.length) {
        held.forEach((r) => {
          r.scheduleId = never();
          db.access.history.unshift({ id: uuid("history"), at: iso(now()), actor: "система", text: `роль «${r.name}»: расписание входа «${sc.name}» удалено, теперь «Никогда»`, roleId: r.id });
        });
        bump(db.access);
        send("entity.changed", { kind: "access", version: db.access.version });
      }
    }
    // Ручное включение режима (или «Обычной работы», modeId null) на срок — пока срок не вышел и режим существует
    const modeManualLive = () => {
      const m = db.modeManual;
      return m && (m.modeId === null || db.modes.items.some((x) => x.id === m.modeId)) && (!m.until || Date.parse(m.until) > now()) ? m : null;
    };
    // Режим 0.4.0: off и builtin есть всегда; запись старого вида (без них) дополняется умолчаниями
    function modeNorm(m) {
      if (!m.off || typeof m.off !== "object") m.off = { all: false, ruleIds: [] };
      m.off.all = !!m.off.all;
      m.off.ruleIds = Array.isArray(m.off.ruleIds) ? m.off.ruleIds : [];
      if (typeof m.builtin !== "boolean") m.builtin = m.system === "service";
      if (m.system === undefined) m.system = "";
      if (m.color === undefined) m.color = null;
      return m;
    }
    const MODE_MAX_MS = 8 * 3600 * 1000, WEEK_MS = 14 * 24 * 3600 * 1000, MODE_STEP_MS = 60000;
    // Первое пересечение расписаний a и b в ближайшие 14 дней: { from, to } (ISO) или null
    function schedulesOverlap(a, b) {
      // Шаг в минуту: расписания точны до минуты, поэтому короткое пересечение не пропускается
      const t0 = Math.floor(now() / MODE_STEP_MS) * MODE_STEP_MS;
      let from = null;
      for (let t = t0; t < t0 + WEEK_MS; t += MODE_STEP_MS) {
        const both = engine.schActive(a, t) && engine.schActive(b, t);
        if (both && from === null) from = t;
        if (!both && from !== null) return { from: iso(from), to: iso(t) };
      }
      return from === null ? null : { from: iso(from), to: iso(t0 + WEEK_MS) };
    }
    // Ближайшие моменты, когда меняется действующий режим: конец ручного срока и смена по расписанию
    const modeDue = () => {
      const m = modeManualLive(), nx = engine.modeNext(now());
      return [m && m.until ? Date.parse(m.until) : null, nx == null ? null : +nx].filter((x) => x != null && x > now());
    };
    const modeCurrent = () => {
      const m = modeManualLive(), nx = engine.modeNext(now());
      return {
        modeId: engine.modeNow(now()), source: m ? "manual" : "schedule", until: m ? m.until || null : nx == null ? null : iso(+nx),
        by: m ? m.by || "" : "", manual: m ? { until: m.until || null } : null,
      };
    };
    // Смена текущего режима — по расписанию, вручную или с концом срока — событием objectMode
    function modeTick() {
      const c = modeCurrent(), key = `${c.modeId}|${c.source}`;
      if (lastMode !== undefined && key !== lastMode) modeEvent(c);
      lastMode = key;
    }
    const modeEvent = (c) => send("entity.changed", { kind: "objectMode", entityId: c.modeId || "", payload: { modeId: c.modeId, source: c.source, until: c.until, by: c.by } });

    /* ===== Права ===== */

    const SYNC_MS = 1500;
    let syncing = new Map();
    const lower = (s) => String(s || "").trim().toLowerCase();
    // Сегодня по часам и часовому поясу системы — для сроков назначений
    function today() {
      const p = new Intl.DateTimeFormat("en-CA", { timeZone: db.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now()));
      return p;
    }
    // Кто сейчас администратор: включён, встроенная роль (unr) — личная или группы, срок не истёк
    function admins(a) {
      const unr = new Set(a.roles.filter((r) => r.global.unr).map((r) => r.id));
      const t = today();
      const live = (until) => !until || until >= t;
      return a.users.filter((u) => {
        if (!u.enabled || (u.expiresDate && u.expiresDate < t)) return false;
        if (u.roleIds.some((r) => unr.has(r) && live(u.roleUntil[r]))) return true;
        return a.groups.some((g) => g.memberIds.includes(u.id) && live(g.rolesUntil) && g.roleIds.some((r) => unr.has(r)));
      });
    }
    // Что система не объявила, в черновик не проходит: уровни, функции, запреты и плагины — из
    // reference.access, части прав — из capabilities.features. Встроенная роль судится отдельно
    // Классы доступа и их уровни: из описаний видов (access и access.also; вид без класса — свой код, view < edit < admin),
    // прочие — из reference.access.levels (map, alert, bm, ur, vw, macro, plug)
    function accessClasses() {
      const out = new Map(Object.entries(db.reference.access.levels));
      kinds.list().forEach((k) => (k.access ? [k.access, ...(k.access.also || [])] : [{ class: k.kind, levels: ["view", "edit", "admin"] }]).forEach((c) => out.set(c.class, c.levels)));
      return out;
    }
    function accessPartProblem(a) {
      const ref = db.reference.access;
      const on = (f) => db.reference.capabilities.features.includes(f);
      const no = (field, id, what) => problem(422, "NOT_SUPPORTED", `Система этого не поддерживает: ${what}`, { field, params: { id } });
      const classes = accessClasses();
      const lv = (cls, v) => (classes.get(cls) || []).includes(v);
      const lowest = (v) => v === "FORBID" || v === "NO";
      const fields = (map, r, name) => {
        for (const [key, row] of Object.entries(map)) {
          if (key.startsWith("plug:") && !ref.plugins.includes(key.slice(5))) return no(name, r.id, `плагин ${key.slice(5)}`);
          for (const [f, v] of Object.entries(row)) if (!lv(f, v)) return no(`${name}.${f}`, r.id, `уровень ${v}`);
        }
        return null;
      };
      for (const r of a.roles) {
        const g = r.global;
        if (g.unr) continue;
        const bad = g.feat.find((x) => !ref.features.includes(x));
        if (bad) return no("global.feat", r.id, `функция ${bad}`);
        const globals = Object.fromEntries(ref.globals.map((x) => [x.key, x.levels]));
        for (const k of Object.keys(g)) {
          if (!/^(map|alert|bm)$/.test(k)) continue;
          if (globals[k] ? !lv(globals[k], g[k]) : !lowest(g[k])) return no(`global.${k}`, r.id, `уровень ${g[k]}`);
        }
        for (const [cls, v] of Object.entries(r.kindAccess || {})) if (!lv(cls, v)) return no(`kindAccess.${cls}`, r.id, classes.has(cls) ? `уровень ${v}` : `класс ${cls}`);
        const f = fields(r.folderAccess, r, "folderAccess") || fields(r.objectAccess, r, "objectAccess");
        if (f) return f;
        const restr = Object.keys(g.restr).filter((k) => g.restr[k]);
        if (restr.length && !on("accessRestrictions")) return no("global.restr", r.id, "запреты роли");
        if (restr.some((k) => !ref.restrictions.includes(k))) return no("global.restr", r.id, "запрет");
        if (g.depth && !on("accessDepth")) return no("global.depth", r.id, "глубина архива");
        const urFree = on("accessUserRights");
        if (urFree ? !lv("ur", g.ur) : g.ur !== (g.feat.includes("USERS_RIGHTS_SETUP") ? "ALL" : "NO")) return no("global.ur", r.id, "права на права пользователей");
        if (!ref.loginSchedules.includes(r.loginSchedule) || (r.loginSchedule && !on("accessLoginSchedule"))) return no("loginSchedule", r.id, "расписание входа");
        if (r.scheduleId && !on("accessRoleSchedule")) return no("scheduleId", r.id, "расписание входа из расписаний системы");
        if (r.scheduleId && !byId("schedules", r.scheduleId)) return problem(422, "VALIDATION_FAILED", "Ссылка никуда не ведёт: scheduleId", { field: "scheduleId" });
        if ((r.supervision.roleId || r.supervision.login || r.supervision.export) && !on("accessSupervision")) return no("supervision", r.id, "подтверждение входа и экспорта");
      }
      // Требование 2FA у роли и пользователя — по возможности accessTwoFactorRule (с 0.99.0)
      if (!on("accessTwoFactorRule")) {
        const r = a.roles.find((x) => x.twoFactorRequired);
        if (r) return no("twoFactorRequired", r.id, "требование 2FA у роли");
        const u = a.users.find((x) => x.twoFactorRule);
        if (u) return no("twoFactorRule", u.id, "требование 2FA у пользователя");
      }
      if (!on("accessSessions")) {
        const u = a.users.find((x) => x.webSessions || x.mobileSessions);
        if (u) return no(u.webSessions ? "webSessions" : "mobileSessions", u.id, "лимиты сессий");
      }
      // Группы — по операции listAccessGroups (с 0.77.0): система без групп её не объявляет
      if (a.groups.length && !db.reference.capabilities.operations.includes("listAccessGroups")) return no("changes", a.groups[0].id, "группы пользователей");
      // Сроки назначений — по возможности accessRoleUntil (с 0.77.0)
      if (!on("accessRoleUntil")) {
        const u = a.users.find((x) => Object.keys(x.roleUntil || {}).length);
        if (u) return no("roleUntil", u.id, "срок назначения роли");
        const g = a.groups.find((x) => x.rolesUntil);
        if (g) return no("rolesUntil", g.id, "срок ролей группы");
      }
      if (!on("accessCatalogs")) {
        if (a.catalogs.length) return no("catalogs", a.catalogs[0].id, "каталоги");
        const g = a.groups.find((x) => x.source);
        if (g) return no("source", g.id, "группа из каталога");
        const u = a.users.find((x) => x.catalogId);
        if (u) return no("catalogId", u.id, "пользователь из каталога");
      }
      return null;
    }
    // Сравнение без учёта порядка ключей
    const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.keys(x).sort().reduce((o, k) => ((o[k] = sorted(x[k])), o), {}) : x);
    const sameJson = (x, y) => JSON.stringify(sorted(x)) === JSON.stringify(sorted(y));
    // Администратор, на которого можно положиться: включён, без срока учётной записи и без срока
    // назначения, личного или через группу. Со сроком последним не считается: система запиралась бы сама
    function provenAdmins(a) {
      const unr = new Set(a.roles.filter((r) => r.global.unr).map((r) => r.id));
      return a.users.filter((u) => {
        if (!u.enabled || u.expiresDate) return false;
        if (u.roleIds.some((r) => unr.has(r) && !u.roleUntil[r])) return true;
        return a.groups.some((g) => g.memberIds.includes(u.id) && !g.rolesUntil && g.roleIds.some((r) => unr.has(r)));
      });
    }
    // Встроенная роль: меняются только назначения. unr у другой роли не бывает
    function builtinProblem(a) {
      const was = db.access.roles.find((r) => r.global.unr);
      const other = a.roles.find((r) => r.global.unr && (!was || r.id !== was.id));
      if (other) return problem(422, "NOT_SUPPORTED", "Администратор — только встроенная роль", { field: "global.unr", params: { id: other.id } });
      if (!was) return null;
      const r = a.roles.find((x) => x.id === was.id);
      if (!r) return problem(409, "BUILTIN", "Встроенную роль удалить нельзя");
      if (!r.global.unr) return problem(422, "NOT_SUPPORTED", "Снять у встроенной роли «Администратор» нельзя", { field: "global.unr", params: { id: r.id } });
      for (const k of ["name", "comment", "loginSchedule", "supervision", "global", "folderAccess", "objectAccess"]) {
        if (!sameJson(r[k], was[k])) return problem(409, "BUILTIN", "У встроенной роли меняются только назначения", { field: k });
      }
      if ((r.scheduleId || null) !== (was.scheduleId || null)) return problem(409, "BUILTIN", "У встроенной роли меняются только назначения", { field: "scheduleId" });
      if (!r.twoFactorRequired !== !was.twoFactorRequired) return problem(409, "BUILTIN", "У встроенной роли меняются только назначения", { field: "twoFactorRequired" });
      return null;
    }
    // Назначение встроенной роли: личное или через группу, срок не истёк
    function holdsAdmin(a, id) {
      const unr = new Set(a.roles.filter((r) => r.global.unr).map((r) => r.id));
      const t = today();
      const live = (until) => !until || until >= t;
      const u = a.users.find((x) => x.id === id);
      if (!u) return false;
      return u.roleIds.some((r) => unr.has(r) && live(u.roleUntil[r])) || a.groups.some((g) => g.memberIds.includes(id) && live(g.rolesUntil) && g.roleIds.some((r) => unr.has(r)));
    }
    // Обязательна ли человеку 2FA (0.99.0): политика входа, своё требование или действующая роль, личная или через группу
    function twoFactorNeeded(a, id) {
      const P = accessPolicy();
      if (P.twoFactorAll || (P.twoFactor === "admins" && holdsAdmin(a, id))) return true;
      const u = a.users.find((x) => x.id === id);
      if (!u || u.twoFactorRule === "exempt") return false;
      if (u.twoFactorRule === "required") return true;
      const t = today();
      const live = (until) => !until || until >= t;
      const asks = (rid) => !!(a.roles.find((r) => r.id === rid) || {}).twoFactorRequired;
      return u.roleIds.some((r) => asks(r) && live(u.roleUntil[r])) || a.groups.some((g) => g.memberIds.includes(id) && live(g.rolesUntil) && g.roleIds.some(asks));
    }
    // Кто получает роль: лично или через группу
    const holdersOf = (a, rid) => new Set([...a.users.filter((u) => u.roleIds.includes(rid)).map((u) => u.id), ...a.groups.filter((g) => g.roleIds.includes(rid)).flatMap((g) => g.memberIds)]);
    // Функция роли у человека: через действующую роль, личную или группы
    const managesUsers = (a, id) => hasFeat(a, id, "USERS_RIGHTS_SETUP");
    // Встроенный сервер права на камеру не считает: admin на камеру — администратор или DEVICES_SETUP
    const cameraAdmin = () => holdsAdmin(db.access, me) || hasFeat(db.access, me, "DEVICES_SETUP");
    function hasFeat(a, id, feat) {
      const t = today();
      const live = (until) => !until || until >= t;
      const has = (rid) => (a.roles.find((r) => r.id === rid) || { global: { feat: [] } }).global.feat.includes(feat);
      const u = a.users.find((x) => x.id === id);
      if (!u) return false;
      return u.roleIds.some((r) => has(r) && live(u.roleUntil[r])) || a.groups.some((g) => g.memberIds.includes(id) && live(g.rolesUntil) && g.roleIds.some(has));
    }
    // lockedUntil (0.46.0) — блокировку ведёт сервер, снимает POST /access/users/{id}/unlock; loginInvalid
    // и twoFactorEnabled (0.98.0) сервер считает при чтении
    const SERVER_USER = ["hasPassword", "passwordByAdmin", "lockedUntil", "builtin", "loginInvalid", "twoFactorEnabled"];
    const bare = (u) => { const c = clone(u); SERVER_USER.forEach((k) => delete c[k]); return c; };
    // Кто применяет: администратор — всё; управляющий — всё, кроме администратора, отказ на весь пакет.
    // Судится разница: строки, которых пакет не меняет, не проверяются
    function applierProblem(was, next, passwords, catalogPasswords, unkeyed) {
      // Своё требование 2FA (0.99.0) не меняет никто, и администратор тоже: иначе освободил бы себя сам.
      // Так же нельзя снять обязательную себе 2FA ролью, её сроком или группой
      const mine = (a) => (a.users.find((u) => u.id === me) || {}).twoFactorRule || null;
      if (was.users.some((u) => u.id === me) && next.users.some((u) => u.id === me) && mine(was) !== mine(next))
        return problem(403, "PERMISSION_DENIED", "Своё требование 2FA менять нельзя", { field: "twoFactorRule", params: { id: me } });
      // Администратор снимает обязательную себе 2FA (0.109.0): он и так меняет политику и роли.
      // Встроенного пользователя не удаляет и «Администратора» с него не снимает и он (0.109.0); остальным раньше — 403
      if (holdsAdmin(was, me)) return builtinUserProblem(was, next);
      if (twoFactorNeeded(was, me) && next.users.some((u) => u.id === me) && !twoFactorNeeded(next, me))
        return problem(403, "PERMISSION_DENIED", "Снять обязательную себе 2FA нельзя", { field: "twoFactorRequired", params: { id: me } });
      // Пароль каталога — учётные данные чужой системы: его задаёт только администратор, в каком бы пакете он ни пришёл
      if (catalogPasswords.size) return problem(403, "PERMISSION_DENIED", "Пароль каталога задаёт только администратор", { field: "password", params: { id: [...catalogPasswords][0] } });
      const byId = (list) => new Map(list.map((x) => [x.id, x]));
      const wu = byId(was.users), nu = byId(next.users), wg = byId(was.groups), ng = byId(next.groups), wr = byId(was.roles), nr = byId(next.roles);
      // Роль новых пользователей (0.92.0) — тоже назначение: роль администратора и роль, которая управляет правами, даёт
      // только администратор. Каталог с такой ролью другой человек не меняет совсем: сменил бы адрес — вошёл бы со своего сервера
      const strong = (a) => { const ids = new Set(a.roles.filter((r) => r.global.unr || r.global.feat.includes("USERS_RIGHTS_SETUP")).map((r) => r.id)); return (c) => !!c && (c.rolesForNewUsers || []).some((r) => ids.has(r)); };
      const wc = byId(was.catalogs), nc = byId(next.catalogs), strongWas = strong(was), strongNext = strong(next);
      // Список сервер чистит сам, когда роль удаляют: это не правка каталога
      const kept = (c) => (c && c.rolesForNewUsers ? Object.assign({}, c, { rolesForNewUsers: [...new Set(c.rolesForNewUsers)].filter((r) => nr.has(r)) }) : c || null);
      const risky = [...new Set([...wc.keys(), ...nc.keys()])].find((id) => (strongWas(wc.get(id)) || strongNext(nc.get(id))) && !sameJson(kept(wc.get(id)), nc.get(id) || null));
      if (risky) return problem(403, "PERMISSION_DENIED", "Каталог, который даёт новым пользователям роль администратора, меняет только администратор", { field: "rolesForNewUsers", params: { id: risky } });
      // Подключение и поиск каталога, через который входит администратор (0.96.0), меняет только администратор: иначе сменили бы адрес
      // и вошли под ним со своего сервера. Имя, расписание и роли новых пользователей — как раньше
      const entry = (c) => CATALOG_ENTRY.map((k) => c[k] || null);
      // Подключение и поиск любого каталога (0.109.0) — тоже только администратор: иначе в пакет с правкой пользователя клали бы
      // и адрес каталога. Новый каталог задаёт подключение, удаление его не меняет
      const reconnected = next.catalogs.find((c) => !wc.has(c.id) || !sameJson(entry(wc.get(c.id)), entry(c)));
      if (reconnected) return problem(403, "PERMISSION_DENIED", "Подключение и поиск каталога меняет только администратор", { field: "catalogs", params: { id: reconnected.id } });
      const adminVia = catalogUsersOn() && was.catalogs.find((c) => !(nc.has(c.id) && sameJson(entry(c), entry(nc.get(c.id)))) && was.users.some((u) => u.catalogId === c.id && holdsAdmin(was, u.id)));
      if (adminVia) return problem(403, "PERMISSION_DENIED", "Подключение каталога, через который входит администратор, меняет только администратор", { field: "catalogs", params: { id: adminVia.id } });
      // Удалить и записать снова без изменений — тоже правка, если стирает ключ 2FA: иначе её снял бы кто угодно
      const userChanged = (id) => passwords.has(id) || unkeyed.has(id) || !wu.has(id) || !nu.has(id) || !sameJson(bare(wu.get(id)), bare(nu.get(id)));
      const groupChanged = (id) => !wg.has(id) || !ng.has(id) || !sameJson(wg.get(id), ng.get(id));
      const roleChanged = (id) => !wr.has(id) || !nr.has(id) || !sameJson(wr.get(id), nr.get(id));
      // Свой пароль (0.109.0) меняет каждый, с текущим паролем (его проверка — раньше, 422): запись, где у себя изменился
      // только пароль (и снятый им признак смены), правкой прав не считается
      const pwdChange = db.reference.capabilities.features.includes("accessPasswordChange");
      const plainOf = (u) => { const c = bare(u); delete c.mustChangePassword; return c; };
      const ownPassword = (id) => pwdChange && id === me && passwords.has(id) && !unkeyed.has(id) && wu.has(id) && nu.has(id) && sameJson(plainOf(wu.get(id)), plainOf(nu.get(id)));
      const users = [...new Set([...wu.keys(), ...nu.keys()])].filter(userChanged).filter((id) => !ownPassword(id));
      const groups = [...new Set([...wg.keys(), ...ng.keys()])].filter(groupChanged);
      const roles = [...new Set([...wr.keys(), ...nr.keys()])].filter(roleChanged);
      if (!users.length && !groups.length && !roles.length && !sameJson(was.catalogs, next.catalogs)) return problem(403, "PERMISSION_DENIED", "Нет права менять права");
      if (!users.length && !groups.length && !roles.length) return null;
      if (!managesUsers(was, me)) return problem(403, "PERMISSION_DENIED", "Нет права менять права");
      // Уровень DEV (0.109.0): только права чужих ролей на папки и объекты (folderAccess, objectAccess)
      if (myRights().ur === "DEV") {
        const held = new Set(myRoleIds());
        const only = (id) => wr.has(id) && nr.has(id) && !held.has(id) && sameJson(Object.assign({}, wr.get(id), { folderAccess: null, objectAccess: null }), Object.assign({}, nr.get(id), { folderAccess: null, objectAccess: null }));
        const bad = users.length ? "users" : groups.length ? "groups" : !sameJson(was.catalogs, next.catalogs) ? "catalogs" : roles.find((id) => !only(id)) ? "roles" : null;
        if (bad) return problem(403, "PERMISSION_DENIED", "С уровнем DEV меняют только права чужих ролей на папки и объекты", { field: bad, params: { ur: "DEV" } });
      }
      const deny = () => problem(403, "PERMISSION_DENIED", "Менять администратора может только администратор");
      if (users.some((id) => holdsAdmin(was, id) || holdsAdmin(next, id))) return deny();
      const unr = new Set(next.roles.filter((r) => r.global.unr).map((r) => r.id));
      const hits = (g) => !!g && g.roleIds.some((r) => unr.has(r));
      if (groups.some((id) => hits(wg.get(id)) || hits(ng.get(id)))) return deny();
      const mgr = (r) => !!r && r.global.feat.includes("USERS_RIGHTS_SETUP");
      if (roles.some((id) => mgr(wr.get(id)) !== mgr(nr.get(id)))) return deny();
      // Требование 2FA роли, которую держит администратор, меняет только администратор (0.99.0)
      const asks = (r) => !!r && !!r.twoFactorRequired;
      const adminHolds = (id) => [was, next].some((a) => [...holdersOf(a, id)].some((u) => holdsAdmin(was, u) || holdsAdmin(next, u)));
      if (roles.some((id) => asks(wr.get(id)) !== asks(nr.get(id)) && adminHolds(id))) return deny();
      return builtinUserProblem(was, next);
    }
    // Встроенный пользователь (0.109.0): не удаляется, «Администратор» с него не снимается — 409 BUILTIN, как у встроенной роли
    function builtinUserProblem(was, next) {
      const u = was.users.find((x) => x.builtin);
      if (!u) return null;
      if (!next.users.some((x) => x.id === u.id)) return problem(409, "BUILTIN", "Встроенного пользователя удалить нельзя", { params: { id: u.id } });
      if (holdsAdmin(was, u.id) && !holdsAdmin(next, u.id)) return problem(409, "BUILTIN", "Со встроенного пользователя роль «Администратор» не снимают", { field: "roleIds", params: { id: u.id } });
      return null;
    }
    // «Администратора» не назначить тому, чей последний пароль задал не он сам и не администратор
    function passwordProblem(was, next, passwords) {
      const u = next.users.find((x) => x.passwordByAdmin === false && !passwords.has(x.id) && holdsAdmin(next, x.id) && !holdsAdmin(was, x.id));
      return u ? problem(409, "PASSWORD_NOT_ADMIN", "Пароль пользователя задал не администратор: сначала смените его", { field: "roleIds", params: { id: u.id } }) : null;
    }
    function policyProblem(u, pwd) {
      const P = db.reference.access.passwordPolicy;
      const bad = pwd.length < P.minLength || (P.letter && !/\p{L}/u.test(pwd)) || (P.digit && !/\d/.test(pwd)) || (P.notLogin && pwd.toLowerCase().includes(u.login.toLowerCase()));
      return bad ? problem(422, "PASSWORD_POLICY", "Пароль не подходит по политике", { field: "password", params: { id: u.id } }) : null;
    }
    /* Политика паролей и входа (0.46.0, GET/PATCH /access/policy): одна на систему, как пользователи. Набора с ней нет —
       она собирается из reference.access.passwordPolicy и sec.pwdage опций, прочее — умолчания контракта: прежнее поведение.
       Справочник её только показывает: правка политики переписывает reference.access.passwordPolicy, проверка пароля читает его.
       Вход (0.100.0) читает из неё lockAfterFails, lockMinutes и rememberMe; адреса клиентов и один вход стенд только хранит */
    const POLICY_DEFAULTS = { pwdHistory: 0, pwdage: 0, lockAfterFails: 0, lockMinutes: 30, singleLogon: false, rememberMe: true, twoFactor: "off", twoFactorAll: false, clientIpAllow: [],
      loginMinLength: 0, loginMinDigits: 0, loginNotRoleName: false, integrityAction: "warnAdmins" };
    function accessPolicy() {
      if (db.accessPolicy) return db.accessPolicy;
      const P = db.reference.access.passwordPolicy || {};
      const age = ((db.settings || {}).values || {})["sec.pwdage"];
      const complexity = P.letter && P.digit && P.notLogin ? "userAndPassword" : P.letter && P.digit ? "password" : "none";
      db.accessPolicy = Object.assign({ version: newVersion() }, clone(POLICY_DEFAULTS), { pwdMinLength: P.minLength == null ? 8 : P.minLength, pwdComplexity: complexity },
        Number.isInteger(age) && age >= 0 ? { pwdage: age } : {});
      return db.accessPolicy;
    }
    // Пароли пользователей для проверки повтора (pwdHistory): только в памяти стенда, новые первыми. Бэкенд хранит хеши
    let pwdUsed = new Map();
    // Логин нового пользователя против требований политики: причина отказа или null. По умолчанию требований нет
    function loginReason(login, roles) {
      const P = accessPolicy(), s = String(login || "");
      if (P.loginMinLength && s.length < P.loginMinLength) return "length";
      if (P.loginMinDigits && (s.match(/\d/g) || []).length < P.loginMinDigits) return "digits";
      if (P.loginNotRoleName && roles.some((r) => lower(r.name) === lower(s))) return "roleName";
      return null;
    }
    // Почту видят администратор и управляющий, остальные — только свою. Логин пользователя каталога, который не отвечает
    // требованиям политики, — признак loginInvalid, а не отказ: консоль этот логин не выбирает
    // Ключи доступа: ключи удалённых пользователей уходят; state считает сервер
    function keysLive() {
      const ids = new Set(db.access.users.map((u) => u.id));
      if (db.accessKeys.some((k) => !ids.has(k.userId))) db.accessKeys = db.accessKeys.filter((k) => ids.has(k.userId));
      return db.accessKeys;
    }
    function keyView(k) {
      const u = db.access.users.find((x) => x.id === k.userId) || {};
      const t = now();
      const off = !u.enabled || (u.expiresDate && Date.parse(u.expiresDate) <= t);
      const state = off ? "userDisabled" : k.expiresAt && Date.parse(k.expiresAt) <= t ? "expired" : "active";
      const { secretHash, ...rest } = k;
      return Object.assign(clone(rest), { state });
    }
    /* 2FA (0.98.0): действует сразу, мимо POST /access/apply. Кто меняет: администратор — всех, управляющий — всех, кроме
       администратора, остальные — только себя. Отказ — на весь список: не меняется никто */
    const twoFactorOn = () => caps().operations.includes("enableTwoFactor");
    function twoFactorRefused(ids) {
      const a = db.access, admin = holdsAdmin(a, me);
      // Уровень DEV чужую 2FA не меняет (0.109.0)
      const alien = admin || (managesUsers(a, me) && myRights().ur !== "DEV") ? undefined : ids.find((id) => id !== me);
      if (alien !== undefined) return problem(403, "PERMISSION_DENIED", "Менять 2FA другого пользователя может администратор или тот, кто управляет пользователями", { params: { id: alien } });
      const strong = admin ? undefined : ids.find((id) => holdsAdmin(a, id));
      return strong === undefined ? null : problem(403, "PERMISSION_DENIED", "Менять администратора может только администратор", { params: { id: strong } });
    }
    // change(запись списка) → итог; ok — ключ уже записан или удалён. Повтор пользователя — отказ: иначе одним запросом перебирали бы коды
    function twoFactorChange(list, text, change) {
      const a = db.access, ids = list.map((x) => x.userId);
      const twice = ids.findIndex((id, i) => ids.indexOf(id) !== i);
      if (twice >= 0) return problem(422, "VALIDATION_FAILED", "Пользователь в списке повторяется", { field: `assignments/${twice}/userId`, params: { reason: "duplicate" } });
      const bad = twoFactorRefused(ids);
      if (bad) return bad;
      const changed = [], failed = [];
      const results = list.map((x) => {
        const u = a.users.find((y) => y.id === x.userId);
        const result = u ? change(x) : "userNotFound";
        if (result === "ok") changed.push(u);
        else failed.push(`${u ? u.login : x.userId} — ${result}`);
        return { userId: x.userId, result };
      });
      if (changed.length) {
        const at = iso(now()), actor = myLogin();
        a.history.unshift(...changed.map((u) => ({ id: uuid("history"), at, actor, text: `${text} ${u.login}`, userId: u.id })));
        bump(a);
        send("entity.changed", { kind: "access", version: a.version });
      }
      // about — что назвать в журнале аудита: кого изменили и кому не удалось, без кода и ключа; в ответ не идёт
      const about = [changed.map((u) => u.name).join(", "), failed.length ? `не удалось: ${failed.join(", ")}` : ""].filter(Boolean).join("; ");
      return { status: 200, body: { results }, headers: { ETag: etag(a) }, about };
    }
    // Выданные ключи (0.109.0): ключ включают только тот, что выдал POST /access/two-factor/secret этому пользователю,
    // пока не прошёл срок; включили — ключ больше не выдан
    const TWO_FACTOR_ISSUED_SEC = 900;
    function twoFactorEnable(x) {
      if (twoFactorKeys.has(x.userId)) return "alreadyEnabled";
      const issued = twoFactorIssued.get(x.secret);
      const key = unbase32(x.secret);
      if (!key || !issued || issued.userId !== x.userId || issued.until < now()) return "failed";
      // Себе — только с кодом (0.109.0): иначе включили бы ключ, которого нет в приложении
      if (x.code === undefined && x.userId === me) return "wrongCode";
      if (x.code !== undefined && !totpFits(key, x.code, now())) return "wrongCode";
      twoFactorKeys.set(x.userId, x.secret);
      twoFactorIssued.delete(x.secret);
      return "ok";
    }
    function twoFactorDisable(x) {
      const secret = twoFactorKeys.get(x.userId);
      if (!secret) return "notEnabled";
      const free = holdsAdmin(db.access, me) || (managesUsers(db.access, me) && myRights().ur !== "DEV");
      if (!free && !(x.code !== undefined && totpFits(unbase32(secret), x.code, now()))) return "wrongCode";
      twoFactorKeys.delete(x.userId);
      return "ok";
    }
    function accessView() {
      const a = clone(db.access);
      if (!holdsAdmin(a, me) && !managesUsers(a, me)) a.users.forEach((u) => { if (u.id !== me) u.email = ""; });
      a.users.forEach((u) => { if (u.catalogId && loginReason(u.login, a.roles)) u.loginInvalid = true; });
      if (twoFactorOn()) a.users.forEach((u) => (u.twoFactorEnabled = twoFactorKeys.has(u.id)));
      return a;
    }
    // Снимок: версия, роли без списка объектов, каталоги. Люди, группы, история и объекты роли — своими перечнями
    function accessSnapshot() {
      const a = clone(db.access);
      ["users", "groups", "history", "cellHistory"].forEach((k) => delete a[k]);
      a.roles = a.roles.map(({ objectAccess, ...r }) => Object.assign(r, { objectAccessCount: Object.keys(objectAccess || {}).length }, (a.spread || {})[r.id] ? { spread: a.spread[r.id] } : {}));
      delete a.spread;
      const failed = failedObjects();
      if (failed.length) a.failedObjects = clone(failed);
      else delete a.failedObjects;
      return a;
    }
    // С 0.94.0. Сервер объекта прав: сам сервер, сервер видеостены (vw:<uid>) или сервер объекта либо тех, под кем он стоит.
    // У плагина и правила (plug:, macro:) сервера нет
    function serverOfRight(objectId) {
      const seen = new Set();
      for (let u = store.get(objectId.replace(/^vw:/, "")); u && !seen.has(u.uid); u = u.parentId == null ? null : store.get(u.parentId)) {
        if (kinds.profileOf(u.kind, "vms.server/1")) return u;
        const s = store.get(serverOfUnit(u));
        if (s) return s;
        seen.add(u.uid);
      }
      return null;
    }
    // Почему права на объект не дошли до его сервера; null — дошли. Отказ без потери связи задаёт стенд: stand.refuseObjects {objectId: код}
    function rightRefusal(objectId) {
      const s = serverOfRight(objectId);
      if (s && s.status && s.status.link === "offline") return "SERVER_OFFLINE";
      return (db.stand.refuseObjects || {})[objectId] || null;
    }
    // Что ещё не дошло. Связь появилась — сервер получил права сам; роли или объекта не стало — доставлять нечего
    function failedObjects() {
      const was = db.access.failedObjects || [];
      const there = (id) => /^plug:/.test(id) || (id.startsWith("macro:") && db.rules.some((r) => `macro:${r.id}` === id)) || !!store.get(id.replace(/^vw:/, ""));
      const left = was.filter((x) => db.access.roles.some((r) => r.id === x.roleId) && there(x.objectId) && rightRefusal(x.objectId));
      if (left.length !== was.length) db.access.failedObjects = left;
      return left;
    }
    // Запись одна и остаётся; здесь — объекты, чей сервер её не принял. Пары {roleId, objectId} — из changes и retryObjects
    function deliverObjects(pairs) {
      const key = (x) => JSON.stringify([x.roleId, x.objectId]);
      const asked = new Map(pairs.map((x) => [key(x), x]));
      const at = iso(now());
      const out = [...asked.values()].flatMap(({ roleId, objectId }) => {
        const code = rightRefusal(objectId);
        return code && db.access.roles.some((r) => r.id === roleId) ? [{ roleId, objectId, code, at }] : [];
      });
      db.access.failedObjects = failedObjects().filter((x) => !asked.has(key(x))).concat(out);
      return out;
    }
    // Кластер — начало имени сервера. Записи кластера в контракте нет
    const clusterOf = (s) => (s.name.includes("/") ? s.name.slice(0, s.name.indexOf("/")) : null);
    const clusterNames = () => [...new Set(db.servers.filter((s) => s.allocated).map(clusterOf).filter(Boolean))];
    // Копия записи — это кластер: на кластер один приёмник, склеивать молча нельзя. Сервер без кластера — сам себе кластер
    function copiesProblem(main, ids) {
      const seen = new Set([clusterOf(main) || main.id]);
      if (new Set(ids).size !== ids.length) return "Сервер в копиях повторяется";
      for (const id of ids) {
        const s = byId("servers", id);
        if (!s || !s.allocated) return "Нет такого сервера";
        const key = clusterOf(s) || s.id;
        if (seen.has(key)) return "В копиях уже есть этот кластер";
        seen.add(key);
      }
      return null;
    }
    // Роль, у которой поменялись права: они расходятся по кластерам, имя и назначения пишутся одной записью
    function rolesTouched(a, next) {
      const part = (r) => JSON.stringify([r.global, r.folderAccess, r.objectAccess]);
      return next.roles.filter((r) => { const was = a.roles.find((x) => x.id === r.id); return !was || part(was) !== part(r); }).map((r) => r.id);
    }
    // Групповая операция по кластерам: отказ одного не откатывает прочие, расхождение остаётся видно у роли.
    // Отказ задаёт стенд: stand.refuseClusters
    function roleSpread(roleIds, again) {
      const refuse = db.stand.refuseClusters || [];
      db.access.spread = db.access.spread || {};
      const out = [];
      const stamp = iso(now());
      const mark = (roleId, cluster) => {
        const list = (db.access.spread[roleId] = (db.access.spread[roleId] || []).filter((x) => x.cluster !== cluster));
        if (!refuse.includes(cluster)) return;
        list.push({ cluster, state: "refused", at: stamp });
        const srv = db.servers.find((s) => clusterOf(s) === cluster);
        out.push(Object.assign({ cluster, roleId, code: "SERVER_OFFLINE" }, srv ? { serverId: srv.id } : {}));
        const role = db.access.roles.find((r) => r.id === roleId);
        db.access.history.unshift({ id: uuid("history"), at: stamp, actor: "система", text: `права роли «${role.name}» на кластере ${cluster} не применены`, roleId });
      };
      roleIds.forEach((id) => clusterNames().forEach((c) => mark(id, c)));
      Object.keys(db.access.spread).forEach((id) => (db.access.spread[id] || []).map((x) => x.cluster).filter((c) => again.includes(c)).forEach((c) => mark(id, c)));
      Object.keys(db.access.spread).forEach((id) => { if (!db.access.spread[id].length) delete db.access.spread[id]; });
      return out;
    }
    // Поля каталога, которые появились в 0.92.0 (возможность accessCatalogSearch)
    const CATALOG_SEARCH = ["searchMode", "groupFilter", "dnAttr", "rolesForNewUsers"];

    /* Люди каталога (0.96.0, возможность accessCatalogUsers): список людей, связь пользователя с записью каталога,
       синхронизация, которая создаёт и удаляет пользователей. Настоящего каталога у стенда нет: людей задаёт набор —
       stand.ldapUsers {id каталога: [{login, name, dn, groups: [dn группы]}]}, ошибки чтения — stand.ldapErrors
       {id каталога: [{source, reason}]}. Каталог без своих людей в наборе отдаёт тех, кто из него уже в системе, и логины групп */
    // Чем каталог решает, кто входит
    const CATALOG_ENTRY = ["host", "port", "ssl", "bindDn", "baseDn", "searchMode", "filter", "groupFilter", "loginAttr", "dnAttr"];
    const CATALOG_SCHEDULE = ["enabled", "periodMinutes", "serverId"];
    const CATALOG_CHANGES_MAX = 200;
    const CATALOG_FAILED = { host: "сервер каталога не отвечает", tls: "защита соединения не подходит", credentials: "каталог не принял учётную запись", baseDn: "в каталоге нет записи baseDn",
      timeout: "каталог не ответил вовремя", partial: "каталог ответил не полностью" };
    const catalogUsersOn = () => db.reference.capabilities.features.includes("accessCatalogUsers");
    const linkOf = (u) => u.ldapLink || { login: u.login, dn: "" };
    // Почему подключение не удалось бы: по введённым данным, чтобы показать каждую причину
    const catalogReason = (c) =>
      /\.invalid$/i.test(c.host.trim()) ? "host"
        : (c.port === 636 && !c.ssl) || (c.port === 389 && c.ssl) ? "tls"
        : /wrong/i.test(c.password || "") ? "credentials"
        : !/(^|,)\s*(dc|o)\s*=/i.test(c.baseDn) ? "baseDn" : null;
    function catalogRead(c) {
      const stand = db.stand || {};
      const reason = catalogReason(c);
      if (reason) return { people: [], errors: ["users", "groups"].map((source) => ({ source, reason })) };
      const errors = clone((stand.ldapErrors || {})[c.id] || []);
      const given = (stand.ldapUsers || {})[c.id];
      if (given) return { people: given, errors, given: true };
      const people = new Map();
      const put = (login, name, dn) => {
        const k = lower(login);
        if (!people.has(k)) people.set(k, { login, name, dn: dn || `CN=${login},${c.baseDn}`, groups: [] });
        return people.get(k);
      };
      db.access.users.filter((u) => u.catalogId === c.id).forEach((u) => put(linkOf(u).login, u.name, linkOf(u).dn));
      (c.entries.length ? c.entries : stand.ldapEntries || []).forEach((e) => e.logins.forEach((x) => put(x, x).groups.push(e.dn)));
      return { people: [...people.values()], errors };
    }
    // Входит с паролем каталога: прежний пароль системы больше не действует
    function byCatalog(u) {
      u.hasPassword = false;
      delete u.passwordByAdmin;
      delete u.mustChangePassword;
      pwdUsed.delete(u.id);
    }
    // Запись каталога у пользователя: сначала по DN, потом по логину — запись могли перенести
    function catalogIndex(people) {
      const byDn = new Map(people.map((p) => [lower(p.dn), p])), byLogin = new Map(people.map((p) => [lower(p.login), p]));
      return (u) => { const l = linkOf(u); return (l.dn && byDn.get(lower(l.dn))) || byLogin.get(lower(l.login)) || null; };
    }
    // Синхронизация каталога целиком. by — кто запустил; null — по расписанию. Каталог с ошибкой или пустой никого не меняет
    function syncPeople(c, by, at) {
      const a = db.access, { people, errors, given } = catalogRead(c);
      const out = { at, outcome: "done", errors, added: 0, updated: 0, removed: 0, kept: 0, skipped: 0, changes: [] };
      if (errors.length || !people.length) return Object.assign(out, { outcome: "failed" });
      const row = (change, login, name, more) => {
        out[change]++;
        if (out.changes.length < CATALOG_CHANGES_MAX) out.changes.push(Object.assign({ change, login, name }, more));
      };
      const find = catalogIndex(people), claimed = new Set(), gone = [];
      for (const u of a.users.filter((x) => x.catalogId === c.id)) {
        const p = find(u);
        if (!p) { gone.push(u); continue; }
        if (claimed.has(p)) continue;
        claimed.add(p);
        const was = u.ldapLink;
        u.ldapLink = { login: p.login, dn: p.dn };
        if (!was) byCatalog(u);
        if (was && !sameJson(was, u.ldapLink)) row("updated", u.login, u.name, { userId: u.id });
      }
      for (const u of gone) {
        const rest = Object.assign({}, a, { users: a.users.filter((x) => x.id !== u.id) });
        const reason = u.id === by || u.id === me ? "self" : u.builtin ? "builtin" : !provenAdmins(rest).length && provenAdmins(a).some((x) => x.id === u.id) ? "lastAdmin" : null;
        if (reason) { row("kept", u.login, u.name, { userId: u.id, reason }); continue; }
        a.users = rest.users;
        a.groups.forEach((g) => (g.memberIds = g.memberIds.filter((id) => id !== u.id)));
        pwdUsed.delete(u.id);
        twoFactorKeys.delete(u.id);
        row("removed", u.login, u.name, { userId: u.id });
      }
      const linked = a.groups.filter((g) => g.source && g.source.catalogId === c.id);
      const groupsOf = (p) => linked.filter((g) => (p.groups || []).some((dn) => lower(dn) === lower(g.source.dn)));
      const logins = new Set(a.users.map((u) => lower(u.login)));
      for (const p of people) {
        if (claimed.has(p) || !(c.importOthers || groupsOf(p).length)) continue;
        if (logins.has(lower(p.login))) { row("skipped", p.login, p.name); continue; }
        logins.add(lower(p.login));
        const first = groupsOf(p)[0];
        const u = Object.assign({ id: uuid("user"), login: p.login, name: p.name, email: "", enabled: true, roleIds: c.searchMode && c.searchMode !== "groups" ? clone(c.rolesForNewUsers || []) : [], roleUntil: {},
          lastLoginDate: null, expiresDate: null, createdDate: today(), webSessions: 0, mobileSessions: 0, catalogId: c.id, ldapLink: { login: p.login, dn: p.dn }, hasPassword: false }, first ? { syncedGroupId: first.id } : {});
        a.users.push(u);
        row("added", u.login, u.name, { userId: u.id });
      }
      a.users.filter((u) => u.catalogId === c.id).forEach((u) => { const p = find(u); if (p) groupsOf(p).forEach((g) => g.memberIds.includes(u.id) || g.memberIds.push(u.id)); });
      if (given) c.entries.forEach((e) => (e.logins = people.filter((p) => (p.groups || []).some((dn) => lower(dn) === lower(e.dn))).map((p) => p.login)));
      if (out.added + out.updated + out.removed) {
        const actor = (a.users.find((u) => u.id === by) || {}).login || "система";
        a.history.unshift({ id: uuid("history"), at, actor, text: `синхронизация каталога «${c.name}»: добавлено ${out.added}, обновлено ${out.updated}, удалено ${out.removed}` });
        const removed = out.changes.filter((x) => x.change === "removed").map((x) => x.login);
        if (removed.length) a.history.unshift({ id: uuid("history"), at, actor, text: `каталог «${c.name}»: в нём больше нет пользователей, они удалены: ${removed.join(", ")}` });
      }
      return out;
    }
    // Сейчас ли каталог синхронизируют сами: период задан и не выключен. Расписание по дням стенд, как и раньше, сам не запускает
    const syncByPeriod = (c) => catalogUsersOn() && !!c.schedule.periodMinutes && c.schedule.enabled !== false;
    // Ближайшая синхронизация по новым полям расписания
    function nextSync(c) {
      const { enabled, periodMinutes, every, at, days, tz } = c.schedule;
      if (enabled === false) return null;
      if (periodMinutes) return iso(now() + periodMinutes * 60000);
      const clockOf = (ms) => Date.parse(new Date(ms).toLocaleString("sv-SE", { timeZone: tz }).replace(" ", "T") + "Z");
      for (let i = 0; i <= 7; i++) {
        const day = new Date(clockOf(now() + i * 864e5)).toISOString().slice(0, 10), local = Date.parse(`${day}T${at}:00Z`);
        const ms = local - (clockOf(local) - local);
        if ((every === "day" || days.includes(new Date(local).getUTCDay() || 7)) && ms > now()) return iso(ms);
      }
      return null;
    }
    function startSync(c, groupId, by) {
      const groups = db.access.groups.filter((g) => g.source && g.source.catalogId === c.id && (!groupId || g.id === groupId));
      audNote("ldap.sync.start", `каталог «${c.name}»`, { node: audCatalogNode(c), fields: Object.assign({ catalogId: c.id }, groupId ? { groupId } : {}) });
      syncing.set(c.id, { at: now() + SYNC_MS, groupId, by, audit: aud ? { id: aud.id, actor: aud.actor, ip: aud.ip, role: aud.role } : null, status: c.status, groups: new Map(groups.map((g) => [g.id, g.source.status])) });
      if (!groupId) c.status = "run";
      groups.forEach((g) => (g.source.status = "run"));
      bump(db.access);
      send("entity.changed", { kind: "access", version: db.access.version });
    }
    // Что в черновике не так с новыми полями людей каталога
    function catalogUsersProblem(a, next) {
      const wasUsers = new Map(a.users.map((u) => [u.id, u])), wasCatalogs = new Map(a.catalogs.map((c) => [c.id, c]));
      // Связь решает, под чьим паролем человек входит: её задаёт и снимает только администратор. Отказ — раньше остальных
      if (!holdsAdmin(a, me)) {
        const relinked = next.users.find((u) => !sameJson(u.ldapLink || null, (wasUsers.get(u.id) || {}).ldapLink || null));
        if (relinked) return problem(403, "PERMISSION_DENIED", "Связь пользователя с каталогом меняет только администратор", { field: "ldapLink", params: { id: relinked.id } });
      }
      const changed = next.users.filter((u) => u.ldapLink && !(sameJson(u.ldapLink, (wasUsers.get(u.id) || {}).ldapLink || null) && u.catalogId === wasUsers.get(u.id).catalogId));
      if (!catalogUsersOn()) {
        const no = (field, id) => problem(422, "NOT_SUPPORTED", "Система этого не поддерживает: люди каталога", { field, params: { id } });
        if (changed.length) return no("ldapLink", changed[0].id);
        for (const c of next.catalogs) {
          const was = (wasCatalogs.get(c.id) || {}).schedule || {}, usual = { enabled: true, periodMinutes: null, serverId: null };
          const k = CATALOG_SCHEDULE.find((x) => (c.schedule[x] === undefined ? usual[x] : c.schedule[x]) !== (was[x] === undefined ? usual[x] : was[x]));
          if (k) return no(`schedule.${k}`, c.id);
        }
        return null;
      }
      const taken = new Map();
      // Пришёл в каталог, а связь не названа: его запись — с тем же логином, и она тоже может быть занята
      const joined = next.users.filter((u) => u.catalogId && !u.ldapLink && (wasUsers.get(u.id) || {}).catalogId !== u.catalogId);
      const asked = new Set([...changed, ...joined]);
      if (asked.size) next.users.filter((u) => u.catalogId && !asked.has(u)).forEach((u) => { const l = linkOf(u); taken.set(`${u.catalogId} login ${lower(l.login)}`, u.id); if (l.dn) taken.set(`${u.catalogId} dn ${lower(l.dn)}`, u.id); });
      for (const u of asked) {
        const bad = (status, code, text, more) => problem(status, code, text, { field: "ldapLink", params: Object.assign({ id: u.id }, more) });
        if (!u.catalogId) return bad(422, "VALIDATION_FAILED", "Связь с каталогом — только вместе с catalogId");
        if (u.ldapLink && u.id === me) return bad(409, "SELF_LOCKOUT", "Себя с каталогом не связывают: вы можете потерять вход");
        if (u.ldapLink && u.builtin) return bad(409, "BUILTIN", "Встроенного пользователя с каталогом не связывают");
        const link = linkOf(u);
        const keys = [`${u.catalogId} login ${lower(link.login)}`].concat(link.dn ? `${u.catalogId} dn ${lower(link.dn)}` : []);
        const other = keys.map((k) => taken.get(k)).find(Boolean);
        if (other) return bad(409, "LOGIN_TAKEN", "Эта запись каталога уже связана с другим пользователем", { value: link.login, userId: other });
        keys.forEach((k) => taken.set(k, u.id));
      }
      for (const c of next.catalogs) {
        const id = c.schedule.serverId;
        if (!id || id === ((wasCatalogs.get(c.id) || {}).schedule || {}).serverId) continue;
        const s = store.get(id);
        if (!s || !kinds.profileOf(s.kind, "vms.server/1")) return problem(422, "VALIDATION_FAILED", "Ссылка никуда не ведёт: schedule.serverId", { field: "schedule.serverId", params: { id: c.id } });
      }
      return null;
    }
    // Изменения поверх нынешнего: всё, чего нет в changes, остаётся как есть
    function accessNext(a, changes) {
      const next = { roles: clone(a.roles), users: clone(a.users), groups: clone(a.groups), catalogs: clone(a.catalogs) };
      for (const c of changes) {
        if (c.kind === "roleObject") {
          const role = next.roles.find((r) => r.id === c.id);
          if (!role) return problem(422, "VALIDATION_FAILED", "Роли нет", { field: "changes" });
          role.objectAccess = role.objectAccess || {};
          if (c.op === "delete" || c.value.levels === null) delete role.objectAccess[c.value.objectId];
          else role.objectAccess[c.value.objectId] = clone(c.value.levels);
          continue;
        }
        const table = { role: "roles", user: "users", group: "groups", catalog: "catalogs" }[c.kind];
        const i = next[table].findIndex((r) => r.id === c.id);
        if (c.op === "delete") {
          if (i >= 0) next[table].splice(i, 1);
          continue;
        }
        const value = clone(c.value);
        if (c.kind === "role") {
          delete value.objectAccessCount;
          value.objectAccess = i >= 0 ? next.roles[i].objectAccess : {};
          // С 0.89.0: клиент, который не знает scheduleId, не снимает расписание входа — иначе роль открылась бы в любое время
          // Прежнее значение — из записи до пакета: роль могли удалить и записать снова в одном пакете
          const was = value.scheduleId === undefined && (i >= 0 ? next.roles[i] : a.roles.find((r) => r.id === c.id));
          if (was && was.scheduleId) value.scheduleId = was.scheduleId;
          // С 0.99.0: клиент, который не знает twoFactorRequired, требование 2FA не снимает; снимает false
          const had = i >= 0 ? next.roles[i] : a.roles.find((r) => r.id === c.id);
          if (value.twoFactorRequired === undefined && had && had.twoFactorRequired) value.twoFactorRequired = true;
          if (!value.twoFactorRequired) delete value.twoFactorRequired;
        }
        if (c.kind === "catalog") {
          // С 0.92.0: клиент, который не знает новых полей, их не стирает
          const was = i >= 0 ? next.catalogs[i] : a.catalogs.find((x) => x.id === c.id);
          if (was) CATALOG_SEARCH.forEach((k) => { if (value[k] === undefined && was[k] !== undefined) value[k] = clone(was[k]); });
          // С 0.96.0 — так же поля расписания; null снимает значение
          CATALOG_SCHEDULE.forEach((k) => {
            if (value.schedule[k] === undefined && was && was.schedule[k] !== undefined) value.schedule[k] = was.schedule[k];
            if (value.schedule[k] === null) delete value.schedule[k];
          });
        }
        if (c.kind === "user") {
          // С 0.96.0: клиент, который не знает ldapLink, связь с записью того же каталога не снимает
          const was = i >= 0 ? next.users[i] : a.users.find((x) => x.id === c.id);
          if (value.ldapLink === undefined && was && was.ldapLink && was.catalogId === value.catalogId) value.ldapLink = clone(was.ldapLink);
          // Такой клиент удаляет каталог, а людей оставляет: вернул прочитанную связь вместе с catalogId: null — связи больше нет
          if (!value.catalogId && was && was.catalogId && sameJson(value.ldapLink, was.ldapLink)) delete value.ldapLink;
          if (value.ldapLink == null) delete value.ldapLink;
          // С 0.99.0: клиент, который не знает twoFactorRule, требование не снимает; снимает null
          if (value.twoFactorRule === undefined && was && was.twoFactorRule) value.twoFactorRule = was.twoFactorRule;
          if (value.twoFactorRule == null) delete value.twoFactorRule;
        }
        if (i >= 0) next[table][i] = value;
        else next[table].push(value);
      }
      return next;
    }
    function accessProblem(a) {
      const dup = (list, key, code, what) => {
        const seen = new Set();
        for (const x of list) {
          const k = lower(x[key]);
          if (!k) return problem(422, "NAME_REQUIRED", `Пустое имя: ${what}`, { field: key });
          if (seen.has(k)) return problem(409, code, `${what} «${x[key]}» повторяется`, { field: key, params: { value: x[key] } });
          seen.add(k);
        }
        return null;
      };
      const bad =
        dup(a.roles, "name", "NAME_TAKEN", "Роль") || dup(a.users, "login", "LOGIN_TAKEN", "Логин") || dup(a.groups, "name", "NAME_TAKEN", "Группа") || dup(a.catalogs, "name", "NAME_TAKEN", "Каталог");
      if (bad) return bad;
      const ids = (list) => new Set(list.map((x) => x.id));
      const roles = ids(a.roles), users = ids(a.users), groups = ids(a.groups), cats = ids(a.catalogs);
      const all = [...roles, ...users, ...groups, ...cats];
      if (new Set(all).size !== all.length) return problem(422, "VALIDATION_FAILED", "id повторяются", { field: "id" });
      const miss = (cond, what) => (cond ? null : problem(422, "VALIDATION_FAILED", `Ссылка никуда не ведёт: ${what}`, { field: what }));
      for (const r of a.roles) {
        const e = miss(!r.supervision.roleId || roles.has(r.supervision.roleId), "supervision.roleId");
        if (e) return e;
      }
      for (const u of a.users) {
        const e =
          miss(u.roleIds.every((x) => roles.has(x)) && Object.keys(u.roleUntil).every((x) => roles.has(x)), "roleIds") ||
          miss(!u.catalogId || cats.has(u.catalogId), "catalogId") ||
          miss(!u.syncedGroupId || groups.has(u.syncedGroupId), "syncedGroupId");
        if (e) return e;
      }
      for (const g of a.groups) {
        const e = miss(g.roleIds.every((x) => roles.has(x)), "groups.roleIds") || miss(g.memberIds.every((x) => users.has(x)), "memberIds") || miss(!g.source || cats.has(g.source.catalogId), "source.catalogId");
        if (e) return e;
      }
      for (const c of a.catalogs) {
        const e = miss((c.rolesForNewUsers || []).every((x) => roles.has(x)), "rolesForNewUsers");
        if (e) return e;
      }
      const part = builtinProblem(a) || accessPartProblem(a);
      if (part) return part;
      // Защита от самоблокировки: бессрочный администратор остаётся, текущий свой доступ и вход не теряет
      if (!provenAdmins(a).length) return problem(409, "SELF_LOCKOUT", "Не останется ни одного включённого бессрочного администратора");
      const self = a.users.find((u) => u.id === me);
      if (!self || !self.enabled) return problem(409, "SELF_LOCKOUT", "Вы потеряете вход");
      if (admins(db.access).some((u) => u.id === me) && !admins(a).some((u) => u.id === me)) return problem(409, "SELF_LOCKOUT", "Вы перестанете быть администратором");
      return null;
    }

    /* ===== Поиск устройств в сети ===== */

    // Находка — раз в 140 мс по часам сервера: столько, сколько в макете
    const DISCOVERY_STEP_MS = 140;
    let searches = new Map();
    const wasRemoved = new Set();
    function discoveryOf(domainId) {
      let d = db.discovery.find((x) => x.domainId === domainId);
      if (!d) db.discovery.push((d = { domainId, state: "idle", progress: 0, startedAt: null, finishedAt: null, candidateIds: [] }));
      return d;
    }
    // С 0.36.0 находка называет сервер, который её видит (serverId): сервер поиска, иначе первый сервер области из serverIds сети стенда
    function candidate(id, serverId, domainId) {
      const c = clone(db.network.find((x) => x.id === id));
      const seen = c.serverIds;
      delete c.domainIds;
      delete c.serverIds;
      if (serverId && (!Array.isArray(seen) || seen.includes(serverId))) c.serverId = serverId;
      else if (Array.isArray(seen) && domainId) {
        const own = seen.find((sid) => (byId("servers", sid) || {}).domainId === domainId);
        if (own) c.serverId = own;
      }
      return c;
    }
    // Что видит в сети поиск области (с 0.36.0): сервер — только его сеть (нет serverIds — сеть всех серверов области), категория — нет поля — ip
    const discoverySees = (c, domainId, serverId, category) =>
      c.domainIds.includes(domainId) && (c.category || "ip") === category && (!serverId || !Array.isArray(c.serverIds) || c.serverIds.includes(serverId));
    // С 0.30.0 ответ поиска называет предел адресов одного поиска (ipScanMax): число стенда (stand.ipScanMax)
    function discoveryView(domainId) {
      const d = db.discovery.find((x) => x.domainId === domainId);
      const ipScanMax = db.stand.ipScanMax;
      if (!d) return { domainId, state: "idle", progress: 0, startedAt: null, finishedAt: null, candidates: [], ipScanMax };
      const where = d.serverId === undefined ? {} : { serverId: d.serverId || null };
      if (d.category) where.category = d.category;
      return Object.assign({ domainId, state: d.state, progress: d.progress, startedAt: d.startedAt || null, finishedAt: d.finishedAt || null, candidates: d.candidateIds.map((id) => candidate(id, d.serverId, domainId)), ipScanMax }, where);
    }
    function finishDiscovery(domainId, state) {
      searches.delete(domainId);
      const d = discoveryOf(domainId);
      Object.assign(d, { state, finishedAt: iso(now()) });
      if (state === "done") d.progress = 100;
      send("discovery.finished", { kind: "discovery", entityId: domainId, payload: { state, progress: d.progress } });
    }
    function tickDiscovery(fired) {
      searches.forEach((s, domainId) => {
        while (searches.has(domainId) && s.nextAt <= now()) {
          const id = s.queue.shift();
          const d = discoveryOf(domainId);
          d.candidateIds.push(id);
          d.progress = Math.round(((s.total - s.queue.length) / s.total) * 100);
          send("discovery.progress", { kind: "discovery", entityId: domainId, payload: { progress: d.progress, candidate: candidate(id, d.serverId, domainId) } });
          s.nextAt += DISCOVERY_STEP_MS;
          if (!s.queue.length) {
            finishDiscovery(domainId, "done");
            fired.push({ kind: "discovery", id: domainId });
          }
        }
      });
    }

    /* ===== Папки устройства ===== */

    // Папки устройства — Unit.folders объекта склада, в порядке таблицы папок
    const foldersOf = (deviceId) => {
      const u = store.get(deviceId);
      if (!u || !u.folders) return [];
      const at = (id) => db.folders.indexOf(byId("folders", id));
      return u.folders.filter((f) => at(f) >= 0).sort((a, b) => at(a) - at(b));
    };

    /* ===== Групповые операции ===== */

    // Шаг выполняется за 90–230 мс: столько, сколько в макете шла очередь. Разброс — от номера шага,
    // чтобы ход был живым и при этом повторялся от прогона к прогону
    const stepMs = (i) => 90 + ((i * 53) % 141);
    // Почему операцию нельзя откатить: null — можно
    const undoing = (x) => (x.revertOf || x.redoOf) && x.state !== "done";
    // Автор операции (Operation.actor, с 0.51.0): пользователь запроса, вне запроса (правило, расписание) — «система».
    // Стопки отката и повтора — свои у каждого пользователя; «система» стопки не имеет: её операции никто не откатывает
    const opActor = () => reqActor || J_SYSTEM;
    const redoOf = (login) => {
      if (!redoStacks.has(login)) redoStacks.set(login, []);
      return redoStacks.get(login);
    };
    // Стопка отката пользователя — его законченные операции с удачными шагами, не откачанные и не сами откаты. Откатить можно
    // только верхнюю: самую новую по концу, при равенстве — созданную позже. Пока идёт его откат или повтор, верхней нет
    function undoTop(login) {
      const all = [...ops.values()].filter((x) => x.actor === login);
      if (all.some(undoing)) return null;
      return all.filter((x) => x.state === "done" && !x.revertOf && !x.reverted && !x.noUndo && x.items.some((i) => i.state === "ok"))
        .reduce((top, x) => (!top || Date.parse(x.finishedAt) >= Date.parse(top.finishedAt) ? x : top), null);
    }
    // Почему текущий пользователь не может откатить операцию: null — можно. Чужая — notOwn (с 0.51.0)
    const revertReason = (op) =>
      op.actor !== myLogin() ? "notOwn" : op.revertOf ? "isRevert" : op.state !== "done" ? "running" : op.reverted ? "reverted" : op.noUndo || !op.items.some((x) => x.state === "ok") ? "empty" : now() - Date.parse(op.finishedAt) > UNDO_MS ? "expired" : undoTop(op.actor) !== op ? "notLast" : null;
    // Почему текущий пользователь не может повторить отменённую операцию: null — можно. Чужая — notOwn, очищенное и просроченное — stale
    function redoReason(op) {
      if (op.actor !== myLogin()) return "notOwn";
      const stack = redoOf(op.actor);
      if (!stack.includes(op.id) || now() - Date.parse(op.finishedAt) > UNDO_MS) return "stale";
      return stack[stack.length - 1] !== op.id || [...ops.values()].some((x) => x.actor === op.actor && undoing(x)) ? "notLast" : null;
    }
    // Чужую операцию останавливают и повторяют с правом на её объекты (с 0.51.0). Встроенный сервер судит право настройки
    // оборудования, как у пресетов: администратор или функция DEVICES_SETUP. Своя операция — без проверки
    const foreignOpProblem = (op) =>
      op.actor === myLogin() || holdsAdmin(db.access, me) || hasFeat(db.access, me, "DEVICES_SETUP") ? null : problem(403, "PERMISSION_DENIED", "Чужую операцию останавливает и повторяет тот, у кого есть права на её объекты");
    // Одиночная правка — законченная операция из одного шага. Так откат идёт цепочкой назад и через правки
    // по одной. Ответ правки не меняется, id — из GET /operations
    function recordSingle(steps) {
      if (!steps.length) return;
      const at = iso(now()), actor = opActor();
      redoOf(actor).length = 0;
      const op = { id: uuid("operation"), actor, state: "done", createdAt: at, finishedAt: at, revertOf: null, redoOf: null, retryOf: null, single: true, nextAt: 0,
        items: steps.map((x, index) => Object.assign({ index, state: "ok", code: null, req: {} }, x)) };
      ops.set(op.id, op);
      trimOps();
      send("operation.finished", { kind: "operation", entityId: op.id, payload: { state: "done", ok: op.items.length, failed: 0, cancelled: 0 } });
    }
    function trimOps() {
      const done = [...ops.values()].filter((op) => op.state === "done");
      done.slice(0, Math.max(0, done.length - UNDO_KEEP)).forEach((op) => ops.delete(op.id));
    }
    const opView = (op) => ({
      id: op.id,
      actor: op.actor,
      state: op.state,
      createdAt: op.createdAt,
      finishedAt: op.finishedAt,
      revertOf: op.revertOf,
      redoOf: op.redoOf || null,
      retryOf: op.retryOf,
      single: !!op.single,
      revertible: !revertReason(op),
      redoable: !redoReason(op),
      total: op.items.length,
      done: op.items.filter((x) => x.state !== "wait" && x.state !== "run").length,
      ok: op.items.filter((x) => x.state === "ok").length,
      failed: op.items.filter((x) => x.state === "fail").length,
      cancelled: op.items.filter((x) => x.state === "cancel").length,
      items: op.items.map((x) => {
        const out = { index: x.index, targetId: x.targetId, state: x.state, code: x.code };
        if (linkWait(x)) out.waitsFor = "link";
        if (x.version !== undefined) out.version = x.version;
        if (x.createdId) out.createdId = x.createdId;
        if (x.params) out.params = x.params;
        if (x.rules) out.rules = clone(x.rules);
        if (x.req.kindAction !== undefined) out.kind = x.req.kindAction;
        if (x.result !== undefined) out.result = clone(x.result);
        return out;
      }),
    });
    // Шаг долгой команды, которая объект не держит (req.free: format тома — как в базе, где том на время форматирования
    // правится и удаляется), занятым его не делает
    const pending = (fn) => [...ops.values()].some((op) => op.state !== "done" && op.items.some((x) => (x.state === "wait" || x.state === "run") && !x.req.free && fn(x)));
    const busy = (targetId) => pending((x) => x.targetId === targetId);
    // Папка из folders или хранилище из properties.archiveId ещё не выполненного шага: удалить их — шаг молча
    // выполнится не так, как просили. Менять можно, удалять нельзя
    const stepProps = (x) => ((x.req.patch || {}).properties) || {};
    const holds = (x, id) => x.targetId === id || (x.req.folders || []).includes(id) || ((x.req.patch || {}).folders || []).includes(id) || stepProps(x).archiveId === id || (stepProps(x).extraArchives || []).some((e) => e.archiveId === id);
    const held = (id) => pending((x) => holds(x, id));
    // То же для шага, который выполняется сейчас: сам он ждёт в своей операции, но объект не держит. Шаг своей операции, который
    // ждёт этого шага (postponed: том ждёт шага хранилища), — тоже
    const heldBy = (self, op) => (id) => pending((x) => x !== self && !(x.postponed && op && op.items.includes(x)) && holds(x, id));

    function startOperation(requests, extra) {
      // Новая правка очищает повтор; откат и повтор сами стопку не трогают
      const actor = opActor();
      if (!extra || !(extra.revertOf || extra.redoOf)) redoOf(actor).length = 0;
      const op = Object.assign(
        {
          id: uuid("operation"),
          actor,
          state: "running",
          createdAt: iso(now()),
          finishedAt: null,
          revertOf: null,
          retryOf: null,
          // Шаг — по uid: цель шага (targetId в ответе) — uid объекта. У шага команды вида (с 0.72.0, kindAction) объекта нет: цель — код вида
          items: requests.map((r, index) => ({ index, targetId: r.kindAction !== undefined ? r.kindAction : r.uid, state: "wait", code: null, req: r })),
          nextAt: now() + stepMs(0),
        },
        extra || {}
      );
      // Кто и каким запросом начал операцию: записи по объектам пишет каждый её шаг (в ответ не идёт)
      if (aud) op.audit = { id: aud.id, actor: aud.actor, ip: aud.ip, role: aud.role };
      ops.set(op.id, op);
      return op;
    }

    // Шаг move с waitLink (с 0.62.0), объект которого без связи: ждёт связи и очереди не держит. Объекта нет — не ждёт (шаг упадёт NOT_FOUND)
    const linkWait = (x) => x.state === "wait" && x.req.waitLink === true && ((store.get(x.req.uid) || {}).status || {}).link === "offline";
    // Следующий шаг: по порядку, а шаг, который ждёт другого шага (postponed), — когда остальные выполнены. Шаг, который ждёт связи, — когда она появится
    const nextStep = (op) => op.items.find((x) => x.state === "wait" && !x.postponed && !linkWait(x)) || op.items.find((x) => x.state === "wait" && !linkWait(x)) || null;
    // Шаг, который назад не вернуть (откат удаления, команды, секрета), — отказ NOT_SUPPORTED с причиной; остальное — шаг по uid
    // Шаг в своём отрезке аудита: записи по объектам называют операцию и запрос, который её запустил
    function runAudited(op, item) {
      const part = op.audit && audOn() ? audNew(Object.assign({ groupOperationId: op.id }, op.audit)) : null;
      audRun(part, () => runItem(op, item), () => item.state === "ok");
      if (part && part.id && !part.wrote && item.state === "ok" && (item.req || {}).action) jWhole.add(part.id);
    }
    function runItem(op, item) {
      if (item.req.undoable === false) return Object.assign(item, { state: "fail", code: "NOT_SUPPORTED" }, item.req.why ? { params: { reason: item.req.why } } : {});
      if (item.req.kindAction !== undefined) return runKindItem(item);
      return asAuthor(op, item, () => runUnitItem(op, item));
    }
    // Шаг долгой команды вида (с 0.72.0, POST /kinds/{kind}/actions/{action} с execution longRunning): объекта нет, итог — в
    // OperationItem.result. Вид или команду за время ожидания сняли — NOT_FOUND; отказ хука — его код, field — /params/…
    function runKindItem(item) {
      const r = item.req, desc = kinds.get(r.kindAction) ? kindCommand(r.kindAction, r.action) : null;
      if (!desc) return Object.assign(item, { state: "fail", code: "NOT_FOUND", params: { field: "/action" } });
      // Право и параметры — снова на шаге: повтор (retry-failed) идёт от другого пользователя, описание вида могло смениться
      const refused = kindRightProblem(r.kindAction, desc);
      if (refused) return Object.assign(item, { state: "fail", code: refused.body.code }, refused.body.params ? { params: clone(refused.body.params) } : {});
      const errs = actionParamErrs(desc, r.params || {});
      if (errs.length) return Object.assign(item, { state: "fail", code: errs[0].code, params: Object.assign({}, errs[0].params || {}, errs[0].field !== undefined ? { field: errs[0].field } : {}) });
      const run = actionRun(r.kindAction, desc.id);
      if (!run) return Object.assign(item, { state: "ok", code: null, result: actionResult(desc) });
      const res = run({ uid: null, kind: r.kindAction, parentId: null, domainId: null, name: "", properties: {}, status: {} }, clone(r.params || {}), pctx, desc.id);
      if (Profiles.isProblem(res)) {
        const e = hookErr(res, "", "/params/", r.kindAction);
        return Object.assign(item, { state: "fail", code: e.code, params: Object.assign({}, e.params || {}, e.field !== undefined ? { field: e.field } : {}) });
      }
      return Object.assign(item, { state: "ok", code: null, result: clone(res.result) });
    }

    function finish(op, fired) {
      op.state = "done";
      op.finishedAt = iso(now());
      // Отмена, которая что-то вернула, открывает повтор
      if (op.revertOf && op.items.some((x) => x.state === "ok")) redoOf(op.actor).push(op.revertOf);
      trimOps();
      const v = opView(op);
      send("operation.finished", { kind: "operation", entityId: op.id, payload: { state: v.state, ok: v.ok, failed: v.failed, cancelled: v.cancelled } });
      if (fired) fired.push({ kind: "operation", id: op.id });
    }

    // Всё, что к этому моменту должно было выполниться
    function tick() {
      treeFlush();
      keptTick();
      const fired = [];
      syncing.forEach((s, cid) => {
        if (s.at > now()) return;
        syncing.delete(cid);
        const c = db.access.catalogs.find((x) => x.id === cid);
        if (!c) return;
        const at = iso(now());
        // С 0.96.0 синхронизация каталога целиком меняет пользователей; каталог с ошибкой или пустой — err, ничего не изменено
        // Аудит (0.104.0): добавленные и удалённые люди и конец синхронизации; автор — кто запустил, по расписанию — «система»
        const whole = !s.groupId && catalogUsersOn();
        const result = audRun(audOn() ? audNew(Object.assign({ actor: null }, s.audit, whole ? { access: audAccess() } : {})) : null, () => {
          const r = whole ? syncPeople(c, s.by, at) : null;
          audNote("ldap.sync.stop", `каталог «${c.name}»`, { node: audCatalogNode(c), fields: Object.assign({ catalogId: c.id, outcome: r ? r.outcome : "done" }, s.groupId ? { groupId: s.groupId } : {}) });
          return r;
        }, () => true);
        const failed = !!result && result.outcome === "failed";
        const state = failed ? { status: "err", message: result.errors.length ? CATALOG_FAILED[result.errors[0].reason] : "каталог не вернул ни одного человека" } : { status: "ok", message: "" };
        if (result) c.lastResult = result;
        if (!s.groupId) Object.assign(c, { lastSyncAt: at, durationSec: 7 }, state);
        // Новый каталог после первой синхронизации отдаёт группы стенда (stand.ldapEntries): иначе подключать нечего
        if (!s.groupId && !failed && !c.entries.length && c.searchMode !== "users") c.entries = clone((db.stand || {}).ldapEntries || []);
        db.access.groups.filter((g) => g.source && g.source.catalogId === cid && (!s.groupId || g.id === s.groupId)).forEach((g) => Object.assign(g.source, { at }, state));
        bump(db.access);
        send("entity.changed", { kind: "access", version: db.access.version });
        fired.push({ kind: "catalog", id: cid });
      });
      // Каталог сверх лицензии по расписанию тоже не синхронизируется (0.109.0)
      db.access.catalogs.filter((c, i) => syncByPeriod(c) && !syncing.has(c.id) && Date.parse(c.nextSyncAt) <= now() && !ldapLicenseProblem(i + 1)).forEach((c) => {
        c.nextSyncAt = nextSync(c);
        startSync(c, null, null);
      });
      tickDiscovery(fired);
      applyTick(fired);
      timed.forEach((h) => h.tick(pctx, fired));
      runTick();
      schedTick();
      modeTick();
      exportTick();
      formatting.forEach((at, id) => {
        if (at > now()) return;
        formatting.delete(id);
        const v = byId("volumes", id);
        if (!v) return;
        Object.assign(v, { state: "ready", usedPercent: 0 });
        if (v.usedBytes != null) v.usedBytes = 0;
        if (v.protectedBytes != null) v.protectedBytes = 0;
        bump(v);
        changed("volume", v);
        fired.push({ kind: "volume", id });
      });
      scanning.forEach((at, id) => {
        if (at > now()) return;
        scanning.delete(id);
        const x = byId("archiveScans", id);
        if (!x) return;
        finishScan(x);
        fired.push({ kind: "archiveScan", id });
      });
      ops.forEach((op) => {
        // Операция спит, пока шаги ждут связи (nextAt — бесконечность: /test/clock её не ждёт). Связь появилась — шаг выполняется на этом такте
        if (op.state === "running" && op.nextAt === Infinity && op.items.some((x) => x.state === "wait" && !linkWait(x))) op.nextAt = now();
        while (op.state === "running" && op.nextAt <= now()) {
          const item = nextStep(op);
          if (!item) {
            if (op.items.some(linkWait)) op.nextAt = Infinity;
            else finish(op, fired);
            break;
          }
          runAudited(op, item);
          // Шаг ждёт другого шага этой операции (том — шага своего хранилища): без события и без срока
          if (item.state === "wait") continue;
          const v = opView(op);
          send("operation.progress", { kind: "operation", entityId: op.id, payload: { item: v.items[item.index], done: v.done, total: v.total } });
          op.nextAt += stepMs(item.index + 1);
          if (!op.items.some((x) => x.state === "wait")) finish(op, fired);
        }
      });
      return fired;
    }

    function opById(id) {
      const op = ops.get(id);
      return op ? op : null;
    }

    /* ===== Документ сценариев V/07.5 ===== */

    // Один документ на домен, целиком: хранится, не исполняется. Состояние задаёт стенд, /test/events scenario.outcome
    function scenarioDoc(id) {
      db.scenarioDocs = db.scenarioDocs || {};
      return db.scenarioDocs[id] || (db.scenarioDocs[id] = { version: newVersion(), items: [] });
    }
    // Предел стенда — число из stand (с 0.30.0)
    const standMax = (name) => db.stand[name];
    // Виды событий сценария — данные стенда (stand.scenarioKinds, с 0.32.0; прежде — reference.scenarioKinds)
    const scenarioKinds = () => db.stand.scenarioKinds || [];
    // Ответ документа: с 0.30.0 — ещё виды событий сценария (kinds) и предел (maxItems); в хранимом документе их нет
    const scenarioView = (doc) => Object.assign(clone(doc), { kinds: scenarioKinds().slice(), maxItems: standMax("scenariosMax") });
    function scenarioProblem(list) {
      const max = standMax("scenariosMax");
      if (list.length > max) return problem(422, "VALIDATION_FAILED", `Сценариев не больше ${max}`, { field: "items" });
      const names = new Set();
      for (let i = 0; i < list.length; i++) {
        const x = list[i], at = `items[${i}]`;
        const key = String(x.name).trim().toLowerCase();
        if (!key) return problem(422, "NAME_REQUIRED", "Укажите имя сценария", { field: `${at}.name` });
        if (names.has(key)) return problem(409, "NAME_TAKEN", "Такое имя уже есть", { field: `${at}.name` });
        names.add(key);
        const cam = (id) => { const d = byId("devices", id); return d && d.type === "camera"; };
        if (!cam(x.when.deviceId)) return problem(422, "VALIDATION_FAILED", "Триггер — камера", { field: `${at}.when.deviceId` });
        if (!cam(x.then.deviceId)) return problem(422, "VALIDATION_FAILED", "Цель — камера", { field: `${at}.then.deviceId` });
        if (scenarioKinds().length && !scenarioKinds().includes(x.when.kind)) return problem(422, "VALIDATION_FAILED", "Такого вида события нет", { field: `${at}.when.kind` });
        const preset = x.then.action === "preset";
        if ("n" in x.then && "port" in x.then) return problem(422, "VALIDATION_FAILED", "Или пресет, или выход", { field: `${at}.then` });
        if (preset ? !("n" in x.then) : !("port" in x.then)) return problem(422, "VALIDATION_FAILED", preset ? "Нужен номер пресета" : "Нужен номер выхода", { field: `${at}.then` });
      }
      return null;
    }

    /* ===== Страницы ===== */

    // Круг вида: столько живёт курсор и столько отстаёт итог домена
    const VIEW_ROUND_MS = 20 * 60000;
    // Бюджет времени одного запроса ограниченного прохода (отбор по /units без члена): проход дописывает страницу, пока она
    // не набрала limit, не вышло это время или не кончились разделы, и только тогда отдаёт nextCursor. Встроенный сервер
    // работает в той же вкладке, что и страница: бюджет — время, когда страница не отвечает, поэтому он меньше
    // рекомендации бэкенду (~100–200 мс, api/README.md, «Страницы ограниченного прохода»). Часы — настоящие, не часы стенда
    const SCAN_BUDGET_MS = 40;
    const workNow = typeof performance !== "undefined" && performance.now ? () => performance.now() : () => Date.now();
    const hashOf = (text) => {
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
      return h >>> 0;
    };
    // Раздел вида: порядок внутри — байты id, поэтому порядок перечня не алфавитный и не сдвигается вставкой
    const partsCount = () => (db.stand.large ? 4096 : 16);
    // Раздел — по id и размеру стенда: запомнен (partOf и partKey), иначе каждая страница дерева и пересборка разделов
    // склада заново хешируют все id
    let partMemo = new Map(), partKeys = new Map(), partMemoLarge = null;
    const partReset = () => { if (partMemoLarge !== !!db.stand.large) { partMemo = new Map(); partKeys = new Map(); partMemoLarge = !!db.stand.large; } };
    const partOf = (id) => {
      partReset();
      let p = partMemo.get(id);
      if (p === undefined) partMemo.set(id, (p = hashOf(id) % partsCount()));
      return p;
    };
    const partKey = (id) => {
      partReset();
      let k = partKeys.get(id);
      if (k === undefined) partKeys.set(id, (k = `${String(partOf(id)).padStart(4, "0")}:${id}`));
      return k;
    };
    // Новые первыми. Новая запись стоит в начале списка (unshift). Номер у записи постоянный: ни вставка, ни удаление других
    // записей ключ страницы не меняют. Номера раздаются от старых к новым, когда встретилась запись без номера
    let rankNo = new Map();
    const backRank = (list, rec) => {
      if (!rankNo.has(rec.id)) for (let i = list.length - 1; i >= 0; i--) if (!rankNo.has(list[i].id)) rankNo.set(list[i].id, rankNo.size);
      return String(9999999 - rankNo.get(rec.id)).padStart(8, "0");
    };
    const backTime = (at) => String(9e15 - Date.parse(at)).padStart(17, "0");
    // Поиск по складу проверяет сотни тысяч полей подряд: «ё» заменяется, только если она есть, а запрос нормализуется один раз
    const normText = (v) => { const t = String(v).toLowerCase(); return t.includes("ё") ? t.replace(/ё/g, "е") : t; };
    let needleOf = { q: null, n: "" };
    const needleFor = (q) => (needleOf.q === q ? needleOf.n : (needleOf = { q, n: normText(String(q).trim()) }).n);
    const textHit = (q, ...fields) => {
      const needle = needleFor(q);
      return fields.some((f) => f != null && normText(f).includes(needle));
    };
    const scopeOf = (name, q) => hashOf(name + JSON.stringify(Object.keys(q).filter((k) => k !== "limit" && k !== "cursor").sort().map((k) => [k, q[k]]))).toString(36);
    // back — курсор назад (prevCursor журнала): страница кончается перед ключом at
    const cursorMake = (scope, at, exp, back) => btoa(encodeURIComponent(JSON.stringify(Object.assign({ s: scope, a: at, e: exp || now() + VIEW_ROUND_MS }, back ? { b: 1 } : {}))));
    function cursorRead(q, scope) {
      if (q.cursor === undefined) return { at: null };
      let c = null;
      try { c = JSON.parse(decodeURIComponent(atob(q.cursor))); } catch (e) { c = null; }
      if (!c || c.s !== scope || !(now() <= c.e)) return { bad: problem(422, "INVALID_CURSOR", "Курсор просрочен или чужой: читайте с начала", { field: "cursor" }) };
      return { at: c.a, exp: c.e, back: c.b === 1 };
    }
    function limitOf(q) {
      if (q.limit === undefined) return 200;
      const n = Number(q.limit);
      return Number.isInteger(n) && n >= 1 && n <= db.reference.limits.pageMax ? n : null;
    }
    const limitBad = () => problem(422, "VALIDATION_FAILED", `limit — от 1 до ${db.reference.limits.pageMax}`, { field: "limit" });
    // Страница по ключу: курсор хранит ключ последней строки, вставка и снятие других строк страницы не сдвигают
    function pageList(q, name, rows, key, show, extra) {
      const limit = limitOf(q);
      if (limit === null) return limitBad();
      const scope = scopeOf(name, q), cur = cursorRead(q, scope);
      if (cur.bad) return cur.bad;
      // Нужны только limit первых ключей после курсора: отбор за один проход, без сортировки всех строк (на large у узла
      // тысячи детей, а страница — 200). top — отсортированные лучшие, не длиннее limit; rest — сколько строк после них
      const top = [];
      let after = 0;
      for (const r of rows) {
        const k = key(r);
        if (cur.at !== null && !(k > cur.at)) continue;
        if (top.length === limit && !(k < top[limit - 1][0])) { after++; continue; }
        let lo = 0, hi = top.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (!(k < top[mid][0])) lo = mid + 1; else hi = mid; }
        top.splice(lo, 0, [k, r]);
        if (top.length > limit) { top.pop(); after++; }
      }
      const chunk = top;
      const body = Object.assign({ items: chunk.map((x) => show(x[1])) }, extra || {});
      if (after > 0) body.nextCursor = cursorMake(scope, chunk[chunk.length - 1][0], cur.exp);
      return { status: 200, body };
    }
    /* ----- Запись камеры ----- */

    const recording = (d) => (!!d.archiveId && !!d.recordMode && d.recordMode !== "none") || (d.extraArchives || []).some((x) => x.recordMode && x.recordMode !== "none");
    /* ----- Дерево ----- */

    // Дерево — по складу, одним общим движком по раскладкам, которые объявила система (раздел layouts набора, GET /kinds →
    // layouts). Раскладка — данные: правила place («где лежит объект»), show, hide, groups (TreeLayout). Узел — объект склада:
    // вид, значок и профили из описания вида, краткий объект (UnitBrief); документы (shape: document) — не узлы никогда.
    // Область и папку движок узнаёт по профилю: isArea, isFolder (у хуков, выше)
    const layoutOf = (id) => (typeof id === "string" && (db.layouts || []).find((l) => l.id === id)) || null;
    const areaUnits = () => kinds.list().filter((k) => isArea(k.kind)).flatMap((k) => store.byKind(k.kind));
    // Отбор видов (KindSelector), как x-ref: код вида в kinds или профиль из implements; пустой — любой вид.
    // Ответ запомнен на описание вида: новое описание (kinds.put) — новый объект, и ответ считается заново
    const selMemo = new WeakMap();
    function selects(sel, kind) {
      const k = kinds.get(kind);
      let m = selMemo.get(sel);
      if (!m) selMemo.set(sel, (m = new WeakMap()));
      if (k && m.has(k)) return m.get(k);
      const ks = sel.kinds || [], im = sel.implements || [];
      const yes = (!ks.length && !im.length) || ks.includes(kind) || im.some((p) => kinds.profileOf(kind, p));
      if (k) m.set(k, yes);
      return yes;
    }
    // Свойства вида с x-ref, которые ведут на объекты отбора sel (правило by: ref), — по порядку схемы, раз на описание
    const refMemo = new WeakMap();
    function refPropsOf(sel, kind) {
      const k = kinds.get(kind);
      if (!k) return [];
      let m = refMemo.get(sel);
      if (!m) refMemo.set(sel, (m = new WeakMap()));
      if (m.has(k)) return m.get(k);
      const p = (k.schema || {}).properties || {};
      const leads = (ref) => (ref.kinds || []).some((x) => selects(sel, x)) || (ref.implements || []).some((x) => (sel.implements || []).includes(x) || kinds.list().some((d) => (d.implements || []).includes(x) && selects(sel, d.kind)));
      const names = Object.keys(p).filter((n) => p[n] && p[n]["x-ref"] && leads(p[n]["x-ref"]));
      m.set(k, names);
      return names;
    }
    // Цель ссылки: первое свойство с значением; status.observed под тем же именем главнее properties. Цели нет — места нет
    function refTarget(sel, u, names) {
      if (!names.length) return null;
      const obs = (u.status && u.status.observed) || {};
      for (const n of names) {
        const v = typeof obs[n] === "string" ? obs[n] : props(u)[n];
        if (typeof v !== "string" || !v) continue;
        const t = store.get(v);
        return t && selects(sel, t.kind) ? v : null;
      }
      return null;
    }
    const props = (u) => u.properties || {};
    const isDetector = (u) => kinds.profileOf(u.kind, "vms.detector/1");
    // Сервер размещения объекта: status.observed.serverId или свойство вида с x-ref на сервер (имена — раз на описание)
    const toServer = (ref) => (ref.kinds || []).includes("server") || (ref.implements || []).includes("vms.server/1");
    const serverProps = new WeakMap();
    function serverNames(kind) {
      const k = kinds.get(kind);
      if (!k) return [];
      if (!serverProps.has(k)) {
        const p = (k.schema || {}).properties || {};
        serverProps.set(k, Object.keys(p).filter((n) => p[n] && p[n]["x-ref"] && toServer(p[n]["x-ref"])));
      }
      return serverProps.get(k);
    }
    function serverOfUnit(u) {
      const o = u.status && u.status.observed && u.status.observed.serverId;
      if (typeof o === "string") return o;
      const n = serverNames(u.kind).find((x) => typeof props(u)[x] === "string");
      return n ? props(u)[n] : null;
    }
    function unitBrief(u) {
      const out = { uid: u.uid, kind: u.kind, name: u.name, parentId: u.parentId == null ? null : u.parentId, domainId: u.domainId == null ? null : u.domainId, version: u.version };
      if (u.status && u.status.link) out.status = { link: u.status.link };
      if (typeof props(u).subtype === "string" && props(u).subtype) out.subtype = props(u).subtype; // UnitBrief.subtype — из properties.subtype
      const brief = {};
      (kinds.get(u.kind) ? kinds.briefNames(u.kind) : []).forEach((n) => n in props(u) && (brief[n] = clone(props(u)[n])));
      // Строке дерева без строки устройства: выключенность и сервер — свойства вида (если они в схеме), сбой и лицензия — наблюдаемое
      const own = (((kinds.get(u.kind) || {}).schema || {}).properties) || {};
      if ("enabled" in own) brief.enabled = props(u).enabled !== false;
      if ("serverId" in own && typeof props(u).serverId === "string") brief.serverId = props(u).serverId;
      if (Object.keys(brief).length) out.brief = brief;
      const obs = (u.status && u.status.observed) || {}, seen = {};
      if (typeof obs.fault === "string" && obs.fault) seen.fault = obs.fault;
      if (obs.licenseExceeded) seen.licenseExceeded = true;
      if (Object.keys(seen).length) out.status = Object.assign(out.status || {}, { observed: seen });
      return out;
    }
    function unitNode(u, parentId, hasChildren) {
      const k = kinds.get(u.kind);
      const node = { id: u.uid, kind: u.kind, name: u.name, parentId, hasChildren };
      if (k && k.icon) node.icon = k.icon;
      node.implements = k ? (k.implements || []).slice() : [];
      node.unit = unitBrief(u);
      return node;
    }
    // Дети узла P — кандидаты только из индексов склада, место каждого кандидата проверяет placeOf:
    //   P = null — области (виды с core.domain/1); P = "<группа>:<область>" — корни области в этой группе;
    //   P — область: её корни (byParent(null, P)) и узлы групп, в которые попал хоть один корень;
    //   P — папка: byFolder(P) ∪ byParent(P); другой объект: byParent(P) ∪ byRef(P).
    // Ребёнок c узла P: P есть среди мест placeOf(L, c) и c виден (layoutVisible). Проход по всем объектам запрещён
    // Списки кандидатов: дешёвый первым — проверка «есть ли ребёнок» до второго часто не доходит
    const candLists = (p) =>
      isArea(p.kind) ? [() => store.byParent(null, p.uid)] : isFolder(p.kind) ? [() => store.byFolder(p.uid), () => store.byParent(p.uid)] : [() => store.byParent(p.uid), () => store.byRef(p.uid)];
    const treeCands = (p) => candLists(p).map((f) => f()).reduce(union);
    const someCand = (p, fn) => candLists(p).some((f) => f().some(fn));
    function union(a, b) {
      if (!b.length) return a;
      if (!a.length) return b;
      const seen = new Set(a.map((x) => x.uid));
      return a.concat(b.filter((x) => !seen.has(x.uid)));
    }
    // Узел группы: "<id группы>:<uid области>" — группа объявлена раскладкой, область есть
    function groupAt(layout, id) {
      const i = typeof id === "string" ? id.indexOf(":") : -1;
      if (i < 1) return null;
      const g = (layout.groups || []).find((x) => x.id === id.slice(0, i));
      const area = g && store.get(id.slice(i + 1));
      return area && isArea(area.kind) ? { group: g, area } : null;
    }
    // Правила раскладки, которые годятся виду (what), свойства-ссылки правил by: ref и скрыт ли вид (hide) — раз на раскладку
    // и описание вида: новое описание вида (kinds.put) — новый объект, план считается заново
    const planMemo = new WeakMap();
    function planOf(layout, kind) {
      const k = kinds.get(kind);
      let m = planMemo.get(layout);
      if (!m) planMemo.set(layout, (m = new Map()));
      const was = m.get(kind);
      if (was && was.k === k) return was.plan;
      const hidden = !!layout.hide && selects(layout.hide, kind);
      const plan = {
        hidden,
        // Места нет никогда: область, документ, скрытый вид
        none: hidden || isArea(kind) || isDocument(kind),
        rules: (layout.place || []).map((r, i) => ({ r, i, names: r.by === "ref" && r.ref ? refPropsOf(r.ref, kind) : null })).filter((x) => !x.r.what || selects(x.r.what, kind)),
      };
      m.set(kind, { k, plan });
      return plan;
    }
    // Где объект лежит: первое подходящее правило place — {rule: номер, by, at: места}; место — uid узла-родителя или
    // "<группа>:<uid области>". null — объекта в раскладке нет: не подошло ни одно правило, подошло by: none, вид скрыт
    // (hide), это область или документ
    const own = (id) => (id && store.has(id) ? [id] : null);
    function placeOf(layout, u, known) {
      if (!u) return null;
      const plan = known || planOf(layout, u.kind);
      if (plan.none) return null;
      for (const { r, i, names } of plan.rules) {
        if ((r.root === true && u.parentId) || (r.root === false && !u.parentId)) continue;
        if (r.where) {
          const v = props(u)[r.where.property];
          if ((v === undefined ? null : v) !== r.where.equals) continue;
        }
        let at = null;
        if (r.by === "none") return null;
        if (r.by === "area") at = own(u.domainId);
        else if (r.by === "parent") at = u.parentId ? own(u.parentId) : own(u.domainId);
        else if (r.by === "folders") {
          const f = (u.folders || []).filter((x) => store.has(x));
          at = f.length ? f : null;
        } else if (r.by === "ref") at = names ? own(refTarget(r.ref, u, names)) : null;
        else if (r.by === "group") at = u.domainId && store.has(u.domainId) && (layout.groups || []).some((g) => g.id === r.group) ? [`${r.group}:${u.domainId}`] : null;
        if (at) return { rule: i, by: r.by, at };
      }
      return null;
    }
    // Какие корни могут лечь прямо под область (by: area, group, parent у корня): виды из what. null — любой вид
    // (у такого правила нет what): тогда кандидаты — все корни области
    function areaKindsOf(layout) {
      const rules = (layout.place || []).filter((r) => r.root !== false && (r.by === "area" || r.by === "group" || r.by === "parent"));
      if (rules.some((r) => !r.what)) return null;
      return kinds.list().map((k) => k.kind).filter((kind) => rules.some((r) => selects(r.what, kind)));
    }
    function areaRoots(layout, areaId) {
      const ks = areaKindsOf(layout);
      if (!ks) return store.byParent(null, areaId);
      return ks.flatMap((kind) => store.byKind(kind).filter((u) => !u.parentId && u.domainId === areaId));
    }
    // Объект виден: его вид и предки по parentId не скрыты (hide), и нет show, или он подходит под show, или под show подходит
    // его ребёнок в этой раскладке (на один уровень вниз: обхода поддерева нет)
    function layoutVisible(layout, u) {
      if (layout.hide) for (let x = u, n = 0; x && n < 32; x = x.parentId ? store.get(x.parentId) : null, n++) if (planOf(layout, x.kind).hidden) return false;
      if (!layout.show || selects(layout.show, u.kind)) return true;
      return someCand(u, (c) => selects(layout.show, c.kind) && placedUnder(layout, c, u.uid));
    }
    const placedUnder = (layout, c, at) => {
      const p = placeOf(layout, c);
      return !!p && p.at.includes(at);
    };
    // Есть ли у узла видимый ребёнок: до первого
    const layoutHasKids = (layout, u) => someCand(u, (c) => placedUnder(layout, c, u.uid) && layoutVisible(layout, c));
    // Стрелка узла: область и группа — всегда; камера-кластер и подобные — по хуку профиля treeHasChildren (true — «может быть»)
    const hookHasKids = (u) => isArea(u.kind) || hooksOf(u.kind).some((h) => h.treeHasChildren && h.treeHasChildren(u, pctx) === true);
    const nodeHasKids = (layout, u) => hookHasKids(u) || layoutHasKids(layout, u);
    // Есть ли дети вне раскладки (Unit.hasChildren у /units): как в дереве, хоть в одной объявленной раскладке
    const unitHasKids = (u) => hookHasKids(u) || (db.layouts || []).some((l) => layoutHasKids(l, u));
    // Дети узла: [{key, unit}] или [{key, group}]; null — узла нет. Ключ решает порядок: номер правила, затем у области,
    // группы и папки — порядок сервера (partKey), у остальных узлов — имя
    const RULE_PREFIX = Array.from({ length: 1000 }, (x, i) => `${String(i).padStart(3, "0")}:`);
    const ruleKey = (rule, tail) => RULE_PREFIX[rule] + tail;
    function kidRows(layout, parentId) {
      if (!parentId) return areaUnits().map((a) => [ruleKey(0, partKey(a.uid)), a]);
      const g = groupAt(layout, parentId);
      const p = g ? null : store.get(parentId);
      if (!g && !p) return null;
      const area = !!p && isArea(p.kind), ordered = !p || area || isFolder(p.kind);
      const out = [], groups = new Map();
      const cands = g ? areaRoots(layout, g.area.uid) : area ? areaRoots(layout, parentId) : treeCands(p);
      // План вида — на этот проход: у корней области вид один и тот же у сотен тысяч объектов
      const plans = new Map();
      for (const c of cands) {
        let plan = plans.get(c.kind);
        if (!plan) plans.set(c.kind, (plan = planOf(layout, c.kind)));
        const at = placeOf(layout, c, plan);
        if (!at) continue;
        const inGroup = area && at.by === "group" && at.at[0] === `${layout.place[at.rule].group}:${parentId}`;
        if (!inGroup && !at.at.includes(parentId)) continue;
        // Корень без show виден: вид уже проверил placeOf (hide), предков нет
        if ((layout.show || c.parentId) && !layoutVisible(layout, c)) continue;
        if (!inGroup) out.push([ruleKey(at.rule, ordered ? partKey(c.uid) : `${c.name} ${c.uid}`), c]);
        else if (!groups.has(at.at[0])) groups.set(at.at[0], [ruleKey(at.rule, ""), (layout.groups || []).find((x) => x.id === layout.place[at.rule].group)]);
      }
      groups.forEach((x) => out.push(x));
      return out;
    }
    // Дети узла для /tree/children: [ключ порядка, узел или функция узла] — узел объекта считается, только когда страницу отдают.
    // Строки kidRows: [ключ, объект склада] или [ключ, группа раскладки]
    const isGroupRow = (x) => !x.uid;
    function layoutKids(layout, parentId) {
      const rows = kidRows(layout, parentId);
      if (!rows) return null;
      const pid = parentId || null;
      rows.forEach((r) => {
        const x = r[1];
        r[1] = isGroupRow(x)
          ? { id: `${x.id}:${parentId}`, kind: x.id, name: (x.label && x.label.text) || x.id, parentId, hasChildren: true, group: true }
          : () => unitNode(x, pid, nodeHasKids(layout, x));
      });
      return rows;
    }
    // Объекты под узлом в раскладке (область цели правила): вширь, не больше limit; без limit — вся ветка
    function layoutDescendants(layout, nodeId, limit) {
      if (limit == null) limit = Infinity;
      const out = [], seen = new Set(), queue = [nodeId];
      while (queue.length && out.length < limit) {
        const at = queue.shift();
        for (const [, x] of kidRows(layout, at) || []) {
          if (isGroupRow(x)) { queue.push(`${x.id}:${at}`); continue; }
          if (seen.has(x.uid)) continue;
          seen.add(x.uid);
          out.push(x);
          if (out.length >= limit) break;
          queue.push(x.uid);
        }
      }
      return out;
    }
    function treeChildren(q) {
      const layout = layoutOf(q.layout);
      if (!layout) return problem(422, "VALIDATION_FAILED", "Нет такой раскладки", { field: "layout" });
      const rows = layoutKids(layout, q.parentId);
      if (!rows) return notFound("Узел");
      return pageList(q, "tree", rows, (x) => x[0], (x) => (typeof x[1] === "function" ? x[1]() : x[1]), q.parentId ? { parentCount: rows.length } : {});
    }
    // Хранилища, в которые пишет объект: кандидаты — его ссылки (индекс), запись — как у старых путей (archiveWrites)
    const writesInto = (u, archiveId) =>
      tableOf(u.kind) === "devices" ? archiveWrites(legacy.view(u), archiveId) : kinds.refsOf(u).some((r) => r.uid === archiveId);
    // Цепочки от корня: шаг — {id, kind, name}, kind — вид объекта (TreePathStep.kind, как TreeNode.kind). Цепочка идёт по местам
    // раскладки (placeOf): объект в нескольких папках — несколько цепочек; шага группы нет — шаг всегда объект. Объект вне
    // раскладки (скрытый поток, хранилище в «По папкам») — под цепочками своего родителя, корень — под своей областью
    function layoutChains(layout, uid) {
      const step = (x) => ({ id: x.uid, kind: x.kind, name: x.name });
      const up = (x, seen) => {
        if (isArea(x.kind)) return [[step(x)]];
        if (seen.has(x.uid)) return [];
        const next = new Set(seen).add(x.uid);
        const p = placeOf(layout, x);
        const homes = p ? p.at.map((at) => { const g = groupAt(layout, at); return g ? g.area : store.get(at); }).filter(Boolean) : [];
        const out = [];
        homes.forEach((t) => up(t, next).forEach((c) => out.push(c.concat(step(x)))));
        if (out.length) return out;
        const par = x.parentId ? store.get(x.parentId) : null;
        if (par) {
          const above = up(par, next);
          if (above.length) return above.map((c) => c.concat(step(x)));
        }
        const area = x.domainId ? store.get(x.domainId) : null;
        return [(area && isArea(area.kind) ? [step(area)] : []).concat(step(x))];
      };
      const u = store.get(uid);
      return u ? up(u, new Set()) : [];
    }
    function treePaths(q) {
      const layout = layoutOf(q.layout);
      if (!layout) return problem(422, "VALIDATION_FAILED", "Нет такой раскладки", { field: "layout" });
      const ids = String(q.ids || "").split(",").filter(Boolean);
      if (ids.length > db.reference.limits.idsMax) return problem(422, "VALIDATION_FAILED", "Больше, чем idsMax", { field: "ids" });
      return { status: 200, body: { items: ids.map((id) => ({ id, chains: layoutChains(layout, id) })).filter((x) => x.chains.length) } };
    }

    /* ----- Ядро: виды и объекты склада ----- */

    // Описания видов: ETag — хэш описаний; тот же ETag в If-None-Match — 304 без тела
    // Файл — одним телом: Blob во вкладке, байты по HTTP (serve_api.mjs, петля). Тип — Content-Type запроса
    const FILE_TTL_MS = 60 * 60000;
    function fileUpload(q, body, headers) {
      const lim = db.reference.limits || {};
      const size = body == null ? 0 : body.size != null ? body.size : body.byteLength != null ? body.byteLength : 0;
      const type = String(headers["content-type"] || (body && body.type) || "").split(";")[0].trim().toLowerCase();
      if (!size || typeof body !== "object" || Object.getPrototypeOf(body) === Object.prototype) return problem(422, "VALIDATION_FAILED", "Нет файла: тело запроса пустое или JSON", { field: "file" });
      if (lim.fileMaxBytes && size > lim.fileMaxBytes) return problem(413, "FILE_TOO_LARGE", `Файл больше ${lim.fileMaxBytes} байт`, { field: "file", params: { limit: lim.fileMaxBytes, size } });
      if (lim.fileTypes && !lim.fileTypes.includes(type)) return problem(415, "FILE_TYPE_NOT_ALLOWED", `Тип ${type || "без типа"} не принимается`, { field: "file", params: { type, types: lim.fileTypes.slice() } });
      const name = String(q.name || "file").slice(0, 255) || "file";
      const id = `f${(++fileSeq).toString(36)}${now().toString(36)}`;
      const f = { id, name, type, size, data: body, owner: me, expiresAt: now() + FILE_TTL_MS, claimed: false };
      files.set(id, f);
      return { status: 201, body: fileOut(f) };
    }
    const fileOut = (f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, expiresAt: iso(f.expiresAt) });
    // С 0.63.0: ссылка на загруженный файл — свой файл или файл, который забрало свойство объекта (фон и водяной знак
    // шаблона экспорта; fileClaim). Файл ключа лицензии и чужой файл — 404. Стенд живёт в браузере, поэтому адрес — blob: на сами байты: тег img показывает картинку. Вне
    // браузера (тесты в node) — stub://. Адрес blob: стенд держит один на файл: каждый вызов даёт новый срок, байты те же
    const fileUrls = new Map();
    function fileLink(id) {
      const f = files.get(id);
      if (!f || (f.owner !== me && !f.shown)) return notFound("Файл");
      if (!f.claimed && f.expiresAt <= now()) return problem(410, "FILE_EXPIRED", "Срок файла вышел: загрузить файл заново", { params: { id } });
      const ttl = (((db.stand || {}).exportReference || {}).limits || {}).linkTtlSec || 300;
      let url = fileUrls.get(id);
      if (!url) {
        const blob = typeof Blob !== "undefined" && f.data instanceof Blob ? f.data : null;
        url = blob && typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(blob) : `stub://files/${f.id}/${encodeURIComponent(f.name)}`;
        fileUrls.set(id, url);
      }
      return { status: 200, headers: { "Cache-Control": "no-store" }, body: { url, expiresAt: iso(now() + ttl * 1000), name: f.name, type: f.type, size: f.size } };
    }
    // Файлы хода: только свои, срок не вышел (забранный файл срока не имеет). Ошибка — Problem, иначе null.
    // Стенд помнит файл и после срока, чтобы ответить 410, а не «такого нет»
    function fileIdsProblem(ids) {
      if (ids === undefined) return null;
      const lim = db.reference.limits || {};
      if (lim.filesPerTurnMax != null && ids.length > lim.filesPerTurnMax) return problem(422, "VALIDATION_FAILED", `Файлов в ходе больше ${lim.filesPerTurnMax}`, { field: "fileIds", params: { limit: lim.filesPerTurnMax } });
      for (const id of ids) {
        const f = files.get(id);
        if (!f || f.owner !== me) return problem(422, "VALIDATION_FAILED", "Такого файла нет", { field: "fileIds", params: { id } });
        if (!f.claimed && f.expiresAt <= now()) return problem(410, "FILE_EXPIRED", "Срок файла вышел: загрузить файл заново", { field: "fileIds", params: { id } });
      }
      return null;
    }
    /* ----- Лицензии: ключи (/licenses/keys) и счётчики (/licenses) ----- */
    // Ключ в наборе: {id, serial, product, expiresAt, state (active | mismatch), stateText, features: [{code, label, total,
    // domains: [{domainId, used, limit, observedAt}]}], domainIds, fileId?, version}. used пула — сумма доменов; срок
    // решает состояние на часах стенда: вышел — expired, 30 дней и меньше — expiring
    const licenseKeys = () => db.licenseKeys || (db.licenseKeys = []);
    const LIC_WARN_MS = 30 * 86400000;
    function keyOut(k) {
      const left = k.expiresAt == null ? Infinity : Date.parse(k.expiresAt) - now();
      const state = k.state === "mismatch" ? "mismatch" : left <= 0 ? "expired" : left <= LIC_WARN_MS ? "expiring" : "active";
      const online = (id) => { const d = store.get(id); return !d || !d.status || d.status.link !== "offline"; };
      const out = { id: k.id, serial: k.serial, product: k.product, expiresAt: k.expiresAt == null ? null : k.expiresAt, state, stateText: k.stateText == null ? null : k.stateText,
        features: k.features.map((f) => Object.assign({ code: f.code }, f.label ? { label: clone(f.label) } : {}, {
          used: f.domains.reduce((s, d) => s + licUsed(f.code, d), 0), total: f.total == null ? null : f.total,
          domains: f.domains.map((d) => ({ domainId: d.domainId, used: licUsed(f.code, d), limit: d.limit == null ? null : d.limit, observedAt: online(d.domainId) ? iso(now()) : d.observedAt || iso(now()) })) })),
        domainIds: k.domainIds.slice(), version: k.version };
      if (k.fileId) out.fileId = k.fileId;
      if (k.edition) out.edition = k.edition;
      return out;
    }
    const keyChanged = (k, reason) => send("license.changed", Object.assign({ kind: "licenseKey", entityId: k.id }, reason === "removed" ? {} : { version: k.version }, { payload: { reason } }));
    // Кто занимает функцию в домене: камеры — объекты с профилем vms.camera/1, СКУД — виды класса доступа acfa. Стенд
    // берёт первых по uid, сколько занято в домене (used): настоящая система знает владельцев сама
    // Семейства детекторов (пункт C19): детекторы профиля vms.detector/1 по detectorKind
    const detOf = (list) => (u) => kinds.profileOf(u.kind, "vms.detector/1") && list.includes((u.properties || {}).detectorKind);
    const licServer = (u) => kinds.profileOf(u.kind, "vms.server/1") && ((u.status || {}).observed || {}).class !== "camera";
    const LIC_OWNERS = {
      cameras: (u) => kinds.profileOf(u.kind, "vms.camera/1"),
      acfa: (u) => kinds.accessClass(u.kind) === "acfa",
      lpr: detOf(["lpr"]),
      videoAnalytics: detOf(["linecross", "abandoned", "disappeared", "crowd"]),
      privacyMasking: detOf(["privacy"]),
      // Профиль vms.ptz/1 1.4 (пункт A10): занимает PTZ-камера, у которой слежение включено
      tagTrackPro: (u) => kinds.profileOf(u.kind, "vms.ptz/1") && !!(u.properties || {}).tagTrack && (u.properties.tagTrack.mode || "off") !== "off",
      // С 0.62.0 (пункт F89): сервер, принятый в домен. Сервер вида camera (камера w2c) места сервера не занимает: после приёма он — камера
      servers: (u) => licServer(u) && (u.properties || {}).allocated === true,
      // Профиль vms.camera/1 1.14 (пункт F110): репликация архивов — камера, у которой основная запись или строка
      // extraArchives в режиме replica (со встроенного хранилища или из другого архива)
      archiveReplication: (u) => kinds.profileOf(u.kind, "vms.camera/1") && ((u.properties || {}).recordMode === "replica" || ((u.properties || {}).extraArchives || []).some((x) => x.recordMode === "replica")),
      // Плагин под сервером (пункт F381): включён, и лицензия у него есть. Кому её дать, решает хук демо-плагина
      plugins: (u) => u.kind === "demo_gateway/GATEWAY" && (u.properties || {}).enabled !== false && !((u.status || {}).observed || {}).licenseExceeded,
    };
    // Функции, у которых «занято» стенд считает по складу, а не берёт из набора (с 0.62.0): число меняется, когда сервер
    // принимают в домен и исключают. Остальные функции — как в наборе
    const LIC_LIVE = {
      servers: (dom) => kinds.implementers("vms.server/1").flatMap((k) => store.byKind(k)).filter((u) => u.domainId === dom && LIC_OWNERS.servers(u)).length,
      plugins: (dom) => store.byKind("demo_gateway/GATEWAY").filter((u) => u.domainId === dom && LIC_OWNERS.plugins(u)).length,
    };
    const licUsed = (code, d) => (LIC_LIVE[code] ? LIC_LIVE[code](d.domainId) : d.used);
    // Шаг move с checkLicense (с 0.62.0): функции, которые объект займёт в домене после переноса. Стенд знает одну — servers:
    // сервер (не камера w2c), которого принимают в домен (родитель — домен). Уже занимает в этом домене — проверки нет. Места нет
    // в строке домена (лимит домена или пул ключа против занятого в домене) или в пуле ключа (сумма доменов) — params отказа
    // LICENSE_EXCEEDED ({kind, used, total}: строка домена или пул), иначе null
    const LIC_GAINS = { servers: (u, par) => licServer(u) && !!par && par.kind === "domain" };
    function licenseMoveProblem(u, parentId) {
      const par = parentId == null ? null : store.get(parentId);
      const dom = par ? (par.kind === "domain" ? par.uid : par.domainId) : null;
      const k = dom && licenseKeys().find((x) => x.domainIds.includes(dom));
      if (!k) return null;
      for (const f of k.features) {
        if (!LIC_GAINS[f.code] || !LIC_GAINS[f.code](u, par) || (u.domainId === dom && LIC_OWNERS[f.code](u))) continue;
        const d = f.domains.find((x) => x.domainId === dom) || { domainId: dom, used: 0, limit: null };
        const used = licUsed(f.code, d), total = d.limit != null ? d.limit : f.total == null ? null : f.total;
        if (total != null && used >= total) return { kind: f.code, used, total };
        const pool = f.domains.reduce((n, x) => n + licUsed(f.code, x), 0);
        if (f.total != null && pool >= f.total) return { kind: f.code, used: pool, total: f.total };
      }
      return null;
    }
    const OWNERS_MAX = 100;
    function licensesList(q) {
      if (q.domainId === undefined) {
        if (!db.licenseKeys) return items(clone(db.licenses || []));
        // Вся система — сумма ключей по коду функции; null (без предела) у одного ключа — без предела у суммы
        const sum = new Map();
        licenseKeys().map(keyOut).forEach((k) => k.features.forEach((f) => {
          const s = sum.get(f.code) || sum.set(f.code, Object.assign({ kind: f.code }, f.label ? { label: f.label } : {}, { used: 0, total: 0 })).get(f.code);
          s.used += f.used;
          s.total = s.total == null || f.total == null ? null : s.total + f.total;
        }));
        return items([...sum.values()]);
      }
      const dom = store.get(q.domainId);
      if (!dom || dom.kind !== "domain") return notFound("Домен");
      const k = licenseKeys().find((x) => x.domainIds.includes(q.domainId));
      if (!k) return items([]);
      return items(k.features.map((f) => {
        const d = f.domains.find((x) => x.domainId === q.domainId) || { domainId: q.domainId, used: 0, limit: null };
        const test = LIC_OWNERS[f.code], used = licUsed(f.code, d);
        const all = test ? [...store.all()].filter((u) => u.domainId === q.domainId && test(u)).map((u) => u.uid).sort().slice(0, used) : [];
        return Object.assign({ kind: f.code }, f.label ? { label: clone(f.label) } : {}, { used, total: d.limit != null ? d.limit : f.total == null ? null : f.total,
          owners: all.slice(0, OWNERS_MAX), ownersTotal: all.length });
      }));
    }
    // Что стенд «прочёл» из ключа: серийный номер с DEMO — демо на 30 дней, иначе professional на год; 32 камеры и 4 точки СКУД.
    // Номер с начала FREE- или файл ключа с имени free… (0.60.0) — бесплатная версия: edition free, без срока, 16 камер, без СКУД
    // Каталоги LDAP (0.92.0): бесплатная версия их не даёт (total 0), остальные — без предела
    // Сколько каталогов даёт лицензия (0.109.0): сумма ключей, null у одного ключа — без предела; строки ldap нет — без предела
    function ldapTotal() {
      const rows = db.licenseKeys && db.licenseKeys.length ? db.licenseKeys.flatMap((k) => k.features.filter((f) => f.code === "ldap")) : (db.licenses || []).filter((x) => x.kind === "ldap");
      if (!rows.length || rows.some((x) => x.total == null)) return null;
      return rows.reduce((n, x) => n + x.total, 0);
    }
    // Каталог сверх лицензии (0.109.0): новый не создаётся, сверх числа по порядку списка не синхронизируется — 409 LICENSE_EXCEEDED
    function ldapLicenseProblem(count, field, id) {
      const total = ldapTotal();
      if (total == null || count <= total) return null;
      return problem(409, "LICENSE_EXCEEDED", "Лицензия не даёт столько каталогов", Object.assign({ params: Object.assign({ kind: "ldap", used: db.access.catalogs.length, total }, id ? { id } : {}) }, field ? { field } : {}));
    }
    const licLdap = (total) => ({ code: "ldap", label: { key: "license.ldap", text: "Каталоги LDAP", lang: "ru" }, total, domains: [] });
    function keyRead(serial) {
      if (/^(FREE-|FILE-FREE)/i.test(serial)) return { product: "free", edition: "free", expiresAt: null, state: "active", stateText: null,
        features: [{ code: "cameras", label: { key: "license.cameras", text: "Камеры", lang: "ru" }, total: 16, domains: [] },
          { code: "acfa", label: { key: "license.acfa", text: "Точки СКУД", lang: "ru" }, total: 0, domains: [] }, licLdap(0)] };
      const demo = /DEMO/i.test(serial);
      return { product: demo ? "demo" : "professional", expiresAt: iso(now() + (demo ? 30 : 365) * 86400000), state: "active", stateText: null,
        features: [{ code: "cameras", label: { key: "license.cameras", text: "Камеры", lang: "ru" }, total: demo ? 4 : 32, domains: [] },
          { code: "acfa", label: { key: "license.acfa", text: "Точки СКУД", lang: "ru" }, total: demo ? 0 : 4, domains: [] }, licLdap(null)] };
    }
    function keyCreate(body) {
      const bySerial = body.serial !== undefined, byFile = body.fileId !== undefined, byEd = body.edition !== undefined;
      if (bySerial + byFile + byEd !== 1) return problem(422, "VALIDATION_FAILED", "Нужно одно из трёх: серийный номер, файл ключа или редакция", { field: bySerial ? (byFile ? "fileId" : "edition") : byFile ? "edition" : "serial" });
      // Бесплатная версия через интернет (0.61.0): стенд «получает» ключ сам, номер — FREE- и счётчик ключей
      if (byEd && body.edition !== "free") return problem(422, "VALIDATION_FAILED", "Такой редакции сервер не знает", { field: "edition" });
      if (byEd) body = { serial: `FREE-ONLINE-${(licenseKeys().length + 1).toString().padStart(4, "0")}-${now().toString(36).toUpperCase()}` };
      let serial = bySerial || byEd ? String(body.serial).trim() : null, f = null;
      if (bySerial && !serial) return problem(422, "VALIDATION_FAILED", "Серийный номер пустой", { field: "serial" });
      if (byFile) {
        f = files.get(body.fileId);
        if (!f || f.owner !== me) return problem(422, "VALIDATION_FAILED", "Такого файла нет", { field: "fileId" });
        if (!f.claimed && f.expiresAt <= now()) return problem(410, "FILE_EXPIRED", "Срок файла вышел: загрузить файл заново", { field: "fileId" });
        if (licenseKeys().some((k) => k.fileId === f.id)) return problem(409, "IDENTIFIER_TAKEN", "Этот файл уже ключ", { field: "fileId" });
        serial = `FILE-${f.name.replace(/\.[^.]*$/, "").toUpperCase()}`;
      }
      if (licenseKeys().some((k) => k.serial === serial)) return problem(409, "IDENTIFIER_TAKEN", "Ключ с этим серийным номером уже есть", { field: bySerial ? "serial" : "fileId", params: { serial } });
      const k = Object.assign({ id: `lk-${(licenseKeys().length + 1).toString(36)}${now().toString(36)}`, serial }, keyRead(serial), { domainIds: [], version: newVersion() });
      if (f) {
        // Ключ сослался на файл: сервер забирает файл себе, срок больше не действует
        f.claimed = true;
        k.fileId = f.id;
      }
      licenseKeys().push(k);
      keyChanged(k, "added");
      return one(keyOut(k), 201);
    }
    // Файл запроса активации (0.60.0): временный файл, как у POST /files. Стенд не знает номеров, которые начинаются с UNKNOWN.
    // С 0.61.0 три вида: {domainId} — обычный запрос без номера, {serial} — на номер, {edition: free} — бесплатная версия;
    // пустое тело — бесплатная версия, как в 0.60.0. Домен в файле — все его серверы: сервер без связи — 409 SERVER_OFFLINE.
    // Сайт активации стенд не изображает: файл ключа человек загружает сам (POST /files)
    function activationRequest(body) {
      body = body || {};
      if (body.serial !== undefined && (typeof body.serial !== "string" || !body.serial.trim())) return problem(422, "VALIDATION_FAILED", "Серийный номер пустой", { field: "serial" });
      if (body.edition !== undefined && body.edition !== "free") return problem(422, "VALIDATION_FAILED", "Такой редакции сервер не знает", { field: "edition" });
      if (body.edition !== undefined && body.serial !== undefined) return problem(422, "VALIDATION_FAILED", "Бесплатная версия — без серийного номера", { field: "edition" });
      let dom = null;
      if (body.domainId !== undefined) {
        dom = store.get(body.domainId);
        if (!dom || dom.kind !== "domain") return problem(422, "VALIDATION_FAILED", "Такого домена нет", { field: "domainId" });
        const off = [...store.all()].find((u) => u.domainId === dom.uid && u.kind === "server" && u.status && u.status.link === "offline");
        if (off || (dom.status && dom.status.link === "offline")) return problem(409, "SERVER_OFFLINE", "Сервер домена без связи: файл запроса не собрать", { field: "domainId", params: off ? { targetId: off.uid } : {} });
      }
      const free = body.edition === "free" || (body.serial === undefined && body.domainId === undefined);
      const serial = body.serial === undefined ? null : body.serial.trim();
      if (serial && /^UNKNOWN/i.test(serial)) return problem(422, "VALIDATION_FAILED", "Сервер не знает этот серийный номер", { field: "serial", params: { reason: "unknownSerial" } });
      if (serial && licenseKeys().some((k) => k.serial === serial)) return problem(409, "IDENTIFIER_TAKEN", "Ключ с этим серийным номером уже есть", { field: "serial", params: { serial } });
      const what = serial || (free ? "free" : "request");
      const text = `ACTIVATION-REQUEST\nserial=${serial || (free ? "FREE" : "")}\ndomain=${dom ? dom.uid : ""}\nhid=STAND-${hashOf(me || "stand").toString(36).toUpperCase()}\n`;
      const id = `f${(++fileSeq).toString(36)}${now().toString(36)}`;
      const f = { id, name: `activation-${what}.req`, type: "application/octet-stream", size: text.length, data: text, owner: me, expiresAt: now() + FILE_TTL_MS, claimed: false };
      files.set(id, f);
      return { status: 201, body: Object.assign(fileOut(f), { url: `stub://files/${id}/${encodeURIComponent(f.name)}?t=stub-${newVersion()}` }) };
    }
    // Ссылка на файл ключа (0.60.0): у стенда — подставной адрес stub://, срок — limits.linkTtlSec экспорта или 5 минут
    function keyFileLink(id) {
      const k = licenseKeys().find((x) => x.id === id);
      if (!k) return notFound("Ключ лицензии");
      const ttl = (((db.stand || {}).exportReference || {}).limits || {}).linkTtlSec || 300;
      return { status: 200, body: { url: `stub://licenses/${k.id}/${encodeURIComponent(k.serial)}.lic?t=stub-${newVersion()}`, expiresAt: iso(now() + ttl * 1000) } };
    }
    function keyPatch(id, body, headers) {
      const k = licenseKeys().find((x) => x.id === id);
      if (!k) return notFound("Ключ лицензии");
      const bad = precondition(k, headers);
      if (bad) return bad;
      const doms = body.domainIds !== undefined ? body.domainIds : k.domainIds;
      const at = doms.findIndex((d, i) => { const u = store.get(d); return !u || u.kind !== "domain" || doms.indexOf(d) !== i; });
      if (at >= 0) return problem(422, "VALIDATION_FAILED", "Такого домена нет или он назван дважды", { field: `domainIds.${at}` });
      const lat = (body.limits || []).findIndex((l) => !doms.includes(l.domainId) || !k.features.some((f) => f.code === l.feature));
      if (lat >= 0) return problem(422, "VALIDATION_FAILED", "Лимит — только домену ключа и функции ключа", { field: `limits.${lat}` });
      // Домен с другого ключа уходит с него в том же вызове
      licenseKeys().filter((x) => x !== k && x.domainIds.some((d) => doms.includes(d))).forEach((x) => {
        x.domainIds = x.domainIds.filter((d) => !doms.includes(d));
        x.features.forEach((f) => (f.domains = f.domains.filter((d) => !doms.includes(d.domainId))));
        x.version = newVersion();
        keyChanged(x, "changed");
      });
      k.domainIds = doms.slice();
      k.features.forEach((f) => {
        f.domains = doms.map((d) => f.domains.find((x) => x.domainId === d) || { domainId: d, used: 0, limit: null, observedAt: iso(now()) });
      });
      (body.limits || []).forEach((l) => {
        const d = k.features.find((f) => f.code === l.feature).domains.find((x) => x.domainId === l.domainId);
        d.limit = l.limit;
      });
      k.version = newVersion();
      keyChanged(k, "changed");
      return one(keyOut(k));
    }
    function keyDelete(id, headers) {
      const k = licenseKeys().find((x) => x.id === id);
      if (!k) return notFound("Ключ лицензии");
      const bad = precondition(k, headers);
      if (bad) return bad;
      db.licenseKeys = licenseKeys().filter((x) => x !== k);
      // Файл ключа снова временный: ключ можно вернуть тем же fileId, пока не вышел новый срок
      const f = k.fileId && files.get(k.fileId);
      if (f) Object.assign(f, { claimed: false, expiresAt: now() + FILE_TTL_MS });
      keyChanged(k, "removed");
      return { status: 204, body: null };
    }
    // ETag /kinds — хэш описаний и профилей (kinds.etag) и раскладок набора: другая раскладка — другой тег
    function kindsTag() {
      const base = kinds.etag();
      return db.layouts ? `${base.slice(0, -1)}-${hashOf(JSON.stringify(db.layouts)).toString(36)}"` : base;
    }
    function kindsList(headers) {
      const tag = kindsTag();
      if (parseMatch(headers["if-none-match"]) === parseMatch(tag)) return { status: 304, body: null, headers: { ETag: tag, Vary: "Accept-Language" } };
      const body = { items: clone(kinds.list()), profiles: clone(kinds.profiles()) };
      if (db.layouts) body.layouts = clone(db.layouts);
      return { status: 200, body, headers: { ETag: tag, Vary: "Accept-Language" } };
    }
    // Один вид: ETag — тот же тег, что у списка
    function kindOne(code, headers) {
      const k = kinds.get(code);
      if (!k) return notFound(`Вид ${code}`);
      const tag = kindsTag();
      if (parseMatch((headers || {})["if-none-match"]) === parseMatch(tag)) return { status: 304, body: null, headers: { ETag: tag, Vary: "Accept-Language" } };
      return { status: 200, body: clone(k), headers: { ETag: tag, Vary: "Accept-Language" } };
    }
    // Страница плагина (UnitKind.setupUi) у объекта: описание вида называет вид объекта (kinds; нет поля — только свой вид)
    const setupUiOf = (u) => {
      const su = (kinds.get(u.kind) || {}).setupUi;
      return su && (!su.kinds || su.kinds.includes(u.kind)) ? su : null;
    };
    // Право на страницу по setupUi.mode: страница в карточке (iframe) — view, правку пишет клиент своим правом; tab — edit
    const setupUiLevel = (su) => (su.mode === "iframe" ? "view" : "edit");
    // Адрес на одно открытие: постоянный url вида (или адрес стенда) с объектом, языком и разовым ключом t.
    // Стенд без url: у iframe — относительный адрес тестовой страницы плагина, у tab — заглушка stub://
    let setupUiSeq = 0;
    function setupUiLink(u, headers) {
      const su = setupUiOf(u);
      if (!su) return notFound("Страница плагина у вида");
      const iframe = su.mode === "iframe";
      const denied = rightProblem(u, { level: setupUiLevel(su) }, iframe ? "Странице подсистемы нужен уровень view" : "Странице плагина нужен уровень edit");
      if (denied) return denied;
      const plugin = encodeURIComponent(((kinds.get(u.kind) || {}).origin || {}).plugin || u.kind);
      const base = su.url || (iframe ? `api/plugins/${plugin}/setup/index.html` : `stub://plugin/${plugin}/setup`);
      const lang = String((headers || {})["accept-language"] || "ru").split(/[,;-]/)[0].trim().toLowerCase() || "ru";
      const token = `${(++setupUiSeq).toString(36)}${now().toString(36)}`;
      const q = new URLSearchParams({ type: u.kind, id: u.uid, lang, t: token }).toString();
      const body = { url: base + (base.includes("?") ? "&" : "?") + q, expiresAt: iso(now() + 5 * 60000) };
      if (iframe) body.readOnly = !!rightProblem(u, { level: "edit" }, "");
      return { status: 200, body };
    }
    // Страница раздела (AppSection.setupUi): адрес с разделом, языком и разовым ключом. Стенд — тестовая страница в api/plugins/<код раздела>
    function sectionSetupUiLink(sectionId, headers) {
      const sec = ((db.reference.capabilities || {}).sections || []).find((x) => x.id === sectionId);
      if (!sec || !sec.setupUi) return notFound("Страница раздела");
      const lang = String((headers || {})["accept-language"] || "ru").split(/[,;-]/)[0].trim().toLowerCase() || "ru";
      const token = `${(++setupUiSeq).toString(36)}${now().toString(36)}`;
      const q = new URLSearchParams({ section: sec.id, lang, t: token }).toString();
      return { status: 200, body: { url: `api/plugins/${encodeURIComponent(sec.id)}/setup/index.html?${q}`, expiresAt: iso(now() + 5 * 60000), readOnly: false } };
    }
    // Секреты старых путей сервер держит отдельно (secrets): пароль устройства и тома, секрет облачного тома
    const keptSecrets = (u) => {
      const t = tableOf(u.kind);
      if (t !== "devices" && t !== "volumes") return [];
      return [secrets.has(u.uid) && "password", t === "volumes" && secrets.has(u.uid + ":secret") && "secret"].filter(Boolean);
    };
    // Наследуемое свойство (x-inherit): своё значение объекта, иначе — из документа домена (вид с shape: document, в нём раздел
    // с кодом вида объекта), иначе — умолчание схемы. Документ домена ищется по виду документа: их мало, домен целиком не проходится
    function inheritedOf(u, shown) {
      const names = kinds.inheritNames(u.kind);
      if (!names.length) return null;
      const docs = kinds.documentKinds().flatMap((k) => store.byKind(k)).filter((d) => d.domainId === u.domainId);
      const p = (kinds.get(u.kind).schema || {}).properties || {};
      const out = {};
      names.forEach((name) => {
        if (name in props(u)) return (out[name] = { from: "unit" });
        const doc = docs.find((d) => props(d)[u.kind] && typeof props(d)[u.kind] === "object" && name in props(d)[u.kind]);
        if (doc) {
          shown[name] = clone(props(doc)[u.kind][name]);
          out[name] = { from: "domain", uid: doc.uid, version: doc.version };
        } else if ("default" in p[name]) {
          shown[name] = clone(p[name].default);
          out[name] = { from: "default" };
        }
      });
      return out;
    }
    /* Права вошедшего (0.97.0): GET /me → rights и Unit.denied. С 0.109.0 запрет — и отказ: правка, удаление, перенос,
       папки и создание, которые denied называет, — 403 PERMISSION_DENIED (denialErr) */
    const UR = ["NO", "DEV", "ALL"];
    // Действующие роли вошедшего: считаются один раз на запрос, иначе список объектов искал бы их заново на каждом
    let mineNow = null;
    function mine() {
      if (!mineNow) {
        const ids = myRoleIds();
        mineNow = { admin: holdsAdmin(db.access, me), roles: db.access.roles.filter((r) => ids.includes(r.id)) };
      }
      return mineNow;
    }
    function myRights() {
      const { admin, roles } = mine();
      const feat = [...new Set(roles.flatMap((r) => r.global.feat))];
      const levels = roles.filter((r) => r.global.feat.includes("USERS_RIGHTS_SETUP")).map((r) => r.global.ur);
      const own = ((db.reference.capabilities || {}).features || []).includes("accessUserRights");
      const ur = admin ? "ALL" : own ? UR[Math.max(0, ...levels.map((x) => UR.indexOf(x)))] : levels.length ? "ALL" : "NO";
      return { admin, feat, ur };
    }
    // Функция роли, которой настраивают объекты вида. null — только администратор
    function setupFeature(kind) {
      const is = (p) => !!kinds.profileOf(kind, p);
      if (is("core.folder/1")) return null;
      if (is("vms.archive/1") || is("vms.volume/1")) return "ARCHIVES_SETUP";
      if (is("vms.detector/1") || is("vms.subdetector/1")) return "DETECTORS_SETUP";
      // Сценарии и задания — часть «Автоматизации», как правила
      if (is("core.task/1") || is("core.step/1")) return "PROGRAMMING_SETUP";
      // Скрипт сервера — тоже: сверх функции нужен уровень на сервер (setupNeed профиля)
      if (is("vms.script/1")) return "PROGRAMMING_SETUP";
      return is("core.domain/1") ? "SETTINGS_SETUP" : "DEVICES_SETUP";
    }
    // Камера, чей уровень решает за объект: сама камера или та, на которой он стоит
    function cameraOver(u) {
      const seen = new Set();
      for (let x = u; x && !seen.has(x.uid); x = x.parentId == null ? null : store.get(x.parentId)) {
        if (kinds.profileOf(x.kind, "vms.camera/1")) return x;
        seen.add(x.uid);
      }
      return null;
    }
    // Что у вида вообще можно: запрет называют только на то, что у вида есть
    const deniableMemo = new WeakMap();
    function deniable(kind) {
      const desc = kinds.get(kind);
      if (!deniableMemo.has(desc)) {
        const caps = desc.capabilities || [];
        deniableMemo.set(desc, {
          edit: caps.includes("rename") || Object.values((desc.schema || {}).properties || {}).some((p) => !p.readOnly),
          structure: ["delete", "move"].filter((c) => caps.includes(c)),
          folders: caps.includes("folders"),
          actions: (desc.actions || []).filter((a) => unitCommand(kind, a.id)).map((a) => ({ id: a.id, need: engine.rightOf(a, kind), feature: actionFeatureOf(kind, a.id) })).filter((a) => a.need || a.feature),
        });
      }
      return deniableMemo.get(desc);
    }
    // Запись камеры в хранилища настраивает ARCHIVES_SETUP, остальное у камеры — DEVICES_SETUP
    const RECORDING = ["archiveId", "recordMode", "stream", "replicaFrom", "replicaOnDemand", "retentionDays", "minDepthDays", "preRecordSec", "decimation", "extraArchives", "recordScheduleId", "audioDeviceId"];
    // Камеру меняют с полным доступом; её детекторы и запись — где уровень даёт хоть что-то (RoleGlobal.feat)
    function cameraNeed(feature) {
      if (feature === "DEVICES_SETUP") return { cls: "cam", level: "FULL" };
      const level = feature === "DETECTORS_SETUP" || feature === "ARCHIVES_SETUP" ? (((db.reference.access || {}).levels || {}).cam || [])[1] : null;
      return level ? { cls: "cam", level } : null;
    }
    // Уровень, который профиль вида требует на сам объект сверх функции (хук setupNeed: объект СКУД — CONF класса acfa), или null
    const setupNeedOf = (u, feature) => hooksOf(u.kind).map((h) => h.setupNeed && h.setupNeed(u, feature, pctx)).find(Boolean) || null;
    const named = (need) => ({ class: need.cls, level: need.level });
    // Чего не хватает для функции feature на объекте u: {feature}, {right}, {} (только администратор) или null — хватает.
    // Функция действует вместе с уровнем той же роли: функция одной роли и уровень другой права не дают.
    // fresh — объект ещё не создан: судят функция и уровень объекта, на котором он встанет, без уровня самого объекта
    function lackOf(u, feature, fresh) {
      if (feature === null) return {};
      const roles = mine().roles.filter((r) => r.global.feat.includes(feature));
      if (!roles.length) return { feature };
      const need = cameraNeed(feature), camera = need && cameraOver(u);
      if (camera && !roles.some((r) => engine.roleAllows(r.id, camera.uid, need))) return { right: named(need) };
      // Камера дала право (или камеры нет) — уровень, которого требует профиль объекта (с профиля vms.acs/1 1.4). Уровень на
      // другой объект (at: у скрипта — его сервер) судят и у нового объекта
      const own = setupNeedOf(u, feature);
      if (!own || (fresh && !("at" in own))) return null;
      // Объекта at ещё нет (скрипт в children нового сервера): уровень судить не на чем — только администратор
      if ("at" in own && !own.at) return {};
      return roles.some((r) => engine.roleAllows(r.id, own.at || u.uid, own)) ? null : { right: named(own) };
    }
    // Функция вида, которой настраивают его объекты: списки лиц и номеров — «Распознавание», если она есть в справочнике (0.109.0)
    function kindFeature(kind) {
      const f = setupFeature(kind);
      // Список лиц или номеров — вид с записями и их числом (entries, entryCount), как у счёта записей в unitView
      const list = !!((((kinds.get(kind) || {}).schema || {}).properties || {}).entryCount);
      return list && f === "DEVICES_SETUP" && ((db.reference.access || {}).features || []).includes("REALTIME_RECOGNITION_SETUP") ? "REALTIME_RECOGNITION_SETUP" : f;
    }
    function deniedOf(u) {
      if (!kinds.get(u.kind) || mine().admin) return [];
      const is = (p) => !!kinds.profileOf(u.kind, p);
      const can = deniable(u.kind), out = [];
      const having = (f) => mine().roles.filter((r) => r.global.feat.includes(f));
      const lack = (feature) => lackOf(u, feature, false);
      const lacks = lack(kindFeature(u.kind));
      // Состав домена: серверы и сами домены — своя функция
      const ofDomain = is("vms.server/1") || is("core.domain/1");
      const structure = ofDomain ? lack("DOMAIN_MANAGING_OPS") : lacks;
      const record = is("vms.camera/1") ? lack("ARCHIVES_SETUP") : lacks;
      if (lacks && can.edit) out.push(Object.assign({ ability: "edit" }, lacks, record ? {} : { except: RECORDING.slice() }));
      else if (record && can.edit) out.push(Object.assign({ ability: "edit" }, record, { fields: RECORDING.slice() }));
      if (structure) can.structure.forEach((ability) => out.push(Object.assign({ ability }, structure)));
      if (can.folders) out.push({ ability: "folders" });
      const judged = new Map();
      can.actions.forEach(({ id, need, feature }) => {
        if (feature && !having(feature).length) return out.push({ ability: `action:${id}`, feature });
        if (!need) return;
        const key = `${need.cls}:${need.level}`;
        if (!judged.has(key)) judged.set(key, mine().roles.some((r) => engine.roleAllows(r.id, u.uid, need)));
        if (!judged.get(key)) out.push({ ability: `action:${id}`, right: named(need) });
      });
      return out;
    }
    // Запрет → ошибка строки: 403 PERMISSION_DENIED, params — feature или right, как в UnitDenial; нет обоих — только администратор
    const denialToErr = (d, field) => Object.assign(err("PERMISSION_DENIED", field, Object.assign({ ability: d.ability }, d.feature ? { feature: d.feature } : {}, d.right ? { right: clone(d.right) } : {})), { status: 403 });
    // Что правка меняет: имя и свойства, значение которых другое (то же значение — не правка)
    // Значение, которое ответ этому пользователю не отдаёт (код скрипта без права), — правка всегда: иначе 200 подтверждал бы догадку
    function editTouched(u, patch) {
      const out = [];
      if (patch.name !== undefined && patch.name !== u.name) out.push("name");
      Object.keys(patch.properties || {}).forEach((k) => (!sameJson(patch.properties[k], props(u)[k]) || unseen(u, k)) && out.push(k));
      return out;
    }
    // Скрипт исполняет код: откат и повтор судят право на него так же, как прямой запрос
    const isScript = (kind) => !!kinds.profileOf(kind, "vms.script/1");
    // Код скрипта записан, но в ответе этому пользователю его нет (view профиля). Только скрипт: у других видов профиль снимает
    // поля и по другим причинам, их правка — как раньше
    const unseen = (u, name) => isScript(u.kind) && props(u)[name] !== undefined && !(name in unitView(u).properties);
    // Шаг заводит, меняет, возвращает или снимает скрипт
    const withScript = (spec) => !!spec && (isScript(spec.kind) || (spec.children || []).some(withScript));
    const scriptStep = ({ targetId, req }) =>
      withScript(req.createUnit) || (req.restore || []).some((s) => isScript(s.unit.kind)) ||
      (store.has(targetId) && isScript(store.get(targetId).kind)) || (store.has(req.unitRemove) && unitSubtree(store.get(req.unitRemove)).some((x) => isScript(x.kind)));
    // Операция идёт и после смены пользователя сессии, а мог бы шаг исполнить код с правом вошедшего. Шаг со скриптом судят
    // правом автора операции; автора больше нет — отказ
    function asAuthor(op, item, run) {
      if (op.actor === myLogin() || !scriptStep(item)) return run();
      const author = db.access.users.find((u) => u.login === op.actor), was = me;
      if (!author) return Object.assign(item, { state: "fail", code: "PERMISSION_DENIED" });
      me = author.id;
      mineNow = null;
      try {
        return run();
      } finally {
        me = was;
        mineNow = null;
      }
    }
    // С 0.109.0: запрет из Unit.denied — отказ. ability — edit, delete, move, folders; у edit судится только то, что правка меняет
    function denialErr(u, ability, patch) {
      if (!kinds.get(u.kind) || mine().admin) return null;
      const touched = ability === "edit" ? editTouched(u, patch || {}) : null;
      if (touched && !touched.length) return null;
      if (ability === "folders" && patch && sameJson([...new Set(patch.folders || [])].sort(), [...new Set(u.folders || [])].sort())) return null;
      const hit = deniedOf(u).filter((d) => d.ability === ability).find((d) => !touched || (d.fields ? touched.some((k) => d.fields.includes(k)) : !d.except || touched.some((k) => !d.except.includes(k))));
      if (!hit) return null;
      const field = ability === "edit" ? (touched[0] === "name" ? "/name" : `/properties/${esc(touched.find((k) => k !== "name"))}`) : ability === "folders" ? "/folders" : ability === "move" ? "/parentId" : undefined;
      return denialToErr(hit, field);
    }
    // Создание: судит функция вида и уровень камеры, на которой объект встанет; папку создаёт администратор
    function createDenialErr(spec, parent) {
      if (!kinds.get(spec.kind) || mine().admin) return null;
      const lack = lackOf({ uid: null, kind: spec.kind, parentId: parent ? parent.uid : null }, kindFeature(spec.kind), true);
      return lack ? denialToErr(Object.assign({ ability: "create" }, lack), "/kind") : null;
    }
    // Объект в ответе: значений секретов (writeOnly) нет — только secrets[имя] = true. Вид без описания — свойства как есть.
    // Наследуемые свойства (x-inherit) — со значением, откуда оно, — в inherited
    function unitView(u, extra) {
      const hide = new Set(kinds.get(u.kind) ? kinds.secretNames(u.kind) : []);
      const out = { uid: u.uid, kind: u.kind, parentId: u.parentId == null ? null : u.parentId, name: u.name, domainId: u.domainId == null ? null : u.domainId };
      if (u.folders && u.folders.length) out.folders = u.folders.slice();
      out.version = u.version;
      const shown = {}, set = Object.assign({}, u.secrets || {});
      Object.keys(props(u)).forEach((key) => {
        const v = props(u)[key];
        if (!hide.has(key)) shown[key] = clone(v);
        else if (v != null && v !== "") set[key] = true;
      });
      keptSecrets(u).forEach((n) => (set[n] = true));
      const inherited = kinds.get(u.kind) ? inheritedOf(u, shown) : null;
      // С 0.42.0: entryCount у списка лиц и номеров — число записей; считает сервер, а не хранит, чтобы не разойтись с entries
      if (Array.isArray(props(u).entries) && ((kinds.get(u.kind) || {}).schema || {}).properties && kinds.get(u.kind).schema.properties.entryCount) shown.entryCount = props(u).entries.length;
      out.properties = shown;
      if (Object.keys(set).length) out.secrets = set;
      if (inherited && Object.keys(inherited).length) out.inherited = inherited;
      // Что правится у объекта сейчас (уже, чем схема вида): карта камеры w2c, обычное встроенное хранилище, камера w2c
      if (Array.isArray(u.writable)) out.writable = u.writable.slice();
      if (u.status && Object.keys(u.status).length) out.status = clone(u.status);
      out.hasChildren = unitHasKids(u); // как в дереве: скрытое раскладкой (потоки) и документы дочерними не считаются
      // Что можно сейчас (capabilities): стенд ставит только setupUi — страница есть и у человека есть её право (setupUiLevel)
      const su = setupUiOf(u);
      if (su && !rightProblem(u, { level: setupUiLevel(su) }, "")) out.capabilities = ["setupUi"];
      const denied = deniedOf(u);
      if (denied.length) out.denied = denied;
      // Вычисляемое профилем (status.observed): итог круга домена, держатель тома
      hooksOf(u.kind).forEach((h) => h.view && h.view(out, pctx));
      return Object.assign(out, extra || {});
    }
    // Поиск q: имя, short (если оно есть у вида), uid, свойства с x-search; fields — где искать. Ответ — где нашлось
    // Где нашлось q: имя, short, свойства x-search, uid. uid — только целиком: часть uid (цифра «1») есть почти у каждого
    // объекта, а /devices?q= базы по id не искал. Так q без fields находит то же, что база (имя, номер, адрес, производитель, модель)
    // Поля поиска вида: запомнены по описанию вида (новое описание — новый объект, kinds.put), иначе собираются на каждый объект
    const searchNamesMemo = new WeakMap();
    function searchNamesOf(k) {
      let n = searchNamesMemo.get(k);
      if (!n) searchNamesMemo.set(k, (n = ["name"].concat("short" in ((k.schema || {}).properties || {}) ? ["short"] : [], kinds.searchNames(k.kind).filter((x) => x !== "short"), ["uid"])));
      return n;
    }
    function matchOf(u, text, fields) {
      const k = kinds.get(u.kind);
      const names = k ? searchNamesOf(k) : ["name"].concat((k ? "short" in ((k.schema || {}).properties || {}) : "short" in props(u)) ? ["short"] : [], k ? kinds.searchNames(u.kind).filter((n) => n !== "short") : [], ["uid"]);
      const value = (f) => (f === "name" ? u.name : f === "uid" ? u.uid : props(u)[f]);
      const hit = (f) => (f === "uid" ? String(text).trim().toLowerCase() === u.uid.toLowerCase() : textHit(text, Array.isArray(value(f)) ? value(f).join(" ") : value(f)));
      return names.find((f) => (!fields || fields.includes(f)) && hit(f)) || null;
    }
    // noDetector — флаг или код вида детектора: перечень свойства detectorKind видов профиля vms.detector/1
    const detectorCodes = () => new Set(kinds.list().filter((k) => kinds.profileOf(k.kind, "vms.detector/1")).flatMap((k) => ((((k.schema || {}).properties || {}).detectorKind || {}).enum || [])));
    const flagBad = (q) => ["noFolder", "noRecord", "noArchive", "noDetector"].find((n) => q[n] !== undefined && q[n] !== "true" && q[n] !== "false" && !(n === "noDetector" && detectorCodes().has(q[n])));
    const isCamera = (u) => kinds.profileOf(u.kind, "vms.camera/1");
    // Детекторы камеры — дочерние и серверные (ссылка x-ref на камеру); code — только этого вида
    const hasDetector = (u, code) => store.byParent(u.uid).concat(store.byRef(u.uid)).some((d) => isDetector(d) && (!code || props(d).detectorKind === code));
    function unitStatusHit(u, words) {
      const link = (u.status && u.status.link) || "unknown", obs = (u.status && u.status.observed) || {};
      const on = props(u).enabled !== false, lic = !!obs.licenseExceeded, sig = link !== "offline";
      return words.some((w) => (w === link ? true : w === "off" ? !on : w === "license" ? on && lic : w === "nosignal" ? on && !lic && !sig : w === "run" ? on && !lic && sig : false));
    }
    // Отбор строки: false — мимо, true — подходит, {field} — подходит по q
    function unitFilter(q) {
      const list = (v) => String(v).split(",").filter(Boolean);
      const kindSet = q.kind ? new Set(list(q.kind)) : null;
      const implSet = q.implements ? new Set(list(q.implements).flatMap((p) => kinds.implementers(p))) : null;
      const words = q.status ? list(q.status) : null;
      const fields = q.fields ? list(q.fields) : null;
      const noFolder = q.noFolder === "true", noRecord = q.noRecord === "true", noArchive = q.noArchive === "true";
      const noDet = q.noDetector === "true" || (q.noDetector !== undefined && q.noDetector !== "false"), detCode = noDet && q.noDetector !== "true" ? q.noDetector : null;
      const hidden = hiddenServers();
      // Объекты без права view отсеяны дверью (стенд: stand.hiddenIds): страница короче limit и бывает пустой при живом nextCursor
      const noView = new Set(db.stand.hiddenIds || []);
      const folderFree = (u) => !u.parentId && !(u.folders || []).length &&
        (tableOf(u.kind) === "devices" ? folderable(legacy.view(u)) : ((kinds.get(u.kind) || {}).capabilities || []).includes("folders"));
      const filtered = !!(q.q || kindSet || implSet || words || q.domainId || noFolder || noRecord || noArchive || noDet);
      const hit = (u) => {
        if ((kindSet && !kindSet.has(u.kind)) || (implSet && !implSet.has(u.kind)) || (q.domainId && u.domainId !== q.domainId)) return false;
        if ((words && !unitStatusHit(u, words)) || (noFolder && !folderFree(u)) || (noRecord && !(isCamera(u) && !recording(props(u)))) || (noArchive && !(isCamera(u) && !props(u).archiveId && !(props(u).extraArchives || []).length)) || (noDet && !(isCamera(u) && !hasDetector(u, detCode)))) return false;
        // Без связи с доменом сервер входа видит только свой кластер: чужие серверы и то, что на них, не показываются
        if (hidden.size && (hidden.has(u.uid) || hidden.has(serverOfUnit(u)))) return false;
        if (noView.has(u.uid)) return false;
        if (!q.q) return true;
        const field = matchOf(u, q.q, fields);
        return field ? { field } : false;
      };
      return { hit, filtered };
    }
    // Разделы склада для прохода без члена: порядок — байты uid, не сдвигается вставкой. Разделы держат uid, а не объекты:
    // замена объекта (смена статуса, правка) их не трогает. Собираются один раз на склад, дальше ведутся по месту — склад
    // сообщает, что uid пришёл или ушёл (onMembers). На xl это миллион uid: пересборка на каждую запись — 0,2–0,4 с
    let unitParts = null, unitPartsOf = null, partsWarm = null;
    function partsPlace(parts, uid, added) {
      const list = parts[partOf(uid)];
      let lo = 0, hi = list.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < uid) lo = mid + 1; else hi = mid; }
      const has = list[lo] === uid;
      if (added && !has) list.splice(lo, 0, uid);
      else if (!added && has) list.splice(lo, 1);
    }
    function partsMember(uid, added) {
      if (uid === null) { unitParts = null; partsWarm = null; return; }
      if (partsWarm) partsWarm.pending.push([uid, added]);
      else if (unitParts) partsPlace(unitParts, uid, added);
    }
    // Сборка по шагам: раскладка uid по разделам, затем сортировка разделов, затем то, что пришло и ушло за время сборки.
    // step(deadline) — до срока, true — готово. Раздел — через partOf: хеши запоминаются в простое и нужны и дереву (partKey
    // у детей домена на xl — сотни тысяч строк)
    function partsBuild() {
      const n = partsCount(), parts = Array.from({ length: n }, () => []), it = store.all();
      let sorted = 0, filled = false;
      const w = {
        store, parts, pending: [],
        step(deadline) {
          let i = 0;
          while (!filled) {
            const x = it.next();
            if (x.done) { filled = true; break; }
            parts[partOf(x.value.uid)].push(x.value.uid);
            if (++i % 4096 === 0 && workNow() > deadline) return false;
          }
          while (sorted < n) {
            parts[sorted++].sort();
            if (sorted % 64 === 0 && workNow() > deadline) return false;
          }
          w.pending.forEach(([uid, added]) => partsPlace(parts, uid, added));
          w.pending = [];
          return true;
        },
      };
      return w;
    }
    function partsDone(w) {
      unitParts = w.parts;
      unitPartsOf = w.store;
      if (partsWarm === w) partsWarm = null;
    }
    // Большой стенд: разделы собираются заранее, в простое страницы кусками по 30 мс, а не первым запросом прохода. Запрос
    // до конца сборки доделывает её сам
    function unitPartsWarm() {
      if (!db.stand.large || typeof setTimeout !== "function") return;
      const w = (partsWarm = partsBuild());
      const tick = () => {
        if (partsWarm !== w || w.store !== store) return;
        if (w.step(workNow() + 30)) partsDone(w);
        else setTimeout(tick, 0);
      };
      setTimeout(tick, 0);
    }
    function unitPartsList() {
      if (unitParts && unitPartsOf === store && unitParts.length === partsCount()) return unitParts;
      const w = partsWarm && partsWarm.store === store ? partsWarm : (partsWarm = partsBuild());
      w.step(Infinity);
      partsDone(w);
      return unitParts;
    }
    // Порядок перечня по профилю: домены и серверы — как /domains и /servers базы (порядок таблицы: заведённый и принятый
    // в домен сервер — последним), сначала домены, потом серверы; остальное — по разделам (partKey), как /folders, /archives,
    // /volumes базы. Номер в таблице — с запасом под курсор, ключ — строка
    const rankOf = new Map();
    function tableRank(u) {
      const t = tableOf(u.kind);
      if (t !== "domains" && t !== "servers") return `2:${partKey(u.uid)}`;
      // Номера таблицы — заново, когда таблица сменилась (приём сервера пересобирает db.servers) или выросла
      let r = rankOf.get(t);
      if (!r || r.list !== db[t] || r.n !== db[t].length) rankOf.set(t, (r = { list: db[t], n: db[t].length, at: new Map(db[t].map((x, i) => [x.id, i])) }));
      const at = r.at.has(u.uid) ? r.at.get(u.uid) : -1;
      return `${t === "domains" ? 0 : 1}:${String(at < 0 ? 99999999 : at).padStart(8, "0")}:${u.uid}`;
    }
    // GET /units: ids — по записи; parentId, folderId, ref, serverId, archiveId — один член из индекса склада, порядок по
    // имени; остальное — разделы склада, с отбором — ограниченный проход: не меньше scanPartsMax разделов, дальше страница
    // дописывается до limit или до бюджета времени SCAN_BUDGET_MS
    function unitsPage(q) {
      const limit = limitOf(q);
      if (limit === null) return limitBad();
      const flag = flagBad(q);
      if (flag) return problem(422, "VALIDATION_FAILED", flag === "noDetector" ? "noDetector — true, false или код вида детектора" : `${flag} — true или false`, { field: flag });
      if (q.ids !== undefined) {
        const ids = String(q.ids).split(",").filter(Boolean);
        if (ids.length > db.reference.limits.idsMax) return problem(422, "VALIDATION_FAILED", "Больше, чем idsMax", { field: "ids" });
        return { status: 200, body: { items: ids.map((id) => store.get(id)).filter(Boolean).map((u) => unitView(u)) } };
      }
      const { hit, filtered } = unitFilter(q);
      const show = ([u, m]) => unitView(u, m === true ? null : { match: m });
      const MEMBER = {
        parentId: [(v) => store.byParent(v), (u, v) => u.parentId === v],
        folderId: [(v) => store.byFolder(v), (u, v) => (u.folders || []).includes(v)],
        ref: [(v) => store.byRef(v), (u, v) => kinds.refsOf(u).some((r) => r.uid === v)],
        serverId: [(v) => store.byRef(v).filter((u) => serverOfUnit(u) === v), (u, v) => serverOfUnit(u) === v],
        archiveId: [(v) => store.byRef(v).filter((u) => writesInto(u, v)), (u, v) => writesInto(u, v)],
      };
      const members = Object.keys(MEMBER).filter((n) => q[n] !== undefined);
      if (members.length) {
        const [first, ...rest] = members;
        const rows = MEMBER[first][0](q[first]).filter((u) => rest.every((n) => MEMBER[n][1](u, q[n]))).map((u) => [u, hit(u)]).filter((x) => x[1]);
        return pageList(q, "units", rows, ([u]) => `${u.name} ${u.uid}`, show);
      }
      // Только implements (можно с domainId): строки из индекса вида, порядок тот же (раздел, uid), страницы полные. Это чтение
      // по профилю вместо таблиц базы (/domains, /servers, /folders, /archives, /volumes), у которых первая страница полная.
      // kind= — отбор, как /devices?type= базы: ограниченный проход ниже. Иначе первая страница kind= несёт больше строк, чем
      // в базе, и кэш формы (выбор цели правила читает одну страницу по виду) расходится с базой — с ним и дерево
      if (q.implements && !q.kind && !(q.q || q.status || q.noFolder === "true" || q.noRecord === "true" || q.noArchive === "true" || (q.noDetector !== undefined && q.noDetector !== "false"))) {
        const ks = String(q.implements).split(",").filter(Boolean).flatMap((pr) => kinds.implementers(pr));
        const rows = [...new Set(ks)].flatMap((k) => store.byKind(k)).map((u) => [u, hit(u)]).filter((x) => x[1]);
        return pageList(q, "units-kind", rows, ([u]) => tableRank(u), show);
      }
      // kind= вместе с domainId (и без других отборов): объекты названных видов одного домена — из индекса вида, в порядке
      // разделов (partKey), страницы полные. Нужно узким чтениям по виду в домене (держатель удержаний читает два-три вида
      // хранилищ вместо всех хранилищ домена). kind= без domainId — по-прежнему ограниченный проход, как type у /devices
      if (q.kind && q.domainId && !q.implements && !(q.q || q.status || q.noFolder === "true" || q.noRecord === "true" || q.noArchive === "true" || (q.noDetector !== undefined && q.noDetector !== "false"))) {
        const ks = [...new Set(String(q.kind).split(",").filter(Boolean))];
        const rows = ks.flatMap((k) => store.byKind(k)).map((u) => [u, hit(u)]).filter((x) => x[1]);
        return pageList(q, "units-kind", rows, ([u]) => tableRank(u), show);
      }
      const scope = scopeOf("units", q), cur = cursorRead(q, scope);
      if (cur.bad) return cur.bad;
      const parts = unitPartsList();
      const at = cur.at || { p: 0, a: null };
      // С отбором: не меньше scanPartsMax разделов (и хотя бы один — проход всегда движется), дальше — до limit или до
      // бюджета времени. stand.sparsePages — бэкенд, который страницу не дописывает: ровно scanPartsMax разделов, пустая
      // страница с nextCursor (её клиент обязан выдерживать — tests/api-pages.js)
      const minParts = filtered ? Math.max(1, db.reference.limits.scanPartsMax) : Infinity;
      const until = filtered && !db.stand.sparsePages ? workNow() + SCAN_BUDGET_MS : null;
      const more = () => seen < minParts || (until !== null && workNow() < until);
      const out = [];
      let p = at.p, after = at.a, seen = 0, stopped = null;
      for (; p < parts.length && !stopped && more(); ) {
        const list = parts[p];
        for (let i = 0; i < list.length; i++) {
          if (after !== null && list[i] <= after) continue;
          const u = store.get(list[i]);
          if (!u) continue;
          const m = hit(u);
          if (!m) continue;
          out.push([u, m]);
          if (out.length === limit) {
            stopped = { p, a: u.uid };
            break;
          }
        }
        if (!stopped) {
          p++;
          seen++;
          after = null;
        }
      }
      const body = { items: out.map(show) };
      if (stopped) {
        // Есть ли что дальше — смотрим остаток, пока не вышел бюджет. Не успели — курсор: пустая следующая страница законна
        let left = false;
        for (let i = stopped.p; i < parts.length && !left; i++) {
          if (until !== null && i > stopped.p && workNow() >= until) {
            left = true;
            break;
          }
          left = parts[i].some((uid) => { if (!(i > stopped.p || uid > stopped.a)) return false; const u = store.get(uid); return !!u && !!hit(u); });
        }
        if (left) body.nextCursor = cursorMake(scope, stopped, cur.exp);
      } else if (p < parts.length) body.nextCursor = cursorMake(scope, { p, a: null }, cur.exp);
      if (!filtered) body.total = store.size();
      return { status: 200, body };
    }
    // Что можно создать под объектом: виды, у которых его вид — в createParents. Вид устройства, которого система не
    // объявила, — нет; единица СКУД под родителем с dynamicCreate — если её называют шаблоны единиц родителя (unitOptions)
    function creatableOf(u) {
      const parent = tableOf(u.kind) === "devices" ? legacy.view(u) : null;
      const options = parent && (kinds.get(u.kind) || {}).dynamicCreate ? hAcs.unitOptionsFor(parent, pctx) : null;
      return kinds.creatable(u.kind).map((kind) => {
        const no = (reason) => ({ kind, allowed: false, reason });
        if (options && unitType(kind) && !options.some((o) => o.type === kind)) return no("NOT_SUPPORTED");
        // С профиля vms.subdetector/1 1.2: родитель вида не примет — поддетектор под детектором, который их не принимает
        const refused = hooksOf(kind).map((h) => h.refuseUnder && h.refuseUnder(kind, u, pctx)).find(Boolean);
        if (refused) return no(refused);
        // С 0.40.0: схема вида, суженная под этого родителя — поддетектор под детектором: только допустимые subdetectorKind
        const schema = hooksOf(kind).map((h) => h.schemaUnder && h.schemaUnder(kind, u, pctx)).find(Boolean) || null;
        return Object.assign({ kind, allowed: true }, schema ? { schema } : {});
      });
    }
    /* ----- Ядро: запись объектов ----- */

    /* Пути ядра пишут объект по описанию его вида: схема (readOnly, writeOnly, x-immutable, x-bound-to, x-unique), родители
       (parents, createParents), capabilities, actions, events. Смысл сверх описания — у хуков профилей (profiles.js): домен,
       сервер, папка, хранилище, том (core.domain/1, vms.server/1, core.folder/1, vms.archive/1, vms.volume/1), устройства — общие
       хуки DEVICE и профили vms.camera/1, vms.stream/1, vms.detector/1, vms.acs/1. Пишутся виды с описанием, у которых каждый
       профиль vms.* сервер знает (хук есть; у устаревшего — хук его замены). Остальным — 422 NOT_SUPPORTED, field /kind. Объект вида без описания читается, но не пишется. Ошибки — {code, field, params}: field — JSON Pointer в теле
       запроса (у строки POST /units — в строке); ошибку хука (field старого пути) переводит pointerOf.
       Секреты (writeOnly) хранятся отдельно от объекта, как пароли старых путей (secrets): в объекте — только secrets[имя]. */
    const coreKind = (kind) => {
      const k = kinds.get(kind);
      if (!k) return false;
      return (k.implements || []).filter((p) => String(p).startsWith("vms.")).every((p) => !!HOOKS[p]);
    };
    // Правка только папок (Unit.folders): у устройства её пишет ядро уже сейчас — членство ведёт профиль папки
    const foldersOnly = (patch) => !!patch && patch.folders !== undefined && Object.keys(patch).every((k) => k === "folders");
    const membersOnly = (u, patch) => tableOf(u.kind) === "devices" && !!kinds.get(u.kind) && foldersOnly(patch);
    const capOf = (kind, cap) => ((kinds.get(kind) || {}).capabilities || []).includes(cap);
    const esc = (name) => String(name).replace(/~/g, "~0").replace(/\//g, "~1");
    const err = (code, field, params) => Object.assign({ code }, field !== undefined ? { field } : {}, params ? { params } : {});
    const errOut = (e) => Object.assign({ code: e.code }, e.field !== undefined ? { field: e.field } : {}, e.params ? { params: clone(e.params) } : {});
    // Первая ошибка — в code/field/params, все — в errors. Статус — заданный, у ошибки хука — её (409 NAME_TAKEN…), иначе 422
    function errsProblem(errs, message, status) {
      const [first] = errs;
      // Запрет из Unit.denied (0.109.0) — свой текст: «не подходит под описание» вводил бы в заблуждение
      if (first.code === "PERMISSION_DENIED") message = first.params && first.params.feature ? `Нужна функция роли ${first.params.feature}` : first.params && first.params.right ? `Нужен уровень ${first.params.right.level} класса ${first.params.right.class}` : "Это делает только администратор";
      return problem(status || first.status || 422, first.code, message, Object.assign(first.field !== undefined ? { field: first.field } : {}, first.params ? { params: clone(first.params) } : {}, { errors: errs.map(errOut) }));
    }
    const kindErrs = (kind, at) => (coreKind(kind) ? [] : [err("NOT_SUPPORTED", `${at || ""}/kind`, { kind })]);
    // Поле ошибки хука (имя поля старого пути) → указатель в теле запроса ядра: свойства — /properties/…, параметры команды
    // и переноса — base /params/
    const POINTER = { name: "/name", parentId: "/parentId", serverId: "/parentId", archiveId: "/parentId", domainId: "/domainId", kind: "/kind", folders: "/folders", moveTo: "/moveTo" };
    // У устройства serverId, archiveId — свойства (сервер записи, хранилище), а не родитель; папка старого пути — folderId
    const DEVICE_POINTER = { name: "/name", parentId: "/parentId", domainId: "/domainId", kind: "/kind", type: "/kind", folders: "/folders", folderId: "/folders", children: "/children" };
    const pointerOf = (field, base, kind) => (field == null ? undefined : String(field).startsWith("/") ? field : (kind && tableOf(kind) === "devices" ? DEVICE_POINTER : POINTER)[field] || `${base || "/properties/"}${esc(field)}`);
    // Отказ хука (Problem) → ошибка строки {code, field, params}; at — указатель строки, kind — вид объекта
    const hookErr = (res, at, base, kind) => Object.assign(err(res.body.code, `${at || ""}${pointerOf(res.body.field, base, kind) || ""}` || undefined, res.body.params), { status: res.status });
    // Отказ хука → ответ ядра: тот же статус и код, field — указателем
    function hookProblem(res, base, kind) {
      const field = pointerOf(res.body.field, base, kind);
      return { status: res.status, body: Object.assign({}, res.body, field !== undefined ? { field } : {}) };
    }
    // Хуки вида по очереди: первый отказ
    function hooksProblem(kind, name, args) {
      for (const h of hooksOf(kind)) {
        const bad = h[name] ? h[name](...args, pctx) : null;
        if (bad) return bad;
      }
      return null;
    }
    // Объект на склад: у видов старых таблиц — и в таблицу (запись-представление), как legacy.add
    function unitPut(u) {
      store.put(u);
      legacy.attach(u);
      return tableOf(u.kind) ? legacy.view(u) : u;
    }
    // Сервер-исполнитель изменения объекта (хук профиля executor): запись сервера или null
    function executorOf(u) {
      const h = u ? hookOf(u.kind, "executor") : null;
      const id = h ? h.executor(u, pctx) : null;
      return id ? byId("servers", id) : null;
    }
    // Сервер-исполнитель без связи: правка и удаление не применяются — на всех путях одинаково (2026-12-10, запрос ngp 203241Z):
    // одиночный PATCH и DELETE, строка POST /objects/delete, шаг операции. Правка только папок — дело центра домена, не сервера
    const executorDown = (u, patch) => {
      if (patch && foldersOnly(patch)) return false;
      const via = executorOf(u);
      return !!via && via.online === false;
    };
    // Без params: params {targetId, kept} у SERVER_OFFLINE значит «правка принята и применится» (камера за NAT)
    const offlineProblem = () => problem(409, "SERVER_OFFLINE", "Сервер объекта без связи: изменение не применено");
    const kindProblem = (kind) => {
      const e = kindErrs(kind);
      return e.length ? errsProblem(e, kinds.get(kind) ? `Вид ${kind} путями ядра пока не пишется: его смысл — у своих путей` : `Описания вида ${kind} нет: объект только читается`) : null;
    };
    const isDocument = (kind) => (kinds.get(kind) || {}).shape === "document";
    // Ключ секрета — как у старых путей: пароль — uid, секрет облачного тома — uid:secret, прочие — uid#имя
    const secretKey = (uid, name) => (name === "password" ? uid : name === "secret" ? `${uid}:secret` : `${uid}#${name}`);
    const secretOfUnit = (uid, key) => key === uid || key.startsWith(`${uid}:`) || key.startsWith(`${uid}#`);
    // Объект с потомками по parentId: сначала он, потом дети
    function unitSubtree(u) {
      const out = [u];
      for (let i = 0; i < out.length; i++) store.byParent(out[i].uid).forEach((c) => out.push(c));
      return out;
    }
    // Ветка изменилась: места объекта в каждой раскладке — в tree.changed (treeTouch)
    const unitTreeTouch = (u) => treeTouch(u, null);
    // Версия из If-Match: нет — 428, не та — 412 с объектом, над объектом идёт операция — 409 BUSY
    function unitPrecondition(u, headers) {
      const v = parseMatch(headers["if-match"]);
      if (v == null || v === "") return problem(428, "PRECONDITION_REQUIRED", "Нужен заголовок If-Match с версией объекта");
      if (v !== u.version) return problem(412, "VERSION_MISMATCH", "Объект изменился с момента чтения", { current: unitView(u) });
      return lockedProblem([u.uid]);
    }
    // x-unique: у строк с хозяином (вид без корня в parents) — среди строк того же хозяина, у остальных — среди объектов вида
    // rows — уже проверенные соседние строки того же нового родителя (UnitCreate.children): их ещё нет на складе
    function uniqueErrs(kind, parentId, values, selfUid, at, rows) {
      const names = kinds.uniqueNames(kind).filter((n) => values[n] !== undefined && values[n] !== null);
      if (!names.length) return [];
      const owned = !((kinds.get(kind) || {}).parents || []).includes(null);
      const peers = (owned ? (parentId ? store.byParent(parentId) : []) : store.byKind(kind)).filter((x) => x.kind === kind && x.uid !== selfUid).concat((rows || []).filter((x) => x.kind === kind));
      return names.filter((n) => peers.some((x) => JSON.stringify(props(x)[n]) === JSON.stringify(values[n]))).map((n) => err("VALIDATION_FAILED", `${at || ""}/properties/${esc(n)}`, { keyword: "x-unique" }));
    }
    // Папки объекта: вид с возможностью folders, папки — того же домена
    function foldersErrs(kind, domainId, folders, at) {
      if (!folders || !folders.length) return [];
      if (!capOf(kind, "folders")) return [err("NOT_SUPPORTED", `${at}/folders`, { capability: "folders" })];
      const bad = folders.findIndex((f) => {
        const x = store.get(f);
        return !x || x.kind !== "folder" || x.domainId !== domainId;
      });
      return bad >= 0 ? [err("VALIDATION_FAILED", `${at}/folders/${bad}`, { keyword: "x-ref" })] : [];
    }
    // Новые папки объекта: по описанию вида (foldersErrs) и по смыслу профиля папки — центр домена на связи, запись в папки
    // входит (хук core.folder/1). Сверяются папки, которые меняются: добавленные и убранные
    function folderChangeErrs(u, folders) {
      // Вид без папок: и пустой набор — не про него
      if (!capOf(u.kind, "folders")) return [err("NOT_SUPPORTED", "/folders", { capability: "folders" })];
      const errs = foldersErrs(u.kind, u.domainId, folders, "");
      if (errs.length) return errs;
      const denied = denialErr(u, "folders", { folders });
      if (denied) return [denied];
      const was = u.folders || [];
      const bad = hFolder.memberProblem(u, folders.filter((f) => !was.includes(f)).concat(was.filter((f) => !folders.includes(f))), pctx);
      return bad ? [hookErr(bad, "", undefined, u.kind)] : [];
    }

    // Правила имени вида (UnitKind.nameSchema, с 0.38.0; сервер судит с 0.52.0): minLength, maxLength — в знаках Unicode после
    // обрезки пробелов по краям, pattern. Имя вне правил — 422 VALIDATION_FAILED, field — путь имени, keyword — нарушенное правило
    function nameSchemaErrs(kind, name, field) {
      const ns = (kinds.get(kind) || {}).nameSchema;
      if (!ns || typeof ns !== "object") return [];
      const s = String(name ?? "").trim(), len = [...s].length;
      if (Number.isInteger(ns.minLength) && len < ns.minLength) return [err("VALIDATION_FAILED", field, { keyword: "minLength", limit: ns.minLength })];
      if (Number.isInteger(ns.maxLength) && len > ns.maxLength) return [err("VALIDATION_FAILED", field, { keyword: "maxLength", limit: ns.maxLength })];
      if (typeof ns.pattern === "string") {
        let re = null;
        try { re = new RegExp(ns.pattern, "u"); } catch (e) {}
        if (re && !re.test(s)) return [err("VALIDATION_FAILED", field, { keyword: "pattern", pattern: ns.pattern })];
      }
      return [];
    }

    // Правка (UnitPatch: name, folders, properties — JSON Merge Patch) против описания вида. У документа (shape: document)
    // properties — запись целиком: проверяется как новое целое, а не как правка
    function unitPatchErrs(u, patch) {
      const out = membersOnly(u, patch) ? [] : kindErrs(u.kind);
      if (out.length) return out;
      // С 0.109.0: запрет из Unit.denied — отказ 403 (судится только то, что правка меняет)
      const denied = denialErr(u, "edit", patch);
      if (denied) return [denied];
      if (patch.name !== undefined && patch.name !== u.name) {
        if (!String(patch.name).trim()) return [err("NAME_REQUIRED", "/name")];
        if (!capOf(u.kind, "rename")) return [err("NOT_SUPPORTED", "/name", { capability: "rename" })];
        const bad = nameSchemaErrs(u.kind, patch.name, "/name");
        if (bad.length) return bad;
      }
      if (patch.folders) out.push(...folderChangeErrs(u, patch.folders));
      if (out.length) return out;
      let whole = null;
      if (patch.properties) {
        // Секреты лежат не в объекте: заданные (secrets[имя]) для обязательности целого — есть
        const errs = isDocument(u.kind) ? kinds.validate(u.kind, patch.properties, {}) : kinds.validate(u.kind, patch.properties, { partial: true, old: props(u), secrets: Object.keys(u.secrets || {}) });
        if (errs.length) return errs;
        whole = isDocument(u.kind) ? patch.properties : Kinds.mergePatch(props(u), patch.properties);
        const uniq = uniqueErrs(u.kind, u.parentId, whole, u.uid, "");
        if (uniq.length) return uniq;
      }
      // Смысл профиля: хук может привести правку к виду записи (обрезать имя) — patch у зовущего копия
      const bad = membersOnly(u, patch) ? null : hooksProblem(u.kind, "beforeSet", [u, patch, whole]);
      return bad ? [hookErr(bad, "", undefined, u.kind)] : [];
    }
    // Свойства с x-transient (подтверждение уменьшения тома) — только проверка правки, в объекте не хранятся
    const transientNames = (kind) => Object.entries(((kinds.get(kind) || {}).schema || {}).properties || {}).filter(([, s]) => s && s["x-transient"]).map(([n]) => n);
    // Обратная правка: по ней откат вернёт прежнее. Вложенные объекты — тоже правкой: добавленное снимается null
    function inverseOf(old, patch) {
      const out = {};
      Object.keys(patch).forEach((k) => {
        const a = old ? old[k] : undefined, b = patch[k];
        const plain = (v) => v && typeof v === "object" && !Array.isArray(v);
        out[k] = plain(a) && plain(b) ? inverseOf(a, b) : a === undefined ? null : clone(a);
      });
      return out;
    }
    // Значения полей, которые трогает правка: откат и повтор сверяют их, а не версию. own — имена секретов до правки: стёртого
    // секрета, которого вид не объявляет, в объекте уже нет
    function unitFieldsOf(u, patch, own) {
      const out = {};
      if (patch.name !== undefined) out.name = u.name;
      if (patch.folders !== undefined) out.folders = (u.folders || []).slice();
      if (patch.properties) {
        const hide = new Set((own || secretNamesOf(u)).concat(transientNames(u.kind)));
        out.properties = isDocument(u.kind) ? clone(props(u)) : Object.fromEntries(Object.keys(patch.properties).filter((n) => !hide.has(n)).map((n) => [n, n in props(u) ? clone(props(u)[n]) : null]));
      }
      return out;
    }
    const sameUnitFields = (u, want) => JSON.stringify(unitFieldsOf(u, want)) === JSON.stringify(want);
    // Секреты объекта: имена вида и сохранённые, которых вид больше не объявляет (система сменилась) — их правка только стирает
    const secretNamesOf = (u) => { const P = ((kinds.get(u.kind) || {}).schema || {}).properties || {}; return kinds.secretNames(u.kind).concat(Object.keys(u.secrets || {}).filter((n) => !(n in P))); };
    // Секреты правки и создания: значение — в secrets, в объекте — только флаг; null снимает секрет
    function setSecret(u, name, value) {
      const key = secretKey(u.uid, name);
      if (value === null || value === "") {
        secrets.delete(key);
        if (u.secrets) delete u.secrets[name];
        if (u.secrets && !Object.keys(u.secrets).length) delete u.secrets;
      } else {
        secrets.set(key, value);
        (u.secrets || (u.secrets = {}))[name] = true;
      }
    }
    const touchesSecret = (u, patch) => !!patch.properties && secretNamesOf(u).some((n) => n in patch.properties);
    // Правка: возвращает обратную правку. Версия, «ещё не применилось» и событие — unitChanged
    function applyUnitPatch(u, patch) {
      treeTouch(null, u); // прежние места — до правки: папки, родитель и ссылки могут смениться
      audTouch(u);
      const before = {};
      if (patch.name !== undefined) {
        before.name = u.name;
        u.name = patch.name;
      }
      if (patch.folders !== undefined) {
        before.folders = (u.folders || []).slice();
        if (patch.folders.length) u.folders = [...new Set(patch.folders)];
        else delete u.folders;
        store.reindex(u.uid);
      }
      if (patch.properties) {
        const own = secretNamesOf(u), hide = new Set(own.concat(transientNames(u.kind)));
        const open = Object.fromEntries(Object.entries(patch.properties).filter(([n]) => !hide.has(n)));
        Object.entries(patch.properties).filter(([n]) => own.includes(n)).forEach(([n, v]) => setSecret(u, n, v));
        if (isDocument(u.kind)) {
          before.properties = clone(props(u));
          u.properties = clone(open);
        } else {
          before.properties = inverseOf(props(u), open);
          u.properties = Kinds.mergePatch(props(u), open);
        }
        if ([...kinds.refNames(u.kind)].some((n) => n in open)) store.reindex(u.uid);
      }
      // patch — четвёртым: в before секретов нет, а профиль меняет по ним наблюдаемое (отпечаток ключа)
      hooksOf(u.kind).forEach((h) => h.afterSet && h.afterSet(u, before, pctx, patch));
      return before;
    }
    // Правку система применяет не сразу: status.observedVersion отстаёт от version, условие Applied: false — до такта часов
    const APPLY_MS = 600;
    let applying = new Map();
    function setApplied(u, ok) {
      const s = u.status || (u.status = {});
      s.conditions = (s.conditions || []).filter((c) => c.type !== "Applied").concat({ type: "Applied", status: ok ? "true" : "false", reason: ok ? "Applied" : "Pending", since: iso(now()) });
      if (ok) s.observedVersion = u.version;
    }
    function unitChanged(u, pending) {
      const was = u.version;
      bump(u);
      if (pending) {
        const s = u.status || (u.status = {});
        if (s.observedVersion === undefined) s.observedVersion = was;
        setApplied(u, false);
        applying.set(u.uid, now() + APPLY_MS);
      }
      send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version });
      unitTreeTouch(u);
    }
    function applyTick(fired) {
      applying.forEach((at, uid) => {
        if (at > now()) return;
        applying.delete(uid);
        const u = store.get(uid);
        if (!u) return;
        setApplied(u, true);
        send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
        fired.push({ kind: u.kind, id: uid });
      });
    }

    // Новый объект (UnitCreate) — проверка строки целиком, с дочерними: at — указатель строки (/children/0…).
    // parent — объект склада, null — корень домена, { fresh } — родитель из той же строки (ещё не создан)
    function unitCreateErrs(spec, parent, at) {
      at = at || "";
      const k = kinds.get(spec.kind);
      const out = kindErrs(spec.kind, at);
      if (out.length) return out;
      let par = parent;
      // Родитель задан местом (дочерний строки, шаг createUnit): parentId в теле, если есть, — он же
      if (par) {
        if (spec.parentId != null && (par.fresh || spec.parentId !== par.uid)) return [err("PARENT_MISMATCH", `${at}/parentId`, { kind: spec.kind })];
      } else if (spec.parentId != null) {
        par = store.get(spec.parentId);
        if (!par) return [err("VALIDATION_FAILED", `${at}/parentId`, { keyword: "x-ref" })];
      }
      // Под этим родителем вид бывает (parents), но заводит его не оператор (находит сервер) — NOT_SUPPORTED; не бывает — PARENT_MISMATCH.
      // Дочерняя строка нового родителя (UnitCreate.children) судится по children родителя и create вида: вид с пустым
      // createParents заводится только так, вместе с родителем (том — с новым хранилищем); непустой createParents должен
      // называть вид родителя, как у существующего
      const pk = par ? par.kind : null;
      const withParent = par && par.fresh && ((kinds.get(pk) || {}).children || []).includes(spec.kind) && !(k.createParents || []).length;
      // create снят с вида — отдельно его не заводят, но первый том (vms.volume/1 в children нового хранилища, createParents пуст) идёт его дочерней строкой
      if (!capOf(spec.kind, "create") && !(withParent && kinds.profileOf(spec.kind, "vms.volume/1"))) return [err("NOT_SUPPORTED", `${at}/kind`, { kind: spec.kind, capability: "create" })];
      if (!withParent && !(k.createParents || []).includes(pk)) return [(k.parents || []).includes(pk) ? err("NOT_SUPPORTED", `${at}/kind`, { kind: spec.kind, parentKind: pk }) : err("PARENT_MISMATCH", `${at}/parentId`, { kind: spec.kind, parentKind: pk })];
      // С 0.109.0: создание судит функция вида (дочерние строки нового родителя — вместе с ним). Скрипт — всегда: он исполняет код,
      // и право завести сервер его не даёт
      if (!(par && par.fresh) || kinds.profileOf(spec.kind, "vms.script/1")) {
        const denied = createDenialErr(spec, par);
        if (denied) return [Object.assign(denied, { field: `${at}/kind` })];
      }
      // Домен — сам себе корень: domainId у него нет
      const selfRoot = isArea(spec.kind);
      const domainId = selfRoot ? null : par ? par.domainId : spec.domainId;
      if (selfRoot) {
        if (spec.domainId) return [err("VALIDATION_FAILED", `${at}/domainId`, { keyword: "const", value: null })];
      } else if (!par) {
        if (!domainId) return [err("VALIDATION_FAILED", `${at}/domainId`, { keyword: "required" })];
        const d = store.get(domainId);
        if (!d || d.kind !== "domain") return [err("VALIDATION_FAILED", `${at}/domainId`, { keyword: "x-ref" })];
      } else if (spec.domainId && spec.domainId !== domainId) return [err("VALIDATION_FAILED", `${at}/domainId`, { keyword: "const", value: domainId })];
      if (spec.name !== undefined && !String(spec.name).trim()) return [err("NAME_REQUIRED", `${at}/name`)];
      if (spec.name !== undefined) {
        const bad = nameSchemaErrs(spec.kind, spec.name, `${at}/name`);
        if (bad.length) return bad;
      }
      out.push(...foldersErrs(spec.kind, domainId, spec.folders, at));
      // Папки ведёт центр домена: без связи с ним новый объект в папку не войдёт — как правка folders (memberProblem)
      if (!out.length && (spec.folders || []).length && domainDown(domainId)) out.push(Object.assign(err("SERVER_OFFLINE", `${at}/folders`), { status: 409 }));
      out.push(...kinds.validate(spec.kind, spec.properties || {}).map((e) => Object.assign({}, e, { field: at + e.field })));
      // Дочерние строки одного нового родителя сверяются и между собой (par.rows — уже проверенные соседи): x-unique здесь,
      // смысл профиля (второй том того же хранилища на том же диске — DISK_TAKEN) — у хука, родитель строки несёт rows
      if (!out.length) out.push(...uniqueErrs(spec.kind, par && !par.fresh ? par.uid : null, spec.properties || {}, null, at, par && par.fresh ? par.rows : null));
      if (out.length) return out;
      // Смысл профиля: хук смотрит будущий объект (имя, адрес сервера, диск тома…)
      const draft = unitDraft(spec, par, domainId);
      const bad = hooksProblem(spec.kind, "beforeCreate", [draft, par]);
      if (bad) return [hookErr(bad, at, undefined, spec.kind)];
      if (par && par.fresh && par.rows) par.rows.push(draft);
      // up — родитель из той же строки (тоже новый): по нему хук видит предков дочерней строки
      const fresh = { fresh: true, kind: spec.kind, domainId, parentId: par && !par.fresh ? par.uid : null, up: par && par.fresh ? par : null, rows: [], properties: spec.properties || {} };
      for (const [i, c] of (spec.children || []).entries()) {
        const e = unitCreateErrs(c, fresh, `${at}/children/${i}`);
        if (e.length) return e;
      }
      return [];
    }
    // Будущий объект строки (ещё без uid и версии): хуки профиля проверяют его и дополняют умолчаниями. Секретов в нём нет
    function unitDraft(spec, parent, domainId) {
      const u = { uid: null, kind: spec.kind, parentId: parent && !parent.fresh ? parent.uid : null, domainId: domainId == null ? null : domainId, name: spec.name, properties: {} };
      if (spec.folders && spec.folders.length) u.folders = [...new Set(spec.folders)];
      const hide = new Set(kinds.secretNames(spec.kind).concat(transientNames(spec.kind)));
      Object.entries(spec.properties || {}).forEach(([n, v]) => {
        if (!hide.has(n) && v !== null) u.properties[n] = clone(v);
      });
      // Строка целиком (x-transient-свойства: профиль камеры при добавлении; candidateId) — хукам, в объекте не хранится
      Object.defineProperty(u, "spec", { value: spec, enumerable: false, configurable: true });
      return u;
    }
    // Имя по шаблону вида: подпись и номер
    const unitName = (kind) => `${((kinds.get(kind) || {}).label || {}).text || kind} ${store.byKind(kind).length + 1}`;
    // Создать проверенную строку: объект и дочерние. Первый в ответе — сам объект
    // Умолчания и поля нового объекта — хуки профиля (beforeCreate), после создания — afterSet(unit, null). uid — с цифрой
    // своей таблицы (домен 1…, сервер 2…), у видов без таблицы — как у устройств
    function unitMake(spec, parent) {
      const domainId = isArea(spec.kind) ? null : parent ? parent.domainId : spec.domainId;
      const u = unitDraft(spec, parent, domainId);
      hooksOf(spec.kind).forEach((h) => h.beforeCreate && h.beforeCreate(u, parent, pctx));
      // uid — с цифрой своей таблицы; у потока — по камере (хук newUid)
      const nu = parent && !parent.fresh ? hookOf(spec.kind, "newUid") : null;
      u.uid = nu ? nu.newUid(u, parent, pctx) : uuid(TABLES[tableOf(spec.kind)] || "device");
      if (u.name === undefined) u.name = unitName(spec.kind);
      u.version = newVersion();
      kinds.secretNames(spec.kind).forEach((n) => spec.properties && n in spec.properties && setSecret(u, n, spec.properties[n]));
      u.status = Object.assign({ link: "unknown" }, u.status);
      setApplied(u, true);
      unitPut(u);
      send("entity.created", { kind: u.kind, entityId: u.uid, version: u.version });
      unitTreeTouch(u);
      hooksOf(u.kind).forEach((h) => h.afterSet && h.afterSet(u, null, pctx));
      delete u.spec;
      return [u].concat(...(spec.children || []).map((c) => unitMake(c, u)));
    }
    // Удалить объект с потомками: снимок для отката (с секретами), события — от детей к родителю
    function unitRemoveTree(u) {
      const all = unitSubtree(u);
      audGone(u, all.length - 1);
      const snap = all.map((x) => ({ unit: clone(x), secrets: [...secrets.entries()].filter(([key]) => secretOfUnit(x.uid, key)) }));
      all.slice().reverse().forEach((x) => {
        store.remove(x.uid);
        legacy.detach(x);
        applying.delete(x.uid);
        snap.find((s) => s.unit.uid === x.uid).secrets.forEach(([key]) => secrets.delete(key));
        send("entity.deleted", { kind: x.kind, entityId: x.uid });
        unitTreeTouch(x);
      });
      // Ссылки на удалённое у остальных — снять; откат вернёт (snap[0].refs)
      snap[0].refs = refsCleanup(new Set(all.map((x) => x.uid)));
      // С 0.41.0: удалённый список лиц и номеров уходит из событий правил в gone цели (match.listId, match.entryId снимаются);
      // чужие uid byRef пропускает. Правила, как и при удалении детектора, откатом не возвращаются
      rulesGone(new Map(all.map((x) => [x.uid, x.name])), true);
      return snap;
    }
    const nullable = (s) => [].concat((s || {}).type || []).includes("null");
    // Элемент массива ссылается на удалённое — сам или полем строки (extraArchives[].archiveId)
    // Элемент массива держится на удалённом: сам — ссылка на него, или у строки обязательное поле ссылается на него
    // (extraArchives[].archiveId). Необязательное поле строки (extraArchives[].replicaFrom) снимается, строка остаётся
    // Ссылка снимается, если цель удалили и у x-ref нет onDelete: "keep" (висящая ссылка — норма профиля: источник replica)
    const refGone = (s, v, gone) => !!s["x-ref"] && s["x-ref"].onDelete !== "keep" && gone.has(v);
    const refHit = (s, x, gone) => !!s && x != null && (typeof x === "string" ? refGone(s, x, gone) : typeof x === "object" && !Array.isArray(x) && (s.required || []).some((k) => refHit((s.properties || {})[k], x[k], gone)));
    // Значение без ссылок на удалённое: одиночная ссылка — null (схема null не допускает — undefined: свойство снимается),
    // из массива уходит элемент, который на удалённом держится, у остальных элементов и вложенных объектов — то же по полям
    function refStrip(s, v, gone) {
      if (v == null || !s) return v;
      if (typeof v === "string") return refGone(s, v, gone) ? (nullable(s) ? null : undefined) : v;
      if (Array.isArray(v)) return v.filter((x) => !refHit(s.items, x, gone)).map((x) => refStrip(s.items, x, gone));
      if (typeof v !== "object") return v;
      const out = {};
      Object.entries(v).forEach(([k, x]) => {
        const y = refStrip((s.properties || {})[k], x, gone);
        if (y !== undefined) out[k] = y;
      });
      return out;
    }
    /* Удалили объекты (gone — uid): у остальных объектов склада ссылки x-ref на них снимаются, как это делают хуки удаления
       (removeDevice — детекторы записи; хранилища камер хук хранилища снимает по-своему). Версия объекта
       растёт, в поток — entity.changed. Ответ — что вернуть откатом: [{uid, properties: прежние значения, version: после}] */
    function refsCleanup(gone) {
      const out = [];
      const seen = new Set();
      gone.forEach((id) => store.byRef(id).forEach((u) => {
        if (gone.has(u.uid) || seen.has(u.uid) || !kinds.get(u.kind)) return;
        seen.add(u.uid);
        const names = [...new Set(kinds.refsOf(u).filter((r) => gone.has(r.uid)).map((r) => r.name))];
        const schema = (kinds.get(u.kind).schema || {}).properties || {};
        const before = {};
        // Объект до правки — для tree.changed: снятая ссылка меняет место в раскладке by: ref
        const was = { uid: u.uid, kind: u.kind, parentId: u.parentId, domainId: u.domainId, folders: u.folders, status: u.status, properties: Object.assign({}, u.properties) };
        names.forEach((n) => {
          const v = refStrip(schema[n], props(u)[n], gone);
          // onDelete: "keep" — значение то же: свойство не трогается
          if (JSON.stringify(v) === JSON.stringify(props(u)[n])) return;
          before[n] = clone(props(u)[n]);
          if (v === undefined) delete u.properties[n];
          else u.properties[n] = v;
        });
        // Источник событий: cameraId — всегда первая камера overlays (снятая из списка камера не оставляет прежнего значения)
        // С профиля vms.detector/1 1.5: пустой lists при checkLists — «все списки»; детектор, у которого сузили выбор и все выбранные
        // списки удалили, не должен молча перейти на все — checkLists снимается (откат вернёт его вместе с lists)
        if (names.includes("lists") && props(u).checkLists === true && Array.isArray(props(u).lists) && !props(u).lists.length && Array.isArray(before.lists) && before.lists.length) {
          before.checkLists = true;
          u.properties.checkLists = false;
        }
        const ov = props(u).overlays;
        if (Array.isArray(ov) && names.length) {
          const want = ov.length ? ov[0].cameraId : null;
          if ((props(u).cameraId == null ? null : props(u).cameraId) !== want) {
            if (!("cameraId" in before)) before.cameraId = props(u).cameraId === undefined ? null : clone(props(u).cameraId);
            u.properties.cameraId = want;
          }
        }
        if (!Object.keys(before).length) return;
        store.reindex(u.uid);
        bump(u);
        treeTouch(u, was);
        send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version });
        out.push({ uid: u.uid, properties: before, version: u.version });
      }));
      // Ссылки, которых нет в схеме вида (настройки единицы СКУД по шаблону, профиль vms.acs/1 1.4), снимает хук профиля refsGone:
      // он называет свойство и новое значение. Объект, у которого уже сняли x-ref, — одной строкой отката
      [...new Set(Object.values(HOOKS))].filter((h) => h.refsGone).flatMap((h) => h.refsGone(gone, pctx)).forEach(({ u, name, value }) => {
        const was = { uid: u.uid, kind: u.kind, parentId: u.parentId, domainId: u.domainId, folders: u.folders, status: u.status, properties: Object.assign({}, u.properties) };
        let row = out.find((r) => r.uid === u.uid);
        if (!row) out.push((row = { uid: u.uid, properties: {} }));
        if (!(name in row.properties)) row.properties[name] = clone(props(u)[name]);
        u.properties[name] = value;
        store.reindex(u.uid);
        bump(u);
        treeTouch(u, was);
        send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version });
        row.version = u.version;
      });
      return out;
    }
    /* Своё удаление профиля (хук remove) на путях ядра, затем — общая очистка ссылок x-ref на всё, что ушло со склада:
       хранилище с томами, папка с подпапками, домен. Хук делает своё (хранилище переназначает камерам основное), остальные
       ссылки снимает refsCleanup — кроме x-ref с onDelete: "keep" (replicaFrom: запись ждёт источник, SOURCE_GONE). Ответ
       хука и refs — что сняли. Ветки дерева хук не называет: tree.changed — здесь, прежние места удалённого и новые места того,
       что переехало из удалённого домена в moveTo */
    function hookRemove(rem, u, params) {
      const was = new Set(unitSubtree(u).map((x) => x.uid).concat(dependentsOf(u).remove));
      const inside = store.byDomain(u.uid).filter((x) => !x.parentId);
      was.forEach((id) => treeTouch(null, store.get(id)));
      audTouch(u);
      const res = Object.assign({}, rem.remove(u, params, pctx));
      const into = params && params.moveTo ? store.get(params.moveTo) : null;
      audGone(u, [...was].filter((id) => id !== u.uid && !store.has(id)).length, into ? `содержимое — в домен «${audCut(into.name)}»` : null);
      inside.forEach((x) => treeTouch(store.get(x.uid), null));
      res.refs = refsCleanup(new Set([...was].filter((id) => !store.has(id))));
      return res;
    }
    // Откат: ссылки возвращаются объектам, которые после очистки не меняли
    function refsRestore(list) {
      (list || []).forEach((r) => {
        const u = store.get(r.uid);
        if (!u || u.version !== r.version) return;
        const was = { uid: u.uid, kind: u.kind, parentId: u.parentId, domainId: u.domainId, folders: u.folders, status: u.status, properties: Object.assign({}, u.properties) };
        Object.entries(r.properties).forEach(([n, v]) => (u.properties[n] = clone(v)));
        store.reindex(u.uid);
        bump(u);
        treeTouch(u, was);
        send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version });
      });
    }
    // Откат удаления: объекты возвращаются с теми же uid, если uid свободны и родитель с доменом на месте; версия — новая
    function unitRestore(snap) {
      const root = snap[0].unit;
      if (snap.some((s) => store.has(s.unit.uid))) return "NOT_SUPPORTED";
      if ((root.parentId && !store.has(root.parentId)) || (root.domainId && !store.has(root.domainId))) return "NOT_FOUND";
      snap.forEach((s) => {
        const u = clone(s.unit);
        if (u.folders) u.folders = u.folders.filter((f) => store.has(f));
        if (u.folders && !u.folders.length) delete u.folders;
        u.version = newVersion();
        setApplied(u, true);
        s.secrets.forEach(([key, value]) => secrets.set(key, value));
        unitPut(u);
        send("entity.created", { kind: u.kind, entityId: u.uid, version: u.version });
        unitTreeTouch(u);
      });
      refsRestore(snap[0].refs);
      audMade(snap.map((s) => store.get(s.unit.uid)));
      return null;
    }
    // Параметры удаления (0.44.0): по UnitKind.deleteOptions вида — плоская схема (boolean, string, enum). Из строки запроса
    // boolean приходит строкой true / false. Незнакомый параметр (у вида без deleteOptions — любой) или значение не по схеме —
    // 422 VALIDATION_FAILED, field — base + имя. Не передан — default схемы; нет default — параметра нет, как раньше
    function deleteOptionsOf(kind, raw, fromQuery, base) {
      const props = (((kinds.get(kind) || {}).deleteOptions) || {}).properties || {};
      const out = {};
      for (const [name, given] of Object.entries(raw || {})) {
        const p = props[name];
        const bad = (keyword) => ({ errs: [err("VALIDATION_FAILED", `${base}${esc(name)}`, { keyword })] });
        if (!p) return bad("additionalProperties");
        const v = fromQuery && p.type === "boolean" ? (given === "true" ? true : given === "false" ? false : given) : given;
        if (p.type && typeof v !== p.type) return bad("type");
        if (p.enum && !p.enum.includes(v)) return bad("enum");
        out[name] = v;
      }
      Object.entries(props).forEach(([name, p]) => {
        if (!(name in out) && p.default !== undefined) out[name] = clone(p.default);
      });
      return { options: out, errs: [] };
    }
    // Удаление: возможность delete; объект и его потомки не заняты операцией (общее правило всех видов: том под format,
    // камера под шагом — 409 BUSY на любом пути удаления: DELETE, /objects/delete, шаг delete); у вида со своим удалением
    // (хук remove) — проверки хука (beforeDelete: последний домен, непустой без moveTo, занятость затронутого), без них —
    // каскад ядра по parentId. Занятость — «кроме своей операции» внутри шага (heldNow), иначе — любая (held)
    function unitDeleteErrs(u, params) {
      const out = kindErrs(u.kind);
      if (out.length) return out;
      if (!capOf(u.kind, "delete")) return [err("NOT_SUPPORTED", "/kind", { kind: u.kind, capability: "delete" })];
      const denied = denialErr(u, "delete");
      if (denied) return [denied];
      const locked = lockedProblem(unitSubtree(u).map((x) => x.uid), heldNow || held);
      if (locked) return [Object.assign(err("BUSY", undefined, locked.body.params), { status: 409 })];
      // С 0.85.0: на объект (или его потомка) ссылаются свойством с x-ref onDelete: refuse — удалить нельзя, кто держит — в usedBy
      const tree = new Set(unitSubtree(u).map((x) => x.uid)), holders = new Map();
      tree.forEach((id) => store.byRef(id).forEach((x) => {
        if (!tree.has(x.uid) && kinds.refsOf(x).some((f) => f.uid === id && f.ref.onDelete === "refuse")) holders.set(x.uid, usedByUnit(x));
      }));
      if (holders.size) return [Object.assign(err("IN_USE", undefined, { usedBy: [...holders.values()] }), { status: 409 })];
      const bad = hooksProblem(u.kind, "beforeDelete", [u, params || {}]);
      if (bad) return [hookErr(bad, "", undefined, u.kind)];
      if (hookOf(u.kind, "remove")) return [];
      // Потомок вида с профилем (смысл удаления — у его пути) не уходит каскадом ядра
      const foreign = unitSubtree(u).find((x) => !coreKind(x.kind));
      return foreign ? [err("NOT_SUPPORTED", "/kind", { kind: foreign.kind, uid: foreign.uid })] : [];
    }
    // Перенос к другому родителю: возможность move, родитель — из UnitKind.parents, не свой потомок, в том же домене
    // У вида со своим переносом (хук move: сервер — приём в домен и исключение) родителя и параметры судит хук (beforeMove),
    // у остальных параметров переноса нет, а beforeMove без move добавляет условие к проверкам ядра
    function unitMoveErrs(u, parentId, params) {
      const out = kindErrs(u.kind);
      if (out.length) return out;
      if (!capOf(u.kind, "move")) return [err("NOT_SUPPORTED", "/parentId", { capability: "move" })];
      const denied = denialErr(u, "move");
      if (denied) return [denied];
      if (hookOf(u.kind, "move")) {
        const bad = hooksProblem(u.kind, "beforeMove", [u, parentId == null ? null : parentId, params || {}]);
        return bad ? [hookErr(bad, "", "/params/", u.kind)] : [];
      }
      const extra = Object.keys(params || {});
      if (extra.length) return [err("VALIDATION_FAILED", `/params/${esc(extra[0])}`, { keyword: "additionalProperties" })];
      const par = parentId == null ? null : store.get(parentId);
      if (parentId != null && !par) return [err("VALIDATION_FAILED", "/parentId", { keyword: "x-ref" })];
      if (!kinds.parentsOk(u.kind, par ? par.kind : null)) return [err("PARENT_MISMATCH", "/parentId", { kind: u.kind, parentKind: par ? par.kind : null })];
      if (par && unitSubtree(u).some((x) => x.uid === par.uid)) return [err("PARENT_MISMATCH", "/parentId", { reason: "cycle" })];
      if (par && par.domainId !== u.domainId) return [err("VALIDATION_FAILED", "/parentId", { keyword: "domain" })];
      // Перенос ядра, но с условием профиля (папка: только «Администратор» и при связи с доменом) — beforeMove без move
      const held = hooksProblem(u.kind, "beforeMove", [u, parentId == null ? null : parentId, {}]);
      return held ? [hookErr(held, "", "/params/", u.kind)] : [];
    }
    // Перенос со смыслом (хук move профиля). moveBack хука — как вернуть объект туда, где он сейчас: снимок до переноса — шаг
    // отката, снимок после — то, что откат сверяет (here). Объект сменился (камера w2c вместо сервера) или стоит, где стоял, —
    // возвращать нечего. tree.changed — прежнее и новое место
    function hookMove(mv, u, parentId, params) {
      const back = mv.moveBack ? mv.moveBack(u, pctx) : null;
      treeTouch(null, u);
      audTouch(u);
      const unit = mv.move(u, parentId, params || {}, pctx);
      // Перенос заменил объект (сервер вида camera принят камерой): в журнале — добавленная камера
      if (aud && unit.uid !== u.uid) { aud.units.set(u.uid, { skip: true }); audMade([unit]); }
      treeTouch(unit, null);
      const here = back && unit === u ? mv.moveBack(u, pctx) : null;
      return { unit, before: here && JSON.stringify(here) !== JSON.stringify(back) ? { hookMove: true, back, here } : { hookMove: true } };
    }
    const sameHere = (u, want) => {
      const h = hookOf(u.kind, "moveBack");
      return !!h && JSON.stringify(h.moveBack(u, pctx)) === JSON.stringify(want);
    };
    function applyUnitMove(u, parentId) {
      const was = u.parentId;
      audTouch(u);
      unitTreeTouch(u);
      u.parentId = parentId == null ? null : parentId;
      store.reindex(u.uid);
      unitChanged(u, true);
      // Смысл переноса у вида (хук afterMove): микрофон уносит запись звука у камеры (пункт A15)
      hooksOf(u.kind).forEach((h) => h.afterMove && h.afterMove(u, was, pctx));
      return was;
    }

    /* Команды объекта (ActionDescriptor) у видов без профиля исполняются одинаково:
       - право: ActionDescriptor.right {class?, level} — уровень класса доступа вида (нет class — основной класс вида) хотя бы у одной
         живой роли: исключение объекта (objectAccess по uid), иначе папки объекта, иначе домен, иначе Role.kindAccess; ниже —
         403 PERMISSION_DENIED, params.right — нужное право. Встроенная «Администратор» может всё;
       - команда ruleOnly — только шагом правила: здесь её нет (404);
       - параметры — по ActionDescriptor.params: ошибка — 422 с field /params/<имя>; без params в описании параметров быть не должно;
       - объект без связи (status.link offline) — 409 DEVICE_OFFLINE, над объектом идёт операция — 409 BUSY;
       - instant — ответ сразу: {result, unit}; longRunning — 202, операция из одного шага, шаг идёт по часам сервера;
       - итог пишется в status.observed (версия настроек не меняется, в поток — entity.changed с payload.status):
         парная команда — флаг: X и UN<X> или DIS<X> (ARM/DISARM, BYPASS/UNBYPASS) → observed[<x>ed] = true / false
         (armed, bypassed); у команды без пары — observed[<код строчными>] = {at, result?} — когда выполнена;
       - событие вида: если у вида есть событие с кодом команды или её причастием (ARM → ARM или ARMED, DISARM → DISARMED) —
         запись журнала и journal.event (kind события, source — вид объекта). Других событий вида команда не порождает. */
    const past = (w) => (w.endsWith("e") ? `${w}d` : `${w}ed`);
    function actionFlag(kind, id) {
      const low = id.toLowerCase(), names = new Set(((kinds.get(kind) || {}).actions || []).map((a) => a.id.toLowerCase()));
      for (const pre of ["un", "dis"]) if (low.startsWith(pre) && names.has(low.slice(pre.length))) return { key: past(low.slice(pre.length)), value: false };
      if (names.has(`un${low}`) || names.has(`dis${low}`)) return { key: past(low), value: true };
      return null;
    }
    // Право {class?, level} на объект u — у одной из живых ролей человека; нет — 403 с нужным правом
    function rightProblem(u, right, text) {
      const need = engine.rightOf(right ? { right } : null, u.kind);
      if (!need || myRoleIds().some((id) => engine.roleAllows(id, u.uid, need))) return null;
      return problem(403, "PERMISSION_DENIED", text, { params: { right: { class: need.cls, level: need.level } } });
    }
    const actionRightProblem = (u, desc) => rightProblem(u, desc.right, `Команде ${desc.id} нужен уровень ${(desc.right || {}).level}`);
    // Команда, которую можно отдать объекту: есть в описании вида, не только шагом правила, scope — объекту (нет поля — объекту)
    const actionScope = (desc) => desc.scope || ["unit"];
    const unitCommand = (kind, id) => {
      const desc = kinds.action(kind, id);
      return desc && !desc.ruleOnly && actionScope(desc).includes("unit") ? desc : null;
    };
    // Команда объекта и её поведение {desc, run}: из описания вида или своя у объекта (хук ownCommand: реле в СКУД — on, off). Нет — null
    function commandOf(u, id) {
      const desc = unitCommand(u.kind, id);
      if (desc) return { desc, run: actionRun(u.kind, desc.id) };
      const own = hookOf(u.kind, "ownCommand");
      return own ? own.ownCommand(u, id, pctx) : null;
    }
    // Команда, которую объект называет своей (properties.operations), а ни вид, ни хук не выполняют (alarm у системы СКУД: её даёт
    // только правило), — 409 DEVICE_REFUSED reason noOperation, как /devices/{id}/operations/{op} базы (без связи —
    // DEVICE_OFFLINE). Команды нет ни там, ни там — null: 404
    function strayCommandProblem(u, id) {
      if (!((props(u).operations || []).includes(id))) return null;
      if ((u.status || {}).link === "offline") return problem(409, "DEVICE_OFFLINE", "Устройство без связи");
      return problem(409, "DEVICE_REFUSED", "Такой команды у устройства нет", { params: { reason: "noOperation", operation: id } });
    }
    // Команда вида без объекта (scope ∋ kind)
    const kindCommand = (kind, id) => {
      const desc = kinds.action(kind, id);
      return desc && !desc.ruleOnly && actionScope(desc).includes("kind") ? desc : null;
    };
    // Право команды вида: объекта нет — судит умолчание роли по классу (Role.kindAccess); встроенная «Администратор» — всё
    function kindRightProblem(kind, desc) {
      const need = engine.rightOf(desc.right ? { right: desc.right } : null, kind);
      if (!need) return null;
      const acc = (kinds.get(kind) || {}).access;
      // Класс — свой у вида или другого вида набора (Right.class): уровни — у того, кто его объявил
      const classesOf = (a) => (a ? [a].concat(a.also || []) : []);
      const cls = classesOf(acc).find((c) => c.class === need.cls) || kinds.list().flatMap((k) => classesOf(k.access)).find((c) => c.class === need.cls);
      const levels = cls ? cls.levels : ["view", "edit", "admin"];
      const ok = (v) => !!v && levels.indexOf(v) >= levels.indexOf(need.level) && levels.indexOf(need.level) >= 0;
      if (db.access.roles.some((r) => myRoleIds().includes(r.id) && (r.global.unr || ok((r.kindAccess || {})[need.cls])))) return null;
      return problem(403, "PERMISSION_DENIED", `Команде ${desc.id} нужен уровень ${need.level}`, { params: { right: { class: need.cls, level: need.level } } });
    }
    function actionParamErrs(desc, params) {
      const C = typeof window !== "undefined" ? window.ConsolemContract : null;
      if (desc.params) {
        const errs = C ? C.validate(desc.params, params, "/params", { dir: "write" }).map((e) => err(e.code, e.field, e.params)) : [];
        if (errs.length) return errs;
        // С 0.85.0: строка с format: file — id своего файла из POST /files
        for (const [n, sc] of Object.entries(desc.params.properties || {})) {
          if (sc.format !== "file" || params[n] == null) continue;
          const f = pctx.fileOf(params[n]);
          if (!f) return [err("VALIDATION_FAILED", `/params/${esc(n)}`, { keyword: "format", format: "file" })];
          if (f.expired) return [Object.assign(err("FILE_EXPIRED", `/params/${esc(n)}`, { id: f.id }), { status: 410 })];
        }
        return [];
      }
      return Object.keys(params).map((n) => err("VALIDATION_FAILED", `/params/${esc(n)}`, { keyword: "additionalProperties" }));
    }
    // Итог по ActionDescriptor.result: у встроенного сервера — постоянные значения по типу
    function actionResult(desc) {
      const out = {};
      Object.entries(((desc.result || {}).properties) || {}).forEach(([n, s]) => {
        const t = [].concat(s.type || [])[0];
        if (t === "number" || t === "integer") out[n] = 1;
        else if (t === "boolean") out[n] = true;
        else if (t === "string") out[n] = "";
      });
      return out;
    }
    // Всё, что мешает выполнить команду сейчас: {status, body} или null
    // Функция роли, без которой команду не дают (хук actionFeature): Right описания команды называет только уровень класса доступа
    const actionFeatureOf = (kind, id) => hooksOf(kind).map((h) => (h.actionFeature || {})[id]).find(Boolean) || null;
    function actionProblem(u, desc, params) {
      const feature = actionFeatureOf(u.kind, desc.id);
      if (feature && !mine().admin && !mine().roles.some((r) => r.global.feat.includes(feature)))
        return problem(403, "PERMISSION_DENIED", `Команде ${desc.id} нужна функция роли ${feature}`, { params: { feature } });
      const right = actionRightProblem(u, desc);
      if (right) return right;
      const errs = actionParamErrs(desc, params);
      if (errs.length) return errsProblem(errs, "Параметры команды не подходят под ActionDescriptor.params");
      if (u.status && u.status.link === "offline") return problem(409, "DEVICE_OFFLINE", "Объект без связи: команда не дойдёт");
      return null;
    }
    // Поведение команды — у хука профиля: своё по коду или общее ("*": команды единицы СКУД из её operations)
    function actionRun(kind, id) {
      const h = hooksOf(kind).find((x) => x.actions && (x.actions[id] || x.actions["*"]));
      return h ? h.actions[id] || h.actions["*"] : null;
    }
    function runAction(u, desc, params) {
      const at = iso(now());
      const result = actionResult(desc);
      const st = u.status || (u.status = {});
      const obs = st.observed || (st.observed = {});
      const flag = actionFlag(u.kind, desc.id);
      if (flag) obs[flag.key] = flag.value;
      else obs[desc.id.toLowerCase()] = Object.assign({ at }, Object.keys(result).length ? { result: clone(result) } : {});
      send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
      const low = desc.id.toLowerCase();
      const ev = ((kinds.get(u.kind) || {}).events || []).find((e) => [low, past(low)].includes(String(e.id).toLowerCase()));
      if (ev) {
        // Параметры writeOnly (токен, пароль) в журнал не попадают
        const secret = ((desc.params || {}).properties) || {};
        const shown = Object.fromEntries(Object.entries(clone(params || {})).filter(([k]) => !(secret[k] || {}).writeOnly));
        const e = { id: uuid("journal"), at, occurredAt: at, category: ["alarm", "critical", "error"].includes(ev.severity) ? "alarm" : "info", level: jLevelOfSeverity(ev.severity),
          text: `${(ev.label || {}).text || ev.id}: ${u.name}`, deviceId: u.uid, source: u.kind, kind: ev.id, fields: Object.assign({ action: desc.id }, Object.keys(shown).length ? { params: shown } : {}) };
        journalAdd(e);
        send("journal.event", { entityId: u.uid, payload: clone(e) });
      }
      return result;
    }

    // Шаг операции по uid: patch, action (+params), delete, folders, createUnit, move (+params), createRule (с 0.48.0). Служебные
    // шаги отката и повтора: restore (вернуть удалённое), unitRemove (снять созданное), ruleRemove (снять созданное правило),
    // move (вернуть родителя); expectUnit, expectParent — значения,
    // которые шаг сверяет перед тем, как выполниться (чужая правка после — VERSION_MISMATCH). Смысл профиля — хуки (удаление,
    // перенос, команды, сервер-исполнитель). Отказ — по строке, params.field — указатель. Внутри шага занятость «кроме этой
    // операции» видят и хуки (heldNow)
    function runUnitItem(op, item) {
      heldNow = heldBy(item, op);
      coreMode = true;
      // План объекта: правки этого и следующих шагов по тому же uid, слитые (камера сверяет запись целиком)
      const later = item.req.patch ? op.items.slice(op.items.indexOf(item)).filter((x) => x.req.uid === item.req.uid && x.req.patch && x.req.patch.properties) : [];
      planNow = later.length > 1 ? { properties: Object.assign({}, ...later.map((x) => x.req.patch.properties)) } : null;
      planSteps = later.length > 1 ? later.map((x) => x.req.patch.properties) : null;
      // Правила, которые удаление в шаге оставило без цели, шаг называет сам: change broken
      rulesHit = new Map();
      try {
        const res = runUnitStep(op, item);
        // broken — по возможности ruleSteps; removed — автоправило (autoRules)
        const hits = [...rulesHit].filter(([, x]) => x.change !== "broken" || ruleStepsOn());
        if (hits.length && item.state === "ok") item.rules = (item.rules || []).concat(hits.map(([id, x]) => ({ id, name: x.name, change: x.change })));
        return res;
      } finally {
        heldNow = null;
        coreMode = false;
        planNow = null;
        planSteps = null;
        rulesHit = null;
      }
    }
    function runUnitStep(op, item) {
      const r = item.req;
      const fail = (code, params) => Object.assign(item, { state: "fail", code }, params ? { params } : {});
      // Указатель (OperationItem.params.field — JSON Pointer в теле шага) старше одноимённого params ошибки (x-bound-to: имя поля)
      const failErr = (e) => fail(e.code, Object.assign({}, e.params || {}, e.field !== undefined ? { field: e.field } : {}));
      const ok = (version) => Object.assign(item, { state: "ok", code: null }, version !== undefined ? { version } : {});
      if (r.restore) {
        const denied = r.restore.filter((s) => isScript(s.unit.kind)).map((s) => createDenialErr({ kind: s.unit.kind }, store.get(s.unit.parentId))).find(Boolean);
        if (denied) return fail(denied.code, denied.params);
        const bad = unitRestore(r.restore);
        if (bad) return fail(bad);
        item.before = {};
        return ok(store.get(r.restore[0].unit.uid).version);
      }
      if (r.unitRemove) {
        const made = store.get(r.unitRemove);
        if (!made) return fail("NOT_FOUND");
        const denied = unitSubtree(made).filter((x) => isScript(x.kind)).map((x) => denialErr(x, "delete")).find(Boolean);
        if (denied) return fail(denied.code, denied.params);
        const sub = unitSubtree(made).map((x) => x.uid);
        if (made.version !== r.expect || lockedProblem(sub, heldBy(item, op))) return fail("NOT_SUPPORTED");
        // На созданное уже ссылаются (камера пишет в созданное хранилище): снять его — снять и чужую настройку
        if (sub.some((id) => store.byRef(id).some((x) => !sub.includes(x.uid)))) return fail("NOT_SUPPORTED");
        // Свои автоправила созданных камер снимает само удаление (rulesGone, с 0.50.0): шаг называет их removed
        const rem = hookOf(made.kind, "remove");
        if (rem) hookRemove(rem, made, {});
        else unitRemoveTree(made);
        item.before = {};
        return ok();
      }
      // Откат шага createRule: правило снимается, если его не меняли после шага (иначе откат снял бы чужую правку)
      if (r.ruleRemove) {
        const rule = byId("rules", r.ruleRemove);
        if (!rule) return fail("NOT_FOUND");
        if (rule.version !== r.expect) return fail("NOT_SUPPORTED");
        if (lockedProblem(touchedBy("rules", rule), heldBy(item, op))) return fail("BUSY");
        removeRule(rule);
        item.before = {};
        return ok();
      }
      const u = store.get(r.uid);
      // Том, чей шаг ждал шага хранилища (postponed), ушёл вместе с хранилищем: шаг выполнен, назад его не вернуть
      if (!u && item.postponed && r.delete) return Object.assign(ok(), { before: { deleted: true } });
      if (!u) return fail("NOT_FOUND");
      // Шаг createUnit меняет не цель, а создаёт под ней: судит вид создаваемого (хозяин строки может быть камерой)
      // Шаг createRule тоже: правило не меняет объект шага
      const kindBad = r.createUnit || r.createRule || (r.folders && membersOnly(u, { folders: r.folders })) ? [] : kindErrs(u.kind);
      if (kindBad.length) return failErr(kindBad[0]);
      if ((r.expectUnit && !sameUnitFields(u, r.expectUnit)) || (r.expectParent !== undefined && (u.parentId || null) !== r.expectParent) || (r.expectHere && !sameHere(u, r.expectHere))) return fail("VERSION_MISMATCH");
      // Изменение применяет сервер-исполнитель (хук executor): без связи — отказ. Папки — не запись на сервер устройства: их судит
      // профиль папки (центр домена на связи), как PATCH {folders}
      // Правка только папок (Unit.folders) — дело центра домена, не сервера устройства: как PATCH /units {folders}
      if ((r.patch || r.delete) && executorDown(u, r.patch)) return fail("SERVER_OFFLINE");
      if (r.patch) {
        // Копия: хук может привести правку к виду записи (имя без пробелов по краям), исходная нужна повтору
        const patch = clone(r.patch);
        const errs = unitPatchErrs(u, patch);
        if (errs.length) return failErr(errs[0]);
        const held = hooksProblem(u.kind, "beforeApply", [u, patch, true]);
        if (held) return failErr(hookErr(held, "", undefined, u.kind));
        const own = secretNamesOf(u);
        item.secret = touchesSecret(u, patch);
        item.before = { unitPatch: applyUnitPatch(u, patch) };
        item.after = unitFieldsOf(u, patch, own);
        unitChanged(u, true);
        // Операция с флагом autoRules (с 0.50.0): нужно ли камере автоправило (откат и повтор шага передают autoBack)
        const auto = r.autoRules ? autoRules(u, r.autoBack) : [];
        if (auto.length) Object.assign(item, { autoRules: auto, rules: (item.rules || []).concat(autoView(auto)) });
      } else if (r.move !== undefined) {
        const errs = unitMoveErrs(u, r.move, r.params);
        if (errs.length) return failErr(errs[0]);
        // С 0.62.0: флаг checkLicense — места в лицензии домена нет, объект остаётся, где был
        const lic = r.checkLicense === true ? licenseMoveProblem(u, r.move) : null;
        if (lic) return fail("LICENSE_EXCEEDED", lic);
        const mv = hookOf(u.kind, "move");
        if (mv) {
          const res = hookMove(mv, u, r.move, r.params);
          item.before = res.before;
          // Перенос заменил объект (сервер вида camera принят камерой, запись сервера снята): итог называет новый объект
          if (res.unit.uid !== u.uid) item.createdId = res.unit.uid;
          return ok(res.unit.version);
        }
        item.before = { parentId: applyUnitMove(u, r.move) };
        item.after = { parentId: u.parentId };
      } else if (r.action) {
        const cmd = commandOf(u, r.action);
        if (!cmd) {
          const stray = strayCommandProblem(u, r.action);
          return stray ? fail(stray.body.code, Object.assign({ field: "/action" }, stray.body.params || {})) : fail("NOT_FOUND", { field: "/action" });
        }
        const { desc, run } = cmd;
        // Команда с секретом в params (ActionDescriptor.direct, webcert.set) — только прямым вызовом: шаги операции сервер хранит и отдаёт
        if (desc.direct) return fail("NOT_SUPPORTED", { field: "/action", reason: "direct" });
        // Долгая команда с поведением уже запущена (POST /units/{uid}/actions/…): шаг — её срок по часам сервера
        if (r.until !== undefined) {
          item.before = {};
          return ok(u.version);
        }
        const bad = actionProblem(u, desc, r.params || {});
        if (bad) return fail(bad.body.code, Object.assign({}, bad.body.params || {}, bad.body.field ? { field: bad.body.field } : {}));
        audTouch(u);
        if (run) {
          const res = run(u, clone(r.params || {}), pctx, desc.id);
          if (Profiles.isProblem(res)) return failErr(hookErr(res, "", "/params/", u.kind));
          if (desc.id === "defaults") audKeepDefaults(u, res.result);
        } else runAction(u, desc, r.params || {});
        audCommand(u, desc.id, r.params);
        item.before = {};
      } else if (r.delete) {
        // Параметры удаления (0.44.0) — в params шага, проверка — как у DELETE /units/{uid}
        const opt = deleteOptionsOf(u.kind, r.params, false, "/params/");
        if (opt.errs.length) return failErr(opt.errs[0]);
        const errs = unitDeleteErrs(u, opt.options);
        // Хранилище, которое удаляет следующий шаг этой операции, — не «последний том» у его томов, но только если шаг его правда
        // удалит: шаг тома ждёт (postponed) и выполняется после шагов без ожидания. Хранилище удалено (том ушёл с ним) — шаг тома
        // выполнен; не удалено или шаг отменили — LAST_VOLUME
        if (errs.length && errs[0].code === "LAST_VOLUME" && !item.postponed) {
          deletingNow = new Set(op.items.filter((x) => x !== item && x.req.delete && x.state === "wait").map((x) => x.req.uid));
          let later;
          try {
            later = unitDeleteErrs(u, opt.options);
          } finally {
            deletingNow = null;
          }
          if (!later.length) return Object.assign(item, { postponed: true });
        }
        if (errs.length) return failErr(errs[0]);
        const version = u.version;
        const rem = hookOf(u.kind, "remove");
        if (rem) {
          // Своё удаление (каскад профиля): откат его не возвращает, как удаление старых путей
          hookRemove(rem, u, opt.options);
          item.before = { deleted: true };
          return ok(version);
        }
        // Потомок, над которым идёт другая операция (или другой шаг этой), — как у DELETE /units/{uid}: отказ BUSY
        const locked = lockedProblem(unitSubtree(u).map((x) => x.uid), heldBy(item, op));
        if (locked) return fail("BUSY", locked.body.params);
        item.before = { restore: unitRemoveTree(u) };
        return ok(version);
      } else if (r.folders) {
        const errs = folderChangeErrs(u, r.folders);
        if (errs.length) return failErr(errs[0]);
        item.before = { folders: applyUnitPatch(u, { folders: r.folders }).folders };
        unitChanged(u, false);
      } else if (r.createUnit) {
        const errs = unitCreateErrs(r.createUnit, u, "");
        if (errs.length) return failErr(errs[0]);
        const all = unitMake(r.createUnit, u), made = all[0];
        audMade(all);
        Object.assign(item, { createdId: made.uid, createdVersion: made.version, before: { unitRemove: made.uid } });
        const auto = r.autoRules ? autoRulesMade(all) : [];
        if (auto.length) Object.assign(item, { autoRules: auto, rules: (item.rules || []).concat(autoView(auto)) });
      } else if (r.createRule) {
        // С 0.48.0: правило — шаг операции, проверки — как у POST /rules. Объект шага правило не меняет: версия шага — его версия
        if (!caps().operations.includes("createRule") || !ruleStepsOn()) return fail("NOT_SUPPORTED", { field: "/createRule" });
        const bad = ruleRightProblem(r.createRule) || ruleProblem(r.createRule);
        if (bad) return fail(bad.body.code, Object.assign({}, bad.body.params || {}, bad.body.field ? { field: "/createRule/" + String(bad.body.field).split(".").join("/") } : {}));
        const rule = ruleAdd(r.createRule);
        Object.assign(item, { rules: [{ id: rule.id, name: rule.name, change: "created" }], before: { ruleRemove: rule.id, ruleVersion: rule.version } });
      } else return fail("NOT_SUPPORTED");
      return ok(u.version);
    }
    // Шаг отката по выполненному шагу x: что вернуть. Команду и папки назад не вернуть (как папки старых путей), секрет — тоже
    function unitUndo(x) {
      const r = x.req, uid = r.uid;
      if (r.patch) {
        if (x.secret) return { uid, undoable: false, why: "secret" };
        // Свойства, которые откат не возвращает (хук fixed: адрес и объём тома)
        const fixed = hooksOf(unitKindOf(x)).flatMap((h) => h.fixed || []);
        if (Object.keys(r.patch.properties || {}).some((n) => fixed.includes(n))) return { uid, undoable: false };
        return Object.assign({ uid, patch: x.before.unitPatch, expectUnit: x.after, forward: r.patch }, r.autoRules ? { autoRules: true } : {}, x.autoRules ? { autoBack: x.autoRules } : {});
      }
      // Удаление откатывается только у вида с restore (UnitKind.capabilities, с 0.51.0): объект возвращается целиком, с прежним uid
      if (r.delete) return x.before.deleted || !((kinds.get(unitKindOf(x)) || {}).capabilities || []).includes("restore") ? { uid, undoable: false } : { uid, restore: x.before.restore };
      if (r.createUnit) return { uid, unitRemove: x.createdId, expect: x.createdVersion };
      if (r.createRule) return { uid, ruleRemove: x.before.ruleRemove, expect: x.before.ruleVersion };
      if (r.move !== undefined && x.before.hookMove) {
        // Перенос со смыслом: назад — в прежнее место (у сервера — домен и распределён ли), если там, куда перенесли, он и стоит
        const b = x.before;
        return b.back ? { uid, move: b.back.parentId, params: clone(b.back.params), expectHere: b.here, forward: Object.assign({ move: r.move, params: clone(r.params || {}) }, r.checkLicense === true ? { checkLicense: true } : {}, r.waitLink === true ? { waitLink: true } : {}) } : { uid, undoable: false };
      }
      if (r.move !== undefined) return { uid, move: x.before.parentId, expectParent: x.after.parentId };
      return { uid, undoable: false, why: r.folders ? "folders" : "action" };
    }
    // Вид объекта шага: объект на складе, а если его уже нет — вид из снимка удаления
    const unitKindOf = (x) => (store.get(x.req.uid) || (x.before.restore ? x.before.restore[0].unit : {})).kind;
    // Шаг повтора по удачному шагу отката: то же, что делал исходный шаг. Снятое откатом созданное заново не создаётся
    function unitRedo(x) {
      const r = x.req, uid = r.uid;
      // Повтор вернёт и автоправило, которое откат снял (тем же id)
      if (r.patch) return Object.assign({ uid, patch: r.forward, expectUnit: x.after }, r.autoRules ? { autoRules: true } : {}, x.autoRules ? { autoBack: x.autoRules } : {});
      if (r.restore) return { uid, delete: true };
      if (r.move !== undefined && r.forward) return x.before.here ? Object.assign({ uid, move: r.forward.move, params: clone(r.forward.params), expectHere: x.before.here }, r.forward.checkLicense ? { checkLicense: true } : {}, r.forward.waitLink ? { waitLink: true } : {}) : { uid, undoable: false };
      if (r.move !== undefined) return { uid, move: r.expectParent, expectParent: r.move };
      return { uid, undoable: false };
    }
    // Шаг по uid в POST /operations: ровно одно действие; params — только у action, move и (с 0.44.0) delete. Цель — объект склада.
    // createRule — с 0.48.0
    const UNIT_STEP = ["patch", "action", "delete", "folders", "createUnit", "move", "createRule"];
    function unitStepProblem(r, i) {
      const at = `/items/${i}`;
      if (UNIT_STEP.filter((k) => r[k] !== undefined).length !== 1) return problem(422, "VALIDATION_FAILED", `У шага ровно одно из ${UNIT_STEP.join(", ")}`, { field: at });
      if (r.params !== undefined && r.action === undefined && r.move === undefined && !r.delete) return problem(422, "VALIDATION_FAILED", "params — только у action, move и delete", { field: `${at}/params` });
      // С 0.62.0: ждать связи и проверить лицензию — только у переноса
      const onlyMove = ["waitLink", "checkLicense"].find((k) => r[k] === true && r.move === undefined);
      if (onlyMove) return problem(422, "VALIDATION_FAILED", `${onlyMove} — только у шага move`, { field: `${at}/${onlyMove}` });
      // Объекта шага нет — как состав папки базы (/folders/{id}/devices): 422 на всю операцию, указатель — uid шага
      if (!store.get(r.uid)) return problem(422, "VALIDATION_FAILED", `Объекта ${r.uid} нет: операция не запущена, ничего не изменено`, { field: `${at}/uid`, params: { keyword: "x-ref", targetId: r.uid } });
      // Команда с секретом в params (ActionDescriptor.direct) — не шаг: операцию сервер хранит и отдаёт в GET /operations
      const cmd = r.action !== undefined ? unitCommand(store.get(r.uid).kind, r.action) : null;
      if (cmd && cmd.direct) return problem(422, "NOT_SUPPORTED", `Команду ${r.action} дают только прямым вызовом POST /units/{uid}/actions/${r.action}`, { field: `${at}/action`, params: { reason: "direct" } });
      return null;
    }
    // Версия цели нужна шагам, которые меняют сам объект: patch, delete, folders, move. Команде и созданию дочернего — нет
    const unitStepNeedsVersion = (r) => r.patch !== undefined || r.delete !== undefined || r.folders !== undefined || r.move !== undefined;
    // Состав папок в шагах проверяется до запуска, как состав папки в базе (/folders/{id}/devices, шаг folderIds у /operations):
    // папки нет или она в другом домене, запись в папки не входит — отклоняется вся операция, ничего не применено. Ответ —
    // отказ шага: field — указатель в теле запроса (/items/{i}/folders/0, /items/{i}/patch/folders/0), params.targetId — объект
    // шага. Права и связь с центром домена — при выполнении (как у шага базы): у шагов одной папки отказ одинаков у всех.
    // Прочее (описание вида, смысл профиля, связь сервера, перенос, удаление, команда) судится при выполнении, по строке
    function unitStepsPreflight(items) {
      for (const [i, r] of items.entries()) {
        const folders = r.folders !== undefined ? r.folders : r.patch && r.patch.folders;
        if (!folders) continue;
        const u = store.get(r.uid), at = r.folders !== undefined ? `/items/${i}` : `/items/${i}/patch`;
        let errs = !capOf(u.kind, "folders") ? [err("NOT_SUPPORTED", "/folders", { capability: "folders" })] : foldersErrs(u.kind, u.domainId, folders, "");
        if (!errs.length && tableOf(u.kind) === "devices" && folders.some((f) => !(u.folders || []).includes(f)) && !folderable(legacy.view(u))) errs = [err("NOT_SUPPORTED", "/folders")];
        if (!errs.length) continue;
        const e = errs[0];
        return problem(422, e.code, e.code === "NOT_SUPPORTED" ? "Эта запись в папки не входит: операция не запущена, ничего не изменено" : "Папки нет в домене объекта: операция не запущена, ничего не изменено",
          { field: at + e.field, params: Object.assign({}, e.params || {}, { targetId: r.uid }) });
      }
      return null;
    }
    // Мгновенный шаг (patch, folders, move: без команды устройству, удаления и создания) — у операции с wait выполняется
    // в самом запросе, как быстрые записи базы (/devices/update, /folders/{id}/devices, /servers/assign)
    const unitStepInstant = (r) => r.patch !== undefined || r.folders !== undefined || r.move !== undefined;
    /* ----- Домен: итог круга — хук core.domain/1, поле status.observed.stateSummary профиля vms.camera/1 (AreaStateSummary) ----- */

    /* ----- Большой набор ----- */

    // stand.large: устройства, серверы, папки, хранилища считаются при загрузке из номера: в файле набора только числа.
    // Числа — на весь набор. stand.large.domains (по умолчанию 1) — доменов, всё делится между ними поровну блоками по
    // порядку: серверы с хранилищами и томами, кластеры, папки, камеры (под серверами, ветка первого сервера, без сервера).
    // Домены сверх первого — копии первого объекта набора с именами из domainNames (иначе «Домен N»), ретранслятор — у первого.
    // Номера (uid, имена серверов, папок, камер) — сквозные по набору: при domains 1 раскладка та же, что без этих чисел
    function expandLarge(L) {
      const D = Math.max(1, L.domains || 1), names = L.domainNames || [];
      const uuidOf = (kind, n) => `${kind}${String(n).padStart(7, "0")}-0000-4000-8000-000000000000`;
      // Доля домена d из n и её начало: остаток — первым доменам
      const share = (n, d) => Math.floor(n / D) + (d < n % D ? 1 : 0);
      const from = (n, d) => d * Math.floor(n / D) + Math.min(d, n % D);
      const first = store.get(db.domains[0].id);
      if (names[0]) first.name = names[0];
      for (let d = 1; d < D; d++) {
        const u = clone(first);
        Object.assign(u, { uid: uuidOf("1", Number(first.uid.slice(1, 8)) + d), name: names[d] || `Домен ${d + 1}` });
        store.put(u);
      }
      legacy.rebuild();
      const doms = db.domains.slice(0, D).map((x) => x.id), dom = doms[0];
      const base = { port: 20111, role: "node", domainId: dom, allocated: true, class: "server", online: true, telemetry: { cpu: 20, ram: 40, net: 5, disk: 30 }, gpu: null, disks: [{ disk: "C:", sizeBytes: 274877906944, system: true }], version: "v0" };
      const srv = [], fold = [];
      doms.forEach((domainId, d) => {
        // Кластеров меньше, чем доменов: у домена без своей доли — один кластер (иначе в имени сервера был бы NaN)
        const s0 = from(L.servers, d), c0 = from(L.clusters, d), nc = Math.max(1, share(L.clusters, d)), f0 = from(L.folders, d);
        for (let j = 0; j < share(L.servers, d); j++) {
          const i = s0 + j;
          srv.push(Object.assign({}, base, { domainId, id: uuidOf("2", 1000 + i), name: `Кластер ${c0 + (j % nc) + 1}/Сервер ${String(i + 1).padStart(3, "0")}`, ip: `10.${(i >> 8) & 255}.${i & 255}.10` }));
        }
        for (let j = 0; j < share(L.folders, d); j++) fold.push({ id: uuidOf("4", 1000 + f0 + j), name: `Папка ${f0 + j + 1}`, domainId, parentId: null, deviceIds: [], version: "v0" });
      });
      db.servers = srv;
      // Ретранслятор первого домена: его доля кластеров (последние кластеры домена) и камеры за ним. Камеры в составе не
      // совпадут с именами кластеров
      const relayed = Math.min(share(L.relayed, 0), share(L.clusters, 0)), last = share(L.clusters, 0);
      db.relays = { [dom]: { "Кластер 1": Array.from({ length: relayed }, (x, i) => `Кластер ${last - i}`).concat(Array.from({ length: 3000 }, (x, i) => `cam-${i}`)) } };
      db.archives = db.servers.map((s, i) => ({ id: uuidOf("5", 1000 + i), name: `Хранилище ${i + 1}`, kind: "local", storage: "object", encrypted: false, retentionDays: 30, provider: null, serverId: s.id, domainId: null, version: "v0", admits: true }));
      db.volumes = db.archives.map((a, i) => ({ id: uuidOf("6", 1000 + i), archiveId: a.id, name: "D:", disk: "D:", sizeBytes: 4398046511104, usedPercent: 40, state: "ready", online: true, mode: "dir", dir: "D:\\Archive", version: "v0" }));
      db.folders = fold;
      // Камеры — сразу объектами склада: 250 000 записей через перевод старой таблицы шли бы дольше.
      // В каждом домене первый сервер — с большой веткой: его страница не кончается за одно чтение. Остальные поровну
      const firstBranch = L.firstBranch, folders = db.folders.map((f) => f.id);
      const servers = db.servers.map((s) => s.id), archives = db.archives.map((a) => a.id);
      doms.forEach((domainId, d) => {
        const n0 = from(L.cameras, d), s0 = from(L.servers, d), ns = share(L.servers, d), f0 = from(L.folders, d), nf = share(L.folders, d);
        const onServer = share(L.serverCameras, d);
        for (let k = 0; k < share(L.cameras, d); k++) {
          const i = n0 + k;
          const id = uuidOf("3", 100000 + i);
          const sid = k < firstBranch ? 0 : k < onServer ? (ns > 1 ? 1 + ((k - firstBranch) % (ns - 1)) : 0) : -1;
          const u = { uid: id, kind: "camera", parentId: null, domainId, name: `Камера ${String((i * 7919) % L.cameras).padStart(6, "0")}`, version: "v0",
            properties: { enabled: i % 200 !== 11 }, status: { link: i % 50 !== 7 ? "online" : "offline" } };
          if (sid >= 0 && ns) Object.assign(u.properties, { serverId: servers[s0 + sid], archiveId: archives[s0 + sid], recordMode: "always" });
          if (k % 40 === 0 && nf) u.folders = [folders[f0 + ((k / 40) % nf)]];
          store.put(u);
        }
      });
      legacy.rebuild();
    }

    /* ===== Выгрузка (ADR-0117): задание — части по камерам, ход по часам стенда, файлы со сроком =====
       Как api/server.js базы, но камера — объект по uid, вид которого реализует vms.camera/1; записи камеры — шкала хука
       vms.timeline/1 (profiles.js). Не камера — 422 NOT_SUPPORTED, нет объекта — 404, field — /cameras/i */
    const expAll = () => db.exports || (db.exports = []);
    // В заказе из конфиденциальной закладки — её id, время и комментарий: такое задание видят автор и люди с функцией роли
    const expSeen = (x) => x.by === myLogin() || seesSecretMarks() || !(db.bookmarks || []).some((m) => m.confidential && m.id === x.request.bookmarkId);
    const expSend = (type, x, payload) => send(type, Object.assign({ kind: "exportJob", entityId: x.id }, payload ? { payload } : {}), () => expSeen(x));
    // Справочник окна выгрузки — данные стенда (stand.exportReference, с 0.32.0; прежде — reference.export)
    const expRef = () => db.stand.exportReference;
    // Права человека: стенд правит их через stand.exportGrant (тесты), по умолчанию можно всё и без пароля
    const expGrant = () => Object.assign({ allowed: true, passwordRequired: false, privacyForced: false, supervisorRequired: false, watermark: false, depthHours: 0 }, db.stand.exportGrant || {});
    const expSupervisor = () => Object.assign({ login: "supervisor", password: "supervisor" }, db.stand.exportSupervisor || {});
    const expBad = (status, code, message, field, params) => ({ status, body: Object.assign({ code, message }, field ? { field } : {}, params ? { params } : {}) });
    // Камера заказа — запись-представление объекта склада; не камера или нет объекта — null
    const expCam = (uid) => {
      const u = uid == null ? null : store.get(uid);
      return u && tableOf(u.kind) === "devices" && isCamera(u) ? legacy.view(u) : null;
    };
    const expOverlap = (rec, a, b) => hTimeline.camSpans(rec, pctx).some((s) => s.startMs < b && s.endMs > a);
    const expSec = (body) => (body.periods || []).reduce((n, p) => n + Math.max(0, (Date.parse(p.to) - Date.parse(p.from)) / 1000), 0);
    const expTranscode = (b) => {
      const q = b.quality || {}, t = b.titles || {};
      return b.mode === "video" && ((q.codec && q.codec !== "source") || (q.resolution && q.resolution !== "source") || (q.compression && q.compression !== "default") || q.fpsDivisor > 1 || !!q.maxFps || q.speed > 1
        || ((t.fields || []).length > 0 && t.overlay !== "soft") || b.cameras.some((c) => c.area));
    };
    const expClean = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "");
    function expNames(b) {
      const f = expRef().formats.find((x) => x.id === b.format), zip = !!b.password && f && f.password === "zip";
      const ext = zip ? "zip" : b.format;
      const at = b.mode === "frame" ? (b.source === "live" ? now() : Date.parse(b.at)) : Math.min(...(b.periods || []).map((p) => Date.parse(p.from)));
      // Время в имени — по часам системы (Me.timezone), как его видит оператор
      const stamp = new Date(Number.isFinite(at) && at > 0 ? at : now()).toLocaleString("sv-SE", { timeZone: db.timezone || "UTC" }).replace(/[-:]/g, "").replace(" ", "-");
      const cam = (c) => { const rec = expCam(c.uid), srv = rec && rec.serverId && byId("servers", rec.serverId); return expClean(`${srv ? srv.name : "VMS"}_${rec ? rec.name : c.uid}`); };
      if (b.singleFile && b.cameras.length > 1) return [{ name: `${expClean(b.name || `${b.cameras.length}_камер`)}[${stamp}].${ext}` }];
      return b.cameras.map((c, i) => ({ uid: c.uid, name: `${b.name ? expClean(b.name) + (b.cameras.length > 1 ? `_${i + 1}` : "") : cam(c)}[${stamp}].${ext}` }));
    }
    // Все отказы заказа по порядку полей. Первый — ответ POST /exports, все — POST /exports/check
    function expProblems(b) {
      const out = [], R = expRef(), L = R.limits, g = expGrant(), add = (status, code, message, field, params) => out.push(expBad(status, code, message, field, params));
      if (!g.allowed) add(403, "PERMISSION_DENIED", "Нет права на выгрузку");
      if (g.refusal) add(403, "PERMISSION_DENIED", g.refusal, undefined, g.privacyForced ? { reason: "privacy" } : undefined);
      const f = R.formats.find((x) => x.id === b.format), live = b.source === "live";
      if (!f) add(422, "NOT_SUPPORTED", "Такого формата нет", "/format");
      else if (f.kind !== b.mode || (live ? !f.entries.includes("live") : !f.entries.includes("archive"))) add(422, "NOT_SUPPORTED", "Формат не подходит к выгрузке", "/format");
      if (b.mode === "video" && !can("exportVideo")) add(422, "NOT_SUPPORTED", "Видео система не выгружает", "/mode");
      if (b.mode === "frame" && !live && !can("exportFrame")) add(422, "NOT_SUPPORTED", "Кадр архива система не выгружает", "/mode");
      if (live && (b.mode !== "frame" || !can("exportLiveFrame"))) add(422, "NOT_SUPPORTED", "Живым бывает только кадр", "/source");
      if (b.cameras.length > L.maxCameras) add(422, "LIMIT_EXCEEDED", "Слишком много камер", "/cameras", { limit: "maxCameras", max: L.maxCameras });
      if (b.cameras.length > 1 && !can("exportMultiCamera")) add(422, "NOT_SUPPORTED", "Одна камера в задании", "/cameras");
      if (b.cameras.length > 1 && b.mode === "frame") add(422, "NOT_SUPPORTED", "Кадр — одной камеры", "/cameras");
      b.cameras.forEach((c, i) => {
        const u = store.get(c.uid), rec = expCam(c.uid), w = `/cameras/${i}`;
        if (!u) return add(404, "NOT_FOUND", "Камеры нет", w);
        if (!rec) return add(422, "NOT_SUPPORTED", `Вид ${u.kind} не реализует vms.camera/1: выгрузка — только у камеры`, w, { kind: u.kind, profile: "vms.camera/1" });
        if ((db.stand.otherCluster || {})[rec.id]) add(409, "OTHER_CLUSTER", "Камера другого кластера: выгрузка через него", w, { url: db.stand.otherCluster[rec.id] });
        if ((db.stand.exportDenied || []).includes(rec.id)) add(403, "PERMISSION_DENIED", "Нет права на эту камеру", w);
        if (live && rec.online === false) add(409, "DEVICE_OFFLINE", "Камера без связи", w);
        const a = c.area;
        if (a) {
          if (!can("exportArea")) add(422, "NOT_SUPPORTED", "Область кадра система не обрезает", `${w}/area`);
          else if (!(a.w > 0 && a.h > 0 && a.x + a.w <= 1 + 1e-9 && a.y + a.h <= 1 + 1e-9)) add(422, "VALIDATION_FAILED", "Область выходит за кадр или пуста", `${w}/area`);
        }
      });
      if (b.mode === "video") {
        const ps = b.periods || [];
        if (!ps.length) add(422, "VALIDATION_FAILED", "Укажите отрезок", "/periods");
        if (ps.length > L.maxPeriods) add(422, "LIMIT_EXCEEDED", "Слишком много отрезков", "/periods", { limit: "maxPeriods", max: L.maxPeriods });
        if (ps.length > 1 && !can("exportMultiPeriod")) add(422, "NOT_SUPPORTED", "Один отрезок в задании", "/periods");
        ps.forEach((p, i) => { if (!(Date.parse(p.to) > Date.parse(p.from))) add(422, "VALIDATION_FAILED", "Конец позже начала", `/periods/${i}/to`); else if (Date.parse(p.from) > now()) add(422, "VALIDATION_FAILED", "Отрезок в будущем", `/periods/${i}/from`); });
        if (expSec(b) * b.cameras.length > L.maxTotalSec) add(422, "LIMIT_EXCEEDED", "Видео в задании слишком много", "/periods", { limit: "maxTotalSec", max: L.maxTotalSec });
        const recs = b.cameras.map((c) => expCam(c.uid)).filter(Boolean);
        ps.forEach((p, i) => { if (Date.parse(p.to) > Date.parse(p.from) && recs.length && !recs.some((r) => expOverlap(r, Date.parse(p.from), Date.parse(p.to)))) add(422, "NO_RECORDING", "В отрезке нет записи", `/periods/${i}`); });
      }
      if (b.mode === "frame" && !live) {
        const at = Date.parse(b.at), rec = expCam((b.cameras[0] || {}).uid);
        if (!(at > 0)) add(422, "VALIDATION_FAILED", "Укажите момент кадра", "/at");
        else if (rec && !expOverlap(rec, at - 10000, at + 1)) add(422, "NO_RECORDING", "В этот момент записи нет", "/at");
      }
      if (b.singleFile && b.cameras.length > 1 && !(can("exportSingleFile") && f && f.singleFile === "tracks")) add(422, "NOT_SUPPORTED", "«В один файл» — только MKV", "/singleFile");
      if (b.password && !can("exportPassword")) add(422, "NOT_SUPPORTED", "Пароль система не ставит", "/password");
      if (g.passwordRequired && !b.password && !g.refusal) add(422, "PASSWORD_REQUIRED", "Политика требует пароль", "/password");
      const q = b.quality || {};
      if (q.codec && f && !f.codecs.includes(q.codec)) add(422, "NOT_SUPPORTED", "Кодек не подходит к формату", "/quality/codec");
      if (expTranscode(Object.assign({}, b, { cameras: [] })) && !can("exportTranscode")) add(422, "NOT_SUPPORTED", "Перекодирование система не делает", "/quality");
      if ((b.titles || {}).fields && b.titles.fields.length && !can("exportTitles")) add(422, "NOT_SUPPORTED", "Титры система не накладывает", "/titles");
      if (((b.titles || {}).eventSource || {}).on && !can("exportEventTitles")) add(422, "NOT_SUPPORTED", "Титров источника событий система не накладывает", "/titles/eventSource");
      if ((b.titles || {}).overlay === "soft" && f && !f.softTitles) add(422, "NOT_SUPPORTED", "Программные титры — не в этом формате", "/titles/overlay");
      const sp = b.special || {};
      if (sp.audio && !can("exportAudio")) add(422, "NOT_SUPPORTED", "Звук система не выгружает", "/special/audio");
      if (sp.player && !(can("exportPlayer") && f && f.player)) add(422, "NOT_SUPPORTED", "Плеера нет", "/special/player");
      if (sp.maxFileMb > L.maxFileMbMax) add(422, "LIMIT_EXCEEDED", "Часть файла больше предела", "/special/maxFileMb", { limit: "maxFileMbMax", max: L.maxFileMbMax });
      if (b.highlight && !can("exportTracks")) add(422, "NOT_SUPPORTED", "Треков система не рисует", "/highlight");
      if (b.privacy && b.privacy.mode !== "none" && !can("exportPrivacy")) add(422, "NOT_SUPPORTED", "Маскирования нет", "/privacy");
      // Надзор над выгрузкой — по выдаче прав, от accessSupervision не зависит. Кто подходит — задаёт стенд (stand.exportSupervisor)
      if (g.supervisorRequired) {
        const s = b.supervisor, right = expSupervisor();
        if (!s) add(403, "SUPERVISOR_REQUIRED", "Нужно подтверждение супервизора", "/supervisor");
        else if (s.login === myLogin() || s.login !== right.login || s.password !== right.password) add(403, "SUPERVISOR_REJECTED", "Супервизор не подтвердил", "/supervisor");
      }
      if (b.destination === "cloud" && !can("exportCloud")) add(422, "NOT_SUPPORTED", "Выгрузки в облако нет", "/destination");
      return out;
    }
    const expPublic = (b) => { const r = clone(b); delete r.password; if (r.supervisor) delete r.supervisor.password; delete r.idempotencyKey; return r; };
    // Ход части: длительность по объёму, кадр — за секунду с небольшим. Состояние считается в tick, не по таймеру браузера
    let expWork = new Map();
    function expMake(b, retryOf) {
      const g = expGrant(), live = b.source === "live", t = now(), names = expNames(b);
      const span = b.mode === "video" ? { from: iso(Math.min(...b.periods.map((p) => Date.parse(p.from)))), to: iso(Math.max(...b.periods.map((p) => Date.parse(p.to)))) } : { at: iso(live ? t : Date.parse(b.at)) };
      const x = { id: uuid("export"), state: "queued", createdAt: iso(t), by: myLogin(), progress: { percent: 0, done: 0, total: b.cameras.length },
        parts: b.cameras.map((c) => Object.assign({ uid: c.uid, state: "wait", percent: 0 }, span)), files: [], request: expPublic(b),
        enforced: { privacy: g.privacyForced, watermark: g.watermark, password: g.passwordRequired }, transcode: expTranscode(b) };
      if (b.supervisor && g.supervisorRequired) x.supervisedBy = b.supervisor.login;
      if (retryOf) x.retryOf = retryOf;
      x.hasPassword = !!b.password;
      const sec = expSec(b), dur = b.mode === "frame" ? 1200 : Math.min(2500 + (sec / 3600) * (x.transcode ? 9000 : 4000), 15000);
      expWork.set(x.id, { start: t + 300, dur, names, sentAt: 0, sizes: b.cameras.map(() => (b.mode === "frame" ? 180000 + Math.floor(Math.random() * 90000) : Math.max(1, Math.round(sec * (x.transcode ? 220000 : 500000))))) });
      expAll().push(x);
      return x;
    }
    function expPartFate(x, i) {
      const b = x.request, rec = expCam(x.parts[i].uid), fail = (db.stand.exportFail || {})[x.parts[i].uid];
      if (fail) return { state: "fail", code: fail };
      if (!rec) return { state: "fail", code: "unreachable" };
      if (b.source === "live") return rec.online === false ? { state: "fail", code: "offline" } : { state: "ok" };
      if (b.mode === "frame") return expOverlap(rec, Date.parse(b.at) - 10000, Date.parse(b.at) + 1) ? { state: "ok" } : { state: "fail", code: "no_recording" };
      const has = b.periods.map((p) => expOverlap(rec, Date.parse(p.from), Date.parse(p.to)));
      if (!has.some(Boolean)) return { state: "fail", code: "no_recording" };
      const spans = hTimeline.camSpans(rec, pctx);
      const full = b.periods.every((p) => spans.some((s) => s.startMs <= Date.parse(p.from) && s.endMs >= Date.parse(p.to)));
      return full ? { state: "ok" } : { state: "ok", partial: true };
    }
    const expMedia = { mkv: "video/x-matroska", mp4: "video/mp4", avi: "video/x-msvideo", jpg: "image/jpeg", pdf: "application/pdf", zip: "application/zip" };
    function expFinish(x, w) {
      const done = x.parts.filter((p) => p.state === "ok");
      x.state = x.state === "cancelled" ? "cancelled" : done.length ? "done" : "failed";
      x.finishedAt = iso(now());
      if (x.state === "done") {
        const keep = now() + expRef().limits.keepSec * 1000, single = w.names.length === 1 && x.parts.length > 1;
        x.files = (single ? [w.names[0]] : x.parts.map((p, i) => (p.state === "ok" ? w.names[i] : null))).map((n, i) => n && {
          id: `f${i + 1}`, uid: single ? undefined : x.parts[i].uid, name: n.name, sizeBytes: single ? w.sizes.reduce((a, b2) => a + b2, 0) : w.sizes[i],
          sha256: (x.id.replace(/-/g, "") + "0".repeat(64)).slice(0, 56) + String(i + 1).padStart(8, "0"), mediaType: expMedia[n.name.split(".").pop()] || "application/octet-stream", expiresAt: iso(keep) }).filter(Boolean);
        x.files.forEach((f) => f.uid === undefined && delete f.uid);
        x.expiresAt = iso(keep);
      }
      x.progress = { percent: 100, done: x.parts.filter((p) => p.state !== "wait" && p.state !== "run").length, total: x.parts.length };
      expSend("export.finished", x, { state: x.state, files: clone(x.files) });
    }
    function exportTick() {
      const t = now();
      expAll().forEach((x) => {
        if (x.state === "done" && x.expiresAt && Date.parse(x.expiresAt) <= t) {
          x.state = "expired"; x.files = [];
          expSend("entity.changed", x);
          return;
        }
        if (x.state !== "queued" && x.state !== "running") return;
        const w = expWork.get(x.id);
        if (!w || t < w.start) return;
        x.state = "running";
        let moved = false;
        x.parts.forEach((p, i) => {
          if (p.state !== "wait" && p.state !== "run") return;
          // Части идут рядом со своими записями, поэтому параллельно; у каждой свой темп
          const pct = Math.min(100, Math.floor(((t - w.start) / (w.dur * (1 + i * 0.15))) * 100));
          if (pct < 100) { if (p.state !== "run" || pct - p.percent >= 5) { p.state = "run"; p.percent = pct; moved = true; } return; }
          const fate = expPartFate(x, i);
          Object.assign(p, { state: fate.state, percent: fate.state === "ok" ? 100 : p.percent });
          if (fate.code) p.code = fate.code;
          if (fate.partial) p.partial = true;
          moved = true;
        });
        const finished = x.parts.filter((p) => p.state !== "wait" && p.state !== "run").length;
        x.progress = { percent: Math.floor(x.parts.reduce((n, p) => n + (p.state === "run" || p.state === "ok" ? p.percent : p.state === "wait" ? 0 : 100), 0) / x.parts.length), done: finished, total: x.parts.length };
        if (finished === x.parts.length) return expFinish(x, w);
        if (moved && t - w.sentAt >= 400) { w.sentAt = t; expSend("export.progress", x, { progress: clone(x.progress), parts: clone(x.parts) }); }
      });
    }
    const expFind = (id) => expAll().find((e) => e.id === id && expSeen(e));

    /* ===== Маршруты ===== */

    const notFound = (what) => problem(404, "NOT_FOUND", `${what} не найден(а)`);
    // Путь ядра /units/{uid}/…: вид объекта реализует профиль. field отказа — указатель: свойство объекта — /properties/…,
    // поле тела — /<имя> (тело — та же схема, что у старого пути), тип записи — /kind
    const SUBJECT_POINTER = { type: "/kind", ptz: "/properties/ptz", ptzEnabled: "/properties/ptzEnabled", direct: "/properties/direct" };
    function subject(uid, profile, fn) {
      const u = store.get(uid);
      if (!u) return notFound("Объект");
      if (tableOf(u.kind) !== "devices" || !kinds.profileOf(u.kind, profile)) return problem(422, "NOT_SUPPORTED", `Вид ${u.kind} не реализует ${profile}`, { field: "/kind", params: { kind: u.kind, profile } });
      // Право на профиль — UnitKind.apiRights (PTZ камеры — класс tel); нет записи — не судится
      const denied = rightProblem(u, ((kinds.get(u.kind) || {}).apiRights || {})[profile], `Пути ${profile} нужно право ${profile}`);
      if (denied) return denied;
      const res = fn(legacy.view(u));
      const f = res && res.status >= 400 && res.body ? res.body.field : undefined;
      if (f == null || String(f).startsWith("/")) return res;
      return { status: res.status, body: Object.assign({}, res.body, { field: SUBJECT_POINTER[f] || `/${f}` }) };
    }
    // Пресеты по хуку vms.ptz/1: отказ, «менять нечего» или новый состав; ответ — объект
    function presetsDone(rec, r) {
      if (Profiles.isProblem(r)) return r;
      if (!r.same) setPresets(rec, r.presets);
      return one(unitView(store.get(rec.id)));
    }
    function getter(table, label) {
      const show = (r) => (table === "rules" ? ruleView(r) : clone(r));
      return [
        ["GET", `/${table}`, () => items(db[table].map(show))],
        [
          "GET",
          `/${table}/{id}`,
          (p) => {
            const rec = byId(table, p.id);
            return rec ? one(show(rec)) : notFound(label);
          },
        ],
      ];
    }

    // Без связи с доменом сервер входа видит только свой кластер: первый сервер домена, если стенд не сказал иначе
    function hiddenServers() {
      const out = new Set();
      db.domains.filter((d) => d.online === false && d.stand !== "own").forEach((d) => {
        const mine = db.servers.filter((s) => s.domainId === d.id && s.allocated);
        if (!mine.length || !mine[0].name.includes("/")) return;
        const own = mine[0].name.slice(0, mine[0].name.indexOf("/"));
        mine.forEach((s) => { if (!s.name.startsWith(own + "/")) out.add(s.id); });
      });
      return out;
    }
    // ── Пути области: поиск в сети, сценарии между камерами, ретрансляторы ──
    // С 0.29.0 — пути профилей /units/{uid}/… (vms.discovery/1, vms.scenarios/1, vms.relays/1): uid — объект области, вид
    // которого объявил профиль (p.id — uid области). Прежние пути /domains/{id}/… сняты в 0.32.0
    const AREA_API = {
      relays: (p) => (byId("domains", p.id) ? items(Object.keys((db.relays || {})[p.id] || {}).sort().map((name) => ({ name }))) : notFound("Домен")),
      relay: (p) => {
        const r = byId("domains", p.id) && ((db.relays || {})[p.id] || {})[p.name];
        return r ? { status: 200, body: { name: p.name, members: r.slice().sort() } } : notFound("Ретранслятор");
      },
      scenarios: (p) => (byId("domains", p.id) ? one(scenarioView(scenarioDoc(p.id))) : notFound("Домен")),
      putScenarios: (p, q, body, headers) => {
        const dom = byId("domains", p.id);
        if (!dom) return notFound("Домен");
        if (!holdsAdmin(db.access, me)) return problem(403, "PERMISSION_DENIED", "Документ ведёт администратор домена");
        const doc = scenarioDoc(p.id);
        const bad = precondition(doc, headers) || (dom.online === false ? problem(409, "SERVER_OFFLINE", "Нет связи с доменом") : null) || scenarioProblem(body.items);
        if (bad) return bad;
        doc.items = clone(body.items);
        bump(doc);
        send("entity.changed", { kind: "scenarios", entityId: p.id, version: doc.version });
        return one(scenarioView(doc));
      },
      scenariosStatus: (p) => {
        if (!byId("domains", p.id)) return notFound("Домен");
        const doc = scenarioDoc(p.id), st = (db.scenarioStatus || {})[p.id] || {};
        return items(doc.items.filter((x) => st[x.name]).map((x) => clone(st[x.name])));
      },
      startDiscovery: (p, q, body) => {
        if (!byId("domains", p.id)) return notFound("Домен");
        // С 0.36.0 — необязательное тело DiscoveryStart: сервер и категория. Нет тела — все серверы области, IP-устройства. idempotencyKey (его кладёт мост) стенд не хранит: второй поиск — 409 BUSY
        const b = body == null ? {} : body;
        if (typeof b !== "object" || Array.isArray(b)) return problem(422, "VALIDATION_FAILED", "Тело — объект DiscoveryStart", { field: "/" });
        const extra = Object.keys(b).find((k) => !["serverId", "category", "idempotencyKey"].includes(k));
        if (extra) return problem(422, "VALIDATION_FAILED", `Поле ${extra} не входит в DiscoveryStart`, { field: `/${extra}` });
        const serverId = b.serverId == null ? null : b.serverId;
        if (serverId !== null) {
          const srv = byId("servers", serverId);
          if (!srv || srv.domainId !== p.id) return problem(422, "VALIDATION_FAILED", "serverId — сервер этой области", { field: "/serverId", params: { serverId } });
        }
        if (b.idempotencyKey !== undefined && !(typeof b.idempotencyKey === "string" && b.idempotencyKey.length >= 8)) return problem(422, "VALIDATION_FAILED", "idempotencyKey — строка от 8 знаков", { field: "/idempotencyKey" });
        const category = b.category === undefined ? "ip" : b.category;
        if (!["ip", "acfa", "textEvent"].includes(category)) return problem(422, "VALIDATION_FAILED", "category — ip, acfa или textEvent", { field: "/category" });
        const job = discoveryOf(p.id);
        if (job.state === "searching") return problem(409, "BUSY", "Поиск в сети домена уже идёт");
        // Новый поиск заменяет итог прежнего: найденное появляется по одному, как при настоящем опросе
        Object.assign(job, { state: "searching", progress: 0, startedAt: iso(now()), finishedAt: null, candidateIds: [], serverId, category });
        // Первая находка — сразу, следующие — раз в 140 мс
        searches.set(p.id, { queue: db.network.filter((c) => discoverySees(c, p.id, serverId, category)).map((c) => c.id), total: 0, nextAt: now() });
        searches.get(p.id).total = searches.get(p.id).queue.length;
        if (!searches.get(p.id).total) finishDiscovery(p.id, "done");
        else tickDiscovery([]);
        return { status: 202, body: discoveryView(p.id) };
      },
      stopDiscovery: (p) => {
        if (!byId("domains", p.id)) return notFound("Домен");
        if (searches.has(p.id)) finishDiscovery(p.id, "stopped");
        return { status: 200, body: discoveryView(p.id) };
      },
      discovery: (p, q) => {
        if (!byId("domains", p.id)) return notFound("Домен");
        const whole = discoveryView(p.id);
        // Поиск отдаёт находки в своём порядке: номер находки
        const res = pageList(q, `discovery:${p.id}`, whole.candidates, (c) => String(whole.candidates.indexOf(c)).padStart(8, "0"), (c) => c, { total: whole.candidates.length });
        if (res.status !== 200) return res;
        return { status: 200, body: Object.assign(whole, res.body, { candidates: res.body.items, items: undefined }) };
      },
    };
    // Путь профиля области: объекта нет — 404, вид не объявил профиль — 422 NOT_SUPPORTED (field /kind); дальше — прежний обработчик.
    // field отказа по телу — JSON Pointer (items[0].name → /items/0/name); по параметру адреса (cursor, limit) — имя, как у GET /units.
    // Ответ — маршрут целиком: метод и шаблон нужны, чтобы найти параметры адреса операции в контракте
    const areaRoute = (method, template, profile, name) => [method, template, (p, q, body, headers) => {
      const u = store.get(p.uid);
      if (!u) return notFound("Объект");
      if (!kinds.profileOf(u.kind, profile)) return problem(422, "NOT_SUPPORTED", `Вид ${u.kind} не реализует ${profile}`, { field: "/kind", params: { kind: u.kind, profile } });
      const res = AREA_API[name](Object.assign({}, p, { id: p.uid }), q, body, headers);
      const f = res && res.status >= 400 && res.body ? res.body.field : undefined;
      if (typeof f !== "string" || f.startsWith("/") || (QUERY_PARAMS[`${method} ${shape(template)}`] || new Set()).has(f)) return res;
      return { status: res.status, body: Object.assign({}, res.body, { field: "/" + f.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean).join("/") }) };
    }];
    /* Вход в домены (0.100.0). Сессия стенда одна на браузер: вошедший — me. Домены стенда — SIGNIN_STAND: адрес → имя,
       номер объекта домена в наборе и свой ответ (silent — нет ответа, refused — отказ с причиной, password — своя пара
       домена, lockMinutes — пользователь заблокирован, opens — расписание откроет вход в ЧЧ:ММ, code — код 2FA стенда,
       expired — срок пароля кончился, confirm — нужен второй человек). Прочие адреса — домен без своих правил, адрес на
       .invalid — нет ответа. Пользователь и политика — по данным стенда: пароль, заданный после загрузки (прежний — любой
       без «wrong», как проверка каталога), блокировка по lockAfterFails, mustChangePassword, ключ 2FA (код TOTP). Второй
       человек — пара stand.exportSupervisor, как у выгрузки. Предела частоты (429) стенд не ставит */
    const SIGNIN_PUBLIC = new Set(["getSignIn", "signIn", "probeSignIn", "continueSignIn"]);
    const SIGNIN_MAX = 32, SIGNIN_SEC = 300;
    // Отказы домена — в журнал как login.fail; code, expired, confirm — ещё не отказ, а шаг
    const SIGNIN_FAILS = new Set(["wrong", "noAnswer", "locked", "schedule", "refused"]);
    /* Домены стенда: как отвечает адрес на вход. domain — номер объекта домена в наборе (domainId вошедшего); login и
       password — своя пара домена (пользователя стенда у неё нет: сессию она не ставит); silent — не отвечает (и любой адрес на .invalid); lockMinutes — пользователь заблокирован
       на столько минут; opens — расписание откроет вход в ЧЧ:ММ; code — домен ждёт код 2FA (этот код верный); expired — срок
       пароля кончился; confirm — нужен второй человек; refused — отказ с этой причиной. Адрес не из таблицы — обычный домен
       без объекта: верен пароль, заданный после загрузки, а до него — любой без «wrong» */
    const SIGNIN_STAND = [
      { address: "10.0.11.30", name: "Центральный офис", domain: 0 },
      { address: "10.0.11.34", name: "Склад Подольск", domain: 1 },
      { address: "kzn.vms.local", name: "Филиал Казань", domain: 2, login: "kzn.admin", password: "Kazan-2026" },
      { address: "10.20.4.11:20109", name: "Распределительный центр Санкт-Петербург — Шушары, корпус 2", silent: true },
      { address: "ekb-vms01.corp.local", name: "Филиал Екатеринбург", lockMinutes: 15 },
      { address: "10.40.0.7", name: "Новосибирск — стоянка грузовиков", opens: "08:00" },
      { address: "archive.vms.local:20111", name: "Архив видео (только чтение)" },
      { address: "10.0.21.5", name: "Москва — бизнес-центр «Северный»", domain: 3, code: "123456" },
      { address: "tula-vms.corp.local", name: "Тула — склад готовой продукции", expired: "age" },
      { address: "10.60.1.12", name: "Ростов-на-Дону — офис продаж", confirm: true },
      { address: "10.70.3.2:20109", name: "Калининград — порт, терминал 3", code: "246810" },
      { address: "lab.vms.local", name: "Тестовый стенд" },
      { address: "10.99.0.1", name: "Подрядчик", refused: "address" },
    ];
    const signinKey = (address) => String(address).trim().toLowerCase();
    const signinRow = (address) => SIGNIN_STAND.find((r) => r.address.toLowerCase() === signinKey(address)) || {};
    const signinSilent = (address, row) => !!row.silent || /\.invalid(:\d+)?$/i.test(String(address).trim());
    // Ближайшее ЧЧ:ММ по часам системы (часовой пояс db.timezone)
    function signinOpens(hhmm) {
      const tz = db.timezone || "UTC";
      const wall = (ms) => Date.parse(new Date(ms).toLocaleString("sv-SE", { timeZone: tz }).replace(" ", "T") + "Z");
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now()));
      let at = Date.parse(`${day}T${hhmm}:00Z`) - (wall(now()) - now());
      if (at <= now()) at += 864e5;
      return iso(at);
    }
    const signinUser = (login) => db.access.users.find((u) => u.login === login) || null;
    // Блокировка логина: пользователя — его lockedUntil, неизвестного логина — своя, чтобы ответ не выдал, есть ли логин
    const signinLockedUntil = (u, login) => {
      const at = u ? u.lockedUntil : signinGhosts.get(login);
      const until = Date.parse(at || "");
      return Number.isFinite(until) && until > now() ? at : null;
    };
    // Номер попытки: случайный UUID v4 (122 случайных бита), его не угадать по соседнему
    function signinId() {
      const b = randomBytes(16);
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }
    // Пароль подходит: своя пара у домена с парой стенда; иначе — заданный после загрузки, а прежний — любой без «wrong»
    function signinPasswordFits(u, password, row, login) {
      if (row.password) return login === row.login && password === row.password;
      if (!u) return false;
      const known = (pwdUsed.get(u.id) || [])[0];
      return known != null ? password === known : !/wrong/i.test(password);
    }
    function signinJournal(kind, login, text, address) {
      const at = iso(now());
      journalAdd({ id: uuid("journal"), at, occurredAt: at, category: "audit", level: "audit", kind, source: "backend", actor: login || J_SYSTEM, text,
        fields: Object.assign({ operation: kind === "logout" ? "signOut" : "signIn" }, reqIp ? { ip: reqIp } : {}, address ? { address } : {}, audWho((signinUser(login) || {}).id, null)) });
    }
    // Неудача пароля или кода: счётчик подряд; дошёл до lockAfterFails — блокировка, как у бэкенда. Неизвестный логин
    // считается так же и блокируется на тот же срок: по ответу не узнать, есть ли такой логин
    function signinFail(login, u) {
      const P = accessPolicy();
      if (!P.lockAfterFails) return { left: null };
      const key = u ? u.id : `login:${login}`;
      const n = (signinFails.get(key) || 0) + 1;
      if (n < P.lockAfterFails) {
        signinFails.set(key, n);
        return { left: P.lockAfterFails - n };
      }
      signinFails.delete(key);
      if (!u) {
        const until = P.lockMinutes ? iso(now() + P.lockMinutes * 60000) : "9999-12-31T23:59:59Z";
        signinGhosts.set(login, until);
        return { locked: until };
      }
      u.lockedUntil = P.lockMinutes ? iso(now() + P.lockMinutes * 60000) : "9999-12-31T23:59:59Z";
      const a = db.access;
      a.history.unshift({ id: uuid("history"), at: iso(now()), actor: J_SYSTEM, text: `заблокирован пользователь ${u.login}: неверный пароль ${P.lockAfterFails} раз подряд`, userId: u.id });
      audNote("user.locked", `пользователь «${u.login}», неверных паролей подряд: ${n}`, { by: J_SYSTEM, node: audNode(null), fields: Object.assign({ userId: u.id, attempts: n }, reqIp ? { ip: reqIp } : {}) });
      bump(a);
      send("entity.changed", { kind: "access", version: a.version });
      return { locked: u.lockedUntil };
    }
    // Домен после верного пароля: шаги, которых он ждёт, по порядку — код, новый пароль, второй человек
    function signinPending(u, row) {
      const out = [];
      if (row.code || (u && twoFactorKeys.has(u.id))) out.push("code");
      if (row.expired || (u && u.mustChangePassword && !row.password)) out.push("expired");
      if (row.confirm) out.push("confirm");
      return out;
    }
    // Ответ домена на пару логин — пароль. d — запись домена попытки: в неё ложатся ожидаемые шаги
    function signinTry(d, login, password, failed) {
      const row = signinRow(d.address);
      d.login = login;
      d.reason = null;
      ["attemptsLeft", "lockedUntil", "opensAt", "name", "userId"].forEach((k) => delete d[k]);
      if (signinSilent(d.address, row)) return (d.outcome = "noAnswer");
      if (row.refused) return ((d.reason = row.refused), (d.outcome = "refused"));
      const u = row.password ? null : signinUser(login);
      const until = row.lockMinutes ? iso(now() + row.lockMinutes * 60000) : row.password ? null : signinLockedUntil(u, login);
      if (until) return ((d.lockedUntil = until), (d.outcome = "locked"));
      if (!signinPasswordFits(u, password, row, login)) {
        if (!row.password) failed.add(login);
        return (d.outcome = "wrong");
      }
      d.userId = u ? u.id : null;
      d.name = row.name || null;
      if (row.opens) return ((d.opensAt = signinOpens(row.opens)), (d.outcome = "schedule"));
      d.pending = signinPending(u, row);
      return signinNext(d);
    }
    function signinNext(d) {
      const row = signinRow(d.address);
      d.outcome = d.pending.length ? d.pending[0] : "done";
      if (d.outcome === "expired") d.reason = d.reason || (row.expired ? "age" : "mustChange");
      return d.outcome;
    }
    // Неверные пароли запроса — одна неудача на пользователя; дошли до блокировки — его домены wrong становятся locked
    function signinCount(at, failed) {
      failed.forEach((login) => {
        const f = signinFail(login, signinUser(login));
        at.domains.filter((d) => d.outcome === "wrong" && d.login === login && !signinRow(d.address).password).forEach((d) => {
          if (f && f.locked) Object.assign(d, { outcome: "locked", lockedUntil: f.locked });
          else if (f && f.left != null) d.attemptsLeft = f.left;
        });
      });
    }
    // Вошёл домен пользователя стенда — сессия: этот пользователь становится me. Своя пара домена (без пользователя стенда)
    // сессию не ставит: иначе сессия досталась бы прежнему me
    function signinSettle(at) {
      at.expiresAt = iso(now() + SIGNIN_SEC * 1000);
      at.domains.forEach((d) => {
        if (d.outcome === "done" && !d.logged) {
          d.logged = true;
          if (d.userId) signinFails.delete(d.userId);
          else if (!signinRow(d.address).password) signinFails.delete(`login:${d.login}`);
          signinJournal("login", d.login, `Вход ${d.login} в домен ${d.name || d.address}`, d.address);
        } else if (SIGNIN_FAILS.has(d.outcome) && d.outcome !== d.journaled) {
          d.journaled = d.outcome;
          signinJournal("login.fail", d.login, `Неудачный вход ${d.login} в домен ${d.name || d.address}: ${d.outcome}`, d.address);
        }
      });
      const u = at.session ? null : at.domains.filter((d) => d.outcome === "done" && d.userId).map((d) => db.access.users.find((x) => x.id === d.userId)).find(Boolean);
      if (u) {
        at.session = true;
        signedOut = false;
        signinSession = at.id;
        me = u.id;
      }
    }
    // Правила нового пароля — для домена expired: как reference.access.passwordPolicy, плюс история паролей политики
    function signinPolicy() {
      const P = db.reference.access.passwordPolicy || {}, history = accessPolicy().pwdHistory;
      return Object.assign({ minLength: P.minLength || 0, letter: !!P.letter, digit: !!P.digit, notLogin: !!P.notLogin }, history ? { history } : {});
    }
    function signinView(at) {
      const domains = at.domains.map((d) => {
        const row = signinRow(d.address);
        const units = store.byKind("domain");
        const unit = d.outcome === "done" && row.domain != null ? units[row.domain] : null;
        const show = ["done", "schedule", "code", "expired", "confirm"].includes(d.outcome);
        return Object.assign({ address: d.address, outcome: d.outcome },
          unit ? { domainId: unit.uid } : {},
          show && d.name ? { name: d.name } : {},
          d.reason ? { reason: d.reason } : {},
          d.outcome === "wrong" && d.attemptsLeft != null ? { attemptsLeft: d.attemptsLeft, lockMinutes: accessPolicy().lockMinutes } : {},
          d.outcome === "expired" ? { passwordPolicy: signinPolicy() } : {},
          d.outcome === "locked" && d.lockedUntil && !d.lockedUntil.startsWith("9999") ? { lockedUntil: d.lockedUntil } : {},
          d.outcome === "schedule" && d.opensAt ? { opensAt: d.opensAt } : {});
      });
      return { id: at.id, expiresAt: at.expiresAt, session: at.session, remembered: at.remembered, domains };
    }
    // Список адресов без повторов: отказ 422 или null
    function signinAddressProblem(list, field, pick) {
      if (list.length > SIGNIN_MAX) return problem(422, "VALIDATION_FAILED", `Доменов больше ${SIGNIN_MAX}`, { field, params: { reason: "limit", max: SIGNIN_MAX } });
      const seen = new Set();
      for (const [i, x] of list.entries()) {
        const k = signinKey(pick(x));
        if (seen.has(k)) return problem(422, "VALIDATION_FAILED", `Адрес ${pick(x)} повторяется`, { field: `${field}/${i}${field === "domains" ? "/address" : ""}`, params: { reason: "duplicate" } });
        seen.add(k);
      }
      return null;
    }
    function signinStep(at, body) {
      const bad = (field, reason, params) => problem(422, "VALIDATION_FAILED", `Шаг ${body.kind} не подходит`, { field, params: Object.assign({ reason }, params || {}) });
      const dupe = signinAddressProblem(body.addresses, "addresses", (x) => x);
      if (dupe) return dupe;
      const WAITS = { credentials: ["wrong", "noAnswer"], code: ["code"], newPassword: ["expired", "done"], supervisor: ["confirm"] };
      const NEED = { credentials: ["login", "password"], code: ["code"], newPassword: ["newPassword"], supervisor: ["login", "password"] };
      const doms = [];
      for (const [i, address] of body.addresses.entries()) {
        const d = at.domains.find((x) => signinKey(x.address) === signinKey(address));
        if (!d) return bad(`addresses/${i}`, "unknown");
        if (!WAITS[body.kind].includes(d.outcome)) return bad(`addresses/${i}`, "state", { outcome: d.outcome });
        doms.push(d);
      }
      if (body.kind === "code" && doms.length !== 1) return bad("addresses", "one");
      const miss = NEED[body.kind].find((k) => body[k] == null || body[k] === "");
      if (miss) return bad(miss, "required");
      // Пароль вошедшего домена меняет только сессия этой попытки: номер попытки сам по себе пароль не меняет
      if (body.kind === "newPassword" && doms.some((d) => d.outcome === "done") && (signedOut || signinSession !== at.id))
        return problem(401, "UNAUTHORIZED", "Сменить пароль вошедшего домена может только сессия этой попытки");
      const failed = new Set();
      if (body.kind === "credentials") doms.forEach((d) => signinTry(d, body.login, body.password, failed));
      if (body.kind === "code") {
        const d = doms[0], row = signinRow(d.address), u = d.userId ? db.access.users.find((x) => x.id === d.userId) : null;
        const key = u && twoFactorKeys.get(u.id), bytes = key ? unbase32(key) : null;
        const fits = row.code ? body.code === row.code : !!bytes && totpFits(bytes, body.code, now());
        if (fits) {
          d.pending.shift();
          d.reason = null;
          signinNext(d);
        } else {
          d.reason = "wrongCode";
          const f = signinFail(d.login, u);
          if (f && f.locked) Object.assign(d, { outcome: "locked", lockedUntil: f.locked, reason: null });
        }
      }
      if (body.kind === "newPassword") {
        const users = [...new Set(doms.map((d) => d.userId).filter(Boolean))].map((id) => db.access.users.find((x) => x.id === id)).filter(Boolean);
        for (const u of users) {
          if (policyProblem(u, body.newPassword)) {
            const short = body.newPassword.length < (db.reference.access.passwordPolicy || {}).minLength;
            return problem(422, "PASSWORD_POLICY", "Пароль не подходит по политике", { field: "newPassword", params: { reason: short ? "length" : "complexity" } });
          }
          const keep = accessPolicy().pwdHistory;
          if (keep && (pwdUsed.get(u.id) || []).slice(0, keep).includes(body.newPassword)) return problem(422, "PASSWORD_POLICY", "Этот пароль уже был недавно", { field: "newPassword", params: { reason: "history" } });
        }
        users.forEach((u) => {
          audNote("user.set", `пользователь «${audCut(u.login)}»`, { by: u.login, node: audNode(null), fields: Object.assign(reqIp ? { ip: reqIp } : {}, { userId: u.id }), changes: [{ field: "Пароль", before: u.hasPassword ? AUDIT_MASK : "—", after: AUDIT_MASK }] });
          pwdUsed.set(u.id, [body.newPassword].concat(pwdUsed.get(u.id) || []).slice(0, 24));
          u.hasPassword = true;
          u.passwordByAdmin = holdsAdmin(db.access, u.id);
          delete u.mustChangePassword;
          db.access.history.unshift({ id: uuid("history"), at: iso(now()), actor: u.login, text: `пользователь ${u.login} сменил пароль при входе`, userId: u.id });
        });
        if (users.length) {
          bump(db.access);
          send("entity.changed", { kind: "access", version: db.access.version });
        }
        doms.filter((d) => d.outcome === "expired").forEach((d) => {
          d.pending.shift();
          d.reason = null;
          signinNext(d);
        });
      }
      if (body.kind === "supervisor") {
        const right = expSupervisor(), su = signinUser(body.login);
        const fits = body.login === right.login ? body.password === right.password : signinPasswordFits(su, body.password, {}, body.login);
        // Неверный пароль второго человека — его неудачная попытка; заблокирован — не подтверждает
        if (!fits) signinFail(body.login, su);
        const ok = fits && body.login === right.login && body.login !== at.login && !signinLockedUntil(su, body.login);
        doms.forEach((d) => {
          if (ok) {
            d.pending.shift();
            d.reason = null;
            signinNext(d);
          } else d.reason = "supervisorRejected";
        });
      }
      signinCount(at, failed);
      signinSettle(at);
      return { status: 200, body: signinView(at) };
    }

    const ROUTES = [
      // Вход (0.100.0): без сессии — четыре пути SIGNIN_PUBLIC
      ["GET", "/signin", () => ({ status: 200, body: { domainsMax: SIGNIN_MAX, rememberMe: !!accessPolicy().rememberMe, probe: true, attemptSec: SIGNIN_SEC } })],
      [
        "POST",
        "/signin/probe",
        (p, q, body) => {
          const bad = signinAddressProblem(body.addresses, "addresses", (x) => x);
          if (bad) return bad;
          const state = (a) => { const row = signinRow(a); return row.refused === "address" ? "refused" : signinSilent(a, row) ? "down" : "up"; };
          return { status: 200, body: { items: body.addresses.map((address) => ({ address, state: state(address) })) } };
        },
      ],
      [
        "POST",
        "/signin",
        (p, q, body) => {
          const bad = signinAddressProblem(body.domains, "domains", (x) => x.address);
          if (bad) return bad;
          if (body.remember && !accessPolicy().rememberMe) return problem(422, "NOT_SUPPORTED", "Политика не разрешает «Запомнить меня»", { field: "remember" });
          signinAttempts.forEach((a, id) => Date.parse(a.expiresAt) <= now() && signinAttempts.delete(id));
          const at = { id: signinId(), login: body.login, session: false, remembered: !!body.remember, expiresAt: null,
            domains: body.domains.map((x) => ({ address: x.address, outcome: null, pending: [] })) };
          const failed = new Set();
          at.domains.forEach((d) => signinTry(d, body.login, body.password, failed));
          signinCount(at, failed);
          signinSettle(at);
          signinAttempts.set(at.id, at);
          return { status: 200, body: signinView(at) };
        },
      ],
      [
        "POST",
        "/signin/{attemptId}/steps",
        (p, q, body) => {
          const at = signinAttempts.get(p.attemptId);
          if (!at || Date.parse(at.expiresAt) <= now()) return problem(404, "NOT_FOUND", "Попытки входа нет или её срок вышел");
          return signinStep(at, body);
        },
      ],
      [
        "DELETE",
        "/session",
        () => {
          const u = db.access.users.find((x) => x.id === me);
          signinJournal("logout", u && u.login, `Выход ${u ? u.login : ""}`.trim(), null);
          signedOut = true;
          // Сессии нет: её попытки кончаются, потоки закрываются
          signinAttempts = new Map();
          signinSession = null;
          clients.forEach((c) => c.close && c.close());
          clients.clear();
          return { status: 204, body: null };
        },
      ],
      [
        "GET",
        "/me",
        () => {
          const u = db.access.users.find((x) => x.id === me);
          // serverId — сервер, через который вошла сессия (с 0.39.0); у набора без него поля нет
          const body = { userId: u.id, login: u.login, name: u.name, serverTime: iso(now()), timezone: db.timezone };
          if (db.me.serverId) body.serverId = db.me.serverId;
          body.rights = myRights();
          return { status: 200, body };
        },
      ],
      ["GET", "/reference", () => ({ status: 200, body: clone(db.reference) })],
      // Пути области: профили vms.discovery/1, vms.scenarios/1, vms.relays/1 (с 0.29.0)
      areaRoute("GET", "/units/{uid}/discovery", "vms.discovery/1", "discovery"),
      areaRoute("POST", "/units/{uid}/discovery", "vms.discovery/1", "startDiscovery"),
      areaRoute("DELETE", "/units/{uid}/discovery", "vms.discovery/1", "stopDiscovery"),
      areaRoute("GET", "/units/{uid}/scenarios", "vms.scenarios/1", "scenarios"),
      areaRoute("PUT", "/units/{uid}/scenarios", "vms.scenarios/1", "putScenarios"),
      areaRoute("GET", "/units/{uid}/scenarios/status", "vms.scenarios/1", "scenariosStatus"),
      areaRoute("GET", "/units/{uid}/relays", "vms.relays/1", "relays"),
      areaRoute("GET", "/units/{uid}/relays/{name}", "vms.relays/1", "relay"),
      ["GET", "/tree/children", (p, q) => treeChildren(q)],
      ["GET", "/tree/paths", (p, q) => treePaths(q)],
      /* ----- Ядро: виды и объекты ----- */
      ["GET", "/kinds", (p, q, body, headers) => kindsList(headers)],
      ["GET", "/kinds/{kind}", (p, q, body, headers) => kindOne(p.kind, headers)],
      ["GET", "/units", (p, q) => unitsPage(q)],
      ["GET", "/units/{uid}", (p) => {
        const u = store.get(p.uid);
        return u ? one(unitView(u)) : notFound("Объект");
      }],
      // С 0.42.0: записи списка лиц или номеров страницами. Список — синхронный снимок: total точный, смещение и курсор держат место
      // по номеру в отобранном наборе. q — имя, id, у номеров ещё plate после приведения (пробелы и «-» долой, верхний регистр,
      // кириллица, похожая на латиницу, — латиницей); ids — только эти записи в порядке списка
      ["GET", "/units/{uid}/entries", (p, q) => {
        const u = store.get(p.uid);
        if (!u) return notFound("Объект");
        if (u.kind !== "facelist" && u.kind !== "platelist") return problem(422, "NOT_SUPPORTED", `Записи есть только у списков лиц и номеров, а не у вида ${u.kind}`, { field: "/kind", params: { kind: u.kind } });
        const limit = limitOf(q);
        if (limit === null) return limitBad();
        const idsList = q.ids === undefined ? [] : String(q.ids).split(",").map((s) => s.trim()).filter(Boolean);
        const ids = idsList.length ? idsList : null; // пустой ids — без отбора, как пустой q
        if (ids && ids.length > 200) return problem(422, "VALIDATION_FAILED", "ids — не больше 200 записей", { field: "ids" });
        const off = q.offset === undefined ? 0 : Number(q.offset);
        if (q.offset !== undefined && !(Number.isInteger(off) && off >= 0)) return problem(422, "VALIDATION_FAILED", "offset — целое число от 0", { field: "offset" });
        if (q.offset !== undefined && q.cursor !== undefined) return problem(422, "VALIDATION_FAILED", "offset не сочетается с cursor", { field: "offset", params: { reason: "withCursor" } });
        const text = String(q.q === undefined ? "" : q.q).trim();
        // В области курсора — версия списка: курсор, взятый до синхронизации, получает 422 INVALID_CURSOR, а не пропуск или повтор записей
        const scope = hashOf(`entries|${u.uid}|${u.version}|${text}|${ids ? ids.join(",") : ""}`).toString(36);
        const cur = cursorRead(q, scope);
        if (cur.bad) return cur.bad;
        const LOOK = { А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X" };
        const plateKey = (v) => String(v).replace(/[\s-]+/g, "").toUpperCase().replace(/[АВЕКМНОРСТУХ]/g, (c) => LOOK[c]);
        const low = text.toLowerCase(), pk = plateKey(text);
        const idSet = ids && new Set(ids);
        const hit = (e) => (!idSet || idSet.has(e.id)) && (!text || String(e.name || "").toLowerCase().includes(low) || e.id === text || (u.kind === "platelist" && pk !== "" && e.plate != null && plateKey(e.plate).includes(pk)));
        const rows = (props(u).entries || []).filter(hit);
        const start = cur.at === null ? off : cur.at;
        const body = { items: rows.slice(start, start + limit).map(clone), total: rows.length, offset: start };
        if (start + limit < rows.length) body.nextCursor = cursorMake(scope, start + limit, cur.exp);
        return { status: 200, body };
      }],
      ["GET", "/units/{uid}/schema", (p) => {
        const u = store.get(p.uid);
        if (!u) return notFound("Объект");
        const k = kinds.get(u.kind);
        if (!k || !k.schemaPerUnit) return problem(422, "NOT_SUPPORTED", "Схема своя только у объектов вида со schemaPerUnit: у остальных — схема вида, GET /kinds/{kind}");
        // Схема, которая зависит от других объектов (у детектора — система сервера), — у хука профиля вида (unitSchema)
        const schema = hooksOf(u.kind).reduce((acc, h) => (h.unitSchema ? h.unitSchema(u, acc, pctx) || acc : acc), kinds.unitSchema(u.kind, u.properties));
        return { status: 200, body: schema, headers: { ETag: `"${u.version}"` } };
      }],
      ["POST", "/units/{uid}/setup-ui", (p, q, body, headers) => {
        const u = store.get(p.uid);
        return u ? setupUiLink(u, headers) : notFound("Объект");
      }],
      ["POST", "/sections/{sectionId}/setup-ui", (p, q, body, headers) => sectionSetupUiLink(p.sectionId, headers)],
      ["GET", "/units/{uid}/creatable", (p) => {
        const u = store.get(p.uid);
        return u ? { status: 200, body: { items: creatableOf(u) } } : notFound("Объект");
      }],
      /* ----- Ядро: запись объектов видов без профиля ----- */
      ["POST", "/units", (p, q, body) => {
        const done = [], failed = [];
        body.items.forEach((spec, index) => {
          const errs = unitCreateErrs(spec, null, "");
          if (errs.length) return failed.push(Object.assign({ index }, errOut(errs[0]), { errors: errs.map(errOut) }));
          const made = unitMake(spec, spec.parentId ? store.get(spec.parentId) : null);
          audMade(made);
          // Запрос с флагом autoRules (с 0.50.0): камера с записью по движению — сервер создаёт её автоправило и называет его
          // в строке
          const auto = autoOn(q) ? autoRulesMade(made) : [];
          done.push(Object.assign({ index, units: made.map((u) => unitView(u)) }, auto.length ? { rules: autoView(auto) } : {}));
          recordSingle([{ targetId: made[0].uid, version: made[0].version, createdId: made[0].uid, createdVersion: made[0].version, before: { unitRemove: made[0].uid }, req: { uid: made[0].uid, createUnit: clone(spec) } }]);
        });
        return { status: 200, body: { done, failed } };
      }],
      ["POST", "/units/validate", (p, q, body) => {
        // Строка — либо правка объекта (uid + patch), либо создание (create): обе сразу — неясно, что проверять
        const both = body.items.findIndex((x) => x.create && (x.uid !== undefined || x.patch !== undefined));
        if (both >= 0) return problem(422, "VALIDATION_FAILED", "В строке либо uid с patch, либо create", { field: `/items/${both}` });
        return {
        status: 200,
        body: {
          items: body.items.map((x, index) => {
            const u = x.create ? null : store.get(x.uid);
            const errs = x.create ? unitCreateErrs(x.create, null, "") : !u ? [err("NOT_FOUND", "/uid")] : unitPatchErrs(u, x.patch);
            return errs.length ? { index, ok: false, errors: errs.map(errOut) } : { index, ok: true };
          }),
        },
        };
      }],
      ["PATCH", "/units/{uid}", (p, q, body, headers) => {
        const u = store.get(p.uid);
        if (!u) return notFound("Объект");
        const bad = unitPrecondition(u, headers) || (membersOnly(u, body) ? null : kindProblem(u.kind)) || (executorDown(u, body) ? offlineProblem() : null);
        if (bad) return bad;
        // Копия: хук может привести правку к виду записи (имя без пробелов по краям)
        const patch = clone(body);
        const errs = unitPatchErrs(u, patch);
        if (errs.length) return errsProblem(errs, "Правка не подходит под описание вида");
        const held = hooksProblem(u.kind, "beforeApply", [u, patch, false]);
        if (held) return hookProblem(held, undefined, u.kind);
        const own = secretNamesOf(u), secret = touchesSecret(u, patch), before = applyUnitPatch(u, patch);
        unitChanged(u, true);
        // Флаг autoRules (с 0.50.0): автоправило — как у шага patch операции; ответ — объект, правило приходит событием и в rules
        // одиночной правки (GET /operations)
        const flag = autoOn(q), auto = flag ? autoRules(u) : [];
        recordSingle([Object.assign({ targetId: u.uid, version: u.version, before: { unitPatch: before }, after: unitFieldsOf(u, patch, own), secret, req: Object.assign({ uid: u.uid, patch: clone(body) }, flag ? { autoRules: true } : {}) }, auto.length ? { autoRules: auto, rules: autoView(auto) } : {})]);
        return one(unitView(u));
      }],
      ["DELETE", "/units/{uid}", (p, q, body, headers) => {
        const u = store.get(p.uid);
        if (!u) return notFound("Объект");
        const bad = unitPrecondition(u, headers) || kindProblem(u.kind) || (executorDown(u) ? offlineProblem() : null);
        if (bad) return bad;
        // Параметры удаления — в запросе: moveTo у домена (куда перенести содержимое), остальные — по deleteOptions вида (0.44.0)
        const raw = Object.assign({}, q);
        delete raw.moveTo;
        const opt = deleteOptionsOf(u.kind, raw, true, "");
        if (opt.errs.length) return errsProblem(opt.errs, "Параметр удаления не подходит");
        const params = Object.assign(opt.options, q.moveTo !== undefined ? { moveTo: q.moveTo } : {});
        const errs = unitDeleteErrs(u, params);
        if (errs.length) return errsProblem(errs, "Удалить нельзя");
        const version = u.version;
        const rem = hookOf(u.kind, "remove");
        if (rem) {
          // Своё удаление профиля: в стопке — шаг, который назад не вернуть (record), как у DELETE старых путей
          if (hookRemove(rem, u, params).record) recordSingle([{ targetId: u.uid, version, before: { deleted: true }, req: { uid: u.uid, delete: true } }]);
          return { status: 204, body: null };
        }
        const locked = lockedProblem(unitSubtree(u).map((x) => x.uid), held);
        if (locked) return locked;
        recordSingle([{ targetId: u.uid, version, before: { restore: unitRemoveTree(u) }, req: { uid: u.uid, delete: true } }]);
        return { status: 204, body: null };
      }],
      ["POST", "/units/{uid}/move", (p, q, body, headers) => {
        const u = store.get(p.uid);
        if (!u) return notFound("Объект");
        const bad = unitPrecondition(u, headers) || kindProblem(u.kind);
        if (bad) return bad;
        const errs = unitMoveErrs(u, body.parentId, body.params);
        if (errs.length) return errsProblem(errs, "Под этим родителем объекту этого вида не место");
        const mv = hookOf(u.kind, "move");
        // Перенос со смыслом (сервер: приём в домен, исключение) — в стопке отката, если его можно вернуть. Ответ — объект после
        // переноса: у камеры w2c, принятой в домен, это новая запись
        if (mv) {
          const res = hookMove(mv, u, body.parentId == null ? null : body.parentId, body.params);
          if (res.before.back) recordSingle([{ targetId: u.uid, version: u.version, before: res.before, req: { uid: u.uid, move: body.parentId == null ? null : body.parentId, params: clone(body.params || {}) } }]);
          return one(unitView(res.unit));
        }
        const was = applyUnitMove(u, body.parentId);
        recordSingle([{ targetId: u.uid, version: u.version, before: { parentId: was }, after: { parentId: u.parentId }, req: { uid: u.uid, move: u.parentId } }]);
        return one(unitView(u));
      }],
      // Команда вида без объекта (ActionDescriptor.scope ∋ kind): определить модель, опросить адреса, проверить подключение до
      // создания. Поведение — тот же хук профиля, что у команды объекта; объекта у хука нет — черновик с кодом вида
      ["POST", "/kinds/{kind}/actions/{action}", (p, q, body) => {
        if (!kinds.get(p.kind)) return notFound(`Вид ${p.kind}`);
        const desc = kindCommand(p.kind, p.action);
        if (!desc) return problem(404, "NOT_FOUND", `Команды ${p.action} без объекта у вида ${p.kind} нет`);
        const params = body.params || {};
        const refused = kindRightProblem(p.kind, desc);
        if (refused) return refused;
        const errs = actionParamErrs(desc, params);
        if (errs.length) return errsProblem(errs, "Параметры команды не подходят под ActionDescriptor.params");
        // С 0.72.0: долгая команда вида — 202, операция из одного шага (цель — код вида, итог — в OperationItem.result). Объекта
        // нет — шаг ничего не держит (free); назад её не вернуть (noUndo)
        if (desc.execution === "longRunning") return { status: 202, body: opView(startOperation([{ kindAction: p.kind, action: desc.id, params: clone(params), free: true }], { noUndo: true })) };
        const run = actionRun(p.kind, desc.id);
        if (!run) return { status: 200, body: { result: actionResult(desc) } };
        const res = run({ uid: null, kind: p.kind, parentId: null, domainId: null, name: "", properties: {}, status: {} }, clone(params), pctx, desc.id);
        if (Profiles.isProblem(res)) return hookProblem(res, "/params/", p.kind);
        return { status: 200, body: { result: res.result } };
      }],
      ["POST", "/units/{uid}/actions/{action}", (p, q, body) => {
        const u = store.get(p.uid);
        if (!u) return notFound("Объект");
        const bad = kindProblem(u.kind);
        if (bad) return bad;
        const cmd = commandOf(u, p.action);
        if (!cmd) return strayCommandProblem(u, p.action) || problem(404, "NOT_FOUND", `Команды ${p.action} у вида ${u.kind} нет`);
        const { desc, run } = cmd;
        const params = body.params || {};
        const refused = actionProblem(u, desc, params) || lockedProblem([u.uid]);
        if (refused) return refused;
        // Команда с поведением (хук профиля): итог сразу или долгая — операция, которая идёт до срока хука
        if (run) {
          const res = run(u, clone(params), pctx, desc.id);
          if (Profiles.isProblem(res)) return hookProblem(res, "/params/", u.kind);
          if (desc.id === "defaults") audKeepDefaults(u, res.result);
          audCommand(u, desc.id, params);
          if (res.operation) {
            const op = startOperation([Object.assign({ uid: u.uid, action: desc.id, params: clone(params), until: res.operation.until }, res.operation.free ? { free: true } : {})], { noUndo: true });
            op.nextAt = res.operation.until;
            return { status: 202, body: opView(op) };
          }
          return { status: 200, body: { result: res.result, unit: unitView(store.get(u.uid) || u) } };
        }
        // Долгая команда — операция из одного шага: в стопку отката не попадает, назад её не вернуть
        if (desc.execution === "longRunning") return { status: 202, body: opView(startOperation([{ uid: u.uid, action: desc.id, params: clone(params) }], { noUndo: true })) };
        const result = runAction(u, desc, params);
        audCommand(u, desc.id, params);
        return { status: 200, body: { result, unit: unitView(u) } };
      }],
      ...getter("rules", "Правило"),
      /* ----- Просмотр: разговор, шкала, куски, удержания, закладки ----- */
      [
        "DELETE",
        "/holds/{id}",
        (p) => {
          const i = hTimeline.holdsAll(pctx).findIndex((h) => h.id === p.id);
          if (i < 0) return notFound("Удержание");
          if (db.stand.keepDenied) return problem(403, "PERMISSION_DENIED", "Нет права снимать удержание");
          const [h] = hTimeline.holdsAll(pctx).splice(i, 1);
          send("entity.deleted", { kind: "hold", entityId: h.id, payload: { deviceId: h.deviceId } });
          return { status: 204, body: null };
        },
      ],
      [
        "POST",
        "/holds/{id}/verify",
        (p) => {
          const h = hTimeline.holdsAll(pctx).find((x) => x.id === p.id);
          if (!h) return notFound("Удержание");
          return { status: 200, body: { results: h.recordingIds.map((recordingId) => ({ recordingId, result: db.stand.holdVerify || "ok" })) } };
        },
      ],
      /* ----- Предметные API объекта (/units/{uid}/…): вид объекта реализует профиль (vms.live/1, vms.talk/1, vms.timeline/1,
         vms.ptz/1, vms.camera/1). Тела и ответы — те же схемы, что у старых путей (у пресетов и назначения записи — объект Unit);
         смысл — те же хуки. Нет объекта — 404, вид без профиля — 422 NOT_SUPPORTED, field /kind ----- */
      ["POST", "/units/{uid}/live", (p, q, body) => subject(p.uid, "vms.live/1", (rec) => hLive.start(rec, body, pctx))],
      ["PUT", "/units/{uid}/live", (p, q, body) => subject(p.uid, "vms.live/1", (rec) => hLive.move(rec, body, pctx))],
      ["POST", "/units/{uid}/talk", (p) => subject(p.uid, "vms.talk/1", (rec) => hTalk.start(rec, pctx))],
      ["GET", "/units/{uid}/timeline", (p, q) => subject(p.uid, "vms.timeline/1", (rec) => hTimeline.spans(rec, q, pctx))],
      ["GET", "/units/{uid}/playback", (p, q) => subject(p.uid, "vms.timeline/1", (rec) => hTimeline.playback(rec, q, pctx))],
      ["GET", "/units/{uid}/holds", (p, q) => subject(p.uid, "vms.timeline/1", (rec) => hTimeline.holds(rec, q, pctx))],
      ["POST", "/units/{uid}/holds", (p, q, body) => subject(p.uid, "vms.timeline/1", (rec) => hTimeline.hold(rec, body, pctx))],
      ["GET", "/units/{uid}/bookmarks", (p, q) => subject(p.uid, "vms.timeline/1", (rec) => hTimeline.bookmarks(rec, q, pctx))],
      ["POST", "/units/{uid}/bookmarks", (p, q, body) => subject(p.uid, "vms.timeline/1", (rec) => {
        const res = hTimeline.bookmark(rec, body, pctx), u = store.get(p.uid);
        // Текста конфиденциальной закладки в журнале нет ни для кого, а саму запись видят только люди с функцией роли (secret)
        const secret = (res.body || {}).confidential === true;
        const what = res.status !== 201 ? "" : secret ? "конфиденциальная закладка" : res.body.note ? `закладка «${audCut(res.body.note)}»` : "закладка";
        if (res.status === 201) audNote("bookmark.add", `${audName(u)}, ${what}`, { secret, node: audNode(u), deviceId: u.uid, cameraId: kinds.profileOf(u.kind, "vms.camera/1") ? u.uid : null });
        return res;
      })],
      ["POST", "/units/{uid}/archive-fetch", (p, q, body) => subject(p.uid, "vms.timeline/1", (rec) => hTimeline.fetch(rec, body, pctx))],
      ["PUT", "/units/{uid}/ptz", (p, q, body) => subject(p.uid, "vms.ptz/1", (rec) => hPtz.lease(rec, body, me, pctx))],
      ["DELETE", "/units/{uid}/ptz", (p) => subject(p.uid, "vms.ptz/1", (rec) => hPtz.release(rec, me, pctx))],
      ["PUT", "/units/{uid}/presets/{n}", (p, q, body) => subject(p.uid, "vms.ptz/1", (rec) => presetsDone(rec, hPtz.put(rec, Number(p.n), body, pctx)))],
      ["DELETE", "/units/{uid}/presets/{n}", (p) => subject(p.uid, "vms.ptz/1", (rec) => presetsDone(rec, hPtz.drop(rec, Number(p.n), pctx)))],
      ["PUT", "/units/{uid}/recording-target", (p, q, body) => subject(p.uid, "vms.camera/1", (rec) => hCamera.setTarget(rec, body, pctx) || one(unitView(store.get(rec.id))))],
      // Сутки с записью для календаря окна выгрузки: камера — профилем vms.camera/1, сутки — по шкале хука vms.timeline/1
      // Сырые строки от кассы (vms.pos/1): настройка слов начала, конца и подсветки по живым данным
      ["GET", "/units/{uid}/pos/raw", (p, q) => subject(p.uid, "vms.pos/1", (rec) => hPos.raw(rec, q, pctx))],
      ["GET", "/units/{uid}/recording-days", (p, q) => subject(p.uid, "vms.camera/1", (rec) => hTimeline.days(rec, q, pctx))],
      /* ----- Выгрузка: камеры заказа — по uid ----- */
      [
        "GET",
        "/me/export",
        (p, q) => {
          const g = expGrant(), ids = q.ids ? String(q.ids).split(",").filter(Boolean) : [];
          const lim = db.reference.limits.idsMax || 200;
          if (ids.length > lim) return problem(422, "VALIDATION_FAILED", `Не больше ${lim} id`, { field: "ids" });
          const body = { allowed: g.allowed, passwordRequired: g.passwordRequired, privacyForced: g.privacyForced, supervisorRequired: g.supervisorRequired, watermark: g.watermark, depthHours: g.depthHours,
            devices: ids.map((uid) => { const rec = expCam(uid), no = !rec || (db.stand.exportDenied || []).includes(uid) || !g.allowed;
              return { uid, archive: !no, live: !no && rec.online !== false }; }) };
          if (g.refusal) body.refusal = g.refusal;
          return { status: 200, body };
        },
      ],
      [
        "POST",
        "/exports/check",
        (p, q, body) => {
          const errs = expProblems(body), sec = expSec(body), tr = expTranscode(body);
          const noRec = [];
          if (body.mode === "video") body.cameras.map((c) => expCam(c.uid)).forEach((r, ci) => r && (body.periods || []).forEach((pp, pi) => { if (Date.parse(pp.to) > Date.parse(pp.from) && !expOverlap(r, Date.parse(pp.from), Date.parse(pp.to))) noRec.push({ camera: ci, period: pi }); }));
          const bytes = body.mode === "frame" ? 220000 : Math.round(sec * body.cameras.length * (tr ? 220000 : 500000));
          return { status: 200, body: { ok: !errs.length, errors: errs.map((e) => e.body), transcode: tr, estimate: { bytes, sec: body.mode === "frame" ? 2 : Math.max(3, Math.round(sec / (tr ? 8 : 120))) }, files: expNames(body), noRecording: noRec } };
        },
      ],
      [
        "GET",
        "/exports",
        (p, q) => {
          const states = q.state ? String(q.state).split(",") : null, mine = q.mine === "true", login = myLogin();
          const rows = expAll().filter((x) => expSeen(x) && (!mine || x.by === login) && (!states || states.includes(x.state)));
          return pageList(q, `exports:${mine}:${q.state || ""}`, rows, (x) => `${backTime(x.createdAt)}|${x.id}`, clone);
        },
      ],
      [
        "POST",
        "/exports",
        (p, q, body) => {
          const errs = expProblems(body);
          if (errs.length) return errs[0];
          const login = myLogin(), active = expAll().filter((x) => x.by === login && (x.state === "queued" || x.state === "running")).length, max = expRef().limits.maxActivePerUser;
          if (active >= max) return problem(409, "BUSY", "Активных выгрузок слишком много: дождитесь или отмените", { params: { limit: "maxActivePerUser", max } });
          const x = expMake(body);
          expSend("entity.created", x);
          return { status: 202, body: clone(x), headers: { Location: `/exports/${x.id}` } };
        },
      ],
      // Справочник окна выгрузки (с 0.30.0; данные стенда — stand.exportReference). Литерал раньше /exports/{id}: иначе его поймал бы шаблон
      ["GET", "/exports/reference", () => (expRef() ? { status: 200, body: clone(expRef()) } : notFound("Справочник выгрузки"))],
      ["GET", "/exports/{id}", (p) => { const x = expFind(p.id); return x ? { status: 200, body: clone(x) } : notFound("Выгрузка"); }],
      [
        "DELETE",
        "/exports/{id}",
        (p) => {
          const x = expFind(p.id);
          if (!x) return notFound("Выгрузка");
          if (x.by !== myLogin()) return problem(403, "PERMISSION_DENIED", "Чужую выгрузку удаляет администратор выгрузки камеры");
          expAll().splice(expAll().indexOf(x), 1);
          expWork.delete(p.id);
          expSend("entity.deleted", x);
          return { status: 204, body: null };
        },
      ],
      [
        "POST",
        "/exports/{id}/cancel",
        (p) => {
          const x = expFind(p.id);
          if (!x) return notFound("Выгрузка");
          if (x.by !== myLogin()) return problem(403, "PERMISSION_DENIED", "Отменяет автор");
          if (x.state !== "queued" && x.state !== "running") return problem(409, "NOT_RUNNABLE", "Выгрузка уже закончилась");
          // Готовые части тоже отменяются: их файлы удаляются вместе с заданием
          x.parts.forEach((pp) => { if (pp.state === "wait" || pp.state === "run" || pp.state === "ok") pp.state = "cancel"; });
          x.state = "cancelled";
          x.files = [];
          expFinish(x, expWork.get(x.id) || { names: [] });
          return { status: 200, body: clone(x) };
        },
      ],
      [
        "POST",
        "/exports/{id}/retry-failed",
        (p, q, body) => {
          const x = expFind(p.id);
          if (!x) return notFound("Выгрузка");
          if (x.by !== myLogin()) return problem(403, "PERMISSION_DENIED", "Повторяет автор");
          const failed = new Set(x.parts.filter((pp) => pp.state === "fail" || pp.state === "cancel").map((pp) => pp.uid));
          if (!failed.size || x.state === "queued" || x.state === "running") return problem(409, "NOT_RUNNABLE", "Неудачных частей нет");
          const b = Object.assign(clone(x.request), { cameras: x.request.cameras.filter((c) => failed.has(c.uid)) });
          if (body && body.password) b.password = body.password;
          // Супервизор подтверждает каждый заказ: логин прежнего заказа не действует
          delete b.supervisor;
          if (body && body.supervisor) b.supervisor = body.supervisor;
          const errs = expProblems(b);
          if (errs.length) return errs[0];
          const n = expMake(b, x.id);
          expSend("entity.created", n);
          return { status: 202, body: clone(n), headers: { Location: `/exports/${n.id}` } };
        },
      ],
      [
        "POST",
        "/exports/{id}/files/{fileId}/link",
        (p) => {
          const x = expFind(p.id);
          if (!x) return notFound("Выгрузка");
          if (x.by !== myLogin()) return problem(403, "PERMISSION_DENIED", "Файл получает только автор");
          if (x.state === "expired") return problem(410, "EXPORT_EXPIRED", "Файл удалён по сроку");
          const f = x.files.find((ff) => ff.id === p.fileId);
          if (!f) return notFound("Файл");
          return { status: 200, body: { url: `stub://export/${x.id}/${f.id}/${encodeURIComponent(f.name)}?t=stub-${newVersion()}`, expiresAt: iso(now() + expRef().limits.linkTtlSec * 1000) } };
        },
      ],
      [
        "POST",
        "/objects/delete",
        (p, q, body) => {
          if (body.items.length > db.reference.limits.selectMax) return problem(422, "VALIDATION_FAILED", "Больше, чем selectMax: несколькими операциями, у каждой свой откат", { field: "items" });
          const done = [];
          const failed = [];
          const steps = [];
          // Хранилище в этом же запросе — не «последний том» у его томов (0.44.0, LAST_VOLUME), но только если его правда удалили:
          // такой том ждёт конца прохода. Хранилище удалено (том ушёл с ним) — том удалён; не удалено — LAST_VOLUME
          const asked = new Set(body.items.map((x) => x.id));
          const deferred = [];
          const one = (x, last) => {
            // Объект склада — по uid, как DELETE /units/{uid}: вид со своим удалением (хук remove) — по хуку, в стопке шаг, который
            // назад не вернуть; остальные — каскадом ядра, откат возвращает их. Серверы и домены так не удаляют — NOT_FOUND
            const u = store.get(x.id);
            if (!u && last) return done.push(x.id);
            if (u && (kinds.profileOf(u.kind, "vms.server/1") || isArea(u.kind))) return failed.push({ id: x.id, code: "NOT_FOUND" });
            if (u) {
              if (u.version !== x.version) return failed.push({ id: x.id, code: "VERSION_MISMATCH" });
              if (executorDown(u)) return failed.push({ id: x.id, code: "SERVER_OFFLINE" });
              // Параметры удаления строки (0.44.0) — по deleteOptions вида, как у DELETE /units/{uid}
              const opt = deleteOptionsOf(u.kind, x.options, false, "/options/");
              if (opt.errs.length) return failed.push({ id: x.id, code: "VALIDATION_FAILED" });
              const errs = unitDeleteErrs(u, opt.options);
              if (!last && errs.length && errs[0].code === "LAST_VOLUME") {
                deletingNow = asked;
                let later;
                try {
                  later = unitDeleteErrs(u, opt.options);
                } finally {
                  deletingNow = null;
                }
                if (!later.length) return deferred.push(x);
              }
              if (errs.length) return failed.push({ id: x.id, code: ["BUSY", "LAST_VOLUME", "IN_USE"].includes(errs[0].code) ? errs[0].code : "NOT_SUPPORTED" });
              const rem = hookOf(u.kind, "remove");
              if (rem) {
                if (hookRemove(rem, u, opt.options).record) steps.push({ targetId: u.uid, version: u.version, before: { deleted: true }, req: { uid: u.uid, delete: true } });
                return done.push(x.id);
              }
              if (lockedProblem(unitSubtree(u).map((y) => y.uid), held)) return failed.push({ id: x.id, code: "BUSY" });
              const snap = unitRemoveTree(u);
              snap.forEach((y) => wasRemoved.add(y.unit.uid));
              done.push(x.id);
              return steps.push({ targetId: u.uid, version: u.version, before: { restore: snap }, req: { uid: u.uid, delete: true } });
            }
            // Правило — по id. Уже удалён вместе с родителем из этого же запроса — тоже удалён. Параметров удаления у правила нет
            const rule = byId("rules", x.id);
            if (rule && x.options && Object.keys(x.options).length) return failed.push({ id: x.id, code: "VALIDATION_FAILED" });
            if (!rule) return done.includes(x.id) || wasRemoved.has(x.id) ? done.push(x.id) : failed.push({ id: x.id, code: "NOT_FOUND" });
            if (rule.version !== x.version) return failed.push({ id: x.id, code: "VERSION_MISMATCH" });
            if (lockedProblem(touchedBy("rules", rule), held)) return failed.push({ id: x.id, code: "BUSY" });
            if (scenarioHeld(rule)) return failed.push({ id: x.id, code: "IN_USE" });
            removeRule(rule);
            done.push(x.id);
          };
          body.items.forEach((x) => one(x, false));
          deferred.forEach((x) => one(x, true));
          wasRemoved.clear();
          recordSingle(steps);
          return { status: 200, body: { done, failed } };
        },
      ],
      [
        "PUT",
        "/rules/{id}",
        (p, q, body, headers) => {
          const r = byId("rules", p.id);
          if (!r) return notFound("Правило");
          const bad = precondition(r, headers) || ruleRightProblem(body) || (r.start === "work" && body.start !== "work" ? scenarioHeld(r) : null) || ruleProblem(body);
          if (bad) return bad;
          const was = ruleMeta(r);
          audRule(r);
          runsStop(r.id);
          RULE_CONTENT.forEach((k) => (r[k] = clone(body[k])));
          Object.assign(r, { changedAt: iso(now()), changedBy: myLogin() });
          delete r.auto; // правку сделал пользователь: правило его (Rule.auto)
          bump(r);
          pushVersion(r, body.historyNote, was);
          changed("rule", r);
          return one(ruleView(r));
        },
      ],
      [
        "PATCH",
        "/settings",
        (p, q, body, headers) => {
          const s = db.settings;
          const bad = precondition(s, headers);
          if (bad) return bad;
          const alarms = body.values["alarms.domain"], known = eventCodes();
          if (alarms && alarms.some((k) => !known.has(k))) return problem(422, "VALIDATION_FAILED", "Такого вида события нет", { field: "alarms.domain" });
          Object.assign(s.values, clone(body.values));
          bump(s);
          send("entity.changed", { kind: "settings", version: s.version });
          // Пока /settings устарел, но работает, срок пароля один: sec.pwdage — это AccessPolicy.pwdage (0.47.0)
          const age = body.values["sec.pwdage"];
          if (db.accessPolicy && Number.isInteger(age) && age >= 0 && db.accessPolicy.pwdage !== age) {
            db.accessPolicy.pwdage = age;
            bump(db.accessPolicy);
            send("entity.changed", { kind: "accessPolicy", version: db.accessPolicy.version });
          }
          return one(clone(s));
        },
      ],
      [
        "POST",
        "/access/apply",
        (p, q, body, headers) => {
          const a = db.access;
          if (body.version !== a.version) return problem(412, "VERSION_MISMATCH", "Запись изменилась с момента чтения", { current: accessSnapshot() });
          const next = accessNext(a, body.changes);
          if (next.status) return next;
          const touched = rolesTouched(a, next);
          // Состояние синхронизации ведёт сервер: у существующих каталогов и групп — его значения
          next.catalogs.forEach((c) => {
            const was = a.catalogs.find((x) => x.id === c.id);
            if (was) ["status", "lastSyncAt", "nextSyncAt", "durationSec", "message", "entries"].forEach((k) => (c[k] = clone(was[k])));
            delete c.lastResult;
            if (was && was.lastResult) c.lastResult = clone(was.lastResult);
          });
          // Пароль каталога — только на запись (0.91.0): hasPassword ведёт сервер, значения у записи нет.
          // Встроенный сервер к каталогу не подключается, поэтому самого пароля нигде не хранит
          const catalogPasswords = new Set();
          next.catalogs.forEach((c) => {
            if (c.password != null) catalogPasswords.add(c.id);
            delete c.password;
            const was = a.catalogs.find((x) => x.id === c.id);
            c.hasPassword = !!was && was.hasPassword;
          });
          // Роль удалили — сервер убирает её из ролей новых пользователей сам (0.92.0): прежний клиент о поле не знает
          const rolesWere = new Set(a.roles.map((r) => r.id)), rolesNow = new Set(next.roles.map((r) => r.id));
          next.catalogs.forEach((c) => c.rolesForNewUsers && (c.rolesForNewUsers = [...new Set(c.rolesForNewUsers)].filter((id) => rolesNow.has(id) || !rolesWere.has(id))));
          next.groups.forEach((g) => {
            const was = a.groups.find((x) => x.id === g.id);
            if (was && was.source && g.source) ["status", "at", "message"].forEach((k) => (g.source[k] = was.source[k]));
          });
          // Пароль — только на запись; hasPassword и passwordByAdmin ведёт сервер
          const passwords = new Map(), oldPasswords = new Map();
          // «Сменить пароль при следующем входе» (0.93.0) действует вместе с паролем, без пароля не меняется
          // mustAsked — кого просят отметить впервые или вместе с паролем: без возможности это отказ и у себя
          const mustAsked = [];
          let mustAlone = null;
          next.users.forEach((u) => {
            if (u.password != null) passwords.set(u.id, u.password);
            if (u.oldPassword != null) oldPasswords.set(u.id, u.oldPassword);
            delete u.password;
            delete u.oldPassword;
            const before = !!(a.users.find((x) => x.id === u.id) || {}).mustChangePassword;
            const asked = u.mustChangePassword;
            delete u.mustChangePassword;
            if (asked && (passwords.has(u.id) || !before)) mustAsked.push(u.id);
            if (!passwords.has(u.id)) {
              // Пароль пользователя каталога меняет каталог: признака у него нет, запись с ним его снимает
              if (asked != null && asked !== before && !(u.catalogId && !asked)) mustAlone = mustAlone || u.id;
              if (before && !u.catalogId) u.mustChangePassword = true;
            } else if (asked && u.id !== me) u.mustChangePassword = true;
            const was = a.users.find((x) => x.id === u.id);
            SERVER_USER.forEach((k) => delete u[k]);
            if (was) SERVER_USER.forEach((k) => { if (k in was) u[k] = was[k]; });
            else u.hasPassword = false;
          });
          // Кто чужой почты не видел, её не правит: пустая строка из снимка — не правка
          if (!holdsAdmin(a, me) && !managesUsers(a, me)) next.users.forEach((u) => {
            const was = a.users.find((x) => x.id === u.id);
            if (was && u.id !== me && !u.email) u.email = was.email;
          });
          const why = accessProblem(next);
          if (why) return why;
          const unlinked = catalogUsersProblem(a, next);
          if (unlinked) return unlinked;
          const born = next.catalogs.find((c) => !a.catalogs.some((x) => x.id === c.id));
          const overLicense = born && ldapLicenseProblem(next.catalogs.length, "catalogs", born.id);
          if (overLicense) return overLicense;
          if (catalogPasswords.size && !db.reference.capabilities.features.includes("accessCatalogPassword"))
            return problem(422, "NOT_SUPPORTED", "Система этого не поддерживает: пароль каталога", { field: "password", params: { id: [...catalogPasswords][0] } });
          if (!db.reference.capabilities.features.includes("accessCatalogSearch")) for (const c of next.catalogs) {
            const was = a.catalogs.find((x) => x.id === c.id) || {};
            // Обычное значение — то же, что поля нет; список, который сервер почистил сам, — не новое значение
            const usual = { searchMode: "groups", groupFilter: "", dnAttr: "", rolesForNewUsers: [] };
            const value = (x, k) => { const v = x[k] === undefined ? usual[k] : x[k]; return k === "rolesForNewUsers" ? [...new Set(v)].filter((id) => rolesNow.has(id) || !rolesWere.has(id)) : v; };
            const field = CATALOG_SEARCH.find((k) => !sameJson(value(c, k), value(was, k)));
            if (field) return problem(422, "NOT_SUPPORTED", "Система этого не поддерживает: поиск в каталоге и роли новых пользователей", { field, params: { id: c.id } });
          }
          if ((oldPasswords.size || mustAsked.length) && !db.reference.capabilities.features.includes("accessPasswordChange"))
            return problem(422, "NOT_SUPPORTED", "Система этого не поддерживает: смена пароля при входе и проверка текущего", oldPasswords.size
              ? { field: "oldPassword", params: { id: [...oldPasswords.keys()][0] } }
              : { field: "mustChangePassword", params: { id: mustAsked[0] } });
          if (mustAlone) return problem(422, "VALIDATION_FAILED", "Смену пароля при входе задают вместе с паролем", { field: "mustChangePassword", params: { id: mustAlone } });
          // Требования политики к логину (0.46.0, пункт D24) — только у нового пользователя не из каталога; по умолчанию их нет
          for (const u of next.users) {
            if (u.catalogId || a.users.some((x) => x.id === u.id)) continue;
            const reason = loginReason(u.login, next.roles);
            if (reason) return problem(422, "VALIDATION_FAILED", "Логин не подходит по политике", { field: "login", params: { id: u.id, reason } });
          }
          const keep = accessPolicy().pwdHistory;
          for (const [id, pwd] of passwords) {
            const u = next.users.find((x) => x.id === id);
            if (!u) continue;
            if (u.catalogId) return problem(422, "VALIDATION_FAILED", "Пароль хранится в каталоге", { field: "password", params: { id } });
            // Текущий пароль (0.93.0) — только у себя. Стенд знает пароли, заданные после загрузки набора: прежние он принимает любые
            const known = (pwdUsed.get(id) || [])[0];
            // Свой пароль — только с текущим (0.109.0), если пароль уже есть
            const had = (a.users.find((x) => x.id === id) || {}).hasPassword !== false;
            if (id === me && had && !oldPasswords.has(id) && db.reference.capabilities.features.includes("accessPasswordChange"))
              return problem(422, "VALIDATION_FAILED", "Нужен текущий пароль", { field: "oldPassword", params: { id, reason: "required" } });
            if (id === me && oldPasswords.has(id) && known != null && oldPasswords.get(id) !== known)
              return problem(422, "VALIDATION_FAILED", "Текущий пароль неверный", { field: "oldPassword", params: { id, reason: "wrong" } });
            const weak = policyProblem(u, pwd);
            if (weak) return weak;
            if (keep && (pwdUsed.get(id) || []).slice(0, keep).includes(pwd)) return problem(422, "PASSWORD_POLICY", "Этот пароль уже был недавно", { field: "password", params: { id, reason: "history" } });
          }
          // Повтор на кластеры без изменений записей: версия снимка не меняется, меняется расхождение
          const again = body.retryClusters || [];
          // Удалённый пользователь теряет ключ 2FA, даже если этот же пакет записал его снова
          const unkeyed = new Set(body.changes.filter((c) => c.kind === "user" && c.op === "delete" && twoFactorKeys.has(c.id)).map((c) => c.id));
          // Права — и у dryRun (0.109.0): проверка не отвечает 200 тому, кто сохранить не сможет
          const refused = applierProblem(a, next, passwords, catalogPasswords, unkeyed) || passwordProblem(a, next, passwords);
          if (refused) return refused;
          // Сменили адрес, порт, защиту или учётную запись каталога с сохранённым паролем — пароль заново (0.109.0): иначе
          // синхронизация отправила бы его на новый сервер. Правило — как у testCatalog
          if (db.reference.capabilities.features.includes("accessCatalogPassword")) for (const c of next.catalogs) {
            const was = a.catalogs.find((x) => x.id === c.id);
            if (was && was.hasPassword && !catalogPasswords.has(c.id) && ["host", "port", "ssl", "bindDn"].some((k) => !sameJson(was[k] == null ? null : was[k], c[k] == null ? null : c[k])))
              return problem(422, "VALIDATION_FAILED", "Адрес каталога сменился: введите пароль снова", { field: "password", params: { id: c.id, reason: "required" } });
          }
          const admin = holdsAdmin(a, me);
          // Повторяет тот, кто применяет права: администратор или управляющий людьми (0.94.0); раздачу на кластеры — тоже (0.109.0)
          if ((body.retryObjects || []).length && !admin && !managesUsers(a, me)) return problem(403, "PERMISSION_DENIED", "Нет права повторять запись прав", { field: "retryObjects" });
          if (again.length && !admin && !managesUsers(a, me)) return problem(403, "PERMISSION_DENIED", "Нет права повторять раздачу прав", { field: "retryClusters" });
          if (body.dryRun) return { status: 200, body: { applied: false, access: null }, headers: { ETag: etag(a) } };
          // Доставлять нужно то, что изменилось, и то, что уже ждёт: пустая правка права не пишет
          const waiting = failedObjects();
          const waits = (roleId, objectId) => waiting.some((f) => f.roleId === roleId && f.objectId === objectId);
          const rightsOf = (list, roleId, objectId) => JSON.stringify(((list.find((r) => r.id === roleId) || {}).objectAccess || {})[objectId] || null);
          const written = body.changes
            .filter((c) => c.kind === "roleObject")
            .map((c) => ({ roleId: c.id, objectId: c.value.objectId }))
            .concat(body.retryObjects || [])
            .filter(({ roleId, objectId }) => waits(roleId, objectId) || rightsOf(a.roles, roleId, objectId) !== rightsOf(next.roles, roleId, objectId));
          next.catalogs.forEach((c) => catalogPasswords.has(c.id) && (c.hasPassword = true));
          next.users.forEach((u) => {
            if (!passwords.has(u.id)) return;
            u.hasPassword = true;
            u.passwordByAdmin = admin || u.id === me;
            pwdUsed.set(u.id, [passwords.get(u.id)].concat(pwdUsed.get(u.id) || []).slice(0, 24));
          });
          // Человек связан с записью каталога (0.96.0): входит с её паролем, прежний пароль больше не действует
          next.users.forEach((u) => {
            const was = a.users.find((x) => x.id === u.id);
            if (u.ldapLink && was && !(was.catalogId === u.catalogId && sameJson(was.ldapLink, u.ldapLink))) byCatalog(u);
          });
          // Ближайшая синхронизация — по новым полям расписания, когда они сменились
          if (catalogUsersOn()) next.catalogs.forEach((c) => {
            const was = a.catalogs.find((x) => x.id === c.id), of = (x) => CATALOG_SCHEDULE.slice(0, 2).map((k) => x.schedule[k]);
            const off = c.schedule.enabled === false;
            if (was ? !sameJson(of(was), of(c)) : off || c.schedule.periodMinutes) c.nextSyncAt = nextSync(c);
          });
          const actor = (a.users.find((u) => u.id === me) || {}).login || "";
          const at = iso(now());
          const stamp = (kind, x) => Object.assign({ id: uuid(kind), at, actor }, clone(x));
          Object.assign(a, next, {
            history: body.history.map((h) => stamp("history", h)).concat(a.history),
            cellHistory: body.cellHistory.map((h) => stamp("history", h)).concat(a.cellHistory || []),
          });
          unkeyed.forEach((id) => twoFactorKeys.delete(id));
          const spread = roleSpread(touched, again);
          const failed = deliverObjects(written);
          bump(a);
          send("entity.changed", { kind: "access", version: a.version });
          return { status: 200, body: Object.assign({ applied: true, access: accessSnapshot(), clusters: clusterNames().length }, spread.length ? { notApplied: spread } : {}, failed.length ? { failedObjects: failed } : {}), headers: { ETag: etag(a) } };
        },
      ],
      [
        "PATCH",
        "/access/policy",
        (p, q, body, headers) => {
          const P = accessPolicy();
          const bad = precondition(P, headers);
          if (bad) return bad;
          const boss = holdsAdmin(db.access, me);
          if (!boss && !managesUsers(db.access, me)) return problem(403, "PERMISSION_DENIED", "Нет права менять политику паролей и входа");
          if (!boss && myRights().ur === "DEV") return problem(403, "PERMISSION_DENIED", "С уровнем DEV политику не меняют", { params: { ur: "DEV" } });
          // Снять обязательную себе 2FA политикой нельзя, как и ролью (0.109.0); администратору можно
          if (!boss && twoFactorNeeded(db.access, me)) {
            const was = db.accessPolicy;
            db.accessPolicy = Object.assign({}, P, clone(body), "twoFactor" in body && !("twoFactorAll" in body) ? { twoFactorAll: false } : {});
            const still = twoFactorNeeded(db.access, me);
            db.accessPolicy = was;
            if (!still) return problem(403, "PERMISSION_DENIED", "Снять обязательную себе 2FA нельзя", { field: "twoFactor", params: { id: me } });
          }
          const seen = new Set();
          for (const [i, r] of (body.clientIpAllow || []).entries()) {
            const k = `${r.address}/${r.prefix}`;
            if (seen.has(k)) return problem(422, "VALIDATION_FAILED", `Диапазон ${k} повторяется`, { field: `clientIpAllow/${i}`, params: { reason: "duplicate" } });
            seen.add(k);
          }
          // Поля, которых система не исполняет (с 0.90.0, reference.access.policyFields), не меняются. Нет списка — исполняет все
          const fields = db.reference.access.policyFields;
          const alien = fields && Object.keys(body).find((k) => !fields.includes(k) && JSON.stringify(body[k]) !== JSON.stringify(P[k]));
          if (alien) return problem(422, "NOT_SUPPORTED", `Система этого не исполняет: ${alien}`, { field: alien });
          // Требования к логину — по возможности accessLoginRules (с 0.76.0): без неё только умолчания
          if (!db.reference.capabilities.features.includes("accessLoginRules")) {
            const dflt = { loginMinLength: 0, loginMinDigits: 0, loginNotRoleName: false };
            const off = Object.keys(dflt).find((k) => k in body && body[k] !== dflt[k]);
            if (off) return problem(422, "NOT_SUPPORTED", "Система этого не поддерживает: требования к логину", { field: off });
          }
          const loginWas = JSON.stringify([P.loginMinLength, P.loginMinDigits, P.loginNotRoleName]);
          Object.assign(P, clone(body));
          // Клиент до 0.99.0 знает только twoFactor: его выбор действует, «всем» снимается
          if ("twoFactor" in body && !("twoFactorAll" in body)) P.twoFactorAll = false;
          bump(P);
          // Справочник показывает длину и сложность пароля из политики: меняется только то, что есть в теле
          const ref = db.reference.access.passwordPolicy || (db.reference.access.passwordPolicy = {});
          if ("pwdMinLength" in body) ref.minLength = P.pwdMinLength;
          if ("pwdComplexity" in body) Object.assign(ref, { letter: P.pwdComplexity !== "none", digit: P.pwdComplexity !== "none", notLogin: P.pwdComplexity === "userAndPassword" });
          // Срок пароля один на политику и устаревший /settings (sec.pwdage): опции — новой версии (0.47.0)
          const S = db.settings;
          if ("pwdage" in body && S && S.values && S.values["sec.pwdage"] !== P.pwdage) {
            S.values["sec.pwdage"] = P.pwdage;
            bump(S);
            send("entity.changed", { kind: "settings", version: S.version });
          }
          // Признак loginInvalid у пользователей каталога зависит от требований к логину: снимок прав — новой версии
          if (JSON.stringify([P.loginMinLength, P.loginMinDigits, P.loginNotRoleName]) !== loginWas) {
            bump(db.access);
            send("entity.changed", { kind: "access", version: db.access.version });
          }
          send("entity.changed", { kind: "accessPolicy", version: P.version });
          return one(clone(P));
        },
      ],
      [
        "POST",
        "/access/users/{id}/unlock",
        (p) => {
          const a = db.access;
          const u = a.users.find((x) => x.id === p.id);
          if (!u) return notFound("Пользователь");
          if (!holdsAdmin(a, me) && !managesUsers(a, me)) return problem(403, "PERMISSION_DENIED", "Нет права менять права");
          if (holdsAdmin(a, u.id) && !holdsAdmin(a, me)) return problem(403, "PERMISSION_DENIED", "Менять администратора может только администратор");
          // Заблокирован — срок в будущем; момент в прошлом — не заблокирован: 200 без изменений. Блокировка без срока
          // (lockMinutes 0, год 9999) — только администратору
          const until = Date.parse(u.lockedUntil || "");
          const locked = Number.isFinite(until) && until > now();
          if (locked && new Date(until).getUTCFullYear() >= 9999 && !holdsAdmin(a, me)) return problem(403, "PERMISSION_DENIED", "Блокировку без срока снимает только администратор");
          if (locked) {
            u.lockedUntil = null;
            a.history.unshift({ id: uuid("history"), at: iso(now()), actor: myLogin(), text: `снята блокировка пользователя ${u.login}`, userId: u.id });
            bump(a);
            send("entity.changed", { kind: "access", version: a.version });
          }
          return { status: 200, body: accessView().users.find((x) => x.id === u.id), headers: { ETag: etag(a) } };
        },
      ],
      [
        "POST",
        "/access/two-factor/secret",
        (p, q, body) => {
          const bad = twoFactorRefused([body.userId]);
          if (bad) return bad;
          if (!db.access.users.some((u) => u.id === body.userId)) return notFound("Пользователь");
          const secret = base32(randomBytes(20));
          twoFactorIssued.set(secret, { userId: body.userId, until: now() + TWO_FACTOR_ISSUED_SEC * 1000 });
          return { status: 200, body: { secret } };
        },
      ],
      ["POST", "/access/two-factor/enable", (p, q, body) => twoFactorChange(body.assignments, "включена 2FA у пользователя", twoFactorEnable)],
      ["POST", "/access/two-factor/disable", (p, q, body) => {
        // Выключить себе обязательную 2FA нельзя (0.109.0); администратору можно
        if (!holdsAdmin(db.access, me) && (body.assignments || []).some((x) => x.userId === me) && twoFactorNeeded(db.access, me))
          return problem(403, "PERMISSION_DENIED", "Выключить обязательную себе 2FA нельзя", { params: { id: me } });
        return twoFactorChange(body.assignments, "выключена 2FA у пользователя", twoFactorDisable);
      }],
      // Проверка подключения (0.92.0). Встроенный сервер к каталогу не подключается: итог — по введённым данным, чтобы
      // показать каждую причину. Адрес на .invalid — host; порт 636 без защиты или 389 с ней — tls; в пароле есть wrong —
      // credentials; в baseDn нет DC= или O= — baseDn. Пароль не хранится и в журнал не попадает
      [
        "POST",
        "/access/catalogs/test",
        (p, q, body) => {
          if (!holdsAdmin(db.access, me)) return problem(403, "PERMISSION_DENIED", "Подключение к каталогу проверяет только администратор");
          const c = body.catalogId === undefined ? null : db.access.catalogs.find((x) => x.id === body.catalogId);
          if (body.catalogId !== undefined && !c) return notFound("Каталог");
          // Сохранённый пароль уходит только туда, куда его уже задали: сервер, порт, защита и учётная запись те же
          const same = !!c && c.hasPassword && ["host", "port", "ssl", "bindDn"].every((k) => c[k] === body[k]);
          if (body.password === undefined && !same) return problem(422, "VALIDATION_FAILED", "Нужен пароль учётной записи каталога", { field: "password", params: { reason: "required" } });
          const reason = catalogReason(body);
          return { status: 200, body: reason ? { ok: false, reason } : { ok: true } };
        },
      ],
      [
        "POST",
        "/access/catalogs/{id}/sync",
        (p, q, body) => {
          const c = db.access.catalogs.find((x) => x.id === p.id);
          if (!c) return notFound("Каталог");
          if (body.groupId && !db.access.groups.some((g) => g.id === body.groupId && g.source && g.source.catalogId === c.id)) return notFound("Группа каталога");
          // С 0.96.0 каталог целиком создаёт и удаляет людей: его запускает тот, кто ими управляет
          if (!body.groupId && catalogUsersOn() && !holdsAdmin(db.access, me) && !managesUsers(db.access, me)) return problem(403, "PERMISSION_DENIED", "Синхронизировать каталог может администратор или тот, кто управляет пользователями");
          if (syncing.has(c.id)) return problem(409, "BUSY", "Синхронизация уже идёт");
          const over = ldapLicenseProblem(db.access.catalogs.indexOf(c) + 1);
          if (over) return over;
          startSync(c, body.groupId, me);
          return { status: 202, body: clone(c) };
        },
      ],
      // Остановка (0.96.0): итог пишется одним шагом в конце, поэтому остановленная синхронизация ничего не меняет
      [
        "POST",
        "/access/catalogs/{id}/sync/stop",
        (p) => {
          if (!holdsAdmin(db.access, me)) return problem(403, "PERMISSION_DENIED", "Синхронизацию каталога останавливает только администратор");
          const c = db.access.catalogs.find((x) => x.id === p.id);
          if (!c) return notFound("Каталог");
          const s = syncing.get(c.id);
          if (!s) return one(clone(c));
          syncing.delete(c.id);
          audNote("ldap.sync.stop", `каталог «${c.name}»`, { node: audCatalogNode(c), fields: { catalogId: c.id, outcome: "stopped" } });
          db.access.groups.filter((g) => g.source && s.groups.has(g.id)).forEach((g) => (g.source.status = s.groups.get(g.id)));
          if (!s.groupId) c.status = s.status;
          if (!s.groupId && catalogUsersOn()) Object.assign(c, { lastResult: { at: iso(now()), outcome: "stopped", errors: [], added: 0, updated: 0, removed: 0, kept: 0, skipped: 0, changes: [] } });
          bump(db.access);
          send("entity.changed", { kind: "access", version: db.access.version });
          return one(clone(c));
        },
      ],
      [
        "GET",
        "/rules/{id}/fires",
        (p, q) => (byId("rules", p.id) ? pageList(q, `fires:${p.id}`, db.ruleFires.filter((f) => f.ruleId === p.id && (q.workId === undefined || f.workId === q.workId) && (q.active !== "true" || f.result === "waiting")), (f) => backTime(f.at) + f.id, clone) : notFound("Правило")),
      ],
      [
        "POST",
        "/rules",
        (p, q, body) => {
          const bad = ruleRightProblem(body) || ruleProblem(body);
          if (bad) return bad;
          return one(ruleView(ruleAdd(body)), 201);
        },
      ],
      [
        "POST",
        "/rules/update",
        (p, q, body) => {
          const done = [], failed = [];
          body.items.forEach((x) => {
            const r = byId("rules", x.ruleId);
            if (!r) return failed.push({ ruleId: x.ruleId, code: "NOT_FOUND" });
            if (r.version !== x.version) return failed.push({ ruleId: x.ruleId, code: "VERSION_MISMATCH" });
            const set = x.set, was = stateNote(r).params.mode, meta = ruleMeta(r);
            if ((set.logOnly && !ruleFieldOn("logOnly")) || (set.mute && !ruleFieldOn("mute"))) return failed.push({ ruleId: x.ruleId, code: "NOT_SUPPORTED" });
            const next = Object.assign({}, r, "enabled" in set ? { enabled: set.enabled } : {}, "logOnly" in set ? { logOnly: set.logOnly } : {});
            // Параметры команды unit (профиль vms.acs/1 1.5) судятся при включении, как при PUT, и в том же порядке
            const params = next.enabled && !r.enabled ? unitParamsProblem(next) : null;
            if (params) return failed.push({ ruleId: x.ruleId, code: params.body.code });
            if (next.enabled && !r.enabled && (engine.undeclared(next, db.reference) || engine.crossDomain(next, db.reference))) return failed.push({ ruleId: x.ruleId, code: "NOT_SUPPORTED" });
            if (next.enabled && !r.enabled && engine.issue(next)) return failed.push({ ruleId: x.ruleId, code: "RULE_INVALID" });
            audRule(r);
            if ("enabled" in set || "logOnly" in set) {
              if (next.enabled && next.logOnly && !(r.enabled && r.logOnly)) next.logOnlySince = sysToday();
              if (next.enabled && !next.logOnly) next.logOnlySince = null;
              if (next.enabled !== r.enabled || next.logOnly !== r.logOnly) runsStop(r.id);
              ["enabled", "logOnly", "logOnlySince"].forEach((k) => (r[k] = next[k]));
              Object.assign(r, { changedAt: iso(now()), changedBy: myLogin() });
              delete r.auto; // правку сделал пользователь: правило его (Rule.auto)
            }
            if ("mute" in set) r.mute = set.mute ? { since: iso(now()), until: set.mute.until, by: myLogin(), reason: set.mute.reason || "" } : null;
            bump(r);
            if (stateNote(r).params.mode !== was || x.historyNote) pushVersion(r, x.historyNote || stateNote(r), meta);
            changed("rule", r);
            done.push(ruleView(r));
          });
          return { status: 200, body: { done, failed } };
        },
      ],
      [
        "POST",
        "/rules/reorder",
        (p, q, body) => {
          for (const x of body.items) {
            const r = byId("rules", x.ruleId);
            if (!r) return notFound("Правило");
            if (r.version !== x.version) return problem(412, "VERSION_MISMATCH", "Правило изменилось с момента чтения", { current: ruleView(r), params: { ruleId: r.id } });
          }
          const out = body.items.map((x) => {
            const r = byId("rules", x.ruleId);
            if (r.order === x.order) return r;
            audRule(r);
            r.order = x.order;
            bump(r);
            changed("rule", r);
            return r;
          });
          return { status: 200, body: { items: out.map(ruleView) } };
        },
      ],
      [
        "POST",
        "/rules/test",
        (p, q, body) => {
          const saved = body.ruleId ? byId("rules", body.ruleId) : null;
          if (body.ruleId && !saved) return notFound("Правило");
          if (body.log && !saved) return problem(422, "VALIDATION_FAILED", "Записать в журнал можно проверку сохранённого правила", { field: "log" });
          const r = Object.assign({ id: body.ruleId || null, mute: saved ? saved.mute : null, order: saved ? saved.order : 0 }, clone(body.rule));
          const noTarget = (l) => l.some((a) => (a.control === "check" && !a.target) || noTarget(subSteps(a)));
          if (noTarget(r.steps || [])) return problem(422, "RULE_INVALID", "У шага «Проверить» не выбрана цель", { params: { issue: { code: "control.noTarget", params: { control: "check" } } } });
          const badRef = eventRefProblem(r);
          if (badRef) return badRef;
          const at = body.at ? Date.parse(body.at) : now();
          const pre = r.enabled ? [] : [{ code: "testOff", params: {}, ok: true, reason: null }];
          let events;
          if (r.start === "event") {
            events = (body.events || []).map((e) => ({ source: e.source, event: e.event, match: e.match || {}, deviceId: e.deviceId, at: iso(at) }));
            pre.push(...engine.eventChecks(r, events));
          }
          const f = engine.fire(r, { by: "test", at, now: !body.at, watch: true, events, pre, br: body.branches || {} });
          if (body.log) return { status: 200, body: storeFire(f) };
          return { status: 200, body: Object.assign({ id: uuid("fire") }, f) };
        },
      ],
      [
        "POST",
        "/rules/{id}/run",
        (p) => {
          const r = byId("rules", p.id);
          if (!r) return notFound("Правило");
          const denied = ruleRunProblem(r);
          if (denied) return denied;
          // Сценарий задачи запускает только корневая работа (с 0.85.0); правило, которое не проходит проверку (refused, с 0.109.0
          // и rule.crossDomain), не запускают и вручную
          const why = !r.enabled ? { code: "off" } : r.start === "work" ? { code: "rule.needsWork", params: {} } : engine.refusal(r, db.reference);
          if (why) return problem(409, "NOT_RUNNABLE", "Правило сейчас не запустить", { params: { reason: why } });
          return { status: 201, body: clone(ruleStart(r, { via: "manual" })) };
        },
      ],
      ["GET", "/rule-prompts", () => items(prompts.filter((x) => !x.closed).map(promptView))],
      [
        "POST",
        "/rule-prompts/{id}/answer",
        (p, q, body) => {
          const pr = prompts.find((x) => x.id === p.id);
          // Запуск снят новой правкой, выключением или удалением — вопроса больше нет: ADR-0112 доп. (9) п. 4
          if (!pr || pr.closed === "stopped" || (pr.closed && now() - pr.closedAt >= PROMPT_KEEP_MS)) return notFound("Вопрос");
          if (!mayAnswer(pr)) return problem(403, "PERMISSION_DENIED", "Отвечает человек с ролью шага", { params: { roleId: pr.roleId } });
          if (pr.closed === "answered") return problem(409, "BUSY", "На вопрос уже ответили", { params: { reason: "answered" } });
          if (pr.closed) return problem(409, "NOT_RUNNABLE", "Запуск больше не ждёт ответа", { params: { reason: { code: "over" } } });
          if (!(pr.kind === "ask" ? ["yes", "no"] : ["ack"]).includes(body.answer)) return problem(422, "VALIDATION_FAILED", "Ответ не этого вида", { field: "answer" });
          const run = ruleRuns.find((x) => x.fireId === pr.fireId), who = { login: myLogin(), at: iso(now()) };
          if (pr.kind === "escalate") who.level = run.pause.reached;
          promptsClose(run, "answered", { answer: body.answer, by: who.login });
          runDecide(run, pr.kind === "ask" ? body.answer : `ack:${pr.level}`, who);
          return { status: 202 };
        },
      ],
      ["GET", "/rules/{id}/versions", (p) => (byId("rules", p.id) ? items(db.ruleVersions.filter((v) => v.ruleId === p.id).map(versionView)) : notFound("Правило"))],
      [
        "POST",
        "/rules/{id}/fires/{fireId}/retry",
        (p) => {
          const r = byId("rules", p.id);
          const f = db.ruleFires.find((x) => x.id === p.fireId && x.ruleId === p.id);
          if (!r || !f) return notFound(r ? "Запуск" : "Правило");
          const denied = ruleRunProblem(r);
          if (denied) return denied;
          const why = !r.enabled ? { code: "off" } : r.logOnly ? { code: "logOnly" } : engine.refusal(r, db.reference);
          if (why) return problem(409, "NOT_RUNNABLE", "Правило сейчас не запустить", { params: { reason: why } });
          if (!f.steps.some(engine.retryable)) return problem(409, "NOT_RUNNABLE", "В запуске нет невыполненных шагов", { params: { reason: { code: "nothing" } } });
          const rec = storeFire(engine.retry(r, f, now()));
          audFire(rec, reqActor);
          return { status: 201, body: rec };
        },
      ],
      /* ----- Расписания, особые дни, режимы объекта, окна обслуживания ----- */
      ...getter("schedules", "Расписание"),
      [
        "POST",
        "/schedules",
        (p, q, body) => {
          if (!String(body.name || "").trim()) return problem(422, "NAME_REQUIRED", "Укажите название расписания", { field: "name" });
          if (ownerProblem(body.owner)) return ownerProblem(body.owner);
          const sc = Object.assign({ id: uuid("schedule") }, clone(body), { builtin: false, version: newVersion() });
          db.schedules.push(sc);
          send("entity.created", { kind: "schedule", entityId: sc.id, version: sc.version });
          return one(clone(sc), 201);
        },
      ],
      [
        "PUT",
        "/schedules/{id}",
        (p, q, body, headers) => {
          const sc = byId("schedules", p.id);
          if (!sc) return notFound("Расписание");
          const bad = precondition(sc, headers);
          if (bad) return bad;
          if (sc.builtin) return problem(409, "BUILTIN", "Встроенное расписание не правится");
          if (!String(body.name || "").trim()) return problem(422, "NAME_REQUIRED", "Укажите название расписания", { field: "name" });
          if (ownerProblem(body.owner)) return ownerProblem(body.owner);
          Object.assign(sc, clone(body));
          bump(sc);
          changed("schedule", sc);
          return one(clone(sc));
        },
      ],
      [
        "DELETE",
        "/schedules/{id}",
        (p, q, body, headers) => {
          const sc = byId("schedules", p.id);
          if (!sc) return notFound("Расписание");
          const bad = precondition(sc, headers);
          if (bad) return bad;
          if (sc.builtin) return problem(409, "BUILTIN", "Встроенное расписание не удаляется");
          // Нет встроенного «Никогда» — роль осталась бы без расписания, то есть со входом в любое время
          const held = never() ? [] : db.access.roles.filter((r) => r.scheduleId === sc.id);
          if (held.length) return problem(409, "IN_USE", "Расписание держит роль: сначала смените её расписание входа", { params: { usedBy: held.map((r) => ({ kind: "role", id: r.id, name: r.name })) } });
          removeSchedule(sc);
          return { status: 204 };
        },
      ],
      ...getter("dayGroups", "Группа дат").map(([m, path, fn]) => [m, path.replace("/dayGroups", "/day-groups"), fn]),
      [
        "POST",
        "/day-groups",
        (p, q, body) => {
          if (!String(body.name || "").trim()) return problem(422, "NAME_REQUIRED", "Укажите название группы", { field: "name" });
          const g = Object.assign({ id: uuid("dayGroup") }, clone(body), { version: newVersion() });
          db.dayGroups.push(g);
          send("entity.created", { kind: "dayGroup", entityId: g.id, version: g.version });
          return one(clone(g), 201);
        },
      ],
      [
        "PUT",
        "/day-groups/{id}",
        (p, q, body, headers) => {
          const g = byId("dayGroups", p.id);
          if (!g) return notFound("Группа дат");
          const bad = precondition(g, headers);
          if (bad) return bad;
          if (!String(body.name || "").trim()) return problem(422, "NAME_REQUIRED", "Укажите название группы", { field: "name" });
          Object.assign(g, clone(body));
          bump(g);
          changed("dayGroup", g);
          return one(clone(g));
        },
      ],
      [
        "DELETE",
        "/day-groups/{id}",
        (p, q, body, headers) => {
          const g = byId("dayGroups", p.id);
          if (!g) return notFound("Группа дат");
          const bad = precondition(g, headers);
          if (bad) return bad;
          db.dayGroups = db.dayGroups.filter((x) => x !== g);
          send("entity.deleted", { kind: "dayGroup", entityId: g.id });
          // Из расписаний пропадают особые дни этой группы: в эти даты действуют их обычные интервалы
          db.schedules.forEach((sc) => {
            if (!sc.overrides.some((o) => o.dayGroupId === g.id)) return;
            sc.overrides = sc.overrides.filter((o) => o.dayGroupId !== g.id);
            bump(sc);
            changed("schedule", sc);
          });
          return { status: 204 };
        },
      ],
      ["GET", "/modes", () => one(clone(db.modes))],
      [
        "PUT",
        "/modes",
        (p, q, body, headers) => {
          const M = db.modes;
          const bad = precondition(M, headers);
          if (bad) return bad;
          const ids = new Set(body.items.map((m) => m.id));
          const was = new Map(M.items.map((m) => [m.id, m]));
          const sys = M.items.find((m) => m.builtin && !ids.has(m.id));
          if (sys) return problem(409, "BUILTIN", "Встроенный режим не удаляется", { params: { modeId: sys.id } });
          // otherwise — устарело: нет в записи — остаётся прежний (если режим жив), null — «Обычная работа»
          const other = body.otherwise === undefined ? (ids.has(M.otherwise) ? M.otherwise : null) : body.otherwise;
          if (other !== null && !ids.has(other)) return problem(422, "VALIDATION_FAILED", "Режим «иначе» — один из режимов", { field: "otherwise" });
          const blank = body.items.find((m) => !String(m.name || "").trim());
          if (blank) return problem(422, "NAME_REQUIRED", "Укажите название режима", { field: "items" });
          const ruleIds = new Set(db.rules.map((r) => r.id));
          const noRule = body.items.find((m) => m.off && (m.off.ruleIds || []).some((x) => !ruleIds.has(x)));
          if (noRule) return problem(422, "VALIDATION_FAILED", "Правила, которое режим выключает, нет", { field: "items" });
          // builtin ведёт сервер: у режима, которого не было, — false; у прежнего — как был
          const items = body.items.map((m) => modeNorm(Object.assign(clone(m), { builtin: was.has(m.id) ? was.get(m.id).builtin : false }, m.off || !was.has(m.id) ? {} : { off: clone(was.get(m.id).off) })));
          // Расписания режимов не пересекаются: проверяется то, что поменялось (новый режим или другое расписание)
          if (items.some((m) => m.scheduleId && !byId("schedules", m.scheduleId))) return problem(422, "VALIDATION_FAILED", "Расписания нет", { field: "items" });
          for (const m of items) {
            if (!m.scheduleId || (was.has(m.id) && was.get(m.id).scheduleId === m.scheduleId)) continue;
            for (const o of items) {
              if (o === m || !o.scheduleId) continue;
              const hit = schedulesOverlap(m.scheduleId, o.scheduleId);
              if (hit) return problem(409, "SCHEDULE_OVERLAP", `Расписание режима «${m.name}» пересекается с режимом «${o.name}»`, { params: { modeId: o.id, from: hit.from, to: hit.to } });
            }
          }
          const gone = M.items.filter((m) => !ids.has(m.id)).map((m) => m.id);
          Object.assign(M, { items, otherwise: other });
          bump(M);
          send("entity.changed", { kind: "modes", version: M.version });
          // Удалённый режим уходит из условий «Режим объекта»; включённый вручную — снимается
          db.rules.forEach((r) => {
            const hit = r.conditions.filter((c) => c.kind === "mode" && (c.modeIds || []).some((x) => gone.includes(x)));
            if (!hit.length) return;
            hit.forEach((c) => (c.modeIds = c.modeIds.filter((x) => !gone.includes(x))));
            // Условие, где не осталось режимов, убирается: правило с ним было бы в ошибке, а пользователь условия не видит
            r.conditions = r.conditions.filter((c) => c.kind !== "mode" || (c.modeIds || []).length);
            bump(r);
            runsStop(r.id);
            changed("rule", r);
          });
          if (db.modeManual && db.modeManual.modeId && gone.includes(db.modeManual.modeId)) db.modeManual = null;
          modeTick();
          return one(clone(M));
        },
      ],
      ["GET", "/modes/current", () => ({ status: 200, body: modeCurrent() })],
      [
        "POST",
        "/modes/current",
        (p, q, body) => {
          if (body.modeId && !db.modes.items.some((m) => m.id === body.modeId)) return notFound("Режим");
          const has = body.until != null, until = has ? Date.parse(body.until) : null;
          if (has && !Number.isFinite(until)) return problem(422, "VALIDATION_FAILED", "Срок — дата и время", { field: "until" });
          if (has && until <= now()) return problem(422, "VALIDATION_FAILED", "Срок уже прошёл", { field: "until" });
          if (has && until > now() + MODE_MAX_MS) return problem(422, "VALIDATION_FAILED", "Срок — не больше 8 часов от текущего времени", { field: "until" });
          // Без срока: режим — на 8 часов; null без срока — вернуться к режиму по расписанию (так было до 0.4.0)
          if (body.modeId == null && !has) db.modeManual = null;
          else db.modeManual = { modeId: body.modeId || null, until: iso(has ? until : now() + MODE_MAX_MS), by: myLogin() };
          lastMode = undefined;
          modeTick();
          const c = modeCurrent();
          modeEvent(c);
          lastMode = `${c.modeId}|${c.source}`;
          return { status: 200, body: c };
        },
      ],
      ...getter("maintenanceWindows", "Окно обслуживания").map(([m, path, fn]) => [m, path.replace("/maintenanceWindows", "/maintenance-windows"), fn]),
      [
        "POST",
        "/maintenance-windows",
        (p, q, body) => {
          if (!String(body.name || "").trim()) return problem(422, "NAME_REQUIRED", "Укажите название окна", { field: "name" });
          const w = { id: uuid("window"), name: body.name, scheduleId: null, ruleIds: clone(body.ruleIds), enabled: body.enabled, version: newVersion() };
          const sc = Object.assign({ id: uuid("schedule") }, clone(body.schedule), { builtin: false, owner: { kind: "maintenanceWindow", id: w.id }, version: newVersion() });
          w.scheduleId = sc.id;
          db.schedules.push(sc);
          db.maintenanceWindows.push(w);
          send("entity.created", { kind: "schedule", entityId: sc.id, version: sc.version });
          send("entity.created", { kind: "maintenanceWindow", entityId: w.id, version: w.version });
          return { status: 201, body: { window: clone(w), schedule: clone(sc) } };
        },
      ],
      [
        "PUT",
        "/maintenance-windows/{id}",
        (p, q, body, headers) => {
          const w = byId("maintenanceWindows", p.id);
          if (!w) return notFound("Окно обслуживания");
          const bad = precondition(w, headers);
          if (bad) return bad;
          if (!String(body.name || "").trim()) return problem(422, "NAME_REQUIRED", "Укажите название окна", { field: "name" });
          if (!byId("schedules", body.scheduleId)) return problem(422, "VALIDATION_FAILED", "Расписания нет", { field: "scheduleId" });
          Object.assign(w, clone(body));
          bump(w);
          changed("maintenanceWindow", w);
          return one(clone(w));
        },
      ],
      [
        "DELETE",
        "/maintenance-windows/{id}",
        (p, q, body, headers) => {
          const w = byId("maintenanceWindows", p.id);
          if (!w) return notFound("Окно обслуживания");
          const bad = precondition(w, headers);
          if (bad) return bad;
          db.maintenanceWindows = db.maintenanceWindows.filter((x) => x !== w);
          send("entity.deleted", { kind: "maintenanceWindow", entityId: w.id });
          // Своё расписание окна — вместе с ним, если больше нигде не используется
          db.schedules.filter((sc) => sc.owner && sc.owner.id === w.id && !scheduleUsed(sc.id)).forEach(removeSchedule);
          return { status: 204 };
        },
      ],
      ["GET", "/access", () => one(accessSnapshot())],
      ["GET", "/access/policy", () => one(clone(accessPolicy()))],
      ["GET", "/access/users", (p, q) => {
        const hit = (u) => !q.q || textHit(q.q, u.login, u.name, u.email);
        return pageList(q, "access/users", accessView().users.filter(hit), (u) => u.id, (u) => u);
      }],
      ["GET", "/access/catalogs/{id}/users", (p, q) => {
        if (!holdsAdmin(db.access, me)) return problem(403, "PERMISSION_DENIED", "Людей каталога читает только администратор");
        const c = db.access.catalogs.find((x) => x.id === p.id);
        if (!c) return notFound("Каталог");
        const { people, errors } = catalogRead(c), find = catalogIndex(people);
        const owner = new Map(), byLogin = new Map(db.access.users.map((u) => [lower(u.login), u]));
        db.access.users.filter((u) => u.catalogId === c.id).forEach((u) => { const x = find(u); if (x && !owner.has(x)) owner.set(x, u); });
        const holds = (u) => u.roleIds.includes(q.roleId) || db.access.groups.some((g) => g.roleIds.includes(q.roleId) && g.memberIds.includes(u.id));
        const hit = (x) => {
          const u = owner.get(x);
          return (!q.q || textHit(q.q, x.login, x.name, x.dn)) && (q.inSystem === undefined || String(q.inSystem) === String(!!u)) && (!q.roleId || (!!u && holds(u)));
        };
        const show = (x) => {
          const u = owner.get(x), other = u ? null : byLogin.get(lower(x.login));
          return Object.assign({ login: x.login, name: x.name, dn: x.dn }, u ? { userId: u.id } : {}, other ? { takenBy: other.id } : {});
        };
        const plain = !q.q && q.inSystem === undefined && !q.roleId;
        return pageList(q, `access/catalogs/${c.id}/users`, people.filter(hit), (x) => `${lower(x.login)} ${lower(x.dn)}`, show, Object.assign(plain ? { total: people.length } : {}, errors.length ? { errors } : {}));
      }],
      ["GET", "/access/groups", (p, q) => pageList(q, "access/groups", db.access.groups.filter((g) => !q.q || textHit(q.q, g.name)), (g) => g.id, clone)],
      ["GET", "/access/history", (p, q) => pageList(q, "access/history", db.access.history.filter((h) => !q.q || textHit(q.q, JSON.stringify(h))), (h) => backRank(db.access.history, h), clone)],
      ["GET", "/access/cell-history", (p, q) => pageList(q, "access/cell-history", (db.access.cellHistory || []).filter((h) => !q.q || textHit(q.q, JSON.stringify(h))), (h) => backRank(db.access.cellHistory, h), clone)],
      ["GET", "/access/roles/{id}/objects", (p, q) => {
        const role = db.access.roles.find((r) => r.id === p.id);
        if (!role) return notFound("Роль");
        const rows = Object.entries(role.objectAccess || {}).map(([objectId, levels]) => ({ objectId, levels })).filter((x) => !q.q || textHit(q.q, x.objectId, (byId("devices", x.objectId) || {}).name));
        return pageList(q, `access/roles/${p.id}/objects`, rows, (x) => x.objectId, clone);
      }],
      ["GET", "/settings", () => one(clone(db.settings))],
      ["GET", "/licenses", (p, q) => licensesList(q)],
      ["GET", "/licenses/keys", () => items(licenseKeys().map(keyOut))],
      ["POST", "/licenses/keys", (p, q, body) => keyCreate(body)],
      ["POST", "/licenses/activation-request", (p, q, body) => activationRequest(body)],
      ["GET", "/licenses/keys/{id}/file", (p) => keyFileLink(p.id)],
      ["GET", "/licenses/keys/{id}", (p) => {
        const k = licenseKeys().find((x) => x.id === p.id);
        return k ? one(keyOut(k)) : notFound("Ключ лицензии");
      }],
      ["PATCH", "/licenses/keys/{id}", (p, q, body, headers) => keyPatch(p.id, body, headers)],
      ["DELETE", "/licenses/keys/{id}", (p, q, body, headers) => keyDelete(p.id, headers)],
      [
        "GET",
        "/journal",
        (p, q) => journalList(q),
      ],
      ["GET", "/journal/facets", (p, q) => journalFacets(q)],
      ["GET", "/journal/export", (p, q) => journalExport(q)],
      ["GET", "/journal/kinds", () => items(journalKinds())],
      ["POST", "/journal/client-settings", (p, q, body) => clientSettings(body.changes)],
      /* ----- Учётки потоков ----- */
      ["GET", "/archive-watches", (p, q) => pageList(q, "archive-watches", db.archiveWatches.filter((w) => !q.deviceId || w.deviceId === q.deviceId), (w) => partKey(w.id), clone)],
      [
        "POST",
        "/archive-watches",
        (p, q, body) => {
          const w = Object.assign({ start: "now", keep: "none", archiveId: null, preSec: 5, postSec: 5, joinSec: 30, enabled: true, alarms: [], labels: [] }, clone(body), { through: null, overrunSec: 0 });
          const bad = watchProblem(w, null);
          if (bad) return bad;
          w.id = uuid("archiveWatch");
          w.version = newVersion();
          db.archiveWatches.push(w);
          send("entity.created", { kind: "archiveWatch", entityId: w.id, version: w.version });
          return one(clone(w), 201);
        },
      ],
      [
        "PATCH",
        "/archive-watches/{id}",
        (p, q, body, headers) => {
          const w = byId("archiveWatches", p.id);
          if (!w) return notFound("Обход");
          if (!cameraAdmin()) return problem(403, "PERMISSION_DENIED", "Менять может администратор камеры");
          const bad = precondition(w, headers) || watchProblem(Object.assign({}, w, body), w);
          if (bad) return bad;
          Object.assign(w, clone(body));
          bump(w);
          send("entity.changed", { kind: "archiveWatch", entityId: w.id, version: w.version });
          return one(clone(w));
        },
      ],
      [
        "DELETE",
        "/archive-watches/{id}",
        (p, q, body, headers) => {
          const w = byId("archiveWatches", p.id);
          if (!w) return notFound("Обход");
          if (!cameraAdmin()) return problem(403, "PERMISSION_DENIED", "Снимать может администратор камеры");
          const bad = precondition(w, headers);
          if (bad) return bad;
          dropWatch(w);
          return { status: 204, body: null };
        },
      ],
      ["GET", "/archive-scans", (p, q) => pageList(q, "archive-scans", db.archiveScans.filter((x) => !q.deviceId || x.deviceId === q.deviceId), (x) => partKey(x.id), clone)],
      [
        "POST",
        "/archive-scans",
        (p, q, body) => {
          const bad = scanProblem(body);
          if (bad) return bad;
          const x = Object.assign({ alarms: [], labels: [] }, clone(body), { id: uuid("archiveScan"), state: "running", result: null, createdBy: myLogin() || J_SYSTEM, version: newVersion() });
          // Проходка скана (0.83.0): снимок того, с чем шёл прогон
          const ps = {
            id: uuid("archivePass"), deviceId: x.deviceId, archiveId: x.archiveId, source: "scan", scanId: x.id,
            detector: Object.assign({ detectorKind: x.detectorKind }, ...["params", "mask", "settings"].filter((k) => x[k] !== undefined).map((k) => ({ [k]: clone(x[k]) }))),
            from: x.from, to: x.to, covered: [], coveredSec: 0, state: "running", stopReason: null, counts: { hits: 0 },
            createdBy: x.createdBy, createdAt: iso(now()), version: newVersion(),
          };
          if (x.detectorUid) ps.detectorUid = x.detectorUid;
          if (x.maxEvents !== undefined) ps.maxEvents = x.maxEvents;
          x.passId = ps.id;
          db.archiveScans.push(x);
          db.archivePasses.unshift(ps);
          db.passHits[ps.id] = [];
          scanning.set(x.id, now() + SCAN_MS);
          send("entity.created", { kind: "archiveScan", entityId: x.id, version: x.version });
          send("entity.created", { kind: "archivePass", entityId: ps.id, version: ps.version });
          return one(clone(x), 201);
        },
      ],
      [
        "DELETE",
        "/archive-scans/{id}",
        (p) => {
          const x = byId("archiveScans", p.id);
          if (!x) return notFound("Скан");
          if (!mineOrAdmin(x)) return problem(403, "PERMISSION_DENIED", "Снимать чужой скан может администратор камеры");
          dropScan(x);
          return { status: 204, body: null };
        },
      ],
      [
        "POST",
        "/archive-scans/{id}/continue",
        (p) => {
          const x = byId("archiveScans", p.id);
          if (!x) return notFound("Скан");
          if (!mineOrAdmin(x)) return problem(403, "PERMISSION_DENIED", "Продолжать чужой скан может администратор камеры");
          if (x.state !== "done" || !x.result || x.result.stopReason !== "max_events") return fieldBad("stopReason", "Скан не остановлен по пределу: продолжать нечего");
          Object.assign(x, { maxEvents: 0, state: "running", result: null });
          bump(x);
          const ps = passOf(x);
          if (ps) {
            Object.assign(ps, { maxEvents: 0, state: "running", stopReason: null });
            bump(ps);
            send("entity.changed", { kind: "archivePass", entityId: ps.id, version: ps.version });
          }
          scanning.set(x.id, now() + SCAN_MS);
          send("entity.changed", { kind: "archiveScan", entityId: x.id, version: x.version });
          return one(clone(x));
        },
      ],
      // Проходки (0.83.0, x-layer video): новые первыми
      ["GET", "/archive-passes", (p, q) => {
        const rows = db.archivePasses.filter((ps) => (!q.deviceId || ps.deviceId === q.deviceId) && (!q.source || ps.source === q.source) && (!q.basedOn || ps.basedOn === q.basedOn)
          && (!q.scanId || ps.scanId === q.scanId) && (!q.detectorUid || ps.detectorUid === q.detectorUid));
        return pageList(q, "archive-passes", rows, (ps) => backRank(db.archivePasses, ps), clone);
      }],
      [
        "POST",
        "/archive-passes",
        (p, q, body) => {
          const base = passById(body.basedOn);
          if (!base || base.source !== "scan") return fieldBad("basedOn", "Нет такой проходки детектора");
          const was = db.archivePasses.find((ps) => ps.source === "human" && ps.basedOn === base.id);
          if (was) return problem(422, "VALIDATION_FAILED", "Разметка этой проходки уже есть", { field: "basedOn", params: { id: was.id } });
          const from = body.carryFrom === undefined ? null : passById(body.carryFrom);
          if (body.carryFrom !== undefined && (!from || from.source !== "human" || from.deviceId !== base.deviceId || from.basedOn === base.id))
            return fieldBad("carryFrom", "Перенести можно разметку другой проходки этой камеры");
          const ps = {
            id: uuid("archivePass"), deviceId: base.deviceId, archiveId: base.archiveId, source: "human", basedOn: base.id,
            from: base.from, to: base.to, covered: clone(base.covered), coveredSec: base.coveredSec, state: "done",
            counts: { yes: 0, no: 0, skip: 0, rejectedYes: 0, rejectedNo: 0 }, createdBy: myLogin() || J_SYSTEM, createdAt: iso(now()), version: newVersion(),
          };
          if (body.name !== undefined) ps.name = body.name;
          if (base.detectorUid) ps.detectorUid = base.detectorUid;
          db.archivePasses.unshift(ps);
          db.passVerdicts[ps.id] = {};
          db.passMisses[ps.id] = [];
          if (from) {
            ps.carryFrom = from.id;
            carryMarks(from, ps, base);
            recount(ps);
          }
          send("entity.created", { kind: "archivePass", entityId: ps.id, version: ps.version });
          return one(clone(ps), 201);
        },
      ],
      ["GET", "/archive-passes/{id}", (p) => {
        const ps = passById(p.id);
        return ps ? one(clone(ps)) : notFound("Проходка");
      }],
      [
        "DELETE",
        "/archive-passes/{id}",
        (p) => {
          const ps = passById(p.id);
          if (!ps) return notFound("Проходка");
          if (!mineOrAdmin(ps)) return problem(403, "PERMISSION_DENIED", "Снимать чужую проходку может администратор камеры");
          const run = ps.scanId && db.archiveScans.find((x) => x.id === ps.scanId && x.state === "running");
          if (run) return problem(409, "BUSY", "Скан ещё идёт: сначала отменить его", { params: { targetId: run.id } });
          dropPass(ps);
          return { status: 204, body: null };
        },
      ],
      ["GET", "/archive-passes/{id}/hits", (p, q) => {
        const ps = passById(p.id);
        if (!ps) return notFound("Проходка");
        if (ps.source !== "scan") return fieldBad("id", "Сработки — у проходки детектора");
        const key = (h) => h.at + "/" + h.id;
        if (q.sample !== undefined) {
          const n = Number(q.sample);
          if (!(Number.isInteger(n) && n >= 1 && n <= 200) || q.counted !== undefined || q.vlmVerdict !== undefined) return fieldBad("sample", "Выборка — от 1 до 200, без отборов counted и vlmVerdict");
          return pageList(q, "archive-pass-hits", passSample(ps, n), key, clone);
        }
        const c = q.counted === undefined ? null : String(q.counted) === "true";
        const rows = passHitsOf(ps).filter((h) => (c === null || h.counted === c) && (!q.vlmVerdict || h.vlmVerdict === q.vlmVerdict));
        return pageList(q, "archive-pass-hits", rows, key, clone);
      }],
      ["GET", "/archive-passes/{id}/verdicts", (p, q) => {
        const ps = passById(p.id);
        if (!ps) return notFound("Проходка");
        if (ps.source !== "human") return fieldBad("id", "Отметки — у проходки человека");
        return pageList(q, "archive-pass-verdicts", Object.values(db.passVerdicts[ps.id] || {}), (v) => v.at + "/" + v.hitId, clone);
      }],
      [
        "PUT",
        "/archive-passes/{id}/verdicts/{hitId}",
        (p, q, body) => {
          const ps = passById(p.id);
          if (!ps) return notFound("Проходка");
          if (ps.source !== "human") return fieldBad("id", "Отметки — у проходки человека");
          const h = passHitsOf(ps).find((x) => x.id === p.hitId);
          if (!h) return notFound("Сработка");
          const v = { hitId: h.id, at: h.at, counted: h.counted, verdict: body.verdict, by: myLogin() || J_SYSTEM, markedAt: iso(now()) };
          if (body.note !== undefined) v.note = body.note;
          (db.passVerdicts[ps.id] || (db.passVerdicts[ps.id] = {}))[h.id] = v;
          recount(ps);
          bump(ps);
          send("entity.changed", { kind: "archivePass", entityId: ps.id, version: ps.version });
          send("entity.changed", { kind: "archivePassVerdict", entityId: ps.id, payload: { hitId: h.id, verdict: v.verdict } });
          return { status: 200, body: clone(v) };
        },
      ],
      [
        "DELETE",
        "/archive-passes/{id}/verdicts/{hitId}",
        (p) => {
          const ps = passById(p.id);
          const all = ps && db.passVerdicts[ps.id];
          if (!all || !all[p.hitId]) return notFound("Отметка");
          delete all[p.hitId];
          recount(ps);
          bump(ps);
          send("entity.changed", { kind: "archivePass", entityId: ps.id, version: ps.version });
          send("entity.changed", { kind: "archivePassVerdict", entityId: ps.id, payload: { hitId: p.hitId, verdict: null } });
          return { status: 204, body: null };
        },
      ],
      [
        "POST",
        "/archive-passes/{id}/frame-links",
        (p, q, body) => {
          const ps = passById(p.id);
          if (!ps) return notFound("Проходка");
          if (body.hitIds.length > 100) return fieldBad("hitIds", "Не больше 100 сработок за раз");
          const by = new Map(passHitsOf(ps).map((h) => [h.id, h]));
          const miss = body.hitIds.find((id) => !by.has(id));
          if (miss !== undefined) return problem(422, "VALIDATION_FAILED", "Такой сработки в проходке нет", { field: "hitIds", params: { id: miss } });
          // Встроенный сервер кадров не хранит: запись старше 30 суток считается затёртой
          const ttl = (((db.stand || {}).exportReference || {}).limits || {}).linkTtlSec || 300;
          const items = body.hitIds.map((id) => (Date.parse(by.get(id).at) < now() - 30 * 86400000
            ? { hitId: id, code: "NO_RECORDING" }
            : { hitId: id, url: `stub://frame/${ps.basedOn || ps.id}/${id}.jpg?t=stub-${newVersion()}`, expiresAt: iso(now() + ttl * 1000) }));
          return { status: 200, headers: { "Cache-Control": "no-store" }, body: { items } };
        },
      ],
      // Пропуски детектора (0.84.0): отметки разметки вне сработок, только в просмотренных кусках
      ["GET", "/archive-passes/{id}/misses", (p, q) => {
        const ps = passById(p.id);
        if (!ps) return notFound("Проходка");
        if (ps.source !== "human") return fieldBad("id", "Пропуски — у разметки");
        return pageList(q, "archive-pass-misses/" + ps.id, db.passMisses[ps.id] || [], (m) => m.at + "/" + m.id, clone);
      }],
      [
        "POST",
        "/archive-passes/{id}/misses",
        (p, q, body) => {
          const ps = passById(p.id);
          if (!ps) return notFound("Проходка");
          if (ps.source !== "human") return fieldBad("id", "Пропуски — у разметки");
          const at = Date.parse(body.at);
          if (!inSpans(spans(ps.covered), at)) return fieldBad("at", "Детектор здесь не смотрел: пропуска нет");
          if (body.to !== undefined && !(Date.parse(body.to) >= at)) return fieldBad("to", "Конец раньше начала");
          const all = db.passMisses[ps.id] || (db.passMisses[ps.id] = []);
          db.passMissSeq = (db.passMissSeq || 0) + 1;
          const m = Object.assign({ id: `m${String(db.passMissSeq).padStart(5, "0")}`, at: iso(at) },
            ...["to", "label", "bbox", "note"].filter((k) => body[k] !== undefined).map((k) => ({ [k]: k === "to" ? iso(Date.parse(body.to)) : clone(body[k]) })),
            { by: myLogin() || J_SYSTEM, markedAt: iso(now()) });
          all.push(m);
          all.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
          recount(ps);
          bump(ps);
          send("entity.changed", { kind: "archivePass", entityId: ps.id, version: ps.version });
          send("entity.changed", { kind: "archivePassMiss", entityId: ps.id, payload: { missId: m.id, removed: false } });
          return { status: 201, body: clone(m) };
        },
      ],
      [
        "DELETE",
        "/archive-passes/{id}/misses/{missId}",
        (p) => {
          const ps = passById(p.id);
          const all = ps && db.passMisses[ps.id];
          if (!all || !all.some((m) => m.id === p.missId)) return notFound("Пропуск");
          db.passMisses[ps.id] = all.filter((m) => m.id !== p.missId);
          recount(ps);
          bump(ps);
          send("entity.changed", { kind: "archivePass", entityId: ps.id, version: ps.version });
          send("entity.changed", { kind: "archivePassMiss", entityId: ps.id, payload: { missId: p.missId, removed: true } });
          return { status: 204, body: null };
        },
      ],
      // Сравнение двух проходок детектора (0.84.0): на общих просмотренных кусках, правило — matchPairs
      ["GET", "/archive-passes/{id}/compare", (p, q) => {
        const a = passById(p.id);
        if (!a) return notFound("Проходка");
        if (a.source !== "scan") return fieldBad("id", "Сравниваются проходки детектора");
        const b = passById(q.with);
        if (!b || b.source !== "scan" || b.deviceId !== a.deviceId || b.id === a.id) return fieldBad("with", "Нужна другая проходка детектора этой камеры");
        const common = spansCross(spans(a.covered), spans(b.covered));
        const ha = hitPoints(a, common), hb = hitPoints(b, common);
        const va = (humanOf(a) && db.passVerdicts[humanOf(a).id]) || {}, vb = (humanOf(b) && db.passVerdicts[humanOf(b).id]) || {};
        const pairs = matchPairs(ha, hb);
        const ua = new Set(pairs.map((c) => c.i)), ub = new Set(pairs.map((c) => c.j));
        const row = (kind, x, y, c) => Object.assign({ kind, at: (x || y).h.at }, x ? { hitId: x.h.id } : {}, y ? { withHitId: y.h.id } : {},
          c ? { dtSec: c.dt / 1000 } : {}, c && c.iou !== null ? { iou: Math.round(c.iou * 1000) / 1000 } : {},
          x && va[x.h.id] ? { verdict: va[x.h.id].verdict } : {}, y && vb[y.h.id] ? { withVerdict: vb[y.h.id].verdict } : {});
        const rows = pairs.map((c) => row("both", ha[c.i], hb[c.j], c))
          .concat(ha.filter((x, i) => !ua.has(i)).map((x) => row("here", x, null, null)))
          .concat(hb.filter((y, j) => !ub.has(j)).map((y) => row("there", null, y, null)));
        const counts = { both: pairs.length, here: ha.length - pairs.length, there: hb.length - pairs.length,
          hereNo: rows.filter((r) => r.kind === "here" && r.verdict === "no").length, thereNo: rows.filter((r) => r.kind === "there" && r.withVerdict === "no").length };
        const commonIso = common.map((c) => [iso(c[0]), iso(c[1])]);
        const commonSec = common.reduce((s, c) => s + (c[1] - c[0]) / 1000, 0);
        const shown = rows.filter((r) => !q.kind || r.kind === q.kind);
        return pageList(q, "archive-pass-compare/" + a.id, shown, (r) => r.at + "/" + (r.hitId || "") + "/" + (r.withHitId || ""), (r) => r,
          { id: a.id, with: b.id, common: commonIso, commonSec, counts });
      }],
      // Ключи доступа к потоку (0.53.0, x-layer video): своих прав у ключа нет — камеры пользователя. Шлюза потоков у встроенного
      // сервера нет: lastUsedAt — из набора, сеансов нет. Отозванный ключ уходит из списка; ключи удалённого пользователя — тоже
      ["GET", "/access/keys", (p, q) => {
        const all = holdsAdmin(db.access, me) || managesUsers(db.access, me);
        const rows = keysLive().filter((k) => (all || k.userId === me) && (q.userId === undefined || k.userId === q.userId));
        return pageList(q, "access/keys", rows, (k) => backRank(db.accessKeys, k), keyView, { total: rows.length, maxPerUser: KEYS_PER_USER });
      }],
      [
        "POST",
        "/access/users/{userId}/keys",
        (p, q, body) => {
          const a = db.access;
          const u = a.users.find((x) => x.id === p.userId);
          if (!u) return notFound("Пользователь");
          if (!holdsAdmin(a, me) && !managesUsers(a, me)) return problem(403, "PERMISSION_DENIED", "Выпускает ключи администратор или человек с правом на права пользователей");
          if (holdsAdmin(a, u.id) && !holdsAdmin(a, me)) return problem(403, "PERMISSION_DENIED", "Ключ администратора выпускает только администратор");
          const name = String(body.name).trim();
          if (!name) return problem(422, "NAME_REQUIRED", "Укажите имя ключа", { field: "name" });
          if ([...name].length > 100) return problem(422, "VALIDATION_FAILED", "Имя ключа — не длиннее 100 знаков", { field: "name", params: { keyword: "maxLength", limit: 100 } });
          const exp = body.expiresAt == null ? null : body.expiresAt;
          if (exp !== null && !(Date.parse(exp) > now())) return problem(422, "VALIDATION_FAILED", "Срок ключа — момент в будущем", { field: "expiresAt" });
          const mine = keysLive().filter((k) => k.userId === u.id);
          if (mine.some((k) => k.name.toLowerCase() === name.toLowerCase())) return problem(409, "NAME_TAKEN", "Ключ с таким именем у пользователя уже есть", { field: "name" });
          if (mine.length >= KEYS_PER_USER) return problem(422, "LIMIT_EXCEEDED", `У пользователя уже ${KEYS_PER_USER} ключей`, { params: { limit: "maxPerUser", max: KEYS_PER_USER } });
          const secret = newSecret();
          const k = { id: newKeyId(), userId: u.id, name, createdAt: iso(now()), createdBy: myLogin(), expiresAt: exp, lastUsedAt: null, secretHash: hashOf(secret).toString(36) };
          db.accessKeys.unshift(k);
          send("entity.changed", { kind: "accessKeys" });
          return { status: 201, body: Object.assign(keyView(k), { secret }) };
        },
      ],
      [
        "DELETE",
        "/access/keys/{keyId}",
        (p) => {
          const a = db.access;
          const k = keysLive().find((x) => x.id === p.keyId);
          if (!k) return notFound("Ключ");
          const own = k.userId === me;
          if (!own && !holdsAdmin(a, me) && !managesUsers(a, me)) return problem(403, "PERMISSION_DENIED", "Чужой ключ отзывает администратор или человек с правом на права пользователей");
          if (!own && holdsAdmin(a, k.userId) && !holdsAdmin(a, me)) return problem(403, "PERMISSION_DENIED", "Ключ администратора отзывает только администратор");
          db.accessKeys = db.accessKeys.filter((x) => x !== k);
          send("entity.changed", { kind: "accessKeys" });
          return { status: 204, body: null };
        },
      ],
      // Ассистент — заглушка с записанными ходами: модели у встроенного сервера нет. Поток — массивом сообщений,
      // клиент отдаёт их по одному, петля пишет строками data:
      ["POST", "/files", (p, q, body, headers) => fileUpload(q, body, headers)],
      ["GET", "/files/{fileId}/link", (p) => fileLink(p.fileId)],
      ["POST", "/assist/turns", (p, q, body) => fileIdsProblem(body.fileIds) || passIdsProblem(body.passIds)
        || { status: 200, body: body.passIds && body.passIds.length ? assistPassesStub(body) : assistStub(body), headers: { "Content-Type": "text/event-stream" } }],
      // Поток встроенного сервера — subscribe(); по HTTP его отдаёт петля (tests/loopback-sw.js) или бэкенд
      ["PUT", "/stream/{clientId}/watch", (p, q, body) => {
        const c = clients.get(p.clientId);
        if (!c || c.elsewhere) return notFound("Поток");
        if (body.ids.length > db.reference.limits.watchMax) return problem(422, "VALIDATION_FAILED", "Больше, чем watchMax", { field: "ids" });
        c.watch = new Set(body.ids);
        return { status: 204, body: null };
      }],
      // Предел watch судится здесь, поток по HTTP перед открытием спрашивает этот маршрут
      ["GET", "/stream", (p, q) => {
        if (String(q.watch || "").split(",").filter(Boolean).length > db.reference.limits.watchMax) return problem(422, "VALIDATION_FAILED", "Больше, чем watchMax", { field: "watch" });
        return problem(404, "NO_ROUTE", "Поток событий встроенного сервера — subscribe()");
      }],

      [
        "POST",
        "/operations",
        (p, q, body) => {
          // Шаг по uid: patch, action, delete, folders, createUnit, move. patch, folders, createUnit проверяются до запуска
          // (unitStepsPreflight): не пройдёт один — отклонена вся операция. Остальное (связь сервера, перенос, удаление,
          // команда) — при выполнении шага: отказ одного объекта не останавливает остальные. Шагов по папкам (folders, patch только с folders) — до
          // selectMax (reference.limits): состав папок за раз, как у групповой правки папок; прочие шаги предела не имеют
          const folderSteps = body.items.filter((r) => r.folders !== undefined || (r.patch && Object.keys(r.patch).length && Object.keys(r.patch).every((k) => k === "folders"))).length;
          if (folderSteps > db.reference.limits.selectMax) return problem(422, "VALIDATION_FAILED", "Шагов по папкам больше, чем selectMax: несколькими операциями", { field: "items" });
          for (const [i, r] of body.items.entries()) {
            const bad = unitStepProblem(r, i);
            if (bad) return bad;
          }
          const targets = [...new Set(body.items.map((r) => r.uid))];
          // Версия нужна шагу, который меняет сам объект (patch, delete, folders, move)
          const needs = new Set(body.items.filter(unitStepNeedsVersion).map((r) => r.uid));
          const missing = targets.find((t) => needs.has(t) && !(t in body.expectedVersions));
          if (missing) return problem(428, "PRECONDITION_REQUIRED", "Для каждого объекта нужна версия, по которой построен план", { params: { targetId: missing } });
          for (const id of targets) {
            if (!(id in body.expectedVersions)) continue;
            const u = store.get(id);
            if (u.version !== body.expectedVersions[id]) return problem(412, "VERSION_MISMATCH", "Объект изменился с момента построения плана", { current: unitView(u), params: { targetId: id } });
          }
          const taken = targets.find(busy);
          if (taken) return problem(409, "BUSY", "Над объектом выполняется другая операция", { params: { targetId: taken } });
          const early = unitStepsPreflight(body.items);
          if (early) return early;
          // Только команды — назад не вернуть: такая операция в стопку отката не попадает
          const commands = body.items.every((r) => r.action !== undefined);
          // Флаг autoRules (с 0.50.0) — у каждого шага: откат, повтор и retry-failed несут его дальше
          const op = startOperation(body.items.map((r) => Object.assign(clone(r), autoOn(q) ? { autoRules: true } : {})), commands ? { noUndo: true } : undefined);
          // wait и все шаги мгновенные: шаги — сразу, ответ — законченная операция (200), опрашивать нечего
          if (body.wait && body.items.every(unitStepInstant)) {
            for (let item = nextStep(op); item; item = nextStep(op)) {
              runAudited(op, item);
              if (item.state === "wait") continue;
              const v = opView(op);
              send("operation.progress", { kind: "operation", entityId: op.id, payload: { item: v.items[item.index], done: v.done, total: v.total } });
            }
            // С 0.62.0: шаг ждёт связи (waitLink) — операция идёт дальше без запроса: 202, как без wait
            if (op.items.some(linkWait)) {
              op.nextAt = Infinity;
              return { status: 202, body: opView(op) };
            }
            finish(op);
            return { status: 200, body: opView(op) };
          }
          return { status: 202, body: opView(op) };
        },
      ],
      ["GET", "/operations", (p, q) => {
        const all = [...ops.values()];
        // Новые сверху: номер с начала списка, новая операция страницы не сдвигает
        return pageList(q, "operations", all, (x) => String(9999999 - all.indexOf(x)).padStart(8, "0"), opView);
      }],
      ["GET", "/operations/{id}", (p) => (opById(p.id) ? { status: 200, body: opView(opById(p.id)) } : notFound("Операция"))],
      [
        "POST",
        "/operations/{id}/pause",
        (p) => {
          const op = opById(p.id);
          if (!op) return notFound("Операция");
          if (op.state !== "running") return problem(409, "BUSY", "Операция не выполняется");
          op.state = "paused";
          return { status: 200, body: opView(op) };
        },
      ],
      [
        "POST",
        "/operations/{id}/resume",
        (p) => {
          const op = opById(p.id);
          if (!op) return notFound("Операция");
          if (op.state !== "paused") return problem(409, "BUSY", "Операция не на паузе");
          op.state = "running";
          op.nextAt = now() + stepMs(op.items.filter((x) => x.state !== "wait").length);
          return { status: 200, body: opView(op) };
        },
      ],
      [
        "POST",
        "/operations/{id}/cancel",
        (p) => {
          const op = opById(p.id);
          if (!op) return notFound("Операция");
          if (op.state === "done") return problem(409, "BUSY", "Операция уже завершена");
          const deniedCancel = foreignOpProblem(op);
          if (deniedCancel) return deniedCancel;
          op.items.forEach((x) => {
            if (x.state === "wait") Object.assign(x, { state: "cancel", code: null });
          });
          finish(op);
          return { status: 200, body: opView(op) };
        },
      ],
      [
        "POST",
        "/operations/{id}/retry-failed",
        (p) => {
          const op = opById(p.id);
          if (!op) return notFound("Операция");
          const failed = op.items.filter((x) => x.state === "fail");
          if (op.state !== "done" || !failed.length) return problem(409, "BUSY", "Повторять нечего: операция не завершена или неудачных шагов нет");
          const deniedRetry = foreignOpProblem(op);
          if (deniedRetry) return deniedRetry;
          // Код скрипта в операции не виден, а повтор исполнил бы его с правом повторившего: чужой шаг со скриптом не повторяют
          if (op.actor !== myLogin() && failed.some(scriptStep)) return problem(403, "PERMISSION_DENIED", "В чужой операции есть шаг со скриптом: такой шаг повторяет только её автор");
          // Повтор и откат — новые операции: занятый другой операцией объект они тоже не трогают
          const lockedRetry = lockedProblem(failed.map((x) => x.targetId));
          if (lockedRetry) return lockedRetry;
          // Шаг повторяется теми же полями запроса; служебные шаги отката (restore, unitRemove…) — отказом. С 0.62.0 и перенос
          // (move с params, waitLink, checkLicense) — только шаг пользователя с одним из новых флагов: перенос без флагов, отката
          // и повтора (сверка expectHere, expectParent) — отказом, как раньше
          const userMove = (r) => r.move !== undefined && (r.waitLink === true || r.checkLicense === true) && !r.expectHere && r.expectParent === undefined && !r.forward;
          const again = (r) => Object.assign({ uid: r.uid, kindAction: r.kindAction, free: r.kindAction !== undefined ? true : undefined, patch: r.patch, action: r.action, params: r.params, delete: r.delete, folders: r.folders, createUnit: r.createUnit, createRule: r.createRule, autoRules: r.autoRules },
            userMove(r) ? { move: r.move, waitLink: r.waitLink, checkLicense: r.checkLicense } : {});
          return { status: 202, body: opView(startOperation(failed.map((x) => stripUndefined(again(x.req))), { retryOf: op.id, noUndo: op.noUndo })) };
        },
      ],
      [
        "POST",
        "/operations/{id}/revert",
        (p) => {
          const op = opById(p.id);
          if (!op) return notFound("Операция");
          const reason = revertReason(op);
          if (reason) return problem(409, "NOT_REVERTIBLE", "Откатить нельзя", { params: { reason } });
          const done = op.items.filter((x) => x.state === "ok");
          // Кроме самих объектов — созданное шагом createUnit: откат его снимет
          const lockedRevert = lockedProblem(done.flatMap((x) => [x.targetId].concat(x.before.unitRemove ? [x.before.unitRemove] : [])).filter((id) => store.has(id)), held);
          if (lockedRevert) return lockedRevert;
          op.reverted = true;
          // Шаги — в обратном порядке. Шаг сверяет значения своих полей с записанными: другое значение — объект
          // меняли после, шаг не выполняется. Удаление со своим смыслом, папки, секреты, адрес и объём тома назад не возвращаются
          const requests = done.slice().reverse().map((x) => stripUndefined(unitUndo(x)));
          return { status: 202, body: opView(startOperation(requests, { revertOf: op.id })) };
        },
      ],
      [
        "POST",
        "/operations/{id}/redo",
        (p) => {
          const op = opById(p.id);
          if (!op) return notFound("Операция");
          const reason = redoReason(op);
          if (reason) return problem(409, "NOT_REVERTIBLE", "Повторить нельзя", { params: { reason } });
          const undo = [...ops.values()].filter((x) => x.revertOf === op.id).pop();
          // Только то, что отмена вернула: её удачные шаги в исходном порядке. Откат снял созданное — заново не создаётся
          const done = undo.items.filter((x) => x.state === "ok").reverse();
          const locked = lockedProblem(done.map((x) => x.targetId).filter((id) => store.has(id)), held);
          if (locked) return locked;
          redoOf(op.actor).pop();
          const requests = done.map((x) => stripUndefined(unitRedo(x)));
          return { status: 202, body: opView(startOperation(requests, { redoOf: op.id })) };
        },
      ],
    ];
    function stripUndefined(o) {
      Object.keys(o).forEach((k) => o[k] === undefined && delete o[k]);
      return o;
    }

    /* ===== Тестовый стенд: только с testSupport, в боевой системе этих операций нет ===== */

    const TEST_ROUTES = [
      [
        "POST",
        "/test/reset",
        (p, q, body) => {
          const base = FIXTURES[body.fixture];
          if (!base) return problem(404, "NOT_FOUND", `Набора ${body.fixture} нет`);
          // Часы останавливаются: время в тестах идёт только по /test/clock
          clock.frozenAt = body.freezeClock === false ? null : realNow() + clock.offset;
          const next = body.fixturePatch ? mergePatch(base, body.fixturePatch) : base;
          // Роль набора — со всеми таблицами прав (не роль ответа GET /access с objectAccessCount): иначе проверка прав упала бы
          const badRole = ((next.access || {}).roles || []).find((r) => ["global", "folderAccess", "objectAccess", "kindAccess"].some((k) => !r || !r[k] || typeof r[k] !== "object"));
          if (badRole) return problem(422, "VALIDATION_FAILED", `Роль ${badRole && badRole.id} в fixturePatch — без global, folderAccess, objectAccess или kindAccess: роль набора, а не ответа GET /access`);
          load(next);
          if (body.actAs) {
            const u = db.access.users.find((x) => x.login === body.actAs);
            if (!u) return problem(404, "NOT_FOUND", `Пользователя ${body.actAs} нет`);
            me = u.id;
          }
          send("test.reset", { payload: {} });
          return { status: 200, body: { fixture: body.fixture, now: iso(now()), frozen: clock.frozenAt != null } };
        },
      ],
      // Описание вида на ходу — как установка или обновление плагина: новый ETag /kinds, kinds.changed в поток. Склад
      // переиндексирует объекты вида (ссылки x-ref могли измениться) — хук onPut реестра
      ["PUT", "/test/kinds/{kind}", (p, q, body) => {
        if (body.kind !== p.kind) return errsProblem([err("VALIDATION_FAILED", "/kind", { keyword: "const", value: p.kind })], "Код вида в теле — не тот, что в пути");
        kinds.put(clone(body));
        // Подписи видов в поиске журнала — заново
        jKindText = null; jHay = new WeakMap();
        send("kinds.changed", { payload: { kinds: [p.kind] } });
        return { status: 200, body: clone(kinds.get(p.kind)) };
      }],
      // Второй экземпляр консоли: поток идёт, а PUT наблюдения попадает туда, где его нет
      ["POST", "/test/stream-elsewhere", () => {
        clients.forEach((c) => (c.elsewhere = true));
        return { status: 204, body: null };
      }],
      // С 0.51.0: сменить пользователя сессии без сброса данных — у каждого пользователя своя стопка отмены
      ["POST", "/test/act-as", (p, q, body) => {
        const u = db.access.users.find((x) => x.login === body.login);
        if (!u) return problem(404, "NOT_FOUND", `Пользователя ${body.login} нет`);
        me = u.id;
        return { status: 200, body: { login: u.login } };
      }],
      // С 0.51.0: прогрев — seconds секунд по часам стенда чтения индекса отвечают 503 с Retry-After и reason: starting
      ["POST", "/test/warmup", (p, q, body) => {
        warmUntil = now() + body.seconds * 1000;
        return { status: 200, body: { until: iso(warmUntil) } };
      }],
      // С 0.65.0 (запрос w2c 110522Z): часть источников не ответила — чтения списка и дерева несут unavailable; объекты стенд не прячет
      ["POST", "/test/partial", (p, q, body) => {
        partialGone = clone(body.unavailable);
        return { status: 204, body: null };
      }],
      [
        "POST",
        "/test/clock",
        (p, q, body) => {
          const ms = body.advanceSec * 1000;
          // Время идёт шагами: всё, что наступило по пути, выполняется в свой момент, а не разом в конце
          const fired = [];
          const target = now() + ms;
          for (let t = now(); ; ) {
            const due = Math.min(target, ...[...ops.values()].filter((o) => o.state === "running").map((o) => o.nextAt), ...formatting.values(), ...[...searches.values()].map((s) => s.nextAt), ...[...syncing.values()].map((s) => s.at), ...db.access.catalogs.filter((c) => syncByPeriod(c) && !syncing.has(c.id) && c.nextSyncAt).map((c) => Date.parse(c.nextSyncAt)), ...applying.values(), ...runDue(), ...schedDue(), ...modeDue(), ...timed.flatMap((h) => h.due(pctx)));
            if (clock.frozenAt != null) clock.frozenAt = Math.max(t, due);
            else clock.offset += Math.max(t, due) - now();
            fired.push(...tick());
            t = now();
            if (t >= target) break;
          }
          return { status: 200, body: { now: iso(now()), fired } };
        },
      ],
      [
        "POST",
        "/test/events",
        (p, q, body) => {
          // Связь с доменом: видно только свой кластер, чужое пропадает из ответов без entity.deleted
          if (body.type === "domain.link") {
            const dm = byId("domains", body.domainId);
            if (!dm) return notFound("Домен");
            dm.online = body.online;
            bump(dm);
            changed("domain", dm);
            send("stream.reset", { payload: {} });
            return { status: 200, body: { applied: true } };
          }
          if (body.type === "journal.event") {
            if (!byId("devices", body.deviceId)) return notFound("Устройство");
            const dev = byId("devices", body.deviceId), at = iso(now()), cameraId = dev.type === "camera" ? dev.id : (Array.isArray(dev.overlays) && dev.overlays.length ? dev.overlays[0].cameraId : dev.cameraId) || dev.parentId;
            const e = Object.assign({ id: uuid("journal"), at, occurredAt: at, category: "info", text: "", deviceId: body.deviceId }, cameraId ? { cameraId } : {}, clone(body.event || {}), { deviceId: body.deviceId });
            journalAdd(e);
            send("journal.event", { entityId: e.deviceId, payload: clone(e) });
            return { status: 200, body: { applied: true } };
          }
          // Встроенное хранилище (vms.edge/1): пропуск, проверка носителя, отказ забора
          if (typeof body.type === "string" && body.type.startsWith("edge.")) {
            const u = store.get(body.deviceId);
            if (!u) return notFound("Объект");
            if (!kinds.profileOf(u.kind, "vms.edge/1")) return problem(422, "NOT_SUPPORTED", `Вид ${u.kind} не реализует vms.edge/1`, { field: "/kind", params: { kind: u.kind, profile: "vms.edge/1" } });
            return hEdge.test(u, body, pctx);
          }
          // Касса передала сырую строку: к последним строкам источника (GET /units/{uid}/pos/raw)
          if (body.type === "pos.raw") {
            const u = store.get(body.deviceId);
            if (!u) return notFound("Объект");
            if (!kinds.profileOf(u.kind, "vms.pos/1")) return problem(422, "NOT_SUPPORTED", `Вид ${u.kind} не реализует vms.pos/1`, { field: "/kind", params: { kind: u.kind, profile: "vms.pos/1" } });
            return hPos.push(legacy.view(u), body, pctx);
          }
          // С 0.62.0: связь сервера (профиль vms.server/1) — Unit.status.link. Связь — состояние, версия не растёт.
          // Шаг move с waitLink, который ждал связи этого объекта, выполняется на следующем такте
          if (body.type === "unit.link") {
            const u = store.get(body.deviceId);
            if (!u) return notFound("Объект");
            // Только сервер: у устройства связь меняет device.signal (причина, встроенное хранилище)
            if (!kinds.profileOf(u.kind, "vms.server/1")) return problem(422, "NOT_SUPPORTED", `Вид ${u.kind} не реализует vms.server/1: связь устройства — device.signal`, { field: "/kind", params: { kind: u.kind, profile: "vms.server/1" } });
            if (typeof body.online !== "boolean") return problem(422, "VALIDATION_FAILED", "Нужно online", { field: "online" });
            const waited = (db.access.failedObjects || []).length;
            (u.status || (u.status = {})).link = body.online ? "online" : "offline";
            send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
            // Права на объекты этого сервера, которые ждали связи, дошли (0.94.0)
            if (failedObjects().length !== waited) send("entity.changed", { kind: "access", version: db.access.version, payload: { status: true } });
            return { status: 200, body: { applied: true } };
          }
          // С 0.85.0: исполнитель сообщил исход работы по шагу (core.work/1): дочерней или корневой, которую запустило правило
          if (body.type === "work.outcome") {
            const u = store.get(body.deviceId);
            if (!u) return notFound("Объект");
            if (!isWork(u) || (!u.parentId && !engine.stepUnit(props(u).kind))) return problem(422, "NOT_SUPPORTED", "Исход сообщают дочерней работе или корневой работе по шагу: вид с core.work/1", { field: "/kind", params: { kind: u.kind, profile: "core.work/1" } });
            if (!Engine.WORK_OUTCOMES.includes(body.outcome)) return problem(422, "VALIDATION_FAILED", "Нужно outcome", { field: "outcome" });
            if (((u.status || {}).observed || {}).state !== "running") return problem(409, "NOT_RUNNABLE", "Работа уже закончена", { params: { reason: { code: "over", params: {} } } });
            workFinish(u.uid, body.outcome);
            return { status: 200, body: { applied: true } };
          }
          if (body.type === "scenario.outcome") {
            if (!byId("domains", body.domainId)) return notFound("Домен");
            db.scenarioStatus = db.scenarioStatus || {};
            (db.scenarioStatus[body.domainId] = db.scenarioStatus[body.domainId] || {})[body.name] = clone(body.status);
            return { status: 200, body: { applied: true } };
          }
          // Событие объекта из описания его вида (UnitKind.events): запускает включённые правила с этим одним событием,
          // уточнение правила (match) — подмножество полей события, сравнение строгое. Шаги-команды объектов выполняются
          // С 0.18.0: deviceId — детектор (профиль vms.detector/1) под камерой: событие поднимает камера, код события — eventId
          // или detectorKind детектора, сервер сам пишет в match поле detector (uid детектора), у other — и template встроенного
          if (body.type === "unit.event") {
            let u = store.get(body.deviceId), eventId = body.eventId;
            if (!u) return notFound("Объект");
            const match = clone(body.match || {});
            // Событие, которое вид детектора объявил сам, остаётся его событием
            if (kinds.profileOf(u.kind, "vms.detector/1") && !((kinds.get(u.kind) || {}).events || []).some((e) => e.id === eventId)) {
              const cam = u.parentId ? store.get(u.parentId) : null;
              if (!cam || !kinds.profileOf(cam.kind, "vms.camera/1")) return problem(422, "VALIDATION_FAILED", "Детектор не под камерой", { field: "deviceId" });
              // С 0.40.0: детектор other с analyticsKind поднимает и события из x-events у analyticsKind вида (vms.detector/1 1.3)
              const own = hDetector.eventsOf(u, pctx);
              if (eventId && eventId !== props(u).detectorKind && !own.includes(eventId)) return problem(422, "VALIDATION_FAILED", `Детектор вида ${props(u).detectorKind} не поднимает событие ${eventId}`, { field: "eventId" });
              eventId = eventId || props(u).detectorKind;
              match.detector = u.uid;
              if (eventId === "other" && props(u).template && !("template" in match)) match.template = props(u).template;
              u = cam;
            }
            const evDecl = ((kinds.get(u.kind) || {}).events || []).find((e) => e.id === eventId);
            if (!evDecl) return problem(422, "VALIDATION_FAILED", `У вида ${u.kind} нет события ${eventId}`, { field: "eventId" });
            // С профиля vms.acs/1 1.5 (пункт F265): событие unit объекта СКУД несёт model объекта и phase (по умолчанию momentary)
            if (kinds.profileOf(u.kind, "vms.acs/1")) hAcs.eventFill(u, eventId, match);
            // С профиля vms.detector/1 1.10 (пробел C22): событие, которое объявил сам вид детектора (det.triggered), сервер пишет
            // в журнал с deviceId детектора: история сработок — GET /journal?deviceId=<uid>&deviceMatch=exact&kind=det.triggered
            if (kinds.profileOf(u.kind, "vms.detector/1")) {
              const at = iso(now()), cam = u.parentId ? store.get(u.parentId) : null;
              const j = { id: uuid("journal"), at, occurredAt: at, category: "info", level: jLevelOfSeverity(evDecl.severity), text: `${(evDecl.label || {}).text || eventId}: ${u.name}`, deviceId: u.uid, source: u.kind, kind: eventId };
              if (cam) j.cameraId = cam.uid;
              if (Object.keys(match).length) j.fields = clone(match);
              journalAdd(j);
              send("journal.event", { entityId: u.uid, payload: clone(j) });
            }
            const ev = { source: "unit", event: eventId, match, deviceId: u.uid, at: iso(now()) };
            const fits = (t) => Object.entries(t.match || {}).every(([k, v]) => k in match && engine.same(v, match[k]));
            db.rules.filter((r) => ruleHears(r, (t) => engine.hears(t, eventId, u.uid) && fits(t)))
              .forEach((r) => fireDo(ruleStart(r, { via: "event", events: [ev], src: [u.uid] })));
            return { status: 200, body: { applied: true } };
          }
          const dev = byId("devices", body.deviceId);
          if (!dev) return notFound("Устройство");
          // Сервер сам находит и теряет записи, когда устройство ответило иначе
          if (body.type === "device.found") {
            if (!body.found) return problem(422, "VALIDATION_FAILED", "Нужно found", { field: "found" });
            const d = legacy.add("devices", Object.assign({ id: uuid("device"), type: body.found.type, parentId: dev.id, domainId: dev.domainId, name: body.found.name, online: true, enabled: true, version: newVersion() }, body.found.channel != null ? { channel: body.found.channel } : {}));
            send("entity.created", { kind: "device", entityId: d.id, version: d.version });
            return { status: 200, body: { applied: true, deviceId: d.id } };
          }
          if (body.type === "device.lost") {
            removeDevice(dev.id);
            return { status: 200, body: { applied: true } };
          }
          // Сигнал входа: начало запускает правила с одним событием io.input, конец останавливает эскалацию с stop: reset
          if (body.type === "io.input") {
            if (!body.value) return problem(422, "VALIDATION_FAILED", "Нужно value", { field: "value" });
            const at = iso(now());
            if (body.value === "active") {
              const ev = { source: "unit", event: "io.input", match: { value: "active" }, deviceId: dev.id, at };
              db.rules.filter((r) => ruleHears(r, (t) => (t.match.value || "active") === "active" && engine.hears(t, "io.input", dev.id)))
                .forEach((r) => ruleStart(r, { via: "event", events: [ev], src: [dev.id] }));
            } else
              ruleRuns.filter((x) => x.pause && x.pause.control.stop === "reset" && x.events.some((e) => e.event === "io.input" && e.deviceId === dev.id)).forEach((x) => {
                const level = x.pause.reached;
                promptsClose(x, "reset");
                runDecide(x, "reset", { level, at });
              });
            return { status: 200, body: { applied: true } };
          }
          if (body.type === "device.parent") {
            dev.parentId = body.parentId || null;
            bump(dev);
            changed("device", dev);
            return { status: 200, body: { applied: true } };
          }
          if (body.type === "device.signal") {
            if (typeof body.online !== "boolean") return problem(422, "VALIDATION_FAILED", "Нужно online", { field: "online" });
            dev.online = body.online;
            if (dev.online) delete dev.fault;
            else dev.fault = body.fault || dev.fault || "conn";
            // Встроенное хранилище живёт в устройстве: связь камеры или регистратора — и его связь
            if (dev.type === "camera" || dev.type === "ipsrv") {
              // Через индекс склада (не обход всех устройств): сигналы идут сотнями. Событий об объекте нет — клиент берёт связь из replication.changed
              const link = dev.online ? "online" : "offline";
              store.byParent(dev.id).filter((x) => x.kind === "storage" && (x.status || {}).link !== link).forEach((x) => {
                (x.status || (x.status = {})).link = link;
                if (x.status.observed) {
                  if (dev.online) delete x.status.observed.fault;
                  else x.status.observed.fault = dev.fault;
                }
              });
            }
          } else {
            if (body.fault) dev.fault = body.fault;
            else delete dev.fault;
          }
          // Связь — состояние, а не настройка: версия не растёт, иначе правка администратора упала бы с 412
          send("entity.changed", { kind: "device", entityId: dev.id, version: dev.version, payload: { status: true } });
          return { status: 200, body: { applied: true } };
        },
      ],
    ];

    /* ----- Заглушка ассистента: разбор — по словам просьбы, чтобы сценарии были предсказуемы. Это не модель, план здесь
       никто не проверяет: у бэкенда проверяет код. Мир — объекты и описания видов: слова просьбы сверяются с подписями вида
       (label, x-label, x-enum-labels), значениями свойств с x-search и подписями команд. Кода под вид нет — незнакомый вид
       понимается по своему описанию. Слова профилей, которых в подписях нет («запись» камеры), — ASSIST_PHRASES.
       «сбой» — error, поля нет в описаниях — refused, значение вне схемы — refused с указателем, не понял — question ----- */
    const ASSIST_STOP = ["камер", "запис", "включ", "выклу", "парол", "секре", "смени", "помен", "измен", "поста", "устан", "задай", "перев", "сдела", "всех", "этаж"];
    // «включи/выключи запись» — режим записи профиля камеры: в подписях схемы этого слова нет («Когда писать»)
    const ASSIST_PHRASES = [
      { re: /выключи\S*\s.*запис|запис\S*.*выключи/, profile: "vms.camera/1", name: "recordMode", value: "none" },
      { re: /(^|[^ы])включи\S*\s.*запис/, profile: "vms.camera/1", name: "recordMode", value: "always" },
    ];
    const assistNorm = (t) => { const s = String(t == null ? "" : t).toLowerCase(); return s.includes("ё") ? s.replace(/ё/g, "е") : s; };
    const assistWords = (t) => assistNorm(t).split(/[^a-zа-я0-9]+/).filter(Boolean);
    const assistText = (t) => (t && typeof t === "object" ? t.text || t.key || "" : String(t || ""));
    // Основа слова без окончания: «камера» → «камер», «ручной» → «ручн»
    const assistStem = (w) => w.replace(/[аеиоуыэюяйь]+$/, "");
    const assistWordHit = (req, lab) => req === lab || (assistStem(lab).length >= 4 && req.startsWith(assistStem(lab)));
    // Подпись в словах просьбы: каждое значимое слово подписи (от min букв) — в каком-то слове просьбы. Ответ — слова
    // просьбы, которые её назвали, или null. Подпись из одного короткого слова («Реле», «Том») — только целым словом
    function assistLabelHit(words, label, min) {
      const all = assistWords(assistText(label));
      const sig = all.filter((w) => w.length >= (min || 3));
      const need = sig.length ? sig : all.length === 1 && !min ? all : [];
      if (!need.length) return null;
      const got = need.map((w) => words.find((r) => assistWordHit(r, w)));
      return got.every(Boolean) ? got : null;
    }
    const assistEat = (rest, words) => words.reduce((s, w) => s.replace(new RegExp(`(^|[^a-zа-я0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[^a-zа-я0-9]|$)`, "g"), "$1 "), rest);
    // Виды по подписи (UnitKind.label): подпись из большего числа слов главнее — «датчик acfa», а не «датчик»
    function assistKindsIn(rest) {
      const words = assistWords(rest);
      const hits = kinds.list().map((k) => ({ k, m: assistLabelHit(words, k.label) })).filter((h) => h.m);
      return hits.filter((h) => !hits.some((o) => o !== h && o.m.length > h.m.length && h.m.every((w) => o.m.includes(w))));
    }
    const assistKindLabel = (kind) => assistText((kinds.get(kind) || {}).label) || kind;
    const assistProps = (kind) => ((kinds.get(kind) || {}).schema || {}).properties || {};
    // Словарь значений x-search видов отбора. Один на набор видов, пока не изменились склад (stamp, а правку
    // на месте выдаёт событие — seqEvent) и описания видов:
    // на xl это миллион значений, и собирать его на каждую реплику — секунды
    let assistValuesMemo = null;
    function assistValuesOf(scope) {
      const key = scope.join(",") + "|" + kinds.etag();
      const m = assistValuesMemo;
      if (m && m.key === key && m.store === store && m.stamp === store.stamp() && m.seq === seqEvent) return m;
      const values = new Map();
      const labelOf = (kind, prop) => assistText((assistProps(kind)[prop] || {})["x-label"]).toLowerCase() || prop;
      // Объекты вида — одним списком на вид, а не на каждое свойство поиска: на xl это миллион записей
      scope.forEach((kind) => { const units = store.byKind(kind); kinds.searchNames(kind).forEach((prop) => units.forEach((u) => {
        [].concat(props(u)[prop]).forEach((v) => {
          if (typeof v !== "string" || v.length < 3) return;
          const n = assistNorm(v);
          if (!values.has(n)) values.set(n, { v, prop, label: labelOf(kind, prop) });
        });
      })); });
      assistValuesMemo = { key, store, stamp: store.stamp(), seq: seqEvent, values };
      return assistValuesMemo;
    }
    const assistByName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.uid < b.uid ? -1 : 1);
    // Команда над объектами: подпись команды вида (UnitKind.actions, кроме ruleOnly) — все её слова в просьбе (по пяти буквам:
    // «поставь» — «Поставить»). Виды, названные в просьбе, сужают выбор
    function assistActionOf(said) {
      const words = assistWords(said);
      const hit = (label) => {
        const sig = assistWords(assistText(label)).filter((w) => w.length >= 4);
        return sig.length && sig.every((w) => words.some((r) => r.slice(0, 5) === w.slice(0, 5)));
      };
      let found = [];
      kinds.list().forEach((k) => (k.actions || []).forEach((a) => !a.ruleOnly && hit(a.label) && found.push({ kind: k.kind, a })));
      const named = new Set(assistKindsIn(said).map((h) => h.k.kind));
      if (named.size) found = found.filter((x) => named.has(x.kind));
      if (!found.length) return null;
      const id = found[0].a.id;
      return { id, label: assistText(found[0].a.label), kinds: found.filter((x) => x.a.id === id).map((x) => x.kind) };
    }
    // AssistFoundFilter → запрос GET /units: kinds → kind, списки — через запятую, флаги — "true"
    function assistUnitsQuery(f) {
      const q = {};
      Object.entries(f).forEach(([k, v]) => (q[k === "kinds" ? "kind" : k] = Array.isArray(v) ? v.join(",") : String(v)));
      return q;
    }

    // Заглушка плана правил: просьбы тестов, а не разбор языка. Настоящий ход — V/10.7: модель, проверка, сверка со словами
    function assistRulesStub(said, context, at) {
      const low = said.toLowerCase();
      const out = [{ type: "progress", at, text: "читаю правила" }];
      const last = (e) => out.concat(Object.assign({ at }, e));
      if (/детектор на время|провер\S* архив/.test(low)) return last({ type: "refused", text: "Такое правило заводится на странице консоли.", context });
      // Вопрос и эскалация составляются как любое новое правило: наблюдающим или выключенным, в наблюдении никого не трогают
      const asks = /спроси/.test(low), escalates = /эскалац/.test(low);
      const rule = db.rules.find((r) => low.includes(r.name.toLowerCase()));
      if (/убери|лимит/.test(low)) {
        if (!rule) return last({ type: "question", text: "Какое правило изменить?", context });
        const limit = (low.match(/лимит\D*(\d+)/) || [])[1];
        const edit = limit ? { ratePerMinute: Number(limit) } : /услови/.test(low) ? { conditions: [] } : /шаг/.test(low) ? { steps: rule.steps.slice(0, -1) } : null;
        if (!edit) return last({ type: "question", text: "Что изменить в правиле?", context });
        return last({ type: "plan", summary: `Правило «${rule.name}»`, context, rules: [{ table: "scenarios", op: "update", id: rule.id, body: edit }] });
      }
      // Расписание просьбы: новое — запись плана с ref, готовое у окна — копия строки в теле
      const copy = (x) => {
        const { id, version, builtin, ...sc } = clone(x);
        return Object.assign(sc, { owner: null });
      };
      const fresh = /новое расписание|новому расписанию/.test(low), windowed = /окно обслуживания/.test(low);
      const shift = () => ({ table: "schedules", op: "create", ref: "shift", body: Object.assign(copy(db.schedules.find((x) => !x.builtin)), { name: "Смена из просьбы" }) });
      const win = (schedule) => ({ table: "windows", op: "create", body: { name: "Окно из просьбы", ruleIds: null, enabled: false, schedule } });
      if (windowed && !/движени/.test(low)) {
        if (fresh) return last({ type: "plan", summary: "Create a window", context, rules: [shift(), win("@shift")] });
        const ready = db.schedules.find((x) => !x.builtin && low.includes(x.name.toLowerCase()));
        if (!ready) return last({ type: "question", text: "По какому расписанию?", context });
        return last({ type: "plan", summary: "Create a window", context, rules: [win(copy(ready))] });
      }
      // Камера — объект профиля vms.camera/1 по имени в просьбе, самое длинное имя
      const cam = [...store.all()].filter((u) => isCamera(u) && low.includes(String(u.name).toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
      if (!/движени/.test(low) && !asks && !escalates) return last({ type: "refused", text: "Не понял, какое правило нужно.", context });
      if (!cam) return last({ type: "question", text: "На какой камере?", context });
      const minutes = (low.match(/(\d+)\s*мин/) || [])[1];
      if (!minutes && !asks && !escalates) return last({ type: "question", text: "Сколько минут писать?", context });
      const target = { include: [{ uid: cam.uid }], exclude: [], gone: [], fromEvent: false };
      const record = { type: "unitAction", action: "record", target, params: { duration: "min", minutes: Number(minutes || 5) } };
      // Кому: роль по имени в просьбе, иначе охрана
      const roles = db.access.roles, guard = roles.find((x) => /^охрана$/i.test(x.name)) || roles[0];
      const role = roles.find((x) => low.includes(x.name.toLowerCase())) || guard, chief = roles.find((x) => /^старший охраны$/i.test(x.name) && x !== role);
      const control = asks
        ? [{ control: "ask", text: `Подтвердить движение: ${cam.name}?`, roleId: role.id, sec: 60, default: "no", yes: [record], no: [] }]
        : escalates
          ? [record, { control: "escalate", levels: [{ roleId: role.id, via: "client", waitMin: 5 }].concat(chief ? [{ roleId: chief.id, via: "client", waitMin: 10 }] : []), stop: "ack" }]
          : [record];
      const r = { name: `${asks ? "Вопрос" : escalates ? "Эскалация" : "Запись"} при движении: ${cam.name}`, start: "event", triggers: [{ source: "unit", kinds: [cam.kind], event: "motion", target, match: {} }], conditions: [], steps: control };
      Object.assign(r, /выключенн/.test(low) ? { enabled: false } : { enabled: true, logOnly: true });
      const rows = [{ table: "scenarios", op: "create", body: r }];
      if (fresh) {
        rows.unshift(shift());
        r.conditions.push({ kind: "time", scheduleId: "@shift" });
        if (windowed) rows.push(win("@shift"));
      }
      return last({ type: "plan", summary: "Create a rule", context, rules: rows });
    }
    // Что за реплика, заглушка решает сама по словам просьбы вместе с прежним context: поля типа в запросе нет.
    // Порядок разбора: слова отбора («покажи») → вопрос о системе → правило → команда → правка. Просьбу научить assistStub
    // проверяет раньше (assistLearnStub): глава нашлась — учебный ответ, нет — этот же разбор, как без обучения. Команда над объектами
    // («поставь контроллеры на охрану») — отбор: выполняет её человек. Подпись команды сравнивается по первым пяти буквам
    // слов, поэтому она перехватывает просьбу, только если разбор правки не узнал в ней свойства: «включи запись» — правка,
    // даже когда у вида есть команда «Включить». Выбранное держит в себе, в событиях его нет
    function assistKindOf(said) {
      const low = said.toLowerCase();
      if (/выгруз|экспорт|кадр с камер/.test(low) && caps().operations.includes("createExport")) return "export";
      if (/дай список|покажи|выведи/.test(low)) return "found";
      if (/сколько|почему|какой|какая|какие/.test(low)) return "explain";
      if (/правил|при движени|эскалац|спроси|окно обслуживания|расписани|услови|детектор на время|провер\S* архив|лимит/.test(low)) return "rules";
      if (assistActionOf(said) && !assistEditOf(said).field.size) return "found";
      return "config";
    }
    // Отбор: условия по словам просьбы — фильтры GET /units (AssistFoundFilter) и то, что фильтром не выражается (папка,
    // значение перечня); отбирает код по объектам — тем же unitFilter, что GET /units, — не модель. Только читает. ids по имени,
    // без повторов, до selectMax. Filter — когда всё выражается фильтром и отобрано больше selectMax или просили команду;
    // есть условие, которое проверяется по объекту (папка, значение перечня), — ids (больше selectMax — первые и truncated),
    // и с командой тоже: тогда action стоит рядом с ids
    function assistFoundStub(said, context, at) {
      let rest = assistNorm(said);
      const eatRe = (re) => {
        const m = rest.match(re);
        if (m) rest = rest.replace(m[0], " ");
        return m;
      };
      // Условие: rank — порядок слов в ответе, f — часть фильтра, test — проверка объекта, если фильтром не выразить
      const conds = [];
      const add = (rank, word, f, test) => conds.push({ rank, word, f, test });
      const action = assistActionOf(said);
      if (action) rest = assistEat(rest, assistWords(action.label).filter((w) => w.length >= 4).flatMap((w) => assistWords(rest).filter((r) => r.slice(0, 5) === w.slice(0, 5))));
      const recOff = eatRe(/без записи|запис\S* выключ\S*|выключенн\S* запис\S*|не пиш\S*/);
      if (recOff) add(1, "запись: нет", { noRecord: true });
      const det = eatRe(/(?:без|нет) детектор\S*(?:\s+([a-zа-я]+))?/);
      if (det) {
        // Вид детектора — по подписи перечня detectorKind видов профиля vms.detector/1
        const codes = det[1] ? kinds.list().filter((k) => kinds.profileOf(k.kind, "vms.detector/1")).flatMap((k) => Object.entries((assistProps(k.kind).detectorKind || {})["x-enum-labels"] || {})).filter(([, l]) => assistLabelHit([det[1]], l)).map(([c]) => c) : [];
        if (codes.length) add(10, `детектор ${det[1]}: нет`, { noDetector: codes[0] });
        else {
          add(10, "детектор: нет", { noDetector: true });
          if (det[1]) rest += ` ${det[1]}`;
        }
      }
      if (eatRe(/без папк\S*|вне папок/)) add(8, "папка: нет", { noFolder: true });
      // Папка и домен — объекты профилей механизма (isFolder, isArea) по имени в просьбе, самое длинное
      const named = (is) => [...store.all()].filter((u) => is(u.kind) && u.name && rest.includes(assistNorm(u.name))).sort((a, b) => b.name.length - a.name.length)[0];
      if (/папк/.test(rest)) {
        const folder = named(isFolder);
        if (folder) {
          add(6, `папка: ${folder.name}`, null, (u) => (u.folders || []).includes(folder.uid));
          rest = rest.replace(assistNorm(folder.name), " ").replace(/\S*папк\S*/g, " ");
        }
      }
      if (/домен/.test(rest)) {
        const domain = named(isArea);
        if (domain) {
          add(7, `домен: ${domain.name}`, { domainId: domain.uid });
          rest = rest.replace(assistNorm(domain.name), " ").replace(/\S*домен\S*/g, " ");
        }
      }
      if (eatRe(/не на связи|без связи|офлайн|оффлайн/)) add(3, "на связи: нет", { status: ["offline"] });
      else if (eatRe(/на связи|онлайн/)) add(3, "на связи: да", { status: ["online"] });
      if (!recOff && eatRe(/выключенн\S*/)) add(2, "включена: нет", { status: ["off"] });
      else if (!recOff && eatRe(/(^|[^ы])включенн\S*/)) add(2, "включена: да", { status: ["run", "nosignal", "license"] });
      const name = eatRe(/(?:имя содержит|с именем|в имени)\s*«?([^»,.]+)»?/);
      if (name && name[1].trim()) add(9, `имя содержит: ${name[1].trim()}`, { q: name[1].trim(), fields: ["name"] });
      // Виды — по подписи вида; команда сама называет свои виды
      const hits = assistKindsIn(rest);
      rest = assistEat(rest, hits.flatMap((h) => h.m));
      const scope = action ? action.kinds : hits.length ? [...new Set(hits.map((h) => h.k.kind))] : kinds.list().map((k) => k.kind);
      if (action || hits.length) add(0, `тип: ${[...new Set(scope.map((k) => assistKindLabel(k).toLowerCase()))].join(", ")}`, { kinds: scope });
      // Значение перечня по подписи (x-enum-labels) у видов отбора: «режим: ручной», «когда писать: всегда»
      const enums = new Map();
      scope.forEach((kind) => Object.entries(assistProps(kind)).forEach(([prop, s]) => {
        const labels = (s && s["x-enum-labels"]) || {};
        Object.entries(labels).forEach(([v, l]) => {
          const m = assistLabelHit(assistWords(rest), l, 4);
          if (!m) return;
          const word = `${assistText(s["x-label"]).toLowerCase() || prop}: ${assistText(l).toLowerCase()}`;
          const e = enums.get(word) || enums.set(word, { tests: [], m }).get(word);
          e.tests.push((u) => u.kind === kind && (Array.isArray(props(u)[prop]) ? props(u)[prop].includes(v) : props(u)[prop] === v));
        });
      }));
      enums.forEach((e, word) => add(4, word, null, (u) => e.tests.some((t) => t(u))));
      enums.forEach((e) => (rest = assistEat(rest, e.m)));
      // Значение свойства с x-search у объектов видов отбора, целым словом: «производитель: Axis», «серийный номер: TU-0001»
      // Кандидаты — куски фразы между границами слов (их десятки), а не весь словарь (на xl значений — миллион); длинные первыми
      const { values } = assistValuesOf(scope);
      const edge = (c) => c === undefined || !/[a-zа-я0-9-]/.test(c);
      const keys = [];
      for (let i = 0; i < rest.length; i++) {
        if (!edge(rest[i - 1])) continue;
        for (let j = i + 3; j <= rest.length; j++) if (edge(rest[j]) && values.has(rest.slice(i, j))) keys.push(rest.slice(i, j));
      }
      [...new Set(keys)].sort((a, b) => b.length - a.length).forEach((key) => {
        const at = new RegExp(`(^|[^a-zа-я0-9-])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[^a-zа-я0-9-]|$)`);
        if (!at.test(rest)) return;
        const x = values.get(key);
        rest = rest.replace(at, "$1 ");
        add(5, `${x.label}: ${x.v}`, { q: x.v, fields: [x.prop] }, null);
      });
      const out = [{ type: "progress", at, text: "отбираю" }];
      if (!conds.length) return out.concat({ type: "question", at, text: "По какому условию отобрать?", context });
      // Фильтр — из частей условий; ключ занят (второе q, второй status) — то условие проверкой объекта
      const filter = {}, tests = [];
      conds.sort((a, b) => a.rank - b.rank);
      conds.forEach((c) => {
        if (c.f && Object.keys(c.f).every((k) => !(k in filter))) Object.assign(filter, c.f);
        else if (c.f) tests.push(c.f.q !== undefined ? (u) => !!matchOf(u, c.f.q, c.f.fields) : (u) => unitStatusHit(u, c.f.status));
        else tests.push(c.test);
      });
      const { hit } = unitFilter(assistUnitsQuery(filter));
      // На xl под отбор попадает до миллиона объектов: сортировка по имени — только когда в ответ идут ids, и только первые
      // selectMax (отбор за один проход), а для ответа фильтром нужно одно число. uid в складе уникальны
      const all = [];
      for (const u of store.all()) if (hit(u) && tests.every((t) => t(u))) all.push(u);
      const max = db.reference.limits.selectMax, total = all.length;
      const conditions = conds.map((c) => c.word);
      const e = { type: "found", at, context, conditions };
      if (!tests.length && (action || total > max)) {
        Object.assign(e, { filter, total });
        e.text = `Отобрано: ${total}.${action ? ` Команда «${action.label}» — над отобранным, из групповой карточки.` : " Листается фильтром."}`;
      } else {
        const first = [];
        for (const u of all) {
          if (first.length === max && assistByName(u, first[max - 1]) >= 0) continue;
          let lo = 0, hi = first.length;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (assistByName(first[mid], u) < 0) lo = mid + 1; else hi = mid; }
          first.splice(lo, 0, u);
          if (first.length > max) first.pop();
        }
        Object.assign(e, { ids: first.map((u) => u.uid), total });
        if (total > max) e.truncated = true;
        e.text = !total ? "Ничего не отобрано." : `Отобрано: ${total}.${total > max ? ` Показаны первые ${max}.` : ""}`;
      }
      if (action) e.action = action.id;
      return out.concat(e);
    }
    /* Просьба научить — «как» и глагол в неопределённой форме («покажи, как создать правило», «как настроить детекторы»):
       answer с learn, ссылками на главы каталога обучения консоли (AssistLearnLink: версия каталога, ID темы и главы). Каталог
       даёт страница (opts.learn — функция, Tour.catalog), у сервера своего нет. Глава — по словам просьбы в названии темы
       и главы и в цели главы, название главы весит вдвое; лучшие, не больше трёх. Учебный ответ — только когда глава нашлась.
       Каталога нет, материал недоступен или глав по словам нет — null: просьбу разбирают как раньше, без обучения
       («как выгрузить видео…» — план выгрузки). Это не модель: настоящий выбор главы — у бэкенда VMS по его каталогу */
    const LEARN_ASK = /(^|[^а-яё])как\s+[а-яё]+(ть|ться|ти|чь)(?![а-яё])/;
    const LEARN_STOP = ["покаж", "научи", "объяс", "пожал", "можно", "нужно", "хочу", "консо", "систе", "через", "чтобы"];
    function assistLearnStub(said, context, at) {
      const out = [{ type: "progress", at, text: "ищу учебную главу" }];
      const last = (e) => out.concat(Object.assign({ at, context }, e));
      if (!LEARN_ASK.test(said.toLowerCase())) return null;
      let cat = null;
      try {
        cat = typeof opts.learn === "function" ? opts.learn() : null;
      } catch (e) {}
      if (!cat || !cat.available || !/^sha256:[0-9a-f]{64}$/.test(cat.version || "") || !(cat.topics || []).length) return null;
      const stem = (t) => assistWords(t).filter((w) => w.length >= 4).map((w) => w.slice(0, 5));
      const want = [...new Set(stem(said).filter((w) => !LEARN_STOP.includes(w)))];
      const hits = (t) => { const have = new Set(stem(t)); return want.filter((w) => have.has(w)).length; };
      const scored = [];
      cat.topics.forEach((tp) => (tp.chapters || []).forEach((ch) => scored.push({ tp, ch, n: hits(tp.title) + 2 * hits(ch.title) + hits(ch.goal) })));
      const best = Math.max(0, ...scored.map((x) => x.n));
      if (!best) return null;
      const top = scored.filter((x) => x.n === best).slice(0, 3);
      return last({ type: "answer", text: `Есть готовый учебный пример: «${top[0].ch.title}». Показ идёт на учебных данных и не меняет систему.`, learn: top.map((x) => ({ catalog: cat.version, topic: x.tp.id, chapter: x.ch.id })) });
    }
    // Вопрос о системе: только чтение, конечное событие answer, плана нет. Виды, названные в просьбе, — по подписи
    function assistExplainStub(said, context, at) {
      const low = said.toLowerCase();
      const count = (kind) => store.byKind(kind).length;
      const named = assistKindsIn(said).map((h) => `, ${assistKindLabel(h.k.kind)}: ${count(h.k.kind)}`);
      const text = /правил/.test(low) ? `Правил: ${db.rules.length}.` : `Объектов: ${store.size()}${[...new Set(named)].join("")}.`;
      return [{ type: "progress", at, text: "читаю систему" }, { type: "answer", at, text, context }];
    }
    // Заказ выгрузки: камеры — объекты профиля vms.camera/1 по словам имени, «кадр» — кадр архива минуту назад, «живой» —
    // кадр сейчас, иначе видео за последние N минут (10 по умолчанию). Камеры заказа — по uid (ExportCamera.uid). Ход ничего
    // не пишет: пароль и супервизора вводит человек в окне
    function assistExportStub(said, context, at) {
      const low = said.toLowerCase(), out = [{ type: "progress", at, text: "читаю камеры" }];
      const last = (e) => out.concat(Object.assign({ at }, e));
      if (/маск|облак/.test(low)) return last({ type: "refused", text: "Маскирования и выгрузки в облако в этой системе нет.", context });
      const words = low.split(/[^а-яёa-z0-9]+/).map((w) => w.slice(0, 5)).filter((w) => w.length >= 4 && !ASSIST_STOP.includes(w) && !["выгру", "экспо", "кадр", "кадра", "минут", "после", "живой", "сейча", "видео", "архив"].includes(w));
      // Имя камеры целиком в просьбе — только такие камеры, иначе — по словам имени
      const all = [...store.all()].filter(isCamera), nameOf = (u) => String(u.name).toLowerCase();
      const named = all.filter((u) => low.includes(nameOf(u)));
      const cams = named.length ? named : all.filter((u) => words.some((w) => nameOf(u).includes(w)));
      if (!cams.length) return last({ type: "question", text: "С каких камер выгрузить?", context });
      const ref = expRef(), fmt = (kind) => (ref.formats.find((f) => f.kind === kind) || {}).id;
      const frame = /кадр/.test(low), live = frame && /живо|сейчас/.test(low);
      const body = { mode: frame ? "frame" : "video", cameras: (frame ? cams.slice(0, 1) : cams.slice(0, ref.limits.maxCameras)).map((u) => ({ uid: u.uid })), format: fmt(frame ? "frame" : "video") };
      if (live) body.source = "live";
      else if (frame) body.at = iso(now() - 60000);
      else {
        const min = Math.max(1, Math.min(Number((low.match(/(\d+)\s*мин/) || [])[1]) || 10, ref.limits.maxTotalSec / 60));
        body.periods = [{ from: iso(now() - min * 60000), to: iso(now()) }];
      }
      out.push({ type: "progress", at, text: "собираю заказ" });
      const names = body.cameras.map((c) => store.get(c.uid).name).join(", ");
      return last({ type: "plan", summary: frame ? `Кадр: ${names}` : `Выгрузка: ${names}`, context, export: body });
    }
    // Разбор правки: что меняется (вид → свойство) и кого. Слова профиля (ASSIST_PHRASES), «включи/выключи» — булево свойство
    // с подписью «Включено…», «смени|поменяй|… <поле> … на <значение>» — свойство по x-label. field пуст — правку не узнали
    function assistEditOf(said) {
      const low = assistNorm(said);
      // «смени … на <значение>»: значение — после последнего «на», в словах кого и что его нет
      const setVerb = /(^|\s)(смени|поменяй|измени|поставь|установи|задай|переведи|сделай)(\s|$)/.test(low);
      // «поменяй маску сети на камерах»: после «на» — вид, а не значение
      const at4 = setVerb ? low.lastIndexOf(" на ") : -1;
      const cut = at4 >= 0 && !assistKindsIn(low.slice(at4 + 4)).length ? at4 : -1;
      const valueText = cut >= 0 ? said.slice(cut + 4).trim() : null;
      let rest = cut >= 0 ? low.slice(0, cut) : low;
      const hits = assistKindsIn(rest);
      rest = assistEat(rest, hits.flatMap((h) => h.m));
      const named = hits.length ? new Set(hits.map((h) => h.k.kind)) : null;
      const inScope = (k) => !named || named.has(k.kind);
      // Поле: вид → имя свойства; value — готовое значение (слова профиля, включи/выключи)
      const field = new Map();
      let value;
      const phrase = ASSIST_PHRASES.find((p) => p.re.test(low));
      if (phrase) {
        kinds.list().filter((k) => inScope(k) && kinds.profileOf(k.kind, phrase.profile) && assistProps(k.kind)[phrase.name]).forEach((k) => field.set(k.kind, phrase.name));
        value = phrase.value;
        rest = rest.replace(/\S*запис\S*/g, " ");
      } else if (setVerb) {
        const words = assistWords(rest);
        const found = [];
        kinds.list().filter(inScope).forEach((k) => Object.entries(assistProps(k.kind)).forEach(([prop, s]) => {
          const m = s && !s.readOnly && s["x-label"] && assistLabelHit(words, s["x-label"]);
          if (m) found.push({ kind: k.kind, prop, m });
        }));
        const most = Math.max(0, ...found.map((x) => x.m.length));
        found.filter((x) => x.m.length === most).forEach((x) => (field.has(x.kind) ? null : field.set(x.kind, x.prop)));
        rest = assistEat(rest, found.flatMap((x) => x.m));
      } else if (/(^|[^ы])включи|выключи/.test(low)) {
        // «включи/выключи» без поля — булево свойство с подписью «Включено…»
        kinds.list().filter(inScope).forEach((k) => {
          const prop = Object.keys(assistProps(k.kind)).find((n) => [].concat(assistProps(k.kind)[n].type || []).includes("boolean") && (assistWords(assistText(assistProps(k.kind)[n]["x-label"]))[0] || "").startsWith("включ"));
          if (prop) field.set(k.kind, prop);
        });
        value = !/выключи/.test(low);
      }
      return { setVerb, valueText, named, field, value, rest };
    }
    // Шаг плана против описания вида — как PATCH /units/{uid}: вид пишется, свойства — схемой в два прохода (contract.js),
    // x-immutable, x-bound-to, x-unique. Смысл профиля (сервер без связи, хранилище записи) — не здесь: его скажет шаг при «Применить»
    function assistPlanErrs(u, patch) {
      const out = kindErrs(u.kind);
      if (out.length || isDocument(u.kind)) return out;
      const errs = kinds.validate(u.kind, patch.properties, { partial: true, old: props(u), secrets: Object.keys(u.secrets || {}) });
      return errs.length ? errs : uniqueErrs(u.kind, u.parentId, Kinds.mergePatch(props(u), patch.properties), u.uid, "");
    }
    // Значение просьбы по схеме свойства: перечень — значение или его подпись (x-enum-labels), да/нет, число, иначе текст.
    // Вне схемы — как есть: план проверяет схема вида
    function assistValueOf(s, text) {
      const t = String(text).trim(), low = assistNorm(t);
      if (s.enum) {
        const raw = s.enum.find((v) => assistNorm(v) === low);
        if (raw !== undefined) return raw;
        const byLabel = Object.entries(s["x-enum-labels"] || {}).find(([, l]) => assistLabelHit(assistWords(t), l));
        return byLabel ? s.enum.find((v) => String(v) === byLabel[0]) : t;
      }
      const types = [].concat(s.type || []);
      if (types.includes("boolean") && /^(да|вкл\S*|true)$/.test(low)) return true;
      if (types.includes("boolean") && /^(нет|выкл\S*|false)$/.test(low)) return false;
      if ((types.includes("integer") || types.includes("number")) && /^-?\d+([.,]\d+)?$/.test(t)) return Number(t.replace(",", "."));
      return t;
    }
    // План настройки: шаги {uid, version, patch} — JSON Merge Patch объекта, как PATCH /units/{uid}; поле — JSON Pointer.
    // Что меняется: слова профиля (ASSIST_PHRASES), «включи/выключи» — свойство с подписью «Включено», «смени <поле> на
    // <значение>» — свойство по x-label. Кого: виды по подписи и имена объектов. Каждый шаг сверен со схемой вида, как PATCH:
    // не подходит — отказ с указателем. Частичных планов нет
    // Проходки в ходе ассистента (0.84.0, П-К7): служба читает их сама. Заглушка отвечает сводкой: что нашёл прогон, что отметил человек
    const PASSES_PER_TURN = 10;
    function passIdsProblem(ids) {
      if (ids === undefined) return null;
      if (ids.length > PASSES_PER_TURN) return problem(422, "VALIDATION_FAILED", `Проходок в ходе больше ${PASSES_PER_TURN}`, { field: "passIds", params: { limit: PASSES_PER_TURN } });
      const miss = ids.find((id) => !passById(id));
      return miss === undefined ? null : problem(422, "VALIDATION_FAILED", "Нет такой проходки", { field: "passIds", params: { id: miss } });
    }
    function assistPassesStub(body) {
      const at = iso(now()), said = `${(body.context || "").replace(/^stub:/, "")} ${body.text}`.trim();
      const lines = body.passIds.map((id) => {
        const ps = passById(id), c = ps.counts || {}, hours = Math.round((ps.coveredSec / 3600) * 10) / 10;
        if (ps.source === "scan") return `Прогон ${ps.name || ps.id}: ${c.hits || 0} сработок за ${hours} ч просмотра.`;
        const base = passById(ps.basedOn), judged = (c.yes || 0) + (c.no || 0);
        const perDay = base && judged && base.coveredSec ? Math.round(((c.no || 0) / judged) * (base.counts.hits || 0) / base.coveredSec * 86400) : null;
        return `Разметка ${ps.name || ps.id}: да ${c.yes || 0}, нет ${c.no || 0}, пропущено детектором ${c.missed || 0}` + (perDay === null ? "." : `; ложных в сутки около ${perDay}.`);
      });
      return [{ type: "progress", at, text: "читаю проходки" }, { type: "answer", at, text: lines.join(" "), context: `stub:${said}` }];
    }
    function assistStub(body) {
      const said = `${(body.context || "").replace(/^stub:/, "")} ${body.text}`.trim();
      const learn = assistLearnStub(said, `stub:${said}`, iso(now()));
      if (learn) return learn;
      const kind = assistKindOf(said);
      if (kind === "rules") return assistRulesStub(said, `stub:${said}`, iso(now()));
      if (kind === "explain") return assistExplainStub(said, `stub:${said}`, iso(now()));
      if (kind === "found") return assistFoundStub(said, `stub:${said}`, iso(now()));
      if (kind === "export") return assistExportStub(said, `stub:${said}`, iso(now()));
      const low = assistNorm(said);
      const context = `stub:${said}`;
      const at = iso(now());
      const out = [{ type: "progress", at, text: "читаю объекты" }];
      const last = (e) => out.concat(Object.assign({ at }, e));
      if (/сбой/.test(low)) return last({ type: "error", code: "UPSTREAM_UNAVAILABLE", message: "модель не отвечает" });
      const { setVerb, valueText, named, field, value, rest } = assistEditOf(said);
      if (setVerb && !field.size) return last({ type: "refused", text: "Такого поля нет в описании видов.", context });
      if (setVerb && !valueText) return last({ type: "question", text: "Какое значение поставить?", context });
      if (!field.size) return last({ type: "question", text: "Что изменить?", context });
      // Кого: объекты видов поля по словам имени; слов нет, но виды названы — все объекты этих видов
      const words = assistWords(rest).map((w) => w.slice(0, 5)).filter((w) => w.length >= 4 && !ASSIST_STOP.includes(w));
      if (!words.length && !named) return last({ type: "question", text: "На каких объектах?", context });
      const units = [...field.keys()].flatMap((k) => store.byKind(k)).filter((u) => !words.length || words.some((w) => assistNorm(u.name).includes(w))).sort(assistByName);
      // Значение — по схеме свойства вида; секрет — номер из полей ассистента, значение в пояснение не идёт
      const secretNo = valueText ? (assistNorm(valueText).match(/^секрет\D*(\d+)/) || [])[1] : null;
      const items = [];
      for (const u of units) {
        const prop = field.get(u.kind), s = assistProps(u.kind)[prop] || {};
        let v = value;
        if (s.writeOnly) {
          v = secretNo ? (body.secrets || [])[Number(secretNo) - 1] : undefined;
          if (v === undefined) return last({ type: "question", text: "Какой секрет поставить?", context });
        } else if (v === undefined) v = assistValueOf(s, valueText);
        // Значение этому пользователю не отдают — в план не идёт: план показал бы «было», а править его он не может
        if (unseen(u, prop)) continue;
        // Частичных правок и пустых строк в плане нет: объект, где значение уже такое, в план не идёт
        if (!s.writeOnly && JSON.stringify(props(u)[prop]) === JSON.stringify(v)) continue;
        const patch = { properties: { [prop]: v } };
        const errs = assistPlanErrs(u, patch);
        if (errs.length) {
          const shown = s.writeOnly ? `секрет № ${secretNo}` : JSON.stringify(v);
          return last({ type: "refused", text: `${shown} не подходит под описание вида «${assistKindLabel(u.kind)}» (${errs[0].field}).`, context, field: errs[0].field });
        }
        const change = { field: `/properties/${esc(prop)}`, after: s.writeOnly ? `новый (секрет № ${secretNo})` : v, why: "просьба" };
        if (!s.writeOnly) change.before = props(u)[prop] === undefined ? null : clone(props(u)[prop]);
        items.push({ uid: u.uid, version: u.version, patch, name: u.name, changes: [Object.assign({ field: change.field }, "before" in change ? { before: change.before } : {}, { after: change.after, why: change.why })] });
      }
      if (!items.length) return last({ type: "question", text: "На каких объектах?", context });
      out.push({ type: "progress", at, text: "проверяю план" });
      const per = new Map();
      items.forEach((x) => {
        const k = store.get(x.uid).kind;
        const l = kinds.profileOf(k, "vms.camera/1") ? "Камеры" : assistKindLabel(k);
        per.set(l, (per.get(l) || 0) + 1);
      });
      // Итог плана — как у базы: у камер «Камеры: N» (во множественном числе); у видов, которых в базе нет, — подпись вида
      return last({ type: "plan", summary: [...per].map(([l, n]) => `${l}: ${n}`).join(", "), context, items });
    }

    const compile = (list, test) =>
      list.map(([method, template, fn]) => {
        const names = [];
        const re = new RegExp(`^${template.replace(/\{(\w+)\}/g, (m, name) => (names.push(name), "([^/]+)"))}$`);
        return { method, template, re, names, fn, test };
      });
    const compiled = compile(ROUTES, false).concat(compile(TEST_ROUTES, true));

    function handle(method, url, body, headers) {
      mineNow = null;
      const [path, query = ""] = String(url).split("?");
      const q = {};
      new URLSearchParams(query).forEach((v, k) => (q[k] = v));
      const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
      const fits = compiled.filter((r) => r.method === method && r.re.test(path)).sort((a, b) => a.names.length - b.names.length);
      const route = fits[0];
      if (!route) return problem(404, "NO_ROUTE", `${method} ${path}: такой операции нет`);
      if (route.test && !testSupport) return problem(404, "TEST_SUPPORT_OFF", "Служебные операции тестового стенда выключены");
      const operationId = OPERATION[`${method} ${shape(route.template)}`];
      if (!route.test && operationId && !caps().operations.includes(operationId)) return problem(404, "NO_ROUTE", `${method} ${path}: система этого не поддерживает (${operationId} нет в capabilities)`);
      // После выхода (DELETE /session, 0.100.0) сессии нет: отвечают только пути входа
      if (signedOut && !route.test && !SIGNIN_PUBLIC.has(operationId)) return problem(401, "UNAUTHORIZED", "Сессии нет: войдите снова");
      const m = path.match(route.re);
      const params = {};
      route.names.forEach((name, i) => (params[name] = decodeURIComponent(m[i + 1])));
      // Тело — по контракту: что не подходит под схему, сервер не выполняет
      if (SPEC && method !== "GET" && window.ConsolemContract) {
        const errs = window.ConsolemContract.requestProblems(SPEC, method, path, body);
        if (errs.length) {
          let field = (errs[0].match(/^body\.?([^:\s[]*)/) || [])[1] || undefined;
          // На путях ядра field — JSON Pointer в теле запроса
          if (/^\/(units|kinds|test\/kinds|exports)(\/|$)/.test(path)) field = "/" + ((errs[0].match(/^body\.?([^:\s]*)/) || [])[1] || "").replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean).join("/");
          return problem(422, "VALIDATION_FAILED", errs.slice(0, 3).join("; "), field ? { field } : {});
        }
      }
      // Перед запросом — всё, что уже наступило по времени: шаги операций не ждут следующего такта
      if (!route.test) tick();
      // Тело команды объекта помнится отпечатком: в params бывает секрет, который сервер не хранит (токен cloud.bind)
      const keptBody = (b) => (operationId === "runUnitAction" ? hashOf(JSON.stringify(sorted(b))) : clone(b));
      const key = method === "POST" && body && body.idempotencyKey ? `${method} ${path} ${body.idempotencyKey}` : null;
      answered.forEach((a, k) => now() - a.at >= IDEMPOTENCY_MS && answered.delete(k));
      // С 0.51.0: тот же ключ с другим телом — 422 на ключ, ничего не выполняется. Тело — целиком, порядок ключей не важен
      if (key && answered.has(key)) {
        const was = answered.get(key);
        return sameJson(was.body, keptBody(body)) ? clone(was.res) : problem(422, "VALIDATION_FAILED", "Этот idempotencyKey уже пришёл с другим телом запроса", { field: "/idempotencyKey" });
      }
      // Прогрев стенда (POST /test/warmup, с 0.51.0): чтения индекса отвечают 503 с Retry-After, как бэкенд, который запускается
      if (!route.test && method === "GET" && warmUntil > now() && WARM_READS.has(operationId)) {
        const sec = Math.max(1, Math.ceil((warmUntil - now()) / 1000));
        return Object.assign(problem(503, "UPSTREAM_UNAVAILABLE", "Бэкенд запускается: индекс ещё не готов", { params: { reason: "starting", retryAfter: sec } }), { headers: { "Retry-After": String(sec) } });
      }
      const audited = !route.test && method !== "GET" && !!operationId && !AUDIT_SKIP.has(operationId);
      if (!route.test) {
        reqActor = (db.access.users.find((u) => u.id === me) || {}).login || null;
        // Адрес клиента: стенд за прокси берёт последний адрес X-Forwarded-For — его дописал ближайший прокси, а не клиент
        reqIp = (h["x-forwarded-for"] || "").split(",").pop().trim() || h["x-real-ip"] || "127.0.0.1";
      }
      const before = audited && method !== "POST" ? auditSnap(path) : null;
      // Аудит по объектам (0.104.0): id записи о запросе известен заранее — записи по объектам ссылаются на неё и стоят под ней
      const ctx = audited && audOn() ? audNew({ id: uuid("journal"), actor: reqActor, ip: reqIp, role: audRole(me), access: AUD_ACCESS.has(operationId) ? audAccess() : null,
        catalogPasswords: new Set(operationId === "applyAccess" && !(body || {}).dryRun ? ((body || {}).changes || []).filter((c) => c.kind === "catalog" && c.value && c.value.password != null).map((c) => c.id) : []) }) : null;
      aud = ctx;
      if (ctx && params.uid) audTouch(store.get(params.uid));
      coreMode = /^\/units(\/|$)/.test(path);
      let res;
      try {
        res = route.fn(params, q, body || {}, h);
        // Запись аудита не ломает запрос: сбой здесь — ошибка сервера, а не отказ операции
        if (ctx && res.status < 300) try { audFlush(ctx); } catch (e) { console.error("аудит:", e); }
        if (audited && res.status < 300) try { auditAdd(operationId, method, path, params, body, res, before, method === "PUT" || method === "PATCH" ? auditSnap(path) : null, ctx); } catch (e) { console.error("аудит:", e); }
      } finally {
        aud = null;
        coreMode = false;
        reqActor = null;
        reqIp = null;
      }
      if (!route.test && res.status === 200 && partialGone.length && PARTIAL_READS.has(operationId) && res.body) res.body = Object.assign({}, res.body, { unavailable: clone(partialGone) });
      if (!route.test && res.status === 200 && partialGone.length && operationId === "exportJournal")
        res.headers = Object.assign({}, res.headers, { "X-Unavailable": partialGone.map((x) => `${x.what}:${x.id}`).join(", ") });
      const out = { status: res.status, body: res.body === undefined ? null : res.body, headers: res.headers || {} };
      if (key && res.status < 300) answered.set(key, { at: now(), res: clone(out), body: keptBody(body) });
      return out;
    }

    load(FIXTURE);
    if (opts.autoTick !== false) setInterval(tick, 40);

    return {
      handle,
      subscribe,
      routes: compiled.map((r) => `${r.method} ${r.template}`),
    };
  }

  window.ConsolemServer = { create, legacyFixture };
})();
