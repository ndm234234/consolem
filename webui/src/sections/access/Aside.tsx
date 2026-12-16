import { useKept } from "../../core/kept";
import { useEffect, useEffectEvent, useRef, type CSSProperties, type ReactNode } from "react";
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
import { AccessProvider, useAccess } from "./AccessProvider";
import { chain } from "./levels";
import { editedIds, editedRoles, editedUsers } from "./changes";
import { keysQuery } from "./data";
import { startGroup } from "./GroupDialog";
import { activeHolders, holders, isActive } from "./people";
import { CreateMenu, TreeMenu } from "./TreeMenu";
import { Ici } from "./Ici";
import { catalogOf, roleOf } from "./model";
import { useLanded } from "./landing";
import { useCatalogs } from "./useCatalogs";
import { useGo } from "./useGo";
import { useIssues } from "./useIssues";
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

const USERS_SHOWN = 12;
function Tree() {
  const t = useT();
  const { can, limits } = useSystem();
  const catalogs = useCatalogs() === true;
  const access = useAccess();
  const { state, server, world, today, isMine } = access;
  const words = useWords();
  const ago = useAgo();
  const domain = useDomainChoice();
  const at = useNav((s) => s.place.node) ?? "roles";
  const q = useTreeFilter((s) => s.q);
  // Корни папок раскрыты, папки внутри свёрнуты
  const [shut, setShut] = useKept<ReadonlySet<string>>(
    "acc:shut",
    new Set(["users", ...[...world.folders.values()].filter((f) => f.parent !== null).map((f) => f.id)]),
  );
  // Пришли в строку — её ветка раскрыта. Вернулись в раздел — нет: свёрнутое осталось свёрнутым
  const [seen, setSeen] = useKept("acc:seen", "");
  const reveal = useEffectEvent(() => {
    if (seen === at) return;
    setSeen(at);
    const [what, id = ""] = at.split(/:(.*)/s);
    const ways: Record<string, string[]> = { user: ["users"], cat: ["ugroups", "cats"] };
    const way = what === "grp" ? ["folders", ...chain(world.folders, id).slice(1)] : (ways[what ?? ""] ?? []);
    if (way.some((x) => shut.has(x))) setShut(new Set([...shut].filter((x) => !way.includes(x))));
  });
  useEffect(() => reveal(), [at]);
  const keys = useQuery({ ...keysQuery(limits.pageMax), enabled: can("listAccessKeys") });
  const issues = useIssues().length;
  const toggle = (key: string) => {
    const next = new Set(shut);
    if (!next.delete(key)) next.add(key);
    setShut(next);
  };
  const roles = editedRoles(server, state);
  const users = editedUsers(server, state);
  const groups = editedIds(server.groups, state.groups);
  const editedCatalogs = editedIds(server.catalogs, state.catalogs);
  const open = (key: string) => !shut.has(key);
  const foundRoles = state.roles.filter((r) => matches(q, r.name, ...holders(state, r.id).map((u) => u.login)));
  const foundUsers = state.users.filter((u) => matches(q, u.login, u.name));
  // Без запроса — первые; открытый пользователь остаётся на виду
  const shown = foundUsers.filter((u, i) => q || i < USERS_SHOWN || at === `user:${u.id}`);
  const foundGroups = state.groups.filter((g) => matches(q, g.name));
  // Система без групп (с 0.77.0): нет ни групп, ни каталогов, откуда их берут; ключи — своей строкой
  const groupsOn = can("listAccessGroups");
  const foundCatalogs = catalogs ? state.catalogs.filter((c) => matches(q, c.name, c.host)) : [];
  const withCatalogs = catalogs && (foundCatalogs.length > 0 || matches(q, t("access.catalogs")));
  const inCatalog = (id: string) => state.users.filter((u) => u.catalogId === id).length;
  const withKeys = can("listAccessKeys") && matches(q, t("access.keys"));
  const folders = [...world.folders.values()].filter((f) => !domain || f.domain === domain);
  const hidden = (id: string) => chain(world.folders, id).some((f, i) => i > 0 && shut.has(f));
  const folderName = (f: (typeof folders)[number]) =>
    f.parent === null ? t("access.rootFolder", { name: f.name }) : f.name;
  const foundFolders = folders.filter((f) => !hidden(f.id) && matches(q, f.name));
  const places = [
    ...["roles", "users", ...(groupsOn ? ["ugroups"] : []), "folders", "check"],
    ...(open("roles") ? foundRoles.map((r) => `role:${r.id}`) : []),
    ...(open("users") ? shown.map((u) => `user:${u.id}`) : []),
    ...(open("ugroups") ? foundGroups.map((g) => `ug:${g.id}`) : []),
    ...(open("ugroups") && withCatalogs ? ["cats"] : []),
    ...(open("ugroups") && open("cats") ? foundCatalogs.map((c) => `cat:${c.id}`) : []),
    ...((open("ugroups") || !groupsOn) && withKeys ? ["keys"] : []),
    ...(open("folders") ? foundFolders.map((f) => `grp:${f.id}`) : []),
  ];
  useFoundHere(places.length, places);
  const section = (key: string, label: string, icon: IconName, count: number) => (
    <Row node={key} icon={icon} count={count} open={open(key)} onToggle={() => toggle(key)}>
      <b>{label}</b>
    </Row>
  );
  const tree = (
    <div id="tree" className="tree" role="tree" aria-label={t("rail.access")}>
      {section("roles", t("access.roles"), "user", state.roles.length)}
      {open("roles") &&
        foundRoles.map((r) => (
          <Row
            key={r.id}
            level={1}
            node={`role:${r.id}`}
            icon={r.global.unr ? "shield-check" : "user"}
            count={activeHolders(state, r.id, today).length}
            edited={roles.has(r.id)}
            editedTip={t(roleOf(server, r.id) ? "access.edited" : "access.tip.newInDraft")}
            tip={words.rights(r)}
          >
            <Marked text={r.name} q={q} /> {isMine(r.id) && <span className="acc-own-t">{t("access.mine")}</span>}
          </Row>
        ))}
      {section("users", t("access.users"), "id-card", state.users.length)}
      {open("users") && (
        <>
          {shown.map((u) => (
            <Row
              key={u.id}
              level={1}
              node={`user:${u.id}`}
              icon="id-card"
              off={!isActive(u, today)}
              edited={users.has(u.id)}
              tip={t("access.tip.user", { name: u.name, when: ago(u.lastLoginDate) })}
            >
              <Marked text={u.login} q={q} />
            </Row>
          ))}
          {foundUsers.length > shown.length && (
            <Row level={1} node="users" plain>
              {t("access.moreUsers", { n: foundUsers.length - shown.length })}
            </Row>
          )}
        </>
      )}
      {groupsOn && section("ugroups", t("access.groups"), "users", state.groups.length)}
      {!groupsOn && withKeys && (
        <Row node="keys" icon="key-round" bare count={keys.data?.items.length}>
          <b>{t("access.keys")}</b>
        </Row>
      )}
      {groupsOn && open("ugroups") && (
        <>
          {foundGroups.map((g) => (
            <Row
              key={g.id}
              level={1}
              node={`ug:${g.id}`}
              icon={g.source ? "book-user" : "users"}
              count={g.memberIds.length}
              edited={groups.has(g.id)}
              tip={
                g.source
                  ? t("access.tip.groupCatalog", {
                      n: g.memberIds.length,
                      catalog: catalogOf(state, g.source.catalogId)?.name ?? "",
                    })
                  : t("access.tip.groupManual", { n: g.memberIds.length })
              }
            >
              <Marked text={g.name} q={q} />
            </Row>
          ))}
          {withCatalogs && (
            <Row
              level={1}
              node="cats"
              icon="book-user"
              count={state.catalogs.length}
              {...(foundCatalogs.length > 0 && { open: open("cats"), onToggle: () => toggle("cats") })}
            >
              {t("access.catalogs")}
            </Row>
          )}
          {open("cats") &&
            foundCatalogs.map((c) => {
              const n = inCatalog(c.id);
              return (
                <Row
                  key={c.id}
                  level={2}
                  node={`cat:${c.id}`}
                  icon="book-user"
                  count={n}
                  edited={editedCatalogs.has(c.id)}
                  tip={t("ldap.tipUsers", { n })}
                >
                  <Marked text={c.name} q={q} />
                </Row>
              );
            })}
          {withKeys && (
            <Row level={1} node="keys" icon="key-round" bare count={keys.data?.items.length}>
              {t("access.keys")}
            </Row>
          )}
        </>
      )}
      {section("folders", t("access.folders"), "folder", folders.filter((f) => f.parent !== null).length)}
      {open("folders") &&
        foundFolders.map((f) => {
          const nested = folders.some((x) => x.parent === f.id);
          return (
            <Row
              key={f.id}
              level={f.depth + 1}
              node={`grp:${f.id}`}
              icon={f.parent === null ? "house" : nested && open(f.id) ? "folder-open" : "folder"}
              {...(nested && { open: open(f.id), onToggle: () => toggle(f.id) })}
            >
              <Marked text={folderName(f)} q={q} />
            </Row>
          );
        })}
      <Row node="check" icon={issues ? "triangle-alert" : "circle-check"} count={issues}>
        <b>{t("access.check")}</b>
      </Row>
    </div>
  );
  return <CreateMenu area={tree} />;
}

