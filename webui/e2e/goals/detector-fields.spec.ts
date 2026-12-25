import { type Api, expect, may, openConsole, test, type Unit, wait } from "./goal.ts";
import {
  apply as applyPlan,
  complete,
  keepUnit,
  type Row,
  under,
  unitSchema,
  untestedIn,
  walkCard,
  writable,
} from "./card-fields.ts";
import { omit, type Schema } from "./options-state.ts";

// Ц-6, часть 3 (docs/tests-reorg.md, раздел 10): поля карточки детектора — каждого вида, и поддетектора каждого типа.
// Человек меняет все поля карточки и применяет одним планом, три круга (card-fields.ts). Таблица ниже называет, в какое
// поле контракта попадает каждая подпись: сценарий не берёт это из кода консоли.
// Полнота — в обе стороны: поле на карточке, которого нет в таблице, — провал; поле контракта, которое карточка не
// сохранила, лежит в detector-fields-untested.json с причиной, новое — провал, исчезнувшее — «снимите строку».
// Идёт ночью («Карта тестов», GOALS_FIELDS=1), как fields.spec.ts. Один вид — GOALS_KIND=neural.
const RUN = process.env["GOALS_FIELDS"] ?? "";
const ONLY = process.env["GOALS_KIND"]?.split(",") ?? null;

/** Виды: detectorKind, у «другого» — analyticsKind. «· камера» — детектор, который считает сама камера */
const KINDS = [
  ..."motion linecross abandoned disappeared crowd lpr privacy".split(" "),
  ..."tracker neural meta faceTV faceVA faceVL neuralCounter pose ppe fight fireSmoke audio queue waterLevel".split(
    " ",
  ),
  ..."barcode heatmap sceneChange unattendedMoney floatingObjects operatorControl humanTracker visitorsCounter".split(
    " ",
  ),
  ..."peopleCounter vehicleRR objectPresence stoppedObject wrongDirection rulePipeline".split(" "),
  ..."motion linecross abandoned crowd other".split(" ").map((k) => `${k} · камера`),
];
/** Поддетекторы: какие поля, кроме общих, даёт карточка каждого типа */
const SUBS: Record<string, string> = {
  line: "direction showLine",
  enter: "",
  exit: "",
  dwell: "timeMode timeSec",
  stop: "timeSec",
  move: "",
  multi: "rangeMode minObjects maxObjects cooldownSec confirmFrames",
  a2a: "direction timeMode timeSec",
  abandoned: "lostObjectType timeSec",
  mask: "",
  stripe: "direction showLine width",
};
const EVERY_SUB = "name enabled";
/** Маска объектов не ищет: ей нечего мерить и считать */
const BUT_MASK =
  "classes objectSize.min.0 objectSize.min.1 objectSize.max.0 objectSize.max.1 speed.min speed.max offset.x offset.y " +
  "group group.count group.waitSec";

const ON_CARD = "зоны, линии и точки меняет отдельный тест этого файла";
const CLASSES = { Человек: "person", Машина: "car", Велосипед: "bike" };
const PROCESSORS = { CPU: "cpu", "GPU NVIDIA": "gpu", "NPU Intel": "npu", "NPU Intel — нет на сервере": "npu" };
const MANUAL = { "Указать путь вручную…": "открывает поле пути: его проверяет detector.spec.ts" };
const PAIR: [string, string, string][] = [
  ["4.5", "11", "0"],
  ["61.5", "83", "100"],
];
const [LEAST, MOST] = PAIR as [[string, string, string], [string, string, string]];
const size = (label: string, at: string): Row[] => [
  { label: `Не меньше: ${label}`, at: `objectSize.min.${at}`, per: 100, enter: LEAST },
  { label: `Не больше: ${label}`, at: `objectSize.max.${at}`, per: 100, enter: MOST },
];
const SIZE = [...size("ширина", "0"), ...size("высота", "1")];

