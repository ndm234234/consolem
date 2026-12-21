import { learnCatalog } from "../learn/catalog";
import { declaredBy, declaredKind } from "./declared";
import { allowed, closedOperations, kindFor, managesRights, showsApp, showsSlice } from "./rights";
import type {
  AppSection,
  Capabilities,
  KindsList,
  MyRights,
  Reference,
  ReferenceLimits,
  Text,
  TreeLayout,
  Unit,
  UnitKind,
} from "../api/gen/contract.schemas";

/** Разделы, экран которых есть в консоли. */
export type KnownApp = "hw" | "rules" | "acc" | "sys" | "exp" | "log" | "learn";
/** Раздел рельса: свой или страница подсистемы «sec:<код>». */
export type AppId = KnownApp | `sec:${string}`;
export interface App {
  id: AppId;
  /** Подпись и значок от системы заменяют свои */
  label?: Text | undefined;
  icon?: string | undefined;
  /** Подсказка происхождения страницы раздела (AppSection.setupUi.origin) */
  origin?: string | undefined;
}
export type KnownSlice = "all" | "cam" | "acfa" | "srv" | "arch" | "det";
export type SliceId = KnownSlice | `lay:${string}`;
export type Grouping = "folder" | "server" | "kind" | "layout";

export type RuleField = "logOnly" | "mute" | "operatorMenu" | "validForSec" | "runAsRoleId" | "labels";

/** Что умеет система: GET /reference и GET /kinds. Чего она не объявила, того нет на экране и в запросах (правило 6). */
export interface System {
  can: (operation: string) => boolean;
  /** У вошедшего есть функция роли. Система прав не называет — есть всё */
  allows: (feature: string) => boolean;
  /** Вошедший настраивает права других: DEV — на папки и объекты, ALL — все */
  manages: (level: "DEV" | "ALL") => boolean;
  feature: (code: string) => boolean;
  limits: ReferenceLimits;
  /** Управляющий шаг хода правила: reference.ruleControls */
  control: (code: string) => boolean;
  /** Свойство правила, которое система исполняет: reference.ruleFields. Списка нет — исполняет все */
  ruleField: (name: RuleField) => boolean;
  kinds: ReadonlyMap<string, UnitKind>;
  layouts: TreeLayout[];
  apps: App[];
  slices: SliceId[];
}

const PAGE_PROTOCOL = "setup/1";
const SECTIONS = new Map<string, { app: KnownApp; needs: string[] }>([
  ["objects", { app: "hw", needs: [] }],
  ["automation", { app: "rules", needs: ["listRules"] }],
  ["access", { app: "acc", needs: ["getAccess"] }],
  ["settings", { app: "sys", needs: [] }],
  ["vms.export", { app: "exp", needs: ["createExport", "listExports"] }],
  ["journal", { app: "log", needs: ["listJournal", "listOperations"] }],
]);

export function buildSystem(
  reference: Pick<Reference, "capabilities" | "limits" | "ruleControls" | "ruleFields">,
  list: KindsList,
  /** Сервер отказал в чтении прав (403): раздела «Права» у этого человека нет */
  accessDenied = false,
  /** Права вошедшего: GET /me. Нет — система их не называет, консоль ничего не скрывает */
  rights?: MyRights,
): System {
  const { capabilities } = reference;
  const { operations, features } = declaredBy(capabilities);
  const controls = new Set<string>(reference.ruleControls.map((c) => c.control));
  const kinds = new Map(list.items.map((k) => [k.kind, declaredKind(kindFor(rights, k), features)]));
  const closed = closedOperations(rights);
  const can = (operation: string) => operations.has(operation) && !closed.has(operation);
  return {
    can,
    allows: (code) => allowed(rights, code),
    manages: (level) => managesRights(rights, level),
    feature: (code) => features.has(code),
    // Предел меньше 1 — не предел: по нему делят выбор на части
    limits: { ...reference.limits, selectMax: Math.max(1, reference.limits.selectMax) },
    control: (code) => controls.has(code),
    ruleField: (name) => reference.ruleFields?.includes(name) ?? true,
    kinds,
    layouts: list.layouts,
    apps: [...appsOf(capabilities, can).filter((a) => a.id !== "acc" || !accessDenied), ...learnApp(kinds)].filter(
      (a) => showsApp(rights, a.id),
    ),
    slices: slicesOf(list.layouts, kinds).filter((s) => showsSlice(rights, s)),
  };
}

