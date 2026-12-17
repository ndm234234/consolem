import { useKept } from "../../core/kept";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { editedIds } from "./changes";
import { Filters } from "./Controls";
import { startGroup } from "./GroupDialog";
import { List } from "./List";
import { catalogOf, roleOf, type UserGroup } from "./model";
import { ListPage, PlainCard } from "./Page";
import { SyncState } from "./SyncState";
import { RowMenu } from "./TreeMenu";
import { useCatalogs } from "./useCatalogs";
import { useGo } from "./useGo";
import { GroupRoles, GroupSource, GroupTerm, NodeLink } from "./UserParts";

const FILTERS = {
  all: () => true,
  manual: (g: UserGroup) => !g.source,
  catalog: (g: UserGroup) => !!g.source,
  noRoles: (g: UserGroup) => !g.roleIds.length,
  noMembers: (g: UserGroup) => !g.memberIds.length,
  error: (g: UserGroup) => g.source?.status === "err",
};
type Filter = keyof typeof FILTERS;
const PLAIN: Filter[] = ["all", "noRoles", "noMembers"];
const ALL: Filter[] = ["all", "manual", "catalog", "noRoles", "noMembers", "error"];

export function GroupsPage() {
  const t = useT();
  const go = useGo();
  const { can, feature } = useSystem();
  const { state, server } = useAccess();
  const [filter, setFilter] = useKept<Filter>("acc:groups.filter", "all");
  const catalogs = useCatalogs() === true;
  const edited = editedIds(server.groups, state.groups);
  return (
    <ListPage
      at="ugroups"
      actions={
        <>
          {catalogs && (
            <Button small onClick={() => go("cats")}>
              {t("access.catalogs")}
            </Button>
          )}
          {can("applyAccess") && (
            <Button small primary onClick={() => startGroup()}>
              {t("access.newGroup")}
            </Button>
          )}
        </>
      }
    >
      <p className="acc-hint">{t("access.groupsHint")}</p>
      <Filters
        value={filter}
        onChange={setFilter}
        items={(catalogs ? ALL : PLAIN).map(
          (f) => [f, t(`access.groupFilter.${f}`), state.groups.filter(FILTERS[f]).length] as const,
        )}
      />
      <PlainCard label={t("access.groups")}>
        <List
          name="acc:groups"
          items={state.groups.filter(FILTERS[filter])}
          text={(g) => [
            g.name,
            g.comment,
            g.source?.dn,
            catalogOf(state, g.source?.catalogId)?.name,
            ...g.roleIds.map((id) => roleOf(state, id)?.name),
          ]}
          placeholder={t("access.findGroup")}
          empty={t(state.groups.length ? "access.noSuchGroups" : "access.noGroups")}
          unit="access.unit.groups"
          head={() => (
            <tr>
              <th>{t("access.group")}</th>
              <th>{t("access.groupMembers")}</th>
              <th>{t("access.roles")}</th>
              {feature("accessRoleUntil") && <th>{t("access.term")}</th>}
              {catalogs && <th>{t("access.sync")}</th>}
            </tr>
          )}
          row={(g) => (
            <RowMenu
              key={g.id}
              node={`ug:${g.id}`}
              area={
                <tr className="click" onClick={() => go(`ug:${g.id}`)}>
                  <td>
                    <button type="button" className="lk">
                      {g.name}
                    </button>{" "}
                    <GroupSource group={g} />
                    {edited.has(g.id) && <span className="acc-mod"> ●</span>}
                    {g.comment && <small className="acc-cmt">{g.comment}</small>}
                  </td>
                  <td>
                    <NodeLink node={`ug:${g.id}`} tab="members">
                      {g.memberIds.length}
                    </NodeLink>
                  </td>
                  <td>
                    <GroupRoles group={g} />
                  </td>
                  {feature("accessRoleUntil") && (
                    <td>
                      <GroupTerm group={g} />
                    </td>
                  )}
                  {catalogs && (
                    <td>
                      {g.source ? (
                        <SyncState status={g.source.status} at={g.source.at} message={g.source.message} />
                      ) : (
                        <span className="sub">—</span>
                      )}
                    </td>
                  )}
                </tr>
              }
            />
          )}
        />
      </PlainCard>
    </ListPage>
  );
}
