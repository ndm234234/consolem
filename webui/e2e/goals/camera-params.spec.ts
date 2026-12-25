import type { Locator } from "@playwright/test";
import { type Api, expect, foreign, may, openConsole, strict, test, type Unit, wait } from "./goal.ts";
import { complete, keepUnit, type Row, unitSchema, untestedIn, walkCard } from "./card-fields.ts";
import type { Schema } from "./options-state.ts";

// Ц-6, часть 3 (docs/tests-reorg.md): параметры устройства камеры — разделы карточки, которые система описывает группами
// схемы. Набор разделов зависит от производителя, модели и драйвера, поэтому камер в сценарии несколько: каждая
// называет поля, которые проверяет только она. Камеры, которых в наборе нет, сценарий создаёт. Как проверяет —
// card-fields.ts. Остальные поля камеры (имя, адрес, координаты) проверяет fields.spec.ts.
// Чего карточка не сохранила, лежит в camera-params-untested.json с причиной.

const RUN = process.env["GOALS_FIELDS"] ?? "";
const UNTESTED = "camera-params-untested.json";

type Props = Record<string, unknown>;
interface Subject {
  /** Какая камера нужна: значения её свойств */
  is: Props;
  /** Такой в наборе нет — создать */
  create?: true;
  /** Поля, ради которых эта камера в списке */
  proves: string;
}
const EXCHANGE = "timeout reconnectTimeout isVideoBufferOn videoBufferSize";
const RESERVE = "alternativeCameraName secondAlternativeCameraName";
const LENS = "isPanomorphOn panomorphCameraPosition panomorphCameraLens panomorphFitToFrame fisheyeCircles";
const IMAGE = "brightness contrast saturation sharpness flickerfree imageFlip";
const EDGE = "edgeStorage cacheDepth cacheUpdatePeriod";
const PTZ =
  "defaultEnablePatrol homePreset homePresetTimeout savePresetsOnDevice useDevicePresets enableMultipleControl discreteOverContinous newPtzInterface patrolTimeout patrolSpeed";
const WIPER = "washWiper101 washWiper102 washWiper103 washWiper104";
const SUBJECTS: Record<string, Subject> = {
  "свой драйвер": {
    is: { vendor: "Axis", model: "P3245-LV", driver: "native" },
    proves: `${EXCHANGE} ${RESERVE} ${LENS} breakUnusedConnections ${IMAGE} ${EDGE} micEnabled audioCodec micVolume digitalPtz maxZoom camMotion camMotionSens camMotionThr camMotionDelay`,
  },
  "свой драйвер, поворотная": {
    is: { vendor: "Hikvision", model: "DS-2CD2143G2", driver: "native", ptz: true },
    proves: PTZ,
  },
  ONVIF: {
    is: { driver: "onvif" },
    proves: `natRemap compatMode profile rtpReorder breakUnusedConnections ${IMAGE} micEnabled`,
  },
  "канал регистратора, поворотный": {
    is: { vendor: "Axis", model: "Q7436", driver: "native-channel" },
    proves: PTZ,
  },
  "Hikvision, панорамная": { is: { model: "DS-2CD63C5G0", driver: "native" }, proves: `${LENS} panomorphViewType` },
  Sony: { is: { vendor: "Sony", model: "SNC-VB632D" }, proves: "dualEncoding" },
  Yuan: { is: { vendor: "Yuan", model: "PD652" }, proves: "tvStandard" },
  Interop: { is: { vendor: "Interop", model: "generic" }, proves: "transport liveFromLocalServer maxPlaybackSpeed" },
  "виртуальная камера": {
    is: { vendor: "Virtual", model: "Virtual IP server" },
    create: true,
    proves: "videoFolder playOnce",
  },
  "FFmpeg, источник": { is: { vendor: "FFMPEG", model: "1 channel device" }, create: true, proves: "ffmpegOptions" },
  "FFmpeg, USB-камера": {
    is: { vendor: "FFMPEG", model: "Dshow device (USB camera)" },
    create: true,
    proves: "ffmpegOptions captureFormat",
  },
  "FFmpeg, экран": {
    is: { vendor: "FFMPEG", model: "Desktop capturer" },
    create: true,
    proves: "ffmpegOptions captureFormat",
  },
  "FFmpeg, окно": {
    is: { vendor: "FFMPEG", model: "Window capturer" },
    create: true,
    proves: "ffmpegOptions captureFormat",
  },
  "поток RTP": { is: { vendor: "RTP stream device", model: "RTP stream" }, create: true, proves: "sdpPath" },
  "Axis, омыватель": { is: { vendor: "Axis", model: "M7016" }, create: true, proves: WIPER },
};

