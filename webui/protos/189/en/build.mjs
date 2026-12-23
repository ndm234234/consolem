// Прототип 189: английская консоль → p/189/ (сайт отдаёт эту папку как есть). README.md — как обновить.
//   node protos/189/en/build.mjs            в webui/: собрать нынешнюю консоль, перевести, проверить, положить в p/189/
//   node protos/189/en/build.mjs --missing ФАЙЛ   записать строки без перевода и строки с несколькими переводами; p/189/ не менять
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { minifySync } from "vite";
import { patches } from "./patches.mjs";
import { CYR, dictionary, translator, webui } from "./words.mjs";

const out = path.resolve(webui, "../p/189");
const temp = path.join(webui, "dist/p/189-build");
const missingFile = process.argv[2] === "--missing" ? process.argv[3] : null;
const NN = path.basename(path.resolve(import.meta.dirname, ".."));

const vite = ["node_modules/vite/bin/vite.js", "build", "--logLevel", "error", "--outDir", temp];
const env = { ...process.env, CONSOLEM_PROTO: NN, CONSOLEM_SITE: JSON.stringify({ demo: true }) };
if (spawnSync("node", vite, { cwd: webui, env, stdio: "inherit" }).status !== 0) process.exit(1);

const files = fs
  .readdirSync(temp, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => path.relative(temp, path.join(e.parentPath, e.name)).replaceAll(path.sep, "/"));
const missing = new Map();
const doubtful = new Map();
const words = dictionary();
const { word, data, code } = translator(words, missing, doubtful);
/** Поправки к словарям консоли: rules.json, labels */
const labels = (json) =>
  Object.assign(json, Object.fromEntries(Object.entries(words.rules.labels).filter(([k]) => Object.hasOwn(json, k))));
const done = new Map();
const found = new Map();

/** Файл данных: строка window.ИМЯ={…}; — разобрать, переделать и собрать снова; остальные строки — как скажет other */
const wrapped = (text, change, other = (line) => line) =>
  text
    .split("\n")
    .map((x) => x.trim())
    .filter((x) => x && !/^\/\*.*\*\/$/.test(x))
    .map((line) => {
      const m = /^window\.(\w+)=(\{.*\});$/.exec(line);
      return m ? `window.${m[1]}=${JSON.stringify(change(m[1], JSON.parse(m[2])))};` : other(line);
    })
    .filter(Boolean)
    .join("\n");
/** Описания контракта на экран не попадают: русские убираем */
const bare = (o) => {
  if (Array.isArray(o)) return o.map(bare);
  if (!o || typeof o !== "object") return o;
  const text = ([k, v]) =>
    k === "x-enum-descriptions" ||
    (["description", "summary", "$comment"].includes(k) && typeof v === "string" && CYR.test(v));
  return Object.fromEntries(
    Object.entries(o)
      .filter((e) => !text(e))
      .map(([k, v]) => [k, bare(v)]),
  );
};
const minify = (name, text) => {
  const r = minifySync(name, text, { compress: false, mangle: false, module: false });
  if (r.errors?.length) throw new Error(`${name}: ${r.errors[0].message}`);
  return r.code;
};

