import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { saveCsv } from "../../ui/csv";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { usersCsv } from "./csv";
import type { User } from "./model";

/** Сохранить пользователей в файл CSV и сказать, сколько их. */
export function useExportUsers() {
  const t = useT();
  const { state } = useAccess();
  return (users: readonly User[], file = "users.csv") => {
    if (users.length) saveCsv(file, usersCsv(state, users));
    toast(users.length ? t("access.exported", { n: users.length }) : t("access.exportNone"));
  };
}

interface Props {
  users: readonly User[];
  file?: string;
  /** Кого выгрузит кнопка */
  title: string;
}
/** «Экспорт CSV» рядом с поиском. */
export function ExportUsers({ users, file, title }: Props) {
  const t = useT();
  const save = useExportUsers();
  return (
    <Button title={title} onClick={() => save(users, file)}>
      {t("access.exportCsv")}
    </Button>
  );
}
