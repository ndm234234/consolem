import { useLayoutEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { ApiError } from "../core/api/problem";
import { useIsPending } from "../core/deletion/deletion";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useText } from "../core/i18n/useText";
import { canDelete, isOf } from "../core/kinds/abilities";
import { denialOf, systemFor } from "../core/kinds/rights";
import { SystemPart, useSystem } from "../core/kinds/SystemProvider";
import type { System } from "../core/kinds/system";
import { useNav } from "../core/nav/nav";
import { rememberTab, usualTab } from "../core/nav/usualTab";
import { unitQuery } from "../core/units/queries";
import { usePlacePages, useVariant } from "../core/variant";
import { BaseCard } from "../form/BaseCard";
import { SchemaCard, schemaTabs } from "../form/SchemaCard";
import { asFields, entries } from "../form/schema";
import { useChildList } from "../form/useChildren";
import { useUnitSchema } from "../form/useUnitSchema";
import { PageFailed } from "../subsystem/PageFailed";
import { usePage } from "../subsystem/usePage";
import { AddButton } from "../tree/AddButton";
import { UnitCopyButton } from "../tree/copy/UnitCopy";
import { canCopySettings } from "../tree/handKinds";
import { HiddenNote } from "../tree/HiddenNote";
import { useTreeView } from "../tree/useTree";
import { StarButton, UnitMenu } from "../tree/UnitMenu";
import { openTask } from "../tree/unitTasks";
import { Button } from "../ui/Button";
import { CardPlace } from "../ui/useBlock";
import { CardError } from "./CardError";
import { CardFoot } from "./CardFoot";
import { Crumbs, UpButton } from "./Crumbs";
import { cardFor } from "./cardFor";
import { CARDS } from "./cards";
import { DeniedNote } from "./DeniedNote";
import { DeleteNote } from "./DeleteNote";
import { detectorCards } from "./detectors/DetectorPlace";
import { FullScreenButton } from "./fullScreen";
import { useChangedTabs } from "../core/draft/blocks";
import { useShowTabs } from "./openTabs";
import { AllParams, PageTab, useAllParams } from "./PageTab";
import { StatusNotes } from "./StatusNotes";
import { STORAGE_CARDS } from "./storages/StoragePlace";

// Своя страница заменяет вкладки вида; вкладки механизма остаются
const MECHANISM_TABS = new Set(["acc"]);

// Папка и том: вкладок нет, есть содержимое
const NO_TABS = ["core.folder/1", "vms.volume/1", "vms.detector/1", "vms.subdetector/1"];
// Места, которые срез «Детекторы» открывает на детекторах
const DETECTOR_PLACES = ["core.domain/1", "core.folder/1", "vms.server/1"];

/** Открытый объект: путь, вкладки, карточка, «Показать план». */
export function UnitPage({ uid }: { uid: string }) {
  const t = useT();
  const problemText = useProblemText();
  const unit = useQuery(unitQuery(uid));
  if (unit.data && !unit.error) return <Allowed key={uid} unit={unit.data} />;
  if (!unit.error) return <div className="sc" aria-busy="true" />;
  const gone = unit.error instanceof ApiError && unit.error.status === 404;
  return (
    <div className="sc">
      <div className="nt err" role="status">
        {gone ? t("card.gone") : t("card.unreadable", { reason: problemText(unit.error) })}
      </div>
    </div>
  );
}

/** Карточка видит систему без того, чего вошедшему с этим объектом нельзя. */
function Allowed({ unit }: { unit: Unit }) {
  const common = useSystem();
  const system = useMemo(() => systemFor(common, unit), [common, unit]);
  return (
    <SystemPart system={system}>
      <UnitView unit={unit} common={common} />
    </SystemPart>
  );
}

