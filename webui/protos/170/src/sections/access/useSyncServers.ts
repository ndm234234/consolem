import { useQuery } from "@tanstack/react-query";
import { hasProfile } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";

const SERVER = "vms.server/1";
/** Серверы, которые могут синхронизировать каталог; ещё не прочитаны — undefined. */
export function useSyncServers(on = true) {
  const { kinds } = useSystem();
  return useQuery({ ...unitsQuery({ implements: SERVER }), enabled: on && hasProfile(kinds, SERVER) }).data;
}
