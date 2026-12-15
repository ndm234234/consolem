import type { Unit } from "../../../core/api/gen/contract.schemas";
import { same, shown } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";

export type Get = (name: string) => unknown;

const pixels = (res: unknown) => {
  const m = /^(\d+)x(\d+)$/.exec(typeof res === "string" ? res : "");
  return m ? (Number(m[1]) * Number(m[2])) / 1e6 : 0;
};
/** Параметры самой камеры, которым консоль подставляет значение, если сервер о нём молчит. */
const GUESSED = ["codec", "codecProfile", "bitrateMode", "bitrateKbps", "quality", "gopFrames"];
/** Есть ли поле в схеме вида потока. */
export type Declared = (name: string) => boolean;
export const declaredIn =
  (properties: unknown): Declared =>
  (name) =>
    typeof properties === "object" && properties !== null && Object.hasOwn(properties, name);

/**
 * Значения потока, о которых сервер молчит; у основного разрешение и частота — камеры.
 * Параметр, которого система не объявила, не угадываем: оператор принял бы его за настройку камеры.
 */
export function streamDefaults(
  camera: Unit,
  main: boolean,
  own: Get,
  declared: Declared,
): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(guesses(camera, main, own)).filter(([name]) => !GUESSED.includes(name) || declared(name)),
  );
}
function guesses(camera: Unit, main: boolean, own: Get): Readonly<Record<string, unknown>> {
  const { res: cameraRes, fps: cameraFps } = camera.properties;
  const res = own("res") ?? (main ? cameraRes : undefined);
  const fps = own("fps") ?? (main ? cameraFps : undefined);
  return {
    res,
    fps,
    codec: "H.264",
    codecProfile: main ? "high" : "main",
    bitrateMode: "vbr",
    bitrateKbps: Math.max(256, Math.round((pixels(res) * 1000) / 128) * 128),
    quality: 5,
    gopFrames: 2 * (Number(fps) || (main ? 25 : 12)),
    enabled: true,
    ...(main && { resOptions: camera.properties["resOptions"] }),
    liveUse: true,
  };
}

/** Значения потока с правками черновика. */
export function useStream(camera: Unit, stream: Unit, main: boolean, declared: Declared) {
  const draft = useDrafts((s) => s.drafts[stream.uid]);
  const own: Get = (name) => shown(stream, draft, name === "name" ? ["name"] : ["properties", name]);
  const defaults = streamDefaults(camera, main, own, declared);
  const get: Get = (name) => own(name) ?? defaults[name];
  // На сервере значения нет, вернули то, что и так показано, — правки нет
  const isBack = (name: string, value: unknown) =>
    stream.properties[name] === undefined && same(value, defaults[name] ?? null);
  const set = (name: string, value: unknown) =>
    editUnit(stream, ["properties", name], value === "" || isBack(name, value) ? undefined : value);
  return { get, set };
}

/** Варианты, которые сообщила камера. */
export function optionsOf(get: Get, name: string): (string | number)[] {
  const list = get(name);
  return Array.isArray(list) ? list.filter((x) => typeof x === "string" || typeof x === "number") : [];
}
export const plain = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
