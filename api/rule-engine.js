/* Движок «Автоматизации» — сторона сервера. Считает то, что в продукте считает бэкенд: действует ли
   расписание, какой сейчас режим объекта, что сделает правило при запуске. Подключается во встроенном
   сервере (api/server.js) и в сборке эталонного набора (tools/fixture_fires.js):
   демо-запуски набора посчитаны им же.

   Работает на объектах склада (Unit) и описаниях видов (UnitKind), без кода под вид: события объектов — из
   UnitKind.events (триггер {source: "unit", kinds?, implements?, event, match}), действия на объектах — из UnitKind.actions
   с ruleAction (шаг {type: "unitAction", action, target, params}), право назвать объект в правиле — right события или
   действия (уровень класса доступа вида, Role.kindAccess, folderAccess, objectAccess). Цель — {uid} или область
   {area, uid}: что в области — раскладка reference.ruleTargets.areaLayouts[area] (объекты под uid, world.layoutDescendants),
   нет строки — область целиком. В коде — только механизм (с 0.31.0): условия time, mode, online, проверка online, действия
   ntf.*, net.http, rule.runrule, journal.write, ход выполнения. Условия и проверки профилей судят хуки профилей объекта
   (world.hooks(вид) → ruleCondition, ruleCheck: api/profiles.js), действия профилей без объекта — world.ruleActions()
   (Profiles.RULE_ACTIONS: client.*). Проверки шага check — только из каталога reference.ruleChecks (обязательно с 0.32.0).
   Время — в часовом поясе системы: «стенные» даты — объекты Date, у которых UTC-поля равны местному времени системы.
   Трасса запуска — кодами: { code, params }. Подписи по кодам собирает интерфейс.

   create(world): world — доступ к данным сервера: store() — склад объектов (api/units.js: get, byKind, byFolder,
   byParent, byRef), kinds() — описания видов, rules(), schedules(), dayGroups(), modes() → { items, otherwise }, (в режиме off: { all, ruleIds }; otherwise — устарело, может быть null),
   manualMode() → { modeId, until } | null, windows(), roles(), users(), tz — часовой пояс системы (строка или функция);
   reference() — справочник системы (каталог правил); hooks(вид) — хуки профилей вида; ruleActions() — действия профилей; layoutDescendants(id раскладки, uid, limit) — объекты под узлом в раскладке или null (раскладки нет).
   Чего в world нет — того нет: без hooks условия и проверки профилей не выполняются. */
