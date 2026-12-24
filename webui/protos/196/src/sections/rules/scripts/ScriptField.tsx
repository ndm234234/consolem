import { useQueries } from "@tanstack/react-query";
import { useId } from "react";
import { runUnitAction } from "../../../core/api/gen/contract";
import { compareText } from "../../../core/i18n/compare";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { uuid } from "../../../core/uuid";
import { useNames } from "../../../form/RefField";
import type { FieldSchema } from "../../../form/schema";

const ACTION = "scripts.list";
interface Listed {
  folder: string;
  items: { name: string; file: string }[];
}
/** Файлы UserScripts выбранных серверов. Сервер их не называет — имя вводят сами. */
function useListed(servers: readonly string[]) {
  const { can, kinds } = useSystem();
  const able = can("runUnitAction") && kinds.get("server")?.actions?.some((a) => a.id === ACTION) === true;
  const reads = useQueries({
    queries: servers.map((uid) => ({
      queryKey: ["unit", uid, "scripts"],
      enabled: able,
      retry: false,
      staleTime: 0,
      queryFn: async (): Promise<Listed> => {
        const answer = await runUnitAction(uid, ACTION, { idempotencyKey: uuid(), params: {} });
        return "result" in answer ? (answer.result as unknown as Listed) : { folder: "", items: [] };
      },
    })),
  });
  return { able, reads };
}

interface Props {
  /** Серверы действия; null — заранее неизвестны */
  servers: readonly string[] | null;
  schema: FieldSchema;
  value: string;
  onChange: (value: string | undefined) => void;
  /** Шаг только что заменили на этот: кнопки, где стоял фокус, уже нет */
  focused: boolean;
}
/** Скрипт действия «Запустить скрипт»: файл из папки UserScripts выбранного сервера. */
export function ScriptField({ servers, schema, value, onChange, focused }: Props) {
  const t = useT();
  const text = useText();
  const id = useId();
  const problemText = useProblemText();
  const { able, reads } = useListed(servers ?? []);
  const names = useNames([...(servers ?? [])]);
  const failed = reads.find((r) => r.isError);
  const typed = servers === null || !able || failed !== undefined;
  const label = <label htmlFor={id}>{text(schema["x-label"])} *</label>;
  if (typed)
    return (
      <div>
        {label}
        <input
          id={id}
          type="text"
          autoFocus={focused}
          maxLength={schema.maxLength}
          value={value}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
        <small className="sub">
          {failed ? t("script.step.failed", { why: problemText(failed.error) }) : t("script.step.hintType")}
        </small>
      </div>
    );
  const ready = reads.every((r) => r.data !== undefined);
  const lists = reads.map((r) => r.data?.items.map((x) => x.name) ?? []);
  const all = [...new Set(lists.flat())].sort(compareText);
  // На каких из выбранных серверов такого файла нет
  const lacks = (name: string) => servers.filter((_, i) => !lists[i]?.includes(name));
  const say = (name: string) => {
    const no = ready ? lacks(name) : [];
    if (!no.length) return name;
    return servers.length === 1
      ? t("script.step.gone", { name })
      : t("script.step.goneAt", { name, servers: no.map((uid) => names.get(uid) ?? "…").join(", ") });
  };
  const folders = [...new Set(reads.map((r) => r.data?.folder ?? "").filter(Boolean))];
  const folder = folders.join(", ");
  const gone = ready && servers.length > 0 && value !== "" && !all.includes(value);
  return (
    <div>
      {label}
      <select
        id={id}
        autoFocus={focused}
        value={value}
        disabled={!servers.length}
        className={gone ? "bad sf-bad" : undefined}
        aria-invalid={gone || undefined}
        aria-describedby={`${id}h`}
        onChange={(e) => onChange(e.target.value || undefined)}
      >
        <option value="">
          {t(!servers.length ? "script.step.noServer" : ready ? "script.step.choose" : "common.loading")}
        </option>
        {value !== "" && !all.includes(value) && <option value={value}>{say(value)}</option>}
        {all.map((name) => (
          <option key={name} value={name}>
            {say(name)}
          </option>
        ))}
      </select>
      {gone && (
        <div className="fld-err" role="alert">
          {t("script.step.goneWarn", { name: value })}
        </div>
      )}
      <small className="sub" id={`${id}h`}>
        {!folder
          ? t("script.step.hintAny")
          : all.length
            ? t("script.step.hint", { folder })
            : t("script.step.empty", { folder })}
      </small>
    </div>
  );
}
