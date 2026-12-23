import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { leaveGuards } from "../../core/draft/leave";
import type { MessageKey } from "../../core/i18n/languages";
import { onUser, readPersonal, writePersonal } from "../../core/personal";
import type { Entry } from "./catalogLink";
import type { Search } from "./catalogModes";
import type { CopySource } from "./copyUser";
import type { AccessRole, Catalog } from "./model";
import type { NewUserForm } from "./newUserForm";
import type { Who } from "./roleWho";
import { syncOffer } from "./offerStore";

/** Введённое в мастерах раздела. */
export interface Forms {
  role: {
    step: number;
    base: string;
    role: AccessRole;
    /** Имя, которое предложила консоль: пока его не правили, с основой меняется и оно */
    offered: string;
    /** На первом шаге что-то ввели или выбрали */
    touched: boolean;
    who: Who;
  };
  user: NewUserForm & {
    step: number;
    /** Что-то ввели сами: логин предлагает консоль, и терять его не жалко */
    touched: boolean;
    roleIds: string[];
    until: string;
    /** Из каталога LDAP: какого и чья запись. Нет — локальный */
    ldap?: { catalogId: string; entry: Entry | null } | null;
    /** Копия: с кого и что не перенесли. У мастера, свёрнутого в прежней консоли, поля нет */
    copy?: CopySource;
    /** Группы копии, от которых не отказались */
    groupIds?: string[];
    /** Пароль вводили: сам он свёрнутое окно не переживает */
    lost?: boolean;
  };
  catalog: {
    step: number;
    name: string;
    host: string;
    port: string;
    ssl: boolean;
    bindDn: string;
    password: string;
    /** Пароль вводили: сам он свёрнутое окно не переживает */
    typed: boolean;
    baseDn: string;
    search: Search;
    /** Роли новых пользователей */
    roleIds: string[];
    importOthers: boolean;
    /** Нет — обычное расписание нового каталога */
    schedule: Catalog["schedule"] | null;
    /** С какого каталога копия */
    copyOf: string;
    copyName: string;
    /** Что-то ввели или выбрали */
    touched: boolean;
  };
  group: { step: number; name: string; comment: string; memberIds: readonly string[] };
  connect: {
    step: number;
    catalogId: string;
    dn: string;
    /** DN ввели сами: в списке каталога группы может не быть */
    byDn?: boolean;
    /** Имя, которое предложила консоль */
    offered: string;
    name: string;
    roleIds: string[];
    until: string;
  };
  import: {
    step: number;
    text: string;
    file: string;
    encoding: string;
    header: boolean;
    existing: "skip" | "update";
    /** Текст проверили: ошибки файла на виду */
    tried: boolean;
  };
}
export type WizardId = keyof Forms;
type Kept = { [K in WizardId]?: Forms[K] | undefined };

interface Spec<F> {
  title: MessageKey;
  lost: MessageKey;
  steps: readonly (readonly [id: string, label: MessageKey])[];
  /** Есть что терять */
  work: (f: F) => boolean;
  /** Что делают, одной строкой */
  sum: (f: F) => string;
}
/** Мастера раздела в порядке строк внизу экрана. */
export const WIZARDS: { [K in WizardId]: Spec<Forms[K]> } = {
  role: {
    title: "access.newRole",
    lost: "access.wz.lost.role",
    steps: [
      ["role", "access.role"],
      ["rights", "access.rights"],
      ["who", "access.toWhom"],
      ["end", "access.review"],
    ],
    work: (f) => f.step > 0 || f.touched,
    sum: (f) => (f.role.name.trim() ? `«${f.role.name.trim()}»` : ""),
  },
  user: {
    title: "access.newUser",
    lost: "access.wz.lost.user",
    steps: [
      ["account", "access.account"],
      ["roles", "access.roles"],
      ["end", "access.review"],
    ],
    work: (f) => f.step > 0 || f.touched,
    sum: (f) => f.login.trim(),
  },
  catalog: {
    title: "access.wz.catalog",
    lost: "access.wz.lost.catalog",
    steps: [
      ["connection", "access.catalogTab.connection"],
      ["read", "ldap.searchStep"],
      ["end", "access.review"],
    ],
    work: (f) => f.step > 0 || f.touched,
    sum: (f) => f.name.trim(),
  },
  group: {
    title: "access.newGroup",
    lost: "access.wz.lost.group",
    steps: [],
    work: (f) => !!f.name.trim() || !!f.comment.trim() || f.memberIds.length > 0,
    sum: (f) => f.name.trim(),
  },
  connect: {
    title: "access.wz.connect",
    lost: "access.wz.lost.connect",
    steps: [
      ["who", "access.whoJoins"],
      ["roles", "access.groupRoles"],
    ],
    work: (f) => f.step > 0 || f.roleIds.length > 0 || !!f.until || f.name !== f.offered,
    sum: (f) => f.name.trim(),
  },
  import: {
    title: "access.import.title",
    lost: "access.wz.lost.import",
    steps: [
      ["source", "access.import.source"],
      ["check", "access.review"],
      ["do", "access.import.willDo"],
    ],
    work: (f) => !!f.text.trim(),
    sum: (f) => f.file,
  },
};
export const WIZARD_IDS = Object.keys(WIZARDS) as WizardId[];

