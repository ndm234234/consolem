import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { Help, NumberRow, SwitchRow } from "../../../form/detectors/rows";
import { typeOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { ANY, CHIPS_ALL, CHIPS_DEFAULT, HELPS, KIND_LABEL, parseClasses, UNITS, VERBS } from "./table";
import { useFieldError, type Kind } from "./useKind";

const isHelp = (f: string): f is (typeof HELPS)[number] => (HELPS as readonly string[]).includes(f);
const isVerb = (f: string): f is (typeof VERBS)[number] => (VERBS as readonly string[]).includes(f);
const MASK_ORDER = ["head", "shoulders", "body", "forearms", "hands", "hips", "shins", "feet"];

/** Подпись и подсказка поля вида. */
export function useWords(kind: Kind) {
  const t = useT();
  const text = useFieldText();
  return {
    label: (f: string): string => {
      const own = KIND_LABEL[kind.key]?.[f];
      if (own) return t(own);
      if (isVerb(f)) return t(`det.k.label.${f}`);
      return text.label(f, kind.prop(f) ?? undefined);
    },
    help: (f: string): string | undefined => (isHelp(f) ? t(`det.k.help.${f}`) : undefined),
    unit: (f: string): string => {
      const own = kind.prop(f)?.["x-ui-unit"];
      if (own) return own;
      const u = UNITS[f];
      return u ? t(`det.k.unit.${u}`) : "";
    },
    value: (p: FieldSchema, v: string | number) => text.value(p, v),
  };
}

interface FieldProps {
  kind: Kind;
  name: string;
  /** Варианты списка, которых сейчас нет: код и подпись с причиной */
  gone?: Readonly<Record<string, string>> | undefined;
}
/** Поле вида по схеме: переключатель, список, число, чипы, номера классов, размер человека. */
export function KindField({ kind, name, gone }: FieldProps) {
  const words = useWords(kind);
  const p = kind.prop(name);
  if (!p || !kind.shown(name)) return null;
  const label = words.label(name);
  const help = words.help(name);
  const type = typeOf(p);
  const locked = !kind.open(name);
  if (name === "objectClasses") return <Classes kind={kind} p={p} label={label} help={help} />;
  if (name === "minPersonSize") return <PersonSize kind={kind} p={p} label={label} help={help} />;
  if (type === "array" && p.items?.enum) return <Chips kind={kind} name={name} p={p} label={label} help={help} />;
  if (type === "boolean")
    return (
      <div data-field={name}>
        <SwitchRow
          label={label}
          on={kind.get(name) === true}
          help={help}
          disabled={locked}
          onChange={(on) => kind.set(name, on)}
        />
      </div>
    );
  if (p.enum) return <Select kind={kind} path={name} p={p} label={label} help={help} gone={gone} />;
  if (type === "integer" || type === "number") {
    const v = kind.get(name);
    return (
      <div data-field={name}>
        <NumberRow
          label={label}
          unit={words.unit(name)}
          help={help}
          min={p.minimum ?? 0}
          max={p.maximum ?? 1e9}
          step={type === "number" ? "any" : 1}
          strict
          // Поле без умолчания можно очистить: сервер тогда выбирает значение сам
          empty={kind.byDefault(name) === undefined}
          disabled={locked}
          value={typeof v === "number" ? v : undefined}
          onChange={(n) => kind.set(name, n)}
        />
      </div>
    );
  }
  return null;
}

interface SelectProps {
  kind: Kind;
  path: string;
  p: FieldSchema;
  label: string;
  help?: string | undefined;
  /** Подписи вариантов, которых схема не называет */
  names?: Readonly<Record<string, string>>;
  gone?: FieldProps["gone"];
}
/** Список вариантов схемы. «Нет поля» с особым смыслом — первой строкой. */
export function Select({ kind, path, p, label, help, names, gone }: SelectProps) {
  const t = useT();
  const words = useWords(kind);
  const id = useId();
  const any = ANY[path];
  const v = kind.get(path);
  const numeric = typeOf(p) === "integer" || typeOf(p) === "number";
  return (
    <div className="dw-f" data-field={path}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={typeof v === "string" || typeof v === "number" ? String(v) : ""}
        disabled={!kind.open(path)}
        onChange={(e) => {
          const raw = e.target.value;
          kind.set(path, raw === "" ? undefined : numeric ? Number(raw) : raw);
        }}
      >
        {any && <option value="">{t(any)}</option>}
        {(p.enum ?? []).map((x) => (
          <option key={String(x)} value={String(x)} disabled={gone?.[String(x)] !== undefined}>
            {gone?.[String(x)] ?? names?.[String(x)] ?? words.value(p, x)}
          </option>
        ))}
      </select>
      {help && <Help>{help}</Help>}
    </div>
  );
}

interface Part {
  kind: Kind;
  p: FieldSchema;
  label: string;
  help?: string | undefined;
}
/** Список вариантов — чипы. Нет поля — все варианты или умолчание вида; последний вариант снять нельзя. */
function Chips({ kind, name, p, label, help }: Part & { name: string }) {
  const t = useT();
  const words = useWords(kind);
  const raw = p.items?.enum?.map(String) ?? [];
  const order =
    name === "maskParts"
      ? [...MASK_ORDER.filter((x) => raw.includes(x)), ...raw.filter((x) => !MASK_ORDER.includes(x))]
      : raw;
  const v = kind.get(name);
  const cur = Array.isArray(v) ? v.map(String) : [];
  const all = CHIPS_ALL.includes(name);
  const byDefault = CHIPS_DEFAULT[name];
  const toggle = (x: string) => {
    const next = cur.includes(x) ? cur.filter((c) => c !== x) : [...cur, x];
    const value = order.filter((c) => next.includes(c));
    if ((all || byDefault) && !value.length) {
      toast(t("det.k.keepOne"));
      return;
    }
    const same = all ? value.length === order.length : JSON.stringify(value) === JSON.stringify(byDefault);
    kind.set(name, (all || byDefault) && same ? undefined : value);
  };
  return (
    <div className="dw-f" data-field={name}>
      <label>{label}</label>
      <div className="dw-chips" role="group" aria-label={label}>
        {order.map((x) => (
          <button
            key={x}
            type="button"
            className={cur.includes(x) ? "dw-chip on" : "dw-chip"}
            aria-pressed={cur.includes(x)}
            disabled={!kind.open(name)}
            onClick={() => toggle(x)}
          >
            {cur.includes(x) && <Icon name="check" size={12} />}
            {p.items ? words.value(p.items, x) : x}
          </button>
        ))}
      </div>
      {help && <Help>{help}</Help>}
    </div>
  );
}

/** Номера классов текстом «1, 10». Текст не разобрать — ошибка у поля, черновик хранит прежнее. */
function Classes({ kind, p, label, help }: Part) {
  const t = useT();
  const id = useId();
  const saved = kind.get("objectClasses");
  const [typed, setTyped] = useState<{ text: string; error: MessageKey | null } | null>(null);
  const lo = p.items?.minimum ?? 0;
  const hi = p.items?.maximum ?? 9999;
  const max = p.maxItems ?? 32;
  const error = typed?.error ?? null;
  useFieldError(kind.uid, "objectClasses", error && t(error, { lo, hi, n: max }));
  return (
    <div className="dw-f" data-field="objectClasses">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        className={error ? "dw-txt dfx-bad" : "dw-txt"}
        spellCheck={false}
        placeholder="1, 10"
        aria-invalid={error !== null}
        disabled={!kind.open("objectClasses")}
        value={typed?.text ?? (Array.isArray(saved) ? saved.join(", ") : "")}
        onChange={(e) => {
          const text = e.target.value;
          const r = parseClasses(text, lo, hi, max);
          if ("error" in r) {
            setTyped({ text, error: r.error });
            return;
          }
          setTyped({ text, error: null });
          kind.set("objectClasses", r.value.length ? r.value : undefined);
        }}
        onBlur={() => {
          if (!error) setTyped(null);
        }}
      />
      {error && (
        <small className="dfx-err" role="alert">
          {t(error, { lo, hi, n: max })}
        </small>
      )}
      {help && <Help>{help}</Help>}
    </div>
  );
}

const percent = (n: unknown) => (typeof n === "number" ? Math.round(n * 10000) / 100 : undefined);
/** Размер человека: ширина и высота в процентах кадра; в объекте — доли от 0 до 1. */
function PersonSize({ kind, p, label, help }: Part) {
  const t = useT();
  const v = kind.get("minPersonSize");
  const cur = Array.isArray(v) ? v.map(Number) : [0, 0];
  const lo = (p.items?.minimum ?? 0) * 100;
  const hi = (p.items?.maximum ?? 1) * 100;
  const input = (i: 0 | 1) => (
    <input
      type="number"
      min={lo}
      max={hi}
      step="any"
      aria-label={t(i ? "det.k.height" : "det.k.width")}
      disabled={!kind.open("minPersonSize")}
      defaultValue={percent(cur[i])}
      onChange={(e) => {
        const n = Number(e.target.value) / 100;
        if (e.target.value === "" || !Number.isFinite(n) || n * 100 < lo || n * 100 > hi) return;
        const next = [cur[0] ?? 0, cur[1] ?? 0];
        next[i] = Math.round(n * 1e6) / 1e6;
        kind.set("minPersonSize", next);
      }}
    />
  );
  return (
    <div className="dw-f dw-num" data-field="minPersonSize">
      <label>{label}</label>
      <span className="dw-in">
        {input(0)}
        <span>×</span>
        {input(1)}
        <span>%</span>
      </span>
      {help && <Help>{help}</Help>}
    </div>
  );
}
