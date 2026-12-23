import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { leaveGuards } from "../../../core/draft/leave";
import { NO_DRAFT, type Draft } from "./model";

/** Правки карт по доменам: переход в другой раздел их не теряет. */
const drafts = createStore<Readonly<Record<string, Draft>>>(() => ({}));
export const useDrafts = () => useStore(drafts);
export function setDraft(uid: string, draft: Draft) {
  drafts.setState({ [uid]: draft });
}
export function dropDraft(uid: string) {
  drafts.setState({ [uid]: NO_DRAFT });
}
export const isEdited = (draft: Draft | undefined) =>
  !!draft && Object.keys(draft.providers).length + Object.keys(draft.secrets).length > 0;
leaveGuards.add(() => Object.values(drafts.getState()).some(isEdited));
