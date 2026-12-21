import type { Unit } from "../../core/api/gen/contract.schemas";
import type { ProfileCard } from "../../core/kinds/card";
import { hasProfile } from "../../core/kinds/system";
import { isAllocated } from "../../tree/servers/useServerMove";
import { CARDS } from "../cards";
import { lazyPart } from "../../ui/lazyPart";

const ArchivesTable = lazyPart(async () => (await import("./ArchivesTable")).ArchivesTable);
const DomainNotes = lazyPart(async () => (await import("../../cards/core.domain/DomainCard")).DomainNotes);
const EdgeOverview = lazyPart(async () => (await import("./EdgeOverview")).EdgeOverview);
const ServerRecording = lazyPart(async () => (await import("../../cards/vms.server/ServerRecording")).ServerRecording);

const PLACES = ["core.domain/1", "vms.server/1"];

/** Срез «Хранилища»: домен и сервер показывают сначала свои хранилища. */
const withStorages = (card: ProfileCard): ProfileCard => {
  const { Card } = card;
  return {
    ...card,
    tabs: (unit, system, children) => {
      const own = card.tabs(unit, system, children);
      if (!isAllocated(unit) || !hasProfile(system.kinds, "vms.archive/1")) return own;
      const edges = hasProfile(system.kinds, "vms.edge/1");
      return [
        { id: "stor", label: "tree.slice.arch" },
        ...(edges ? [{ id: "edges", label: "edge.list" } as const] : []),
        ...own.filter((x) => x.id === "gen"),
      ];
    },
    Card: function StoragePlace({ unit, tab }: { unit: Unit; tab: string }) {
      const View = tab === "stor" ? ArchivesTable : tab === "edges" ? EdgeOverview : null;
      if (!View) return <Card unit={unit} tab={tab} />;
      return (
        <>
          {card.for === "core.domain/1" && <DomainNotes unit={unit} />}
          <View key={unit.uid} place={unit} />
          {card.for === "vms.server/1" && tab === "stor" && <ServerRecording key={`${unit.uid}:rec`} place={unit} />}
        </>
      );
    },
  };
};

export const STORAGE_CARDS = CARDS.map((card) => (PLACES.includes(card.for) ? withStorages(card) : card));
