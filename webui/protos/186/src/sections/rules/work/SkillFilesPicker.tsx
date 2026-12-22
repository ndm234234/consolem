import { useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import type { FieldSchema } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import { skillPath, useAgentWrites, useSkills } from "../agt/units";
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
  const { items } = useSkills();
  return useMemo(() => {
    const set = new Set<string>();
    for (const ex of schemaExamples ?? []) {
      const p = ex.trim();
      if (p) set.add(p);
    }
    for (const item of items) {
      if (item.path) set.add(item.path);
    }
    return set;
  }, [schemaExamples, items]);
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
        className={bad ? "wk-lines bad sf-bad" : "wk-lines"}
        aria-invalid={bad || undefined}
        readOnly={whole}
        disabled={disabled}
        rows={Math.min(8, Math.max(2, text.split("\n").length))}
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

interface Chip {
  path: string;
  name: string;
}
/** Выбор файлов навыков: выбранные файлы плашками с крестиком ×, загрузка и добавление с сервера. */
export function SkillFilesPicker({
  selected,
  onChange,
  disabled = false,
  schemaExamples,
  header,
}: SkillFilesPickerProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const problemText = useProblemText();
  const { items, known } = useSkills();
  const writes = useAgentWrites();
  const [uploading, setUploading] = useState(false);

  const allServerChips = useMemo<Chip[]>(() => {
    const byPath = new Map<string, Chip>();
    for (const ex of schemaExamples ?? []) {
      const p = ex.trim();
      if (!p) continue;
      byPath.set(p, { path: p, name: skillDisplayName(p) });
    }
    for (const item of items) {
      byPath.set(item.path, item);
    }
    return [...byPath.values()];
  }, [schemaExamples, items]);

  const knownPaths = useMemo(() => new Set(allServerChips.map((x) => x.path)), [allServerChips]);
  const { files: selectedFiles, texts } = useMemo(
    () => splitSkillEntries(selected, knownPaths),
    [selected, knownPaths],
  );
  const selectedFileSet = useMemo(() => new Set(selectedFiles), [selectedFiles]);
  const availableChips = useMemo(
    () => allServerChips.filter((item) => !selectedFileSet.has(item.path)),
    [allServerChips, selectedFileSet],
  );

  const addFile = (filePath: string) => {
    if (disabled || selectedFileSet.has(filePath)) return;
    onChange([...selectedFiles, filePath, ...texts]);
  };

  const removeFile = (filePath: string) => {
    if (disabled) return;
    onChange([...selectedFiles.filter((x) => x !== filePath), ...texts]);
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    setUploading(true);
    try {
      const added: string[] = [];
      for (const file of Array.from(files)) {
        const name = file.name.trim();
        await writes.createSkill(name, await file.text());
        added.push(skillPath(name));
      }
      if (added.length > 0) {
        const nextFiles = [...new Set([...selectedFiles, ...added])];
        onChange([...nextFiles, ...texts]);
      }
    } catch (e) {
      toast(problemText(e));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const tags =
    selectedFiles.length > 0 ? (
      <div className="agt-skill-tags">
        {selectedFiles.map((filePath) => {
          const label = skillDisplayName(filePath);
          return (
            <span key={filePath} className="agt-skill-tag" title={filePath}>
              <span className="agt-skill-tag-name">{label}</span>
              <button
                type="button"
                className="agt-skill-tag-x"
                disabled={disabled}
                aria-label={t("agt.work.removeSkillFile", { name: label })}
                onClick={() => removeFile(filePath)}
              >
                ×
              </button>
            </span>
          );
        })}
      </div>
    ) : null;

  // Новый файл попадает в общий список навыков: без него загружать некуда
  const actions = known && (
    <div className="agt-skill-actions">
      <Button
        small
        busy={uploading}
        disabled={disabled}
        onClick={() => {
          inputRef.current?.click();
        }}
      >
        {uploading ? t("agt.work.uploadingFiles") : t("agt.work.chooseFiles")}
      </Button>
    </div>
  );

  return (
    <div className={header ? "agt-skill-picker agt-skill-picker-compact" : "agt-skill-picker"}>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".md,.txt,.mdc"
        className="agt-file-input"
        disabled={disabled}
        onChange={(e) => {
          void handleFiles(e.target.files);
        }}
      />
      {header ? (
        <>
          <div className="agt-skill-head">
            {header}
            {actions}
          </div>
          {tags}
        </>
      ) : (
        <>
          {tags}
          {actions}
        </>
      )}

      {availableChips.length > 0 && (
        <div className="agt-skill-chips">
          {availableChips.map((item) => (
            <button
              key={item.path}
              type="button"
              className="agt-chip"
              title={item.path}
              disabled={disabled}
              onClick={() => addFile(item.path)}
            >
              + {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
