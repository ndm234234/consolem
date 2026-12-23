import { useT } from "../../core/i18n/I18n";
import { useStopReading } from "./queries";

/** Чтение идёт дольше секунды: его можно остановить. Секунду ждёт стиль .jr-late. */
export function StopReading() {
  const t = useT();
  const stop = useStopReading();
  return (
    <button type="button" className="lk lk-act jr-late" onClick={stop}>
      {t("log.stop")}
    </button>
  );
}
