import { useQuery } from "@tanstack/react-query";
import { getCreatable } from "../core/api/gen/contract";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { isOf } from "../core/kinds/abilities";
import { useDenialText } from "../core/kinds/useDenialText";
import type { System } from "../core/kinds/system";
import { useSystem } from "../core/kinds/SystemProvider";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { AddForm, type Offer } from "./AddForm";
import { rightDenial } from "./service/acsScope";

/** Виды, которые оператор создаёт под объектом этого вида. */
export function kindsUnder({ kinds, can }: System, kind: string): string[] {
  if (!can("createUnits")) return [];
  return [...kinds.values()]
    .filter((k) => k.capabilities?.includes("create") && k.createParents?.includes(kind))
    .map((k) => k.kind);
}

/** Можно ли что-то создать под объектом. */
export const canAddUnder = (system: System, kind: string) =>
  kindsUnder(system, kind).length > 0 ||
  (system.kinds.get(kind)?.dynamicCreate === true && system.can("createUnits") && system.can("getCreatable"));

/** Что можно создать под объектом сейчас. */
export function useOffer(parent: Pick<Unit, "uid" | "kind"> | undefined) {
  const system = useSystem();
  return useQuery({
    queryKey: ["creatable", parent?.uid],
    enabled: parent !== undefined,
    staleTime: 0,
    queryFn: async (): Promise<Offer[]> => {
      if (!parent) return [];
      return system.can("getCreatable")
        ? (await getCreatable(parent.uid)).items
        : kindsUnder(system, parent.kind).map((kind) => ({ kind, allowed: true }));
    },
  });
}

interface Props {
  parent: Unit;
  /** Создать только объект этого профиля */
  only?: string;
  /** Создать только эти виды; среди них бывают корневые: их сервер или домен — сам объект */
  kinds?: readonly string[];
  onClose: () => void;
  onCreated: (unit: Unit) => void;
}
/** Новый объект по схеме вида. Создаёт сразу, без плана. */
export function AddDialog({ parent, only, kinds, onClose, onCreated }: Props) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const denialText = useDenialText();
  const offer = useOffer(parent);
  const under = kindsUnder(system, parent.kind);
  const items: Offer[] = [
    ...(offer.data ?? []).filter((x) => (!only || isOf(system, x.kind, only)) && (!kinds || kinds.includes(x.kind))),
    ...(kinds ?? []).filter((k) => !under.includes(k)).map((kind) => ({ kind, allowed: true })),
  ];
  // Корневой объект домена: родителя у него нет
  const atRoot = isOf(system, parent.kind, "core.domain/1");
  const title = atRoot ? t("card.add") : t("card.addUnder", { name: parent.name });
  // Нет права настройки СКУД у родителя: формы нет, причина названа
  const right = rightDenial(parent);
  if (right)
    return (
      <Dialog title={title} onClose={onClose} foot={<Button onClick={onClose}>{t("common.close")}</Button>}>
        {denialText(right)}
      </Dialog>
    );
  if (items.some((x) => x.allowed))
    return <AddForm title={title} parent={parent} offer={items} onClose={onClose} onCreated={onCreated} />;
  const reason = offer.error ?? (items[0]?.reason && { code: items[0].reason });
  return (
    <Dialog title={title} onClose={onClose} foot={<Button onClick={onClose}>{t("common.close")}</Button>}>
      {offer.isPending
        ? t("common.loading")
        : reason
          ? t("card.noAdd", { reason: problemText(reason) })
          : t("card.nothingToAdd")}
    </Dialog>
  );
}
