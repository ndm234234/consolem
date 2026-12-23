import { compareText } from "../../../core/i18n/compare";
import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { listUnits } from "../../../core/api/gen/contract";
import type { RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { inputMs, localInput } from "../../../core/zone";
import { allPages } from "../../../core/units/queries";
import { Switch } from "../../../form/Field";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { NO_TARGET, without, type UnitStep } from "../model";
import type { RuleWords } from "../words";
import { CameraPicks } from "./CameraPicks";
import { FailRule } from "./FailRule";

interface Props {
  step: UnitStep;
  words: RuleWords;
  selfId: string | null;
  content: RuleContent;
  onChange: (step: UnitStep) => void;
  onAdd: (step: RuleStep) => void;
}
const DEPTH = 600;
const DAY = 86_400_000;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const byName = (a: { name: string }, b: { name: string }) => compareText(a.name, b.name);

/** «Забрать записи из другого хранилища»: откуда, куда, какие камеры и что проверять. */
export function ReplicateFrom({ step, words, selfId, content, onChange, onAdd }: Props) {
  const t = useT();
  const id = useId();
  const { kinds } = useSystem();
  const { params: p } = step;
  const source = str(p["sourceId"]);
  const to = step.target?.include[0]?.uid ?? "";
  const archives = useQuery({
    queryKey: ["units", "rules", "archives"],
    queryFn: () => allPages((page) => listUnits({ implements: "vms.archive/1", limit: 1000, ...page })),
  }).data;
  const set = (next: Record<string, unknown>) =>
    onChange({
      ...step,
      params: Object.fromEntries(Object.entries({ ...p, ...next }).filter(([, v]) => v !== undefined && v !== "")),
    });
  const isSource = (kind: string) => {
    const spec = kinds.get(kind)?.["x-archive"];
    return !!spec?.replicaSource && !spec.serverWide;
  };
  const targets = words.actionKinds(step.action);
  const select = (
    name: "source" | "to",
    list: NonNullable<typeof archives>,
    value: string,
    pick: (v: string) => void,
  ) => (
    <div className="hc-f">
      <label htmlFor={`${id}${name}`}>{t(`rules.hc.${name}`)} *</label>
      <select id={`${id}${name}`} title={t(`rules.hc.${name}Tip`)} value={value} onChange={(e) => pick(e.target.value)}>
        <option value="">{t("rules.pick")}</option>
        {list.sort(byName).map((u) => (
          <option key={u.uid} value={u.uid}>
            {u.name}
          </option>
        ))}
      </select>
    </div>
  );
  const held = p["heldOnly"] === true;
  const byPeriod = !held || !!p["from"] || !!p["to"] || p["depthSec"] === undefined;
  const radio = (group: string, checked: boolean, text: ReactNode, run: () => void) => (
    <label className="chk">
      <input type="radio" name={`${id}${group}`} checked={checked} onChange={run} /> {text}
    </label>
  );
  const when = (name: "from" | "to") => (
    <div className="hc-f">
      <label htmlFor={`${id}${name}-at`}>{t(`rules.hc.${name}At`)}</label>
      <WhenInput id={`${id}${name}-at`} value={str(p[name])} onChange={(at) => set({ [name]: at })} />
    </div>
  );
  return (
    <div className="rl-f rl-params hc-step">
      <div className="hc-row2">
        {select(
          "source",
          (archives ?? []).filter((u) => isSource(u.kind) && u.uid !== to),
          source,
          (v) => set({ sourceId: v, cameraIds: undefined }),
        )}
        {select(
          "to",
          (archives ?? []).filter((u) => targets.includes(u.kind) && u.uid !== source),
          to,
          (v) => onChange({ ...step, target: v ? { ...NO_TARGET, include: [{ uid: v }] } : null }),
        )}
      </div>
      <div className="hc-f">
        <label>{t("rules.hc.cams")}</label>
        {source ? (
          <CameraPicks
            key={source}
            source={source}
            chosen={Array.isArray(p["cameraIds"]) ? p["cameraIds"].map(str) : null}
            radio={radio}
            onChange={(cameraIds) => set({ cameraIds: cameraIds ?? undefined })}
          />
        ) : (
          <p className="sub">{t("rules.hc.noSource")}</p>
        )}
      </div>
      <div className="ln ln-sw">
        <div id={`${id}held`}>{t("rules.hc.held")}</div>
        <Switch
          on={held}
          labelId={`${id}held`}
          onChange={() =>
            set(
              held
                ? { heldOnly: undefined, depthSec: undefined }
                : { heldOnly: true, ...(!p["from"] && !p["to"] && { depthSec: DEPTH }) },
            )
          }
        />
      </div>
      {held ? (
        <div className="hc-f">
          <label>{t("rules.hc.what")}</label>
          <div className="hc-seg" role="radiogroup" aria-label={t("rules.hc.what")}>
            {radio("w", !byPeriod, t("rules.hc.oldest"), () =>
              set({ from: undefined, to: undefined, depthSec: DEPTH }),
            )}
            {radio("w", byPeriod, t("rules.hc.period"), () =>
              set({ depthSec: undefined, from: new Date(Date.now() - DAY).toISOString() }),
            )}
          </div>
        </div>
      ) : (
        <p className="sub">{t("rules.hc.allHint")}</p>
      )}
      {byPeriod ? (
        <div className="hc-row2">
          {when("from")}
          {when("to")}
        </div>
      ) : (
        <div className="hc-f hc-depth">
          <label htmlFor={`${id}depth`}>{t("rules.hc.depth")}</label>
          <input
            id={`${id}depth`}
            type="number"
            min={1}
            max={10080}
            value={Math.round(Number(p["depthSec"]) / 60)}
            onChange={(e) => set({ depthSec: Math.min(10080, Math.max(1, Number(e.target.value) || 1)) * 60 })}
          />
          <small className="sub">{t("rules.hc.depthHint")}</small>
        </div>
      )}
      {to && (
        <div>
          <Button small onClick={() => onAdd({ ...step, params: without(p, "sourceId", "cameraIds") })}>
            <Icon name="plus" />
            {t("rules.hc.add")}
          </Button>
          <small className="sub">{t("rules.hc.addHint")}</small>
        </div>
      )}
      <FailRule to={to} source={source} words={words} selfId={selfId} content={content} />
    </div>
  );
}

/** Граница периода. Год пишут по цифре: недописанное время остаётся в поле, в правило идёт только целое. */
function WhenInput({ id, value, onChange }: { id: string; value: string; onChange: (at: string | undefined) => void }) {
  const [half, setHalf] = useState<string | null>(null);
  return (
    <input
      id={id}
      type="datetime-local"
      value={half ?? (value ? localInput(Date.parse(value)) : "")}
      onChange={(e) => {
        const text = e.target.value;
        const at = inputMs(text);
        const whole = !text || !Number.isNaN(at);
        setHalf(whole ? null : text);
        if (whole) onChange(text ? new Date(at).toISOString() : undefined);
      }}
      onBlur={() => setHalf(null)}
    />
  );
}
