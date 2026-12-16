import { drafts, openDrafts } from "./drafts";

/** Кто держит непримененные правки: true — закрыть вкладку без вопроса нельзя. */
export const leaveGuards = new Set<() => boolean>([
  () => {
    const all = drafts.getState();
    return Object.keys(openDrafts(all)).length + Object.keys(all.steps).length > 0;
  },
]);
