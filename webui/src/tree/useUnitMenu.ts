import { cardMenu } from "../core/kinds/cardMenu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFavorites } from "../core/favorites";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import {
  canDelete,
  canDeleteDomain,
  isDriverOwned,
  isStandalone,
  canExclude,
  canRename,
  hasAbility,
  isFoldered,
  isMovableFolder,
  isOf,
} from "../core/kinds/abilities";
import { askCard, type CardRequest } from "../core/kinds/cardRequest";
import { rightDenial } from "../form/service/acsScope";
import { denialOf, systemFor } from "../core/kinds/rights";
import { useDenialText } from "../core/kinds/useDenialText";
import { hasUnitPage } from "../core/kinds/system";
import { useSystem } from "../core/kinds/SystemProvider";
import { nodeLink } from "../core/nav/link";
import { nav, useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { askNewRule } from "../core/nav/newRule";
import { useServersReason } from "../core/licenses/useServersReason";
import { relayAction } from "../core/units/acsRelay";
import { unitKey, unitQuery } from "../core/units/queries";
import { deviceKinds } from "../form/add/device";
import { homeServer, placeFor } from "../form/add/entries";
import { openAddWizard } from "../form/add/store";
import { canAddUnder } from "../form/AddDialog";
import { keepAll, showsAll } from "../form/allParams";
import { useOpenDetectorWizard } from "../form/detectors/wizard/draft";
import { takesDetectors } from "../form/detectors/wizard/usePlan";
import { asFields, entries } from "../form/schema";
import { serverDetectors, serviceKinds } from "../form/service/kinds";
import { openAddAcs, openAddService, openToServer } from "../form/service/wizard";
import type { Unit } from "../core/api/gen/contract.schemas";
import type { MenuEntry } from "../ui/Menu";
import { toast } from "../ui/toasts";
import { unitsQuery } from "../core/units/lists";
import { canAddFolder } from "./contents/NewFolderRow";
import { foreignUnder, isAcsUnit, isDevicePart, isHand } from "./handKinds";
import { useAddDetectors } from "./detectors/useAddDetectors";
import { menuGroups, menuItem } from "./menuItems";
import { movesToCamera } from "./moveToCamera";
import { useCutPaste } from "./cutPaste";
import { canAddServers, openAddServers } from "./servers/openAddServers";
import { rowsInside } from "./marks";
import { isFailover } from "../form/storage/failover";
import { archiveKinds, openNewArchive } from "../form/storage/newArchive/openNewArchive";
import { openTask, tasks } from "./unitTasks";
import { useRename } from "./useRename";
import { askNewSubdetector } from "../core/nav/newSubdetector";
import { useNewFolder } from "./useNewFolder";
import { useOpened } from "./useOpened";
import { useStar } from "./useStar";
import { useTreeView } from "./useTree";

/** Объект, для которого открывают меню: строка дерева или карточка. */
export interface MenuTarget {
  id: string;
  name: string;
  kind: string;
  domainId: string | null;
  parentId: string | null;
  /** Вид родителя, если вызывающий его знает: в кэше и в дереве родителя может ещё не быть */
  parentKind?: string | undefined;
  /** Сервер не принят в домен */
  free: boolean;
}

/** Дорога к объекту: открыть здесь и в новой вкладке. */
export function useLinkItems() {
  const t = useT();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const opened = useOpened();
  const { slice, group } = useTreeView();
  return (id: string): MenuEntry[] => [
    ...(opened === id ? [] : [menuItem("open", t("tree.menu.open"), () => go(nodePlace(place, id)), { main: true })]),
    menuItem(
      "tab",
      t("tree.menu.newTab"),
      () => window.open(nodeLink({ node: id, slice, group, tab: "gen" }), "_blank", "noopener"),
      { icon: "newTab" },
    ),
  ];
}

/** «Свернуть всё внутри»: есть у строки, которую можно раскрыть. */
export function useCollapseItem() {
  const t = useT();
  return (id: string): MenuEntry[] => {
    const { rows, fold } = tasks.getState();
    const row = rows.find((r) => r.type === "node" && r.node.id === id && r.expandable);
    if (!row) return [];
    return [
      menuItem("collapse", t("tree.menu.collapse"), () => {
        for (const r of [row, ...rowsInside(rows, row)]) if (r.type === "node" && r.open) fold(r, false);
      }),
    ];
  };
}

/** Меню объекта: правый щелчок, «⋮» строки и «Ещё» карточки. */
export function useUnitMenu() {
  const t = useT();
  const openDetectorWizard = useOpenDetectorWizard();
  const fromList = useAddDetectors();
  const client = useQueryClient();
  const common = useSystem();
  const problemText = useProblemText();
  const denialText = useDenialText();
  const favorites = useFavorites();
  const toggleStar = useStar();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const linkItems = useLinkItems();
  const collapseItem = useCollapseItem();
  const opened = useOpened();
  const { slice } = useTreeView();
  const clip = useCutPaste();
  const newFolder = useNewFolder();
  const rename = useRename();
  const serversReason = useServersReason();
  const archives = useQuery({ ...unitsQuery({ implements: "vms.archive/1" }), enabled: slice === "arch" }).data;

  return (target: MenuTarget): MenuEntry[] => {
    const { id, name, kind, domainId, free } = target;
    const cached = client.getQueryData<Unit>(unitKey(id));
    const system = cached ? systemFor(common, cached) : common;
    const denial = cached && denialOf(cached, "edit");
    const denied = denial && denialText(denial);
    const is = (profile: string) => isOf(system, kind, profile);
    const domain = is("core.domain/1");
    const server = is("vms.server/1");
    const folder = is("core.folder/1");
    const archive = is("vms.archive/1");
    const camera = is("vms.camera/1");
    const detector = is("vms.detector/1");
    const read = (run: (unit: Unit) => void, uid = id) =>
      void client.query(unitQuery(uid)).then(run, (e: unknown) => toast(problemText(e)));
    const open = () => go(nodePlace(place, id));
    const ask = (what: CardRequest) => {
      if (opened !== id) open();
      askCard(id, what);
    };
    // Действию нужен объект на экране: сначала открыть его
    const act = (run: () => unknown) => () => {
      if (opened !== id) open();
      run();
    };
    const plus = { icon: "plus" } as const;
    const danger = { danger: true } as const;

    const links = linkItems(id);
    // Объект СКУД с камерами: видео главной камеры, как у «Открыть» камеры
    const main = cached && is("vms.acs/1") ? mainCamera(cached) : undefined;
    const video: MenuEntry[] = main
      ? [
          menuItem(
            "video",
            t("acs.menu.video"),
            () =>
              go(
                { ...place, app: "hw", node: main, tab: system.can("startUnitLive") ? "view" : "rec" },
                { link: true },
              ),
            { icon: "circle-play" },
          ),
        ]
      : [];
    const starred = favorites.some((f) => f.id === id);
    const star = menuItem(
      "favorite",
      t(starred ? "tree.menu.unstar" : "tree.menu.star"),
      () => toggleStar({ id, name, slice }),
      { icon: "star" },
    );
    // Временный архив резервного сервера и его тома ведёт сам сервер: пункты есть, причина — в подсказке
    const home =
      is("vms.volume/1") && target.parentId ? client.getQueryData<Unit>(unitKey(target.parentId)) : undefined;
    const kept =
      archive && cached && isFailover(cached)
        ? t("arc.failover.menu")
        : home && isFailover(home)
          ? t("arc.failover.volumes")
          : undefined;
    const remove = (label: string) =>
      menuItem(
        "delete",
        label,
        act(() => openTask({ do: "remove", ids: [id] })),
        { ...danger, why: kept },
      );
    const addDetectors = menuItem(
      "detectors",
      t("tree.menu.addDetectors"),
      // Со списка «Детекторов» мастер начинает с его вида, а папку берёт ту, чьё это меню
      () => (camera ? openDetectorWizard({ uid: id, name }) : fromList.open({ folder: folder ? id : "" })),
      plus,
    );
    const paged = cached !== undefined && hasUnitPage(system, cached);
    const hasForm =
      (isHand(system, kind) || paged) && entries(asFields(system.kinds.get(kind)?.schema)).length > 0 && !folder;
    const shown = opened === id && showsAll(place.form, kind);
    const params = hasForm
      ? [
          menuItem(
            "params",
            t(shown ? "page.back" : "page.all"),
            () => {
              keepAll(kind, !shown);
              go({ ...place, app: "hw", node: id, tab: "gen", form: shown ? "" : "all" });
            },
            shown ? {} : { icon: "list" },
          ),
        ]
      : [];
    const rule = (from: string, unit: string) =>
      menuItem("rule", t("tree.menu.ruleBy"), () => askNewRule({ start: "event", from, unit }));
    const rules = !system.can("createRule")
      ? []
      : camera
        ? [rule("motion", id)]
        : detector && target.parentId
          ? [rule("motion", target.parentId)]
          : kind === "sensor" || kind === "acfa_sensor"
            ? [rule("io.input", id)]
            : kind === "relay"
              ? [
                  // Чьё это реле, говорит объект, под которым оно стоит: строка дерева этого не знает
                  menuItem("rule", t("tree.menu.ruleRelay"), () =>
                    read(
                      (unit) =>
                        void relayAction(client, system.kinds, unit).then(
                          (from) => askNewRule({ start: "event", from, unit: id }),
                          (e: unknown) => toast(problemText(e)),
                        ),
                    ),
                  ),
                ]
              : [];
    const newArchive = archiveKinds(system).length
      ? [menuItem("archive", t("anew.button"), () => read((unit) => openNewArchive(system, unit)), plus)]
      : [];
    const exclude = canExclude(system, kind) && !free ? [remove(t("server.exclude.menu"))] : [];

    const fromCard = cardMenu(system, kind).map(({ id: key, label, icon, why, run }) => {
      const reason = cached && why?.(cached, (uid) => client.getQueryData<Unit>(unitKey(uid)));
      const closed = denied ?? (reason ? t(reason) : undefined);
      const pick = () => {
        if (nav.getState().place.node !== id) nav.getState().go({ ...nav.getState().place, app: "hw", node: id });
        run(id);
      };
      return menuItem(key, t(label), pick, { ...(icon && { icon }), ...(closed && { why: closed }) });
    });

    const why =
      denied ??
      (!system.can("patchUnit")
        ? t("tree.menu.noPatch")
        : canRename(system, cached ?? { kind })
          ? undefined
          : t(cached?.writable ? "tree.menu.noRename" : "tree.menu.noRenameKind"));
    // Имя тома — его место: его меняет место тома в карточке тома. Пункт есть, причина — в подсказке
    const volume = is("vms.volume/1");
    const renameItem = menuItem(
      "rename",
      t("tree.menu.rename"),
      act(() => rename(id, "name")),
      { why: volume ? (why ?? t("card.nameNote.volume")) : why },
    );

    // Короткие меню срезов
    if (detector)
      return menuGroups(
        links,
        [
          ...(canAddUnder(system, kind)
            ? [
                menuItem(
                  "subdetector",
                  t("tree.menu.subdetector"),
                  () => read((parent) => askNewSubdetector(parent.uid)),
                  plus,
                ),
              ]
            : []),
          ...rules,
          renameItem,
          ...params,
          ...fromCard,
        ],
        [star],
        canDelete(system, kind) ? [remove(t("tree.menu.delete"))] : [],
      );
    if (slice === "det" && camera) return menuGroups(links, [addDetectors], params);
    if (slice === "det" && (domain || server || folder)) {
      const toServer = menuItem(
        "toServer",
        t("tree.menu.toServer"),
        act(() => read(openToServer)),
        plus,
      );
      const own = server && serverDetectors(system).length > 0;
      return menuGroups(links, [addDetectors, ...(own ? [toServer] : [])], params);
    }
    if (slice === "arch" && (domain || server)) {
      const own = server ? (archives?.filter((a) => a.parentId === id) ?? []) : [];
      const [only] = own;
      return menuGroups(links, newArchive, params, [
        ...(own.length === 1 && only
          ? [
              menuItem(
                "delete",
                t("tree.menu.deleteArchive", { name: only.name }),
                () => openTask({ do: "remove", ids: [only.uid] }),
                { ...danger, why: isFailover(only) ? t("arc.failover.menu") : undefined },
              ),
            ]
          : []),
        ...exclude,
      ]);
    }

    const devices = free
      ? null
      : archive && domainId && deviceKinds(system).length
        ? { domainId }
        : placeFor(system, { uid: id, kind, domainId });
    const services = serviceKinds(system).length > 0;
    const acsKinds = system.can("createUnits") && hasAbility(system, "acfa", "create");
    const volumes = [...system.kinds.keys()].filter((k) => isOf(system, k, "vms.volume/1"));
    const others = domain || server ? [] : foreignUnder(system, kind);
    const add: MenuEntry[] = [
      ...(devices
        ? [
            menuItem(
              "devices",
              t("addto.devices"),
              // У хранилища поиск идёт с его сервера, как с кнопки карточки
              act(() =>
                archive && domainId
                  ? read(
                      (unit) =>
                        void homeServer(client, system, unit).then((serverId) =>
                          openAddWizard({ domainId, ...(serverId && { serverId }) }),
                        ),
                    )
                  : openAddWizard(devices),
              ),
              plus,
            ),
          ]
        : []),
      ...(archive && volumes.some((k) => hasAbility(system, k, "create"))
        ? [
            menuItem(
              "volume",
              t("tree.menu.addVolume"),
              act(() =>
                read((unit) => {
                  // Строку могли не открывать: о временном архиве узнаём только из ответа
                  if (isFailover(unit)) toast(t("arc.failover.menu"));
                  else openTask({ do: "volume", archive: unit });
                }),
              ),
              { ...plus, why: kept },
            ),
          ]
        : []),
      ...(domain && canAddServers(system)
        ? [
            menuItem(
              "servers",
              t("addto.serversMenu"),
              act(() => openAddServers(id)),
              {
                ...plus,
                hint: serversReason(id) ?? undefined,
              },
            ),
          ]
        : []),
      ...(domain && canAddFolder(system)
        ? [menuItem("newFolder", t("tree.menu.newFolder"), () => void newFolder(null, id), plus)]
        : []),
      ...(server && !free && services
        ? [
            menuItem(
              "service",
              t("tree.menu.addService"),
              act(() => read((unit) => openAddService(unit, true))),
              plus,
            ),
          ]
        : []),
      ...(domain || archive || (server && !free) ? newArchive : []),
      ...(folder && canAddFolder(system) && domainId
        ? [menuItem("newFolder", t("tree.menu.newSubfolder"), () => void newFolder(id, domainId), plus)]
        : []),
      ...(isMovableFolder(system, kind)
        ? [
            menuItem(
              "moveFolder",
              t("tree.menu.moveFolder"),
              () => openTask({ do: "folder", task: { ids: [id], how: "move" } }),
              { icon: "folder" },
            ),
          ]
        : []),
      // Нет права настройки СКУД у этого объекта: единицу под ним не добавить
      ...(acsKinds &&
      domainId &&
      !(cached && rightDenial(cached)) &&
      (camera || ["acfa", "acfa_lock", "ipsrv"].includes(kind))
        ? [
            menuItem(
              "acs",
              t("tree.menu.addAcs"),
              act(() => openAddAcs(id, domainId)),
              plus,
            ),
          ]
        : []),
      ...(camera && takesDetectors(system, kind) ? [addDetectors] : []),
      ...(others.length
        ? [
            menuItem(
              "object",
              t("tree.menu.addObject"),
              act(() => read((parent) => openTask({ do: "add", parent, kinds: others }))),
              plus,
            ),
          ]
        : []),
    ];

    const above = tasks.getState().rows.find((r) => r.type === "node" && r.node.id === target.parentId);
    const parentKind =
      target.parentId === null
        ? undefined
        : (target.parentKind ??
          client.getQueryData<Unit>(unitKey(target.parentId))?.kind ??
          (above?.type === "node" ? above.node.kind : undefined));
    // parentId строки дерева бывает папкой: без прочитанного объекта судит вид строки выше
    const nested = system.kinds.get(kind)?.parents.includes(parentKind ?? "") === true;
    const at = cached ?? { kind, parentId: nested ? (target.parentId ?? "") : null };
    const ownedByDriver = isDriverOwned(system, at);
    const foldered = isFoldered(system, at) && domainId !== null;
    const toFolder = (how: "move" | "add", label: string) =>
      menuItem(how, label, () => openTask({ do: "folder", task: { ids: [id], how } }), { icon: "folder" });
    const whyShort =
      denied || !system.can("patchUnit") || !cached?.writable
        ? why
        : cached.writable.includes("short") || cached.writable.includes("properties.short")
          ? undefined
          : t("problem.NOT_SUPPORTED.short");
    const edit: MenuEntry[] = [
      ...(clip.movable(kind) && (foldered || folder)
        ? [menuItem("cut", t("tree.menu.cut"), () => void clip.cut([id]), { icon: "scissors", keys: "Ctrl+X" })]
        : []),
      ...(clip.ids.length
        ? [
            menuItem("paste", t("tree.menu.paste"), () => clip.paste({ id, kind, domainId }), {
              icon: "clipboard-list",
              keys: "Ctrl+V",
              why: clip.why({ id, kind, domainId }) ?? undefined,
            }),
          ]
        : []),
      ...(foldered ? [toFolder("move", t("tree.menu.move")), toFolder("add", t("tree.menu.addTo"))] : []),
      ...(movesToCamera(system, kind, parentKind)
        ? [
            menuItem("camera", t("tree.menu.toCamera"), () => read((unit) => openTask({ do: "camera", unit })), {
              icon: "move",
            }),
          ]
        : []),
      ...(!free ? [renameItem] : []),
      ...(!volume && !free && !domain && !server && !folder && !archive
        ? [
            menuItem(
              "short",
              t("tree.menu.renameShort"),
              act(() => rename(id, "short")),
              { why: whyShort },
            ),
          ]
        : []),
      ...(camera && system.can("createOperation") && system.allows("DEVICES_SETUP")
        ? [menuItem("copy", t("tree.menu.copySettings"), () => ask("copy"), { icon: "square-check" })]
        : []),
      ...params,
      ...fromCard,
      ...rules,
      star,
    ];

    const del: MenuEntry[] = [
      ...exclude,
      ...(folder && canDelete(system, kind)
        ? [
            menuItem(
              "clear",
              t("tree.menu.clearFolder"),
              act(() => openTask({ do: "clear", folder: { uid: id, name } })),
              danger,
            ),
          ]
        : []),
      ...(canDeleteDomain(system, kind) ? [remove(t("domain.delete"))] : []),
      ...(canDelete(system, kind) &&
      !ownedByDriver &&
      !(isDevicePart(kind) && !isStandalone(system, kind) && !isAcsUnit(parentKind ?? ""))
        ? [
            remove(
              t(
                folder
                  ? "tree.menu.deleteFolder"
                  : archive
                    ? "tree.menu.deleteStorage"
                    : volume
                      ? "tree.menu.deleteVolume"
                      : "tree.menu.deleteOne",
              ),
            ),
          ]
        : []),
    ];
    return menuGroups([...links, ...video], collapseItem(id), add, edit, del);
  };
}

/** Главная камера объекта СКУД — первая в списке. */
function mainCamera({ properties }: Unit): string | undefined {
  const list: unknown = properties["cameras"];
  const first: unknown = Array.isArray(list) ? list[0] : undefined;
  return typeof first === "string" ? first : undefined;
}
