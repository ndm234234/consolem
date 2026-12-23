import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { LicenseKey, Unit } from "../../../core/api/gen/contract.schemas";
import { same } from "../../../core/draft/draft";
import { leaveGuards } from "../../../core/draft/leave";
import { onUser, readPersonal, writePersonal } from "../../../core/personal";
import { limitsOf, type Limits } from "./model";
import { EMPTY_SOURCE, type Source } from "./source";

/** Начатый мастер ключа. */
export interface KeyDraft {
  /** null — ключ ещё не активирован */
  keyId: string | null;
  /** Версия, с которой начали: чужая правка ключа за это время не пропадёт молча */
  version: LicenseKey["version"];
  isNew: boolean;
  step: number;
  source: Source;
  chosen: string[];
  limits: Limits;
  /** С чего начали: ключ, который меняют, или домен, который выбрала консоль */
  was?: Pick<KeyDraft, "chosen" | "limits">;
  /** Чего нет в черновике из браузера: серийный номер вводят снова, файл запроса скачивают снова */
  lost?: "serial" | "request";
}
interface State {
  draft: KeyDraft | null;
  open: boolean;
  /** Только что свернули */
  flash: boolean;
  /** Ключ, к которому привели: прокрутить и мигнуть; n растёт с каждым разом */
  landed: { id: string; n: number };
}
const KEY = "cfg.wz.license";
const start = (): State => ({
  draft: readPersonal(KEY) as KeyDraft | null,
  open: false,
  flash: false,
  landed: { id: "", n: 0 },
});
export const keyWizard = createStore<State>(start);
onUser(() => {
  keyWizard.setState(start());
});
export const useKeyWizard = () => useStore(keyWizard);
keyWizard.subscribe(({ draft }, was) => {
  if (draft !== was.draft) writePersonal(KEY, draft && bare(draft));
});
/** Каким черновик видит браузер: серийный номер — ключ к лицензии, а в адресе файла запроса — токен. */
function bare({ source, lost, ...rest }: KeyDraft): KeyDraft {
  const now = source.serial.trim() ? "serial" : source.request ? "request" : lost;
  return { ...rest, source: { ...source, serial: "", request: null }, ...(now && { lost: now }) };
}
// Закроют вкладку или выйдут — начатое пропадёт. Списка ключей здесь нет: готовый ключ сверяем с тем, с чего начали
leaveGuards.add(() => {
  const { draft } = keyWizard.getState();
  if (!draft) return false;
  const { keyId, was, chosen, limits } = draft;
  if (keyId === null || !was) return hasWork(draft, []);
  return !same(was.chosen.toSorted(), chosen.toSorted()) || !same(was.limits, limits);
});

export const landOn = (id: string) => keyWizard.setState(({ landed }) => ({ landed: { id, n: landed.n + 1 } }));
export const forgetLanded = () => keyWizard.setState({ landed: { id: "", n: 0 } });
export const dropWizard = () => keyWizard.setState({ draft: null, open: false, flash: false });
export const resumeWizard = () => keyWizard.setState({ open: true, flash: false });
export const hideWizard = () => keyWizard.setState({ open: false, flash: true });
export const editWizard = (values: Partial<KeyDraft>) =>
  keyWizard.setState(({ draft }) => ({ draft: draft && { ...draft, ...values } }));

/** Какой ключ меняют или какому домену добавляют. */
export interface Target {
  key?: LicenseKey | undefined;
  domain?: string | undefined;
}
export function beginWizard({ key, domain }: Target, domains: readonly Unit[], way: Source["way"]) {
  const known = (key?.domainIds ?? []).filter((id) => domains.some((d) => d.uid === id));
  const was = { chosen: key ? known : domain ? [domain] : [], limits: key ? limitsOf(key) : {} };
  const draft: KeyDraft = {
    keyId: key?.id ?? null,
    version: key?.version ?? "",
    isNew: false,
    step: key ? 1 : 0,
    source: { ...EMPTY_SOURCE, way, domain: domain ?? domains[0]?.uid ?? "" },
    ...was,
    was,
  };
  keyWizard.setState({ draft, open: true, flash: false });
}

/** Есть что терять: в мастере что-то сделали. */
export function hasWork(
  { keyId, isNew, lost, source, chosen, limits, was }: KeyDraft,
  keys: readonly LicenseKey[],
): boolean {
  if (isNew || lost || source.file || source.request || source.serial.trim()) return true;
  if (keyId === null) return !same((was?.chosen ?? []).toSorted(), chosen.toSorted());
  const key = keys.find((k) => k.id === keyId);
  return !key || !same(key.domainIds.toSorted(), chosen.toSorted()) || !same(limitsOf(key), limits);
}
/** Ключа больше нет, или его изменили без мастера. */
export const isStale = ({ keyId, version }: KeyDraft, keys: readonly LicenseKey[]) =>
  keyId !== null && !keys.some((k) => k.id === keyId && k.version === version);
