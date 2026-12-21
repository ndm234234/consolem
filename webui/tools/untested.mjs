// Что не проверил ни один сценарий (docs/tests-reorg.md, 10.2, Ц-2): поля и операции API, которых нет в запросах сценариев.
//   node tools/untested.mjs         — по запросам прогона на этом компьютере (REQUESTS=1, e2e/requests.ts)
//   node tools/untested.mjs --ci    — по запросам последней ночи («Карта тестов», артефакт test-requests; нужен gh)
//       --md ФАЙЛ  — дописать отчёт в файл (в CI — $GITHUB_STEP_SUMMARY); без него — на экран
// Отчёт, а не проверка: пробел прогон не роняет. «Отправил» — ещё не «проверил»: отчёт называет то, что точно не проверено.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const webui = path.resolve(import.meta.dirname, "..");
const api = path.resolve(webui, "../api");
const REQUESTS = path.join(webui, "node_modules/.cache/test-map/requests");
/** Виды из наборов для проверки незнакомого: в настоящей системе их нет */
const TEST_KIND = /^(test\.|w2c\.example\/)/;
/** Одно и то же значение у стольких тестов — это умолчание консоли, а не ввод пользователя */
const SAME = 3;

// ── Схема против значений ──
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isEmpty = (v) => v == null || v === "" || (typeof v === "object" && !Object.keys(v).length);

/**
 * Поле есть в теле, но человек его не вводит, а readOnly у него нет: контракт говорит об этом словами — у поля или у схемы
 * («hasPassword, lockedUntil и … ведёт сервер»)
 */
const NOT_INPUT = /^(С \S+\. )?(Только чтение|Только демо-страница|Ведёт сервер)|[Зз]начение ведёт сервер/;

/**
 * Обойти схему вместе со значениями, которые отправили сценарии. Место поля — «Схема.поле»: общая схема контракта считается
 * один раз, где бы она ни стояла. Значения — пары [значение, тест].
 */
export class Fields {
  /** место → { at — чьё поле, schema, values } */
  fields = new Map();
  /** Объекты, которые отправляли хоть раз: поле называем пробелом, только если его объект отправляли */
  sent = new Set();
  /** Значения, которые не подошли ни к одному варианту схемы: в счёт не идут, отчёт их называет */
  strange = [];
  /** Вариант выбора (вид шага правила): схема → места, где она стоит */
  variants = new Map();
  #walked = new Set();
  #schemas;

  #booleans;

