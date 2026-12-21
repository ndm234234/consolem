import type { Unit } from "../../core/api/gen/contract.schemas";
import type { ProfileCard } from "../../core/kinds/card";
import type { Variant } from "../../core/variant";
import type { Scope } from "../../tree/detectors/rows";
import { isAllocated } from "../../tree/servers/useServerMove";
import { CARDS } from "../cards";
import { lazyPart } from "../../ui/lazyPart";

const PlaceDetectors = lazyPart(async () => (await import("../../tree/detectors/PlaceDetectors")).PlaceDetectors);
const DetectorFolder = lazyPart(async () => (await import("../../tree/detectors/DetectorFolder")).DetectorFolder);
const DomainNotes = lazyPart(async () => (await import("../../cards/core.domain/DomainCard")).DomainNotes);

const FOLDER = "core.folder/1";
const DOMAIN = "core.domain/1";
const PLACES = [DOMAIN, FOLDER, "vms.server/1"];
/** Своих вкладок у места — только те, что нужны и здесь: папки и общие сведения. */
const KEPT = new Set(["flds", "gen"]);

const folderOf = ({ uid, name, domainId }: Unit) => ({ uid, name, domainId: domainId ?? "" });

/** Срез «Детекторы»: домен, папка и сервер показывают сначала свои детекторы. Образец — withStorages. */
const withDetectors = (card: ProfileCard): ProfileCard => {
  const { Card } = card;
  return {
    ...card,
    tabs: (unit, system, children) => {
      const own = card.tabs(unit, system, children);
      if (!isAllocated(unit)) return own;
      return [{ id: "det", label: "tree.slice.det" }, ...own.filter((x) => KEPT.has(x.id))];
    },
    Card: function DetectorPlace({ unit, tab }: { unit: Unit; tab: string }) {
      if (tab !== "det") return <Card unit={unit} tab={tab} />;
      const { uid } = unit;
      const scope: Scope =
        card.for === DOMAIN
          ? { of: "domain", domainId: uid }
          : card.for === FOLDER
            ? { of: "folder", uid }
            : { of: "server", uid };
      return (
        <>
          {card.for === DOMAIN && <DomainNotes unit={unit} />}
          <PlaceDetectors
            key={uid}
            scope={scope}
            place={uid}
            folder={card.for === FOLDER ? folderOf(unit) : undefined}
          />
        </>
      );
    },
  };
};

/** То же одной таблицей: содержимое папки и папки домена — вместе с детекторами. */
const withTable = (card: ProfileCard): ProfileCard => {
  if (card.for !== DOMAIN && card.for !== FOLDER) return withDetectors(card);
  const { Card } = card;
  return {
    ...card,
    tabs: (unit, system, children) => card.tabs(unit, system, children).filter((x) => KEPT.has(x.id)),
    Card: function DetectorTablePlace({ unit, tab }: { unit: Unit; tab: string }) {
      if (card.for === FOLDER)
        return <DetectorFolder key={unit.uid} folder={folderOf(unit)} domainId={unit.domainId ?? ""} />;
      if (tab !== "flds") return <Card unit={unit} tab={tab} />;
      return (
        <>
          <DomainNotes unit={unit} />
          <DetectorFolder key={unit.uid} domainId={unit.uid} />
        </>
      );
    },
  };
};

const each = (change: (card: ProfileCard) => ProfileCard) =>
  CARDS.map((card) => (PLACES.includes(card.for) ? change(card) : card));
const BY_VARIANT: Record<Variant, readonly ProfileCard[]> = {
  now: CARDS,
  flat: CARDS,
  tabs: each(withDetectors),
  table: each(withTable),
};
export const detectorCards = (variant: Variant) => BY_VARIANT[variant];
