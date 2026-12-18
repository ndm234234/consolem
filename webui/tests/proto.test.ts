import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build, type Plugin } from "vite";
import { expect, test } from "vitest";
import { protoFiles } from "../tools/vite-proto.ts";

const root = path.resolve(import.meta.dirname, "..");

async function code(plugins: Plugin[]) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-proto-"));
  try {
    await build({ root, mode: "demo", logLevel: "error", plugins, build: { outDir, emptyOutDir: true } });
    const assets = path.join(outDir, "assets");
    const js = fs.readdirSync(assets).filter((f) => f.endsWith(".js"));
    return js.map((f) => fs.readFileSync(path.join(assets, f), "utf8")).join("\n");
  } finally {
    fs.rmSync(outDir, { recursive: true });
  }
}

test("прототип меняет надпись и добавляет файл, основной их не видит", { timeout: 60_000 }, async () => {
  const proto = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-proto-src-"));
  try {
    fs.mkdirSync(path.join(proto, "src/shell"), { recursive: true });
    const rail = fs.readFileSync(path.join(root, "src/shell/Rail.tsx"), "utf8");
    expect(rail).toContain('aria-label="AxxonSoft"');
    const changed = `import { LABEL } from "./label";\n${rail.replace('aria-label="AxxonSoft"', "aria-label={LABEL}")}`;
    fs.writeFileSync(path.join(proto, "src/shell/Rail.tsx"), changed);
    fs.writeFileSync(path.join(proto, "src/shell/label.ts"), 'export const LABEL = "Надпись прототипа";\n');
    const withProto = await code([protoFiles(root, proto)]);
    expect(withProto).toContain("Надпись прототипа");
    // Общие файлы прототип берёт из основного
    expect(withProto).toContain("rail.hardware");
    expect(await code([])).not.toContain("Надпись прототипа");
  } finally {
    fs.rmSync(proto, { recursive: true });
  }
});

test("прототип со своим index.html: страница прототипа в корне сборки", { timeout: 60_000 }, async () => {
  const proto = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-proto-src-"));
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-proto-"));
  try {
    const page = fs.readFileSync(path.join(root, "index.html"), "utf8");
    fs.writeFileSync(
      path.join(proto, "index.html"),
      page.replace('<div id="root"></div>', '<div id="root"></div><i class="proto-page"></i>'),
    );
    await build({
      root,
      mode: "demo",
      logLevel: "error",
      plugins: [protoFiles(root, proto)],
      build: { outDir, emptyOutDir: true },
    });
    // Страницу ждут сайт и опись сборки: прежде она уходила в protos/NN/index.html, и сайт не собирал прототип
    expect(fs.readFileSync(path.join(outDir, "index.html"), "utf8")).toContain('class="proto-page"');
    expect(fs.readdirSync(outDir).filter((f) => f.endsWith(".html") || f === "protos")).toEqual(["index.html"]);
  } finally {
    fs.rmSync(proto, { recursive: true });
    fs.rmSync(outDir, { recursive: true });
  }
});