function appsOf({ sections }: Capabilities, can: System["can"]): App[] {
  const apps = new Map<AppId, App>();
  for (const { id: code, label, icon, setupUi } of sections) {
    const known = SECTIONS.get(code);
    const shown = known ? !known.needs.length || known.needs.some(can) : hasPage(setupUi) && can("openSectionSetupUi");
    const id: AppId = known?.app ?? `sec:${code}`;
    if (shown && !apps.has(id)) apps.set(id, { id, label, icon, origin: setupUi?.origin });
  }
  return [...apps.values()];
}

// Обучение — о системе видеонаблюдения; раздел есть не в каждой сборке
const learnApp = (kinds: Kinds): App[] =>
  learnCatalog.available && hasProfile(kinds, "vms.camera/1") ? [{ id: "learn" }] : [];

// Незнакомый раздел виден, только если у него своя страница по знакомому протоколу
function hasPage(page: AppSection["setupUi"] | UnitKind["setupUi"]): boolean {
  return page?.mode === "iframe" && (page.protocol ?? PAGE_PROTOCOL) === PAGE_PROTOCOL;
}

/** У объекта своя страница подсистемы: ступень 1 из трёх (api/SETUP-UI.md). */
export function hasUnitPage({ kinds, can }: Pick<System, "kinds" | "can">, unit: Pick<Unit, "kind" | "capabilities">) {
  const page = kinds.get(unit.kind)?.setupUi;
  return (
    hasPage(page) &&
    (page?.kinds ?? [unit.kind]).includes(unit.kind) &&
    unit.capabilities?.includes("setupUi") === true &&
    can("openUnitSetupUi")
  );
}

// ── Срезы дерева ──
// Раскладки VMS дерево показывает своими срезами, если система объявила их профиль. Остальные раскладки — по срезу на каждую
const LAYOUT_PROFILE: Record<string, string | null> = {
  folders: null,
  servers: "vms.server/1",
  archives: "vms.archive/1",
  detectors: "vms.detector/1",
};
const SLICES: { id: KnownSlice; groups: Grouping[]; view?: string; needs?: string }[] = [
  { id: "all", groups: ["server", "folder"] },
  { id: "cam", groups: ["folder", "server"], view: "cam" },
  { id: "acfa", groups: ["folder", "server"], view: "acfa" },
  { id: "srv", groups: ["server"] },
  { id: "arch", groups: ["server"] },
  { id: "det", groups: ["kind", "folder"], needs: "detectors" },
];

type Kinds = System["kinds"];

export function hasProfile(kinds: Kinds, profile: string): boolean {
  return [...kinds.values()].some((k) => k.implements?.includes(profile));
}

function isVmsLayout(id: string, kinds: Kinds): boolean {
  const profile = LAYOUT_PROFILE[id];
  return profile !== undefined && (profile === null || hasProfile(kinds, profile));
}

/** Раскладка, по которой срез с этой группировкой читает дерево. */
export function layoutOf(slice: SliceId, group: Grouping): string {
  if (slice.startsWith("lay:")) return slice.slice(4);
  if (slice === "arch") return "archives";
  if (slice === "det" && group === "kind") return "detectors";
  return group === "server" ? "servers" : "folders";
}

/** Группировки среза, которые система может показать; первая — по умолчанию. */
export function groupsOf(slice: SliceId, layouts: TreeLayout[], kinds: Kinds): Grouping[] {
  const known = SLICES.find((s) => s.id === slice);
  if (!known) return ["layout"];
  return known.groups.filter((group) => {
    const layout = layoutOf(slice, group);
    return layouts.some((l) => l.id === layout) && isVmsLayout(layout, kinds);
  });
}

function slicesOf(layouts: TreeLayout[], kinds: Kinds): SliceId[] {
  const inView = (view: string) =>
    [...kinds.values()].some((k) => k["x-ui-category"]?.some((c) => (c.view as string | undefined) === view));
  const known = SLICES.filter(
    (s) =>
      groupsOf(s.id, layouts, kinds).length &&
      (!s.view || inView(s.view)) &&
      (!s.needs || layouts.some((l) => l.id === s.needs)),
  );
  const own = layouts.filter((l) => !isVmsLayout(l.id, kinds));
  return [...known.map((s) => s.id), ...own.map((l): SliceId => `lay:${l.id}`)];
}
