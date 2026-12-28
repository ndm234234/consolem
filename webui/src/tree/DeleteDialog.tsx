import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { deleteObjects, deleteUnit, getUnit } from "../core/api/gen/contract";
import type { ObjectsDeleteRequest, ObjectsDeleteResult, Rule, Unit } from "../core/api/gen/contract.schemas";
import { createAction } from "../core/api/action";
import { isLost } from "../core/api/lost";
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
import { pageOption, pagePlace } from "../core/nav/rulesPage";
import { nodePlace } from "../core/nav/usualTab";
import { dismiss, NO_OPERATION, queue, updateJob, type JobRow } from "../core/ops/queue";
import { unitsByIds } from "../core/units/lists";
import { unitQuery } from "../core/units/queries";
import { presentUnits } from "../core/units/present";
import { uuid } from "../core/uuid";
import { useShowReport } from "../form/useShowReport";
import { Button } from "../ui/Button";
import { Confirm } from "../ui/Confirm";
import { Dialog } from "../ui/Dialog";
import { toast } from "../ui/toasts";
import { readHolding, useFolderDelete } from "./folderMoves";
import { useStorageDelete } from "./useStorageDelete";
import { DeleteLines, useGoneDetRules } from "./DeleteLines";
import { dropGoneRules } from "../form/detectors/detRule";
import { isFailover } from "../form/storage/failover";
import { listPlaceId } from "./detectors/listPlace";
import { clearSelection } from "./selection";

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
  const showReport = useShowReport();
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
  const foldersIn = (list: readonly Unit[]) =>
    list.filter((u) => isOf(system, u.kind, "core.folder/1")).map((u) => u.uid);
  // Вложенные папки сервер удаляет вместе с внешней: окно называет их и считает
  const { inner, held, error: heldError } = useFolderDelete(foldersIn(own));
  const innerIds = new Set(inner?.map((f) => f.uid));
  // Содержимое удаляется вместе с родителем, папка — и вместе с любой внешней: второй раз сервер её не найдёт
  const units = own.filter((u) => !picked.has(u.parentId ?? "") && !innerIds.has(u.uid));
  // Отмечены, но не удаляются; у серверов и доменов свои окна. Содержимое отмеченного родителя уйдёт вместе с ним
  const rest = all.filter((u) => !picked.has(u.uid) && !picked.has(u.parentId ?? "") && !innerIds.has(u.uid));
  const skipped = rest.filter((u) => isOf(system, u.kind, "vms.server/1") || isOf(system, u.kind, "core.domain/1"));
  const one = units.length === 1 ? units[0] : undefined;
  const detRules = useGoneDetRules(units);
  const total = units.length + (inner?.length ?? 0);
  const label = one ? `«${one.name}»` : t("delete.count", { n: total });
  const storage = useStorageDelete(one, inner ?? []);
  const edited = drafts.getState().drafts;
  const lost = [...units, ...(inner ?? [])].reduce((sum, u) => sum + (edited[u.uid]?.edits.length ?? 0), 0);

  const hasFiles = (u: Unit) => "keepFiles" in Object(system.kinds.get(u.kind)?.deleteOptions?.["properties"]);
  const optionsOf = (u: Unit) => hasFiles(u) && { options: { keepFiles } };
  const withFiles = units.filter(hasFiles);
  const inBucket =
    withFiles.length > 0 &&
    withFiles.every((u) => system.kinds.get(u.kind)?.["x-archive"]?.address === "bucket" || u.properties["bucket"]);

  /** Удаление кончилось отказом e. Ответ мог потеряться, а сервер — успеть: кого на нём нет, тот удалён, кто есть — нет.
   * О ком сервер не сказал, причина остаётся неизвестной. */
  const settleLost = async (left: Map<string, unknown>, list: readonly Unit[], e: unknown) => {
    if (!isLost(e)) {
      for (const u of list) left.set(u.uid, e);
      return;
    }
    const ids = list.map((u) => u.uid);
    const now = await presentUnits(ids, system.limits.idsMax).catch(() => null);
    for (const id of now?.gone ?? []) left.delete(id);
    for (const u of now?.units ?? []) left.set(u.uid, e);
  };
  /** Удалить list. Ответ — причина по каждому, кого сервер не удалил; undefined — удалён ли он, неизвестно. */
  const send = async (asked: readonly Unit[]): Promise<Map<string, unknown>> => {
    const left = new Map<string, unknown>(asked.map((u) => [u.uid, undefined]));
    let list = asked;
    try {
      // За время отсчёта подпапку могли вынести в плане, а на сервере она ещё внутри
      const holding = await readHolding(client, foldersIn(asked));
      for (const uid of holding) left.set(uid, { code: "FOLDER_LEAVING" });
      list = asked.filter((u) => !holding.has(u.uid));
    } catch (e) {
      for (const u of asked) left.set(u.uid, e);
      return left;
    }
    if (!list.length) return left;
    if (system.can("deleteObjects")) {
      try {
        const { done, failed } = await deleteAll({
          items: list.map((u) => ({ id: u.uid, version: u.version, ...optionsOf(u) })),
        });
        for (const id of done) left.delete(id);
        for (const f of failed) left.set(f.id, f);
      } catch (e) {
        await settleLost(left, list, e);
      }
      return left;
    }
    for (const u of list) {
      try {
        await deleteUnit(u.uid, optionsOf(u) || undefined, ifMatch(u.version));
        left.delete(u.uid);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) left.delete(u.uid);
        else await settleLost(left, [u], e);
      }
    }
    return left;
  };

  const commit = async () => {
    const id = uuid();
    let rules: readonly Rule[] = [...detRules.own, ...detRules.cascade];
    /** left — кого удалить не вышло; list — кого удаляли сейчас. */
    const settle = async (list: readonly Unit[], left: ReadonlyMap<string, unknown>) => {
      const gone = list.filter((u) => !left.has(u.uid));
      const removed = new Map(gone.map((u) => [u.uid, u]));
      // В порядке дерева внешняя папка идёт раньше вложенной
      for (const f of inner ?? []) if (removed.has(f.parentId ?? "")) removed.set(f.uid, f);
      for (const uid of removed.keys()) dropDraft(uid);
      const dropped = await dropDetRules(rules);
      rules = rules.filter((r) => !dropped.has(r.id));
      const { place, go } = nav.getState();
      // Сервер удаляет и всё внутри удалённого. Открыт том, а удалили хранилище — нужно место хранилища
      const known = (uid = "") => removed.get(uid) ?? client.getQueryData(unitQuery(uid).queryKey);
      let opened: Unit | undefined;
      for (let at = known(place.node); at; at = known(at.parentId ?? "")) if (removed.has(at.uid)) opened = at;
      if (opened) {
        // Удалили открытый том — назад к списку томов хранилища, как в старой
        const volume = isOf(system, opened.kind, "vms.volume/1");
        // Срез «Детекторы» — список, камеры в нём нет: возвращаемся туда же, куда ведёт «К списку детекторов»
        const list = listPlaceId();
        const toList = place.slice === "det" && !isOf(system, opened.kind, "vms.subdetector/1") && !removed.has(list);
        // Родителя нет — объект лежал прямо в домене
        const home = (toList ? list || null : opened.parentId) ?? opened.domainId ?? undefined;
        go({ ...nodePlace(place, home), ...(volume && { tab: "arch" }) });
      }
      // Удалили открытый скрипт: его страница — в «Автоматизации»
      if (place.app === "rules" && gone.some((u) => place.option === pageOption({ type: "script", id: u.uid })))
        go(pagePlace({ type: "scripts" }));
      void client.invalidateQueries({ queryKey: ["tree"] });
      void client.invalidateQueries({ queryKey: ["units"] });
    };
    const sayDone = () => {
      const files =
        withFiles.length > 0 &&
        (inBucket
          ? t(keepFiles ? "delete.objects.kept" : "delete.objects.gone")
          : t(keepFiles ? "delete.files.kept" : "delete.files.gone"));
      // Как в старой: «Том удалён. Консоль оставила файлы записей.»
      const done = storage?.done ?? t("delete.done", { label });
      toast(files ? `${done}. ${files}` : done);
    };
    /** Кого не удалили: отчёт, как у операции. И для одного объекта — уведомление гаснет раньше, чем причину прочтут. */
    const report = (left: ReadonlyMap<string, unknown>) => {
      const rows = units.map(({ uid, name }): JobRow => ({
        uid,
        name,
        step: t("delete.action"),
        own: left.has(uid) ? { state: "fail", error: left.get(uid) } : { state: "ok" },
      }));
      const repeat = async () => {
        if (queue.getState().job?.busy) return;
        updateJob(id, (now) => ({ ...now, busy: "delete" }));
        try {
          // Версии — свежие: причину человек прочёл и решил удалить объект таким, какой он сейчас
          const now = await presentUnits([...left.keys()], system.limits.idsMax);
          const fresh = new Map(now.units.map((u) => [u.uid, u]));
          const again = units.filter((u) => left.has(u.uid)).map((u) => fresh.get(u.uid) ?? u);
          const still = now.units.length ? await send(now.units) : new Map<string, unknown>();
          // О ком сервер и теперь не сказал, тот не удалён, а неизвестен
          const known = new Set([...now.gone, ...now.units.map((u) => u.uid)]);
          for (const id of left.keys()) if (!known.has(id)) still.set(id, undefined);
          await settle(again, still);
          const isShown = queue.getState().job?.operation.id === id;
          if (still.size) report(still);
          else {
            if (isShown) dismiss();
            sayDone();
          }
        } catch (e) {
          toast(problemText(e));
        } finally {
          updateJob(id, (now) => ({ ...now, busy: undefined }));
        }
      };
      const [first] = left.values();
      updateJob(id, (now) => ({ ...now, busy: undefined }));
      showReport(
        {
          kind: "delete",
          // Итог отчёта считает строки, а вложенных папок в них нет
          title: one ? label : t("delete.count", { n: units.length }),
          operation: { ...NO_OPERATION, id },
          rows,
          repeat,
        },
        t("delete.failed", { n: left.size, reason: problemText(first) }),
      );
    };
    const left = await send(units);
    await settle(units, left);
    if (left.size) report(left);
    else sayDone();
  };

  // Правила удалённых детекторов (прототип 153): сервер убрал из них match.detector — консоль удаляет их следом.
  // Детектор остался (удаление не прошло) — правило тоже
  // Ответ — id правил, которых больше нет
  const dropDetRules = async (list: readonly Rule[]): Promise<ReadonlySet<string>> => {
    if (!list.length || !system.can("getRule") || !system.can("deleteObjects")) return new Set();
    const gone = await Promise.all(
      list.map((r) =>
        getUnit(String(r.triggers[0]?.match.detector)).then(
          () => null,
          (e: unknown) => (e instanceof ApiError && e.status === 404 ? r.id : null),
        ),
      ),
    );
    const ids = gone.filter((id) => id !== null);
    let dropped = new Set<string>();
    try {
      const n = await dropGoneRules(ids);
      if (n) toast(t("delete.detRulesGone", { n }));
      dropped = new Set(ids);
    } catch (e) {
      toast(problemText(e));
    }
    void client.invalidateQueries({ queryKey: ["rules"] });
    return dropped;
  };

  const failed = read.error ?? heldError;
  if (failed) {
    return (
      <Confirm title={t("delete.title")} action={t("common.close")} onConfirm={onClose} onClose={onClose}>
        {problemText(failed)}
      </Confirm>
    );
  }
  if (!read.data || !inner || !held) return null;
  if (held.length) {
    return (
      <Dialog
        cross={false}
        title={t("delete.folder.applyFirst.title")}
        onEnter={onClose}
        onClose={onClose}
        foot={
          <Button primary onClick={onClose}>
            {t("common.close")}
          </Button>
        }
      >
        <p>{t("delete.folder.applyFirst", { names: held.map((f) => `«${f.name}»`).join(", "), n: held.length })}</p>
        <p>{t("delete.folder.applyFirst.how")}</p>
      </Dialog>
    );
  }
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
      count={total}
      {...(words && { countText: words.count })}
      onClose={onClose}
      onConfirm={() => {
        // Галочки больше не нужны: с ними щелчок по домену отметил бы весь домен
        clearSelection();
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
          inner={inner}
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
