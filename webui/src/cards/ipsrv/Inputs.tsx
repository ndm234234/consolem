import { useState } from "react";
import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { setOwnSteps, useOwnSteps } from "../../core/draft/ownStep";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useKeptQuery } from "../../core/kept";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { canSwitch, ENABLED, isOn } from "../../form/enabled";
import { Switch } from "../../form/Field";
import { asFields } from "../../form/schema";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { SearchBox } from "../../ui/SearchBox";
import { LinkCell } from "./LinkCell";
import { channelNo } from "./parts";

const KIND = "sensor";
const ADD = "addInput";

/** Вход, которого ещё нет: шаг плана. */
interface NewInput {
  name: string;
  norm: string;
  alarmResetSec: number;
}

/** Сколько входов вместе с новыми. */
export const useInputCount = (unit: Unit, sensors: readonly Unit[]) =>
  sensors.length + useOwnSteps(unit.uid, ADD).length;

/** «Входы» устройства: правка и новые входы. */
export function Inputs({ unit, sensors }: { unit: Unit; sensors: readonly Unit[] }) {
  const t = useT();
  const { can } = useSystem();
  const [query, setQuery] = useKeptQuery("ipsin");
  // Ошибки — у строк, которые видно: строку убрали или создали, и ошибки её нет
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const setError = (key: string) => (text: string) => setErrors({ ...errors, [key]: text });
  const added = useOwnSteps(unit.uid, ADD).map(({ item }): NewInput => {
    const { name = "", properties = {} } = item.createUnit ?? {};
    return { name, norm: String(properties["norm"]), alarmResetSec: Number(properties["alarmResetSec"]) };
  });
  const setAdded = (list: NewInput[]) =>
    setOwnSteps(
      unit.uid,
      ADD,
      list.map(({ name, norm, alarmResetSec }) => ({
        item: {
          uid: unit.uid,
          createUnit: { kind: KIND, parentId: unit.uid, name, properties: { norm, alarmResetSec, enabled: true } },
        },
        version: unit.version,
        label: t("ips.newInput", { name }),
        result: t("plan.willAdd"),
      })),
    );
  const add = () => {
    const taken = [...sensors, ...added].map((x) => x.name);
    const nameOf = (n: number): string => {
      const name = t("ips.inputName", { n });
      return taken.includes(name) ? nameOf(n + 1) : name;
    };
    setAdded([...added, { name: nameOf(taken.length + 1), norm: "open", alarmResetSec: 0 }]);
  };
  const rows = sensors.filter((c) => matches(query, c.name, channelNo(c)));
  const total = sensors.length + added.length;
  return (
    <>
      <div className="ips-bar">
        <SearchBox placeholder={t("ips.findInput")} value={query} onChange={setQuery} />
        {can("createOperation") && (
          <Button small title={t("ips.addInputHint")} onClick={add}>
            <Icon name="plus" size={14} /> {t("ips.addInput")}
          </Button>
        )}
      </div>
      <div className="ips-ch-wrap">
        <table className="lan-tbl ips-ch ips-in">
          <colgroup>
            <col style={{ width: 72 }} />
            <col />
            <col style={{ width: 200 }} />
            <col style={{ width: 150 }} />
            <col style={{ width: 90 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="ips-no">{t("ips.col.number")}</th>
              <th>{t("ips.col.name")}</th>
              <th>{t("ips.col.norm")}</th>
              <th>{t("ips.col.reset")}</th>
              <th className="ips-sw">{t("ips.col.onInput")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <InputRow key={c.uid} sensor={c} onError={setError(c.uid)} />
            ))}
            {added.map((x, i) => (
              <tr key={i}>
                <td className="ips-no">—</td>
                <td className="ips-nm">{x.name}</td>
                <Params
                  name={x.name}
                  norm={x.norm}
                  reset={x.alarmResetSec}
                  canNorm
                  canReset
                  onNorm={(norm) => setAdded(added.with(i, { ...x, norm }))}
                  onError={setError(x.name)}
                  onReset={(alarmResetSec) => setAdded(added.with(i, { ...x, alarmResetSec }))}
                />
                <td className="ips-sw">
                  <Button
                    small
                    className="btn-icon"
                    title={t("ips.dropInput")}
                    aria-label={t("ips.dropInput")}
                    onClick={() => setAdded(added.toSpliced(i, 1))}
                  >
                    <Icon name="x" />
                  </Button>
                </td>
              </tr>
            ))}
            {!rows.length && !added.length && (
              <tr>
                <td className="empty" colSpan={5}>
                  {t(total ? "common.nothing" : "ips.noInputs")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="sub ips-rg-err" aria-live="polite">
        {[...rows.map((c) => c.uid), ...added.map((x) => x.name)].map((key) => errors[key]).find(Boolean)}
      </p>
      <div className="ips-foot">{t("ips.shownOf", { n: rows.length + added.length, total })}</div>
    </>
  );
}

function InputRow({ sensor, onError }: { sensor: Unit; onError: (text: string) => void }) {
  const id = useId();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const draft = useDrafts((s) => s.drafts[sensor.uid]);
  const on = isOn(sensor, draft);
  const get = (name: string) => shown(sensor, draft, ["properties", name]);
  const reset = get("alarmResetSec");
  const norm = get("norm");
  return (
    <tr
      data-unit={sensor.uid}
      className={on ? "" : "off"}
      onClick={() => go({ app: "hw", node: sensor.uid, tab: "gen" }, { link: true })}
    >
      <td className="ips-no">{channelNo(sensor) || "—"}</td>
      <LinkCell unit={sensor} id={id} />
      <Params
        name={sensor.name}
        norm={typeof norm === "string" ? norm : ""}
        reset={typeof reset === "number" ? reset : undefined}
        canNorm={canEditField(system, sensor, "norm")}
        canReset={canEditField(system, sensor, "alarmResetSec")}
        onNorm={(v) => editUnit(sensor, ["properties", "norm"], v)}
        onError={onError}
        onReset={(v) => editUnit(sensor, ["properties", "alarmResetSec"], v)}
      />
      <td className="ips-sw" onClick={(e) => e.stopPropagation()}>
        <Switch
          on={on}
          labelId={id}
          disabled={!canSwitch(system, sensor)}
          onChange={() => editUnit(sensor, ENABLED, !on)}
        />
      </td>
    </tr>
  );
}

interface ParamsProps {
  name: string;
  norm: string;
  reset: number | undefined;
  /** Поле можно менять */
  canNorm: boolean;
  canReset: boolean;
  onNorm: (norm: string) => void;
  /** Число в пределах */
  onReset: (sec: number) => void;
  onError: (text: string) => void;
}
function Params({ name, norm, reset, canNorm, canReset, onNorm, onReset, onError }: ParamsProps) {
  const t = useT();
  const text = useText();
  const { kinds } = useSystem();
  const schema = asFields(kinds.get(KIND)?.schema).properties;
  const { enum: norms = [], "x-enum-labels": labels } = schema?.["norm"] ?? {};
  const { minimum = 0, maximum = 100 } = schema?.["alarmResetSec"] ?? {};
  const [typed, setTyped] = useState<string | null>(null);
  const wrong = t("ips.range.err.limits", { min: minimum, max: maximum });
  const bad = typed !== null;
  const type = (value: string) => {
    const n = Number(value);
    const ok = /^\d+$/.test(value) && n >= minimum && n <= maximum;
    // Число вне пределов в план не идёт
    setTyped(ok ? null : value);
    onError(ok ? "" : `«${name}»: ${wrong}`);
    if (ok) onReset(n);
  };
  return (
    <>
      <td onClick={(e) => e.stopPropagation()}>
        <select
          aria-label={`${t("ips.col.norm")} ${name}`}
          disabled={!canNorm}
          value={norm}
          onChange={(e) => onNorm(e.target.value)}
        >
          {norm === "" && <option value="">—</option>}
          {norms.map((x) => (
            <option key={x} value={x}>
              {text(labels?.[x]) || x}
            </option>
          ))}
        </select>
      </td>
      <td onClick={(e) => e.stopPropagation()}>
        <input
          type="number"
          min={minimum}
          max={maximum}
          className={bad ? "dev-bad" : undefined}
          aria-invalid={bad}
          title={bad ? wrong : undefined}
          aria-label={`${t("ips.col.reset")} ${name}`}
          disabled={!canReset}
          value={typed ?? reset ?? ""}
          onChange={(e) => type(e.target.value)}
        />
      </td>
    </>
  );
}
