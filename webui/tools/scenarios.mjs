// Правка консоли без сценария в main не уходит (docs/tests-reorg.md, 10.8). Два правила на каждый коммит push:
//   1. Коммит меняет код webui/src/ — у него есть проверка в сценариях e2e/ (react, app, goals).
//   2. Коммит переносит прототип («React: из прототипа NN») — у него есть новая проверка в сценарии цели, e2e/goals/.
// Проверка лежит в самом коммите, в коммите push без кода консоли («Тесты: …») или в коммите, который правит тот же файл кода.
// Вместо новой проверки — строка в сообщении коммита: какой сценарий уже это проверяет или почему он не нужен (HOW).
//   node tools/scenarios.mjs             — коммиты origin/main..HEAD; незакоммиченное — только напоминание
//   node tools/scenarios.mjs A..B        — другие коммиты: так его зовёт CI (.github/workflows/scenarios.yml)
//   node tools/scenarios.mjs --pre-push  — из хука git pre-push: что уходит в main, git пишет в stdin
// Код выхода: 0 — всё есть, 2 — чего-то не хватает, 1 — проверка сама не сработала (хук такой push не держит).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "../..");
/** Короче — не причина, а отписка */
const REASON = 15;

/**
 * Коммит push. src — файлы кода консоли; touched — файлы сценариев, где проверка появилась или переписана;
 * added — те из них, где проверок стало больше.
 * @typedef {{ touched: readonly string[], added: readonly string[] }} Checks
 * @typedef {{ sha: string, message: string, src: readonly string[] } & Checks} Commit
 * known — что есть в отправляемой версии: file — сценарий e2e/…, goal — цель ЦП-NN.
 * @typedef {{ file: (path: string) => boolean, goal: (id: string) => boolean }} Known
 */

/** Код, от которого зависит поведение: без юнит-тестов, витрины и типов, которые пишет pnpm gen. @param {string} file */
export const isCode = (file) =>
  /^webui\/src\/.+\.tsx?$/.test(file) && !/\.(test|stories)\.tsx?$|^webui\/src\/core\/api\/gen\//.test(file);
/** @param {string} file */
const isScenario = (file) => /^webui\/e2e\/(react|app|goals)\/.+\.ts$/.test(file);
/** @param {string} file */
const isGoal = (file) => file.startsWith("webui/e2e/goals/");
/** @param {Commit} c */
const isTransfer = (c) => /^React: из прототип(а|ов) \d/.test(c.message);

/**
 * Проверки в правке сценариев — строки с expect или test. Переписанная старая проверка годится только своему коммиту:
 * починка чужого теста не отвечает за код рядом.
 * @param {string} diff вывод git diff --unified=0
 * @returns {Checks}
 */
export function checksIn(diff) {
  /** @type {Map<string, { plus: number, minus: number }>} */
  const files = new Map();
  let file = "";
  let header = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) header = true;
    else if (line.startsWith("@@")) header = false;
    else if (header && line.startsWith("+++ ")) file = line.replace(/^\+\+\+ (b\/)?/, "").trim();
    else if (!header && isScenario(file) && /^[+-].*(\bexpect(\.\w+)?\(|\btest\()/.test(line)) {
      const n = files.get(file) ?? { plus: 0, minus: 0 };
      files.set(file, line.startsWith("+") ? { ...n, plus: n.plus + 1 } : { ...n, minus: n.minus + 1 });
    }
  }
  const all = [...files];
  return {
    touched: all.filter(([, n]) => n.plus > 0).map(([f]) => f),
    added: all.filter(([, n]) => n.plus > n.minus).map(([f]) => f),
  };
}

/**
 * Строка «Сценарий: …» или «Цель: …» в сообщении: null — её нет, "" — годится, иначе — что в ней не так.
 * Названная цель ЦП-NN отвечает на оба вопроса, в какой бы строке она ни стояла; причина и e2e/… — только на свой.
 * @param {string} message
 * @param {"Сценарий" | "Цель"} word
 * @param {Known} known
 */
