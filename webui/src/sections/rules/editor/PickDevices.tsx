import { compareText } from "../../../core/i18n/compare";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Icon } from "../../../ui/Icon";
import { useDevices, useDeviceWords, type Devices } from "../deviceMap";
import type { RuleWords } from "../words";
import { tokOf, type Pick } from "./usePick";

const FOUND = 50;
interface Props {
  map: Devices;
  pick: Pick;
}
interface FoundProps extends Props {
  hit: (...texts: string[]) => boolean;
  /** Сервер → его камера, которую нашёл поиск */
  cameras?: ReadonlyMap<string, string>;
}
/** Серверы ищут и по имени камеры. */
export function FoundServers(props: FoundProps) {
  const { kinds } = useSystem();
  const all = useDevices([...kinds.values()].filter((k) => k.implements?.includes("vms.camera/1")).map((k) => k.kind));
  const cameras = new Map<string, string>();
  for (const u of all?.devices ?? []) {
    const server = props.hit(u.name) ? all?.serverOf(u) : null;
    if (server && !cameras.has(server)) cameras.set(server, u.name);
  }
  return <FoundDevices {...props} cameras={cameras} />;
}

/** Устройства, найденные поиском. */
export function FoundDevices({ map, pick, hit, cameras }: FoundProps) {
  const t = useT();
  const { kind, server } = useDeviceWords(map);
  const domainAt = (u: Unit) => map.domains.findIndex((d) => d.uid === u.domainId);
  // Имена повторяются («Датчик 0» у каждого контроллера): различает путь
  const pathOf = (u: Unit) =>
    map
      .path(u)
      .slice(0, -1)
      .map((x) => x.name)
      .join(" › ");
  // Как в старой консоли: устройства одного прибора — подряд
  const found = map.devices
    .map((u) => ({ u, path: pathOf(u) }))
    .filter(({ u, path }) => hit(u.name, kind(u), server(u), path) || cameras?.has(u.uid))
    .toSorted(
      (a, b) => domainAt(a.u) - domainAt(b.u) || compareText(server(a.u), server(b.u)) || compareText(a.path, b.path),
    );
  if (!found.length) return <p className="sub">{t("common.nothing")}</p>;
  return (
    <>
      {found.slice(0, FOUND).map(({ u, path }) => {
        const on = pick.has(u.uid);
        const excluded = pick.value.exclude.includes(u.uid);
        const inside = !on && !excluded && pick.cover.has(u.uid);
        const camera = cameras?.get(u.uid);
        const has = camera === undefined ? "" : t("rules.target.hasCamera", { name: camera });
        const note = inside ? t("rules.target.inArea") : excluded ? t("rules.target.isExcluded") : "";
        return (
          <button
            key={u.uid}
            type="button"
            role="checkbox"
            aria-checked={on || inside}
            className={on ? "rl-pk on" : "rl-pk"}
            disabled={inside}
            onClick={() => pick.toggle(u.uid)}
          >
            <span className={on || inside ? "rl-cb on" : "rl-cb"} aria-hidden="true">
              {(on || inside) && <Icon name="check" />}
            </span>
            <span>{u.name}</span>
            <small>{[kind(u), server(u), path, has, note].filter(Boolean).join(" · ")}</small>
          </button>
        );
      })}
      {found.length > FOUND && <p className="sub">{t("rules.target.moreFound", { n: found.length - FOUND })}</p>}
    </>
  );
}

interface ChipProps extends Props {
  words: RuleWords;
  kinds: readonly string[];
  inTree: boolean;
  /** Заголовок над чипами, когда они есть («Выбрано отдельно» под найденным) */
  head?: string;
}
/** Выбранное, чего в дереве окна нет: отдельные устройства и удалённое. */
export function PickChips({ map, pick, words, kinds, inTree, head }: ChipProps) {
  const t = useT();
  const inMap = new Set(map.devices.map((u) => u.uid));
  // Событие сервера: строка сервера в окне — сам сервер, у прежней цели-области строки нет
  const servers = words.noun(kinds) === "server";
  const chips = [
    ...pick.value.include.flatMap((i) => {
      const tok = tokOf(i);
      const known = map.byId.has(i.uid);
      const rowless = (inTree && i.area === "folder") || (servers && i.area === "server");
      const shown = i.area === undefined ? (inTree || servers) && inMap.has(i.uid) : known && !rowless;
      if (shown) return [];
      const name = i.area === undefined ? (map.byId.get(i.uid)?.name ?? words.unit(i.uid)) : words.area(i.area, i.uid);
      return [{ key: tok, label: known ? name : `⚠ ${name}`, bad: !known, drop: () => pick.toggle(tok) }];
    }),
    ...pick.value.gone.map((name) => ({
      key: `gone:${name}`,
      label: t("rules.target.gone", { name }),
      bad: true,
      drop: () => pick.dropGone(name),
    })),
  ];
  if (!chips.length) return null;
  return (
    <>
      {inTree && <div className="rl-pk-g">{t("rules.target.outside")}</div>}
      {!inTree && head !== undefined && <div className="rl-pk-g">{head}</div>}
      <div className="rl-chips2" role="list" aria-label={t("rules.target.single")}>
        {chips.map((c) => (
          <span className={c.bad ? "rl-chip2 bad" : "rl-chip2"} role="listitem" key={c.key}>
            {c.label}
            <button
              type="button"
              aria-label={t("rules.target.remove", { name: c.label })}
              title={t("rules.remove")}
              onClick={c.drop}
            >
              <Icon name="x" size={12} />
            </button>
          </span>
        ))}
      </div>
    </>
  );
}
