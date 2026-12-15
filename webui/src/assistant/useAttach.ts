import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { toast } from "../ui/toasts";
import type { Chat } from "./chat";
import { useMode } from "./service";
import { editChat } from "./store";
import { useSize } from "../core/i18n/useSize";

/** Приложить файлы к реплике. null — система файлов не берёт; у службы демо-страницы загрузки нет. */
export function useAttach(chat: Chat | null): ((files: readonly File[]) => void) | null {
  const t = useT();
  const size = useSize();
  const { can, limits } = useSystem();
  const { fileMaxBytes, fileTypes, filesPerTurnMax } = limits;
  const mode = useMode(chat ?? { stub: false });
  if (!chat || !can("uploadFile") || !filesPerTurnMax || mode === "on") return null;
  return (files) => {
    const kept = [...chat.files];
    for (const f of files) {
      if (kept.some((x) => x.name === f.name && x.size === f.size)) continue;
      if (kept.length >= filesPerTurnMax) {
        toast(t("asst.file.many", { max: filesPerTurnMax }));
        break;
      }
      if (fileTypes && !fileTypes.includes(f.type)) toast(t("asst.file.type", { name: f.name }));
      else if (fileMaxBytes !== undefined && f.size > fileMaxBytes)
        toast(t("asst.file.big", { name: f.name, max: size(fileMaxBytes) }));
      else kept.push(f);
    }
    editChat(chat.id, { files: kept });
  };
}
