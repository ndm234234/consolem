import { useState, type ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { covers, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { denialOf } from "../../core/kinds/rights";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { ChangedMark } from "../../form/ChangedMark";
import { useFieldError } from "../../form/errorText";
import { BrowseAnyServer } from "../../form/files/AskServer";
import { AlarmLevels } from "./AlarmLevels";
import { Control } from "./Controls";
import { EXTRAS } from "./extras";
import { OptionRow } from "./OptionRow";
import { SETTINGS, type Setting } from "./settings";
import { isOffline, useDomainSchema, useDrafted, useDraftedPolicy, usePolicy, useShownDomains } from "./useSettings";
import { useEditSetting } from "./useEditSetting";
import { useSettingText } from "./useSettingText";
import { same, schemaOf, settingAt, valueOf } from "./values";

const settingOf = (id: string | undefined) => SETTINGS.find((s) => s.id === id);

/** Опция: одно поле на все домены, а если значения разные — строка на домен. Правка ждёт в плане. */
export function SettingRow({ setting, flash }: { setting: Setting; flash: boolean }) {
  const t = useT();
  const system = useSystem();
  const textOf = useSettingText();
  const saved = usePolicy();
  const policy = useDraftedPolicy();
  const drafted = useDrafted();
  const domains = useShownDomains();
  const edit = useEditSetting();
  const errors = useDrafts((s) => s.errors);
  const errorText = useFieldError();
  const online = domains.filter((d) => !isOffline(d));
  const offline = domains.filter(isOffline);
  const read = (d: Unit) => valueOf(setting, drafted(d), policy);
  const isEdited = (d: Unit) => !same(read(d), valueOf(setting, d, saved));
  // Опция-переключатель выключена — значение остаётся, но менять его нельзя
  const needs = settingOf(setting.needs);
  const schema = useDomainSchema();
  // Система такого переключателя не знает — и закрывать нечем
  const gate = needs && schemaOf(needs, schema) ? needs : undefined;
  const isShut = (d: Unit) => gate !== undefined && valueOf(gate, drafted(d), undefined) !== true;
  const first = online[0];
  // Сервер закрывает поле и у одного домена (Unit.writable): правка остальных его не трогает
  const isClosed = (d: Unit) => !setting.policy && !canEditField(system, d, setting.property?.[0] ?? "");
  const editable = online.filter((d) => !isClosed(d));
  const open = editable.filter((d) => !isShut(d));
  const value = first ? read(first) : domains[0] && read(domains[0]);
  const differs = !setting.policy && online.some((d) => !same(read(d), value));
  const about = setting.control.type === "select" ? setting.control.about : undefined;
  // Правка сделала значения доменов одинаковыми: под схемами их строки остаются до «Применить». Иначе кнопка пропала бы
  // из-под мыши и фокуса, а карточки ниже сдвинулись бы. Человек выбрал один домен — строк нет
  const [rows, setRows] = useState(differs);
  const split = differs || (rows && about !== undefined && online.length > 1 && online.some(isEdited));
  if (split !== rows) setRows(split);
  const equal = !open.some((d) => !same(read(d), read(open[0] ?? d)));
  // Другое значение осталось там, где его не изменить: домен без связи, закрытое поле, выключенная опция
  const isApart = equal && domains.some((d) => !same(read(d), read(open[0] ?? d)));
  const byDomain = split || (open.length > 0 && open.length < online.length);
  // Политика одна на систему: домен без связи ей не мешает
  const closed = setting.policy
    ? !system.can("patchAccessPolicy")
    : !first || !editable.length || !!denialOf(first, "edit");
  const set = (targets: readonly Unit[]) => (next: unknown) => edit(setting, targets, next);
  const all = setting.policy ? domains.slice(0, 1) : editable;
  const shut = gate !== undefined && first !== undefined && !open.length;
  const tip = shut && !closed ? t("opt.needs", { x: t(gate.label) }) : undefined;
  const Extra = EXTRAS[setting.id];
  const changed = setting.initial !== undefined && value !== undefined && !same(value, setting.initial);
  // Схемы показывают все значения: вернуть умолчание — одно нажатие и без ссылки
  const levels =
    about && setting.control.type === "select"
      ? setting.control.options.flatMap(([id, name]) => (about[id] ? [{ id, name: t(name), about: t(about[id]) }] : []))
      : [];
  // Пока правка ждёт в плане, строки под полем не появляются: сдвиг увёл бы соседнее поле из-под мыши
  const stored = first && valueOf(setting, first, saved);
  const initial = textOf(setting, setting.initial);
  const old = (d: Unit) => (
    <div key={d.uid} className="op-dom op-dom-off">
      <span className="op-dn">{d.name}</span>
      <span className="sub">{t("opt.wasValue", { x: textOf(setting, read(d)) })}</span>
    </div>
  );
  const path = ["properties", ...(setting.property ?? [])];
  const refused = setting.policy
    ? []
    : online.flatMap((d) => {
        const error = errors[d.uid]?.find((e) => covers(e, path));
        return error ? [{ d, text: errorText(error) }] : [];
      });
  const notes =
    online.length > 0 ? (setting.notes ?? []).filter((n) => online.some((d) => same(read(d), n.value))) : [];
  // Папка метаданных: имя и пароль, введённые в «Обзор…», — в соседние опции
  const browse = (targets: readonly Unit[], now: unknown) => {
    if (setting.id !== "keep.metaPath") return undefined;
    const textAt = (id: string, d: Unit | undefined) => {
      const of = settingOf(id);
      const v = of && d && valueOf(of, drafted(d), policy);
      return typeof v === "string" ? v : "";
    };
    const write = (id: string, next: string) => {
      const of = settingOf(id);
      if (of) edit(of, targets, next);
    };
    const user = textAt("keep.metaUser", targets[0]);
    return (
      <BrowseAnyServer
        start={typeof now === "string" ? now : ""}
        login={{ login: user, password: "" }}
        onPick={(next, { login, password }) => {
          if (next !== now) set(targets)(next);
          if (login && login !== user) write("keep.metaUser", login);
          if (password) write("keep.metaPwd", password);
        }}
      />
    );
  };
  let control: ReactNode;
  if (byDomain)
    control = (
      <>
        {online.map((d) => (
          <div key={d.uid} className="op-dom">
            <span className="op-dn" title={d.name}>
              {d.name}
            </span>
            <span className="op-dc">
              <Control
                setting={settingAt(setting, [d])}
                value={read(d)}
                readOnly={closed || isClosed(d) || isShut(d)}
                tip={!closed && isShut(d) && gate ? t("opt.needs", { x: t(gate.label) }) : undefined}
                browse={browse([d], read(d))}
                onChange={set([d])}
              />
              {isEdited(d) && <ChangedMark />}
            </span>
          </div>
        ))}
        {offline.map(old)}
        {!closed && open[0] && ((split && about) || !equal) && setting.control.type !== "events" && (
          <button
            type="button"
            className="lk lk-act op-rst"
            disabled={equal}
            title={equal ? t(isApart ? "opt.alignShut" : "opt.alignSame") : undefined}
            onClick={() => {
              set(open)(open[0] && read(open[0]));
            }}
          >
            {t("opt.alignAll", { x: open[0].name })}
          </button>
        )}
      </>
    );
  else
    control = (
      <>
        {levels.length > 0 ? (
          <AlarmLevels
            levels={levels}
            choice={{ label: t(setting.label), value, disabled: closed || shut, onChange: set(all) }}
          />
        ) : (
          <Control
            setting={settingAt(setting, all)}
            value={value}
            readOnly={closed || shut}
            tip={tip}
            browse={browse(all, value)}
            onChange={set(all)}
          />
        )}
        {changed && !closed && !shut && !about && (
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
        {first && !setting.policy && offline.filter((d) => !same(read(d), stored)).map(old)}
      </>
    );
  return (
    <OptionRow
      setting={setting}
      changed={changed && !same(stored, setting.initial)}
      edited={setting.policy ? domains.slice(0, 1).some(isEdited) : !byDomain && online.some(isEdited)}
      differs={differs}
      flash={flash}
    >
      {byDomain && levels.length > 0 && <AlarmLevels levels={levels} />}
      {control}
      {Extra && <Extra />}
      {notes.map((n) => (
        <p key={n.text} className={n.warn ? "op-note op-note-warn" : "op-note"}>
          {t(n.text)}
        </p>
      ))}
      {refused.map(({ d, text }) => (
        <p key={d.uid} className="op-note op-note-bad" role="alert">
          {online.length > 1 ? t("opt.refusedAt", { x: d.name, text }) : text}
        </p>
      ))}
    </OptionRow>
  );
}
