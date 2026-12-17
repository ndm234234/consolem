import { useEffect, useMemo, useRef, useState } from "react";
import { useDomainChoice } from "../../core/domain/domain";
import { keep, useKept } from "../../core/kept";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { matches } from "../../ui/pages";
import { FilterSearch } from "../../ui/FilterSearch";
import { useAccess } from "./AccessProvider";
import { dropException, setObjectLevels, together, type LevelEdit } from "./edits";
import { useFlashKey } from "./flash";
import { roleLevel, type Target } from "./levels";
import { standing, undoOf, withCamera } from "./linked";
import { roleOf, type AccessRole } from "./model";
import { ObjectBulk } from "./ObjectBulk";
import { countsOf, FACTS, filtered, isEmpty, type Facts, type ObjectFilter } from "./objectFilter";
import { ObjectFilterBar } from "./ObjectFilterBar";
import { ObjectGroup, PORTION } from "./ObjectGroup";
import { ObjectRow } from "./ObjectRow";
import "./objects.css";
import { flat, range, treeOf, type TreeGroup } from "./objectTree";
import { Card } from "./Page";
import { useDomainTargets, useExceptions, useTargetsRead } from "./targets";
import { useDomainName } from "./useDomainName";
import { useGo } from "./useGo";
import { useRich } from "./useRich";
import { useLabel, useWords } from "./useWords";

interface Props {
  role: AccessRole;
  locked: boolean;
}
/** Роль, «Исключения»: значение для одного объекта вместо значения его папок. */
export function RoleExceptions({ role, locked }: Props) {
  const t = useT();
  const problemText = useProblemText();
  const targets = useRoleTargets(role);
  const { error, isFetching, refetch } = useTargetsRead();
  if (role.global.unr) return <div className="nt">{t("access.adminExceptions")}</div>;
  return (
    <>
      <p className="acc-hint">{t("access.exceptionsHint")}</p>
      {targets ? (
        <Objects role={role} locked={locked} targets={targets} />
      ) : error ? (
        <div className="nt err" role="status">
          {t("access.obj.unreadable", { reason: problemText(error) })}{" "}
          <Button small busy={isFetching} onClick={() => void refetch()}>
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <p className="sub">{t("common.loading")}</p>
      )}
    </>
  );
}
/** Объекты домена; исключения роли — все, даже если перечень большой системы прочитан не целиком. */
function useRoleTargets(role: AccessRole): readonly Target[] | undefined {
  const all = useDomainTargets();
  const exceptions = useExceptions();
  const domain = useDomainChoice();
  return useMemo(() => {
    if (!all) return undefined;
    const known = new Set(all.map((x) => x.id));
    const rest = (exceptions ?? []).filter(
      (x) => role.objectAccess[x.id] && !known.has(x.id) && (!domain || !x.domain || x.domain === domain),
    );
    return rest.length ? [...all, ...rest] : all;
  }, [all, exceptions, domain, role.objectAccess]);
}

/**
 * Признаки объектов словами экрана — по применённым правам: правка в черновике строку из отбора не уводит, и в большой
 * системе тысячи объектов не считаются заново на каждую правку.
 */
function useFacts(role: AccessRole, targets: readonly Target[]): ReadonlyMap<string, Facts> {
  const t = useT();
  const words = useWords();
  const label = useLabel();
  const system = useSystem();
  const { world } = useAccess();
  return useMemo(() => {
    const names = new Map<string, string>();
    const nameOf = ({ kind }: Target) => {
      const own = isOf(system, kind, "vms.archive/1") ? "archive" : kind;
      const name = names.get(kind) ?? label("object", own, system.kinds.get(kind)?.label);
      names.set(kind, name);
      return name;
    };
    return new Map(
      targets.map((x): [string, Facts] => {
        const [cls = ""] = x.classes;
        const at = roleLevel(world.rules, world.folders, role, x, cls);
        const from = x.classes.some((c) => role.objectAccess[x.id]?.[c]) ? "object" : at.from;
        return [
          x.id,
          {
            type: nameOf(x),
            level: words.level(cls, at.level),
            source: t(`access.eff.from.${from}`),
            ...(x.start && { start: t(`rules.start.${x.start}`) }),
            ...(x.server && { link: t(x.server.offline ? "access.obj.offline" : "access.obj.online") }),
          },
        ];
      }),
    );
  }, [targets, role, world, words, label, system, t]);
}

