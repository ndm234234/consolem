// ── Составной детектор: объект pipeline (профиль vms.detector/1 1.25) ──
import { isRecord, same, withValue, type Edit } from "../../../core/draft/draft";
import type { ProblemError } from "../../../core/api/gen/contract.schemas";
import type { useT } from "../../../core/i18n/I18n";
import type { Values } from "../family";

type T = ReturnType<typeof useT>;
export type Pipeline = Readonly<Record<string, unknown>>;

export const isPipeline = ({ detectorKind, analyticsKind }: Values) =>
  detectorKind === "other" && analyticsKind === "rulePipeline";

/** Что действует, пока поля нет: описание pipeline в профиле. */
const DEFAULTS = {
  "attribute.present": true,
  "attribute.threshold": 55,
  dwellSec: 0,
  maxGapSec: 1,
  cooldownSec: 30,
  "verify.enabled": false,
  "verify.mode": "uncertain",
  "verify.lowScore": 40,
  "verify.highScore": 70,
  "verify.onError": "mark",
} as const;
/** Порядок строк — как в форме. */
const FIELDS = [
  "prompts",
  "detectBackend",
  "attribute.prompt",
  "attribute.present",
  "attribute.threshold",
  "attribute.backend",
  "dwellSec",
  "maxGapSec",
  "cooldownSec",
  "verify.enabled",
  "verify.question",
  "verify.mode",
  "verify.lowScore",
  "verify.highScore",
  "verify.onError",
] as const;
export type PipeField = (typeof FIELDS)[number];

/** pipeline вместе со всеми правками черновика: «Все параметры» правят его по ключам, эта форма — целиком. */
export const draftedOf = (properties: Values, edits: readonly Edit[]): unknown =>
  isRecord(properties["pipeline"]) || edits.some(isPipeEdit)
    ? edits.filter(isPipeEdit).reduce((all, e) => withValue(all, e.path.slice(1), e.value), properties)["pipeline"]
    : undefined;
export const isPipeEdit = ({ path }: Edit) => path[0] === "properties" && path[1] === "pipeline";

/** Порог входа: ниже него кандидат не доходит до проверки через VLM (api/BACKEND.md, «Составной детектор»). */
export const entryOf = (p: Pipeline | null, confidence: unknown): number =>
  p?.["attribute"] !== undefined
    ? numberAt(p, "attribute.threshold")
    : typeof confidence === "number"
      ? confidence
      : 60;

/** Включить или выключить проверку. Границы, которые сервер отклонит, при выключении снимаем: их полей на экране нет. */
export function withVerify(p: Pipeline | null, saved: Pipeline | null, on: boolean): Pipeline | undefined {
  const next = withField(p, saved, "verify.enabled", on);
  if (on || numberAt(next ?? null, "verify.lowScore") <= numberAt(next ?? null, "verify.highScore")) return next;
  const low = withField(next ?? null, saved, "verify.lowScore", undefined);
  return withField(low ?? null, saved, "verify.highScore", undefined);
}

// Подписи движков система отдаёт в схеме объекта, а строки плана схемы не получают: форма запоминает их здесь
const engines = new Map<string, string>();
export const nameEngine = (field: PipeField, code: string, name: string) => engines.set(`${field}:${code}`, name);

/** Объект без снятых полей: в черновике они null. */
export function pipelineOf(value: unknown): Pipeline | null {
  if (!isRecord(value)) return null;
  const own = Object.entries(value).filter(([, v]) => v !== null && v !== undefined);
  return own.length ? Object.fromEntries(own) : null;
}
/** Значение поля без умолчания. */
export function rawAt(p: Pipeline | null, field: PipeField): unknown {
  const [name = "", inner] = field.split(".");
  const v = p?.[name];
  return (inner ? (isRecord(v) ? v[inner] : undefined) : v) ?? undefined;
}
export const valueAt = (p: Pipeline | null, field: PipeField): unknown =>
  rawAt(p, field) ?? (DEFAULTS as Readonly<Record<string, unknown>>)[field];
export const numberAt = (p: Pipeline | null, field: PipeField): number => {
  const v = valueAt(p, field);
  return typeof v === "number" ? v : 0;
};
export const textAt = (p: Pipeline | null, field: PipeField): string => {
  const v = valueAt(p, field);
  return typeof v === "string" ? v : "";
};
export const promptsOf = (p: Pipeline | null): string[] => {
  const v = p?.["prompts"];
  return Array.isArray(v) ? v.map(String) : [];
};

/** Новый объект с этим полем. Умолчание не пишем, если на сервере поля нет; пустой объект — undefined.
 * Пустой attribute остаётся: признак проверяют, но слов ещё нет. */
