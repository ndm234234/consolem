import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState, type ReactNode } from "react";
import { firstUnitsQuery } from "../../core/units/lists";
import { useNames } from "../RefField";
import { PickWindow } from "./PickWindow";

/** Камер на экране не больше: остальные находят поиском по серверу */
const SHOWN = 200;

interface Props {
  title: string;
  /** Камеры только этого домена: объект СКУД связывают с камерами своего домена */
  domainId: string | null;
  initial?: readonly string[];
  max: number;
  /** Камеры, которых нельзя выбрать: они уже в списке */
  skip?: readonly string[];
  lead?: ReactNode;
  action: (n: number) => string;
  onClose: () => void;
  onPick: (uids: string[]) => void;
}
/** Окно выбора камер: поиск по серверу, до max штук. */
export function CameraPicker({ title, domainId, initial = [], max, skip = [], lead, action, onClose, onPick }: Props) {
  const [typed, setTyped] = useState("");
  const q = useDeferredValue(typed.trim());
  const read = useQuery({
    ...firstUnitsQuery({ implements: "vms.camera/1", ...(domainId && { domainId }), ...(q && { q }) }, SHOWN),
    placeholderData: (was) => was,
  });
  const names = useNames([...initial]);
  // Камеры с одним именем различает устройство или сервер над ними
  const owners = useNames([...new Set(read.data?.flatMap((u) => (u.parentId ? [u.parentId] : [])))]);
  return (
    <PickWindow
      title={title}
      items={read.data
        ?.filter((u) => !skip.includes(u.uid))
        .slice(0, SHOWN)
        .map((u) => ({
          uid: u.uid,
          name: u.name,
          ...hintOf(owners.get(u.parentId ?? "")),
        }))}
      initial={initial}
      names={names}
      max={max}
      q={typed}
      onQ={setTyped}
      lead={lead}
      action={action}
      onClose={onClose}
      onPick={onPick}
    />
  );
}

const hintOf = (hint: string | undefined) => (hint ? { hint } : {});