for (const name of files) {
  const file = path.join(temp, name);
  const patched = (text) => {
    for (const [from, to] of patches[name] ?? []) {
      const n = text.split(from).length - 1;
      if (n !== 1) throw new Error(`${name}: правка нашла ${n} мест вместо одного: ${String(from).slice(0, 90)}`);
      text = text.replace(from, () => to);
    }
    return text;
  };
  if (/^(MANIFEST|config\.example)\.json$/.test(name)) continue;
  if (name === "demo/fixture.js") {
    // Прототип показывает один набор — demo; строки остальных наборов (window.CONSOLEM_FIXTURES["xl"]=…) убираем
    const only = (key, sets) => (key === "CONSOLEM_FIXTURES" ? { demo: data(patches.demo(sets.demo)) } : data(sets));
    done.set(
      name,
      wrapped(fs.readFileSync(file, "utf8"), only, (line) => (/^window\.\w+\[/.test(line) ? "" : line)),
    );
  } else if (name === "demo/openapi.js") {
    done.set(
      name,
      wrapped(fs.readFileSync(file, "utf8"), (_, spec) => data(bare(spec))),
    );
  } else if (/\.js$/.test(name)) {
    let source = patched(fs.readFileSync(file, "utf8"));
    if (name.startsWith("assets/"))
      for (const [from, to] of patches.assets)
        source = source.replaceAll(from, () => {
          found.set(from, (found.get(from) ?? 0) + 1);
          return to;
        });
    const text = code(source, name);
    done.set(name, /^assets\/[\w-]+-[\w-]{8}\.js$/.test(name) ? text : minify(name, text));
  } else if (/\.json$/.test(name)) {
    const json = data(JSON.parse(fs.readFileSync(file, "utf8")));
    const text = JSON.stringify(labels(json["learn.home"] ? patches.messages(json) : json));
    done.set(name, text.replaceAll('"lang":"ru"', '"lang":"en"'));
  } else if (/\.(html|css)$/.test(name)) {
    const text = patched(fs.readFileSync(file, "utf8")).replace(/<!--(?!\[)[\s\S]*?-->|\/\*[\s\S]*?\*\//g, (m) =>
      CYR.test(m) ? "" : m,
    );
    done.set(
      name,
      text
        .replace('<html lang="ru"', '<html lang="en"')
        .replace(/(>|")([^<>"]*[А-Яа-яЁё][^<>"]*)(?=[<"])/g, (_, a, s) => a + word(s, name)),
    );
  } else if (/\.(woff2|mp4)$/.test(name)) done.set(name, fs.readFileSync(file));
  else throw new Error(`${name}: сборка не знает, как перевести такой файл`);
}

for (const [from] of patches.assets)
  if (found.get(from) !== 1)
    throw new Error(`assets: правка нашла ${found.get(from) ?? 0} мест вместо одного: ${from}`);
if (missingFile) {
  const lists = { missing: Object.fromEntries(missing), doubtful: Object.fromEntries(doubtful) };
  fs.writeFileSync(missingFile, JSON.stringify(lists, null, 1));
  console.log(`Без перевода: ${missing.size}, с несколькими переводами: ${doubtful.size} — ${missingFile}`);
  fs.rmSync(temp, { recursive: true });
  process.exit(0);
}
if (missing.size) {
  console.error(`Нет перевода: ${missing.size} строк`);
  for (const [s, where] of [...missing].slice(0, 40)) console.error(`  ${s}\n      ${where.slice(0, 160)}`);
  process.exit(1);
}

// Кавычки — английские: и в текстах, и в разборе текстов
for (const [name, body] of done)
  if (typeof body === "string") done.set(name, body.replaceAll("«", "“").replaceAll("»", "”"));
for (const [name, body] of done) {
  const at = typeof body === "string" ? body.search(CYR) : -1;
  if (at >= 0) throw new Error(`${name}: русский текст: …${body.slice(Math.max(0, at - 80), at + 80)}…`);
}

// Метка ?v= — по переведённому файлу: браузер берёт новый перевод, а не прежний из кэша
const marks = new Map();
for (const [name, body] of done) marks.set(name, createHash("sha256").update(body).digest("hex").slice(0, 12));
fs.rmSync(out, { recursive: true, force: true });
for (const [name, body] of done) {
  const text =
    typeof body === "string"
      ? body.replace(/((?:demo|assets)\/[\w-]+\.js)\?v=[0-9a-f]{12}/g, (_, f) => `${f}?v=${marks.get(f)}`)
      : body;
  fs.mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
  fs.writeFileSync(path.join(out, name), text);
}
fs.rmSync(temp, { recursive: true });
console.log(`p/189/: ${done.size} файлов`);
