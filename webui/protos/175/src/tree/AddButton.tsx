import { useQueryClient } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { hasAbility, isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import type { System } from "../core/kinds/system";
import { useServersReason } from "../core/licenses/useServersReason";
import { deviceKinds } from "../form/add/device";
import { homeServer, otherGroups, placeFor } from "../form/add/entries";
import { openAddWizard } from "../form/add/store";
import { canAddUnder } from "../form/AddDialog";
import { serviceKinds } from "../form/service/kinds";
import { rightDenial } from "../form/service/acsScope";
import { openAddAcs, openAddService } from "../form/service/wizard";
import { archiveKinds, openNewArchive } from "../form/storage/newArchive/openNewArchive";
import { Button } from "../ui/Button";
import { ButtonChevron } from "../ui/Chevron";
import { Icon } from "../ui/Icon";
import { Menu, type MenuEntry } from "../ui/Menu";
import { isAcsUnit, isHand, SERVICES } from "./handKinds";
import { canAddServers, openAddServers } from "./servers/openAddServers";
import { isAllocated } from "./servers/useServerMove";
import { openTask } from "./unitTasks";
import { useTreeView } from "./useTree";

/** Кнопки «Добавить…» в шапке карточки: что создают от этого объекта. */
export function AddButton({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { slice } = useTreeView();
  const domain = isOf(system, unit.kind, "core.domain/1");
  return (
    <>
      <MainAdd unit={unit} archives={slice === "arch"} />
      {domain && rootKinds(system).length > 0 && (
        <Plus
          label={t("card.object")}
          hint={t("card.objectHint")}
          onClick={() => openTask({ do: "add", parent: unit, kinds: rootKinds(system) })}
        />
      )}
    </>
  );
}

function MainAdd({ unit, archives }: { unit: Unit; archives: boolean }) {
  const t = useT();
  const system = useSystem();
  const is = (profile: string) => isOf(system, unit.kind, profile);
  const place = placeFor(system, unit);
  if (!isAllocated(unit) || is("vms.detector/1") || (is("vms.volume/1") && !archives)) return null;
  if (is("core.folder/1"))
    return place && <Plus primary label={t("addto.intoFolder")} onClick={() => openAddWizard(place)} />;
  if (archives && archiveKinds(system).length) return <NewArchive unit={unit} />;
  if (is("core.domain/1") || is("vms.server/1")) return <SplitAdd unit={unit} />;
  if (!isHand(system, unit.kind)) {
    if (!canAddUnder(system, unit.kind)) return null;
    return <Plus label={t("card.add")} onClick={() => openTask({ do: "add", parent: unit, kinds: null })} />;
  }
  return <ForeignAdd unit={unit} />;
}

/** От объекта, под которым ничего не создают: добавить такое же рядом. */
function ForeignAdd({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const client = useQueryClient();
  const { domainId } = unit;
  if (!domainId) return null;
  if (SERVICES.has(unit.kind))
    return (
      serviceKinds(system).length > 0 && (
        <Plus label={t("tree.menu.addService")} onClick={() => openAddService(unit, false)} />
      )
    );
  // Объект СКУД: свой мастер, а при отказе по праву кнопки нет, как и у «+»
  if (
    isAcsUnit(unit.kind) ||
    isOf(system, unit.kind, "vms.acs/1") ||
    (unit.kind === "relay" && unit.properties["model"] !== undefined)
  )
    return rightDenial(unit) ? null : <Plus label={t("acs.add")} onClick={() => openAddAcs(unit.uid, domainId)} />;
  if (!deviceKinds(system).length) return null;
  return (
    <Plus
      // Реле с шаблоном — часть контроллера СКУД, как его замок
      label={t(
        isAcsUnit(unit.kind) || (unit.kind === "relay" && unit.properties["model"] !== undefined)
          ? "add.acfa"
          : "add.title",
      )}
      onClick={() =>
        void homeServer(client, system, unit).then((serverId) =>
          openAddWizard({ domainId, ...(serverId && { serverId }) }),
        )
      }
    />
  );
}

/** Видеокарта сервера: только устройства. */
export function AddDevices({ unit }: { unit: Unit }) {
  const t = useT();
  const place = placeFor(useSystem(), unit);
  return place && <Plus label={t("add.title")} onClick={() => openAddWizard(place)} />;
}

/** Домен и сервер: устройства, а под стрелкой — остальное. */
function SplitAdd({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const serversReason = useServersReason();
  const place = placeFor(system, unit);
  const domain = isOf(system, unit.kind, "core.domain/1");
  const reason = domain ? serversReason(unit.uid) : "";
  const menu: MenuEntry[] = [
    ...(domain && canAddServers(system)
      ? [
          {
            id: "servers",
            label: t("addto.servers"),
            disabled: !!reason,
            ...(reason && { hint: reason }),
            onPick: () => openAddServers(unit.uid),
          },
        ]
      : []),
    ...otherGroups(system, unit)
      .filter(({ id }) => id !== "other" || !domain)
      .map(({ id, kinds }) => ({
        id,
        label: t(`addto.${id}`),
        onPick: () => {
          if (id === "archive") openNewArchive(system, unit);
          else if (id === "service") openAddService(unit, true);
          else if (id === "acs") openAddAcs(unit.uid, unit.domainId ?? unit.uid);
          else if (id === "plugin") openTask({ do: "plugin", at: unit });
          else openTask({ do: "add", parent: unit, kinds });
        },
      })),
  ];
  return (
    <span className="btn-split">
      {place && <Plus label={t("add.title")} onClick={() => openAddWizard(place)} />}
      {menu.length > 0 && (
        <Menu
          align="end"
          button={
            <Button
              small
              className={place ? "btn-split-arrow" : ""}
              aria-label={t("addto.more")}
              title={t("addto.more")}
            >
              {!place && t("addto.more")}
              <ButtonChevron />
            </Button>
          }
          items={menu}
        />
      )}
    </span>
  );
}

/** Срез «Хранилища»: новое хранилище там же, где это. */
function NewArchive({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  return <Plus label={t("anew.button")} onClick={() => openNewArchive(system, unit)} />;
}

function Plus({
  label,
  hint,
  primary = false,
  onClick,
}: {
  label: string;
  hint?: string;
  primary?: boolean;
  onClick: () => void;
}) {
  return (
    <Button small primary={primary} title={hint} onClick={onClick}>
      <Icon name="plus" />
      {label}
    </Button>
  );
}

/** Виды без своего мастера, которые создают в корне домена. */
const rootKinds = (system: System): string[] =>
  system.can("createUnits")
    ? [...system.kinds.values()]
        .filter(
          (k) => k.createParents?.includes(null) && hasAbility(system, k.kind, "create") && !isHand(system, k.kind),
        )
        .map((k) => k.kind)
    : [];
