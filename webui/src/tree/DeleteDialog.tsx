import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { deleteObjects, deleteUnit, getUnit } from "../core/api/gen/contract";
import type { ObjectsDeleteRequest, ObjectsDeleteResult, Rule, Unit } from "../core/api/gen/contract.schemas";
import { createAction } from "../core/api/action";
import { ApiError } from "../core/api/problem";
import { ifMatch } from "../core/api/request";
import { scheduleDelete } from "../core/deletion/deletion";
import { drafts, dropDraft } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { canDelete, isDriverOwned, isOf } from "../core/kinds/abilities";
import { denialOf } from "../core/kinds/rights";
import { useSystem } from "../core/kinds/SystemProvider";
import { nav } from "../core/nav/nav";
import { unitsByIds } from "../core/units/lists";
import { Confirm } from "../ui/Confirm";
import { toast } from "../ui/toasts";
import { useStorageDelete } from "./useStorageDelete";
import { DeleteLines, useGoneDetRules } from "./DeleteLines";
import { dropGoneRules } from "../form/detectors/detRule";
import { isFailover } from "../form/storage/failover";
import { unmarkAll } from "./selection";

const deleteAll = createAction<ObjectsDeleteRequest, ObjectsDeleteResult>((body) => deleteObjects(body));