/** Подпись → поле. Первая подходящая строка: уточнённые — выше общих */
const FIELDS: Row[] = [
  // Основное
  { label: "Имя", at: "name", twice: "в шапке карточки и в разделе «Детектор»" },
  { label: "Включён", at: "enabled", twice: "в шапке карточки и в разделе «Параметры» или «Дополнительно»" },
  { what: "press", label: "", at: "", skip: "кнопки кадра" },
  { label: "Период", in: "Сработки на камере", at: "", skip: "срок журнала, а не поле" },
  { label: "Тип", at: "detectorKind", skip: "меняет вид детектора целиком: у нового вида другие поля" },
  { label: "Настройки детектора", at: "params" },
  { label: /^(Метки|Метки серверов: где (работает|считать))$/, at: "labels", many: true, names: "value" },
  { label: /^(Тревоги|Что считать тревогой)$/, at: "alarmKinds", many: true },
  { label: "Поток", at: "stream", codes: { Основной: "main", Второй: "sub" } },
  { label: "Чувствительность", what: "number", at: "analysisSensitivity" },
  { label: "Чувствительность", at: "sensitivity", enter: ["37", "80", "5"], as: Number },

  // Составной детектор: те же слова значат другое
  { label: "Уверенность нейросети не ниже", at: "confidence" },
  { label: /^Цель 1$/, at: "pipeline.prompts.0", enter: ["person", "forklift", "red car"] },
  {
    label: "Движок поиска",
    at: "pipeline.detectBackend",
    codes: { "По умолчанию": null, "Открытый словарь": "openVocabulary", "Нейросетевой трекер": "tracker" },
  },
  { label: "Время в зоне", at: "pipeline.dwellSec" },
  { label: "Допустимый пропуск", at: "pipeline.maxGapSec" },
  { label: "Пауза между сработками", at: "pipeline.cooldownSec" },
  { label: "Проверять признак цели", at: "pipeline.attribute", object: {} },
  { label: "Признак", at: "pipeline.attribute.prompt", enter: ["helmet", "safety vest", "backpack"] },
  {
    label: "Когда срабатывать",
    what: "press",
    at: "pipeline.attribute.present",
    codes: { "Признак есть": true, "Признака нет": false },
  },
  { label: "Порог признака", at: "pipeline.attribute.threshold" },
  {
    label: "Движок признака",
    at: "pipeline.attribute.backend",
    codes: { "По умолчанию": null, "Открытый словарь": "openVocabulary", "Средства защиты": "ppe" },
    // «Открытый словарь» — умолчание: на сервере не видно, выбрал ли его человек
    enter: ["Средства защиты", null, "Средства защиты"],
  },
  { label: "Проверять сработки через VLM", at: "pipeline.verify.enabled" },
  { label: "Вопрос к VLM", at: "pipeline.verify.question" },
  {
    label: "Что проверять",
    in: "Проверка через VLM",
    at: "pipeline.verify.mode",
    codes: { "Только спорные": "uncertain", Все: "always" },
  },
  { label: "Нижняя граница", at: "pipeline.verify.lowScore", enter: ["35", "50", "0"] },
  { label: "Верхняя граница", at: "pipeline.verify.highScore", enter: ["75", "90", "100"] },
  {
    label: "Если VLM не ответила",
    at: "pipeline.verify.onError",
    codes: { "Показать сработку с пометкой": "mark", "Не показывать сработку": "drop" },
  },

  // Условия срабатывания
  { label: "Сработать, если движение длится не меньше", at: "minDurationSec" },
  { label: "Порог распознавания", at: "recognitionThreshold" },
  { label: "Человек вне кадра дольше", at: "personAwaySec" },
  { label: "Пауза между повторами события", at: "repeatPauseSec" },
  { label: "Порог драки", at: "fightThreshold" },
  { label: "Чувствительность к расстоянию между людьми", at: "distanceSensitivity" },
  { label: "Слежение, кадров в секунду", at: "trackingFps" },
  {
    label: "Тип кода",
    at: "codeType",
    codes: { Aztec: "aztec", DataMatrix: "dataMatrix", PDF417: "pdf417", "QR-код": "qr", Линейный: "linear" },
  },
  { label: "Людей в очереди", at: "queueMax" },
  { label: "Период отчёта", at: "reportSec" },
  { label: "Размер человека в кадре", at: "personSizePct" },
  { label: "Предмет лежит без движения дольше", at: "stillSec" },
  { label: "Объектов для сработки", at: "alarmCount" },
  {
    label: "Когда срабатывать",
    at: "countTrigger",
    codes: { "Объектов не меньше порога": "gte", "Объектов не больше порога": "lte", "Число изменилось": "change" },
  },
  { label: "Измерений подряд до сработки", at: "confirmFrames" },
  {
    label: "Номера классов",
    at: "objectClasses",
    enter: ["1, 10", "3", "7, 8, 9"],
    as: (text) => text.split(",").map(Number),
  },
  {
    label: "Цвет объекта",
    at: "objectColor",
    codes: {
      Нет: "none",
      Белый: "white",
      Серый: "gray",
      Чёрный: "black",
      Красный: "red",
      Жёлтый: "yellow",
      Зелёный: "green",
      Синий: "blue",
      Фиолетовый: "purple",
    },
  },
  { label: "Порог цвета", at: "colorThreshold" },
  { label: "Искать только по цвету", at: "colorOnly" },
  {
    label: "Что слушать",
    at: "soundEvent",
    codes: { "Все события звука": null, "Звук пропал": "lost", "Звук есть": "signal", Шум: "noise" },
  },
  { label: "Доля шума", at: "noiseShare" },
  { label: "Задержка конца тревоги", at: "alarmEndSec" },
  { label: "Кадров без обнаружения", at: "lostFrames" },
  { label: "Кадров между обнаружениями", at: "gapFrames" },
  { label: "Обнаружений до трека", at: "minDetections" },
  { label: "Нарушение длится не меньше", at: "sceneHoldSec" },
  { label: "Разбирать только ключевые кадры", at: "keyFramesOnly" },
  { label: "Время остановки", at: "stopTimeSec" },
  { label: "Время ожидания", at: "stopWaitSec" },
  { label: "Что искать", at: "fireTarget", codes: { "Дым и огонь": "both", Огонь: "fire", Дым: "smoke" } },
  { label: "Не реагировать на чёрно-белое изображение", at: "ignoreMonochrome" },
  { label: "Создавать одно событие на каждое средство защиты", at: "onePerItem" },
  { label: "Людей в зоне не меньше", at: "crowdMin" },
  { label: "Дольше", at: "crowdHoldSec" },
  { label: "Не меньше", what: "range", at: "plateWidth.min", per: 100, enter: LEAST },
  { label: "Не больше", what: "range", at: "plateWidth.max", per: 100, enter: MOST },
  {
    label: "Направление",
    at: "direction",
    codes: {
      "A → B": "ab",
      "B → A": "ba",
      "Слева направо (A → B)": "ab",
      "Справа налево (A → B)": "ab",
      "Сверху вниз (A → B)": "ab",
      "Снизу вверх (A → B)": "ab",
      "Слева направо (B → A)": "ba",
      "Справа налево (B → A)": "ba",
      "Сверху вниз (B → A)": "ba",
      "Снизу вверх (B → A)": "ba",
      "В обе стороны": "both",
    },
  },
  {
    label: "Что проверять",
    at: "sceneChecks",
    many: true,
    codes: {
      Размытие: "blur",
      "Артефакты сжатия": "artifacts",
      Шум: "noise",
      "Ухудшение качества": "degraded",
      "Смена сцены": "scene",
    },
  },
  {
    label: "Что закрывать маской",
    at: "maskParts",
    many: true,
    codes: {
      Голова: "head",
      Плечи: "shoulders",
      Туловище: "body",
      Предплечья: "forearms",
      Кисти: "hands",
      Бёдра: "hips",
      Голени: "shins",
      Ступни: "feet",
    },
  },
  { label: "Классы объектов", at: "classes", many: true, codes: CLASSES },

  // Мета-детектор
  { label: "Запрос 1", at: "metaQueries.0", enter: ["fallen person", "white car", "dog"] },
  { label: "Запрос 2", at: "metaQueries.1", enter: ["person with a dog", "red bus", "cat"] },
  { label: "Запрос 3", at: "metaQueries.2", enter: ["open door", "smoke", "bird"] },
  {
    label: "Совпадение с запросом не ниже",
    at: "metaThreshold",
    limits: "карточка — в целых процентах, от 1; контракт — от 0,05",
  },
  { label: "Совпадение подряд не меньше", at: "metaFrames" },
  { label: "Детектор проверяет", at: "metaFps" },
  { label: "Устройство сервера", at: "processor", names: "device" },
  { label: "Сохранять описания кадров", at: "metaSearch" },
  { label: "Пропускать похожие кадры", at: "metaSkipSimilar" },
  { label: "Кадр отличается от предыдущего больше чем на", at: "metaDiff" },

  // Нейросеть
  { label: "Отсеивать лишние объекты нейросетью", at: "neuralFilter.enabled" },
  { label: "Файл нейрофильтра", at: "neuralFilter.file", names: "file", without: MANUAL },
  { label: "Процессор", in: "Нейрофильтр", at: "neuralFilter.processor", codes: PROCESSORS },
  // Что ищет нейросеть, карточка спрашивает только у стандартной
  {
    label: "Файл нейросети",
    at: "neuralNet.file",
    names: "file",
    without: MANUAL,
    enter: [null, null, "Стандартная нейросеть (подбирает сервер)"],
  },
  { label: "Файл сегментации", at: "ppeNets.segmentation", names: "file", without: MANUAL },
  { label: "Файл классификации 1", at: "ppeNets.classification.0.file", names: "file", without: MANUAL },
  { label: "Сообщать, когда средство надето", at: "ppeNets.classification.0.invert" },
  {
    label: "Сообщать о надетых средствах стандартной нейросети",
    at: "ppeNets.standardInvert",
    codes: { Нет: "none", Каска: "helmet", Жилет: "vest", Все: "all" },
  },
  { label: "Процессор", only: ["ppe"], at: "ppeNets.processor", codes: PROCESSORS },
  { label: "Процессор", at: "neuralNet.processor", codes: PROCESSORS },
  { label: "Процессор нейросети", at: "processor", names: "device" },
  {
    label: "Что ищет нейросеть",
    at: "neuralNet.standard",
    codes: {
      Человек: "person",
      "Человек сверху": "personTop",
      Машина: "vehicle",
      "Человек и машина": "personVehicle",
      "Человек сверху, Nano": "personTopNano",
      "Человек сверху, Medium": "personTopMedium",
      "Человек сверху, Large": "personTopLarge",
      "Человек и машина, Nano": "personVehicleNano",
      "Человек и машина, Medium": "personVehicleMedium",
      "Человек и машина, Large": "personVehicleLarge",
    },
  },
  {
    label: "Нейросеть поз",
    at: "poseModel",
    codes: { Стандартная: "base", Nano: "nano", Средняя: "middle", Большая: "large" },
  },
  { label: "Искать мелкие объекты по частям кадра", at: "scanMode" },
  { label: "Искать уровень нейросетью", at: "waterNeural" },
  { label: "Смотреть кадр по частям", at: "scanWindow", object: {} },
  { label: "По ширине", at: "scanWindow.stepWidth", enter: ["310", "400", "1"] },
  { label: "По высоте", at: "scanWindow.stepHeight", enter: ["210", "300", "1"] },
  { label: "Ширина", in: "Сканирующее окно", at: "scanWindow.width", enter: ["620", "10000", "700"] },
  { label: "Высота", in: "Сканирующее окно", at: "scanWindow.height", enter: ["420", "10000", "500"] },

  // Показ, архив, поток
  { label: /^(Записывать маску в архив|Записывать маску движения)$/, at: "recordMask" },
  { label: /^(Записывать треки в архив|Записывать треки объектов)$/, at: "recordTracks" },
  { label: /^(Показывать маску на кадре|Показывать маску движения)$/, at: "showMask" },
  { label: "Показывать треки объектов", at: "showTracks" },
  { label: /^Показывать время жизни трека( в секундах)?$/, at: "showTrackLifespan" },
  { label: "Показывать найденные объекты на кадре", at: "showObjects" },
  {
    label: "Декодер видео",
    at: "decoder",
    codes: {
      Автоматически: "auto",
      "Процессор (CPU)": "cpu",
      "Видеокарта (GPU)": "gpu",
      "Нейропроцессор (NPU)": "npu",
      "Нейропроцессор (NPU) — нет на сервере": "npu",
    },
  },
  { label: /^(Кадров в секунду|Оценка драки, кадров в секунду)$/, at: "analysisFps" },
  {
    label: "Сжатие кадра",
    at: "frameWidth",
    codes: {
      "Без сжатия": 0,
      ...Object.fromEntries(
        [640, 960, 1280, 1920, 2560, 3840, 5120, 7680, 15360].map((n) => [`До ${String(n)} точек по ширине`, n]),
      ),
    },
  },

  // Тонкая настройка
  { label: "Положение камеры", at: "cameraPosition", codes: { "На стене": "wall", "На потолке": "ceiling" } },
  { label: "Искать оставленные предметы", at: "detectUnattendedObjects" },
  { label: "Авточувствительность", at: "autoSensitivity" },
  { label: "Чувствительность к оставленным предметам", at: "abandonedSensitivity" },
  { label: "Надолго оставленные предметы", at: "longTimeUnattended" },
  { label: "Максимальное время покоя", at: "longTimeIdleSec" },
  { label: "Не меньше", in: "Скорость объекта", at: "objectSpeed.min", enter: ["35", "120", "0"] },
  { label: "Не больше", in: "Скорость объекта", at: "objectSpeed.max", enter: ["310", "420", "500"] },
  { label: "Срабатываний до трека", at: "minTriggers" },
  { label: "Поиск похожих", at: "similarSearch" },
  { label: "Время обработки похожих треков", at: "similarTrackSec" },

  // Размеры
  ...SIZE,
  { label: "Ширина", in: "Размер человека", at: "humanSize.0", per: 100, enter: ["12.5", "100", "0.5"] },
  { label: "Высота", in: "Размер человека", at: "humanSize.1", per: 100, enter: ["31", "100", "0.5"] },
  { label: "Ширина", only: ["ppe"], at: "minPersonSize.0", per: 100, enter: ["12.5", "100", "0"] },
  { label: "Высота", only: ["ppe"], at: "minPersonSize.1", per: 100, enter: ["31", "100", "0"] },
  {
    label: "Считать размер объектов по рейкам",
    at: "objectCalibration",
    skip: "без двух реек на кадре не включается: рейки рисуют",
  },

  // Лица и номера
  { label: "Проверять по спискам", at: "checkLists", clears: ["lists"] },
  {
    label: /^С какими списками сверять$|^Проверка по спискам$/,
    at: "lists",
    skip: "проверяет отдельный тест этого файла",
  },
  { label: "Внешний сервер распознавания", at: "externalRecognizer", names: "unit" },
  { label: "Биометрические данные", at: "biometricData" },
  { label: "Отправлять изображения лиц", at: "sendFaceImages" },
  {
    label: "Алгоритм",
    in: "Живость лица",
    at: "liveness.algorithm",
    codes: {
      Нет: "none",
      "Фото I": "photo1",
      "Фото I, текстуры I": "photo2",
      "Фото II, текстуры II": "photo3",
      Комплексный: "complex",
    },
  },
  { label: "Порог живости, %", at: "liveness.threshold" },
  { label: "Возраст и пол", at: "faceAttributes.ageGender" },
  {
    label: "Атрибуты",
    at: "faceAttributes.algorithm",
    codes: { Нет: "none", Быстрое: "fast", Точное: "accurate" },
  },
  { label: "Не повторять событие", at: "repeatFilter.enabled" },
  { label: "Сходство, %", at: "repeatFilter.similarity" },
  { label: "Период, с", at: "repeatFilter.periodSec" },
  { label: "Определять марку, цвет и тип", at: "vehicleAttributes" },
  { label: "Найти страну или код", at: "", skip: "поиск, а не поле" },
  {
    label: "Страны номеров",
    at: "countries",
    many: true,
    codes: { "Германия DE": "DE", "Казахстан KZ": "KZ", "Россия RU": "RU" },
    some: "подпись каждой страны — её имя и код ISO",
  },

  // Счётчики
  { label: "Считать людей в помещении", at: "indoorCount" },
  { label: "Порог людей в помещении", at: "indoorMax" },
  { label: "Людей в помещении сейчас", at: "indoorStart" },
  { label: "Луч 1", at: "peopleZone.entryDeg.0", enter: ["200", "359", "0"] },
  { label: "Луч 2", at: "peopleZone.entryDeg.1", enter: ["40", "120", "180"] },
  { label: "Наибольшее значение шкалы", at: "waterGauge.max", enter: ["30", "1000", "25"] },
  { label: "Наименьшее значение шкалы", at: "waterGauge.min", enter: ["-5", "-1000", "0"] },
  { label: "Цена деления", at: "waterGauge.step" },
  { label: "Видимый низ шкалы", at: "waterGauge.visibleMin", enter: ["2", "-900", "1"] },
  { label: "Видимый верх шкалы", at: "waterGauge.visibleMax", enter: ["22", "900", "24"] },
  {
    label: /^Отметка (верхней|нижней) линии$/,
    at: "waterGauge.eventLine",
    skip: "высота линии на кадре: линии рисуют",
  },

  // Кадр
  { label: /^(Левый верхний|Правый нижний) угол: [XY]$/, at: "zone.points", skip: ON_CARD },
  { label: /^(Название|Описание|Передняя сторона|Пересечение границы)$/, at: "zone", skip: ON_CARD },
  { what: "press", label: /^Тонкая настройка/, at: "speedCalibArea", skip: ON_CARD },
  { what: "press", label: /./, in: /^(Зон|Област|Линия|Калибровка|Мерная|Размер объекта$)/, at: "zone", skip: ON_CARD },
];

