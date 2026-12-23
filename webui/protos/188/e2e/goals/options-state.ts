import { readFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Api, expect, type Unit, wait } from "./goal.ts";

// Состояние опций на сервере — для сценариев, которые меняют настройки (options.spec.ts, export-template.spec.ts, map-providers.spec.ts): всё,
// что опции могут изменить, одним деревом. Сценарий сравнивает его целиком: видно и нужное поле, и чужое, которое
// консоль задела.

export type Tree = { [key: string]: unknown };
export interface Schema {
  type?: string | string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  writeOnly?: boolean;
  "x-enum-labels"?: Record<string, { text?: string }>;
}
/** Что умеют опции на сервере: политика одна на систему, свойства — у каждого домена */
export interface State {
  policy: Tree;
  domains: Record<string, Tree>;
}
export const contract = (name: string) =>
  (
    JSON.parse(readFileSync(path.join(import.meta.dirname, "../../../api/openapi.json"), "utf8")) as {
      components: { schemas: Record<string, Schema> };
    }
  ).components.schemas[name] ?? {};

export const put = (at: string, value: unknown): Tree =>
  at.split(".").reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Tree;

export const isTree = (x: unknown): x is Tree => typeof x === "object" && x !== null && !Array.isArray(x);
export const omit = (from: Tree, ...keys: string[]): Tree =>
  Object.fromEntries(Object.entries(from).filter(([key]) => !keys.includes(key)));
export const dig = (from: unknown, at: string): unknown =>
  at.split(".").reduce<unknown>((x, key) => (isTree(x) ? x[key] : undefined), from);
export function merged(was: Tree, patch: Tree): Tree {
  const out = omit(was, ...Object.keys(patch).filter((key) => patch[key] === null));
  for (const [key, x] of Object.entries(patch))
    if (x !== null) out[key] = isTree(x) && isTree(out[key]) ? merged(out[key], x) : x;
  return out;
}
/** «Срока нет» у поля, которое по контракту хранит null: иначе его не отличить от снятого поля */
export const NONE = "null";
/** Поля, которых сервер не прислал, — умолчаниями контракта: «Отменить» пишет умолчание явно, это то же самое.
 * null — тоже «поля нет»: в Merge Patch он снимает поле. Кроме полей, где контракт разрешает null */
export function filled(value: Tree, schema: Schema): Tree {
  const nullable = (key: string) => schema.properties?.[key]?.type?.includes("null") === true;
  const out = omit(value, ...Object.keys(value).filter((key) => value[key] === null));
  for (const key of Object.keys(value)) if (value[key] === null && nullable(key)) out[key] = NONE;
  for (const [key, s] of Object.entries(schema.properties ?? {})) {
    if (s.writeOnly) continue;
    if (s.properties) {
      const now = isTree(out[key]) ? out[key] : {};
      const inner = filled({ ...(isTree(s.default) ? s.default : {}), ...now }, s);
      if (Object.keys(inner).length) out[key] = inner;
    } else {
      const value = out[key] ?? s.default;
      if (value !== undefined) out[key] = value;
    }
    // Порядок в наборе значений ничего не значит
    if (Array.isArray(out[key]) && s.items?.type === "string") out[key] = (out[key] as string[]).toSorted();
  }
  return out;
}
export const schemaOf = async (api: Api): Promise<Schema> =>
  ((await api.kinds()).find((k) => k.kind === "domain")?.schema ?? {}) as Schema;
export async function stateOf(api: Api): Promise<State> {
  const policy = (await api.can("getAccessPolicy")) ? omit(await api.get<Tree>("/access/policy"), "version") : {};
  const schema = await schemaOf(api);
  const domains = await api.units("implements=core.domain/1");
  return {
    policy: filled(policy, contract("AccessPolicy")),
    domains: Object.fromEntries(domains.map((d) => [d.uid, filled(d.properties, schema)])),
  };
}
/** Чем состояния различаются: «policy.pwdMinLength: 8 → 13» */
export function diff(want: unknown, got: unknown, at = ""): string[] {
  if (isDeepStrictEqual(want, got)) return [];
  if (!isTree(want) || !isTree(got)) return [`${at}: ждали ${JSON.stringify(want)}, на сервере ${JSON.stringify(got)}`];
  return [...new Set([...Object.keys(want), ...Object.keys(got)])].flatMap((key) =>
    diff(want[key], got[key], at ? `${at}.${key}` : key),
  );
}
export const offline = (d: Unit) => d.status?.link === "offline";
export const settled = (api: Api, want: State, what: string) =>
  expect.poll(async () => diff(want, await stateOf(api)), { message: what, timeout: wait(10_000) }).toEqual([]);

/** Два дерева правки в одно; null в Merge Patch снимает поле, поэтому остаётся */
const joined = (a: Tree, b: Tree): Tree => {
  const out = { ...a };
  for (const [key, x] of Object.entries(b)) out[key] = isTree(x) && isTree(out[key]) ? joined(out[key], x) : x;
  return out;
};
/** Вернуть после цели эти поля политики и доменов. Другие не трогает: на чужом сервере их в это время правят люди. */
export async function keepOptions(api: Api, fields: { policy?: string[]; domain?: string[] }) {
  /** Правка, которая из now делает was */
  const back = (was: unknown, now: unknown): unknown =>
    isTree(was) && isTree(now)
      ? Object.fromEntries(
          [...new Set([...Object.keys(was), ...Object.keys(now)])]
            .filter((key) => !isDeepStrictEqual(was[key], now[key]))
            .map((key) => [key, back(was[key], now[key])]),
        )
      : (was ?? null);
  const patchOf = (was: Tree, now: Tree, paths: string[]) =>
    paths
      .filter((at) => !isDeepStrictEqual(dig(was, at), dig(now, at)))
      .reduce<Tree>((patch, at) => joined(patch, put(at, back(dig(was, at), dig(now, at)))), {});
  const { policy = [], domain = [] } = fields;
  if (domain.length)
    for (const d of await api.units("implements=core.domain/1"))
      api.undo(`вернуть опции домена «${d.name}»`, async () => {
        const patch = patchOf(d.properties, (await api.unit(d.uid)).properties, domain);
        if (Object.keys(patch).length) await api.patch(d.uid, { properties: patch });
      });
  if (!policy.length) return;
  const was = await api.get<Tree>("/access/policy");
  api.undo("вернуть политику паролей и входа", async () => {
    const now = await api.get<Tree>("/access/policy");
    const patch = patchOf(was, now, policy);
    if (Object.keys(patch).length)
      await api.send("PATCH", "/access/policy", patch, { "If-Match": `"${String(now["version"])}"` });
  });
}
