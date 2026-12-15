import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { OperationItemRequest, ProblemError, Unit } from "../api/gen/contract.schemas";
import {
  edit,
  inPlan,
  plannedDraft,
  pointerPath,
  samePath,
  withValue,
  type BlockRef,
  type Draft,
  type Edit,
  type Path,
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
  /** Шаг ещё не в плане; was — шаги плана, которые он заменит */
  held?: { was: readonly DraftStep[] };
}
/** Обратный запрос шага, который не вошёл в операцию. */
export type Undo = () => Promise<void>;
interface Drafts {
  drafts: Readonly<Record<string, Draft>>;
  /** Отказы проверки по объектам; правка поля снимает его отказ */
  errors: Readonly<Record<string, readonly ProblemError[]>>;
  /** Шаги своих страниц по uid объекта страницы */
  steps: Readonly<Record<string, readonly DraftStep[]>>;
}
/** Один черновик на вкладку браузера: правки всех объектов ждут «Применить». */
export const drafts = createStore<Drafts>(() => ({ drafts: {}, errors: {}, steps: {} }));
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
      (d, { path, value }) => edit(d ?? undefined, base, path, value),
      kept.length ? { base, edits: kept } : null,
    );
    return {
      drafts: draft ? { ...s.drafts, [unit.uid]: draft } : without(s.drafts, unit.uid),
      errors: without(s.errors, unit.uid),
    };
  });
}
/** Снять из плана правки объекта; правки, которые ждут в блоках, остаются. */
export function dropPlanned(uid: string, paths?: readonly Path[]) {
  drafts.setState((s) => {
    const was = s.drafts[uid];
    if (!was) return s;
    const edits = was.edits.flatMap((e): Edit[] => {
      if (paths && !paths.some((p) => samePath(p, e.path))) return [e];
      return e.held ? [{ ...e, held: {} }] : [];
    });
    const errors = paths ? s.errors : without(s.errors, uid);
    return { drafts: edits.length ? { ...s.drafts, [uid]: { ...was, edits } } : without(s.drafts, uid), errors };
  });
}
/** Правки этих мест применены: то, что ждёт в блоках, дальше считается от нового значения. */
export function settlePaths(uid: string, paths: readonly Path[]) {
  const was = drafts.getState().drafts[uid];
  if (!was) return;
  const base = was.edits
    .filter((e) => paths.some((p) => samePath(p, e.path)))
    .flatMap(inPlan)
    .reduce((u, e) => withValue(u, e.path, e.value), was.base);
  dropPlanned(uid, paths);
  drafts.setState((s) => {
    const left = s.drafts[uid];
    return left ? { drafts: { ...s.drafts, [uid]: { ...left, base } } } : s;
  });
}
/** Черновики без того, что ждёт в блоках. */
export function plannedDrafts(all: Drafts["drafts"]): Record<string, Draft> {
  return Object.fromEntries(
    Object.entries(all).flatMap(([uid, draft]) => {
      const planned = plannedDraft(draft);
      return planned ? [[uid, planned] as const] : [];
    }),
  );
}
/** Шаги плана без тех, что ждут в блоках. */
export const plannedSteps = (steps: readonly DraftStep[]): DraftStep[] =>
  steps.flatMap((s) => (s.held ? s.held.was : [s]));
/** Сбросить правки объекта; шаги его страницы остаются. */
export function dropEdits(uid: string) {
  drafts.setState((s) => ({ drafts: without(s.drafts, uid), errors: without(s.errors, uid) }));
}
/** Снять правки этих полей; остальные ждут дальше. */
export function dropPaths(uid: string, paths: readonly Path[]) {
  const was = drafts.getState().drafts[uid];
  const edits = was?.edits.filter((e) => !paths.some((p) => samePath(p, e.path))) ?? [];
  if (!was || !edits.length) dropEdits(uid);
  else drafts.setState((s) => ({ drafts: { ...s.drafts, [uid]: { ...was, edits } } }));
}
/** «Оставить моё»: правка теперь — против того, что на сервере. */
export function keepMine(uid: string, path: Path, server: unknown) {
  drafts.setState((s) => {
    const was = s.drafts[uid];
    return was ? { drafts: { ...s.drafts, [uid]: { ...was, base: withValue(was.base, path, server) } } } : s;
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
export function addSteps(owner: string, steps: readonly DraftStep[], was: readonly DraftStep[] = []) {
  const { at } = working.getState();
  const own = at ? steps.map((s, i) => ({ ...s, block: at, held: { was: i ? [] : was } })) : steps;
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
