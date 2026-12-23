import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { leaveGuards } from "../../core/draft/leave";
import { onUser, readPersonal, writePersonal } from "../../core/personal";
import { isSecretName } from "../../core/secret";

interface From {
  /** Что создают: служба сервера, детектор сервера или единица СКУД */
  what: "service" | "toServer" | "acs";
  /** Объект, от которого начали */
  from: string;
  domainId: string;
  /** Сервер или родитель; пусто — первый, который подходит */
  at: string;
}
export interface ObjectDraft extends From {
  step: "what" | "where";
  kind: string;
  /** Своё имя; null — имя по умолчанию */
  name: string | null;
  values: Record<string, unknown>;
  /** Поля, которые вид объявил секретными */
  writeOnly?: readonly string[];
  /** Черновик из браузера: секретов в нём нет, их надо ввести снова */
  lost?: boolean;
}
interface State {
  open: boolean;
  draft: ObjectDraft | null;
  /** Только что закрыли: строка внизу моргает */
  flash: boolean;
  /** Просят начать другое, а черновик есть: ждём ответа */
  asked: From | null;
}
const KEY = "cfg.wz.object";
const isDraft = (x: unknown): x is ObjectDraft =>
  isRecord(x) &&
  isRecord(x["values"]) &&
  ["what", "from", "domainId", "at", "step", "kind"].every((k) => typeof x[k] === "string");
function saved(): ObjectDraft | null {
  const x = readPersonal(KEY);
  return isDraft(x) ? x : null;
}
const start = (): State => ({ open: false, draft: saved(), flash: false, asked: null });
const store = createStore<State>(start);
onUser(() => {
  store.setState(start());
});
const hasWork = (draft: ObjectDraft | null) => !!draft?.kind;
const hasSecret = ({ values, writeOnly = [] }: ObjectDraft) =>
  Object.entries(values).some(([name, v]) => !!v && (writeOnly.includes(name) || isSecretName(name)));
/** Секрет вводили, а после перезагрузки его нет: без него объект не создаём. */
export const needsSecret = (draft: ObjectDraft) => draft.lost === true && !hasSecret(draft);
/** Каким черновик видит браузер. */
const bare = (draft: ObjectDraft): ObjectDraft => ({
  ...draft,
  values: Object.fromEntries(Object.entries(draft.values).filter(([name]) => !draft.writeOnly?.includes(name))),
  lost: draft.lost === true || hasSecret(draft),
});
store.subscribe(({ draft }, was) => {
  if (draft !== was.draft) writePersonal(KEY, draft && hasWork(draft) ? bare(draft) : null);
});
// Закроют вкладку или выйдут — начатое пропадёт
leaveGuards.add(() => hasWork(store.getState().draft));

/** Мастер открыт, свёрнут или о нём спрашивают. */
export const useObjectBegun = () => useStore(store, (s) => s.open || s.asked !== null || hasWork(s.draft));
export const useObjectWizard = () => useStore(store);
export const editObject = (change: Partial<ObjectDraft>) =>
  store.setState(({ draft }) => (draft ? { draft: { ...draft, ...change } } : {}));
export const startObject = (from: From) =>
  store.setState({ open: true, asked: null, draft: { ...from, step: "what", kind: "", name: null, values: {} } });
export const resumeObject = () => store.setState({ open: true, flash: false });
export const keepObject = () => store.setState({ asked: null });
export const flashedObject = () => store.setState({ flash: false });
/** Закрытый мастер помнит начатое, пока его не отменят. */
export const closeObject = () =>
  store.setState(({ draft }) => (hasWork(draft) ? { open: false, flash: true } : { open: false, draft: null }));
export const dropObject = () => store.setState({ open: false, draft: null });

/** Черновик с того же места продолжаем, о другом — сначала вопрос. */
function open(from: From) {
  const { draft } = store.getState();
  if (!draft || !hasWork(draft)) startObject(from);
  else if (draft.what === from.what && draft.from === from.from) resumeObject();
  else store.setState({ asked: from });
}
/** «Добавить службу» от сервера или от его службы. */
export function openAddService({ uid, domainId, parentId, properties }: Unit, isServer: boolean) {
  const server = isServer ? uid : (parentId ?? properties["serverId"]);
  open({ what: "service", from: uid, domainId: domainId ?? "", at: typeof server === "string" ? server : "" });
}
/** «Добавить на сервер» в срезе «Детекторы»: детектор сервера. */
export const openToServer = ({ uid, domainId }: Unit) =>
  open({ what: "toServer", from: uid, domainId: domainId ?? "", at: uid });
/** «Добавить на сервер» из среза «Детекторы» без выбранного сервера: сервер выбирают в мастере. */
export const openToServerIn = (from: string, domainId: string) => open({ what: "toServer", from, domainId, at: "" });
/** «Добавить единицу СКУД»: родитель по умолчанию — сам объект. */
export const openAddAcs = (uid: string, domainId: string) => open({ what: "acs", from: uid, domainId, at: uid });