/** Составные поля, которых на сервере нет: что показывает карточка, пока их не тронули */
const WHOLE = {
  objectSize: {
    min: [0, 0],
    max: [1, 1],
  },
  plateWidth: { min: 0, max: 1 },
  objectSpeed: { min: 0, max: 500 },
};

const UNTESTED = "detector-fields-untested.json";
const untested = untestedIn(UNTESTED);

const kindOf = (u: Unit) => {
  const { detectorKind, analyticsKind, builtin } = u.properties;
  const own = detectorKind === "other" ? (analyticsKind ?? "other") : detectorKind;
  return String(own) + (builtin === true ? " · камера" : "");
};
/** Включённый детектор этого вида; нет — новый на первой камере, которая его примет. Выключенный не берём: рядом может
 * работать несовместимый, и включить его сервер не даст */
async function detectorOf(api: Api, kind: string, has: string[] = []): Promise<Unit> {
  const found = (await api.units("kind=det")).find(
    (u) => kindOf(u) === kind && u.properties["enabled"] !== false && has.every((f) => u.properties[f]),
  );
  if (found) return found;
  api.absent(has.length > 0, `нет детектора «${kind}» с полями ${has.join(", ")}`);
  const analytics = !SIMPLE.includes(kind);
  for (const camera of await api.units("kind=camera"))
    try {
      return await create(api, "det", camera, {
        detectorKind: analytics ? "other" : kind,
        ...(analytics ? { analyticsKind: kind } : {}),
      });
    } catch {
      // Эта камера такой детектор не берёт: другая с ним несовместима, занята или без связи
    }
  api.absent(true, `ни одна камера не берёт детектор «${kind}»`);
  throw new Error(kind);
}
const SIMPLE = KINDS.slice(0, 7);
/** Эти поля сервер даёт менять у детектора; нет — пропуск */
const needEdit = (api: Api, det: Unit, ...fields: string[]) => {
  const closed = fields.filter((f) => !may(det, f));
  api.absent(closed.length > 0, `сервер не даёт менять у детектора: ${closed.join(", ")} (Unit.writable)`);
};
async function create(api: Api, kind: string, parent: Unit, properties: Record<string, unknown>): Promise<Unit> {
  const res = await api.send<{ done?: { units?: Unit[] }[]; failed?: unknown[] }>("POST", "/units", {
    idempotencyKey: crypto.randomUUID(),
    items: [{ kind, parentId: parent.uid, name: api.mark("Проверка"), properties }],
  });
  const unit = res.done?.[0]?.units?.[0];
  if (!unit) throw new Error(`«${kind}» не создался: ${JSON.stringify(res.failed)}`);
  api.undo(`удалить «${unit.name}»`, async () => {
    await api.deleteObjects([{ id: unit.uid, version: (await api.unit(unit.uid)).version }]);
  });
  return unit;
}
/** Соседи: камера и другие детекторы. Правка одного детектора их не трогает */
const neighbours = (api: Api, uid: string, camera: string | null) => async () => {
  const units = [...(await api.units("kind=det")), ...(await api.units("kind=subdet"))];
  if (camera) units.push(await api.unit(camera));
  return Object.fromEntries(units.filter((u) => u.uid !== uid).map((u) => [u.uid, { ...u.properties, name: u.name }]));
};
/** Соседи и сам детектор без поля at, которое меняет тест */
const rest = (api: Api, det: Unit, at: string) => async () => {
  const { name, properties } = await api.unit(det.uid);
  return { ...(await neighbours(api, det.uid, det.parentId)()), own: { ...omit(properties, at), name } };
};
/** Подписи тревог → коды: их называет система */
async function tableOf(api: Api): Promise<Row[]> {
  const events = (await api.kinds()).flatMap((k) => (k.events ?? []) as { id: string; label: Said }[]);
  const codes = Object.fromEntries(events.map((e) => [typeof e.label === "string" ? e.label : e.label.text, e.id]));
  return FIELDS.map((row) => (row.at === "alarmKinds" ? { ...row, codes } : row));
}
type Said = string | { text: string };

