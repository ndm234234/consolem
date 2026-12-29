import type { AccessPolicy } from "../../core/api/gen/contract.schemas";
import type { MessageKey } from "../../core/i18n/languages";
import type { PageId } from "./pages";

export type Control =
  | { type: "bool" }
  | { type: "text" }
  /** Сервер не отдаёт значение */
  | { type: "secret" }
  /** Список строк через запятую */
  | { type: "list" }
  /** Широта и долгота */
  | { type: "point" }
  /** Виды событий */
  | { type: "events" }
  /** about — что означает каждое значение: выбирают тогда схемой уровня (AlarmLevels), а у доменов с разными значениями — рядом кнопок */
  | {
      type: "select";
      options: readonly (readonly [value: string, label: MessageKey])[];
      about?: Readonly<Record<string, MessageKey>>;
    }
  /** Наборы водяного знака из свойства домена watermarkPresets */
  | { type: "watermark" }
  | { type: "language" }
  /** Звуковое устройство этого компьютера */
  | { type: "device"; kind: "audioinput" | "audiooutput"; none?: MessageKey }
  /** Секунды */
  | { type: "duration" }
  /** off — подпись нуля: предела нет; unset — подпись «не задано»: значение null, если схема его допускает */
  | { type: "number"; unit?: MessageKey; off?: MessageKey; unset?: MessageKey };

export interface Setting {
  id: string;
  page: PageId;
  card: MessageKey;
  label: MessageKey;
  help?: MessageKey;
  /** Подсказка — о значении 0: только если система его принимает */
  helpZero?: true;
  control: Control;
  /** Свойство домена: раздел и поле. Пределы и умолчание — из схемы вида */
  property?: readonly string[];
  /** Флажок — есть ли в списке-свойстве этот элемент */
  item?: string;
  /** Поле политики входа: она одна на систему */
  policy?: keyof AccessPolicy;
  /** Возможность системы, без которой опции нет */
  feature?: string;
  min?: number;
  max?: number;
  initial?: unknown;
  /** Действует после перезагрузки страницы */
  reload?: boolean;
  /** Опция-переключатель этой же страницы: выключена — менять здесь нечего */
  needs?: string;
  /** Значение null — тоже значение: «не задано» (по схеме) */
  nullable?: boolean;
  /** Что означает это значение: строка под полем */
  notes?: readonly { value: unknown; text: MessageKey; warn?: true }[];
}

const days = { type: "number", unit: "opt.unit.days" } as const;
const minutes = { type: "number", unit: "opt.unit.minutes" } as const;
const hours = { type: "number", unit: "opt.unit.hours" } as const;
const plain = { type: "number" } as const;
// Пределы схемы главнее
const zoom = { min: 0, max: 19 };
const bool = { type: "bool" } as const;
const text = { type: "text" } as const;

const at = (page: PageId, card: MessageKey, list: Omit<Setting, "page" | "card">[]): Setting[] =>
  list.map((s) => ({ ...s, page, card }));