const KEY = "cfg.wz.access";
/** Шаг «Кому» мастера роли: там вводят пароль нового пользователя */
const WHO = 2;
const noPassword = <U extends NewUserForm>(user: U): U => ({ ...user, password: "", again: "" });
function bareRole({ who, ...role }: Forms["role"]): Forms["role"] {
  const lost = who.lost === true || who.user.password !== "" || who.user.again !== "";
  const back = lost && who.mode === "new" && role.step > WHO;
  return { ...role, ...(back && { step: WHO }), who: { ...who, user: noPassword(who.user), ...(lost && { lost }) } };
}
/** Пароль помнит только открытое окно: без него мастер возвращается на шаг, где его вводят. */
function bare({ role, user, catalog, ...kept }: Kept): Kept {
  const lost = user && !user.ldap && (user.lost === true || user.password !== "" || user.again !== "");
  return {
    ...kept,
    ...(role && { role: bareRole(role) }),
    ...(user && { user: { ...noPassword(user), ...(lost && { lost, step: 0 }) } }),
    ...(catalog && { catalog: { ...catalog, password: "" } }),
  };
}
interface Wizards {
  open: WizardId | null;
  kept: Kept;
  /** Только что свернули */
  flash: WizardId | null;
  /** Спрашивают, отменить ли */
  dropping: WizardId | null;
  /** Спрашивают, начать ли заново */
  replacing: { id: WizardId; start: () => void } | null;
}
const start = (): Wizards => ({
  open: null,
  kept: (readPersonal(KEY) as Kept | null) ?? {},
  flash: null,
  dropping: null,
  replacing: null,
});
export const wizards = createStore<Wizards>(start);
onUser(() => {
  wizards.setState(start());
});
wizards.subscribe(({ kept }, was) => {
  // В тексте импорта — пароли и адреса людей: в браузере его нет совсем
  if (kept !== was.kept) writePersonal(KEY, { ...bare(kept), import: undefined });
});
// Закроют вкладку или выйдут — начатое пропадёт
leaveGuards.add(() => WIZARD_IDS.some((id) => begun(id) !== null));
export const useWizards = () => useStore(wizards);
/** Мастер открыт, свёрнут или о нём спрашивают; или предлагают синхронизацию */
export const useAnyWizard = () => {
  const begun = useStore(wizards, (s) => !!s.open || !!s.replacing || WIZARD_IDS.some((id) => !!s.kept[id]));
  const offered = useStore(syncOffer, (s) => s.ids.length + s.running.length > 0 || s.shown !== null);
  return begun || offered;
};

/** Незаконченный мастер, в котором есть что терять. */
export function begun<K extends WizardId>(id: K, kept = wizards.getState().kept): Forms[K] | null {
  const form: Forms[K] | undefined = kept[id];
  const spec: Spec<Forms[K]> = WIZARDS[id];
  return form && spec.work(form) ? form : null;
}
function sum<K extends WizardId>(id: K, form: Forms[K]) {
  const spec: Spec<Forms[K]> = WIZARDS[id];
  return spec.sum(form);
}
export function sumOf(id: WizardId): string {
  const form = begun(id);
  return form ? sum(id, form) : "";
}
const keep = (id: WizardId, form: Kept[WizardId]) =>
  wizards.setState(({ kept }) => ({ kept: { ...kept, [id]: form } }));

/** Открыть мастер. Незаконченный продолжают, а начатый о другом — спрашивают. */
export function startWizard<K extends WizardId>(id: K, fresh?: Forms[K], same: (f: Forms[K]) => boolean = () => true) {
  const start = () => {
    keep(id, fresh);
    resumeWizard(id);
  };
  const form = begun(id);
  if (!form) start();
  else if (same(form)) resumeWizard(id);
  else wizards.setState({ replacing: { id, start } });
}
export const resumeWizard = (id: WizardId) => wizards.setState({ open: id, flash: null });
/** Свернуть: начатое ждёт внизу экрана. */
export function closeWizard(id: WizardId) {
  if (!begun(id)) keep(id, undefined);
  wizards.setState(({ kept }) => ({ open: null, flash: id, kept: bare(kept) }));
}
/** Мастер закончен или брошен. */
export function dropWizard(id: WizardId) {
  keep(id, undefined);
  wizards.setState(({ open }) => ({ open: open === id ? null : open }));
}
export const askDrop = (id: WizardId) => (begun(id) ? wizards.setState({ dropping: id }) : dropWizard(id));

/** Введённое в мастере и правка. */
export function useForm<K extends WizardId>(id: K, initial: Forms[K]) {
  const entered: Forms[K] | undefined = useStore(wizards, (s) => s.kept[id]);
  const value: Forms[K] = { ...initial, ...entered };
  return { value, put: (patch: Partial<Forms[K]>) => keep(id, { ...value, ...patch }) };
}
