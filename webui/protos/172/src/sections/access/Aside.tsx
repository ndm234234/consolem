import { useKept } from "../../core/kept";
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { useTreeFilter } from "../../tree/filter";
import { useFoundHere } from "../../tree/foundCount";
import { Button } from "../../ui/Button";
import { Chevron } from "../../ui/Chevron";
import { Icon, type IconName } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { matches } from "../../ui/pages";
import { toast } from "../../ui/toasts";
import { useFreeKeys } from "../../ui/useFreeKeys";
import { AccessProvider, useAccess } from "./AccessProvider";
import { chain, type Folder } from "./levels";
import { editedIds, editedRoles, editedUsers } from "./changes";
import { keysQuery } from "./data";
import { FoundSteps } from "./FoundSteps";
import { startGroup } from "./GroupDialog";
import { holders, isActive } from "./people";
import { clearPicks, type PickKind } from "./pickStore";
import { between } from "./rowOrder";
import { PORTION, SHOWN, treeLines, type Line } from "./treeLines";
import { CreateMenu, TreeMenu } from "./TreeMenu";
import { Ici } from "./Ici";
import { catalogOf, groupOf, roleOf, userOf } from "./model";
import { useLanded } from "./landing";
import { useCatalogs } from "./useCatalogs";
import { useGo } from "./useGo";
import { useIssues } from "./useIssues";
import { usePicks } from "./usePicks";
import { useAgo, useWords } from "./useWords";
import { useStartUser } from "./useLoginRules";
import { startWizard } from "./wizardStore";

export function Aside() {
  return (
    <aside id="aside">
      <AccessProvider wait={null}>
        <Create />
        <Tree />
      </AccessProvider>
    </aside>
  );
}

function Create() {
  const t = useT();
  const { can } = useSystem();
  const startUser = useStartUser();
  if (!can("applyAccess")) return null;
  const button = (label: string, title: string, onClick: () => void) => (
    <Button small title={title} onClick={onClick}>
      <Icon name="plus" />
      {label}
    </Button>
  );
  return (
    <div className="box">
      <div className="acc-create" role="toolbar" aria-label={t("access.add")}>
        {button(t("access.role"), t("access.newRole"), () => startWizard("role"))}
        {button(t("access.user"), t("access.newUser"), () => startUser())}
        {can("listAccessGroups") && button(t("access.group"), t("access.newGroup"), () => startGroup())}
      </div>
    </div>
  );
}

/** Во время поиска: что человек свернул и раскрыл, сколько строк веток видно и какой результат открыт. */
interface Search {
  q: string;
  flipped: ReadonlySet<string>;
  portions: Readonly<Record<string, number>>;
  /** Ключ строки последнего шага */
  at: string;
}
const search = (q: string): Search => ({ q, flipped: new Set(), portions: {}, at: "" });
const flip = (of: ReadonlySet<string>, key: string) => {
  const next = new Set(of);
  if (!next.delete(key)) next.add(key);
  return next;
};

