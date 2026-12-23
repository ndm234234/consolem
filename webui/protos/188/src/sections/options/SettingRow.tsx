import type { ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { denialOf } from "../../core/kinds/rights";
import { useSystem } from "../../core/kinds/SystemProvider";
import { BrowseAnyServer } from "../../form/files/AskServer";
import { Control } from "./Controls";
import { EXTRAS } from "./extras";
import { OptionRow } from "./OptionRow";
import { SETTINGS, type Setting } from "./settings";
import { isOffline, usePolicy, useRowDomains, useSave, useSaving } from "./useSettings";
import { useSettingText } from "./useSettingText";
import { same, valueOf } from "./values";

/** Опция: одно поле на все домены, а если значения разные — строка на домен. */
export function SettingRow({ setting, flash }: { setting: Setting; flash: boolean }) {
  const t = useT();
  const { can } = useSystem();
  const textOf = useSettingText();
  const policy = usePolicy();
  const domains = useRowDomains(setting.id);
  const save = useSave();
  const saving = useSaving(setting.id);
  const online = domains.filter((d) => !isOffline(d));
  const offline = domains.filter(isOffline);
  const read = (d: Unit) => valueOf(setting, d, policy);
  const first = online[0];
  const value = first ? read(first) : domains[0] && read(domains[0]);
  const differs = !setting.policy && online.some((d) => !same(read(d), value));
  // Политика одна на систему: домен без связи ей не мешает
  const closed = setting.policy ? !can("patchAccessPolicy") : !can("patchUnit") || !first || !!denialOf(first, "edit");
  // Переключатель ждёт ответа сервера: второй щелчок записал бы то же ещё раз
  const readOnly = closed || (saving && setting.control.type === "bool");
  const set = (targets: readonly Unit[]) => (next: unknown) => {
    const where = setting.policy
      ? t("opt.wholeSystem")
      : targets.length === 1
        ? t("opt.quoted", { x: targets[0]?.name ?? "" })
        : t("opt.domainCount", { n: targets.length });
    const tail = setting.reload ? ` · ${t("opt.afterReload")}` : "";
    save({
      setting,
      values: targets.map((d) => [d, next] as const),
      done: `${t(setting.label)}: ${textOf(setting, setting.control.type === "events" ? [] : next)} — ${where}${tail}`,
    });
  };
  const all = setting.policy ? domains.slice(0, 1) : online;
  const Extra = EXTRAS[setting.id];
  const changed = setting.initial !== undefined && value !== undefined && !same(value, setting.initial);
  const initial = textOf(setting, setting.initial);
  const old = (d: Unit) => (
    <div key={d.uid} className="op-dom op-dom-off">
      <span className="op-dn">{d.name}</span>
      <span className="sub">{t("opt.wasValue", { x: textOf(setting, read(d)) })}</span>
    </div>
  );
  // Папка метаданных: имя и пароль, введённые в «Обзор…», — в соседние опции
  const browse = (targets: readonly Unit[], now: unknown) => {
    if (setting.id !== "keep.metaPath") return undefined;
    const saved = (id: string, d: Unit | undefined) => {
      const of = SETTINGS.find((s) => s.id === id);
      const v = of && d && valueOf(of, d, policy);
      return typeof v === "string" ? v : "";
    };
    const write = (id: string, next: string) => {
      const of = SETTINGS.find((s) => s.id === id);
      if (of) save({ setting: of, values: targets.map((d) => [d, next] as const), done: t(of.label) });
    };
    const user = saved("keep.metaUser", targets[0]);
    return (
      <BrowseAnyServer
        start={typeof now === "string" ? now : ""}
        login={{ login: user, password: "" }}
        onPick={(path, { login, password }) => {
          if (path !== now) set(targets)(path);
          if (login && login !== user) write("keep.metaUser", login);
          if (password) write("keep.metaPwd", password);
        }}
      />
    );
  };
  let control: ReactNode;
  if (differs)
    control = (
      <>
        {online.map((d) => (
          <div key={d.uid} className="op-dom">
            <span className="op-dn" title={d.name}>
              {d.name}
            </span>
            <span className="op-dc">
              <Control
                setting={setting}
                value={read(d)}
                readOnly={readOnly}
                saving={saving}
                browse={browse([d], read(d))}
                onChange={set([d])}
              />
            </span>
          </div>
        ))}
        {offline.map(old)}
        {!readOnly && setting.control.type !== "events" && first && (
          <button
            type="button"
            className="lk lk-act op-rst"
            onClick={() => {
              set(online)(value);
            }}
          >
            {t("opt.alignAll", { x: first.name })}
          </button>
        )}
      </>
    );
  else
    control = (
      <>
        <Control
          setting={setting}
          value={value}
          readOnly={readOnly}
          saving={saving}
          browse={browse(all, value)}
          onChange={set(all)}
        />
        {changed && !readOnly && (
          <button
            type="button"
            className="lk lk-act op-rst"
            onClick={() => {
              set(all)(setting.initial);
            }}
          >
            {t("opt.back", { x: initial })}
          </button>
        )}
        {first && !setting.policy && offline.filter((d) => !same(read(d), value)).map(old)}
      </>
    );
  return (
    <OptionRow setting={setting} changed={changed} differs={differs} flash={flash}>
      {control}
      {Extra && <Extra />}
    </OptionRow>
  );
}
