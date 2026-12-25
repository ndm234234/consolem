import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { OperationItemRequest, ProblemError, Unit } from "../api/gen/contract.schemas";
import {
  edit,
  pointerPath,
  sameAt,
  samePath,
  stored,
  valueAt,
  withValue,
  type Accepted,
  type BlockRef,
  type Draft,
  type Edit,
  type Path,
  type PlanRow,
} from "./draft";
import { working } from "./working";

/** Шаг, который своя страница подсистемы положила в черновик своего объекта (api/SETUP-UI.md, шаг 2). */
export interface DraftStep {
  /** uid объекта страницы */
  owner: string;
  step: number;
  /** operationId вызова */
  op: string;
  item: OperationItemRequest;
  /** Версия объекта шага в момент вызова */
  version?: string;
  /** Страница, на которой шаг завели у чужого объекта (правило камеры из таблицы хранилища): её план и подвал тоже
   * показывают шаг, «Сбросить» страницы его снимает */
  page?: string;
  /** Строка плана: что делает шаг и что станет */
  label: string;
  result: string;
  /** Что было; нет — новое */
  was?: string;
  /** Отдельным запросом до операции: в параметрах секрет, операция их не хранит, или у контракта для этого свой запрос */
  alone?: boolean;
  /** «Отменить» операции шаг не вернёт: команда, у которой нет обратной */
  noUndo?: true;
  /** У шага alone свой запрос вместо команды объекта: правило детектора идёт к /rules (прототип 153). Ответ — как
   * вернуть, что сделал запрос: «Отменить» операции зовёт его после отката операции */
  send?: () => Promise<Undo | undefined>;
  /** Шаг alone с send — не до операции, а после неё, в той же очереди, и только когда она прошла целиком; не прошла —
   * шаг не начинается и ждёт в черновике (правило детектора, старая 68cef2e5). Операции нет — идёт как alone */
  late?: true;
  /** Шаг держится на правке своего объекта в той же операции (правило записи к режиму «По движению»): шаг прошёл, а
   * правка — нет, и это не «принято, применится» — зовётся с id правил, которые шаг создал (старая camRecRulesDrop) */
  ifEditFails?: (created: readonly string[]) => Promise<void>;
  /** Блок карточки, в котором шаг завели */
  block?: BlockRef;
}
/** Обратный запрос шага, который не вошёл в операцию. */
export type Undo = () => Promise<void>;
interface Drafts {
  drafts: Readonly<Record<string, Draft>>;
  /** Отказы проверки по объектам; правка поля снимает его отказ */
  errors: Readonly<Record<string, readonly ProblemError[]>>;
  /** Шаги своих страниц по uid объекта страницы */
  steps: Readonly<Record<string, readonly DraftStep[]>>;
  /** Поля, чьи правки сейчас применяют: запись на каждую отправку объекта */
  sending: readonly Sent[];
  /** Правки, которые сервер принял и применит позже, по объектам. Живут и без черновика: сбросом их не отменить */
  accepted: Readonly<Record<string, readonly Accepted[]>>;
}
interface Sent {
  uid: string;
  paths: readonly Path[];
}
/** Один черновик на вкладку браузера: правки всех объектов ждут «Применить». */
export const drafts = createStore<Drafts>(() => ({ drafts: {}, errors: {}, steps: {}, sending: [], accepted: {} }));
/** Человек вышел: ни правок, ни принятого сервером во вкладке не остаётся. */
export const dropDrafts = () => drafts.setState({ drafts: {}, errors: {}, steps: {}, sending: [], accepted: {} });
export const useDrafts = <T>(pick: (s: Drafts) => T): T => useStore(drafts, pick);

const without = <T>(all: Readonly<Record<string, T>>, uid: string) =>
  Object.fromEntries(Object.entries(all).filter(([id]) => id !== uid));

