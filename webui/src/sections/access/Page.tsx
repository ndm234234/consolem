import { Fragment, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useArrivedTimer } from "../../core/nav/arrived";
import { useNav } from "../../core/nav/nav";
import { useAccess } from "./AccessProvider";
import { DraftBar } from "./DraftBar";
import { useLanded } from "./landing";
import { SpreadNote } from "./SpreadNote";
import { useCatalogs } from "./useCatalogs";
import { useIssues } from "./useIssues";
import { useGo } from "./useGo";

export interface Tab {
  id: string;
  label: ReactNode;
}
interface Props {
  /** Путь: узел раздела и подпись; "" — начало раздела */
  crumbs?: readonly (readonly [node: string, label: ReactNode])[];
  /** Черта и после последнего узла пути */
  crumbsOpen?: boolean;
  title: ReactNode;
  icon?: ReactNode;
  sub?: ReactNode;
  tabs?: readonly Tab[];
  /** Своё на месте вкладок */
  under?: ReactNode;
  tab?: string;
  onTab?: (id: string) => void;
  actions?: ReactNode;
  children: ReactNode;
}
/** Страница раздела: путь, заголовок, черновик, вкладки. */
export function Page({ crumbs = [], crumbsOpen, title, icon, sub, tabs, under, tab, onTab, actions, children }: Props) {
  const t = useT();
  const go = useGo();
  const { can } = useSystem();
  const { changed, canApply } = useAccess();
  const flash = useNav((s) => s.flash);
  const landed = useLanded();
  useArrivedTimer();
  return (
    <>
      <div className="hd">
        {crumbs.length > 0 && (
          <div className="cr">
            {crumbs.map(([node, label], i) => (
              <Fragment key={node}>
                {i > 0 && <span className="cr-sep">/</span>}
                <button type="button" className="cr-link" onClick={() => go(node || "roles")}>
                  {label}
                </button>
              </Fragment>
            ))}
            {crumbsOpen && <span className="cr-sep">/</span>}
          </div>
        )}
        <div className="hd-act">
          <h1 key={flash} className={`hd-ti ${landed}`}>
            {icon && <span className="hd-ic">{icon}</span>}
            {title}
          </h1>
          {changed && <DraftBar />}
          {actions}
        </div>
        {sub && <p className="sub">{sub}</p>}
        {under && <div className="tabs">{under}</div>}
        {tabs && (
          <div className="tabs acc-tabs" role="tablist" aria-label={t("rail.access")}>
            {tabs.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === tab}
                className={id === tab ? `tab on ${landed}` : "tab"}
                onClick={() => onTab?.(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="sc">
        <SpreadNote />
        {canApply && !can("applyAccess") && <div className="nt">{t("rights.limited")}</div>}
        {children}
      </div>
    </>
  );
}

/** Страница-список: вкладки раздела. */
export function ListPage({
  at,
  title,
  sub,
  actions,
  children,
}: Pick<Props, "sub" | "actions" | "children"> & { at: string; title?: ReactNode }) {
  const t = useT();
  const go = useGo();
  const { can } = useSystem();
  const catalogs = useCatalogs() === true;
  const count = useIssues().length;
  const tabs: [string, MessageKey][] = [
    ["roles", "access.roles"],
    ["users", "access.users"],
    ...(can("listAccessGroups") ? ([["ugroups", "access.groups"]] as [string, MessageKey][]) : []),
    ...(catalogs ? ([["cats", "lists.tab.cats"]] as [string, MessageKey][]) : []),
    ["folders", "access.folders"],
    ...(can("listAccessKeys") ? ([["keys", "access.keys"]] as [string, MessageKey][]) : []),
    ["check", "access.check"],
  ];
  return (
    <Page
      title={title ?? t("rail.access")}
      sub={sub ?? t("access.intro")}
      tab={at}
      tabs={tabs.map(([id, key]) => ({
        id,
        label: (
          <>
            {t(key)}
            {id === "check" && count > 0 && (
              <>
                {" "}
                <span className="acc-tabcnt warn">{count}</span>
              </>
            )}
          </>
        ),
      }))}
      onTab={(id) => go(id, undefined, false)}
      actions={actions}
    >
      {children}
    </Page>
  );
}
/** Единственная карточка вкладки: заголовок повторял бы вкладку, поэтому имя — только для чтения с экрана. */
export function PlainCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="card" aria-label={label}>
      <div className="cb">{children}</div>
    </section>
  );
}
export function Card({ title, head, children }: { title: ReactNode; head?: ReactNode; children: ReactNode }) {
  return (
    <div className="card">
      <div className="ch">
        {title}
        {head}
      </div>
      <div className="cb">{children}</div>
    </div>
  );
}
