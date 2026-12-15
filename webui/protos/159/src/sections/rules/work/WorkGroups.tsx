import { useState, type CSSProperties, type ReactNode } from "react";
import { pageOption, type Page } from "../../../core/nav/rulesPage";
import { Chevron } from "../../../ui/Chevron";
import { Icon } from "../../../ui/Icon";
import { Marked } from "../../../ui/Marked";
import { matches } from "../../../ui/pages";
import { usePage } from "../view";
import { createScenario, isFresh, nowOf, usedBy, useDraft, useWork } from "./data";
import { useNouns, useProto } from "./names";
import "./work.css";

/** Сценарии и библиотека, которые остались по запросу поиска. */
export function useWorkFound(q: string) {
  const { scenarios, parts, runs } = useWork();
  const { whole, part } = useNouns();
  const panel = useProto((s) => s.panel);
  const { page } = usePage();
  const [shown, setShown] = useState<boolean | null>(null);
  const self = matches(q, part.many);
  const foundParts = parts.filter((p) => self || matches(q, p.name, p.id));
  const foundScenarios = scenarios.filter((s) => matches(q, whole.many) || matches(q, s.name, s.id));
  const open = q !== "" || (shown ?? (page.type === "part" && panel === "b"));
  const library = self || foundParts.length > 0;
  const rows = panel === "a" || (panel === "b" && open) || (panel === "c" && q !== "");
  const places = [
    ...foundScenarios.map(({ id }) => pageOption({ type: "scenario", id })),
    ...(rows ? foundParts.map(({ id }) => pageOption({ type: "part", id })) : []),
    ...(library && panel !== "a" ? ["library"] : []),
  ];
  return {
    panel,
    open,
    library,
    parts: foundParts,
    scenarios: foundScenarios,
    group: foundScenarios.length > 0 || matches(q, whole.many),
    all: { scenarios, parts, runs },
    places,
    onToggle: () => setShown(!open),
  };
}
type Found = ReturnType<typeof useWorkFound>;

interface RowProps {
  page: Page;
  icon: ReactNode;
  label: ReactNode;
  title: string;
  count?: number | undefined;
  level?: number;
  mark?: ReactNode;
  open?: boolean;
  onToggle?: () => void;
}
function Row({ page, icon, label, title, count, level = 0, mark, open, onToggle }: RowProps) {
  const at = usePage();
  const current = pageOption(at.page) === pageOption(page);
  return (
    <div
      className={current ? "n on" : "n"}
      style={{ "--l": level } as CSSProperties}
      role="treeitem"
      title={title}
      aria-selected={current}
      {...(onToggle && { "aria-expanded": open })}
      tabIndex={0}
      onClick={() => at.open(page)}
      onKeyDown={(e) => {
        if (e.key === "Enter") at.open(page);
        if (onToggle && e.key === (open ? "ArrowLeft" : "ArrowRight")) onToggle();
      }}
    >
      <span
        className="tw"
        onClick={(e) => {
          if (!onToggle) return;
          e.stopPropagation();
          onToggle();
        }}
      >
        {onToggle && <Chevron open={open ?? false} />}
      </span>
      <span className="ici">{icon}</span>
      <span className="nm">{label}</span>
      {mark}
      <span className="n-meta">
        <span className="n-cnt">{count === 0 ? null : count}</span>
        <span className="n-tail" />
        <span className="n-fav" />
        <span className="n-menu" />
      </span>
    </div>
  );
}
function PartRows({ found, q, level = 0 }: { found: Found; q: string; level?: number }) {
  return found.parts.map((p) => {
    const uses = usedBy(p.id, found.all.scenarios);
    return (
      <Row
        key={p.id}
        page={{ type: "part", id: p.id }}
        level={level}
        icon={<Icon name="puzzle" size={18} />}
        label={<Marked text={p.name} q={q} />}
        title={`${p.name}\n${p.id}\n${uses.length ? `Используют: ${uses.map((s) => s.name).join(", ")}` : "Не используется"}`}
        count={uses.length}
      />
    );
  });
}
interface HeadProps {
  name: string;
  count: number;
  add?: { label: string; run: () => void };
}
function GroupHead({ name, count, add }: HeadProps) {
  return (
    <div className="n rl-grp">
      <span className="tw" />
      <span className="nm">{name}</span>
      {add && (
        <button type="button" className="btn s btn-icon" aria-label={add.label} title={add.label} onClick={add.run}>
          <Icon name="plus" />
        </button>
      )}
      <span className="n-meta">
        <span className="n-cnt">{count}</span>
        <span className="n-tail" />
        <span className="n-fav" />
        <span className="n-menu" />
      </span>
    </div>
  );
}

/** Варианты Б и В: библиотека — строкой рядом с «Расписаниями». */
export function LibraryRows({ found, q }: { found: Found; q: string }) {
  const { part } = useNouns();
  if (!found.library || found.panel === "a") return null;
  const tree = found.panel === "b";
  return (
    <>
      <Row
        page={{ type: "library" }}
        icon={<Icon name="puzzle" size={18} />}
        label={<Marked text={part.many} q={q} />}
        title={`${part.many}: что запускают сценарии`}
        count={found.all.parts.length}
        {...(tree && found.all.parts.length > 0 && { open: found.open, onToggle: found.onToggle })}
      />
      {(tree ? found.open : q !== "") && <PartRows found={found} q={q} level={1} />}
    </>
  );
}
/** Группа сценариев под правилами; в варианте А за ней — группа частей. */
export function WorkGroups({ found, q }: { found: Found; q: string }) {
  const { whole, part } = useNouns();
  const { open } = usePage();
  const all = useDraft((d) => d);
  return (
    <>
      {found.group && (
        <div role="group" aria-label={whole.many}>
          <GroupHead
            name={whole.many}
            count={found.scenarios.length}
            add={{
              label: `Создать ${whole.acc}`,
              run: () => open({ type: "scenario", id: createScenario(`${whole.one} без имени`) }),
            }}
          />
          {found.scenarios.map((s) => {
            const runs = found.all.runs.filter((r) => r.scenario === s.id);
            const now = runs.filter((r) => r.state === "now");
            const at = now.map((r) => nowOf(r.trace)?.part);
            return (
              <Row
                key={s.id}
                page={{ type: "scenario", id: s.id }}
                icon={<Icon name={s.enabled ? "circle-play" : "circle-pause"} size={18} />}
                label={<Marked text={s.name} q={q} />}
                title={[s.name, s.id, s.about, now.length && `Идут сейчас: ${at.length}`].filter(Boolean).join("\n")}
                count={runs.length}
                mark={
                  isFresh(s.id, all) ? (
                    <span className="sub wk-new">не создан</span>
                  ) : (
                    now.length > 0 && <span className="wk-live">идут: {now.length}</span>
                  )
                }
              />
            );
          })}
        </div>
      )}
      {found.panel === "a" && found.parts.length > 0 && (
        <div role="group" aria-label={part.many}>
          <GroupHead name={part.many} count={found.parts.length} />
          <PartRows found={found} q={q} />
        </div>
      )}
    </>
  );
}
