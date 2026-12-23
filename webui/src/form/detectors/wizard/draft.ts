import type { RuleCreate } from "../../../core/api/gen/contract.schemas";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { isRecord } from "../../../core/draft/draft";
import { leaveGuards } from "../../../core/draft/leave";
import { onUser, readPersonal, writePersonal } from "../../../core/personal";
import type { Values } from "../family";
import type { Picked } from "./facets";
import { groupOf, isAlarm, type GroupId } from "./groups";
import { bareRule, needsWeb } from "./ownRule";
import type { Choice } from "./plan";
import { useQueueFree } from "../../useQueueFree";

export const STEPS = ["what", "cams", "setup", "rule", "end"] as const;
export type StepId = (typeof STEPS)[number];

/** Камера, с которой открыли мастер. */
interface CameraRef {
  uid: string;
  name: string;
}
/** С чего начинает мастер, который открыли из списка детекторов. */
export interface Start {
  /** Папка списка: uid или «Без папки» домена; "" — вся система */
  folder: string;
  /** Вид, выбранный в дереве; null — обычный */
  choice: Choice | null;
}
/** Условия и действия, настроенные подробно. */
export type OwnRule = Pick<RuleCreate, "conditions" | "condLogic" | "steps" | "logOnly">;
export interface RuleChoice {
  mode: "record" | "alarm" | "custom" | "add" | "none";
  /** Сколько минут записывать; null — пока идёт событие */
  minutes: number | null;
  /** Архив записи; нет — как у камеры */
  archive?: string;
  /** Настроено подробно */
  own?: OwnRule | undefined;
  /** Правило настраивают подробно */
  detailed?: boolean;
  /** Правило, в которое добавить камеры */
  pick: string | null;
  /** Правило менял человек: смена вида его не трогает */
  touched?: boolean;
  /** Правило из браузера: адреса, заголовков и текста веб-запроса в нём нет, их надо ввести снова */
  lost?: boolean;
}
/** Зоны одного будущего детектора. */
export interface Drawn {
  values: Values;
  /** Имя камеры, с которой скопированы */
  from?: string;
}
export interface WizardDraft {
  /** null — камеры выбирают в мастере */
  camera: CameraRef | null;
  step: StepId;
  /** Что создать: ключ вида */
  choice: string | null;
  /** Группа видов на шаге «Что создать»; "" — все виды */
  group?: GroupId | "";
  cameras: string[];
  /** Отбор камер */
  facets?: Picked;
  /** Откуда начали: папка списка и ключ вида. Их выбрала консоль, а не человек */
  start?: { folder: string; choice: string };
  /** Настройки вида, общие для всех камер. ruleParams — тронутые поля правила ONVIF Profile M */
  values: Values;
  /** Поток камеры по номеру: 0 — первый; у встроенного вида не нужен */
  stream?: number;
  /** Создать ещё один, если такой детектор уже есть */
  again?: boolean;
  /** Повтор выключил человек: смена потока не включает его */
  againOff?: boolean;
  zones: Readonly<Record<string, Drawn>>;
  /** Камера на шаге «Настройка» */
  at?: string;
  rule: RuleChoice;
  /** События для правил по ключу вида: отмеченные флажками; нет — главное событие вида */
  events?: Readonly<Record<string, readonly string[]>>;
  /** С новым правилом что-то не так: «Далее» ждёт */
  ruleBroken?: boolean;
  enabled: boolean;
}
interface State {
  draft: WizardDraft | null;
  open: boolean;
  /** Просят начать заново, а черновик есть: ждём ответа человека */
  asked: { camera: CameraRef | null; start?: Start | undefined } | null;
  /** Только что свернули: строка внизу моргает */
  flash?: boolean;
  /** Отказ проверки сервером по полю свойств вида: поле → текст. В черновик не входит */
  errors?: Readonly<Record<string, string>>;
}

const KEY = "cfg.detWizard";
function saved(): WizardDraft | null {
  const x = readPersonal(KEY);
  // Запись другого вида: мастер начинают заново
  if (!isRecord(x) || !Array.isArray(x["cameras"]) || !isRecord(x["values"])) return null;
  const draft = x as unknown as WizardDraft;
  // Мимо шага «Правило» не пройти: веб-запрос ждёт адреса
  return draft.step === "end" && needsWeb(draft.rule) ? { ...draft, step: "rule" } : draft;
}
const start = (): State => ({ draft: saved(), open: false, asked: null });
/** Черновик живёт во вкладке: переживает закрытие окна и перезагрузку, на сервер до «Создать» не уходит ничего. */
export const wizard = createStore<State>(start);
onUser(() => {
  wizard.setState(start(), true);
});
wizard.subscribe(({ draft }, was) => {
  if (draft !== was.draft)
    writePersonal(KEY, draft && hasWork(draft) ? { ...draft, rule: bareRule(draft.rule) } : null);
});
// Закроют вкладку или выйдут — начатое пропадёт
leaveGuards.add(() => {
  const { draft } = wizard.getState();
  return draft !== null && hasWork(draft);
});
export const useWizard = <T>(pick: (s: State) => T): T => useStore(wizard, pick);

// «Движение», как MotionDetection в Axxon One; вида нет у сервера — выбора нет
const USUAL = "s:motion";
const keyOf = (start?: Start) => start?.choice?.key ?? USUAL;