function Tree() {
  const t = useT();
  const go = useGo();
  const { can, limits } = useSystem();
  const catalogs = useCatalogs() === true;
  const { state, world } = useAccess();
  const domain = useDomainChoice();
  const at = useNav((s) => s.place.node) ?? "roles";
  const q = useTreeFilter((s) => s.q).trim();
  // Корни папок раскрыты, папки внутри свёрнуты
  const [shut, setShut] = useKept<ReadonlySet<string>>(
    "acc:shut",
    new Set(["users", ...[...world.folders.values()].filter((f) => f.parent !== null).map((f) => f.id)]),
  );
  // Роли, под которыми видны их пользователи: сначала свёрнуты все, и новые тоже
  const [openRoles, setOpenRoles] = useKept<ReadonlySet<string>>("acc:shown", new Set());
  // Раскрытие во время поиска живёт отдельно: сброс поиска возвращает прежнее
  const [during, setDuring] = useState(search(""));
  const now = during.q === q ? during : search(q);
  // Пришли в строку — её ветка раскрыта. Вернулись в раздел — нет: свёрнутое осталось свёрнутым
  const [seen, setSeen] = useKept("acc:seen", "");
  // Строка, по которой щёлкнули: пользователь стоит в дереве не один раз
  const [clicked, setClicked] = useKept("acc:row", "");
  const reveal = useEffectEvent(() => {
    if (seen === at) return;
    setSeen(at);
    if (q) return;
    const [what, id = ""] = at.split(/:(.*)/s);
    const ways: Record<string, string[]> = { user: ["users"], cat: ["ugroups", "cats"] };
    const way = what === "grp" ? ["folders", ...chain(world.folders, id).slice(1)] : (ways[what ?? ""] ?? []);
    if (way.some((x) => shut.has(x))) setShut(new Set([...shut].filter((x) => !way.includes(x))));
  });
  useEffect(() => reveal(), [at]);
  const keysOn = can("listAccessKeys");
  const keys = useQuery({ ...keysQuery(limits.pageMax), enabled: keysOn });
  const folders = [...world.folders.values()].filter((f) => !domain || f.domain === domain);
  const { lines, hits } = treeLines({
    state,
    folders,
    catalogs: catalogs ? state.catalogs : null,
    // Система без групп (с 0.77.0): нет ни групп, ни каталогов, откуда их берут; ключи — своей строкой
    groupsOn: can("listAccessGroups"),
    keysOn,
    labels: { cats: t("access.catalogs"), keys: t("access.keys") },
    q,
    at,
    opened: (key) => (key.startsWith("role:") ? openRoles.has(key) : !shut.has(key)),
    flipped: now.flipped,
    portions: now.portions,
  });
  useFoundHere(
    hits.length,
    lines.filter((x) => x.kind !== "more").map((x) => x.node),
  );
  const toggle = (key: string) => {
    if (q) setDuring({ ...now, flipped: flip(now.flipped, key) });
    else if (key.startsWith("role:")) setOpenRoles(flip(openRoles, key));
    else setShut(flip(shut, key));
  };
  const here = lines.filter((x) => x.node === at && x.kind !== "more");
  const closedCats = at.startsWith("cat:") && lines.find((x) => x.kind === "cats" && !x.open);
  const current =
    here.find((x) => x.key === clicked) ??
    here.find((x) => x.kind !== "person") ??
    here[0] ??
    (closedCats || undefined);
  /** Открыть строку. Ветку её двойника в «Пользователях» это не раскрывает. */
  const open = (line: Pick<Line, "key" | "node">, link: boolean) => {
    setClicked(line.key);
    if (line.key !== line.node) setSeen(line.node);
    go(line.node, undefined, link);
  };
  const step = (to: number) => {
    const hit = hits[to];
    if (!hit) return;
    const flipped = new Set([...now.flipped].filter((key) => !hit.path.includes(key)));
    const { branch } = hit;
    const portions =
      branch === undefined
        ? now.portions
        : {
            ...now.portions,
            [branch]: Math.max(now.portions[branch] ?? 0, hit.index + 1, branch === "users" ? PORTION : SHOWN),
          };
    setDuring({ ...now, flipped, portions, at: hit.key });
    open(hit, true);
  };
  const lookOf = useLook(q, folders, keys.data?.items.length);
  const write = can("applyAccess");
  const picks = usePicks();
  // Выбирают в списке этого вида. На странице объекта выбор остаётся, но дерево ведёт к ней
  const picksHere = at === (picks.kind === "role" ? "roles" : "users");
  useFreeKeys((e) => {
    if (e.key !== "Escape" || !picks.kind) return;
    e.preventDefault();
    clearPicks();
  });
  /** Щелчок с Ctrl, ⌘ или Shift выбирает строку и открывает список её вида. false — щелчок обычный. */
  const pick = (line: Line, keysDown: Modifiers) => {
    const many = keysDown.shiftKey;
    const kind = kindOf(line);
    if (!write || !kind || !(many || keysDown.ctrlKey || keysDown.metaKey)) return false;
    const off = kind === "role" ? picks.offRole(line.id) : picks.offUser(line.id);
    if (off !== undefined) {
      toast(off);
      return true;
    }
    const selection = kind === "role" ? picks.roles : picks.users;
    if (many) {
      const rows = lines.filter((x) => kindOf(x) === kind);
      const from = selection.last ?? (current && kindOf(current) === kind ? current.key : null);
      selection.putAll(
        between(rows, from, line).map((id) => ({ id })),
        true,
        line.key,
      );
    } else selection.put(line.id, !selection.ids.has(line.id), line.key);
    const list = kind === "role" ? "roles" : "users";
    if (at !== list) go(list, undefined, false);
    return true;
  };
  const tree = (
    <div
      id="tree"
      className="tree"
      role="tree"
      aria-label={t("rail.access")}
      {...(write && { "aria-multiselectable": true })}
    >
      {lines.map((line) => {
        if (line.kind === "more") {
          const { branch = "", rest = 0 } = line;
          const grow = () =>
            setDuring({
              ...now,
              portions: {
                ...now.portions,
                [branch]: (now.portions[branch] ?? (branch === "users" ? PORTION : SHOWN)) + PORTION,
              },
            });
          return (
            <MoreRow
              key={line.key}
              level={line.level}
              onOpen={() =>
                q ? grow() : branch === "users" ? go("users", undefined, false) : go(branch, "members", false)
              }
            >
              {t(!q && branch === "users" ? "access.moreUsers" : "lists.more", { n: rest })}
            </MoreRow>
          );
        }
        const kind = kindOf(line);
        const look = lookOf(line);
        return (
          look && (
            <Row
              key={line.key}
              line={line}
              look={look}
              current={line.key === current?.key}
              picked={kind === "role" ? picks.roles.ids.has(line.id) : kind === "user" && picks.users.ids.has(line.id)}
              picking={picks.kind !== null && (picksHere || at === "roles")}
              still={picks.kind !== null && picksHere}
              onToggle={line.open === undefined ? undefined : () => toggle(line.kind === "folder" ? line.id : line.key)}
              onOpen={(keysDown) => {
                if (pick(line, keysDown)) return;
                clearPicks();
                open(line, false);
              }}
            />
          )
        );
      })}
    </div>
  );
  return (
    <>
      {q && <FoundSteps n={hits.length} at={hits.findIndex((h) => h.key === now.at)} onStep={step} />}
      <CreateMenu area={tree} />
    </>
  );
}
const kindOf = ({ kind }: Line): PickKind | null =>
  kind === "role" ? "role" : kind === "user" || kind === "person" ? "user" : null;
