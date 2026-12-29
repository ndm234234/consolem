import { useEffect } from "react";
import { useStore } from "zustand";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDomains } from "../../core/domain/domain";
import { pointerPath, type Path } from "../../core/draft/draft";
import { dropPaths, openDrafts, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import type { SectionPlan } from "../../core/kinds/section";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { keep } from "../../core/kept";
import { isCategory } from "./bookmarks/model";
import { findCategory, useCategoryProblems } from "./bookmarks/useCategories";
import { forgetTyped, hasBadEdit, mapEdits, mapsDraft, nameOf, orphans, providersOf, typed } from "./maps/draft";
import { hasProviders } from "./maps/finds";
import { isSecret, PROVIDERS, providerOf } from "./maps/model";
import { OfflineNote, OptionsNote } from "./OptionPlanNote";
import { POLICY_OWNER, refreshPolicy, settingOfStep } from "./optionsDraft";
import type { PageId } from "./pages";
import { SETTINGS } from "./settings";
import { useDomainSchema } from "./useSettings";

interface Spot {
  page: PageId;
  /** Место в адресе: опция или страница */
  option: string;
}
/** На какой странице правят это поле домена. */
function spotOf([top, name = "", ...rest]: Path): Spot | null {
  if (top !== "properties") return null;
  if (name === "export") return { page: "export", option: "export" };
  if (name === "mapProviders" || isSecret(name)) return { page: "maps", option: "maps" };
  if (isCategory(["properties", name, ...rest])) return { page: "marks", option: "marks" };
  const path = [name, ...rest];
  const own = SETTINGS.find((s) => s.property?.every((key, i) => key === (path[i] ?? key)));
  return own ? { page: own.page, option: own.id } : null;
}

const useDomainList = (): readonly Unit[] => useDomains().data ?? [];

/** Черновики доменов. И того, который уже удалили: его правки снимает план и говорит об этом. */
function useDomainDrafts() {
  const system = useSystem();
  const domains = useDomainList();
  const open = openDrafts(useDrafts((s) => s));
  const at = (uid: string) => domains.findIndex((d) => d.uid === uid);
  return Object.values(open)
    .filter((d) => isOf(system, d.base.kind, "core.domain/1"))
    .toSorted((a, b) => at(a.base.uid) - at(b.base.uid));
}

/** Правки и отказы на страницах «Опций» — во всех доменах, и в тех, что рельс сейчас не показывает. */
export function useOptionEdits() {
  const state = useDrafts((s) => s);
  const domains = useDomainList();
  const problems = useMapsProblems();
  const badMarks = useCategoryProblems();
  const spots = useDomainDrafts().flatMap(({ base, edits }) =>
    edits.flatMap((e) => {
      const spot = spotOf(e.path);
      return spot ? [{ uid: base.uid, ...spot }] : [];
    }),
  );
  const policy = (state.steps[POLICY_OWNER] ?? []).flatMap((s) => settingOfStep(s)?.page ?? []);
  const refused = domains.flatMap(({ uid }) =>
    (state.errors[uid] ?? []).flatMap((e) => spotOf(pointerPath(e.field ?? ""))?.page ?? []),
  );
  return {
    /** Есть ли правки страницы — у домена uid или у любого */
    edited: (page: PageId, uid?: string) =>
      spots.some((s) => s.page === page && (uid === undefined || s.uid === uid)) ||
      (uid === undefined && policy.includes(page)),
    /** Есть ли на странице ошибка */
    bad: (page: PageId) =>
      refused.includes(page) || (page === "maps" && problems.length > 0) || (page === "marks" && badMarks.length > 0),
  };
}

/** Поставщики карт, у которых есть негодное поле: «Главный офис — Google». */
function useMapsProblems(): string[] {
  const t = useT();
  const schema = useDomainSchema();
  const { kinds } = useSystem();
  const domains = useDomainList();
  const own = useStore(typed);
  const all = useDrafts((s) => s.drafts);
  if (!hasProviders(kinds)) return [];
  return domains.flatMap((d) => {
    const edits = mapEdits(all[d.uid]);
    if (!edits.length && !own[d.uid]) return [];
    const draft = mapsDraft(d, schema, own[d.uid], edits, t);
    return providersOf(d, schema, draft, t)
      .filter((p) => hasBadEdit(schema, draft, p))
      .map((p) => (domains.length > 1 ? t("maps.plan.at", { domain: d.name, name: nameOf(p, t) }) : nameOf(p, t)));
  });
}

/** Поставщика удалил другой администратор — его правок в плане больше нет. */
function useNoOrphans() {
  const domains = useDomainList();
  const all = useDrafts((s) => s.drafts);
  useEffect(() => {
    for (const d of domains) {
      const gone = orphans(d, mapEdits(all[d.uid]));
      if (gone.length)
        dropPaths(
          d.uid,
          gone.map((e) => e.path),
        );
    }
  }, [domains, all]);
}

export const optionsPlan: SectionPlan = {
  useOwners: () => {
    useNoOrphans();
    const policy = useDrafts((s) => s.steps[POLICY_OWNER]);
    const ids = useDomainDrafts().map((d) => d.base.uid);
    return policy?.length ? [...ids, POLICY_OWNER] : ids;
  },
  useProblem: () => {
    const t = useT();
    const maps = useMapsProblems();
    const marks = useCategoryProblems();
    const all = [
      maps.length && t("maps.broken", { list: maps.join(", ") }),
      marks.length && t("marks.problem", { list: marks.join(", ") }),
    ].filter(Boolean);
    return all.length ? all.join(". ") : null;
  },
  name: "rail.options",
  title: "opt.plan.title",
  note: "opt.plan.note",
  Note: OptionsNote,
  Untouched: OfflineNote,
  shared: "opt.plan.shared",
  dropped: "opt.plan.dropped",
  forget: forgetTyped,
  placeOf: (path, uid) => {
    const spot = spotOf(path);
    if (!spot) return null;
    // На этих страницах домен выбирают на месте
    if (spot.page === "export") keep("tpl.domain", uid);
    if (isCategory(path)) {
      keep("marks.domain", uid);
      // Прежний поиск спрятал бы строку, а в длинном списке её нашла бы не та страница
      keep(`marks.${uid}.q`, findCategory(uid, path[3] ?? ""));
      keep(`marks.${uid}.page`, 1);
    }
    if (spot.page === "maps") {
      keep("maps.domain", uid);
      const name = path[1] ?? "";
      const id = isSecret(name) ? providerOf(name) : PROVIDERS.find((p) => p === path[2]);
      if (id) keep(`maps.provider.${uid}`, id);
    }
    return { app: "sys", option: spot.option };
  },
  placeOfStep: (step) => {
    const setting = step.owner === POLICY_OWNER ? settingOfStep(step) : undefined;
    return setting ? { app: "sys", option: setting.id } : null;
  },
  refresh: refreshPolicy,
};
