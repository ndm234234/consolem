import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { HomesTable } from "./HomesTable";

/** «Куда пишут камеры» сервера. */
export function ServerCameras({ server, archives }: { server: Unit; archives: readonly Unit[] }) {
  const t = useT();
  return (
    <section className="card">
      <div className="ch">{t("scam.title")}</div>
      <div className="cb">
        <HomesTable place={server} archives={archives} onServer />
      </div>
    </section>
  );
}