/** Точки фигуры в трёх кругах: многоугольник остаётся многоугольником */
const CORNERS = [
  [10, 15],
  [80, 20],
  [85, 75],
  [12, 70],
] as const;
const moved = (n: number, axis: 0 | 1): [string, string, string] => {
  const from = (CORNERS[n] ?? CORNERS[0])[axis];
  return [String(from), String(from + 1.5), String(from + 3)];
};
const spot = (label: string, at: string, n: number): Row[] =>
  (["X", "Y"] as const).map((axis, i) => ({
    label: `${label}: ${axis}`,
    at: `${at}.${String(i)}`,
    per: 100,
    enter: moved(n, i as 0 | 1),
  }));
/** Поля раскрытой зоны, линии или исключения: «zone», «extraZones.0» */
const shapeFields = (at: string): Row[] => [
  ...CORNERS.flatMap((_, n) => spot(`Точка ${String(n + 1)}`, `${at}.points.${String(n)}`, n)),
  ...spot("Левый верхний угол", `${at}.points.0`, 0),
  ...spot("Правый нижний угол", `${at}.points.1`, 2),
  { label: "Название", at: `${at}.name` },
  { label: "Описание", at: `${at}.description` },
  {
    label: "Передняя сторона",
    at: `${at}.frontEdge`,
    codes: { Нет: null, "Сторона 1–2": 0, "Сторона 2–3": 1, "Сторона 3–4": 2, "Сторона 4–1": 3 },
  },
  {
    label: "Пересечение границы",
    at: `${at}.crossing`,
    codes: { Нет: null, Внутрь: "in", Наружу: "out", "В обе стороны": "both" },
  },
];
const META = "name description";
const POINTS = CORNERS.flatMap((_, n) => [`points.${String(n)}.0`, `points.${String(n)}.1`]);
/** Вид → фигуры по порядку строк на карточке и что карточка у них меняет */
const SHAPES: Record<string, Record<string, string[]>> = {
  tracker: { zone: [...POINTS, ...META.split(" "), "frontEdge", "crossing"] },
  pose: { zone: [...POINTS, ...META.split(" ")], "extraZones.0": [...POINTS, ...META.split(" ")] },
  fight: { zone: [...POINTS.slice(0, 4), ...META.split(" ")] },
  linecross: { zone: [...POINTS.slice(0, 4), ...META.split(" ")] },
  visitorsCounter: { zone: POINTS, zoneTo: POINTS },
};

