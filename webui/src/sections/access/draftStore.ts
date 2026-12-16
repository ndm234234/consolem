import { createStore } from "zustand/vanilla";
import { leaveGuards } from "../../core/draft/leave";
import { isChanged } from "./changes";
import { rebase } from "./merge";
import type { AccessState } from "./model";

/** Черновик прав: от чего начали и что стало. null — правок нет. */
export const accessDraft = createStore<{ edit: { base: AccessState; draft: AccessState } | null }>(() => ({
  edit: null,
}));
export function dropAccessDraft() {
  accessDraft.setState({ edit: null });
}
const put = (server: AccessState, draft: AccessState) =>
  accessDraft.setState({ edit: isChanged(server, draft) ? { base: server, draft } : null });

/**
 * Права на сервере сменились: черновик ложится на них. true — человек и кто-то другой изменили одно и то же.
 * onKept — скольких пользователей черновик больше не удаляет вместе с ролями.
 */
export function settleDraft(server: AccessState, onKept?: (n: number) => void): boolean {
  const { edit } = accessDraft.getState();
  if (!edit || edit.base === server) return false;
  let clash = false;
  put(
    server,
    rebase(edit.base, edit.draft, server, () => (clash = true), onKept),
  );
  return clash;
}
/** Черновик записан. Правки, которые сделали после отправки, остаются. */
export function settleSent(sent: AccessState, server: AccessState) {
  const { edit } = accessDraft.getState();
  if (edit) put(server, rebase(sent, edit.draft, server));
}
leaveGuards.add(() => accessDraft.getState().edit !== null);
