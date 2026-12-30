import type { Locator, Page } from "@playwright/test";
import { type Api, expect, foreign, night, openConsole, strict, test, type Unit, wait } from "./goal.ts";
import {
  contract,
  diff,
  dig,
  filled,
  keepOptions,
  merged,
  NONE,
  offline,
  omit,
  put,
  type Schema,
  schemaOf,
  settled,
  type State,
  stateOf,
  type Tree,
} from "./options-state.ts";
import { applyOptions, foot, undoOptions } from "../options-plan.ts";

// Ц-6, часть 2 (docs/tests-reorg.md, раздел 10): «Опции» — политика паролей и входа, настройки домена. Человек меняет
// каждое поле каждой страницы: у списка — каждое значение, у числа — оба предела, середину и «без предела». Каждый раз:
//   - правка ждёт в плане; после «Применить» на сервере это значение, и больше ничего не изменилось: ни соседнее поле, ни другой домен;
//   - поле показывает введённое, после перезагрузки — тоже;
//   - «Отменить» и «Вернуть «…»» возвращают прежнее и умолчание; число вне предела на сервер не уходит.
// Что писать на сервер, знает эта таблица (подпись поля → поле контракта), а не код консоли: перепутанные поля видны.
// Новое поле контракта или страницы, которого в таблице нет, — провал с его именем.
// Идёт ночью («Карта тестов», GOALS_FIELDS=1), как fields.spec.ts.

interface Value {
  /** Что вводит человек: текст поля, пункт списка, on/off у переключателя, OFF — «предела нет» */
  enter: string;
  /** Что после этого на сервере: правка политики или домена (Merge Patch). Функция — когда правка зависит от прежнего */
  saved: Tree | ((was: Tree) => Tree);
}
interface Field {
  page: string;
  label: string;
  /** Где поле в контракте: policy — AccessPolicy, domain — свойства вида «домен»; place — только в этом браузере */
  where: "policy" | "domain" | "place";
  at: string;
  /** level — уровень: схема у всех доменов сразу или ряд кнопок у одного */
  by: "switch" | "select" | "level" | "input" | "secret" | "duration" | "chips";
  values: Value[];
  /** Поле — флажок, который контракт хранит элементом списка */
  item?: string;
  /** Подпись переключателя, без которого поле закрыто */
  needs?: string;
  /** Подпись флажка «предела нет» рядом с числом */
  off?: string;
  /** Что тогда хранит сервер, если не 0 */
  none?: string;
  /** Число, которое консоль не должна принять, и что она о нём говорит */
  bad?: [enter: string, says: string];
  /** Почему на чужом сервере поле не трогаем */
  risky?: string;
}
const OFF = "—";

const main = (page: Page) => page.getByRole("main");
// ── Таблица: что видит человек → что хранит сервер ──

const LOGIN = "людей на чужом сервере это может не пустить в систему";
const DATA = "сервер удалит данные старше срока";
const CLOCK = "меняет часы серверов домена";
const ALARM = "меняет тревоги, с которыми люди сейчас работают";
const SECRET = "прежнего секрета сервер не отдаёт: его не вернуть";

type More = Partial<Pick<Field, "off" | "none" | "needs" | "bad" | "risky">>;
/** Переключатель, который открывает поля синхронизации */
const SYNC = "Синхронизировать время серверов";
const num = (label: string, at: string, values: number[], more: More = {}): Omit<Field, "page" | "where"> => ({
  label,
  at,
  by: "input",
  values: [
    ...values.map((n) => ({ enter: String(n), saved: put(at, n) })),
    ...(more.off ? [{ enter: OFF, saved: put(at, more.none ?? 0) }] : []),
  ],
  ...more,
});
const pick = (label: string, at: string, options: Record<string, string>, more: More = {}) => ({
  label,
  at,
  by: "select" as const,
  values: Object.entries(options).map(([enter, id]) => ({ enter, saved: put(at, id) })),
  ...more,
});
const level = (label: string, at: string, options: Record<string, string>) => ({
  ...pick(label, at, options),
  by: "level" as const,
});
const flag = (label: string, at: string, more: More = {}) => ({
  label,
  at,
  by: "switch" as const,
  values: ["on", "off"].map((enter) => ({ enter, saved: put(at, enter === "on") })),
  ...more,
});
/** Флажок, который хранится элементом списка */
const member = (label: string, at: string, item: string) => ({
  label,
  at,
  item,
  by: "switch" as const,
  values: ["on", "off"].map((enter) => ({
    enter,
    saved: (was: Tree) => {
      const rest = (dig(was, at) as string[]).filter((x) => x !== item);
      return put(at, enter === "on" ? [...rest, item] : rest);
    },
  })),
});
const text = (label: string, at: string, values: string[], more: More = {}) => ({
  label,
  at,
  by: "input" as const,
  values: values.map((enter) => ({ enter, saved: put(at, enter) })),
  ...more,
});
const secret = (label: string, at: string) => ({
  label,
  at,
  by: "secret" as const,
  values: ["Первый-1", "Второй-2"].map((enter) => ({ enter, saved: put(at, enter) })),
  risky: SECRET,
});
const on = (page: string, where: Field["where"], fields: Omit<Field, "page" | "where">[]): Field[] =>
  fields.map((f) => ({ ...f, page, where }));
const DAYS = "дн";
const range = (label: string, min: number, max: number, unit = "") =>
  `${label}: от ${String(min)} до ${String(max)}${unit && ` ${unit}`}`;