const SUB_FIELDS: Row[] = [
  { label: "Имя", at: "name" },
  { label: "Время", what: "number", at: "timeSec" },
  {
    label: /^Сработать, если (объект стоит|предмет лежит|предмета нет) дольше$/,
    at: "timeSec",
    limits: "0 секунд здесь ничего не значит: от 1",
  },
  {
    label: "Направление",
    only: ["a2a"],
    at: "direction",
    codes: { "Из 1 в 2": "ab", "Из 2 в 1": "ba", "В обе стороны": "both" },
  },
  ...FIELDS.filter((row) => row.at === "direction" || row.at === "classes"),
  { label: "Показывать линию в окне наблюдения", at: "showLine" },
  { label: "Ширина полосы", at: "width" },
  {
    label: /^(Сработать, если объект в области|Время перехода между областями)$/,
    at: "timeMode",
    codes: { дольше: "gt", меньше: "lt", ровно: "eq" },
  },
  { label: "Что искать", at: "lostObjectType", codes: { Оставленный: "left", Унесённый: "taken", Любой: "any" } },
  { label: "Тревога, когда число объектов", at: "rangeMode", codes: { "В диапазоне": "in", "Вне диапазона": "out" } },
  { label: "Объектов от", at: "minObjects", enter: ["3", "5", "2"], limits: "не больше второго поля" },
  { label: "Объектов до", at: "maxObjects", enter: ["9", "12", "25"], limits: "не меньше первого поля" },
  { label: "Пауза между событиями", at: "cooldownSec" },
  { label: "Кадров подряд", at: "confirmFrames" },
  ...SIZE,
  { label: "Скорость не меньше", at: "speed.min", enter: ["35", "120", "0"] },
  { label: "Скорость не больше", at: "speed.max", enter: ["310", "420", "500"] },
  { label: "Смещение по X", at: "offset.x" },
  { label: "Смещение по Y", at: "offset.y" },
  { label: "Сработать на группу объектов", at: "group", object: { count: 2, waitSec: 2 } },
  { label: "Объектов в группе не меньше", at: "group.count" },
  { label: "Ждать следующие объекты группы", at: "group.waitSec" },
  { what: "switch", label: /./, in: "без заголовка", at: "enabled" },
  { what: "press", label: "без заголовка", at: "extraZones", skip: ON_CARD },
];

