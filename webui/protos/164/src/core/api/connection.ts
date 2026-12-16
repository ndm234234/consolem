import { learnCatalog } from "../learn/catalog";
import { embedded, place, searchApi, type Place } from "../place/place";
import type { Subscribe } from "./liveStream";
import type { AssistEvent, AssistTurnRequest } from "./gen/contract.schemas";
import type { Raw } from "./request";
import { apiStatus } from "./status";

// Связь с сервером: клиент api/client.js и, в учебном режиме или с demo: true в config.json, встроенный сервер
// api/server.js. Оба — обычные скрипты: клиент страница подключает раньше приложения (tools/vite-api-files.ts),
// сервер main.tsx грузит до запуска (core/place/server.ts).

interface TurnOptions {
  /** Конечное сообщение: поток без него оборван */
  ends: (m: AssistEvent) => boolean;
  signal: AbortSignal;
}
type OnTurn = (m: AssistEvent) => void;
interface ApiClient {
  raw: Raw;
  subscribe: Subscribe;
  /** Ответ потоком на POST; отказ — объект { status, problem } */
  stream(path: string, body: AssistTurnRequest, onEvent: OnTurn, opts: TurnOptions): Promise<void>;
}
interface ClientOptions {
  baseUrl?: string;
  server?: object;
  latency: number;
  onUnauthorized?: () => void;
}
interface Fixture {
  reference: { capabilities: { operations: string[] } };
}
declare global {
  interface Window {
    ConsolemApi?: {
      create(opts: ClientOptions): ApiClient;
      /** Ход в службу ассистента демо-страницы: у неё свой адрес и код */
      assistTurn(url: string, code: string, body: AssistTurnRequest, onEvent: OnTurn, opts: TurnOptions): Promise<void>;
    };
    ConsolemServer?: {
      create(opts: {
        fixture: Fixture;
        fixtures: Record<string, Fixture>;
        openapi: unknown;
        learn: () => unknown;
      }): object;
    };
    CONSOLEM_FIXTURES?: Record<string, Fixture>;
    CONSOLEM_OPENAPI?: unknown;
  }
}

/** Адрес API: ?api=… страницы (разработка), затем config.json. null — встроенный сервер: учебный режим или demo. */
export function apiAddress(search: string, p: Place): string | null {
  return embedded(p, search) ? null : (searchApi(search) ?? p.api);
}

/* eslint-disable no-restricted-syntax -- учебные данные прототипа, не тексты интерфейса */
// ЗАГЛУШКА прототипа 164: учебные составные детекторы. В консоль этот файл не переносят
const CAMERA = "30000013-0000-4000-8000-000000000000";
const DOMAIN = "10000001-0000-4000-8000-000000000000";
const sample = (n: number, name: string, properties: object) => ({
  uid: `31640000-000${n}-4000-8000-000000000000`,
  kind: "det",
  parentId: CAMERA,
  domainId: DOMAIN,
  name,
  version: "1",
  properties: { detectorKind: "other", analyticsKind: "rulePipeline", enabled: true, ...properties },
  status: { link: "online" },
});
function withSamples(fixture: Fixture): Fixture {
  const { units } = fixture as Fixture & { units?: { uid: string }[] };
  if (!units?.some((u) => u.uid === CAMERA)) return fixture;
  const ready = sample(1, "Человек без каски у крана", {
    zone: {
      shape: "polygon",
      points: [
        [0.2, 0.35],
        [0.75, 0.3],
        [0.85, 0.9],
        [0.15, 0.9],
      ],
    },
    confidence: 45,
    pipeline: {
      prompts: ["person"],
      attribute: { prompt: "helmet", present: false, threshold: 60 },
      dwellSec: 10,
      cooldownSec: 60,
      verify: { enabled: true, question: "Человек на кадре без каски?" },
    },
  });
  const empty = sample(2, "Составной детектор без условий", {});
  return { ...fixture, units: [...units, ready, empty] } as Fixture;
}
/* eslint-enable no-restricted-syntax */

function connect(): ApiClient {
  const { ConsolemApi, ConsolemServer, CONSOLEM_FIXTURES: fixtures } = window;
  if (!ConsolemApi) throw new Error("Не загружен клиент API (client.js)");
  const params = new URLSearchParams(location.search);
  const latency = Number(params.get("latency")) || 0;
  const baseUrl = apiAddress(location.search, place());
  if (baseUrl) {
    const onUnauthorized = () => {
      apiStatus.setState({ loggedOut: true });
    };
    return ConsolemApi.create({ baseUrl, latency, onUnauthorized });
  }
  const fixture = fixtures?.[params.get("fixture") ?? "demo"] ?? fixtures?.["demo"];
  // Сервер грузит main.tsx до запуска (place/server.ts): сюда без него не попадаем
  if (!ConsolemServer || !fixtures || !fixture) throw new Error("Встроенный сервер не загружен");
  // ?drop=op1,op2 — система, которая не объявила эти операции
  const drop = new Set((params.get("drop") ?? "").split(",").filter(Boolean));
  const start = drop.size ? structuredClone(fixture) : fixture;
  if (drop.size) {
    const { capabilities } = start.reference;
    capabilities.operations = capabilities.operations.filter((op) => !drop.has(op));
  }
  const server = ConsolemServer.create({
    fixture: withSamples(start),
    fixtures,
    openapi: window.CONSOLEM_OPENAPI,
    learn: () => learnCatalog,
  });
  return ConsolemApi.create({ server, latency });
}

/** Одна связь на страницу: у встроенного сервера данные живут в ней. */
export const connection = (() => {
  let client: ApiClient | undefined;
  return (): ApiClient => (client ??= connect());
})();
