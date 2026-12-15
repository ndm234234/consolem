/** Сторона шлюза видео: офер SDP, ответ, отбой (WHEP). Адреса stub:// обслуживает api/whep-stub.js: на стенде шлюза нет. */
interface Stub {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  piece: (url: string) => string;
}
declare global {
  interface Window {
    ConsolemWhepStub?: Stub;
  }
}

export const isStub = (url: string) => url.startsWith("stub://");
const call = (url: string, init: RequestInit) =>
  isStub(url) && window.ConsolemWhepStub ? window.ConsolemWhepStub.fetch(url, init) : fetch(url, init);
/** Адрес файла с куском записи. */
export const pieceUrl = (url: string) =>
  isStub(url) && window.ConsolemWhepStub ? window.ConsolemWhepStub.piece(url) : url;

export interface Door {
  url: string;
  token: string;
  expiresAt: string;
  /** Имя шлюза: за той же дверью может встать другой */
  gateway?: string;
}
interface GatewayAnswer {
  /** 0 — шлюз не ответил */
  status: number;
  /** SDP или тело отказа */
  text: string;
  location: string;
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function postOffer(door: Door, sdp: string): Promise<GatewayAnswer> {
  try {
    const res = await call(door.url, {
      method: "POST",
      headers: { "Content-Type": "application/sdp", ...auth(door.token) },
      body: sdp,
    });
    return { status: res.status, text: await res.text(), location: res.headers.get("Location") ?? "" };
  } catch {
    return { status: 0, text: "", location: "" };
  }
}

/** Отбой. Не дошёл — сессию снимет сам шлюз. */
export async function hangUp(session: string, token: string, leaving = false) {
  try {
    await call(session, { method: "DELETE", keepalive: leaving, headers: auth(token) });
  } catch {
    // Шлюз недоступен
  }
}

/** Адрес сессии: Location считается от двери шлюза, а дверь — начало адреса до /whep/ или /talk/. */
export function sessionUrl(door: string, location: string): string {
  if (/^[a-z]+:\/\//i.test(location)) return location;
  const base = /^(.*)\/(?:whep|talk)\//.exec(door)?.[1] ?? new URL(door).origin;
  return `${base}/${location.replace(/^\/+/, "")}`;
}

interface GatewayError {
  error?: string;
  detail?: string;
}
function errorOf({ text }: GatewayAnswer): GatewayError {
  try {
    return JSON.parse(text) as GatewayError;
  } catch {
    return {};
  }
}
/** Отказ шлюза его словами. */
export function gatewayWords(answer: GatewayAnswer): string {
  const { detail, error } = errorOf(answer);
  return detail ?? error ?? String(answer.status);
}
/** Шлюз ещё не готов: спросить снова. */
export function isRetryable(answer: GatewayAnswer): boolean {
  const { status } = answer;
  return [0, 500, 503].includes(status) || (status === 404 && errorOf(answer).error !== "stream refused");
}

export function canShowH265(): boolean {
  return RTCRtpReceiver.getCapabilities("video")?.codecs.some((c) => isH265(c.mimeType)) ?? false;
}
export const isH265 = (codec: string) => /h265|h\.265|hevc/i.test(codec);

/** Chrome нумерует H.265 ниже 96, а шлюз принимает только 96–127: номера переносим до отправки. */
export function withDynamicH265(sdp: string): string {
  const used = new Set([...sdp.matchAll(/a=rtpmap:(\d+) /g)].map((m) => Number(m[1])));
  const free = Array.from({ length: 32 }, (_, i) => 96 + i).filter((n) => !used.has(n));
  let out = sdp;
  for (const [, from = ""] of sdp.matchAll(/a=rtpmap:(\d+) H265\/90000/g)) {
    const to = Number(from) < 96 ? free.shift() : undefined;
    if (to === undefined) continue;
    out = out
      .replace(new RegExp(`a=(rtpmap|fmtp|rtcp-fb):${from} `, "g"), `a=$1:${to} `)
      .replace(new RegExp(`apt=${from}(?=\\r|;|$)`, "gm"), `apt=${to}`)
      .replace(/^(m=video \d+ [A-Z/]+)((?: \d+)+)/m, (_, head: string, list: string) =>
        [
          head,
          ...list
            .trim()
            .split(" ")
            .map((n) => (n === from ? String(to) : n)),
        ].join(" "),
      );
  }
  return out;
}