type Modifiers = Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">;

/** Что написано в строке дерева: значок, имя, число и пометка правки. */
interface Look {
  icon: IconName;
  count?: number | undefined;
  off?: boolean;
  edited?: boolean;
  editedTip?: string;
  tip?: string;
  /** Значок без поля */
  bare?: boolean;
  text: ReactNode;
}
function useLook(q: string, folders: readonly Folder[], keyCount: number | undefined) {
  const t = useT();
  const { can } = useSystem();
  const { state, server, today, isMine } = useAccess();
  const words = useWords();
  const ago = useAgo();
  const issues = useIssues().length;
  const edited = {
    roles: editedRoles(server, state),
    users: editedUsers(server, state),
    groups: editedIds(server.groups, state.groups),
    catalogs: editedIds(server.catalogs, state.catalogs),
  };
  const section = (label: string, icon: IconName, count: number): Look => ({ icon, count, text: <b>{label}</b> });
  return ({ kind, id, open }: Line): Look | null => {
    switch (kind) {
      case "roles":
        return section(t("access.roles"), "user", state.roles.length);
      case "users":
        return section(t("access.users"), "id-card", state.users.length);
      case "ugroups":
        return section(t("access.groups"), "users", state.groups.length);
      case "folders":
        return section(t("access.folders"), "folder", folders.filter((f) => f.parent !== null).length);
      case "check":
        return section(t("access.check"), issues ? "triangle-alert" : "circle-check", issues);
      case "keys": {
        const text = <Marked text={t("access.keys")} q={q} />;
        return { icon: "key-round", bare: true, count: keyCount, text: can("listAccessGroups") ? text : <b>{text}</b> };
      }
      case "cats":
        return {
          icon: "book-user",
          count: state.catalogs.length,
          text: <Marked text={t("access.catalogs")} q={q} />,
        };
      case "role": {
        const r = roleOf(state, id);
        return (
          (r && {
            icon: r.global.unr ? "shield-check" : "user",
            // Столько же строк под раскрытой ролью: и те, у кого роль сейчас не действует
            count: holders(state, r.id).length,
            edited: edited.roles.has(r.id),
            editedTip: t(roleOf(server, r.id) ? "access.edited" : "access.tip.newInDraft"),
            tip: words.rights(r),
            text: (
              <>
                <Marked text={r.name} q={q} /> {isMine(r.id) && <span className="acc-own-t">{t("access.mine")}</span>}
              </>
            ),
          }) ??
          null
        );
      }
      case "person":
      case "user": {
        const u = userOf(state, id);
        return (
          (u && {
            icon: "id-card",
            off: !isActive(u, today),
            edited: edited.users.has(u.id),
            tip: t("access.tip.user", { name: u.name, when: ago(u.lastLoginDate) }),
            text: <Found text={u.login} more={u.name} q={q} />,
          }) ??
          null
        );
      }
      case "group": {
        const g = groupOf(state, id);
        if (!g) return null;
        const n = g.memberIds.length;
        return {
          icon: g.source ? "book-user" : "users",
          count: n,
          edited: edited.groups.has(g.id),
          tip: g.source
            ? t("access.tip.groupCatalog", { n, catalog: catalogOf(state, g.source.catalogId)?.name ?? "" })
            : t("access.tip.groupManual", { n }),
          text: <Marked text={g.name} q={q} />,
        };
      }
      case "cat": {
        const c = catalogOf(state, id);
        if (!c) return null;
        const n = state.users.filter((u) => u.catalogId === c.id).length;
        return {
          icon: "book-user",
          count: n,
          edited: edited.catalogs.has(c.id),
          tip: t("ldap.tipUsers", { n }),
          text: <Found text={c.name} more={c.host} q={q} />,
        };
      }
      case "folder": {
        const f = folders.find((x) => x.id === id);
        if (!f) return null;
        const name = f.parent === null ? t("access.rootFolder", { name: f.name }) : f.name;
        return {
          icon: f.parent === null ? "house" : open ? "folder-open" : "folder",
          text: <Marked text={name} q={q} />,
        };
      }
      case "more":
        return null;
    }
  };
}
/** Нашли не по подписи строки — рядом то, по чему нашли. */
function Found({ text, more, q }: { text: string; more: string; q: string }) {
  return (
    <>
      <Marked text={text} q={q} />
      {q && !matches(q, text) && (
        <span className="sub">
          {" "}
          <Marked text={more} q={q} />
        </span>
      )}
    </>
  );
}

