import { useQueryClient } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useDomainChoice, useDomains } from "../core/domain/domain";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import type { SliceId, System } from "../core/kinds/system";
import { useNav } from "../core/nav/nav";
import { groupPlace } from "../core/units/group";
import { unitQuery } from "../core/units/queries";
import { sliceUnits } from "./sliceUnits";

const STORAGE = ["core.domain/1", "vms.server/1", "vms.archive/1", "vms.volume/1"];
// Открытое место остаётся открытым и там, где срез его строки не показывает
const PLACES = [...STORAGE, "core.folder/1", "vms.detector/1", "vms.subdetector/1"];

/** Другой срез: объект, которого в нём нет, уступает место серверу или домену. */
export function useSliceGo() {
  const client = useQueryClient();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const chosen = useDomainChoice();
  const domains = useDomains().data;
  const first = chosen ?? domains?.[0]?.uid;

  return async (slice: SliceId) => {
    const { app, node, tab } = place;
    const unit = node && !groupPlace(node) ? await client.query(unitQuery(node)).catch(() => null) : null;
    const to = unit ? keptIn(system, slice, unit, first) : node;
    // Вкладку, которую выбрал срез, человек не выбирал
    const own = [slice, place.slice].some((s) => s === "arch" || s === "det");
    go({ app, slice, ...(to && { node: to }), ...(tab && to === node && !own && { tab }) });
  };
}

function keptIn(system: System, slice: SliceId, unit: Unit, first: string | undefined): string | undefined {
  const is = (profiles: string[]) => profiles.some((p) => isOf(system, unit.kind, p));
  const domain = unit.domainId ?? first;
  if (slice === "det") return is(["vms.detector/1", "vms.subdetector/1"]) ? unit.uid : (first ?? domain);
  if (slice === "arch") {
    const { serverId } = unit.properties;
    return is(STORAGE) ? unit.uid : typeof serverId === "string" ? serverId : domain;
  }
  if (is(PLACES) || (slice !== "srv" && slice !== "cam" && slice !== "acfa")) return unit.uid;
  const kinds =
    slice === "srv"
      ? [...system.kinds.values()].filter((k) => k["x-ui-category"]?.some((c) => c.view === "sys")).map((k) => k.kind)
      : (sliceUnits(system.kinds, slice)?.kinds ?? []);
  return kinds.includes(unit.kind) ? unit.uid : domain;
}
