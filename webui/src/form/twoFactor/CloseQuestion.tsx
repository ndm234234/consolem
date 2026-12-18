import { useT } from "../../core/i18n/I18n";
import { nav } from "../../core/nav/nav";
import { Confirm } from "../../ui/Confirm";

interface Props {
  n: number;
  /** Переход на другую страницу, который ждёт ответа */
  held: (() => void) | null;
  onStay: () => void;
  onLeave: () => void;
}
/** Ключи действуют, а их ещё не скопировали и не показали: закрыть окно — потерять их. */
export function CloseQuestion({ n, held, onStay, onLeave }: Props) {
  const t = useT();
  return (
    <Confirm
      title={t("twoFactor.leave.title", { n })}
      action={t("twoFactor.leave.go", { n })}
      cancel={t("twoFactor.leave.stay", { n })}
      safe
      onConfirm={() => {
        onLeave();
        held?.();
      }}
      onClose={() => {
        onStay();
        if (held) nav.setState({ held: null });
      }}
    >
      {t("twoFactor.leave.text", { n })}
    </Confirm>
  );
}
