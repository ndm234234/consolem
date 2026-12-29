import type { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { hasProfile, type System } from "../../core/kinds/system";
import { CLOUD_PROFILE, cloudName } from "../../form/cloud/model";
import { asFields } from "../../form/schema";
import type { IconName } from "../../ui/Icon";

export type PageId =
  | "region"
  | "session"
  | "audio"
  | "keep"
  | "alarm"
  | "marks"
  | "ptz"
  | "sec"
  | "ntp"
  | "export"
  | "mail"
  | "maps"
  | "cloud"
  | "lic";
export interface Page {
  id: PageId;
  group: "place" | "domain" | "license";
  icon: IconName;
  /** Другие слова, по которым страницу находит поиск */
  words?: MessageKey;
  /** Профили, без которых страницы нет */
  needs?: readonly string[];
  operations?: readonly string[];
  /** Есть ли что показать, когда профиля и операции мало */
  on?: (system: Pick<System, "kinds" | "can">) => boolean;
}
/** Меняет ли система часовой пояс компьютера сервера. */
export const hasServerZone = (kinds: System["kinds"]) =>
  [...kinds.values()].some(
    (k) => k.implements?.includes("vms.server/1") && asFields(k.schema).properties?.["timezoneId"],
  );
const ofDomain = (kinds: System["kinds"], name: string) =>
  [...kinds.values()].some((k) => k.implements?.includes("core.domain/1") && asFields(k.schema).properties?.[name]);

const PAGES: readonly Page[] = [
  { id: "region", group: "place", icon: "sun-moon" },
  { id: "session", group: "place", icon: "user", words: "opt.words.session" },
  { id: "audio", group: "place", icon: "mic", words: "opt.words.audio" },
  { id: "keep", group: "domain", icon: "database", needs: ["vms.domain.storage/1"] },
  { id: "alarm", group: "domain", icon: "siren", needs: ["vms.camera/1", "vms.domain.alarms/1"] },
  {
    id: "marks",
    group: "domain",
    icon: "bookmark",
    words: "opt.words.marks",
    needs: ["vms.timeline/1", "vms.domain.bookmarks/1"],
  },
  { id: "ptz", group: "domain", icon: "move", needs: ["vms.ptz/1", "vms.domain.ptz/1"] },
  {
    id: "sec",
    group: "domain",
    icon: "shield-check",
    on: ({ kinds, can }) => can("getAccessPolicy") || ofDomain(kinds, "privacyMask"),
  },
  { id: "ntp", group: "domain", icon: "clock", words: "opt.words.ntp", needs: ["vms.domain.time/1"] },
  {
    id: "export",
    group: "domain",
    icon: "file-text",
    words: "opt.words.export",
    needs: ["vms.domain.export/1"],
    operations: ["listExports"],
  },
  { id: "mail", group: "domain", icon: "mail", on: ({ kinds }) => kinds.has("email") },
  { id: "maps", group: "domain", icon: "layout-grid", needs: ["vms.camera/1", "vms.domain.maps/1"] },
  { id: "cloud", group: "domain", icon: "network", words: "opt.words.cloud", needs: [CLOUD_PROFILE] },
  { id: "lic", group: "license", icon: "id-card", operations: ["listLicenses"] },
];

export const pageLabel = (id: PageId): MessageKey => `opt.page.${id}`;
/** Название страницы. У страницы облака это имя облака от сервера. */
export const pageName = (id: PageId, t: ReturnType<typeof useT>, kinds: System["kinds"]) =>
  (id === "cloud" && cloudName(kinds)) || t(pageLabel(id));

export const pagesOf = ({
  kinds,
  can,
  allows,
  manages,
}: Pick<System, "kinds" | "can" | "allows" | "manages">): readonly Page[] =>
  PAGES.filter(
    ({ id, group, needs = [], operations = [], on }) =>
      // Страницы этого рабочего места открыты всем, остальное — настройка системы
      (group === "place" || allows("SETTINGS_SETUP") || (id === "sec" && manages("ALL"))) &&
      needs.every((p) => hasProfile(kinds, p)) &&
      operations.every((o) => can(o)) &&
      (on?.({ kinds, can }) ?? true),
  );
