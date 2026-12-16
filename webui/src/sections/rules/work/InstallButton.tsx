import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { openDialog } from "../view";
import { useInstallKind } from "./packages";

/** «Установить пакет…»: система ставит пакеты из консоли — кнопка есть. */
export function InstallButton() {
  const t = useT();
  if (!useInstallKind()) return null;
  return (
    <Button small onClick={() => openDialog({ type: "install" })}>
      {t("work.pack.install")}
    </Button>
  );
}
