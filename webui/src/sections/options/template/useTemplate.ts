import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createOperation, getFileLink, getUnit, patchUnit, uploadFile } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { ApiError } from "../../../core/api/problem";
import { ifMatch } from "../../../core/api/request";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitKey } from "../../../core/units/queries";
import { toast } from "../../../ui/toasts";
import { useDomainSchema } from "../useSettings";
import { dropDraft, NO_DRAFT, setDraft, useDrafts } from "./draft";
import { BLOCKS, changes, FILES, initialTemplate, patchOf, templateOf, withEdits, type Template } from "./model";
import { uuid } from "../../../core/uuid";

/** Шаблон домена с правками. */
export function useTemplate(domain: Unit) {
  const t = useT();
  const client = useQueryClient();
  const { can, feature } = useSystem();
  const schema = useDomainSchema().properties?.["export"];
  const draft = useDrafts()[domain.uid] ?? NO_DRAFT;
  const initial = initialTemplate(schema);
  const saved = templateOf(domain, initial);
  const now: Template = withEdits(saved, draft.values);
  const apply = useMutation({
    mutationFn: async () => {
      const next = { ...now };
      for (const field of FILES) {
        const file = draft.files[field]?.file;
        if (!file) continue;
        const { id } = await uploadFile(file, { name: file.name }, { headers: { "Content-Type": file.type } });
        next[field] = id;
      }
      const properties = { export: patchOf(saved, next) };
      if (!can("createOperation")) return patchUnit(domain.uid, { properties }, undefined, ifMatch(domain.version));
      // Как в старой консоли: шаг операции — правку видно в истории операций и её можно отменить
      const op = await createOperation(
        {
          idempotencyKey: uuid(),
          items: [{ uid: domain.uid, patch: { properties } }],
          expectedVersions: { [domain.uid]: domain.version },
          wait: true,
        },
        feature("autoRules") ? { autoRules: true } : undefined,
      );
      const [item] = op.items;
      if (item?.state === "fail")
        throw new ApiError(422, {
          code: item.code ?? "VALIDATION_FAILED",
          message: "",
          ...(item.params && { params: item.params }),
          ...(item.params?.field !== undefined && { field: item.params.field }),
        });
      return getUnit(domain.uid);
    },
    onSuccess: (unit) => {
      client.setQueryData(unitKey(unit.uid), unit);
      client.setQueryData<Unit[]>(["units", "domains"], (list) => list?.map((u) => (u.uid === unit.uid ? unit : u)));
      dropDraft(unit.uid);
      toast(t("tpl.applied", { x: unit.name }));
    },
    onError: () => client.invalidateQueries({ queryKey: ["units", "domains"] }),
  });
  const problem = useTemplateProblem();
  const changed = [...new Set([...changes(saved, now), ...FILES.filter((f) => draft.files[f])])];
  return {
    now,
    saved,
    initial,
    schema,
    files: draft.files,
    changed,
    apply,
    error: apply.error && problem(apply.error),
    set: (next: Template) => {
      apply.reset();
      setDraft(domain.uid, { ...draft, values: patchOf(saved, next) });
    },
    setFiles: (files: typeof draft.files, next: Template = now) => {
      apply.reset();
      setDraft(domain.uid, { values: patchOf(saved, next), files });
    },
    reset: () => {
      apply.reset();
      dropDraft(domain.uid);
    },
  };
}
export type Editing = ReturnType<typeof useTemplate>;

/** Адрес картинки: нового файла или того, что уже на сервере. */
export function useImage(editing: Editing, field: (typeof FILES)[number]): string | null {
  const { can } = useSystem();
  const id = editing.now[field];
  const chosen = editing.files[field]?.url;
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
  return (e: unknown) => {
    const { code, field = "", params } = (e instanceof ApiError ? e.problem : null) ?? {};
    const at = `${field} ${typeof params?.["field"] === "string" ? params["field"] : ""}`;
    const block = BLOCKS.find((b) => at.includes(`blocks/${b}`));
    const part = (["watermarkArea", ...FILES] as const).find((f) => at.includes(f));
    const what = block ? t("tpl.placeOf", { x: t(`tpl.box.${block}`) }) : part ? t(`tpl.${part}`) : "";
    const reason = params?.["reason"];
    if (code === "FILE_EXPIRED") return t("tpl.fileExpired");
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
