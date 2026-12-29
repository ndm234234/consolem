/* Хуки профилей встроенного сервера (api/server.js): смысл известных видов, которого нет в описании вида (UnitKind).
   Описание вида говорит, какие у объекта свойства, родители и команды; хук профиля — что при этом происходит: проверки сверх
   схемы, умолчания нового объекта, удаление со своим каскадом, сервер-исполнитель шага, команды с поведением.
   Смысл перенесён сюда из старых путей (/domains, /servers, /devices, /folders, /archives, /volumes; сняты, остались пути
   ядра /units…). Коды и тексты ошибок — прежние, field — имя поля записи (name, ip, disk, moveTo…): пути ядра переводят его
   в указатель (/name, /properties/disk, /params/targets).

   ConsolemProfiles.HOOKS[профиль] — хук получает ctx сервера: {units, kinds, db, problem, send, now} и общие помощники
   моста записей (byId, legacy, bump, changed, lockedProblem, isAdmin…; состав — у pctx в server.js). Интерфейс плана:
   - view(unit, ctx) → unit — вычисляемое в ответе (status.observed): unit — копия для ответа, её можно дополнять;
   - beforeCreate(unit, parent, ctx) → Problem|null — новый объект, ещё не на складе: проверка и умолчания (хук дополняет
     unit). parent — объект склада, null — корень, { fresh, kind, parentId, domainId } — родитель из той же строки POST /units;
   - beforeSet(unit, patch, whole, ctx) → Problem|null — правка (UnitPatch, копия: имя хук может привести к виду записи);
   - afterSet(unit, before, ctx) — после правки (before — обратная правка) и после создания (before — null);
   - dependents(unit, ctx) → {remove, detach} — что ещё затрагивает удаление: проверка занятости групповой операцией;
   - executor(unit, ctx) → uid сервера, который применяет изменение: сервер без связи — шаг операции SERVER_OFFLINE;
   - unitSchema(unit, schema, ctx) → schema — схема объекта (GET /units/{uid}/schema) у вида со schemaPerUnit после того, как условия
     решены по свойствам объекта: хук убирает или меняет то, что зависит от других объектов (у детектора — от системы сервера);
   - actions[id](unit, params, ctx) → {result} | {operation: {until}} | Problem — команда с поведением; operation — долгая:
     идёт до момента until по часам сервера.
   Сверх интерфейса плана:
   - beforeDelete(unit, params, ctx) → Problem|null, remove(unit, params, ctx) → {record} — своё удаление вместо каскада ядра
     (params.moveTo — у домена). record: true — в стопке отката шаг, который назад не вернуть (как у DELETE старых путей);
   - afterMove(unit, was, ctx) — после переноса ядром: вид доводит связанные объекты (микрофон уносит запись звука камеры);
   - beforeMove(unit, parentId, params, ctx) → Problem|null, move(unit, parentId, params, ctx) → unit — свой перенос: сервер
     принимают в домен (parentId — домен) и исключают (null, params.domainId — в другой домен); ответ — объект после переноса
     (камера w2c — новая запись); moveBack(unit, ctx) → {parentId, params} — как вернуть объект туда, где он сейчас: откат переноса;
     beforeMove без move — условие к переносу ядра (возможность move вида; родитель, цикл и домен проверяет ядро): папка;
   - actions[id] с scope kind (POST /kinds/{kind}/actions/{id}) зовутся без объекта: unit — черновик {uid: null, kind};
   - fixed — свойства, правку которых откат не возвращает;
   - treeHasChildren(unit, ctx) → true | undefined — стрелка узла дерева: true — у узла «может быть» дети (камера-кластер),
     undefined — решает движок раскладок по детям;
   - ruleCondition(kind, unit, cond, ctx) → {code} | null | undefined (с 0.31.0) — условие правила kind на объекте: null —
     выполнено, {code} — нет и почему (код строки cond.devices), undefined — условие не этого профиля. ruleCheck(what, unit,
     check, ctx) → boolean | undefined — шаг check правила: прошла проверка или нет, undefined — проверка не этого профиля.
     unit — запись движка правил (api/rule-engine.js, recOf): свойства и status.observed полями, id, type — вид; ctx — {units};
   - ruleSingle(code, kind) → true | undefined (профиль vms.acs/1 1.5) — объекты вида kind цель-область не раскрывает для события
     или действия code, если kinds триггера не состоят только из таких видов: такой объект — цель правила по uid;
   - ruleStep(action, unit, step, ctx) → {code, params} | null | undefined (профиль vms.acs/1 1.5) — объект отклонит шаг-команду
     правила: причина кодом (шаг fail), null — выполнит, undefined — шаг не этого профиля. ruleCovers(event, unit, {id, kinds},
     ctx) → boolean | undefined — цель-объект unit слышит событие event объекта id под собой (виды события — kinds), undefined —
     как раньше: только сам объект. ruleEventName(event, unit, match, ctx) → строка | undefined (профиль vms.acs/1 1.6) — как назвать
     событие в тексте записи правила в журнал, undefined — код события;
   - ownCommand(unit, id, ctx) → {desc, run} | null (профиль vms.acs/1 1.9) — команда, которую объект называет своей
     (properties.operations), а вид не описал: desc — описание, как в UnitKind.actions, run — как actions[id];
   - KINDS[код вида] (не профиль) — хук вида стенда без профиля (демо-плагин набора): тот же интерфейс, сервер зовёт его после
     хуков профилей вида. Хуки профилей главнее: сервер берёт первый хук с нужной функцией или командой (actions[id] или
     actions["*"]), KINDS только добавляет то, чего у профилей вида нет. Так встроенный сервер изображает поведение плагина
     (команда discover шлюза demo_gateway);
   - workState(unit, was, ctx) (профиль agent.work/1) — у работы core.work/1 сменилось status.observed.state (was — прежнее);
   - RULE_ACTIONS (не хук: список рядом с HOOKS) — действия профилей без объекта для движка правил: {source, action, fields —
     обязательные поля, tpl? — поля-шаблоны}. Проверки шага check система объявляет в reference.ruleChecks (обязательно с 0.32.0);
   - остальное в хуке — общий код старого и нового пути (nameProblem, assign, check, format…). */
(() => {
  const GB = 1024 ** 3;
  const TB = 1024 ** 4;
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const props = (u) => u.properties || (u.properties = {});
  const statusOf = (u) => u.status || (u.status = {});
  const observedOf = (u) => {
    const s = statusOf(u);
    return s.observed || (s.observed = {});
  };
  // UnitPatch → поля записи старого пути: у этих видов свойства и есть поля записи, имя — рядом
  const flat = (patch) => Object.assign({}, (patch && patch.properties) || {}, patch && patch.name !== undefined ? { name: patch.name } : {});
  const trimmed = (v) => String(v == null ? "" : v).trim();
  const isProblem = (r) => !!r && typeof r.status === "number" && !!r.body;

  /* ===== core.domain/1 — область системы (домен) ===== */

  function domainNameProblem(name, exceptId, ctx) {
    const v = trimmed(name);
    if (!v) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя домена", { field: "name" });
    if (ctx.db.domains.some((d) => d.id !== exceptId && d.name.trim().toLowerCase() === v.toLowerCase())) return ctx.problem(409, "NAME_TAKEN", "Домен с таким именем уже есть", { field: "name" });
    return null;
  }
  // Итог круга по камерам домена: числа не пересекаются, выключенные вне total; отстаёт на круг (VIEW_ROUND_MS).
  // Круг — один проход по устройствам на все домены сразу (Map домен → итог): на стенде xl четыре домена по 250 000 камер,
  // проход на каждый был бы четырьмя проходами по миллиону. Итог, которому круг ещё не вышел, проход не трогает: число
  // и время у каждого домена — как при подсчёте поодиночке
  function domainSummary(id, ctx) {
    const db = ctx.db;
    if (db.stand.summaryOff) return null;
    const all = ctx.state.summaries || (ctx.state.summaries = new Map());
    const t = ctx.now(), fresh = (s) => !!s && t - Date.parse(s.at) < ctx.VIEW_ROUND_MS;
    if (fresh(all.get(id))) return all.get(id);
    const at = ctx.iso(t), next = new Map();
    db.domains.map((d) => d.id).concat(id).forEach((x) => !fresh(all.get(x)) && next.set(x, { total: 0, offline: 0, silent: 0, at }));
    db.devices.forEach((d) => {
      const s = next.get(d.domainId);
      if (!s || d.type !== "camera" || d.enabled === false) return;
      s.total++;
      // Встроенный сервер фаз не знает: связь есть у всех, кто online; поток упал — fault drv
      if (d.online === false && d.fault === "drv") s.silent++;
      else if (d.online === false || d.licenseExceeded) s.offline++;
    });
    next.forEach((s, x) => {
      if (db.stand.unread) s.unread = db.stand.unread;
      all.set(x, s);
    });
    return all.get(id);
  }
  // Удалить домен: не последний; непустой — только с moveTo (другой домен); над содержимым не идёт операция
  function domainDeleteProblem(u, params, ctx) {
    const db = ctx.db;
    if (db.domains.length < 2) return ctx.problem(409, "LAST_DOMAIN", "Последний домен удалить нельзя");
    // Содержимое домена — все объекты склада с его domainId, в том числе незнакомых видов (сам домен — корень, без domainId)
    const busyWith = ctx.units.byDomain(u.uid).some((x) => x.uid !== u.uid);
    const to = params.moveTo ? ctx.byId("domains", params.moveTo) : null;
    if (busyWith && (!to || to.id === u.uid)) return ctx.problem(422, "DOMAIN_NOT_EMPTY", "Укажите домен, куда перенести содержимое", { field: "moveTo" });
    const inside = (r) => r.domainId === u.uid;
    return ctx.lockedProblem([db.servers, db.devices, db.archives].flatMap((t) => t.filter(inside).map((r) => r.id)));
  }
  // Ничего не пропадает: серверы становятся нераспределёнными в домене moveTo, папки, устройства и сетевые хранилища
  // меняют домен, найденное поиском переходит туда же
  function domainRemove(u, params, ctx) {
    const db = ctx.db;
    const d = ctx.legacy.view(u);
    const inside = (r) => r.domainId === d.id;
    const to = params.moveTo ? ctx.byId("domains", params.moveTo) : null;
    const move = (table, kind, extra) =>
      db[table].filter(inside).forEach((r) => {
        // Содержимое домена — одной записью об удалении домена, а исключение сервера — своей
        if (kind === "server") ctx.auditTouch(ctx.units.get(r.id));
        Object.assign(r, { domainId: to.id }, extra || {});
        ctx.bump(r);
        ctx.changed(kind, r);
      });
    if (to) {
      move("servers", "server", { allocated: false });
      move("folders", "folder");
      move("devices", "device");
      move("archives", "archive");
      // Остальное склада — объекты незнакомых видов и их потомки — тоже в домен moveTo
      ctx.units.byDomain(d.id).filter((x) => x.uid !== d.id).forEach((x) => {
        x.domainId = to.id;
        ctx.units.reindex(x.uid);
      });
      const from = db.discovery.find((x) => x.domainId === d.id);
      if (from) {
        const into = db.discovery.find((x) => x.domainId === to.id);
        if (into) into.candidateIds = into.candidateIds.concat(from.candidateIds.filter((c) => !into.candidateIds.includes(c)));
        else from.domainId = to.id;
      }
      db.network.forEach((c) => (c.domainIds = [...new Set(c.domainIds.map((x) => (x === d.id ? to.id : x)))]));
    }
    db.discovery = db.discovery.filter((x) => x.domainId !== d.id);
    db.domains = db.domains.filter((x) => x !== d);
    ctx.send("entity.deleted", { kind: "domain", entityId: d.id });
    return { record: false };
  }

  const domain = {
    nameProblem: domainNameProblem,
    summary: domainSummary,
    view(out, ctx) {
      // Итог круга по камерам — поле профиля vms.camera/1 (AreaStateSummary, 0.35.0): система без вида камер его не отдаёт
      const s = ctx.kinds.list().some((k) => ctx.kinds.profileOf(k.kind, "vms.camera/1")) ? domainSummary(out.uid, ctx) : null;
      if (s) {
        out.status = Object.assign({}, out.status);
        out.status.observed = Object.assign({}, out.status.observed, { stateSummary: clone(s) });
      }
      return out;
    },
    beforeCreate(u, parent, ctx) {
      const bad = domainNameProblem(u.name, null, ctx);
      if (bad) return bad;
      u.name = trimmed(u.name);
      u.parentId = null;
      u.domainId = null;
      statusOf(u).link = "online";
      return null;
    },
    beforeSet(u, patch, whole, ctx) {
      if (patch.name === undefined) return null;
      const bad = domainNameProblem(patch.name, u.uid, ctx);
      if (!bad) patch.name = trimmed(patch.name);
      return bad;
    },
    beforeDelete: domainDeleteProblem,
    remove: domainRemove,
  };

  /* ===== vms.server/1 — сервер ===== */

  // Найденный опросом сервер сообщает о себе имя, нагрузку и диски; встроенный сервер их придумывает
  const SERVER_DISKS = [["C:", 256 * GB, true], ["D:", 4 * TB], ["E:", 6 * TB], ["F:", 8 * TB], ["G:", 12 * TB]];
  function serverCreate(u, parent, ctx) {
    const p = props(u);
    const ip = trimmed(p.ip);
    if (!/^[\w.-]+$/.test(ip)) return ctx.problem(422, "INVALID_IP", "Неверный адрес", { field: "ip" });
    if (ctx.db.servers.some((s) => s.ip.toLowerCase() === ip.toLowerCase() && s.port === p.port)) return ctx.problem(409, "ADDRESS_TAKEN", "Сервер с таким адресом уже есть", { field: "ip" });
    if (u.name === undefined) u.name = `Сервер — ${ip}`;
    Object.assign(p, { ip, role: p.role || "node", allocated: false });
    Object.assign(observedOf(u), { class: "server", telemetry: { cpu: 5, ram: 18, net: 2, disk: 0 }, gpu: null,
      disks: SERVER_DISKS.map(([disk, sizeBytes, system]) => ({ disk, sizeBytes, system: !!system })) });
    statusOf(u).link = "online";
    return null;
  }
  // Опрос адресов: отвечает ли адрес — у встроенного сервера по хешу адреса, так же, как в макете на константах
  function probe(targets, ctx) {
    // Предел адресов — число стенда (stand.ipScanMax, с 0.30.0 его отдаёт Discovery.ipScanMax)
    const max = ctx.db.stand.ipScanMax;
    if (targets.length > max) return ctx.problem(422, "IP_RANGE_TOO_LARGE", `За раз — не больше ${max} адресов`, { params: { max } });
    const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
    const items = targets.map(({ ip, port }) => {
      const s = ctx.db.servers.find((x) => x.ip.toLowerCase() === ip.toLowerCase() && x.port === port);
      if (s) return { ip, port, status: s.allocated ? "in-domain" : "found", serverId: s.id, domainId: s.allocated ? s.domainId : null };
      return { ip, port, status: hash(`${ip}:${port}`) % 3 === 0 ? "dead" : "found", serverId: null, domainId: null };
    });
    return { result: { items } };
  }
  // Приём в домен и исключение — x {domainId, allocated, fingerprint}: код отказа или null. Версию и занятость сверяет
  // тот, кто зовёт (у строки /servers/assign — своя версия, у переноса ядра — If-Match или expectedVersions)
  function assignCode(s, x, ctx) {
    if (x.allocated && !s.allocated && s.fingerprint && x.fingerprint !== s.fingerprint) return "FINGERPRINT_MISMATCH";
    if (!ctx.byId("domains", x.domainId)) return "NOT_FOUND";
    return null;
  }
  // Применить приём или исключение. Добавленный встаёт в конец списка — там, где его и ждут увидеть. Камера w2c: после
  // приёма записи сервера нет, это запись camera. Ответ: запись сервера, какой она стала, и камера, если появилась
  function assign(s, x, ctx) {
    const db = ctx.db;
    if (s.domainId !== x.domainId || s.allocated !== x.allocated) {
      // Исключение и перенос в другой домен удаляют то, что создали на сервере (ownConfig, профиль 1.2): числа — 0, откат их не возвращает
      if (s.allocated && (!x.allocated || x.domainId !== s.domainId) && s.ownConfig) s.ownConfig = Object.fromEntries(Object.keys(s.ownConfig).map((k) => [k, 0]));
      Object.assign(s, { domainId: x.domainId, allocated: x.allocated });
      ctx.bump(s);
      db.servers = db.servers.filter((r) => r !== s).concat(s);
      ctx.changed("server", s);
    }
    const server = clone(s);
    let camera = null;
    if (s.class === "camera" && s.allocated) {
      db.servers = db.servers.filter((r) => r !== s);
      ctx.send("entity.deleted", { kind: "server", entityId: s.id });
      camera = ctx.legacy.add("devices", { id: ctx.uuid("device"), type: "camera", parentId: null, domainId: s.domainId, name: s.name, online: s.online !== false, enabled: true, direct: false, writableFields: ["name", "enabled", "labels"], version: ctx.newVersion() });
      ctx.send("entity.created", { kind: "device", entityId: camera.id, version: camera.version });
      ctx.auditBecame(s.id, camera.id);
    }
    return { server, camera };
  }
  // Перенос ядра → приём: родитель — домен приёма (распределён), null — исключить: в свой домен или в params.domainId
  const assignOf = (u, parentId, params) => ({ domainId: parentId == null ? (params || {}).domainId || u.domainId : parentId, allocated: parentId != null, fingerprint: (params || {}).fingerprint });

  // Свободное место диска (профиль 1.3, пробел F92): встроенный сервер считает его сам — размер диска без запаса под систему
  // и другие файлы (у системного диска половина, у других 10 %, у пустого — ничего) и без томов хранилищ этого сервера на
  // диске. Раздел целиком — 0
  const isCleanDisk = (sid, disk, ctx) => ((((ctx.db.stand || {}).volumes || {}).clean || {})[sid] || []).includes(disk);
  function diskFree(sid, d, ctx) {
    const arcs = new Set(ctx.db.archives.filter((a) => a.serverId === sid).map((a) => a.id));
    const vols = ctx.db.volumes.filter((v) => arcs.has(v.archiveId) && v.disk === d.disk);
    if (vols.some((v) => v.mode === "part")) return 0;
    const left = Math.floor(d.sizeBytes * (d.system ? 0.5 : isCleanDisk(sid, d.disk, ctx) ? 1 : 0.9)) - vols.reduce((n, v) => n + (v.sizeBytes || 0), 0);
    return Math.max(0, left);
  }
  // Версии, имя компьютера, состояние, журнал и сеть сервера (профиль 1.4, пробелы A22–A25): встроенный сервер отдаёт то, что не
  // записано в самом объекте, — одно и то же при каждом запуске (от uid). Записанное в объекте старше: набор задаёт версии,
  // состояние, систему; команды setLogLevel и clearLogs пишут уровень и размер журнала
  const SERVER_DEFAULT = { os: "linux", version: "3.0.1.4710", clientVersion: "3.0.1.4710", driversPackVersion: "3.75.3", detectorPackVersion: "3.4.2", logLevel: "INFO", logLevelBase: "INFO", portRangeSize: 10 };
  const SERVER_STATE = { active: "Работает", starting: "Запускается", stopped: "Остановлен", noLink: "Нет связи" };
  const uidNum = (uid) => [...String(uid)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
  // Журнал, который сервер набрал сам: от 8 до 27 файлов по 48 МБ, самый старый — столько же суток до загрузки набора.
  // От загрузки, а не от «сейчас»: при идущих часах два одинаковых чтения отдают одно и то же (запрос ngp 113736Z, п. 2)
  const logOf = (p, uid, ctx) => {
    if (p.logFiles !== undefined) return { logFiles: p.logFiles, logBytes: p.logBytes || 0, logOldestAt: p.logOldestAt === undefined ? null : p.logOldestAt };
    const n = 8 + (uidNum(uid) % 20);
    return { logFiles: n, logBytes: n * 48 * 1024 * 1024, logOldestAt: ctx.iso((ctx.loadedAt ? ctx.loadedAt() : ctx.now()) - n * 86400000) };
  };
  // Вычислительные устройства сервера (профиль 1.5, пробел C9). Записанное в объекте старше; иначе встроенный сервер отдаёт процессор,
  // видеокарту из status.observed.gpu, графику Intel у каждого второго сервера и нейропроцессор у каждого пятого — по uid, как версии выше
  const computeOf = (p, observed, uid) => {
    if (Array.isArray(p.computeDevices)) return p.computeDevices;
    const list = [{ id: "cpu", kind: "cpu", name: "CPU" }], g = observed && observed.gpu, n = uidNum(uid);
    if (g) list.push(Object.assign({ id: "gpu0", kind: "gpu", name: g.model || "GPU" }, g.memoryBytes ? { memoryBytes: g.memoryBytes } : {}));
    if (n % 2 === 0) list.push({ id: "intel", kind: "intel", name: "Intel UHD Graphics" });
    if (n % 5 === 0) list.push({ id: "npu", kind: "npu", name: "NPU" });
    return list;
  };
  // Шрифты сервера (профиль 1.6, пробел F54): записанное в объекте старше; иначе встроенный сервер отдаёт шрифты Windows
  const SERVER_FONTS = ["Arial", "Segoe UI", "Verdana", "Courier New", "Consolas", "Tahoma", "Times New Roman"];
  // Самодиагностика сервера (профиль 1.8, пробел A34): записанное в объекте старше; иначе встроенный сервер отдаёт включённую службу
  // и пять правил Axxon One. Правила встроены в службу, правке не подлежат; действие null — правило только предупреждает
  const SELF_DIAG_RULES = [
    { id: "logs-space", name: "Мало места для журналов", when: "Свободное место на системном диске меньше 20 ГБ", action: "Очистить журналы" },
    { id: "db-space", name: "Мало места для базы событий", when: "Свободное место на диске базы событий меньше 15 ГБ", action: "Удалить старые события" },
    { id: "archive-frames", name: "Архив не получает кадры", when: "Служба архива не получает кадры", action: "Перезапустить службу архива" },
    { id: "detector-frames", name: "Детектор не получает кадры", when: "Служба детектора не получает кадры", action: "Перезапустить службу детектора" },
    { id: "stats-down", name: "Сервер статистики не отвечает", when: "Служба статистики не отвечает", action: "Перезапустить службу статистики" },
  ];
  const serverFacts = (out, ctx) => {
    const p = Object.assign({}, out.properties), link = (out.status || {}).link;
    if (p.computeDevices === undefined) p.computeDevices = computeOf(p, (out.status || {}).observed, out.uid);
    if (p.fonts === undefined) p.fonts = SERVER_FONTS.slice();
    if (p.selfDiag === undefined) p.selfDiag = true;
    if (p.selfDiagRules === undefined) p.selfDiagRules = SELF_DIAG_RULES.map((r) => Object.assign({}, r));
    Object.entries(SERVER_DEFAULT).forEach(([k, v]) => p[k] === undefined && (p[k] = v));
    Object.entries(zoneDefaults(p)).forEach(([k, v]) => p[k] === undefined && (p[k] = v));
    if (p.hostname === undefined) p.hostname = `SRV-${String(out.uid).slice(1, 8)}`;
    if (p.state === undefined) p.state = link === "offline" ? "noLink" : "active";
    if (p.stateText === undefined) p.stateText = SERVER_STATE[p.state];
    Object.assign(p, logOf(p, out.uid, ctx));
    if (p.networkInterfaces === undefined) p.networkInterfaces = [{ name: "eth0", ip: p.ip }, { name: "eth1" }];
    out.properties = p;
  };
  // Файлы нейросетей в папке моделей сервера (db.stand.neuralModels — другой перечень): путь, имя, размер, дата и то, что сервер
  // прочитал из файла (процессоры, классы, вход). Встроенный сервер файлов не читает: перечень один на все серверы Linux
  const MODELS = "/opt/AxxonSoft/AxxonOne/Models";
  const NEURAL_MODELS = [
    { name: "person_v3.ann", size: 25165824, modifiedAt: "2026-05-12T09:00:00Z", processors: ["cpu", "gpu"], classes: ["person"], input: "640x640" },
    { name: "person_vehicle_v4.ann", size: 48234496, modifiedAt: "2026-07-03T12:30:00Z", processors: ["cpu", "gpu", "npu"], classes: ["person", "car", "truck", "bus"], input: "640x640" },
    { name: "vehicle_v2.ann", size: 33554432, modifiedAt: "2026-03-21T08:15:00Z", processors: ["gpu", "npu"], classes: ["car", "truck", "bus", "motorcycle"], input: "960x544" },
    { name: "neurofilter_lite.ann", size: 8388608, modifiedAt: "2026-08-30T17:45:00Z", processors: ["cpu"], classes: ["person", "car"], input: "320x320" },
    { name: "fire_smoke_v1.ann", size: 29360128, modifiedAt: "2026-09-18T10:20:00Z", processors: ["cpu", "gpu"], classes: ["fire", "smoke"], input: "640x640" },
    { name: "helmet_v1.ann", size: 12582912, modifiedAt: "2026-10-02T14:05:00Z", processors: ["cpu", "gpu"], classes: ["helmet"], input: "224x224" },
  ].map((m) => Object.assign({ path: `${MODELS}/${m.name}` }, m));
  const modelsOf = (ctx) => (ctx.db.stand && ctx.db.stand.neuralModels) || NEURAL_MODELS;
  const modelAt = (path, ctx) => modelsOf(ctx).find((m) => m.path === path) || null;
  // Свой файл нейросети — только у сервера Linux: на сервере Windows списка и проверки нет. Нет поля os — Linux
  const isWindows = (s) => !!s && s.os === "windows";
  const modelsRefusal = (u, ctx) => (isWindows(props(u)) ? ctx.problem(422, "NOT_SUPPORTED", "Свои файлы нейросетей есть только на сервере Linux", { field: "/action", params: { reason: "os" } }) : null);

  // Папки и файлы сервера (команда files.list, профиль 1.7, пробел F81). Стенд дисков не читает: дерево строится из набора и
  // одно и то же при каждом вызове. Корни — диски сервера (у сервера Linux — и «/»); папки и файлы .afs томов — те же, что у
  // findVolumes, и тома хранилищ сервера; папки агентов экспорта сервера; файлы нейросетей (neural.listModels); файлы
  // stand.serverFiles. Диск под разделом хранилища (mode part) — без файловой системы: в нём пусто. Сетевые папки — дерево
  // listFolders; пароль сервер сети судит только один: stand.serverFiles.wrongPassword
  const FILES_AT = "2026-11-20T09:30:00Z";
  const NET_SPACE = { freeBytes: 9 * TB, capacityBytes: 16 * TB }, UNIX_SPACE = { freeBytes: 180 * GB, capacityBytes: 480 * GB };
  const filesStand = (ctx) => (ctx.db.stand && ctx.db.stand.serverFiles) || {};
  const BAD_NAME = /[<>:"|?*\u0000-\u001f]/;
  // Запись пути: {kind: win, drive, segs} | {kind: unix, segs} | {kind: net, sep, host, segs}; пустая — корни; null — не путь
  function filePath(raw) {
    const s = String(raw == null ? "" : raw);
    if (!s) return { kind: "roots", segs: [] };
    const okSegs = (segs) => !segs.some((x) => x === "." || x === ".." || BAD_NAME.test(x));
    if (/^(\\\\|\/\/)/.test(s)) {
      const m = /^(\\\\|\/\/)([^\\/]+)((?:[\\/]+[^\\/]+)*)[\\/]*$/.exec(s);
      const segs = m ? m[3].split(/[\\/]+/).filter(Boolean) : [];
      return m && okSegs([m[2]].concat(segs)) ? { kind: "net", sep: m[1] === "//" ? "/" : "\\", host: m[2], segs } : null;
    }
    const w = /^([A-Za-z]:)([\\/].*)?$/.exec(s);
    if (w) {
      const segs = (w[2] || "").split(/[\\/]+/).filter(Boolean);
      return okSegs(segs) ? { kind: "win", drive: w[1].toUpperCase(), segs } : null;
    }
    if (s.startsWith("/")) {
      const segs = s.split("/").filter(Boolean);
      return okSegs(segs) ? { kind: "unix", segs } : null;
    }
    return null;
  }
  // Дерево сервера: корни {drive: узел}; узел — {name, path, type, children?, sizeBytes?, modifiedAt?, access, content?, space}
  function filesTree(u, ctx) {
    const sid = u.uid, s = ctx.byId("servers", sid) || {}, F = filesStand(ctx), at = F.modifiedAt || FILES_AT;
    const vols = volumesAt("disk", sid, ctx), found = foundOnServer(sid, ctx) || [];
    const part = new Set(vols.concat(found).filter((v) => v.mode === "part").map((v) => String(v.disk).toUpperCase()));
    const node = (name, path, type, extra) => Object.assign({ name, path, type, access: "readWrite" }, type === "file" ? {} : { children: new Map() }, extra || {});
    const roots = new Map();
    (s.disks || []).forEach((d) => {
      const name = String(d.disk).toUpperCase();
      roots.set(name, node(name, `${name}\\`, "drive", { freeBytes: diskFree(sid, d, ctx), part: part.has(name), space: { freeBytes: diskFree(sid, d, ctx), capacityBytes: d.sizeBytes } }));
    });
    if (!isWindows(props(u))) roots.set("/", node("/", "/", "drive", { space: UNIX_SPACE }));
    // Папка по пути: create — создать недостающие; диска нет или он под разделом — null
    const folderAt = (raw, create) => {
      const x = filePath(raw);
      if (!x || (x.kind !== "win" && x.kind !== "unix")) return null;
      let cur = roots.get(x.kind === "win" ? x.drive : "/");
      if (!cur || cur.part) return null;
      for (const seg of x.segs) {
        if (cur.type === "file") return null;
        const k = x.kind === "win" ? seg.toLowerCase() : seg;
        if (!cur.children.has(k)) {
          if (!create) return null;
          cur.children.set(k, node(seg, x.kind === "win" ? `${cur.path.replace(/\\$/, "")}\\${seg}` : `${cur.path.replace(/\/$/, "")}/${seg}`, "folder", { modifiedAt: at, space: cur.space }));
        }
        cur = cur.children.get(k);
      }
      return cur;
    };
    const addFile = (dir, f) => {
      const p = folderAt(dir, true), name = String(f.name || "");
      if (!p || p.type === "file" || !name) return;
      const size = f.sizeBytes != null ? f.sizeBytes : f.content != null ? new TextEncoder().encode(String(f.content)).length : 0;
      const sep = p.path.startsWith("/") ? "/" : "\\";
      p.children.set(sep === "\\" ? name.toLowerCase() : name, node(name, `${p.path.replace(/[\\/]$/, "")}${sep}${name}`, "file", Object.assign({ sizeBytes: size, modifiedAt: f.modifiedAt || at }, f.content != null ? { content: String(f.content) } : {})));
    };
    vols.concat(found).forEach((v) => {
      if (v.mode === "dir" && v.dir) folderAt(v.dir, true);
      if ((v.mode || "file") === "file" && v.dir && v.file) addFile(v.dir, { name: v.file, sizeBytes: v.sizeBytes });
    });
    ctx.units.byKind("export").forEach((x) => { const p = props(x); if (p.serverId === sid && p.path) folderAt(p.path, true); });
    if (roots.has("/")) modelsOf(ctx).forEach((m) => addFile(m.path.replace(/\/[^/]*$/, ""), { name: m.name, sizeBytes: m.size, modifiedAt: m.modifiedAt }));
    Object.entries(F.files || {}).forEach(([dir, list]) => (folderAt(dir, true) ? list.forEach((f) => addFile(dir, f)) : null));
    // Файлы только этого сервера: папка UserScripts, скрипты
    Object.entries((F.own || {})[sid] || {}).forEach(([dir, list]) => (folderAt(dir, true) ? list.forEach((f) => addFile(dir, f)) : null));
    (F.series || []).forEach((x) => {
      const n = Math.max(0, Math.floor(x.count || 0)), width = String(n).length, t0 = Date.parse(at);
      for (let i = 1; i <= n; i++) addFile(x.folder, { name: String(x.name || "file_{n}").replace("{n}", String(i).padStart(width, "0")), sizeBytes: (x.sizeBytes || 0) + i * 4096, modifiedAt: new Date(t0 - (n - i) * 600000).toISOString() });
    });
    // Диск без права записи — и всё, что на нём
    const readOnly = (n) => { n.access = "read"; if (n.children) n.children.forEach(readOnly); };
    ((F.readOnlyDisks || {})[sid] || []).forEach((d) => { const r = roots.get(String(d).toUpperCase()); if (r) readOnly(r); });
    (F.denied || []).forEach((p) => { const d = folderAt(p, true); if (d) d.access = "none"; });
    return roots;
  }
  const fileItem = (n) => Object.assign({ name: n.name, path: n.path, type: n.type }, n.sizeBytes != null ? { sizeBytes: n.sizeBytes } : {}, n.modifiedAt ? { modifiedAt: n.modifiedAt } : {}, { access: n.access }, n.type === "drive" && n.freeBytes != null ? { freeBytes: n.freeBytes } : {});
  // Узел дерева по пути (местному): {node} | {reason}; denied — у пути есть папка, которую служба сервера не читает
  function fileAt(u, raw, ctx) {
    const x = filePath(raw), roots = filesTree(u, ctx);
    if (!x || x.kind === "net" || x.kind === "roots") return { reason: "format" };
    let cur = roots.get(x.kind === "win" ? x.drive : "/");
    if (!cur) return { reason: "notFound" };
    for (const seg of x.segs) {
      if (cur.access === "none") return { reason: "denied" };
      if (cur.type === "file" || cur.part) return { reason: "notFound" };
      cur = cur.children.get(x.kind === "win" ? seg.toLowerCase() : seg);
      if (!cur) return { reason: "notFound" };
    }
    return { node: cur };
  }
  // Курсор files.list: сервер, папка, отбор и сдвиг. Другой сервер, другая папка или другой отбор — INVALID_CURSOR.
  // Регистр пути не важен у Windows и сетевой папки, у пути Linux — важен
  const filesScope = (uid, path, params) => JSON.stringify([uid, path.startsWith("/") && !path.startsWith("//") ? path : path.toLowerCase(), params.type || "", (params.extensions || []).map((e) => e.toLowerCase()).sort(), String(params.q || "").toLowerCase()]);
  function filesList(u, params, ctx) {
    const no = (reason, msg, field) => ctx.problem(422, "VALIDATION_FAILED", msg, { field: field || "path", params: { reason } });
    const x = filePath(params.path);
    if (!x) return no("format", "Путь не в записи сервера: D:\\папка, /папка или \\\\сервер\\папка");
    if ((params.extensions || []).some((e) => !/^\.[^\\/.]+$/.test(e))) return no("format", "Окончание файла — точка и слово, например .ann", "extensions");
    let path, parentPath, rows, space;
    if (x.kind === "net") {
      const F = filesStand(ctx);
      if ((F.unreachable || []).some((h) => String(h).toLowerCase() === x.host.toLowerCase())) return ctx.problem(422, "CONNECTION_FAILED", "Сервер не подключился к сетевой папке: нет связи", { field: "path", params: { reason: "unreachable" } });
      if (F.wrongPassword != null && params.password === F.wrongPassword) return ctx.problem(422, "CONNECTION_FAILED", "Сервер сетевой папки не принял пользователя и пароль", { field: "password", params: { reason: "auth" } });
      // Правило записи — как у listFolders: путь папки — как в запросе, без косой черты в конце; имена ниже — как у сервера
      // сети. Есть ли папка, сервер сети судит без учёта регистра
      let at = x.sep + x.sep + x.host;
      for (let i = 0; i < x.segs.length; i++) {
        const hit = nasSub(at, x.sep, i, ctx).find((f) => f.name.toLowerCase() === x.segs[i].toLowerCase());
        if (!hit) return no("notFound", "Такой папки нет");
        at = hit.path;
      }
      path = String(params.path).trim().replace(/[\\/]+$/, "");
      parentPath = x.segs.length ? path.slice(0, Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"))) : "";
      rows = nasSub(path, x.sep, x.segs.length, ctx).map((f) => ({ name: f.name, path: f.path, type: "folder", access: "readWrite" }));
      // Место — у общей папки и ниже; у одного имени сервера сети места нет
      space = x.segs.length ? NET_SPACE : null;
    } else if (x.kind === "roots") {
      path = "";
      parentPath = null;
      rows = [...filesTree(u, ctx).values()].map(fileItem);
    } else {
      const at = fileAt(u, params.path, ctx);
      if (at.reason) return no(at.reason, at.reason === "denied" ? "У службы сервера нет права читать папку" : "Такой папки нет");
      const n = at.node;
      if (n.type === "file") return no("notFolder", "Это файл, а не папка");
      if (n.access === "none") return no("denied", "У службы сервера нет права читать папку");
      path = n.path;
      parentPath = n.type === "drive" ? "" : n.path.startsWith("/") ? n.path.slice(0, n.path.lastIndexOf("/")) || "/" : n.path.slice(0, n.path.lastIndexOf("\\")) + (/^[A-Z]:\\[^\\]+$/.test(n.path) ? "\\" : "");
      rows = n.part ? [] : [...n.children.values()].map(fileItem);
      space = n.space;
    }
    const exts = (params.extensions || []).map((e) => e.toLowerCase()), q = String(params.q || "").toLowerCase();
    const RANK = { drive: 0, folder: 1, file: 2 };
    rows = rows.filter((r) => (params.type === "folder" ? r.type !== "file" : params.type === "file" ? r.type === "file" : true))
      .filter((r) => r.type !== "file" || !exts.length || exts.some((e) => r.name.toLowerCase().endsWith(e)))
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => RANK[a.type] - RANK[b.type] || a.name.toLowerCase().localeCompare(b.name.toLowerCase(), "ru") || a.name.localeCompare(b.name));
    // Курсор — сдвиг в том же порядке: папка и отбор те же, иначе чужой
    const scope = filesScope(u.uid, path, params);
    let from = 0;
    if (params.cursor !== undefined) {
      let c = null;
      try { c = JSON.parse(decodeURIComponent(atob(params.cursor))); } catch (e) { c = null; }
      if (!c || c.s !== scope || !Number.isInteger(c.o) || c.o < 0 || c.o > rows.length) return ctx.problem(422, "INVALID_CURSOR", "Курсор не от этой папки или устарел: читайте папку с начала", { field: "cursor" });
      from = c.o;
    }
    const limit = params.limit || 200, to = from + limit;
    const nextCursor = to < rows.length ? btoa(encodeURIComponent(JSON.stringify({ s: scope, o: to }))) : null;
    return { result: Object.assign({ path, parentPath, items: rows.slice(from, to), nextCursor, total: rows.length }, space ? { space: clone(space) } : {}) };
  }
  // Файлы, которые запускает действие правила script (профиль 1.14, пробел F281): только из папки UserScripts, без вложенных папок,
  // с окончанием своей системы. Папка — как у Axxon One; её нет, она закрыта или пуста — пустой список
  const USER_SCRIPTS = {
    windows: { folder: "C:\\Program Files\\AxxonSoft\\Axxon One\\UserScripts", ext: ".bat" },
    linux: { folder: "/opt/AxxonSoft/AxxonOne/UserScripts", ext: ".sh" },
  };
  // Имя файла для шага script: без пути и знаков, которых в имени файла не бывает (pattern и maxLength параметра)
  const scriptNameOk = (v) => typeof v === "string" && v.length <= 255 && v.trim() !== "" && !/^\.+$/.test(v.trim()) && !/[\\/:*?"<>|\u0000-\u001f]/.test(v);
  function scriptsList(u, params, ctx) {
    const { folder, ext } = isWindows(props(u)) ? USER_SCRIPTS.windows : USER_SCRIPTS.linux;
    const at = fileAt(u, folder, ctx).node, open = at && at.type === "folder" && at.access !== "none";
    const files = open ? [...at.children.values()].filter((f) => f.type === "file" && f.name.length > ext.length && f.name.toLowerCase().endsWith(ext)) : [];
    const items = files.map((f) => ({ name: f.name.slice(0, -ext.length), file: f.name }));
    return { result: { folder, items: items.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), "ru") || a.name.localeCompare(b.name)) } };
  }
  const LOG_LEVELS = ["TRACE", "DEBUG", "INFO", "WARN", "ERROR"];
  // Часовой пояс компьютера сервера (профиль 1.13, пробел F375). Встроенный сервер часов компьютера не трогает: хранит id и отдаёт
  // короткий перечень поясов своей системы. Не записано в объекте — московский пояс
  const ZONES = {
    windows: [
      ["Dateline Standard Time", "(UTC-12:00) Линия перемены дат"], ["Hawaiian Standard Time", "(UTC-10:00) Гавайи"], ["Pacific Standard Time", "(UTC-08:00) Тихоокеанское время (США и Канада)"],
      ["Central Standard Time", "(UTC-06:00) Центральное время (США и Канада)"], ["Eastern Standard Time", "(UTC-05:00) Восточное время (США и Канада)"], ["E. South America Standard Time", "(UTC-03:00) Бразилиа"],
      ["UTC", "(UTC) Время в формате UTC"], ["GMT Standard Time", "(UTC+00:00) Дублин, Лиссабон, Лондон, Эдинбург"], ["W. Europe Standard Time", "(UTC+01:00) Амстердам, Берлин, Берн, Вена, Рим, Стокгольм"],
      ["Kaliningrad Standard Time", "(UTC+02:00) Калининград"], ["Belarus Standard Time", "(UTC+03:00) Минск"], ["Russian Standard Time", "(UTC+03:00) Москва, Санкт-Петербург"], ["Turkey Standard Time", "(UTC+03:00) Стамбул"],
      ["Arabian Standard Time", "(UTC+04:00) Абу-Даби, Маскат"], ["Caucasus Standard Time", "(UTC+04:00) Ереван"], ["Russia Time Zone 3", "(UTC+04:00) Ижевск, Самара"], ["Saratov Standard Time", "(UTC+04:00) Саратов"],
      ["Ekaterinburg Standard Time", "(UTC+05:00) Екатеринбург"], ["West Asia Standard Time", "(UTC+05:00) Ашхабад, Ташкент"], ["India Standard Time", "(UTC+05:30) Колката, Мумбаи, Нью-Дели, Ченнай"],
      ["Omsk Standard Time", "(UTC+06:00) Омск"], ["N. Central Asia Standard Time", "(UTC+07:00) Новосибирск"], ["North Asia Standard Time", "(UTC+07:00) Красноярск"], ["North Asia East Standard Time", "(UTC+08:00) Иркутск"],
      ["China Standard Time", "(UTC+08:00) Гонконг, Пекин, Урумчи, Чунцин"], ["Tokyo Standard Time", "(UTC+09:00) Осака, Саппоро, Токио"], ["Yakutsk Standard Time", "(UTC+09:00) Якутск"],
      ["Vladivostok Standard Time", "(UTC+10:00) Владивосток"], ["Sakhalin Standard Time", "(UTC+11:00) Сахалин"], ["Magadan Standard Time", "(UTC+11:00) Магадан"], ["Kamchatka Standard Time", "(UTC+12:00) Петропавловск-Камчатский"],
    ],
    linux: [
      ["Pacific/Honolulu", "-10:00"], ["America/Los_Angeles", "-08:00"], ["America/Chicago", "-06:00"], ["America/New_York", "-05:00"], ["America/Sao_Paulo", "-03:00"], ["UTC", "+00:00"], ["Europe/London", "+00:00"],
      ["Europe/Berlin", "+01:00"], ["Europe/Paris", "+01:00"], ["Europe/Kaliningrad", "+02:00"], ["Europe/Istanbul", "+03:00"], ["Europe/Minsk", "+03:00"], ["Europe/Moscow", "+03:00"], ["Asia/Dubai", "+04:00"],
      ["Asia/Yerevan", "+04:00"], ["Europe/Samara", "+04:00"], ["Europe/Saratov", "+04:00"], ["Asia/Tashkent", "+05:00"], ["Asia/Yekaterinburg", "+05:00"], ["Asia/Kolkata", "+05:30"], ["Asia/Omsk", "+06:00"],
      ["Asia/Krasnoyarsk", "+07:00"], ["Asia/Novosibirsk", "+07:00"], ["Asia/Irkutsk", "+08:00"], ["Asia/Shanghai", "+08:00"], ["Asia/Tokyo", "+09:00"], ["Asia/Yakutsk", "+09:00"], ["Asia/Vladivostok", "+10:00"],
      ["Asia/Magadan", "+11:00"], ["Asia/Sakhalin", "+11:00"], ["Asia/Kamchatka", "+12:00"],
    ].map(([id, utc]) => [id, `(UTC${utc}) ${id}`]),
  };
  // По смещению от UTC, затем по названию: так описана команда timezones.list
  const utcMin = ([, name]) => { const m = /UTC([+-])(\d\d):(\d\d)/.exec(name); return m ? (m[1] === "-" ? -1 : 1) * (m[2] * 60 + +m[3]) : 0; };
  Object.values(ZONES).forEach((list) => list.sort((a, b) => utcMin(a) - utcMin(b) || (a[1] < b[1] ? -1 : 1)));
  const zonesOf = (p) => ZONES[isWindows(p) ? "windows" : "linux"].map(([id, name]) => ({ id, name }));
  const zoneDefaults = (p) => (isWindows(p) ? { timezoneId: "Russian Standard Time", daylightSavingOff: false } : { timezoneId: "Europe/Moscow" });
  function serverZoneProblem(u, patch, ctx) {
    const q = patch.properties || {}, p = props(u);
    if (q.daylightSavingOff !== undefined && !isWindows(props(u))) return ctx.problem(422, "NOT_SUPPORTED", "Переход на летнее время выключают только у сервера Windows", { field: "/properties/daylightSavingOff", params: { reason: "os" } });
    for (const name of ["timezoneId", "daylightSavingOff"]) {
      if (q[name] === undefined) continue;
      if (q[name] === null || (name === "timezoneId" && !zonesOf(p).some((z) => z.id === q[name])))
        return ctx.problem(422, "VALIDATION_FAILED", q[name] === null ? "Значение нужно" : "Операционная система сервера не знает такого пояса", { field: `/properties/${name}`, params: { reason: q[name] === null ? "required" : "unknown", value: q[name] } });
    }
    return null;
  }
  // Умолчание — в объект перед самой записью (не при проверке): обратная правка (откат) вернёт его значением, а не null, который
  // сервер не принимает
  function fillDefaults(at, given, defaults) {
    Object.keys(defaults).forEach((n) => { if ((given || {})[n] !== undefined && at[n] === undefined) at[n] = defaults[n]; });
  }

  const server = {
    view(out, ctx) {
      serverFacts(out, ctx);
      const disks = out.status && out.status.observed && out.status.observed.disks;
      if (!Array.isArray(disks)) return out;
      out.status = Object.assign({}, out.status);
      out.status.observed = Object.assign({}, out.status.observed, { disks: disks.map((d) => Object.assign({}, d, { freeBytes: diskFree(out.uid, d, ctx) })) });
      return out;
    },
    probe,
    assignCode,
    assign,
    beforeCreate: (u, parent, ctx) => serverCreate(u, parent, ctx) || serverZoneProblem(u, { properties: props(u) }, ctx),
    beforeSet: (u, patch, whole, ctx) => ctx.featureProblem("server", flat(patch)) || serverZoneProblem(u, patch, ctx),
    beforeApply(u, patch) {
      fillDefaults(props(u), patch.properties, zoneDefaults(props(u)));
      return null;
    },
    executor: (u) => u.uid,
    actions: {
      "timezones.list": (u) => ({ result: { items: zonesOf(props(u)) } }),
      probe: (u, params, ctx) => probe(params.targets || [], ctx),
      // Уровень журнала сейчас: до перезапуска сервера, logLevelBase не меняется. Меняется только то, что сервер отдаёт
      setLogLevel(u, params, ctx) {
        if (!LOG_LEVELS.includes(params.level)) return ctx.problem(422, "VALIDATION_FAILED", "Нет такого уровня журнала", { field: "level" });
        props(u).logLevel = params.level;
        ctx.bump(u);
        ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version });
        return { result: { level: params.level } };
      },
      // Сервер удаляет файлы журнала: после очистки их нет. Запись в журнале аудита — как у любой команды (POST /units/{uid}/actions/…)
      clearLogs(u, params, ctx) {
        const was = logOf(props(u), u.uid, ctx);
        Object.assign(props(u), { logFiles: 0, logBytes: 0, logOldestAt: null });
        ctx.bump(u);
        ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version });
        return { result: { removed: was.logFiles, freedBytes: was.logBytes } };
      },
      "neural.listModels"(u, params, ctx) {
        return modelsRefusal(u, ctx) || { result: { items: modelsOf(ctx).map(clone).sort((a, b) => a.name.localeCompare(b.name)) } };
      },
      "neural.checkModel"(u, params, ctx) {
        const bad = modelsRefusal(u, ctx);
        if (bad) return bad;
        const m = modelAt(params.path, ctx);
        if (m) return { result: clone(m) };
        const reason = /\.ann$/i.test(params.path) ? "notFound" : "badFormat";
        return ctx.problem(422, "VALIDATION_FAILED", reason === "notFound" ? "Файла нет" : "Файл не формата *.ann", { field: "path", params: { reason } });
      },
      "files.list": filesList,
      "scripts.list": scriptsList,
      // Последовательные порты, которые видит служба сервера. Стенд: stand.serialPorts по ОС сервера
      "serialPorts.list"(u, params, ctx) {
        const all = (ctx.db.stand && ctx.db.stand.serialPorts) || {};
        return { result: { items: clone((isWindows(props(u)) || [...filesTree(u, ctx).keys()].some((root) => root !== "/") ? all.windows : all.linux) || []) } };
      },
    },
    beforeMove(u, parentId, params, ctx) {
      // Приём меняет состав домена: судит администратор домена, а не право на кластер
      if (!ctx.isAdmin()) return ctx.problem(403, "PERMISSION_DENIED", "Принять и исключить может администратор домена");
      const par = parentId == null ? null : ctx.units.get(parentId);
      if (par && par.kind !== "domain") return ctx.problem(422, "PARENT_MISMATCH", "Сервер принимают в домен", { field: "parentId", params: { kind: u.kind, parentKind: par.kind } });
      const to = (params || {}).domainId;
      if (to !== undefined && (parentId != null || typeof to !== "string")) return ctx.problem(422, "VALIDATION_FAILED", "domainId — домен, куда исключить: только при parentId null", { field: "/params/domainId" });
      const code = assignCode(ctx.legacy.view(u), assignOf(u, parentId, params), ctx);
      if (code === "FINGERPRINT_MISMATCH") return ctx.problem(409, code, "Отпечаток сервера не тот, что видел администратор", { field: "fingerprint" });
      return code ? ctx.problem(404, code, "Домен не найден", { field: to !== undefined ? "/params/domainId" : "parentId" }) : null;
    },
    // Как вернуть сервер туда, где он сейчас (откат переноса): распределён — приём в свой домен (с отпечатком, если он есть),
    // нет — исключение в свой домен
    moveBack(u, ctx) {
      const s = ctx.legacy.view(u);
      return s.allocated ? { parentId: s.domainId, params: s.fingerprint ? { fingerprint: s.fingerprint } : {} } : { parentId: null, params: { domainId: s.domainId } };
    },
    move(u, parentId, params, ctx) {
      const { camera } = assign(ctx.legacy.view(u), assignOf(u, parentId, params), ctx);
      return camera ? ctx.legacy.unitOf(camera) : u;
    },
  };

  /* ===== core.folder/1 — папка ===== */

  // Папки ведёт администратор, и только при связи с центром домена
  function folderProblem(domainId, ctx) {
    if (!ctx.isAdmin()) return ctx.problem(403, "PERMISSION_DENIED", "Папки ведёт только администратор");
    return ctx.domainDown(domainId) ? ctx.problem(409, "SERVER_OFFLINE", "Нет связи с доменом") : null;
  }
  // Папка с подпапками (uid)
  function withSubfolders(f, ctx) {
    const all = new Set([f.uid]);
    for (let grew = true; grew; ) {
      grew = false;
      ctx.db.folders.forEach((x) => {
        if (x.parentId && all.has(x.parentId) && !all.has(x.id)) {
          all.add(x.id);
          grew = true;
        }
      });
    }
    return all;
  }
  // Кто в папках: устройства и объекты любых видов с Unit.folders
  const membersOf = (gone, ctx) => [...new Set([...gone].flatMap((id) => ctx.units.byFolder(id).map((x) => x.uid)))];
  // Папка — вместе с подпапками; сами объекты остаются в системе, из их папок удалённые уходят
  function folderRemove(u, params, ctx) {
    const gone = withSubfolders(u, ctx);
    const members = membersOf(gone, ctx);
    ctx.db.folders = ctx.db.folders.filter((x) => !gone.has(x.id));
    members.forEach((id) => {
      const x = ctx.units.get(id);
      if (!x || !x.folders) return;
      x.folders = x.folders.filter((f) => !gone.has(f));
      if (!x.folders.length) delete x.folders;
      ctx.units.reindex(id);
    });
    gone.forEach((id) => ctx.send("entity.deleted", { kind: "folder", entityId: id }));
    return { record: false };
  }
  // Членство объекта в папках (Unit.folders): меняет только «Администратор» (как состав папки в базе), центр домена папки на
  // связи, запись в папки входит. Сервер-исполнитель объекта не участвует: папки ведёт центр домена
  function memberProblem(x, folderIds, ctx) {
    if (folderIds.length && !ctx.isAdmin()) return ctx.problem(403, "PERMISSION_DENIED", "Папки ведёт только администратор", { field: "folders" });
    if (folderIds.some((f) => ctx.domainDown((ctx.units.get(f) || {}).domainId))) return ctx.problem(409, "SERVER_OFFLINE", "Нет связи с доменом");
    if (ctx.legacy.isDevice(x) && !ctx.folderable(ctx.legacy.view(x))) return ctx.problem(422, "NOT_SUPPORTED", "Эта запись в папки не входит", { field: "folders" });
    return null;
  }

  const folder = {
    problem: folderProblem,
    memberProblem,
    withSubfolders,
    beforeCreate(u, parent, ctx) {
      if (!ctx.isAdmin()) return ctx.problem(403, "PERMISSION_DENIED", "Папки ведёт только администратор");
      if (!ctx.byId("domains", u.domainId)) return ctx.problem(404, "NOT_FOUND", "Домен не найден(а)");
      if (ctx.domainDown(u.domainId)) return ctx.problem(409, "SERVER_OFFLINE", "Нет связи с доменом");
      if (!trimmed(u.name)) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя папки", { field: "name" });
      if (u.parentId) {
        const p = ctx.byId("folders", u.parentId);
        if (!p) return ctx.problem(404, "NOT_FOUND", "Папка не найден(а)");
        if (p.domainId !== u.domainId) return ctx.problem(422, "VALIDATION_FAILED", "Родительская папка — в другом домене", { field: "parentId" });
      }
      u.name = trimmed(u.name);
      return null;
    },
    beforeSet(u, patch, whole, ctx) {
      const bad = folderProblem(u.domainId, ctx);
      if (bad) return bad;
      if (patch.name === undefined) return null;
      if (!trimmed(patch.name)) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя папки", { field: "name" });
      patch.name = trimmed(patch.name);
      return null;
    },
    dependents(u, ctx) {
      const gone = withSubfolders(u, ctx);
      return { remove: [...gone], detach: membersOf(gone, ctx) };
    },
    // Перенос папки с подпапками (возможность move): родителя, цикл и домен судит ядро, здесь — кто и при какой связи
    beforeMove(u, parentId, params, ctx) {
      return folderProblem(u.domainId, ctx);
    },
    beforeDelete(u, params, ctx) {
      const bad = folderProblem(u.domainId, ctx);
      if (bad) return bad;
      const d = folder.dependents(u, ctx);
      return ctx.lockedProblem(d.remove.concat(d.detach), ctx.held);
    },
    remove: folderRemove,
  };

  /* ===== vms.archive/1 — хранилище ===== */

  // Вид хранилища (reference.archiveKinds): адрес, режимы, шифрование. Код — без «archive.»
  const archSpec = (kind, ctx) => ctx.specOf({ kind: String(kind).replace(/^archive\./, "") });
  // Режим, приём записей и шифрование — как у вида; необязательное шифрование — если система его умеет
  function archiveSetProblem(kind, set, ctx) {
    const spec = archSpec(kind, ctx);
    if (set.recordMode != null && !spec.archiveModes.includes(set.recordMode)) return ctx.problem(422, "NOT_SUPPORTED", `У вида ${String(kind).replace(/^archive\./, "")} такого режима нет`, { field: "recordMode" });
    if (set.admits === true && !spec.admits) return ctx.problem(422, "VALIDATION_FAILED", "Этот вид записи не принимает", { field: "admits" });
    if (set.encrypted === true && !spec.encryption) return ctx.problem(422, "NOT_SUPPORTED", "У этого вида нет шифрования", { field: "encrypted" });
    return null;
  }
  // Новое хранилище: архив на весь сервер — один на сервер; поля — как у вида (бакет — всегда объектное, шифруются
  // только объектное и бакет, провайдер — только у бакета, приём записей — если вид его знает)
  function archiveCreate(u, parent, ctx) {
    const spec = archSpec(u.kind, ctx);
    const p = props(u);
    if (!trimmed(u.name)) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя хранилища", { field: "name" });
    const serverId = parent && !parent.fresh ? parent.uid : null;
    if (spec.serverWide && ctx.db.archives.some((x) => `archive.${x.kind}` === u.kind && x.serverId === serverId)) return ctx.problem(422, "VALIDATION_FAILED", "На сервере уже есть такой архив: он один на сервер", { field: "serverId" });
    const bad = ctx.featureProblem("archive", p) || (p.recordMode != null || p.admits != null || p.encrypted ? archiveSetProblem(u.kind, Object.assign({}, p.recordMode != null ? { recordMode: p.recordMode } : {}, p.admits != null ? { admits: p.admits } : {}, p.encrypted ? { encrypted: true } : {}), ctx) : null);
    if (bad) return bad;
    const bucket = spec.address === "bucket";
    u.name = trimmed(u.name);
    p.storage = bucket ? "object" : p.storage;
    p.encrypted = !!p.encrypted && spec.encryption && (bucket || p.storage === "object");
    p.provider = bucket ? (p.provider === undefined ? null : p.provider) : null;
    p.admits = spec.admits && p.admits !== false;
    if (!(spec.archiveModes.length && p.recordMode)) delete p.recordMode;
    return null;
  }
  // В хранилище уже пишут камеры: основным или дополнительным
  const writes = (d, id) => d.archiveId === id || (d.extraArchives || []).some((x) => x.archiveId === id);
  // Хранилище — с томами. Камеры остаются: основным становится первое дополнительное хранилище, без него
  // запись выключается
  function archiveRemove(u, params, ctx) {
    const db = ctx.db;
    const a = ctx.legacy.view(u);
    db.devices.forEach((d) => {
      const extra = (d.extraArchives || []).filter((x) => x.archiveId !== a.id);
      const main = d.archiveId === a.id;
      if (!main && extra.length === (d.extraArchives || []).length) return;
      if (d.extraArchives) d.extraArchives = extra;
      if (main) {
        // Резерв на сбой основным не становится
        const i = extra.findIndex((x) => x.recordMode !== "backup");
        const next = i >= 0 ? extra.splice(i, 1)[0] : null;
        if (next) Object.assign(d, { archiveId: next.archiveId, recordMode: next.recordMode, stream: next.stream });
        else Object.assign(d, { archiveId: null, recordMode: "none" });
        // Прореживание и дни записи (профиль 1.3) — свои у строки: переходят вместе с ней
        ["replicaFrom", "replicaOnDemand", "replicaLagSec", "retentionDays", "minDepthDays", "decimation", "depthDays"].forEach((k) => {
          if (next && k in next) d[k] = next[k];
          else delete d[k];
        });
        // Своя предзапись строки (0.7.0) переходит к камере; строка без своей брала значение камеры, оно остаётся
        if (next && next.preRecordSec != null) d.preRecordSec = next.preRecordSec;
      }
      ctx.bump(d);
      ctx.changed("device", d);
      // С 0.50.0: камера больше не пишет по движению — сервер снимает своё автоправило записи камеры
      if (ctx.autoRulesCheck) ctx.autoRulesCheck(d.id);
    });
    // Параметр удаления keepFiles (0.44.0) хранилище передаёт каждому своему тому
    db.volumes.filter((v) => v.archiveId === a.id).forEach((v) => volumeRemove(ctx.legacy.unitOf(v), { keepFiles: !!(params || {}).keepFiles }, ctx));
    db.archives = db.archives.filter((x) => x !== a);
    // Вид — самого хранилища (archive.local, archive.network…), как у остальных событий ядра: объект уже снят со склада
    ctx.send("entity.deleted", { kind: ctx.evKind("archive", u), entityId: a.id });
    if (archSpec(u.kind, ctx).serverWide) ctx.serverWideChanged(a);
    // Минуты из обхода сохранять больше некуда: обход остаётся и только ищет
    db.archiveWatches.filter((w) => w.archiveId === a.id).forEach((w) => {
      Object.assign(w, { archiveId: null, keep: "none" });
      ctx.bump(w);
      ctx.send("entity.changed", { kind: "archiveWatch", entityId: w.id, version: w.version });
    });
    return { record: true };
  }
  // Проверка подключения: встроенный сервер не ходит в сеть — подключение «удаётся», если заполнено то, без чего не подключиться
  function archiveCheck(kind, v, ctx) {
    const spec = ctx.kindSpec(String(kind).replace(/^archive\./, ""));
    if (!spec || !spec.check) return ctx.problem(422, "NOT_SUPPORTED", `У вида ${kind} нет проверки подключения`, { field: "kind" });
    v = v || {};
    const missing = spec.address === "nas" ? !trimmed(v.disk) || !trimmed(v.login) : spec.address === "bucket" ? !trimmed(v.bucket) : false;
    return { result: { ok: !missing, code: missing ? "CONNECTION_FAILED" : null } };
  }

  // Тома с записями (команда findVolumes, профиль vms.volume/1 1.3): стенд дисков не сканирует, а строит список по дискам
  // сервера и по пути NAS одним и тем же правилом — так список один и тот же при каждом вызове и на любом наборе.
  // Диск без томов (чётный по счёту, не системный) — раздел SolidStore целиком; остальные — файл .afs и папка объектного.
  // Тома, которые уже подключило какое-нибудь хранилище, и диски под разделом в список не входят. Диски из stand.volumes.clean
  // ({uid сервера: [диск]}) пустые: на них записей нет. Том удалили вместе с файлами (volumeRemove) — его записей больше нет
  const FOUND_PERIODS = [["2026-03-14", "2026-11-02"], ["2025-09-01", "2026-02-28"], ["2026-06-20", "2026-11-11"]];
  const TBY = 1024 ** 4, GBY = 1024 ** 3;
  const foundAt = (from, to) => ({ recordsFrom: `${from}T00:00:00Z`, recordsTo: `${to}T23:59:59Z` });
  const sameAddr = (x, f) => x.disk === f.disk && (x.mode || "file") === (f.mode || "file") && (x.dir || "") === (f.dir || "") && (x.file || "") === (f.file || "");
  // Тома хранилищ одного адреса: на дисках сервера sid (address disk) или в NAS (address nas)
  const volumesAt = (address, sid, ctx) => ctx.db.volumes.filter((x) => ctx.db.archives.some((y) => y.id === x.archiveId && ctx.specOf(y).address === address && (address !== "disk" || y.serverId === sid)));
  // Файлы удалённых с keepFiles томов (0.44.0, профиль vms.volume/1 1.6): {address, serverId, item} — item как строка findVolumes.
  // Ключ шифрования такого тома — отдельно (leftKeys, по адресу): в ответ findVolumes он не идёт
  const leftOf = (ctx) => ctx.state.leftFiles || (ctx.state.leftFiles = []);
  const leftKeys = (ctx) => ctx.state.leftKeys || (ctx.state.leftKeys = new Map());
  // Тома, которые удалили вместе с файлами: «сервер|адрес». Список записей собран правилом, без этой отметки он вернул бы их
  const goneFiles = (ctx) => ctx.state.goneFiles || (ctx.state.goneFiles = new Set());
  const addrKey = (x) => [x.disk, x.mode || "file", x.dir || "", x.file || ""].join("|").toLowerCase();
  // Оставленные файлы этого адреса хранилищ: свои строки вперёд, синтетические того же адреса — без повтора
  function withLeft(list, address, test, ctx) {
    const left = leftOf(ctx).filter((x) => x.address === address && test(x)).map((x) => clone(x.item));
    return left.concat(list.filter((f) => !left.some((x) => sameAddr(x, f))));
  }
  function foundOnServer(sid, ctx) {
    const s = ctx.byId("servers", sid);
    if (!s) return null;
    const vols = volumesAt("disk", sid, ctx);
    const found = (s.disks || []).flatMap((d, i) => {
      if (isCleanDisk(sid, d.disk, ctx)) return [];
      const on = vols.filter((x) => x.disk === d.disk);
      if (on.some((x) => x.mode === "part")) return [];
      const [from, to] = FOUND_PERIODS[i % FOUND_PERIODS.length], [from2, to2] = FOUND_PERIODS[(i + 1) % FOUND_PERIODS.length];
      const srvOf = (j) => (i === 2 && j === 0) || (i === 3 && j === 2) ? "SRV-OLD" : s.name;
      // Раздел SolidStore занимает диск целиком: на нём нет файловой системы, поэтому нет файлов .afs и папок
      if (!d.system && !on.length && i % 2 === 0) return [Object.assign({ disk: d.disk, mode: "part", sizeBytes: d.sizeBytes, storage: "block" }, foundAt(from, to), { archiveName: "Архив 2025", serverName: srvOf(0) })];
      return [
        Object.assign({ disk: d.disk, mode: "file", dir: `${d.disk}\\Axxon`, file: "Архив 2024.afs", sizeBytes: Math.min(800 * GBY, d.sizeBytes), storage: "block" }, foundAt(from2, to2), { archiveName: "Архив 2024", serverName: srvOf(1) }),
        Object.assign({ disk: d.disk, mode: "dir", dir: `${d.disk}\\AxxonArchive\\Объектный`, sizeBytes: Math.min(TBY, d.sizeBytes), storage: "object" }, foundAt(from, to), { archiveName: "Объектный", serverName: srvOf(2) }),
      ].filter((f) => !on.some((x) => sameAddr(x, f)));
    }).filter((f) => !goneFiles(ctx).has(`${sid}|${addrKey(f)}`));
    // Оставленные файлы на дисках сервера: том по тому же адресу их уже подключил, раздел занял диск — их нет
    const busy = (x) => vols.some((y) => sameAddr(y, x.item) || (y.disk === x.item.disk && y.mode === "part"));
    return withLeft(found, "disk", (x) => x.serverId === sid && !busy(x), ctx).map((f) => Object.assign(f, { recordsVisible: f.serverName === s.name }));
  }
  // В папке NAS: два файла .afs (блочное) и папка объектного хранилища; один файл записал другой сервер
  function foundOnNas(path, sid, ctx) {
    path = trimmed(path);
    if (!path) return [];
    const vols = volumesAt("nas", null, ctx), s = sid ? ctx.byId("servers", sid) : null;
    const here = (x) => nasKey(x.item.disk) === nasKey(path) && !vols.some((y) => sameAddr(y, x.item));
    return withLeft([
      Object.assign({ disk: path, mode: "file", file: "vol1.afs", sizeBytes: 2 * TBY, storage: "block" }, foundAt("2026-01-05", "2026-11-11"), { archiveName: "Сетевое NAS", serverName: s ? s.name : "SRV-NAS" }),
      Object.assign({ disk: path, mode: "file", file: "Архив 2024.afs", sizeBytes: TBY, storage: "block" }, foundAt("2024-03-01", "2024-12-30"), { archiveName: "Архив 2024", serverName: "SRV-OLD" }),
      Object.assign({ disk: path, mode: "dir", dir: `${path}\\Объектный`, sizeBytes: 2 * TBY, storage: "object" }, foundAt("2025-10-01", "2026-11-11"), { archiveName: "Объектный NAS", serverName: s ? s.name : "SRV-NAS" }),
    ].filter((f) => !vols.some((x) => sameAddr(x, f))), "nas", here, ctx).map((f) => (s ? Object.assign(f, { recordsVisible: f.serverName === s.name }) : f));
  }
  // Команда вида findVolumes: хранилища ещё нет, у локального — диски сервера, у сетевого — папка NAS
  function archiveFind(kind, params, ctx) {
    const address = archSpec(kind, ctx).address;
    if (address === "disk") {
      if (!trimmed(params.serverId)) return ctx.problem(422, "VALIDATION_FAILED", "Укажите сервер: тома ищут на его дисках", { field: "serverId" });
      const items = foundOnServer(params.serverId, ctx);
      if (!items) return ctx.problem(422, "VALIDATION_FAILED", "Такого сервера нет", { field: "serverId" });
      // Папка, которую назвал человек (профиль 1.4): только тома в ней и в её подпапках. Адрес тома — путь файла .afs,
      // папка объектного хранилища или корень диска раздела
      const path = trimmed(params.path);
      if (!path) return { result: { items } };
      const nm = (x) => String(x || "").toLowerCase().replace(/\//g, "\\").replace(/\\+$/, ""), p = nm(path);
      const at = (f) => nm(f.mode === "part" ? f.disk : f.mode === "file" ? `${f.dir}\\${f.file}` : f.dir) + "\\";
      return { result: { items: items.filter((f) => at(f).startsWith(p + "\\")) } };
    }
    if (address !== "nas") return ctx.problem(422, "NOT_SUPPORTED", `У вида ${kind} нет поиска томов`, { field: "kind" });
    if (!trimmed(params.disk)) return ctx.problem(422, "VALIDATION_FAILED", "Укажите путь к папке NAS", { field: "disk" });
    if (!trimmed(params.login)) return ctx.problem(422, "VALIDATION_FAILED", "Укажите учётную запись NAS", { field: "login" });
    if (params.serverId && !ctx.byId("servers", params.serverId)) return ctx.problem(422, "VALIDATION_FAILED", "Такого сервера нет", { field: "serverId" });
    return { result: { items: foundOnNas(params.disk, params.serverId || null, ctx) } };
  }
  // Папки NAS (команда listFolders вида archive.network, профиль vms.volume/1 1.5, пробел F94): стенд в сеть не ходит.
  // Дерево одно и то же при каждом вызове: у сервера NAS — общие папки, ниже — две ступени папок. Сверх того — папки,
  // где уже лежат тома хранилищ NAS: так человек видит и занятую папку. Учётная запись обязательна, пароль стенд не судит
  const NAS_SHARES = ["backup", "public", "vms"], NAS_TREE = [["Архив", "Камеры 2025", "Резерв"], ["Объектный", "Старое"]];
  const nasKey = (x) => String(x || "").trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  function archiveFolders(kind, params, ctx) {
    if (archSpec(kind, ctx).address !== "nas") return ctx.problem(422, "NOT_SUPPORTED", `У вида ${kind} нет папок NAS`, { field: "kind" });
    const raw = trimmed(params.disk);
    const m = /^(\\\\|\/\/)([^\\/]+)((?:[\\/][^\\/]+)*)[\\/]*$/.exec(raw || "");
    if (!m) return ctx.problem(422, "VALIDATION_FAILED", "Путь к папке NAS: \\\\сервер\\папка или //сервер/папка", { field: "disk", params: { reason: "format" } });
    if (!trimmed(params.login)) return ctx.problem(422, "VALIDATION_FAILED", "Укажите учётную запись NAS", { field: "login" });
    if (params.serverId && !ctx.byId("servers", params.serverId)) return ctx.problem(422, "VALIDATION_FAILED", "Такого сервера нет", { field: "serverId" });
    const sep = m[1] === "//" ? "/" : "\\", base = raw.replace(/[\\/]+$/, ""), segs = m[3].split(/[\\/]/).filter(Boolean).length;
    return { result: { items: nasSub(base, sep, segs, ctx) } };
  }
  // Подпапки папки NAS base (segs — ступеней после имени сервера NAS): {name, path, archiveId?} по алфавиту. Общее у listFolders
  // и files.list (профиль vms.server/1 1.7)
  function nasSub(base, sep, segs, ctx) {
    // Имена без учёта регистра: SMB не различает Vms и vms
    const names = new Map((segs ? NAS_TREE[segs - 1] || [] : NAS_SHARES).map((x) => [x.toLowerCase(), x]));
    // Папки томов NAS ниже этой: первая ступень пути после base
    const vols = volumesAt("nas", null, ctx), key = nasKey(base) + "\\";
    vols.forEach((v) => { const k = nasKey(v.disk); if (!k.startsWith(key)) return; const nm = String(v.disk).trim().replace(/\//g, "\\").replace(/\\+$/, "").slice(key.length).split("\\")[0]; if (nm && !names.has(nm.toLowerCase())) names.set(nm.toLowerCase(), nm); });
    return [...names.values()].filter(Boolean).sort((a, b) => a.localeCompare(b, "ru")).map((name) => {
      const path = base + sep + name, v = vols.find((x) => nasKey(x.disk) === nasKey(path));
      return Object.assign({ name, path }, v ? { archiveId: v.archiveId } : {});
    });
  }
  // Том с записями (attachExisting): адрес — из списка findVolumes этого хранилища, тип хранения — как у хранилища
  function volumeAttachProblem(a, v, storage, ctx) {
    const address = archSpec(a.kind, ctx).address;
    const list = address === "disk" ? foundOnServer(a.parentId, ctx) || [] : address === "nas" ? foundOnNas(v.disk, null, ctx) : [];
    const f = list.find((x) => sameAddr(v, x));
    const no = (reason, msg) => ctx.problem(422, "VALIDATION_FAILED", msg, { field: "attachExisting", params: { reason } });
    if (!f) return { bad: no("notFound", "По этому адресу нет тома с записями") };
    if (f.storage !== (storage || "block")) return { bad: no("storageMismatch", f.storage === "object" ? "Это том объектного хранилища: блочное хранилище не может его подключить" : "Это том блочного хранилища: объектное хранилище не может его подключить") };
    // Зашифрованный том на перенесённом диске (профиль vms.volume/1 1.6): ключ тот же — том читается; ключа нет — том
    // подключён, но записи не читаются (keyRequired), пока человек не введёт ключ; ключ другой — 422
    if (f.encrypted) {
      const want = leftKeys(ctx).get(`${address}|${address === "disk" ? a.parentId : null}|${addrKey(f)}`) || null;
      if (v.encryptionKey != null && want && v.encryptionKey.toLowerCase() !== want.toLowerCase()) return { bad: ctx.problem(422, "VALIDATION_FAILED", "Ключ шифрования не подходит к тому", { field: "encryptionKey", params: { reason: "keyMismatch" } }) };
      return { found: f, want, locked: v.encryptionKey == null };
    }
    return { found: f };
  }

  // Репликация «архив → архив» по запросу (профиль vms.archive/1 1.2, пункты B13 и BX2): команда replicateFrom хранилища-цели —
  // прямым вызовом или шагом правила. Источник — другое хранилище с replicaSource; камеры — те, что пишут в источник (cameraIds
  // сужает список). Стенд записи не копирует: replication.started, затем сразу replication.done; сервер источника или цели без
  // связи — replication.failed, reason no_link. Постоянная репликация («Всегда») — строка записи камеры с replicaFrom, как раньше
  function archiveReplicate(u, params, ctx) {
    const no = (field, reason, msg) => ctx.problem(422, "VALIDATION_FAILED", msg, { field, params: { reason } });
    const src = ctx.units.get(params.sourceId);
    if (!src || !ctx.kinds.profileOf(src.kind, "vms.archive/1")) return no("sourceId", "notFound", "Такого хранилища нет");
    if (src.uid === u.uid) return no("sourceId", "same", "Источник и цель — одно хранилище");
    if (!archSpec(src.kind, ctx).replicaSource) return ctx.problem(422, "NOT_SUPPORTED", `С хранилища вида ${src.kind} записи не забирают`, { field: "sourceId" });
    if (params.from && params.to && Date.parse(params.from) >= Date.parse(params.to)) return no("to", "order", "Конец периода — позже начала");
    // Профиль 1.3 (пункт F112): глубина проверки — окно от начала самой старой записи источника; с периодом from/to не сочетается
    if (params.depthSec != null && (params.from || params.to)) return no("depthSec", "withPeriod", "Глубина проверки заменяет период «С» и «По»");
    const cams = ctx.db.devices.filter((d) => writes(d, src.uid)).map((d) => d.id);
    const bad = (params.cameraIds || []).find((id) => !cams.includes(id));
    if (bad) return no("cameraIds", "notInSource", "Камера не пишет в хранилище-источник");
    const fields = Object.assign({ sourceId: src.uid }, params.from ? { from: params.from } : {}, params.to ? { to: params.to } : {},
      params.heldOnly ? { heldOnly: true } : {}, params.depthSec != null ? { depthSec: params.depthSec } : {});
    ctx.unitEvent(u, "replication.started", fields, fields);
    const down = [src, u].some((x) => { const s = x.parentId ? ctx.byId("servers", x.parentId) : null; return !!s && s.online === false; });
    if (down) {
      ctx.unitEvent(u, "replication.failed", Object.assign({ reason: "no_link" }, fields), Object.assign({ reason: "no_link" }, fields));
      return { result: { state: "failed", reason: "no_link", cameras: (params.cameraIds || cams).length } };
    }
    // Только удержанные (профиль 1.3, F112): сервер копирует удержания камер источника, которые пересекают окно проверки,
    // и отмечает копию у удержания — состояние pushed с archiveId цели. Без heldOnly ответ прежний
    const held = params.heldOnly ? replicateHeld(u, src, params.cameraIds || cams, params, ctx) : null;
    ctx.unitEvent(u, "replication.done", fields, fields);
    return { result: Object.assign({ state: "done", cameras: (params.cameraIds || cams).length }, held ? { copiedHolds: held.length } : {}) };
  }
  function replicateHeld(u, src, camIds, params, ctx) {
    // Удержание входит, если пересекает окно: отрезок, который начался до самой старой записи источника, ещё лежит
    // в источнике и первым уйдёт по кольцу. Копию, сделанную раньше, сервер не повторяет и не считает
    const at = ctx.iso(ctx.now()), from = params.from ? Date.parse(params.from) : -Infinity, to = params.to ? Date.parse(params.to) : Infinity;
    return timeline.holdsAll(ctx).filter((h) => !h.releasedAt && camIds.includes(h.deviceId) && !(h.copies && h.copies[u.uid])).filter((h) => {
      const t = Date.parse(h.from), e = Date.parse(h.to);
      if (params.depthSec == null) return e > from && t < to;
      const rec = ctx.byId("devices", h.deviceId), spans = rec ? camSpans(rec, ctx).filter((s) => !s.archiveId || s.archiveId === src.uid) : [];
      if (!spans.length) return false;
      const first = Math.min(...spans.map((s) => s.startMs));
      return e > first && t < first + params.depthSec * 1000;
    }).map((h) => {
      (h.copies = h.copies || {})[u.uid] = at;
      ctx.send("entity.changed", { kind: "hold", entityId: h.id, payload: { deviceId: h.deviceId } });
      return h.id;
    });
  }

  // Временный архив резервного сервера (профиль vms.archive/1 1.4): сервер создал его сам, человек его не меняет — ни его, ни его тома,
  // ни привязку камеры. Отказ тот же, что у Unit.writable: 422 NOT_SUPPORTED. Объекты без status.observed.failover работают как раньше
  const isFailover = (u) => !!u && !!u.status && !!u.status.observed && u.status.observed.failover === true;
  const failoverProblem = (u, ctx, field) => (isFailover(u) ? ctx.problem(422, "NOT_SUPPORTED", "Временный архив резервного сервера сервер ведёт сам", { field }) : null);
  const archive = {
    spec: archSpec,
    setProblem: archiveSetProblem,
    check: archiveCheck,
    writes,
    beforeCreate: archiveCreate,
    beforeSet(u, patch, whole, ctx) {
      const set = flat(patch);
      // Что правится — Unit.writable объекта (профиль 1.4: временный архив резервного сервера — []); как у устройств, отказ по первому полю вне списка
      const w = Array.isArray(u.writable) ? u.writable : null, closed = w ? Object.keys(set).find((k) => !w.includes(k)) : null;
      if (closed) return ctx.problem(422, "NOT_SUPPORTED", w.length ? `Поле ${closed} у этого хранилища не правится` : "У этого хранилища нет правок", { field: closed });
      return archiveSetProblem(u.kind, set, ctx) || ctx.featureProblem("archive", set);
    },
    // Режим архива на весь сервер виден у всех камер сервера: создание, смена режима — их запись изменилась
    afterSet(u, before, ctx) {
      if (before && !("recordMode" in ((before.properties) || {}))) return;
      if (!before && !archSpec(u.kind, ctx).serverWide) return;
      ctx.serverWideChanged(ctx.legacy.view(u));
    },
    executor: (u) => (u.parentId || null),
    dependents(u, ctx) {
      return { remove: [u.uid].concat(ctx.db.volumes.filter((v) => v.archiveId === u.uid).map((v) => v.id)), detach: ctx.db.devices.filter((d) => writes(d, u.uid)).map((d) => d.id) };
    },
    beforeDelete(u, params, ctx) {
      const fo = failoverProblem(u, ctx, "/uid");
      if (fo) return fo;
      const d = archive.dependents(u, ctx);
      return ctx.lockedProblem(d.remove.concat(d.detach), ctx.held);
    },
    remove: archiveRemove,
    actions: {
      check: (u, params, ctx) => archiveCheck(u.kind, params.volume, ctx),
      findVolumes: (u, params, ctx) => archiveFind(u.kind, params, ctx),
      listFolders: (u, params, ctx) => archiveFolders(u.kind, params, ctx),
      replicateFrom: archiveReplicate,
    },
  };

  /* ===== vms.volume/1 — том ===== */

  // Том годится для хранилища: у локального — диск его сервера, не занятый разделом и не повторяющийся
  // в этом хранилище; у облачного — бакет. a — хранилище: {uid, kind, parentId} (uid null — создаётся той же строкой)
  // rows — тома той же строки нового хранилища, уже проверенные (UnitCreate.children): их ещё нет в таблице
  function volumeProblem(a, v, ctx, rows, attach) {
    const db = ctx.db;
    v = v || {};
    if (!trimmed(v.disk)) return ctx.problem(422, "VALIDATION_FAILED", "Укажите диск или путь", { field: "disk" });
    const address = archSpec(a.kind, ctx).address;
    if (address === "bucket" && !trimmed(v.bucket)) return ctx.problem(422, "VALIDATION_FAILED", "Укажите бакет", { field: "bucket" });
    if (address !== "disk") return null;
    const s = ctx.byId("servers", a.parentId);
    if (!s || !(s.disks || []).some((d) => d.disk === v.disk)) return ctx.problem(422, "VALIDATION_FAILED", `На сервере нет диска ${v.disk}`, { field: "disk" });
    const onDisk = db.volumes.filter((x) => x.disk === v.disk && db.archives.some((y) => y.id === x.archiveId && ctx.specOf(y).address === "disk" && y.serverId === a.parentId));
    if (onDisk.some((x) => x.archiveId === a.uid || x.mode === "part") || (v.mode === "part" && onDisk.length)) return ctx.problem(409, "DISK_TAKEN", `Диск ${v.disk} занят`, { field: "disk" });
    if ((rows || []).some((x) => (x.properties || {}).disk === v.disk)) return ctx.problem(409, "DISK_TAKEN", `Диск ${v.disk} занят другим томом этого хранилища`, { field: "disk" });
    // Том с записями сервер подключает как есть: раздел на съёмном диске уже создан
    return attach ? null : volumeRemovableProblem(a, v, ctx);
  }
  // Занято и защищено в байтах (профиль vms.volume/1 1.11) не больше объёма: после смены объёма их обрезают, процент следует за байтами.
  // Тому без usedBytes сервер их не добавляет
  function volumeBytesFit(u) {
    const o = observedOf(u), size = props(u).sizeBytes;
    if (o.usedBytes == null || !(size > 0)) return;
    o.usedBytes = Math.min(o.usedBytes, size);
    if (o.protectedBytes != null) o.protectedBytes = Math.min(o.protectedBytes, o.usedBytes);
    o.usedPercent = Math.round((100 * o.usedBytes) / size);
  }
  // Раздел целиком на съёмном диске (профиль vms.volume/1 1.10, пробел F100) — 422, field mode, params {reason: removable, disk}.
  // Судит только диск, который сервер назвал съёмным (removable: true): прежние системы отвечают как раньше
  function volumeRemovableProblem(a, v, ctx) {
    if (!a || v.mode !== "part" || archSpec(a.kind, ctx).address !== "disk") return null;
    const s = a.parentId ? ctx.byId("servers", a.parentId) : null, d = s && (s.disks || []).find((x) => x.disk === v.disk);
    return d && d.removable === true ? ctx.problem(422, "VALIDATION_FAILED", `Диск ${v.disk} съёмный: раздел целиком на нём создать нельзя`, { field: "mode", params: { reason: "removable", disk: v.disk } }) : null;
  }
  // Том больше свободного места диска (профиль vms.volume/1 1.8, пробел F92, контракт 0.56.0): 422 NO_SPACE, field
  // /properties/sizeBytes, params {freeBytes, disk}. Только том на диске сервера в папке или файле: у раздела целиком (part)
  // объём — весь диск, у сетевых и облачных томов диска сервера нет. Свободное место — как freeBytes диска (diskFree); у тома,
  // который уже на диске (rec), к нему прибавлен его нынешний объём. Диск без размера — свободное место неизвестно: не проверяем
  function volumeSpaceProblem(a, v, rec, ctx) {
    if (!a || archSpec(a.kind, ctx).address !== "disk" || v.sizeBytes == null || (v.mode || (rec && rec.mode)) === "part") return null;
    const sid = a.parentId, disk = v.disk || (rec && rec.disk);
    const s = sid ? ctx.byId("servers", sid) : null, d = s && (s.disks || []).find((x) => x.disk === disk);
    if (!d || !Number.isFinite(d.sizeBytes)) return null;
    const free = diskFree(sid, d, ctx) + (rec && rec.disk === disk ? rec.sizeBytes || 0 : 0);
    if (v.sizeBytes <= free) return null;
    return ctx.problem(422, "NO_SPACE", `На диске ${disk} свободно меньше, чем объём тома`, { field: "/properties/sizeBytes", params: { freeBytes: free, disk } });
  }
  // Меньшая квота стирает старое: применяется, только если подтверждение называет то же число
  function volumePatchProblem(rec, patch, ctx) {
    if ("confirmShrinkBytes" in patch && patch.confirmShrinkBytes !== patch.sizeBytes) return ctx.problem(422, "VALIDATION_FAILED", "Подтверждение не совпадает с новым объёмом", { field: "confirmShrinkBytes" });
    if (patch.sizeBytes != null && patch.sizeBytes < rec.sizeBytes && patch.confirmShrinkBytes !== patch.sizeBytes) return ctx.problem(422, "VALIDATION_FAILED", "Уменьшение стирает старые записи: нужно подтверждение", { field: "sizeBytes" });
    return null;
  }
  // Что правка тома меняет сверх себя: включение меняет состояние, подтверждённое уменьшение снимает ожидание.
  // rec — запись тома (до правки или после: ни state, ни shrinkPendingBytes правка сама не трогает)
  function volumeDerived(rec, set) {
    const out = {};
    if ("enabled" in set && (rec.state === "ready" || rec.state === "off")) out.state = set.enabled === false ? "off" : "ready";
    if (rec.shrinkPendingBytes != null && set.sizeBytes != null && set.sizeBytes <= rec.shrinkPendingBytes) out.shrinkPendingBytes = null;
    return out;
  }
  // Изменение тома старого пути → поля записи: подтверждение не хранится
  function volumeSet(rec, set) {
    const out = Object.assign({}, set, volumeDerived(rec, set));
    delete out.confirmShrinkBytes;
    return out;
  }
  // Удаление тома (0.44.0, профиль vms.volume/1 1.6): keepFiles — сервер снимает том из конфигурации, а файлы записей (раздел
  // SolidStore, файл .afs, папку NAS, объекты бакета) оставляет. Стенд запоминает их: новое хранилище находит их в findVolumes.
  // Без keepFiles — файлы удалены, как раньше: и прежние оставленные файлы этого адреса тоже
  function volumeRemove(u, params, ctx) {
    const v = ctx.legacy.view(u);
    const a = ctx.db.archives.find((x) => x.id === v.archiveId) || null;
    const address = a ? ctx.specOf(a).address : null, sid = a ? a.serverId || null : null;
    const same = (x) => x.address === address && (address !== "disk" || x.serverId === sid) && addrKey(x.item) === addrKey(v);
    ctx.state.leftFiles = leftOf(ctx).filter((x) => !same(x));
    const keyAt = (x) => `${address}|${address === "disk" ? sid : null}|${addrKey(x)}`;
    leftKeys(ctx).delete(keyAt(v));
    if ((params || {}).keepFiles && a && (address === "disk" || address === "nas")) {
      const srv = sid ? ctx.byId("servers", sid) : null, at = ctx.iso(ctx.now());
      const item = Object.assign({ disk: v.disk, mode: v.mode || "file" }, v.dir ? { dir: v.dir } : {}, v.file ? { file: v.file } : {},
        { sizeBytes: v.sizeBytes || 0, storage: a.storage || "block", recordsFrom: v.recordsFrom || ctx.iso(ctx.now() - (a.retentionDays || 30) * 86400000), recordsTo: at,
          archiveName: a.name, serverName: srv ? srv.name : "SRV-NAS" }, v.encrypted ? { encrypted: true } : {});
      leftOf(ctx).push({ address, serverId: sid, item });
      const key = v.encrypted ? ctx.secretOf(v.id, "encryptionKey") : null;
      if (key) leftKeys(ctx).set(keyAt(item), key);
    } else if (address === "disk") goneFiles(ctx).add(`${sid}|${addrKey(v)}`);
    ctx.db.volumes = ctx.db.volumes.filter((x) => x !== v);
    ctx.formatting.delete(v.id);
    volumeWant(ctx).delete(v.id);
    ctx.send("entity.deleted", { kind: "volume", entityId: v.id });
    return { record: true };
  }
  // Форматирование: сразу «Форматируется», «Готов» и 0% — по часам сервера (ctx.formatting, FORMAT_MS). Записи стёрты:
  // назад не возвращается. Том на это время не занят (free), как в базе: правится и удаляется; занят только для нового format
  function volumeFormat(u, ctx) {
    const v = ctx.legacy.view(u);
    if (v.state === "format") return ctx.problem(409, "BUSY", "Том уже форматируется");
    // Занятость — кроме своей операции: шаг format групповой операции сам держит том (ctx.held видит это)
    const locked = ctx.lockedProblem([v.id], ctx.held);
    if (locked) return locked;
    v.state = "format";
    // Записи стёрты: периода записей у тома больше нет
    delete v.recordsFrom;
    delete v.recordsTo;
    ctx.bump(v);
    const until = ctx.now() + ctx.FORMAT_MS;
    ctx.formatting.set(v.id, until);
    ctx.changed("volume", v);
    return { operation: { until, free: true } };
  }
  // Шифрование тома (профиль vms.volume/1 1.6, пункт B3): только том объектного хранения у вида хранилища с шифрованием
  // (x-archive.encryption); шифруются записи после ключа, старые остаются как были. Ключ — 32 байта в hex (encryptionKey,
  // только запись: в ответе — secrets.encryptionKey). Включить без ключа — 422. Том с keyRequired (перенесённый диск) ждёт свой ключ:
  // другой — 422 keyMismatch. Ожидаемый ключ — volumeWant (uid тома → ключ; удалили том — ключа нет). У нового тома uid ещё нет:
  // ключ ждёт в volumeWantNew (строка тома → ключ), afterSet создания переносит его к uid
  // Тома набора с keyRequired — их ключи в stand.volumes.keys
  const volumeWant = (ctx) => ctx.state.volumeWant || (ctx.state.volumeWant = new Map(Object.entries((ctx.db.stand.volumes || {}).keys || {})));
  const volumeWantNew = (ctx) => ctx.state.volumeWantNew || (ctx.state.volumeWantNew = new WeakMap());
  function volumeCryptProblem(a, rec, set, hasKey, ctx) {
    const no = (field, reason, msg) => ctx.problem(422, "VALIDATION_FAILED", msg, { field, params: { reason } });
    if (set.encrypted === true) {
      const storage = a ? (a.storage || (a.properties || {}).storage) : null;
      if (!a || !archSpec(a.kind, ctx).encryption || storage !== "object") return ctx.problem(422, "NOT_SUPPORTED", "Шифруется только том объектного хранилища с шифрованием", { field: "encrypted" });
      if (set.encryptionKey == null && !hasKey) return no("encryptionKey", "keyRequired", "Для шифрования нужен ключ: введите свой или сгенерируйте");
    }
    const want = rec ? volumeWant(ctx).get(rec.id) : null;
    if (set.encryptionKey != null && want && String(set.encryptionKey).toLowerCase() !== want.toLowerCase()) return no("encryptionKey", "keyMismatch", "Ключ шифрования не подходит к тому");
    return null;
  }
  // Команда вида generateKey: новый ключ 32 байта (64 знака hex). Сервер его не хранит: ключ уходит в encryptionKey тома
  function volumeKey() {
    const b = new Uint8Array(32);
    if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
    else b.forEach((x, i) => (b[i] = Math.floor(Math.random() * 256)));
    return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  // Адрес и объём тома откат не возвращает: записи на нём уже стёрты или лежат по новому адресу
  const VOLUME_FIXED = ["sizeBytes", "disk", "mode", "dir", "file", "bucket", "region", "path", "host", "port", "proto", "endpoint", "style", "account"];

  const volume = {
    problem: volumeProblem,
    patchProblem: volumePatchProblem,
    set: volumeSet,
    fixed: VOLUME_FIXED,
    format: volumeFormat,
    // Держатель тома: сервер хранилища на связи. Хранилище на весь домен — первый живой сервер; stand.noHolder — нет
    holder(v, ctx) {
      const a = ctx.byId("archives", v.archiveId), srv = a && a.serverId ? ctx.byId("servers", a.serverId) : ctx.db.servers.find((s) => s.allocated && s.online);
      return !ctx.db.stand.noHolder && srv && srv.online !== false ? srv.name : null;
    },
    view(out, ctx) {
      const held = volume.holder({ archiveId: out.parentId }, ctx);
      out.status = Object.assign({}, out.status);
      out.status.observed = Object.assign({}, out.status.observed, { heldBy: held });
      return out;
    },
    // Раздел целиком подключают неотформатированным: форматируют отдельно, когда решат
    beforeCreate(u, parent, ctx) {
      const a = parent ? { uid: parent.fresh ? null : parent.uid, kind: parent.kind, parentId: parent.parentId || null } : null;
      if (!a) return ctx.problem(404, "NOT_FOUND", "Хранилище не найден(а)");
      const fo = parent && !parent.fresh ? failoverProblem(ctx.units.get(parent.uid), ctx, "/parentId") : null;
      if (fo) return fo;
      const attach = ((u.spec || {}).properties || {}).attachExisting === true;
      const bad = volumeProblem(a, props(u), ctx, parent && parent.fresh ? (parent.rows || []).filter((x) => x.kind === u.kind) : [], attach);
      if (bad) return bad;
      if (u.name === undefined) u.name = props(u).disk;
      const arch = parent ? { kind: parent.kind, storage: (parent.properties || {}).storage } : null;
      // Секрет (encryptionKey) сервер уже снял со свойств: он — в строке запроса (spec)
      const asked = Object.assign({}, props(u), ((u.spec || {}).properties || {}).encryptionKey != null ? { encryptionKey: u.spec.properties.encryptionKey } : {});
      const crypt = attach ? null : volumeCryptProblem(arch, null, asked, false, ctx);
      if (crypt) return crypt;
      // Том с записями (attachExisting, профиль 1.3): сервер не форматирует его — «Готов», объём и период записей — тома
      if (attach) {
        const at = volumeAttachProblem(a, asked, (parent.properties || {}).storage, ctx);
        if (at.bad) return at.bad;
        Object.assign(props(u), { state: "ready", sizeBytes: at.found.sizeBytes, recordsFrom: at.found.recordsFrom, recordsTo: at.found.recordsTo });
        // Зашифрованный том с перенесённого диска (1.6): без ключа — keyRequired, ключ ждёт volumeWant
        if (at.found.encrypted) {
          props(u).encrypted = true;
          if (at.locked && at.want) {
            observedOf(u).keyRequired = true;
            volumeWantNew(ctx).set(u, at.want);
          }
        }
        observedOf(u).usedPercent = 64;
        observedOf(u).usedBytes = Math.round(props(u).sizeBytes * 0.64);
        statusOf(u).link = "online";
        return null;
      }
      const space = volumeSpaceProblem(a, props(u), null, ctx);
      if (space) return space;
      props(u).state = archSpec(a.kind, ctx).address === "disk" && props(u).mode === "part" ? "unfmt" : "ready";
      observedOf(u).usedPercent = 0;
      observedOf(u).usedBytes = 0;
      statusOf(u).link = "online";
      return null;
    },
    beforeSet(u, patch, whole, ctx) {
      const fo = failoverProblem(ctx.units.get(u.parentId), ctx, Object.keys(flat(patch))[0] || "/properties");
      if (fo) return fo;
      const rec = ctx.legacy.view(u), set = flat(patch), a = ctx.db.archives.find((x) => x.id === rec.archiveId) || null;
      const bad = volumePatchProblem(rec, set, ctx) || volumeCryptProblem(a && { kind: ctx.units.get(a.id) ? ctx.units.get(a.id).kind : `archive.${a.kind}`, storage: a.storage }, rec, set, !!ctx.secretOf(u.uid, "encryptionKey"), ctx);
      if (bad) return bad;
      // Том больше или на другом диске, или раздел стал папкой: место на диске (1.8). Уменьшение на том же месте не проверяем
      const want = { sizeBytes: set.sizeBytes != null ? set.sizeBytes : rec.sizeBytes, disk: set.disk != null ? set.disk : rec.disk, mode: set.mode != null ? set.mode : rec.mode };
      if (a && (want.sizeBytes > (rec.sizeBytes || 0) || want.disk !== rec.disk || (rec.mode === "part" && want.mode !== "part"))) {
        const unit = ctx.units.get(a.id), space = volumeSpaceProblem({ kind: unit ? unit.kind : `archive.${a.kind}`, parentId: a.serverId || null }, want, rec, ctx);
        if (space) return space;
      }
      if (a && want.mode === "part" && (want.disk !== rec.disk || rec.mode !== "part")) {
        const unit = ctx.units.get(a.id), bad = volumeRemovableProblem({ kind: unit ? unit.kind : `archive.${a.kind}`, parentId: a.serverId || null }, want, ctx);
        if (bad) return bad;
      }
      // Верный ключ перенесённого тома: записи снова читаются
      ctx.state.volumeOpen = set.encryptionKey != null && volumeWant(ctx).has(u.uid) ? u.uid : null;
      return null;
    },
    // Том ещё подключается (профиль 1.10, контракт 0.102.0, пробел F101): сменить объём пока нельзя — 409 TRY_LATER. Только при
    // записи, не в POST /units/validate. Стенд: stand.volumes.connecting — сколько таких отказов осталось тому
    beforeApply(u, patch, step, ctx) {
      const size = (patch.properties || {}).sizeBytes, wait = (ctx.db.stand.volumes || {}).connecting || {};
      if (size == null || size === props(u).sizeBytes || !(wait[u.uid] > 0)) return null;
      wait[u.uid] -= 1;
      return ctx.problem(409, "TRY_LATER", "Сервер ещё подключает том: повторите позже", { field: "/properties/sizeBytes" });
    },
    afterSet(u, before, ctx) {
      if (!before && volumeWantNew(ctx).has(u)) volumeWant(ctx).set(u.uid, volumeWantNew(ctx).get(u));
      if (ctx.state.volumeOpen === u.uid) {
        ctx.state.volumeOpen = null;
        volumeWant(ctx).delete(u.uid);
        delete observedOf(u).keyRequired;
      }
      if (!before || !before.properties) return;
      const rec = ctx.legacy.view(u);
      volumeBytesFit(u);
      const set = Object.fromEntries(Object.keys(before.properties).map((k) => [k, rec[k]]));
      Object.entries(volumeDerived(rec, set)).forEach(([k, v]) => {
        if (v === null) delete rec[k];
        else rec[k] = v;
      });
    },
    executor(u, ctx) {
      const a = ctx.units.get(u.parentId);
      return (a && a.parentId) || null;
    },
    // Последний том хранилища (0.44.0, 422 LAST_VOLUME): хранилище без томов не пишет — его удаляют целиком. Хранилище, которое
    // удаляет тот же запрос (ctx.deleting), запрет снимает
    beforeDelete(u, params, ctx) {
      const v = ctx.legacy.view(u);
      const fo = failoverProblem(ctx.units.get(u.parentId), ctx, "/uid");
      if (fo) return fo;
      if (ctx.deleting && ctx.deleting.has(v.archiveId)) return null;
      if (ctx.db.volumes.filter((x) => x.archiveId === v.archiveId).length > 1) return null;
      return ctx.problem(422, "LAST_VOLUME", "Последний том хранилища удалить нельзя: удалите хранилище целиком", { field: "/uid" });
    },
    remove: volumeRemove,
    actions: {
      format: (u, params, ctx) => failoverProblem(ctx.units.get(u.parentId), ctx, "/uid") || volumeFormat(u, ctx),
      generateKey: () => ({ result: { key: volumeKey() } }),
    },
  };

  /* ===== Устройства — общее у всех видов таблицы devices (DEVICE): и у видов с профилем, и без него (ipsrv, eventsrc, mic…) =====
     Сервер зовёт DEVICE первым из хуков вида устройства, затем хуки его профилей (vms.camera/1, vms.stream/1, vms.detector/1,
     vms.acs/1…). rec — запись устройства старых путей: представление объекта склада (ctx.legacy.view), её поля — properties
     и status.observed объекта. Проверки старых путей работают с ней и на путях ядра. Где вид заводит оператор и под чем он
     бывает — только из описания вида (createParents, parents), а не из таблиц в коде */

  // Что за вид — из его описания, а не из справочника. Находит сервер: вид без create или бывает там, где его заводит не
  // оператор (parents ⊄ createParents: реле регистратора). Единица СКУД: заводят только под объектом СКУД (createParents без
  // корня, среди них вид с vms.acs/1) — входы, замки, ограждения, реле замка
  const found = (type, ctx) => {
    const k = ctx.kinds.get(type);
    return !!k && (!(k.capabilities || []).includes("create") || (k.parents || []).some((p) => !(k.createParents || []).includes(p)));
  };
  const unitType = (type, ctx) => {
    const cp = (ctx.kinds.get(type) || {}).createParents || [];
    return cp.length > 0 && !cp.includes(null) && cp.some((p) => acsKind(p, ctx));
  };
  const recOf = (u, ctx) => ctx.legacy.view(u);
  const parentRec = (d, ctx) => (d.parentId ? ctx.byId("devices", d.parentId) : null);
  const acsKind = (kind, ctx) => !!kind && ctx.kinds.profileOf(kind, "vms.acs/1");
  // Строка создания ядра (черновик объекта) → поля записи старого пути: вид, имя, свойства. Секретов в черновике нет
  const specOf = (u) => Object.assign({ type: u.kind }, u.name !== undefined ? { name: u.name } : {}, u.properties || {});
  // То, что строка UnitCreate несёт сверх черновика: x-transient-свойства (configMode, templateId) и candidateId
  const rowOf = (u) => u.spec || {};
  const rowProps = (u) => rowOf(u).properties || {};
  const stripUndefined = (o) => {
    Object.keys(o).forEach((k) => o[k] === undefined && delete o[k]);
    return o;
  };

  // Единица СКУД: вид-единица (unitType), найденный сервером, — только под объектом СКУД (vms.acs/1): реле замка
  function isUnit(d, ctx) {
    if (!unitType(d.type, ctx)) return false;
    if (!found(d.type, ctx)) return true;
    const p = parentRec(d, ctx);
    return !!p && acsKind(p.type, ctx);
  }
  // В папках лежат виды с возможностью folders: камеры, регистраторы с записью, источники событий, СКУД; входы, выходы и
  // единицы — нет. Кого ведёт родитель, в папку не кладут: контроллер СКУД и источник событий, который завёл драйвер
  // IP-сервера (вид создают только без родителя)
  const folderable = (d, ctx) => {
    const { capabilities = [], createParents = [] } = ctx.kinds.get(d.type) || {};
    const driven = createParents.length > 0 && createParents.every((p) => p === null);
    return capabilities.includes("folders") && !d.derived && !(d.parentId && (d.type === "acfa" || driven));
  };
  // Сервер устройства: свой (камера, регистратор, детектор, служба) или ближайшего родителя
  function serverOf(dev, ctx) {
    for (let d = dev; d; d = parentRec(d, ctx)) if (d.serverId) return ctx.byId("servers", d.serverId);
    return null;
  }
  const offline = (s) => !!s && s.online === false && s.allocated;
  // Камера w2c молчит сама: своего сервера у неё нет. Устройство сервера молчит с ним
  function silentProblem(rec, ctx) {
    if (rec.direct === false && rec.online === false) return ctx.problem(409, "DEVICE_OFFLINE", "Камера не отвечает");
    return offline(serverOf(rec, ctx)) ? ctx.problem(409, "SERVER_OFFLINE", "Сервер не отвечает") : null;
  }
  // У контроллера (acfa с родителем) своего подключения нет
  const OWN_LINK = ["ip", "port", "vendor"];
  // Схема у системы СКУД и её контроллера одна, а поля разные: у контроллера — адрес path в системе, у системы его нет
  const acfaClosed = (rec) => (rec.type !== "acfa" ? [] : rec.parentId ? OWN_LINK : ["path"]);
  // Что можно менять у записи сверх схемы вида: Unit.writable объекта (writableFields записи); у выведенного ipsrv — ничего.
  // Что не правится у вида целиком, судит схема вида (readOnly). Отказ — по первому полю вне списка
  function fieldProblem(rec, patch, ctx) {
    if (rec.type === "acfa" && rec.parentId) {
      const link = OWN_LINK.find((k) => k in patch);
      if (link) return ctx.problem(422, "NOT_SUPPORTED", "У контроллера нет своего подключения", { field: link });
    }
    // Что правится — Unit.writable записи (в старой записи writableFields); нет списка — решает описание вида.
    // Адрес path — только у контроллера и единицы СКУД: у реле и объектов СКУД вне системы СКУД его нет
    const w = rec.derived ? [] : rec.writableFields;
    const keys = Object.keys(patch).filter((k) => k !== "confirmShrinkBytes");
    const pathKind = rec.type === "relay" || acsKind(rec.type, ctx);
    const field = keys.find((k) => (w && !w.includes(k)) || (k === "path" && pathKind && !isUnit(rec, ctx) && !(rec.type === "acfa" && rec.parentId)));
    if (!field) return null;
    return ctx.problem(422, "NOT_SUPPORTED", w && !w.length ? "У этой записи нет правок" : `Поле ${field} у этого вида не правится`, { field });
  }
  // Касса подключается к адресу сервера или к имени кассы: «все адреса» склеили бы источники
  const wildIp = (ip) => ip === "0.0.0.0" || ip === "::";
  const posProblem = (type, patch, ctx) => (type === "eventsrc" && wildIp(patch.ip) ? ctx.problem(422, "VALIDATION_FAILED", "Нужен адрес сервера или имя кассы", { field: "ip" }) : null);
  // Ссылки ведут в существующие записи, имя не пустое
  function refsProblem(patch, ctx) {
    if ("name" in patch && !trimmed(patch.name)) return ctx.problem(422, "NAME_REQUIRED", "Имя не может быть пустым", { field: "name" });
    const refs = { serverId: "servers", archiveId: "archives", cameraId: "devices" };
    for (const [field, table] of Object.entries(refs)) {
      if (patch[field] != null && !ctx.byId(table, patch[field])) return ctx.problem(422, "VALIDATION_FAILED", `Нет записи ${patch[field]}`, { field });
    }
    for (const x of patch.extraArchives || []) {
      if (!ctx.byId("archives", x.archiveId)) return ctx.problem(422, "VALIDATION_FAILED", `Нет хранилища ${x.archiveId}`, { field: "extraArchives" });
    }
    return null;
  }
  // Вид создают сам по себе (createParents с null), а под некоторыми родителями его заводит сервер: судит родитель объекта.
  // Источник событий в домене удаляется, источник под IP-сервером ведёт драйвер
  const standalone = (d, ctx) => {
    const k = ctx.kinds.get(d.type);
    return !d.parentId && !!k && (k.capabilities || []).includes("create") && (k.createParents || []).includes(null);
  };
  const deleteProblem = (d, ctx) => (d.derived || (found(d.type, ctx) && !isUnit(d, ctx) && !standalone(d, ctx)) ? ctx.problem(422, "NOT_SUPPORTED", "Запись не удаляется: её ведёт сервер", { field: "type" }) : null);

  // Номер устройства (ID в системе) — у камер, регистраторов, источников событий и СКУД; без своего номера считается
  // короткое имя, если оно числом. Новому без номера номер выдаёт сервер — следующий после самого большого
  const NUMBERED = new Set(["camera", "ipsrv", "eventsrc", "acfa"]);
  const numberOf = (d) => (d.identifier != null && d.identifier !== "" ? String(d.identifier) : /^\d+$/.test(String(d.short || "")) ? String(d.short) : "");
  const nextIdentifier = (ctx) => String(Math.max(0, ...ctx.db.devices.filter((d) => NUMBERED.has(d.type)).map((d) => Number(numberOf(d)) || 0)) + 1);
  function identifierProblem(s, ctx) {
    if (!NUMBERED.has(s.type) || s.identifier == null || s.identifier === "") return null;
    return ctx.db.devices.some((d) => NUMBERED.has(d.type) && numberOf(d) === String(s.identifier)) ? ctx.problem(409, "IDENTIFIER_TAKEN", `Номер ${s.identifier} уже занят`, { field: "identifier" }) : null;
  }
  // Сервер источника: не задан — выбирает система; второй на тот же порт сервера не запустится
  function placeSource(d, ctx) {
    if (!d.serverId) {
      const s = ctx.db.servers.find((x) => x.domainId === d.domainId && x.allocated && x.online);
      if (s) d.serverId = s.id;
      d.faultText = "Сервер выбран системой, переноса при падении нет";
    }
    if (ctx.db.devices.some((x) => x !== d && x.type === "eventsrc" && x.serverId === d.serverId && x.port === d.port)) {
      d.online = false;
      d.fault = "conn";
      d.faultText = `Порт ${d.port} на этом сервере занят другим источником`;
    }
  }
  // Текстовые источники под IP-сервером заводит драйвер по модели (у модели признак hasTextEventSources в справочнике вида ipsrv),
  // оператор их не добавляет. Новому IP-серверу или заменённому на такую модель сервер создаёт один источник, если у него ещё нет
  const hasTextSources = (vendor, model, ctx) => (((ctx.kinds.get("ipsrv") || {}).schema || {}).allOf || []).some((x) => {
    const c = ((x.if || {}).properties) || {};
    return c.vendor && c.vendor.const === vendor && c.model && c.model.const === model && (((x.then || {}).properties || {}).hasTextEventSources || {}).const === true;
  });
  function driverSources(u, ctx) {
    const rec = recOf(u, ctx), p = props(u);
    if (u.kind !== "ipsrv" || !hasTextSources(p.vendor, p.model, ctx) || ctx.db.devices.some((x) => x.parentId === rec.id && x.type === "eventsrc")) return;
    const d = ctx.legacy.add("devices", { id: ctx.uuid("device"), type: "eventsrc", parentId: rec.id, domainId: rec.domainId, serverId: rec.serverId, name: "Текстовый канал 1", identifier: nextIdentifier(ctx), online: true, enabled: true, version: ctx.newVersion() });
    ctx.send("entity.created", { kind: "device", entityId: d.id, version: d.version });
  }
  // Что пропадает с записью: дочерние. Камеры регистратора остаются — снимается только запись устройства
  function goneWith(rec, ctx) {
    const gone = ctx.withChildren(rec.id);
    if (rec.type !== "ipsrv") return gone;
    ctx.db.devices.filter((d) => d.parentId === rec.id && d.type === "camera").forEach((c) => ctx.withChildren(c.id).forEach((x) => gone.delete(x)));
    return gone;
  }
  // Что меняет удаление (занятость групповой операцией): запись с дочерними и камеры, что пишут по её детекторам
  function touched(rec, ctx) {
    const gone = ctx.withChildren(rec.id);
    return [...gone].concat(ctx.db.devices.filter((d) => (d.recordDetectorIds || []).some((x) => gone.has(x))).map((d) => d.id));
  }

  /* ----- Правка камеры за NAT ----- */

  // Камера за NAT применяет правку сама, с периодом отчёта: правка хранится, а ответ — 409 SERVER_OFFLINE с kept, срок вышел.
  // Настоящий бэкенд ждёт исход в пределах срока маршрута (V/11.4 Н1.13); здесь срок всегда выходит: так виден случай.
  // Отложенные правки — ctx.state.kept: id записи → {id, set, at, core}; применяет keptTick по часам сервера.
  // core — правка пришла путём ядра: событие о применении несёт вид объекта (camera), а не вид таблицы (device)
  const KEPT_MS = 60000;
  const keptOf = (ctx) => ctx.state.kept || (ctx.state.kept = new Map());
  function keptProblem(rec, set, ctx) {
    if (rec.direct !== false) return null;
    const was = keptOf(ctx).get(rec.id);
    if (was && JSON.stringify(was.set) !== JSON.stringify(set)) return ctx.problem(412, "VERSION_MISMATCH", "Прежняя правка камеры ещё не применилась", { current: clone(rec) });
    const edit = was || { id: ctx.uuid("operation"), set: clone(set), at: ctx.now() + KEPT_MS, core: !!ctx.core };
    keptOf(ctx).set(rec.id, edit);
    return ctx.problem(409, "SERVER_OFFLINE", "Правка принята и применится с периодом камеры", { params: { targetId: rec.id, kept: edit.id } });
  }
  function keptTick(ctx) {
    keptOf(ctx).forEach((e, id) => {
      if (e.at > ctx.now()) return;
      keptOf(ctx).delete(id);
      const rec = ctx.byId("devices", id);
      if (!rec) return;
      ctx.applyPatch(rec, e.set);
      // keptTick идёт по часам, вне запроса: вид события — по пути, которым пришла правка
      const u = e.core && ctx.units.get(id);
      ctx.changed(u ? u.kind : "device", rec);
    });
  }

  /* ----- Определить модель и реле ----- */

  // Модели производителя — из описаний видов (с 0.30.0; reference.deviceModels снят в 0.32.0): allOf {if: {vendor: {const}},
  // then: {model: {examples}}}. Вид без схемы или без allOf моделей не даёт
  function vendorModels(vendor, ctx) {
    const out = [];
    for (const k of ctx.kinds.list()) {
      for (const x of ((k && k.schema) || {}).allOf || []) {
        const v = ((((x || {}).if || {}).properties || {}).vendor || {}).const;
        const m = ((((x || {}).then || {}).properties || {}).model || {}).examples;
        if (v === vendor && Array.isArray(m)) m.forEach((y) => { if (!out.includes(y)) out.push(y); });
      }
    }
    return out;
  }
  // Модель «сообщает» устройство; у встроенного сервера — по сумме чисел адреса, как в макете. Драйверу нужен вход: стенд
  // с stand.probeNeedsLogin без логина модели не называет
  function probeModel(body, ctx) {
    const models = body && body.vendor ? vendorModels(body.vendor, ctx) : [];
    if (!models.length || (ctx.db.stand.probeNeedsLogin && !(body.login && body.password))) return { model: null };
    const sum = String(body.ip).split(".").reduce((s, x) => s + (Number(x) || 0), 0);
    return { model: models[Math.abs(sum) % models.length] };
  }
  // Своя команда единицы СКУД — из её operations: у двери open, у реле под дверью on
  const ownOperation = (rec, operation, ctx) => isUnit(rec, ctx) && (rec.operations || []).includes(operation);
  // Команда устройства: у реле — output с состоянием, у единицы СКУД (и у реле в СКУД) — из её operations. Problem или {done}
  function deviceCommand(rec, operation, body, ctx) {
    if (rec.type === "relay" && !ownOperation(rec, operation, ctx)) {
      if (rec.online === false) return ctx.problem(409, "DEVICE_OFFLINE", "Реле без связи");
      if (operation !== "output") return ctx.problem(409, "DEVICE_REFUSED", "Такой команды у реле нет", { params: { reason: "noOperation", operation } });
      if (!body || typeof body.state !== "boolean") return ctx.problem(422, "VALIDATION_FAILED", "Укажите состояние реле", { field: "state" });
      return { done: true };
    }
    if (!isUnit(rec, ctx)) return ctx.problem(422, "NOT_SUPPORTED", "Команды — только у единиц СКУД", { field: "type" });
    if (rec.online === false) return ctx.problem(409, "DEVICE_OFFLINE", "Единица без связи");
    if (!ownOperation(rec, operation, ctx)) return ctx.problem(409, "DEVICE_REFUSED", "Такой команды у единицы нет", { params: { reason: "noOperation", operation } });
    return { done: true };
  }
  // Команда устройства путём ядра: итог — {result}
  const commandAction = (u, params, ctx, id) => {
    const r = deviceCommand(recOf(u, ctx), id, params, ctx);
    return isProblem(r) ? r : { result: r };
  };

  // Запись устройства в ответе старого пути: вычисляемое у детектора и камеры (cameraShow)
  function recordShow(out, rec, ctx) {
    // Детектор просит метку: нет сервера с ней — считать негде, причина словами
    const miss = rec.type === "det" && !rec.builtin ? (rec.labels || []).find((l) => !ctx.db.servers.some((s) => s.domainId === rec.domainId && (s.labels || []).includes(l))) : null;
    if (miss && !out.faultText) out.faultText = `Нет сервера с меткой ${miss}`;
    const rule = rec.type === "det" && !out.faultText ? pipelineFault(rec, ctx) : null;
    if (rule) out.faultText = rule;
    if (rec.type === "camera") cameraShow(out, rec, ctx, () => [...detKindsOf(rec.id, ctx)]);
    else {
      const edge = serverWideRows(rec, ctx);
      if (edge.length) out.extraArchives = (out.extraArchives || []).concat(edge);
    }
    return out;
  }

  // Плата ввода-вывода (пункт A16): настройки есть только у ipsrv с vendor Tibbo или AGRG. Отказ — 422 VALIDATION_FAILED,
  // field — первое поле, params.reason: notIoBoard (другое устройство), duplicateChannel (канал в списке дважды), minAboveMax (min больше max).
  // Судим только то, что задаёт запрос; null снимает поле
  const IO_VENDORS = ["Tibbo", "AGRG"];
  const IO_FIELDS = ["pollPeriodMs", "reportAllSensors", "channelRanges"];
  function ioProblem(type, vendor, set, ctx) {
    const asked = IO_FIELDS.filter((k) => set[k] != null);
    if (!asked.length) return null;
    const bad = (field, reason, text, params) => ctx.problem(422, "VALIDATION_FAILED", text, { field, params: Object.assign({ reason }, params || {}) });
    if (type !== "ipsrv" || !IO_VENDORS.includes(vendor)) return bad(asked[0], "notIoBoard", "Настройки платы ввода-вывода есть только у платы Tibbo или AGRG");
    const rows = Array.isArray(set.channelRanges) ? set.channelRanges : [];
    const dup = rows.find((x, i) => rows.findIndex((y) => y.channel === x.channel) !== i);
    if (dup) return bad("channelRanges", "duplicateChannel", "Канал платы в списке один раз", { channel: dup.channel });
    const inv = rows.find((x) => ["temperature", "humidity"].some((k) => x[k] && x[k].min > x[k].max));
    return inv ? bad("channelRanges", "minAboveMax", "Нижняя граница больше верхней", { channel: inv.channel }) : null;
  }
  // Номер входа у нового входа (пункт A5): сервер выдаёт следующий после самого большого у родителя
  const nextInput = (parent, ctx) => 1 + Math.max(0, ...ctx.units.byParent(parent.uid).filter((x) => x.kind === "sensor").map((x) => Number(props(x).channel) || 0));
  // Замена IP-сервера с сохранением каналов и архива (пункт A9): объект тот же, меняются неизменяемые при обычной правке поля
  const REPLACE_FIELDS = ["ip", "port", "vendor", "model", "identifier"];
  function replaceDevice(u, params, ctx) {
    const p = props(u);
    const asked = REPLACE_FIELDS.filter((k) => params[k] != null && String(params[k]) !== String(p[k]));
    const login = params.login != null && params.login !== p.login, pass = params.password != null;
    if (!asked.length && !login && !pass) return ctx.problem(422, "VALIDATION_FAILED", "Нечего менять: укажите новый адрес, порт, производителя, модель, номер или вход", { field: "/params", params: { reason: "nothingToReplace" } });
    if (params.ip != null && wildIp(params.ip)) return ctx.problem(422, "VALIDATION_FAILED", "Нужен адрес устройства", { field: "ip" });
    if (asked.includes("identifier")) {
      const taken = identifierProblem({ type: u.kind, identifier: params.identifier }, ctx);
      if (taken) return taken;
    }
    asked.forEach((k) => { p[k] = params[k]; });
    if (login) p.login = params.login;
    if (pass) ctx.secret(u.uid, "password", params.password);
    // Новый производитель — не плата ввода-вывода: её настройки снимаются
    if (asked.includes("vendor") && !IO_VENDORS.includes(p.vendor)) IO_FIELDS.forEach((k) => delete p[k]);
    // Новый производитель RTSP: регистратор не принимает настройки — режим device, его получают и камеры каналов (1.12)
    if (u.kind === "ipsrv" && p.vendor === "RTSP" && p.streamsMode === "console") { p.streamsMode = "device"; channelModeCopy(u, ctx); }
    ctx.bump(u);
    ctx.units.reindex(u.uid);
    ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version });
    driverSources(u, ctx);
    return { result: { replaced: asked.concat(login ? ["login"] : [], pass ? ["password"] : []), children: ctx.units.byParent(u.uid).length } };
  }

  // «Отправлять настройки устройству» регистратора (запрос владельца 151202Z, п. 3): streamsMode — свойство IP-сервера, одно
  // на все его каналы. Камера канала — камера под IP-сервером: своё значение она получает от сервера, правка поля у неё —
  // 422 VALIDATION_FAILED (значение регистратора проходит: так камера, которая пришла под регистратор позже, догоняет его).
  // Правило одно — родитель ipsrv, без признака в схеме: камера удалённого регистратора (parentId null) правит поле, как
  // раньше. Копия идёт мимо проверки правки: сервер пишет свойство сам и сообщает entity.changed
  const channelOwner = (u, ctx) => {
    const o = u && u.kind === "camera" && u.parentId ? ctx.units.get(u.parentId) : null;
    return o && o.kind === "ipsrv" ? o : null;
  };
  const ownerMode = (o) => (props(o).streamsMode === "console" ? "console" : "device");
  function channelModeCopy(o, ctx) {
    const mode = ownerMode(o);
    ctx.units.byParent(o.uid).forEach((c) => {
      if (c.kind !== "camera" || props(c).streamsMode === mode) return;
      ctx.auditTouch(c);
      props(c).streamsMode = mode;
      ctx.bump(c);
      ctx.units.reindex(c.uid);
      ctx.send("entity.changed", { kind: c.kind, entityId: c.uid, version: c.version });
    });
  }
  const device = {
    // Помощники моста server.js: единица СКУД, запись в папки, связь, номер, что уходит с устройством, отложенные правки
    isUnit, folderable, offline, numberOf, goneWith, keptTick,
    // Единица СКУД (вид): создаётся только под объектом СКУД — GET /units/{uid}/creatable сверяет с шаблоном контроллера
    unitKind: unitType,
    // Объём карты камеры w2c (запись storage) откат не возвращает — как у тома: записи на карте уже легли
    fixed: ["sizeBytes"],
    view(out, ctx) {
      // Unit.writable: форма по схеме не должна предлагать поля, которые сервер у этого объекта отклонит
      const closed = acfaClosed({ type: out.kind, parentId: out.parentId });
      if (closed.length) {
        const fields = Object.entries(((ctx.kinds.get(out.kind) || {}).schema || {}).properties || {}).filter(([, p]) => !p.readOnly && !p["x-immutable"]);
        out.writable = ["name"].concat(fields.map(([name]) => name)).filter((name) => !closed.includes(name) && (!out.writable || out.writable.includes(name)));
      }
      if (out.kind !== "det" || (out.status && out.status.observed && out.status.observed.faultText)) return out;
      const u = ctx.units.get(out.uid);
      const shown = u ? recordShow({}, recOf(u, ctx), ctx) : {};
      if (shown.faultText) out.status = Object.assign({}, out.status, { observed: Object.assign({}, (out.status || {}).observed, { faultText: shown.faultText }) });
      return out;
    },
    // Новое устройство путями ядра. Где его заводит оператор, судит ядро по createParents; здесь — система без вида, папки,
    // ссылки, адрес кассы, шаблон реле СКУД, занятый номер. Умолчания: номер, включено, на связи; MAC — только из поиска
    beforeCreate(u, parent, ctx) {
      const s = specOf(u), p = props(u);
      if (u.folders && u.folders.length && !folderable(Object.assign({ parentId: u.parentId || (parent ? "new" : null) }, s), ctx)) return ctx.problem(422, "NOT_SUPPORTED", "Эта запись в папки не входит", { field: "folders" });
      const par = parent && !parent.fresh ? recOf(parent, ctx) : parent && parent.fresh ? { type: parent.kind, fresh: true } : null;
      const bad = refsProblem(s, ctx) || posProblem(u.kind, s, ctx) || ioProblem(u.kind, s.vendor, s, ctx) || (u.kind === "relay" ? acsCreateProblem(s, par, ctx) : null) || identifierProblem(s, ctx);
      if (bad) return bad;
      if (u.kind === "sensor" && p.channel == null && parent && !parent.fresh) p.channel = nextInput(parent, ctx);
      if (["camera", "eventsrc", "acfa"].includes(u.kind) && !rowOf(u).candidateId) delete p.mac;
      if (!parent && NUMBERED.has(u.kind) && (p.identifier == null || p.identifier === "")) p.identifier = nextIdentifier(ctx);
      if (!("enabled" in p)) p.enabled = true;
      acsFillCommands(u, parent, ctx);
      statusOf(u).link = "online";
      return null;
    },
    // Создан: источнику событий — сервер и порт; добавленное из найденного уходит из итога поиска
    afterSet(u, before, ctx) {
      if (before) {
        if (u.kind === "ipsrv" && "streamsMode" in (before.properties || {})) channelModeCopy(u, ctx);
        return;
      }
      // Камера канала: режим регистратора; присланное в POST значение сервер заменяет
      const own = channelOwner(u, ctx);
      if (own) props(u).streamsMode = ownerMode(own);
      const d = recOf(u, ctx);
      if (d.type === "eventsrc") placeSource(d, ctx);
      driverSources(u, ctx);
      const cand = rowOf(u).candidateId;
      const job = cand ? ctx.db.discovery.find((y) => y.domainId === u.domainId) : null;
      if (job) job.candidateIds = job.candidateIds.filter((c) => c !== cand);
    },
    beforeSet(u, patch, whole, ctx) {
      const rec = recOf(u, ctx), set = flat(patch);
      const own = "streamsMode" in set ? channelOwner(u, ctx) : null;
      if (own && (set.streamsMode === "console" ? "console" : "device") !== ownerMode(own)) return ctx.problem(422, "VALIDATION_FAILED", "Режим камеры канала задаёт регистратор", { field: "streamsMode", params: { keyword: "readOnly" } });
      return silentProblem(rec, ctx) || fieldProblem(rec, set, ctx) || posProblem(rec.type, set, ctx) || ioProblem(rec.type, rec.vendor, set, ctx) || refsProblem(set, ctx) || (rec.type === "storage" ? cardProblem(rec, set, ctx) : null);
    },
    // Перед тем как правка применится (PATCH и шаг операции, не /units/validate): камера за NAT применяет её сама — правка
    // отложена, 409 SERVER_OFFLINE с kept; шаг операции не включает устройство с превышенной лицензией
    beforeApply(u, patch, step, ctx) {
      const rec = recOf(u, ctx), set = flat(patch);
      const held = keptProblem(rec, set, ctx);
      if (held) return held;
      return step && set.enabled === true && rec.licenseExceeded ? ctx.problem(409, "LICENSE_EXCEEDED", "Лицензия превышена: включить нельзя") : null;
    },
    executor(u, ctx) {
      const s = serverOf(recOf(u, ctx), ctx);
      return s && s.allocated ? s.id : null;
    },
    dependents(u, ctx) {
      const rec = recOf(u, ctx);
      const gone = goneWith(rec, ctx);
      return { remove: [...gone], detach: touched(rec, ctx).filter((id) => !gone.has(id)) };
    },
    beforeDelete(u, params, ctx) {
      const rec = recOf(u, ctx);
      return deleteProblem(rec, ctx) || ctx.lockedProblem(touched(rec, ctx), ctx.held);
    },
    // Вместе с дочерними (у регистратора камеры остаются), строками незнакомых видов под камерой (dependents камеры),
    // из папок, записи по детекторам, доступа учёток потоков. Назад не вернуть: в стопке — шаг NOT_SUPPORTED
    remove(u, params, ctx) {
      ctx.removeDevice(u.uid);
      return { record: true };
    },
    actions: {
      // Определить модель по адресу (бывший POST /devices/probe): у регистратора и камеры
      probe: (u, params, ctx) => ({ result: probeModel(params, ctx) }),
      // Реле: замкнуть, разомкнуть, импульс (бывший POST /devices/{id}/operations/output)
      output: commandAction,
      // IP-сервер: заменить устройство с сохранением каналов и архива (пункт A9)
      replace: replaceDevice,
    },
    // Реле в СКУД выполняет команды своего шаблона (on, off), хотя вид «Реле» знает только output: он общий с обычными реле, а у
    // тех этих команд нет (vms.acs/1 1.9, идея И-39). У системы и контроллера СКУД (acfa) свои команды даёт только правило
    ownCommand: (u, id, ctx) => (u.kind === "relay" && ownOperation(recOf(u, ctx), id, ctx) ? { desc: { id, execution: "instant" }, run: commandAction } : null),
    // Микрофон переехал к другой камере (пункт A15): запись звука идёт за ним. Если прежняя камера писала этот микрофон
    // (audioDeviceId), она его больше не пишет (null — первый микрофон), а новая пишет его, пока сама не выбрала другой.
    // Откат переноса зовёт этот же код: возвращает всё как было. Историю аудио хранит сам микрофон (его uid не меняется)
    afterMove(u, was, ctx) {
      if (u.kind !== "mic") return;
      const from = was ? ctx.units.get(was) : null, to = u.parentId ? ctx.units.get(u.parentId) : null;
      if (!from || from.kind !== "camera" || props(from).audioDeviceId !== u.uid) return;
      const touch = (c) => {
        ctx.bump(c);
        ctx.units.reindex(c.uid);
        ctx.send("entity.changed", { kind: c.kind, entityId: c.uid, version: c.version });
      };
      ctx.auditTouch(from);
      if (to) ctx.auditTouch(to);
      props(from).audioDeviceId = null;
      touch(from);
      if (to && to.kind === "camera" && props(to).audioDeviceId == null) {
        props(to).audioDeviceId = u.uid;
        touch(to);
      }
    },
  };

  /* ===== vms.camera/1 — камера: запись, архив на весь сервер, replica, профиль при добавлении, назначение записи ===== */

  const RECORD_FIELDS = ["archiveId", "recordMode", "stream", "extraArchives", "replicaFrom", "replicaOnDemand", "recordScheduleId", "retentionDays", "minDepthDays", "audioDeviceId"];
  const SOURCE_GONE = "Источник снят: запись ждёт";
  // Репликация по запросу (профиль 1.14, пункты B13 и F110): запись ждёт команды replicateFrom хранилища-цели
  const ON_DEMAND = "Репликация по запросу: сервер забирает записи только по команде";
  const archiveWrites = (d, id) => d.archiveId === id || (d.extraArchives || []).some((x) => x.archiveId === id);
  // Выводное поле камеры «детекторы»: виды встроенных и серверных (cameraId) детекторов, без повторов
  function detKindsOf(camId, ctx) {
    const out = new Set();
    ctx.db.devices.forEach((d) => d.type === "det" && (d.parentId === camId || d.cameraId === camId) && d.detectorKind && out.add(d.detectorKind));
    return out;
  }
  // То же по складу: дети и ссылки камеры по индексам — для ответов ядра на любом размере домена
  function detKindsByStore(camId, ctx) {
    const out = new Set();
    ctx.units.byParent(camId).concat(ctx.units.byRef(camId)).forEach((x) => x.kind === "det" && x.properties && x.properties.detectorKind && out.add(x.properties.detectorKind));
    return [...out];
  }
  // replica: поля только у этого режима; источник сняли — запись ждёт, уже забранное живёт своим сроком. По запросу (профиль 1.14)
  // с источником-архивом — запись ждёт команды, отставания нет; другое состояние сервера (источник снят, сбой) главнее
  function replicaView(out) {
    const has = (id) => out.archiveId === id || (out.extraArchives || []).some((x) => x.archiveId === id);
    const onDemand = (x, st) => x.replicaOnDemand === true && x.replicaFrom && (x[st] === undefined || x[st] === "running");
    if (out.recordMode !== "replica") {
      delete out.replicaFrom;
      delete out.replicaOnDemand;
      delete out.replicaLagSec;
    } else if (out.replicaFrom && !has(out.replicaFrom)) Object.assign(out, { recordState: "waiting", recordReason: SOURCE_GONE });
    else if (onDemand(out, "recordState")) {
      Object.assign(out, { recordState: "waiting", recordReason: ON_DEMAND });
      delete out.replicaLagSec;
    }
    (out.extraArchives || []).forEach((x) => {
      if (x.recordMode !== "replica") {
        delete x.replicaFrom;
        delete x.replicaOnDemand;
        delete x.replicaLagSec;
      } else if (x.replicaFrom && !has(x.replicaFrom)) Object.assign(x, { state: "waiting", reason: SOURCE_GONE });
      else if (onDemand(x, "state")) {
        Object.assign(x, { state: "waiting", reason: ON_DEMAND });
        delete x.replicaLagSec;
      }
    });
  }
  // Архив на весь сервер работает со всеми его камерами: привязывать не надо, строка только для чтения
  function serverWideRows(rec, ctx) {
    if (rec.type !== "camera") return [];
    const s = serverOf(rec, ctx);
    if (!s) return [];
    const main = (streamsOf(rec)[0] || {}).id;
    return ctx.db.archives.filter((a) => a.serverId === s.id && ctx.specOf(a).serverWide).map((a) => stripUndefined({ archiveId: a.id, recordMode: a.recordMode, stream: main, readOnly: true }));
  }
  // Строки на весь сервер видны у всех его камер: их изменение меняет запись камеры
  function serverWideChanged(a, ctx) {
    if (!a.serverId) return;
    ctx.db.devices.filter((d) => d.type === "camera" && (serverOf(d, ctx) || {}).id === a.serverId).forEach((d) => {
      ctx.bump(d);
      ctx.changed("device", d);
    });
  }
  // Вычисляемое в записи камеры: строки архива на весь сервер, виды детекторов, replica, ожидание расписания. out — копия
  function cameraShow(out, rec, ctx, detKinds) {
    const edge = serverWideRows(rec, ctx);
    if (edge.length) out.extraArchives = (out.extraArchives || []).concat(edge);
    out.detectorKinds = detKinds();
    replicaView(out);
    if ((out.recordMode === "sched" || (out.extraArchives || []).some((x) => x.recordMode === "sched")) && out.recordScheduleId && !ctx.byId("schedules", out.recordScheduleId)) Object.assign(out, { recordState: "waiting", recordReason: "Расписание снято: запись ждёт" });
    return out;
  }
  // Запись камеры и вид хранилища: камера привязывается только туда, где её режим допустим. Основной бывает только на виде
  // с режимом кроме backup. Новая привязка к архиву, который не принимает записи, — отказ
  function archiveRowProblem(x, main, was, ctx) {
    const a = ctx.byId("archives", x.archiveId);
    if (!a) return null;
    const spec = ctx.specOf(a);
    const field = main ? "archiveId" : "extraArchives";
    if (main && x.recordMode === "backup") return ctx.problem(422, "NOT_SUPPORTED", "Резерв на сбой — только дополнительная запись", { field: "recordMode" });
    if (main ? !spec.recordModes.some((m) => m !== "backup") : !spec.recordModes.length) return ctx.problem(422, "NOT_SUPPORTED", `На архив вида ${a.kind} камера не привязывается`, { field });
    if (x.recordMode && x.recordMode !== "none" && !spec.recordModes.includes(x.recordMode)) return ctx.problem(422, "NOT_SUPPORTED", `Режим ${x.recordMode} на архиве вида ${a.kind} недоступен`, { field: "recordMode" });
    if (a.failover === true && !was) return ctx.problem(422, "NOT_SUPPORTED", "Временный архив резервного сервера сервер ведёт сам", { field });
    if (a.admits === false && !was) return ctx.problem(422, "VALIDATION_FAILED", "Архив не принимает записи", { field });
    return null;
  }
  function recordingProblem(rec, patch, ctx) {
    // Карта камеры w2c (запись storage) — своя запись: режим карты и объём
    if (rec.type === "storage") return cardProblem(rec, patch, ctx);
    if (rec.type !== "camera" || !RECORD_FIELDS.some((k) => k in patch)) return null;
    const next = Object.assign({}, rec, patch);
    const main = next.archiveId ? archiveRowProblem({ archiveId: next.archiveId, recordMode: next.recordMode }, true, next.archiveId === rec.archiveId, ctx) : next.recordMode === "backup" ? ctx.problem(422, "NOT_SUPPORTED", "Резерв на сбой — только дополнительная запись", { field: "recordMode" }) : null;
    if (main) return main;
    for (const x of next.extraArchives || []) {
      const bad = archiveRowProblem(x, false, archiveWrites(rec, x.archiveId), ctx);
      if (bad) return bad;
    }
    const rows = (next.archiveId ? [{ archiveId: next.archiveId, recordMode: next.recordMode, stream: next.stream, replicaFrom: next.replicaFrom, replicaOnDemand: next.replicaOnDemand, retentionDays: next.retentionDays, minDepthDays: next.minDepthDays }] : []).concat(next.extraArchives || []);
    return replicaProblem(rec, rows, ctx) || scheduleProblem(rec, next, rows, ctx) || depthProblem(rows, ctx) || micProblem(rec, patch, ctx);
  }
  // Режим sched без своего расписания записывать нечем. Снятое позже — запись ждёт
  function scheduleProblem(rec, next, rows, ctx) {
    if (!rows.some((x) => x.recordMode === "sched")) return null;
    if (next.recordScheduleId && ctx.byId("schedules", next.recordScheduleId)) return null;
    if (next.recordScheduleId && next.recordScheduleId === rec.recordScheduleId) return null;
    return ctx.problem(422, "VALIDATION_FAILED", "Для записи по расписанию нужно расписание", { field: "recordScheduleId" });
  }
  function depthProblem(rows, ctx) {
    const days = (x) => (x.retentionDays != null ? x.retentionDays : (ctx.byId("archives", x.archiveId) || {}).retentionDays || 0);
    const bad = rows.some((x) => x.minDepthDays != null && days(x) > 0 && x.minDepthDays > days(x));
    return bad ? ctx.problem(422, "VALIDATION_FAILED", "Наименьшая глубина больше срока хранения", { field: "minDepthDays" }) : null;
  }
  function micProblem(rec, patch, ctx) {
    if (patch.audioDeviceId == null || !rec.id) return null;
    const m = ctx.byId("devices", patch.audioDeviceId);
    return m && m.type === "mic" && m.parentId === rec.id ? null : ctx.problem(422, "VALIDATION_FAILED", "Микрофон — запись mic этой камеры", { field: "audioDeviceId" });
  }
  // Карта камеры w2c (запись storage): режим самой карты и её объём — как у тома
  function cardProblem(rec, patch, ctx) {
    if ("recordMode" in patch && !["always", "backup"].includes(patch.recordMode)) return ctx.problem(422, "VALIDATION_FAILED", "У карты — постоянно или только при сбое", { field: "recordMode" });
    return volumePatchProblem(rec, patch, ctx);
  }
  // Встроенное хранилище — под самой камерой или под её регистратором
  const hasBuiltIn = (rec, ctx) => [rec.id, rec.parentId].filter(Boolean).some((id) => ctx.units.byParent(id).some((x) => x.kind === "storage"));
  const archiveRowOf = (rec, archiveId) => (rec.archiveId === archiveId ? rec : (rec.extraArchives || []).find((x) => x.archiveId === archiveId)) || null;
  function replicaProblem(rec, rows, ctx) {
    const bad = (text) => ctx.problem(422, "VALIDATION_FAILED", text, { field: "replicaFrom" });
    const main = (streamsOf(rec)[0] || {}).id;
    const sources = rows.concat(serverWideRows(rec, ctx));
    for (const x of rows) {
      if (x.recordMode !== "replica") continue;
      const from = x.replicaFrom == null ? null : x.replicaFrom;
      if (from === null) {
        // У новой камеры хранилище ещё не найдено: запись дождётся
        if (rec.id && !hasBuiltIn(rec, ctx)) return bad("У камеры нет встроенного хранилища: назовите другой архив");
        if (x.stream != null && main != null && x.stream !== main) return ctx.problem(422, "NOT_SUPPORTED", "Со встроенного хранилища забирается только основной поток", { field: "stream" });
        continue;
      }
      if (from === x.archiveId) return bad("Архив не забирает записи у самого себя");
      const src = sources.find((y) => y.archiveId === from);
      if (!src) {
        const was = archiveRowOf(rec, x.archiveId);
        if (was && was.replicaFrom === from) continue;
        return bad("Источник — другой архив этой камеры");
      }
      const a = ctx.byId("archives", from);
      if (!a || !ctx.specOf(a).replicaSource) return bad("Этот архив источником не бывает");
      if ((src.stream == null ? main : src.stream) !== (x.stream == null ? main : x.stream)) return ctx.problem(422, "VALIDATION_FAILED", "Забирать можно только поток источника", { field: "stream" });
    }
    const next = new Map(rows.filter((x) => x.recordMode === "replica" && x.replicaFrom).map((x) => [x.archiveId, x.replicaFrom]));
    for (const start of next.keys()) {
      const seen = new Set();
      for (let at = start; next.has(at); at = next.get(at)) {
        if (seen.has(at)) return bad("Архивы забирают записи друг у друга");
        seen.add(at);
      }
    }
    return null;
  }
  // Адрес камеры: свой rtspUrl или адрес драйвера по производителю и модели. Правка не оставляет камеру без адреса
  const hasAddress = (d) => !!d.rtspUrl || (!!d.vendor && !!d.model);
  const addressProblem = (rec, patch, ctx) => {
    if (rec.type !== "camera" || rec.parentId || !["rtspUrl", "vendor", "model"].some((k) => k in patch)) return null;
    return hasAddress(Object.assign({}, rec, patch)) ? null : ctx.problem(422, "VALIDATION_FAILED", "Нужен адрес камеры или производитель и модель", { field: "rtspUrl" });
  };
  // Профиль при добавлении — разовый выбор: default — умолчания модели (у встроенного сервера одни на всех), template — копия
  // с камеры той же модели; связи с источником после создания нет
  const MODEL_DEFAULT = { res: "1920x1080", fps: 25 };
  function profileProblem(spec, ctx) {
    if (spec.configMode === "default" && !(spec.vendor && spec.model)) return { code: "VALIDATION_FAILED", field: "configMode" };
    if (spec.configMode !== "template") return null;
    const src = spec.templateId ? ctx.byId("devices", spec.templateId) : null;
    return src && src.type === "camera" && src.vendor === spec.vendor && src.model === spec.model ? null : { code: "VALIDATION_FAILED", field: "templateId" };
  }
  function applyProfile(d, s, ctx) {
    if (s.configMode === "default") Object.assign(d, MODEL_DEFAULT);
    if (s.configMode !== "template") return;
    const src = ctx.byId("devices", s.templateId);
    ["res", "fps", "firmware"].forEach((k) => { if (k in src) d[k] = src[k]; });
    if (src.streams) d.streams = src.streams.map(({ id, name, res, fps, width, height }) => stripUndefined({ id, name, res, fps, width, height, online: true }));
  }
  // Основной поток новой камеры: из Device.res и Device.fps
  const mainStream = (d) => Object.assign({ id: "main", name: "Основной", online: true }, d.res ? { res: d.res, ...sizeOf(d.res) } : {}, d.fps ? { fps: d.fps } : {});
  // Назначение записи камеры w2c и камеры другого кластера: основной приёмник и копии-кластеры. Problem или null — назначено
  function setTarget(rec, body, ctx) {
    const locked = ctx.lockedProblem([rec.id]);
    if (locked) return locked;
    if (body.serverId === null) {
      if (body.copies.length) return ctx.problem(422, "VALIDATION_FAILED", "Назначение снято: копий быть не может", { field: "copies" });
      delete rec.recordingTarget;
      delete rec.serverId;
    } else {
      const s = ctx.byId("servers", body.serverId);
      if (!s || !s.allocated) return ctx.problem(422, "VALIDATION_FAILED", "Нет такого сервера", { field: "serverId" });
      const why = ctx.copiesProblem(s, body.copies);
      if (why) return ctx.problem(422, "VALIDATION_FAILED", why, { field: "copies" });
      if (offline(s)) return ctx.problem(409, "SERVER_OFFLINE", "Сервер не отвечает");
      rec.recordingTarget = { serverId: s.id, copies: clone(body.copies) };
      rec.serverId = s.id;
    }
    ctx.bump(rec);
    ctx.changed("device", rec);
    return null;
  }
  // Правка строк записи не стирает поля сервера (состояние, причина, отставание replica, дни записи): они переходят из прежней строки
  // того же архива; строку только для чтения (архив на весь сервер) не хранят
  function keepRows(rec, patch) {
    if (!patch.extraArchives && !("archiveId" in patch)) return patch;
    const rows = (patch.extraArchives || []).map((x) => {
      const was = (rec.extraArchives || []).find((y) => y.archiveId === x.archiveId);
      const row = Object.assign({}, x);
      ["state", "reason", "replicaLagSec", "depthDays", "readOnly"].forEach((k) => delete row[k]);
      if (was) ["state", "reason", "replicaLagSec", "depthDays"].forEach((k) => { if (k in was) row[k] = was[k]; });
      return row;
    });
    const out = patch.extraArchives ? Object.assign({}, patch, { extraArchives: rows }) : Object.assign({}, patch);
    // Основная запись сменила архив: дни записи (профиль 1.3) идут вместе с архивом — из строки в камеру и из камеры в строку
    if ("archiveId" in patch && patch.archiveId !== rec.archiveId) {
      const row = (rec.extraArchives || []).find((y) => y.archiveId === patch.archiveId);
      out.depthDays = row && row.depthDays != null ? row.depthDays : null;
      const old = rows.find((y) => y.archiveId === rec.archiveId);
      if (old && rec.depthDays != null) old.depthDays = rec.depthDays;
    }
    return out;
  }
  // Правка /units сменила основной архив: дни записи (профиль 1.3) идут вместе с архивом — из прежней строки нового
  // основного в камеру, из камеры в строку прежнего основного. Путь applyPatch делает то же в keepRows (afterSet там нет)
  function moveDepth(d, was) {
    if (!("archiveId" in was) || was.archiveId === d.archiveId) return;
    const old = d.depthDays;
    const src = (was.extraArchives || d.extraArchives || []).find((y) => y.archiveId === d.archiveId);
    if (src && src.depthDays != null) d.depthDays = src.depthDays;
    else delete d.depthDays;
    const row = (d.extraArchives || []).find((y) => y.archiveId === was.archiveId);
    if (row && old != null) {
      d.extraArchives = d.extraArchives.map((y) => (y === row ? Object.assign({}, y, { depthDays: old }) : y));
    }
  }
  // Строки незнакомых видов под камерой (w2c.example/rows и потомки): уходят вместе с ней
  function cameraRows(u, ctx) {
    const out = [];
    const walk = (id) => ctx.units.byParent(id).forEach((x) => {
      if (!ctx.legacy.isDevice(x) && x.kind !== "stream") out.push(x.uid);
      walk(x.uid);
    });
    walk(u.uid);
    return out;
  }

  // Правила (с 0.31.0): условия armed, recording и проверки record, safe, armed судит профиль камеры, а не движок правил.
  // Запись идёт: настроено хранилище и режим не none; пишет сейчас — по recordState (нет поля — не опровергнуто)
  const ruleRecording = (n) => !!n.archiveId && !!n.recordMode && n.recordMode !== "none";
  const ruleRecordsNow = (n) => n.recordState === undefined || n.recordState === "running";
  // Защищённая запись на встроенном сервере: архив записи зашифрован (другой метки защиты у склада нет)
  const ruleArchiveSafe = (id, ctx) => {
    const a = id ? ctx.units.get(id) : null;
    return !!a && !!(a.properties || {}).encrypted;
  };
  function cameraRuleCondition(kind, n, cond) {
    if (kind === "armed") {
      const val = cond.value !== false;
      return !!n.armed === val ? null : { code: val ? "disarmed" : "armed" };
    }
    if (kind === "recording") return ruleRecording(n) ? null : { code: "notRecording" };
    return undefined;
  }
  // Архивы, в которые камера пишет сейчас (контракт 0.64.0, проверки record и safe): основной — режим не none и запись
  // идёт; строка extraArchives — режим не none и state не опровергает запись; backup — только пока основная запись стоит
  // Репликация «По запросу» (профиль 1.14): запись replica из другого архива с replicaOnDemand true сейчас не пишет
  const ruleOnDemand = (x, from) => x.recordMode === "replica" && x.replicaOnDemand === true && !!from;
  const ruleWritingArchives = (n) => {
    const mainNow = ruleRecording(n) && ruleRecordsNow(n) && !ruleOnDemand(n, n.replicaFrom), out = mainNow ? [n.archiveId] : [];
    (n.extraArchives || []).forEach((x) => {
      if (!x.archiveId || !x.recordMode || x.recordMode === "none") return;
      if (ruleOnDemand(x, x.replicaFrom)) return;
      if (x.state !== undefined && x.state !== "running") return;
      if (x.recordMode === "backup" && (mainNow || !n.archiveId)) return;
      out.push(x.archiveId);
    });
    return out;
  };
  // Архив проверки — params.archiveId; нет его — любой архив, в который камера пишет (Axxon One: «Record to» пусто — все архивы)
  const ruleCheckArchives = (n, check) => {
    const id = ((check && check.params) || {}).archiveId, w = ruleWritingArchives(n);
    return id ? w.filter((x) => x === id) : w;
  };
  function cameraRuleCheck(what, n, check, ctx) {
    if (what === "record") return ruleCheckArchives(n, check).length > 0;
    if (what === "safe") return ruleCheckArchives(n, check).some((id) => ruleArchiveSafe(id, ctx));
    if (what === "armed") return !!n.armed;
    return undefined;
  }

  // Архив тревог оператора (профиль 1.9, пункт B1, в Axxon One — «архив по умолчанию»): один из архивов записи камеры —
  // основной (archiveId) или строка extraArchives. Нет значения — основной. Проверка — только когда правка называет поле:
  // правка архивов, которая снимает архив тревог, проходит, и значения больше нет (view)
  const alarmArchives = (rec) => [rec.archiveId].concat((rec.extraArchives || []).map((x) => x.archiveId)).filter(Boolean);
  function alarmArchiveProblem(rec, set, ctx) {
    if (set.alarmArchiveId == null) return null;
    const next = Object.assign({}, rec, "archiveId" in set ? { archiveId: set.archiveId } : {}, "extraArchives" in set ? { extraArchives: set.extraArchives } : {});
    return alarmArchives(next).includes(set.alarmArchiveId) ? null : ctx.problem(422, "VALIDATION_FAILED", "Архив тревог — один из архивов записи камеры", { field: "alarmArchiveId" });
  }
  const camera = {
    ruleCondition: cameraRuleCondition, ruleCheck: cameraRuleCheck,
    RECORD_FIELDS, SOURCE_GONE, recordingProblem, cardProblem, serverWideRows, serverWideChanged, replicaView, detKindsOf, hasBuiltIn,
    archiveRowOf, hasAddress, addressProblem, profileProblem, applyProfile, mainStream, setTarget, keepRows, writes: archiveWrites,
    // Ответ ядра: строки архива на весь сервер (readOnly) — в properties.extraArchives, состояние записи и виды детекторов —
    // в status.observed (recordState, recordReason, replicaLagSec, detectorKinds); у режима не replica источника и replicaOnDemand в ответе нет
    view(out, ctx) {
      const u = ctx.units.get(out.uid);
      if (!u) return out;
      const obs = Object.assign({}, (out.status || {}).observed);
      const o = cameraShow(Object.assign({}, out.properties, obs), recOf(u, ctx), ctx, () => detKindsByStore(u.uid, ctx));
      ["extraArchives", "replicaFrom", "replicaOnDemand"].forEach((k) => {
        if (k in o) out.properties[k] = o[k];
        else delete out.properties[k];
      });
      ["replicaLagSec", "recordState", "recordReason", "detectorKinds"].forEach((k) => {
        if (k in o) obs[k] = o[k];
        else delete obs[k];
      });
      // Архив тревог (профиль 1.9): архива уже нет среди архивов записи камеры — значения нет, тревоги идут в основной
      if (out.properties.alarmArchiveId != null && !alarmArchives(recOf(u, ctx)).includes(out.properties.alarmArchiveId)) delete out.properties.alarmArchiveId;
      out.status = Object.assign({}, out.status, { observed: obs });
      return out;
    },
    // Узел дерева: камера-кластер (без родителя и сервера) — сама себе член домена, её дети приходят от её серверов:
    // у узла «может быть» дети. Сервер — свойство serverId или status.observed.serverId (камера w2c). Остальное решает
    // движок дерева (undefined)
    treeHasChildren: (u) => (!u.parentId && !(u.properties || {}).serverId && !((u.status || {}).observed || {}).serverId ? true : undefined),
    // Камере без регистратора нужен адрес; запись — по правилам вида хранилища; профиль при добавлении (x-transient)
    beforeCreate(u, parent, ctx) {
      const s = specOf(u);
      if (!parent && !hasAddress(s)) return ctx.problem(422, "VALIDATION_FAILED", "Нужен адрес камеры или производитель и модель", { field: "rtspUrl" });
      const bad = recordingProblem({ type: "camera" }, s, ctx) || alarmArchiveProblem({}, s, ctx);
      if (bad) return bad;
      const prof = profileProblem(Object.assign({}, s, rowProps(u)), ctx);
      return prof ? ctx.problem(422, prof.code, "Профиль при добавлении не подходит", { field: prof.field }) : null;
    },
    // Создана: профиль при добавлении и основной поток (дочерний объект вида stream). Правка res, fps — это основной поток
    afterSet(u, before, ctx) {
      const d = recOf(u, ctx);
      if (before) {
        // Режим записи камеры решает mode встроенного хранилища: хранилище сообщает, что оно изменилось (vms.edge/1)
        const was = before.properties || {};
        // Пользователь сам поменял режим или архив: сервер забывает, что помнил
        if (["recordMode", "archiveId"].some((k) => k in was)) edgeMemo(ctx).delete(u.uid);
        if (["recordMode", "replicaFrom", "archiveId"].some((k) => k in was)) {
          const st = edgeStorageOf(u, ctx);
          if (st) edgeChanged(st, ctx);
        }
        moveDepth(d, was);
        // Архив тревог (профиль 1.9): правка сняла архив с камеры — значение снимается и с записи: архив, который вернули
        // позже, архивом тревог сам не станет
        if (props(u).alarmArchiveId != null && !alarmArchives(d).includes(props(u).alarmArchiveId)) delete props(u).alarmArchiveId;
        // Стенд: правку параметра драйвера сервер передал камере — дальше камера сообщает на readConfig новое значение
        const told = ((ctx.db.stand || {}).deviceConfig || {})[u.uid];
        if (told) Object.keys(was).forEach((k) => delete told[k]);
        return syncMain(d, was);
      }
      applyProfile(d, Object.assign({}, rowProps(u), { vendor: d.vendor, model: d.model }), ctx);
      if (!streamsOf(d).length) d.streams = [mainStream(d)];
    },
    // Адрес, разрешение и поток записи, запись по правилам вида хранилища. Шаг операции проверяет запись по всему плану
    // камеры (ctx.plan — правки этого и следующих шагов): режим и источник в разных шагах — одна запись
    beforeSet(u, patch, whole, ctx) {
      const rec = recOf(u, ctx), set = flat(patch);
      const bad = addressProblem(rec, set, ctx) || videoProblem(rec, set, ctx) || recordingProblem(rec, ctx.plan ? flat(ctx.plan) : set, ctx) || moveClash(rec, set, ctx) || alarmArchiveProblem(rec, ctx.plan ? flat(ctx.plan) : set, ctx);
      // Правка приводится к виду записи (patch — копия зовущего): поля сервера в строках записи остаются
      if (!bad && patch.properties && patch.properties.extraArchives) patch.properties.extraArchives = keepRows(rec, { extraArchives: patch.properties.extraArchives }).extraArchives;
      return bad;
    },
    dependents: (u, ctx) => ({ remove: cameraRows(u, ctx), detach: [] }),
  };
  // Умолчания модели у встроенного сервера одни на всех: основной поток — MODEL_DEFAULT, остальные — SUB_DEFAULT.
  // Разрешение — из вариантов устройства, если устройство их назвало и умолчания среди них нет. Варианты основного потока
  // хранит запись камеры (Device.resOptions), а не объект потока: основной поток — это Device.res
  const SUB_DEFAULT = { res: "640x360", fps: 25 };
  // Кодек, битрейт и опорный кадр по умолчанию (профиль vms.camera/1 1.6): основной поток и остальные
  const CODEC_DEFAULT = [
    { codec: "H.264", codecProfile: "high", bitrateMode: "vbr", bitrateKbps: 4096, quality: 5, gopFrames: 50 },
    { codec: "H.264", codecProfile: "main", bitrateMode: "vbr", bitrateKbps: 512, quality: 5, gopFrames: 50 },
  ];
  // Параметры потока, которые камера хранит у себя и сообщает на readConfig (кроме res и fps)
  const STREAM_DEV = ["codec", "codecProfile", "bitrateMode", "bitrateKbps", "quality", "gopFrames"];
  // Параметры драйвера камеры, которые камера хранит у себя: x-dev в схеме объекта
  const camDevNames = (u, ctx) => {
    const sch = ctx.kinds.unitSchema && ctx.kinds.unitSchema(u.kind, props(u));
    return Object.entries((sch && sch.properties) || {}).filter(([, p]) => p && p["x-dev"]).map(([f]) => f);
  };
  function streamDefault(p, i, camOpts) {
    const d = Object.assign({}, i ? SUB_DEFAULT : MODEL_DEFAULT, CODEC_DEFAULT[i ? 1 : 0]), opts = p.resOptions || (i ? null : camOpts);
    if (opts && opts.length && !opts.includes(d.res)) d.res = opts[0];
    return d;
  }
  const camStreamUnits = (u, ctx) => ctx.units.byParent(u.uid).filter((x) => x.kind === "stream").sort((a, b) => streamNo(a.uid) - streamNo(b.uid));

  /* ===== vms.stream/1 — поток камеры: дочерний объект вида stream; основной поток — Device.res и Device.fps ===== */

  const RES = /^(\d+)x(\d+)$/;
  const sizeOf = (res) => {
    const m = RES.exec(res || "");
    return m ? { width: Number(m[1]), height: Number(m[2]) } : {};
  };
  const streamsOf = (rec) => rec.streams || [];
  // Разрешение — из вариантов устройства, если устройство их назвало
  const resProblem = (options, res, ctx) => (res != null && options && !options.includes(res) ? ctx.problem(422, "VALIDATION_FAILED", `Разрешение ${res} камера не поддерживает`, { field: "res" }) : null);
  // Поток записи — один из потоков камеры
  function streamRefProblem(rec, patch, ctx) {
    if (!rec.streams) return null;
    const known = (id) => id == null || rec.streams.some((s) => s.id === id);
    if ("stream" in patch && !known(patch.stream)) return ctx.problem(422, "VALIDATION_FAILED", `Нет потока ${patch.stream}`, { field: "stream" });
    return (patch.extraArchives || []).some((x) => !known(x.stream)) ? ctx.problem(422, "VALIDATION_FAILED", "Нет такого потока", { field: "extraArchives" }) : null;
  }
  const videoProblem = (rec, patch, ctx) => resProblem(rec.resOptions, patch.res, ctx) || streamRefProblem(rec, patch, ctx);
  // Device.res, Device.fps — это основной поток
  function syncMain(rec, patch) {
    const main = streamsOf(rec)[0];
    if (!main || !("res" in patch || "fps" in patch)) return;
    ["res", "fps"].forEach((k) => { if (k in rec) main[k] = rec[k]; else delete main[k]; });
    Object.assign(main, sizeOf(main.res));
  }
  // Поток используется записью камеры или её детектором
  const streamUsed = (rec, id, ctx) => rec.stream === id || (rec.extraArchives || []).some((x) => x.stream === id) || ctx.db.devices.some((d) => d.parentId === rec.id && d.stream === id);
  const nextStreamId = (rec) => {
    let n = 1;
    while (streamsOf(rec).some((s) => s.id === `s${n}`)) n++;
    return `s${n}`;
  };
  // Новый поток, правка, снятие: Problem или новый состав потоков (старые пути /devices/{id}/streams; применяет сервер)
  function streamAdd(rec, body, ctx) {
    if (!trimmed(body.name)) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя потока", { field: "name" });
    const locked = ctx.lockedProblem([rec.id]);
    if (locked) return locked;
    return streamsOf(rec).concat(Object.assign({ id: nextStreamId(rec), online: true }, clone(body), { name: body.name.trim() }, sizeOf(body.res)));
  }
  function streamEdit(rec, st, body, ctx) {
    if ("name" in body && !trimmed(body.name)) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя потока", { field: "name" });
    const bad = resProblem(st.resOptions, body.res, ctx) || ctx.lockedProblem([rec.id]);
    if (bad) return bad;
    return streamsOf(rec).map((s) => (s === st ? Object.assign(clone(s), clone(body), sizeOf(body.res)) : clone(s)));
  }
  function streamDropProblem(rec, streamId, ctx) {
    const i = streamsOf(rec).findIndex((s) => s.id === streamId);
    if (i === 0) return ctx.problem(422, "NOT_SUPPORTED", "Основной поток не удаляется", { field: "streamId" });
    if (streamUsed(rec, streamId, ctx)) return ctx.problem(422, "VALIDATION_FAILED", "Поток используется записью или детектором", { field: "stream" });
    return ctx.lockedProblem([rec.id]);
  }
  // uid потока: uid камеры с номером потока во второй группе (30000013-0001-…)
  const streamUid = (cam, n) => `${cam.slice(0, 9)}${String(n).padStart(4, "0")}${cam.slice(13)}`;
  const streamNo = (uid) => parseInt(uid.slice(9, 13), 10) || 0;
  // Номер потока на устройстве (vms.stream/1 1.4, пробел F51): номер — из streamingIdOptions потока. Номер другого потока
  // камеры без своего прежнего номера отдать в обмен нечего — отказ
  const sidProblem = (u, p, ctx) => {
    if (!("streamingId" in p) || p.streamingId == null) return null;
    const opts = props(u).streamingIdOptions, field = "/properties/streamingId";
    if (Array.isArray(opts) && !opts.includes(p.streamingId)) return ctx.problem(422, "VALIDATION_FAILED", "Номера нет в streamingIdOptions потока", { field, params: { reason: "notOption" } });
    const busy = props(u).streamingId == null && ctx.units.byParent(u.parentId).some((x) => x.kind === "stream" && x.uid !== u.uid && props(x).streamingId === p.streamingId);
    return busy ? ctx.problem(422, "VALIDATION_FAILED", "Номер занят другим потоком камеры, а своего номера для обмена у потока нет", { field, params: { reason: "busy" } }) : null;
  };
  const camOfStream = (u, ctx) => (u.parentId ? ctx.byId("devices", u.parentId) : null);

  const stream = {
    sizeOf, streamsOf, resProblem, streamRefProblem, videoProblem, syncMain, add: streamAdd, edit: streamEdit, dropProblem: streamDropProblem,
    // uid нового потока — по камере, следующий номер
    newUid(u, parent, ctx) {
      const n = ctx.units.byParent(parent.uid).filter((x) => x.kind === "stream").reduce((m, x) => Math.max(m, streamNo(x.uid)), 0);
      return streamUid(parent.uid, n + 1);
    },
    // Поток путём ядра: имя обязательно, код потока (streamId) и размер кадра выдаёт сервер; над камерой не идёт операция
    beforeCreate(u, parent, ctx) {
      if (!trimmed(u.name)) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя потока", { field: "name" });
      const cam = parent && !parent.fresh ? recOf(parent, ctx) : null;
      const locked = cam ? ctx.lockedProblem([cam.id]) : null;
      if (locked) return locked;
      u.name = trimmed(u.name);
      Object.assign(props(u), { streamId: cam ? nextStreamId(cam) : `s${Date.now() % 1000}` }, sizeOf(props(u).res));
      statusOf(u).link = "online";
      return null;
    },
    beforeSet(u, patch, whole, ctx) {
      const cam = camOfStream(u, ctx);
      const p = (patch && patch.properties) || {};
      return sidProblem(u, p, ctx) || resProblem(props(u).resOptions, p.res, ctx) || (cam ? ctx.lockedProblem([cam.id]) : null);
    },
    // Размер кадра — по разрешению; основной поток — это Device.res и Device.fps камеры
    afterSet(u, before, ctx) {
      if (!before || !before.properties) return;
      const p = props(u);
      // Номер потока на устройстве (профиль 1.4, пробел F51): номер, который уже у другого потока камеры, уходит тому в обмен на прежний
      const was = before.properties.streamingId;
      if ("streamingId" in before.properties && was != null && p.streamingId != null && p.streamingId !== was) {
        ctx.units.byParent(u.parentId).filter((x) => x.kind === "stream" && x.uid !== u.uid && props(x).streamingId === p.streamingId).forEach((x) => {
          props(x).streamingId = was;
          ctx.bump(x);
          ctx.send("entity.changed", { kind: x.kind, entityId: x.uid, version: x.version });
        });
      }
      if ("res" in before.properties) {
        delete p.width;
        delete p.height;
        Object.assign(p, sizeOf(p.res));
      }
      // Стенд: правку потока сервер передал камере — дальше камера сообщает на readConfig новое значение (stand.deviceConfig)
      const told = ((ctx.db.stand || {}).deviceConfig || {})[u.uid];
      if (told) ["res", "fps", ...STREAM_DEV].forEach((k) => { if (k in before.properties) delete told[k]; });
      const cam = camOfStream(u, ctx);
      const main = cam && streamsOf(cam)[0];
      if (!main || main.id !== p.streamId || !("res" in before.properties || "fps" in before.properties)) return;
      ["res", "fps"].forEach((k) => {
        if (k in p) cam[k] = p[k];
        else delete cam[k];
      });
      ctx.bump(cam);
      ctx.changed("device", cam);
    },
    beforeDelete(u, params, ctx) {
      const cam = camOfStream(u, ctx);
      return cam ? streamDropProblem(cam, props(u).streamId, ctx) : null;
    },
  };

  /* ===== vms.detector/1 — детектор: шаблон камеры, зона, чувствительность, несовместимые на одном канале ===== */

  const detOption = (d, cam, ctx) => ((cam || parentRec(d, ctx) || {}).detectorOptions || []).find((o) => o.template === d.template) || null;
  function zoneProblem(z, ctx) {
    if (!z) return null;
    const n = z.points.length;
    // С 0.15.0: polyline — ломаная из 2–64 точек
    const fits = (z.shape === "polygon" ? n >= 3 : z.shape === "polyline" ? n >= 2 && n <= 64 : n === 2) && z.points.every((p) => p.length === 2 && p.every((v) => v >= 0 && v <= 1));
    return fits ? null : ctx.problem(422, "VALIDATION_FAILED", "Зона: rect и line — две точки, polygon — от трёх, polyline — от двух до 64, доли от 0 до 1", { field: "zone" });
  }
  // С 0.15.0: передняя сторона зоны (frontEdge) — номер отрезка, он меньше числа точек. Зоны записи целиком: zone и extraZones.
  // {field, params} или null
  const frontEdgeErr = (whole) => {
    const bad = (at) => ({ field: `/properties/${at}/frontEdge`, params: { reason: "frontEdge" } });
    const over = (z) => z && typeof z.frontEdge === "number" && Array.isArray(z.points) && z.frontEdge >= z.points.length;
    if (over(whole.zone)) return bad("zone");
    const i = (whole.extraZones || []).findIndex(over);
    return i >= 0 ? bad(`extraZones/${i}`) : null;
  };
  // С профиля 1.18: прямоугольник в extraZones (shape: rect) — 4 точки по осям: две пары углов с общими x и y. Нет shape — многоугольник, как раньше
  const rectZoneErr = (whole) => {
    // Ровно два x и два y, четыре разных угла, соседние точки делят x или y: углы идут по кругу
    const ok = (p) => p.length === 4 && new Set(p.map((q) => q[0])).size === 2 && new Set(p.map((q) => q[1])).size === 2 && new Set(p.map((q) => `${q[0]},${q[1]}`)).size === 4 && p.every((q, i) => { const n = p[(i + 1) % 4]; return q[0] === n[0] || q[1] === n[1]; });
    const axis = (z) => z && z.shape === "rect" && Array.isArray(z.points) && !ok(z.points);
    const i = (whole.extraZones || []).findIndex(axis);
    return i >= 0 ? { field: `/properties/extraZones/${i}`, params: { reason: "rectZone" } } : null;
  };
  // С 0.15.0: шаг сканирующего окна не больше окна
  const scanErr = (w) => {
    const side = w && [["stepWidth", "width"], ["stepHeight", "height"]].find(([st, sz]) => typeof w[st] === "number" && w[st] > w[sz]);
    return side ? { field: `/properties/scanWindow/${side[0]}`, params: { reason: "stepAboveWindow" } } : null;
  };
  // Чувствительность — своя у детектора; настройки нет — и поля нет
  function sensProblem(d, value, cam, ctx) {
    const o = detOption(d, cam, ctx);
    if (value == null || !o) return null;
    if (o.sensitivityMin == null) return ctx.problem(422, "NOT_SUPPORTED", "У детектора нет чувствительности", { field: "sensitivity" });
    return value < o.sensitivityMin || value > o.sensitivityMax ? ctx.problem(422, "VALIDATION_FAILED", `Чувствительность от ${o.sensitivityMin} до ${o.sensitivityMax}`, { field: "sensitivity" }) : null;
  }
  // Включённый детектор, с которым этот на одном канале вместе не работает
  function conflictWith(d, cam, ctx) {
    const own = detOption(d, cam, ctx);
    if (!own) return null;
    return ctx.db.devices.find((x) => {
      if (x.parentId !== (cam ? cam.id : d.parentId) || x.id === d.id || x.type !== "det" || x.enabled === false) return false;
      const o = detOption(x, cam, ctx);
      return !!o && ((own.conflicts || []).includes(o.template) || (o.conflicts || []).includes(own.template));
    }) || null;
  }
  const conflictParams = (x) => ({ reason: "incompatible", with: [x.id] }); // с 0.22.0 массив, как у akParams
  // С 0.21.0: несовместимые виды серверных детекторов (analyticsKind). Охват — сервер расчёта: пакет распознавания лиц ставят
  // на компьютер сервера. Сервер детектора — свой serverId или сервер камеры. С 0.30.0 список — x-conflicts {значение: [значения]}
  // у свойства analyticsKind вида детектора (расширение vms.detector/1); у вида без x-conflicts несовместимых нет
  const akOf = (p) => (p && !p.builtin && p.detectorKind === "other" ? p.analyticsKind : null);
  const akConflicts = (ctx) => {
    const ak = (((ctx.kinds.get("det") || {}).schema || {}).properties || {}).analyticsKind || {};
    return Object.entries(ak["x-conflicts"] || {}).map(([analyticsKind, conflicts]) => ({ analyticsKind, conflicts }));
  };
  const akBad = (a, b, ctx) => akConflicts(ctx).some((c) => (c.analyticsKind === a && (c.conflicts || []).includes(b)) || (c.analyticsKind === b && (c.conflicts || []).includes(a)));
  const detServerId = (p, cam, ctx) => (p.serverId ? p.serverId : ((cam ? serverOf(cam, ctx) : serverOf(p, ctx)) || {}).id || null);
  // Включённые детекторы несовместимого вида на том же сервере. p — свойства детектора целиком (с parentId), self — его uid.
  // sid — сервер, если он известен иначе (новая камера той же строки, перенос камеры); skip(x) — кого не считать
  function akClash(p, self, cam, ctx, sid, skip) {
    const ak = akOf(p), srv = ak && (sid || detServerId(p, cam, ctx));
    if (!srv) return [];
    return ctx.db.devices.filter((x) => x.type === "det" && x.id !== self && x.enabled !== false && !(skip && skip(x)) && akOf(x) && akBad(ak, akOf(x), ctx) && detServerId(x, null, ctx) === srv);
  }
  const akParams = (list) => ({ reason: "incompatible", with: list.map((x) => x.id).filter(Boolean) });
  // Новый детектор: склад и, у новой камеры, соседние детекторы той же строки (у них ещё нет uid: with пуст)
  function freshClash(spec, cam, fresh, ctx) {
    const p = Object.assign({}, spec, { parentId: cam ? cam.id : undefined });
    if (!fresh) return akClash(p, null, cam, ctx);
    const sid = spec.serverId || (fresh.properties || {}).serverId;
    const kin = (fresh.rows || []).filter((r) => r.kind === "det" && (r.properties || {}).enabled !== false && akOf(r.properties) && akOf(p) && akBad(akOf(p), akOf(r.properties), ctx));
    const out = sid ? akClash(p, null, null, ctx, sid) : [];
    return out.length || !kin.length ? out : kin.map(() => ({}));
  }
  // С 0.12.0: пара min/max — меньшее не выше большего. objectSize — [ширина, высота], plateWidth — число; с профиля 1.4 и objectSpeed — число. {field, params} или null
  const aboveMax = (lo, hi) => (Array.isArray(lo) ? Array.isArray(hi) && lo.some((v, i) => v > hi[i]) : typeof lo === "number" && typeof hi === "number" && lo > hi);
  const rangeErr = (obj, name) => {
    const r = obj && obj[name];
    return r && aboveMax(r.min, r.max) ? { field: `/properties/${name}/min`, params: { reason: "minAboveMax" } } : null;
  };
  // Новые настройки детектора (objectSize, plateWidth, analyticsKind) по записи целиком: {field, params} или null. analyticsKind
  // действует только при detectorKind: other; сервер не отказывает и не сбрасывает его, когда старый клиент меняет detectorKind
  // С профиля 1.5 (контракт 0.41.0): lists — списки лиц (facelist) у детектора лиц, списки номеров (platelist) у детектора номеров
  // (lpr); у остальных семейств списков нет. {field, params} или null. Список — объект склада нужного вида
  const FACE_KINDS = ["faceTV", "faceVA", "faceVL"];
  const listKind = (p) => (p.detectorKind === "lpr" ? "platelist" : p.detectorKind === "other" && FACE_KINDS.includes(p.analyticsKind) ? "facelist" : null);
  const listsErr = (whole, ctx) => {
    const lists = Array.isArray(whole.lists) ? whole.lists : [];
    if (!lists.length && whole.checkLists !== true) return null;
    const want = listKind(whole);
    if (!want) return { field: lists.length ? "/properties/lists" : "/properties/checkLists", params: { reason: "notFamily" } };
    for (let i = 0; i < lists.length; i++) {
      const u = ctx.units.get(lists[i]);
      if (!u || u.kind !== want) return { field: `/properties/lists/${i}`, params: { reason: u ? "wrongKind" : "unknownList", kind: want, uid: lists[i] } };
    }
    return null;
  };
  // С профиля 1.8: счётчик посетителей (analyticsKind: visitorsCounter) — секторы zone (область 1) и zoneTo
  // (область 2), счёт людей в помещении. У другого семейства этих полей нет; zone у счётчика — rect или polygon, не линия.
  // Судим только поля, которые задаёт запрос: смена семейства хранимые значения не трогает. {field, params} или null
  const COUNTER_FIELDS = ["zoneTo", "indoorCount", "indoorMax", "indoorStart"];
  const isCounter = (p) => p.detectorKind === "other" && !p.builtin && p.analyticsKind === "visitorsCounter";
  const counterErr = (whole, set) => {
    const asked = COUNTER_FIELDS.filter((k) => set[k] != null);
    if (!asked.length && !(isCounter(whole) && set.zone != null)) return null;
    if (!isCounter(whole)) return asked.length ? { field: `/properties/${asked[0]}`, params: { reason: "notCounter" } } : null;
    const shape = (whole.zone || {}).shape;
    return shape === "line" || shape === "polyline" ? { field: "/properties/zone", params: { reason: "shape" } } : null;
  };
  // С профиля 1.9 (пробел CX2): neuralNet у нейросетевого трекера (analyticsKind: neural) и neuralFilter у трекера объектов (tracker).
  // Судим только то, что задаёт запрос (и смену вида аналитики): хранимые значения не трогаем. Три отказа:
  // - включённый нейрофильтр без файла: 422 VALIDATION_FAILED, /properties/neuralFilter/file;
  // - файл не работает на процессоре: 422 VALIDATION_FAILED, /properties/<блок>/processor, params.processors — процессоры файла
  //   (файл из перечня сервера: neural.listModels; о файле вне перечня сервер ничего не знает и не судит);
  // - свой файл на сервере Windows: 422 NOT_SUPPORTED, /properties/<блок>/file (у ppeNets — /segmentation или /classification/<n>/file), params.reason os.
  // Сервер детектора — свой serverId или сервер камеры. {code, field, params, text} или null
  // Первые два отказа у neuralNet и neuralFilter — только у видов профиля 1.9 (neural и tracker). 1.22 добавил их детектору поз, нейросчётчику,
  // остановившемуся объекту и нейрофильтру нейросетевого трекера; 1.23 снял: новый отказ на прежнем запросе ломает клиента. Предупреждает интерфейс
  // С профиля 1.23: ppeNets — у детектора средств защиты, те же проверки процессора и сервера Windows для каждого его файла
  const NEURAL_BLOCKS = [["neuralNet", ["neural"]], ["neuralFilter", ["tracker"]], ["ppeNets", ["ppe"]]];
  // Вид аналитики серверного детектора для сверки со списками видов: privacy — свой detectorKind, other — analyticsKind, встроенный и прочие — null
  const famOf = (p) => (p.detectorKind === "privacy" ? "privacy" : p.detectorKind === "other" && !p.builtin ? p.analyticsKind : null);
  // Файлы блока: [путь после /properties/<блок>, файл]. У ppeNets — файл сегментации и файлы классификации
  const blockFiles = (name, blk) => (name === "ppeNets"
    ? [["segmentation", blk.segmentation]].concat((Array.isArray(blk.classification) ? blk.classification : []).map((c, i) => [`classification/${i}/file`, c && c.file]))
    : [["file", blk.file]]);
  const neuralServer = (spec, cam, fresh, ctx) => {
    const sid = detServerId(Object.assign({}, spec, { serverId: spec.serverId || (fresh && (fresh.properties || {}).serverId) || undefined }), cam, ctx);
    return sid ? ctx.byId("servers", sid) : null;
  };
  const neuralErr = (whole, set, srv, ctx) => {
    for (const [name, kinds] of NEURAL_BLOCKS) {
      const blk = whole[name], asked = set[name] && typeof set[name] === "object" ? set[name] : null;
      if (!blk || typeof blk !== "object") continue;
      const at = `/properties/${name}`;
      const own = asked ? blockFiles(name, asked).find(([, f]) => typeof f === "string" && f) : null;
      if (own && srv && srv.os === "windows") return { code: "NOT_SUPPORTED", field: `${at}/${own[0]}`, params: { reason: "os" }, text: "Свой файл нейросети есть только у сервера Linux" };
      if (!kinds.includes(famOf(whole)) || !(asked || set.analyticsKind != null)) continue;
      if (name === "neuralFilter" && blk.enabled === true && !blk.file) return { code: "VALIDATION_FAILED", field: `${at}/file`, params: { reason: "required" }, text: "Включённому нейрофильтру нужен файл" };
      for (const [, file] of blockFiles(name, blk)) {
        const m = file ? modelAt(file, ctx) : null;
        if (m && m.processors && !m.processors.includes(blk.processor || "cpu")) return { code: "VALIDATION_FAILED", field: `${at}/processor`, params: { reason: "processor", processors: m.processors.slice() }, text: "Файл не работает на этом процессоре" };
      }
    }
    return null;
  };
  // С профиля 1.10 (пробелы C7, C9, C18, C25): поля, которые судим, только когда их задаёт запрос (смена семейства хранимые не трогает).
  // Все отказы — 422 VALIDATION_FAILED, field /properties/<поле>, params.reason:
  // - levelingRods: fewRods (одна или две рейки), collinear (основания всех реек на одной прямой), notCalibration (не трекер);
  // - decoder: noDevice (gpu, npu — у сервера детектора нет такого устройства); processor: unknownDevice (params.devices — id устройств);
  // - externalRecognizer (с 1.12): notFace; unknownRecognizer — не recognizer.ext или служба другого сервера;
  // - liveness, faceAttributes: notFace; countries (с 1.16 — и у vehicleRR), vehicleAttributes: notPlate; repeatFilter: notRepeat; maskParts: notPrivacy.
  // Устройства — computeDevices сервера детектора; сервер не известен — устройства не судим. {code, field, params, text} или null
  const CALIB_KINDS = ["tracker", "neural", "humanTracker", "pose"];
  const isFaceDet = (p) => p.detectorKind === "other" && FACE_KINDS.includes(p.analyticsKind);
  const isVehicleRR = (p) => p.detectorKind === "other" && !p.builtin && p.analyticsKind === "vehicleRR";
  const calibOk = (p) => p.detectorKind === "other" && !p.builtin && CALIB_KINDS.includes(p.analyticsKind);
  const B2_TEXT = {
    fewRods: "Нужно не меньше трёх нивелирных реек", collinear: "Основания реек лежат на одной прямой", notCalibration: "Калибровка перспективы есть только у трекеров и детекторов поз",
    noDevice: "У сервера детектора нет такого устройства для декодера", unknownDevice: "У сервера детектора нет такого устройства",
    notFace: "Это поле есть только у детектора лиц", notPlate: "Это поле есть только у детектора номеров", notRepeat: "Фильтр повторов есть только у детекторов лиц и номеров",
    notPrivacy: "Это поле есть только у маскирования по людям", unknownRecognizer: "Такого внешнего распознавателя нет на сервере детектора",
    notThisKind: "Это поле есть только у другого вида детектора", range: "Значение вне пределов, которые у этого вида детектора",
    notPeopleCounter: "Прямоугольник с секторами есть только у счётчика людей", emptyRect: "У прямоугольника счётчика нет ширины или высоты",
    notWater: "Шкала и линии есть только у детектора уровня воды", notProfileM: "Настройки правила есть только у встроенного детектора с правилом ONVIF Profile M", minAboveMax: "Наименьшее значение шкалы не меньше наибольшего",
    pipelineShape: "Зона составного детектора — прямоугольник или многоугольник, не линия", unknownBackend: "Такого движка в системе нет",
    noQuestion: "Включённой проверке через VLM нужен вопрос", lowAboveHigh: "Нижняя граница выше верхней", noModel: "В системе нет модели VLM",
    visibleAboveMax: "Видимый низ шкалы выше видимого верха", sameRays: "Лучи секторов совпадают: секторов нет" };
  const b2 = (name, reason, params) => ({ code: "VALIDATION_FAILED", field: `/properties/${name}`, params: Object.assign({ reason }, params || {}), text: B2_TEXT[reason] });
  const computeServerDevices = (srv, ctx) => {
    const su = srv && ctx.units.get(srv.id);
    return su ? computeOf(props(su), (su.status || {}).observed, su.uid) : null;
  };
  const sameLine = (pts) => pts.every((q) => Math.abs((pts[1][0] - pts[0][0]) * (q[1] - pts[0][1]) - (pts[1][1] - pts[0][1]) * (q[0] - pts[0][0])) < 1e-9);
  // С профиля 1.16: ruleParams — настройки правила ONVIF Profile M по ruleSchema шаблона камеры (vms.camera/1 1.17).
  // Судим, только когда запрос задаёт поле. Отказы — 422 VALIDATION_FAILED: notProfileM (не встроенный детектор Profile M),
  // /properties/ruleParams/<ключ> (неизвестный ключ, тип, enum, minimum, maximum). {code, field, params, text} или null
  const ruleParamsErr = (whole, set, opt) => {
    if (set.ruleParams == null) return null;
    if (!whole.builtin || !opt || opt.profileM !== true) return b2("ruleParams", "notProfileM");
    const sch = (opt.ruleSchema || {}).properties || {}, at = (k) => `/properties/ruleParams/${k}`;
    for (const [k, v] of Object.entries(set.ruleParams)) {
      // null — сброс настройки к значению устройства (JSON Merge Patch)
      if (v === null) continue;
      const r = sch[k], bad = (reason, text) => ({ code: "VALIDATION_FAILED", field: at(k), params: { reason }, text });
      if (!r) return bad("unknownRule", "У правила нет такой настройки");
      const num = r.type === "integer" || r.type === "number";
      if (r.type === "integer" ? !Number.isInteger(v) : r.type === "number" ? typeof v !== "number" || !Number.isFinite(v) : r.type === "boolean" ? typeof v !== "boolean" : r.type === "string" ? typeof v !== "string" : false) return bad("type", "Значение не того типа, который назвало устройство");
      if (Array.isArray(r.enum) && !r.enum.includes(v)) return bad("enum", "Такого значения устройство не назвало");
      if (num && ((typeof r.minimum === "number" && v < r.minimum) || (typeof r.maximum === "number" && v > r.maximum))) return bad("range", "Значение вне границ, которые назвало устройство");
    }
    return null;
  };
  // С профиля 1.23: пределы полей по виду детектора. Схема объекта (GET /units/{uid}/schema) отдаёт их интерфейсу (хук unitSchema), сервер судит их
  // только когда запрос задаёт поле (detB2Err): хранимое значение другого вида смене вида и правке других полей не мешает. В описании вида (ветки
  // allOf) пределов по виду нет: описание судит объект целиком, и значение, записанное до смены вида, давало бы отказ по полю, которого в запросе нет
  const FW4 = [0, 640, 1280, 1920], STD4 = ["person", "personTop", "vehicle", "personVehicle"];
  const FW_OLD = { frameWidth: { enum: FW4 } };
  const BRANCH_LIMITS = {
    motion: Object.assign({ analysisFps: { minimum: 0.1 } }, FW_OLD), tracker: Object.assign({ analysisFps: { minimum: 0.1 } }, FW_OLD), neural: Object.assign({ analysisFps: { minimum: 0.1 } }, FW_OLD),
    privacy: FW_OLD, peopleCounter: Object.assign({ "neuralNet.standard": { enum: STD4 } }, FW_OLD), wrongDirection: Object.assign({ "neuralNet.standard": { enum: STD4 } }, FW_OLD),
    pose: { "neuralNet.standard": { enum: STD4 } }, stoppedObject: { "neuralNet.standard": { enum: STD4 } },
    fireSmoke: { confirmFrames: { minimum: 5 }, analysisSensitivity: { minimum: 1, maximum: 99 } }, objectPresence: { confirmFrames: { minimum: 5 }, analysisSensitivity: { minimum: 1, maximum: 99 } },
    neuralCounter: { recognitionThreshold: { minimum: 0.05 } }, fight: { recognitionThreshold: { minimum: 1 } }, humanTracker: { recognitionThreshold: { minimum: 1 } },
    unattendedMoney: { recognitionThreshold: { minimum: 1 } }, floatingObjects: { recognitionThreshold: { minimum: 1 } }, queue: { analysisSensitivity: { minimum: 0.01, maximum: 1 } } };
  const limFam = (p) => (p.detectorKind !== "other" ? p.detectorKind : p.builtin ? null : p.analyticsKind);
  // neuralNet.standard в схеме объекта сужается, но запись не судится: до 1.23 значение вне прежних четырёх было отказом, теперь его принимают
  const limitErr = (whole, set) => {
    const lim = BRANCH_LIMITS[limFam(whole)] || {};
    for (const [k, l] of Object.entries(lim)) {
      const v = set[k];
      if (k.includes(".") || v == null) continue;
      const bad = l.enum ? !l.enum.includes(v) && "enum" : l.minimum != null && v < l.minimum ? "minimum" : l.maximum != null && v > l.maximum && "maximum";
      // keyword и limit — как у отказа по схеме: клиент называет предел теми же словами
      if (bad) return b2(k, "range", bad === "enum" ? { keyword: bad, allowed: l.enum } : { keyword: bad, limit: l[bad] });
    }
    return null;
  };
  // С профиля 1.23: поля видов аналитики — только у своего вида. Судим, когда запрос задаёт поле (null — сброс — не задаёт)
  const NEW_KINDS = {
    fireTarget: ["fireSmoke"], scanMode: ["fireSmoke", "objectPresence"], ignoreMonochrome: ["fireSmoke"], confirmFrames: ["fireSmoke", "objectPresence", "neuralCounter", "ppe", "privacy"],
    analysisSensitivity: ["fireSmoke", "objectPresence", "sceneChange", "queue"], poseModel: ["pose"], alarmCount: ["neuralCounter"], countTrigger: ["neuralCounter"],
    recognitionThreshold: ["neuralCounter", "unattendedMoney", "humanTracker", "fight", "floatingObjects"], objectClasses: ["neuralCounter", "objectPresence"], showObjects: ["neuralCounter", "unattendedMoney"],
    onePerItem: ["ppe"], ppeNets: ["ppe"], minPersonSize: ["ppe"], trackingFps: ["fight"], repeatPauseSec: ["fight", "unattendedMoney"], fightThreshold: ["fight"], distanceSensitivity: ["fight"],
    soundEvent: ["audio"], noiseShare: ["audio"], queueMax: ["queue"], reportSec: ["queue"], personSizePct: ["queue"], codeType: ["barcode"], waterNeural: ["waterLevel"],
    sceneChecks: ["sceneChange"], sceneHoldSec: ["sceneChange"], keyFramesOnly: ["sceneChange"], lostFrames: ["humanTracker"], gapFrames: ["humanTracker"], minDetections: ["humanTracker"],
    personAwaySec: ["unattendedMoney"], colorThreshold: ["floatingObjects"], colorOnly: ["floatingObjects"], objectColor: ["floatingObjects"], sendFaceImages: FACE_KINDS };
  // С профиля 1.25: составной детектор (analyticsKind: rulePipeline), настройки — pipeline. Форму объекта судит схема вида; здесь — то, чего
  // схема не выражает. Судим, когда запрос задаёт pipeline; включённую проверку без модели VLM — когда её включает сам запрос (old — запись до правки;
  // проверка уже была включена — не отказ: клиент вправе прислать pipeline целиком). Модель пропала позже — это faultText. stand.vlm: false — в системе нет модели VLM. Движки — значения встроенного сервера,
  // у другой системы свои: клиент берёт их из схемы объекта. {code, field, params, text} или null
  const BACKENDS = { detectBackend: { openVocabulary: "Открытый словарь", tracker: "Нейросетевой трекер" }, attribute: { openVocabulary: "Открытый словарь", ppe: "Средства защиты" } };
  const isPipeline = (p) => p.detectorKind === "other" && !p.builtin && p.analyticsKind === "rulePipeline";
  const hasVlm = (ctx) => (ctx.db.stand || {}).vlm !== false;
  const pipelineErr = (whole, set, ctx, old) => {
    const own = isPipeline(whole);
    const bad = (path, reason, params, text) => Object.assign(b2("pipeline", reason, params), { field: `/properties/pipeline/${path}`, text: B2_TEXT[text || reason] });
    if (set.pipeline != null && !own) return b2("pipeline", "notThisKind");
    if (!own) return null;
    if (set.params != null) return b2("params", "notThisKind");
    if (set.zone != null && !["rect", "polygon"].includes((whole.zone || {}).shape)) return Object.assign(b2("zone", "shape"), { text: B2_TEXT.pipelineShape });
    if (set.pipeline == null) return null;
    const p = whole.pipeline || {}, v = p.verify || {};
    for (const [path, value, names] of [["detectBackend", p.detectBackend, BACKENDS.detectBackend], ["attribute/backend", (p.attribute || {}).backend, BACKENDS.attribute]]) {
      if (value != null && !Object.keys(names).includes(value)) return bad(path, "unknownBackend", { allowed: Object.keys(names) });
    }
    if (v.enabled === true && !v.question) return bad("verify/question", "required", null, "noQuestion");
    if (v.mode !== "always" && (v.lowScore ?? 40) > (v.highScore ?? 70)) return bad("verify/lowScore", "minAboveMax", null, "lowAboveHigh");
    const was = !!old && isPipeline(old) && ((old.pipeline || {}).verify || {}).enabled === true;
    return (set.pipeline.verify || {}).enabled === true && !was && !hasVlm(ctx) ? bad("verify/enabled", "noModel") : null;
  };
  // Почему составной детектор не работает; null — работает или выключен
  function pipelineFault(rec, ctx) {
    if (!isPipeline(rec) || rec.enabled === false) return null;
    if (!rec.pipeline) return "rule_pipeline: не задано, что искать";
    return (rec.pipeline.verify || {}).enabled === true && !hasVlm(ctx) ? "rule_pipeline: нет модели VLM для проверки" : null;
  }
  const detB2Err = (whole, set, srv, ctx, cam, old) => {
    const asked = (k) => set[k] != null;
    const rule = pipelineErr(whole, set, ctx, old);
    if (rule) return rule;
    for (const [k, kinds] of Object.entries(NEW_KINDS)) if (asked(k) && !kinds.includes(isFaceDet(whole) ? whole.analyticsKind : famOf(whole))) return b2(k, "notThisKind");
    const lim = limitErr(whole, set);
    if (lim) return lim;
    if (asked("ruleParams")) {
      const bad = ruleParamsErr(whole, set, detOption(whole, cam || null, ctx));
      if (bad) return bad;
    }
    if (asked("levelingRods") || asked("objectCalibration")) {
      if (!calibOk(whole)) return b2(asked("levelingRods") ? "levelingRods" : "objectCalibration", "notCalibration");
      const rods = Array.isArray(set.levelingRods) ? set.levelingRods : [];
      if (rods.length && rods.length < 3) return b2("levelingRods", "fewRods");
      if (rods.length >= 3 && sameLine(rods.map((r) => r.points[0]))) return b2("levelingRods", "collinear");
    }
    const devs = computeServerDevices(srv, ctx);
    if (devs && asked("decoder") && (set.decoder === "gpu" || set.decoder === "npu") && !devs.some((d) => d.kind === set.decoder)) return b2("decoder", "noDevice", { decoder: set.decoder });
    if (devs && asked("processor") && !devs.some((d) => d.id === set.processor)) return b2("processor", "unknownDevice", { devices: devs.map((d) => d.id) });
    for (const k of ["liveness", "faceAttributes"]) if (asked(k) && !isFaceDet(whole)) return b2(k, "notFace");
    // С профиля 1.16: страны номеров — и у vehicleRR
    if (asked("countries") && whole.detectorKind !== "lpr" && !isVehicleRR(whole)) return b2("countries", "notPlate");
    if (asked("vehicleAttributes") && whole.detectorKind !== "lpr") return b2("vehicleAttributes", "notPlate");
    if (asked("repeatFilter") && !isFaceDet(whole) && whole.detectorKind !== "lpr") return b2("repeatFilter", "notRepeat");
    if (asked("maskParts") && whole.detectorKind !== "privacy") return b2("maskParts", "notPrivacy");
    // С профиля 1.15 (пробелы F239, F207, F150): прямоугольник с секторами счётчика людей и шкала уровня воды — только у своего семейства
    const fam = (ak) => whole.detectorKind === "other" && !whole.builtin && whole.analyticsKind === ak;
    if (asked("peopleZone")) {
      if (!fam("peopleCounter")) return b2("peopleZone", "notPeopleCounter");
      const [[x0, y0], [x1, y1]] = (whole.peopleZone || set.peopleZone).rect || [[0, 0], [1, 1]];
      if (x0 === x1 || y0 === y1) return b2("peopleZone", "emptyRect");
      const ed = (whole.peopleZone || set.peopleZone).entryDeg;
      if (Array.isArray(ed) && ed[0] === ed[1]) return Object.assign(b2("peopleZone", "sameRays"), { field: "/properties/peopleZone/entryDeg" });
    }
    if (asked("waterGauge")) {
      if (!fam("waterLevel")) return b2("waterGauge", "notWater");
      const g = whole.waterGauge || set.waterGauge, lo = g.min ?? 0, hi = g.max ?? 20, vlo = g.visibleMin ?? 0, vhi = g.visibleMax ?? 1;
      if (lo >= hi) return Object.assign(b2("waterGauge", "minAboveMax"), { field: "/properties/waterGauge/min" });
      if (vlo > vhi) return Object.assign(b2("waterGauge", "visibleAboveMax"), { field: "/properties/waterGauge/visibleMin" });
    }
    if (asked("externalRecognizer")) {
      if (!isFaceDet(whole)) return b2("externalRecognizer", "notFace");
      const r = ctx.units.get(set.externalRecognizer);
      if (!r || r.kind !== "recognizer.ext" || (srv && r.parentId !== srv.id)) return b2("externalRecognizer", "unknownRecognizer");
    }
    return null;
  };
  const settingsErr = (whole, set, ctx) => {
    if (!whole) return null;
    // Списки судим, только когда запрос их задаёт: смена семейства (старый клиент шлёт detectorKind и analyticsKind: null) хранимые lists не трогает
    const bad = rangeErr(whole, "objectSize") || rangeErr(whole, "plateWidth") || rangeErr(whole, "objectSpeed") || frontEdgeErr(whole) || rectZoneErr(whole) || scanErr(whole.scanWindow) || (set && (set.lists != null || set.checkLists != null) ? listsErr(whole, ctx) : null) || (set ? counterErr(whole, set) : null);
    if (bad) return bad;
    return set.analyticsKind != null && whole.detectorKind !== "other" ? { field: "/properties/analyticsKind", params: { reason: "notOther" } } : null;
  };
  const settingsProblem = (whole, set, ctx) => {
    const e = settingsErr(whole, set, ctx);
    const text = { minAboveMax: "Наименьшее значение выше наибольшего", frontEdge: "Передняя сторона: номер меньше числа точек зоны", stepAboveWindow: "Шаг окна больше самого окна",
      rectZone: "Прямоугольник области: четыре угла по осям (shape: rect)",
      notFamily: "Списки есть только у детектора лиц и детектора номеров", unknownList: "Такого списка нет", wrongKind: "Список не того вида: у детектора лиц — список лиц, у детектора номеров — список номеров",
      notCounter: "Секторы и счёт людей в помещении есть только у счётчика посетителей", shape: "Зона счётчика посетителей — прямоугольник или многоугольник, не линия" };
    return e ? ctx.problem(422, "VALIDATION_FAILED", text[e.params.reason] || "Вид аналитики задают только при detectorKind: other", e) : null;
  };
  const detProblem = (rec, patch, ctx) => (rec.type === "det" ? zoneProblem(patch.zone, ctx) || sensProblem(rec, patch.sensitivity, null, ctx) : null);
  // С профиля vms.camera/1 1.17 (detectorLimits): сколько одинаковых детекторов на потоке камеры. Одинаковые серверные — тот же
  // detectorKind и analyticsKind (при other) и тот же stream (нет — первый поток камеры); встроенные — тот же template. Включённые и
  // выключенные считаются вместе. Строки нет или max 0 — без проверки. cam — запись камеры, self — id детектора, который правят
  const limitOf = (p, cam) => {
    const row = (cam.detectorLimits || []).find((r) => (p.builtin ? r.template === p.template : !r.template && r.detectorKind === p.detectorKind && (p.detectorKind !== "other" || r.analyticsKind === p.analyticsKind)));
    return row && row.max > 0 ? row.max : 0;
  };
  function limitClash(p, self, cam, ctx) {
    if (!cam || !cam.detectorLimits) return null;
    const max = limitOf(p, cam);
    if (!max) return null;
    const main = (streamsOf(cam)[0] || {}).id, at = (x) => x.stream || main;
    const same = (x) => (p.builtin ? !!x.builtin && x.template === p.template : !x.builtin && x.detectorKind === p.detectorKind && (p.detectorKind !== "other" || x.analyticsKind === p.analyticsKind) && at(x) === at(p));
    const list = ctx.db.devices.filter((x) => x.parentId === cam.id && x.type === "det" && x.id !== self && same(x));
    return list.length >= max ? { max, with: list.map((x) => x.id) } : null;
  }
  const limitParams = (c) => ({ reason: "limit", max: c.max, with: c.with });
  // С профиля vms.camera/1 1.17 (serverConflicts у detectorOptions[]): встроенный детектор шаблона и серверный детектор из его
  // списка вместе на одной камере не включаются. Судим включённый p (свойства целиком) против включённых соседей той же камеры
  function serverClash(p, self, cam, ctx) {
    if (!cam || p.enabled === false) return [];
    const bad = (o, s) => !!o && Array.isArray(o.serverConflicts) && [s.detectorKind, akOf(s)].some((v) => v && o.serverConflicts.includes(v));
    const mates = ctx.db.devices.filter((x) => x.parentId === cam.id && x.type === "det" && x.id !== self && x.enabled !== false);
    return p.builtin ? mates.filter((x) => !x.builtin && bad(detOption(p, cam, ctx), x)) : mates.filter((x) => x.builtin && bad(detOption(x, cam, ctx), p));
  }
  // Включение несовместимого: в запросе — 409, в групповой операции — fail шага
  function clashProblem(rec, patch, ctx, whole) {
    const x = rec.type === "det" && patch.enabled === true && rec.enabled === false ? conflictWith(rec, null, ctx) : null;
    if (x) return ctx.problem(409, "BUSY", "Детектор несовместим с включённым на этом канале", { field: "enabled", params: conflictParams(x) });
    return familyProblem(rec, patch, whole, ctx) || camClashProblem(rec, patch, whole, ctx);
  }
  // С профиля vms.camera/1 1.17: правка меняет поток, вид или вид аналитики (предел одинаковых), включает детектор или меняет его вид
  // (серверные несовместимости встроенного шаблона)
  function camClashProblem(rec, patch, whole, ctx) {
    if (rec.type !== "det" || !whole) return null;
    const cam = parentRec(rec, ctx);
    if (!cam) return null;
    const p = Object.assign({}, whole, { parentId: rec.parentId, builtin: rec.builtin, template: rec.template });
    const field = ["stream", "detectorKind", "analyticsKind"].find((k) => k in patch && patch[k] !== rec[k]);
    const lim = field ? limitClash(p, rec.id, cam, ctx) : null;
    if (lim) return ctx.problem(409, "BUSY", "На потоке камеры уже столько одинаковых детекторов, сколько она допускает", { field, params: limitParams(lim) });
    const on = patch.enabled === true && rec.enabled === false, f2 = on ? "enabled" : ["detectorKind", "analyticsKind"].find((k) => k in patch && patch[k] !== rec[k]);
    const list = f2 ? serverClash(p, rec.id, cam, ctx) : [];
    return list.length ? ctx.problem(409, "BUSY", "Детектор не работает вместе с включённым детектором этой камеры", { field: f2, params: akParams(list) }) : null;
  }
  // С 0.21.0: включение, вид или сервер включённого детектора — и на сервере уже работает детектор несовместимого вида
  function familyProblem(rec, patch, whole, ctx) {
    if (rec.type !== "det" || !whole) return null;
    const on = whole.enabled !== false;
    const field = patch.enabled === true && rec.enabled === false ? "enabled" : ["analyticsKind", "detectorKind", "serverId"].find((k) => k in patch && patch[k] !== rec[k]);
    if (!on || !field) return null;
    const list = akClash(Object.assign({}, whole, { parentId: rec.parentId, builtin: rec.builtin }), rec.id, null, ctx);
    return list.length ? ctx.problem(409, "BUSY", "На сервере уже работает детектор несовместимого вида", { field, params: akParams(list) }) : null;
  }
  // Новый детектор: шаблон из того, что умеет камера. cam — запись родителя, если она уже есть. {code, field} или null
  // fresh — новый родитель из той же строки POST /units: сервер — его serverId, соседи — уже проверенные строки (fresh.rows)
  function detCreateProblem(spec, cam, ctx, fresh) {
    if (spec.type !== "det") return null;
    if (zoneProblem(spec.zone, ctx)) return { code: "VALIDATION_FAILED", field: "zone" };
    const ne = settingsErr(spec, spec, ctx);
    if (ne) return Object.assign({ code: "VALIDATION_FAILED" }, ne);
    const srv = neuralServer(spec, cam, fresh, ctx);
    const nn = neuralErr(spec, spec, srv, ctx) || detB2Err(spec, spec, srv, ctx, cam);
    if (nn) return nn;
    const fam = spec.enabled !== false ? freshClash(spec, cam, fresh, ctx) : [];
    if (fam.length) return { code: "BUSY", field: "analyticsKind", params: akParams(fam) };
    if (!cam) return null;
    // Встроенный: сначала то, что отвечало раньше (422, NOT_SUPPORTED и 409 conflicts), потом новые отказы 409
    const own = spec.builtin === true;
    if (own) {
      if (!cam.detectorOptions) return { code: "NOT_SUPPORTED", field: "builtin" };
      if (!detOption(spec, cam, ctx)) return { code: "VALIDATION_FAILED", field: "template" };
      const s = sensProblem(spec, spec.sensitivity, cam, ctx);
      if (s) return { code: s.body.code, field: "sensitivity" };
    }
    if (own && spec.enabled !== false && conflictWith(spec, cam, ctx)) return { code: "BUSY", field: "enabled" };
    // С профиля vms.camera/1 1.17: предел одинаковых детекторов на потоке и встроенный шаблон против серверных; шаги группы идут по очереди
    const lim = limitClash(spec, null, cam, ctx);
    if (lim) return { code: "BUSY", field: own ? "template" : "detectorKind", params: limitParams(lim), text: "На потоке камеры уже столько одинаковых детекторов, сколько она допускает" };
    const sc = serverClash(spec, null, cam, ctx);
    if (sc.length) return { code: "BUSY", field: "enabled", params: akParams(sc), text: "Детектор не работает вместе с включённым детектором этой камеры" };
    return null;
  }

  // С 0.21.0: камеру переносят на другой сервер (serverId) — её включённые серверные детекторы не должны встретить там несовместимые
  function moveClash(rec, set, ctx) {
    if (!set.serverId || set.serverId === rec.serverId) return null;
    const mine = ctx.db.devices.filter((x) => x.type === "det" && x.parentId === rec.id && x.enabled !== false && !x.serverId && akOf(x));
    for (const d of mine) {
      const list = akClash(d, d.id, null, ctx, set.serverId, (x) => x.parentId === rec.id && !x.serverId);
      if (list.length) return ctx.problem(409, "BUSY", "На сервере уже работает детектор несовместимого вида", { field: "serverId", params: akParams(list) });
    }
    return null;
  }

  // С 0.40.0: события камеры, которые поднимает серверный детектор other сверх other — x-events {analyticsKind: [коды]}
  // у свойства analyticsKind вида детектора (vms.detector/1 1.3). Нет строки — только other
  const akEvents = (u, ctx) => {
    const p = props(u), ak = (((ctx.kinds.get(u.kind) || {}).schema || {}).properties || {}).analyticsKind || {};
    return (p.detectorKind === "other" && !p.builtin && p.analyticsKind && (ak["x-events"] || {})[p.analyticsKind]) || [];
  };
  const DET_VISUAL = ["zone", "extraZones", "zoneTo", "objectSize", "plateWidth", "humanSize", "speedCalibArea", "scanWindow", "levelingRods", "peopleZone", "waterGauge"];
  const DET_KEEP = ["detectorKind", "analyticsKind", "builtin", "template", "serverId", "stream", "enabled", "labels", "alarmKinds", "sensitivity"];
  const detector = {
    eventsOf: (u, ctx) => akEvents(u, ctx).slice(),
    detOption, zoneProblem, sensProblem, conflictWith, conflictParams, akClash, akParams, detProblem, clashProblem, createProblem: detCreateProblem,
    beforeCreate(u, parent, ctx) {
      const s = specOf(u);
      const bad = detCreateProblem(s, parent && !parent.fresh ? recOf(parent, ctx) : null, ctx, parent && parent.fresh ? parent : null);
      const text = bad && bad.text ? bad.text : bad && bad.field === "analyticsKind" ? "На сервере уже работает детектор несовместимого вида" : "Детектор этой камеры так не заводится";
      if (bad) return ctx.problem(bad.code === "BUSY" ? 409 : 422, bad.code, text, bad.params ? { field: bad.field, params: bad.params } : { field: bad.field });
      // Серверный детектор без меток считает на сервере с GPU
      if (!s.builtin && !("labels" in props(u))) props(u).labels = ["gpu"];
      // ruleParams: null — значение устройства, как в правке (JSON Merge Patch): ключ не хранится
      const rp = props(u).ruleParams;
      if (rp && typeof rp === "object") for (const k of Object.keys(rp)) if (rp[k] === null) delete rp[k];
      return null;
    },
    beforeSet(u, patch, whole, ctx) {
      const rec = recOf(u, ctx), set = flat(patch);
      const srv = whole ? neuralServer({ serverId: "serverId" in set ? set.serverId : rec.serverId, parentId: rec.parentId }, null, null, ctx) : null;
      const nn = whole ? neuralErr(whole, set, srv, ctx) || detB2Err(whole, set, srv, ctx, parentRec(rec, ctx), rec) : null;
      return detProblem(rec, set, ctx) || settingsProblem(whole, set, ctx) || (nn ? ctx.problem(422, nn.code, nn.text, { field: nn.field, params: nn.params }) : null) || clashProblem(rec, set, ctx, whole);
    },
    // С профиля 1.9: схема объекта (GET /units/{uid}/schema) у детектора на сервере Windows без поля file у neuralNet и neuralFilter:
    // свой файл нейросети — только у сервера Linux
    // С профиля 1.10: processor — enum из устройств сервера детектора (computeDevices у vms.server/1 1.5)
    unitSchema(u, schema, ctx) {
      const srv = neuralServer({ serverId: props(u).serverId, parentId: u.parentId }, null, null, ctx), devs = computeServerDevices(srv, ctx);
      const win = !!srv && srv.os === "windows", pr = schema.properties && schema.properties.processor;
      // С профиля 1.23: пределы по виду (BRANCH_LIMITS) — в схему объекта; в описании вида (GET /kinds/det) их нет
      const lim = BRANCH_LIMITS[limFam(props(u))] || {};
      // С профиля 1.25: движки составного детектора — enum с подписями только в схеме объекта: у каждой системы свои
      const rule = isPipeline(props(u)) && schema.properties && schema.properties.pipeline;
      if (!win && !(devs && pr) && !rule && !Object.keys(lim).length) return schema;
      const out = clone(schema);
      if (rule) {
        const at = out.properties.pipeline.properties;
        [[at.detectBackend, BACKENDS.detectBackend, "detectBackend"], [at.attribute.properties.backend, BACKENDS.attribute, "attribute.backend"]].forEach(([sp, names, key]) => Object.assign(sp, {
          enum: Object.keys(names), default: "openVocabulary",
          "x-enum-labels": Object.fromEntries(Object.entries(names).map(([c, text]) => [c, { key: `enum.pipeline.${key}.${c}`, text, lang: "ru" }])),
        }));
      }
      for (const [path, l] of Object.entries(lim)) {
        const [a, b] = path.split(".");
        const sp = out.properties && out.properties[a] && (b ? out.properties[a].properties && out.properties[a].properties[b] : out.properties[a]);
        if (sp) Object.assign(sp, clone(l));
      }
      if (devs && pr) out.properties.processor.enum = devs.map((d) => d.id);
      if (win) NEURAL_BLOCKS.forEach(([name]) => {
        const blk = out.properties && out.properties[name] && out.properties[name].properties;
        if (!blk) return;
        // ppeNets (с 1.23): файлы сегментации и классификации; у остальных блоков — file
        if (name === "ppeNets") { delete blk.segmentation; delete blk.classification; } else delete blk.file;
      });
      return out;
    },
    // С профиля 1.10 (пробел C15): сброс настроек детектора к умолчаниям. Как camera defaults, команда ничего не меняет: отдаёт поля,
    // записанные у детектора, и null — значение, к которому они вернутся (нет поля — умолчание детектора). Интерфейс применяет их
    // правкой PATCH /units/{uid}. Режимы: visual — то, что рисуют на кадре; config — остальное; all — всё. Не сбрасываются вид, сервер, поток, включение, метки, тревожные виды, чувствительность
    actions: {
      defaults(u, params, ctx) {
        const mode = params.mode || "all", keep = new Set(DET_KEEP), out = {}, sp = (((ctx.kinds.get(u.kind) || {}).schema || {}).properties) || {};
        Object.entries(props(u)).forEach(([k, v]) => {
          // Только чтение (trackedObjectsMax, профиль 1.19) правкой не сбросить: PATCH с ним — 422
          if (v === undefined || keep.has(k) || (sp[k] && sp[k].readOnly)) return;
          if (mode === "all" || (mode === "visual") === DET_VISUAL.includes(k)) out[k] = null;
        });
        return { result: { mode, properties: out } };
      },
    },
    // Поддетекторы (с 0.12.0) уходят с детектором — как строки незнакомых видов под камерой; тоже без отката, как удаление детектора
    dependents: (u, ctx) => ({ remove: cameraRows(u, ctx), detach: [] }),
  };

  /* ===== vms.subdetector/1 (с 0.12.0) — поддетектор: дочерний объект вида subdet под детектором-трекером или детектором движения ===== */

  // Что принимает поддетекторы: движение, трекер объектов, нейросетевой трекер. null — не принимает
  // С 0.40.0 — и контроль оператора (operatorControl): у него только поддетекторы из SUB_ONLY
  // С профиля vms.subdetector/1 1.2 (пункт F122) — и номера (lpr), позы (pose), СИЗ (ppe), штрихкод (barcode), лица (faceTV,
  // faceVA, faceVL — один родитель face: только поддетекторы из SUB_ONLY)
  // С профиля 1.3 — и трекер людей (humanTracker, vms.detector/1 1.7)
  const SUB_FAMILIES = ["tracker", "neural", "operatorControl", "pose", "ppe", "barcode", "humanTracker"];
  const SUB_FACES = ["faceTV", "faceVA", "faceVL"];
  const subHost = (p) => {
    if (p.detectorKind === "motion" || p.detectorKind === "lpr") return p.detectorKind;
    if (p.detectorKind !== "other") return null;
    if (SUB_FAMILIES.includes(p.analyticsKind)) return p.analyticsKind;
    return SUB_FACES.includes(p.analyticsKind) ? "face" : null;
  };
  // Какие виды поддетектора принимает родитель вида host (null — любые из схемы вида subdet, кроме правил subProblem)
  const SUB_ONLY = { operatorControl: ["dwell", "enter", "line"], face: ["line", "enter", "dwell"] };
  // Допустимые subdetectorKind под родителем вида host: перечень схемы вида subdet без запрещённых родителем
  const subKindsFor = (host, kind, ctx) => {
    const all = ((((ctx.kinds.get(kind) || {}).schema || {}).properties || {}).subdetectorKind || {}).enum || [];
    return all.filter((k) => (SUB_ONLY[host] ? SUB_ONLY[host].includes(k) : true) && (k !== "abandoned" || host === "tracker"));
  };
  // Свойства поддетектора целиком (p) под родителя вида host. Блокировки родителя не берёт: над ним может идти операция плана
  // с тем же детектором (ctx.lockedProblem без ctx.held отказал бы своей же операции — запрос про шаги потоков).
  // host undefined — правило родителя не проверяется (правка, которая не трогает subdetectorKind)
  function subProblem(p, host, ctx, parentProps, touched) {
    const bad = (code, field, extra) => ctx.problem(422, code, extra.message, { field, params: extra.params });
    if (host !== undefined && p.subdetectorKind === "abandoned" && host !== "tracker") return bad("NOT_SUPPORTED", "/properties/subdetectorKind", { message: "Оставленный предмет есть только у трекера объектов" });
    if (host && SUB_ONLY[host] && !SUB_ONLY[host].includes(p.subdetectorKind)) return bad("NOT_SUPPORTED", "/properties/subdetectorKind", { message: "Этот детектор не принимает поддетектор такого вида", params: { reason: "subdetectorKind", allowed: SUB_ONLY[host].slice() } });
    // line и stripe (с 0.15.0) — линия: line или polyline; остальные виды — область rect или polygon
    const shape = (p.zone || {}).shape, wantLine = p.subdetectorKind === "line" || p.subdetectorKind === "stripe", isLine = shape === "line" || shape === "polyline";
    if (wantLine !== isLine) return bad("VALIDATION_FAILED", "/properties/zone", { message: wantLine ? "Для линии нужна зона line или polyline" : "Нужна зона rect или polygon", params: { reason: "shape" } });
    const z = zoneProblem(p.zone, ctx);
    if (z) return z;
    if ((p.subdetectorKind === "a2a") !== (p.zoneTo != null)) return bad("VALIDATION_FAILED", "/properties/zoneTo", { message: "Вторая зона нужна только для перехода из области в область", params: { reason: p.zoneTo != null ? "unexpected" : "required" } });
    if (["stop", "abandoned"].includes(p.subdetectorKind) && !(p.timeSec >= 1)) return bad("VALIDATION_FAILED", "/properties/timeSec", { message: "Время — не меньше 1 секунды", params: { reason: "required" } });
    if (p.speed && aboveMax(p.speed.min, p.speed.max)) return bad("VALIDATION_FAILED", "/properties/speed/min", { message: "Наименьшая скорость выше наибольшей", params: { reason: "minAboveMax" } });
    // С 0.15.0: свой размер объекта, диапазон числа объектов у multi, передняя сторона зон
    const size = rangeErr(p, "objectSize");
    if (size) return bad("VALIDATION_FAILED", size.field, { message: "Наименьшее значение выше наибольшего", params: size.params });
    if (aboveMax(p.minObjects, p.maxObjects)) return bad("VALIDATION_FAILED", "/properties/minObjects", { message: "Объектов не меньше — выше, чем объектов не больше", params: { reason: "minAboveMax" } });
    const fe = frontEdgeErr(p);
    if (fe) return bad("VALIDATION_FAILED", fe.field, { message: "Передняя сторона: номер меньше числа точек зоны", params: fe.params });
    // С профиля vms.detector/1 1.19 (F140): у родителя есть trackedObjectsMax — число объектов multi не выше предела; нет поля — без предела
    const cap = parentProps && parentProps.trackedObjectsMax;
    // touched — правка: предел судится, только если в ней minObjects, maxObjects или subdetectorKind (создание — всегда)
    if (p.subdetectorKind === "multi" && Number.isInteger(cap) && (!touched || touched.minObjects || touched.maxObjects || touched.subdetectorKind)) {
      for (const f of ["minObjects", "maxObjects"]) {
        if (p[f] > cap) return bad("VALIDATION_FAILED", `/properties/${f}`, { message: "Детектор следит не больше чем за " + cap + " объектами. Число объектов не может быть больше.", params: { reason: "aboveTracked", max: cap } });
      }
    }
    return null;
  }
  const subdetector = {
    subHost, subProblem,
    // С 0.40.0: GET /units/{uid}/creatable — схема вида kind под родителем parent, суженная под него, или null (схема вида как есть).
    // Поддетектор под детектором, который их принимает: subdetectorKind — только допустимые значения (vms.subdetector/1 1.1)
    schemaUnder(kind, parent, ctx) {
      if (!ctx.kinds.profileOf(kind, "vms.subdetector/1") || !parent || !ctx.kinds.profileOf(parent.kind, "vms.detector/1")) return null;
      const host = subHost(props(parent));
      const sc = (ctx.kinds.get(kind) || {}).schema;
      const prop = ((sc || {}).properties || {}).subdetectorKind;
      if (!host || !prop) return null;
      const out = JSON.parse(JSON.stringify(sc));
      out.properties.subdetectorKind.enum = subKindsFor(host, kind, ctx);
      return out;
    },
    // С профиля 1.2: GET /units/{uid}/creatable — под детектором, который поддетекторов не принимает, строка вида subdet —
    // allowed: false, reason NOT_SUPPORTED (как отказ noSubdetectors при создании)
    refuseUnder(kind, parent, ctx) {
      if (!ctx.kinds.profileOf(kind, "vms.subdetector/1") || !parent || !ctx.kinds.profileOf(parent.kind, "vms.detector/1")) return null;
      return subHost(props(parent)) ? null : "NOT_SUPPORTED";
    },
    beforeCreate(u, parent, ctx) {
      const host = parent ? subHost(parent.fresh ? parent.properties || {} : props(parent)) : null;
      if (!host) return ctx.problem(422, "NOT_SUPPORTED", "Этот детектор поддетекторов не принимает", { field: "/parentId", params: { reason: "noSubdetectors" } });
      return subProblem(props(u), host, ctx, parent.fresh ? parent.properties || {} : props(parent));
    },
    // Правило родителя («оставленный предмет» — только у трекера) — при создании и в правке, которая трогает subdetectorKind.
    // Вид родителя сменили позже — поддетектор остаётся, и его можно править
    beforeSet(u, patch, whole, ctx) {
      if (!whole) return null;
      const kindSet = !!(patch && patch.properties && "subdetectorKind" in patch.properties);
      const parent = kindSet && u.parentId ? ctx.units.get(u.parentId) : null;
      const owner = kindSet ? parent : (u.parentId ? ctx.units.get(u.parentId) : null);
      const pp = (patch && patch.properties) || {};
      return subProblem(whole, kindSet ? (parent ? subHost(props(parent)) : null) : undefined, ctx, owner ? props(owner) : undefined,
        { minObjects: "minObjects" in pp, maxObjects: "maxObjects" in pp, subdetectorKind: kindSet });
    },
  };

  /* ===== vms.acs/1 — единицы СКУД: шаблон из unitOptions родителя, контроллер без своего подключения, команды ===== */

  // Шаблоны единиц — у ближайшего родителя, который их назвал
  function unitOptionsFor(parent, ctx) {
    for (let p = parent; p && !p.fresh; p = parentRec(p, ctx)) if (p.unitOptions) return p.unitOptions;
    return null;
  }
  // Новая единица: под каким родителем — из описания вида (ядро, createParents); контроллер (acfa с родителем) — без своего
  // подключения; шаблон (model) — из unitOptions родителя. parent — запись родителя, { fresh, type } — из той же строки
  function acsCreateProblem(spec, parent, ctx) {
    if (!acsKind(spec.type, ctx) && !(spec.type === "relay" && parent && acsKind(parent.type, ctx))) return null;
    if (spec.type === "acfa" && parent) {
      const field = OWN_LINK.find((k) => k in spec);
      return field ? ctx.problem(422, "NOT_SUPPORTED", "У контроллера нет своего подключения", { field }) : null;
    }
    const list = spec.type === "acfa" ? null : unitOptionsFor(parent, ctx);
    if (list && spec.model != null && !list.some((o) => o.model === spec.model && o.type === spec.type)) return ctx.problem(422, "VALIDATION_FAILED", "Такого шаблона у родителя нет", { field: "model" });
    return null;
  }

  // Зона и группа зон СКУД (профиль 1.2, пункт C35): зона собирает считыватели, группа — зоны, и всё из одной системы СКУД
  // (корень — объект acfa без родителя). Считыватель — acfa_sensor с шаблоном tmpl.reader. Отказ — 422 VALIDATION_FAILED,
  // field /properties/<readers|zones>, params.reason: duplicate, unknown (объекта нет), notReader (не считыватель), notZone (не зона), otherSystem (из другой системы), params.uid
  const ZONE_REFS = { acfa_zone: "readers", acfa_zonegroup: "zones" };
  const acsRoot = (x, ctx) => {
    for (let i = 0; x && i < 32; i++, x = x.parentId ? ctx.units.get(x.parentId) : null) if (x.kind === "acfa" && !x.parentId) return x.uid;
    return null;
  };
  function acsZoneProblem(kind, parent, list, ctx) {
    const field = ZONE_REFS[kind];
    if (!field || !Array.isArray(list)) return null;
    const bad = (reason, uid, text) => ctx.problem(422, "VALIDATION_FAILED", text, { field: `/properties/${field}`, params: { reason, uid } });
    const root = parent ? acsRoot(parent, ctx) : null;
    for (const [i, id] of list.entries()) {
      const x = ctx.units.get(id);
      if (list.indexOf(id) !== i) return bad("duplicate", id, "Объект в списке один раз");
      if (!x) return bad("unknown", id, "Объекта нет");
      if (kind === "acfa_zone" && props(x).model !== "tmpl.reader") return bad("notReader", id, "В зону входят только считыватели");
      if (kind === "acfa_zonegroup" && x.kind !== "acfa_zone") return bad("notZone", id, "В группу входят только зоны");
      if (acsRoot(x, ctx) !== root) return bad("otherSystem", id, "Объект из другой системы СКУД");
    }
    return null;
  }
  // Камеры объекта СКУД (профиль 1.4, пункт G1): uid объектов с vms.camera/1, первая — основная. Отказ — 422 VALIDATION_FAILED,
  // field /properties/cameras, params.reason: duplicate, unknown (объекта нет), notCamera (не камера), params.uid
  // Камеры объекта — того же домена (x-ref scope: domain): новая камера другого домена — reason otherDomain. При правке судятся
  // только камеры, которых не было в списке (was): камера, что уже в списке и потом ушла в другой домен, правку не блокирует
  function acsCamerasProblem(list, domainId, ctx, was) {
    if (!Array.isArray(list)) return null;
    const bad = (reason, uid, text) => ctx.problem(422, "VALIDATION_FAILED", text, { field: "/properties/cameras", params: { reason, uid } });
    for (const [i, id] of list.entries()) {
      const x = ctx.units.get(id);
      if (list.indexOf(id) !== i) return bad("duplicate", id, "Камера в списке один раз");
      if (!x) return bad("unknown", id, "Объекта нет");
      if (!ctx.kinds.profileOf(x.kind, "vms.camera/1")) return bad("notCamera", id, "Это не камера");
      if (domainId && x.domainId !== domainId && !(Array.isArray(was) && was.includes(id))) return bad("otherDomain", id, "Камера из другого домена");
    }
    return null;
  }
  // Ссылки в настройках единицы (профиль 1.4, пункт F248): строка properties шаблона с ref — значение properties.properties[key],
  // uid объекта СКУД (с multiple — массив uid). Кандидат — объект той же системы СКУД, вида из ref.kinds и с шаблоном (model) из
  // ref.models; ref.under — шаблон или вид предка: кандидаты — потомки ближайшего такого предка единицы, без under — вся система.
  // Сама единица — не кандидат. Система — корень СКУД (acfa без родителя), у единиц вне системы СКУД — ближайший предок не из СКУД
  // (камера, IP-сервер). Отказ — 422 VALIDATION_FAILED, field /properties/properties/<key>, params.reason: type, duplicate, self,
  // unknown (объекта нет), wrongKind (не объект СКУД или вид не из kinds), otherSystem, wrongModel, outside (вне under), params.uid
  const templateOf = (kind, model, parent, ctx) => (model == null ? null : (unitOptionsFor(parent, ctx) || []).find((o) => o.model === model && o.type === kind) || null);
  // Новая единица (профиль 1.8): команды и их параметры — из её шаблона. Свойства только для чтения, в запросе их нет. Шаблона нет
  // (model не задан) или список в нём пуст — нет и поля. Поле, которого вид не описал (commands у реле), не ставится
  function acsFillCommands(u, parent, ctx) {
    const host = parent ? chainOf(parent, ctx).find((n) => !n.fresh) : null;
    const t = host ? templateOf(u.kind, props(u).model, recOf(host, ctx), ctx) : null;
    const known = ((ctx.kinds.get(u.kind) || {}).schema || {}).properties || {};
    if (t) ["operations", "commands"].forEach((n) => known[n] && (t[n] || []).length && (props(u)[n] = clone(t[n])));
  }
  const refRows = (t) => ((t && t.properties) || []).filter((o) => o && o.ref && typeof o.ref === "object");
  // Цепочка «объект и его предки» вверх. Родитель из той же строки создания (fresh) — тоже звено, у него нет uid: его предок —
  // up (тоже новый) или parentId
  const chainOf = (start, ctx) => {
    const out = [];
    for (let i = 0, x = start; x && i < 32; i++) {
      out.push(x);
      x = x.fresh && x.up ? x.up : x.parentId ? ctx.units.get(x.parentId) : null;
    }
    return out;
  };
  // Система звеньев: корень СКУД, без него — ближайший предок не из СКУД; новый (fresh) — сам объект звена: с ним не совпадёт
  // ни один существующий объект
  const systemOf = (chain, ctx) => {
    const top = chain.find((n) => n.kind === "acfa" && !n.parentId && !n.up) || chain.find((n) => !acsKind(n.kind, ctx));
    return !top ? null : top.fresh ? top : top.uid;
  };
  const isUnder = (x, anc, ctx) => chainOf(x, ctx).slice(1).some((y) => y.uid === anc.uid);
  function acsRefsProblem(self, kind, parent, set, keys, ctx) {
    const up = chainOf(parent, ctx), host = up.find((n) => !n.fresh);
    const rows = refRows(templateOf(kind, props(self).model, host ? recOf(host, ctx) : null, ctx)).filter((o) => keys.includes(o.key));
    for (const o of rows) {
      const v = set[o.key];
      if (v == null) continue;
      const bad = (reason, uid, text) => ctx.problem(422, "VALIDATION_FAILED", text, { field: `/properties/properties/${o.key}`, params: Object.assign({ reason }, uid ? { uid } : {}) });
      const list = o.multiple ? v : [v];
      if (!Array.isArray(list) || list.some((x) => typeof x !== "string")) return bad("type", null, o.multiple ? "Нужен список uid" : "Нужен uid");
      const sys = systemOf(up, ctx);
      const scope = o.ref.under ? up.find((n) => (n.properties || {}).model === o.ref.under || n.kind === o.ref.under) : null;
      for (const [i, id] of list.entries()) {
        const x = ctx.units.get(id);
        if (list.indexOf(id) !== i) return bad("duplicate", id, "Объект в списке один раз");
        if (self.uid && id === self.uid) return bad("self", id, "Объект не ссылается сам на себя");
        if (!x) return bad("unknown", id, "Объекта нет");
        if (!acsKind(x.kind, ctx) || (o.ref.kinds && !o.ref.kinds.includes(x.kind))) return bad("wrongKind", id, "Объект не того вида");
        if (sys === null || systemOf(chainOf(x, ctx), ctx) !== sys) return bad("otherSystem", id, "Объект из другой системы СКУД");
        if (o.ref.models && !o.ref.models.includes(props(x).model)) return bad("wrongModel", id, "Объект не того шаблона");
        // Предок under — новый (из той же строки): существующих объектов под ним нет
        if (o.ref.under && !(scope && !scope.fresh && isUnder(x, scope, ctx))) return bad("outside", id, "Объект вне своего контроллера");
      }
    }
    return null;
  }
  // Удалили объекты (gone — uid): ссылки настроек на них снимаются, как x-ref с onDelete: clear. Ответ — [{u, name, value}]:
  // единица, свойство (properties) и его новое значение; правку, версию и событие делает сервер
  function acsRefsGone(gone, ctx) {
    const out = [];
    ctx.kinds.implementers("vms.acs/1").flatMap((k) => ctx.units.byKind(k)).forEach((u) => {
      const set = props(u).properties;
      if (!set || typeof set !== "object" || gone.has(u.uid)) return;
      const parent = u.parentId ? ctx.units.get(u.parentId) : null;
      const rows = refRows(templateOf(u.kind, props(u).model, parent ? recOf(parent, ctx) : null, ctx));
      const value = Object.assign({}, set);
      let hit = false;
      rows.forEach((o) => {
        const v = set[o.key];
        if (typeof v === "string" && gone.has(v)) {
          delete value[o.key];
          hit = true;
        } else if (Array.isArray(v) && v.some((x) => gone.has(x))) {
          value[o.key] = v.filter((x) => !gone.has(x));
          hit = true;
        }
      });
      if (hit) out.push({ u, name: "properties", value });
    });
    return out;
  }
  // Параметры команды (профиль 1.5, пункт F251): описание — commands объекта СКУД [{id, params: [{key, type, options, min, max,
  // required}]}], значения — params.parameters шага unit {ключ: строка | число}. Команда без строки — без параметров. Пустое значение
  // ("" или null) параметр не задаёт; required судится, только когда parameters в шаге есть. Ответ — null или {reason, key}:
  // unknown (ключ не описан), type, range (вне min, max), option (нет в options), required
  function commandParamsProblem(commands, operation, values) {
    const row = (Array.isArray(commands) ? commands : []).find((c) => c && c.id === operation);
    const list = (row && row.params) || [], set = (v) => v != null && v !== "";
    for (const [key, v] of Object.entries(values || {})) {
      const p = list.find((x) => x.key === key);
      if (!p) return { reason: "unknown", key };
      if (!set(v)) continue;
      if (p.type === "number" ? typeof v !== "number" || !Number.isFinite(v) : typeof v !== "string") return { reason: "type", key };
      if (p.type === "number" && ((p.min != null && v < p.min) || (p.max != null && v > p.max))) return { reason: "range", key };
      if (Array.isArray(p.options) && !p.options.includes(String(v))) return { reason: "option", key };
    }
    const miss = list.find((p) => p.required && !set((values || {})[p.key]));
    return miss ? { reason: "required", key: miss.key } : null;
  }
  // Деталь события unit (профиль 1.5, пункт F265) с типом type: подходит, если хоть один шаблон (unitOptions любого объекта, что их
  // назвал; с kinds — только шаблоны этих видов, unitOptions[].type) объявил ключ в eventParams с этим типом. Нужна проверке
  // диапазона и «содержит» в match: деталь не описана в EventDescriptor.params вида
  function eventParamIs(key, type, kinds, ctx) {
    for (const k of ctx.kinds.list()) {
      if (!(((k.schema || {}).properties || {}).unitOptions)) continue;
      for (const u of ctx.units.byKind(k.kind))
        for (const o of props(u).unitOptions || [])
          if ((!(kinds || []).length || kinds.includes(o.type)) && (o.eventParams || []).some((x) => x && x.key === key && x.type === type)) return true;
    }
    return false;
  }
  // Событие unit объекта СКУД (профиль 1.5, пункт F265): нет model — шаблон объекта, нет phase — momentary; phase, state и детали
  // от стенда — как есть. match дополняется на месте
  function acsEventFill(u, eventId, match) {
    if (eventId !== "unit" || !match) return match;
    if (match.model == null && props(u).model != null) match.model = props(u).model;
    if (match.phase == null) match.phase = "momentary";
    return match;
  }
  // Объект СКУД настраивают с функцией DEVICES_SETUP и уровнем «Настройка» (CONF) класса acfa на сам объект (профиль 1.4,
  // пункт F247) — как камеру с полным доступом. Сервер только называет запрет в Unit.denied: правку он принимает, как раньше
  const ACS_SETUP = { cls: "acfa", level: "CONF" };
  const acs = {
    unitOptionsFor, createProblem: acsCreateProblem, refsGone: acsRefsGone,
    setupNeed: (u, feature, ctx) => (feature === "DEVICES_SETUP" && ctx.kinds.accessClass(u.kind) === ACS_SETUP.cls ? ACS_SETUP : null),
    beforeCreate(u, parent, ctx) {
      const own = parent && !parent.fresh ? parent : null, set = props(u).properties;
      return acsCreateProblem(specOf(u), own ? recOf(parent, ctx) : parent ? { type: parent.kind, fresh: true } : null, ctx)
        || acsZoneProblem(u.kind, own, props(u)[ZONE_REFS[u.kind]], ctx)
        || acsCamerasProblem(props(u).cameras, u.domainId, ctx)
        || (parent && set && typeof set === "object" ? acsRefsProblem(u, u.kind, parent, set, Object.keys(set), ctx) : null);
    },
    beforeSet(u, patch, whole, ctx) {
      const f = ZONE_REFS[u.kind], p = patch.properties || {}, parent = u.parentId ? ctx.units.get(u.parentId) : null;
      const set = p.properties && typeof p.properties === "object" ? p.properties : null;
      return (f && f in p ? acsZoneProblem(u.kind, parent, whole[f], ctx) : null)
        || ("cameras" in p ? acsCamerasProblem(whole.cameras, u.domainId, ctx, props(u).cameras) : null)
        || (set && parent && whole.properties ? acsRefsProblem(u, u.kind, parent, whole.properties, Object.keys(set), ctx) : null);
    },
    // Команды единицы — из её operations (шаблон unitOptions): нет у единицы — 409 DEVICE_REFUSED
    actions: { "*": commandAction },
    commandParamsProblem, eventParamIs, eventFill: acsEventFill,
    // Система и контроллер СКУД (вид acfa) — цель события и действия unit по uid: область их не раскрывает, если триггер не назвал
    // acfa в kinds сам (у шага kinds нет — не раскрывает никогда); прежние правила с областью ведут себя как до 1.5
    ruleSingle: (code, kind) => (code === "unit" && kind === "acfa" ? true : undefined),
    // Шаг unit правила с params.parameters (профиль 1.5): объект отклонит параметр не по своим commands — шаг fail, причина
    // unit.parameter {reason, param, deviceId}. Без parameters и у других шагов — undefined: шаг идёт, как раньше
    ruleStep(code, n, a) {
      const p = (a && a.params) || {};
      if (code !== "unit" || !p.parameters || typeof p.parameters !== "object") return undefined;
      const bad = commandParamsProblem(n.commands, p.operation, p.parameters);
      return bad ? { code: "unit.parameter", params: { reason: bad.reason, param: bad.key, deviceId: n.id } } : null;
    },
    // Событие unit в тексте записи journal.write (профиль 1.6): подпись слова из eventNames шаблона — ближайший предок, который назвал
    // unitOptions; нет подписи — само слово, нет слова — undefined: код события
    ruleEventName(event, n, match, ctx) {
      if (event !== "unit" || match.word == null || match.word === "") return undefined;
      const model = match.model == null ? n.model : match.model;
      for (let i = 0, u = ctx.units.get(n.id); u && i < 32; i++, u = u.parentId ? ctx.units.get(u.parentId) : null) {
        const list = u.uid === n.id ? null : props(u).unitOptions;
        if (list) return ((list.find((o) => o.model === model && o.type === n.type) || {}).eventNames || {})[match.word] || String(match.word);
      }
      return String(match.word);
    },
    // Цель триггера — система или контроллер СКУД (вид acfa): событие unit слышно и от любой единицы под ней, если вид единицы —
    // из видов события триггера (x.kinds). Другие события — undefined: как раньше, только сам объект
    ruleCovers(event, n, x, ctx) {
      if (event !== "unit" || n.type !== "acfa") return undefined;
      let u = ctx.units.get(x.id);
      if (!u || !(x.kinds || []).includes(u.kind)) return false;
      for (let i = 0; u && u.parentId && i < 32; i++) {
        if (u.parentId === n.id) return true;
        u = ctx.units.get(u.parentId);
      }
      return false;
    },
  };

  /* ===== vms.live/1 — живое видео ===== */

  // Раздача камеры (V/03.1): создаётся первым зрителем, держится LIVE_GRACE_SEC, метки — сеть, для которой создана
  const LIVE_GRACE_SEC = 60;
  const liveLabels = (network) => (network === "outside" ? ["public-address"] : []);
  const liveFan = (rec, ctx) => {
    const f = (ctx.db.stand.live || {})[rec.id];
    return f && f.until > ctx.now() ? f : null;
  };
  const liveKeep = (rec, labels, ctx) => {
    ctx.db.stand.live = ctx.db.stand.live || {};
    ctx.db.stand.live[rec.id] = { labels, until: ctx.now() + LIVE_GRACE_SEC * 1000 };
  };
  const otherCluster = (rec, id, ctx) => {
    const url = (ctx.db.stand.otherCluster || {})[id];
    return url ? ctx.problem(409, "OTHER_CLUSTER", "Камера другого кластера: откройте вход через него", { params: { url } }) : null;
  };
  // Сервер объекта без связи: видео и звук через него не пойдут, а что с самим устройством — неизвестно (запрос ngp 165242Z, п. 3)
  const serverSilent = (rec, ctx) => (offline(serverOf(rec, ctx)) ? ctx.problem(409, "SERVER_OFFLINE", "Сервер не отвечает") : null);
  // Камера другого кластера, без связи — отказ (вид без профиля судит путь: старый — type, ядро — /kind)
  const liveRefused = (rec, ctx) => otherCluster(rec, rec.id, ctx) || serverSilent(rec, ctx) || (rec.online === false ? ctx.problem(409, "DEVICE_OFFLINE", "Камера без связи") : null);

  const live = {
    LIVE_GRACE_SEC,
    refused: liveRefused,
    start(rec, body, ctx) {
      const bad = liveRefused(rec, ctx);
      if (bad) return bad;
      if (body.streamId !== undefined && !streamsOf(rec).some((s) => s.id === body.streamId)) return ctx.problem(422, "VALIDATION_FAILED", "У камеры нет такого потока", { field: "streamId" });
      const labels = liveLabels(body.network), fan = liveFan(rec, ctx);
      if (fan && JSON.stringify(fan.labels) !== JSON.stringify(labels)) return ctx.problem(409, "OTHER_NETWORK", "Раздачу создали для другой сети", { params: { labels: fan.labels } });
      liveKeep(rec, labels, ctx);
      const ask = body.streamId !== undefined ? `stream=${encodeURIComponent(body.streamId)}` : `width=${body.width}&height=${body.height}`;
      // Настоящего видео встроенный сервер не отдаёт: на stub:// отвечает сама страница, api/whep-stub.js
      return { status: 200, body: { whepUrl: `stub://live/whep/${rec.id}?${ask}`, token: `stub-${ctx.newVersion()}`, expiresAt: ctx.iso(ctx.now() + LIVE_GRACE_SEC * 1000), gateway: labels.length ? "stub-public" : "stub-local" } };
    },
    move(rec, body, ctx) {
      const bad = liveRefused(rec, ctx);
      if (bad) return bad;
      if (ctx.db.stand.liveMoveDenied) return ctx.problem(403, "PERMISSION_DENIED", "Нет права переразмещать раздачу");
      liveKeep(rec, liveLabels(body.network), ctx);
      return { status: 204, body: null };
    },
  };

  /* ===== vms.talk/1 — разговор через динамик ===== */

  // Динамик (профиль 1.2, пункт A14). Динамик самого сервера — вид spk с родителем server: он один у сервера и без кодека
  // (кодек, битрейт и сжатие — у динамика IP-устройства). Отказ — 422 VALIDATION_FAILED, params.reason: onlyOne (у сервера уже есть
  // динамик; field /parentId), serverSpeaker (field — поле кодека)
  const CODEC_FIELDS = ["audioCodec", "bitrate", "compression"];
  function speakerProblem(u, parent, set, ctx) {
    if (!parent || parent.kind !== "server") return null;
    if (ctx.units.byParent(parent.uid).some((x) => x.kind === "spk" && x.uid !== u.uid)) return ctx.problem(422, "VALIDATION_FAILED", "У сервера один динамик", { field: "/parentId", params: { reason: "onlyOne" } });
    const f = CODEC_FIELDS.find((k) => set[k] != null);
    return f ? ctx.problem(422, "VALIDATION_FAILED", "У динамика сервера нет кодека, битрейта и сжатия", { field: f, params: { reason: "serverSpeaker" } }) : null;
  }
  const talk = {
    beforeCreate: (u, parent, ctx) => speakerProblem(u, parent && !parent.fresh ? parent : null, props(u), ctx),
    beforeSet: (u, patch, whole, ctx) => speakerProblem(u, u.parentId ? ctx.units.get(u.parentId) : null, flat(patch), ctx),
    beforeMove: (u, parentId, params, ctx) => speakerProblem(u, parentId ? ctx.units.get(parentId) : null, props(u), ctx),
    // Проверка звука: сервер проигрывает первый файл списка в режиме динамика. Итог — как у любой команды, в status.observed.check
    actions: {
      check(u, params, ctx) {
        const p = props(u), mode = p.playbackMode || "disabled", files = p.audioFiles || [];
        const no = (reason) => ctx.problem(409, "DEVICE_REFUSED", "Звук проверить нельзя", { params: { reason } });
        if (p.enabled === false) return no("disabled");
        if (mode === "disabled") return no("noMode");
        if (!files.length) return no("noAudio");
        const result = { file: files[0].path, mode };
        observedOf(u).check = { at: ctx.iso(ctx.now()), result };
        ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
        return { result: clone(result) };
      },
    },
    start(rec, ctx) {
      const owner = rec.parentId || rec.id;
      const far = otherCluster(rec, owner, ctx);
      if (far) return far;
      const silent = serverSilent(rec, ctx);
      if (silent) return silent;
      if (rec.online === false || rec.enabled === false) return ctx.problem(409, "DEVICE_OFFLINE", "Динамик без связи");
      if (ctx.db.stand.talkDenied) return ctx.problem(403, "PERMISSION_DENIED", "Нет права говорить через этот динамик");
      if (ctx.db.stand.talkRefused) return ctx.problem(409, "DEVICE_REFUSED", "Устройство отказало", { params: { reason: "refused" } });
      return { status: 200, body: { url: `stub://live/talk/${owner}/${rec.id}`, token: `stub-${ctx.newVersion()}`, expiresAt: ctx.iso(ctx.now() + LIVE_GRACE_SEC * 1000), gateway: "stub-local" } };
    },
  };

  /* ===== vms.ptz/1 — PTZ: аренда движения и пресеты; PTZ — свойство камеры ===== */

  // Аренда — на человека и камеру (ctx.state.ptz). Встроенный сервер камерами не движет: срок и положение по сумме движений
  const leasesOf = (ctx) => ctx.state.ptz || (ctx.state.ptz = new Map());
  const ptzKind = (rec, ctx) => ctx.kinds.profileOf(rec.type, "vms.ptz/1");
  function ptzProblem(rec, ctx) {
    if (!ptzKind(rec, ctx) || !rec.ptz) return ctx.problem(422, "NOT_SUPPORTED", "У камеры нет PTZ", { field: "ptz" });
    // Профиль 1.1: PTZ выключен администратором — поворота нет, как у камеры без PTZ
    if (rec.ptzEnabled === false) return ctx.problem(422, "NOT_SUPPORTED", "PTZ камеры выключен", { field: "ptzEnabled" });
    return rec.online === false ? ctx.problem(409, "DEVICE_OFFLINE", "Камера без связи") : null;
  }
  const presetCameraProblem = (rec, ctx) => (ptzKind(rec, ctx) ? null : ctx.problem(422, "NOT_SUPPORTED", "Пресеты бывают только у камеры", { field: "ptz" }));
  const presetNotFound = (ctx) => ctx.problem(404, "NOT_FOUND", "Пресет не найден(а)");
  // Профиль 1.2: положение камеры на стенде — сумма движений по аренде (ctx.state.ptzPos, на камеру). Скорость 1 за 10 с
  // даёт 1 по оси; поворот идёт по кругу от -1 до 1, наклон и зум упираются в края. Последняя аренда сменяет прежнюю
  const PTZ_RATE = 0.1;
  const posOf = (rec, ctx) => {
    const m = ctx.state.ptzPos || (ctx.state.ptzPos = new Map());
    if (!m.has(rec.id)) m.set(rec.id, { pan: 0, tilt: 0, zoom: 0, move: null });
    return m.get(rec.id);
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round2 = (v) => Math.round(v * 100) / 100 || 0;
  // stop: аренда кончилась (DELETE своей аренды); без stop идущее движение продолжается с нынешнего момента
  function ptzSettle(rec, ctx, stop) {
    const s = posOf(rec, ctx), m = s.move;
    if (m) {
      const t = Math.min(m.until, ctx.now()), sec = Math.max(0, t - m.at) / 1000;
      s.pan = ((((s.pan + (m.v.pan || 0) * PTZ_RATE * sec + 1) % 2) + 2) % 2) - 1;
      s.tilt = clamp(s.tilt + (m.v.tilt || 0) * PTZ_RATE * sec, -1, 1);
      s.zoom = clamp(s.zoom + (m.v.zoom || 0) * PTZ_RATE * sec, 0, 1);
      if (stop || ctx.now() >= m.until) s.move = null;
      else m.at = t;
    }
    return s;
  }
  // Профиль 1.3 (пробел F40): туры камеры — по записи целиком. Схема проверила поля; здесь — то, что схема не скажет:
  // id без повторов, запуск без оператора (idleStartSec) — у одного тура, пределы камеры tourMax и tourStepsMax.
  // Пресет точки не проверяется: его могли удалить позже, консоль показывает такую точку ошибкой
  function toursProblem(set, whole, ctx) {
    if (!whole || !("tours" in set) || !Array.isArray(whole.tours)) return null;
    const list = whole.tours, bad = (text, reason, params) => ctx.problem(422, "VALIDATION_FAILED", text, { field: "/properties/tours", params: Object.assign({ reason }, params) });
    const ids = list.map((t) => t.id), twice = ids.find((x, i) => ids.indexOf(x) !== i);
    if (twice !== undefined) return bad("У двух туров один id", "duplicateId", { id: twice });
    const idle = list.filter((t) => t.idleStartSec != null);
    if (idle.length > 1) return bad("Запускаться сам, когда камерой не управляют, может только один тур", "idleTwice", { ids: idle.map((t) => t.id) });
    if (whole.tourMax != null && list.length > whole.tourMax) return bad("Туров больше, чем позволяет камера", "tourMax", { max: whole.tourMax });
    const long = whole.tourStepsMax != null ? list.find((t) => t.steps.length > whole.tourStepsMax) : null;
    if (long) return bad("Точек в туре больше, чем позволяет камера", "tourStepsMax", { id: long.id, max: whole.tourStepsMax });
    return null;
  }

  // Профиль 1.4 (пункт A10): tagTrack по записи целиком. Число точек (minItems, maxItems) и поля судит схема. Здесь: обзорная камера —
  // существующий объект профиля vms.camera/1, не PTZ и не сама камера (field /properties/tagTrack/overviews/<i>/uid); точки не на
  // одной линии — ни в кадре обзорной камеры (x, y), ни в положениях PTZ (pan, tilt): field …/points, params.reason collinear
  const collinear = (pts) => {
    let a = pts[0], b = pts[0], far = 0;
    pts.forEach((p) => pts.forEach((q) => {
      const dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (dist > far) { far = dist; a = p; b = q; }
    }));
    return far < 1e-9 || pts.every((p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / far < 1e-3);
  };
  function tagTrackProblem(set, self, whole, ctx) {
    if (!whole || !("tagTrack" in set) || !whole.tagTrack || !Array.isArray(whole.tagTrack.overviews)) return null;
    const bad = (i, at, text, reason, params) => ctx.problem(422, "VALIDATION_FAILED", text, { field: `/properties/tagTrack/overviews/${i}/${at}`, params: Object.assign({ reason }, params) });
    const list = whole.tagTrack.overviews;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], cam = ctx.units.get(o.uid);
      if (o.uid === self.uid) return bad(i, "uid", "Обзорная камера — не сама камера", "self", { uid: o.uid });
      if (!cam || !ctx.kinds.profileOf(cam.kind, "vms.camera/1")) return bad(i, "uid", `Обзорной камеры ${o.uid} нет`, "unknown", { uid: o.uid });
      if ((cam.properties || {}).ptz) return bad(i, "uid", `«${cam.name}» — PTZ-камера: обзорной она быть не может`, "ptz", { uid: o.uid });
      const pts = o.points || [];
      if (collinear(pts.map((p) => [p.x, p.y]))) return bad(i, "points", "Точки в кадре обзорной камеры лежат на одной линии", "collinear", { space: "frame" });
      if (collinear(pts.map((p) => [p.pan, p.tilt]))) return bad(i, "points", "Положения PTZ лежат на одной линии", "collinear", { space: "ptz" });
    }
    return null;
  }

  const ptz = {
    problem: ptzProblem,
    // Новая камера (POST /units): tagTrack — те же проверки, что у правки
    beforeCreate: (u, parent, ctx) => tagTrackProblem(props(u), u, props(u), ctx),
    beforeSet(u, patch, whole, ctx) {
      return toursProblem(flat(patch), whole, ctx) || tagTrackProblem(flat(patch), u, whole, ctx);
    },
    // Команда ptz.test (пункт A12): камера поворачивается на один шаг и возвращается. Встроенный сервер камерой не движет:
    // проверяет, что поворот возможен (есть PTZ, он включён, камера на связи), и отвечает сразу
    actions: {
      "ptz.test": (u, params, ctx) => ptzProblem(Object.assign({ id: u.uid, type: u.kind }, props(u), { online: (u.status || {}).link !== "offline" }), ctx) || { result: {} },
    },
    // PUT presets/{n}: Problem | {same} — записи менять не надо | {presets} — новый состав (применяет сервер)
    put(rec, n, body, ctx) {
      // Имя устройству не идёт: связь и ptz его не судят
      const named = "name" in body;
      const bad = (named ? presetCameraProblem(rec, ctx) : ptzProblem(rec, ctx)) || ctx.lockedProblem([rec.id]);
      if (bad) return bad;
      // Положение пишет устройство в момент просьбы: у камеры за NAT связи нет, входа тоже. Подпись идёт правкой: ADR-0111 доп. (1)
      if (!named && rec.direct === false) return ctx.problem(409, "OTHER_CLUSTER", "Камера за NAT: положение пресета здесь не сохранить");
      if (!Number.isInteger(n) || n < 1) return ctx.problem(422, "VALIDATION_FAILED", "Номер пресета — с 1", { field: "n" });
      if (rec.presetMax != null && n > rec.presetMax) return presetNotFound(ctx);
      const had = (rec.presets || []).find((x) => x.n === n);
      let entry;
      if (named) {
        // Только имя: положение и savedOnDevice прежние; новой записи положения нет — savedOnDevice: false (профиль 1.2)
        entry = had ? Object.assign(clone(had), { name: String(body.name).trim() }) : { n, name: String(body.name).trim(), savedOnDevice: false };
      } else {
        // Без имени — положение: камера записывает нынешнее положение стенда, имя прежнее, у новой записи пустое
        const s = ptzSettle(rec, ctx);
        entry = Object.assign(had ? clone(had) : { n, name: "" }, { savedOnDevice: true, pan: round2(s.pan), tilt: round2(s.tilt), zoom: round2(s.zoom) });
        if (had && ["savedOnDevice", "pan", "tilt", "zoom"].every((k) => had[k] === entry[k])) return { same: true };
      }
      return { presets: (rec.presets || []).filter((x) => x.n !== n).map(clone).concat([entry]) };
    },
    // DELETE presets/{n}: запись снимается всегда; просьба камере забыть положение у встроенного сервера не моделируется
    drop(rec, n, ctx) {
      const bad = presetCameraProblem(rec, ctx) || ctx.lockedProblem([rec.id]);
      if (bad) return bad;
      if (rec.presetMax != null && n > rec.presetMax) return presetNotFound(ctx);
      if (!(rec.presets || []).some((x) => x.n === n)) return { same: true };
      return { presets: rec.presets.filter((x) => x.n !== n).map(clone) };
    },
    lease(rec, body, me, ctx) {
      const bad = ptzProblem(rec, ctx) || (rec.direct === false ? ctx.problem(422, "NOT_SUPPORTED", "Движение арендой недоступно: камера за NAT", { field: "direct" }) : null);
      if (bad) return bad;
      const expiresAt = ctx.iso(ctx.now() + body.ttlSec * 1000);
      leasesOf(ctx).set(`${rec.id}:${me}`, expiresAt);
      ptzSettle(rec, ctx).move = { me, at: ctx.now(), until: ctx.now() + body.ttlSec * 1000, v: { pan: body.pan, tilt: body.tilt, zoom: body.zoom } };
      return { status: 200, body: { expiresAt } };
    },
    release(rec, me, ctx) {
      leasesOf(ctx).delete(`${rec.id}:${me}`);
      // Стоп только своей аренды: движение другого человека идёт дальше
      const m = posOf(rec, ctx).move;
      ptzSettle(rec, ctx, !m || m.me === me);
      return { status: 204, body: null };
    },
  };

  /* ===== vms.timeline/1 — архив камеры: шкала, куски, удержания, отметки, дозапись ===== */

  // Шкала заглушки считается из id и часов, не хранится: так она живёт и на 250 000 камер. Сетка 4 часа: спаны не меняются
  // с ходом часов, spanId держится. Вторая по времени сетка — две эпохи над одним отрезком, дальше дозапись, резерв, устройство
  const TL_STEP = 4 * 3600000, TL_LEN = 3 * 3600000, TL_CELLS = 42;
  function camSpans(rec, ctx) {
    const main = rec.archiveId || ((rec.extraArchives || [])[0] || {}).archiveId;
    if (!main) return [];
    const t = ctx.now(), base = Math.floor(t / TL_STEP) * TL_STEP, out = [], extra = ((rec.extraArchives || [])[0] || {}).archiveId || main;
    const add = (startMs, endMs, epoch, source, over) => {
      const s = Object.assign({ startMs, endMs, epoch, source, backupOnly: false, fenced: false, archiveId: main, recordingId: rec.id }, over);
      s.spanId = `${s.recordingId}.e${epoch}.${source}.${s.fenced ? "f" : "n"}.${startMs}`;
      out.push(s);
    };
    for (let i = 0; i < TL_CELLS; i++) {
      const start = base - i * TL_STEP, end = i ? start + TL_LEN : Math.max(start + 60000, Math.floor(t / 60000) * 60000);
      add(start, end, 2, i === 2 ? "backfill" : "live");
      if (i === 1) add(start, end, 1, "live", { fenced: true });
      if (i === 3) add(end, start + TL_STEP - 60000 * 30, 1, "live", { backupOnly: true, archiveId: extra, recordingId: `${rec.id}-backup` });
      if (i === 4) add(end, start + TL_STEP - 60000 * 30, 1, "device", { backupOnly: false });
    }
    return out.filter((s) => s.endMs > s.startMs);
  }
  const spanShow = (s, ctx) => ({ spanId: s.spanId, start: ctx.iso(s.startMs), end: ctx.iso(s.endMs), archiveId: s.archiveId, recordingId: s.recordingId, epoch: s.epoch, source: s.source, backupOnly: s.backupOnly, fenced: s.fenced });
  const recordingsOf = (rec, ctx) => [...new Set(camSpans(rec, ctx).map((s) => s.recordingId))];
  function timelineGone(rec, ctx) {
    const out = clone(ctx.db.stand.timelineUnavailable || []), srv = rec.serverId && ctx.byId("servers", rec.serverId);
    if (srv && srv.online === false) out.push({ what: "server", id: srv.id, reason: "Регистратор не отвечает: архив не утрачен, лента может быть неполной" });
    return out;
  }
  const holdsAll = (ctx) => ctx.db.holds || (ctx.db.holds = []);
  const marksAll = (ctx) => ctx.db.bookmarks || (ctx.db.bookmarks = []);
  const holdShow = (h, ctx) => {
    const rec = ctx.byId("devices", h.deviceId), ids = [...new Set(camSpans(rec, ctx).map((s) => s.archiveId))];
    // Копии из replicateFrom с heldOnly (vms.archive/1 1.3) — состояние pushed в хранилище-цели; поле copies наружу не идёт
    const copies = Object.keys(h.copies || {}).filter((id) => !ids.includes(id)).map((archiveId) => ({ archiveId, state: "pushed" }));
    const out = Object.assign(clone(h), { states: ids.map((archiveId) => ({ archiveId, state: ctx.db.stand.holdState || "here" })).concat(copies) });
    delete out.copies;
    return out;
  };
  // Запись удержаний, отметок и дозаписи чужого кластера не идёт: чтение есть, правка — нет
  const keepRefused = (rec, ctx) => otherCluster(rec, rec.id, ctx) || (ctx.db.stand.keepDenied ? ctx.problem(403, "PERMISSION_DENIED", "Нет права") : null);
  const backTime = (at) => String(9e15 - Date.parse(at)).padStart(17, "0");
  // Закладка — момент или отрезок (ADR-0117 доп. (1) п. 2): у старых строк типа нет, это момент
  // Категории закладок и предел длины — у домена камеры (vms.domain.bookmarks/1). Закладка хранит id: категорию удалили — её нет
  // и в ответе, удаление отменили — она снова на месте
  const markOptions = (rec, ctx) => { const u = ctx.units.get(rec.id), d = u && ctx.units.get(u.domainId); return (d && props(d).bookmarks) || {}; };
  const markShow = (m, known) => {
    const out = Object.assign({ type: "moment" }, clone(m)), ids = (m.categories || []).filter((id) => Object.hasOwn(known, id));
    delete out.categories;
    delete out.confidential;
    return Object.assign(out, ids.length ? { categories: ids } : {}, m.confidential ? { confidential: true } : {});
  };
  const MARK_SECRET = "CONFIDENTIAL_BOOKMARKS";
  const markEnd = (m) => Date.parse(m.type === "span" && m.to ? m.to : m.occurred);
  // Сутки с записью — в поясе системы (Me.timezone)
  const recDay = (ms, ctx) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: ctx.db.timezone || "UTC" });

  const timeline = {
    camSpans, timelineGone, holdShow, keepRefused, holdsAll, marksAll,
    spans(rec, q, ctx) {
      const from = q.from ? Date.parse(q.from) : -Infinity, to = q.to ? Date.parse(q.to) : Infinity;
      if (from >= to) return ctx.problem(422, "VALIDATION_FAILED", "Конец окна раньше начала", { field: "to" });
      const rows = camSpans(rec, ctx).filter((s) => s.startMs < to && s.endMs > from);
      return ctx.pageList(q, `timeline:${rec.id}`, rows, (s) => `${String(s.startMs).padStart(15, "0")}|${s.spanId}`, (s) => spanShow(s, ctx), { unavailable: timelineGone(rec, ctx) });
    },
    playback(rec, q, ctx) {
      const at = Date.parse(q.at);
      if (!(at > 0)) return ctx.problem(422, "VALIDATION_FAILED", "Укажите момент", { field: "at" });
      const list = camSpans(rec, ctx), over = list.filter((s) => s.startMs <= at && at < s.endMs);
      const span = q.spanId ? list.find((s) => s.spanId === q.spanId && s.startMs <= at && at < s.endMs) : over.find((s) => !s.fenced) || over[0];
      if (!span) return ctx.problem(404, "NOT_FOUND", "Запись не найден(а)");
      const k = Math.floor((at - span.startMs) / 60000), from = span.startMs + k * 60000, end = Math.min(from + 60000, span.endMs);
      return { status: 200, body: { url: `stub://piece/${rec.id}/e${span.epoch}/${from}-${end}.mp4?t=stub-${ctx.newVersion()}`, from: ctx.iso(from), to: ctx.iso(end), expiresAt: ctx.iso(ctx.now() + 120000), spanId: span.spanId } };
    },
    holds: (rec, q, ctx) => ctx.pageList(q, `holds:${rec.id}`, holdsAll(ctx).filter((h) => h.deviceId === rec.id), (h) => h.id, (h) => holdShow(h, ctx)),
    hold(rec, body, ctx) {
      const bad = keepRefused(rec, ctx);
      if (bad) return bad;
      const from = Math.floor(Date.parse(body.from) / 1000), to = Math.floor(Date.parse(body.to) / 1000);
      if (!(to > from)) return ctx.problem(422, "VALIDATION_FAILED", "Конец позже начала", { field: "to" });
      const id = `${rec.id}-${from}-${to}`, ids = body.recordingIds || recordingsOf(rec, ctx);
      const was = holdsAll(ctx).find((h) => h.id === id);
      if (was) {
        was.recordingIds = [...new Set(was.recordingIds.concat(ids))];
        ctx.send("entity.changed", { kind: "hold", entityId: id, payload: { deviceId: rec.id } });
        return { status: 200, body: holdShow(was, ctx) };
      }
      const h = { id, deviceId: rec.id, from: ctx.iso(from * 1000), to: ctx.iso(to * 1000), recordingIds: ids, by: ctx.myLogin(), at: ctx.iso(ctx.now()), releasedAt: null };
      if (body.note) h.note = body.note;
      holdsAll(ctx).push(h);
      ctx.send("entity.created", { kind: "hold", entityId: id, payload: { deviceId: rec.id } });
      return { status: 201, body: holdShow(h, ctx) };
    },
    bookmarks(rec, q, ctx) {
      if (ctx.db.stand.keepDenied) return ctx.problem(403, "PERMISSION_DENIED", "Нет права на закладки");
      const from = q.from ? Date.parse(q.from) : -Infinity, to = q.to ? Date.parse(q.to) : Infinity;
      // Конфиденциальную закладку без функции роли не отдаём: ни в списке, ни в счётчике. Отрезок попадает в окно, если пересекает его
      const secret = ctx.hasFeature(MARK_SECRET), known = markOptions(rec, ctx).categories || {};
      const rows = marksAll(ctx).filter((m) => m.deviceId === rec.id && (secret || !m.confidential) && markEnd(m) >= from && Date.parse(m.occurred) <= to);
      return ctx.pageList(q, `bookmarks:${rec.id}`, rows, (m) => `${backTime(m.occurred)}|${m.id}`, (m) => markShow(m, known));
    },
    bookmark(rec, body, ctx) {
      const bad = keepRefused(rec, ctx);
      if (bad) return bad;
      if (body.confidential === true && !ctx.hasFeature(MARK_SECRET))
        return ctx.problem(403, "PERMISSION_DENIED", "Нет права на конфиденциальные закладки", { field: "confidential", params: { feature: MARK_SECRET } });
      const { categories: known = {}, maxHours } = markOptions(rec, ctx), ids = body.categories || [];
      const lost = ids.findIndex((id) => !Object.hasOwn(known, id));
      if (lost >= 0) return ctx.problem(422, "VALIDATION_FAILED", "Такой категории закладок в домене нет", { field: `categories/${lost}`, params: { reason: "unknownCategory", id: ids[lost] } });
      if (!trimmed(body.note) && !ids.length) return ctx.problem(422, "VALIDATION_FAILED", "Напишите комментарий или выберите категорию", { field: "note" });
      const at = ctx.iso(ctx.now()), type = body.type || "moment";
      const m = { id: ctx.uuid("bookmark"), deviceId: rec.id, note: (body.note || "").trim(), type, occurred: body.occurred || at, at, by: ctx.myLogin() };
      if (type === "span") {
        if (!(Date.parse(body.to) > Date.parse(m.occurred))) return ctx.problem(422, "VALIDATION_FAILED", "Конец отрезка позже начала", { field: "to" });
        // Предел домена — только сохранённый: домен без него принимает отрезки любой длины, как до 0.112.0
        if (maxHours && Date.parse(body.to) - Date.parse(m.occurred) > maxHours * 3600000)
          return ctx.problem(422, "VALIDATION_FAILED", "Закладка длиннее предела домена", { field: "to", params: { reason: "tooLong", limitHours: maxHours } });
        m.to = body.to;
      } else if (body.to) return ctx.problem(422, "VALIDATION_FAILED", "Конец — только у отрезка", { field: "to" });
      if (ids.length) m.categories = [...new Set(ids)];
      if (body.confidential === true) m.confidential = true;
      marksAll(ctx).push(m);
      ctx.send("entity.created", { kind: "bookmark", entityId: m.id, payload: { deviceId: rec.id } }, m.confidential ? () => ctx.hasFeature(MARK_SECRET) : undefined);
      return { status: 201, body: markShow(m, known) };
    },
    // Сутки с записью для календаря окна выгрузки (GET /units/{uid}/recording-days): from, to — даты, нет — последние 31 сутки
    days(rec, q, ctx) {
      const day = 86400000, to = q.to ? Date.parse(q.to + "T12:00:00Z") : ctx.now(), from = q.from ? Date.parse(q.from + "T12:00:00Z") : to - 30 * day;
      if (!(to >= from)) return ctx.problem(422, "VALIDATION_FAILED", "Конец раньше начала", { field: "to" });
      if ((to - from) / day > 366) return ctx.problem(422, "VALIDATION_FAILED", "Не больше года", { field: "from" });
      const got = new Set();
      camSpans(rec, ctx).forEach((s) => { for (let t = s.startMs; t < s.endMs; t += 3600000) got.add(recDay(t, ctx)); got.add(recDay(s.endMs - 1, ctx)); });
      const days = [];
      for (let t = from; t <= to + 1; t += day) { const d = recDay(t, ctx); if (!days.length || days[days.length - 1].date !== d) days.push({ date: d, recorded: got.has(d) }); }
      return { status: 200, body: { days, unavailable: timelineGone(rec, ctx) } };
    },
    fetch(rec, body, ctx) {
      const bad = keepRefused(rec, ctx);
      if (bad) return bad;
      const from = Date.parse(body.from), to = Date.parse(body.to);
      if (!(to > from)) return ctx.problem(422, "VALIDATION_FAILED", "Конец позже начала", { field: "to" });
      if (rec.archiveId !== body.archiveId) return ctx.problem(409, "NO_PRIMARY", "Основной записи своего кластера нет: закрепить некуда", { field: "archiveId" });
      // Камера со встроенным хранилищем: пропуски внутри периода заказываются отдельно от просьб «закрепить» и квоту не тратят (vms.edge/1)
      const edgeOrdered = edgePull(rec.id, from, to, ctx);
      if (body.edgeOnly === true) return { status: 200, body: { accepted: 0, refused: [], edgeOrdered } };
      const parts = [];
      for (let a = from; a < to; a += 86400000) parts.push({ from: ctx.iso(a), to: ctx.iso(Math.min(a + 86400000, to)) });
      const free = 7 - (ctx.db.stand.fetchTaken || 0), ok = parts.slice(0, Math.max(free, 0));
      ctx.db.stand.fetchTaken = (ctx.db.stand.fetchTaken || 0) + ok.length;
      return { status: 200, body: { accepted: ok.length, refused: parts.slice(ok.length).map((x) => Object.assign(x, { reason: "per_person" })), edgeOrdered } };
    },
  };

  /* ===== vms.pos/1 — источник событий (касса): камеры титров, вид титров, разбор чека, приём данных, сырые строки ===== */

  // Зона титров, пока администратор её не задал: слева вверху, как пресет формы
  const POS_AREA = { x: 0.02, y: 0.04, w: 0.52, h: 0.74 };
  const POS_RAW_KEEP = 200;
  const POS_RAW_SAMPLE = [["КАССА 3   СМЕНА 128", 20], ["ЧЕК 004512   08.11.2026 10:42", 18], ["Молоко 3,2% 1 л          89,90", 16], ["Хлеб бородинский         54,00", 15],
    ["Пиво светлое 0,5 л      129,00", 13], ["Отмена позиции: Пиво    -129,00", 11], ["СКИДКА 10%               -14,39", 10], ["ИТОГО                   129,51", 9],
    ["Оплата: карта ****1234", 8], ["СПАСИБО ЗА ПОКУПКУ", 8], ["КАССА 3   ОЖИДАНИЕ", 1]];
  // Сервер сам закрывает чек на этой строке (CTextEventSource, MAX_TEXT_EVENT_STRING_COUNT)
  const POS_RECEIPT_LINES = 2000;
  const POS_CODEPAGE = { auto: "windows-1251", utf8: "utf-8", dos2win: "ibm866" };
  const POS_SECTIONS = ["PROLOG", "BODY", "EPILOG", "HIDE_TITLES"];
  // Байты, которые прислала касса: стенд хранит строки текстом, а кодировку кассы — в stand.posSources[uid].encoding
  function posBytes(text, encoding) {
    if (encoding === "utf8") return new TextEncoder().encode(text);
    const table = new TextDecoder(POS_CODEPAGE[encoding]).decode(Uint8Array.from({ length: 256 }, (_, i) => i));
    return Uint8Array.from([...text], (ch) => { const i = table.indexOf(ch); return i < 0 ? 63 : i; });
  }
  // Парсер XML (.txt) — текст UTF-8 с разделами: PROLOG, BODY, EPILOG, HIDE_TITLES называют номера функций, раздел с номерами —
  // текст титров с полями <Тег>; // — примечание. Без EPILOG драйвер не находит конец чека
  function posXmlParser(content) {
    const out = { functions: new Set(), start: [], end: [], hidden: new Set(), text: new Map() };
    let keys = [];
    let known = false;
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes("\uFFFD")) return { problem: { reason: "encoding", line: i + 1 } };
      const line = /^\s*\/\//.test(lines[i]) ? "" : lines[i];
      const head = /^\[(.+)\]$/.exec(line.trim());
      if (head) {
        keys = head[1].split(",").map((x) => x.trim());
        known = known || POS_SECTIONS.includes(keys[0]);
        continue;
      }
      if (!line.trim() || !keys.length) continue;
      const id = line.trim();
      if (POS_SECTIONS.includes(keys[0])) {
        if (keys[0] === "HIDE_TITLES") out.hidden.add(id);
        else out.functions.add(id);
        if (keys[0] === "PROLOG") out.start.push(id);
        if (keys[0] === "EPILOG") out.end.push(id);
      } else keys.filter((k) => /^\d+$/.test(k)).forEach((k) => out.text.set(k, (out.text.get(k) || []).concat(line)));
    }
    if (!known) return { problem: { reason: "badFormat" } };
    return { parser: out, problem: out.end.length ? null : { reason: "noEpilog" } };
  }
  // Парсер POS (.prl) стенда: строка — регулярное выражение, табуляция, замена. Формат настоящего файла знает драйвер
  function posTextParser(content) {
    const rules = [];
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim() || lines[i].startsWith("#")) continue;
      const [from, to] = lines[i].split("\t");
      try {
        if (to === undefined) throw new Error("нет замены");
        rules.push([new RegExp(from, "g"), to]);
      } catch (e) {
        return { problem: { reason: "badFormat", line: i + 1 } };
      }
    }
    return rules.length ? { rules, problem: null } : { problem: { reason: "badFormat" } };
  }
  const xmlText = (v) => v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  // Файл парсера источника: {info, xml | rules, problem}. Файл читает служба сервера источника
  function posParser(cfg, serverId, ctx) {
    const xml = /\.txt$/i.test(cfg.parserFile), legacy = cfg.vendor === "POSLegacy";
    const info = { path: cfg.parserFile, format: xml ? "xml" : "pos" };
    const no = (problem) => ({ info, problem });
    if (!legacy && !xml) return no({ reason: "driver" });
    if (legacy && xml !== (cfg.terminalType === "XML PROTOCOL")) return no({ reason: "terminalType" });
    const server = serverId ? ctx.units.get(serverId) : null;
    if (!server) return no({ reason: "noServer" });
    const at = fileAt(server, cfg.parserFile, ctx);
    if (at.reason || at.node.type !== "file") return no({ reason: at.reason || "notFound" });
    if (at.node.access === "none") return no({ reason: "denied" });
    const content = at.node.content || "";
    if (!xml) {
      const read = posTextParser(content);
      return Object.assign(read, { info });
    }
    const read = posXmlParser(content);
    if (read.parser) Object.assign(info, { functions: read.parser.functions.size, start: read.parser.start, end: read.parser.end });
    return { info, xml: read.parser, problem: read.problem };
  }
  // Что сервер получит из строк кассы с этими настройками: ничего не сохраняет. Настройки, которых нет в params, — из объекта
  function posParse(u, params, ctx) {
    const cfg = Object.assign({ vendor: "PosXml", encoding: "auto", processing: "line", terminalType: null, parserFile: null }, props(u));
    ["vendor", "encoding", "processing", "terminalType", "parserFile"].forEach((k) => k in params && (cfg[k] = params[k]));
    const home = serverOf(ctx.legacy.view(u), ctx);
    // Файл, которого в объекте нет, читают только с правом «edit» на сервер — как neural.checkModel: иначе команда перебирала бы чужие файлы
    if (cfg.parserFile && cfg.parserFile !== (props(u).parserFile || null) && home) {
      const denied = ctx.rightProblem(ctx.units.get(home.id), { level: "edit" }, "Проверить другой файл парсера может тот, у кого есть уровень edit на сервер источника");
      if (denied) return denied;
    }
    const wire = (posStand(u.uid, ctx) || {}).encoding || "auto";
    const decoder = new TextDecoder(POS_CODEPAGE[cfg.encoding || "auto"]);
    const read = cfg.parserFile ? posParser(cfg, home && home.id, ctx) : { info: null, problem: null };
    const limit = params.limit || 50, items = [];
    let skipped = 0;
    for (const { at, text } of rawLines(u.uid, ctx).slice(-limit)) {
      const got = decoder.decode(posBytes(text, wire));
      const push = (value, mark) => items.push(Object.assign({ at: ctx.iso(Date.parse(at)), text: value }, mark ? { mark } : {}));
      if (read.xml && !read.problem) {
        // По протоколу XML строка без функции, которую знает парсер, в титры не идёт
        const n = (/<FunctionNumber(?:\s[^>]*)?>\s*(\d+)\s*<\/FunctionNumber>/.exec(got) || [])[1];
        if (!n || !read.xml.functions.has(n)) { skipped++; continue; }
        const mark = read.xml.start.includes(n) ? "start" : read.xml.end.includes(n) ? "end" : null;
        const lines = read.xml.hidden.has(n) ? [] : read.xml.text.get(n) || [];
        if (!lines.length) skipped++;
        lines.forEach((line, i) => push(line.replace(/<([^<>/\s]+)>/g, (_, tag) => {
          const name = tag.replace(/[^\w.:-]/g, "\\$&");
          const v = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(got);
          return v ? xmlText(v[1].replace(/<[^>]*>/g, "")) : "";
        }).trimEnd(), mark === "start" ? (i === 0 ? mark : null) : i === lines.length - 1 ? mark : null));
        continue;
      }
      if (cfg.processing === "json") {
        // Строки не в формате JSON драйвер не передаёт
        let data = null;
        try { data = JSON.parse(got); } catch (e) { data = null; }
        if (!data || typeof data !== "object" || Array.isArray(data)) { skipped++; continue; }
        const titles = data.titles && typeof data.titles === "object" ? data.titles.text_message : undefined;
        push(typeof titles === "string" ? titles : JSON.stringify(data));
        continue;
      }
      const rows = cfg.processing === "event" ? [got.replace(/[\x00-\x1f]+/g, " ").trim()] : got.split(/[\r\n]+/);
      rows.filter(Boolean).forEach((row) => push((read.problem ? [] : read.rules || []).reduce((t, [from, to]) => t.replace(from, to), row)));
    }
    return { result: { parser: read.info, problem: read.problem || null, items: items.slice(-200), skipped, receiptLinesMax: POS_RECEIPT_LINES } };
  }
  const posStand = (uid, ctx) => ((ctx.db.stand && ctx.db.stand.posSources) || {})[uid];
  // Строки источника, пока ничего не подложили: свои из stand.posSources или общий пример чека
  const rawLines = (uid, ctx) => {
    const own = (posStand(uid, ctx) || {}).lines;
    const sample = own ? own.map((text, i) => [text, own.length - i]) : POS_RAW_SAMPLE;
    return rawOf(ctx).get(uid) || sample.map(([text, ago]) => ({ at: ctx.iso(ctx.now() - ago * 1000), text }));
  };
  const rawOf = (ctx) => ctx.state.posRaw || (ctx.state.posRaw = new Map());
  const RS232_ONLY = ["comPort", "baudRate", "parity"];
  // Правка (или новый объект) приводится к согласованному виду: cameraId (устарело) — первая камера overlays; поля RS-232 и UDP
  // — только у своего протокола. set — свойства правки (JSON Merge Patch; хук дополняет её), old — свойства объекта сейчас
  function posNorm(set, old, ctx) {
    const bad = (m) => ctx.problem(422, "VALIDATION_FAILED", m, { field: "overlays" });
    const oldList = Array.isArray(old.overlays) ? old.overlays : [];
    if ("overlays" in set) {
      const list = set.overlays || [];
      set.overlays = list;
      if (list.length) set.cameraId = list[0].cameraId;
      else if (old.cameraId != null || set.cameraId != null) set.cameraId = null;
      else delete set.cameraId;
    } else if ("cameraId" in set) {
      const c = set.cameraId;
      if (c == null) {
        if (oldList.length) set.overlays = [];
      } else {
        const cam = ctx.byId("devices", c);
        if (!cam || !ctx.kinds.profileOf(cam.type, "vms.camera/1")) return ctx.problem(422, "VALIDATION_FAILED", `Нет камеры ${c}`, { field: "cameraId" });
        // Камера встаёт первой и берёт зону прежней первой; остальные остаются, повтор снимается
        const next = oldList.length && oldList[0].cameraId === c ? oldList : [{ cameraId: c, area: clone((oldList[0] || {}).area || POS_AREA) }].concat(oldList.slice(1).filter((o) => o.cameraId !== c));
        if (JSON.stringify(next) !== JSON.stringify(oldList)) set.overlays = next;
      }
    }
    for (const o of set.overlays || []) {
      const cam = ctx.byId("devices", o.cameraId);
      if (!cam || !ctx.kinds.profileOf(cam.type, "vms.camera/1")) return bad(`Нет камеры ${o.cameraId}`);
      if (o.area.x + o.area.w > 1 + 1e-9 || o.area.y + o.area.h > 1 + 1e-9) return bad("Зона выходит за кадр: x + w и y + h не больше 1");
    }
    if (new Set((set.overlays || []).map((o) => o.cameraId)).size !== (set.overlays || []).length) return bad("Камера в списке титров одна");
    const final = Object.assign({}, old, set);
    const proto = final.protocol || "tcp";
    const stray = (names, want) => {
      if (proto === want) return null;
      const name = names.find((k) => set[k] != null);
      if (name) return ctx.problem(422, "VALIDATION_FAILED", `Поле ${name} — только при protocol = ${want}`, { field: name });
      names.forEach((k) => old[k] != null && !(k in set) && (set[k] = null));
      return null;
    };
    return stray(RS232_ONLY, "rs232") || stray(["udpMaxPacket"], "udp");
  }
  const pos = {
    // cameraId — копия первой камеры overlays: камеры, снятые удалением, не оставляют в нём чужого значения
    view(out) {
      const p = out.properties, list = p && p.overlays;
      if (Array.isArray(list)) p.cameraId = list.length ? list[0].cameraId : null;
    },
    beforeCreate(u, parent, ctx) {
      const set = props(u), bad = posNorm(set, {}, ctx);
      Object.keys(set).forEach((k) => set[k] === null && delete set[k]);
      return bad;
    },
    beforeSet(u, patch, whole, ctx) {
      return patch.properties ? posNorm(patch.properties, props(u), ctx) : null;
    },
    // Сырые строки: от старых к новым, последние limit. Пока источнику ничего не подкладывали (и не очищали), вместо строк —
    // пример чека (заглушка стенда): он не хранится, первая подложенная строка начинает список с []
    raw(rec, q, ctx) {
      const n = q.limit === undefined ? 50 : Number(q.limit);
      if (!Number.isInteger(n) || n < 1 || n > 200) return ctx.problem(422, "VALIDATION_FAILED", "limit от 1 до 200", { field: "/limit" });
      return { status: 200, body: { items: clone(rawLines(rec.id, ctx).slice(-n)) } };
    },
    actions: { "pos.parse": posParse },
    // Строка от кассы по at (позже всех — в конец); clear: true очищает список, пример чека больше не возвращается
    push(rec, body, ctx) {
      const all = rawOf(ctx);
      if (body.clear === true) {
        all.set(rec.id, []);
        return { status: 200, body: { applied: true } };
      }
      const text = body.text;
      if (typeof text !== "string" || !text || text.length > 1000) return ctx.problem(422, "VALIDATION_FAILED", "text: строка до 1000 символов", { field: "text" });
      const at = body.at === undefined ? ctx.iso(ctx.now()) : body.at;
      if (Number.isNaN(Date.parse(at))) return ctx.problem(422, "VALIDATION_FAILED", "at: дата и время", { field: "at" });
      const list = all.get(rec.id) || [];
      let i = list.length;
      while (i > 0 && Date.parse(list[i - 1].at) > Date.parse(at)) i--;
      list.splice(i, 0, { at, text });
      all.set(rec.id, list.slice(-POS_RAW_KEEP));
      return { status: 200, body: { applied: true } };
    },
  };

  /* ===== vms.edge/1 — встроенное хранилище камеры и регистратора: репликация в архив сервера ===== */

  // Состояние репликации — status.observed.replicationStatus; свойство replication — настройка. Сервер хранит факты (пропуски, последний
  // забор, байты за сутки), а state, timeLeftSec, nextTransferAt, cameras считает при чтении. mode all и recordMode replica камеры
  // без replicaFrom — одно и то же: правка хранилища ставит режим камерам, правка камеры меняет mode при чтении
  const EDGE_KEEP_MS = 7 * 86400000;
  const EDGE_SEC_PER_MIN = 4; // секунд часов сервера на забор одной минуты записи
  const EDGE_BYTES_PER_MIN = 30 * 1024 * 1024; // около 4 Мбит/с
  const EDGE_WORST = ["waiting", "running", "planned", "ok", "off"];
  const edgeRuns = (ctx) => ctx.state.edgeRuns || (ctx.state.edgeRuns = new Map());
  const edgeSeen = (ctx) => ctx.state.edgeSeen || (ctx.state.edgeSeen = new Map());
  const edgeOwner = (u, ctx) => (u.parentId ? ctx.units.get(u.parentId) : null);
  const edgeIsNvr = (u, ctx) => (edgeOwner(u, ctx) || {}).kind === "ipsrv";
  function edgeCams(u, ctx) {
    const o = edgeOwner(u, ctx);
    if (!o) return [];
    return o.kind === "camera" ? [o] : ctx.units.byParent(o.uid).filter((x) => x.kind === "camera");
  }
  const edgeEmbedded = (c) => props(c).recordMode === "replica" && !props(c).replicaFrom;
  const obsGet = (u, k) => ((u.status || {}).observed || {})[k];
  const EDGE_NONE = { gaps: [], bytesToday: 0 };
  const edgeRead = (u) => obsGet(u, "replicationStatus") || EDGE_NONE;
  // Факты пишутся только здесь: чтение (view) их не создаёт. Хранилище с фактами попадает в такт часов (edgeActive)
  function edgeFacts(u, ctx) {
    const o = observedOf(u);
    if (!o.replicationStatus) o.replicationStatus = { gaps: [], bytesToday: 0 };
    edgeActive(ctx).add(u.uid);
    return o.replicationStatus;
  }
  // Такт часов не обходит все хранилища (на большом стенде их тысячи): только те, у кого есть факты репликации
  function edgeActive(ctx) {
    if (!ctx.state.edgeActive) ctx.state.edgeActive = new Set(ctx.units.byKind("storage").filter((x) => obsGet(x, "replicationStatus")).map((x) => x.uid));
    return ctx.state.edgeActive;
  }
  // Носитель с ошибкой или устройство не отдаёт записи по Profile G: сервер ничего не заберёт (reason media или profile)
  const edgeBlocked = (u) => (obsGet(u, "mediaOk") === false ? "media" : obsGet(u, "profileG") === false ? "profile" : null);
  const edgeLinkOk = (...list) => list.every((x) => !x || (x.status || {}).link !== "offline");
  // Настройка, как её видит клиент. mode all — только если КАЖДАЯ камера, кроме исключённых, забирает с этого хранилища (replica без
  // replicaFrom); иначе off (смешанное состояние: часть камер пишет сама). В mode all archiveId — общий архив этих камер, если он один
  function edgeRepOf(u, ctx) {
    const st = props(u).replication || {}, cams = edgeCams(u, ctx), ids = new Set(cams.map((c) => c.uid));
    const excluded = (st.excludedCameras || []).filter((id) => ids.has(id));
    const active = cams.filter((c) => !excluded.includes(c.uid));
    const all = active.length > 0 && active.every(edgeEmbedded);
    const arcs = new Set(active.map((c) => props(c).archiveId || null));
    const first = active[0] || cams[0];
    const archiveId = all && arcs.size === 1 ? [...arcs][0] : st.archiveId != null ? st.archiveId : first ? props(first).archiveId || null : null;
    // frameSkip (профиль 1.3, пункт B12): прореживание всего, что сервер забирает с хранилища; нет значения — все кадры (none),
    // и в ответе поля нет, как до 1.3
    return Object.assign({ mode: all ? "all" : "off", archiveId, speedLimitMbps: st.speedLimitMbps || 0 }, st.frameSkip ? { frameSkip: st.frameSkip } : {}, { excludedCameras: excluded });
  }
  // Сколько живёт запись на устройстве: объём / (около 43 ГБ в сутки на камеру); без объёма устройство не стирает (null)
  function edgeKeepMs(u, ctx) {
    const size = props(u).sizeBytes;
    return size ? (size / GB / (43 * Math.max(1, edgeCams(u, ctx).length))) * 86400000 : null;
  }
  const edgeGapsOf = (u, c, f, ctx) => (f.gaps || []).filter((g) => !edgeIsNvr(u, ctx) || g.cameraId === c.uid);
  const gapView = (g, withCamera) => {
    const out = {};
    if (withCamera && g.cameraId) out.cameraId = g.cameraId;
    out.from = g.from;
    out.to = g.to;
    out.result = g.result;
    return out;
  };
  const gapMin = (g) => Math.max(1, Math.round((Date.parse(g.to) - Date.parse(g.from)) / 60000));
  // Состояние одной камеры (у хранилища камеры — единственной)
  function edgeScope(u, c, rep, f, ctx) {
    const now = ctx.now(), gaps = edgeGapsOf(u, c, f, ctx), queued = gaps.filter((g) => g.result === "queued");
    const run = edgeRuns(ctx).get(`${u.uid}|${c.uid}`);
    const eligible = edgeEmbedded(c) && !rep.excludedCameras.includes(c.uid);
    const online = edgeLinkOk(u, edgeOwner(u, ctx), c) && !edgeBlocked(u);
    const next = ctx.nextReplication(c);
    // У регистратора последний забор — у каждой камеры свой; у исключённой камеры чужого забора нет
    const last = edgeIsNvr(u, ctx) ? (f.lastBy && f.lastBy[c.uid]) || (eligible ? f.lastTransferAt : null) : f.lastTransferAt;
    let state, timeLeftSec = null;
    if (run && run.until > now) {
      state = "running";
      timeLeftSec = Math.ceil((run.until - now) / 1000);
    } else if (queued.length) {
      state = !online ? "waiting" : eligible || queued.some((g) => g.want) ? "running" : "planned";
      if (state === "running") timeLeftSec = queued.reduce((a, g) => a + gapMin(g), 0) * EDGE_SEC_PER_MIN;
    } else if (eligible) state = online ? "ok" : "waiting";
    else state = last || gaps.some((g) => g.result === "done") ? "ok" : "off";
    if ((state === "ok" || state === "off") && next) state = "planned";
    return { state, timeLeftSec, nextTransferAt: next, lastTransferAt: last || null, eligible, gaps: gaps.filter((g) => Date.parse(g.to) >= now - EDGE_KEEP_MS).sort((x, y) => Date.parse(y.from) - Date.parse(x.from)) };
  }
  function edgeStatus(u, ctx) {
    const rep = edgeRepOf(u, ctx), f = edgeRead(u), nvr = edgeIsNvr(u, ctx), cams = edgeCams(u, ctx);
    const scopes = cams.map((c) => [c, edgeScope(u, c, rep, f, ctx)]);
    const state = scopes.length ? EDGE_WORST.find((w) => scopes.some(([, s]) => s.state === w)) : "off";
    const left = scopes.map(([, s]) => s.timeLeftSec).filter((x) => x != null);
    const lags = cams.filter((c) => edgeEmbedded(c) && obsGet(c, "replicaLagSec") != null).map((c) => obsGet(c, "replicaLagSec"));
    const out = { state, bytesToday: f.bytesToday || 0, lastTransferAt: f.lastTransferAt || null };
    if (lags.length) out.lagSec = Math.max(...lags);
    out.timeLeftSec = left.length ? left.reduce((a, b) => a + b, 0) : null;
    out.nextTransferAt = scopes.map(([, s]) => s.nextTransferAt).filter(Boolean).sort()[0] || null;
    out.gaps = scopes.flatMap(([, s]) => s.gaps).map((g) => gapView(g, nvr)).sort((a, b) => Date.parse(b.from) - Date.parse(a.from));
    if (nvr) out.cameras = scopes.map(([c, s]) => ({ cameraId: c.uid, state: s.state, excluded: rep.excludedCameras.includes(c.uid), lastTransferAt: s.lastTransferAt, nextTransferAt: s.nextTransferAt, gaps: s.gaps.map((g) => gapView(g, false)) }));
    return out;
  }
  // Состояния, которые клиент уже получил, — по ним сервер видит смену (replication.changed)
  const edgeSnapshot = (u, ctx) => {
    const s = edgeStatus(u, ctx);
    return JSON.stringify([s.state, edgeRepOf(u, ctx).mode, (s.cameras || []).map((c) => [c.cameraId, c.state]), s.gaps]);
  };
  function edgeChanged(u, ctx, extra) {
    const s = edgeStatus(u, ctx);
    edgeSeen(ctx).set(u.uid, edgeSnapshot(u, ctx));
    ctx.send("replication.changed", { kind: "storage", entityId: u.uid, payload: Object.assign({ state: s.state }, extra || {}) });
  }
  // Событие хранилища: запись журнала и запуск правил, которые его слушают
  const edgeEvent = (u, id, fields, ctx) => ctx.unitEvent(u, id, fields, fields);
  function edgeFail(u, reason, cameraId, ctx) {
    edgeEvent(u, "replication.failed", cameraId ? { reason, cameraId } : { reason }, ctx);
    return null;
  }
  function edgeStart(u, c, run, ctx) {
    edgeRuns(ctx).set(`${u.uid}|${c.uid}`, run);
  }
  // Запуск забора камеры: на связи, носитель в порядке, есть что забрать (всё в очереди у камеры с mode all, иначе — заказанное)
  function edgeMaybeStart(u, c, rep, f, ctx) {
    const key = `${u.uid}|${c.uid}`;
    if (edgeRuns(ctx).has(key) || !edgeLinkOk(u, edgeOwner(u, ctx), c) || edgeBlocked(u)) return;
    const eligible = edgeEmbedded(c) && !rep.excludedCameras.includes(c.uid);
    const take = edgeGapsOf(u, c, f, ctx).filter((g) => g.result === "queued" && (eligible || g.want));
    if (!take.length) return;
    const mins = take.reduce((a, g) => a + gapMin(g), 0);
    edgeStart(u, c, { until: ctx.now() + Math.min(600, Math.max(3, mins * EDGE_SEC_PER_MIN)) * 1000, bytes: mins * EDGE_BYTES_PER_MIN, keys: take }, ctx);
  }
  // Забор начинается сразу, а не на следующем такте: /test/clock сразу после заказа или пропуска видит настоящий остаток
  function edgeKick(u, ctx) {
    const rep = edgeRepOf(u, ctx), f = edgeRead(u);
    edgeCams(u, ctx).forEach((c) => edgeMaybeStart(u, c, rep, f, ctx));
  }
  // Заказ забора: правило (replicate) или ручной «Забрать период»; камера одна. Нет связи, ошибка носителя, нет хранилища — отказ
  // с replication.failed. Что вернулось: true — принято
  function edgeOrder(u, c, order, ctx) {
    const rep = edgeRepOf(u, ctx), f = edgeFacts(u, ctx);
    if (!edgeLinkOk(u, edgeOwner(u, ctx), c)) return edgeFail(u, "no_link", c.uid, ctx);
    if (edgeBlocked(u)) return edgeFail(u, edgeBlocked(u), c.uid, ctx);
    const archive = order.archive || rep.archiveId || props(c).archiveId;
    if (!archive || !ctx.byId("archives", archive)) return edgeFail(u, "archive", c.uid, ctx);
    const gaps = edgeGapsOf(u, c, f, ctx).filter((g) => g.result === "queued");
    let minutes = 0, take = [];
    if (order.period === "last") minutes = order.minutes || 10;
    else if (order.period === "event") minutes = Math.max(1, Math.ceil(((order.beforeSec || 0) + (order.afterSec || 0) + 30) / 60));
    else {
      take = order.gaps || gaps;
      take.forEach((g) => (g.want = true));
    }
    if (minutes) {
      const run = edgeRuns(ctx).get(`${u.uid}|${c.uid}`);
      const until = Math.max(run && run.until > ctx.now() ? run.until : 0, ctx.now() + Math.max(3, minutes * EDGE_SEC_PER_MIN) * 1000);
      if (run && run.until > ctx.now()) {
        run.until = until;
        run.bytes += minutes * EDGE_BYTES_PER_MIN;
      } else edgeStart(u, c, { until, bytes: minutes * EDGE_BYTES_PER_MIN, keys: [] }, ctx);
    } else edgeMaybeStart(u, c, rep, f, ctx);
    edgeChanged(u, ctx);
    return true;
  }
  // Встроенное хранилище камеры: свое или регистратора
  const edgeStorageOf = (cam, ctx) => ctx.units.byParent(cam.uid).find((x) => x.kind === "storage") || (cam.parentId ? ctx.units.byParent(cam.parentId).find((x) => x.kind === "storage") : null);
  // Ручной забор периода (POST /units/{uid}/archive-fetch): пропуски камеры внутри периода уходят в заказ; сколько пропусков заказано
  function edgePull(camId, from, to, ctx) {
    const cam = ctx.units.get(camId), st = cam && edgeStorageOf(cam, ctx);
    if (!st) return 0;
    const gaps = edgeGapsOf(st, cam, edgeRead(st), ctx).filter((g) => g.result === "queued" && Date.parse(g.from) < to && Date.parse(g.to) > from);
    return gaps.length && edgeOrder(st, cam, { period: "offline", gaps }, ctx) ? gaps.length : 0;
  }
  // Часы идут: потерянное устройством, начало и конец забора. Вызывает tick() сервера
  function edgeTick(ctx, fired) {
    const now = ctx.now(), seen = edgeSeen(ctx), day = ctx.iso(now).slice(0, 10);
    edgeActive(ctx).forEach((uid) => {
      const u = ctx.units.get(uid);
      if (!u) return edgeActive(ctx).delete(uid);
      const f = edgeRead(u), keep = edgeKeepMs(u, ctx), nvr = edgeIsNvr(u, ctx), cams = edgeCams(u, ctx), rep = edgeRepOf(u, ctx);
      // Сутки по часам сервера: «за сутки забрано» начинается заново
      if (f.day !== day) {
        if (f.day) f.bytesToday = 0;
        f.day = day;
      }
      const before = seen.has(uid) ? seen.get(uid) : edgeSnapshot(u, ctx);
      let extra = null;
      cams.forEach((c) => {
        const gaps = edgeGapsOf(u, c, f, ctx), key = `${uid}|${c.uid}`, run = edgeRuns(ctx).get(key);
        // Устройство записало поверх: пропуск, который сервер не успел забрать за срок хранения, потерян
        gaps.filter((g) => g.result === "queued" && keep != null && now - Date.parse(g.from) > keep).forEach((g) => {
          g.result = "lost";
          delete g.want;
          extra = { cameraId: nvr ? c.uid : undefined, gap: gapView(g, false) };
          ctx.unitEvent(c, "segment.lost", { from: g.from, to: g.to }, { from: g.from, to: g.to });
        });
        if (run && run.until <= now) {
          edgeRuns(ctx).delete(key);
          run.keys.forEach((g) => g.result === "queued" && (g.result = "done"));
          f.lastTransferAt = ctx.iso(run.until);
          if (nvr) (f.lastBy || (f.lastBy = {}))[c.uid] = f.lastTransferAt;
          f.bytesToday = (f.bytesToday || 0) + run.bytes;
          edgeEvent(u, "replication.done", nvr ? { cameraId: c.uid } : {}, ctx);
          fired.push({ kind: "storage", id: uid });
        } else if (!run) {
          // Есть что забрать, а носитель или Profile G мешают: один отказ, пока причина не пропала
          const block = edgeBlocked(u), flag = `${key}|${block}`, flags = ctx.state.edgeFlags || (ctx.state.edgeFlags = new Set());
          const wants = gaps.some((g) => g.result === "queued" && ((edgeEmbedded(c) && !rep.excludedCameras.includes(c.uid)) || g.want));
          if (block && wants && edgeLinkOk(u, edgeOwner(u, ctx), c)) {
            if (!flags.has(flag)) {
              flags.add(flag);
              edgeFail(u, block, c.uid, ctx);
            }
          } else {
            ["media", "profile"].forEach((r) => flags.delete(`${key}|${r}`));
            edgeMaybeStart(u, c, rep, f, ctx);
          }
        }
      });
      if (edgeSnapshot(u, ctx) !== before) edgeChanged(u, ctx, extra || undefined);
      else seen.set(uid, before);
    });
  }
  const edgeDue = (ctx) => [...edgeRuns(ctx).values()].map((r) => r.until);
  // Пропуск, проверка носителя, отказ — тестовые события стенда (POST /test/events)
  function edgeTest(u, body, ctx) {
    const bad = (m, field) => ctx.problem(422, "VALIDATION_FAILED", m, { field });
    const nvr = edgeIsNvr(u, ctx), cams = edgeCams(u, ctx);
    if (body.cameraId != null && !cams.some((c) => c.uid === body.cameraId)) return bad("Камера не принадлежит этому хранилищу", "cameraId");
    if (nvr && !body.cameraId && body.type !== "edge.check") return bad("У регистратора нужна камера", "cameraId");
    if (body.type === "edge.check") {
      ["mediaOk", "profileG"].forEach((k) => typeof body[k] === "boolean" && (observedOf(u)[k] = body[k]));
      edgeChanged(u, ctx);
    } else if (body.type === "edge.fail") {
      if (!["no_link", "media", "archive", "space", "profile"].includes(body.reason)) return bad("reason: no_link, media, archive, space или profile", "reason");
      edgeFail(u, body.reason, body.cameraId, ctx);
    } else {
      if (Number.isNaN(Date.parse(body.from)) || Number.isNaN(Date.parse(body.to)) || Date.parse(body.to) <= Date.parse(body.from)) return bad("from и to: период, to позже from", "from");
      const result = body.result || "queued";
      if (!["queued", "done", "lost"].includes(result)) return bad("result: queued, done или lost", "result");
      const g = Object.assign(body.cameraId && nvr ? { cameraId: body.cameraId } : {}, { from: body.from, to: body.to, result });
      edgeFacts(u, ctx).gaps.push(g);
      const cam = cams.find((c) => c.uid === body.cameraId) || cams[0];
      if (result === "queued") edgeKick(u, ctx);
      edgeChanged(u, ctx, { cameraId: nvr ? body.cameraId : undefined, gap: gapView(g, false) });
      if (result === "lost" && cam) ctx.unitEvent(cam, "segment.lost", { from: g.from, to: g.to }, { from: g.from, to: g.to });
    }
    return { status: 200, body: { applied: true } };
  }
  // Настройка против камер: mode all без хранилища для записей, лишние камеры, режим replica камеры, которая его не принимает
  function edgeProblem(u, set, ctx) {
    const bad = (m) => ctx.problem(422, "VALIDATION_FAILED", m, { field: "replication" });
    const cams = edgeCams(u, ctx), nvr = edgeIsNvr(u, ctx);
    const next = Object.assign({}, edgeRepOf(u, ctx), set);
    if (!nvr && (next.excludedCameras || []).length) return bad("excludedCameras — только у хранилища регистратора");
    if ((next.excludedCameras || []).some((id) => !cams.some((c) => c.uid === id))) return bad("excludedCameras — камеры этого регистратора");
    if (next.archiveId) {
      const a = ctx.byId("archives", next.archiveId);
      if (!a) return bad(`Нет хранилища ${next.archiveId}`);
      if (!ctx.specOf(a).recordModes.includes("replica")) return ctx.problem(422, "NOT_SUPPORTED", `На архив вида ${a.kind} репликация не идёт`, { field: "replication" });
    }
    if (next.mode !== "all") return null;
    const targets = cams.filter((c) => !next.excludedCameras.includes(c.uid));
    if (!targets.length) return bad("Нет камер, у которых сервер будет забирать записи");
    for (const c of targets) {
      // Архив камеры меняется, только если назван в правке или у камеры его нет; иначе остаётся её архив
      const archiveId = set.archiveId || props(c).archiveId || next.archiveId;
      if (!archiveId) return bad("Для mode all нужен archiveId: у камеры нет записи в архив");
      const rec = ctx.byId("devices", c.uid);
      const err = recordingProblem(rec, { archiveId, recordMode: "replica", replicaFrom: null }, ctx);
      if (err) return err;
    }
    return null;
  }
  // Что сервер помнит о камере, когда сам ставит ей replica: прежние режим и архив — вернуть при выключении или исключении
  const edgeMemo = (ctx) => ctx.state.edgeMemo || (ctx.state.edgeMemo = new Map());
  // Камерам — replica (mode all) или прежний режим (mode off, исключённые): так же, как это сделал бы PATCH камеры. Трогаются только камеры,
  // чья цель изменилась. it: что назвала правка — mode (all, off; null — не назван и режим смешанный), archive, excl
  function edgeSync(u, ctx, it) {
    const st = props(u).replication || {}, excl = st.excludedCameras || [], memo = edgeMemo(ctx);
    edgeCams(u, ctx).forEach((c) => {
      const rec = ctx.byId("devices", c.uid), has = edgeEmbedded(c), excluded = excl.includes(c.uid), p = props(c);
      let patch = null;
      if (it.mode === "all" && !excluded) {
        patch = {};
        const m = memo.get(c.uid) || {};
        if (!has) {
          Object.assign(patch, { recordMode: "replica", replicaFrom: null });
          m.recordMode = p.recordMode;
        }
        const archiveId = (it.archive || !p.archiveId) && st.archiveId ? st.archiveId : null;
        if (archiveId && p.archiveId !== archiveId) {
          patch.archiveId = archiveId;
          m.archiveId = p.archiveId;
          m.setArchive = archiveId;
        }
        if (Object.keys(patch).length) memo.set(c.uid, m);
      } else if (has && (it.mode === "off" || excluded)) {
        const m = memo.get(c.uid) || {};
        patch = { recordMode: m.recordMode && m.recordMode !== "replica" ? m.recordMode : "always" };
        if (m.archiveId && m.setArchive === p.archiveId && m.archiveId !== p.archiveId) patch.archiveId = m.archiveId;
        // Прежний режим мог стать невозможным (расписание, архив сняли): тогда always
        if (patch.recordMode !== "always" && recordingProblem(rec, patch, ctx)) patch = { recordMode: "always" };
        memo.delete(c.uid);
      }
      if (!patch || !Object.keys(patch).length) return;
      ctx.auditTouch(c);
      ctx.applyPatch(rec, patch);
      ctx.changed("device", rec);
    });
  }
  const edge = {
    view(out, ctx) {
      const u = ctx.units.get(out.uid);
      if (!u) return out;
      out.properties = Object.assign({}, out.properties, { replication: edgeRepOf(u, ctx) });
      const obs = Object.assign({}, (out.status || {}).observed, { replicationStatus: edgeStatus(u, ctx) });
      obs.mediaOk = obs.mediaOk !== false;
      obs.profileG = obs.profileG !== false;
      out.status = Object.assign({}, out.status, { observed: obs });
      return out;
    },
    // null и пустые поля приводятся к виду: replication: null — mode off с прежними исключениями; excludedCameras: null — пустой список.
    // Что назвала правка (mode, archiveId, excludedCameras), решает, какие камеры тронет сервер: правка скорости камер не трогает
    beforeSet(u, patch, whole, ctx) {
      ctx.state.edgeIntent = null;
      if (!patch.properties || !("replication" in patch.properties)) return null;
      if (patch.properties.replication === null) patch.properties.replication = { mode: "off" };
      const set = patch.properties.replication;
      if ("mode" in set && set.mode == null) set.mode = "off";   // mode: null — как replication: null, выключено
      if ("excludedCameras" in set && set.excludedCameras == null) set.excludedCameras = [];
      if ("speedLimitMbps" in set && set.speedLimitMbps == null) set.speedLimitMbps = 0;
      if ("frameSkip" in set && set.frameSkip == null) set.frameSkip = "none";
      // Смена прореживания (профиль 1.3) — тоже replication.changed, хотя камер она не трогает
      ctx.state.edgeSkip = "frameSkip" in set && set.frameSkip !== (edgeRepOf(u, ctx).frameSkip || "none") ? u.uid : null;
      const bad = edgeProblem(u, set, ctx);
      if (bad) return bad;
      const cur = edgeRepOf(u, ctx);
      ctx.state.edgeIntent = ("mode" in set || "archiveId" in set || "excludedCameras" in set)
        ? { uid: u.uid, mode: "mode" in set ? set.mode : cur.mode === "all" ? "all" : null, archive: "archiveId" in set, excl: "excludedCameras" in set } : null;
      // mode в хранилище лежит явно: откат правки возвращает его
      if (!set.mode) set.mode = cur.mode;
      props(u).replication = Object.assign({}, props(u).replication, { mode: cur.mode });
      return null;
    },
    afterSet(u, before, ctx) {
      const it = ctx.state.edgeIntent, skip = ctx.state.edgeSkip;
      ctx.state.edgeIntent = null;
      ctx.state.edgeSkip = null;
      if (before && skip === u.uid && (!it || it.uid !== u.uid)) return edgeChanged(u, ctx);
      if (!before || !it || it.uid !== u.uid) return;
      edgeSync(u, ctx, it);
      edgeKick(u, ctx);
      edgeChanged(u, ctx);
    },
    tick: edgeTick,
    due: edgeDue,
    test: edgeTest,
    status: edgeStatus,
  };
  // Команды камеры: replicate шагом правила — камера забирает со своего встроенного хранилища или с диска регистратора;
  // defaults и readConfig (с 0.10.0) — ниже
  camera.actions = {
    replicate(u, params, ctx) {
      const st = edgeStorageOf(u, ctx);
      if (!st) return { result: {} };
      edgeOrder(st, u, { period: params.period || "offline", minutes: params.minutes, beforeSec: params.beforeSec, afterSec: params.afterSec, archive: params.archive }, ctx);
      return { result: {} };
    },
    // Сброс к умолчаниям и загрузка настроек с устройства (Axxon One: Reset): обе команды только читают. Интерфейс показывает
    // «Сейчас → Станет» и применяет значения обычной правкой потоков (PATCH /units/{uid}). Камера без связи — 409 у сервера
    defaults(u, params, ctx) {
      if (!recOf(u, ctx).model) return ctx.problem(422, "NOT_SUPPORTED", "Модель камеры не задана: умолчаний нет", { field: "/properties/model" });
      const camOpts = recOf(u, ctx).resOptions;
      return { result: { streams: camStreamUnits(u, ctx).map((s, i) => Object.assign({ uid: s.uid, streamId: props(s).streamId }, streamDefault(props(s), i, camOpts))) } };
    },
    // Камера сообщает то, что хранит сервер, кроме того, что задаёт стенд (stand.deviceConfig): ключ — uid потока или камеры.
    // Поля нет у сервера и у стенда — камера его не сообщила
    readConfig(u, params, ctx) {
      const told = (ctx.db.stand || {}).deviceConfig || {};
      const pick = (names, p, d) => Object.fromEntries(names.map((k) => [k, d[k] !== undefined ? d[k] : p[k]]));
      const cp = props(u), cd = told[u.uid] || {};
      return {
        result: {
          streams: camStreamUnits(u, ctx).map((s) => {
            const p = props(s), d = told[s.uid] || {};
            return stripUndefined(Object.assign({ uid: s.uid, streamId: p.streamId }, pick(["res", "fps", ...STREAM_DEV], p, d)));
          }),
          properties: stripUndefined(pick(camDevNames(u, ctx), cp, cd)),
        },
      };
    },
  };

  /* ===== vms.webserver/1 — веб-сервер и RTSP-сервер сервера ===== */

  // Умолчания свойства webServer: поля нет — значение отсюда, как в Axxon One 3.0 «Свойства веб-сервера»
  // С профиля 1.1 — и ONVIF-сервер: onvifPort (нет поля — 8081) и onvifEnabled (только чтение: встроенный сервер ONVIF держит всегда)
  const WEB_DEFAULT = { enabled: true, httpPort: 80, httpsPort: 443, urlPrefix: "/", cors: false, recompress: false, rtspPort: 554, rtspHttpPort: 8554, onvifPort: 8081, onvifEnabled: true };
  const WEB_PORT_KEYS = ["httpPort", "httpsPort", "rtspPort", "rtspHttpPort", "onvifPort"];
  // Порты видео для браузера: 9001 и по одному на ядро. У встроенного сервера — 8 ядер у каждого сервера
  const WEB_CORES = 8;
  const webCfgOf = (p) => Object.assign({}, WEB_DEFAULT, (p && p.webServer) || {});
  const webReserved = () => ({ from: 9001, to: 9001 + WEB_CORES });
  // Ключ лежит в секретах сервера (как пароли): в объекте и в ответах его нет
  const WEB_KEY = "webPrivateKey";
  // onvifPort (с 1.1) сверяется, только когда он записан в объекте: умолчание 8081 порт не занимает, иначе прежний запрос
  // (httpPort: 8081 у сервера без onvifPort) получил бы новый отказ — это ломающая правка
  function webPortsProblem(w, ctx, stored) {
    const res = webReserved(), seen = new Map();
    for (const k of WEB_PORT_KEYS) {
      if (k === "onvifPort" && !(stored && stored.onvifPort != null)) continue;
      const p = w[k], at = `/properties/webServer/${k}`;
      if (p >= res.from && p <= res.to) return ctx.problem(422, "PORT_TAKEN", `Порты ${res.from}–${res.to} веб-сервер занимает под видео`, { field: at, params: { port: p, other: "webReservedPorts" } });
      if (seen.has(p)) return ctx.problem(422, "PORT_TAKEN", `Порт ${p} уже занимает ${seen.get(p)}`, { field: at, params: { port: p, other: seen.get(p) } });
      seen.set(p, k);
    }
    return null;
  }
  // PEM → блоки: BEGIN … END с типом; текст вне блоков — заголовок, который выводит openssl x509 -text
  const pemBlocks = (s) => [...String(s).matchAll(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g)].map((m) => ({ type: m[1], body: m[2].replace(/\s+/g, "") }));
  // Сведения о сертификате. Встроенный сервер X.509 не разбирает: берёт строки заголовка openssl x509 -text (Subject, Issuer,
  // Not Before, Not After, DNS:) перед первым блоком; заголовка нет — самоподписанный «server.local» на год от загрузки
  function webCertInfo(pem, now) {
    const head = String(pem).split("-----BEGIN")[0];
    const cn = (re) => { const m = head.match(re); if (!m) return null; const c = m[1].match(/CN\s*=\s*([^,/\n]+)/); return (c ? c[1] : m[1]).trim(); };
    const when = (re) => { const m = head.match(re); const t = m ? Date.parse(m[1].replace(/\s+/g, " ").trim()) : NaN; return Number.isFinite(t) ? t : null; };
    const subject = cn(/Subject:\s*([^\n]+)/i) || cn(/subject=\s*([^\n]+)/i) || "server.local";
    const issuer = cn(/Issuer:\s*([^\n]+)/i) || cn(/issuer=\s*([^\n]+)/i) || subject;
    const from = when(/Not Before\s*:\s*([^\n]+)/i), to = when(/Not After\s*:\s*([^\n]+)/i);
    const names = [...head.matchAll(/DNS:([^,\s]+)/g)].map((m) => m[1]);
    const certs = pemBlocks(pem).filter((b) => b.type === "CERTIFICATE").length;
    return {
      subject, issuer,
      notBefore: new Date(from == null ? now : from).toISOString(),
      notAfter: new Date(to == null ? now + 365 * 86400000 : to).toISOString(),
      names: names.length ? names : [subject],
      wildcard: [subject, ...names].some((x) => x.startsWith("*.")),
      chain: issuer === subject ? "self" : certs > 1 ? "full" : "partial",
      keyMatches: true,
    };
  }
  // Проверка пары: формат PEM, ключ без пароля, срок, ключ к сертификату. Встроенный сервер пару по-настоящему не сверяет:
  // ключ стенда со словом mismatch вне блока — «не подходит»
  function webCertProblem(params, ctx) {
    const bad = (code, msg, field) => ctx.problem(422, code, msg, { field });
    const certs = pemBlocks(params.certificate).filter((b) => b.type === "CERTIFICATE");
    if (!certs.length) return bad("CERTIFICATE_INVALID", "В файле сертификата нет блока PEM CERTIFICATE", "certificate");
    // openssl ecparam -genkey пишет блок EC PARAMETERS перед ключом — это не второй ключ
    const keys = pemBlocks(params.privateKey).filter((b) => b.type !== "EC PARAMETERS");
    if (keys.some((b) => b.type === "ENCRYPTED PRIVATE KEY") || /Proc-Type:\s*4,ENCRYPTED/.test(params.privateKey)) return bad("CERTIFICATE_INVALID", "У ключа есть пароль", "privateKey");
    if (keys.length !== 1 || !/^(RSA |EC )?PRIVATE KEY$/.test(keys[0].type)) return bad("CERTIFICATE_INVALID", "В файле ключа нет одного блока PEM PRIVATE KEY", "privateKey");
    const info = webCertInfo(params.certificate, ctx.now());
    if (Date.parse(info.notAfter) < ctx.now() || Date.parse(info.notBefore) > ctx.now()) return bad("CERTIFICATE_EXPIRED", "Сертификат сейчас не действует", "certificate");
    if (/mismatch/i.test(String(params.privateKey).replace(/-----BEGIN[\s\S]*?-----END [A-Z ]+-----/g, ""))) return bad("KEY_MISMATCH", "Ключ не подходит к сертификату", "privateKey");
    return null;
  }
  const webserver = {
    // Поля webServer, которых нет, — умолчания; порты видео — из числа ядер
    view(out) {
      out.properties = Object.assign({}, out.properties, { webServer: webCfgOf(out.properties) });
      const obs = Object.assign({}, (out.status || {}).observed);
      if (!("webCertificate" in obs)) obs.webCertificate = null;
      obs.webReservedPorts = webReserved();
      out.status = Object.assign({}, out.status, { observed: obs });
      return out;
    },
    // Порты сверяются с итогом: в шаге операции — с правками следующих шагов по этому серверу (обмен портами HTTP и HTTPS
    // двумя шагами проходит), иначе — с объектом после этой правки
    beforeSet(u, patch, whole, ctx) {
      if (!patch.properties || !("webServer" in patch.properties)) return null;
      const merge = (a, b) => (b === null ? null : Object.entries(b || {}).reduce((o, [k, x]) => (x === null ? delete o[k] : (o[k] = x), o), Object.assign({}, a || {})));
      const next = (ctx.planSteps || []).slice(1).filter((p) => "webServer" in p).reduce((w, p) => merge(w, p.webServer), whole.webServer);
      return webPortsProblem(webCfgOf({ webServer: next }), ctx, next);
    },
    actions: {
      // Сертификат и ключ HTTPS: check — только проверка и сведения. Ключ — в секреты сервера; в журнал и ответы он не идёт
      "webcert.set"(u, params, ctx) {
        // С профиля 1.2: файлы PEM на этом сервере (certificatePath, privateKeyPath) вместо текста. Сервер читает их сейчас;
        // отказ по содержимому — у поля пути
        const viaPath = {};
        for (const [text, at] of [["certificate", "certificatePath"], ["privateKey", "privateKeyPath"]]) {
          if (params[at] === undefined) continue;
          if (params[text] !== undefined) return ctx.problem(422, "VALIDATION_FAILED", "Нужен текст PEM или путь к файлу, не оба", { field: at, params: { reason: "both" } });
          const f = fileAt(u, params[at], ctx);
          if (!f.node || f.node.type !== "file") return ctx.problem(422, "VALIDATION_FAILED", "На сервере нет такого файла", { field: at, params: { reason: "notFound" } });
          params = Object.assign({}, params, { [text]: f.node.content || "" });
          viaPath[text] = at;
        }
        if (viaPath.certificate && !params.certificateName) params = Object.assign({}, params, { certificateName: params.certificatePath.split(/[\\/]/).pop() });
        const bad = webCertProblem(params, ctx);
        if (bad) return viaPath[bad.body.field] ? ctx.problem(bad.status, bad.body.code, bad.body.message, { field: viaPath[bad.body.field] }) : bad;
        const info = Object.assign(webCertInfo(params.certificate, ctx.now()), params.certificateName ? { fileName: params.certificateName } : {});
        if (params.check) return { result: info };
        info.uploadedAt = ctx.iso(ctx.now());
        observedOf(u).webCertificate = info;
        ctx.secret(u.uid, WEB_KEY, params.privateKey);
        ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
        return { result: clone(info) };
      },
      // Без сертификата веб-сервер отвечает только по HTTP
      "webcert.remove"(u, params, ctx) {
        observedOf(u).webCertificate = null;
        ctx.secret(u.uid, WEB_KEY, null);
        ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
        return { result: {} };
      },
    },
  };

  /* ===== vms.cloud/1 — подключение домена к облаку ===== */

  // Настоящих запросов в сеть нет: исход стенд решает сразу, по параметрам команды (cloudOutcome). Токен не хранится нигде — в
  // ожидании лежит только исход. Пароль прокси — в секретах сервера, в status.observed.cloud — признак hasPassword
  const CLOUD_PASSWORD = "cloud.proxyPassword";
  const CLOUD_BIND_MS = 2000, CLOUD_UNBIND_MS = 1000, CLOUD_DROP_MS = 5000;
  // Состояния, о которых говорит событие вида; о промежуточных (connecting, disconnecting) — только entity.changed
  const CLOUD_TOLD = ["connected", "connectionLost", "disconnected"];
  // В журнал действий — не длиннее: длинный адрес не вытесняет остальное
  const CLOUD_AUDIT_MAX = 120;
  // uid домена → {at, state, errorCode?, drop?}: что наступит по часам сервера
  const cloudWaits = (ctx) => ctx.state.cloudWaits || (ctx.state.cloudWaits = new Map());
  const cloudOf = (u) => observedOf(u).cloud || { state: "disconnected" };
  const cloudHost = (address) => String(address || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").toLowerCase();
  // Триггеры стенда: хост облака или прокси на .invalid — нет ответа; reject и internal в токене — отказ облака и ошибка
  // настройки; хост облака на drop. — подключён, затем связь пропадает
  function cloudOutcome(token, cloud) {
    if ([cloud.cloudUrl, (cloud.proxy || {}).address].some((x) => cloudHost(x).endsWith(".invalid"))) return { state: "disconnected", errorCode: "unreachable" };
    if (token.includes("reject")) return { state: "disconnected", errorCode: "tokenRejected" };
    if (token.includes("internal")) return { state: "disconnected", errorCode: "configError" };
    return cloudHost(cloud.cloudUrl).startsWith("drop.") ? { state: "connected", drop: true } : { state: "connected" };
  }
  function cloudSet(u, cloud, ctx) {
    observedOf(u).cloud = Object.assign({}, cloud, { since: ctx.iso(ctx.now()) });
    ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
    if (!CLOUD_TOLD.includes(cloud.state)) return;
    const fields = Object.assign({ state: cloud.state }, cloud.errorCode ? { errorCode: cloud.errorCode } : {});
    ctx.unitEvent(u, "domain.cloudChanged", fields, fields);
  }
  // Состояние без причины прежнего отказа; errorCode — причина нового
  const cloudNext = (u, state, errorCode) => {
    const next = Object.assign({}, cloudOf(u), { state });
    delete next.errorCode;
    return errorCode ? Object.assign(next, { errorCode }) : next;
  };
  // Прокси из команды → {proxy} (null — без прокси) или отказ. Сохранённый пароль нельзя отправить на другой прокси: он
  // действует, только пока адрес, имя пользователя и тип прежние
  function cloudProxy(old, sent, ctx) {
    if (sent.type === "none") return { proxy: null };
    const kept = sent.password === undefined && !!old.hasPassword;
    const field = kept && ["address", "user", "type"].find((n) => (old[n] || "") !== (sent[n] || ""));
    if (field) return ctx.problem(422, "VALIDATION_FAILED", "Прокси сменился: введите пароль заново", { field: "/params/proxy/password", params: { keyword: "x-bound-to", field } });
    return { proxy: Object.assign({ type: sent.type, address: sent.address }, sent.user ? { user: sent.user } : {}, kept || sent.password ? { hasPassword: true } : {}) };
  }
  // Кто подключил и отключил домен — в журнал действий: адрес облака и прокси, без токена, пароля и имени пользователя прокси
  function cloudAudit(u, what, ctx) {
    const c = cloudOf(u), P = (((ctx.kinds.get(u.kind).statusSchema || {}).properties || {}).cloud || {}).properties || {};
    const url = c.cloudUrl || (P.cloudUrl || {}).default, p = c.proxy;
    const cut = (x) => (x.length > CLOUD_AUDIT_MAX ? `${x.slice(0, CLOUD_AUDIT_MAX - 1)}…` : x);
    ctx.auditNote(u, `${what}${url ? `, адрес ${cut(url)}` : ""}${p && p.type !== "none" ? `, прокси ${p.type} ${cut(p.address)}` : ", без прокси"}`);
  }
  // Что наступило бы у домена без связи, ждёт её возвращения: до тех пор status.observed.cloud — последнее известное
  const cloudReady = (uid, ctx) => {
    const u = ctx.units.get(uid);
    return !u || (u.status || {}).link !== "offline";
  };
  const cloud = {
    // Право — функция роли, как у правки свойств домена
    actionFeature: { "cloud.bind": "SETTINGS_SETUP", "cloud.unbind": "SETTINGS_SETUP" },
    beforeCreate(u, parent, ctx) {
      observedOf(u).cloud = { state: "disconnected", since: ctx.iso(ctx.now()) };
      return null;
    },
    // Домен удалён: ожидание и пароль прокси больше не нужны
    refsGone(gone, ctx) {
      gone.forEach((uid) => {
        cloudWaits(ctx).delete(uid);
        ctx.secret(uid, CLOUD_PASSWORD, null);
      });
      return [];
    },
    due: (ctx) => [...cloudWaits(ctx)].filter(([uid]) => cloudReady(uid, ctx)).map(([, w]) => w.at),
    tick(ctx) {
      const waits = cloudWaits(ctx);
      [...waits].filter(([uid, w]) => w.at <= ctx.now() && cloudReady(uid, ctx)).forEach(([uid, w]) => {
        waits.delete(uid);
        const u = ctx.units.get(uid);
        if (!u) return;
        if (w.drop) waits.set(uid, { at: ctx.now() + CLOUD_DROP_MS, state: "connectionLost" });
        cloudSet(u, cloudNext(u, w.state, w.errorCode), ctx);
      });
    },
    actions: {
      "cloud.bind"(u, params, ctx) {
        const was = cloudOf(u);
        if (was.state !== "disconnected") {
          const bound = ["connected", "connectionLost"].includes(was.state);
          return ctx.problem(409, "BUSY", bound ? "Домен уже подключён к облаку" : "Домен подключается к облаку или отключается от него", { params: { targetId: u.uid, reason: bound ? "alreadyBound" : "inProgress" } });
        }
        const next = cloudNext(u, "connecting");
        if (params.cloudUrl !== undefined) next.cloudUrl = params.cloudUrl;
        if (params.proxy) {
          const res = cloudProxy(was.proxy || {}, params.proxy, ctx);
          if (isProblem(res)) return res;
          if (res.proxy) next.proxy = res.proxy;
          else delete next.proxy;
          if (!res.proxy || params.proxy.password !== undefined) ctx.secret(u.uid, CLOUD_PASSWORD, (res.proxy && params.proxy.password) || null);
        }
        // Адрес и прокси сохранены до попытки: отказ облака их не стирает
        cloudSet(u, next, ctx);
        cloudWaits(ctx).set(u.uid, Object.assign({ at: ctx.now() + CLOUD_BIND_MS }, cloudOutcome(params.token.trim(), next)));
        cloudAudit(u, "подключение к облаку", ctx);
        return { result: { state: "connecting" } };
      },
      // Адрес облака, прокси и его пароль остаются: снимается только подключение
      "cloud.unbind"(u, params, ctx) {
        const { state } = cloudOf(u);
        if (state === "disconnected" || state === "disconnecting") return { result: { state } };
        const next = state === "connecting" ? "disconnected" : "disconnecting";
        if (next === "disconnected") cloudWaits(ctx).delete(u.uid);
        else cloudWaits(ctx).set(u.uid, { at: ctx.now() + CLOUD_UNBIND_MS, state: "disconnected" });
        cloudSet(u, cloudNext(u, next), ctx);
        cloudAudit(u, "отключение от облака", ctx);
        return { result: { state: next } };
      },
    },
  };

  // Профили путей области (с 0.29.0): поиск в сети, сценарии между камерами, ретрансляторы. Пути /units/{uid}/discovery,
  // /scenarios, /relays зовут обработчики области в server.js (AREA_API); хуков записи объекта у этих профилей нет
  const discovery = {}, scenarios = {}, relays = {};

  /* ===== vms.input/1 — пульт CCTV (пункты A17 и F18) ===== */

  // Каталог действий и наборы кнопок моделей лежат в схеме вида (actionCatalog.default, allOf по model): один источник для клиента и сервера.
  // Назначения bindings {действие: кнопка} судим внутри одного пульта. Отказ — 422 VALIDATION_FAILED, field /properties/bindings/<действие>,
  // params.reason: unknownAction (действия нет в каталоге), unknownButton (кнопки нет у модели), globalButton (кнопка из функции global
  // стоит и в другой функции; params.other — действие global), duplicate (в одной функции одна кнопка у двух действий; params.other —
  // первое), fixed (у модели кнопки не переназначаются; field /properties/bindings). Список кнопок в params.button
  const inputKind = (ctx) => (ctx.kinds.get("input.keyboard") || {}).schema || {};
  const inputCatalog = (ctx) => (((inputKind(ctx).properties || {}).actionCatalog || {}).default || []);
  const inputModel = (model, ctx) => {
    const x = (inputKind(ctx).allOf || []).find((a) => ((((a.if || {}).properties || {}).model) || {}).const === model);
    return x ? x.then.properties.bindings : null;
  };
  function bindingsProblem(model, bindings, ctx) {
    const blk = inputModel(model, ctx), cat = new Map(inputCatalog(ctx).map((a, i) => [a.id, Object.assign({ at: i }, a)]));
    const bad = (action, reason, text, params) => ctx.problem(422, "VALIDATION_FAILED", text, { field: `/properties/bindings/${action}`, params: Object.assign({ reason }, params || {}) });
    const rows = Object.entries(bindings || {}).filter(([, b]) => b != null);
    for (const [a, b] of rows) {
      if (!cat.has(a)) return bad(a, "unknownAction", "Такого действия нет в каталоге", { button: b });
      if (blk && !blk.additionalProperties.enum.includes(b)) return bad(a, "unknownButton", "У модели нет такой кнопки", { button: b });
    }
    const sorted = rows.sort((x, y) => cat.get(x[0]).at - cat.get(y[0]).at);
    for (const [i, [a, b]] of sorted.entries()) {
      const fn = cat.get(a).function;
      const g = fn === "global" ? null : sorted.find(([c, d]) => d === b && cat.get(c).function === "global");
      if (g) return bad(a, "globalButton", "Кнопка общей функции не назначается в другой", { button: b, other: g[0] });
      const same = sorted.slice(0, i).find(([c, d]) => d === b && cat.get(c).function === fn);
      if (same) return bad(a, "duplicate", "В одной функции одна кнопка — одно действие", { button: b, other: same[0] });
    }
    return null;
  }
  const input = {
    // Новый пульт: назначения модели по умолчанию, на связи, включён. Свои назначения проверяет bindingsProblem
    beforeCreate(u, parent, ctx) {
      const p = props(u), blk = inputModel(p.model, ctx);
      if (!blk) return null;
      if (p.bindings == null) p.bindings = clone(blk.default || {});
      else if (blk.readOnly) return ctx.problem(422, "VALIDATION_FAILED", "У модели кнопки не переназначаются", { field: "/properties/bindings", params: { reason: "fixed" } });
      if (!("enabled" in p)) p.enabled = true;
      statusOf(u).link = "online";
      return bindingsProblem(p.model, p.bindings, ctx);
    },
    // Правка bindings: у модели с неизменяемыми кнопками — отказ (в том числе null); null у остальных — назначения по умолчанию
    beforeSet(u, patch, whole, ctx) {
      if (!patch.properties || !("bindings" in patch.properties)) return null;
      const blk = inputModel(props(u).model, ctx);
      if (blk && blk.readOnly) return ctx.problem(422, "VALIDATION_FAILED", "У модели кнопки не переназначаются", { field: "/properties/bindings", params: { reason: "fixed" } });
      // Сброс: старые действия снимаются (null в Merge Patch), назначения модели ставятся
      const reset = patch.properties.bindings === null;
      const next = reset ? clone((blk && blk.default) || {}) : whole.bindings;
      if (reset) patch.properties.bindings = Object.assign(Object.fromEntries(Object.keys(props(u).bindings || {}).map((k) => [k, null])), next);
      return bindingsProblem(props(u).model, next, ctx);
    },
  };

  /* ===== vms.script/1 — скрипт сервера (пробелы F285, F286, F291, F292) ===== */

  // Скрипт исполняет код на сервере, поэтому заводит, правит и удаляет его тот, кому доступна команда program этого сервера:
  // уровень admin на сервер, под которым скрипт стоит. Код без этого права не отдаётся. Python встроенный сервер не запускает
  const scriptBad = (ctx, name, text, reason) => ctx.problem(422, "VALIDATION_FAILED", text, { field: `/properties/${name}`, params: { reason } });
  const blank = (v) => typeof v !== "string" || !v.trim();
  // Чужое поле источника (текст у файла, путь у текста) — отказ, а не тихая потеря: written — что записывают сейчас
  function scriptProblem(p, written, ctx) {
    const file = p.sourceType === "file", alien = file ? "body" : "path";
    if (!blank(written[alien])) return scriptBad(ctx, alien, file ? "У скрипта из файла текста нет" : "У скрипта с текстом нет пути", "sourceType");
    return file && blank(p.path) ? scriptBad(ctx, "path", "Нужен путь к файлу скрипта", "required") : null;
  }
  const script = {
    setupNeed: (u, feature, ctx) => (feature === "PROGRAMMING_SETUP" ? { cls: ctx.kinds.accessClass("server"), level: "admin", at: u.parentId } : null),
    // Сервер без связи скрипт не остановит и новый код не возьмёт: правка и удаление — SERVER_OFFLINE, как у хранилища
    executor: (u) => u.parentId || null,
    beforeCreate(u, parent, ctx) {
      const p = props(u);
      if (!("enabled" in p)) p.enabled = false;
      if (p.sourceType == null) p.sourceType = "body";
      const bad = scriptProblem(p, p, ctx);
      if (bad) return bad;
      delete p[p.sourceType === "file" ? "body" : "path"];
      if (p.sourceType === "body" && p.body == null) p.body = "";
      return null;
    },
    beforeSet(u, patch, whole, ctx) {
      if (!patch.properties) return null;
      const bad = scriptProblem(Object.assign({}, whole, { sourceType: props(u).sourceType }), patch.properties, ctx);
      // Пустое чужое поле не ошибка, но и не хранится — как при создании
      if (!bad) delete patch.properties[props(u).sourceType === "file" ? "body" : "path"];
      return bad;
    },
    view(out) {
      if ((out.denied || []).some((d) => d.ability === "edit")) delete out.properties.body;
      return out;
    },
  };

  // Водяной знак (vms.domain.video/1 1.2): пять наборов сервера Axxon One. Записанное в состоянии старше; иначе, как у созданного
  // домена, встроенный сервер отдаёт эти. Ключ подписи — тот же, что у значения watermarkPreset в схеме вида
  const WATERMARK_PRESETS = [
    ["smallDense", "Мелкий частый", 0.3, 20, 40, 116], ["smallSparse", "Мелкий редкий", 0.3, 24, 81, 85], ["medium", "Средний", 0.4, 36, 81, 19],
    ["large", "Крупный", 0.3, 64, 80, 80], ["largeBright", "Крупный яркий", 0.6, 64, 50, 50],
  ].map(([id, text, opacity, textHeightPx, verticalGapPx, horizontalGapPx]) =>
    ({ id, label: { key: `enum.domain.watermarkPreset.${id}`, text, lang: "ru" }, opacity, textHeightPx, verticalGapPx, horizontalGapPx, rotateDeg: -30 }));
  const domainVideo = {
    view(out) {
      const s = (out.status = out.status || {});
      s.observed = Object.assign({ watermarkPresets: clone(WATERMARK_PRESETS) }, s.observed);
      return out;
    },
  };

  /* ===== Опции домена — свойства вида domain (пункты B16, B20, D53, F56, F352, F383; ответ владельца 2026-11-16) ===== */

  // Профили по группам опций: vms.domain.storage/1 (keep), vms.domain.ptz/1 (ptz), vms.domain.time/1 (ntp) сервер только
  // хранит. Проверки — только когда правка трогает группу: прежние правки домена (имя) они не задевают.
  // Отказ — 422 VALIDATION_FAILED, field — JSON Pointer поля, params.reason — почему
  const optBad = (ctx, field, text, params) => ctx.problem(422, "VALIDATION_FAILED", text, { field, params: params || {} });
  const optTouched = (patch, name) => !!(patch && patch.properties && patch.properties[name] !== undefined);
  // vms.domain.alarms/1: тревога на весь домен — коды событий видов, как alarms.domain в /settings
  function domainAlarmsProblem(p, ctx) {
    const list = ((p || {}).alarm || {}).domainEvents;
    if (!Array.isArray(list)) return null;
    const known = ctx.eventCodes(), bad = list.find((k) => !known.has(k));
    return bad === undefined ? null : optBad(ctx, "/properties/alarm/domainEvents", "Такого вида события нет", { value: bad });
  }
  // 1.1 (пробел D53): сроки сервер отдаёт всегда — числом или null («не задано»). Merge Patch стирает null, поэтому после правки
  // он ставится явно, а умолчание записывается в объект до правки: тогда обратная правка (откат) возвращает его числом
  const ALARM_TERMS = { reactMin: 5, onLayoutMin: 3 };
  const domainAlarms = {
    view(out) {
      out.properties = Object.assign({}, out.properties, { alarm: Object.assign({}, ALARM_TERMS, (out.properties || {}).alarm) });
      return out;
    },
    beforeCreate: (u, parent, ctx) => domainAlarmsProblem(props(u), ctx),
    beforeSet: (u, patch, whole, ctx) => (optTouched(patch, "alarm") ? domainAlarmsProblem(whole, ctx) : null),
    beforeApply(u, patch) {
      if (optTouched(patch, "alarm")) props(u).alarm = Object.assign({}, ALARM_TERMS, props(u).alarm);
      return null;
    },
    afterSet(u, before, ctx, patch) {
      const terms = ((patch || {}).properties || {}).alarm;
      if (!terms) return;
      const unset = Object.fromEntries(Object.keys(ALARM_TERMS).filter((k) => terms[k] === null).map((k) => [k, null]));
      // Сроки — всегда первыми и по порядку: откат сверяет «после» с объектом вместе с порядком ключей
      props(u).alarm = Object.assign({}, ALARM_TERMS, props(u).alarm, unset);
    },
  };
  // vms.domain.maps/1: zoomMin ≤ zoomDefault ≤ zoomMax у заданных полей
  function domainMapProblem(p, ctx) {
    const m = (p || {}).map || {};
    const z = [m.zoomMin, m.zoomDefault, m.zoomMax].filter((x) => Number.isInteger(x));
    return z.every((x, i) => !i || z[i - 1] <= x) ? null : optBad(ctx, "/properties/map", "Масштабы карты не по порядку: наименьший, при открытии, наибольший", { reason: "zoomOrder" });
  }
  // 1.1: поставщики карт (mapProviders) и их ключи. Сервер понимает writeOnly только у свойств верхнего уровня, поэтому ключи — рядом
  const MAP_SECRETS = {
    osm: ["mapOsmKey", "mapOsmDadataToken", "mapOsmDadataSecret"], google: ["mapGoogleKey"],
    yandex: ["mapYandexKey", "mapYandexGeocodeKey", "mapYandexSuggestKey"], "2gis": ["map2gisKey", "map2gisGeocodeKey"],
  };
  // Порядок масштабов — с умолчаниями схемы: клиент открывает карту по ним, когда поля нет
  // given — поставщики правки: сохранённого, которого вид больше не объявляет, правка соседа не проверяет
  function mapProvidersProblem(kind, p, ctx, given) {
    const desc = ((((ctx.kinds.get(kind) || {}).schema || {}).properties || {}).mapProviders || {}).properties || {};
    const bad = (schema, value) => {
      const z = ["zoomMin", "zoomDefault", "zoomMax"].map((n) => (value[n] === undefined ? ((schema.properties || {})[n] || {}).default : value[n])).filter(Number.isInteger);
      return z.some((x, i) => i && z[i - 1] > x);
    };
    for (const [id, value] of Object.entries((p || {}).mapProviders || {}).filter(([id]) => !given || Object.hasOwn(given, id))) {
      const at = `/properties/mapProviders/${id}`;
      // Имена из прототипа объекта (constructor) проверка схемы пропускает: здесь — только типы, которые объявил вид
      if (!Object.hasOwn(desc, id)) return optBad(ctx, at, "Такого поставщика карт система не знает", { keyword: "additionalProperties" });
      const schema = desc[id], layers = ((schema.properties || {}).layers || {}).properties || {}, own = value.layers || {};
      const where = bad(schema, value) ? at : Object.keys(layers).filter((n) => own[n] && bad(layers[n], own[n])).map((n) => `${at}/layers/${n}`)[0];
      if (where) return optBad(ctx, where, "Масштабы карты не по порядку: наименьший, при открытии, наибольший", { reason: "zoomOrder" });
    }
    return null;
  }
  // Удалили поставщика — его ключи сервер стирает той же правкой (null в правке снимает секрет)
  function mapSecretsDrop(u, patch) {
    const given = patch.properties.mapProviders;
    Object.keys(MAP_SECRETS).filter((id) => given === null || given[id] === null).forEach((id) => MAP_SECRETS[id].forEach((n) => {
      if ((u.secrets || {})[n] || n in patch.properties) patch.properties[n] = null;
    }));
  }
  const domainMaps = {
    beforeCreate: (u, parent, ctx) => domainMapProblem(props(u), ctx) || mapProvidersProblem(u.kind, props(u), ctx),
    beforeSet(u, patch, whole, ctx) {
      const bad = optTouched(patch, "map") ? domainMapProblem(whole, ctx) : null;
      if (bad || !optTouched(patch, "mapProviders")) return bad;
      mapSecretsDrop(u, patch);
      return mapProvidersProblem(u.kind, whole, ctx, patch.properties.mapProviders || {});
    },
  };
  // vms.domain.export/1: область водяного знака и файлы шаблона (POST /files). Файл после записи сервер забирает себе
  const EXPORT_FILES = { backgroundFileId: ["image/png"], watermarkFileId: ["image/png", "image/jpeg", "image/bmp"] };
  const EXPORT_FILE_MAX = 1024 * 1024;
  function domainExportProblem(given, p, ctx) {
    const x = (p || {}).export || {};
    const areaBad = (a) => !!a && (a.left >= a.right || a.top >= a.bottom);
    if (areaBad(x.watermarkArea)) return optBad(ctx, "/properties/export/watermarkArea", "Левая и верхняя границы области — меньше правой и нижней", { reason: "area" });
    // Места блоков PDF (комментарий, кадр, дата и время): те же границы, что у области знака
    const block = Object.keys(x.blocks || {}).find((k) => areaBad(x.blocks[k]));
    if (block) return optBad(ctx, `/properties/export/blocks/${block}`, "Левая и верхняя границы блока — меньше правой и нижней", { reason: "area" });
    for (const [name, types] of Object.entries(EXPORT_FILES)) {
      const id = (given || {})[name];
      if (id == null) continue;
      const field = `/properties/export/${name}`, f = ctx.fileOf(id);
      if (!f) return optBad(ctx, field, "Такого файла нет", { id });
      if (f.expired) return ctx.problem(410, "FILE_EXPIRED", "Срок файла вышел: загрузить файл заново", { field, params: { id } });
      if (!types.includes(f.type)) return optBad(ctx, field, "Файл не того типа", { reason: "fileType", id, types: types.slice() });
      if (f.size > EXPORT_FILE_MAX) return optBad(ctx, field, "Файл больше 1 МБ", { reason: "fileSize", id, limit: EXPORT_FILE_MAX });
    }
    return null;
  }
  // vms.domain.bookmarks/1: категории закладок — id → название. Название не пустое и одно на домен, без учёта регистра.
  // given — категории правки: сохранённые соседние правка не проверяет
  function domainBookmarksProblem(p, ctx, given) {
    const at = (id) => `/properties/bookmarks/categories/${id.replace(/~/g, "~0").replace(/\//g, "~1")}`;
    // Имена из прототипа объекта (constructor, __proto__) проверка схемы пропускает, а слияние правки теряет: id категории — не они
    const odd = Object.keys(given || ((p || {}).bookmarks || {}).categories || {}).find((id) => id in Object.prototype);
    if (odd !== undefined) return optBad(ctx, at(odd), "Такой id категории взять нельзя", { reason: "badId" });
    const all = Object.entries(((p || {}).bookmarks || {}).categories || {}), word = (c) => String(c.name).trim().toLowerCase();
    for (const [id, c] of all) {
      if (given && !Object.hasOwn(given, id)) continue;
      const field = `${at(id)}/name`;
      if (!word(c)) return optBad(ctx, field, "У категории закладок нет названия", { reason: "blank" });
      if (all.some(([other, x]) => other !== id && word(x) === word(c))) return optBad(ctx, field, "Категория с таким названием уже есть", { reason: "duplicate", name: c.name.trim() });
    }
    return null;
  }
  const domainBookmarks = {
    beforeCreate: (u, parent, ctx) => domainBookmarksProblem(props(u), ctx),
    beforeSet: (u, patch, whole, ctx) => (optTouched(patch, "bookmarks") ? domainBookmarksProblem(whole, ctx, (patch.properties.bookmarks || {}).categories || {}) : null),
  };
  const domainExport = {
    beforeCreate: (u, parent, ctx) => domainExportProblem(props(u).export, props(u), ctx),
    // Проверяются только присланные файлы: файл, который сервер уже забрал, правка других полей не трогает
    beforeSet: (u, patch, whole, ctx) => (optTouched(patch, "export") ? domainExportProblem(patch.properties.export, whole, ctx) : null),
    afterSet(u, before, ctx) {
      const x = props(u).export || {};
      Object.keys(EXPORT_FILES).forEach((name) => { if (x[name] != null) ctx.fileClaim(x[name]); });
    },
  };

  /* ===== Демо-плагин demo_gateway — шлюз вызывных панелей под сервером (пункт F82; вид стенда без профиля) ===== */

  // Что «находит» шлюз командой discover: список стенда, постоянный. Первая панель уже заведена в наборе demo под шлюзом
  // (тот же ip и port) — по ней интерфейс показывает «Уже добавлено»
  const GATEWAY_FOUND = [
    { vendor: "Beward", model: "DKS15120", firmware: "3.2.1", ip: "192.168.1.201", port: 5060, mac: "00:1A:2B:3C:4D:01" },
    { vendor: "Akuvox", model: "R20A", firmware: "20.30.2.115", ip: "192.168.1.202", port: 5060, mac: "0C:11:05:1A:2B:02" },
    { vendor: "Hikvision", model: "DS-KV6113-WPE1", firmware: "2.2.45", ip: "192.168.1.203", port: 5060, mac: "BC:AD:28:3C:4D:03" },
    { vendor: "Dahua", model: "VTO2202F-P", firmware: "4.300.0000000.4", ip: "192.168.1.204", port: 5060, mac: "3C:EF:8C:1A:2B:04" },
  ];
  // Сервер, где работает объект плагина: первый объект вида server вверх по цепочке родителей (шлюз → сервер). Сервера в цепочке
  // нет — null, проверки связи нет. Свойства serverId у вида плагина нет: связь с системой — только parentId (запрос владельца 203506Z)
  function hostServer(u, ctx) {
    for (let p = u.parentId ? ctx.units.get(u.parentId) : null; p; p = p.parentId ? ctx.units.get(p.parentId) : null) if (p.kind === "server") return ctx.byId("servers", p.uid);
    return null;
  }
  // Состояние плагина (пункт F381): условие Ready говорит, работает ли плагин, и если нет — почему. reason: Started — работает,
  // Disabled — выключен, LicenseExceeded — не хватило лицензии (функция plugins ключа), Failed — не запустился (message — текст
  // плагина, fields — поле с причиной), ServerOffline — сервер без связи, состояния никто не знает (status: unknown)
  const GATEWAY = "demo_gateway/GATEWAY", GATEWAY_PORT = 5060;
  const readyOf = (u) => (statusOf(u).conditions || []).find((c) => c.type === "Ready");
  const gatewayPort = (u) => (props(u).port == null ? GATEWAY_PORT : props(u).port);
  const gatewayOn = (u) => props(u).enabled !== false;
  // Лицензию держит включённый плагин, которому её дали. Дали раньше — остаётся у него, остальным — по порядку создания
  function gatewayLicensed(all, ctx) {
    const held = (u) => { const r = readyOf(u); return !!r && r.reason !== "Disabled" && !(statusOf(u).observed || {}).licenseExceeded; };
    const on = all.filter(gatewayOn), out = new Set(), inDomain = new Map(), inPool = new Map();
    on.filter(held).concat(on.filter((u) => !held(u))).forEach((u) => {
      const key = (ctx.db.licenseKeys || []).find((k) => k.domainIds.includes(u.domainId)), f = key && key.features.find((x) => x.code === "plugins");
      // Ключ о плагинах не говорит — предела нет
      if (!f) return out.add(u.uid);
      const limit = (f.domains.find((d) => d.domainId === u.domainId) || {}).limit, mine = inDomain.get(u.domainId) || 0, pool = inPool.get(key.id) || 0;
      if ((limit != null && mine >= limit) || (f.total != null && pool >= f.total)) return;
      inDomain.set(u.domainId, mine + 1);
      inPool.set(key.id, pool + 1);
      out.add(u.uid);
    });
    return out;
  }
  // Пересчитать состояние всех шлюзов и устройств под ними. Выключили один — лицензию или порт получает другой. skip — объект,
  // о котором событие пошлёт сама правка
  function gatewayStates(ctx, skip) {
    const all = ctx.units.byKind(GATEWAY);
    if (!all.length) return;
    const licensed = gatewayLicensed(all, ctx), ports = new Map(), next = new Map();
    // Порт — у того, кто его уже слушает: и после потери связи с сервером, и когда на этот порт переводят другой плагин. Набор
    // этого не говорит: до первого пересчёта порт у работающего
    const listens = ctx.state.gatewayPorts || (ctx.state.gatewayPorts = new Map(all.filter((u) => (readyOf(u) || {}).reason === "Started").map((u) => [u.uid, `${u.parentId} ${gatewayPort(u)}`])));
    const portOf = (u) => `${u.parentId} ${gatewayPort(u)}`, holds = (u) => listens.get(u.uid) === portOf(u);
    all.filter(holds).concat(all.filter((u) => !holds(u))).forEach((u) => {
      const port = gatewayPort(u), at = portOf(u), exceeded = !licensed.has(u.uid) && { observed: { licenseExceeded: true } };
      if (!gatewayOn(u) || exceeded) listens.delete(u.uid);
      if (!gatewayOn(u)) return next.set(u, { link: "unknown", ready: { status: "false", reason: "Disabled" } });
      // Лицензии раздаёт домен: что её не хватило, известно и без сервера
      if (offline(hostServer(u, ctx))) return next.set(u, { link: "unknown", ready: { status: "unknown", reason: "ServerOffline" }, ...exceeded });
      if (exceeded) return next.set(u, { link: "unknown", ready: { status: "false", reason: "LicenseExceeded" }, ...exceeded });
      const other = ports.get(at);
      if (other) {
        listens.delete(u.uid);
        return next.set(u, { link: "offline", observed: { fault: "drv" }, ready: { status: "false", reason: "Failed", message: `Порт ${port} уже занят: его слушает «${other.name}»`, fields: ["/properties/port"] } });
      }
      ports.set(at, u);
      listens.set(u.uid, at);
      next.set(u, { link: "online", ready: { status: "true", reason: "Started" } });
    });
    const tell = (u) => u.uid !== skip && ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
    next.forEach(({ link, observed, ready }, u) => {
      const st = u.status || (u.status = {}), was = readyOf(u), { since, type, ...said } = was || {};
      const seen = { fault: (st.observed || {}).fault, licenseExceeded: (st.observed || {}).licenseExceeded };
      const want = { fault: (observed || {}).fault, licenseExceeded: (observed || {}).licenseExceeded };
      if (st.link !== link || JSON.stringify(said) !== JSON.stringify(ready) || seen.fault !== want.fault || seen.licenseExceeded !== want.licenseExceeded) {
        const { fault, licenseExceeded, ...rest } = st.observed || {}, seenNow = Object.assign(rest, observed);
        st.link = link;
        if (Object.keys(seenNow).length) st.observed = seenNow;
        else delete st.observed;
        // since — с какого времени состояние такое: меняется только вместе с ним
        const keep = was && was.status === ready.status && was.reason === ready.reason;
        st.conditions = (st.conditions || []).filter((c) => c.type !== "Ready").concat({ type: "Ready", status: ready.status, reason: ready.reason, since: keep ? since : ctx.iso(ctx.now()), ...ready });
        tell(u);
      }
      // Устройство под шлюзом работает, пока работает шлюз
      const under = ready.status === "true" ? "online" : "unknown";
      ctx.units.byParent(u.uid).filter((x) => statusOf(x).link !== under).forEach((x) => {
        (x.status || (x.status = {})).link = under;
        tell(x);
      });
    });
  }
  const gateway = {
    // Номер не прислали — следующий свободный на этом сервере
    beforeCreate(u, parent, ctx) {
      if (props(u).short) return;
      const taken = parent && !parent.fresh ? ctx.units.byParent(parent.uid).filter((x) => x.kind === GATEWAY).map((x) => Number(props(x).short) || 0) : [];
      u.properties.short = String(1 + Math.max(0, ...taken));
    },
    afterSet: (u, before, ctx) => gatewayStates(ctx, u.uid),
    // Удалили плагин, пропала связь с сервером, сменился ключ — состояние пересчитывает такт
    due: () => [],
    tick: (ctx) => gatewayStates(ctx),
    actions: {
      // Поиск устройств плагином на сервере шлюза: сервер без связи — 409 SERVER_OFFLINE, шлюз выключен — 409 DEVICE_REFUSED
      discover(u, params, ctx) {
        const s = hostServer(u, ctx);
        if (offline(s)) return ctx.problem(409, "SERVER_OFFLINE", "Сервер не отвечает");
        if (props(u).enabled === false) return ctx.problem(409, "DEVICE_REFUSED", "Шлюз выключен: устройства не найти", { params: { reason: "disabled" } });
        return { result: { items: clone(GATEWAY_FOUND) } };
      },
    },
  };
  /* ===== core.task/1, core.step/1, core.work/1 — сценарии задач (с 0.85.0) ===== */

  // Сценарий задачи: правило есть, запуск — work, другой задаче не принадлежит
  function scenarioProblem(id, uid, ctx) {
    if (id == null) return null;
    const r = ctx.byId("rules", id), bad = (reason, text, more) => ctx.problem(422, "VALIDATION_FAILED", text, { field: "scenarioId", params: Object.assign({ reason }, more || {}) });
    if (!r) return bad("noRule", "Такого сценария нет");
    if (r.start !== "work") return bad("notWork", "У сценария задачи запуск — work");
    const other = ctx.tasksOf(id).find((t) => t.uid !== uid);
    return other ? bad("taken", `Сценарий уже у задачи «${other.name}»`, { uid: other.uid }) : null;
  }
  const task = {
    beforeCreate: (u, parent, ctx) => scenarioProblem(props(u).scenarioId, null, ctx),
    beforeSet: (u, patch, whole, ctx) => (patch.properties && "scenarioId" in patch.properties ? scenarioProblem(patch.properties.scenarioId, u.uid, ctx) : null),
  };
  const step = {
    // Шаг стоит в сценарии или в правиле — удалить нельзя, даже если они выключены
    beforeDelete(u, params, ctx) {
      const held = ctx.rulesWithStep(u.uid).map(ctx.usedByRule);
      return held.length ? ctx.problem(409, "IN_USE", "Шаг стоит в правиле или в сценарии", { params: { usedBy: held } }) : null;
    },
    // Задачи, чьи сценарии зовут шаг
    view(out, ctx) {
      const uids = ctx.rulesWithStep(out.uid).flatMap((r) => ctx.tasksOf(r.id)).map((t) => t.uid);
      const st = out.status || (out.status = {});
      st.observed = Object.assign({}, st.observed, { usedBy: [...new Set(uids)] });
    },
  };
  const work = {
    beforeCreate(u, parent, ctx) {
      const t = ctx.units.get(props(u).kind), want = u.parentId || (parent && parent.fresh) ? "core.step/1" : "core.task/1";
      if (!t || !ctx.kinds.profileOf(t.kind, want)) return ctx.problem(422, "VALIDATION_FAILED", want === "core.task/1" ? "Корневую работу создают по задаче" : "Дочернюю работу создают по шагу", { field: "kind", params: { keyword: "x-ref", profile: want } });
      const bad = ctx.workParamBad(props(t).paramsSchema, props(u).params);
      return bad ? ctx.problem(422, "VALIDATION_FAILED", `Поле ${bad} не подходит под paramsSchema`, { field: "params", params: { param: bad } }) : null;
    },
    afterSet(u, before, ctx) { if (!before && !u.parentId) ctx.workStart(u); },
    actions: { cancel: (u, params, ctx) => ctx.workCancel(u) },
  };

  /* ===== Профили agent.… — агенты: учётные записи, файлы навыков, вопросы, работа ===== */

  // Итог проверки входа: стенд наружу не ходит. Выключенная и без секрета — отказ, остальные — доступ есть
  function agentChecked(u, error, more, ctx) {
    Object.assign(observedOf(u), { checkedAt: ctx.iso(ctx.now()), lastError: error }, more);
    ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
    return { result: { ok: !error, latencyMs: error ? null : 120, error } };
  }
  const secretSetOf = (u, name) => !!(u.secrets || {})[name];
  const agentUnits = (ctx, profile) => ctx.kinds.implementers(profile).flatMap((k) => ctx.units.byKind(k));
  // Время, которое наступит само: срок вопроса, конец паузы учётной записи
  const agentDue = (at) => { const ms = at ? Date.parse(at) : NaN; return Number.isNaN(ms) ? Infinity : ms; };
  const agentAccount = {
    // Сохранённый секрет нельзя увести на чужой адрес: смена адреса API или прокси требует ввести его заново. Своего адреса
    // нет — адрес задаёт поставщик, и смена поставщика — тоже смена адреса
    beforeSet(u, patch, whole, ctx) {
      if (!patch.properties) return null;
      const p = patch.properties, old = props(u), to = (x) => x.baseUrl || `vendor:${x.vendor}`;
      const field = to(old) !== to(whole) ? ("baseUrl" in p && (p.baseUrl || "") !== (old.baseUrl || "") ? "baseUrl" : "vendor") : (old.proxyUrl || "") !== (whole.proxyUrl || "") ? "proxyUrl" : null;
      const secret = field && ["secret", "password"].find((n) => secretSetOf(u, n) && !(n in p));
      return secret ? ctx.problem(422, "VALIDATION_FAILED", "Адрес сменился: введите секрет заново", { field: secret, params: { keyword: "x-bound-to", field } }) : null;
    },
    // Выключена и выведена — слова человека, они старше того, что видит система
    view(out) {
      const p = props(out), o = observedOf(out);
      o.state = p.enabled === false ? "disabled" : p.drain === true ? "draining" : o.state || "available";
    },
    actions: {
      check(u, params, ctx) {
        const p = props(u), need = p.authMethod === "password" ? "password" : p.authMethod === "profile" ? null : "secret";
        const error = p.enabled === false ? "Учётная запись выключена" : need && !secretSetOf(u, need) ? "Секрет не задан" : null;
        return agentChecked(u, error, error ? {} : { state: "available", exhaustedUntil: null }, ctx);
      },
    },
    // Пауза кончилась — учётную запись снова берут
    due: (ctx) => agentUnits(ctx, "agent.account/1").map((u) => agentDue(observedOf(u).exhaustedUntil)),
    tick(ctx) {
      agentUnits(ctx, "agent.account/1").filter((u) => agentDue(observedOf(u).exhaustedUntil) <= ctx.now()).forEach((u) => {
        const o = observedOf(u);
        Object.assign(o, { exhaustedUntil: null }, o.state === "exhausted" ? { state: "available" } : {});
        ctx.send("entity.changed", { kind: u.kind, entityId: u.uid, version: u.version, payload: { status: true } });
      });
    },
  };
  // Проверяли доступ с этими полями: сменилось любое — итог прежней проверки не годится
  const GIT_CHECKED = ["host", "protocol", "accessKind", "login"];
  const agentGitAccount = {
    // Парольная фраза — от прежнего ключа: новый ключ без фразы её стирает
    beforeSet(u, patch) {
      const p = patch.properties;
      if (p && "secret" in p && !("passphrase" in p) && secretSetOf(u, "passphrase")) p.passphrase = null;
      return null;
    },
    // Отпечаток и открытый ключ — от нынешнего секрета. Стенд ключ не разбирает: отдаёт примерные значения, у каждого секрета свои
    afterSet(u, before, ctx, patch) {
      const p = props(u), o = observedOf(u), was = (before && before.properties) || {}, sent = (patch && patch.properties) || {};
      const changed = GIT_CHECKED.some((n) => n in was && (was[n] == null ? "" : was[n]) !== (p[n] == null ? "" : p[n]));
      const fresh = !before || "secret" in sent;
      if (!fresh && !changed && !("passphrase" in sent)) return;
      Object.assign(o, { checkOk: null, checkedAt: null, lastError: null });
      const set = secretSetOf(u, "secret"), mark = `${ctx.now().toString(36)}-${u.version}`;
      if (fresh) o.fingerprint = set ? `SHA256:example-${mark}` : null;
      if (fresh || p.accessKind !== "ssh_key") o.publicKey = set && p.accessKind === "ssh_key" ? `ssh-ed25519 EXAMPLE-${mark}` : null;
    },
    actions: {
      check(u, params, ctx) {
        const p = props(u);
        if (params.repo && !(p.repos || []).includes(params.repo)) return ctx.problem(422, "VALIDATION_FAILED", "Этого репозитория нет в списке учётной записи", { field: "repo", params: { reason: "notInRepos" } });
        const error = p.enabled === false ? "Учётная запись выключена" : !secretSetOf(u, "secret") ? "Секрет не задан" : null;
        return agentChecked(u, error, { checkOk: !error }, ctx);
      },
    },
  };
  const SKILL_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
  // Имя без крайних пробелов кладёт в into: в объект или в правку
  function skillNameProblem(into, u, ctx) {
    const v = trimmed(into.name);
    if (!v) return ctx.problem(422, "NAME_REQUIRED", "Укажите имя файла", { field: "name" });
    if (!SKILL_NAME.test(v) || v.includes("..")) return ctx.problem(422, "VALIDATION_FAILED", "Имя файла — латинские буквы, цифры, точка, дефис и подчёркивание", { field: "name", params: { reason: "fileName" } });
    const same = ctx.units.byKind(u.kind).some((x) => x.uid !== u.uid && x.domainId === u.domainId && x.name === v);
    if (same) return ctx.problem(409, "NAME_TAKEN", "Файл с таким именем уже есть", { field: "name" });
    into.name = v;
    return null;
  }
  const utf8Size = (s) => new TextEncoder().encode(s || "").length;
  const agentSkill = {
    beforeCreate: (u, parent, ctx) => skillNameProblem(u, u, ctx),
    beforeSet: (u, patch, whole, ctx) => (patch.name !== undefined ? skillNameProblem(patch, u, ctx) : null),
    afterSet(u, before, ctx) {
      if (!before || (before.properties && "content" in before.properties)) observedOf(u).updatedAt = ctx.iso(ctx.now());
    },
    view(out) { observedOf(out).bytes = utf8Size(props(out).content); },
  };
  const ANSWERS = { question: ["agree", "other"], permission: ["allow", "deny"] };
  // Вопрос закрыт: объекта больше нет, работа, которая ждала, без «чем занята»
  function questionClose(u, ctx) {
    const id = props(u).workId, w = id ? ctx.units.get(id) : null;
    ctx.unitRemove(u);
    if (!w) return;
    observedOf(w).now = null;
    ctx.send("entity.changed", { kind: w.kind, entityId: w.uid, version: w.version, payload: { status: true } });
  }
  const agentQuestion = {
    // Срок ответа вышел — вопрос закрывает система: разрешить команду задним числом нельзя
    due: (ctx) => agentUnits(ctx, "agent.question/1").map((u) => agentDue(props(u).until)),
    tick(ctx) { agentUnits(ctx, "agent.question/1").filter((u) => agentDue(props(u).until) <= ctx.now()).forEach((u) => questionClose(u, ctx)); },
    actions: {
      // Ответили — вопроса на складе больше нет, как в GET /rule-prompts: открытые вопросы — это объекты вида
      answer(u, params, ctx) {
        const p = props(u), bad = (field, reason, text) => ctx.problem(422, "VALIDATION_FAILED", text, { field, params: { reason } });
        if (p.to === "agent") return ctx.problem(409, "NOT_RUNNABLE", "На этот вопрос отвечает агент", { params: { reason: { code: "notYours", params: {} } } });
        if (!(ANSWERS[p.type] || []).includes(params.answer)) return bad("answer", "notForType", "У вопроса этого вида другие ответы");
        if (params.answer === "agree" && !p.recommendation) return bad("answer", "noRecommendation", "Агент ничего не предложил: ответьте текстом");
        if (params.answer === "other" && !trimmed(params.text)) return bad("text", "required", "Напишите ответ агенту");
        questionClose(u, ctx);
        return { result: {} };
      },
    },
  };
  // Работа кончилась — её открытые вопросы закрыты: отвечать некому
  const agentWork = {
    workState(u, was, ctx) {
      const o = observedOf(u);
      o.stateAt = ctx.iso(ctx.now());
      if (["done", "cancelled"].includes(o.state)) agentUnits(ctx, "agent.question/1").filter((q) => props(q).workId === u.uid).forEach((q) => questionClose(q, ctx));
    },
  };

  /* ===== Установка пакета (вид стенда agent.package, без профиля): долгая команда вида с файлом ===== */

  // Имя архива — «имя-версия.zip»; sha256 стенд заменяет размером файла. Та же версия с другим содержимым — отказ
  const agentPackage = {
    actions: {
      install(u, params, ctx) {
        const f = ctx.fileOf(params.fileId), m = /^(.+)-(\d+(?:\.\d+)*)\.zip$/.exec(f.name);
        if (!m) return ctx.problem(422, "VALIDATION_FAILED", "Имя архива — «имя-версия.zip»", { field: "fileId", params: { reason: "badArchive" } });
        const hash = `size:${f.size}`, same = ctx.units.byKind(u.kind).find((x) => x.name === m[1] && props(x).version === m[2]);
        if (same && props(same).sha256 !== hash) return ctx.problem(422, "VALIDATION_FAILED", "Эта версия уже стоит с другим содержимым", { field: "fileId", params: { reason: "hashConflict", uid: same.uid } });
        ctx.fileClaim(f.id);
        const p = same || ctx.unitMake({ kind: u.kind, name: m[1], domainId: ctx.db.domains[0].id, properties: { version: m[2], sha256: hash } }, null)[0];
        return { result: { uid: p.uid, version: m[2] } };
      },
    },
  };
  // Хуки видов стенда без профиля — по коду вида (демо-плагины набора): сервер зовёт их после хуков профилей вида
  // Внешний распознаватель (recognizer.ext, F63; профиля нет): связь в status.link — online у включённого с адресом, иначе unknown.
  // Нет поля address — умолчание схемы вида (127.0.0.1). Меняется только status, ответы на запросы свойств прежние
  const recognizerLink = (u) => {
    const p = props(u);
    statusOf(u).link = p.enabled === true && (p.address === undefined || (typeof p.address === "string" && p.address.trim() !== "")) ? "online" : "unknown";
  };
  const recognizer = { beforeCreate(u) { recognizerLink(u); return null; }, afterSet(u) { recognizerLink(u); } };
  const KINDS = { [GATEWAY]: gateway, "recognizer.ext": recognizer, "agent.package": agentPackage };

  const HOOKS = {
    "vms.domain.storage/1": {}, "vms.domain.ptz/1": {}, "vms.domain.time/1": {}, "vms.domain.video/1": domainVideo,
    "vms.domain.alarms/1": domainAlarms, "vms.domain.maps/1": domainMaps, "vms.domain.export/1": domainExport, "vms.domain.bookmarks/1": domainBookmarks,
    "vms.discovery/1": discovery, "vms.scenarios/1": scenarios, "vms.relays/1": relays, "vms.cloud/1": cloud,
    "core.domain/1": domain, "core.task/1": task, "core.step/1": step, "core.work/1": work, "vms.server/1": server, "core.folder/1": folder, "vms.archive/1": archive, "vms.volume/1": volume,
    "vms.camera/1": camera, "vms.stream/1": stream, "vms.detector/1": detector, "vms.subdetector/1": subdetector, "vms.acs/1": acs,
    "vms.live/1": live, "vms.ptz/1": ptz, "vms.talk/1": talk, "vms.timeline/1": timeline, "vms.pos/1": pos, "vms.edge/1": edge,
    "vms.webserver/1": webserver, "vms.input/1": input, "vms.script/1": script,
    "agent.account/1": agentAccount, "agent.gitAccount/1": agentGitAccount, "agent.skill/1": agentSkill, "agent.question/1": agentQuestion,
    "agent.work/1": agentWork,
  };

  // Действия правил без объекта из мира VMS (клиент консоли: раскладка, звук, голос, вид, программа) — движку правил
  // (api/rule-engine.js, world.ruleActions): fields — обязательные поля шага. Каталог системы — reference.ruleActions
  const RULE_ACTIONS = [
    { source: "client", action: "layout", fields: ["layoutId", "roleId"] },
    { source: "client", action: "sound", fields: ["file", "roleId"] },
    { source: "client", action: "voice", fields: ["roleId"] },
    { source: "client", action: "sound.stop", fields: ["roleId"] },
    { source: "client", action: "voice.stop", fields: ["roleId"] },
    { source: "client", action: "view", fields: ["view", "roleId"] },
    { source: "client", action: "program", fields: ["path", "roleId"] },
  ];

  // DEVICE — хуки всех видов таблицы devices: сервер зовёт их первыми, затем хуки профилей вида, затем KINDS — хук вида по коду
  const api = { HOOKS, DEVICE: device, KINDS, RULE_ACTIONS, flat, isProblem, scriptNameOk };
  if (typeof window !== "undefined") window.ConsolemProfiles = api;
  if (typeof module !== "undefined") module.exports = api;
})();