// Круга нет — вписанный в кадр 16:9; r — доля ширины
const INSCRIBED = { x: 0.5, y: 0.5, r: 9 / 16 / 2 };
/** Круг изображения «рыбьего глаза»: на кадре его двигают мышью, под кадром вводят числами */
const CIRCLE = "fisheyeCircles";
const FIELDS: Row[] = [
  { label: /^Тайм-аут( с)?$/, at: "timeout" },
  { label: /^Тайм-аут повторного подключения/, at: "reconnectTimeout" },
  { label: "Буферизация видео", at: "isVideoBufferOn" },
  { label: /^Размер буфера/, at: "videoBufferSize" },
  { label: "Прервать неиспользуемое соединение", at: "breakUnusedConnections" },
  { label: "Переупорядочивать пакеты RTP", at: "rtpReorder" },
  { label: "Профиль", at: "profile", codes: { Базовый: "basic", Высокий: "high" } },
  { label: /^Переназначение IP-адреса \(NAT\)/, at: "natRemap" },
  { label: /^Режим совместимости/, at: "compatMode" },
  { label: "Дополнительные параметры", at: "ffmpegOptions" },
  { label: "Путь к SDP-файлу", at: "sdpPath" },
  { label: "Папка с видео", at: "videoFolder" },
  { label: "Проиграть файл один раз", at: "playOnce" },
  { label: "Каналы", at: "channels" },
  {
    label: "Протокол передачи",
    at: "transport",
    codes: { TCP: "tcp", "Туннелирование RTSP через HTTP": "http", "Туннелирование RTSP через HTTPS": "https" },
  },
  { label: "Живое видео с локального сервера", at: "liveFromLocalServer" },
  {
    label: "Наибольшая скорость воспроизведения",
    at: "maxPlaybackSpeed",
    codes: { "Как на локальном сервере": 0, "1×": 1, "2×": 2, "4×": 4, "8×": 8, "16×": 16, "32×": 32 },
  },
  { label: "Число входов", at: "inputs" },

  { label: "Резервная камера 1", at: "alternativeCameraName", names: "unit" },
  { label: "Резервная камера 2", at: "secondAlternativeCameraName", names: "unit" },
  { label: "Включить", in: "Панорамный обзор", at: "isPanomorphOn" },
  { label: "Позиция камеры", at: "panomorphCameraPosition", codes: { Стена: "0", Потолок: "1", Пол: "2" } },
  { label: "Тип объектива", at: "panomorphCameraLens", names: "label" },
  { label: /^Вписать в кадр/, at: "panomorphFitToFrame" },
  { label: "Тип отображения", at: "panomorphViewType", codes: { PTZ: "0", Периметр: "2" } },
  { label: "Поток:", at: "stream", skip: "какой поток показывает кадр: круг другого потока — такая же запись" },
  { label: "Кадр", at: "frame", skip: "что под кругом: видео или стоп-кадр" },
  { label: "Центр X", at: `${CIRCLE}.0.x`, enter: ["0.4", "0.6", "0.35"] },
  { label: "Центр Y", at: `${CIRCLE}.0.y`, enter: ["0.55", "0.45", "0.65"] },
  { label: "Радиус", at: `${CIRCLE}.0.r`, enter: ["0.2", "0.25", "0.15"] },
  { label: "Яркость", at: "brightness" },
  { label: "Контраст", at: "contrast" },
  { label: "Насыщенность", at: "saturation" },
  { label: "Резкость", at: "sharpness" },
  {
    label: "Подавление мерцания",
    at: "flickerfree",
    codes: { Выключено: "off", "50 Гц": "hz50", "60 Гц": "hz60" },
  },
  { label: "Поворот изображения", at: "imageFlip", codes: { Нет: "0", "Поворот на 180°": "180" } },
  { label: "Цифровой PTZ", at: "digitalPtz" },
  { label: "Наибольшее увеличение", at: "maxZoom", codes: { "2×": "2", "4×": "4", "8×": "8" } },
  {
    label: "Формат видео",
    at: "captureFormat",
    codes: { MJPEG: "MJPEG", YUV422: "YUV422", "H.264": "H.264", MPEG4: "MPEG4" },
  },
  { label: "Двойное кодирование", at: "dualEncoding", codes: { "MPEG-4": "mpeg4", JPEG: "jpeg" } },
  { label: "ТВ-стандарт", at: "tvStandard", codes: { PAL: "PAL", NTSC: "NTSC" } },

  { label: "Патрулирование", at: "defaultEnablePatrol" },
  { label: "Домашняя предустановка", at: "homePreset" },
  { label: /^Возврат домой через/, at: "homePresetTimeout" },
  { label: "Сохранять предустановки на устройстве", at: "savePresetsOnDevice" },
  { label: "Использовать предустановки устройства", at: "useDevicePresets" },
  { label: "Управление несколькими операторами", at: "enableMultipleControl" },
  { label: "Пошаговое управление через плавное", at: "discreteOverContinous" },
  { label: /^Показывать пресеты камеры/, at: "newPtzInterface" },
  { label: /^Интервал переключения/, at: "patrolTimeout" },
  { label: /^Скорость патрулирования/, at: "patrolSpeed" },
  { label: "Пресет 101", at: "washWiper101" },
  { label: "Пресет 102", at: "washWiper102" },
  { label: "Пресет 103", at: "washWiper103" },
  { label: "Пресет 104", at: "washWiper104" },

  { label: "Включить", in: "Микрофон", at: "micEnabled" },
  {
    label: "Аудиокодек",
    at: "audioCodec",
    codes: { RAW: "raw", AAC: "aac", "G.711": "g711", G726: "g726", PCM: "pcm" },
  },
  { label: "Громкость", at: "micVolume", codes: { "Высокий уровень": "high", "Низкий уровень": "low" } },
  { label: "Включить", in: "Встроенный детектор движения", at: "camMotion" },
  { label: "Чувствительность", in: "Встроенный детектор движения", at: "camMotionSens" },
  { label: "Порог", in: "Встроенный детектор движения", at: "camMotionThr" },
  { label: /^Задержка/, in: "Встроенный детектор движения", at: "camMotionDelay" },
  { label: "Включить", in: "Встроенное хранилище", at: "edgeStorage" },
  { label: /^Глубина кэша/, at: "cacheDepth" },
  { label: /^Период обновления кэша/, at: "cacheUpdatePeriod" },
];

