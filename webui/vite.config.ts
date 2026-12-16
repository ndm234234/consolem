import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { addSiteFiles, type PlaceConfig } from "./tools/site-files.ts";
import { zipConsole } from "./tools/zip.ts";
import { apiFiles, demoFiles } from "./tools/vite-api-files.ts";
import { consoleManifest } from "./tools/vite-manifest.ts";
import { learnCatalog } from "./tools/learn-catalog.ts";
import { protoFiles } from "./tools/vite-proto.ts";

const root = import.meta.dirname;
const repo = path.resolve(root, "..");

// Сборка одна для Pages, w2c и NGP (docs/react-plan.md, Д1): dist/console, байт в байт. Откуда данные и где вход —
// config.json рядом с index.html, его кладёт установка (INSTALL.md); сайт кладёт свой и учебные файлы (tools/site.mjs).
// e2e — та же сборка с учебным языком, под строгой CSP (строже, чем у консоли VMS: script-src, object-src, base-uri;
// нарушение валит сценарий), с файлами сайта и config.json стенда: API — стенд tools/serve_api.mjs на том же порту.
// CONSOLEM_WITHOUT_LEARN=1 — без раздела «Обучение».
// CONSOLEM_PROTO=136 — прототип из protos/136: его файлы вместо общих.
// CONSOLEM_SITE='{"demo":true}' — сборка для сайта (tools/site.mjs): после описи рядом ложатся файлы сайта и этот
// config.json; CONSOLEM_ZIP=путь — до них ещё архив сборки. Файлы консоли от этого не меняются.
const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "frame-src http: https:",
  "object-src 'none'",
  "base-uri 'none'",
].join("; ");
const strictCsp: Plugin = {
  name: "consolem-csp",
  transformIndexHtml: (html) =>
    html.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};

// Файлы сайта и config.json места — после описи: в ней их нет, как и в архиве
function placeFiles(config: PlaceConfig, zip?: string): Plugin {
  let out = "";
  return {
    name: "consolem-place-files",
    apply: "build",
    configResolved(resolved) {
      out = path.resolve(resolved.root, resolved.build.outDir);
    },
    closeBundle() {
      if (zip) zipConsole(out, path.resolve(zip));
      addSiteFiles(repo, out, config);
    },
  };
}
function sitePlace(mode: string): Plugin | false {
  // Сценариям — стенд на том же порту; входа у него нет: по 401 — уведомление, как раньше
  if (mode === "e2e") return placeFiles({ api: "/", login: null });
  const site = process.env["CONSOLEM_SITE"];
  return !!site && placeFiles(JSON.parse(site) as PlaceConfig, process.env["CONSOLEM_ZIP"] || undefined);
}

export default defineConfig(({ mode }) => {
  const proto = process.env["CONSOLEM_PROTO"];
  const protoDir = proto ? path.join(root, "protos", proto) : undefined;
  if (protoDir && !fs.existsSync(protoDir)) throw new Error(`Нет прототипа ${protoDir}`);
  const learn = !process.env["CONSOLEM_WITHOUT_LEARN"];
  const catalog = learnCatalog(learn);
  return {
    base: "./",
    publicDir: false,
    define: {
      __TEST_LANGUAGES__: JSON.stringify(mode === "e2e"),
      __LEARN_CATALOG__: JSON.stringify(catalog),
      __DEMO_FILES__: JSON.stringify(demoFiles(repo)),
    },
    plugins: [
      protoDir ? protoFiles(root, protoDir) : undefined,
      react(),
      apiFiles(repo),
      consoleManifest(catalog),
      mode === "e2e" && strictCsp,
      sitePlace(mode),
    ],
    // Стили и значки — общие с нынешней консолью, они лежат выше webui/
    // dist/proto — копии tools/proto-check.mjs: их tsconfig.json перезагрузил бы открытую страницу
    server: { fs: { allow: [repo] }, watch: { ignored: ["**/dist/**"] } },
    // Пределы браузеров — docs/react-plan.md, раздел 4, «Где работает»
    build: {
      target: ["chrome111", "edge111", "firefox114", "safari16.4"],
      outDir: proto ? `dist/p/${proto}` : mode === "e2e" ? "dist/e2e" : "dist/console",
      emptyOutDir: true,
      // Библиотеки — отдельным файлом: при обновлении консоли браузер берёт его из кэша
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: "react", test: /node_modules\/(react|react-dom|scheduler)\//, priority: 1 },
              { name: "vendor", test: /node_modules\// },
              // Общее для всех экранов — одним файлом, а не сотней мелких
              { name: "core", test: /src\/(core|ui|(form|tree)\/[^/]+$)/ },
            ],
          },
        },
      },
    },
    test: { include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.ts"] },
  };
});