  /** booleans — «всегда включено» тоже пробел; у полей объектов обе стороны проверяет Ц-3 (enable), остальное — шум */
  constructor(schemas, { booleans = false } = {}) {
    this.#schemas = schemas;
    this.#booleans = booleans;
  }
  #resolve(schema) {
    const name = schema.$ref?.split("/").pop();
    return name ? [this.#schemas[name], name] : [schema, null];
  }
  walk(from, values, place) {
    const [schema, name] = this.#resolve(from);
    const at = name ?? place;
    if (name && !values.length && this.#walked.has(name)) return;
    if (name) this.#walked.add(name);
    const objects = values.filter(([v]) => isObject(v));
    if (objects.length) this.sent.add(at);
    for (const part of schema.allOf ?? []) this.walk(part, values, at);
    const choice = (schema.anyOf ?? schema.oneOf ?? []).filter((v) => v.type !== "null");
    const fit = values.map(([v, test]) => [v, test, choice.filter((c) => this.#fits(c, v))]);
    for (const [v, test, ok] of fit)
      if (isObject(v) && choice.length && !ok.length)
        this.strange.push(`${at}: ${JSON.stringify(v).slice(0, 120)} (${test})`);
    for (const c of choice) {
      const own = this.#resolve(c)[1];
      if (own && choice.length > 1) this.variants.set(own, (this.variants.get(own) ?? new Set()).add(at));
      this.walk(
        c,
        fit.filter(([, , ok]) => ok.includes(c)).map(([v, test]) => [v, test]),
        at,
      );
    }
    const props = schema.properties ?? {};
    const served = /([\w, и]+) ведёт сервер/.exec(schema.description ?? "")?.[1].match(/\w+/g) ?? [];
    for (const [key, prop] of Object.entries(props)) {
      const [inner] = this.#resolve(prop);
      if (inner.readOnly || prop.readOnly || prop.deprecated || inner.const !== undefined) continue;
      if (NOT_INPUT.test(prop.description ?? inner.description ?? "") || served.includes(key)) continue;
      const own = objects.flatMap(([v, test]) => (Object.hasOwn(v, key) ? [[v[key], test]] : []));
      const id = `${at}.${key}`;
      const had = this.fields.get(id);
      if (had) had.values.push(...own);
      else this.fields.set(id, { at, schema: { ...inner, ...prop }, values: own });
      this.walk(prop, own, id);
    }
    if (schema.items) {
      const items = values.flatMap(([v, test]) => (Array.isArray(v) ? v.map((x) => [x, test]) : []));
      this.walk(schema.items, items, `${at}[]`);
    }
    if (isObject(schema.additionalProperties)) {
      const rest = objects.flatMap(([v, test]) =>
        Object.entries(v).flatMap(([k, x]) => (Object.hasOwn(props, k) ? [] : [[x, test]])),
      );
      this.walk(schema.additionalProperties, rest, `${at}.*`);
    }
  }
  /** Значение подходит под вариант: обязательные поля есть, чужих нет, перечисления и типы сходятся */
  #fits(from, v) {
    const [schema] = this.#resolve(from);
    if (schema.enum) return schema.enum.includes(v);
    if (schema.const !== undefined) return schema.const === v;
    if (schema.allOf && !schema.allOf.every((x) => this.#fits(x, v))) return false;
    if (schema.anyOf ?? schema.oneOf) return (schema.anyOf ?? schema.oneOf).some((x) => this.#fits(x, v));
    const type = v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
    const types = [schema.type ?? (schema.properties ? "object" : [])].flat();
    if (types.length && !types.includes(type) && !(type === "number" && types.includes("integer"))) return false;
    if (!isObject(v) || !schema.properties) return true;
    const keys = Object.keys(v);
    return (
      (schema.required ?? []).every((k) => keys.includes(k)) &&
      (schema.additionalProperties !== false || keys.every((k) => Object.hasOwn(schema.properties, k))) &&
      keys.every((k) => {
        const p = schema.properties[k];
        return !p || !(p.enum ?? p.const) || this.#fits(p, v[k]);
      })
    );
  }
  /** Все значения списка: у поля, у строк массива, у варианта «список или null» */
  #options(from) {
    const [schema] = this.#resolve(from);
    if (schema.type === "boolean") return this.#booleans ? [true, false] : [];
    const parts = schema.anyOf ?? schema.oneOf ?? (schema.items ? [schema.items] : []);
    return schema.enum ?? [...new Set(parts.flatMap((x) => this.#options(x)))];
  }
  /** Полей в объектах, которых не отправляли: в gaps() вместо них — сам объект */
  get unsent() {
    return [...this.fields.values()].filter((f) => !this.sent.has(f.at)).length;
  }
  /**
   * Что не отправляли: { id, at, schema, why }. why — "" (никогда), «только пустое», «всегда …» (одно значение у SAME и
   * больше тестов), «нет: a, b» (значения перечисления).
   */
  gaps() {
    const out = [];
    for (const [name, places] of this.variants)
      if (!this.sent.has(name) && [...places].some((p) => this.sent.has(p.replace(/\[\]$/, "")) || this.sent.has(p)))
        out.push({ id: name, at: "", schema: this.#schemas[name], why: "" });
    for (const [id, { at, schema, values }] of this.fields) {
      if (!this.sent.has(at)) continue;
      const full = values.filter(([v]) => !isEmpty(v));
      const kinds = new Set(full.map(([v]) => JSON.stringify(v)));
      const options = this.#options(schema);
      const missing = options.filter(
        (e) => e !== null && !full.some(([v]) => v === e || (Array.isArray(v) && v.includes(e))),
      );
      const why = !values.length
        ? ""
        : !full.length
          ? "только пустое"
          : kinds.size === 1 && new Set(full.map(([, test]) => test)).size >= SAME && options.length !== 1
            ? `всегда ${[...kinds][0].slice(0, 40)}`
            : missing.length
              ? `нет: ${missing.join(", ")}`
              : null;
      if (why !== null) out.push({ id, at, schema, why });
    }
    return out;
  }
}

// ── Контракт и сервер ──
const openapi = JSON.parse(fs.readFileSync(path.join(api, "openapi.json"), "utf8"));
const schemas = openapi.components.schemas;

/**
 * Система, с которой сверяем: виды, их поля и команды, действия правил, вид каждого объекта. Набор demo и набор agents —
 * в нём виды агентов и работ, их сценарии открывают его.
 */
function readSystem() {
  const require = createRequire(import.meta.url);
  globalThis.window = globalThis;
  for (const f of ["contract", "kinds", "units", "profiles", "server"]) require(path.join(api, `${f}.js`));
  const kinds = new Map();
  const units = new Map();
  const ruleActions = new Map();
  for (const name of ["demo", "agents"]) {
    const it = globalThis.ConsolemServer.create({
      fixture: require(path.join(api, `fixtures/${name}.json`)),
      openapi,
      testSupport: true,
    });
    const get = (url) => {
      const res = it.handle("GET", url);
      if (res.status !== 200) throw new Error(`Набор ${name}: GET ${url} → ${String(res.status)}`);
      return typeof res.body === "string" ? JSON.parse(res.body) : res.body;
    };
    for (const a of get("/reference").ruleActions) ruleActions.set(`${a.source}.${a.action}`, a);
    for (const k of get("/kinds").items) {
      const own = [];
      for (let cursor = ""; cursor !== null;) {
        const page = get(
          `/units?kind=${encodeURIComponent(k.kind)}&limit=1000${cursor && `&cursor=${encodeURIComponent(cursor)}`}`,
        );
        own.push(...page.items);
        cursor = page.nextCursor ?? null;
      }
      for (const u of own) units.set(u.uid, k.kind);
      if (TEST_KIND.test(k.kind)) continue;
      // Схема бывает у каждого объекта своя (schemaPerUnit): поле, скрытое у вида, у объекта видно — берём видимые у всех.
      // И в ветках схемы: драйвера, который открывает поле, у объектов набора может не быть
      const schema = k.schema ?? {};
      const all = [
        schema.properties,
        ...branches(schema),
        ...(k.schemaPerUnit ? own.map((u) => get(`/units/${encodeURIComponent(u.uid)}/schema`).properties) : []),
      ];
      const had = kinds.get(k.kind);
      kinds.set(k.kind, {
        ...k,
        properties: united([had?.properties ?? {}, ...all.map(editable)]),
        actions: [...new Map([...(had?.actions ?? []), ...(k.actions ?? [])].map((a) => [a.id, a])).values()],
      });
    }
  }
  return { kinds, units, ruleActions };
}
const editable = (props = {}) =>
  Object.fromEntries(
    Object.entries(props).filter(([, p]) => !p.readOnly && p.const === undefined && !p["x-hidden"] && !p["x-future"]),
  );
/**
 * Поля веток then и else — вместе с тем, что о них сказано в самой схеме (api/kinds.js, unitSchema)
 * @param {{ properties?: object, allOf?: object[], then?: object, else?: object }} schema
 */
export function branches({ properties = {}, allOf = [], ...own }) {
  return [own, ...allOf]
    .flatMap((part) => [part.then, part.else])
    .map((branch) =>
      Object.fromEntries(
        Object.entries(branch?.properties ?? {}).map(([key, p]) => [key, { ...properties[key], ...p }]),
      ),
    );
}
/** Одно поле в разных схемах: списки значений и вложенные поля складываются */
export function united(sets) {
  const out = {};
  for (const props of sets)
    for (const [key, p] of Object.entries(props)) {
      const had = out[key];
      if (!had) {
        out[key] = p;
        continue;
      }
      out[key] = {
        ...had,
        ...(had.enum && p.enum ? { enum: [...new Set([...had.enum, ...p.enum])] } : {}),
        ...(had.properties && p.properties ? { properties: united([had.properties, p.properties]) } : {}),
        ...(had.items && p.items ? { items: united([{ x: had.items }, { x: p.items }]).x } : {}),
      };
      // У одного список значений, у другого свободное поле: списком не ограничиваем
      if (!had.enum !== !p.enum) delete out[key].enum;
    }
  return out;
}

/** Записи контракта: адрес запроса → операция. Служебное стенда и устаревшее — не в счёт */
const operations = Object.entries(openapi.paths).flatMap(([url, methods]) =>
  Object.entries(methods).flatMap(([m, op]) =>
    /^(post|put|patch|delete)$/.test(m) && !url.startsWith("/test/") && !op.deprecated
      ? [{ ...op, m: m.toUpperCase(), url, match: new RegExp(`^${url.replace(/\{[^}]+\}/g, "[^/]+")}$`) }]
      : [],
  ),
);
/** Точный адрес важнее шаблона: /units/validate — не /units/{uid} */
const operationOf = ({ m, p }) =>
  operations
    .filter((o) => o.m === m && o.match.test(p))
    .sort((a, b) => a.url.split("{").length - b.url.split("{").length)[0];

/** Код консоли: имени нет в нём — консоль этого не делает, сценарий тут не поможет. calls — операции, которые он берёт */
function consoleCode() {
  const src = path.join(webui, "src");
  const files = fs
    .readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.(test|stories)\.tsx?$/.test(f) && !f.includes(path.join("api", "gen")));
  const texts = files.map((f) => fs.readFileSync(path.join(src, f), "utf8"));
  const words = new Set(texts.flatMap((t) => t.match(/[\w.]+/g) ?? []));
  const calls = new Set(
    texts.flatMap((t) =>
      [...t.matchAll(/import \{([^}]*)\} from "[^"]*\/gen\/contract"/g)].flatMap((m) => m[1].match(/\w+/g) ?? []),
    ),
  );
  // camera.ptz → и целиком (код команды «ptz.tour»), и по частям (свойство)
  for (const w of [...words]) for (const part of w.split(".")) words.add(part);
  return {
    has: (word) => words.has(word),
    // Поток ассистента идёт мимо функций контракта, адресом: stream("/assist/turns")
    calls: ({ operationId, url }) => calls.has(operationId) || texts.some((t) => t.includes(`("${url}"`)),
  };
}

const text = (label) => (typeof label === "string" ? label : (label?.text ?? ""));
/** Первая фраза описания, без «С 0.50.0, необязательно.» */
const about = (s) => {
  const said = text(s["x-label"]) || s.summary || s.description || "";
  const own = said.replace(/^С \d+\.\d+\.\d+( \([^)]*\)|, необязательно)?[.:]\s*/, "");
  const first = own.split(/(?<=[^.])\.\s|\n|: /)[0];
  return first.length > 110 ? `${first.slice(0, 109)}…` : first;
};

// ── Отчёт ──
/** Система и код консоли читаются секунду: один раз на процесс */
const kept = new Map();
const once = (key, read) => kept.get(key) ?? kept.set(key, read()).get(key);

/** Что из полей команды или действия не заполняли: одной строкой «поля: …» */
function partly(properties, values) {
  const f = new Fields(schemas);
  f.walk({ properties }, values, "·");
  const left = f.gaps().map((g) => g.id.slice(2) + (g.why ? ` (${g.why})` : ""));
  return left.length ? `поля: ${left.join(", ")}` : null;
}

/**
 * tests — файлы e2e/requests.ts. Возвращает разделы: { title, total, never, gaps: [{ id, about, why, absent }] }. never —
 * сколько из total не отправлял никто: строка про целый объект закрывает все его поля.
 */
export function report(tests, system = once("system", readSystem), code = once("code", consoleCode)) {
  const passed = tests.filter((t) => t.status === "passed");
  const writes = passed.flatMap((t) =>
    t.sent
      .filter((r) => r.m !== "GET")
      .map((r) => {
        const [p, query] = r.p.split("?");
        return { ...r, p, query: new URLSearchParams(query), test: `${t.test} › ${t.title}`, kinds: t.kinds };
      }),
  );
  const real = writes.filter((w) => !w.mocked);

  // 1. Операции
  const called = new Set(real.map((w) => operationOf(w)?.operationId));
  const faked = new Set(writes.map((w) => operationOf(w)?.operationId));
  const ops = operations
    .filter((o) => !called.has(o.operationId))
    .map((o) => ({
      id: `${o.m} ${o.url}`,
      about: about(o),
      why: faked.has(o.operationId) ? "только с ответом теста" : "",
      absent: !code.calls(o),
    }));

  // 2. Поля запросов, кроме свойств объектов: их описывает вид
  const bodies = new Fields(schemas, { booleans: true });
  for (const o of operations) {
    const own = real.filter((w) => operationOf(w) === o);
    if (!own.length) continue;
    const schema = o.requestBody?.content?.["application/json"]?.schema;
    const values = own.flatMap((w) => (w.b === undefined ? [] : [[w.b, w.test]]));
    if (schema && values.length) bodies.walk(schema, values, o.operationId);
    const asked = (o.parameters ?? []).filter((q) => q.in === "query");
    bodies.walk(
      { properties: Object.fromEntries(asked.map((q) => [`?${q.name}`, { ...q.schema, description: q.description }])) },
      // true в адресе — текст: сверяем как логическое
      own.map((w) => [
        Object.fromEntries([...w.query].map(([k, v]) => [`?${k}`, v === "true" || (v !== "false" && v)])),
        w.test,
      ]),
      o.operationId,
    );
  }
  // Имя поля — последнее в пути. У варианта (вид шага) — его признак (control: "abort"): имени схемы в коде нет
  const known = (g) => {
    if (g.at)
      return code.has(
        g.id
          .split(".")
          .pop()
          .replace(/^\?|\[\]$/g, ""),
      );
    const signs = Object.values(g.schema.properties ?? {}).flatMap((p) => (p.enum?.length === 1 ? p.enum : []));
    return !signs.length || signs.some((x) => code.has(String(x)));
  };
  // Поля действий правил — в разделе «Действия правил», по каждому действию
  const fields = bodies
    .gaps()
    .filter((g) => g.at !== "RuleAction")
    .map((g) => ({ id: g.id, at: g.at, about: about(g.schema), why: g.why, absent: !known(g) }));
  const ruleFields = [...bodies.fields.values()].filter((f) => f.at === "RuleAction").length;

  // 3. Объекты: что создавали, меняли и какие команды давали
  const touched = [];
  const acted = [];
  const rules = [];
  const lost = [];
  const create = (u, test) => {
    touched.push([u.kind, u.properties ?? {}, test]);
    for (const c of u.children ?? []) create(c, test);
  };
  for (const { m, p, b, test, kinds } of real) {
    const kindOf = (uid) => {
      const kind = kinds[uid] ?? system.units.get(uid);
      if (!kind) lost.push(`${uid} (${test})`);
      return kind ?? "";
    };
    const [, own] = /^\/units\/([^/]+)$/.exec(p) ?? [];
    const [, of, target, action] = /^\/(units|kinds)\/([^/]+)\/actions\/([^/]+)$/.exec(p) ?? [];
    if (m === "POST" && p === "/units") for (const u of b.items) create(u, test);
    if (m === "PATCH" && own) touched.push([kindOf(decodeURIComponent(own)), b.properties ?? {}, test]);
    if (action) {
      const id = decodeURIComponent(target);
      acted.push([of === "kinds" ? id : kindOf(id), decodeURIComponent(action), b?.params ?? {}, test]);
    }
    if (p === "/operations")
      for (const i of b.items) {
        if (i.createUnit) create(i.createUnit, test);
        if (i.patch) touched.push([kindOf(i.uid), i.patch.properties ?? {}, test]);
        if (i.action) acted.push([kindOf(i.uid), i.action, i.params ?? {}, test]);
        if (i.createRule) rules.push([i.createRule, test]);
      }
    if (/^\/rules(\/[^/]+)?$/.test(p) && isObject(b)) rules.push([b, test]);
  }
  const kinds = [...system.kinds.values()];
  const props = new Fields(schemas);
  const commands = [];
  let commandCount = 0;
  for (const k of kinds) {
    const values = touched.filter(([kind]) => kind === k.kind).map(([, value, test]) => [value, test]);
    props.walk({ properties: k.properties }, values, k.kind);
    for (const a of k.actions) {
      if (a.ruleOnly) continue;
      commandCount += 1;
      const given = acted
        .filter(([kind, id]) => kind === k.kind && id === a.id)
        .map(([, , params, test]) => [params, test]);
      const why = given.length ? partly(a.params?.properties ?? {}, given) : "";
      // Команду объекта карточка показывает у любого вида (form/Commands.tsx)
      const absent = !(a.scope ?? ["unit"]).includes("unit") && !code.has(a.id);
      if (why !== null) commands.push({ id: `${k.kind} · ${a.id}`, about: text(a.label), why, absent });
    }
  }
  // Вида не касался никто — одна строка на вид, а не на каждое поле
  const untouched = kinds.filter(
    (k) => !props.sent.has(k.kind) && (Object.keys(k.properties).length || k.capabilities?.includes("create")),
  );
  const objects = [
    ...untouched.map((k) => ({
      id: k.kind,
      about: text(k.label),
      why: `объект не создавали и не меняли, полей: ${String(Object.keys(k.properties).length)}`,
      absent: false,
    })),
    ...props.gaps().map((g) => ({ id: g.id, about: about(g.schema), why: g.why, absent: false })),
  ];

  // 4. Действия правил: команда объекта (у каждого вида — своя строка) или действие системы
  const steps = [];
  const dig = (v, test) => {
    if (Array.isArray(v)) for (const x of v) dig(x, test);
    if (!isObject(v)) return;
    if (v.type === "unitAction") {
      const uids = (v.target?.include ?? []).filter((t) => !t.area).map((t) => t.uid);
      const targets = new Set(uids.map((uid) => system.units.get(uid)).filter(Boolean));
      steps.push({ id: v.action, targets, value: [v.params ?? {}, test] });
    } else if (v.source && v.action)
      steps.push({ id: `${v.source}.${v.action}`, targets: new Set(), value: [v, test] });
    for (const x of Object.values(v)) dig(x, test);
  };
  for (const [r, test] of rules) dig(r.steps, test);
  const catalog = [
    ...kinds.flatMap((k) =>
      k.actions.flatMap((a) =>
        a.ruleAction ? [{ id: a.id, kind: k.kind, about: text(a.label), properties: a.params?.properties ?? {} }] : [],
      ),
    ),
    ...[...system.ruleActions].map(([id, a]) => ({
      id,
      about: text(a.label),
      properties: Object.fromEntries(a.fields.map((f) => [f.id, f.schema ?? {}])),
    })),
  ];
  const actions = catalog.flatMap(({ id, kind, about, properties }) => {
    const same = steps.filter((s) => s.id === id);
    const only = catalog.filter((a) => a.id === id).length === 1;
    const own = same.filter((s) => !kind || only || s.targets.has(kind));
    // Цель шага — область или объект из события: вида в запросе нет
    const vague = !own.length && same.some((s) => !s.targets.size);
    const why = own.length
      ? partly(
          properties,
          own.map((s) => s.value),
        )
      : vague
        ? "вид цели неизвестен: область или объект из события"
        : "";
    return why === null ? [] : [{ id: kind ? `${kind} · ${id}` : id, about, why, absent: false }];
  });

  // Вид или действие, которых нет ни в одном наборе: отчёт о них ничего не скажет
  const strangers = [
    ...real.filter((w) => !operationOf(w)).map((w) => `${w.m} ${w.p}`),
    ...[...touched, ...acted].map(([kind]) => kind).filter((k) => k && !system.kinds.has(k) && !TEST_KIND.test(k)),
    ...steps
      .map((s) => s.id)
      .filter((id) => !catalog.some((a) => a.id === id))
      .map((id) => `действие правила ${id}`),
  ];
  const nobody = (gaps) => gaps.filter((g) => !isWeak(g) && !g.absent).length;
  return {
    tests: {
      passed: passed.length,
      failed: tests.filter((t) => t.status !== "passed" && t.status !== "skipped").map((t) => t.test),
    },
    strangers: [...new Set(strangers)],
    lost,
    strange: [...bodies.strange, ...props.strange],
    sections: [
      { title: "Операции API", total: operations.length, never: nobody(ops), gaps: ops },
      {
        title: "Поля объектов",
        total: props.fields.size,
        never: props.unsent + nobody(objects.slice(untouched.length)),
        gaps: objects,
      },
      { title: "Команды объектов", total: commandCount, never: nobody(commands), gaps: commands },
      { title: "Действия правил", total: catalog.length, never: nobody(actions), gaps: actions },
      {
        title: "Поля остальных запросов",
        total: bodies.fields.size - ruleFields,
        never: bodies.unsent + nobody(fields.filter((g) => g.at)),
        gaps: fields,
      },
    ],
  };
}

/** Одно и то же поле соседних схем (RuleCreate, RuleWrite) — одной строкой. Поля объектов не склеиваем: вид важен */
function joined(gaps) {
  const out = new Map();
  for (const g of gaps) {
    const key = g.at ? JSON.stringify([g.id.slice(g.at.length), g.about, g.why]) : g.id;
    if (out.has(key)) out.get(key).also.push(g.at);
    else out.set(key, { ...g, also: [] });
  }
  return [...out.values()];
}
const line = (g) =>
  `- \`${g.id}\`${g.about ? ` — ${g.about}` : ""}${g.why ? ` · ${g.why}` : ""}${g.also.length ? ` (и ${g.also.join(", ")})` : ""}`;
const block = (title, gaps) =>
  gaps.length
    ? [`<details><summary>${title}: ${String(gaps.length)}</summary>`, "", ...gaps.map(line), "", "</details>", ""]
    : [];
/** «Всегда одно значение» и «нет значения списка» — слабее: поле отправляли */
const isWeak = (g) => /^(всегда|нет:|поля:|вид цели)/.test(g.why);

export function markdown({ tests, strangers, strange, lost, sections }) {
  const rows = sections.map((s) => {
    const real = s.gaps.filter((g) => !g.absent);
    return {
      ...s,
      nobody: joined(real.filter((g) => !isWeak(g))),
      weak: joined(real.filter(isWeak)),
      absent: joined(s.gaps.filter((g) => g.absent)),
    };
  });
  return [
    "# Что не проверил ни один сценарий",
    "",
    `Запросы ${String(tests.passed)} прошедших тестов.${tests.failed.length ? ` Не прошли ${String(tests.failed.length)}, их запросы не в счёте: ${[...new Set(tests.failed)].join(", ")}.` : ""}`,
    "«Не отправлял никто» — функцию точно никто не проверил. Обратное неверно: сценарий мог не сверить результат.",
    "А запись, которую консоль шлёт целиком (правило, пользователь, расписание), несёт и поля, которых сценарий не менял.",
    "",
    "| Раздел | Всего | Не отправлял никто |",
    "|---|---|---|",
    ...rows.map((s) => `| ${s.title} | ${String(s.total)} | ${String(s.never)} |`),
    "",
    ...rows.flatMap((s) => [
      `## ${s.title}`,
      "",
      ...block("Не отправлял никто", s.nobody),
      ...block("Отправляли не всё: одно и то же значение или не все варианты", s.weak),
      ...block("Консоль этого не делает: имени нет в её коде", s.absent),
    ]),
    ...(strangers.length
      ? ["## Нет в контракте и в наборах demo и agents: в счёт не идёт", "", ...strangers.map((x) => `- \`${x}\``), ""]
      : []),
    ...(strange.length ? ["## Значения не по схеме контракта", "", ...strange.map((x) => `- ${x}`), ""] : []),
    ...(lost.length
      ? [`Вид объекта не узнали у ${String(lost.length)} записей, в счёт они не идут: ${lost.join(", ")}.`, ""]
      : []),
  ].join("\n");
}

// ── Запуск ──
/** Записи последней ночи: артефакт test-requests */
function fromCi() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-requests-"));
  const gh = (...args) => execFileSync("gh", args, { cwd: webui, encoding: "utf8", timeout: 120_000 });
  const { artifacts } = JSON.parse(gh("api", "repos/{owner}/{repo}/actions/artifacts?name=test-requests&per_page=30"));
  const last = artifacts
    .filter((a) => !a.expired && a.workflow_run?.head_branch === "main")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!last) throw new Error("В CI записей ещё нет: их кладёт ночная «Карта тестов»");
  gh("run", "download", String(last.workflow_run.id), "-n", "test-requests", "-D", dir);
  console.log(`Записи из CI: ${last.workflow_run.head_sha.slice(0, 8)}, ${last.created_at.slice(0, 16)}`);
  return dir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const dir = argv.includes("--ci") ? fromCi() : REQUESTS;
  if (!fs.existsSync(dir))
    throw new Error(`Нет записей в ${dir}: прогони сценарии с REQUESTS=1 или возьми ночные — --ci`);
  const tests = fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  if (!tests.some((t) => t.status === "passed")) throw new Error(`В ${dir} нет ни одного прошедшего теста`);
  const out = markdown(report(tests));
  const file = argv.includes("--md") ? argv[argv.indexOf("--md") + 1] : null;
  if (file === undefined) throw new Error("--md: назови файл");
  if (file) fs.appendFileSync(file, `${out}\n`);
  else console.log(out);
  // У встроенного сервера идут часы: сам процесс не закончится
  process.exit(0);
}
