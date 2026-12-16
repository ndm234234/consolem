import type { ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { BrowseAnyServer } from "./AskServer";
import { BrowseButton } from "./BrowseButton";

/** Чей путь: сервер самого объекта, а нет его — ближайшего родителя (у детектора — сервер камеры). */
export interface PathOwner {
  serverId?: string | undefined;
  parentId?: string | null | undefined;
}
interface Props extends Omit<ComponentProps<"input">, "type" | "onChange"> {
  value: string;
  mode: "file" | "folder";
  owner: PathOwner | null;
  onChange: (path: string) => void;
}
/** Путь на сервере с кнопкой «Обзор…». Сервер неизвестен — о нём спросит само окно. */
export function PathInput({ mode, owner, onChange, ...input }: Props) {
  const system = useSystem();
  const above = (owner?.serverId === undefined && owner?.parentId) || null;
  const parent = useQuery({
    queryKey: ["serverAbove", above],
    enabled: above !== null,
    staleTime: 0,
    queryFn: async ({ client }) => {
      for (let uid = above; uid;) {
        const unit = await client.query(unitQuery(uid));
        if (isOf(system, unit.kind, "vms.server/1")) return unit.uid;
        const { serverId } = unit.properties;
        if (typeof serverId === "string" && serverId) return serverId;
        uid = unit.parentId ?? null;
      }
      return null;
    },
  });
  const serverId = owner?.serverId ?? parent.data;
  const files = { mode, start: input.value.trim(), onPick: (path: string) => onChange(path) };
  return (
    <div className="gb-in">
      <input {...input} type="text" onChange={(e) => onChange(e.target.value)} />
      {serverId ? (
        <BrowseButton {...files} allowNew={mode === "folder"} source={{ serverId }} />
      ) : (
        !parent.isLoading && <BrowseAnyServer {...files} />
      )}
    </div>
  );
}
