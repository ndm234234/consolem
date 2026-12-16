import { useSuspenseQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useIntl } from "react-intl";
import type { Text } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { referenceQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { byDefault, rank } from "./levels";
import { daysTo, isEmptyRole } from "./people";
import { useSchedules } from "./useSchedules";
import type { Words } from "./words";

/** Подпись кода: словарь интерфейса → подпись сервера → сам код. */
export function useLabel() {
  const { messages, formatMessage } = useIntl();
  const text = useText();
  return useCallback(
    (key: string, code: string, label?: Text) => {
      const id = `access.${key}.${code}`;
      return id in messages ? formatMessage({ id }) : text(label) || code;
    },
    [messages, formatMessage, text],
  );
}
/** Пояснение к коду, если оно есть. */
export function useNote() {
  const { messages, formatMessage } = useIntl();
  return (key: string, code: string) => {
    const id = `access.${key}.${code}`;
    return id in messages ? formatMessage({ id }) : undefined;
  };
}
/** Класс доступа у одного объекта: «Видеостена», а не «Видеостены». */
export function useOneClass() {
  const note = useNote();
  const words = useWords();
  return (cls: string) => note("one", cls) ?? words.cls(cls);
}
export const useAccessReference = () => useSuspenseQuery(referenceQuery).data.access;

export function usePluginNames() {
  const { plugins } = useAccessReference();
  const label = useLabel();
  return useMemo(() => plugins.map((code) => [code, label("plugin", code)] as const), [plugins, label]);
}

export function useDate() {
  const { formatDate } = useIntl();
  return useCallback(
    // День без времени — не момент: часовой пояс его не двигает
    (date: string) =>
      formatDate(date, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        ...(date.length === 10 && { timeZone: "UTC" }),
      }),
    [formatDate],
  );
}

/** День и время: «08.12.2026 09:45». */
export function useMoment() {
  const { formatTime } = useIntl();
  const date = useDate();
  return (at: string) => {
    // «2026-12-09T03:00» — по часам расписания: пояс его не двигает
    const wall = /T\d\d:\d\d$/.test(at);
    const time = formatTime(wall ? `${at}Z` : at, {
      hour: "2-digit",
      minute: "2-digit",
      ...(wall && { timeZone: "UTC" }),
    });
    return `${date(wall ? at.slice(0, 10) : at)} ${time}`;
  };
}

/** Слова раздела: классы, уровни, папки, сводка прав роли. */
export function useWords(): Words {
  const t = useT();
  const label = useLabel();
  const date = useDate();
  const { feature } = useSystem();
  const reference = useAccessReference();
  const { list: schedules } = useSchedules();
  const {
    world: { rules, folders },
  } = useAccess();
  return useMemo((): Words => {
    const schedule: Words["schedule"] = ({ loginSchedule, scheduleId }, inline = false) => {
      if (scheduleId) {
        const name = schedules?.find((s) => s.id === scheduleId)?.name;
        if (name === undefined) return t(schedules ? "access.role.schedule.gone" : "access.role.schedule.unread");
        return inline ? t("access.role.schedule.named", { name }) : name;
      }
      const text = label("schedule", String(loginSchedule));
      return inline ? text.toLowerCase() : text;
    };
    const level = (cls: string, code: string | null) => {
      if (!code) return t("access.notSet");
      const own = label(`level.${cls}`, code, rules.classes.get(cls)?.levelLabels[code]);
      return own === code ? label("level", code) : own;
    };
    const words: Words = {
      t,
      date,
      level,
      cls: (cls) => label("class", cls, rules.classes.get(cls)?.label),
      place: (key) => {
        const folder = folders.get(key);
        return folder && folder.parent === null ? t("access.rootFolder", { name: folder.name }) : (folder?.name ?? key);
      },
      // Одинаковые имена бывают в разных доменах: в словах без дерева рядом — с доменом
      placeOf: (key) => {
        const folder = folders.get(key);
        const twin = folder?.parent && [...folders.values()].some((f) => f !== folder && f.name === folder.name);
        return twin ? `${folder.name} · ${folders.get(folder.domain)?.name ?? ""}` : words.place(key);
      },
      rights: (role) => {
        if (role.global.unr) return t("access.allRights");
        if (isEmptyRole(role)) return t("access.noRights");
        const codes = reference.features.filter((f) => role.global.feat.includes(f));
        const short = codes.map((code) => label("featureShort", code)).filter((x, i) => x !== codes[i]);
        const rest = codes.length - short.length;
        return rest ? t("access.andMore", { list: short.join(", "), n: rest }).trim() : short.join(", ");
      },
      schedule: feature("accessLoginSchedule") || feature("accessRoleSchedule") ? schedule : undefined,
      supervised: feature("accessSupervision"),
      defaults: (role) =>
        rules.defaults.flatMap((cls) => {
          const code = byDefault(rules, role, cls);
          return rank(rules, cls, code) > 0
            ? [t("access.obj.plan.default", { cls: words.cls(cls), level: level(cls, code) })]
            : [];
        }),
      label,
    };
    return words;
  }, [t, label, date, feature, reference, rules, folders, schedules]);
}

/** Когда входил: сегодня, вчера, 5 дней назад. */
export function useAgo() {
  const t = useT();
  const { today } = useAccess();
  return (date: string | null) => {
    if (!date) return t("access.never");
    const n = -daysTo(date, today);
    return n <= 0 ? t("access.today") : n === 1 ? t("access.yesterday") : t("access.daysAgo", { n });
  };
}
