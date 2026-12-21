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

  constructor(schemas) {
    this.#schemas = schemas;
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
    for (const [key, prop] of Object.entries(props)) {
      const [inner] = this.#resolve(prop);
      if (inner.readOnly || prop.readOnly || prop.deprecated || inner.const !== undefined) continue;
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
      const missing = (schema.enum ?? schema.items?.enum ?? []).filter(
        (e) => e !== null && !full.some(([v]) => v === e || (Array.isArray(v) && v.includes(e))),
      );
      const why = !values.length
        ? ""
        : !full.length
          ? "только пустое"
          : kinds.size === 1 && new Set(full.map(([, test]) => test)).size >= SAME && schema.enum?.length !== 1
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

/** Встроенный сервер на наборе demo, без порта: виды, справочник и схемы объектов */
function server() {
  const require = createRequire(import.meta.url);
  globalThis.window = globalThis;
  for (const f of ["contract", "kinds", "units", "profiles", "server"]) require(path.join(api, `${f}.js`));
  const it = globalThis.ConsolemServer.create({
    fixture: require(path.join(api, "fixtures/demo.json")),
    openapi,
    testSupport: true,
  });
  return (url) => {
    const res = it.handle("GET", url);
    if (res.status !== 200) throw new Error(`GET ${url} → ${String(res.status)}`);
    return typeof res.body === "string" ? JSON.parse(res.body) : res.body;
  };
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

/** Код консоли одним текстом: имени нет в нём — консоль этого не делает, сценарий тут не поможет */
function consoleCode() {
  const src = path.join(webui, "src");
  const files = fs
    .readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.(test|stories)\.tsx?$/.test(f) && !f.includes(path.join("api", "gen")));
  const words = new Set(files.flatMap((f) => fs.readFileSync(path.join(src, f), "utf8").match(/[\w.]+/g) ?? []));
  // camera.ptz → и целиком (код команды «ptz.tour»), и по частям (свойство)
  for (const w of [...words]) for (const part of w.split(".")) words.add(part);
  return (word) => words.has(word);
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
/** tests — файлы e2e/requests.ts. Возвращает разделы: { title, note, total, gaps: [{ id, about, why, absent }] } */
export function report(tests, get = server(), inConsole = consoleCode()) {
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
      absent: !inConsole(o.operationId),
    }));

  // 2. Поля запросов, кроме свойств объектов: их описывает вид
  const bodies = new Fields(schemas);
  for (const o of operations) {
    const own = real.filter((w) => operationOf(w) === o);
    if (!own.length) continue;
    const schema = o.requestBody?.content?.["application/json"]?.schema;
    const values = own.flatMap((w) => (w.b === undefined ? [] : [[w.b, w.test]]));
    if (schema && values.length) bodies.walk(schema, values, o.operationId);
    const asked = (o.parameters ?? []).filter((q) => q.in === "query");
    bodies.walk(
      { properties: Object.fromEntries(asked.map((q) => [`?${q.name}`, { ...q.schema, description: q.description }])) },
      own.map((w) => [Object.fromEntries([...w.query].map(([k, v]) => [`?${k}`, v])), w.test]),
      o.operationId,
    );
  }
  const name = (id) =>
    id
      .split(".")
      .pop()
      .replace(/^\?|\[\]$/g, "");
  const fields = bodies
    .gaps()
    // Поля действий правил — в разделе «Действия правил», по каждому действию
    .filter((g) => g.at !== "RuleAction")
    .map((g) => ({ id: g.id, at: g.at, about: about(g.schema), why: g.why, absent: !inConsole(name(g.id)) }));

  // 3. Объекты: что создавали, меняли и какие команды давали
  const made = [];
  const patched = [];
  const acted = [];
  const lost = [];
  const create = (u, test) => {
    made.push([u.kind, u.properties ?? {}, test]);
    for (const c of u.children ?? []) create(c, test);
  };
  const rules = [];
  for (const { m, p, b, test, kinds } of real) {
    const uid = decodeURIComponent(/^\/units\/([^/]+)/.exec(p)?.[1] ?? "");
    const kindOf = (id) => {
      if (!kinds[id]) lost.push(`${id} (${test})`);
      return kinds[id] ?? "";
    };
    const command = /^\/(units|kinds)\/([^/]+)\/actions\/([^/]+)$/.exec(p);
    if (m === "POST" && p === "/units") for (const u of b.items) create(u, test);
    if (m === "PATCH" && uid) patched.push([kindOf(uid), b.properties ?? {}, test]);
    if (command) {
      const kind = decodeURIComponent(command[2]);
      acted.push([command[1] === "kinds" ? kind : kindOf(kind), decodeURIComponent(command[3]), b?.params ?? {}, test]);
    }
    if (p === "/operations")
      for (const i of b.items) {
        if (i.createUnit) create(i.createUnit, test);
        if (i.patch) patched.push([kindOf(i.uid), i.patch.properties ?? {}, test]);
        if (i.action) acted.push([kindOf(i.uid), i.action, i.params ?? {}, test]);
        if (i.createRule) rules.push([i.createRule, test]);
      }
    if (/^\/rules(\/[^/]+)?$/.test(p) && isObject(b)) rules.push([b, test]);
  }
  const kinds = get("/kinds").items.filter((k) => !TEST_KIND.test(k.kind));
  const props = new Fields(schemas);
  const commands = [];
  let commandCount = 0;
  const cards = new Map();
  for (const k of kinds) {
    // Схема бывает у каждого объекта своя (schemaPerUnit): берём поля всех
    const own = k.schemaPerUnit
      ? get(`/units?kind=${encodeURIComponent(k.kind)}&limit=1000`).items.map((u) =>
          get(`/units/${encodeURIComponent(u.uid)}/schema`),
        )
      : [];
    const all = Object.assign({}, ...[...own, k.schema ?? {}].map((s) => s.properties ?? {}));
    const editable = Object.fromEntries(
      Object.entries(all).filter(([, p]) => !p["x-hidden"] && !p["x-dev"] && !p["x-future"]),
    );
    const of = (list) => list.filter(([kind]) => kind === k.kind).map(([, value, test]) => [value, test]);
    props.walk({ properties: editable }, [...of(made), ...of(patched)], k.kind);
    cards.set(k.kind, k);
    for (const a of k.actions ?? []) {
      if (a.ruleOnly) continue;
      commandCount += 1;
      if (!acted.some(([kind, id]) => kind === k.kind && id === a.id))
        commands.push({
          id: `${k.kind} · ${a.id}`,
          about: text(a.label),
          why: "",
          // Команду объекта карточка показывает у любого вида (form/Commands.tsx)
          absent: !(a.scope ?? ["unit"]).includes("unit") && !inConsole(a.id),
        });
    }
  }
  // Вида не касался никто — одна строка на вид, а не на каждое поле
  const untouched = kinds.filter(
    (k) => !props.sent.has(k.kind) && [...props.fields.values()].some((f) => f.at === k.kind),
  );
  const objects = [
    ...untouched.map((k) => ({
      id: k.kind,
      about: text(k.label),
      why: `объект не создавали и не меняли, полей: ${String([...props.fields.values()].filter((f) => f.at === k.kind).length)}`,
      absent: false,
    })),
    ...props.gaps().map((g) => ({ id: g.id, about: about(g.schema), why: g.why, absent: false })),
  ];

  // 4. Действия правил: команда объекта или действие системы
  const used = new Map();
  const dig = (v, test) => {
    if (Array.isArray(v)) for (const x of v) dig(x, test);
    if (!isObject(v)) return;
    const id = v.type === "unitAction" ? v.action : v.source && v.action ? `${v.source}.${v.action}` : null;
    if (id) used.set(id, [...(used.get(id) ?? []), v]);
    for (const x of Object.values(v)) dig(x, test);
  };
  for (const [r, test] of rules) dig(r.steps, test);
  const catalog = new Map();
  for (const k of kinds)
    for (const a of k.actions ?? [])
      if (a.ruleAction) {
        const had = catalog.get(a.id) ?? { about: text(a.label), kinds: [], fields: new Set() };
        had.kinds.push(k.kind);
        for (const f of Object.keys(a.params?.properties ?? {})) had.fields.add(f);
        catalog.set(a.id, had);
      }
  for (const a of get("/reference").ruleActions)
    catalog.set(`${a.source}.${a.action}`, {
      about: text(a.label),
      kinds: [],
      fields: new Set(a.fields.map((f) => f.id)),
    });
  const actions = [...catalog].flatMap(([id, a]) => {
    const seen = used.get(id);
    const said = [a.about, a.kinds.join(", ")].filter(Boolean).join(" — ");
    if (!seen) return [{ id, about: said, why: "", absent: false }];
    const never = [...a.fields].filter((f) => !seen.some((s) => !isEmpty(s[f] ?? s.params?.[f])));
    return never.length ? [{ id, about: said, why: `поля: ${never.join(", ")}`, absent: false }] : [];
  });

  return {
    tests: {
      passed: passed.length,
      failed: tests.filter((t) => t.status !== "passed" && t.status !== "skipped").map((t) => t.test),
    },
    strangers: [...new Set(real.filter((w) => !operationOf(w)).map((w) => `${w.m} ${w.p}`))],
    lost,
    strange: [...bodies.strange, ...props.strange],
    sections: [
      { title: "Операции API", total: operations.length, gaps: ops },
      { title: "Поля объектов", total: props.fields.size, gaps: objects },
      { title: "Команды объектов", total: commandCount, gaps: commands },
      { title: "Действия правил", total: catalog.size, gaps: actions },
      { title: "Поля остальных запросов", total: bodies.fields.size, gaps: fields },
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
const isWeak = (g) => /^(всегда|нет:|поля:)/.test(g.why);

export function markdown({ tests, strangers, strange, lost, sections }) {
  const rows = sections.map((s) => {
    const real = s.gaps.filter((g) => !g.absent);
    return {
      ...s,
      never: joined(real.filter((g) => !isWeak(g))),
      weak: joined(real.filter(isWeak)),
      absent: joined(s.gaps.filter((g) => g.absent)),
    };
  });
  return [
    "# Что не проверил ни один сценарий",
    "",
    `Запросы ${String(tests.passed)} прошедших тестов.${tests.failed.length ? ` Не прошли ${String(tests.failed.length)}, их запросы не в счёте: ${[...new Set(tests.failed)].join(", ")}.` : ""}`,
    "«Не отправлял» — функцию точно никто не проверил. Обратное неверно: отправленное поле сценарий мог и не проверить.",
    "",
    "| Раздел | Всего | Не отправлял никто | Отправляли не всё | Консоль этого не делает |",
    "|---|---|---|---|---|",
    ...rows.map(
      (s) =>
        `| ${s.title} | ${String(s.total)} | ${String(s.never.length)} | ${String(s.weak.length)} | ${String(s.absent.length)} |`,
    ),
    "",
    ...rows.flatMap((s) => [
      `## ${s.title}`,
      "",
      ...block("Не отправлял никто", s.never),
      ...block("Отправляли не всё: одно и то же значение или не все варианты", s.weak),
      ...block("Консоль этого не делает: имени нет в её коде", s.absent),
    ]),
    ...(strangers.length ? ["## Запросы вне контракта", "", ...strangers.map((x) => `- \`${x}\``), ""] : []),
    ...(strange.length ? ["## Значения не по схеме контракта", "", ...strange.map((x) => `- ${x}`), ""] : []),
    ...(lost.length
      ? [`Вид объекта не узнали у ${String(lost.length)} записей: объект удалён до конца теста.`, ""]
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
  const out = markdown(report(tests));
  const file = argv.includes("--md") ? argv[argv.indexOf("--md") + 1] : null;
  if (file) fs.appendFileSync(file, `${out}\n`);
  else console.log(out);
  // У встроенного сервера идут часы: сам процесс не закончится
  process.exit(0);
}
