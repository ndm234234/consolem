import { keep, useKept } from "../../core/kept";
import { useDeferredValue, useMemo } from "react";
import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { matches } from "../../ui/pages";
import { FilterSearch } from "../../ui/FilterSearch";
import { useAccess } from "./AccessProvider";
import { Digest } from "./Digest";
import { EffectiveFilter, useDims } from "./EffectiveFilter";
import { hits, valuesOf, type EffFilter } from "./effectiveHits";
import { EffectiveList } from "./EffectiveList";
import { EffectiveMatrix } from "./EffectiveMatrix";
import { effectiveRows, effectiveTree, type EffRow } from "./effRows";
import { EffectiveTree, keysOf } from "./EffectiveTree";
import type { User } from "./model";
import { Card } from "./Page";
import { activeRoles } from "./people";
import { useDomainTargets } from "./targets";
import { useDomainName } from "./useDomainName";
import { useObjectKind } from "./useObjectKind";
import { NodeLink } from "./UserParts";
import { useIsLimited } from "./useSchedules";
import { useWords } from "./useWords";

/** Пользователь, «Итоговый доступ»: что он видит и может со всеми своими ролями. */
export function EffectiveAccess({ user }: { user: User }) {
  const t = useT();
  const words = useWords();
  const domain = useDomainName();
  const { state, world, today } = useAccess();
  const isLimited = useIsLimited();
  const targets = useDomainTargets();
  const rows = useMemo(() => targets && effectiveRows(world, state, user, targets), [targets, world, state, user]);
  const owner = `${user.id}|${useDomainChoice() ?? ""}`;
  const [view, setView] = useKept<"tree" | "roles">("acc:eff.view", "tree");
  const [filter, setFilter] = useKept<EffFilter>("acc:eff.filter", {}, owner);
  const [q, setQ] = useKept("acc:eff.find", "", owner);
  if (!rows) return <p className="sub">{t("common.loading")}</p>;
  const roles = activeRoles(state, user, today);
  const many = roles.length > 1;
  const schedules = [...new Set(roles.filter(isLimited).map((r) => words.schedule?.(r, true)))];
  // Отбор сменили — список с первой страницы
  const search = (next: string) => {
    setQ(next);
    keep("acc:eff.page", 1);
  };
  const narrow = (next: EffFilter) => {
    setFilter(next);
    keep("acc:eff.page", 1);
  };
  const pick = (next: EffFilter) => {
    setView("tree");
    search("");
    narrow(next);
  };
  return (
    <>
      <div className="acc-bar">
        <div className="acc-roles-of">
          <label>{t("access.activeRoles")}</label>
          {roles.map((r) => (
            <span key={r.id} className="acc-chip">
              <NodeLink node={`role:${r.id}`} tab="global">
                {r.name}
              </NodeLink>
            </span>
          ))}
          {!roles.length && <span className="sub">{t("access.none")}</span>}
        </div>
        <span className="sub">{t("access.domainAside", { domain })}</span>
      </div>
      <Digest user={user} rows={rows} onPick={pick} />
      {many && (
        <div className="acc-subnav eff-views" role="tablist" aria-label={t("access.view")}>
          {(["tree", "roles"] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              className={view === id ? "acc-pill on" : "acc-pill"}
              onClick={() => setView(id)}
            >
              {t(id === "tree" ? "access.byFolders" : "access.byRoles")}
            </button>
          ))}
        </div>
      )}
      {many && view === "roles" ? (
        <EffectiveMatrix rows={rows} roles={roles} onPick={pick} />
      ) : (
        <Objects owner={owner} rows={rows} many={many} filter={filter} onFilter={narrow} q={q} onSearch={search} />
      )}
      <details className="eff-rule">
        <summary>{t("access.howCounted")}</summary>
        <div className="nt">
          {[t("access.howCountedNote"), schedules.length && t("access.howSchedule", { list: schedules.join("; ") })]
            .filter(Boolean)
            .join(". ")}
        </div>
      </details>
    </>
  );
}

interface ObjectsProps {
  /** Чей итог */
  owner: string;
  rows: readonly EffRow[];
  many: boolean;
  filter: EffFilter;
  onFilter: (filter: EffFilter) => void;
  q: string;
  onSearch: (q: string) => void;
}
/** Объекты итога: деревом, а найденное — списком. */
function Objects({ owner, rows, many, filter, onFilter, q, onSearch }: ObjectsProps) {
  const t = useT();
  const dims = useDims();
  const kind = useObjectKind();
  const domain = useDomainName();
  const { folders } = useAccess().world;
  const [flat, setFlat] = useKept("acc:eff.flat", true, owner);
  const nodes = useMemo(() => effectiveTree(folders, rows), [folders, rows]);
  const [open, setOpen] = useKept<ReadonlySet<string>>(
    "acc:eff.open",
    new Set(nodes.filter((n) => n.kind === "domain").map((n) => n.key)),
    owner,
  );
  const word = useDeferredValue(q.trim());
  const scope = word ? rows.filter(({ target: x }) => matches(word, x.short, x.name, kind(x).name)) : rows;
  const found = scope.filter((r) => hits(dims, r, filter));
  const filtering = !!word || Object.values(filter).some(Boolean);
  const asList = filtering && flat;
  const act = (label: string, onClick: () => void, off = false) => (
    <button type="button" className="lk lk-act" disabled={off} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <>
      <Card
        title={t("access.titleIn", { title: t(asList ? "access.foundObjects" : "access.foldersObjects"), domain })}
        head={
          <span className="eff-treeact">
            {filtering
              ? act(t("access.asList"), () => setFlat(true), flat)
              : act(t("access.openAll"), () => setOpen(new Set(keysOf(nodes))))}
            {" · "}
            {filtering
              ? act(t("access.inTree"), () => setFlat(false), !flat)
              : act(t("access.shutAll"), () => setOpen(new Set()))}
          </span>
        }
      >
        <FilterSearch
          value={q}
          placeholder={t("access.checkObject")}
          onChange={onSearch}
          on={Object.values(filter).some(Boolean)}
          has={dims.some((dim) => valuesOf(dims, dim, rows, {}).length > 1)}
          panel={(folded) => (
            <EffectiveFilter folded={folded} dims={dims} rows={scope} value={filter} onChange={onFilter} />
          )}
        />
        {asList ? (
          <EffectiveList rows={found} many={many} empty={t(scope.length ? "access.noObjects" : "common.nothing")} />
        ) : found.length ? (
          <EffectiveTree
            nodes={nodes}
            many={many}
            found={filtering ? new Set(found) : null}
            open={open}
            onToggle={(key) => {
              const next = new Set(open);
              if (!next.delete(key)) next.add(key);
              setOpen(next);
            }}
          />
        ) : (
          <p className="sub">{t("common.nothing")}</p>
        )}
      </Card>
    </>
  );
}