export function withField(p: Pipeline | null, saved: Pipeline | null, field: PipeField, value: unknown) {
  const usual = (DEFAULTS as Readonly<Record<string, unknown>>)[field];
  const drop =
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && !value.length) ||
    (usual !== undefined && same(value, usual) && rawAt(saved, field) === undefined);
  const [name = "", inner] = field.split(".");
  if (!inner) return without(p, name, drop ? undefined : value);
  const was = p?.[name];
  const next = without(isRecord(was) ? was : null, inner, drop ? undefined : value) ?? {};
  return without(p, name, name === "attribute" || Object.keys(next).length ? next : undefined);
}
/** Объект, где ключ заменён или снят. */
export function without(p: Pipeline | null, name: string, value: unknown): Pipeline | undefined {
  const rest = Object.fromEntries(Object.entries(p ?? {}).filter(([k]) => k !== name));
  const next = value === undefined ? rest : { ...rest, [name]: value };
  return Object.keys(next).length ? next : undefined;
}

export type PipeErrors = Readonly<Partial<Record<PipeField, string>>>;
/** Чего не хватает, чтобы сервер принял настройки. Совсем без настроек детектор записать можно: он ничего не ищет. */
export function missingOf(p: Pipeline | null, saved: Pipeline | null, t: T): PipeErrors {
  const started = p !== null || saved !== null;
  return {
    ...(started && !promptsOf(p).length && { prompts: t("pipe.need.prompts") }),
    ...(p?.["attribute"] !== undefined &&
      !textAt(p, "attribute.prompt").trim() && {
        "attribute.prompt": t("pipe.need.attribute"),
      }),
    ...(valueAt(p, "verify.enabled") === true &&
      !textAt(p, "verify.question").trim() && {
        "verify.question": t("pipe.need.question"),
      }),
  };
}
export const firstOf = (errors: PipeErrors): string | null => Object.values(errors)[0] ?? null;

/** Поле отказа сервера: /properties/pipeline/verify/lowScore → verify.lowScore; цель по номеру — поле целей. */
export function fieldOf(path: readonly string[]): PipeField {
  const [, , name = "", inner] = path;
  return (
    FIELDS.find((f) => f === `${name}.${inner ?? ""}`) ??
    FIELDS.find((f) => f === name || f.startsWith(`${name}.`)) ??
    "prompts"
  );
}

/** Отказ сервера словами: причины составного детектора; null — общими словами. */
export function refusalOf({ params }: ProblemError, t: T): string | null {
  switch (params?.["reason"]) {
    case "required":
      return t("pipe.need.question");
    case "minAboveMax":
      return t("pipe.no.minAboveMax");
    case "noModel":
      return t("pipe.no.noModel");
    case "unknownBackend":
      return t("pipe.no.unknownBackend");
    default:
      return null;
  }
}

function wordsOf(field: PipeField, v: unknown, t: T): string {
  if (field === "detectBackend" || field === "attribute.backend")
    return typeof v === "string" ? (engines.get(`${field}:${v}`) ?? v) : t("pipe.backend.usual");
  if (v === undefined) return "—";
  const word = typeof v === "string" || typeof v === "number" ? String(v) : "";
  switch (field) {
    case "prompts":
      return Array.isArray(v) && v.length ? quoted(v.map(String), t) : "—";
    case "attribute.present":
      return t(v === false ? "pipe.attribute.no" : "pipe.attribute.yes");
    case "attribute.threshold":
    case "verify.lowScore":
    case "verify.highScore":
      return t("pipe.pct", { n: word });
    case "dwellSec":
    case "maxGapSec":
    case "cooldownSec":
      return t("pipe.sec", { n: word });
    case "verify.enabled":
      return t(v === true ? "plan.on" : "plan.off");
    case "verify.mode":
      return t(v === "always" ? "pipe.mode.always" : "pipe.mode.uncertain");
    case "verify.onError":
      return t(v === "drop" ? "pipe.onError.drop" : "pipe.onError.mark");
    default:
      return word;
  }
}
export const quoted = (list: readonly string[], t: T) => list.map((text) => t("pipe.quote", { text })).join(", ");

/** Что изменилось: строка плана на каждое поле. У снятой или новой проверки признака умолчания не называем. */
export function changesOf(was: Pipeline | null, now: Pipeline | null, t: T) {
  const read = (p: Pipeline | null, f: PipeField) =>
    f.startsWith("attribute.") && p?.["attribute"] === undefined ? undefined : valueAt(p, f);
  return FIELDS.flatMap((f) => {
    const [a, b] = [read(was, f), read(now, f)];
    return same(a, b) ? [] : [{ label: t(`pipe.f.${f}`), from: wordsOf(f, a, t), to: wordsOf(f, b, t) }];
  });
}
