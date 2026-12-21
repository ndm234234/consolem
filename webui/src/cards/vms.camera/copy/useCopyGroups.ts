import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { isFoldered } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { CopyGroup } from "./CopyGroups";
import { useFolderNames } from "./useOwners";
import { asFields } from "../../../form/schema";
import { useAllFolders } from "../../../tree/useAllFolders";
import { captionsOf, look } from "../frame/caption";
import { isRecordMode, modeWord } from "../rec/recording";
import { GROUPS, type Group } from "./copy";

/** Свойство, без которого группы у вида нет */
const FIELDS: Partial<Record<Group, string>> = {
  archive: "archiveId",
  video: "res",
  overlay: "overlayTexts",
  login: "login",
};

/** Что копируют с камеры и что у неё сейчас. */
export function useCopyGroups(source: Unit, archive: Unit | undefined, server: string): CopyGroup<Group>[] {
  const t = useT();
  const folderName = useFolderNames();
  const system = useSystem();
  const { kinds, allows } = system;
  const known = asFields(kinds.get(source.kind)?.schema).properties ?? {};
  const { recordMode, preRecordSec, res, fps, overlayTexts, enabled, login } = source.properties;
  // Порядок папок — как в дереве и в разделе «Папки», как в старой
  const { all } = useAllFolders();
  const at = (uid: string) => all?.findIndex((f) => f.uid === uid) ?? -1;
  const place = (uid: string) => (at(uid) < 0 ? Infinity : at(uid));
  const folders = (source.folders ?? []).toSorted((a, b) => place(a) - place(b));
  const texts = captionsOf(overlayTexts).map((x) => `«${look(x).text}»`);
  const size = [res, fps !== undefined && t("copy.fps", { n: Number(fps) })].filter(Boolean).join(" · ");
  const about: Record<Group, Omit<CopyGroup, "id" | "label">> = {
    archive: {
      off: !archive,
      text: archive?.name ?? t("copy.noArchive"),
      ...(archive?.parentId && { tag: t("copy.onlyServer", { name: server }) }),
    },
    record: {
      text: t("copy.record", {
        mode: t(modeWord(isRecordMode(recordMode) ? recordMode : "none", !!source.properties["archiveId"])),
        n: typeof preRecordSec === "number" ? preRecordSec : 5,
      }),
    },
    video: { off: size === "", text: size || "—", tag: t("copy.onlyModel") },
    overlay: { off: !texts.length, text: texts.join(", ") || t("copy.noTexts") },
    enabled: { text: t(enabled === false ? "copy.off" : "copy.on") },
    folders: { off: !folders.length, text: folders.map(folderName).join(", ") || t("copy.noFolders") },
    login: { off: typeof login !== "string" || login === "", text: t("copy.loginText") },
  };
  // Группу, на которую у роли нет функции, не предлагаем
  const mine = (g: Group) => {
    if (g === "folders") return isFoldered(system, source);
    return allows(g === "archive" || g === "record" ? "ARCHIVES_SETUP" : "DEVICES_SETUP");
  };
  return GROUPS.filter((g) => mine(g) && (!FIELDS[g] || known[FIELDS[g]])).map((id) => ({
    id,
    label: t(`copy.group.${id}`),
    ...about[id],
  }));
}
