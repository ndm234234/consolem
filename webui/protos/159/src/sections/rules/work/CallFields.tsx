import { createContext, use, useId, useState } from "react";
import { useReference } from "../queries";
import { lackOf, staleOf, type Call, type Input } from "./data";

/** 30 суток: больше система не ждёт */
const MAX_MIN = 43200;
/** Что подставить в значение: у сценария — поля его запуска, у правила — подстановки события */
export const Hints = createContext<readonly string[] | null>(null);

interface Props {
  inputs: readonly Input[];
  call: Call;
  /** Время попытки у самого задания; нет — своего времени здесь не задают */
  timeoutMin?: number | undefined;
  onChange: (call: Call) => void;
}
/** С чем запустить: кнопка в строке, поля под ней. Строка без параметров остаётся короткой. */
export function CallFields({ inputs, call, timeoutMin, onChange }: Props) {
  const id = useId();
  // Только в сценарии: у правила подстановки — из события
  const fields = use(Hints);
  const [open, setOpen] = useState<boolean | null>(null);
  if (!inputs.length && timeoutMin === undefined) return null;
  const n = Object.values(call.params ?? {}).filter(Boolean).length + (call.timeoutMin === undefined ? 0 : 1);
  const shown = open ?? (lackOf(inputs, call) !== undefined || staleOf(inputs, call).length > 0);
  const set = (next: Call) => {
    setOpen(true);
    onChange(next);
  };
  return (
    <>
      <button type="button" className="lk lk-act" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        {n ? `Параметры: ${n}` : "Параметры"}
      </button>
      {shown && (
        <div className="wk-call">
          {staleOf(inputs, call).map((name) => (
            <p key={name} className="sub">
              Поля «{name}» больше нет, его значение — «{call.params?.[name]}».{" "}
              <button
                type="button"
                className="lk lk-act"
                onClick={() =>
                  set({
                    ...call,
                    params: Object.fromEntries(Object.entries(call.params ?? {}).filter(([key]) => key !== name)),
                  })
                }
              >
                Убрать значение
              </button>
            </p>
          ))}
          <div className="g wk-g4">
            <InputFields inputs={inputs} values={call.params ?? {}} onChange={(params) => set({ ...call, params })} />
            {timeoutMin !== undefined && (
              <div>
                <label htmlFor={id}>Ждать не дольше, мин</label>
                <input
                  id={id}
                  type="number"
                  min={1}
                  max={MAX_MIN}
                  value={call.timeoutMin ?? ""}
                  placeholder={`${timeoutMin}, как у задания`}
                  onChange={(e) => {
                    const { timeoutMin: _, ...rest } = call;
                    const v = Math.min(MAX_MIN, Math.max(0, Math.round(Number(e.target.value))));
                    set(v ? { ...rest, timeoutMin: v } : rest);
                  }}
                />
              </div>
            )}
          </div>
          {fields && inputs.some((f) => f.type === "строка") && (
            <p className="sub">
              {fields.length
                ? `Значение из запуска подставляет имя поля в скобках: ${fields.join(", ")}`
                : "Чтобы задавать значение при каждом запуске, добавить поле в блоке «Что задают при запуске» и вписать здесь его имя в фигурных скобках"}
            </p>
          )}
        </div>
      )}
    </>
  );
}

interface FieldsProps {
  inputs: readonly Input[];
  values: Readonly<Record<string, string>>;
  onChange: (values: Record<string, string>) => void;
}
/** Поля запуска: пустое значение не записывают. */
export function InputFields({ inputs, values, onChange }: FieldsProps) {
  const id = useId();
  const own = use(Hints);
  const vars = useReference()?.templateVars;
  const hints = own ?? (vars ?? []).map((v) => `{${v.name}}`);
  return inputs.map((f, i) => {
    const set = (v: string) =>
      onChange(Object.fromEntries(Object.entries({ ...values, [f.name]: v }).filter(([, x]) => x !== "")));
    const value = values[f.name] ?? "";
    const common = { id: `${id}${i}`, value, "aria-required": f.required };
    return (
      <div key={i}>
        <label htmlFor={`${id}${i}`}>
          {f.name}
          {f.required && " *"}
        </label>
        {f.type === "список" || f.type === "да/нет" ? (
          <select {...common} onChange={(e) => set(e.target.value)}>
            <option value="">{f.required ? "Выбрать" : "Не задано"}</option>
            {(f.type === "да/нет" ? ["Да", "Нет"] : (f.options ?? [])).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <>
            <input
              {...common}
              type={f.type === "число" || f.type === "целое" ? "number" : "text"}
              {...(f.type === "число" && { step: "any" })}
              {...(f.type === "несколько строк" && { placeholder: "Значения через запятую" })}
              list={f.type === "строка" && hints.length ? `${id}h${i}` : undefined}
              onChange={(e) => set(e.target.value)}
            />
            {f.type === "строка" && hints.length > 0 && (
              <datalist id={`${id}h${i}`}>
                {hints.map((h) => (
                  <option key={h} value={h} />
                ))}
              </datalist>
            )}
          </>
        )}
      </div>
    );
  });
}
