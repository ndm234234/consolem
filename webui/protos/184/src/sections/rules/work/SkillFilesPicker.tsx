import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import type { FieldSchema } from "../../../form/schema";
import { fetchSkillFiles, useSkillFilesCache, type SkillFileItem } from "../agt/api";
import "../agt/agt.css";

/** Поле хранит пути к файлам и текстовые строки (x-ui-files: true). */
export function isFileParam(_code: string, schema: FieldSchema): boolean {
  const extra = schema as Record<string, unknown>;
  return extra["x-ui-files"] === true;
}

/** Строковое поле, для которого удобнее многострочный ввод. */
export function isMultilineParam(_code: string, schema: FieldSchema, value?: unknown): boolean {
  const extra = schema as Record<string, unknown>;
  return (
    extra["x-ui-multiline"] === true ||
    schema["x-ui-widget"] === "textarea" ||
    (typeof value === "string" && value.includes("\n"))
  );
}

/** Извлекает список путей из массива или строки (разделители: запятая или перевод строки). */
export function parsePathList(value: unknown): string[] {
  if (Array.isArray(value)) return [...new Set(value.map((x) => String(x).trim()).filter(Boolean))];
  if (typeof value !== "string") return [];
  return [
    ...new Set(
      value
        .split(/[,\n]/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
}

/** Склеивает список путей для строкового поля. */
export function formatPathList(items: readonly string[]): string {
  return [...new Set(items.map((x) => x.trim()).filter(Boolean))].join(", ");
}

/** Примеры файлов из схемы параметра (без хардкода — только если пришли от сервера). */
export function schemaFileExamples(schema: FieldSchema): string[] {
  const raw = [...(schema.examples ?? []), ...(schema.items?.examples ?? [])];
  return [...new Set(raw.map((x) => String(x).trim()).filter(Boolean))];
}

/** Определяет, является ли элемент списка ссылкой на файл навыка (а не текстовым правилом). */
export function isSkillFileEntry(entry: string, knownPaths?: ReadonlySet<string>): boolean {
  const s = entry.trim();
  if (!s) return false;
  if (s.startsWith("skill://")) return true;
  if (knownPaths?.has(s)) return true;
  if (!/\s/.test(s)) {
    if (/\.(md|mdc|txt)$/i.test(s)) return true;
    if (s.includes("/")) return true;
  }
  return false;
}

/** Разделяет массив строк на выбранные файлы навыков и текстовые правила. */
export function splitSkillEntries(
  list: readonly string[],
  knownPaths?: ReadonlySet<string>,
): { files: string[]; texts: string[] } {
  const files: string[] = [];
  const texts: string[] = [];
  for (const raw of list) {
    const s = raw.trim();
    if (!s) continue;
    if (isSkillFileEntry(s, knownPaths)) {
      if (!files.includes(s)) files.push(s);
    } else {
      texts.push(s);
    }
  }
  return { files, texts };
}

/** Короткое отображаемое имя файла навыка без префикса skill://. */
export function skillDisplayName(entry: string): string {
  const s = entry.trim();
  if (s.startsWith("skill://")) return s.slice("skill://".length);
  const parts = s.split("/");
  return parts[parts.length - 1] || s;
}

/** Собирает множество известных путей файлов из кэша сервера и примеров схемы. */
export function useKnownSkillPaths(schemaExamples?: readonly string[]): ReadonlySet<string> {
  const cache = useSkillFilesCache();
  return useMemo(() => {
    const set = new Set<string>();
    for (const ex of schemaExamples ?? []) {
      const p = ex.trim();
      if (p) set.add(p);
    }
    for (const item of cache.items) {
      if (item.path) set.add(item.path);
    }
    return set;
  }, [schemaExamples, cache.items]);
}

const splitPlainLines = (text: string) =>
  text
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

interface SkillTextLinesProps {
  id: string;
  value: readonly string[];
  bad?: boolean;
  disabled?: boolean;
  placeholder?: string;
  onChange: (texts: string[]) => void;
}

/** Поле многострочного ввода только для текстовых правил (без ссылок на файлы). */
export function SkillTextLinesInput({
  id,
  value,
  bad = false,
  disabled = false,
  placeholder,
  onChange,
}: SkillTextLinesProps) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed !== null && splitPlainLines(typed).join("\n") === value.join("\n") ? typed : value.join("\n");
  const whole = value.some((x) => x.includes("\n"));
  return (
    <>
      <textarea
        id={id}
        className={bad ? "wk-lines agt-prompt-textarea bad sf-bad" : "wk-lines agt-prompt-textarea"}
        aria-invalid={bad || undefined}
        readOnly={whole}
        disabled={disabled}
        rows={Math.min(16, Math.max(8, text.split("\n").length + 2))}
        placeholder={placeholder ?? t("agt.work.skillsTextPlaceholder")}
        value={text}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value);
          onChange(splitPlainLines(e.target.value));
        }}
      />
      {whole && <small className="sub">{t("work.linesWhole")}</small>}
    </>
  );
}

interface SkillFilesPickerProps {
  selected: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean | undefined;
  schemaExamples?: readonly string[] | undefined;
  /** Заголовок поля: если передан, выводится в одной компактной шапке с кнопками выбора файлов. */
  header?: ReactNode;
}

/** Выбор навыков: единая сетка чекбоксов-чипов .sf-multi (как у Git-репозиториев). */
export function SkillFilesPicker({
  selected,
  onChange,
  disabled = false,
  schemaExamples,
  header,
}: SkillFilesPickerProps) {
  const cache = useSkillFilesCache();

  useEffect(() => {
    if (!cache.loaded) {
      void fetchSkillFiles();
    }
  }, [cache.loaded]);

  const baseItems = useMemo<SkillFileItem[]>(() => {
    const byPath = new Map<string, SkillFileItem>();
    for (const ex of schemaExamples ?? []) {
      const p = ex.trim();
      if (!p) continue;
      byPath.set(p, { path: p, name: skillDisplayName(p) });
    }
    for (const item of cache.items) {
      byPath.set(item.path, item);
    }
    return [...byPath.values()];
  }, [schemaExamples, cache.items]);

  const knownPaths = useMemo(() => new Set(baseItems.map((x) => x.path)), [baseItems]);
  const { files: selectedFiles, texts } = useMemo(
    () => splitSkillEntries(selected, knownPaths),
    [selected, knownPaths],
  );
  const selectedFileSet = useMemo(() => new Set(selectedFiles), [selectedFiles]);

  const options = useMemo<SkillFileItem[]>(() => {
    const extra = selectedFiles
      .filter((p) => !knownPaths.has(p))
      .map((p): SkillFileItem => ({ path: p, name: skillDisplayName(p) }));
    return [...baseItems, ...extra];
  }, [baseItems, knownPaths, selectedFiles]);

  const toggle = (filePath: string) => {
    if (disabled) return;
    const nextFiles = selectedFileSet.has(filePath)
      ? selectedFiles.filter((x) => x !== filePath)
      : [...selectedFiles, filePath];
    onChange([...nextFiles, ...texts]);
  };

  return (
    <div className={header ? "agt-skill-picker agt-skill-picker-compact" : "agt-skill-picker"}>
      {header && <div className="agt-skill-head">{header}</div>}
      {options.length > 0 && (
        <div className="sf-multi">
          {options.map((item) => (
            <label key={item.path} className="chk" title={item.path}>
              <input
                type="checkbox"
                disabled={disabled}
                checked={selectedFileSet.has(item.path)}
                onChange={() => toggle(item.path)}
              />{" "}
              {item.name}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