/** Правка поля. follows — правка вслед за другим объектом: её строка в плане его карточки. */
export function editUnit(unit: Unit, path: Path, value: unknown, follows?: string) {
  drafts.setState((s) => {
    const was = s.drafts[unit.uid];
    const draft = edit(
      was ?? (follows === undefined ? undefined : { base: unit, edits: [], follows }),
      unit,
      path,
      value,
      working.getState().at,
      isSending(s.sending, unit.uid, path) || isAccepted(s.accepted, unit.uid, path),
    );
    const left = (s.errors[unit.uid] ?? []).filter((e) => !covers(e, path));
    return {
      drafts: draft ? { ...s.drafts, [unit.uid]: draft } : without(s.drafts, unit.uid),
      errors: { ...s.errors, [unit.uid]: left },
    };
  });
}
/** Все правки свойств сразу: своя страница подсистемы присылает черновик целиком. */
export function replaceProperties(unit: Unit, edits: readonly Edit[]) {
  drafts.setState((s) => {
    const was = s.drafts[unit.uid];
    const base = was?.base ?? unit;
    const kept = was?.edits.filter((e) => e.path[0] !== "properties") ?? [];
    const draft = edits.reduce<Draft | null>(
      (d, { path, value }) =>
        edit(
          d ?? undefined,
          base,
          path,
          value,
          null,
          isSending(s.sending, unit.uid, path) || isAccepted(s.accepted, unit.uid, path),
        ),
      kept.length ? { base, edits: kept } : null,
    );
    return {
      drafts: draft ? { ...s.drafts, [unit.uid]: draft } : without(s.drafts, unit.uid),
      errors: without(s.errors, unit.uid),
    };
  });
}
/** Сбросить правки объекта; шаги его страницы остаются. */
export function dropEdits(uid: string) {
  drafts.setState((s) => ({ drafts: without(s.drafts, uid), errors: without(s.errors, uid) }));
}
/** Снять правки этих полей; остальные ждут дальше. */
export function dropPaths(uid: string, paths: readonly Path[]) {
  const { drafts: all, accepted } = drafts.getState();
  const was = all[uid];
  const left = was && withoutEdits(was, accepted[uid], (e) => paths.some((p) => samePath(p, e.path)));
  if (!left) dropEdits(uid);
  else drafts.setState((s) => ({ drafts: { ...s.drafts, [uid]: left } }));
}
/** Строки применены: их правок больше нет. Поле успели изменить ещё раз — новая правка ждёт, уже против применённого. */
export function dropApplied(uid: string, rows: readonly PlanRow[]) {
  forgetAccepted(
    uid,
    rows.map((r) => r.path),
  );
  const edits = drafts.getState().drafts[uid]?.edits ?? [];
  const isNewer = ({ path, to }: PlanRow) => edits.some((e) => samePath(e.path, path) && !sameAt(path, e.value, to));
  for (const { path, to } of rows.filter(isNewer)) keepMine(uid, path, to);
  dropPaths(
    uid,
    rows.filter((r) => !isNewer(r)).map((r) => r.path),
  );
}
/** План начали применять: до ответа (его и зовут в конце) возврат поля к прежнему значению — тоже правка.
 * План не применился — такой возврат снова не правка; применится позже (acceptLater) — остаётся. */
export function startSending(uid: string, rows: readonly PlanRow[]): () => void {
  const own: Sent = { uid, paths: rows.map((r) => r.path) };
  drafts.setState((s) => ({ sending: [...s.sending, own] }));
  return () => {
    if (!drafts.getState().sending.includes(own)) return;
    drafts.setState((s) => ({ sending: s.sending.filter((x) => x !== own) }));
    const { drafts: all, sending, accepted } = drafts.getState();
    const was = all[uid];
    const back = own.paths.filter(
      (path) =>
        !isSending(sending, uid, path) &&
        !isAccepted(accepted, uid, path) &&
        was?.edits.some((e) => samePath(e.path, path) && sameAt(path, valueAt(was.base, path), e.value)),
    );
    if (back.length) dropPaths(uid, back);
  };
}
/** Правки этих объектов сейчас применяют: их план считать рано. */
export const anySending = (sending: readonly Sent[], uids: readonly string[]) =>
  sending.some((x) => uids.includes(x.uid));
const isSending = (sending: readonly Sent[], uid: string, path: Path) =>
  sending.some((x) => x.uid === uid && x.paths.some((p) => samePath(p, path)));
const isAccepted = (accepted: Drafts["accepted"], uid: string, path: Path) =>
  accepted[uid]?.some((a) => samePath(a.path, path)) === true;
