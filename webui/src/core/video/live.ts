import { startUnitLive } from "../api/gen/contract";
import type { LiveRequest } from "../api/gen/contract.schemas";
import { ApiError } from "../api/problem";
import {
  canShowH265,
  gatewayWords,
  hangUp,
  isH265,
  isRetryable,
  isStub,
  postOffer,
  sessionUrl,
  withDynamicH265,
  type Door,
} from "./whep";

const RETRY_MS = 1500;
const MAX_OFFERS = 21;
export const MAX_RETRIES = MAX_OFFERS - 1;
// Меньше этого до конца токена — соединение уже не успеет установиться
const CONNECT_MS = 5000;

export type Refusal =
  | { code: "noWebRtc" | "noH265" | "gaveUp" | "badAnswer" | "noRecord" | "otherNetwork" }
  /** Камеру показывает другой кластер: его адрес */
  | { code: "otherCluster"; url: string }
  | { code: "gateway"; words: string }
  | { code: "problem"; error: unknown };
class Refused extends Error {
  readonly why: Refusal;
  constructor(why: Refusal) {
    super(why.code);
    this.why = why;
  }
}

export interface LiveOptions extends LiveRequest {
  /** Кодеки потока, который покажут: все H.265 — нужен браузер с H.265 */
  codecs: string[];
}
interface Handlers {
  onRetry: (n: number) => void;
  onStream: (stream: MediaStream) => void;
  onDoor: (gateway: string, stub: boolean) => void;
  onConnected: () => void;
  /** Связь пропала: пора начать заново */
  onLost: (afterMs: number) => void;
  onRefused: (why: Refusal) => void;
}
interface Session {
  url: string;
  door: Door;
}

/** Одно подключение к живому видео: дверь шлюза от API, офер WHEP, повторы. Закрыли — больше не оживает. */
export class LiveSession {
  readonly #uid: string;
  readonly #options: LiveOptions;
  readonly #on: Handlers;
  #pc: RTCPeerConnection | null = null;
  #session: Session | null = null;
  #closed = false;

  constructor(uid: string, options: LiveOptions, on: Handlers) {
    this.#uid = uid;
    this.#options = options;
    this.#on = on;
  }

  async start() {
    try {
      await this.#connect();
    } catch (e) {
      if (this.#closed) return;
      this.close();
      this.#on.onRefused(e instanceof Refused ? e.why : { code: "problem", error: e });
    }
  }

  close(leaving = false) {
    this.#closed = true;
    this.#pc?.close();
    if (this.#session) void this.#hangUp(this.#session, leaving);
    this.#session = null;
  }

  async #connect() {
    if (typeof RTCPeerConnection !== "function") throw new Refused({ code: "noWebRtc" });
    const { codecs } = this.#options;
    if (codecs.length && codecs.every(isH265) && !canShowH265()) throw new Refused({ code: "noH265" });
    const pc = new RTCPeerConnection();
    this.#pc = pc;
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.addTransceiver("audio", { direction: "recvonly" });
    // Шлюз мог не назвать поток дорожек: собираем свой
    const own = new MediaStream();
    pc.ontrack = ({ track, streams: [stream] }) => {
      if (!stream) own.addTrack(track);
      this.#on.onStream(stream ?? own);
    };
    pc.onconnectionstatechange = () => {
      this.#watch(pc);
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription({ type: "offer", sdp: withDynamicH265(offer.sdp ?? "") });
    const answer = await this.#negotiate(pc.localDescription?.sdp ?? "");
    if (answer === null) return;
    try {
      await pc.setRemoteDescription({ type: "answer", sdp: answer });
    } catch {
      throw new Refused({ code: "badAnswer" });
    }
  }

  // Ответ шлюза; null — за это время закрыли
  async #negotiate(sdp: string): Promise<string | null> {
    let door: Door | null = null;
    let offers = 0;
    let rejected = false;
    let renewed = false;
    for (;;) {
      door ??= await this.#askDoor();
      if (door) {
        const answer = await postOffer(door, sdp);
        if (answer.status === 201) return this.#accept(door, answer.text, answer.location);
        if (this.#closed) return null;
        // Токен не принят: дверь заново, один раз
        if (answer.status === 403 && !rejected) {
          rejected = true;
          offers++;
          door = null;
          continue;
        }
        if (!isRetryable(answer)) throw new Refused({ code: "gateway", words: gatewayWords(answer) });
      }
      offers++;
      const expiring = door !== null && Date.parse(door.expiresAt) - Date.now() - RETRY_MS < CONNECT_MS;
      if (offers >= MAX_OFFERS || expiring) {
        // Раздачу могли создать в другом месте: другой адрес или другой шлюз за той же дверью — ещё серия
        const fresh: Door | null = renewed ? null : await this.#askDoor();
        if (!fresh || (fresh.url === door?.url && fresh.gateway === door.gateway))
          throw new Refused({ code: "gaveUp" });
        renewed = true;
        door = fresh;
        offers = 0;
        continue;
      }
      if (this.#isClosed()) return null;
      this.#on.onRetry(offers);
      await new Promise((ok) => setTimeout(ok, RETRY_MS));
      if (this.#isClosed()) return null;
    }
  }

  // Дверь шлюза; null — сервер не ответил, спросить позже
  async #askDoor(): Promise<Door | null> {
    const { width, height, network, streamId } = this.#options;
    // Сеть — всегда, как в старой: local — и умолчание контракта
    const body = { width, height, network: network ?? "local", ...(streamId && { streamId }) };
    try {
      const { whepUrl, gateway = "", ...door } = await startUnitLive(this.#uid, body);
      if (!this.#closed) this.#on.onDoor(gateway, isStub(whepUrl));
      return { ...door, gateway, url: whepUrl };
    } catch (e) {
      if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) return null;
      const problem = e instanceof ApiError ? e.problem : null;
      if (problem?.code === "OTHER_NETWORK") throw new Refused({ code: "otherNetwork" });
      const url = problem?.params?.["url"];
      if (problem?.code === "OTHER_CLUSTER")
        throw new Refused({ code: "otherCluster", url: typeof url === "string" ? url : "" });
      throw e;
    }
  }

  #accept(door: Door, sdp: string, location: string): string | null {
    const session = { door, url: location && sessionUrl(door.url, location) };
    // Ответ опоздал: сессию снимаем сразу
    if (this.#closed) {
      void this.#hangUp(session, false);
      return null;
    }
    this.#session = session;
    return sdp;
  }

  #watch(pc: RTCPeerConnection) {
    if (this.#closed) return;
    const { connectionState: state } = pc;
    if (state === "connected") this.#on.onConnected();
    // Случайная добавка: зрители одной камеры не придут разом
    if (state === "disconnected") this.#on.onLost(5000 + Math.random() * 3000);
    if (state === "failed" || state === "closed") this.#on.onLost(1000 + Math.random() * 3000);
  }

  async #hangUp({ url, door }: Session, leaving: boolean) {
    if (!url) return;
    const fresh = leaving || Date.parse(door.expiresAt) - Date.now() > CONNECT_MS ? door : await this.#freshDoor(door);
    await hangUp(url, fresh.token, leaving);
  }
  async #freshDoor(door: Door): Promise<Door> {
    try {
      return (await this.#askDoor()) ?? door;
    } catch {
      return door;
    }
  }
  // TypeScript не знает, что за время await поле могло измениться
  #isClosed() {
    return this.#closed;
  }
}