interface RowProps {
  line: Line;
  look: Look;
  current: boolean;
  picked: boolean;
  /** Открыт список, где показан выбор: отмеченные строки и есть выбранные */
  picking: boolean;
  /** Выбирают строки — дерево стоит: список открылся, а место, где выбирают, прежнее */
  still: boolean;
  onToggle: (() => void) | undefined;
  onOpen: (keysDown: Modifiers) => void;
}
function Row({ line: { node, level, open }, look, current, picked, picking, still, onToggle, onOpen }: RowProps) {
  const { icon, count, off, bare, edited, editedTip, tip, text } = look;
  const line = useRef<HTMLDivElement>(null);
  const landed = useLanded();
  const stays = useEffectEvent(() => still);
  useEffect(() => {
    if (current && !stays()) line.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const cls = ["n", level === 0 && "srv", current && `on ${landed}`, picked && "mark", off && "off"];
  const area = (
    <div
      ref={line}
      title={tip}
      className={cls.filter(Boolean).join(" ")}
      style={{ "--l": level } as CSSProperties}
      role="treeitem"
      aria-level={level + 1}
      aria-selected={picking ? picked : current}
      {...(onToggle && { "aria-expanded": open })}
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen(e);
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
        {onToggle && <Chevron open={open === true} />}
      </span>
      {bare ? <Icon name={icon} /> : <Ici name={icon} />}
      <span className="nm">{text}</span>
      {edited && (
        <span className="acc-mod" title={editedTip}>
          ●
        </span>
      )}
      <span className="n-meta">
        <span className="n-cnt">{count || null}</span>
        <span className="n-tail" />
        <span className="n-fav" />
        <span className="n-menu" />
      </span>
    </div>
  );
  return <TreeMenu node={node} area={area} />;
}
/** «Ещё N»: не место, а ссылка, поэтому не подсвечивается. */
function MoreRow({ level, onOpen, children }: { level: number; onOpen: () => void; children: ReactNode }) {
  return (
    <div
      className="n"
      style={{ "--l": level } as CSSProperties}
      role="treeitem"
      aria-level={level + 1}
      aria-selected={false}
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
    >
      <span className="tw" />
      <span className="nm sub">{children}</span>
    </div>
  );
}
