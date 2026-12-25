// Карта тестов: функция исходника → тесты, которые её выполнили; выбор тестов по правке (docs/tests-reorg.md, 4.2, О11, О12).
//   node tools/test-map.mjs map      — сборка e2e с картами исходников, new-chromium с покрытием (COV=1), запись e2e/map.json;
//       тот же прогон пишет запросы каждого сценария (REQUESTS=1, e2e/requests.ts)
//   node tools/test-map.mjs build    — только разобрать записанное покрытие в e2e/map.json
//   node tools/test-map.mjs changed  — изменённое против origin/main → тесты → прогон (pnpm e2e:changed)
//       --files   выбор по целым файлам (перед push, У2); без него — по функциям (правка, У1)
//       --dry     только сказать, что выбрано и почему
//       --base X  с чем сравнивать (по умолчанию origin/main)
//       --all     весь набор: только при переносе прототипа (check_changed.py --full), с защитой и очередью e2e/full-run.ts
//       --last-failed  только упавшие в прошлый раз
//   node tools/test-map.mjs proto NN — сценарии прототипа и задетых им экранов, в его копии dist/proto/NN (proto-check.mjs)
//       --own     только сценарии прототипа; --last-failed и --dry — как выше
// Весь набор выбор не берёт: правка задела общее или большую часть набора — идут основные сценарии (MAIN),
// остальное проверяет CI на каждый push, и сайт ждёт его. Свежую карту раз в сутки берут из CI (нужен gh).
// Карта объединяется с прошлой: файл, который не менялся, сохраняет прежние связи. Тест, который упал, в карту не идёт.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const webui = path.resolve(import.meta.dirname, "..");
const repo = path.resolve(webui, "..");
const COV = path.join(webui, "node_modules/.cache/test-map/cov");
/** Запросы всех сценариев (e2e/requests.ts): их пишет тот же прогон */
const REQUESTS = path.join(webui, "node_modules/.cache/test-map/requests");
const MAP = path.join(webui, "e2e/map.json");
const DIST = path.join(webui, "dist/e2e");

// Обходят почти весь код, но проверяют только общие признаки: нет «утверждающего» теста сверх них — ещё основные сценарии
const BROAD = /^e2e\/react\/(walk|learn|undeclared|writable|crawl-diffs[^/]*)\.spec\.ts(:|$)/;

/** Обходы всей консоли — до половины времени проверки: локально они идут, только когда файл больше ничем не проверен.
 * Обходы видов (docs/tests-reorg.md, 10.6): переименование и включение каждого (Ц-3), поля каждой карточки (Ц-4), каждое действие правила, поле «Опций» и заказа экспорта, поля детектора и камеры (Ц-6) — тоже */
const LONG =
  /^e2e\/(react\/(walk|learn|undeclared|writable)|goals\/(rename-enable|fields|detector-fields|camera-params|create-delete|rule-actions|options|export-order))\.spec\.ts(:|$)/;

/** Основные сценарии: по одному-двум файлам на раздел консоли, около минуты. Обходы (LONG) — в CI и при переносе. */
export const MAIN = [
  "app/detector-rule",
  "app/hardware",
  "app/motion-rule",
  "app/queue-busy",
  "react/access",
  "react/add",
  "react/behaviour",
  "react/builds",
  "react/camera",
  "react/detector",
  "react/domain",
  "react/foreign-edits",
  "react/form",
  "react/journal",
  "react/menu",
  "react/rules",
  "react/scenario-cards",
  "react/search",
  "react/server",
  "react/stand",
  "react/storage",
  "react/tree",
].map((f) => `e2e/${f}.spec.ts`);
/** Задето больше этой доли набора — вместо них основные сценарии */
const MOST = 1 / 3;

const sha = (text) => createHash("sha1").update(text).digest("hex").slice(0, 16);
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 });

// ── Карты исходников ──
const B64 = Object.fromEntries(
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].map((c, i) => [c, i]),
);
/** mappings → по строкам сборки: [столбец сборки, номер исходника, строка исходника (с 0)]. */
function decode(mappings) {
  const lines = [];
  let src = 0;
  let line = 0;
  let col = 0;
  for (const text of mappings.split(";")) {
    const segs = [];
    let gen = 0;
    for (const seg of text.split(",")) {
      if (!seg) continue;
      const v = [];
      let value = 0;
      let shift = 0;
      for (const c of seg) {
        const d = B64[c];
        value += (d & 31) << shift;
        if (d & 32) shift += 5;
        else {
          v.push(value & 1 ? -(value >> 1) : value >> 1);
          value = 0;
          shift = 0;
        }
      }
      gen += v[0];
      if (v.length < 4) continue;
      src += v[1];
      line += v[2];
      col += v[3];
      segs.push([gen, src, line]);
    }
    lines.push(segs);
  }
  return lines;
}