/** Пометка объекта: draft — есть что применить; accepted — сервер всё принял и применит позже, делать нечего. */
export function markOf({ drafts: all, steps, accepted }: Drafts, uid: string): "draft" | "accepted" | null {
  if (steps[uid]?.length || all[uid]?.edits.some((e) => !isTaken(accepted[uid], e))) return "draft";
  return accepted[uid]?.some((a) => !a.unread) ? "accepted" : null;
}
/** Последняя принятая правка поля. Итог не прочитался — применит ли её сервер, неизвестно: такая не в счёт. */
function takenAt(accepted: readonly Accepted[] = [], path: Path): Accepted | null {
  const last = accepted.findLast((a) => samePath(a.path, path));
  return last && !last.unread ? last : null;
}
/** Правку сервер уже принял и применит сам: применять её ещё раз не нужно. */
export function isTaken(accepted: readonly Accepted[] | undefined, { path, value }: Edit): boolean {
  const last = takenAt(accepted, path);
  return last !== null && sameAt(path, last.to, value);
}
/** Черновики без принятых правок: что ещё применять. Принятое — в base: новые правки идут поверх него. */
export const openDrafts = ({ drafts: all, accepted }: Pick<Drafts, "drafts" | "accepted">): Drafts["drafts"] =>
  Object.fromEntries(
    Object.entries(all).flatMap(([uid, draft]) => {
      const taken = draft.edits.filter((e) => isTaken(accepted[uid], e));
      if (!taken.length) return [[uid, draft] as const];
      const edits = draft.edits.filter((e) => !taken.includes(e));
      const base = taken.reduce((u, e) => withValue(u, e.path, e.value), draft.base);
      return edits.length ? [[uid, { ...draft, base, edits }] as const] : [];
    }),
  );
/** Черновик без правок, которые убрали. Под убранной была принятая — поле снова показывает её: сервер её применит. */
export function withoutEdits(draft: Draft, accepted: readonly Accepted[] | undefined, gone: (e: Edit) => boolean) {
  const edits = draft.edits.flatMap((e): Edit[] => {
    if (!gone(e) || isTaken(accepted, e)) return [e];
    const last = takenAt(accepted, e.path);
    return last ? [{ path: e.path, value: last.to }] : [];
  });
  return edits.length ? { ...draft, edits } : null;
}
/** Сервер принял строки и применит их позже. unit — объект до отправки; unread — итог не прочитался. */
export function acceptLater(unit: Unit, rows: readonly PlanRow[], unread = false) {
  const { uid, version, kind } = unit;
  const fresh = rows
    .map(({ path, to }): Accepted => ({
      path,
      from: valueAt(unit, path),
      to,
      version,
      kind,
      ...(unread && { unread }),
    }))
    // Возврат к тому, что на сервере сейчас: ждать нечего
    .filter(({ path, from, to }) => !sameAt(path, from, to));
  if (!fresh.length) return;
  // Прежняя принятая правка того же поля ждёт дальше: сервер применит её раньше новой
  const isRepeat = (a: Accepted) => fresh.some((f) => samePath(f.path, a.path) && sameAt(a.path, f.to, a.to));
  drafts.setState((s) => ({
    accepted: { ...s.accepted, [uid]: [...(s.accepted[uid] ?? []).filter((a) => !isRepeat(a)), ...fresh] },
  }));
}
/** Принятые правки этих полей (без paths — всего объекта) больше не ждут. */
export function forgetAccepted(uid: string, paths?: readonly Path[]) {
  const was = drafts.getState().accepted[uid];
  if (!was) return;
  const left = paths ? was.filter((a) => !paths.some((p) => samePath(p, a.path))) : [];
  drafts.setState((s) => ({ accepted: left.length ? { ...s.accepted, [uid]: left } : without(s.accepted, uid) }));
}
/** Объекта больше нет: принятого ждать нечего, и само оно новой правкой не становится. */
export function forgetGone(uid: string) {
  const { [uid]: open } = openDrafts(drafts.getState());
  drafts.setState((s) => ({ drafts: open ? { ...s.drafts, [uid]: open } : without(s.drafts, uid) }));
  forgetAccepted(uid);
}
/** Пришёл свежий объект: принятые правки, которые сервер применил, больше не ждут. Сама правка уходит из плана, а
 * новая правка того же поля стоит против применённого. true — у объекта больше ничего не ждёт. */