function fresh(camera: CameraRef | null, start?: Start): WizardDraft {
  const { folder = "", choice } = start ?? {};
  const rule: RuleChoice = { mode: "record", minutes: 10, pick: null };
  return {
    camera,
    step: "what",
    choice: camera ? null : keyOf(start),
    // Вид из списка стоит на виду, а не ниже края окна
    ...(choice && { group: groupOf(choice) }),
    cameras: camera ? [camera.uid] : [],
    ...(folder && { facets: { folder } }),
    ...(!camera && { start: { folder, choice: keyOf(start) } }),
    values: {},
    zones: {},
    rule: choice ? ruleFor(rule, choice) : rule,
    enabled: true,
  };
}
/** Действие правила по виду детектора, пока правило — то, что предложила консоль: тревожный вид — с тревогой. */
export function ruleFor(rule: RuleChoice, choice: Choice): RuleChoice {
  if (rule.touched || rule.own || (rule.mode !== "record" && rule.mode !== "alarm")) return rule;
  return { ...rule, mode: isAlarm(choice) ? "alarm" : "record" };
}
/** Действие выбрала консоль по виду, человек его не трогал. */
export const ruleByKind = ({ touched, own, mode }: RuleChoice) =>
  !touched && !own && (mode === "record" || mode === "alarm");

/** Человек уже что-то выбрал. Вид и папку, с которых мастер начал, выбрала консоль: закрыли сразу — черновика нет. */
export const hasWork = ({ camera, choice, start, cameras, values }: WizardDraft) =>
  camera
    ? choice !== null
    : choice !== (start?.choice ?? USUAL) || cameras.length > 0 || Object.keys(values).length > 0;

/** Черновик начат из той же папки списка и с того же вида. */
export const sameStart = ({ camera, start }: WizardDraft, from: Start) =>
  !camera && (start?.folder ?? "") === from.folder && (start?.choice ?? USUAL) === keyOf(from);

export function startWizard(camera: CameraRef | null, start?: Start) {
  wizard.setState({ draft: fresh(camera, start), open: true, asked: null, errors: {} });
}
/** Открыть мастер. Есть черновик — он и откроется; черновик другой камеры, папки или вида — сначала вопрос. */
export function openDetectorWizard(camera: CameraRef | null, start?: Start) {
  const { draft } = wizard.getState();
  if (!draft || !hasWork(draft)) startWizard(camera, start);
  else if (camera ? draft.camera?.uid === camera.uid : !start || sameStart(draft, start))
    wizard.setState({ open: true });
  else wizard.setState({ asked: { camera, start } });
}
/** Открыть мастер; идёт групповая операция — отказ, как в старой (dcFresh, dcResume). */
export function useOpenDetectorWizard() {
  const free = useQueueFree();
  return (camera: CameraRef | null, start?: Start) => {
    if (free()) openDetectorWizard(camera, start);
  };
}
export function closeWizard() {
  wizard.setState(({ draft }) => ({ open: false, flash: true, draft: draft && hasWork(draft) ? draft : null }));
}
export function dropWizard() {
  wizard.setState({ draft: null, open: false, asked: null, errors: {} });
}
/** Ошибки полей после проверки сервером; {} — ошибок нет. */
export const setFieldErrors = (errors: Readonly<Record<string, string>>) => wizard.setState({ errors });
/** Поле исправляют: его ошибка уходит. */
export function dropFieldError(name: string) {
  const { errors } = wizard.getState();
  if (errors?.[name] === undefined) return;
  wizard.setState({ errors: Object.fromEntries(Object.entries(errors).filter(([k]) => k !== name)) });
}
export function editWizard(change: (draft: WizardDraft) => Partial<WizardDraft>) {
  wizard.setState(({ draft }) => ({ draft: draft && { ...draft, ...change(draft) } }));
}

const GEOMETRY: ReadonlySet<string> = new Set(["zone", "extraZones", "zoneTo"]);
/** Значение поля: зоны — у камеры, остальное — общее. undefined — убрать. */
export function putField(draft: WizardDraft, camera: string, name: string, value: unknown): Partial<WizardDraft> {
  const put = (values: Values) =>
    Object.fromEntries(Object.entries({ ...values, [name]: value }).filter(([, v]) => v !== undefined));
  if (!GEOMETRY.has(name)) return { values: put(draft.values) };
  // Тронули руками — это уже не копия
  const values = put(draft.zones[camera]?.values ?? {});
  const rest = Object.entries(draft.zones).filter(([uid]) => uid !== camera);
  return { zones: { ...Object.fromEntries(rest), ...(Object.keys(values).length && { [camera]: { values } }) } };
}
/** Кому можно скопировать зоны камеры: нарисованное руками копия не заменяет. */
export const copyTargets = ({ zones }: WizardDraft, camera: string, all: readonly string[]) =>
  zones[camera] ? all.filter((uid) => uid !== camera && (!zones[uid] || zones[uid].from !== undefined)) : [];

export function copyZones(draft: WizardDraft, camera: CameraRef, all: readonly string[]): Partial<WizardDraft> {
  const values = draft.zones[camera.uid]?.values ?? {};
  const copies = copyTargets(draft, camera.uid, all).map((uid) => [uid, { values, from: camera.name }] as const);
  return { zones: { ...draft.zones, ...Object.fromEntries(copies) } };
}