const FIELDS: Field[] = [
  // Язык проверяет e2e/react/lang.spec.ts; список динамиков и микрофонов даёт компьютер, на стенде он пуст
  ...on("Язык и формат", "place", [
    pick("Формат даты", "dmy", { "2026-11-06": "ymd", "11/06/2026": "mdy", "06.11.2026": "dmy" }),
    pick("Первый день недели", "mon", { Воскресенье: "sun", Понедельник: "mon" }),
  ]),
  ...on("Выход из системы", "place", [
    num("Выйти из системы через", "", [1, 1440, 25], {
      off: "Не выходить",
      bad: ["1441", range("Выйти из системы через", 1, 1440, "мин")],
    }),
  ]),
  ...on("Безопасность", "policy", [
    num("Длина пароля, не меньше", "pwdMinLength", [8, 20, 13], {
      bad: ["21", range("Длина пароля, не меньше", 8, 20, "знаков")],
    }),
    pick("Сложность пароля", "pwdComplexity", {
      Любой: "none",
      "Буквы и цифры": "password",
      "Буквы и цифры, без имени пользователя": "userAndPassword",
    }),
    num("Сменить пароль через", "pwdage", [1, 999, 90], {
      off: "Не требовать",
      bad: ["1000", range("Сменить пароль через", 1, 999, DAYS)],
      risky: LOGIN,
    }),
    num("Не повторять последние", "pwdHistory", [24, 5, 0], {
      bad: ["25", range("Не повторять последние", 0, 24, "паролей")],
    }),
    // Контракт допускает 100, но логин длиннее 64 знаков консоль и сервер не принимают
    num("Длина логина, не меньше", "loginMinLength", [1, 64, 6], {
      off: "Не требовать",
      bad: ["65", range("Длина логина, не меньше", 1, 64, "знаков")],
    }),
    num("Цифр в логине, не меньше", "loginMinDigits", [1, 100, 3], {
      off: "Не требовать",
      bad: ["101", range("Цифр в логине, не меньше", 1, 100, "цифр")],
    }),
    flag("Логин не совпадает с именем роли", "loginNotRoleName"),
    {
      label: "Двухфакторная аутентификация (2FA)",
      at: "twoFactor",
      by: "select",
      values: [
        { enter: "Администраторам", saved: { twoFactor: "admins", twoFactorAll: false } },
        // «Всем» — twoFactorAll вместе с admins (0.99.0)
        { enter: "Всем пользователям", saved: { twoFactor: "admins", twoFactorAll: true } },
        { enter: "По ролям и пользователям", saved: { twoFactor: "off", twoFactorAll: false } },
      ],
      risky: LOGIN,
    },
    flag("Один вход на пользователя", "singleLogon", { risky: LOGIN }),
    flag("Разрешить «Запомнить меня»", "rememberMe"),
    {
      label: "Разрешённые адреса клиентов",
      at: "clientIpAllow",
      by: "input",
      values: [
        { enter: "10.0.0.0/8", saved: { clientIpAllow: [{ address: "10.0.0.0", prefix: 8 }] } },
        {
          enter: "172.16.0.0/12, 192.168.1.5",
          saved: {
            clientIpAllow: [
              { address: "172.16.0.0", prefix: 12 },
              { address: "192.168.1.5", prefix: 32 },
            ],
          },
        },
        { enter: "", saved: { clientIpAllow: [] } },
      ],
      bad: ["10.0.0.300", "Ввести адреса через запятую"],
      risky: LOGIN,
    },
    num("Блокировать после неудачных входов", "lockAfterFails", [1, 999, 5], {
      off: "Не блокировать",
      bad: ["1000", range("Блокировать после неудачных входов", 1, 999, "раз")],
      risky: LOGIN,
    }),
    num("Блокировать на", "lockMinutes", [1, 99999, 45], {
      off: "Пока не снимет администратор",
      bad: ["100000", range("Блокировать на", 1, 99999, "мин")],
      risky: LOGIN,
    }),
    pick(
      "Если целостность системы нарушена",
      "integrityAction",
      {
        "Предупредить всех пользователей": "warnAll",
        "Не пускать пользователей без прав администратора": "blockNonAdmins",
        "Остановить необязательные службы": "stopServices",
        "Предупредить администраторов": "warnAdmins",
      },
      { risky: LOGIN },
    ),
  ]),
  ...on("Безопасность", "domain", [
    pick("Маска приватности", "privacyMask", { Мозаика: "mosaic", "Чёрная заливка": "black" }),
    pick("Вид водяного знака", "watermarkPreset", {
      "Мелкий частый": "smallDense",
      "Мелкий редкий": "smallSparse",
      Крупный: "large",
      "Крупный яркий": "largeBright",
      Средний: "medium",
    }),
  ]),
  ...on("Хранение данных", "domain", [
    num("Хранить события", "keep.eventsDays", [0, 3650, 45], {
      bad: ["-1", "Хранить события: не меньше 0"],
      risky: DATA,
    }),
    num("Хранить тревоги", "keep.alarmsDays", [0, 3650, 46], {
      bad: ["-1", "Хранить тревоги: не меньше 0"],
      risky: DATA,
    }),
    num("Хранить системный журнал", "keep.sysLogDays", [0, 1000, 47], {
      bad: ["1001", range("Хранить системный журнал", 0, 1000, DAYS)],
      risky: DATA,
    }),
    num("Чистить системный журнал каждые", "keep.sysLogCleanHours", [1, 1000, 48], {
      bad: ["0", range("Чистить системный журнал каждые", 1, 1000, "ч")],
      risky: DATA,
    }),
    num("Хранить метаданные", "keep.metaDays", [1, 1000, 49], {
      off: "Без срока",
      bad: ["1001", range("Хранить метаданные", 0, 1000, DAYS)],
      risky: DATA,
    }),
    text("Сетевая папка для метаданных", "keep.metaPath", ["\\\\nas\\meta", "/mnt/мета данные", ""], { risky: DATA }),
    text("Пользователь сетевой папки", "keep.metaUser", ["DOMAIN\\meta", ""], { risky: DATA }),
    secret("Пароль сетевой папки", "keepMetaPassword"),
  ]),
  ...on("Обработка тревог", "domain", [
    level("Вовлечённость оператора в тревогу", "alarm.engagement", {
      Отсутствует: "none",
      Максимальная: "max",
      Средняя: "medium",
    }),
    num("Время на реакцию", "alarm.reactMin", [2, 5760, 7], {
      off: "Не задано",
      none: NONE,
      bad: ["1", range("Время на реакцию", 2, 5760, "мин")],
      risky: ALARM,
    }),
    num("Камера на тревожной раскладке", "alarm.onLayoutMin", [0, 5760, 8], {
      off: "Не задано",
      none: NONE,
      bad: ["5761", range("Камера на тревожной раскладке", 0, 5760, "мин")],
      risky: ALARM,
    }),
    member("Тревога подтверждена", "alarm.commentRequired", "confirmed"),
    member("Подозрительная ситуация", "alarm.commentRequired", "suspicious"),
    member("Ложная тревога", "alarm.commentRequired", "false"),
    // Значения — виды событий сервера: их называет eventsOf
    { label: "События, которые поднимают тревогу", at: "alarm.domainEvents", by: "chips", values: [], risky: ALARM },
  ]),
  ...on("Закладки", "domain", [
    num("Наибольшая длина", "bookmarks.maxHours", [1, 60, 7], {
      bad: ["61", range("Наибольшая длина", 1, 60, "ч")],
    }),
  ]),
  ...on("Управление PTZ", "domain", [
    {
      label: "Отдать управление через",
      at: "ptz.idleSec",
      by: "duration",
      values: [
        ["1 с", 1],
        ["96 ч", 96 * 3600],
        ["90 с", 90],
        ["5 мин", 300],
      ].map(([enter, sec]) => ({ enter: String(enter), saved: put("ptz.idleSec", sec) })),
      bad: ["0", "Ввести число от 1 с до 96 ч."],
    },
    flag("Показывать, кто управляет", "ptz.showOwner"),
    num("Чувствительность джойстика", "ptz.joystickSensitivity", [5, 100, 55], {
      bad: ["101", range("Чувствительность джойстика", 5, 100)],
    }),
  ]),
  ...on("Время", "domain", [
    flag(SYNC, "ntp.enabled", { risky: CLOCK }),
    text("Сервер времени", "ntp.server", ["time.example.org", "10.0.0.5"], { risky: CLOCK, needs: SYNC }),
    num("Синхронизировать каждые", "ntp.intervalMin", [15, 10080, 61], {
      bad: ["14", range("Синхронизировать каждые", 15, 10080, "мин")],
      risky: CLOCK,
      needs: SYNC,
    }),
    flag("Также на IP-устройствах", "ntp.devices", { risky: CLOCK, needs: SYNC }),
  ]),
];
/** Чего в «Опциях» задать нельзя, и почему это не ошибка сценария */
const NOT_HERE: Record<string, string> = {
  "loginMinLength=100": "логин длиннее 64 знаков консоль и сервер не принимают: предел в поле — 64",
  export: "страница «Шаблон экспорта»: export-template.spec.ts",
  "bookmarks.categories": "список категорий на странице «Закладки»: bookmarks.spec.ts здесь и в e2e/react",
  map: "прежняя карта домена: консоль показывает её, только когда система не знает поставщиков карт — e2e/react/maps.spec.ts",
  mapApiKey: "ключ прежней карты домена — там же",
  // Поставщики карт домена (vms.domain.maps/1)
  ...Object.fromEntries(
    ["Providers", "OsmKey", "OsmDadataToken", "OsmDadataSecret", "GoogleKey", "YandexKey", "YandexGeocodeKey"]
      .concat("YandexSuggestKey", "2gisKey", "2gisGeocodeKey")
      .map((x) => [`map${x}`, "страница «Карты»: map-providers.spec.ts"]),
  ),
};
/** Опции, которых нет в таблице, и кто их проверяет */
const ELSEWHERE = ["Язык интерфейса"];
// ── Состояние сервера ──

