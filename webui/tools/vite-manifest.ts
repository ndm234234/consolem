import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import type { LearnCatalog } from "./learn-catalog.ts";

// Опись сборки по правилам tools/build_webui.py: MANIFEST.json и никакого кода внутри страницы. Сборка одна для Pages,
// w2c и NGP (docs/react-plan.md, Д1). Настройка места config.json в неё не входит: его кладёт установка (webui/INSTALL.md).
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  // Карты исходников — только в сборке карты тестов: vite build --mode e2e --sourcemap (tools/test-map.mjs)
  ".map": "application/json",
};

function purpose(name: string): string {
  if (name === "index.html") return "входная страница";
  if (name === "learn-catalog.json") return "каталог учебных глав для бэкенда VMS";
  if (name === "assets/load-guard.js") return "сообщение, если модули интерфейса не загрузились";
  if (name === "assets/client.js") return "клиент API";
  if (name === "assets/whep-stub.js")
    return "подставной WHEP стенда: отвечает только на адрес stub://, настоящий бэкенд такого адреса не выдаёт";
  if (name === EXAMPLE) return "образец config.json — настройки места (webui/INSTALL.md); консоль его не читает";
  if (name.endsWith(".map")) return "карта исходников: только сборка карты тестов (tools/test-map.mjs)";
  if (name.startsWith("demo/"))
    return "встроенный сервер: только в учебном режиме «Обучения» или с demo: true в config.json";
  return (
    { ".js": "код", ".css": "стили", ".woff2": "шрифт", ".json": "подписи интерфейса" }[path.extname(name)] ??
    "картинка"
  );
}

/** Что не выполнится под CSP «script-src 'self'; object-src 'none'; base-uri 'none'». */
export function cspProblems(page: string): string[] {
  const out: string[] = [];
  for (const m of page.matchAll(/<script\b([^>]*)>/gi)) if (!/\ssrc=/.test(m[1] ?? "")) out.push("встроенный <script>");
  for (const m of page.matchAll(/<[a-z][^>]*?\s(on[a-z]+)\s*=/gi)) out.push(`атрибут ${m[1] ?? ""}`);
  if (/(href|src)\s*=\s*["']?\s*javascript:/i.test(page)) out.push("ссылка javascript:");
  if (/<base\b/i.test(page)) out.push("<base>");
  if (/\s(?:src|href)\s*=\s*["']?\//i.test(page)) out.push("путь от корня сайта: страница живёт под /backend/");
  return out;
}

/** Образец настройки места. Адреса — умолчания кода (src/core/place/place.ts). */
const EXAMPLE = "config.example.json";
const example = { api: "api", login: "../", demo: false };

export function consoleManifest(catalog: LearnCatalog): Plugin {
  let out = "";
  return {
    name: "consolem-manifest",
    apply: "build",
    configResolved(config) {
      out = path.resolve(config.root, config.build.outDir);
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "learn-catalog.json",
        source: `${JSON.stringify(catalog, null, 2)}\n`,
      });
      this.emitFile({ type: "asset", fileName: EXAMPLE, source: `${JSON.stringify(example, null, 2)}\n` });
    },
    writeBundle() {
      const problems = cspProblems(fs.readFileSync(path.join(out, "index.html"), "utf8"));
      if (problems.length) throw new Error(`Сборка не годится для консоли: ${problems.join("; ")}`);
      if (fs.existsSync(path.join(out, "config.json")))
        throw new Error("config.json — файл места, в сборку он не входит");
      const names = fs
        .readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => path.relative(out, path.join(e.parentPath, e.name)).replaceAll(path.sep, "/"))
        // Входная страница первой, остальные — по алфавиту: порядок одинаков на любой машине
        .sort((a, b) => Number(b === "index.html") - Number(a === "index.html") || (a < b ? -1 : 1));
      const manifest = names.map((name) => {
        const data = fs.readFileSync(path.join(out, name));
        const type = TYPES[path.extname(name)];
        if (!type) throw new Error(`Неизвестный тип файла: ${name} (tools/vite-manifest.ts)`);
        const sha256 = createHash("sha256").update(data).digest("hex");
        return { name, type, purpose: purpose(name), size: data.length, sha256 };
      });
      fs.writeFileSync(path.join(out, "MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    },
  };
}