type View = "exceptions" | "all";
// Больше найденного сразу не раскрываем: группы говорят, сколько в них
const OPEN_MAX = 150;
function Objects({ role, locked, targets }: Props & { targets: readonly Target[] }) {
  const t = useT();
  const go = useGo();
  const rich = useRich();
  const domain = useDomainName();
  const { cut } = useTargetsRead();
  const { world, server, change } = useAccess();
  const { rules, folders } = world;
  const [view, setView] = useKept<View>("acc:objects.view", "exceptions", role.id);
  const [q, setQ] = useKept("acc:objects.q", "", role.id);
  const [filter, setFilter] = useKept<ObjectFilter>("acc:objects.filter", {}, role.id);
  const [open, setOpen] = useKept<Readonly<Record<string, boolean>>>("acc:objects.open", {}, role.id);
  const [limits, setLimits] = useState<Readonly<Record<string, number>>>({});
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [like, setLike] = useState<string | null>(null);
  // Поиск и отбор, с которых ушли в «Применить к другим…»: потом вернуть
  const [asked, setAsked] = useState<{ q: string; filter: ObjectFilter } | null>(null);
  const [along, setAlong] = useState<{ camera: string; made: LevelEdit[]; undo: LevelEdit[] } | null>(null);
  const lastPick = useRef<string | null>(null);
  const stays = along ? standing(role, along.made) : [];

  // Пришли по ссылке на объект: показать его, что бы ни было отобрано
  const key = useFlashKey();
  const aim = key?.startsWith(`obj|${role.id}|`) ? key.slice(`obj|${role.id}|`.length) : null;
  const weak = key === `weak|${role.id}`;
  const [aimed, setAimed] = useState<string | null>(null);
  if (aim && aim !== aimed) setAimed(aim);
  const aimView: View | null = weak || (aim && role.objectAccess[aim]) ? "exceptions" : aim ? "all" : null;
  useEffect(() => {
    if (!aimView) return;
    keep("acc:objects.view", aimView, role.id);
    keep("acc:objects.q", "", role.id);
    keep("acc:objects.filter", {}, role.id);
  }, [aimView, role.id]);

  const facts = useFacts(roleOf(server, role.id) ?? role, targets);
  const sample = useMemo(() => (like === null ? undefined : targets.find((x) => x.id === like)), [targets, like]);
  const alongCamera = stays.length > 0 ? along?.camera : undefined;
  const exceptions = useMemo(
    () => targets.filter((x) => role.objectAccess[x.id] !== undefined || x.id === alongCamera),
    [targets, role, alongCamera],
  );
  const inView = useMemo(() => {
    if (!sample) return view === "all" ? targets : exceptions;
    const levelOf = (x: Target, cls: string) => roleLevel(rules, folders, role, x, cls).level;
    return targets.filter(
      (x) =>
        x.id !== sample.id &&
        x.kind === sample.kind &&
        x.classes.some((c) => sample.classes.includes(c) && levelOf(x, c) !== levelOf(sample, c)),
    );
  }, [sample, view, targets, exceptions, rules, folders, role]);
  const word = q.trim();
  const searched = useMemo(
    () =>
      word ? inView.filter((x) => matches(word, x.short ?? "", x.name, facts.get(x.id)?.type, x.server?.name)) : inView,
    [inView, word, facts],
  );
  const found = useMemo(() => filtered(searched, facts, filter), [searched, facts, filter]);
  const groups = useMemo(() => treeOf(rules, targets, new Set(found.map((x) => x.id))), [rules, targets, found]);
  const narrowed = view === "exceptions" || !!sample || !!word || !isEmpty(filter);
  const isOpen = (g: TreeGroup) =>
    (aimed !== null && g.found.some((x) => x.id === aimed)) ||
    (open[g.id] ?? (g.kind === "start" || (narrowed && found.length <= OPEN_MAX)));
  const limit = (g: TreeGroup) =>
    Math.max(limits[g.id] ?? PORTION, aimed === null ? 0 : g.rows.findIndex((r) => r.target.id === aimed) + 1);

  const put = (ids: readonly string[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids)
      if (on) next.add(id);
      else next.delete(id);
    setPicked(next);
  };
  const visible = () => {
    const rows = (g: TreeGroup): string[] =>
      isOpen(g)
        ? [...g.kids.flatMap(rows), ...g.rows.slice(0, limit(g)).flatMap((r) => (r.context ? [] : r.target.id))]
        : [];
    return groups.flatMap(rows);
  };
  const reset = () => {
    setPicked(new Set());
    setLike(null);
    lastPick.current = null;
    if (!asked) return;
    setQ(asked.q);
    setFilter(asked.filter);
    setAsked(null);
  };
  const show = (next: View) => {
    reset();
    setAimed(null);
    setView(next);
  };
  const remember = (camera: Target, made: LevelEdit[]) => {
    setAlong(made.length ? { camera: camera.id, made, undo: undoOf(role, made) } : null);
    return made;
  };
  const setLevel = (x: Target, cls: string, level: string) =>
    change(
      setObjectLevels(role.id, [
        { object: x.id, cls, level },
        ...(cls === x.classes[0] ? remember(x, withCamera(rules, role, x, level, targets)) : []),
      ]),
    );
  // «Убрать» снимает всё исключение камеры; рядом говорим только о её микрофонах
  const drop = (x: Target) => {
    const mics = withCamera(rules, role, x, "", targets).filter((e) => e.object !== x.id);
    change(together(setObjectLevels(role.id, remember(x, mics)), dropException(role.id, x.id)));
  };
  const names = useMemo(() => new Map(targets.map((x) => [x.id, x.name])), [targets]);
  const first = sample
    ? Object.fromEntries(sample.classes.map((c) => [c, roleLevel(rules, folders, role, sample, c).level]))
    : {};

  const rows = flat(groups).length > 0;
  return (
    <Card
      title={t("access.titleIn", { title: t("access.exceptions"), domain })}
      head={
        <div className="rl-seg obj-view" role="group" aria-label={t("access.obj.view")}>
          {(["exceptions", "all"] as const).map((id) => (
            <button
              key={id}
              type="button"
              className={id === view && !sample ? "on" : undefined}
              aria-pressed={id === view && !sample}
              onClick={() => show(id)}
            >
              {t(`access.obj.view.${id}`, { n: id === "all" ? targets.length : exceptions.length })}
            </button>
          ))}
        </div>
      }
    >
      {cut && <div className="nt">{t("access.obj.cut", { n: targets.length })}</div>}
      {sample && (
        <div className="nt obj-like">
          <span>{rich("access.obj.likeNote", { name: sample.name, n: inView.length })}</span>
          <Button small onClick={reset}>
            {t("common.cancel")}
          </Button>
        </div>
      )}
      {inView.length > 0 && (
        <FilterSearch
          value={q}
          placeholder={t("access.obj.search")}
          onChange={setQ}
          on={!isEmpty(filter)}
          has={FACTS.some((id) => countsOf(inView, facts, {}, id).length > 1)}
          panel={(folded) => (
            <ObjectFilterBar
              folded={folded}
              list={searched}
              shown={found.length}
              facts={facts}
              value={filter}
              onChange={setFilter}
            />
          )}
        />
      )}
      {!locked && inView.length > 0 && (picked.size > 0 || sample) && (
        <ObjectBulk
          key={like ?? ""}
          role={role}
          targets={targets}
          found={found}
          picked={picked}
          first={first}
          onPick={put}
          onDone={reset}
        />
      )}
      {!inView.length ? (
        <div className="acc-empty">
          <p>{t(sample ? "access.obj.likeNone" : "access.noExceptions")}</p>
          {!sample && <Button onClick={() => show("all")}>{t("access.obj.showAll")}</Button>}
        </div>
      ) : !rows ? (
        <p className="sub">{t("common.nothing")}</p>
      ) : (
        <table className="acc-tbl eff-tree obj-tbl">
          <thead>
            <tr>
              {!locked && <th className="acc-ck" />}
              <th className="obj-name">{t("access.obj.head")}</th>
              <th>{t("access.exceptionHead")}</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <ObjectGroup
                key={g.id}
                group={g}
                locked={locked}
                picked={picked}
                isOpen={isOpen}
                limit={limit}
                onToggle={(x) => {
                  setAimed(null);
                  setOpen({ ...open, [x.id]: !isOpen(x) });
                }}
                onMore={(x, n) => setLimits({ ...limits, [x.id]: n })}
                onPick={put}
                row={(r) => {
                  const x = r.target;
                  return (
                    <ObjectRow
                      key={x.id}
                      role={role}
                      row={r}
                      locked={locked}
                      picked={picked.has(x.id)}
                      along={
                        alongCamera === x.id ? stays.map((e) => ({ ...e, name: names.get(e.object) ?? e.object })) : []
                      }
                      onPick={(on, shift) => {
                        put(shift ? range(visible(), lastPick.current, x.id) : [x.id], on);
                        lastPick.current = x.id;
                      }}
                      onLevel={(cls, level) => setLevel(x, cls, level)}
                      onDrop={() => drop(x)}
                      onLike={() => {
                        reset();
                        setAsked(asked ?? { q, filter });
                        setQ("");
                        setFilter({});
                        setLike(x.id);
                      }}
                      onUndo={() => {
                        if (!along) return;
                        const back = along.undo.filter((e) =>
                          stays.some((x) => x.object === e.object && x.cls === e.cls),
                        );
                        change(setObjectLevels(role.id, back));
                      }}
                    />
                  );
                }}
              />
            ))}
          </tbody>
        </table>
      )}
      <p className="sub obj-export">
        {rich("access.obj.export", {
          link: (
            <button type="button" className="lk" onClick={() => go(`role:${role.id}`, "global")}>
              {t("access.functions")}
            </button>
          ),
        })}
      </p>
    </Card>
  );
}
