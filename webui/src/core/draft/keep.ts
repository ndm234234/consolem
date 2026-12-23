import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { meQuery } from "../kinds/queries";
import { learning } from "../learn/mode";
import { readPersonal, writePersonal } from "../personal";
import { isSecretName } from "../secret";
import { useSystem } from "../kinds/SystemProvider";
import type { Unit } from "../api/gen/contract.schemas";
import type { System } from "../kinds/system";
import { unitsByIds } from "../units/lists";
import { isRecord, plan, samePath, type Accepted, type Draft, type Path } from "./draft";
import { drafts, openDrafts } from "./drafts";

const KEY = "consolem.webui.draft";
interface Kept {
  userId: string;
  drafts: Record<string, Draft>;
  /** Принятые, но не применённые правки, и без черновика: без них возврат поля к прежнему значению — не правка */
  accepted?: Record<string, readonly Accepted[]>;
  /** Сколько правок не сохраняем: секреты и шаги своих страниц */
  lost: number;
}
const SECRET = /pass|secret|token|login|user|пароль/i;

/** Пароль и имя пользователя в хранилище браузера не пишем. */
function isSecret({ kinds }: Pick<System, "kinds">, kind: string, path: Path): boolean {
  if (path.some((key) => SECRET.test(key))) return true;
  const fields = kinds.get(kind)?.schema["properties"] as Record<string, Record<string, unknown>> | undefined;
  const field = fields?.[path[1] ?? ""];
  return field?.["writeOnly"] === true || field?.["format"] === "password";
}

/** Пароль внутри значения: правят список или запись целиком. */
const holdsSecret = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(holdsSecret)
    : isRecord(value) && Object.entries(value).some(([key, v]) => (isSecretName(key) && !!v) || holdsSecret(v));

/** Объект без секретов: применённый пароль остаётся в базе правки. */
function bare(system: Pick<System, "kinds">, unit: Unit): Unit {
  const clean = (of: unknown, path: Path): unknown =>
    isRecord(of)
      ? Object.fromEntries(
          Object.entries(of).flatMap(([key, v]) =>
            isSecret(system, unit.kind, [...path, key]) ? [] : [[key, clean(v, [...path, key])]],
          ),
        )
      : of;
  return { ...unit, properties: clean(unit.properties, ["properties"]) as Unit["properties"] };
}

/** Чего bare не сохранил — из свежего объекта: имя пользователя сервер отдаёт. */
function refilled(system: Pick<System, "kinds">, base: Unit, now: Unit): Unit {
  const fill = (of: unknown, from: unknown, path: Path): unknown => {
    if (!isRecord(of) || !isRecord(from)) return of;
    const own = Object.entries(of).map(([key, v]) => [key, fill(v, from[key], [...path, key])] as const);
    const lost = Object.entries(from).filter(([key]) => !(key in of) && isSecret(system, base.kind, [...path, key]));
    return Object.fromEntries([...own, ...lost]);
  };
  return { ...base, properties: fill(base.properties, now.properties, ["properties"]) as Unit["properties"] };
}

/** Что вернуть из хранилища: черновики и принятые правки объектов, которые ещё есть. Правку, которую сервер уже
 * записал, не возвращаем: вкладку перезагрузили, когда операция прошла, а консоль ещё не сняла её правки (тост
 * «Применено» приходит раньше, чем консоль перечитает объект). Иначе применённое вернулось бы черновиком, и следующий
 * щелчок только отменил бы его. gone — правки объектов, которых больше нет. */
export function backOf(system: Pick<System, "kinds">, kept: Pick<Kept, "drafts" | "accepted">, units: readonly Unit[]) {
  const alive = new Map(units.map((u) => [u.uid, u]));
  const accepted = Object.fromEntries(Object.entries(kept.accepted ?? {}).filter(([uid]) => alive.has(uid)));
  return {
    drafts: Object.fromEntries(
      Object.entries(kept.drafts).flatMap(([uid, draft]) => {
        const now = alive.get(uid);
        if (!now) return [];
        // План против свежего объекта: строки нет — сервер уже записал это значение
        const open = plan(draft, now, accepted[uid]);
        const edits = draft.edits.filter((e) => open.some((r) => samePath(r.path, e.path)));
        return edits.length ? [[uid, { ...draft, base: refilled(system, draft.base, now), edits }] as const] : [];
      }),
    ),
    accepted,
    gone: Object.entries(kept.drafts).flatMap(([uid, draft]) => (alive.has(uid) ? [] : draft.edits)),
  };
}

/** Что из черновика можно положить в хранилище; null — нечего. */
export function keptOf(system: Pick<System, "kinds">, userId: string, state = drafts.getState()): Kept | null {
  let lost = Object.values(state.steps).flat().length;
  const kept = Object.entries(state.drafts).flatMap(([uid, draft]) => {
    const edits = draft.edits.filter((e) => !isSecret(system, draft.base.kind, e.path) && !holdsSecret(e.value));
    lost += draft.edits.length - edits.length;
    // undefined («снято») в JSON не живёт, null для плана — то же
    return edits.length
      ? [
          [
            uid,
            { ...draft, base: bare(system, draft.base), edits: edits.map((e) => ({ ...e, value: e.value ?? null })) },
          ] as const,
        ]
      : [];
  });
  const accepted = Object.entries(state.accepted).flatMap(([uid, all]) => {
    const own = all.filter((a) => !isSecret(system, a.kind, a.path) && !holdsSecret([a.from, a.to]));
    return own.length ? [[uid, own] as const] : [];
  });
  return kept.length || lost || accepted.length
    ? { userId, drafts: Object.fromEntries(kept), accepted: Object.fromEntries(accepted), lost }
    : null;
}

/** Черновик переживает перезагрузку вкладки. Сколько объектов вернулось и сколько правок нет — onBack. */
export function useKeptDrafts(onBack: (back: number, lost: number) => void) {
  const system = useSystem();
  const { userId } = useSuspenseQuery(meQuery).data;
  const restore = useEffectEvent(async () => {
    const kept = readPersonal(KEY) as Kept | null;
    if (kept === null) return;
    writePersonal(KEY, null);
    // В той же вкладке вошёл другой человек
    if (userId !== kept.userId) return;
    const units = await unitsByIds(
      [...new Set([...Object.keys(kept.drafts), ...Object.keys(kept.accepted ?? {})])],
      system.limits.idsMax,
    );
    const back = backOf(system, kept, units);
    drafts.setState((s) => ({
      drafts: { ...back.drafts, ...s.drafts },
      accepted: { ...back.accepted, ...s.accepted },
    }));
    // Принятое сервером вернулось, но применять его не нужно: это не черновик
    const n = Object.keys(openDrafts(back)).length;
    const lost = kept.lost + back.gone.length;
    if (n || lost) onBack(n, lost);
  });
  const keep = useEffectEvent(() => {
    // Человек уже вышел — поздний итог операции ничего не пишет: writePersonal без пользователя молчит
    writePersonal(KEY, keptOf(system, userId));
  });
  useEffect(() => {
    // Показ рабочего черновика не берёт и не стирает
    if (learning) return;
    // Не вернулось — черновика просто нет, работе это не мешает
    restore().catch(() => undefined);
    const save = () => {
      keep();
    };
    // Пишем при каждой правке: Safari при перезагрузке не всегда успевает pagehide
    const stop = drafts.subscribe(save);
    window.addEventListener("pagehide", save);
    return () => {
      stop();
      window.removeEventListener("pagehide", save);
    };
  }, []);
}
