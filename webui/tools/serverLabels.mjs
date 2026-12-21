// Английские подписи сервера по ключу: lang/server/en.json. Настоящий сервер отвечает на языке интерфейса сам,
// учебный — только по-русски. Запуск: node tools/serverLabels.mjs — чего в файле нет
import fs from "node:fs";
import path from "node:path";

const webui = path.resolve(import.meta.dirname, "..");
const api = path.resolve(webui, "../api");
const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** Подписи наборов и профилей: ключ → русский текст. */
export function serverLabels() {
  const labels = new Map();
  const walk = (x) => {
    if (typeof x !== "object" || x === null) return;
    if (typeof x.key === "string" && typeof x.text === "string" && /[а-яё]/i.test(x.text)) labels.set(x.key, x.text);
    Object.values(x).forEach(walk);
  };
  for (const dir of ["fixtures", "profiles"])
    for (const f of fs.readdirSync(path.join(api, dir))) if (f.endsWith(".json")) walk(json(path.join(api, dir, f)));
  return labels;
}

export function untranslated() {
  // Ключ, который есть в словаре интерфейса, консоль переводит им (src/core/i18n/useText.ts)
  const done = { ...json(path.join(webui, "lang/en.json")), ...json(path.join(webui, "lang/server/en.json")) };
  return [...serverLabels()].filter(([key]) => !(key in done));
}

if (process.argv[1] === import.meta.filename)
  console.log(
    untranslated()
      .map(([key, text]) => `${key}: ${text}`)
      .join("\n"),
  );