test.describe("поля детекторов", () => {
  test.skip(!RUN && !ONLY, "ночной сценарий: GOALS_FIELDS=1 (test-map.yml)");
  const chosen = (kinds: string[]) => kinds.filter((k) => !ONLY || ONLY.includes(k));

  test("каждый вид детектора и каждый тип поддетектора системы есть в сценарии", async ({ api }) => {
    const kinds = await api.kinds();
    const schema = (kind: string) => (kinds.find((k) => k.kind === kind)?.schema ?? {}) as Schema;
    const names = (kind: string, field: string) => (schema(kind).properties?.[field]?.enum ?? []).map(String);
    const det = [...names("det", "detectorKind").filter((k) => k !== "other"), ...names("det", "analyticsKind")];
    expect(det.filter((k) => !KINDS.includes(k))).toEqual([]);
    expect(names("subdet", "subdetectorKind").filter((k) => !(k in SUBS))).toEqual([]);
    const proved = [EVERY_SUB, BUT_MASK, ...Object.values(SUBS)].flatMap((x) => x.split(" "));
    const known = untested("поддетектор");
    const left = writable(schema("subdet")).filter((at) => !under(at, proved) && !known.has(at));
    expect(left, "поля поддетектора, которых не меняет ни один тип").toEqual([]);
    expect(
      [...known].filter((at) => under(at, proved)),
      `лишние поля в ${UNTESTED}`,
    ).toEqual([]);
  });

  for (const kind of chosen(KINDS))
    test(`карточка детектора: ${kind}`, async ({ page, api, stand }) => {
      test.setTimeout(wait(120_000));
      await api.need("patchUnit");
      const det = await detectorOf(api, kind);
      const schema = await unitSchema(api, det);
      const mine = writable(schema).filter((at) => may(det, at.split(".")[0] ?? at));
      api.absent(!mine.length, `сервер не даёт менять детектор «${kind}» (Unit.writable)`);
      await keepUnit(api, det.uid);
      await openConsole(page, stand.url, `#node=${det.uid}`);
      const main = page.locator("main");
      const open = async () => {
        await expect(main.locator("section, details").first()).toBeVisible({ timeout: wait(15_000) });
        return main;
      };
      const { saved, unknown } = await walkCard({
        page,
        api,
        uid: det.uid,
        kind: kind.split(" ")[0] ?? kind,
        table: await tableOf(api),
        whole: WHOLE,
        others: neighbours(api, det.uid, det.parentId),
        pages: [{ open }],
        before: async (round, scope) => {
          if (kind === "ppe" && round === 0)
            await scope.getByRole("button", { name: "Добавить файл классификации" }).click();
        },
      });
      complete(UNTESTED, kind, mine, saved, unknown);
    });

  for (const kind of chosen(Object.keys(SUBS)))
    test(`карточка поддетектора: ${kind}`, async ({ page, api, stand }) => {
      test.setTimeout(wait(120_000));
      await api.need("patchUnit");
      const det = await detectorOf(api, "tracker");
      const area = {
        shape: "polygon",
        points: [
          [0.1, 0.1],
          [0.4, 0.1],
          [0.4, 0.4],
          [0.1, 0.4],
        ],
      };
      const line = {
        shape: "line",
        points: [
          [0.3, 0.3],
          [0.3, 0.9],
        ],
      };
      const other = { points: [[0.6, 0.6], [0.8, 0.6], [0.8, 0.8]] }; // prettier-ignore
      const sub = await create(api, "subdet", det, {
        subdetectorKind: kind,
        zone: kind === "line" || kind === "stripe" ? line : area,
        ...(kind === "a2a" ? { zoneTo: other } : {}),
        ...(kind === "stop" || kind === "abandoned" ? { timeSec: 7 } : {}),
      });
      await openConsole(page, stand.url, `#node=${sub.uid}`);
      const tab = page.locator("section.dw-subs-tab");
      // «Свой» размер начинается с размера детектора
      const size = det.properties["objectSize"] ?? WHOLE.objectSize;
      const { saved, unknown } = await walkCard({
        page,
        api,
        uid: sub.uid,
        kind,
        table: [
          { what: "press", label: "Размер объекта", at: "objectSize", codes: { "Как у детектора": null, Свой: size } },
          ...SUB_FIELDS,
        ],
        whole: { speed: { min: 0, max: 500 }, offset: { x: 15, y: 10 } },
        others: neighbours(api, sub.uid, det.parentId),
        pages: [
          {
            open: async () => {
              await expect(tab.getByLabel("Имя", { exact: true })).toBeVisible({ timeout: wait(15_000) });
              return tab;
            },
          },
        ],
      });
      const expected = [EVERY_SUB, SUBS[kind] ?? "", kind === "mask" ? "" : BUT_MASK].flatMap((x) => x.split(" "));
      expect([...unknown], "поля, которых нет в таблице").toEqual([]);
      const wanted = new Set(expected.filter(Boolean));
      expect([...saved].filter((at) => at !== "objectSize").toSorted()).toEqual([...wanted].toSorted());
    });

  for (const [kind, shapes] of Object.entries(SHAPES).filter(([k]) => chosen([k]).length))
    test(`фигуры на кадре: ${kind}`, async ({ page, api, stand }) => {
      test.setTimeout(wait(120_000));
      await api.need("patchUnit");
      const fields = Object.keys(shapes).map((at) => at.replace(/\..*/, ""));
      const det = await detectorOf(api, kind, fields);
      needEdit(api, det, ...fields);
      await keepUnit(api, det.uid);
      await openConsole(page, stand.url, `#node=${det.uid}`);
      const { saved, unknown } = await walkCard({
        page,
        api,
        uid: det.uid,
        kind,
        table: [],
        whole: {},
        others: neighbours(api, det.uid, det.parentId),
        pages: Object.keys(shapes).map((at, i) => ({
          table: shapeFields(at),
          open: async () => {
            const row = page.locator(".dw-ar-t").nth(i);
            await expect(row).toBeVisible({ timeout: wait(15_000) });
            if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
            return row.locator("xpath=../..");
          },
        })),
      });
      expect([...unknown], "поля, которых нет в таблице").toEqual([]);
      const wanted = Object.entries(shapes).flatMap(([at, fields]) => fields.map((f) => `${at}.${f}`));
      expect([...saved].toSorted()).toEqual(wanted.toSorted());
    });

  if (chosen(["lpr"]).length)
    test("область калибровки скорости: lpr", async ({ page, api, stand }) => {
      await api.need("patchUnit");
      const det = await detectorOf(api, "lpr");
      const { properties } = await unitSchema(api, det);
      api.absent(!properties?.["speedCalibArea"], "у детектора номеров нет области калибровки скорости");
      needEdit(api, det, "speedCalibArea");
      await keepUnit(api, det.uid);
      const others = rest(api, det, "speedCalibArea");
      const was = await others();
      await openConsole(page, stand.url, `#node=${det.uid}`);
      // Консоль помнит, раскрыт ли раздел
      const fine = page.locator("details").filter({ hasText: "Область калибровки скорости" });
      const unfolded = async () => {
        await expect(fine).toBeVisible({ timeout: wait(15_000) });
        if ((await fine.getAttribute("open")) === null) await fine.locator("summary").click();
      };
      await unfolded();
      await fine.getByRole("button", { name: "Нарисовать на кадре" }).click();
      const frame = page.getByRole("application");
      await frame.scrollIntoViewIfNeeded();
      const road = [
        [0.3, 0.4],
        [0.7, 0.4],
        [0.8, 0.8],
        [0.2, 0.8],
      ] as const;
      for (const [x, y] of road) {
        const box = await frame.boundingBox();
        if (!box) throw new Error("кадра нет");
        await page.mouse.click(box.x + x * box.width, box.y + y * box.height);
      }
      await expect(fine.getByRole("button", { name: "Нарисовать заново" })).toBeVisible();
      const area = async () => (await api.unit(det.uid)).properties["speedCalibArea"] as number[][] | undefined;
      await applyPlan(page, "область калибровки");
      await expect.poll(async () => (await area())?.length).toBe(4);
      for (const [i, point] of ((await area()) ?? []).entries())
        for (const axis of [0, 1]) expect(point[axis]).toBeCloseTo(road[i]?.[axis] ?? NaN, 1);

      await page.reload();
      await unfolded();
      await fine.getByRole("button", { name: "Убрать область" }).click();
      await applyPlan(page, "убрать область калибровки");
      await expect.poll(area).toBeUndefined();
      expect(await others()).toEqual(was);
    });

  for (const kind of chosen(["lpr", "faceVA"]))
    test(`с какими списками сверять: ${kind}`, async ({ page, api, stand }) => {
      await api.need("patchUnit");
      const det = await detectorOf(api, kind);
      needEdit(api, det, "checkLists", "lists");
      const lists = (await api.units(`kind=${kind === "lpr" ? "platelist" : "facelist"}`)).filter(
        (u) => u.domainId === det.domainId,
      );
      api.absent(lists.length < 2, "нужны два списка");
      const [first, second] = lists as [Unit, Unit];
      await keepUnit(api, det.uid);
      await api.patch(det.uid, { properties: { checkLists: true, lists: null } });
      const others = rest(api, det, "lists");
      const was = await others();
      await openConsole(page, stand.url, `#node=${det.uid}`);
      const group = page.getByRole("group", { name: "С какими списками сверять" });
      const box = (u: Unit) => group.getByRole("checkbox", { name: u.name });
      const saves = async (want: string[] | undefined) => {
        await applyPlan(page, "списки");
        await expect.poll(async () => (await api.unit(det.uid)).properties["lists"]).toEqual(want);
        await page.reload();
      };
      await group.getByRole("radio", { name: "Только с выбранными" }).check();
      await expect(box(first)).toBeChecked();
      await box(second).check();
      await saves([first.uid, second.uid]);
      await expect(box(second)).toBeChecked();
      await box(first).uncheck();
      await saves([second.uid]);
      await expect(box(first)).not.toBeChecked();
      await expect(box(second)).toBeChecked();
      await group.getByRole("radio", { name: /^Со всеми списками/ }).check();
      await saves(undefined);
      await expect(group.getByRole("radio", { name: /^Со всеми списками/ })).toBeChecked();
      expect(await others()).toEqual(was);
    });
});
