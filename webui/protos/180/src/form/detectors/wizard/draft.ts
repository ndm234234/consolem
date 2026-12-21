import type { RuleCreate } from "../../../core/api/gen/contract.schemas";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Values } from "../family";
import type { Picked } from "./facets";
import { isAlarm, type GroupId } from "./groups";
import type { Choice } from "./plan";
import { useQueueFree } from "../../useQueueFree";

export const STEPS = ["what", "cams", "setup", "rule", "end"] as const;
export type StepId = (typeof STEPS)[number];

/** Камера, с которой открыли мастер. */
interface CameraRef {
  uid: string;
  name: string;
}
/** Папка, из которой открыли мастер. */
export type FolderRef = CameraRef;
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
  /** Папка, которую поставила фильтром консоль */
  from?: string;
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
  asked: CameraRef | null;
  /** Только что свернули: строка внизу моргает */
  flash?: boolean;
  /** Отказ проверки сервером по полю свойств вида: поле → текст. В черновик не входит */
  errors?: Readonly<Record<string, string>>;
}

const KEY = "cfg.detWizard";
function saved(): WizardDraft | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as WizardDraft | null;
  } catch {
    return null;
  }
}
/** Черновик живёт в браузере: переживает закрытие окна и перезагрузку, на сервер до «Создать» не уходит ничего. */
export const wizard = createStore<State>(() => ({ draft: saved(), open: false, asked: null }));
wizard.subscribe(({ draft }, was) => {
  if (draft === was.draft) return;
  if (draft && hasWork(draft)) localStorage.setItem(KEY, JSON.stringify(draft));
  else localStorage.removeItem(KEY);
});
export const useWizard = <T>(pick: (s: State) => T): T => useStore(wizard, pick);

const fresh = (camera: CameraRef | null, folder?: FolderRef): WizardDraft => ({
  camera,
  step: "what",
  // Без камеры — «Движение», как MotionDetection в Axxon One; вида нет у сервера — выбора нет
  choice: camera ? null : "s:motion",
  cameras: camera ? [camera.uid] : [],
  ...(folder && { facets: { folder: folder.uid }, from: folder.uid }),
  values: {},
  zones: {},
  rule: { mode: "record", minutes: 10, pick: null },
  enabled: true,
});
/** Действие правила по виду детектора, пока правило — то, что предложила консоль: тревожный вид — с тревогой. */
export function ruleFor(rule: RuleChoice, choice: Choice): RuleChoice {
  if (rule.touched || rule.own || (rule.mode !== "record" && rule.mode !== "alarm")) return rule;
  return { ...rule, mode: isAlarm(choice) ? "alarm" : "record" };
}
/** Действие выбрала консоль по виду, человек его не трогал. */
export const ruleByKind = ({ touched, own, mode }: RuleChoice) =>
  !touched && !own && (mode === "record" || mode === "alarm");

export const hasWork = ({ choice, camera, cameras }: WizardDraft) =>
  choice !== null || (camera === null && cameras.length > 0);

export function startWizard(camera: CameraRef | null, folder?: FolderRef) {
  wizard.setState({ draft: fresh(camera, folder), open: true, asked: null, errors: {} });
}
/** Открыть мастер. Есть черновик — он и откроется; черновик другой камеры — сначала вопрос. */
export function openDetectorWizard(camera: CameraRef | null, folder?: FolderRef) {
  const { draft } = wizard.getState();
  if (!draft || !hasWork(draft)) startWizard(camera, folder);
  else if (!camera || draft.camera?.uid === camera.uid) wizard.setState({ open: true });
  else wizard.setState({ asked: camera });
}
/** Открыть мастер; идёт групповая операция — отказ, как в старой (dcFresh, dcResume). */
export function useOpenDetectorWizard() {
  const free = useQueueFree();
  return (camera: CameraRef | null, folder?: FolderRef) => {
    if (free()) openDetectorWizard(camera, folder);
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
