import { useArrived } from "../../core/nav/arrived";
import { useFlashKey } from "./flash";

/** Пришли по ссылке: моргают заголовок, вкладка и строка дерева. Ссылка на точное место — моргает только оно. */
export function useLanded(): string {
  const arrived = useArrived();
  const exact = useFlashKey();
  return arrived && !exact ? "acc-flash" : "";
}
