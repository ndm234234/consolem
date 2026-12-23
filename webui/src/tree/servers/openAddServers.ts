import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { leaveGuards } from "../../core/draft/leave";
import { isOf } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { onUser, readPersonal, writePersonal } from "../../core/personal";
import type { Probed } from "./serverRows";

interface Draft {
  /** Домен, чей это черновик */
  of: string;
  step: "pick" | "check";
  /** Адреса */
  text: string;
  probed: readonly Probed[];
  marked: ReadonlySet<string>;
}
interface State {
  /** Открыт: в какой домен */
  domainId: string | null;
  draft: Draft;
  /** Только что закрыли: строка внизу моргает */
  flash: boolean;
  /** Просят начать в другом домене, а черновик есть: ждём ответа */
  asked: string | null;
}
type Saved = Pick<Draft, "of" | "text">;
const KEY = "cfg.wz.servers";
const blank = (of: string): Draft => ({ of, step: "pick", text: "", probed: [], marked: new Set() });
const start = (): State => ({
  domainId: null,
  draft: { ...blank(""), ...(readPersonal(KEY) as Saved | null) },
  flash: false,
  asked: null,
});
const store = createStore<State>(start);
onUser(() => {
  store.setState(start());
});
export const hasServersWork = ({ text, marked }: Draft) => text.trim() !== "" || marked.size > 0;
// Перезагрузку переживают адреса: найденное к тому времени устареет
store.subscribe(({ draft: { of, text } }, { draft: was }) => {
  if (of !== was.of || text !== was.text) writePersonal(KEY, text.trim() ? ({ of, text } satisfies Saved) : null);
});
// Закроют вкладку или выйдут — начатое пропадёт
leaveGuards.add(() => hasServersWork(store.getState().draft));

/** Мастер открыт, свёрнут или о нём спрашивают. */
export const useServersBegun = () =>
  useStore(store, (s) => s.domainId !== null || s.asked !== null || hasServersWork(s.draft));
export const useServersDock = () => useStore(store);
/** Черновик этого домена продолжаем, о черновике другого — сначала вопрос. */
export function openAddServers(domainId: string) {
  const { draft } = store.getState();
  if (draft.of === domainId) resumeServers();
  else if (hasServersWork(draft)) store.setState({ asked: domainId });
  else startServers(domainId);
}
export const startServers = (domainId: string) => store.setState({ domainId, draft: blank(domainId), asked: null });
export const resumeServers = () => store.setState(({ draft }) => ({ domainId: draft.of, flash: false }));
export const keepServers = () => store.setState({ asked: null });
export const flashedServers = () => store.setState({ flash: false });
/** Закрытый мастер помнит начатое, пока его не отменят. */
export const closeAddServers = () => store.setState({ domainId: null, flash: true });
export const dropAddServers = () => store.setState({ domainId: null, draft: blank("") });
export const useServersDraft = () => useStore(store, (s) => s.draft);
export const editServersDraft = (change: Partial<Draft>) =>
  store.setState(({ draft }) => ({ draft: { ...draft, ...change } }));

const serverKind = ({ kinds, can }: System) =>
  [...kinds.values()].find((k) => isOf({ kinds, can }, k.kind, "vms.server/1"));
/** Вид сервера, который умеет опросить адреса. */
export const probeKind = (system: System): string | null => {
  const kind = serverKind(system);
  return kind?.actions?.some((a) => a.id === "probe") && system.can("runKindAction") ? kind.kind : null;
};
export const canAddServers = (system: System) =>
  system.can("createOperation") && system.allows("DOMAIN_MANAGING_OPS") && serverKind(system) !== undefined;
export const canCreateServer = (system: System) =>
  system.can("createUnits") && serverKind(system)?.capabilities?.includes("create") === true;
