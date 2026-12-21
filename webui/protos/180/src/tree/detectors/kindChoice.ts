import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

/** Вид детекторов, выбранный в дереве или в отборе; null — все. */
const choice = createStore<{ kind: string | null }>(() => ({ kind: null }));
export const useKindChoice = () => useStore(choice, (s) => s.kind);
export const chooseKind = (kind: string | null) => choice.setState({ kind });
