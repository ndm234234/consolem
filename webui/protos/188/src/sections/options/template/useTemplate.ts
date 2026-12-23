import { useQuery } from "@tanstack/react-query";
import { getFileLink } from "../../../core/api/gen/contract";
import type { ProblemError, Unit } from "../../../core/api/gen/contract.schemas";
import { valueAt } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useDomainSchema, useDrafted } from "../useSettings";
import { same } from "../values";
import { fileOf } from "./files";
import { BLOCKS, changes, FILES, initialTemplate, templateOf, type Change, type Template } from "./model";

const EXPORT = ["properties", "export"];
const isBlock = (c: Change): c is (typeof BLOCKS)[number] => BLOCKS.some((b) => b === c);

/** Шаблон домена с правками: они ждут в общем плане. */
export function useTemplate(domain: Unit) {
  const schema = useDomainSchema().properties?.["export"];
  const initial = initialTemplate(schema);
  const saved = templateOf(domain, initial);
  const now = templateOf(useDrafted()(domain), initial);
  const problem = useTemplateProblem();
  const refused = useDrafts((s) => s.errors[domain.uid])?.find((e) => e.field?.startsWith("/properties/export"));
  return {
    now,
    saved,
    initial,
    schema,
    changed: changes(saved, now),
    /** Отказ сервера словами */
    error: refused ? problem(refused) : null,
    set: (next: Template) => {
      for (const c of changes(now, next)) {
        const path = isBlock(c) ? [...EXPORT, "blocks", c] : [...EXPORT, c];
        const [value, was] = isBlock(c) ? [next.blocks[c], saved.blocks[c]] : [next[c], saved[c]];
        // Вернули то, что действует, — правки нет, даже если сервер хранит не значение, а умолчание
        editUnit(domain, path, same(value, was) ? valueAt(domain, path) : value);
      }
    },
  };
}
export type Editing = ReturnType<typeof useTemplate>;

/** Адрес картинки: нового файла или того, что уже на сервере. */
export function useImage(editing: Editing, field: (typeof FILES)[number]): string | null {
  const { can } = useSystem();
  const id = editing.now[field];
  const chosen = id === null ? undefined : fileOf(id)?.url;
  const link = useQuery({
    queryKey: ["fileLink", id],
    enabled: !chosen && id !== null && can("getFileLink"),
    queryFn: () => getFileLink(id ?? ""),
    // Адрес живёт недолго: новый берём за полминуты до срока
    staleTime: (q) => Math.max(0, Date.parse(q.state.data?.expiresAt ?? "") - q.state.dataUpdatedAt - 30_000) || 0,
  });
  return chosen ?? (id === null ? null : (link.data?.url ?? null));
}

function useTemplateProblem() {
  const t = useT();
  const problem = useProblemText();
  return (e: ProblemError) => {
    const { code, field = "", params } = e;
    const at = `${field} ${typeof params?.["field"] === "string" ? params["field"] : ""}`;
    const block = BLOCKS.find((b) => at.includes(`blocks/${b}`));
    const part = (["watermarkArea", ...FILES] as const).find((f) => at.includes(f));
    const what = block ? t("tpl.placeOf", { x: t(`tpl.box.${block}`) }) : part ? t(`tpl.${part}`) : "";
    const reason = params?.["reason"];
    if (code === "FILE_EXPIRED" || params?.["format"] === "file") return t("tpl.fileExpired");
    const why =
      code === "FILE_TOO_LARGE" || reason === "fileSize"
        ? t("tpl.fileLarge")
        : code === "FILE_TYPE_NOT_ALLOWED" || reason === "fileType"
          ? t("tpl.fileType")
          : reason === "area"
            ? t("tpl.badArea")
            : problem(e);
    return what ? `${what}: ${why}` : why;
  };
}
