import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toggleFavoritesOpen, useFavorites, useFavoritesOpen } from "../core/favorites";
import { useT } from "../core/i18n/I18n";
import { archiveIcon } from "../core/kinds/archiveIcon";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { unitsByIds } from "../core/units/lists";
import { Chevron } from "../ui/Chevron";
import { ContextMenu } from "../ui/ContextMenu";
import { Icon } from "../ui/Icon";
import { kindIcon } from "../ui/kindIcon";
import { toast } from "../ui/toasts";
import { menuItem } from "./menuItems";
import { useSliceName } from "./useSliceName";
import { useStar } from "./useStar";

/** Избранное под деревом. Закрыто, пока в него не добавят или его не откроют. */
export function Favorites() {
  const t = useT();
  const system = useSystem();
  const list = useFavorites();
  const open = useFavoritesOpen();
  const go = useNav((s) => s.go);
  const node = useNav((s) => s.place.node);
  const star = useStar();
  const sliceName = useSliceName();
  const ids = list.map((f) => f.id);
  const { data: units } = useQuery({
    queryKey: ["units", "favorites", ids.join(",")],
    enabled: open && ids.length > 0,
    placeholderData: keepPreviousData,
    queryFn: () => unitsByIds(ids, system.limits.idsMax),
  });
  if (!list.length) return null;
  return (
    <div className="fav-wrap">
      <div className={open ? "fav-panel open" : "fav-panel"}>
        <button type="button" className="fav-panel-head" aria-expanded={open} onClick={toggleFavoritesOpen}>
          <span className="tw">
            <Chevron open={open} />
          </span>
          <span className="fav-star" aria-hidden="true">
            <Icon name="star" filled />
          </span>
          <span className="nm">{t("tree.favorites")}</span>
          <span className="cnt">{list.length}</span>
        </button>
        {open && (
          <div className="fav-panel-list">
            {list.map((f) => {
              const unit = units?.find((u) => u.uid === f.id);
              const gone = units !== undefined && !unit;
              const name = unit?.name ?? f.name;
              const code = unit
                ? (archiveIcon(system, unit.kind) ?? system.kinds.get(unit.kind)?.icon ?? unit.kind)
                : "camera";
              const icon = kindIcon(code);
              const look = `n fav-row${gone ? " gone" : ""}${!gone && f.id === node ? " on" : ""}`;
              const visit = () => {
                if (gone) toast(t("tree.favoriteGone"));
                else go({ app: "hw", node: f.id, slice: f.slice }, { link: true });
              };
              const row = (
                <div key={f.id} className={look} title={name} data-unit={gone ? undefined : f.id} onClick={visit}>
                  <span className="tw" />
                  <span className={`ici ici-${code.replace(/[^\w-]/g, "_")}`}>{icon ? <Icon name={icon} /> : "•"}</span>
                  <button
                    type="button"
                    data-unit={gone ? undefined : f.id}
                    className="nm"
                    style={{
                      background: "none",
                      border: 0,
                      padding: 0,
                      font: "inherit",
                      textAlign: "start",
                      cursor: "pointer",
                      color: gone ? undefined : "inherit",
                    }}
                  >
                    {name}
                  </button>
                  <span className="n-meta">
                    <span className="fav-sub">{gone ? t("tree.favoriteDeleted") : sliceName(f.slice)}</span>
                    <span className="n-cnt" />
                    <span className="n-tail" />
                    <button
                      type="button"
                      className="n-fav on"
                      aria-label={t("tree.menu.unstarName", { name })}
                      title={t("tree.menu.unstar")}
                      onClick={(e) => {
                        e.stopPropagation();
                        star({ ...f, name });
                      }}
                    >
                      <Icon name={gone ? "x" : "star"} filled={!gone} />
                    </button>
                    <span className="n-menu" />
                  </span>
                </div>
              );
              if (!gone) return row;
              const drop = menuItem("drop", t("tree.menu.unstar"), () => star({ ...f, name }), { icon: "star" });
              return <ContextMenu key={f.id} items={[drop]} area={row} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