interface RowProps {
  node: string;
  level?: number;
  icon?: IconName;
  count?: number | undefined;
  off?: boolean;
  edited?: boolean;
  editedTip?: string;
  tip?: string;
  /** Значок без поля */
  bare?: boolean;
  /** Не место, а ссылка: не подсвечивается */
  plain?: boolean;
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}
function Row({ node, level = 0, icon, bare, count, off, edited, editedTip, tip, plain, ...rest }: RowProps) {
  const { open, onToggle, children } = rest;
  const line = useRef<HTMLDivElement>(null);
  const go = useGo();
  const at = useNav((s) => s.place.node) ?? "roles";
  const current = !plain && (at === node || (node === "cats" && !open && at.startsWith("cat:")));
  const landed = useLanded();
  useEffect(() => {
    if (current) line.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const openIt = () => go(node, undefined, false);
  const area = (
    <div
      ref={line}
      title={tip}
      className={["n", level === 0 && "srv", current && `on ${landed}`, off && "off"].filter(Boolean).join(" ")}
      style={{ "--l": level } as CSSProperties}
      role="treeitem"
      aria-level={level + 1}
      aria-selected={current}
      {...(onToggle && { "aria-expanded": open })}
      tabIndex={0}
      onClick={openIt}
      onKeyDown={(e) => {
        if (e.key === "Enter") openIt();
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
      {icon && (bare ? <Icon name={icon} /> : <Ici name={icon} />)}
      <span className={plain ? "nm sub" : "nm"}>{children}</span>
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
