import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useKeptQuery } from "../../core/kept";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { nodePlace } from "../../core/nav/usualTab";
import { otherGroups } from "../../form/add/entries";
import { canSwitch, ENABLED, isOn } from "../../form/enabled";
import { Switch } from "../../form/Field";
import { DOTS, pluginHealth } from "../../form/plugin/health";
import { openTask } from "../../tree/unitTasks";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import "./plugins.css";
import { usePlugins } from "./usePlugins";

/** С какой длины список ищут (docs/design-rules.md, «Длинный список — с поиском»). */
const LONG = 8;

/** Вкладка «Плагины»: что добавлено на сервер, работает ли и почему нет. */
export function PluginsTab({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const plugins = usePlugins(unit);
  const [query, setQuery] = useKeptQuery(`plugins:${unit.uid}`);
  const module = useModule();
  const long = (plugins?.length ?? 0) >= LONG;
  const rows = (plugins ?? []).filter((u) => !long || matches(query, u.name, u.properties["short"], ...module(u.kind)));
  const canAdd = otherGroups(system, unit).some((g) => g.id === "plugin");
  return (
    <>
      <section className="card" aria-label={t("plugins.title")}>
        <div className="ch">
          {t("plugins.title")}
          {canAdd && (
            <span className="cs-acts">
              <Button small onClick={() => openTask({ do: "plugin", at: unit })}>
                <Icon name="plus" size={14} /> {t("plugin.add")}
              </Button>
            </span>
          )}
        </div>
        <div className="cb">
          {!plugins ? (
            <p className="sub">{t("common.loading")}</p>
          ) : !plugins.length ? (
            <p className="sub">{t("plugins.empty")}</p>
          ) : (
            <>
              {long && <SearchBox value={query} placeholder={t("plugins.find")} onChange={setQuery} />}
              <div className="ips-ch-wrap">
                <table className="lan-tbl ips-ch plg-tbl">
                  <colgroup>
                    <col style={{ width: 40 }} />
                    <col />
                    <col style={{ width: "24%" }} />
                    <col style={{ width: "30%" }} />
                    <col style={{ width: 88 }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="ips-no">{t("plugins.col.number")}</th>
                      <th>{t("plugins.col.name")}</th>
                      <th>{t("card.module")}</th>
                      <th>{t("plugins.col.state")}</th>
                      <th className="ips-sw">{t("cam.enabled")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((u) => (
                      <PluginRow key={u.uid} unit={u} />
                    ))}
                    {!rows.length && (
                      <tr>
                        <td className="empty" colSpan={5}>
                          {t("common.nothing")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>
      <p className="sub">{t("plugins.note")}</p>
    </>
  );
}

/** Модуль плагина: подпись вида и имя программы с версией. */
function useModule() {
  const text = useText();
  const { kinds } = useSystem();
  return (kind: string): [label: string, program: string] => {
    const { label, origin } = kinds.get(kind) ?? {};
    return [text(label) || kind, [origin?.plugin, origin?.pluginVersion].filter(Boolean).join(" ")];
  };
}

function PluginRow({ unit }: { unit: Unit }) {
  const id = useId();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const on = useDrafts((s) => isOn(unit, s.drafts[unit.uid]));
  const [label, program] = useModule()(unit.kind);
  const open = () => go(nodePlace(place, unit.uid), { link: true });
  const { short } = unit.properties;
  return (
    <tr data-unit={unit.uid} className={on ? "" : "off"} onClick={open}>
      <td className="ips-no">{typeof short === "string" && short ? short : "—"}</td>
      <td className="plg-wrap">
        <span
          id={id}
          role="link"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") open();
          }}
        >
          {unit.name}
        </span>
      </td>
      <td className="plg-wrap">
        {label}
        <small>{program}</small>
      </td>
      <State unit={unit} />
      <td className="ips-sw" onClick={(e) => e.stopPropagation()}>
        <Switch
          on={on}
          labelId={id}
          disabled={!canSwitch(system, unit)}
          onChange={() => editUnit(unit, ENABLED, !on)}
        />
      </td>
    </tr>
  );
}

/** Состояние — то, что на сервере сейчас: правка его ещё не сменила. */
function State({ unit }: { unit: Unit }) {
  const t = useT();
  const { state, why } = pluginHealth(unit);
  if (state === "unsaid") return <td>—</td>;
  const more = state === "license" ? t("plugins.noLicense") : state === "failed" ? why : "";
  return (
    <td className="plg-wrap plg-st">
      <span className={`st-dot ${DOTS[state]}`} aria-hidden="true" /> {t(`plugins.state.${state}`)}
      {more && <small>{more}</small>}
    </td>
  );
}
