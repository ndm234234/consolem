import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import "./codeEditor.css";

const INDENT = "    ";
interface Props {
  id: string;
  /** Подпись, когда рядом её нет */
  label?: string;
  value: string;
  readOnly?: boolean;
  invalid?: boolean;
  /** Подсказка под полем */
  hintId?: string;
  className?: string;
  onChange: (value: string) => void;
}
/** Поле для кода: моноширинный текст с номерами строк. Tab ставит отступ; Esc, затем Tab — уйти из поля. */
export function CodeEditor({
  id,
  label,
  value,
  readOnly = false,
  invalid = false,
  hintId,
  className = "",
  onChange,
}: Props) {
  const numbers = useRef<HTMLPreElement>(null);
  // Нажали Esc: следующий Tab уводит из поля, иначе с клавиатуры из него не выйти
  const [leaving, setLeaving] = useState(false);
  const lines = useMemo(() => countLines(value), [value]);
  const column = useMemo(() => Array.from({ length: lines }, (_, i) => i + 1).join("\n"), [lines]);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape" && !leaving && !readOnly) {
      // Первое нажатие — только выход из поля: окно вокруг не закрывается
      e.stopPropagation();
      setLeaving(true);
      return;
    }
    if (e.key === "Shift") return;
    if (leaving) setLeaving(false);
    if (readOnly || leaving || e.ctrlKey || e.altKey || e.metaKey) return;
    const next =
      e.key === "Tab" ? indent(e.currentTarget, e.shiftKey) : e.key === "Enter" ? newLine(e.currentTarget) : null;
    if (!next) return;
    e.preventDefault();
    put(e.currentTarget, next, onChange);
  };
  return (
    <div className={["code", invalid && "bad", className].filter(Boolean).join(" ")}>
      <pre ref={numbers} className="code-n" aria-hidden="true">
        {column}
      </pre>
      <textarea
        id={id}
        className="code-t"
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        dir="ltr"
        readOnly={readOnly}
        value={value}
        aria-invalid={invalid || undefined}
        aria-label={label}
        aria-describedby={hintId}
        onScroll={(e) => {
          if (numbers.current) numbers.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onBlur={() => setLeaving(false)}
        onKeyDown={onKeyDown}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function countLines(text: string): number {
  let n = 1;
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) n++;
  return n;
}

interface Put {
  /** Что заменить */
  from: number;
  to: number;
  text: string;
  /** Что выделено после */
  select: [number, number];
}
type Field = Pick<HTMLTextAreaElement, "value" | "selectionStart" | "selectionEnd">;
/** Tab — отступ у курсора или у всех выделенных строк, Shift+Tab — убрать его. */
export function indent({ value, selectionStart: a, selectionEnd: b }: Field, back: boolean): Put {
  if (!back && !value.slice(a, b).includes("\n"))
    return { from: a, to: b, text: INDENT, select: [a + INDENT.length, a + INDENT.length] };
  const from = value.lastIndexOf("\n", a - 1) + 1;
  // Выделение кончается в начале строки — эта строка не в счёт
  const last = b > a && value[b - 1] === "\n" ? b - 1 : b;
  const end = value.indexOf("\n", last);
  const to = end < 0 ? value.length : end;
  const was = value.slice(from, to).split("\n");
  const now = was.map((line) => (back ? line.replace(/^(?: {1,4}|\t)/, "") : line && INDENT + line));
  const first = (now[0]?.length ?? 0) - (was[0]?.length ?? 0);
  const text = now.join("\n");
  const start = Math.max(from, a + first);
  return { from, to, text, select: [start, Math.max(start, b + text.length - (to - from))] };
}
/** Enter — новая строка с тем же отступом. */
export function newLine({ value, selectionStart: a, selectionEnd: b }: Field): Put {
  const line = value.slice(value.lastIndexOf("\n", a - 1) + 1, a);
  const text = `\n${/^[ \t]*/.exec(line)?.[0] ?? ""}`;
  return { from: a, to: b, text, select: [a + text.length, a + text.length] };
}
/** Правка идёт через ввод браузера: Ctrl+Z её отменяет. Браузер так не умеет — правим значение сами. */
function put(field: HTMLTextAreaElement, { from, to, text, select }: Put, onChange: (value: string) => void) {
  if (field.value.slice(from, to) === text) return;
  field.setSelectionRange(from, to);
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- только так Ctrl+Z отменяет отступ; замены у браузеров нет
  const done = document.execCommand(text ? "insertText" : "delete", false, text);
  if (!done) {
    field.setRangeText(text, from, to);
    onChange(field.value);
  }
  field.setSelectionRange(...select);
}