export const SETTINGS: readonly Setting[] = [
  ...at("region", "rail.language", [{ id: "reg.lang", label: "opt.language", control: { type: "language" } }]),
  ...at("region", "opt.card.date", [
    {
      id: "reg.date",
      label: "opt.date",
      control: {
        type: "select",
        options: [
          ["dmy", "opt.date.dmy"],
          ["ymd", "opt.date.ymd"],
          ["mdy", "opt.date.mdy"],
        ],
      },
      initial: "dmy",
    },
    {
      id: "reg.week",
      label: "opt.week",
      control: {
        type: "select",
        options: [
          ["mon", "opt.week.mon"],
          ["sun", "opt.week.sun"],
        ],
      },
      initial: "mon",
    },
  ]),
  ...at("session", "opt.card.idle", [
    {
      id: "ses.logout",
      label: "opt.logout",
      help: "opt.logout.help",
      control: { ...minutes, off: "opt.logout.off" },
      min: 1,
      max: 1440,
      initial: 0,
    },
  ]),
  ...at("audio", "opt.card.sound", [
    {
      id: "au.spk",
      label: "opt.speaker",
      help: "opt.speaker.help",
      control: { type: "device", kind: "audiooutput" },
      initial: "default",
    },
  ]),
  ...at("audio", "opt.card.talk", [
    {
      id: "au.mic",
      label: "opt.mic",
      help: "opt.mic.help",
      control: { type: "device", kind: "audioinput", none: "opt.mic.none" },
      initial: "",
    },
  ]),
  ...at("keep", "opt.card.journal", [
    { id: "events.retentionDays", label: "opt.eventsDays", control: days, property: ["keep", "eventsDays"] },
    { id: "alarms.retentionDays", label: "opt.alarmsDays", control: days, property: ["keep", "alarmsDays"] },
    {
      id: "keep.sysLogDays",
      label: "opt.sysLogDays",
      help: "opt.sysLogDays.help",
      helpZero: true,
      control: days,
      property: ["keep", "sysLogDays"],
      notes: [{ value: 0, text: "opt.sysLogDays.zero", warn: true }],
    },
    {
      id: "keep.sysLogClean",
      label: "opt.sysLogClean",
      control: { type: "number", unit: "opt.unit.hours" },
      property: ["keep", "sysLogCleanHours"],
    },
  ]),
  ...at("keep", "opt.card.meta", [
    {
      id: "keep.metaDays",
      label: "opt.metaDays",
      help: "opt.metaDays.help",
      control: { ...days, off: "opt.metaDays.off" },
      property: ["keep", "metaDays"],
    },
    {
      id: "keep.metaPath",
      label: "opt.metaPath",
      help: "opt.metaPath.help",
      control: text,
      property: ["keep", "metaPath"],
    },
    { id: "keep.metaUser", label: "opt.metaUser", control: text, property: ["keep", "metaUser"] },
    { id: "keep.metaPwd", label: "opt.metaPwd", control: { type: "secret" }, property: ["keepMetaPassword"] },
  ]),
  ...at("alarm", "opt.card.indication", [
    {
      id: "alarm.engagement",
      label: "opt.engagement",
      control: {
        type: "select",
        options: [
          ["none", "opt.engagement.none"],
          ["medium", "opt.engagement.medium"],
          ["max", "opt.engagement.max"],
        ],
        about: {
          none: "opt.engagement.none.about",
          medium: "opt.engagement.medium.about",
          max: "opt.engagement.max.about",
        },
      },
      property: ["alarm", "engagement"],
    },
  ]),
  ...at("alarm", "opt.card.react", [
    {
      id: "alarm.react",
      label: "opt.react",
      help: "opt.react.help",
      control: { ...minutes, unset: "common.notSet" },
      property: ["alarm", "reactMin"],
      notes: [{ value: null, text: "opt.react.unset" }],
    },
    {
      id: "alarm.onLayout",
      label: "opt.onLayout",
      control: { ...minutes, unset: "common.notSet" },
      property: ["alarm", "onLayoutMin"],
      notes: [{ value: null, text: "opt.onLayout.unset" }],
    },
  ]),
  ...at("alarm", "opt.card.comment", [
    {
      id: "alarm.cmtConfirmed",
      label: "opt.cmtConfirmed",
      control: bool,
      property: ["alarm", "commentRequired"],
      item: "confirmed",
    },
    {
      id: "alarm.cmtSuspicious",
      label: "opt.cmtSuspicious",
      control: bool,
      property: ["alarm", "commentRequired"],
      item: "suspicious",
    },
    {
      id: "alarm.cmtFalse",
      label: "opt.cmtFalse",
      control: bool,
      property: ["alarm", "commentRequired"],
      item: "false",
    },
  ]),
  ...at("alarm", "opt.card.domainAlarm", [
    {
      id: "alarms.domain",
      label: "opt.domainEvents",
      help: "opt.domainEvents.help",
      control: { type: "events" },
      property: ["alarm", "domainEvents"],
    },
  ]),
  ...at("ptz", "opt.card.queue", [
    {
      id: "ptz.idle",
      label: "opt.ptzIdle",
      help: "opt.ptzIdle.help",
      control: { type: "duration" },
      property: ["ptz", "idleSec"],
    },
    {
      id: "ptz.showPrio",
      label: "opt.ptzOwner",
      help: "opt.ptzOwner.help",
      control: bool,
      property: ["ptz", "showOwner"],
    },
  ]),
  ...at("ptz", "opt.card.joystick", [
    {
      id: "ptz.joy",
      label: "opt.joystick",
      help: "opt.joystick.help",
      control: plain,
      property: ["ptz", "joystickSensitivity"],
    },
  ]),
  ...at("sec", "opt.card.password", [
    {
      id: "sec.pwdlen",
      label: "opt.pwdLength",
      control: { type: "number", unit: "opt.unit.chars" },
      policy: "pwdMinLength",
      min: 8,
      max: 20,
      initial: 8,
    },
    {
      id: "sec.pwdrule",
      label: "opt.pwdRule",
      help: "opt.pwdRule.help",
      control: {
        type: "select",
        options: [
          ["none", "opt.pwdRule.none"],
          ["password", "opt.pwdRule.password"],
          ["userAndPassword", "opt.pwdRule.user"],
        ],
      },
      policy: "pwdComplexity",
      initial: "userAndPassword",
    },
    {
      id: "sec.pwdage",
      label: "opt.pwdAge",
      control: { ...days, off: "opt.notRequired" },
      policy: "pwdage",
      min: 1,
      max: 999,
      initial: 0,
    },
    {
      id: "sec.pwdhist",
      label: "opt.pwdHistory",
      control: { type: "number", unit: "opt.unit.passwords" },
      policy: "pwdHistory",
      min: 0,
      max: 24,
      initial: 0,
    },
  ]),
  ...at("sec", "opt.card.loginRules", [
    {
      id: "sec.loginlen",
      label: "opt.loginLength",
      help: "opt.loginRules.help",
      control: { type: "number", unit: "opt.unit.chars", off: "opt.notRequired" },
      policy: "loginMinLength",
      feature: "accessLoginRules",
      min: 1,
      // Длиннее 64 знаков логин не бывает (checks.ts)
      max: 64,
      initial: 0,
    },
    {
      id: "sec.logindigits",
      label: "opt.loginDigits",
      control: { type: "number", unit: "opt.unit.digits", off: "opt.notRequired" },
      policy: "loginMinDigits",
      feature: "accessLoginRules",
      min: 1,
      max: 100,
      initial: 0,
    },
    {
      id: "sec.loginrole",
      label: "opt.loginNotRole",
      control: bool,
      policy: "loginNotRoleName",
      feature: "accessLoginRules",
      initial: false,
    },
  ]),
  ...at("sec", "opt.card.login", [
    {
      id: "sec.2fa",
      label: "opt.twoFactor",
      help: "tfaRule.opt.help",
      control: {
        type: "select",
        options: [
          ["off", "tfaRule.opt.off"],
          ["admins", "tfaRule.opt.admins"],
          ["all", "tfaRule.opt.all"],
        ],
      },
      policy: "twoFactor",
      initial: "off",
    },
    {
      id: "sec.single",
      label: "opt.singleLogon",
      help: "opt.singleLogon.help",
      control: bool,
      policy: "singleLogon",
      initial: false,
    },
    { id: "sec.remember", label: "opt.remember", control: bool, policy: "rememberMe", initial: true },
    {
      id: "sec.ipAllow",
      label: "opt.ipAllow",
      help: "opt.ipAllow.help",
      control: { type: "list" },
      policy: "clientIpAllow",
      initial: [],
    },
  ]),
  ...at("sec", "opt.card.lock", [
    {
      id: "sec.lockTries",
      label: "opt.lockTries",
      control: { type: "number", unit: "opt.unit.times", off: "opt.lockTries.off" },
      policy: "lockAfterFails",
      min: 1,
      max: 999,
      initial: 0,
    },
    {
      id: "sec.lockMin",
      label: "opt.lockMin",
      control: { ...minutes, off: "opt.lockMin.off" },
      policy: "lockMinutes",
      min: 1,
      max: 99999,
      initial: 30,
    },
  ]),
  ...at("sec", "opt.card.privacy", [
    {
      id: "sec.mask",
      label: "opt.mask",
      control: {
        type: "select",
        options: [
          ["mosaic", "opt.mask.mosaic"],
          ["black", "opt.mask.black"],
        ],
      },
      property: ["privacyMask"],
    },
  ]),
  ...at("sec", "opt.card.integrity", [
    {
      id: "sec.integrity",
      label: "opt.integrity",
      help: "opt.integrity.help",
      control: {
        type: "select",
        options: [
          ["warnAdmins", "opt.integrity.warnAdmins"],
          ["warnAll", "opt.integrity.warnAll"],
          ["blockNonAdmins", "opt.integrity.blockNonAdmins"],
          ["stopServices", "opt.integrity.stopServices"],
        ],
      },
      policy: "integrityAction",
      initial: "warnAdmins",
    },
  ]),
  ...at("sec", "opt.card.watermark", [
    {
      id: "sec.watermark",
      label: "opt.watermark",
      help: "opt.watermark.help",
      control: { type: "watermark" },
      property: ["watermarkPreset"],
      initial: "medium",
    },
  ]),
  ...at("marks", "marks.card.length", [
    {
      id: "marks.max",
      label: "marks.maxHours",
      help: "marks.maxHours.help",
      control: hours,
      property: ["bookmarks", "maxHours"],
    },
  ]),
  ...at("ntp", "opt.card.sync", [
    {
      id: "ntp.on",
      label: "opt.ntpOn",
      control: bool,
      property: ["ntp", "enabled"],
      notes: [{ value: false, text: "opt.ntpOn.off" }],
    },
    {
      id: "ntp.server",
      label: "opt.ntpServer",
      help: "opt.ntpServer.help",
      control: text,
      property: ["ntp", "server"],
      needs: "ntp.on",
    },
    { id: "ntp.every", label: "opt.ntpEvery", control: minutes, property: ["ntp", "intervalMin"], needs: "ntp.on" },
    {
      id: "ntp.devices",
      label: "opt.ntpDevices",
      help: "opt.ntpDevices.help",
      control: bool,
      property: ["ntp", "devices"],
      needs: "ntp.on",
    },
  ]),
  ...at("maps", "opt.card.map", [
    {
      id: "map.provider",
      label: "opt.provider",
      control: {
        type: "select",
        options: [
          ["osm", "opt.provider.osm"],
          ["google", "opt.provider.google"],
          ["yandex", "opt.provider.yandex"],
          ["2gis", "opt.provider.2gis"],
          ["image", "opt.provider.image"],
        ],
      },
      property: ["map", "provider"],
      reload: true,
    },
    {
      id: "map.zoom",
      label: "opt.zoom",
      help: "opt.zoom.help",
      control: plain,
      property: ["map", "zoomDefault"],
      ...zoom,
      initial: 12,
    },
    {
      id: "map.key",
      label: "opt.mapKey",
      help: "opt.mapKey.help",
      control: { type: "secret" },
      property: ["mapApiKey"],
    },
  ]),
  ...at("maps", "opt.card.zoom", [
    { id: "map.min", label: "opt.zoomMin", control: plain, property: ["map", "zoomMin"], ...zoom, initial: 3 },
    { id: "map.max", label: "opt.zoomMax", control: plain, property: ["map", "zoomMax"], ...zoom, initial: 17 },
    {
      id: "map.center",
      label: "opt.center",
      help: "opt.center.help",
      control: { type: "point" },
      property: ["map", "center"],
    },
  ]),
];