function UnitView({ unit, common }: { unit: Unit; common: System }) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  const schema = useUnitSchema(unit);
  const page = usePage(unit);
  const variant = useVariant();
  const { slice, group } = useTreeView();
  // Папка, домен и сервер среза «Детекторы»
  const detectorPlace =
    usePlacePages() &&
    slice === "det" &&
    group === "folder" &&
    DETECTOR_PLACES.some((profile) => isOf(system, unit.kind, profile));
  const ownCard = cardFor(
    system,
    unit,
    place.slice === "arch" ? STORAGE_CARDS : detectorPlace ? detectorCards(variant) : CARDS,
  );
  const all = useAllParams(
    page.open || (ownCard !== null && entries(asFields(system.kinds.get(unit.kind)?.schema)).length > 0),
    unit.kind,
  );
  const card = all.on ? null : ownCard;
  const children = useChildList(card?.tabsByChildren ? unit.uid : null);
  const ownTabs = card
    ? card.tabs(unit, system, children).map(({ id, label }) => ({ id, label: t(label) }))
    : schema
      ? schemaTabs(schema).map(({ id, label }) => ({ id, label: text(label ?? undefined) || t("card.main") }))
      : [];
  const paged = page.open && !all.on;
  const tabs = paged
    ? [{ id: "gen", label: t("page.tab") }, ...(card ? ownTabs : []).filter((x) => MECHANISM_TABS.has(x.id))]
    : ownTabs;
  // «Все параметры» детектора и тома — со вкладками схемы, как в старой
  const tabless = NO_TABS.some((profile) => isOf(system, unit.kind, profile)) && !(detectorPlace && tabs.length > 1);
  const allTabs = all.on && ["vms.detector/1", "vms.volume/1"].some((profile) => isOf(system, unit.kind, profile));
  const shownTabs = tabless && !allTabs ? [] : tabs;
  useShowTabs(unit, shownTabs);
  const usual = useUsualTab(unit, detectorPlace);
  // Вкладку места срез «Детекторы» помнит отдельно: на других срезах выбирали другую
  const tabKey = all.on ? `all:${unit.kind}` : detectorPlace ? `det:${unit.kind}` : unit.kind;
  const tab =
    ((place.node || usual?.startsWith("!")) && place.tab === undefined
      ? usualTab(tabKey, tabs, usual)
      : (tabs.find((x) => x.id === (place.node ? place.tab : "gen")) ?? tabs[0])?.id) ?? "gen";
  // Другая вкладка — с начала
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [tab]);
  const pending = useIsPending(unit.uid);
  // Карточка поддетектора правит и свой детектор
  const host = isOf(system, unit.kind, "vms.subdetector/1") && unit.parentId ? unit.parentId : unit.uid;
  const changedOn = useChangedTabs(host);
  const onPage = paged && tab === "gen";
  // На вкладке «Архив» запрет на камеру может не касаться записи в хранилища
  const tabSystem = useMemo(
    () => (tab === "rec" ? systemFor(common, unit, true) : system),
    [tab, common, unit, system],
  );
  const Card = card?.Card;
  const AllCard = all.on ? ownCard?.AllCard : undefined;
  const HeadActions = card?.HeadActions;
  return (
    <>
      <div className="hd">
        <div className="hd-act">
          <UpButton unit={unit} tab={tab} />
          <Crumbs unit={unit} />
          <AddButton unit={unit} quiet={detectorPlace && (tab === "det" || variant === "table")} />
          {HeadActions
            ? system.allows("DEVICES_SETUP") && <HeadActions unit={unit} />
            : canCopySettings(system, unit.kind) && !denialOf(unit, "edit") && <UnitCopyButton unit={unit} />}
          {isOf(system, unit.kind, "vms.detector/1") && canDelete(system, unit.kind) && !denialOf(unit, "delete") && (
            <Button small danger onClick={() => openTask({ do: "remove", ids: [unit.uid] })}>
              {t("card.remove")}
            </Button>
          )}
          <UnitMenu unit={unit} />
          <StarButton unit={unit} />
          <FullScreenButton />
        </div>
        {shownTabs.length > 0 && (
          <div className="tabs">
            {shownTabs.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={id === tab ? "tab on" : "tab"}
                onClick={() => {
                  rememberTab(tabKey, { id, label });
                  go({ ...place, app: "hw", node: unit.uid, tab: id });
                }}
              >
                {label}
                {changedOn(id) && (
                  <span
                    className="tab-dot"
                    role="img"
                    title={t("sections.unfinished")}
                    aria-label={t("sections.unfinished")}
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      <DeleteNote uid={unit.uid} />
      <div ref={body} className={pending ? "sc pend-ro" : "sc"} inert={pending}>
        <HiddenNote unit={unit} />
        <DeniedNote unit={unit} tab={tab} />
        <StatusNotes unit={unit} tab={tab} />
        {page.failed !== null && (
          <PageFailed
            what={t(card ? "page.failedCard" : "page.failedSchema")}
            reason={page.failed}
            onRetry={page.retry}
          />
        )}
        {page.open && (
          <PageTab key={page.key} unit={unit} hidden={!onPage} onFail={page.fail} onAll={() => all.set(true)} />
        )}
        {all.on && !AllCard && (
          <AllParams unit={unit} first={tab === tabs[0]?.id} base={ownCard !== null} onBack={() => all.set(false)} />
        )}
        {!onPage && (
          <CardPlace value={{ owner: host, tab }}>
            <CardError key={`${unit.uid}|${tab}`}>
              {AllCard ? (
                <AllCard unit={unit} tab={tab} onBack={() => all.set(false)} />
              ) : Card ? (
                <SystemPart system={tabSystem}>
                  <Card unit={unit} tab={tab} />
                </SystemPart>
              ) : all.on && ownCard && schema ? (
                <BaseCard unit={unit} schema={schema} tab={tab} />
              ) : (
                schema && <SchemaCard unit={unit} schema={schema} tab={tab} all={all.on} />
              )}
            </CardError>
          </CardPlace>
        )}
      </div>
      {/* Здесь применяют и правки других объектов */}
      <SystemPart system={common}>{!pending && <CardFoot uid={host} />}</SystemPart>
    </>
  );
}

/** Вкладка, на которой срез открывает объект этого вида; «!» — важнее той, что выбирали. */
function useUsualTab({ kind }: Unit, detectorPlace: boolean): string | undefined {
  const system = useSystem();
  const { slice, group } = useTreeView();
  const variant = useVariant();
  const is = (profile: string) => isOf(system, kind, profile);
  if (slice === "det" && is("vms.camera/1")) return "!det";
  if (detectorPlace && variant === "tabs") return "det";
  if (slice === "arch") return is("vms.archive/1") ? "!arch" : is("vms.camera/1") ? "!rec" : "!stor";
  if (is("core.domain/1") && group === "folder") return "flds";
  return undefined;
}
