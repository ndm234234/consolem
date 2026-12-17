import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useFavorites } from "../core/favorites";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitQuery } from "../core/units/queries";
import { Button } from "../ui/Button";
import { ButtonChevron } from "../ui/Chevron";
import { Icon } from "../ui/Icon";
import { Menu, type MenuEntry } from "../ui/Menu";
import { isDevicePart } from "./handKinds";
import { isAllocated } from "./servers/useServerMove";
import { useGroupMenu } from "./useGroupMenu";
import { useUnitMenu } from "./useUnitMenu";
import { useStar } from "./useStar";
import { useTreeView } from "./useTree";

/** «Ещё» в шапке карточки: то же меню, что у строки дерева. */
export function UnitMenu({ unit }: { unit: Unit }) {
  const system = useSystem();
  const menu = useUnitMenu();
  const { uid, name, kind, parentId } = unit;
  const domainId = isOf(system, kind, "core.domain/1") ? uid : (unit.domainId ?? null);
  // «Перенести к камере…» и «Удалить» части устройства зависят от родителя: он дочитан — меню меняется и открытым
  const parent = useQuery({ ...unitQuery(parentId ?? ""), enabled: parentId !== null && isDevicePart(kind) }).data;
  const target = { id: uid, name, kind, domainId, parentId, parentKind: parent?.kind, free: !isAllocated(unit) };
  return <More items={() => menu(target)} />;
}

/** То же у группы дерева. */
export function GroupMenu({ id }: { id: string }) {
  const menu = useGroupMenu();
  return <More items={() => menu(id)} />;
}

function More({ items }: { items: () => MenuEntry[] }) {
  const t = useT();
  return (
    <Menu
      align="end"
      button={
        <Button small>
          {t("common.more")}
          <ButtonChevron />
        </Button>
      }
      items={items}
    />
  );
}

export function StarButton({ unit: { uid, name } }: { unit: Unit }) {
  const t = useT();
  const { slice } = useTreeView();
  const star = useStar();
  const on = useFavorites().some((f) => f.id === uid);
  const label = t(on ? "tree.starred" : "tree.menu.star");
  return (
    <Button
      small
      className={on ? "fav-btn fav-only on" : "fav-btn fav-only"}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => star({ id: uid, name, slice })}
    >
      <Icon name="star" filled={on} />
    </Button>
  );
}
