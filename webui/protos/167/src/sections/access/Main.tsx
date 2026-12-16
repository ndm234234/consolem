import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { AccessProvider, useAccess } from "./AccessProvider";
import { CatalogPage } from "./CatalogPage";
import { CatalogsPage } from "./CatalogsPage";
import { CheckPage } from "./CheckPage";
import { ComparePage } from "./ComparePage";
import { FolderPage } from "./FolderPage";
import { FoldersPage } from "./FoldersPage";
import { GroupPage } from "./GroupPage";
import { GroupsPage } from "./GroupsPage";
import { KeysPage } from "./KeysPage";
import { catalogOf, groupOf, roleOf, userOf } from "./model";
import { RolePage } from "./RolePage";
import { RolesPage } from "./RolesPage";
import { PageMenu } from "./TreeMenu";
import { useCatalogs } from "./useCatalogs";
import { UserPage } from "./UserPage";
import { UsersPage } from "./UsersPage";

export function Main() {
  const node = useNav((s) => s.place.node) ?? "roles";
  return (
    <AccessProvider wait={<div className="sc" aria-busy="true" />}>
      <PageMenu node={node}>
        <Open node={node} />
      </PageMenu>
    </AccessProvider>
  );
}

const LISTS = {
  roles: RolesPage,
  users: UsersPage,
  ugroups: GroupsPage,
  folders: FoldersPage,
  keys: KeysPage,
  check: CheckPage,
  cats: CatalogsPage,
  cmp: ComparePage,
};
// Без групп (с 0.77.0) нет их страниц и каталогов, откуда группы берут
const GROUP_PLACES = new Set(["ugroups", "ug", "cats", "cat"]);
const CATALOG_PLACES = new Set(["cats", "cat"]);
function Open({ node }: { node: string }) {
  const { can } = useSystem();
  const { state, world } = useAccess();
  const catalogs = useCatalogs();
  const [what = "", id = ""] = node.split(/:(.*)/s);
  if (!can("listAccessGroups") && GROUP_PLACES.has(what)) return <RolesPage />;
  // Лицензия не даёт каталогов — нет и их страниц
  if (CATALOG_PLACES.has(what) && !catalogs)
    return catalogs === null ? <div className="sc" aria-busy="true" /> : <GroupsPage />;
  if (what in LISTS) {
    const List = LISTS[what as keyof typeof LISTS];
    return <List />;
  }
  const role = what === "role" && roleOf(state, id);
  if (role) return <RolePage key={id} role={role} />;
  const user = what === "user" && userOf(state, id);
  if (user) return <UserPage key={id} user={user} />;
  const group = what === "ug" && groupOf(state, id);
  if (group) return <GroupPage key={id} group={group} />;
  const catalog = what === "cat" && catalogOf(state, id);
  if (catalog) return <CatalogPage key={id} catalog={catalog} />;
  const folder = what === "grp" && world.folders.get(id);
  if (folder) return <FolderPage key={id} folder={folder} />;
  // Открытое удалили: черновиком или на сервере
  return <Gone list={what} />;
}

function Gone({ list }: { list: string }) {
  const t = useT();
  if (list === "user") return <UsersPage />;
  if (list === "ug") return <GroupsPage />;
  if (list === "cat") return <CatalogsPage />;
  if (list === "role") return <RolesPage />;
  return (
    <div className="sc">
      <div className="nt err">{t("card.gone")}</div>
    </div>
  );
}
