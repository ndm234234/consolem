import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { overlay, runStep, steps } from "../tools/proto-check.mjs";

// Ошибки прототипа находятся: он лежит поверх копии webui/, и проверки видят его файлы на их местах
test("ошибки типа, ESLint и вида кода названы путём прототипа", { timeout: 120_000 }, () => {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "consolem-proto-check-")));
  try {
    const proto = path.join(temp, "src");
    fs.mkdirSync(path.join(proto, "src/core"), { recursive: true });
    // Общий файл меняет тип: ошибку дают и общие файлы, которые его берут
    fs.writeFileSync(path.join(proto, "src/core/now.ts"), "export const now: number = 'сейчас'\n");
    fs.writeFileSync(path.join(proto, "src/core/fresh.ts"), "export const fresh: any = 1;\n");
    const out = path.join(temp, "copy");
    const files = overlay(proto, "999", out);
    expect(files).toEqual(["src/core/fresh.ts", "src/core/now.ts"]);
    expect(fs.existsSync(path.join(out, "webui/protos/999/src/core/now.ts"))).toBe(true);

    const run = (title: string) => {
      const step = steps(files).find(([name]) => name === title);
      if (!step) throw new Error(`Нет проверки «${title}»`);
      return runStep(step[1], out, "999", files);
    };
    const types = run("TypeScript");
    expect(types.ok).toBe(false);
    expect(types.text).toContain("protos/999/src/core/now.ts(1,14): error TS2322");
    const lint = run("ESLint");
    expect(lint.ok).toBe(false);
    expect(lint.text).toContain("protos/999/src/core/fresh.ts");
    expect(run("вид кода").text).toContain("protos/999/src/core/now.ts");
  } finally {
    fs.rmSync(temp, { recursive: true });
  }
});
