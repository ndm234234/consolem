// Какой коммит main публиковать на сайте (.github/workflows/pages.yml): самый новый push, у которого проверки зелёные.
// Проверки — webui.yml и api.yml. Push, который их не запускал (документы), отвечает за последний прогон до него: его файлы
// лежат поверх того же кода. Менял то, что проверка смотрит (paths в её файле), а прогона нет — он ещё не начался.
// Проверки ещё идут или красные — смотрим push старше. Назад сайт не возвращается.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CHECKS = ["webui.yml", "api.yml"];

/**
 * history — коммиты main, новые первыми; pushes — вершины push; checks — проверки: runs — коммит → прогон,
 * skips(от, до) — между коммитами нет файлов, которые проверка смотрит;
 * current — что на сайте сейчас. sha null — публиковать нечего; why — по строке на push, который не подошёл.
 * @typedef {{ head_sha: string, conclusion: string | null, name: string, html_url: string }} Run
 * @param {readonly string[]} history
 * @param {ReadonlyMap<string, unknown>} pushes
 * @param {readonly { runs: ReadonlyMap<string, Run>, skips: (from: string, to: string) => boolean }[]} checks
 * @param {string | null} current
 * @returns {{ sha: string | null, why: string[] }}
 */
export function pick(history, pushes, checks, current = null) {
  const why = [];
  for (const [i, sha] of history.entries()) {
    if (sha === current) return { sha: null, why };
    if (!pushes.has(sha)) continue;
    const words = checks.flatMap(({ runs, skips }) => {
      const at = history.slice(i).find((c) => runs.has(c));
      const run = at === undefined ? undefined : runs.get(at);
      if (at === undefined || !run) return ["прогона проверок нет"];
      if (at !== sha && !skips(at, sha)) return [`${run.name} — ещё не начались`];
      return run.conclusion === "success" ? [] : [`${run.name} — ${run.conclusion ?? "ещё идёт"}, ${run.html_url}`];
    });
    if (!words.length) return { sha, why };
    why.push(`${sha.slice(0, 8)}: ${words.join("; ")}`);
  }
  return { sha: null, why };
}

/**
 * Прогоны списком, новые первыми → коммит → последний прогон.
 * @param {readonly Run[]} runs
 * @returns {Map<string, Run>}
 */
export function byCommit(runs) {
  const out = new Map();
  for (const r of runs) if (!out.has(r.head_sha)) out.set(r.head_sha, r);
  return out;
}

/**
 * Список paths из файла проверки (GitHub: решает последняя подошедшая строка, «!» исключает).
 * @param {string} yml
 * @returns {(file: string) => boolean}
 */
export function watched(yml) {
  const list = /^ +paths:\n((?: +(?:- .+|#.*)\n)+)/m.exec(yml)?.[1] ?? "";
  const rules = [...list.matchAll(/^ +- "(!?)(.+)"$/gm)].map(([, not = "", glob = ""]) => ({
    on: not === "",
    re: new RegExp(
      `^${glob
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*\/|\*\*|\*/g, (m) => ({ "**/": "(?:.*/)?", "**": ".*" })[m] ?? "[^/]*")}$`,
    ),
  }));
  if (!rules.length) throw new Error("В файле проверки нет paths: непонятно, какие push она смотрит");
  return (file) => rules.findLast(({ re }) => re.test(file))?.on ?? false;
}

async function main() {
  const { GITHUB_REPOSITORY, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, SITE, AGAIN } = process.env;
  const read = (file, query) =>
    byCommit(
      JSON.parse(
        execFileSync(
          "gh",
          ["api", `repos/${GITHUB_REPOSITORY}/actions/workflows/${file}/runs?branch=main&per_page=100${query}`],
          { encoding: "utf8", maxBuffer: 1 << 28 },
        ),
      ).workflow_runs,
    );
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
  git("fetch", "--quiet", "origin", "main");
  const history = git("rev-list", "origin/main").trim().split("\n");
  const pushes = read("pages.yml", "&event=push");
  const checks = CHECKS.map((file) => {
    const looks = watched(fs.readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows", file), "utf8"));
    return {
      runs: read(file, ""),
      // Без поиска переименований: в CI у старых коммитов есть только имена файлов
      skips: (from, to) => !git("diff", "--name-only", "--no-renames", "-z", from, to).split("\0").some(looks),
    };
  });
  // Сайт сам говорит, из какого коммита собран. AGAIN — запуск руками: опубликовать заново и то же самое
  const answer = await fetch(`${SITE}commit.txt`);
  // Сайт не ответил — не знаем, что на нём: публикация могла бы вернуть его назад
  if (!answer.ok && answer.status !== 404) throw new Error(`Сайт ответил ${String(answer.status)}: ${SITE}commit.txt`);
  const now = answer.ok ? (await answer.text()).trim() : null;
  const at = history.indexOf(now);
  const { sha, why } = pick(AGAIN && at >= 0 ? history.slice(0, at + 1) : history, pushes, checks, AGAIN ? null : now);
  const text = [
    sha ? `Публикую ${sha.slice(0, 8)}` : `Нового с зелёными проверками нет: на сайте ${now?.slice(0, 8) ?? "прежнее"}`,
    ...why.map((w) => `- не готов ${w}`),
  ].join("\n");
  console.log(text);
  if (GITHUB_STEP_SUMMARY) fs.appendFileSync(GITHUB_STEP_SUMMARY, `${text}\n`);
  if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `sha=${sha ?? ""}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
