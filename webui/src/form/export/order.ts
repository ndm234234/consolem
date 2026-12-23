import { inputMs, wallIso } from "../../core/zone";
import type {
  Export,
  ExportCamera,
  ExportCreate,
  ExportQuality,
  ExportReference,
  ExportCreateSpecial,
  Problem,
} from "../../core/api/gen/contract.schemas";

type Titles = NonNullable<ExportCreate["titles"]>;
type Overlay = NonNullable<Titles["overlay"]>;
export interface Period {
  from: number;
  to: number;
}
/** unknown — система о пароле не говорит (Export.hasPassword — с 0.107.0) */
export type HadPassword = "yes" | "no" | "unknown";
/** Заказ выгрузки, пока его заполняют. */
export interface Order {
  live: boolean;
  /** Откуда заказ: «архив · камера «Въезд»» */
  origin: string;
  cameras: readonly ExportCamera[];
  periods: readonly Period[];
  bookmarkId: string | null;
  format: string;
  single: boolean;
  /** null — имя даёт сервер */
  name: string | null;
  password: string;
  /** У прежней выгрузки, по которой заказ собран, был пароль: его вводят снова */
  hadPassword: HadPassword;
  comment: string;
  supervisor: { login: string; password: string };
  codec: string;
  compression: string;
  resolution: string;
  fpsDivisor: number;
  maxFps: number;
  speed: number;
  player: boolean;
  audio: boolean;
  maxFileMb: number;
  detectorIds: readonly string[];
  bookmarks: boolean;
  privacy: NonNullable<NonNullable<ExportCreate["privacy"]>["mode"]>;
  titles: readonly string[];
  font: { family: string; size: number } | null;
  color: string;
  background: string;
  /** Прозрачность фона титров, % */
  alpha: number;
  overlay: Overlay;
  eventTitles: boolean;
  eventOverlay: Overlay;
}
/** С чего начать заказ: камера, отрезок, закладка. */
export type OrderStart = Partial<Order>;

export const NO_SECRETS = { password: "", supervisor: { login: "", password: "" } } satisfies Partial<Order>;
export const FIRST_TITLES: readonly string[] = ["dateTime"];
const MINUTE = 60_000;

/** Справочник не прочитался: списков нет, пределы — обычные. */
export const NO_REFERENCE: ExportReference = {
  formats: [],
  compression: [],
  resolutions: [],
  fpsDivisors: [],
  titleFields: [],
  fonts: [],
  privacyModes: [],
  destinations: [],
  limits: {
    maxCameras: 16,
    maxPeriods: 1,
    maxTotalSec: 0,
    maxFileMbDefault: 4000,
    maxFileMbMax: 4000,
    maxActivePerUser: 1,
    keepSec: 0,
    linkTtlSec: 0,
    bookmarkPadSec: 30,
  },
};

export function newOrder(start: OrderStart, { limits, fonts }: ExportReference, now: number): Order {
  const font = fonts[0];
  const size = font?.sizes[1] ?? font?.sizes[0];
  return {
    live: false,
    origin: "",
    cameras: [],
    periods: [{ from: now - 10 * MINUTE, to: now - 5 * MINUTE }],
    bookmarkId: null,
    format: start.live ? "jpg" : "mkv",
    single: true,
    name: null,
    ...NO_SECRETS,
    hadPassword: "no",
    comment: "",
    codec: "source",
    compression: "default",
    resolution: "source",
    fpsDivisor: 1,
    maxFps: 0,
    speed: 1,
    player: false,
    audio: false,
    maxFileMb: limits.maxFileMbDefault,
    detectorIds: [],
    bookmarks: false,
    privacy: "none",
    titles: FIRST_TITLES,
    font: font && size !== undefined ? { family: font.id, size } : null,
    color: "#FFFFFF",
    background: "#000000",
    alpha: 60,
    overlay: "soft",
    eventTitles: false,
    eventOverlay: "soft",
    ...start,
  };
}

export const formatOf = (order: Order, reference: ExportReference) =>
  reference.formats.find((f) => f.id === order.format);
export const isFrame = (order: Order, reference: ExportReference) => formatOf(order, reference)?.kind === "frame";
/** Титры отдельной дорожкой: у кадра и у части форматов её нет */
export const hasSoftTitles = (order: Order, reference: ExportReference) =>
  !isFrame(order, reference) && formatOf(order, reference)?.softTitles === true;

