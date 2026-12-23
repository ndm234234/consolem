import { useWindowFrom } from "./useBlock";

/** Внутри панели, пока она открыта: блок, из которого её открыли, заново не рисуется. */
export function WindowFrom() {
  useWindowFrom();
  return null;
}
