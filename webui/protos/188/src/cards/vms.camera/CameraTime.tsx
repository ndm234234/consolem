import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { unitQuery } from "../../core/units/queries";
import { Button } from "../../ui/Button";

/** Время камеры задаёт домен, а не камера. Устройство Interop — другой сервер: его часы идут сами по себе. */
export function CameraTime({ unit: { domainId = null, properties } }: { unit: Unit }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const domain = useQuery({ ...unitQuery(domainId ?? ""), enabled: domainId !== null }).data;
  const ntp = domain?.properties["ntp"];
  const interop = properties["vendor"] === "Interop";
  return (
    <dl className="cs-dl">
      <div style={interop ? { gridColumn: "1 / -1", maxInlineSize: 560 } : undefined}>
        <dt>{t("cam.time")}</dt>
        <dd>
          {t(interop ? "cam.time.interop" : isRecord(ntp) && ntp["devices"] === true ? "cam.time.on" : "cam.time.off")}{" "}
          <Button
            small
            onClick={() =>
              go(
                { app: "sys", option: interop ? "ntp.server" : "ntp.devices" },
                { link: true, ...(domainId !== null && { domain: domainId }) },
              )
            }
          >
            {t(interop ? "server.time.open" : "cam.time.open")}
          </Button>
        </dd>
      </div>
    </dl>
  );
}