type Has = (feature: string) => boolean;
export const canGlue = (order: Order, reference: ExportReference, has: Has) =>
  order.cameras.length > 1 &&
  !isFrame(order, reference) &&
  formatOf(order, reference)?.singleFile === "tracks" &&
  has("exportSingleFile");

/** Тело запроса: только то, что система умеет и что отличается от умолчания. */
export function toRequest(order: Order, reference: ExportReference, has: Has): ExportCreate {
  const format = formatOf(order, reference);
  const frame = isFrame(order, reference);
  const iso = (ms: number) => new Date(ms).toISOString();
  const [first] = order.periods;
  const { supervisor } = order;
  const quality: ExportQuality = has("exportTranscode")
    ? {
        ...(!frame && order.codec !== "source" && format?.codecs.includes(order.codec) && { codec: order.codec }),
        ...(!frame && order.compression !== "default" && { compression: order.compression }),
        ...(!frame && order.fpsDivisor > 1 && { fpsDivisor: order.fpsDivisor }),
        ...(!frame && order.maxFps > 0 && { maxFps: order.maxFps }),
        ...(!frame && order.speed !== 1 && { speed: order.speed }),
        ...(order.resolution !== "source" && { resolution: order.resolution }),
      }
    : {};
  const special: ExportCreateSpecial = frame
    ? {}
    : {
        ...(order.player && format?.player && has("exportPlayer") && { player: true }),
        ...(order.audio && has("exportAudio") && { audio: true }),
        ...(order.maxFileMb !== reference.limits.maxFileMbDefault && { maxFileMb: order.maxFileMb }),
      };
  const soft = hasSoftTitles(order, reference);
  return {
    mode: frame ? "frame" : "video",
    cameras: order.cameras.map(({ uid, area }) => ({ uid, ...(area && has("exportArea") && { area }) })),
    format: order.format,
    ...(order.live && { source: "live" }),
    ...(!frame && { periods: order.periods.map((p) => ({ from: iso(p.from), to: iso(p.to) })) }),
    ...(frame && !order.live && first && { at: iso(first.from) }),
    ...(order.bookmarkId !== null && { bookmarkId: order.bookmarkId }),
    ...(order.name?.trim() && { name: order.name.trim() }),
    ...(order.password && { password: order.password }),
    ...(order.comment.trim() && { comment: order.comment.trim() }),
    ...(supervisor.login && supervisor.password && { supervisor }),
    ...(canGlue(order, reference, has) && { singleFile: order.single }),
    ...(Object.keys(quality).length > 0 && { quality }),
    ...(Object.keys(special).length > 0 && { special }),
    ...(has("exportTracks") &&
      (order.detectorIds.length > 0 || order.bookmarks) && {
        highlight: {
          ...(order.detectorIds.length > 0 && { detectorIds: [...order.detectorIds] }),
          ...(order.bookmarks && { bookmarks: true }),
        },
      }),
    ...(has("exportPrivacy") && order.privacy !== "none" && { privacy: { mode: order.privacy } }),
    ...(has("exportTitles") &&
      (order.titles.length > 0 || order.eventTitles) && {
        titles: {
          fields: [...order.titles],
          color: order.color,
          background: order.background,
          backgroundAlpha: order.alpha,
          overlay: soft ? order.overlay : "burned",
          ...(order.font && { font: order.font }),
          ...(order.eventTitles &&
            has("exportEventTitles") && {
              eventSource: { on: true, overlay: soft ? order.eventOverlay : "burned" },
            }),
        },
      }),
  };
}

const MAX_FPS = "/quality/maxFps";
const SPEED = "/quality/speed";
const MAX_FILE = "/special/maxFileMb";
const ALPHA = "/titles/backgroundAlpha";
/** Поля с числом: ошибка стоит под самим полем */
export const NUMBERS = { maxFps: MAX_FPS, speed: SPEED, maxFile: MAX_FILE, alpha: ALPHA } as const;

