import { apiAddress } from "../../../core/api/connection";
import { place } from "../../../core/place/place";
import { isDemoMode } from "./api";

export interface PtyWsMessage {
  readonly type: "data" | "meta" | "exit";
  readonly data_b64?: string;
  readonly offset?: number;
  readonly live?: boolean;
  readonly state?: string;
  readonly urls?: readonly string[];
  readonly device_code?: string;
  readonly profile_dir?: string;
  readonly error?: string;
}

export function buildWsUrlFromBase(
  apiBase: string,
  pageHref: string,
  path: string,
  query?: Readonly<Record<string, string | number | undefined>>,
): string {
  const cleanBase = apiBase.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${cleanBase}${cleanPath}`, pageHref);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

export function buildApiWsUrl(
  path: string,
  query?: Readonly<Record<string, string | number | undefined>>,
): string | null {
  if (isDemoMode()) return null;
  if (typeof globalThis.location === "undefined" || typeof globalThis.WebSocket === "undefined") return null;
  const base = apiAddress(globalThis.location.search, place());
  if (!base) return null;
  return buildWsUrlFromBase(base, globalThis.location.href, path, query);
}

function asOptionalStr(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function asOptionalNum(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function asOptionalStrList(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v.filter((x): x is string => typeof x === "string");
}

export function parsePtyWsMessage(raw: unknown): PtyWsMessage | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const o = parsed as Record<string, unknown>;
  const rawType = typeof o["type"] === "string" ? o["type"].trim().toLowerCase() : "";
  if (rawType !== "data" && rawType !== "meta" && rawType !== "exit") return null;

  const dataB64 = asOptionalStr(o["data_b64"]);
  const offset = asOptionalNum(o["offset"]);
  const live = typeof o["live"] === "boolean" ? o["live"] : undefined;
  const state = asOptionalStr(o["state"]);
  const urls = asOptionalStrList(o["urls"]);
  const deviceCode = asOptionalStr(o["device_code"]);
  const profileDir = asOptionalStr(o["profile_dir"]);
  const error = asOptionalStr(o["error"]);

  return {
    type: rawType,
    ...(dataB64 !== undefined ? { data_b64: dataB64 } : {}),
    ...(offset !== undefined ? { offset } : {}),
    ...(live !== undefined ? { live } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(urls !== undefined ? { urls } : {}),
    ...(deviceCode !== undefined ? { device_code: deviceCode } : {}),
    ...(profileDir !== undefined ? { profile_dir: profileDir } : {}),
    ...(error !== undefined ? { error } : {}),
  };
}
