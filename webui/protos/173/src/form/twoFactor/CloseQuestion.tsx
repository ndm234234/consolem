import { useT } from "../../core/i18n/I18n";
import { Confirm } from "../../ui/Confirm";

/** Ключи действуют, а их ещё не скопировали и не показали: закрыть окно — потерять их. */
export function CloseQuestion({ n, onStay, onLeave }: { n: number; onStay: () => void; onLeave: () => void }) {
  const t = useT();
  return (
    <Confirm
      title={t("twoFactor.leave.title", { n })}
      action={t("twoFactor.leave.go", { n })}
      cancel={t("twoFactor.leave.stay", { n })}
      onConfirm={onLeave}
      onClose={onStay}
    >
      {t("twoFactor.leave.text", { n })}
    </Confirm>
  );
}
