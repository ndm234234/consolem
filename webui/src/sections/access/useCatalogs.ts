import { useQuery } from "@tanstack/react-query";
import { listLicenses } from "../../core/api/gen/contract";
import { useSystem } from "../../core/kinds/SystemProvider";

/**
 * Есть ли в системе каталоги LDAP. Лицензия их не даёт — раздела нет; функции ldap в лицензии нет — ограничения нет.
 * null — лицензию ещё читаем.
 */
export function useCatalogs(): boolean | null {
  const { can, feature } = useSystem();
  const on = can("listAccessGroups") && feature("accessCatalogs");
  const limited = on && can("listLicenses");
  // Первое слово «licenses»: поток событий перечитывает по нему
  const { data, isError } = useQuery({
    queryKey: ["licenses", "system"],
    queryFn: async () => (await listLicenses()).items,
    enabled: limited,
  });
  if (!limited) return on;
  // Лицензию прочесть не вышло — раздел не прячем
  if (!data) return isError ? true : null;
  return data.find((l) => l.kind === "ldap")?.total !== 0;
}
