import { useQueryClient } from "@tanstack/react-query";
import { createAction } from "../../core/api/action";
import { deleteObjects, updateRules } from "../../core/api/gen/contract";
import type {
  ObjectsDeleteRequest,
  ObjectsDeleteResult,
  Rule,
  RulesUpdateRequest,
  RulesUpdateRequestItemsItemSet,
  RulesUpdateResult,
} from "../../core/api/gen/contract.schemas";
import { scheduleDelete } from "../../core/deletion/deletion";
import { dropEdits } from "../../core/draft/drafts";
import { packageKinds } from "../../core/kinds/packages";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { nav } from "../../core/nav/nav";
import { flowOf, readNamedRules, rulesQuery, undoNote } from "../../core/rules";
import { toast } from "../../ui/toasts";
import { useTill } from "./idle";
import { kindsWith } from "./catalog";
import { isScenario, modeOf, modeSet, type RuleMode } from "./model";
import { useAct } from "./queries";
import { pagePlace, parsePage } from "../../core/nav/rulesPage";
import { clearMarks } from "./view";
import { PROFILE } from "./work/objects";

const update = createAction<RulesUpdateRequest, RulesUpdateResult>((body) => updateRules(body));
const remove = createAction<ObjectsDeleteRequest, ObjectsDeleteResult>((body) => deleteObjects(body));

type Sets = readonly { id: string; set: RulesUpdateRequestItemsItemSet }[];

/** Действия над правилами: состояние, приглушение, удаление. Состояние можно отменить. */
export function useRuleActions() {
  const t = useT();
  const client = useQueryClient();
  const act = useAct();
  const problemText = useProblemText();
  const till = useTill();
  const system = useSystem();

  // Версии — из кэша: они свежие и сразу после прошлой записи
  const known = () => client.getQueryData<Rule[]>(rulesQuery.queryKey) ?? [];
  const write = async (sets: Sets, undo = false) => {
    const notes = undo ? await Promise.all(sets.map(({ id }) => undoNote(id))) : [];
    const rules = known();
    const items = sets.flatMap(({ id, set }, i) => {
      const r = rules.find((x) => x.id === id);
      const note = notes[i];
      const historyNote = note && { ...note, params: { ...note.params, state: true } };
      return r ? [{ ruleId: id, version: r.version, set, ...(historyNote && { historyNote }) }] : [];
    });
    const res = await act(["rules"], () => update({ items }));
    if (!res) return null;
    const failed = res.value.failed[0];
    if (failed)
      toast(t("rules.updateFailed", { n: res.value.failed.length, reason: problemText({ code: failed.code }) }));
    return res.value;
  };

  const setMode = async (ids: readonly string[], mode: RuleMode) => {
    const before: Sets = known()
      .filter((r) => ids.includes(r.id))
      .map((r) => ({ id: r.id, set: modeSet(modeOf(r)) }));
    const done = await write(ids.map((id) => ({ id, set: modeSet(mode) })));
    if (!done?.done.length) return;
    const changed = before.filter((b) => done.done.some((r) => r.id === b.id));
    toast(t("rules.stateDone", { n: changed.length, mode: t(`rules.mode.${mode}`) }), {
      label: t("common.undo"),
      run: () => void back(changed, true),
    });
  };

  /** Приглушить до времени или снять приглушение; можно отменить */
  const setMute = async (ids: readonly string[], to: { until: string; reason: string } | null) => {
    const before: Sets = known()
      .filter((r) => ids.includes(r.id))
      .map((r) => ({ id: r.id, set: { mute: r.mute && { until: r.mute.until, reason: r.mute.reason } } }));
    const done = (await write(ids.map((id) => ({ id, set: { mute: to } }))))?.done ?? [];
    const [first] = done;
    if (!first) return;
    const name = readNamedRules(client, system).find((r) => r.id === first.id)?.name ?? first.name;
    const what = { n: done.length, name };
    toast(to ? t("rules.muted", { ...what, till: till(to.until) }) : t("rules.unmuted", what), {
      label: t("common.undo"),
      run: () => void back(before.filter((b) => done.some((r) => r.id === b.id))),
    });
  };
  const back = async (sets: Sets, undo = false) => {
    if ((await write(sets, undo))?.done.length) toast(t("rules.undone"));
  };
  const mute = (ids: readonly string[], until: string, reason: string) => setMute(ids, { until, reason });
  const unmute = (ids: readonly string[]) => setMute(ids, null);
  /** Отменить создание: правила ещё никто не видел */
  const undoCreate = async (id: string) => {
    if (await commitDelete([id])) toast(t("rules.undone"));
  };

  /**
   * Что удалить: правила, объекты сценариев и заданий, пакеты. Сценарий — и то, и другое. Объект — раньше: правило, на
   * которое он ссылается, сервер не отдаст. Ход общий с другим сценарием — правило остаётся ему.
   */
  const doomed = async (ids: readonly string[]) => {
    const rules = known().filter((r) => ids.includes(r.id));
    const own = [
      ...(kindsWith(system.kinds, Object.values(PROFILE)) ?? []),
      ...packageKinds(system).map((k) => k.kind),
    ];
    const needed = rules.length < ids.length || rules.some(isScenario);
    const units =
      needed && own.length && system.can("listUnits") ? await client.query(unitsQuery({ kind: own.join(",") })) : [];
    const named = units.filter((u) => ids.includes(u.uid));
    // Объект назвали сами — второй сценарий с тем же ходом не трогать
    const byFlow = ids.flatMap((id) =>
      named.some((u) => flowOf(u) === id) ? [] : (units.find((u) => flowOf(u) === id) ?? []),
    );
    const gone = [...new Set([...named, ...byFlow])];
    const left = rules.filter((r) => !units.some((u) => flowOf(u) === r.id && !gone.includes(u)));
    return [
      ...gone.map(({ uid, version }) => ({ id: uid, version })),
      ...left.map(({ id, version }) => ({ id, version })),
    ];
  };
  const commitDelete = async (ids: readonly string[], label?: string): Promise<boolean> => {
    const { selectMax } = system.limits;
    const res = await act(["rules", "schedules", "modes", "units", "ref"], async () => {
      const items = await doomed(ids);
      const all: ObjectsDeleteResult = { done: [], failed: [] };
      // За раз сервер берёт не больше предела; объекты сценариев стоят раньше правил
      for (let i = 0; i < items.length; i += selectMax) {
        const part = await remove({ items: items.slice(i, i + selectMax) });
        all.done.push(...part.done);
        all.failed.push(...part.failed);
      }
      return all;
    });
    if (!res) return false;
    const { done, failed } = res.value;
    done.forEach(dropEdits);
    if (failed[0]) toast(t("delete.failed", { n: failed.length, reason: problemText({ code: failed[0].code }) }));
    else if (label !== undefined) toast(t("delete.done", { label }));
    const { place, go } = nav.getState();
    const page = parsePage(place.option);
    if (place.app === "rules" && "id" in page && done.includes(page.id))
      go(pagePlace({ type: page.type === "task" ? "tasks" : "overview" }));
    return done.length > 0;
  };
  const deleteLater = (ids: readonly string[], label: string) => {
    clearMarks();
    scheduleDelete(ids, label, () => void commitDelete(ids, label));
  };

  return { setMode, mute, unmute, undoCreate, deleteLater };
}