export function answer(message, word, known) {
  const rows = [...message.matchAll(/^(Сценарий|Цель):[ \t]*(.*)$/gm)].map((m) => [m[1], (m[2] ?? "").trim()]);
  const said = rows.flatMap(([w, text = ""]) => (w === word || /^ЦП-\d/.test(text) ? [text] : []));
  if (!said.length) return null;
  const wrong = said.map((text) => {
    const no = /^не нуж\S*(.*)$/.exec(text);
    if (no) {
      const why = (no[1] ?? "").replace(/^[\s—–:,.-]+/, "");
      return why.length >= REASON ? "" : `в строке «${word}: ${text}» нет причины`;
    }
    const goals = text.match(/ЦП-\d+/g) ?? [];
    const files = word === "Цель" ? [] : (text.match(/e2e\/[\w./-]+\.spec\.ts/g) ?? []);
    if (!goals.length && !files.length) return `строка «${word}: ${text}» не называет ни сценария, ни причины`;
    const lost = [...goals.filter((g) => !known.goal(g)), ...files.filter((f) => !known.file(f))];
    return lost.length ? `в строке «${word}: ${text}» названо то, чего нет: ${lost.join(", ")}` : "";
  });
  return wrong.includes("") ? "" : (wrong[0] ?? "");
}

/**
 * Чего не хватает push: по строке на коммит и правило. Коммит без кода консоли («Тесты: …») отвечает за весь push: новой
 * проверкой или строкой. Коммит с кодом — новой проверкой за коммиты, с которыми у него общий файл (замечания ревью).
 * @param {readonly Commit[]} commits
 * @param {Known} known
 * @returns {{ commit: Commit, need: "Сценарий" | "Цель", why: string }[]}
 */
export function missing(commits, known) {
  /** @param {Commit} c @param {"Сценарий" | "Цель"} need */
  const says = (c, need) => answer(c.message, need, known) === "";
  /** @param {Commit} c @param {"Сценарий" | "Цель"} need */
  const adds = (c, need) => c.added.some((f) => need === "Сценарий" || isGoal(f));
  /** @param {Commit} c @param {Commit} of @param {"Сценарий" | "Цель"} need */
  const covers = (c, of, need) =>
    c.src.length || isTransfer(c)
      ? c.src.some((f) => of.src.includes(f)) && adds(c, need)
      : adds(c, need) || says(c, need);
  return commits.flatMap((commit) => {
    /** @type {("Сценарий" | "Цель")[]} */
    const needs = [...(commit.src.length ? ["Сценарий"] : []), ...(isTransfer(commit) ? ["Цель"] : [])];
    return needs
      .filter((need) => !(need === "Сценарий" && commit.touched.length) && !adds(commit, need) && !says(commit, need))
      .filter((need) => !commits.some((c) => c !== commit && covers(c, commit, need)))
      .map((need) => ({ commit, need, why: answer(commit.message, need, known) ?? "" }));
  });
}

const HOW = `Сделай одно из трёх:
  1. Добавь проверку в сценарий: webui/e2e/react/*.spec.ts, а путь пользователя к цели — webui/e2e/goals/*.spec.ts
     (как писать — webui/CLAUDE.md, «Порядок работы над экраном»; цель — скилл ui-walkthrough, раздел 3).
  2. Сценарий уже есть — назови его строкой в сообщении коммита:
       Сценарий: e2e/react/имя.spec.ts
       Цель: ЦП-NN                        (цель из api/ACCEPTANCE.md: годится и там, где просят сценарий)
  3. Сценарий не нужен — напиши строкой в сообщении коммита, почему:
       Сценарий: не нужен — причина       (код консоли без сценария)
       Цель: не нужна — причина           (перенос прототипа без сценария цели)
Последний коммит меняет git commit --amend. Коммит раньше него не переписывай: за весь push отвечает и отдельный коммит без
кода консоли — «Тесты: …» с проверкой или только с такой строкой (git commit --allow-empty).`;
/** В CI коммит уже в main: сообщение не поправить */
const LATE = `Коммит уже в main: историю не переписывай. Напиши сценарий новым коммитом «Тесты: …». Этот прогон останется красным.
Почему хук git pre-push не остановил push: --no-verify, нет библиотек webui/ или основная копия репозитория старше хука.`;

