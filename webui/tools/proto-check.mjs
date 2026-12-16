// Проверка прототипа: node tools/proto-check.mjs NN (в webui/).
// Общие проверки файлов protos/NN не видят: tsconfig, ESLint и vitest берут только src, tests и обвязку. Поэтому здесь —
// копия репозитория dist/proto/NN с webui/, на которую наложен прототип: его файлы лежат на своих местах, как после
// переноса. В копии идут вид кода, словари, TypeScript, ESLint файлов прототипа, все юнит-тесты src и свои tests/ прототипа.
// Копия остаётся: в ней же собирают и гоняют сценарии (команды называет tools/check_changed.py), поэтому общая сборка
// dist/e2e и общие сценарии не меняются. Каждый запуск создаёт копию заново; правил прототип — запусти ещё раз.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const webui = path.resolve(import.meta.dirname, "..");
const repo = path.resolve(webui, "..");

/** Файлы папки, от неё самой, с «/». */
function filesOf(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name !== ".DS_Store")
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll(path.sep, "/"))
    .sort();
}

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
}

/**
 * Копия репозитория в out с прототипом proto на месте общих файлов; вернёт файлы прототипа.
 * Настоящие копии — webui/ и tools/: стенд tools/serve_api.mjs отдаёт страницы того репозитория, где лежит сам.
 * Остальные папки и node_modules — ссылки (junction: на Windows им не нужны права администратора).
 */
export function overlay(proto, name, out) {
  // Ссылки rmSync удаляет, а не обходит: node_modules и api/ остаются целы
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: repo,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  for (const file of new Set(listed.split("\0"))) {
    const [top, ...rest] = file.split("/");
    if (!file || file.startsWith("webui/protos/") || !fs.existsSync(path.join(repo, file))) continue;
    if (!rest.length || top === "webui" || top === "tools") copy(path.join(repo, file), path.join(out, file));
    else if (!fs.existsSync(path.join(out, top))) {
      fs.symlinkSync(path.join(repo, top), path.join(out, top), "junction");
    }
  }
  const place = path.join(out, "webui");
  fs.symlinkSync(path.join(webui, "node_modules"), path.join(place, "node_modules"), "junction");
  // Библиотеки общие: pnpm exec в копии не должен их переставлять
  fs.appendFileSync(path.join(place, "pnpm-workspace.yaml"), "verifyDepsBeforeRun: false\n");
  const files = filesOf(proto);
  for (const file of files) {
    copy(path.join(proto, file), path.join(place, file));
    // И в protos/NN: сборка с CONSOLEM_PROTO=NN берёт прототип оттуда, как сборка сайта
    copy(path.join(proto, file), path.join(place, "protos", name, file));
  }
  return files;
}

/** Проверки копии: [название, аргументы node]. */
export function steps(files) {
  const code = files.filter((f) => /\.(tsx?|m?js)$/.test(f));
  const tsc = "node_modules/typescript7/bin/tsc";
  return [
    ["вид кода", ["node_modules/prettier/bin/prettier.cjs", "--check", "--ignore-unknown", ...files]],
    ...(files.some((f) => f.startsWith("lang/")) ? [["словари", ["tools/lang.mjs"]]] : []),
    ["TypeScript", [tsc, "-p", "tsconfig.json"]],
    ["TypeScript: сценарии и настройка", [tsc, "-p", "tsconfig.node.json"]],
    ...(code.length
      ? [["ESLint", ["node_modules/eslint/bin/eslint.js", "--max-warnings", "0", "--no-warn-ignored", ...code]]]
      : []),
    [
      "юнит-тесты",
      ["node_modules/vitest/vitest.mjs", "run", "src", ...files.filter((f) => /^tests\/.+\.test\.ts$/.test(f))],
    ],
  ];
}

/** Выполнить проверку в копии; в выводе пути файлов прототипа — от webui/, чтобы их можно было открыть. */
export function runStep(args, out, name, files) {
  const place = path.join(out, "webui");
  const r = spawnSync(process.execPath, args, { cwd: place, encoding: "utf8", maxBuffer: 1 << 28 });
  const own = new Set(files);
  const text = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? String(r.error) : ""}`
    .replaceAll(place + path.sep, "")
    .replace(/[\w@.\-/]+\.\w+/g, (p) => (own.has(p) ? `protos/${name}/${p}` : p));
  return { ok: r.status === 0, text };
}

if (process.argv[1] === import.meta.filename) {
  const name = process.argv[2] ?? "";
  const proto = path.join(webui, "protos", name);
  if (!/^\d+$/.test(name) || !fs.existsSync(proto)) {
    console.error(`Запуск: node tools/proto-check.mjs NN — номер папки в webui/protos/, а не «${name}»`);
    process.exit(2);
  }
  if (!fs.existsSync(path.join(webui, "node_modules"))) {
    console.error("Нет webui/node_modules. Поставить: cd webui && pnpm install --frozen-lockfile");
    process.exit(2);
  }
  const out = path.join(webui, "dist/proto", name);
  const files = overlay(proto, name, out);
  console.log(`Прототип ${name}: файлов ${files.length}, копия — webui/dist/proto/${name}/webui`);
  const failed = [];
  for (const [title, args] of steps(files)) {
    const { ok, text } = runStep(args, out, name, files);
    console.log(`${ok ? "✔" : "✘"} ${title}`);
    if (ok) continue;
    failed.push(title);
    console.log(text.trimEnd());
  }
  console.log(failed.length ? `Не прошло: ${failed.join("; ")}` : "Всё прошло");
  process.exitCode = failed.length ? 1 : 0;
}
