import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { leaveGuards } from "../../../core/draft/leave";
import { onUser, readPersonal, writePersonal } from "../../../core/personal";
import { NEW_VOLUME, type VolumeDraft } from "../volumeDraft";

export const STEPS = ["kind", "set", "volume", "check"] as const;
export type StepId = (typeof STEPS)[number];

/** Откуда открыли мастер. */
export interface Start {
  domainId: string | null;
  serverId: string;
  kind: string;
}
export interface ArchiveDraft extends Start {
  /** Сервер, с которого мастер открыли: тот же — продолжаем черновик */
  from: string;
  step: StepId;
  provider: string;
  name: string;
  days: number;
  /** null — то, что предлагает вид */
  mode: string | null;
  storage: "object" | "block";
  encrypted: boolean;
  /** Цвет хранилища; нет — первый свободный цвет палитры у хранилищ этого сервера, null — «Без цвета» */
  color?: string | null;
  volume: VolumeDraft;
  /** Черновик из браузера: секретов в нём нет, их надо ввести снова */
  needKey?: boolean;
}
interface State {
  draft: ArchiveDraft | null;
  open: boolean;
  /** Просят начать в другом месте, а черновик есть: ждём ответа человека */
  asked: Start | null;
  /** Окно только что свернули */
  flash: boolean;
}

const KEY = "cfg.archiveWizard";
/** О ключе тома (encryptionKey) не просят «ввести снова»: том без ключа форма и так не берёт. */
const SECRET = /pass|secret|accesskey/i;
const hasSecret = ({ edits }: VolumeDraft) => Object.entries(edits).some(([k, v]) => SECRET.test(k) && Boolean(v));
export const needsKey = ({ needKey, volume }: ArchiveDraft) => needKey === true && !hasSecret(volume);
/** Стоит ли хранить. */
export const hasWork = ({ step, name }: ArchiveDraft) => step !== "kind" || name.trim() !== "";

function saved(): ArchiveDraft | null {
  try {
    const draft = readPersonal(KEY) as ArchiveDraft | null;
    if (draft?.step !== "check") return draft;
    // Ключ нужен только новому тому объектного хранилища
    const own = draft.storage === "object" && draft.volume.source === "new";
    const noVolumeKey = own && (draft.volume.edits["encrypted"] ?? draft.encrypted) === true;
    return needsKey(draft) || noVolumeKey ? { ...draft, step: "volume" } : draft;
  } catch {
    // Запись другого вида: мастер начинают заново
    return null;
  }
}
/** Черновик живёт во вкладке: переживает закрытие окна и перезагрузку. Секреты — только в памяти страницы. */
const start = (): State => ({ draft: saved(), open: false, asked: null, flash: false });
export const wizard = createStore<State>(start);
onUser(() => {
  wizard.setState(start());
});
wizard.subscribe(({ draft }, was) => {
  if (draft === was.draft) return;
  if (!draft || !hasWork(draft)) {
    writePersonal(KEY, null);
    return;
  }
  writePersonal(KEY, { ...draft, needKey: draft.needKey === true || hasSecret(draft.volume) });
});
// Закроют вкладку или выйдут — начатое пропадёт
leaveGuards.add(() => {
  const { draft } = wizard.getState();
  return draft !== null && hasWork(draft);
});
export const useArchiveWizard = <T>(pick: (s: State) => T): T => useStore(wizard, pick);

export function startArchive(start: Start) {
  wizard.setState({
    draft: {
      ...start,
      from: start.serverId,
      step: "kind",
      provider: "s3",
      name: "",
      days: 30,
      mode: null,
      storage: "object",
      encrypted: false,
      volume: NEW_VOLUME,
    },
    open: true,
    asked: null,
  });
}
/** Открыть мастер. Черновик этого места продолжаем, о черновике другого — сначала вопрос. */
export function openArchive(start: Start) {
  const { draft } = wizard.getState();
  if (!draft || !hasWork(draft)) startArchive(start);
  else if (draft.domainId === start.domainId && draft.from === start.serverId) wizard.setState({ open: true });
  else wizard.setState({ asked: start });
}
export function closeArchive() {
  wizard.setState(({ draft }) => {
    const kept = draft && hasWork(draft) ? draft : null;
    return { open: false, draft: kept, flash: kept !== null };
  });
}
export function dropArchive() {
  wizard.setState({ draft: null, open: false, asked: null });
}
export function editArchive(change: Partial<ArchiveDraft>) {
  wizard.setState(({ draft }) => ({
    draft: draft && {
      ...draft,
      // Другое место — тома прежнего места там нет
      ...(("kind" in change || "provider" in change || "serverId" in change || "storage" in change) && {
        volume: NEW_VOLUME,
      }),
      ...("kind" in change && { mode: null }),
      ...change,
    },
  }));
}
