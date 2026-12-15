import type { FunctionComponent } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

type Foot = FunctionComponent<{ uid: string }>;
const part = createStore<{ Foot?: Foot }>(() => ({}));
/** Подвал карточки объекта с планом: раздел оболочку не видит, она подставляет подвал сама. */
export const setObjectFoot = (Foot: Foot) => part.setState({ Foot });
export const useObjectFoot = () => useStore(part);