/** n — место круга первого потока в списке */
const tableOf = (n: number): Row[] =>
  FIELDS.map((r) => ({
    ...r,
    at: r.at.replace(`${CIRCLE}.0`, `${CIRCLE}.${String(n)}`),
  }));

type Said = string | { text?: string };
interface Param extends Schema {
  readOnly?: boolean;
  "x-hidden"?: boolean;
  "x-ui-tab"?: Said;
  "x-ui-group"?: Said;
}
const text = (x: Said | undefined) => (typeof x === "string" ? x : (x?.text ?? ""));
/** Параметры устройства: поля с вкладкой и группой, и те, которые появляются по условию */
function params(schema: unknown, out: Record<string, Param> = {}): Record<string, Param> {
  if (Array.isArray(schema)) for (const x of schema) params(x, out);
  else if (typeof schema === "object" && schema !== null) {
    const s = schema as { properties?: Record<string, Param>; allOf?: unknown; then?: unknown; else?: unknown };
    for (const [key, p] of Object.entries(s.properties ?? {}))
      if (p["x-ui-tab"] && p["x-ui-group"] && !p.readOnly && !p["x-hidden"]) out[key] ??= p;
    for (const inner of [s.allOf, s.then, s.else]) params(inner, out);
  }
  return out;
}
const cameraSchema = async (api: Api) => (await api.kinds()).find((k) => k.kind === "camera")?.schema ?? {};

async function cameraOf(api: Api, { is, create }: Subject): Promise<Unit> {
  const cameras = await api.units("kind=camera");
  const found = cameras.find((u) => Object.entries(is).every(([key, v]) => u.properties[key] === v));
  if (found) return found;
  api.absent(!create, `нет камеры: ${JSON.stringify(is)}`);
  const server = (await api.units("kind=server")).find((u) => u.status?.link !== "offline");
  api.absent(!server, "нет сервера на связи");
  const res = await api.send<{ done?: { units?: Unit[] }[]; failed?: unknown[] }>("POST", "/units", {
    idempotencyKey: crypto.randomUUID(),
    items: [
      {
        kind: "camera",
        parentId: null,
        domainId: server?.domainId,
        name: api.mark("Проверка"),
        properties: { ...is, ip: "10.99.0.40", serverId: server?.uid },
      },
    ],
  });
  const unit = res.done?.[0]?.units?.[0];
  api.absent(!unit, `камера не создалась: ${JSON.stringify(res.failed)}`);
  if (!unit) throw new Error("камеры нет");
  api.undo(`удалить «${unit.name}»`, async () => {
    await api.deleteObjects([{ id: unit.uid, version: (await api.unit(unit.uid)).version }]);
  });
  return api.unit(unit.uid);
}

