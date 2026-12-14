import type { Problem, SourceUnavailable } from "./gen/contract.schemas";
import { ApiError } from "./problem";

export interface RawResponse {
  status: number;
  body: unknown;
  headers: Record<string, string>;
}
export type Raw = (
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<RawResponse>;

/** Чтение ждёт повтора после 503: через сколько секунд и запускается ли бэкенд (params.reason: starting) */
export interface Waiting {
  sec: number;
  starting: boolean;
}

interface RequestHooks {
  lang(): string;
  /** Ждём повтора; null — дождались или бросили */
  starting(wait: Waiting | null): void;
  /** Прочитаны объекты или дерево: кто из источников не ответил, null — ответили все */
  partial(gone: SourceUnavailable[] | null): void;
  wait(ms: number): Promise<void>;
}

// Бэкенд запускается: сколько всего ждём ответа на одно чтение
const STARTING_LIMIT_MS = 300_000;
const PARTIAL_READ = /^\/(units|tree\/children|tree\/paths)(\?|$)/;

/** Запрос поверх raw клиента. Запись не повторяем никогда: сервер мог её выполнить (BACKEND.md, правило о 5xx). */
export function createRequest(raw: Raw, hooks: RequestHooks) {
  return async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<RawResponse> => {
    let waited = 0;
    for (;;) {
      let res: RawResponse;
      try {
        res = await raw(method, path, body, { "Accept-Language": hooks.lang(), ...headers });
      } catch {
        // Обрыв сети или не JSON вместо ответа
        throw new ApiError(0, null);
      } finally {
        if (waited) hooks.starting(null);
      }
      const sec = method === "GET" && res.status === 503 ? retryAfter(res) : 0;
      if (sec > 0 && waited + sec * 1000 <= STARTING_LIMIT_MS) {
        waited += sec * 1000;
        hooks.starting({ sec, starting: asProblem(res.body)?.params?.["reason"] === "starting" });
        await hooks.wait(sec * 1000);
        continue;
      }
      if (res.status >= 400) throw new ApiError(res.status, asProblem(res.body));
      if (method === "GET" && res.status === 200 && PARTIAL_READ.test(path)) hooks.partial(unavailable(res.body));
      return res;
    }
  };
}

/** If-Match: версия, с которой человек начал правку. */
export const ifMatch = (version: string) => ({ headers: { "If-Match": `"${version}"` } });

// Секунды — из заголовка, а если его не видно (CORS), из params.retryAfter
function retryAfter(res: RawResponse): number {
  return Number(res.headers["retry-after"]) || Number(asProblem(res.body)?.params?.["retryAfter"]) || 0;
}

function asProblem(body: unknown): Problem | null {
  return typeof body === "object" && body !== null && "code" in body ? (body as Problem) : null;
}

function unavailable(body: unknown): SourceUnavailable[] | null {
  const gone = typeof body === "object" && body !== null && "unavailable" in body ? body.unavailable : null;
  return Array.isArray(gone) && gone.length ? (gone as SourceUnavailable[]) : null;
}
