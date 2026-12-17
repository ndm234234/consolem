// Прогон всего набора: сессия Claude запускает его только осознанно, и на компьютере он один (webui/CLAUDE.md, шаг 4).
// Несколько сессий на одном компьютере гоняли весь набор десятки раз в день и мешали друг другу.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** Ключи, после которых отдельным словом идёт значение, а не отбор тестов. Значение по желанию Playwright тоже забирает. */
const WITH_VALUE = new Set(
  (
    "--add-reporter --browser -c --config --debug -G --grep-invert --global-timeout -j --workers --last-failed-file " +
    "--max-failures --only-changed --output --repeat-each --reporter --retries --run-agents --shuffle --timeout " +
    "--trace --tsconfig --ui-host --ui-port -u --update-snapshots --update-source-method"
  ).split(" "),
);
// --only-changed отбором не считаем: правка общего файла (e2e/stand.ts) берёт всё
const SELECTS = /^(-g|--grep|--shard|--test-list)(=|$)|^-g./;

/**
 * Аргументы playwright test берут весь набор: отбора нет или он подходит больше чем половине файлов.
 * Отбор по строкам (файл:54) — всегда часть. failedKnown — список прошлых падений есть: без него --last-failed берёт всё.
 */
export function isFullRun(args: readonly string[], files: readonly string[], failedKnown: boolean): boolean {
  const filters: string[] = [];
  let lines = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (SELECTS.test(arg) || (arg === "--last-failed" && failedKnown)) return false;
    const valueNext = () => args[i + 1] !== undefined && !args[i + 1]?.startsWith("-");
    // --project забирает все слова до следующего ключа
    if (arg === "--project") while (valueNext()) i++;
    else if (WITH_VALUE.has(arg) && valueNext()) i++;
    else if (/:\d+$/.test(arg)) lines = true;
    else if (!arg.startsWith("-")) filters.push(arg);
  }
  if (!filters.length) return !lines;
  const taken = files.filter((file) => filters.some((f) => file.includes(f) || matches(f, file)));
  return taken.length > files.length / 2;
}
/** Отбор Playwright — регулярное выражение по пути файла. */
function matches(filter: string, file: string) {
  try {
    return new RegExp(filter, "i").test(file);
  } catch {
    return false;
  }
}

/** Значение ключа: «--output dir» или «--output=dir». */
function valueOf(args: readonly string[], key: string) {
  const glued = args.find((a) => a.startsWith(`${key}=`));
  if (glued) return glued.slice(key.length + 1);
  return args.includes(key) ? args[args.indexOf(key) + 1] : undefined;
}

/** Команда playwright test берёт весь набор. Воркеры читают конфиг без слова test в аргументах — их не касается. */
function isFull(argv: readonly string[]) {
  const at = argv.indexOf("test");
  const args = argv.slice(at + 1);
  // --ui открывает окно, тесты в нём выбирает человек
  if (at < 0 || args.some((a) => /^(--list|--help|-h|--ui|--ui-(host|port)(=.*)?)$/.test(a))) return false;
  const e2e = import.meta.dirname;
  const files = fs
    .readdirSync(e2e, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".spec.ts") && !f.startsWith("perf"))
    .map((f) => path.join(e2e, f).replaceAll(path.sep, "/"));
  const output = path.resolve(valueOf(args, "--output") ?? path.join(e2e, "../test-results"));
  // Свой файл прошлых падений у tools/test-map.mjs
  const last = valueOf(args, "--last-failed-file") ?? process.env["PLAYWRIGHT_LAST_RUN_OUTPUT_FILE"];
  // Пустую переменную Playwright не учитывает
  return isFullRun(args, files, fs.existsSync(path.resolve(last || path.join(output, ".last-run.json"))));
}

/**
 * Зовёт конфиг, пока читается: globalSetup идёт после того, как Playwright стёр test-results с прошлыми падениями, и
 * --last-failed там уже не отличить от всего набора. Решение очереди передаём через окружение.
 */
export function stopFullRun(argv: readonly string[]) {
  const { CI, CLAUDECODE, CONSOLEM_FULL } = process.env;
  if (!argv.includes("test")) return;
  const full = !CI && isFull(argv);
  process.env["CONSOLEM_QUEUE"] = full ? "1" : "";
  if (!full || !CLAUDECODE || CONSOLEM_FULL === "1") return;
  throw new Error(
    [
      "Это прогон всего набора. Сессия Claude запускает его только при переносе прототипа, по слову владельца макета: на каждый push весь набор гоняет CI.",
      "  После правки:           pnpm e2e:changed",
      "  Один сценарий:          pnpm exec playwright test --project=new-chromium e2e/react/<имя>.spec.ts",
      "  Упавшие в прошлый раз:  та же команда check_changed.py с --last-failed",
      "  Прототип:               python3 tools/check_changed.py webui/protos/NN (из корня)",
      "Переносишь прототип — python3 tools/check_changed.py --level 2 --full (из корня).",
    ].join("\n"),
  );
}

// ── Очередь ──
const PORT = 47_913;
const GREETING = "полный прогон consolem";
const HOUR = 3_600_000;
/** Столько раз подряд молчит тот, кто занял порт, — это не наш прогон: наш под нагрузкой отвечает не сразу, но отвечает */
const SILENT = 30;

/**
 * Дождаться своей очереди: прогон занимает порт, пока идёт. Порт, а не файл: прогон убили — система освобождает его сама.
 * Возвращает функцию, которая отдаёт очередь.
 */
export async function takeTurn(
  { port = PORT, pause = 2000, limit = HOUR, about = process.cwd() } = {},
  say: (text: string) => void = console.log,
): Promise<() => void> {
  const since = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const until = Date.now() + limit;
  let said = "";
  let silent = 0;
  for (;;) {
    const server = net.createServer((socket) => {
      socket.on("error", () => undefined);
      socket.end(`${GREETING} — ${about}, с ${since}`);
    });
    const free = await new Promise<boolean>((ok) => {
      server.once("error", () => {
        ok(false);
      });
      server.listen(port, "127.0.0.1", () => {
        ok(true);
      });
    });
    if (free) {
      server.unref();
      return () => server.close();
    }
    const who = await whoHolds(port);
    silent = who === "" ? silent + 1 : 0;
    if ((who && !who.startsWith(GREETING)) || silent > SILENT) {
      say(`Порт ${String(port)} занят другой программой: иду без очереди`);
      return () => undefined;
    }
    if (Date.now() > until)
      throw new Error(`Не дождался очереди за ${String(Math.round(limit / 60_000))} мин. ${who ?? ""}`);
    if (who && who !== said) {
      said = who;
      say(`Жду очереди: на этом компьютере уже идёт ${who}`);
    }
    await sleep(pause);
  }
}
/** Кто занял порт; null — он как раз освободился. */
function whoHolds(port: number) {
  return new Promise<string | null>((ok) => {
    let text = "";
    const socket = net.connect(port, "127.0.0.1");
    socket.setEncoding("utf8");
    socket.setTimeout(2000, () => {
      socket.destroy();
      ok(text);
    });
    socket.on("data", (part: string) => (text += part));
    socket.on("error", () => {
      ok(null);
    });
    socket.on("end", () => {
      ok(text);
    });
  });
}

/** globalSetup: один полный прогон на компьютере одновременно; остальные ждут. Отбор тестов и CI очереди не знают. */
export default async function queue() {
  if (!process.env["CONSOLEM_QUEUE"]) return;
  return await takeTurn();
}