/** @param {ReturnType<typeof missing>[number]} m */
const line = ({ commit, need, why }) =>
  `${commit.sha ? `${commit.sha.slice(0, 8)} ` : ""}${commit.message.split("\n")[0] ?? ""} — ${
    need === "Цель" ? "перенос прототипа без сценария цели" : "код консоли без сценария"
  }${why && ` (${why})`}`;

// ── Запуск ──
/** @param {string[]} args */
const git = (...args) =>
  execFileSync("git", ["-c", "core.quotepath=off", ...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 29,
    stdio: ["ignore", "pipe", "pipe"],
  });
/** @param {string[]} args */
const succeeds = (...args) => {
  try {
    git(...args);
    return true;
  } catch {
    return false;
  }
};
/** @param {string} text */
const lines = (text) => text.split("\n").filter(Boolean);

/** @param {string} range @returns {Commit[]} */
const commitsOf = (range) =>
  lines(git("rev-list", "--no-merges", "--reverse", range)).map((sha) => ({
    sha,
    message: git("show", "-s", "--format=%B", sha),
    src: lines(git("show", "--format=", "--name-only", sha)).filter(isCode),
    ...checksIn(git("show", "--format=", "--unified=0", "--no-ext-diff", sha, "--", "webui/e2e")),
  }));

/** Незакоммиченное — как ещё один коммит без сообщения. @returns {Commit} */
function draft() {
  const fresh = lines(git("ls-files", "--others", "--exclude-standard", "--full-name"));
  const files = fresh.filter((f) => isScenario(f) && fs.readFileSync(path.join(root, f), "utf8").includes("expect("));
  const { touched, added } = checksIn(git("diff", "--unified=0", "--no-ext-diff", "HEAD", "--", "webui/e2e"));
  return {
    sha: "",
    message: "Незакоммиченная правка",
    src: [...lines(git("diff", "--name-only", "HEAD")), ...fresh].filter(isCode),
    touched: [...touched, ...files],
    added: [...added, ...files],
  };
}

/** Что уходит в main: строки git «своя ветка, свой коммит, ветка сервера, коммит сервера». @param {string} stdin */
export const pushed = (stdin) =>
  lines(stdin).flatMap((row) => {
    const [, local = "", ref = "", remote = ""] = row.split(" ");
    return ref === "refs/heads/main" && !/^0*$/.test(local) ? [{ local, remote }] : [];
  });

/** @param {string} head @returns {Known} */
const knownAt = (head) => ({
  file: (f) => succeeds("cat-file", "-e", `${head}:webui/${f}`),
  goal: (id) => git("show", `${head}:api/ACCEPTANCE.md`).includes(`**${id}.`),
});

function main() {
  const [arg] = process.argv.slice(2);
  const ranges =
    arg === "--pre-push"
      ? pushed(fs.readFileSync(0, "utf8")).map(({ local, remote }) => ({
          // Коммит сервера ещё не скачан: git такой push отклонит сам, а без его начала список не посчитать
          from: succeeds("cat-file", "-e", `${remote}^{commit}`) ? remote : "origin/main",
          to: local,
        }))
      : [{ from: arg?.split("..")[0] ?? "origin/main", to: arg?.split("..")[1] ?? "HEAD" }];
  const found = ranges.flatMap(({ from, to }) => missing(commitsOf(`${from}..${to}`), knownAt(to)));
  if (!arg) {
    const now = draft();
    if (missing([...commitsOf("origin/main..HEAD").filter((c) => !c.src.length), now], knownAt("HEAD")).length)
      console.log(
        `Незакоммиченный код консоли пока без сценария (${now.src.slice(0, 3).join(", ")}): перед push нужен он или причина.\n`,
      );
  }
  if (!found.length) {
    if (arg !== "--pre-push") console.log("У каждого коммита с кодом консоли есть сценарий или причина");
    return 0;
  }
  const ci = Boolean(process.env["GITHUB_ACTIONS"]);
  if (ci) for (const m of found) console.log(`::error title=Правка без сценария::${line(m)}`);
  const head = arg === "--pre-push" ? "Push остановлен: в main не уходит правка консоли без сценария.\n" : "";
  console.error(`${head}\n${found.map((m) => `  ${line(m)}`).join("\n")}\n\n${ci ? LATE : HOW}`);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main());