interface Props {
  ids: readonly string[];
  /** Слова карточки вместо общих */
  words?: { title: string; count: string; body: ReactNode };
  onClose: () => void;
}
/** Подтверждение удаления: что пропадёт и что останется. Потом отсчёт. */
export function DeleteDialog({ ids, words, onClose }: Props) {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const problemText = useProblemText();
  // Записи не вернуть: сначала предлагаем их оставить
  const [keepFiles, setKeepFiles] = useState(true);
  const read = useQuery({
    queryKey: ["units", "delete", ids],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const units = await unitsByIds(ids, system.limits.idsMax);
      // Тома временного архива резервного сервера ведёт сам сервер: узнаём их по хранилищу
      const homes = units.flatMap((u) => (isOf(system, u.kind, "vms.volume/1") && u.parentId ? [u.parentId] : []));
      const archives = homes.length ? await unitsByIds([...new Set(homes)], system.limits.idsMax) : [];
      const failover = new Set([...units, ...archives].filter(isFailover).map((u) => u.uid));
      return { units, failover };
    },
  });
  const all = read.data?.units ?? [];
  const isKept = (u: Unit) => !!read.data && [u.uid, u.parentId ?? ""].some((id) => read.data.failover.has(id));
  const own = all.filter(
    (u) => !isKept(u) && canDelete(system, u.kind) && !isDriverOwned(system, u) && !denialOf(u, "delete"),
  );
  const picked = new Set(own.map((u) => u.uid));
  // Содержимое удаляется вместе с родителем
  const units = own.filter((u) => u.parentId === null || !picked.has(u.parentId));
  // Отмечены, но не удаляются; у серверов и доменов свои окна. Содержимое отмеченного родителя уйдёт вместе с ним
  const rest = all.filter((u) => !picked.has(u.uid) && !picked.has(u.parentId ?? ""));
  const skipped = rest.filter((u) => isOf(system, u.kind, "vms.server/1") || isOf(system, u.kind, "core.domain/1"));
  const one = units.length === 1 ? units[0] : undefined;
  const label = one ? `«${one.name}»` : t("delete.count", { n: units.length });
  const storage = useStorageDelete(one);
  const detRules = useGoneDetRules(units);
  const edited = drafts.getState().drafts;
  const lost = units.reduce((sum, u) => sum + (edited[u.uid]?.edits.length ?? 0), 0);

  const hasFiles = (u: Unit) => "keepFiles" in Object(system.kinds.get(u.kind)?.deleteOptions?.["properties"]);
  const optionsOf = (u: Unit) => hasFiles(u) && { options: { keepFiles } };
  const withFiles = units.filter(hasFiles);
  const inBucket =
    withFiles.length > 0 &&
    withFiles.every((u) => system.kinds.get(u.kind)?.["x-archive"]?.address === "bucket" || u.properties["bucket"]);

  const commit = async () => {
    const failed: string[] = [];
    try {
      if (system.can("deleteObjects")) {
        const result = await deleteAll({
          items: units.map((u) => ({ id: u.uid, version: u.version, ...optionsOf(u) })),
        });
        for (const f of result.failed) failed.push(problemText({ code: f.code }));
      } else {
        for (const u of units) {
          try {
            await deleteUnit(u.uid, optionsOf(u) || undefined, ifMatch(u.version));
          } catch (e) {
            if (!(e instanceof ApiError && e.status === 404)) failed.push(problemText(e));
          }
        }
      }
    } catch (e) {
      failed.push(problemText(e));
    }
    await dropDetRules([...detRules.own, ...detRules.cascade]);
    const ok = units.length - failed.length;
    if (failed.length) toast(t("delete.failed", { n: failed.length, reason: failed[0] ?? "" }));
    else {
      const files =
        withFiles.length > 0 &&
        (inBucket
          ? t(keepFiles ? "delete.objects.kept" : "delete.objects.gone")
          : t(keepFiles ? "delete.files.kept" : "delete.files.gone"));
      // Как в старой: «Том удалён. Консоль оставила файлы записей.»
      const done = storage?.done ?? t("delete.done", { label });
      toast(files ? `${done}. ${files}` : done);
    }
    if (ok > 0) for (const u of units) dropDraft(u.uid);
    const { place, go } = nav.getState();
    const opened = units.find((u) => u.uid === place.node);
    // Удалили открытый том — назад к списку томов хранилища, как в старой
    const volume = opened !== undefined && isOf(system, opened.kind, "vms.volume/1");
    if (opened && !failed.length)
      go({ app: "hw", ...(opened.parentId !== null && { node: opened.parentId }), ...(volume && { tab: "arch" }) });
    void client.invalidateQueries({ queryKey: ["tree"] });
    void client.invalidateQueries({ queryKey: ["units"] });
  };

  // Правила удалённых детекторов (прототип 153): сервер убрал из них match.detector — консоль удаляет их следом.
  // Детектор остался (удаление не прошло) — правило тоже
  const dropDetRules = async (list: readonly Rule[]) => {
    if (!list.length || !system.can("getRule") || !system.can("deleteObjects")) return;
    const gone = await Promise.all(
      list.map((r) =>
        getUnit(String(r.triggers[0]?.match.detector)).then(
          () => null,
          (e: unknown) => (e instanceof ApiError && e.status === 404 ? r.id : null),
        ),
      ),
    );
    try {
      const n = await dropGoneRules(gone.filter((id) => id !== null));
      if (n) toast(t("delete.detRulesGone", { n }));
    } catch (e) {
      toast(problemText(e));
    }
    void client.invalidateQueries({ queryKey: ["rules"] });
  };

  if (read.error) {
    return (
      <Confirm title={t("delete.title")} action={t("common.close")} onConfirm={onClose} onClose={onClose}>
        {problemText(read.error)}
      </Confirm>
    );
  }
  if (!read.data) return null;
  if (!units.length) {
    return (
      <Confirm title={t("delete.title")} action={t("common.close")} onConfirm={onClose} onClose={onClose}>
        {t(all.length > 0 && all.every(isKept) ? "delete.failover" : "delete.nothing")}
      </Confirm>
    );
  }
  return (
    <Confirm
      title={words?.title ?? storage?.title ?? (one ? t("delete.ask", { label }) : t("delete.askMany"))}
      warn={
        storage
          ? [storage.warn, lost > 0 && `${t("delete.drafts", { n: lost })}.`, t("delete.note")]
              .filter(Boolean)
              .join(" ")
          : undefined
      }
      action={t("delete.action")}
      danger
      count={units.length}
      {...(words && { countText: words.count })}
      onClose={onClose}
      onConfirm={() => {
        unmarkAll();
        scheduleDelete(
          units.map((u) => u.uid),
          label,
          () => void commit(),
        );
      }}
    >
      {words ? (
        words.body
      ) : storage ? (
        // Как в старой: «Будет удалён «…». Правило детектора «…» удалится вместе с ним.»
        [storage.text, ...detRules.own.map((r) => t("delete.detRule", { name: r.name }))].join(" ")
      ) : (
        <DeleteLines
          units={units}
          lost={lost}
          skipped={skipped.length}
          kept={rest.filter((u) => !skipped.includes(u)).map((u) => u.name)}
        />
      )}
      {withFiles.length > 0 && (
        <div className="confirm-files">
          {[true, false].map((keep) => (
            <label className="confirm-opt" key={String(keep)}>
              <input type="radio" checked={keepFiles === keep} onChange={() => setKeepFiles(keep)} />
              <span>
                {t(
                  inBucket
                    ? keep
                      ? "delete.keepObjects"
                      : "delete.dropObjects"
                    : keep
                      ? "delete.keepFiles"
                      : "delete.dropFiles",
                )}
              </span>
            </label>
          ))}
        </div>
      )}
      {!storage && <p className="sub">{t("delete.note")}</p>}
    </Confirm>
  );
}