test.describe("параметры камер", () => {
  test.skip(!RUN, "ночной сценарий: GOALS_FIELDS=1 (test-map.yml)");

  test("каждый параметр камеры из контракта есть в сценарии", async ({ api }) => {
    test.skip(foreign, "сверка с контрактом этого репозитория — на своём стенде");
    const schema = (await cameraSchema(api)) as Schema;
    const all = Object.keys(params(schema));
    const proved = new Set(Object.values(SUBJECTS).flatMap((x) => x.proves.split(" ")));
    const known = untestedIn(UNTESTED)("*");
    expect(
      all.filter((at) => !proved.has(at) && !known.has(at)),
      "параметры, которых не проверяет ни одна камера",
    ).toEqual([]);
    expect(
      [...proved, ...known].filter((at) => !all.includes(at) && !(at in (schema.properties ?? {}))),
      "параметров больше нет в контракте",
    ).toEqual([]);
    expect(
      all.filter((at) => !((at.split(".")[0] ?? "") in (schema.properties ?? {}))),
      "параметр есть только в условной части схемы: карточка его показывает, а сервер отклоняет любую правку",
    ).toEqual([]);
  });

  for (const [name, subject] of Object.entries(SUBJECTS))
    test(`камера: ${name}`, async ({ page, api, stand }) => {
      test.setTimeout(wait(120_000));
      await api.need("patchUnit", "createUnits");
      const camera = await cameraOf(api, subject);
      await keepUnit(api, camera.uid);
      const streams = (await api.units(`parentId=${camera.uid}`)).flatMap((u) =>
        typeof u.properties["streamId"] === "string" ? [u.properties["streamId"]] : [],
      );
      const streamId = streams.includes("main") ? "main" : (streams[0] ?? "main");
      // Круг, который правят, консоль пишет последним: ставим его туда заранее. Круги других потоков не меняются
      const circles = (camera.properties[CIRCLE] ?? []) as { streamId: string }[];
      const rest = circles.filter((c) => c.streamId !== streamId);
      const mine = circles.find((c) => c.streamId === streamId) ?? { streamId, ...INSCRIBED };
      const first = {
        // Консоль шлёт настройки устройству: иначе их разделы только для чтения. У канала это решает регистратор
        ...(!String(camera.properties["driver"]).endsWith("-channel") &&
          may(camera, "streamsMode") &&
          (await unitSchema(api, camera)).properties?.["streamsMode"] && { streamsMode: "console" }),
        ...(circles.length && may(camera, CIRCLE) && { [CIRCLE]: [...rest, mine] }),
      };
      if (Object.keys(first).length) await api.patch(camera.uid, { properties: first });
      // Уборка идёт с конца: сначала вернёт поля, потом режим, без которого они только для чтения
      await keepUnit(api, camera.uid);
      const groups = params(await cameraSchema(api));
      // Схема и права камеры зависят от режима: читаем их после правки
      const now = await api.unit(camera.uid);
      const schema = await unitSchema(api, now);
      const own = params(schema);
      const editable = (at: string) => may(now, at.split(".")[0] ?? at);
      // У другого сервера параметров бывает меньше: проверяем те, что он описал и даёт менять
      const described = (at: string) => {
        const p = schema.properties?.[at] as { readOnly?: boolean } | undefined;
        return at in own || (!!p && !p.readOnly);
      };
      const proves = subject.proves.split(" ").filter((at) => strict || (described(at) && editable(at)));
      api.absent(!proves.length, `сервер не даёт менять параметры этой камеры: ${subject.proves}`);
      const tabs = [...new Set(Object.values(own).map((p) => text(p["x-ui-tab"])))];
      const main = page.locator("main");
      const open = (tab: string) => async (): Promise<Locator> => {
        // Вкладки карточки — кнопки, роли tab у них нет (walk.spec.ts)
        await main
          .locator(".tabs .tab")
          .filter({ hasText: tab })
          .click({ timeout: wait(15_000) });
        await expect(main.locator("section").first()).toBeVisible({ timeout: wait(15_000) });
        return main;
      };
      await openConsole(page, stand.url, `#node=${camera.uid}`);
      const { saved, unknown } = await walkCard({
        page,
        api,
        uid: camera.uid,
        kind: name,
        table: tableOf(rest.length),
        sections: [...new Set(Object.values(groups).map((p) => text(p["x-ui-group"])))],
        whole: { [CIRCLE]: [{ streamId, ...INSCRIBED }] },
        others: async () => {
          const units = [...(await api.units("kind=camera")), ...(await api.units(`parentId=${camera.uid}`))];
          return Object.fromEntries(
            units.filter((u) => u.uid !== camera.uid).map((u) => [u.uid, { ...u.properties, name: u.name }]),
          );
        },
        pages: tabs.map((tab) => ({ open: open(tab) })),
      });
      complete(UNTESTED, name, [...new Set([...Object.keys(own).filter(editable), ...proves])], saved, unknown);
    });
});