/** Файл сборки → поиск места в исходнике по смещению. */
function locator(jsFile) {
  const code = fs.readFileSync(jsFile, "utf8");
  const mapFile = `${jsFile}.map`;
  if (!fs.existsSync(mapFile)) return null;
  const map = JSON.parse(fs.readFileSync(mapFile, "utf8"));
  const sources = map.sources.map((s) =>
    path.relative(webui, path.resolve(path.dirname(mapFile), map.sourceRoot ?? "", s)).replaceAll(path.sep, "/"),
  );
  const starts = [0];
  for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) starts.push(i + 1);
  const lines = decode(map.mappings);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    const col = offset - starts[lo];
    const segs = lines[lo] ?? [];
    // Последний отрезок, который начинается не правее col (строка сборки длинная: двоичный поиск)
    let a = 0;
    let b = segs.length - 1;
    while (a < b) {
      const mid = (a + b + 1) >> 1;
      if (segs[mid][0] <= col) a = mid;
      else b = mid - 1;
    }
    const best = segs[a] ?? null;
    return best ? { file: sources[best[1]], line: best[2] + 1 } : null;
  };
}

// ── Построение карты ──
function readMap() {
  return fs.existsSync(MAP) ? JSON.parse(fs.readFileSync(MAP, "utf8")) : { files: {}, tests: {} };
}

