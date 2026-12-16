import type { Unit } from "../../core/api/gen/contract.schemas";
import { optionsOf, rivals } from "../../form/detectors/family";

type Conflicts = Readonly<Record<string, readonly string[]>>;
interface Facts {
  /** Камеры этих детекторов */
  cameras: ReadonlyMap<string, Unit>;
  /** Несовместимые виды аналитики: x-conflicts вида детектора */
  conflictsOf: (kind: string) => Conflicts | undefined;
}

/**
 * Детекторы, которые план включит вместе, а вместе они не работают: кому кто мешает.
 * Сервер проверяет каждый объект отдельно и такую пару до записи не видит.
 */
export function pairClashes(list: readonly Unit[], { cameras, conflictsOf }: Facts): Map<string, Unit> {
  const cameraOf = (u: Unit) => cameras.get(u.parentId ?? "");
  const serverOf = (u: Unit) => u.properties["serverId"] ?? cameraOf(u)?.properties["serverId"];
  // Серверные детекторы: пакет аналитики — один на компьютер сервера
  const analytics = ({ properties: p }: Unit) =>
    p["builtin"] !== true && p["detectorKind"] === "other" ? p["analyticsKind"] : undefined;
  const onServer = (a: Unit, b: Unit) =>
    typeof serverOf(a) === "string" &&
    serverOf(a) === serverOf(b) &&
    rivals(conflictsOf(a.kind), analytics(a)).some((code) => code === analytics(b));
  // Встроенные: с чем детектор не работает, называет камера
  const inCamera = (a: Unit, b: Unit) =>
    a.parentId === b.parentId &&
    a.properties["builtin"] === true &&
    b.properties["builtin"] === true &&
    !!optionOf(a)?.conflicts.includes(String(b.properties["template"]));
  const optionOf = (u: Unit) => {
    const camera = cameraOf(u);
    return camera && optionsOf(camera).find((o) => o.template === u.properties["template"]);
  };
  const out = new Map<string, Unit>();
  for (const a of list) {
    const rival = list.find((b) => b !== a && (onServer(a, b) || inCamera(a, b) || inCamera(b, a)));
    if (rival) out.set(a.uid, rival);
  }
  return out;
}
