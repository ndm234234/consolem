import { useEffect, useEffectEvent } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Icon } from "../../ui/Icon";
import { Licenses, LicensesHead } from "./licenses/Licenses";
import { setQuery, useTreeFilter } from "../../tree/filter";
import { useFoundHere } from "../../tree/foundCount";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { hitsOf, isPageHit } from "./find";
import { pageName, pagesOf, type Page } from "./pages";
import { useOptionEdits } from "./plan";
import { SETTINGS } from "./settings";
import { SettingsPage } from "./SettingsPage";
import { CloudPage } from "./cloud/CloudPage";
import { hasProviders, MAPS_FINDS, mapsFind } from "./maps/finds";
import { MapsPage } from "./maps/MapsPage";
import { TemplatePage } from "./template/TemplatePage";

const FIRST = "ntp";
const GROUPS = ["place", "domain", "license"] as const;

/** Открытая страница. Адрес — страница или опция на ней. */
function usePage() {
  const option = useNav((s) => s.place.option);
  const pages = pagesOf(useSystem());
  const id = SETTINGS.find((s) => s.id === option)?.page ?? (mapsFind(option) ? "maps" : option);
  return { page: pages.find((p) => p.id === (id ?? FIRST)) ?? pages[0], option, pages };
}

export function OptionsList() {
  const t = useT();
  const go = useNav((s) => s.go);
  const { page, pages } = usePage();
  const q = useTreeFilter((s) => s.q);
  const { kinds } = useSystem();
  const edits = useOptionEdits();
  const hits = (p: Page) =>
    p.id === "maps" && hasProviders(kinds)
      ? MAPS_FINDS.filter((f) => matches(q, t(f.label))).length
      : hitsOf(
          p,
          SETTINGS.filter((s) => s.page === p.id),
          q,
          t,
        ).length;
  const found = pages.filter((p) => isPageHit(p, q, t, pageName(p.id, t, kinds)) || hits(p) > 0);
  useFoundHere(found.length);
  return (
    <aside id="aside">
      <div className="tree" id="tree">
        {GROUPS.map((group) => {
          const own = found.filter((p) => p.group === group);
          if (!own.length) return null;
          return (
            <div key={group}>
              {group !== "license" && <div className="op-tg">{t(`opt.group.${group}`)}</div>}
              {own.map((p) => {
                const { id, icon } = p;
                const open = () => {
                  go({ app: "sys", option: id });
                };
                return (
                  <div
                    key={id}
                    className={id === page?.id ? "n on" : "n"}
                    role="button"
                    tabIndex={0}
                    aria-current={id === page?.id ? "page" : undefined}
                    onClick={open}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") open();
                    }}
                  >
                    <span className="tw" />
                    <span className="ici">
                      <Icon name={icon} />
                    </span>
                    <span className="nm">
                      <Marked text={pageName(id, t, kinds)} q={q} />
                    </span>
                    {edits.bad(id) ? (
                      <span className="draft-chip op-page-bad" title={t("opt.pageBad.tip")}>
                        {t("maps.mark.bad")}
                      </span>
                    ) : (
                      edits.edited(id) && (
                        <span className="draft-chip" title={t("opt.pageEdited.tip")}>
                          {t("card.draft")}
                        </span>
                      )
                    )}
                    {!isPageHit(p, q, t, pageName(id, t, kinds)) && (
                      <span className="op-tcnt" title={t("opt.hits")}>
                        {hits(p)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
        {!found.length && (
          <div className="n n-more">
            <span className="tw" />
            <span className="nm sub">{t("common.nothing")}</span>
          </div>
        )}
      </div>
    </aside>
  );
}

export function Options() {
  const t = useT();
  const { page, option } = usePage();
  const { kinds } = useSystem();
  const q = useTreeFilter((s) => s.q);
  const linked = useNav((s) => s.flash);
  // Ссылка ведёт к опции, а текст поиска, который остался от дерева, её прячет
  const reveal = useEffectEvent(() => {
    const target = SETTINGS.find((s) => s.id === option);
    if (q && page && target && !hitsOf(page, [target], q, t).length) setQuery("");
  });
  useEffect(() => {
    reveal();
  }, [linked]);
  if (!page) return null;
  return (
    <>
      <div className="hd">
        <div className="cr">{t("rail.options")}</div>
        <div className="hd-act">
          <h1 className="hd-ti">
            <span className="hd-ic">
              <Icon name={page.icon} />
            </span>
            {pageName(page.id, t, kinds)}
          </h1>
        </div>
        {page.id === "lic" ? <LicensesHead /> : <p className="sub">{t(`opt.sub.${page.group}`)}</p>}
      </div>
      {page.id === "cloud" ? (
        <CloudPage />
      ) : page.id === "export" ? (
        <TemplatePage />
      ) : page.id === "maps" && hasProviders(kinds) ? (
        <MapsPage key={option} target={option} />
      ) : (
        <div className="sc op-page">
          {page.id === "lic" ? <Licenses /> : <SettingsPage key={page.id} page={page} target={option} />}
        </div>
      )}
    </>
  );
}
