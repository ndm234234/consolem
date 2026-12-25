import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Unit } from "../core/api/gen/contract.schemas";
import { drafts, editUnit } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { childrenQuery, unitQuery } from "../core/units/queries";
import { toast } from "../ui/toasts";
import { canSwitch, ENABLED, isOn } from "./enabled";

/** Вход или выход включили — нужен включённый канал, выключили последний — не нужен. null — канал менять не надо. */
export function channelAfter(channel: Unit, others: readonly Unit[], on: boolean, isOn: (u: Unit) => boolean) {
  const need = on || others.some(isOn);
  return isOn(channel) === need ? null : need;
}

/** Что сделать с каналом ввода-вывода вслед за его входом или выходом. Строка канала — в плане входа, как в старой. */
export function useChannelSwitch(unit: Unit): (on: boolean) => void {
  const t = useT();
  const system = useSystem();
  const client = useQueryClient();
  const { parentId } = unit;
  // Канал и его входы читаем заранее: к щелчку они обычно уже здесь
  const parent = useQuery({ ...unitQuery(parentId ?? ""), enabled: parentId !== null }).data;
  useQuery({ ...childrenQuery(parentId ?? ""), enabled: parent?.kind === "channel" });
  const follow = async (on: boolean) => {
    if (parentId === null) return;
    // Щёлкнули раньше, чем они прочитаны, — дождаться: иначе канал молча остался бы прежним
    const channel = await client.query(unitQuery(parentId));
    if (channel.kind !== "channel" || !canSwitch(system, channel)) return;
    const siblings = await client.query(childrenQuery(parentId));
    const all = drafts.getState().drafts;
    // Пока читали, переключатель вернули
    if (isOn(unit, all[unit.uid]) !== on) return;
    const others = siblings.filter((u) => u.uid !== unit.uid);
    const next = channelAfter(channel, others, on, (u) => isOn(u, all[u.uid]));
    if (next === null) return;
    editUnit(channel, ENABLED, next, unit.uid);
    // Вернули то, что на сервере, — правка канала просто ушла, говорить не о чем
    if (isOn(channel, undefined) !== next)
      toast(t(next ? "periph.channelOn" : "periph.channelOff", { name: channel.name }));
  };
  return (on) => {
    // Канал не прочитан — правим только вход
    follow(on).catch(() => undefined);
  };
}
