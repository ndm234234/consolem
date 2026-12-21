import { useTreeView } from "../useTree";
import { usePlaceAt } from "./listPlace";

/** Срез «Детекторы» открыт на домене, папке или сервере: на экране список, место отбирает его фильтр. false — страница самого объекта. */
export function useDetectorScope(open: string | undefined): boolean {
  const on = useTreeView().slice === "det";
  const at = usePlaceAt(open ?? "", on);
  return on && at !== null;
}