const DAY = 24 * 3_600_000;
/** Карта старше суток или её нет — взять последнюю из CI. Не вышло — работаем с той, что есть. Спрашиваем не чаще раза в час. */
function freshMap() {
  const age = fs.existsSync(MAP) ? Date.now() - Date.parse(readMap().built) : Infinity;
  const asked = path.join(webui, "node_modules/.cache/test-map/asked");
  const recent = fs.existsSync(asked) && Date.now() - fs.statSync(asked).mtimeMs < DAY / 24;
  if (process.env.CI || age < DAY || recent) return;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-map-"));
  const gh = (...args) =>
    execFileSync("gh", args, { cwd: repo, encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
  try {
    const { artifacts } = JSON.parse(gh("api", "repos/{owner}/{repo}/actions/artifacts?name=test-map&per_page=30"));
    const last = artifacts
      .filter((a) => !a.expired && a.workflow_run?.head_branch === "main")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!last) throw new Error("в CI карты ещё нет");
    gh("run", "download", String(last.workflow_run.id), "-n", "test-map", "-D", temp);
    const map = JSON.parse(fs.readFileSync(path.join(temp, "map.json"), "utf8"));
    if (Date.now() - Date.parse(map.built) < age) fs.copyFileSync(path.join(temp, "map.json"), MAP);
    console.log(`Карта из CI: ${map.commit}, ${map.built.slice(0, 16)}`);
  } catch (e) {
    console.log(
      `Карту из CI взять не вышло (${
        String(e.stderr || e.message)
          .trim()
          .split("\n")[0]
      }); ${fs.existsSync(MAP) ? "выбираю по прежней" : "без неё идут основные сценарии"}`,
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(asked), { recursive: true });
    fs.writeFileSync(asked, "");
  }
}

function build() {
  if (!fs.existsSync(COV)) throw new Error(`Нет покрытия в ${COV}: сначала node tools/test-map.mjs map`);
  const locators = new Map();
  const at = (file) => {
    // Адрес бывает с меткой ?v=…
    if (!locators.has(file)) {
      const find = locator(path.join(DIST, file.replace(/[?#].*$/, "")));
      // Одни и те же функции у сотен тестов: место по смещению — один раз
      const seen = new Map();
      const once = (offset) => {
        if (!seen.has(offset)) seen.set(offset, find(offset));
        return seen.get(offset);
      };
      locators.set(file, find && once);
    }
    return locators.get(file);
  };
  /** файл → "начало-конец" → тесты */
  const fresh = {};
  const tests = {};
  for (const name of fs.readdirSync(COV)) {
    const rec = JSON.parse(fs.readFileSync(path.join(COV, name), "utf8"));
    tests[rec.test] = { title: rec.title, ms: Math.max(rec.ms, tests[rec.test]?.ms ?? 0) };
    for (const { file, fns } of rec.scripts) {
      const find = at(file);
      if (!find) continue;
      for (const [s, e] of fns) {
        const a = find(s);
        const b = find(Math.max(s, e - 1));
        if (!a || !b || a.file !== b.file || !a.file.startsWith("src/") || b.line < a.line) continue;
        const key = `${String(a.line)}-${String(b.line)}`;
        ((fresh[a.file] ??= {})[key] ??= new Set()).add(rec.test);
      }
    }
  }
  const old = readMap();
  const files = {};
  const hashOf = (f) => (fs.existsSync(path.join(webui, f)) ? sha(fs.readFileSync(path.join(webui, f))) : null);
  for (const [f, fns] of Object.entries(fresh)) {
    const hash = hashOf(f);
    const prev = old.files[f]?.hash === hash ? old.files[f].fns : {};
    const out = {};
    for (const key of new Set([...Object.keys(fns), ...Object.keys(prev)]))
      out[key] = [...new Set([...(fns[key] ?? []), ...(prev[key] ?? [])])].sort();
    files[f] = { hash, fns: out };
  }
  // Ночной сбой не рвёт связи: файл, который не менялся и в этот раз не попал в карту, остаётся с прежними
  for (const [f, entry] of Object.entries(old.files)) if (!files[f] && hashOf(f) === entry.hash) files[f] = entry;
  const map = {
    built: new Date().toISOString(),
    commit: git("rev-parse", "--short", "HEAD").trim(),
    files,
    tests: { ...old.tests, ...tests },
  };
  fs.writeFileSync(MAP, `${JSON.stringify(map)}\n`);
  const fns = Object.values(files).reduce((n, f) => n + Object.keys(f.fns).length, 0);
  console.log(
    `Карта: ${MAP} — ${String(Object.keys(files).length)} файлов src, ${String(fns)} функций, ${String(Object.keys(tests).length)} тестов в этом прогоне`,
  );
}

function mapRun() {
  fs.rmSync(COV, { recursive: true, force: true });
  fs.rmSync(REQUESTS, { recursive: true, force: true });
  const run = (cmd, args, env = {}) =>
    spawnSync(cmd, args, { cwd: webui, stdio: "inherit", env: { ...process.env, ...env } }).status ?? 1;
  if (run("pnpm", ["exec", "vite", "build", "--mode", "e2e", "--sourcemap"])) process.exit(1);
  if (run("pnpm", ["build"])) process.exit(1);
  const code = run("pnpm", ["exec", "playwright", "test", "--project=new-chromium"], {
    COV: "1",
    REQUESTS: "1",
    CONSOLEM_FULL: "1",
  });
  build();
  // Сборку без карт исходников — обратно: её берут обычные прогоны
  run("pnpm", ["exec", "vite", "build", "--mode", "e2e"]);
  process.exit(code);
}

// ── Выбор по правке ──
/** Изменённые файлы против base: строки старой (как в карте) и новой стороны. */
function changes(base) {
  const from = git("merge-base", base, "HEAD").trim();
  const out = new Map();
  const touch = (f) => {
    if (!out.has(f)) out.set(f, { old: [], added: [], removed: [], whole: false });
    return out.get(f);
  };
  let cur = null;
  for (const line of git("diff", "-U0", "--no-color", "--no-renames", from, "--").split("\n")) {
    const m = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
    if (m) {
      cur = touch(m[2]);
      continue;
    }
    if (!cur) continue;
    const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (h) {
      const a = Number(h[1]);
      const n = h[2] === undefined ? 1 : Number(h[2]);
      // Вставка между строками a и a+1 задевает обе
      cur.old.push(n ? [a, a + n - 1] : [a, a + 1]);
    } else if (line.startsWith("+") && !line.startsWith("+++")) cur.added.push(line.slice(1));
    else if (line.startsWith("-") && !line.startsWith("---")) cur.removed.push(line.slice(1));
  }
  for (const f of git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean)) touch(f).whole = true;
  return { from, files: out };
}

const IGNORE_LINE = /^\s*($|\/\/|\/\*|\*|import\b|export (type|interface)\b|}\s*from\b)/;

/** Что запускать по каждому изменённому файлу (таблица путей 4.2). wide — задето общее; own — сценарии из самой правки. */
function select({ files: changed, from }, byFiles) {
  const map = readMap();
  const plan = { wide: false, groups: [], own: new Set(), check: false, src: [], why: [] };
  const all = (f, why) => {
    plan.wide = true;
    plan.why.push(`${f}: ${why}`);
  };
  const ofFile = (f) => Object.values(map.files[f]?.fns ?? {}).flat();
  for (const [f, ch] of changed) {
    const w = f.startsWith("webui/") ? f.slice(6) : null;
    if (/^(docs\/|api\/requests\/|\.claude\/|prompts\/|p\/)|\.md$|^protos\.html$/.test(f)) continue;
    if (f.startsWith(".github/workflows/")) {
      plan.why.push(`${f}: CI проверит сам себя`);
      continue;
    }
    if (w && /^protos\//.test(w)) {
      plan.why.push(`${f}: прототип, общей консоли не касается (tools/check_changed.py)`);
      continue;
    }
    if (w && /^(tsconfig[^/]*\.json|eslint\.config\.js|eslint\/|guards\/)/.test(w)) {
      plan.check = true;
      plan.why.push(`${f}: весь pnpm check`);
      continue;
    }
    if (w && /^src\/.+\.tsx?$/.test(w)) plan.src.push(w);
    if (w && /^src\/.+\.tsx?$/.test(w) && !/\.(test|stories)\.tsx?$/.test(w)) {
      const entry = map.files[w];
      if (!entry || ch.whole) {
        all(f, "файла нет в карте");
        continue;
      }
      const base = git("show", `${from}:${f}`);
      if (byFiles || sha(base) !== entry.hash) {
        plan.groups.push(ofFile(w));
        plan.why.push(`${f}: ${byFiles ? "по файлу" : "карта старше файла — по файлу"}`);
        continue;
      }
      const text = base.split("\n");
      const spans = Object.entries(entry.fns).map(([k, tests]) => [...k.split("-").map(Number), tests]);
      let miss = 0;
      const hit = [];
      for (const [a, b] of ch.old)
        for (let l = a; l <= b; l++) {
          if (l < 1 || l > text.length || IGNORE_LINE.test(text[l - 1] ?? "")) continue;
          const inner = spans.filter(([s, e]) => s <= l && l <= e).sort((x, y) => x[1] - x[0] - (y[1] - y[0]))[0];
          if (inner) hit.push(...inner[2]);
          else miss++;
        }
      plan.groups.push(hit);
      if (miss) all(f, `${String(miss)} строк вне функций карты (типы, константы, новый код)`);
      else plan.why.push(`${f}: по функциям`);
      continue;
    }
    if (w && /^src\/.+\.(test|stories)\.tsx?$/.test(w)) {
      plan.check = true;
      plan.why.push(`${f}: vitest (pnpm check)`);
      continue;
    }
    if ((w && /^src\/.+\.css$/.test(w)) || /^(css|assets)\//.test(f)) {
      all(f, "стили и общие файлы покрытие не видит");
      continue;
    }
    if (w && /^lang\/[^/]+\.json$/.test(w)) {
      const keys = new Set(
        [...ch.added, ...ch.removed].flatMap((l) => {
          const k = /^\s*"([^"]+)"\s*:/.exec(l);
          return k ? [k[1]] : [];
        }),
      );
      if (ch.whole || !keys.size) {
        all(f, "ключей в правке нет");
        continue;
      }
      for (const k of keys) {
        let users = [];
        try {
          users = git("grep", "-l", "-F", `"${k}"`, "--", "webui/src").split("\n").filter(Boolean);
        } catch {
          users = [];
        }
        if (!users.length) {
          all(f, `ключ ${k} в коде строкой не найден (собран по шаблону)`);
          break;
        }
        for (const u of users) plan.groups.push(ofFile(u.slice(6)));
      }
      plan.why.push(`${f}: по ключам ${[...keys].join(", ")}`);
      continue;
    }
    // Журнал записей (e2e/journal.ts): эталон сценария — этот сценарий, known.ts — все e2e/app
    const journal = w && /^e2e\/app\/__journal__\/(.+)\.json$/.exec(w);
    if (journal || w === "e2e/app/__journal__/known.ts") {
      const specs = journal
        ? [`e2e/app/${journal[1]}.spec.ts`]
        : fs.readdirSync(path.join(webui, "e2e/app")).flatMap((s) => (s.endsWith(".spec.ts") ? [`e2e/app/${s}`] : []));
      for (const s of specs.filter((s) => fs.existsSync(path.join(webui, s)))) {
        plan.own.add(s);
      }
      plan.why.push(`${f}: журнал записей — ${journal ? "его сценарий" : "все e2e/app"}`);
      continue;
    }
    if (w && /^e2e\/.+\.spec\.ts$/.test(w)) {
      if (fs.existsSync(path.join(webui, w))) {
        plan.own.add(w);
      }
      plan.why.push(`${f}: сам`);
      continue;
    }
    if (f.startsWith("old/")) {
      plan.why.push(`${f}: старая консоль заморожена, её не проверяем`);
      continue;
    }
    if (/^tests\/|^tools\/(?!serve_api\.mjs)/.test(f)) {
      plan.why.push(`${f}: React не касается (tools/check_changed.py)`);
      continue;
    }
    // api/, tools/serve_api.mjs, обвязка e2e, сборка, библиотеки и всё, чего нет в таблице
    all(f, "путь меняет поведение всех сценариев или его нет в таблице");
  }
  const picked = plan.groups.flat();
  if (!plan.wide && !plan.own.size && picked.length && picked.every((t) => BROAD.test(t))) {
    all("выбор", "только обходы без утверждающего теста");
  }
  return plan;
}

/**
 * Сценарии new-chromium сейчас: listed — «файл:строка» → имена (в цикле на строке их много), ids — id тестов у Playwright.
 * cwd — webui/ или копия с прототипом.
 */
function listTests(cwd) {
  const { stdout, stderr, status } = spawnSync(
    "pnpm",
    ["exec", "playwright", "test", "--list", "--reporter=json", "--project=new-chromium"],
    { cwd, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  const out = new Map();
  const ids = [];
  const walk = (s, names) => {
    for (const sp of s.specs ?? []) {
      const id = `e2e/${sp.file}:${String(sp.line)}`;
      if (!out.has(id)) out.set(id, []);
      out.get(id).push([...names, sp.title].filter(Boolean).join(" › "));
      ids.push(sp.id);
    }
    for (const c of s.suites ?? []) walk(c, [...names, c.title]);
  };
  // Верхний уровень — файл: его имени в имени теста нет
  let all = {};
  try {
    all = JSON.parse(stdout);
  } catch {
    // Списка нет: причина — в stderr
  }
  for (const file of all.suites ?? []) walk(file, []);
  // Один сценарий не прочитался — Playwright отдаёт пустой список: без этого проверка прошла бы без тестов
  if (status !== 0 || all.errors?.length || !out.size) {
    const why = (all.errors ?? []).map((e) => e.message).join("\n") || stderr;
    console.error(`Список сценариев не прочитан:\n${why}`);
    process.exit(1);
  }
  return { listed: out, ids };
}

/**
 * Выбор → что отдать Playwright. groups — тесты по карте, группа на каждый файл правки; listed — сценарии сейчас
 * (listTests), titles — их имена в карте. Группы берём от узких к широким, пока они вместе — не больше доли MOST:
 * общий файл задевает почти всё, и вместо его тестов идут основные сценарии, а тесты узких файлов остаются.
 * Строки с тех пор сдвинулись — тест находят по имени; имени нет (переименован или удалён) — его файл целиком.
 * Обход (LONG) из группы уходит, если файл проверяет и утверждающий тест (не из BROAD). Обход из самой правки (own)
 * остаётся.
 * @returns {{ run: string[], n: number, note: string }}
 */
export function arrange({ wide, groups, own }, listed, titles, rest = "в CI") {
  const fileOf = (id) => id.replace(/:\d+$/, "");
  const files = new Set([...listed.keys()].map(fileOf));
  const byName = new Map([...listed].flatMap(([id, names]) => names.map((name) => [`${fileOf(id)} › ${name}`, id])));
  const found = (ids) =>
    [...ids].flatMap((id) => {
      if (id === fileOf(id)) return files.has(id) ? [id] : [];
      const name = titles[id]?.title;
      const now = name === undefined ? id : byName.get(`${fileOf(id)} › ${name}`);
      if (now !== undefined && listed.has(now)) return [now];
      return files.has(fileOf(id)) ? [fileOf(id)] : [];
    });
  const count = (ids) => {
    const set = new Set(ids);
    return [...listed].reduce((n, [id, names]) => n + (set.has(id) || set.has(fileOf(id)) ? names.length : 0), 0);
  };
  const short = (ids) => {
    const rest = ids.filter((id) => !LONG.test(id));
    return rest.some((id) => !BROAD.test(id)) ? rest : ids;
  };
  const most = count([...listed.keys()]) * MOST;
  const main = MAIN.filter((f) => files.has(f));
  const mine = found(own);
  let out = count(mine) > most ? [] : mine;
  let all = out === mine && !wide;
  for (const group of groups.map((g) => short(found(g))).sort((a, b) => count(a) - count(b))) {
    const next = [...out, ...group];
    if (count(next) > most) all = false;
    else out = next;
  }
  if (!all) out = [...main, ...out];
  const note = all ? "" : `задето общее: основные сценарии и тесты узких мест, весь набор — ${rest}`;
  const whole = new Set(out.filter((id) => id === fileOf(id)));
  // Файл взят целиком — его строки отдельно не нужны
  const run = [...new Set(out)].filter((id) => whole.has(id) || !whole.has(fileOf(id))).sort();
  return { run, n: count(run), note };
}

// ── Упавшие в прошлый раз ──
/**
 * Чем кончилась последняя проверка: name — console или proto-NN. Не в test-results: их стирает любой прогон, а копию
 * прототипа каждый раз создают заново. CONSOLEM_CHECK ставит tools/check_changed.py, он же читает файл: у каждого набора
 * его ключей итог свой, и повтор не возьмёт упавшие другой проверки.
 */
const lastFile = (name) => {
  const file = [name, process.env.CONSOLEM_CHECK, "json"].filter(Boolean).join(".");
  return path.join(webui, "node_modules/.cache/last-failed", file);
};

/**
 * Что повторить: last — итог прошлой проверки (файл Playwright), ids — тесты сейчас. id — «хеш файла-хеш имени»: упавший
 * тест переименовали — берём весь его файл. why — почему повторять нечего или нельзя. Больше половины набора — это уже
 * полный прогон: у него защита и очередь (e2e/full-run.ts), а --last-failed их не знает.
 */
export function again(last, ids) {
  if (!Array.isArray(last?.failedTests)) return { why: "прошлой проверки нет или она не дошла до тестов" };
  if (last.status === "passed") return { why: "в прошлый раз всё прошло" };
  // Прерванный прогон не называет тесты, которые шли в тот момент
  if (last.status !== "failed" || !last.failedTests.length) return { why: "прошлая проверка не дошла до конца" };
  const fileOf = (id) => id.split("-")[0];
  const now = new Set(ids);
  const moved = last.failedTests.filter((id) => !now.has(id)).map(fileOf);
  if (moved.some((f) => !ids.some((id) => fileOf(id) === f)))
    return { why: "файла упавшего сценария больше нет: его удалили или переименовали" };
  const run = ids.filter((id) => last.failedTests.includes(id) || moved.includes(fileOf(id)));
  return run.length > ids.length / 2 ? { why: "упало больше половины набора" } : { run };
}

/** Повтор упавших: записать их в файл, по которому Playwright отбирает с --last-failed. Нечего — сказать и выйти. */
function retry(name, ids, dry) {
  const file = lastFile(name);
  let last = null;
  try {
    last = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    // Файла нет или он записан не до конца
  }
  const { run, why } = again(last, ids);
  if (!run) {
    console.error(`Повторить упавшие нельзя: ${why}. Запусти проверку без --last-failed`);
    process.exit(1);
  }
  if (!dry) fs.writeFileSync(file, JSON.stringify({ status: "failed", failedTests: run }));
  console.log(`Только упавшие в прошлый раз, new-chromium: ${String(run.length)}`);
}

/**
 * args — отбор; [] — весь набор; ["--last-failed"] — повтор, ему нужен прежний итог. Иначе старый убираем: прогон могут
 * прервать.
 */
function playwright(cwd, args, name) {
  const file = lastFile(name);
  if (!args.includes("--last-failed")) fs.rmSync(file, { force: true });
  const env = { ...process.env, PLAYWRIGHT_LAST_RUN_OUTPUT_FILE: file };
  const all = ["exec", "playwright", "test", "--project=new-chromium", ...args];
  return spawnSync("pnpm", all, { cwd, stdio: "inherit", env }).status ?? 1;
}

/** Тестов на правку нет — это тоже законченная проверка: повтор другой её части не должен спотыкаться. */
function nothing(name) {
  fs.mkdirSync(path.dirname(lastFile(name)), { recursive: true });
  fs.writeFileSync(lastFile(name), JSON.stringify({ status: "passed", failedTests: [] }));
  return 0;
}

function changed(argv) {
  const byFiles = argv.includes("--files");
  const dry = argv.includes("--dry");
  const last = argv.includes("--last-failed");
  const base = argv.includes("--base") ? argv[argv.indexOf("--base") + 1] : "origin/main";
  let run = [];
  let src = [];
  if (last) {
    retry("console", listTests(webui).ids, dry);
    run = ["--last-failed"];
  } else if (argv.includes("--all")) console.log("new-chromium: весь набор");
  else {
    freshMap();
    const plan = select(changes(base), byFiles);
    for (const w of plan.why) console.log(`  ${w}`);
    const chosen = arrange(plan, listTests(webui).listed, readMap().tests);
    ({ run } = chosen);
    ({ src } = plan);
    console.log(`new-chromium: ${String(chosen.n)} тестов${chosen.note && ` (${chosen.note})`}`);
    if (plan.check) console.log("и весь pnpm check");
    if (src.length) console.log(`vitest related: ${src.join(" ")}`);
  }
  if (dry) return;
  if (!last) fs.rmSync(lastFile("console"), { force: true });
  const sh = (args) => spawnSync("pnpm", args, { cwd: webui, stdio: "inherit" }).status ?? 1;
  if (sh(["exec", "vite", "build", "--mode", "e2e"]) || sh(["build"])) process.exit(1);
  // Юнит-тесты задетых файлов — первыми: секунды (уровень У1)
  let code = src.length ? sh(["exec", "vitest", "related", "--run", ...src]) : 0;
  code ||= run.length || argv.includes("--all") ? playwright(webui, run, "console") : nothing("console");
  process.exit(code);
}

/**
 * Прототип: его сценарии и по карте — тесты файлов консоли, которые он подменил (--own — только его сценарии).
 * Идут в его копии, уже собранной.
 */
function proto(nn, argv) {
  const folder = path.join(webui, "protos", nn);
  const copy = path.join(webui, "dist/proto", nn, "webui");
  if (!/^\d+$/.test(nn ?? "") || !fs.existsSync(folder)) throw new Error(`Нет прототипа webui/protos/${String(nn)}`);
  if (!fs.existsSync(copy)) throw new Error(`Нет копии ${copy}: сначала node tools/proto-check.mjs ${nn}`);
  const key = `proto-${nn}`;
  const dry = argv.includes("--dry");
  if (argv.includes("--last-failed")) {
    retry(key, listTests(copy).ids, dry);
    if (!dry) process.exit(playwright(copy, ["--last-failed"], key));
    return;
  }
  freshMap();
  const map = readMap();
  const plan = { wide: false, groups: [], own: new Set() };
  const own = argv.includes("--own");
  for (const name of fs.readdirSync(folder, { recursive: true, encoding: "utf8" })) {
    const f = name.replaceAll(path.sep, "/");
    if (fs.statSync(path.join(folder, name)).isDirectory()) continue;
    if (/^e2e\/.+\.spec\.ts$/.test(f)) plan.own.add(f);
    else if (own) continue;
    else if (map.files[f]) plan.groups.push(Object.values(map.files[f].fns).flat());
    // Подменил файл консоли, которого карта не знает: стили, данные, обвязка. Новый файл задевает то, что его берёт
    else if (!/\.(test|stories)\.tsx?$/.test(f) && fs.existsSync(path.join(webui, f))) plan.wide = true;
  }
  // Карты нет — задетые экраны неизвестны
  if (!own && !Object.keys(map.files).length) plan.wide = true;
  const { run, n, note } = arrange(plan, listTests(copy).listed, map.tests, "при переносе");
  console.log(`Прототип ${nn}, new-chromium: ${String(n)} тестов${note && ` (${note})`}`);
  if (dry) return;
  process.exit(run.length ? playwright(copy, run, key) : nothing(key));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "map") mapRun();
  else if (cmd === "build") build();
  else if (cmd === "changed") changed(rest);
  else if (cmd === "proto") proto(rest[0], rest.slice(1));
  else {
    console.error(
      "node tools/test-map.mjs map | build | changed [--files | --all | --last-failed] [--dry] [--base origin/main] | " +
        "proto NN [--own | --last-failed] [--dry]",
    );
    process.exit(2);
  }
}
