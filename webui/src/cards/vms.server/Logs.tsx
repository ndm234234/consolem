import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useIntl } from "react-intl";
import { runUnitAction } from "../../core/api/gen/contract";
import type { Unit, UnitKind } from "../../core/api/gen/contract.schemas";
import { scheduleDelete, usePending } from "../../core/deletion/deletion";
import { addSteps, dropSteps, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { useNow } from "../../core/now";
import { unitKey } from "../../core/units/queries";
import { unitActions } from "../../form/Commands";
import { asFields } from "../../form/schema";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Tiles, type Tile } from "../../ui/Tiles";
import { toast } from "../../ui/toasts";
import { textOf } from "./textOf";
import { uuid } from "../../core/uuid";

const SET = "setLogLevel";
const CLEAR = "clearLogs";
const LEVELS = ["TRACE", "DEBUG", "INFO", "WARN", "ERROR"] as const;
const DAY = 24 * 3600_000;

const actionOf = (kind: UnitKind | undefined, id: string) => kind && unitActions(kind).find((a) => a.id === id);
export const hasLogs = ({ properties }: Unit, kind: UnitKind | undefined) =>
  ["logLevel", "logFiles", "logBytes", "logOldestAt"].some((name) => name in properties) || !!actionOf(kind, CLEAR);

/** Раздел «Журнал сервера»: уровень до перезапуска и очистка. */
export function Logs({ unit }: { unit: Unit }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { kinds, can } = useSystem();
  const kind = kinds.get(unit.kind);
  const offline = unit.status?.link === "offline";
  const level = can("createOperation") && typeof unit.properties["logLevel"] === "string" && actionOf(kind, SET);
  return (
    <>
      {offline && <div className="nt">{t("server.log.offline")}</div>}
      {level && (
        <Level
          unit={unit}
          levels={asFields(level.params).properties?.["level"]?.enum?.map(String) ?? [...LEVELS]}
          offline={offline}
        />
      )}
      <Files unit={unit} offline={offline} canClear={can("runUnitAction") && !!actionOf(kind, CLEAR)} />
      {level && <p className="sub">{t("server.log.how")}</p>}
      <p className="sub">
        {t("server.log.keep")}{" "}
        <button
          type="button"
          className="lk"
          onClick={() => go({ app: "sys", option: "keep.sysLogDays" }, { link: true, domain: unit.domainId })}
        >
          {t("server.log.keepLink")}
        </button>
      </p>
    </>
  );
}

function Level({ unit, levels, offline }: { unit: Unit; levels: readonly string[]; offline: boolean }) {
  const t = useT();
  const id = useId();
  const step = useDrafts((s) => s.steps[unit.uid]?.find((x) => x.item.action === SET));
  const now = String(unit.properties["logLevel"]);
  const base = textOf(unit.properties["logLevelBase"]) || now;
  const planned = step?.item.params?.["level"];
  const value = typeof planned === "string" ? planned : now;
  const known = LEVELS.find((l) => l === value);
  const set = (level: string) => {
    if (step) dropSteps([step]);
    if (level === now) return;
    const item = { uid: unit.uid, action: SET, params: { level } };
    // Было — уровень сейчас; «Отменить» его не вернёт: об этом план говорит под таблицей, как в старой
    addSteps(unit.uid, [
      {
        owner: unit.uid,
        step: 1,
        op: "runUnitAction",
        item,
        label: t("server.log.plan"),
        result: level,
        was: now,
        noUndo: true,
      },
    ]);
  };
  return (
    <>
      {now !== base && (
        <div className="nt" role="status">
          {t("server.log.temporary", { now, base })}
          {(now === "TRACE" || now === "DEBUG") && ` ${t("server.log.grows")}`}{" "}
          {!offline && value !== base && (
            <button type="button" className="lk" onClick={() => set(base)}>
              {t("server.log.back", { base })}
            </button>
          )}
        </div>
      )}
      <div className="g" style={{ marginBlockEnd: 10 }}>
        <div>
          <label htmlFor={id}>{t("server.log.level")}</label>
          <select
            id={id}
            value={value}
            disabled={offline}
            title={offline ? t("tree.lost.server") : undefined}
            onChange={(e) => set(e.target.value)}
          >
            {(levels.includes(value) ? levels : [...levels, value]).map((l) => (
              <option key={l} value={l}>
                {l === base ? t("server.log.after", { level: l }) : l}
              </option>
            ))}
          </select>
          {known && <div className="bk-hint">{t(`server.log.what.${known}`)}</div>}
        </div>
      </div>
    </>
  );
}

function Files({ unit, offline, canClear }: { unit: Unit; offline: boolean; canClear: boolean }) {
  const t = useT();
  const intl = useIntl();
  const now = useNow();
  const client = useQueryClient();
  const problemText = useProblemText();
  const { uid, name, properties } = unit;
  // Отсчёт очистки не делает сам сервер ждущим удаления
  const token = `log:${uid}`;
  const pending = usePending(token);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { logBytes: bytes, logFiles: files, logOldestAt: oldest } = properties;
  const size = (n: number) =>
    n >= 2 ** 30
      ? intl.formatNumber(n / 2 ** 30, { style: "unit", unit: "gigabyte", maximumFractionDigits: 1 })
      : intl.formatNumber(Math.ceil(n / 2 ** 20), { style: "unit", unit: "megabyte" });
  const clear = async () => {
    setBusy(true);
    try {
      const answer = await runUnitAction(uid, CLEAR, { idempotencyKey: uuid(), params: {} });
      const { removed, freedBytes } = "result" in answer ? answer.result : {};
      toast(t("server.log.cleared", { n: Number(removed ?? 0), size: size(Number(freedBytes ?? 0)) }));
    } catch (e) {
      toast(problemText(e));
    } finally {
      setBusy(false);
      void client.invalidateQueries({ queryKey: unitKey(uid) });
    }
  };
  const tiles: Tile[] = [];
  if (typeof bytes === "number")
    tiles.push({ id: "size", label: t("server.log.size"), value: bytes ? size(bytes) : t("server.log.noSize") });
  if (typeof files === "number") tiles.push({ id: "files", label: t("server.log.files"), value: files });
  if (typeof oldest === "string" && files)
    tiles.push({
      id: "oldest",
      label: t("server.log.oldest"),
      value: intl.formatRelativeTime(-Math.max(0, Math.floor((now - Date.parse(oldest)) / DAY)), "day", {
        numeric: "auto",
      }),
    });
  const count = typeof files === "number" ? files : 0;
  return (
    <>
      <Tiles items={tiles} />
      {canClear && (
        <div className="ln" style={{ marginBlock: 10 }}>
          <Button
            small
            busy={busy || pending !== undefined}
            disabled={offline || !count}
            title={offline ? t("tree.lost.server") : count ? undefined : t("server.log.empty")}
            onClick={() => setAsking(true)}
          >
            {t("server.log.clear")}
          </Button>
        </div>
      )}
      {asking && (
        <Confirm
          danger
          title={t("server.log.ask")}
          action={t("common.clear")}
          count={count}
          countText={t("server.log.count")}
          onConfirm={() => scheduleDelete([token], t("server.log.pending", { name }), () => void clear())}
          onClose={() => setAsking(false)}
        >
          <p>{t("server.log.loss", { name, n: count, size: size(typeof bytes === "number" ? bytes : 0) })}</p>
          <p className="sub">{t("server.log.noReturn")}</p>
        </Confirm>
      )}
    </>
  );
}
