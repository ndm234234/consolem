import type { BridgeOp } from "../../core/api/gen/bridgeOps";
import { isRecord, type Json } from "../messages";
import { invalid } from "./refusal";
import { uuid } from "../../core/uuid";

interface BridgeRequest {
  method: string;
  path: string;
  body: unknown;
}
// Командам консоль даёт ключ повтора, если страница его не дала
const KEYED = new Set(["runUnitAction", "runKindAction", "startDiscovery"]);
const isScalar = (v: unknown): v is string | number | boolean =>
  typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));
// «.» и «..» браузер сворачивает в другой путь, хотя encodeURIComponent их не трогает
export const isPathValue = (v: unknown): v is string | number | boolean =>
  isScalar(v) && !["", ".", ".."].includes(String(v));

export function paramsOf(params: unknown): Json {
  if (params === undefined || params === null) return {};
  if (!isRecord(params)) throw invalid("/params");
  return params;
}

/** Запрос по описанию операции. Незнакомый параметр и значение, которое уводит на другой путь, — отказ. */
export function toRequest(name: string, op: BridgeOp, params: Json, body: unknown): BridgeRequest {
  for (const key of Object.keys(params))
    if (!op.pathParams.includes(key) && !op.query.includes(key)) throw invalid(`/params/${key}`);
  const path = op.path.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const value = Object.hasOwn(params, key) ? params[key] : undefined;
    if (!isPathValue(value)) throw invalid(`/params/${key}`);
    return encodeURIComponent(value);
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (!op.query.includes(key) || value === undefined || value === null || value === "") continue;
    const list: unknown[] = Array.isArray(value) ? value : [value];
    if (!list.every(isScalar)) throw invalid(`/params/${key}`);
    query.set(key, list.join(","));
  }
  const search = query.toString();
  return { method: op.method, path: search ? `${path}?${search}` : path, body: bodyOf(name, op, body) };
}

function bodyOf(name: string, op: BridgeOp, body: unknown): unknown {
  if (KEYED.has(name)) {
    if (body !== undefined && !isRecord(body)) throw invalid("/body");
    return { idempotencyKey: uuid(), ...body };
  }
  if (op.body && body !== undefined) return body;
  return op.method === "GET" || op.method === "DELETE" ? undefined : {};
}