(() => {
  const RULE_CHAIN_MAX = 5;
  // Вложенность шагов: верхний уровень — 0. Предел системы — reference.limits.ruleDepth (с 0.85.0), нет поля — 2
  const RULE_DEPTH = 2;
  // Сценарий задачи (start: work, с 0.85.0): исходы шага runWork, предел раундов цикла, предел срока шага — 30 суток
  const WORK_OUTCOMES = ["ok", "rejected", "stagnation", "failed"];
  const LOOP_MAX = 32;
  const WORK_SEC_MAX = 2592000;
  const RULE_ESC_MAX = 5;
  const TPL_VARS = ["камера", "устройство", "событие", "время", "правило"];
  // Справочники кодами: события и действия не про объекты (событий таких пока нет), условия, шаги хода выполнения.
  // События и действия объектов — в описаниях видов
  const TRIGGERS = [];
  // Условия механизма. target — условию нужна цель; implements — у каких объектов (нет — у любого объекта правил). Условия
  // профилей (armed, recording у VMS) — из каталога reference.ruleConditions, судят их хуки ruleCondition профилей объекта
  const CONDITIONS = [
    { kind: "time" },
    { kind: "mode" },
    { kind: "online", target: true },
  ];
  // Действия механизма без объекта. fields — обязательные поля, tpl — поля-шаблоны, via — вид объекта-исполнителя
  // (уведомитель). Действия профилей без объекта (client.*) — world.ruleActions()
  const ACTIONS = [
    { source: "ntf", action: "email", fields: ["to", "subject"], tpl: ["subject", "body"], via: "email" },
    { source: "ntf", action: "sms", fields: ["to", "text"], tpl: ["text"], via: "sms" },
    { source: "ntf", action: "tg", fields: ["chat", "text"], tpl: ["text"] },
    { source: "ntf", action: "push", fields: ["to", "subject"], tpl: ["subject", "body"] },
    { source: "net", action: "http", fields: ["url"], tpl: ["url"] },
    { source: "rule", action: "runrule", fields: ["ruleId"] },
    { source: "journal", action: "write", fields: ["text"], tpl: ["text"] },
  ];
  const CONTROLS = [
    { control: "wait", branches: [] },
    { control: "waitEvent", branches: ["yes", "no"] },
    { control: "ask", branches: ["yes", "no"] },
    { control: "escalate", branches: [] },
    { control: "check", branches: ["yes", "no"] },
    { control: "after", branches: ["yes", "no"] },
    { control: "abort", branches: [] },
    { control: "runWork", branches: WORK_OUTCOMES },
    { control: "loop", branches: ["steps", "onExhausted"] },
    { control: "continue", branches: [] },
    { control: "break", branches: [] },
  ];
  const WORK_CONTROLS = ["runWork", "loop", "continue", "break"];
  // Что проверяет шаг check: механизм — связь объекта (online). Что исполняет система — каталог reference.ruleChecks
  // (обязательно с 0.32.0): необъявленную проверку движок не исполняет; проверки профилей судят хуки ruleCheck профилей объекта
  const CHECKS = [{ what: "online" }];
  const UNIT_ACTION = "unitAction";
  const isUnitAction = (a) => !!a && a.type === UNIT_ACTION;
  const branchesOf = (c) => (CONTROLS.find((k) => k.control === c.control) || CONTROLS[0]).branches;
  // Ветка шага: у runWork — в on, у остальных — поле шага
  const branchOf = (a, b) => (a.control === "runWork" ? (a.on || {})[b] : a[b]) || [];
  // События, которые ждёт шаг: event и moreEvents (waitEvent, с 0.111.0); у прочих шагов — пусто
  const stepEvents = (a) => (a && a.event ? [a.event, ...(a.moreEvents || [])] : []);
  // Все вложенные шаги одним списком — для обходов правила на сервере
  const subSteps = (a) => (!a ? [] : [a.yes, a.no, a.steps, a.onExhausted].concat(Object.values(a.on || {})).filter(Array.isArray).flat());
  const msg = (code, params) => ({ code, params: params || {} });
  // Вид без класса доступа — класс = код вида, уровни view < edit < admin
  const LEVELS_DEFAULT = ["view", "edit", "admin"];

  /* ===== Стенное время ===== */

  const DAY = 864e5;
  function offsetMs(tz, ms) {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms));
    const g = (k) => Number(p.find((x) => x.type === k).value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(ms / 1000) * 1000;
  }
  const pad = (n) => String(n).padStart(2, "0");
  const isoDay = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const dow = (d) => d.getUTCDay() || 7;
  const dayAdd = (d, n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
  const dayOf = (iso) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  };
  const minOf = (t) => {
    const [h, m] = String(t || "0:0").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const raw = (iv) => {
    const f = minOf(iv[0]), t = minOf(iv[1]);
    return [f, t <= f ? t + 1440 : t];
  };
  function union(l) {
    const a = l.filter(([x, y]) => y > x).map((x) => [...x]).sort((p, q) => p[0] - q[0]), o = [];
    a.forEach((x) => {
      const t = o[o.length - 1];
      if (t && x[0] <= t[1]) t[1] = Math.max(t[1], x[1]);
      else o.push(x);
    });
    return o;
  }

  function create(world) {
    const tz = () => (typeof world.tz === "function" ? world.tz() : world.tz) || "Europe/Moscow";
    const wall = (ms) => new Date(ms + offsetMs(tz(), ms));
    const fromWall = (d) => {
      const guess = d.getTime() - offsetMs(tz(), d.getTime());
      return d.getTime() - offsetMs(tz(), guess);
    };
    const clock = (d) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
    const stamp = (d) => `${isoDay(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    const instant = (d) => new Date(fromWall(d)).toISOString().replace(/\.\d{3}Z$/, "Z");

    /* ===== Расписания (как в интерфейсе: библиотека «Расписания») ===== */

    const schById = (id) => world.schedules().find((s) => s.id === id) || null;
    const grpById = (id) => world.dayGroups().find((g) => g.id === id) || null;
    function grpRuleHit(r, d) {
      if (r.type === "ord") {
        if (r.month && d.getUTCMonth() + 1 !== +r.month) return false;
        if (dow(d) !== +r.dow) return false;
        const day = d.getUTCDate();
        if (r.nth === "last") return day + 7 > new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
        return Math.ceil(day / 7) === +r.nth;
      }
      if (!r.from) return false;
      const to = r.to && r.to >= r.from ? r.to : r.from, x = isoDay(d);
      if (!r.yearly) return x >= r.from && x <= to;
      const md = x.slice(5), a = r.from.slice(5), b = to.slice(5);
      return a <= b ? md >= a && md <= b : md >= a || md <= b;
    }
    const grpHit = (g, d) => !!g && g.rules.some((r) => grpRuleHit(r, d));
    function ovrIv(s, o) {
      if (o.mode === "none") return [];
      if (o.mode === "full") return [[0, 1440]];
      if (o.mode === "same") return (s.week[(+o.dow || 1) - 1] || []).map(raw);
      return (o.intervals || []).map(raw);
    }
    function cycleDay(s, d) {
      const c = s.cycle;
      if (!c || !c.start || !c.length) return -1;
      const n = Math.round((dayAdd(d, 0) - dayOf(c.start)) / DAY);
      return ((n % c.length) + c.length) % c.length;
    }
    function sun(d, lat, lon, off, rise) {
      const R = Math.PI / 180, N = Math.round((dayAdd(d, 0) - Date.UTC(d.getUTCFullYear(), 0, 0)) / DAY), lh = lon / 15;
      const t = N + ((rise ? 6 : 18) - lh) / 24, M = 0.9856 * t - 3.289;
      const L = (M + 1.916 * Math.sin(M * R) + 0.02 * Math.sin(2 * M * R) + 282.634 + 720) % 360;
      let RA = (Math.atan(0.91764 * Math.tan(L * R)) / R + 720) % 360;
      RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
      const sd = 0.39782 * Math.sin(L * R), cd = Math.cos(Math.asin(sd));
      const ch = (Math.cos(90.833 * R) - sd * Math.sin(lat * R)) / (cd * Math.cos(lat * R));
      if (ch > 1) return { m: null, polar: "night" };
      if (ch < -1) return { m: null, polar: "day" };
      const H = (rise ? 360 - Math.acos(ch) / R : Math.acos(ch) / R) / 15, T = H + RA - 0.06571 * t - 6.622;
      return { m: Math.round(((((T - lh + (+off || 0)) % 24) + 48) % 24) * 60) };
    }
    const sunDay = (s, d) => {
      const a = s.astro;
      return { rise: sun(d, +a.lat, +a.lon, a.utcOffsetHours, true), set: sun(d, +a.lat, +a.lon, a.utcOffsetHours, false) };
    };
    function astroIv(s, d) {
      const a = s.astro, o1 = +a.offsetStartMin || 0, o2 = +a.offsetEndMin || 0, t = sunDay(s, d);
      if (a.window === "day") {
        if (t.rise.m == null || t.set.m == null) return (t.rise.polar || t.set.polar) === "day" ? [[0, 1440]] : [];
        return [[t.rise.m + o1, t.set.m + o2]];
      }
      const n = sunDay(s, dayAdd(d, 1));
      if (t.set.m == null) return t.set.polar === "night" ? [[0, 1440]] : [];
      return [[t.set.m + o1, 1440 + (n.rise.m == null ? 0 : n.rise.m) + o2]];
    }
    function base(s, d) {
      if (s.kind === "always") return [[0, 1440]];
      if (s.kind === "week") return (s.week[dow(d) - 1] || []).map(raw);
      if (s.kind === "cycle") {
        const k = cycleDay(s, d);
        return k < 0 ? [] : (s.cycle.days[k] || []).map(raw);
      }
      if (s.kind === "dates") {
        const e = s.dates.find((x) => x.date === isoDay(d));
        return e ? e.intervals.map(raw) : [];
      }
      if (s.kind === "astro") return astroIv(s, d);
      return [];
    }
    function own(s, d) {
      if (!s) return [];
      const x = isoDay(d), v = s.valid || {};
      if ((v.from && x < v.from) || (v.to && x > v.to)) return [];
      const hit = (s.overrides || []).find((o) => grpHit(grpById(o.dayGroupId), d));
      return hit ? ovrIv(s, hit) : base(s, d);
    }
    function schDay(s, d) {
      const carry = own(s, dayAdd(d, -1)).filter(([, b]) => b > 1440).map(([, b]) => [0, Math.min(b - 1440, 1440)]);
      return union([...own(s, d).map(([a, b]) => [a, Math.min(b, 1440)]), ...carry]);
    }
    // Действует ли расписание в стенный момент d
    function schActive(id, d) {
      const s = schById(id);
      if (!s) return false;
      const m = d.getUTCHours() * 60 + d.getUTCMinutes();
      return schDay(s, d).some(([a, b]) => m >= a && m < b);
    }
    const schEmpty = (s) => s.kind === "never" || (s.kind === "week" && s.week.every((x) => !x.length) && !(s.overrides || []).some((o) => o.mode !== "none")) ||
      (s.kind === "dates" && !s.dates.length) || (s.kind === "cycle" && !(s.cycle.days || []).some((x) => x.length));

    /* ===== Режим объекта ===== */

    function modeSegs(d) {
      const M = world.modes();
      const per = M.items.filter((m) => m.scheduleId && schById(m.scheduleId)).map((m) => ({ m, iv: schDay(schById(m.scheduleId), d) }));
      const cut = new Set([0, 1440]);
      per.forEach((x) => x.iv.forEach(([a, b]) => { cut.add(a); cut.add(b); }));
      const c = [...cut].sort((a, b) => a - b), out = [];
      for (let i = 0; i < c.length - 1; i++) {
        const a = c[i], b = c[i + 1];
        if (b <= a) continue;
        const hit = per.find((x) => x.iv.some(([p, q]) => a >= p && a < q)), id = hit ? hit.m.id : M.otherwise, last = out[out.length - 1];
        if (last && last.mode === id) last.to = b;
        else out.push({ from: a, to: b, mode: id });
      }
      return out;
    }
    // Режим по расписаниям в стенный момент d
    function modeSched(d) {
      const m = d.getUTCHours() * 60 + d.getUTCMinutes();
      return (modeSegs(d).find((s) => m >= s.from && m < s.to) || { mode: world.modes().otherwise }).mode;
    }
    // Следующая смена режима по расписаниям после момента ms — момент или null
    function modeNext(ms) {
      const now = wall(ms), cur = modeSched(now), t0 = dayAdd(now, 0);
      for (let k = 0; k < 9; k++) {
        const d = dayAdd(t0, k);
        for (const s of modeSegs(d)) {
          const t = new Date(d.getTime() + s.from * 60000);
          if (t > now && s.mode !== cur) return fromWall(t);
        }
      }
      return null;
    }
    // Текущий режим: включённый вручную (пока не истёк) или по расписаниям
    function modeNow(ms) {
      const man = world.manualMode();
      // modeId null в ручном включении — «Обычная работа» на срок
      if (man && (man.modeId === null || world.modes().items.some((m) => m.id === man.modeId)) && (!man.until || Date.parse(man.until) > ms)) return man.modeId;
      return modeSched(wall(ms));
    }
    // Выключает ли режим правило: off.all — все, в том числе созданные потом; иначе — правила из off.ruleIds
    const modeById = (id) => (id ? world.modes().items.find((m) => m.id === id) || null : null);
    const modeOffs = (m, r) => !!m && !!m.off && (!!m.off.all || (m.off.ruleIds || []).includes(r.id));
    // Режим, который сейчас (now) или в стенный момент d выключает правило r, — или null
    const modeOffAt = (r, d, now) => { const m = modeById(now ? modeNow(fromWall(d)) : modeSched(d)); return modeOffs(m, r) ? m : null; };


    /* ===== Объекты, виды и цели ===== */

    const store = () => world.store();
    // Описания видов — по коду; кэш живёт, пока реестр отдаёт тот же список (put описания — новый список)
    let kindList = null, kindMap = new Map();
    function kindsNow() {
      const list = world.kinds();
      if (list !== kindList || list.length !== kindMap.size) {
        kindList = list;
        kindMap = new Map(list.map((k) => [k.kind, k]));
        hookFns.clear();
      }
      return kindMap;
    }
    // Есть ли у хуков профилей вида функция name: кэш на тот же список видов (hooksOf не зовётся на каждое событие)
    const hookFns = new Map();
    const hasHook = (kind, name) => {
      kindsNow();
      const k = `${kind}\n${name}`;
      if (!hookFns.has(k)) hookFns.set(k, hooksOf(kind).some((h) => typeof h[name] === "function"));
      return hookFns.get(k);
    };
    const kindOf = (code) => kindsNow().get(code) || null;
    const evDesc = (code, ev) => ((kindOf(code) || {}).events || []).find((e) => e.id === ev) || null;
    const actDesc = (code, id) => ((kindOf(code) || {}).actions || []).find((a) => a.id === id && a.ruleAction) || null;
    const implementers = (list) => [...kindsNow().values()].filter((k) => (k.implements || []).some((p) => list.includes(p))).map((k) => k.kind);
    // Виды объектов правил: у вида есть события или действия правил
    const ruleKinds = () => [...kindsNow().values()].filter((k) => (k.events || []).length || (k.actions || []).some((a) => a.ruleAction)).map((k) => k.kind);
    // Виды события триггера: названные (kinds или implements), у которых это событие есть; не названы — все виды с этим событием
    function trigKinds(t) {
      const named = t.kinds ? t.kinds : t.implements ? implementers(t.implements) : [...kindsNow().keys()];
      return named.filter((k) => { const e = evDesc(k, t.event); return !!e && e.rule !== false; }); // rule:false — не триггер правила
    }
    const ends = (t) => trigKinds(t).some((k) => evDesc(k, t.event).ends);
    // Виды действия на объекте: у кого действие правила с этим кодом
    const actKinds = (a) => (isUnitAction(a) ? [...kindsNow().keys()].filter((k) => !!actDesc(k, a.action)) : []);
    // Каталог правил: справочник системы, хуки профилей вида, действия и проверки профилей — из world (чего нет — пусто)
    const ref = () => (world.reference && world.reference()) || {};
    const hooksOf = (kind) => (world.hooks && world.hooks(kind)) || [];
    const sysAction = (a) => [...ACTIONS, ...((world.ruleActions && world.ruleActions()) || [])].find((k) => k.source === a.source && k.action === a.action) || null;
    // Условие: механизма или из каталога системы (ruleConditions: implements, target); незнакомое — без цели
    const condKind = (c) => CONDITIONS.find((k) => k.kind === c.kind) || (ref().ruleConditions || []).find((k) => k.kind === c.kind) || { kind: c.kind };
    const condKinds = (c) => (condKind(c).implements ? implementers(condKind(c).implements) : ruleKinds());
    // Проверка шага check: только каталог системы (ruleChecks)
    const checksKnown = () => ref().ruleChecks || [];
    const checkDesc = (c) => checksKnown().find((k) => k.what === c.what) || null;
    // Виды шага check: по implements проверки, нет его — любой объект правил
    const checkKinds = (c) => ((checkDesc(c) || {}).implements ? implementers(checkDesc(c).implements) : ruleKinds());
    // Ответ хуков профилей объекта n (запись движка): первый ответ не undefined; никто не ответил — undefined
    const hctx = { get units() { return store(); } };
    function hookSays(name, code, n, x) {
      for (const h of hooksOf(n.type)) {
        if (typeof h[name] !== "function") continue;
        const v = h[name](code, n, x, hctx);
        if (v !== undefined) return v;
      }
      return undefined;
    }

    // Запись объекта для движка: свойства и наблюдаемое состояние — полями, как в записи устройства
    function recOf(u) {
      if (!u) return null;
      const st = u.status || {};
      return Object.assign({}, u.properties || {}, st.observed || {}, { id: u.uid, type: u.kind, parentId: u.parentId || null, domainId: u.domainId || null, name: u.name },
        st.link ? { online: st.link !== "offline" } : {});
    }
    const devById = (id) => (id ? recOf(store().get(id)) : null);
    const unitIs = (id, kind) => { const u = id ? store().get(id) : null; return !!u && u.kind === kind; };
    // Цепочка «объект → родители»; у исполнителя уведомлений (svc) — ещё и сервер, на котором он живёт: связь теряется, если
    // без связи кто-то из них
    function ancestors(n, svc) {
      const out = [n];
      let x = n;
      while (x.parentId) {
        const p = devById(x.parentId);
        if (!p) break;
        out.push(p);
        x = p;
      }
      if (svc && x.serverId && unitIs(x.serverId, "server")) out.push(Object.assign({ kind: "server" }, devById(x.serverId)));
      return out;
    }
    // Область целиком (у области нет раскладки в ruleTargets.areaLayouts): всё под объектом — дочерние, объекты в папке,
    // объекты со ссылкой на него — и так вглубь. Предела нет: правило доходит до каждого объекта области
    function underAll(uid) {
      const out = [], queue = [uid], seen = new Set([uid]);
      while (queue.length) {
        const at = queue.shift();
        for (const u of [...store().byParent(at), ...store().byFolder(at), ...(store().byRef ? store().byRef(at) : [])]) {
          if (seen.has(u.uid)) continue;
          seen.add(u.uid);
          out.push(u);
          queue.push(u.uid);
        }
      }
      return out;
    }
    // Объекты видов kinds в области {area, uid}: раскладка из ruleTargets.areaLayouts — вся ветка узла uid в ней (как
    // /tree/children вглубь); нет раскладки — область целиком. Предела (limits.selectMax) у области нет: обходится вся ветка,
    // вид отбирается на обходе, запись движка строится только для подошедших
    function areaDevs(area, uid, kinds) {
      const lay = ((ref().ruleTargets || {}).areaLayouts || {})[area];
      const got = (lay && world.layoutDescendants ? world.layoutDescendants(lay, uid, Infinity) : null) || underAll(uid);
      const ok = new Set(kinds);
      return got.filter((u) => ok.has(u.kind)).map(recOf);
    }
    // Цель → строки-элементы, как их сортирует интерфейс: объект — uid, область — вид:uid, удалённое — gone:имя
    const toks = (t) => (t ? [...t.include.map((x) => (x.area ? `${x.area}:${x.uid}` : x.uid)), ...t.gone.map((g) => "gone:" + g)].sort() : []);
    // Область — элемент «код:uid» (gone:имя — удалённое, не область)
    const isArea = (tok) => /^[a-z][A-Za-z0-9_.-]*:/.test(tok || "") && !String(tok).startsWith("gone:");
    const isGroup = (t) => !!t && (t.include.length + t.gone.length > 1 || t.exclude.length > 0 || t.include.some((x) => !!x.area));
    function tokNodes(tok, kinds) {
      const i = tok.indexOf(":"), k = i < 0 ? "" : tok.slice(0, i), v = tok.slice(i + 1);
      const all = () => kinds.flatMap((kind) => store().byKind(kind)).map(recOf);
      if (k === "gone" || !tok) return [];
      const lay = ((ref().ruleTargets || {}).areaLayouts || {})[k];
      if (k === "domain" && !lay) return all().filter((n) => n.domainId === v);
      if (k) return areaDevs(k, v, kinds);
      const n = devById(tok);
      return n ? [n] : [];
    }
    // code — событие или действие правила: вид, чей хук профиля ruleSingle(code, вид) скажет true, область не раскрывает — объект
    // такого вида цель только по uid (профиль vms.acs/1 1.5: система СКУД для unit; прежние правила его назвать не могли, их
    // области — как до 1.5). Исключение — триггер, чьи kinds (named) состоят только из таких видов (kinds: ["acfa"]): он просит
    // именно их. kinds вперемешку с другими видами (консоль сливает виды с одним событием) область не раскрывают
    const singleKind = (k, code) => hasHook(k, "ruleSingle") && hooksOf(k).some((h) => typeof h.ruleSingle === "function" && h.ruleSingle(code, k) === true);
    const groupKinds = (kinds, code, named) => {
      if (code == null) return kinds;
      const only = !!named && named.length > 0 && named.every((k) => singleKind(k, code));
      return kinds.filter((k) => (only && named.includes(k)) || !singleKind(k, code));
    };
    function nodes(t, kinds, code, named) {
      if (!t) return [];
      kinds = groupKinds(kinds || ruleKinds(), code, named);
      const no = new Set(t.exclude), out = new Map();
      toks(t).forEach((x) => tokNodes(x, kinds).forEach((n) => { if (!no.has(n.id)) out.set(n.id, n); }));
      return [...out.values()];
    }
    function tokBroken(tok) {
      if (tok.startsWith("gone:")) return true;
      const i = tok.indexOf(":");
      // Код области — вид узла; вида с таким кодом нет — семейство видов: область archive — хранилище любого вида archive.*
      // (прототип 149: события томов хранилища целиком). Вид с кодом области есть (folder, server, domain) — только он, как раньше:
      // {area: domain, uid: <domain.shared>} по-прежнему битая цель
      if (i > 0) {
        const area = tok.slice(0, i), u = store().get(tok.slice(i + 1));
        return !(u && (u.kind === area || (!kindsNow().get(area) && String(u.kind).startsWith(area + "."))));
      }
      return !store().get(tok);
    }
    const brokenToks = (t) => toks(t).filter(tokBroken);
    const broken = (t) => brokenToks(t).length > 0;
    const single = (t) => (t && !t.fromEvent && !isGroup(t) && t.include.length === 1 ? devById(t.include[0].uid) : null);
    // Цель-объект слышит событие и от объектов под ним, если так скажет хук профиля цели ruleCovers (профиль vms.acs/1 1.5, пункт
    // F265: система СКУД — событие unit своих единиц). Нет события или хук молчит — только сам объект, как раньше
    const coversBelow = (one, id, kinds, event) => !!event && hasHook(one.type, "ruleCovers") && hookSays("ruleCovers", event, one, { id, kinds }) === true;
    const covers = (t, id, kinds, event, named) => {
      if (!t || !id) return false;
      const one = single(t);
      return one ? one.id === id || coversBelow(one, id, kinds, event) : isGroup(t) && nodes(t, kinds, event, named).some((n) => n.id === id);
    };
    // Объект, от которого пришло событие tk: из области — по номеру запуска
    function eventDevices(tk, i) {
      if (isGroup(tk.target)) {
        const ns = nodes(tk.target, trigKinds(tk), tk.event, tk.kinds);
        return ns.length ? [ns[(i || 0) % ns.length]] : [];
      }
      return [single(tk.target)].filter(Boolean);
    }
    // Цель «объект из события» — сами объекты src или, с eventRef (с 0.101.0), объект, на который ссылается их свойство: первый uid
    // списка. Имени нет в reference.ruleTargets.eventRefs или вид объекта не из kinds — такого объекта нет; один объект — один раз.
    // r — правило запуска: объект чужого домена, прямую цель на который оно бы не приняло, не подходит (foreign)
    const eventRefs = () => (ref().ruleTargets || {}).eventRefs || [];
    function fromEventNodes(t, src, kinds, r) {
      const from = (src || []).map(devById).filter(Boolean), fit = (n) => !!n && kinds.includes(n.type);
      if (!t.eventRef) return from.filter(fit);
      if (!eventRefs().includes(t.eventRef)) return [];
      const ids = from.map((n) => [].concat((store().get(n.id).properties || {})[t.eventRef])[0]);
      return [...new Set(ids)].map(devById).filter((n) => fit(n) && !(r && foreign(r, n)));
    }
    // Чью ссылку eventRef назвать в отказе: первый объект события, у вида которого есть это свойство; нет такого — первый объект
    function refOwner(t, src) {
      const from = (src || []).map(devById).filter(Boolean);
      return from.find((n) => t.eventRef in (((kindOf(n.type) || {}).schema || {}).properties || {})) || from[0] || null;
    }
    // Виды объектов, на которые ссылается свойство name вида code (x-ref свойства или элементов списка)
    function refKinds(code, name) {
      const sc = (((kindOf(code) || {}).schema || {}).properties || {})[name] || {}, x = sc["x-ref"] || (sc.items || {})["x-ref"];
      return x ? [...(x.kinds || []), ...implementers(x.implements || [])] : [];
    }
    // Почему объект не выполнит действие: без связи (он или родитель), выключен, выключен правилом
    function devDown(n, keepOff, at, past, svc) {
      for (const x of ancestors(n, svc)) if (x.online === false && !(x.kind === "server" && x.allocated === false)) return msg("device.offline", { deviceId: x.id });
      if (keepOff) return null;
      const off = !!n.disabledByRuleId;
      // История набора: объект выключен правилом с disabledByRuleAt — раньше этого времени суток он работал
      if (off && past && n.disabledByRuleAt && clock(wall(at)) < clock(wall(Date.parse(n.disabledByRuleAt)))) return null;
      if (off) return msg("device.ruleOff", { deviceId: n.id, ruleId: n.disabledByRuleId });
      return n.enabled === false ? msg("device.disabled", { deviceId: n.id }) : null;
    }
    // Есть ли что проверять: у камеры есть запись, если названо хранилище — в нём
    const hasRecord = (n, archive) => (archive ? [n.archiveId, ...(n.extraArchives || []).map((x) => x.archiveId)].includes(archive) : !!n.archiveId || !!(n.extraArchives || []).length);
    const paramsOf = (a) => (isUnitAction(a) ? a.params || {} : a);

    /* ===== Права ===== */

    // Уровни класса cls: у вида — основной класс (access) и дополнительные (access.also); класс без описания у вида —
    // по любому виду, который его объявил; вид без класса — свой код, view < edit < admin
    function classLevels(code, cls) {
      const k = kindOf(code) || {};
      const own = [k.access, ...((k.access || {}).also || [])].filter(Boolean).find((x) => x.class === cls);
      if (own) return own.levels;
      if (!k.access && cls === code) return LEVELS_DEFAULT;
      for (const x of kindsNow().values()) {
        const hit = [x.access, ...((x.access || {}).also || [])].filter(Boolean).find((y) => y.class === cls);
        if (hit) return hit.levels;
      }
      return null;
    }
    const primaryClass = (code) => (((kindOf(code) || {}).access || {}).class) || code;
    // Право на объект вида code для события или действия: {cls, level} или null — не судится
    function rightOf(desc, code) {
      if (!desc || !desc.right || !desc.right.level) return null;
      return { cls: desc.right.class || primaryClass(code), level: desc.right.level, kind: code };
    }
    const roleById = (id) => world.roles().find((x) => x.id === id) || null;
    const enough = (levels, need) => (v) => !!v && !!levels && levels.indexOf(v) >= levels.indexOf(need) && levels.indexOf(need) >= 0;
    // Права роли на объект: запись самого объекта, папки над ним, домен, умолчание роли (kindAccess). Встроенная «Администратор» — всё
    function roleAllows(id, n, right) {
      const role = roleById(id);
      if (!role) return false;
      if (role.global.unr || !right) return true;
      const ok = enough(classLevels(n.type, right.cls), right.level), cls = right.cls;
      const own = (role.objectAccess[n.id] || {})[cls];
      if (own) return ok(own);
      const u = store().get(n.id);
      const inFolders = ((u && u.folders) || []).map((fid) => store().get(fid)).filter(Boolean).flatMap(folderChain).map((f) => (role.folderAccess[f.uid] || {})[cls]).filter(Boolean);
      if (inFolders.length) return inFolders.some(ok);
      return ok((role.folderAccess[n.domainId] || {})[cls] || (role.kindAccess || {})[cls]);
    }
    function folderChain(f) {
      const out = [];
      for (let x = f; x && x.kind === "folder"; x = x.parentId ? store().get(x.parentId) : null) out.push(x);
      return out;
    }
    // Права роли на область: папка и домен — своя запись или умолчание роли; сервер, хранилище и другие области — только умолчание
    function roleAllowsArea(id, x, right) {
      const role = roleById(id);
      if (!role) return false;
      if (role.global.unr || !right) return true;
      const own = x.area === "folder" || x.area === "domain" ? (role.folderAccess[x.uid] || {})[right.cls] : null;
      return enough(classLevels(right.kind, right.cls), right.level)(own || (role.kindAccess || {})[right.cls]);
    }
    // Права, которые нужны на элемент цели: по видам события или действия (у объекта — его вид, у области — все виды)
    const eventRights = (t) => trigKinds(t).map((k) => rightOf(evDesc(k, t.event), k));
    // Право действия в правиле: ruleRight описания, если у шага правила оно своё (команда реле: в правиле — уровень реле), иначе right
    const ruleDesc = (d) => (d && d.ruleRight ? Object.assign({}, d, { right: d.ruleRight }) : d);
    const actionRights = (a) => actKinds(a).map((k) => rightOf(ruleDesc(actDesc(k, a.action)), k));
    // Объекты, события которых запускают правило: названные по uid и те, что цель слышит под собой (covers). Область не раскрывается:
    // её, как и область шага, судит areaRight
    function eventSources(r) {
      return [...new Set(r.triggers.filter((t) => t.target).flatMap((t) => {
        const kinds = trigKinds(t), one = single(t.target);
        if (!one) return nodes(Object.assign({}, t.target, { include: t.target.include.filter((x) => !x.area) }), kinds, t.event, t.kinds).map((n) => n.id);
        return [one.id, ...(hasHook(one.type, "ruleCovers") ? kinds.flatMap((k) => store().byKind(k)).map((u) => u.uid).filter((id) => coversBelow(one, id, kinds, t.event)) : [])];
      }))];
    }
    // Что правило называет: элементы include событий, шагов и ожидаемых событий — с правами по их видам. Условия и exclude — нет.
    // Цель eventRef называет объекты, на которые объекты событий ссылаются сейчас: иначе право на них обходила бы ссылка
    function named(r) {
      const out = [], add = (t, rights) => t && t.include.forEach((x) => out.push({ x, rights }));
      r.triggers.forEach((t) => add(t.target, eventRights(t)));
      items(r).forEach(({ it }) => {
        if (isUnitAction(it)) add(it.target, actionRights(it));
        if (isUnitAction(it) && it.target && it.target.fromEvent && it.target.eventRef)
          fromEventNodes(it.target, eventSources(r), actKinds(it)).forEach((n) => out.push({ x: { uid: n.id }, rights: actionRights(it) }));
        stepEvents(it).forEach((e) => add(e.target, eventRights(e)));
      });
      return out;
    }
    // Первое, на что ни у одной из ролей нет права, или null: элемент цели {uid} или {area, uid}. Область судится одним правом
    // справочника (ref.ruleTargets.areaRight), какими бы ни были события и действия; нет его — не судится
    function forbidden(r, roleIds, ref) {
      const ar = ((ref || {}).ruleTargets || {}).areaRight, area = ar && ar.class ? { cls: ar.class, level: ar.level, kind: null } : null;
      const bad = named(r).find(({ x, rights }) => {
        if (x.area) return !!area && !roleIds.some((id) => roleAllowsArea(id, x, area));
        const n = devById(x.uid);
        if (!n) return false;
        const rt = rights.find((y) => y && y.kind === n.type) || null;
        return !roleIds.some((id) => roleAllows(id, n, rt));
      });
      return bad ? bad.x : null;
    }
    // Право шага на объекте n: по описанию действия его вида
    const stepRight = (a, n) => rightOf(ruleDesc(actDesc(n.type, a.action)), n.type);

    /* ===== Домены правила ===== */

    // Домены целей: события, условия, шаги. Домен контракта — кластер правила (ADR-0111 пп. 8, 10)
    function domainsOf(r) {
      const out = new Set(), one = (x) => {
        if (x.area === "domain") return out.add(x.uid);
        const u = store().get(x.uid);
        if (u && u.domainId) out.add(u.domainId);
      };
      const add = (t) => t && t.include.forEach(one);
      r.triggers.forEach((t) => add(t.target));
      r.conditions.forEach((c) => add(c.target));
      items(r).forEach(({ it }) => {
        add(it.target);
        stepEvents(it).forEach((e) => add(e.target));
      });
      return [...out];
    }
    // Шаг, которого правило с целями из нескольких доменов не исполняет, или null. more — домен ещё одной цели
    function crossDomain(r, ref, more) {
      if (!ref.ruleCrossDomainActions || new Set(domainsOf(r).concat(more || [])).size < 2) return null;
      const bad = items(r).find(({ it }) => !ref.ruleCrossDomainActions.includes(it.action));
      return bad ? msg("rule.crossDomain", { step: bad.it.action || bad.it.control }) : null;
    }

    // Объект, который нашла ссылка eventRef, — из домена, которого в правиле нет, и прямая цель на него была бы отказом rule.crossDomain
    const foreign = (r, n) => !!n.domainId && !domainsOf(r).includes(n.domainId) && !!crossDomain(r, ref(), n.domainId);

    /* ===== Проверка правила ===== */

    const ruleById = (id) => world.rules().find((r) => r.id === id) || null;
    const hasEnds = (r) => r.triggers.some(ends);
    // Пишет ли правило в журнал (journal.write) — само или через правила, которые запускает
    const writes = (r, seen = new Set()) => !seen.has(r.id) && !!seen.add(r.id) && items(r).some(({ it }) =>
      it.source === "journal" || (it.action === "runrule" && !!ruleById(it.ruleId) && writes(ruleById(it.ruleId), seen)));
    function items(r) {
      const out = [];
      const walk = (list, pre) => list.forEach((a, i) => {
        const path = [...pre, i];
        out.push({ it: a, path });
        branchesOf(a).forEach((b) => walk(branchOf(a, b), [...path, b]));
      });
      walk(r.steps, []);
      return out;
    }
    // Коды проверок шагов check, в чьих ветках лежит шаг по пути path (items: [i, ветка, j, …])
    function checksAbove(r, path) {
      const out = [];
      let list = r.steps;
      for (let k = 0; k + 1 < path.length; k += 2) {
        const st = list[path[k]];
        if (!st) break;
        if (st.control === "check" && (path[k + 1] === "yes" || path[k + 1] === "no")) out.push(st.what);
        list = branchOf(st, path[k + 1]);
      }
      return out;
    }
    // Сколько циклов охватывает шаг по пути path: только тело цикла (steps), ветка onExhausted — уже вне его
    function loopsAbove(r, path) {
      let n = 0, list = r.steps;
      for (let k = 0; k + 1 < path.length; k += 2) {
        const st = list[path[k]];
        if (!st) break;
        if (st.control === "loop" && path[k + 1] === "steps") n++;
        list = branchOf(st, path[k + 1]);
      }
      return n;
    }
    // Шаг задачи (профиль core.step/1) по uid или null
    const stepUnit = (id) => {
      const u = id ? store().get(id) : null;
      return u && implementers(["core.step/1"]).includes(u.kind) ? u : null;
    };
    // Исходы, которые объявил шаг; не объявил — все четыре
    const outcomesOf = (u) => { const l = ((u && u.properties) || {}).outcomes; return Array.isArray(l) && l.length ? l : WORK_OUTCOMES; };
    // Способы запуска правила, в которых система исполняет runWork (reference.ruleControls[].starts); не объявлены — только work
    const workStarts = () => (((world.reference() || {}).ruleControls || []).find((k) => k.control === "runWork") || {}).starts || ["work"];
    const depthMax = () => ((world.reference() || {}).limits || {}).ruleDepth || RULE_DEPTH;
    // Переменные шаблона — каталог системы reference.templateVars (с 0.45.0, пункт DX1); нет каталога — имена не проверяются (с 0.68.0).
    // У даты формат в имени: {dateTime@%Y-%m-%d@} — имя до «@»
    // С 0.64.0 переменная с checks есть только в ветках yes и no шага check с этой проверкой: chk — коды проверок над шагом
    const tplKnown = (chk) => new Set(TPL_VARS.concat((((world.reference() || {}).templateVars) || []).filter((v) => !v.checks || v.checks.some((w) => (chk || []).includes(w))).map((v) => v.name)));
    const tplUnknown = (s, chk) => {
      if (!(world.reference() || {}).templateVars) return [];
      const known = tplKnown(chk);
      return [...String(s || "").matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]).filter((k) => !known.has(k.split("@")[0]));
    };
    // Действие на объекте сверяется с описанием его вида: у объекта цели — его вид, иначе — первый вид, где действие есть
    function descOf(a) {
      const one = single(a.target);
      if (one && actDesc(one.type, a.action)) return actDesc(one.type, a.action);
      const k = actKinds(a)[0];
      return k ? actDesc(k, a.action) : null;
    }
    // Схема параметров действия: обязательные (required и ветки if/then/else), числа в пределах (minimum, maximum), шаблоны (x-template)
    const propsOf = (d) => ((d && d.params) || {}).properties || {};
    // Условие if (подмножество, как у play динамика): properties с const или enum и required — поле задано. Вложенных if и allOf
    // у команд для правил нет, и здесь их не читают
    const fitsIf = (c, p) => (c.required || []).every((f) => p[f] != null && p[f] !== "") &&
      Object.entries(c.properties || {}).every(([f, s]) => p[f] == null || ((!("const" in s) || p[f] === s.const) && (!s.enum || s.enum.includes(p[f]))));
    const requiredOf = (sc, p) => (sc.required || []).concat(sc.if ? ((fitsIf(sc.if, p) ? sc.then : sc.else) || {}).required || [] : []);
    function paramIssue(a, d) {
      const p = paramsOf(a), props = propsOf(d);
      const miss = requiredOf((d && d.params) || {}, p).find((f) => !String(p[f] ?? "").trim());
      if (miss) return msg("action.field", { action: a.action, field: miss });
      const out = Object.keys(props).find((f) => typeof p[f] === "number" && ((props[f].minimum != null && p[f] < props[f].minimum) || (props[f].maximum != null && p[f] > props[f].maximum)));
      return out ? msg("action.field", { action: a.action, field: out }) : null;
    }
    const tplOf = (a, d) => (isUnitAction(a) ? Object.keys(propsOf(d)).filter((f) => propsOf(d)[f]["x-template"]) : (sysAction(a) || {}).tpl || []);
    // Действие с целью «объект из события»: среди событий правила есть событие объекта, на котором действие есть; с eventRef —
    // событие объекта, у вида которого есть ссылка на такой объект
    const srcOk = (r, kinds, eventRef) => r.triggers.some((t) => trigKinds(t).some((x) => (eventRef ? refKinds(x, eventRef) : [x]).some((y) => kinds.includes(y))));
    // Ошибка цели «объект из события» у шага: who — action или control, params — чей шаг
    const srcIssue = (r, t, kinds, who, params) => (!t.fromEvent || srcOk(r, kinds, t.eventRef) ? null
      : t.eventRef ? msg(`${who}.noEventRef`, Object.assign({}, params, { eventRef: t.eventRef })) : msg(`${who}.noEventDevice`, params));
    const roleOk = (id) => world.roles().some((x) => x.id === id);
    // Первая ошибка правила кодом (те же проверки, что подсказка в интерфейсе) или null
    function issue(r) {
      if (r.start === "event") {
        if (!r.triggers.length) return msg("rule.noTrigger");
        const any = r.whenLogic === "any";
        if (r.triggers.length > 1 && !any && !r.windowSec) return msg("rule.noWindow");
        if ((r.triggers.length === 1 || any) && r.windowSec) return msg("rule.extraWindow");
        for (const t of r.triggers) {
          if (!t.target) return msg("trigger.noTarget", { event: t.event });
          if (isGroup(t.target) && !broken(t.target) && !nodes(t.target, trigKinds(t), t.event, t.kinds).length) return msg("trigger.areaEmpty", { event: t.event });
        }
      } else if (r.start === "schedule") {
        if (!r.runAt || !r.runAt.days.length || !/^\d\d:\d\d$/.test(r.runAt.time || "")) return msg("rule.noRunAt");
        if (r.runAt.randomShift && !r.runAt.everyMin && !r.runAt.everySec) return msg("rule.noEvery");
      }
      for (const c of r.conditions) {
        const k = condKind(c);
        if (c.kind === "mode" && !(c.modeIds || []).length) return msg("cond.noMode");
        if (c.kind === "time") {
          const s = schById(c.scheduleId);
          if (!s) return msg("cond.scheduleGone");
          if (schEmpty(s)) return msg("cond.scheduleEmpty", { scheduleId: s.id });
        }
        if (k.target) {
          if (!c.target) return msg("cond.noTarget", { kind: c.kind });
          if (isGroup(c.target) && !broken(c.target) && !nodes(c.target, condKinds(c)).length) return msg("cond.areaEmpty", { kind: c.kind });
        }
      }
      const all = items(r);
      if (!all.some((x) => x.it.action || x.it.control === "runWork")) return msg("rule.noAction");
      for (const { it: a, path } of all) {
        if ((path.length - 1) / 2 > depthMax()) return msg("rule.tooDeep", { max: depthMax() });
        if (a.control) {
          if (WORK_CONTROLS.includes(a.control)) {
            const w = workIssue(a, r, loopsAbove(r, path));
            if (w) return w;
            continue;
          }
          const p = controlIssue(a, r, checksAbove(r, path));
          if (p) return p;
          continue;
        }
        const unit = isUnitAction(a), kinds = actKinds(a), d = unit ? descOf(a) : null, p = paramsOf(a);
        if (unit && !a.target) return msg("action.noTarget", { action: a.action });
        // Конец записи (пункт B11): min — таймер, event — конец события-триггера, endEvent — событие из endEvents, minOrEvent —
        // что наступит раньше: таймер или событие конца (endEvents, без них — конец триггера). Таймеру нужны minutes
        if (a.action === "record" && !["event", "endEvent"].includes(p.duration) && !(p.minutes > 0)) return msg("action.field", { action: a.action, field: "minutes" });
        if (a.action === "record" && p.duration === "endEvent" && !(p.endEvents || []).length) return msg("action.field", { action: a.action, field: "endEvents" });
        // Экспорт (пункт D10): until schedule — нужно существующее расписание scheduleId, endEvent — события конца endEvents, как у записи.
        // Звук на устройстве (пункты D14, DX2): until time — нужны seconds, endEvent — endEvents, timeOrEvent (vms.talk/1 1.4) — оба
        // поля. Без until — как раньше. Звук с микрофона (пункт F283, vms.talk/1 1.5) сам не кончается: until file ему не годится
        if (unit && a.action === "export" && p.until === "schedule" && !schById(p.scheduleId)) return msg("action.field", { action: a.action, field: "scheduleId" });
        if (unit && ["export", "play"].includes(a.action) && ["endEvent", "timeOrEvent"].includes(p.until) && !(p.endEvents || []).length) return msg("action.field", { action: a.action, field: "endEvents" });
        if (unit && a.action === "play" && ["time", "timeOrEvent"].includes(p.until) && !(p.seconds > 0)) return msg("action.field", { action: a.action, field: "seconds" });
        if (unit && a.action === "play" && p.source === "mic" && p.micId && (p.until || "file") === "file") return msg("action.field", { action: a.action, field: "until" });
        if (a.action === "scan" && (p.beforeSec ?? 60) === 0 && (p.afterSec ?? 60) === 0) return msg("action.scanWindow");
        if (unit) {
          const why = paramIssue(a, d);
          if (why) return why;
        } else {
          const miss = ((sysAction(a) || {}).fields || []).find((f) => !String(a[f] ?? "").trim());
          if (miss) return msg("action.field", { action: a.action, field: miss });
        }
        if (unit && isGroup(a.target) && !broken(a.target) && !nodes(a.target, kinds, a.action).length) return msg("action.areaEmpty", { action: a.action });
        const src = unit ? srcIssue(r, a.target, kinds, "action", { action: a.action }) : null;
        if (src) return src;
        if (!unit && (sysAction(a) || {}).via && !notifier(sysAction(a).via, a.notifier)) return msg("action.noNotifier", { action: a.action });
        if (a.action === "record" && p.duration === "event" && !hasEnds(r)) return msg("action.recordNoEnd");
        if (a.action === "runrule") {
          if (a.ruleId === r.id) return msg("chain.self");
          const t = ruleById(a.ruleId);
          if (!t) return msg("chain.ruleGone");
          if (t.start === "work") return msg("chain.work", { ruleId: t.id });
          if (t.allowChain === false) return msg("chain.forbidden", { ruleId: t.id });
        }
        const chk = checksAbove(r, path);
        for (const f of tplOf(a, d)) {
          const u = tplUnknown(p[f], chk)[0];
          if (u) return msg("action.unknownVar", { action: a.action, name: u });
        }
      }
      if (r.ratePerMinute < 1 || r.ratePerMinute > 600) return msg("rule.rate");
      const gone = [r.triggers, r.conditions, all.map((x) => x.it), all.flatMap((x) => stepEvents(x.it))].flat().some((x) => x && x.target && broken(x.target));
      return gone ? msg("rule.targetGone") : null;
    }
    // Значение параметра по schema поля каталога (подмножество): type, enum, format uuid, x-ref — объект есть и его вид подходит
    function paramOk(sc, v) {
      if (!sc) return true;
      const t = sc.type;
      if (t === "string" && typeof v !== "string") return false;
      if (t === "integer" && !Number.isInteger(v)) return false;
      if (t === "number" && typeof v !== "number") return false;
      if (t === "boolean" && typeof v !== "boolean") return false;
      if (Array.isArray(sc.enum) && !sc.enum.includes(v)) return false;
      if (sc.format === "uuid" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v))) return false;
      const x = sc["x-ref"];
      if (x) {
        const u = store().get(v);
        if (!u) return false;
        // Селектор x-ref — «код вида в kinds или профиль из implements», как в server.js
        const ks = x.kinds || [], im = x.implements || [];
        if ((ks.length || im.length) && !ks.includes(u.kind) && !implementers(im).includes(u.kind)) return false;
      }
      return true;
    }
    // runWork обычного правила — если система назвала его запуск в starts: работы такое правило не ждёт, веток у шага нет.
    // Шаги сценария задачи (с 0.85.0): остальные — только у start: work. Цикл в цикле не бывает: RuleFire называет один раунд
    function workIssue(c, r, loops) {
      const plain = r.start !== "work";
      if (plain && !(c.control === "runWork" && workStarts().includes(r.start))) return msg("control.workOnly", { control: c.control });
      if (c.control === "continue" || c.control === "break") return loops ? null : msg("control.outsideLoop", { control: c.control });
      if (c.control === "loop") {
        if (loops) return msg("loop.nested");
        if (!(c.maxRounds >= 1 && c.maxRounds <= LOOP_MAX)) return msg("loop.rounds", { max: LOOP_MAX });
        return (c.steps || []).length ? null : msg("loop.empty");
      }
      const u = stepUnit(c.kind);
      if (!u) return msg("control.noWork", { control: c.control });
      if (plain && c.on) return msg("control.noWait", { control: c.control });
      const stray = Object.keys(c.on || {}).find((b) => !outcomesOf(u).includes(b));
      if (stray) return msg("control.on", { control: c.control, outcome: stray });
      if (c.timeoutSec != null && !(c.timeoutSec >= 1 && c.timeoutSec <= WORK_SEC_MAX)) return msg("control.sec", { control: c.control });
      const bad = workParamBad((u.properties || {}).paramsSchema, c.params);
      return bad ? msg("control.params", { control: c.control, field: bad }) : null;
    }
    // Первый параметр не по paramsSchema задачи или шага (плоский объект: обязательные, тип, enum, пределы) или null.
    // Схемы нет — параметров нет
    function workParamBad(schema, params) {
      const pr = (schema || {}).properties || {}, v = params || {}, empty = (x) => x == null || x === "";
      const list = (sc, x) => sc.type === "array" ? Array.isArray(x) && x.every((y) => paramOk(sc.items, y)) : paramOk(sc, x);
      const extra = Object.keys(v).find((k) => !pr[k]);
      if (extra) return extra;
      return ((schema || {}).required || []).find((k) => empty(v[k])) ||
        Object.keys(pr).find((k) => !empty(v[k]) && (!list(pr[k], v[k]) || v[k] < pr[k].minimum || v[k] > pr[k].maximum)) || null;
    }
    function controlIssue(c, r, chk) {
      // Без ограничения времени (noLimit, с 0.111.0) срок не действует, и судить его незачем
      const sec = (x) => x.noLimit === true || (x.sec >= 1 && x.sec <= 3600);
      if (c.control === "wait" || c.control === "after") return sec(c) ? null : msg("control.sec", { control: c.control });
      if (c.control === "abort") return null;
      if (c.control === "check") {
        if (!checkDesc(c)) return msg("control.noWhat", { control: c.control });
        if (!c.target) return msg("control.noTarget", { control: c.control });
        const kinds = checkKinds(c);
        const src = srcIssue(r, c.target, kinds, "control", { control: c.control });
        if (src) return src;
        if (isGroup(c.target) && !broken(c.target) && !nodes(c.target, kinds).length) return msg("control.areaEmpty", { control: c.control });
        // Глубина depthSec нужна проверке, у которой в каталоге depth: true (у VMS — record, safe)
        if ((checkDesc(c) || {}).depth && !(c.depthSec >= 1 && c.depthSec <= 86400)) return msg("control.depth", { control: c.control });
        // Параметры проверки (с 0.64.0) — по fields строки каталога: обязательное пустое или значение не по schema — control.params.
        // Необъявленный параметр — забота каталога (control.paramNotDeclared)
        const pv = c.params || {}, empty = (v) => v == null || v === "";
        const pf = ((checkDesc(c) || {}).fields || []).find((f) => (empty(pv[f.id]) ? !f.optional : !paramOk(f.schema, pv[f.id])));
        if (pf) return msg("control.params", { control: c.control, field: pf.id });
        return null;
      }
      if (c.control === "waitEvent") {
        for (const e of stepEvents(c)) {
          if (!e.target) return msg("control.noTarget", { control: c.control });
          if (isGroup(e.target) && !broken(e.target) && !nodes(e.target, trigKinds(e), e.event, e.kinds).length) return msg("control.areaEmpty", { control: c.control });
        }
        return sec(c) ? null : msg("control.sec", { control: c.control });
      }
      if (c.control === "ask") {
        if (!String(c.text || "").trim()) return msg("control.noText");
        const u = tplUnknown(c.text, chk)[0];
        if (u) return msg("control.unknownVar", { name: u });
        if (!roleOk(c.roleId)) return msg("control.noRole", { control: c.control });
        return sec(c) ? null : msg("control.sec", { control: c.control });
      }
      const l = c.levels || [];
      if (!l.length) return msg("escalate.noLevels");
      if (l.length > RULE_ESC_MAX) return msg("escalate.tooMany", { max: RULE_ESC_MAX });
      if (l.some((x) => !roleOk(x.roleId))) return msg("control.noRole", { control: c.control });
      if (l.slice(0, -1).some((x) => !(x.waitMin >= 1 && x.waitMin <= 120)) || !(l[l.length - 1].waitMin >= 0 && l[l.length - 1].waitMin <= 120)) return msg("escalate.wait");
      if (c.stop === "reset" && !hasEnds(r)) return msg("escalate.resetNoEnd");
      return null;
    }
    // Исполнитель уведомлений: первый объект вида via; с 0.45.0 (пункт D17) шаг может назвать его сам (a.notifier) — объект этого вида
    const notifier = (via, id) => {
      if (!id) return recOf(store().byKind(via || "email")[0]);
      const u = store().get(id);
      return u && u.kind === (via || "email") ? recOf(u) : null;
    };

    /* ===== Каталог: что объявила система ===== */

    // Поля действия без объекта — только из справочника (reference.ruleActions[].fields): с 0.54.0 вариант «действие системы»
    // в RuleAction открыт, и каталог — единственный перечень полей. Поле не из fields этого действия — action.fieldNotDeclared.
    // Пустое значение (null, "") поле не задаёт: его не судят
    const SYS_KEYS = ["source", "action"];
    // Правило вне каталога: { field — раздел, issue } или null. ref — справочник системы; события и действия объектов —
    // описания видов
    function undeclared(r, ref) {
      const bad = (field, code, params) => ({ field, issue: msg(code, params) });
      const targetBad = (t, field) => {
        const on = ref.ruleTargets;
        // Объект по ссылке объекта из события (с 0.101.0) — только по имени из каталога eventRefs
        if (t && t.eventRef && !((on || {}).eventRefs || []).includes(t.eventRef)) return bad(field, "target.notDeclared", { eventRef: t.eventRef });
        if (!t || !on) return null;
        const x = t.include.find((i) => i.area && !on.areas.includes(i.area));
        if (x) return bad(field, "target.notDeclared", { area: x.area });
        return t.fromEvent && !on.fromEvent ? bad(field, "target.notDeclared", { fromEvent: true }) : null;
      };
      const eventBad = (t, field) => {
        // Диапазон {min, max} в match (с 0.45.0) — по признаку matchRange в reference.ruleFeatures (с 0.58.0)
        if (Object.values(t.match || {}).some(isRange) && !(ref.ruleFeatures || []).includes("matchRange")) return bad(field, "rule.featureNotDeclared", { feature: "matchRange" });
        // «Вне диапазона» {min, max, outside: true} (с 0.71.0) — по признаку matchOutside; outside: false — обычный диапазон,
        // признак не нужен (с 0.74.0, запрос владельца 212034Z)
        if (Object.values(t.match || {}).some((v) => isRange(v) && v.outside === true) && !(ref.ruleFeatures || []).includes("matchOutside")) return bad(field, "rule.featureNotDeclared", { feature: "matchOutside" });
        // «Содержит» {contains: ["<слово>", …]} (с 0.73.0, список — с 0.75.0) — по признаку matchText
        if (Object.values(t.match || {}).some(isContains) && !(ref.ruleFeatures || []).includes("matchText")) return bad(field, "rule.featureNotDeclared", { feature: "matchText" });
        if (t.source !== "unit") return (ref.ruleTriggers || TRIGGERS).some((k) => k.source === t.source && k.kind === t.kind) ? targetBad(t.target, field) : bad(field, "trigger.notDeclared", { source: t.source });
        const named = t.kinds || [];
        const stray = named.find((k) => !evDesc(k, t.event));
        if (stray || !trigKinds(t).length) return bad(field, "trigger.notDeclared", Object.assign({ event: t.event }, stray ? { kind: stray } : {}));
        return targetBad(t.target, field);
      };
      const stepBad = (a) => {
        if (a.control) {
          if (!ref.ruleControls.some((k) => k.control === a.control)) return bad("steps", "control.notDeclared", { control: a.control });
          // Проверка шага check — из каталога ruleChecks (с 0.31.0, обязательно с 0.32.0)
          if (a.control === "check" && !(ref.ruleChecks || []).some((k) => k.what === a.what)) return bad("steps", "control.notDeclared", { control: a.control, what: a.what });
          // Параметр проверки (с 0.64.0) — только из fields строки каталога; пустое значение параметр не задаёт
          if (a.control === "check") {
            const k = ref.ruleChecks.find((x) => x.what === a.what), pv = a.params || {};
            const field = Object.keys(pv).find((f) => pv[f] != null && pv[f] !== "" && !(k.fields || []).some((x) => x.id === f));
            if (field) return bad("steps", "control.paramNotDeclared", { what: a.what, field });
          }
          // Ветки after, ещё события waitEvent, ожидание без срока (с 0.111.0) — по признакам в reference.ruleFeatures
          const off = [["afterBranches", a.control === "after" && (a.yes || a.no)], ["waitAny", (a.moreEvents || []).length > 0], ["waitNoLimit", a.noLimit === true]]
            .find(([name, on]) => on && !(ref.ruleFeatures || []).includes(name));
          if (off) return bad("steps", "rule.featureNotDeclared", { feature: off[0] });
          for (const e of stepEvents(a)) {
            const why = eventBad(e, "steps");
            if (why) return why;
          }
          return a.control === "check" ? targetBad(a.target, "steps") : null;
        }
        if (isUnitAction(a)) {
          const kinds = actKinds(a);
          if (!kinds.length) return bad("steps", "action.notDeclared", { action: a.action });
          const one = single(a.target);
          if (one && !actDesc(one.type, a.action)) return bad("steps", "action.notDeclared", { action: a.action, kind: one.type });
          const ds = one ? [actDesc(one.type, a.action)] : kinds.map((k) => actDesc(k, a.action));
          const p = a.params || {};
          const field = Object.keys(p).find((f) => p[f] != null && p[f] !== "" && !ds.some((d) => {
            const s = propsOf(d)[f];
            return !!s && (!s.enum || s.enum.includes(p[f]));
          }));
          if (field) return bad("steps", "action.fieldNotDeclared", { action: a.action, field });
          return targetBad(a.target, "steps");
        }
        const k = ref.ruleActions.find((x) => x.source === a.source && x.action === a.action);
        if (!k) return bad("steps", "action.notDeclared", { action: a.action });
        // Значение поля: по enum его schema (с 0.31.0); поле без schema принимает любое значение (options снято в 0.32.0)
        const outOf = (f, v) => !!f.schema && Array.isArray(f.schema.enum) && !f.schema.enum.includes(v);
        const value = k.fields.find((f) => a[f.id] != null && a[f.id] !== "" && outOf(f, a[f.id]));
        if (value) return bad("steps", "action.fieldNotDeclared", { action: a.action, field: value.id });
        const extra = Object.keys(a).find((f) => a[f] != null && a[f] !== "" && !SYS_KEYS.includes(f) && !k.fields.some((x) => x.id === f));
        if (extra) return bad("steps", "action.fieldNotDeclared", { action: a.action, field: extra });
        return null;
      };
      if (ref.ruleStarts && !ref.ruleStarts.includes(r.start)) return bad("start", "rule.startNotDeclared", { start: r.start });
      // Логика и интервал правила: что система не объявила в reference.ruleFeatures, она не исполняет
      const feat = (name) => (ref.ruleFeatures || []).includes(name);
      if (r.whenLogic === "any" && !feat("whenAny")) return bad("triggers", "rule.featureNotDeclared", { feature: "whenAny" });
      if (r.condLogic === "any" && !feat("condAny")) return bad("conditions", "rule.featureNotDeclared", { feature: "condAny" });
      if (r.runAt && (r.runAt.everyMin || r.runAt.randomShift) && !feat("every")) return bad("start", "rule.featureNotDeclared", { feature: "every" });
      if (r.runAt && r.runAt.everySec && !feat("everySec")) return bad("start", "rule.featureNotDeclared", { feature: "everySec" });
      for (const t of r.triggers) {
        const p = eventBad(t, "triggers");
        if (p) return p;
      }
      for (const c of r.conditions) {
        if (!ref.ruleConditions.some((k) => k.kind === c.kind)) return bad("conditions", "cond.notDeclared", { kind: c.kind });
        const p = targetBad(c.target, "conditions");
        if (p) return p;
      }
      for (const { it } of items(r)) {
        const p = stepBad(it);
        if (p) return p;
      }
      return null;
    }

    /* ===== Запуск ===== */

    const muteAt = (r, ms) => {
      const m = r.mute;
      return m && ms < Date.parse(m.until) && (!m.since || ms >= Date.parse(m.since)) ? m : null;
    };
    const maintHit = (w, r, d) => !!w.enabled && (w.ruleIds == null || w.ruleIds.includes(r.id)) && schActive(w.scheduleId, d);
    // Кто из роли отвечает оператору и квитирует: первый пользователь с этой ролью
    const roleUser = (id) => ((world.users().find((u) => (u.roleIds || []).includes(id)) || {}).login || "");
    const addSec = (d, s) => new Date(d.getTime() + Math.round(s || 0) * 1000);

    function condCheck(c, o) {
      const d = o.date, fail = (w) => ({ code: "cond", params: { condition: c }, ok: false, reason: w });
      if (c.kind === "time") return schActive(c.scheduleId, d) ? { code: "cond", params: { condition: c }, ok: true, reason: null } : fail(msg("cond.time", { at: instant(d) }));
      if (c.kind === "mode") {
        const m = o.now ? modeNow(fromWall(d)) : modeSched(d);
        return (c.modeIds || []).includes(m) ? { code: "cond", params: { condition: c }, ok: true, reason: null } : fail(msg("cond.mode", { modeId: m }));
      }
      const ns = c.target && !broken(c.target) ? nodes(c.target, condKinds(c)) : [];
      if (!ns.length) return fail(msg(!c.target ? "target.none" : broken(c.target) ? "target.deviceGone" : "target.areaEmpty"));
      // online — механизм; остальные условия судит хук ruleCondition профиля объекта. Не ответил ни один — не выполнено
      const why = (n) => {
        if (c.kind === "online") {
          const w = devDown(n, true);
          return w ? { deviceId: n.id, code: "offline", viaId: w.params.deviceId } : null;
        }
        const res = hookSays("ruleCondition", c.kind, n, c);
        if (res === undefined) return { deviceId: n.id, code: "notSupported" };
        return res ? Object.assign({ deviceId: n.id }, res) : null;
      };
      const bad = ns.map(why).filter(Boolean);
      if (!bad.length) return { code: "cond", params: { condition: c }, ok: true, reason: null };
      return fail(msg("cond.devices", { items: bad.slice(0, 2), more: Math.max(0, bad.length - 2) }));
    }
    function checksFor(r, o) {
      const c = [...(o.pre || [])];
      // any: достаточно одного выполненного условия — в проверки идут выполненные, а если их нет, то все невыполненные
      const cc = r.conditions.map((cd) => condCheck(cd, o));
      c.push(...(r.condLogic === "any" && cc.some((x) => x.ok) ? cc.filter((x) => x.ok) : cc));
      if (o.via === "event" && r.triggers.length > 1 && r.whenLogic !== "any" && (o.pre || []).every((x) => x.ok)) c.push({ code: "window", params: { sec: r.windowSec }, ok: true, reason: null });
      // Тишина: приглушение и окна обслуживания гасят запуск по событию и расписанию; запуск вручную — нет
      if (o.via !== "manual") {
        const ms = fromWall(o.date), m = muteAt(r, ms);
        if (m) c.push({ code: "muted", params: { until: m.until, by: m.by, reason: m.reason }, ok: false, reason: msg("skipped") });
        world.windows().filter((w) => maintHit(w, r, o.date)).forEach((w) => c.push({ code: "maintenance", params: { windowId: w.id, name: w.name }, ok: false, reason: msg("skipped") }));
        const md = modeOffAt(r, o.date, o.now);
        if (md) c.push({ code: "modeOff", params: { modeId: md.id, name: md.name }, ok: false, reason: msg("skipped") });
      }
      if (o.via === "event" || o.via === "sched") {
        if (o.rateHit) c.push({ code: "rateHit", params: { max: r.ratePerMinute }, ok: false, reason: msg("skipped") });
        else c.push({ code: "rate", params: { n: o.rateN || 1, max: r.ratePerMinute }, ok: true, reason: null });
      }
      if (o.busy) {
        const rp = o.busyAs || r.repeat || "skip";
        c.push(rp === "skip" ? { code: "busy", params: {}, ok: false, reason: msg("busy.skip") } : { code: "busy", params: {}, ok: true, reason: msg("busy." + rp) });
      }
      return c;
    }
    // Проверки пробного запуска по событиям, которые выбрал администратор
    function eventChecks(r, evs) {
      const used = new Set(), out = [];
      const any = r.whenLogic === "any" && r.triggers.length > 1;
      const fits = (tk, e) => e.source === tk.source && e.event === tk.event && covers(tk.target, e.deviceId, trigKinds(tk), e.event, tk.kinds) &&
        // Поля нет в событии — не совпало (RuleTrigger.match), как в запуске правил (server.js, fits)
        Object.entries(tk.match || {}).every(([m, v]) => v === "" || v == null || ((isRange(v) || isContains(v)) ? same(v, (e.match || {})[m]) : (e.match || {})[m] === v));
      // any: каждое событие примеряется ко всем событиям правила; подошло любое — проверка пройдена, прочие события не лишние
      if (any) {
        const done = [];
        r.triggers.forEach((tk) => {
          const e = evs.find((x) => fits(tk, x));
          if (e) done.push({ code: "event.came", params: { trigger: tk, deviceId: e.deviceId }, ok: true, reason: null });
        });
        if (done.length) return done;
      }
      r.triggers.forEach((tk, j) => {
        const hit = evs.findIndex((e, x) => !used.has(x) && fits(tk, e));
        if (hit >= 0) {
          used.add(hit);
          out.push({ code: "event.came", params: { trigger: tk, deviceId: evs[hit].deviceId }, ok: true, reason: null });
          return;
        }
        const other = evs.findIndex((e, x) => !used.has(x));
        if (other >= 0) {
          used.add(other);
          const e = evs[other];
          out.push({ code: "event.other", params: { event: { source: e.source, event: e.event, match: e.match || {} }, deviceId: e.deviceId }, ok: false, reason: msg("event.expected", { trigger: tk }) });
          return;
        }
        out.push({ code: "event.missing", params: { trigger: tk }, ok: false, reason: j > 0 && !any ? msg("event.notInWindow", { sec: r.windowSec }) : msg("event.none") });
      });
      // any: запускает любое одно событие. Пришедшее — проверка пройдена; ни одно не пришло — остаются отказы
      if (any && out.some((x) => x.ok)) return out.filter((x) => x.ok);
      return out;
    }
    // Срок дочерней работы: шаг сценария главнее шага задачи; нет ни там, ни там — null, ждать без срока
    const workSec = (c) => c.timeoutSec || ((stepUnit(c.kind) || {}).properties || {}).timeoutSec || null;
    function controlRun(c, o) {
      const i = o.i || 0;
      if (c.control === "wait") return { label: msg("ctl.wait", { sec: c.sec }) };
      if (c.control === "after") {
        // Ветки yes и no (с 0.111.0): без них шаг — одна строка, как раньше. Шаги на стенде идут сразу, поэтому предыдущий всегда
        // закончился; другой исход даёт пробный запуск (br). Без ограничения времени ветки no нет
        const label = msg("ctl.after", Object.assign({ sec: c.sec }, c.noLimit ? { noLimit: true } : {}));
        if (!c.yes && !c.no) return { label, named: [], note: msg("after.ended") };
        const pick = !c.noLimit && o.br && o.br[o.key] === "no" ? "no" : "yes";
        return { label, pick, named: c.noLimit ? ["yes"] : ["yes", "no"], note: pick === "yes" ? msg("after.ended") : msg("after.timeout", { sec: c.sec }) };
      }
      if (c.control === "abort") return { label: msg("ctl.abort"), abort: true, note: msg("abort.stop") };
      if (c.control === "continue" || c.control === "break") return { label: msg("ctl." + c.control), jump: c.control };
      // Обычное правило: работа создана — шаг сделан, её конца правило не ждёт. Создаёт сервер (workMake), один раз на ключ
      // шага: запуск после ожидания считается заново. Пробный запуск и «Только журнал» работ не создают
      if (c.control === "runWork" && o.rule.start !== "work") {
        const u = stepUnit(c.kind), label = msg("ctl.runWork", { kind: c.kind, name: u ? u.name : null }), k = (o.pre || "") + o.key, works = o.works || {}, whys = o.why || {};
        if (o.watch) return { label };
        if (o.workMake && !works[k] && !whys[k]) {
          const made = o.workMake(c);
          if (made.uid) works[k] = made.uid;
          else whys[k] = made.reason;
        }
        return { label, deviceId: works[k] || null, bad: !!whys[k], reason: whys[k] || null, note: msg(whys[k] ? "runWork.notStarted" : "runWork.started") };
      }
      // Дочерняя работа: исход — из br (пробный запуск — и по пути без раунда); идущий запуск без исхода стоит. works — uid
      // созданных работ, why — причина исхода failed (срок, отмена). «Только журнал» и пробный запуск работ не создают
      if (c.control === "runWork") {
        const u = stepUnit(c.kind), label = msg("ctl.runWork", { kind: c.kind, name: u ? u.name : null }), can = outcomesOf(u);
        const given = o.br && (o.br[o.key] || o.br[o.path]);
        const id = (o.works && o.works[o.key]) || null;
        if (o.live && !o.watch && !given) return { label, deviceId: id, pause: true, note: msg("runWork.waiting", { timeoutSec: workSec(c) }) };
        const pick = given || (can.includes("ok") ? "ok" : can[0]), why = (o.why && o.why[o.key]) || null;
        const lost = pick !== "ok" && !(c.on || {})[pick];
        return { label, deviceId: id, pick, named: Object.keys(c.on || {}), fail: lost, reason: why || (lost ? msg("runWork.noBranch", { outcome: pick }) : null), note: msg("runWork.outcome", { outcome: pick }) };
      }
      if (c.control === "check") {
        const kinds = checkKinds(c);
        const ns = c.target && c.target.fromEvent ? fromEventNodes(c.target, o.src, kinds, o.rule) : c.target && !broken(c.target) ? nodes(c.target, kinds) : [];
        // online — механизм; остальные проверки судит хук ruleCheck профиля объекта: не ответил ни один — не прошла
        const good = (n) => (c.what === "online" ? !devDown(n, true) : hookSays("ruleCheck", c.what, n, c) === true);
        const bad = ns.filter((n) => !good(n));
        const pick = (o.br && o.br[o.key]) || (ns.length && !bad.length ? "yes" : "no");
        // Запуск, который встанет на вопросе, при возобновлении не пересудит проверку: исход запоминается в br
        if (o.live && o.br && !o.br[o.key]) o.br[o.key] = pick;
        return { label: msg("ctl.check", { what: c.what, depthSec: c.depthSec == null ? null : c.depthSec, target: c.target }), deviceId: (bad[0] || ns[0] || {}).id || null, pick,
          note: msg(pick === "yes" ? "check.yes" : ns.length ? "check.no" : "check.none", { what: c.what, items: bad.slice(0, 2).map((n) => n.id), more: Math.max(0, bad.length - 2) }) };
      }
      if (c.control === "waitEvent") {
        // Без ограничения времени (noLimit, с 0.111.0) событие приходит всегда: ветки no нет
        const pick = c.noLimit ? "yes" : (o.br && o.br[o.key]) || (!o.test && i % 3 === 2 ? "no" : "yes");
        // Событий несколько (moreEvents, с 0.111.0) — пришло одно из них, по номеру запуска
        const all = stepEvents(c), said = (e) => ({ event: { source: e.source, event: e.event, match: e.match || {} }, target: e.target });
        const n = eventDevices(all[i % all.length], i)[0], s = Math.max(1, Math.min(c.noLimit ? 3600 : (c.sec || 1) - 1, 5 + ((i * 7) % 20)));
        const label = msg("ctl.waitEvent", Object.assign(said(c.event), all.length > 1 ? { more: all.slice(1).map(said) } : {}, c.noLimit ? { noLimit: true } : {}));
        return { label, deviceId: n ? n.id : null, pick, named: c.noLimit ? ["yes"] : undefined,
          note: pick === "yes" ? msg("waitEvent.came", { sec: s }) : msg("waitEvent.timeout", { sec: c.sec }) };
      }
      const who = o.who && o.who[o.key];
      if (c.control === "ask") {
        if (o.live && !(o.br && o.br[o.key])) return { label: msg("ctl.ask", { text: c.text, roleId: c.roleId }), pause: true, note: msg("ask.waiting") };
        const silent = o.noHuman || (o.watch && !o.test);
        const out = (o.br && o.br[o.key]) || (silent ? "none" : !o.test && i % 5 === 4 ? "none" : !o.test && i % 3 === 1 ? "no" : "yes");
        const pick = out === "none" ? (c.default === "yes" ? "yes" : "no") : out;
        const s = Math.max(1, Math.min((c.sec || 1) - 1, 4 + ((i * 11) % 40)));
        return { label: msg("ctl.ask", { text: c.text, roleId: c.roleId }), pick,
          note: out === "none" ? msg("ask.noAnswer", { sec: c.sec, counted: pick }) : msg("ask.answer", { answer: out, login: who ? who.login : roleUser(c.roleId), at: who ? who.at : instant(addSec(o.at, s)) }) };
      }
      const L = c.levels || [];
      if (o.live && !(o.br && o.br[o.key])) return { label: msg("ctl.escalate", { roleIds: L.map((l) => l.roleId) }), pause: true, note: msg("escalate.until", { stop: c.stop === "reset" ? "reset" : "ack" }) };
      const out = (o.br && o.br[o.key]) || (o.noHuman || (o.watch && !o.test) ? "none" : !o.test ? (i % 3 === 0 ? "ack:1" : i % 3 === 1 ? "ack:2" : c.stop === "reset" ? "reset" : "none") : "ack:1");
      // Запуск с настоящим ответом: на каком уровне остановились — докуда дошло, а не кто квитировал
      const stopAt = who && who.level ? Math.min(who.level, L.length) : out === "none" ? L.length : out === "reset" ? 1 : Math.min(+out.split(":")[1], L.length), subs = [];
      let t = 0;
      L.forEach((l, j) => {
        if (j >= stopAt) {
          subs.push({ label: msg("esc.level", { n: j + 1, roleId: l.roleId, via: l.via, needed: false }), skip: true });
          return;
        }
        subs.push({ label: msg("esc.level", { n: j + 1, roleId: l.roleId, via: l.via, needed: true }), note: msg("clock", { at: instant(addSec(o.at, t)) }) });
        const last = j === stopAt - 1, wait = (l.waitMin || 0) * 60;
        if (last && out !== "none") {
          const w = Math.max(1, Math.min(wait ? wait - 1 : 600, 50 + ((i * 37) % 240)));
          const when = who ? who.at : instant(addSec(o.at, t + w));
          subs.push({ label: out === "reset" ? msg("esc.reset", { at: when }) : msg("esc.ack", { login: who ? who.login : roleUser(l.roleId), at: when }) });
        } else if (last) subs.push({ label: msg("esc.none") });
        else subs.push({ label: msg("esc.wait", { min: l.waitMin }) });
        t += wait;
      });
      return { label: msg("ctl.escalate", { roleIds: L.map((l) => l.roleId) }), note: msg("escalate.until", { stop: c.stop === "reset" ? "reset" : "ack" }), subs };
    }
    function stepDevices(a, src, r) {
      if (!isUnitAction(a)) return (sysAction(a) || {}).via ? [notifier(sysAction(a).via, a.notifier)].filter(Boolean) : [];
      const ok = actKinds(a);
      if (a.target && a.target.fromEvent) return fromEventNodes(a.target, src, ok, r);
      if (isGroup(a.target)) return nodes(a.target, ok, a.action);
      return [single(a.target)].filter(Boolean);
    }
    // Случайный объект шага: свой у каждого правила, шага и момента запуска. Запуск после ожидания считается заново и берёт прежний
    // объект (o.ran), хотя состав области мог измениться
    function oneOf(devs, r, key, o) {
      const id = (o.pre || "") + key, was = o.ran && o.ran.get(id), same = was && devs.find((n) => n.id === was);
      if (same) return same;
      const seed = `${r.id}|${id}|${+o.at}`;
      let h = 2166136261;
      for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
      // Перемешать: у суммы выше младшие биты зависят только от младших битов букв
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      const one = devs[((h ^ (h >>> 16)) >>> 0) % devs.length];
      if (o.ran) o.ran.set(id, one.id);
      return one;
    }
    function stepsFor(r, o) {
      // stop: abort — запуск идёт к концу; fail — сценарий кончился ошибкой (исход шага без своей ветки, цикл без break и без
      // onExhausted); jump — continue или break, его снимает охватывающий цикл. cur — раунд цикла
      const out = [], stop = { abort: false, fail: false, jump: null };
      let cur = null;
      const row = (x) => { const y = cur ? Object.assign(x, { round: cur.round }) : x; out.push(y); return y; };
      const halted = () => (o.halt && o.halt.at) || stop.abort || stop.jump;
      const walk = (list, pre, depth) => list.forEach((a, i) => {
        if (halted()) return;
        // key — путь с раундом («0.steps.1@2»): исход шага в каждом раунде свой
        const path = [...pre, i], at = path.join("."), key = cur ? `${at}@${cur.round}` : at;
        if (a.control === "loop") {
          const head = row({ path: at, deviceId: null, action: null, label: msg("ctl.loop", { maxRounds: a.maxRounds }), control: true, skip: false, state: o.watch ? "would" : "ok", reason: null, note: null, depth });
          let left = false;
          for (let n = 1; n <= a.maxRounds && !left; n++) {
            cur = { round: n, max: a.maxRounds };
            head.note = msg("loop.round", { round: n, maxRounds: a.maxRounds });
            walk(a.steps || [], [...path, "steps"], depth + 1);
            if ((o.halt && o.halt.at) || stop.abort) {
              if (o.halt && o.halt.at) head.state = "waiting";
              return;
            }
            left = stop.jump === "break";
            stop.jump = null;
          }
          const rounds = cur ? cur.round : 0;
          cur = null;
          if (left) return void (head.note = msg("loop.done", { round: rounds, maxRounds: a.maxRounds }));
          head.note = msg("loop.exhausted", { maxRounds: a.maxRounds });
          if (a.onExhausted) return walk(a.onExhausted, [...path, "onExhausted"], depth + 1);
          Object.assign(head, { state: o.watch ? "would" : "fail", reason: msg("loop.exhausted", { maxRounds: a.maxRounds }) });
          stop.abort = stop.fail = true;
          return;
        }
        if (a.control) {
          const res = controlRun(a, Object.assign({}, o, { rule: r, key, path: at })), st = res.pause ? "waiting" : (res.fail || res.bad) && !o.watch ? "fail" : o.watch ? "would" : "ok";
          row({ path: at, deviceId: res.deviceId || null, action: null, label: res.label, control: true, skip: false, state: st, reason: res.reason || null, note: res.note || null, depth });
          // abort: запуск идёт к концу, шаги после него не выполняются
          if (res.abort || res.fail) {
            stop.abort = true;
            if (res.fail) stop.fail = true;
            return;
          }
          if (res.jump) return void (stop.jump = res.jump);
          // Запуск встал на вопросе: дальше — когда ответят или выйдет срок
          if (res.pause) {
            o.halt.at = { key, path: at, control: a, round: cur ? cur.round : null, maxRounds: cur ? cur.max : null };
            return;
          }
          (res.subs || []).forEach((x) => row({ path: at, deviceId: null, action: null, label: x.label, control: true, skip: !!x.skip, state: x.skip ? "skip" : st, reason: null, note: x.note || null, depth: depth + 1 }));
          (res.named || branchesOf(a)).forEach((b) => {
            if (b === res.pick) walk(branchOf(a, b), [...path, b], depth + 1);
            else row({ path: at + "." + b, deviceId: null, action: null, label: msg("branch", { branch: b, control: a.control, test: !!o.test }), control: true, skip: true, state: "skip", reason: null, note: null, depth: depth + 1 });
          });
          return;
        }
        if (o.only && !o.only.has(key)) return;
        const unit = isUnitAction(a), via = unit ? null : (sysAction(a) || {}).via, devs = stepDevices(a, o.src, r), keep = a.action === "disable" || a.action === "enable", p = paramsOf(a);
        let note = null;
        if (a.action === "record" && p.duration === "event" && o.via === "event") {
          const ev = r.triggers.find(ends);
          note = msg("record.untilEnd", { trigger: ev ? { source: ev.source, event: ev.event } : null, at: instant(o.endAt), afterSec: p.afterSec || 0 });
        }
        const mk = (id, why) => row({ path: at, deviceId: id, action: JSON.parse(JSON.stringify(a)), label: null, control: false, skip: false,
          state: why ? "fail" : o.watch ? "would" : "ok", reason: why || null, note, depth });
        // «Запустить правило»: шаги запущенного правила идут следом вложенными строками и в итог этого запуска не входят
        if (a.action === "runrule") {
          // Запуск после ожидания считается заново. Пройденный шаг с записью в журнал своих строк не меняет, хотя запущенное правило
          // могли изменить (o.ran); у правила без записи они, как и раньше, считаются по нынешнему содержимому, но новых записей не дают
          const id = (o.pre || "") + key, was = o.ran && o.ran.has(id) ? o.ran.get(id) : undefined, first = out.length;
          if (was) return void out.push(...JSON.parse(JSON.stringify(was)));
          const t = ruleById(a.ruleId), lvl = (o.chain || 1) + 1;
          let why = !t ? msg("chain.ruleGone") : t.start === "work" ? msg("chain.work", { ruleId: t.id }) : t.allowChain === false ? msg("chain.forbidden", { ruleId: t.id }) : lvl > RULE_CHAIN_MAX ? msg("chain.max", { max: RULE_CHAIN_MAX }) : !t.enabled ? msg("chain.ruleOff") : null;
          if (t && !why) {
            // Правило, которое не проходит проверку (refused: и undeclared, и rule.crossDomain, с 0.109.0), цепочка не запускает
            if (refusal(t, ref())) why = msg("chain.invalid", { ruleId: t.id });
            else {
              const bad = checksFor(t, { via: "chain", date: o.date, now: o.now }).find((c) => !c.ok);
              if (bad) why = msg("chain.check", { ruleId: t.id, check: bad });
            }
          }
          if (t && !why) note = msg("chain.level", { level: lvl, max: RULE_CHAIN_MAX });
          mk(null, why);
          if (t && !why)
            stepsFor(t, { src: o.src, events: o.events, notes: was === null ? null : o.notes, ran: o.ran, watch: o.watch || t.logOnly, date: o.date, at: o.at, now: o.now, i: o.i, test: o.test, via: "chain", chain: lvl, noHuman: o.live,
                workMake: o.workMake, works: o.works, why: o.why, pre: `${o.pre || ""}${key}>` })
              .steps.forEach((x) => row(Object.assign({}, x, { control: true, path: "", depth: x.depth + depth + 1 })));
          if (o.ran && was === undefined) o.ran.set(id, t && writes(t) ? JSON.parse(JSON.stringify(out.slice(first))) : null);
          return;
        }
        // Удалённые части цели — отдельные отказавшие шаги: остальные объекты выполняются. Шаг на объекте, который объект отклонит
        // (хук профиля ruleStep, с профиля vms.acs/1 1.5: параметр команды не по описанию), — fail с причиной хука
        (unit ? brokenToks(a.target) : []).forEach((t) => mk(null, t.startsWith("gone:") ? msg("target.gone", { name: t.slice(5), area: false }) : msg(isArea(t) ? "target.areaGone" : "target.deviceGone", { token: t })));
        if (!devs.length && !(unit && broken(a.target))) {
          if (via) return mk(null, msg("notifier.gone"));
          if (!unit) {
            // Запись в журнал (с 0.101.0): текст с подстановками отдаём серверу, запись делает он — одну на ключ шага
            if (o.notes && !o.watch && a.source === "journal") o.notes.push({ key: (o.pre || "") + key, ruleId: r.id, step: at, level: a.level || "info", text: fillText(a.text, r, { sourceDeviceIds: o.src || [], events: o.events || [], at: instant(o.at) }, true) });
            return mk(null, null);
          }
          // Объект из события есть, а ссылка eventRef пуста или ведёт на неподходящий объект — своя причина
          const from = a.target && a.target.fromEvent && a.target.eventRef ? refOwner(a.target, o.src) : null;
          if (from) return mk(null, msg("target.noEventRef", { eventRef: a.target.eventRef, deviceId: from.id }));
          return mk(single(a.target) ? single(a.target).id : null, msg(!a.target ? "target.none" : a.target.fromEvent ? "target.noEventDevice" : isGroup(a.target) ? "target.areaEmpty" : "target.deviceGone"));
        }
        // «Одна случайная камера» (randomCamera, vms.camera/1 1.10): тревогу поднимает одна из камер цели
        (a.action === "alarm" && p.randomCamera === true && devs.length > 1 ? [oneOf(devs, r, key, o)] : devs).forEach((n) => mk(n.id, devDown(n, keep, fromWall(o.at), !o.now, !!via) || (a.action === "scan" && !hasRecord(n, p.archive) ? msg("target.noRecord", { deviceId: n.id }) : null) || (unit && r.runAsRoleId && !roleAllows(r.runAsRoleId, n, stepRight(a, n)) ? msg("role.denied", { roleId: r.runAsRoleId, deviceId: n.id }) : null) || (unit ? hookSays("ruleStep", a.action, n, a) || null : null) || (o.flaky && o.flaky(key) ? msg("relay.timeout") : null)));
      });
      walk(r.steps, [], 0);
      return { steps: out, failed: stop.fail };
    }
    /* Запуск правила r: что пришло, что проверено, что выполнено на каких устройствах. o: via — event | sched |
       manual | test; at — момент (мс); now — запуск сейчас (иначе — запись истории); i — номер запуска (исходы
       демо: какое событие из области, ответ оператора); events, pre — события и их проверки пробного запуска;
       src, only — устройства из событий и пути шагов повтора; br — исходы ветвлений; rateN, rateHit, busy,
       flaky — демо-история набора (tools/fixture_fires.js).
       Ход с людьми: live — шаг ask, escalate без исхода в br останавливает запуск: result waiting, в невидимом
       поле pause — { key, control }; who — кто и когда решил шаг по ключу пути; checks — проверки уже идущего
       запуска; queued — запуск встал в очередь; записи шагов journal.write — в невидимом поле notes: [{ key, ruleId, step, level, text }]; busyAs — как судить занятость вместо r.repeat.
       ran — пройденные шаги runrule: Map ключ шага → его строки или null (правило журнал не писало);
       у тревоги «одна случайная камера» — uid выбранной камеры (oneOf).
       Сценарий задачи (start: work): workId — корневая работа, works — uid дочерних по ключу шага, why — причина исхода */
    function fire(r, o) {
      const at = o.at, d = wall(at), via = o.via || (r.start === "schedule" ? "sched" : r.start), i = o.i || 0, watch = o.watch !== undefined ? o.watch : !!r.logOnly;
      let ev = o.events;
      if (!ev) {
        ev = [];
        if (via === "event" && r.whenLogic === "any" && r.triggers.length > 1) {
          // any: правило запустило одно событие — по номеру запуска
          const tk = r.triggers[i % r.triggers.length], n = eventDevices(tk, i)[0];
          ev.push({ source: tk.source, event: tk.event, match: sampleMatch(tk.match), deviceId: n ? n.id : null, at: instant(d) });
        } else if (via === "event")
          r.triggers.forEach((tk, j) => {
            const n = eventDevices(tk, i)[0];
            ev.push({ source: tk.source, event: tk.event, match: sampleMatch(tk.match), deviceId: n ? n.id : null,
              at: instant(new Date(d.getTime() - (r.triggers.length - 1 - j) * (6 + (i % 5)) * 1000)) });
          });
      }
      const src = o.src || ev.map((e) => e.deviceId).filter(Boolean);
      const checks = o.checks || checksFor(r, Object.assign({}, o, { via, date: d }));
      const skip = checks.some((c) => !c.ok);
      const endAt = addSec(d, 25 + ((i * 13) % 40));
      const halt = {}, live = !!o.live && !skip, notes = live && !watch ? [] : null;
      const ran = o.queued ? { steps: [], failed: false } : stepsFor(r, { src, events: ev, notes, watch, only: o.only, flaky: o.flaky, at: d, date: d, now: o.now, i, br: o.br, test: o.by === "test", via, endAt, live, halt, who: o.who, works: o.works, why: o.why, ran: live ? o.ran : null, workMake: live && !watch ? o.workMake : null });
      let steps = ran.steps;
      // Пропущенный запуск работ не создаёт: слов «запущено» у шага нет
      if (skip) steps = steps.map((s) => Object.assign({}, s, { state: "skip", reason: msg("skipped") }, (s.note || {}).code === "runWork.started" ? { note: null } : {}));
      const result = skip ? "skip" : halt.at || o.queued ? "waiting" : ran.failed && !watch ? "fail" : outcome(steps, watch);
      const out = { ruleId: r.id, at: instant(d), by: o.by || via, logOnly: watch, sourceDeviceIds: src, events: ev, checks, steps, result };
      if (o.workId) out.workId = o.workId;
      if (halt.at && halt.at.round) Object.assign(out, { round: halt.at.round, maxRounds: halt.at.maxRounds });
      if (halt.at) Object.defineProperty(out, "pause", { value: halt.at });
      if (notes && notes.length) Object.defineProperty(out, "notes", { value: notes });
      return out;
    }
    function outcome(steps, watch) {
      // Работа, которую запустило обычное правило, — его действие, хотя шаг и control
      const acts = steps.filter((s) => !s.control || /^runWork\.(started|notStarted)$/.test((s.note || {}).code)), n = acts.length, good = acts.filter((s) => s.state === "ok" || s.state === "would").length;
      return watch ? (good || !n ? "watch" : "fail") : good === n ? "ok" : good ? "part" : "fail";
    }
    // Значения подстановок запуска — в тексте вопроса оператору и записи в журнал. {событие} — код события; в записи (named) у события,
    // которое профиль объекта уточнил словом (хук ruleEventName), — подпись этого слова
    function fillText(text, r, f, named) {
      const n = (f.sourceDeviceIds[0] && devById(f.sourceDeviceIds[0])) || null, ev = f.events[f.events.length - 1];
      const at = named && ev && ev.deviceId ? devById(ev.deviceId) : null;
      const v = { камера: n ? n.name : "", устройство: n ? n.id : "", событие: ev ? (at && hookSays("ruleEventName", ev.event, at, ev.match || {})) || ev.event : "", время: stamp(wall(Date.parse(f.at))), правило: r.name };
      return String(text || "").replace(/\{([^{}]+)\}/g, (m, k) => (k in v ? v[k] : m));
    }
    // Уточнение события match (RuleTrigger.match): значение — равенство по типу или диапазон {min, max} (с 0.45.0, пункт D4):
    // граница включена, любая необязательна; диапазон сравнивают только с числом. С 0.71.0 ключ outside: true — число вне [min, max]
    // (граница — внутри, не «вне»); у диапазона без outside смысл прежний
    const isRange = (v) => !!v && typeof v === "object" && !Array.isArray(v) && ("min" in v || "max" in v || "outside" in v) && Object.keys(v).every((k) => k === "min" || k === "max" || k === "outside");
    // С 0.73.0 (пробел F266) у строкового поля — {contains: [...]}: с 0.75.0 (запрос владельца 174900Z) — непустой список слов,
    // пробелы по краям слова не учитываются, скобки внутри — обычные символы; совпало, когда каждое слово — подстрока значения,
    // заглавные и строчные не различаются; значение не строка — не совпало. Не список (и строка 0.73.0), пустой список, слово
    // не строка или пустое — слов нет ([]): проверка правила отказывает, сравнение не совпадает
    const isContains = (v) => !!v && typeof v === "object" && !Array.isArray(v) && "contains" in v && Object.keys(v).length === 1;
    const containsWords = (c) => {
      const words = Array.isArray(c) && c.every((w) => typeof w === "string") ? c.map((w) => w.trim()) : [];
      return words.length && words.every(Boolean) ? words : [];
    };
    const same = (want, have) => (isContains(want) ? typeof have === "string" && ((words) => words.length > 0 && words.every((w) => have.toLocaleLowerCase().includes(w.toLocaleLowerCase())))(containsWords(want.contains))
      : isRange(want) ? typeof have === "number" && ((want.min == null || have >= want.min) && (want.max == null || have <= want.max)) !== (want.outside === true) : JSON.stringify(have) === JSON.stringify(want));
    // Событие из триггера (пробный запуск без событий): {contains} — значение события, слова через пробел; остальное как есть
    const sampleMatch = (m) => Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, isContains(v) ? containsWords(v.contains).join(" ") : v]));
    // Событие подходит правилу: код события и объект
    const hears = (t, event, id) => t.source === "unit" && t.event === event && covers(t.target, id, trigKinds(t), event, t.kinds);

    // Повтор невыполненного: те же шаги (действия, как они были в том запуске) — на нынешних устройствах
    const retryable = (s) => s.state === "fail" && !s.control && s.action && s.action.action !== "runrule";
    function retry(r, f, at) {
      // Ссылка eventRef тогда никуда не вела: ищем объект заново — у объектов события того запуска, у повтора повтора — у названного в отказе
      const found = new Set(), refound = (s) => {
        if (!s.reason || s.reason.code !== "target.noEventRef") return [s];
        const src = (f.sourceDeviceIds || []).length ? f.sourceDeviceIds : [s.reason.params.deviceId];
        const ns = fromEventNodes(s.action.target, src, actKinds(s.action), r).map((n) => Object.assign({}, s, { deviceId: n.id, reason: null }));
        ns.forEach((x) => found.add(x));
        return ns.length ? ns : [s];
      };
      const denied = (s, n) => (found.has(s) && r.runAsRoleId && !roleAllows(r.runAsRoleId, n, stepRight(s.action, n)) ? msg("role.denied", { roleId: r.runAsRoleId, deviceId: n.id }) : null);
      const steps = f.steps.filter(retryable).flatMap(refound).map((s) => {
        const n = s.deviceId ? devById(s.deviceId) : null, keep = s.action.action === "disable" || s.action.action === "enable", via = isUnitAction(s.action) ? null : (sysAction(s.action) || {}).via;
        // Объект, который отклонит шаг (хук ruleStep), отклонит и повтор
        const why = n ? devDown(n, keep, undefined, undefined, !!via) || denied(s, n) || (isUnitAction(s.action) ? hookSays("ruleStep", s.action.action, n, s.action) || null : null) : !isUnitAction(s.action) && !s.deviceId && !(s.reason && /^target\./.test(s.reason.code)) ? null
          : s.reason && /^target\.(gone|areaGone|noEventRef)$/.test(s.reason.code) ? s.reason : msg("target.deviceGone");
        return Object.assign({}, s, { state: why ? "fail" : "ok", reason: why, depth: 0 });
      });
      const g = steps.filter((s) => s.state === "ok").length;
      return { ruleId: r.id, at: instant(wall(at)), by: "manual", logOnly: false, sourceDeviceIds: [], events: [], checks: [], steps,
        result: g === steps.length ? "ok" : g ? "part" : "fail" };
    }

    // Почему правило не проходит проверку (RuleStatus refused) или null. Такое правило сервер не запускает
    // ни по событию, ни по расписанию
    function refusal(r, ref) {
      const out = undeclared(r, ref);
      return out ? out.issue : crossDomain(r, ref) || issue(r);
    }

    // Что сервер знает о включённом правиле сейчас (Rule.status). Встроенный сервер сверяет только то, что есть в его записях
    function status(r, ref, ms) {
      const why = refusal(r, ref);
      if (why) return { state: "refused", reason: why.code };
      // Режим, который действует сейчас, выключает правило: сервер его не запускает
      const off = ms == null ? null : modeOffAt(r, wall(ms), true);
      if (off) return { state: "off", reason: `выключено режимом «${off.name}»`, modeId: off.id };
      // Окно обслуживания (устарело) тоже не даёт правилу запускаться
      const win = ms == null ? null : world.windows().find((w) => maintHit(w, r, wall(ms)));
      if (win) return { state: "off", reason: `выключено окном обслуживания «${win.name}»`, windowId: win.id };
      const unfit = [], unchecked = [];
      const name = (n) => `«${n.name}»`;
      const down = (n) => n.online === false && unchecked.push(`${name(n)}: нет связи, что умеет устройство, не проверено`);
      // Событие поворотной камеры (ptz.*) шлёт только камера с PTZ: камеры области без PTZ это событие не шлют, их связь
      // правилу не важна (проход за человека 2026-12-10: «не проверено» называло 11 камер без PTZ)
      const sends = (t, n) => !/^ptz\./.test(t.event || "") || !!n.ptz;
      r.triggers.forEach((t) => (t.target && !broken(t.target) ? nodes(t.target, trigKinds(t), t.event, t.kinds) : []).filter((n) => sends(t, n)).forEach(down));
      items(r).forEach(({ it: a }) => {
        if (!isUnitAction(a) || !a.target || a.target.fromEvent) return;
        const p = paramsOf(a);
        (broken(a.target) ? [] : nodes(a.target, actKinds(a), a.action)).forEach((n) => {
          down(n);
          if (a.action === "preset" && n.presetMax && p.preset > n.presetMax) unfit.push(`${name(n)}: нет пресета ${p.preset}, предел ${n.presetMax}`);
          if (a.action === "scan" && !hasRecord(n, p.archive)) unfit.push(`${name(n)}: нечего проверять, запись не ведётся`);
        });
      });
      if (unfit.length) return { state: "unfit", reason: [...new Set(unfit)].join("; ") };
      return unchecked.length ? { state: "unchecked", reason: [...new Set(unchecked)].join("; ") } : { state: "watching", reason: "" };
    }

    return { fire, retry, retryable, outcome, fillText, hears, isRange, isContains, stepUnit, workSec, workParamBad, containsWords, same, issue, undeclared, refusal, status, forbidden, domainsOf, crossDomain, eventChecks, rightOf, roleAllows: (id, uid, right) => { const n = devById(uid); return !!n && roleAllows(id, n, right); }, schActive: (id, ms) => schActive(id, wall(ms)), modeNow, modeNext, modeById, modeOffs, stamp: (ms) => stamp(wall(ms)), clock: (ms) => clock(wall(ms)), wall, fromWall };
  }

  // world поверх данных в виде набора (api/fixtures/demo.json): db() отдаёт их текущее состояние. Склад объектов
  // собирается из db().units и живёт, пока набор отдаёт тот же список
  function forDb(db) {
    let units = null, st = null;
    const store = () => {
      if (db().units !== units) {
        const Units = typeof window !== "undefined" && window.ConsolemUnits ? window.ConsolemUnits : require("./units.js");
        units = db().units;
        st = Units.create();
        st.load(units);
      }
      return st;
    };
    // Хуки и действия профилей — встроенного сервера (api/profiles.js), если он рядом; раскладок у набора без сервера нет:
    // область цели — целиком
    const P = typeof window !== "undefined" && window.ConsolemProfiles ? window.ConsolemProfiles : typeof require === "function" ? require("./profiles.js") : null;
    const hook = (p) => (P ? P.HOOKS[p] : null);
    const hooks = (kind) => [...new Set(((db().kinds.find((k) => k.kind === kind) || {}).implements || []).map(hook).filter(Boolean))];
    return create({
      tz: () => db().timezone, store, kinds: () => db().kinds,
      rules: () => db().rules, schedules: () => db().schedules, dayGroups: () => db().dayGroups, modes: () => db().modes, manualMode: () => db().modeManual,
      windows: () => db().maintenanceWindows, roles: () => db().access.roles, users: () => db().access.users,
      reference: () => db().reference, hooks, ruleActions: () => (P ? P.RULE_ACTIONS : []),
    });
  }
  const api = { create, forDb, TRIGGERS, CONDITIONS, ACTIONS, CONTROLS, CHECKS, subSteps, stepEvents, WORK_OUTCOMES };
  if (typeof window !== "undefined") window.ConsolemRuleEngine = api;
  if (typeof module !== "undefined") module.exports = api;
})();
