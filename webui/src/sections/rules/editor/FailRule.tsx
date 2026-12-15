import { useQuery } from "@tanstack/react-query";
import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { seedOf } from "../../../core/nav/rulesPage";
import { rulesQuery } from "../../../core/rules";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { differs } from "../changes";
import { contentOf } from "../model";
import { askDraft, usePage, view } from "../view";
import type { RuleWords } from "../words";

export const FAILED = "replication.failed";

interface Props {
  /** Куда копирует шаг и откуда забирает */
  to: string;
  source: string;
  words: RuleWords;
  /** Правило шага; null — его ещё нет на сервере */
  selfId: string | null;
  content: RuleContent;
}
/**
 * «Создать правило о сбое» у шага «Забрать записи»: ветки «при ошибке» у шага нет, о сбое сервер говорит событием
 * replication.failed хранилища, куда копирует. Кнопка открывает новое правило с этим событием, целью и источником.
 * Доступна у применённого шага с целью и при праве создавать правила; недоступна — причина и в подсказке, и текстом.
 */
export function FailRule({ to, source, words, selfId, content }: Props) {
  const t = useT();
  const { can } = useSystem();
  const { open } = usePage();
  const saved = useQuery(rulesQuery).data?.find((r) => r.id === selfId);
  if (!words.events.some((o) => o.event.id === FAILED)) return null;
  const applied = !!saved && !differs(contentOf(saved), content);
  const why = !can("createRule")
    ? t("rules.hc.failNoRight")
    : !to
      ? t("rules.hc.failNoTarget")
      : !applied
        ? t("rules.hc.failDirty")
        : "";
  const create = () =>
    askDraft(() => {
      view.setState((s) => ({ newRun: s.newRun + 1 }));
      const match = source ? { sourceId: source } : {};
      open({ type: "new", start: "event", from: "", unit: to, seed: seedOf({ from: FAILED, match }) });
    });
  return (
    <div className="hc-fail">
      <Button small disabled={!!why} title={why || undefined} onClick={create}>
        <Icon name="bell" />
        {t("rules.hc.fail")}
      </Button>
      <small className="sub">
        {t("rules.hc.failHint")}
        {why && ` ${why}`}
      </small>
    </div>
  );
}