/** Числа заказа, которых контракт не примет. Консоль их не правит: человек видит ошибку у поля. */
export function numberProblems(order: Order, reference: ExportReference, has: Has): Problem[] {
  const { quality, special } = toRequest(order, reference, has);
  const { maxFileMbMax } = reference.limits;
  const whole = (n: number, min: number, max = Infinity) => Number.isInteger(n) && n >= min && n <= max;
  const wrong = (field: string, ok: boolean): Problem[] =>
    ok ? [] : [{ code: "VALIDATION_FAILED", message: "", field, params: { max: maxFileMbMax } }];
  return [
    ...wrong(MAX_FILE, special?.maxFileMb === undefined || whole(special.maxFileMb, 1, maxFileMbMax)),
    ...wrong(MAX_FPS, quality?.maxFps === undefined || whole(quality.maxFps, 1)),
    ...wrong(SPEED, quality?.speed === undefined || (Number.isFinite(quality.speed) && quality.speed >= 1)),
    // Титров в заказе может и не быть, но поле на экране открыто: негодное число в нём видно сразу
    ...wrong(ALPHA, !has("exportTitles") || whole(order.alpha, 0, 100)),
  ];
}

/** Был ли у выгрузки пароль. Самого пароля сервер не отдаёт. */
export function hadPassword({ hasPassword, enforced }: Export, has: Has): HadPassword {
  if (hasPassword || enforced?.password) return "yes";
  return hasPassword === false || !has("exportPassword") ? "no" : "unknown";
}

/** Заказ по прежнему запросу. Пароля сервер не отдаёт. */
export function fromRequest(request: ExportCreate, origin: string, reference: ExportReference, now: number): Order {
  const { quality = {}, special = {}, highlight = {}, titles, at } = request;
  const start = newOrder({}, reference, now);
  const moment = at === undefined ? null : Date.parse(at);
  const periods =
    request.periods?.map((p) => ({ from: Date.parse(p.from), to: Date.parse(p.to) })) ??
    (moment === null ? start.periods : [{ from: moment, to: moment + 1000 }]);
  const { family, size } = titles?.font ?? {};
  return {
    ...start,
    origin,
    live: request.source === "live",
    cameras: request.cameras,
    periods,
    bookmarkId: request.bookmarkId ?? null,
    format: request.format,
    single: request.singleFile ?? true,
    name: request.name ?? null,
    comment: request.comment ?? "",
    codec: quality.codec ?? start.codec,
    compression: quality.compression ?? start.compression,
    resolution: quality.resolution ?? start.resolution,
    fpsDivisor: quality.fpsDivisor ?? 1,
    maxFps: quality.maxFps ?? 0,
    speed: quality.speed ?? 1,
    player: special.player ?? false,
    audio: special.audio ?? false,
    maxFileMb: special.maxFileMb ?? start.maxFileMb,
    detectorIds: highlight.detectorIds ?? [],
    bookmarks: highlight.bookmarks ?? false,
    privacy: request.privacy?.mode ?? "none",
    titles: titles?.fields ?? [],
    font: family !== undefined && size !== undefined ? { family, size } : start.font,
    color: titles?.color ?? start.color,
    background: titles?.background ?? start.background,
    alpha: titles?.backgroundAlpha ?? start.alpha,
    overlay: titles?.overlay ?? "soft",
    eventTitles: titles?.eventSource?.on ?? false,
    eventOverlay: titles?.eventSource?.overlay ?? "soft",
  };
}

/** Время, как в мониторе: «26.10.2026 11:12:01» по часам системы. */
export function timeText(ms: number): string {
  const [date = "", time = ""] = wallIso(ms).split("T");
  return `${date.split("-").reverse().join(".")} ${time}`;
}
export function parseTime(text: string): number | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const [, day, month, year, hours, minutes, seconds = "00"] = m;
  const iso = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
  const ms = inputMs(iso);
  // 31 февраля нет
  return Number.isNaN(ms) || wallIso(ms) !== iso ? null : ms;
}

export type TabId = "main" | "quality" | "special" | "highlight" | "privacy" | "titles";
/** Вкладка поля, на котором ошибка. Поле — JSON Pointer по телу запроса. */
export function tabOfField(field = ""): TabId {
  if (field === MAX_FPS || field === SPEED) return "special";
  const root = field.split("/")[1];
  switch (root) {
    case "quality":
    case "special":
    case "highlight":
    case "privacy":
    case "titles":
      return root;
    default:
      return "main";
  }
}
