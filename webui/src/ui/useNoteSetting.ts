import { recordClientSettings } from "../core/api/gen/contract";
import { useSystem } from "../core/kinds/SystemProvider";

/**
 * Запись в журнал о смене настройки этого браузера: значение знает только он, поэтому о смене сообщает консоль.
 * Слова — как на экране. Настройка уже сменилась, поэтому отказ записи её не возвращает и человеку не показан.
 */
export function useNoteSetting() {
  const { can } = useSystem();
  return (field: string, before: string, after: string) => {
    if (!can("recordClientSettings") || before === after) return;
    recordClientSettings({ changes: [{ field, before, after }] }).catch(() => undefined);
  };
}