export function settleAccepted(unit: Unit): boolean {
  const { uid } = unit;
  const { accepted, drafts: all } = drafts.getState();
  const own = accepted[uid];
  if (!own) return false;
  for (const { path, from, to, version } of own) {
    const now = valueAt(unit, path);
    // Секрет сервер не отдаёт ни до, ни после: что его сменили, видно только по версии
    const [top, key = ""] = path;
    const hidden = top === "properties" && unit.secrets?.[key] !== undefined && unit.version !== version;
    if (sameAt(path, now, from) && !hidden) continue;
    forgetAccepted(uid, [path]);
    const edit = all[uid]?.edits.find((e) => samePath(e.path, path));
    if (!edit) continue;
    if (!sameAt(path, edit.value, to)) keepMine(uid, path, to);
    // Там третье значение — его записал другой: решает человек
    else if (hidden || sameAt(path, now, stored(to))) dropPaths(uid, [path]);
  }
  return !drafts.getState().accepted[uid];
}
/** «Оставить моё»: правка теперь — против того, что на сервере. */
export function keepMine(uid: string, path: Path, server: unknown) {
  drafts.setState((s) => {
    const was = s.drafts[uid];
    return was ? { drafts: { ...s.drafts, [uid]: { ...was, base: withValue(was.base, path, stored(server)) } } } : s;
  });
}
/** Куда объект привязан до правки и с ней: родитель, хранилище записи (и дополнительные), сервер. */
function placesOf({ base, edits }: Draft): unknown[] {
  const now = edits.reduce<Unit>((u, e) => withValue(u, e.path, e.value), base);
  return [base, now].flatMap(({ parentId, properties: { archiveId, serverId, extraArchives } }) => [
    parentId,
    archiveId,
    serverId,
    ...(Array.isArray(extraArchives) ? extraArchives.map((x: unknown) => isPlace(x) && x.archiveId) : []),
  ]);
}
const isPlace = (x: unknown): x is { archiveId: unknown } => typeof x === "object" && x !== null && "archiveId" in x;
/** Правки карточки: её объекта и того, что внутри него; у хранилища и сервера — и их камер; правки вслед за ней. */
export function cardUids(all: Drafts["drafts"], uid: string): string[] {
  const own = new Set(uid in all ? [uid] : []);
  const add = (of: string) => {
    for (const draft of Object.values(all)) {
      const { base } = draft;
      // Камера, которую правка ставит писать сюда или уводит отсюда, — тоже правка этой карточки, как в старой
      if (own.has(base.uid) || !placesOf(draft).includes(of)) continue;
      own.add(base.uid);
      add(base.uid);
    }
  };
  add(uid);
  for (const { base, follows } of Object.values(all)) if (follows === uid) own.add(base.uid);
  return [...own];
}
export function addSteps(owner: string, steps: readonly DraftStep[]) {
  const { at } = working.getState();
  const own = at ? steps.map((s) => ({ ...s, block: at })) : steps;
  drafts.setState((s) => ({ steps: { ...s.steps, [owner]: [...(s.steps[owner] ?? []), ...own] } }));
}
/** Изменить шаг, который ещё не применён. */
export function replaceStep(was: DraftStep, now: DraftStep) {
  drafts.setState((s) => ({
    steps: { ...s.steps, [was.owner]: (s.steps[was.owner] ?? []).map((x) => (x === was ? now : x)) },
  }));
}
/** Шаги страницы uid: её объекта и те, что завели на ней у других (page). */
export function pageSteps(all: Drafts["steps"], uid: string): DraftStep[] {
  const others = Object.entries(all).flatMap(([owner, steps]) => (owner === uid ? [] : steps));
  return [...(all[uid] ?? []), ...others.filter((s) => s.page === uid)];
}
export function dropSteps(done: readonly DraftStep[]) {
  drafts.setState((s) => ({
    steps: Object.fromEntries(
      Object.entries(s.steps)
        .map(([owner, steps]) => [owner, steps.filter((x) => !done.includes(x))] as const)
        .filter(([, steps]) => steps.length),
    ),
  }));
}
/** Сбросить черновик объекта. */
export function dropDraft(uid: string) {
  dropEdits(uid);
  drafts.setState((s) => ({ steps: without(s.steps, uid) }));
}
export function setErrors(uid: string, errors: readonly ProblemError[]) {
  drafts.setState((s) => ({ errors: { ...s.errors, [uid]: errors } }));
}

/** Отказ относится к этому полю или лежит внутри него. */
export function covers(error: ProblemError, path: Path): boolean {
  const at = pointerPath(error.field ?? "");
  return at.length > 0 && path.every((key, i) => at[i] === key);
}