/** Что будет на сервере, когда человек ввёл значение для этих доменов */
function after(was: State, f: Field, v: Value, domains: Unit[]): State {
  const next = (part: Tree) => merged(part, typeof v.saved === "function" ? v.saved(part) : v.saved);
  const sorted = (part: Tree) =>
    f.at === "alarm.commentRequired" || f.at === "alarm.domainEvents"
      ? merged(part, put(f.at, (dig(part, f.at) as string[]).toSorted()))
      : part;
  if (f.where === "policy") return { ...was, policy: next(was.policy) };
  if (f.by === "secret" || f.where === "place") return was;
  const mine = Object.fromEntries(domains.map((d) => [d.uid, sorted(next(was.domains[d.uid] ?? {}))]));
  return { ...was, domains: { ...was.domains, ...mine } };
}
// ── Руки человека ──

async function openPage(page: Page, title: string) {
  await page.getByRole("tab", { name: "Опции", exact: true }).click();
  await page.locator("#aside").getByRole("button", { name: title, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
}
/** Уровень в выборе: у схемы за названием идёт пояснение, у кнопки его нет */
const levelIn = (control: Locator, name: string, checked?: boolean) =>
  control.getByRole("radio", { name: new RegExp(`^${name}`), ...(checked && { checked }) });
const rowOf = (page: Page, f: Field) =>
  main(page)
    .locator(".op-row")
    .filter({ has: page.getByLabel(f.label, { exact: true }) });
/** Значение поля, как его видит человек, — теми же словами, что Value.enter */
async function shown(scope: Locator, f: Field): Promise<string> {
  const control = scope.getByLabel(f.label, { exact: true });
  // Консоль пишет домены по очереди: пока записан не каждый, у поля строка на домен
  await control.first().waitFor();
  if ((await control.count()) > 1) return "у доменов разное";
  switch (f.by) {
    case "switch":
      return (await control.getAttribute("aria-checked")) === "true" ? "on" : "off";
    case "select":
      return control.locator("option:checked").innerText();
    case "level":
      for (const v of f.values) if (await levelIn(control, v.enter, true).count()) return v.enter;
      return "ни один уровень не выбран";
    case "duration": {
      const unit = await scope.getByLabel("Единица времени").locator("option:checked").innerText();
      return `${await control.inputValue()} ${unit}`;
    }
    case "chips":
      return (await control.locator("[aria-pressed=true]").allInnerTexts()).toSorted().join(", ");
    default:
      if (f.off && (await scope.getByLabel(f.off, { exact: true }).isChecked()))
        return (await control.inputValue()) === "" && (await control.isDisabled())
          ? OFF
          : "«предела нет», а число есть";
      return control.inputValue();
  }
}
const type = async (control: Locator, value: string) => {
  await control.fill(value);
  await control.press("Enter");
};
async function enter(scope: Locator, f: Field, value: string) {
  const control = scope.getByLabel(f.label, { exact: true });
  switch (f.by) {
    case "switch":
      if ((await shown(scope, f)) !== value) await control.click();
      return;
    case "select":
      await control.selectOption({ label: value });
      return;
    case "level":
      await levelIn(control, value).click();
      return;
    case "chips": {
      const [want, now] = [value, await shown(scope, f)].map((x) => x.split(", ").filter(Boolean)) as [
        string[],
        string[],
      ];
      for (const name of [...want.filter((x) => !now.includes(x)), ...now.filter((x) => !want.includes(x))]) {
        const chip = control.getByRole("button", { name, exact: true });
        const was = await shown(scope, f);
        await chip.click();
        await expect.poll(() => shown(scope, f), { message: `${f.label}: «${name}»` }).not.toBe(was);
        await expect.poll(() => control.count()).toBe(1);
      }
      return;
    }
    case "duration": {
      const [n = "", unit = ""] = value.split(" ");
      const units = scope.getByLabel("Единица времени");
      if ((await units.locator("option:checked").innerText()) !== unit) {
        // Смена единицы — уже запись: то же число в новой единице. Показывает её консоль самой крупной единицей
        const was = await shown(scope, f);
        await units.selectOption({ label: unit });
        await expect.poll(() => shown(scope, f), { message: `${f.label}: единица «${unit}»` }).not.toBe(was);
        await expect.poll(() => control.count()).toBe(1);
      }
      if ((await shown(scope, f)) !== value) await type(control, n);
      return;
    }
    default:
      if (f.off) {
        const none = scope.getByLabel(f.off, { exact: true });
        // Флажок меняется после ответа сервера, поэтому click, а не check
        if (value === OFF) {
          if (!(await none.isChecked())) await none.click();
          return;
        }
        if (await none.isChecked()) {
          await none.click();
          await expect(control, `${f.label}: предел снова действует`).toBeEnabled();
          // Первое число консоль ставит сама
          if ((await control.inputValue()) === value) return;
        }
      }
      await type(control, value);
  }
}
const says = (page: Page, text: string) => page.locator(".ttu, .toast-i").filter({ hasText: text }).last();

/** Виды событий, которые человек различит по имени: один (его снимает «Отменить»), два других и ни одного */
async function eventValues(api: Api): Promise<Value[]> {
  const names = new Map<string, Set<string>>();
  for (const k of await api.kinds())
    for (const e of (k.events ?? []) as { id: string; alarm?: boolean; label?: string | { text?: string } }[])
      if (e.alarm !== false)
        names.set(
          e.id,
          (names.get(e.id) ?? new Set()).add((typeof e.label === "string" ? e.label : e.label?.text) ?? ""),
        );
  const all = [...names.values()].flatMap((x) => [...x]);
  const own = [...names].flatMap(([id, [name = "", more]]) =>
    name && !more && !name.includes(", ") && all.filter((x) => x === name).length === 1 ? [{ id, name }] : [],
  );
  const pair = [own[0], own.at(-1)].flatMap((x) => x ?? []);
  return [own.slice(1, 2), pair, []].map((list) => ({
    enter: list
      .map((x) => x.name)
      .toSorted()
      .join(", "),
    saved: put(
      "alarm.domainEvents",
      list.map((x) => x.id),
    ),
  }));
}
/** Поля страницы, которые есть на этом сервере; рискованные на чужом сервере не трогаем */
async function fieldsOf(api: Api, title: string, now: State): Promise<Field[]> {
  const schema = await schemaOf(api);
  const { access = {} } = (await api.reference()) as { access?: { policyFields?: string[] } };
  const rules = await api.feature("accessLoginRules");
  const fields: Field[] = [];
  for (const f of FIELDS.filter((x) => x.page === title)) {
    const s = f.at.split(".").reduce<Schema | undefined>((x, key) => x?.properties?.[key], schema);
    const has =
      f.where !== "policy"
        ? f.where === "place" || s !== undefined
        : f.at in now.policy && (access.policyFields?.includes(f.at) ?? true) && (rules || !f.at.startsWith("login"));
    if (strict && !has) throw new Error(`на наборе demo нет поля «${f.label}» (${f.at})`);
    if (!has) continue;
    if (f.by === "chips") fields.push({ ...f, values: await eventValues(api) });
    else if (f.at === "twoFactor") {
      // «Всем» — отдельное поле политики. Требования у ролей система может не знать: тогда пункт «off» назван иначе
      const all = access.policyFields?.includes("twoFactorAll") ?? true;
      const byRole = await api.feature("accessTwoFactorRule");
      const values = f.values
        .filter((v) => all || v.enter !== "Всем пользователям")
        .map((v) => (byRole || v.enter !== "По ролям и пользователям" ? v : { ...v, enter: "Не требовать" }));
      fields.push({ ...f, values });
    } else fields.push(f);
  }
  return fields;
}
const PAGES = [...new Set(FIELDS.map((f) => f.page))];
/** Подписи всех опций на странице, как их видит человек */
const labelsOf = (page: Page) =>
  main(page)
    .locator(".op-row")
    .evaluateAll((rows) =>
      (rows as unknown as { querySelector: (s: string) => { getAttribute: (n: string) => string } | null }[]).map(
        // Кнопка анимации у схем — не поле
        (r) => r.querySelector(".op-c [aria-label]:not(.al-play)")?.getAttribute("aria-label") ?? "строка без поля",
      ),
    );
/** Что цель вернёт после себя */
const touched = (fields: Field[]) => ({
  policy: fields.flatMap((f) => (f.where !== "policy" ? [] : f.at === "twoFactor" ? [f.at, "twoFactorAll"] : [f.at])),
  domain: fields.flatMap((f) => (f.where === "domain" && f.by !== "secret" ? [f.at] : [])),
});
/** Умолчание поля по контракту; нет — «Вернуть» не предлагают */
function initialOf(f: Field, defaults: State): Value | undefined {
  // У настроек браузера умолчание — первое в списке выбора и «предела нет» у числа: в таблице оно последнее
  if (f.where === "place") return f.values.at(-1);
  const all = f.where === "policy" ? defaults.policy : (defaults.domains[""] ?? {});
  const value = dig(all, f.at);
  if (value === undefined) return undefined;
  if (f.item !== undefined)
    return f.values.find((v) => (v.enter === "on") === (value as string[]).includes(f.item ?? ""));
  const saved = f.at === "twoFactor" ? { twoFactor: value, twoFactorAll: false } : put(f.at, value);
  return { enter: "", saved };
}

test.describe("опции", () => {
  test.skip(!night, "ночной сценарий: GOALS_FIELDS=1 (test-map.yml)");
  test.beforeEach(({ api }) => api.needSection("settings"));
  test("в таблице — каждое поле контракта и каждое значение списка", async ({ api }) => {
    test.skip(foreign, "сверка с контрактом этого репозитория — на своём стенде");
    const missing: string[] = [];
    const leaves = (s: Schema, at: string): [string, Schema][] =>
      s.properties && !(at in NOT_HERE) && !("lat" in s.properties)
        ? Object.entries(s.properties).flatMap(([key, x]) => leaves(x, at ? `${at}.${key}` : key))
        : [[at, s]];
    const policy = omit(contract("AccessPolicy").properties ?? {}, "version", "twoFactorAll") as Record<string, Schema>;
    for (const [where, schema] of [
      ["policy", { properties: policy }],
      ["domain", await schemaOf(api)],
    ] as const)
      for (const [at, s] of leaves(schema, "")) {
        if (at in NOT_HERE) continue;
        const mine = FIELDS.filter((f) => f.where === where && f.at === at);
        if (!mine.length) missing.push(`${where}: ${at}`);
        if (s.items?.enum) {
          for (const x of s.items.enum)
            if (!mine.some((f) => f.item === x)) missing.push(`${where}: ${at}=${String(x)}`);
          continue;
        }
        const saved = mine.flatMap((f) =>
          f.values.map((v) => (typeof v.saved === "function" ? null : dig(v.saved, at))),
        );
        const wanted = [
          ...(s.enum ?? []),
          ...[s.minimum, s.maximum].filter((x) => x !== undefined),
          ...(Array.isArray(s.type) && s.type.includes("null") ? [NONE] : []),
        ];
        for (const x of wanted) {
          const name = `${at}=${String(x)}`;
          if (!(name in NOT_HERE) && !saved.includes(x)) missing.push(`${where}: ${name}`);
        }
      }
    expect(missing, "полей и значений контракта нет в таблице сценария").toEqual([]);
  });

  for (const title of PAGES)
    test(`«${title}»: каждое поле, каждое значение`, async ({ page, api, stand }) => {
      test.setTimeout(wait(150_000));
      const wheres = FIELDS.filter((f) => f.page === title).map((f) => f.where);
      if (wheres.includes("domain")) await api.need("patchUnit");
      if (wheres.includes("policy")) await api.need("getAccessPolicy", "patchAccessPolicy");
      const start = await stateOf(api);
      const all = await fieldsOf(api, title, start);
      api.absent(!all.length, `на сервере нет настроек страницы «${title}»`);
      const fields = all.filter((f) => !foreign || !f.risky);
      await keepOptions(api, touched(fields));
      const schema = await schemaOf(api);
      const defaults: State = {
        policy: filled({}, contract("AccessPolicy")),
        domains: { "": filled({}, schema) },
      };
      const online = (await api.units("implements=core.domain/1")).filter((d) => !offline(d));
      // У доменов разные значения — сначала у всех одно: разные проверяет следующий сценарий
      const [first, ...others] = online;
      for (const f of fields)
        if (first && f.where === "domain" && f.by !== "secret")
          for (const d of others)
            if (diff(dig(start.domains[first.uid], f.at), dig(start.domains[d.uid], f.at)).length)
              await api.patch(d.uid, { properties: put(f.at, dig(first.properties, f.at) ?? null) });
      const sent: { path: string; body: unknown }[] = [];
      page.on("request", (r) => {
        const { pathname } = new URL(r.url());
        if (r.method() === "PATCH") sent.push({ path: pathname, body: r.postDataJSON() });
        if (r.method() === "POST" && pathname === "/operations")
          for (const x of (r.postDataJSON() as { items: { uid: string; patch?: unknown }[] }).items)
            sent.push({ path: `/units/${x.uid}`, body: x.patch });
      });
      await page.clock.install();
      await openConsole(page, stand.url);
      await openPage(page, title);
      await expect
        .poll(async () => (await labelsOf(page)).toSorted(), { message: "опции страницы — те, что в таблице" })
        .toEqual([...all.map((f) => f.label), ...ELSEWHERE.filter(() => title === "Язык и формат")].toSorted());

      /** Ввести значение: на сервере оно, и только оно; поле его показывает */
      const set = async (f: Field, v: Value, how = v.enter) => {
        const now = await stateOf(api);
        const want = after(now, f, v, online);
        sent.length = 0;
        await enter(rowOf(page, f), f, v.enter);
        if (f.where !== "place") {
          expect(sent, `«${f.label}»: до «Применить» на сервер ничего не ушло`).toEqual([]);
          if (f.by === "secret" || diff(want, now).length) await applyOptions(page);
        }
        await settled(api, want, `«${f.label}»: ввели «${how}»`);
        if (f.by === "secret") {
          // Секрета сервер не отдаёт: верно то, что ушло, — каждому домену, один раз
          await expect
            .poll(() => sent, { message: `«${f.label}»: секрет ушёл каждому домену` })
            .toEqual(online.map((d) => ({ path: `/units/${d.uid}`, body: { properties: v.saved } })));
          await expect.poll(() => shown(rowOf(page, f), f), { message: "секрет в поле не остаётся" }).toBe("");
        } else
          await expect
            .poll(() => shown(rowOf(page, f), f), { message: `«${f.label}» показывает введённое` })
            .toBe(v.enter);
      };

      // Нынешнее значение — последним: иначе вводить нечего
      const plan = new Map<Field, Value[]>();
      const now = await stateOf(api);
      for (const f of fields) {
        const seen = f.where === "place" ? await shown(rowOf(page, f), f) : "";
        const same = (v: Value) =>
          f.where === "place" ? v.enter === seen : f.by !== "secret" && !diff(now, after(now, f, v, online)).length;
        plan.set(f, [...f.values.filter((v) => !same(v)), ...f.values.filter(same)]);
      }

      const last = new Map<Field, Value>();
      for (let round = 0; [...plan.values()].some((x) => x.length > round); round++) {
        for (const f of fields) {
          const v = plan.get(f)?.[round];
          if (!v) continue;
          // Уведомления с «Отменить» живут 8 с и складываются стопкой: человек вводит медленнее
          await page.clock.runFor(9_000);
          const gate = fields.find((x) => x.label === f.needs);
          const on = gate?.values.find((x) => x.enter === "on");
          if (gate && on && (await shown(rowOf(page, gate), gate)) !== "on") {
            await expect(rowOf(page, f).getByLabel(f.label, { exact: true }), `«${f.label}» закрыто`).toBeDisabled();
            await set(gate, on);
            last.set(gate, on);
            await page.clock.runFor(9_000);
          }
          const was = await stateOf(api);
          const old = f.by === "secret" ? "" : await shown(rowOf(page, f), f);
          await set(f, v);
          last.set(f, v);
          // Во втором круге «Отменить» возвращает к значению первого: оно не умолчание
          if (f.by === "secret" || round > 1) continue;
          if (f.where === "place") await says(page, `${f.label}: `).getByRole("button", { name: "Отменить" }).click();
          else await undoOptions(page);
          await settled(api, was, `«${f.label}»: «Отменить» вернуло прежнее`);
          await expect.poll(() => shown(rowOf(page, f), f), { message: `«${f.label}» после «Отменить»` }).toBe(old);
          await set(f, v, `${v.enter} — снова`);
          if (round) continue;
          const back = rowOf(page, f).getByRole("button", { name: /^Вернуть «/ });
          const initial = initialOf(f, defaults);
          const want = initial && after(await stateOf(api), f, initial, online);
          const place = f.where === "place";
          // Уровни видны все: умолчание возвращают щелчком по схеме, ссылки «Вернуть» у них нет
          if (want && f.by !== "level" && (place ? initial.enter !== v.enter : diff(want, await stateOf(api)).length)) {
            await back.click();
            if (!place) await applyOptions(page);
            await settled(api, want, `«${f.label}»: «Вернуть «…»» ставит умолчание`);
            if (place) await expect.poll(() => shown(rowOf(page, f), f)).toBe(initial.enter);
            await expect(back).toBeHidden();
            await set(f, v, `${v.enter} — после «Вернуть»`);
          } else await expect(back).toBeHidden();
          if (f.bad) {
            const before = await stateOf(api);
            const [bad, text] = f.bad;
            sent.length = 0;
            await type(rowOf(page, f).getByLabel(f.label, { exact: true }), bad);
            await expect(says(page, text), `«${f.label}»: консоль называет предел`).toBeVisible();
            expect(sent, `«${f.label}»: «${bad}» на сервер не ушло`).toEqual([]);
            await settled(api, before, `«${f.label}»: сервер не изменился`);
            await expect(rowOf(page, f).getByLabel(f.label, { exact: true })).toHaveValue(bad);
            await type(
              rowOf(page, f).getByLabel(f.label, { exact: true }),
              old === OFF ? v.enter : (v.enter.split(" ")[0] ?? ""),
            );
            await expect(foot(page), `«${f.label}»: вернули прежнее — правки нет`).toBeHidden();
          }
        }
        await page.reload();
        await openPage(page, title);
        for (const [f, v] of last)
          await expect
            .poll(() => shown(rowOf(page, f), f), {
              message: `после перезагрузки «${f.label}» — «${v.enter}»`,
              timeout: wait(20_000),
            })
            .toBe(f.by === "secret" ? "" : v.enter);
      }
    });

  for (const title of [...new Set(FIELDS.filter((f) => f.where === "domain").map((f) => f.page))])
    test(`«${title}»: один домен, разные значения, «Всем доменам как в…»`, async ({ page, api, stand }) => {
      test.setTimeout(wait(150_000));
      await api.need("patchUnit");
      const domains = await api.units("implements=core.domain/1");
      const [first, second, third = first] = domains.filter((d) => !offline(d));
      api.absent(!second, "на сервере меньше двух доменов на связи");
      if (!first || !second || !third) return;
      const online = domains.filter((d) => !offline(d));
      const fields = (await fieldsOf(api, title, await stateOf(api))).filter(
        (f) => f.where === "domain" && f.by !== "secret" && (!foreign || !f.risky),
      );
      api.absent(!fields.length, `на сервере нет настроек домена на странице «${title}»`);
      await keepOptions(api, touched(fields));
      await page.clock.install();
      await openConsole(page, stand.url);
      await openPage(page, title);
      const choose = async (name: string) => {
        await page.locator("#domainBtn").click();
        await page
          .getByRole("menu")
          .getByRole("menuitemradio")
          .filter({ hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) })
          .first()
          .click();
        await expect(page.locator("#domainBtn")).toContainText(name);
      };
      /** Значение, которого сейчас нет ни у кого: видно, кому его записали */
      const fresh = (now: State, f: Field) =>
        f.values.find((v) => online.every((d) => diff(now, after(now, f, v, [d])).length > 0)) ??
        f.values.find((v) => diff(now, after(now, f, v, [second])).length > 0);
      const change = async (scope: Locator, f: Field, v: Value, of: Unit) => {
        const want = after(await stateOf(api), f, v, [of]);
        await enter(scope, f, v.enter);
        await applyOptions(page);
        await settled(api, want, `«${f.label}»: «${v.enter}» — только домену «${of.name}»`);
        await expect.poll(() => shown(scope, f), { message: `«${f.label}» показывает введённое` }).toBe(v.enter);
      };

      // Переключатель закрывает поля под собой, поэтому он включён у всех, а его самого проверяем последним
      const gates = fields.filter((f) => fields.some((x) => x.needs === f.label));
      for (const f of gates) for (const d of online) await api.patch(d.uid, { properties: put(f.at, true) });
      for (const group of [fields.filter((f) => !gates.includes(f)), gates]) {
        await choose(second.name);
        for (const f of group) {
          await page.clock.runFor(9_000);
          const v = fresh(await stateOf(api), f);
          if (!v) throw new Error(`«${f.label}»: у домена «${second.name}» нет другого значения`);
          await change(rowOf(page, f), f, v, second);
        }

        await choose("Все домены");
        for (const f of group) {
          await page.clock.runFor(9_000);
          const row = rowOf(page, f);
          const of = (d: Unit) => row.locator(".op-dom").filter({ has: page.getByText(d.name, { exact: true }) });
          await expect(row, `«${f.label}»: значения доменов разные`).toContainText("разные значения");
          const now = await stateOf(api);
          const v = f.values.find((x) => diff(now, after(now, f, x, [third])).length > 0);
          // Домен один на двоих с первым: правка сравняла бы их
          if (v && third !== first) await change(of(third), f, v, third);
          const left = await stateOf(api);
          const as = dig(left.domains[first.uid], f.at);
          const want: State = {
            ...left,
            domains: Object.fromEntries(
              Object.entries(left.domains).map(([uid, tree]) => [
                uid,
                online.some((d) => d.uid === uid) ? merged(tree, put(f.at, as ?? null)) : tree,
              ]),
            ),
          };
          if (!diff(want, left).length) continue;
          const align = row.getByRole("button", { name: `Всем доменам как в «${first.name}»`, exact: true });
          if (f.by === "chips") {
            await expect(align).toBeHidden();
            continue;
          }
          const member = f.item;
          await page.clock.runFor(9_000);
          await align.click();
          await applyOptions(page);
          const equal = member === undefined ? want : alignMember(left, f, member, first, online);
          await settled(api, equal, `«${f.label}»: всем доменам как в «${first.name}»`);
          await expect(row).not.toContainText("разные значения");
          // Прежнее значение у каждого домена своё
          await undoOptions(page);
          await settled(api, left, `«${f.label}»: «Отменить» вернуло каждому домену своё`);
          await expect(row).toContainText("разные значения");
        }
      }
    });

  test("политика действует: новый пользователь проходит её требования", async ({ page, api, stand }) => {
    test.skip(foreign, "политика одна на систему: на чужом сервере её меняли бы всем");
    await api.need("patchAccessPolicy", "listAccessUsers", "applyAccess");
    await openConsole(page, stand.url);
    // Мастер уже открывали: требования он берёт новые, а не те, с которыми открылась вкладка
    const wizard = page.getByRole("dialog");
    const start = async () => {
      await page.getByRole("tab", { name: "Права", exact: true }).click();
      await page
        .getByRole("tree", { name: "Права" })
        .getByRole("treeitem")
        .filter({ hasText: "Пользователи" })
        .first()
        .click();
      await page.getByRole("button", { name: "Пользователь", exact: true }).click();
      await expect(wizard).toBeVisible();
    };
    await start();
    await expect(wizard).toContainText("не короче 8 знаков");
    await wizard.getByRole("button", { name: "Отмена" }).click();

    await openPage(page, "Безопасность");
    const domains = await api.units("implements=core.domain/1");
    // Требований к логину у системы может не быть
    const rules = await api.feature("accessLoginRules");
    if (strict) expect(rules, "на наборе demo есть требования к логину").toBe(true);
    let want = await stateOf(api);
    for (const [label, value] of [
      ["Длина пароля, не меньше", "12"],
      ["Сложность пароля", "Буквы и цифры, без имени пользователя"],
      ["Длина логина, не меньше", "9"],
      ["Цифр в логине, не меньше", "3"],
      ["Логин не совпадает с именем роли", "on"],
    ] as const) {
      const f = FIELDS.find((x) => x.label === label);
      if (!f) throw new Error(`в таблице нет «${label}»`);
      if (f.at.startsWith("login") && !rules) continue;
      const [min] = f.values;
      want = after(
        want,
        f,
        f.by === "input"
          ? { enter: value, saved: put(f.at, Number(value)) }
          : (f.values.find((v) => v.enter === value) ?? min ?? { enter: "", saved: {} }),
        domains,
      );
      await enter(rowOf(page, f), f, value);
    }
    await applyOptions(page);
    await settled(api, want, "все требования — одним планом");

    // Без перезагрузки страницы
    await start();
    await expect(wizard).toContainText("не короче 12 знаков");
    await expect(wizard).toContainText("без логина внутри");
    const next = wizard.getByRole("button", { name: "Далее" });
    const fill = async (name: string, password: string) => {
      await wizard.getByLabel("Логин").fill(name);
      await wizard.getByLabel("Пароль", { exact: true }).fill(password);
      await wizard.getByLabel("Пароль ещё раз").fill(password);
    };
    const { roles } = await api.get<{ roles: { id: string; name: string }[] }>("/access");
    const role = roles.find((r) => !/\d/.test(r.name) && r.name.length >= 5);
    if (!role) throw new Error("на сервере нет роли с именем без цифр");
    const rule = (text: string) => wizard.locator(".bad, .fld-err").filter({ hasText: text });
    const broken: [string, string, string][] = [
      ...(rules
        ? ([
            ["work123", "abcdefgh1234", "Не короче 9 знаков"],
            ["worker12x", "abcdefgh1234", "Не меньше 3 цифр"],
          ] as [string, string, string][])
        : []),
      ["worker123", "abcdefg1234", "не короче 12 знаков"],
      ["worker123", "abcdefghijkl", "минимум одна буква и одна цифра"],
      ["worker123", "worker123-abc", "без логина внутри"],
    ];
    for (const [name, password, why] of broken) {
      await fill(name, password);
      await expect(rule(why).first(), `«${name}» и «${password}»: мастер называет требование`).toBeVisible();
      await expect(next, `«${name}» и «${password}»: дальше нельзя`).toBeDisabled();
    }
    await fill("worker123", "abcdefgh1234");
    await next.click();
    await wizard.getByRole("checkbox", { name: new RegExp(`^${role.name}`) }).check();
    await next.click();
    await wizard.getByRole("button", { name: /^В черновик/ }).click();
    // Уведомления об опциях с «Отменить» ещё висят и закрыли бы кнопку окна
    await expect(page.locator(".ttu")).toHaveCount(0, { timeout: wait(12_000) });
    await page.getByRole("button", { name: "Применить…" }).click();
    await wizard.getByRole("button", { name: "Применить", exact: true }).click();
    const users = () => api.all<{ login: string; roleIds?: string[] }>("/access/users?limit=1000");
    await expect
      .poll(async () => (await users()).find((u) => u.login === "worker123"), { message: "пользователь на сервере" })
      .toMatchObject({ roleIds: [role.id] });

    // Имя роли логином: другие требования к логину сняты, мешает только это
    if (!rules) return;
    const { version } = await api.get<{ version: string }>("/access/policy");
    const ease = { loginMinLength: 0, loginMinDigits: 0 };
    await api.send("PATCH", "/access/policy", ease, { "If-Match": `"${version}"` });
    await page.reload();
    await start();
    await fill(role.name.toUpperCase(), "abcdefgh1234");
    await expect(rule("Логин не должен совпадать с именем роли").first()).toBeVisible();
    await expect(next, "логин — имя роли: дальше нельзя").toBeDisabled();
    await fill(`${role.name}1`, "abcdefgh1234");
    await expect(next, "логин отличается от имени роли: дальше можно").toBeEnabled();
  });
});

/** «Как в первом» у флажка: каждый домен меняет только свой элемент списка, остальные его элементы на месте */
function alignMember(left: State, f: Field, item: string, first: Unit, online: Unit[]): State {
  const has = (dig(left.domains[first.uid], f.at) as string[]).includes(item);
  const v = f.values.find((x) => (x.enter === "on") === has);
  return v ? after(left, f, v, online) : left;
}
