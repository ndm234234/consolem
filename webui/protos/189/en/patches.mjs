// Прототип 189: места, где перевода строк мало — помощник стенда разбирает слова просьбы, а карта и часы стоят в Москве.
// patches[файл] = [[что, чем], …]: «что» — русский исходник, ровно одно место в файле; правка — до перевода.

// Москва → Лондон (Бейкер-стрит): взаимное расположение камер то же
const LAT = 51.5226 - 55.7512;
const LON = -0.1571 - 37.6184;
// Российские часовые пояса → пояса известных городов
const ZONES = {
  "Europe/Moscow": "Europe/London",
  "Russian Standard Time": "GMT Standard Time",
  "Europe/Samara": "Europe/Berlin",
  "Europe/Kaliningrad": "Europe/Berlin",
  "Asia/Yekaterinburg": "America/New_York",
  "Asia/Novosibirsk": "Asia/Singapore",
  "Asia/Vladivostok": "Asia/Tokyo",
};
const moved = (v, d) => Math.round((v + d) * 1e6) / 1e6;
const place = (o) => {
  if (Array.isArray(o)) return o.map(place);
  if (!o || typeof o !== "object") return ZONES[o] ?? o;
  const out = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, place(v)]));
  // Ноль — «место не задано», числа вокруг Москвы — место на карте
  if (typeof o.lat === "number" && typeof o.lon === "number" && o.lat > 55 && o.lat < 57) {
    out.lat = moved(o.lat, LAT);
    out.lon = moved(o.lon, LON);
  }
  if (o.utcOffsetHours === 3) out.utcOffsetHours = 0;
  return out;
};

/** Словарь консоли: города поясов — те, что в наборе, и ни слова о русском языке */
const messages = (en) => {
  const own = Object.fromEntries(
    Object.entries(en).filter(([k]) => !/^(access|opt)\.(city|zone)\.(Europe|Asia)\//.test(k)),
  );
  for (const zone of new Set(Object.values(ZONES).filter((z) => z.includes("/")))) {
    const city = zone.split("/")[1].replaceAll("_", " ");
    own[`access.city.${zone}`] = city;
    own[`access.zone.${zone}`] = `${city} (${zone})`;
  }
  own["pipe.question.help"] = "A short and clear question in English.";
  own["pipe.english"] = "This text has letters that are not English. The model understands only English text.";
  delete own["learn.inRussian"];
  return own;
};

const STOP =
  '["camer", "recor", "turn", "enabl", "disab", "start", "stop", "passw", "secre", "chang", "repla", "switc", "make", "from", "with", "that", "this", "every", "floor", "pleas"]';

export const patches = {
  demo: place,
  messages,
  // Место в любом файле assets/: имена файлов меняются от сборки к сборке
  assets: [["`ru-moscow-1`,", ""]],
  "demo/profiles.js": [
    [
      '{ timezoneId: "Russian Standard Time", daylightSavingOff: false } : { timezoneId: "Europe/Moscow" }',
      '{ timezoneId: "GMT Standard Time", daylightSavingOff: false } : { timezoneId: "Europe/London" }',
    ],
  ],
  "demo/rule-engine.js": [['world.tz) || "Europe/Moscow"', 'world.tz) || "Europe/London"']],
  "demo/server.js": [
    // «Да» и «Нет» — ответ, а не «ничего»; запись журнала — не видеозапись
    ['return v ? "Да" : "Нет";', 'return v ? "Yes" : "No";'],
    [
      'put("Только журнал", a.logOnly ? "Да" : "Нет", b.logOnly ? "Да" : "Нет")',
      'put("Только журнал", a.logOnly ? "Yes" : "No", b.logOnly ? "Yes" : "No")',
    ],
    ['before: was.keys.has(at.id) ? "Да" : "Нет"', 'before: was.keys.has(at.id) ? "Yes" : "No"'],
    ['after: twoFactorKeys.has(at.id) ? "Да" : "Нет"', 'after: twoFactorKeys.has(at.id) ? "Yes" : "No"'],
    ['now() ? "Заблокирован" : "Нет")', 'now() ? "Заблокирован" : "No")'],
    ['? "запись" : [2, 3, 4]', '? "record" : [2, 3, 4]'],
    ['return notFound("Пропуск");', 'return notFound("Gap");'],
    // Буквы «ё» и русские буквы номеров машин в английских данных не встречаются
    ['return t.includes("ё") ? t.replace(/ё/g, "е") : t; }', "return t; }"],
    ['return s.includes("ё") ? s.replace(/ё/g, "е") : s; }', "return s; }"],
    [
      'const LOOK = { А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X" };',
      "",
    ],
    [".toUpperCase().replace(/[АВЕКМНОРСТУХ]/g, (c) => LOOK[c])", ".toUpperCase()"],
    // Слова, которые не называют объект
    [
      '["камер", "запис", "включ", "выклу", "парол", "секре", "смени", "помен", "измен", "поста", "устан", "задай", "перев", "сдела", "всех", "этаж"]',
      STOP,
    ],
    [
      '["покаж", "научи", "объяс", "пожал", "можно", "нужно", "хочу", "консо", "систе", "через", "чтобы"]',
      '["show", "teach", "expla", "pleas", "want", "need", "conso", "syste", "with", "that", "this", "from", "into"]',
    ],
    [
      '["выгру", "экспо", "кадр", "кадра", "минут", "после", "живой", "сейча", "видео", "архив"]',
      '["expor", "frame", "minut", "last", "live", "video", "archi", "save"]',
    ],
    // Имя камеры целиком в просьбе — только она: в английских именах слово entrance стоит у многих камер
    [
      "const units = [...field.keys()].flatMap((k) => store.byKind(k)).filter((u) => !words.length || words.some((w) => assistNorm(u.name).includes(w))).sort(assistByName);",
      `const pool = [...field.keys()].flatMap((k) => store.byKind(k)), exact = pool.filter((u) => u.name.length > 3 && low.includes(assistNorm(u.name)));
      const units = (exact.length ? exact : pool.filter((u) => !words.length || words.some((w) => assistNorm(u.name).includes(w)))).sort(assistByName);`,
    ],
    // Команда «Arm» — слово из трёх букв
    [
      "const sig = assistWords(assistText(label)).filter((w) => w.length >= 4);\n        return",
      "const sig = assistWords(assistText(label)).filter((w) => w.length >= 3);\n        return",
    ],
    ['.startsWith("включ")', '.startsWith("enabl")'],
  ],
};
