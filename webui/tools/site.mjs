// React-часть сайта Pages: node tools/site.mjs ПАПКА → консоль в самой ПАПКЕ, ПАПКА/p/NN/ для каждого прототипа и архив
// ПАПКА/consolem-webui.zip. Сборка та же, что у w2c и NGP
// (docs/react-plan.md, Д1): файлы консоли одинаковы до байта. Только сайт кладёт рядом свой config.json с учебными
// данными, учебное видео и тестовые страницы: это делает сама сборка по CONSOLEM_SITE после описи, архив — по
// CONSOLEM_ZIP до них (vite.config.ts, tools/site-files.ts). Старая консоль — ПАПКА/old/, её кладёт не этот файл.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const webui = path.resolve(import.meta.dirname, "..");
const out = process.argv[2] && path.resolve(process.argv[2]);
if (!out) throw new Error("Куда собирать: node tools/site.mjs ПАПКА [--console]");
// --console — только консоль, без прототипов: локальный показ (serve.sh, serve.bat)
const onlyConsole = process.argv.includes("--console");

// Служба ассистента учебной страницы открыта всем, её ставит только сайт w2c (src/assistant/service.ts)
const assist = process.env["GITHUB_REPOSITORY_OWNER"] === "altumur" ? "https://cammeta-checks.taile99433.ts.net" : null;
const config = JSON.stringify({ demo: true, ...(assist && { assist }) });

function build(target, proto, zip) {
  const args = ["node_modules/vite/bin/vite.js", "build", "--logLevel", "warn", "--outDir", target];
  const env = { ...process.env, CONSOLEM_PROTO: proto ?? "", CONSOLEM_SITE: config, CONSOLEM_ZIP: zip ?? "" };
  return spawnSync("node", args, { cwd: webui, env, stdio: "inherit" }).status === 0;
}

// Сборка чистит свою папку, а в ПАПКЕ уже лежит остальной сайт: собираем рядом и переносим
const temp = path.join(out, ".console");
if (!build(temp, null, path.join(out, "consolem-webui.zip"))) process.exit(1);
fs.cpSync(temp, out, { recursive: true });
fs.rmSync(temp, { recursive: true });

const protos = path.join(webui, "protos");
for (const name of fs.existsSync(protos) && !onlyConsole ? fs.readdirSync(protos).sort() : []) {
  if (!/^\d+$/.test(name)) continue;
  const target = path.join(out, "p", name);
  // Замороженный прототип лежит собранным в p/NN/ репозитория (protos/189/README.md): копируем, а не собираем
  const frozen = path.join(webui, "../p", name);
  if (fs.existsSync(path.join(frozen, "index.html"))) {
    fs.cpSync(frozen, target, { recursive: true });
    continue;
  }
  if (build(target, name)) continue;
  // Сломанный прототип не держит остальной сайт
  console.log(`::error::Прототип ${name} не собрался`);
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  const text = `Прототип ${name} не собрался. Причина — в GitHub Actions.`;
  fs.writeFileSync(path.join(target, "index.html"), `<!doctype html><meta charset="utf-8"><p>${text}</p>\n`);
}
