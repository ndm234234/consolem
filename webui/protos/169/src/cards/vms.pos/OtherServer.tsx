import { useQuery } from "@tanstack/react-query";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsByIds } from "../../core/units/lists";
import { useNames } from "../../form/RefField";
import type { Pos } from "./usePos";

export interface Elsewhere {
  cameraId: string;
  camera: string;
  server: string;
}
/** Камеры титров, которые работают не на сервере источника: поиска по титрам для них нет. */
export function useElsewhere({ overlays, value }: Pos): { own: string; cameras: Elsewhere[] } {
  const { limits } = useSystem();
  const ids = overlays.map((o) => o.cameraId);
  const own = value("serverId");
  const { data = [] } = useQuery({
    queryKey: ["units", "posCameras", ids],
    enabled: ids.length > 0,
    placeholderData: (was) => was,
    queryFn: () => unitsByIds(ids, limits.idsMax),
  });
  const serverOf = (p: Record<string, unknown>) => (typeof p["serverId"] === "string" ? p["serverId"] : null);
  const found =
    typeof own === "string" && own
      ? data.filter((u) => ids.includes(u.uid) && ![null, own].includes(serverOf(u.properties)))
      : [];
  const servers = found.map((u) => serverOf(u.properties) ?? "");
  const names = useNames(found.length ? [...new Set([String(own), ...servers])] : []);
  return {
    own: names.get(String(own)) ?? "",
    cameras: found.map((u, i) => ({
      cameraId: u.uid,
      camera: u.name,
      server: names.get(servers[i] ?? "") ?? "",
    })),
  };
}

export function OtherServer({ own, cameras }: ReturnType<typeof useElsewhere>) {
  const t = useT();
  if (!cameras.length || !own) return null;
  return (
    <div className="nt" role="status">
      {cameras.map((c, i) => (
        // Первая строка — в одной строке со значком сообщения
        <div key={c.cameraId} style={i ? { marginTop: 4 } : { display: "inline" }}>
          {t("pos.elsewhere", { camera: c.camera, server: c.server, own })}
        </div>
      ))}
      <div style={{ marginTop: 4 }}>{t("pos.elsewhere.fix")}</div>
    </div>
  );
}
