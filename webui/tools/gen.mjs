// Типы из контракта и профилей: pnpm gen пишет src/core/api/gen, pnpm gen:check сравнивает с тем, что лежит.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generate } from "orval";

const webui = path.resolve(import.meta.dirname, "..");
const api = path.resolve(process.env.CONSOLEM_API_DIR ?? path.join(webui, "../api"));
const home = path.join(webui, "src/core/api");
const real = path.join(home, "gen");
const check = process.argv.includes("--check");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-gen-"));
// Проверка пишет не в src: тесты в это время обходят его целиком, и папка исчезла бы посреди обхода.
// В файлах относительный путь к send.ts, поэтому рядом с пробной папкой — копия send.ts
const base = check ? tmp : home;
const out = path.join(base, "gen");
const send = path.join(base, "send.ts");

// «vms.domain.ptz/1» → VmsDomainPtz1
const typeName = (id) => id.replace(/(?:^|[./])(\w)/g, (_, c) => c.toUpperCase());

/** Профили как описание OpenAPI: у каждого — свойства объекта и наблюдаемое состояние. Все поля необязательны. */
function profilesSpec() {
  const schemas = {};
  const profiles = fs
    .readdirSync(path.join(api, "profiles"))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(api, "profiles", f), "utf8")));
  for (const p of profiles) {
    const object = (fields) => ({
      type: "object",
      properties: Object.fromEntries(
        Object.entries(fields ?? {}).map(([k, f]) => [k, { ...f.schema, description: f.meaning }]),
      ),
    });
    schemas[`${typeName(p.id)}Properties`] = { ...object(p.properties), description: `${p.label}: ${p.id}` };
    schemas[`${typeName(p.id)}Status`] = object(p.status);
  }
  const ref = (kind) => ({
    type: "object",
    required: profiles.map((p) => p.id),
    properties: Object.fromEntries(
      profiles.map((p) => [p.id, { $ref: `#/components/schemas/${typeName(p.id)}${kind}` }]),
    ),
  });
  schemas.ProfileProperties = ref("Properties");
  schemas.ProfileStatus = ref("Status");
  return { openapi: "3.1.0", info: { title: "Профили", version: "1" }, paths: {}, components: { schemas } };
}

/** Операции моста своей страницы подсистемы (x-bridge): встроенного описания API у сборки для консоли нет. */
function bridgeOps() {
  const { paths } = JSON.parse(fs.readFileSync(path.join(api, "openapi.json"), "utf8"));
  const ops = {};
  for (const [at, item] of Object.entries(paths))
    for (const [method, op] of Object.entries(item)) {
      if (!op["x-bridge"] || at.startsWith("/test/")) continue;
      const names = (where) =>
        [...(item.parameters ?? []), ...(op.parameters ?? [])].filter((p) => p.in === where).map((p) => p.name);
      ops[op.operationId] = {
        level: op["x-bridge"],
        method: method.toUpperCase(),
        path: at,
        pathParams: names("path"),
        query: names("query"),
        body: !!op.requestBody,
      };
    }
  return `// Пишет pnpm gen: операции, которые консоль выполняет для своей страницы подсистемы (x-bridge)
export interface BridgeOp {
  level: "read" | "act" | "draft";
  method: string;
  path: string;
  pathParams: string[];
  query: string[];
  body: boolean;
}
export const BRIDGE_OPS: ReadonlyMap<string, BridgeOp> = new Map(Object.entries<BridgeOp>(${JSON.stringify(ops, null, 2)}));
`;
}

fs.rmSync(out, { recursive: true, force: true });
try {
  if (check) fs.copyFileSync(path.join(home, "send.ts"), send);
  const spec = path.join(tmp, "profiles.json");
  fs.writeFileSync(spec, JSON.stringify(profilesSpec()));
  await generate(
    {
      input: { target: path.join(api, "openapi.json") },
      output: {
        mode: "split",
        target: path.join(out, "contract.ts"),
        client: "fetch",
        urlEncodeParameters: true,
        override: {
          mutator: { path: send, name: "send" },
          fetch: { includeHttpResponseReturnType: false },
        },
      },
    },
    webui,
  );
  await generate(
    { input: { target: spec }, output: { mode: "split", target: path.join(out, "profiles.ts"), client: "fetch" } },
    webui,
  );
  // Запросов у профилей нет, нужны только типы (profiles.schemas.ts)
  fs.rmSync(path.join(out, "profiles.ts"), { force: true });
  fs.writeFileSync(path.join(out, "bridgeOps.ts"), bridgeOps());

  if (check) {
    const files = (dir) =>
      fs.existsSync(dir)
        ? fs
            .readdirSync(dir, { recursive: true, withFileTypes: true })
            .filter((e) => e.isFile())
            .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
        : [];
    const all = new Set([...files(real), ...files(out)]);
    const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
    const stale = [...all].filter((f) => read(path.join(real, f)) !== read(path.join(out, f)));
    if (stale.length) {
      console.error(`Типы устарели (${stale.join(", ")}): контракт или профиль изменились. Запустите pnpm gen.`);
      process.exitCode = 1;
    } else console.log("Типы совпадают с контрактом и профилями.");
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
