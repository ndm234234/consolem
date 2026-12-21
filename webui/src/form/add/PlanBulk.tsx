import { compareText } from "../../core/i18n/compare";
import { useId, useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Combo } from "../../ui/Combo";
import { toast } from "../../ui/toasts";
import { PasswordInput } from "../PasswordInput";
import { badId, badIp, bulkRows, ipSkip, NAMES, NO_BULK, NONE, type Bulk } from "./bulk";
import { hasField, isCamera, modelSchema, modelsOf, RECORD, vendorsOf } from "./device";
import { badGeo, GEO } from "./issues";
import { editRows, useAdd, type PlanRow } from "./store";
import type { Facts } from "./useFacts";

export type BulkStart = "login" | "archive";
interface Props {
  rows: readonly PlanRow[];
  facts: Facts;
  /** Поле, с которого начать */
  start: BulkStart | null;
  onDone: () => void;
  onClose: () => void;
}
/** Задать одно и то же отмеченным строкам плана. Пустое поле ничего не меняет. */
export function PlanBulk({ rows, facts, start, onDone, onClose }: Props) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const plan = useAdd((s) => s.rows);
  const id = useId();
  const [bulk, setBulk] = useState<Bulk>(NO_BULK);
  const [left, setLeft] = useState<readonly string[]>([]);
  const put = (change: Partial<Bulk>) => setBulk({ ...bulk, ...change });
  const kinds = [...new Set(rows.map((r) => r.device.kind))];
  const kind = (kinds.length === 1 && kinds[0]) || rows.find((r) => isCamera(system, r.device.kind))?.device.kind || "";
  const cameras = rows.filter((r) => isCamera(system, r.device.kind));
  const keep = { value: "", label: t("add.keep") };
  const archives = [
    ...new Map(
      rows
        .flatMap((r) => facts.archiveOptions(bulk.server || r.serverId || facts.firstServer))
        .map((a) => [a.value, a]),
    ).values(),
  ];
  const bad = badId(bulk) || badIp(bulk) || GEO.some((k) => badGeo(k, bulk[k]));
  const reaches = (serverId: string, archive: string) => facts.archives(serverId).some((a) => a.uid === archive);

  const apply = () => {
    const ids = new Set(rows.map((r) => r.id));
    const next = bulkRows(rows, bulk, {
      system,
      reaches,
      busy: new Set(plan.filter((r) => !ids.has(r.id)).map((r) => r.device.identifier)),
      type: (d) => text(system.kinds.get(d.kind)?.label),
    });
    editRows(ids, (row) => next.get(row.id) ?? {});
    const skips = bulk.firstIp ? rows.map((r) => ipSkip({ system }, r)) : [];
    const archive = bulk.archive !== NONE && bulk.archive;
    const notes = [
      ...(["skipIp", "skipOwn", "skipNoIp"] as const).map((k) => [k, skips.filter((s) => s === k).length] as const),
      ["skipGeo", GEO.some((k) => bulk[k]) ? rows.length - cameras.length : 0] as const,
      [
        "skipArchive",
        archive ? cameras.filter((r) => !reaches(bulk.server || r.serverId, archive)).length : 0,
      ] as const,
    ].flatMap(([key, n]) => (n ? [t(`add.bulk.${key}`, { n })] : []));
    toast([t("add.bulkDone", { n: rows.length }), ...notes].join(". "));
    onDone();
  };

  const field = (key: keyof Bulk, control: ReactNode, below?: ReactNode) => (
    <div className="dev-field">
      <label htmlFor={id + key}>{t(`add.f.${key}`)}</label>
      {control}
      {below}
    </div>
  );
  const input = (key: "login" | "firstIp" | "firstId" | (typeof GEO)[number], error: MessageKey | false = false) => {
    const wrong = error && left.includes(key);
    const auto = key === "firstId" && bulk.firstId === NONE;
    return (
      <>
        <input
          id={id + key}
          className={wrong ? "dev-inline-input dev-id-bad" : "dev-inline-input"}
          aria-invalid={wrong ? true : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("add.bulkKeep")}
          value={auto ? t("add.auto") : bulk[key]}
          readOnly={auto}
          autoFocus={start === key}
          onChange={(e) => put({ [key]: e.target.value })}
          onBlur={() => setLeft([...left, key])}
        />
        {key !== "login" && (
          <p className="dev-err" aria-live="polite">
            {wrong && t(error)}
          </p>
        )}
      </>
    );
  };
  const select = (
    key: "server" | "record" | "schedule" | "name",
    none: string,
    options: readonly (readonly [value: string, label: string, off?: boolean])[],
    disabled = false,
  ) =>
    field(
      key,
      <select
        id={id + key}
        className="dev-inline-select"
        value={bulk[key]}
        disabled={disabled}
        onChange={(e) => put({ [key]: e.target.value })}
      >
        <option value="">{none}</option>
        {options.map(([value, label, off]) => (
          <option key={value} value={value} disabled={off}>
            {label}
          </option>
        ))}
      </select>,
    );
  const combo = (
    key: "vendor" | "model" | "archive" | "folder",
    options: readonly { value: string; label: string }[],
  ) => (
    <Combo
      id={id + key}
      className="dev-inline-input"
      free={key === "vendor" || key === "model"}
      first={key !== "model"}
      placeholder={t("add.bulkKeep")}
      value={bulk[key]}
      options={[keep, ...options]}
      autoFocus={start === key}
      onChange={(v) =>
        put({ [key]: v, ...(key === "vendor" && { model: "" }), ...(v === NONE && { record: "", schedule: "" }) })
      }
    />
  );
  const plain = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));
  const noArchive = bulk.archive === NONE;
  return (
    <div className="plan-bulk" role="group" aria-label={t("add.bulk")}>
      <div className="plan-bulk-hd">
        <b>{t("add.bulkTitle", { n: rows.length })}</b>
        <span className="sub">{t("add.bulkAbout")}</span>
      </div>
      <div className="plan-bulk-body">
        <Group title="add.bulk.connection">
          {field("login", input("login"))}
          {field(
            "password",
            <PasswordInput
              id={id + "password"}
              className="dev-inline-input dev-pass-input"
              value={bulk.password}
              onChange={(password) => put({ password })}
            />,
          )}
          {field("vendor", combo("vendor", plain(vendorsOf(system, kind).sort((a, b) => compareText(a, b)))))}
          {field(
            "model",
            bulk.vendor ? (
              combo("model", plain(modelsOf(system, kind, bulk.vendor)))
            ) : (
              <select id={id + "model"} className="dev-inline-select" disabled>
                <option>{t("add.bulkVendorFirst")}</option>
              </select>
            ),
          )}
          {field(
            "firstIp",
            input("firstIp", badIp(bulk) && "add.err.ipFilter"),
            <p className="sub">{t("add.bulk.ipAbout")}</p>,
          )}
          {select(
            "server",
            t("add.bulkKeep"),
            facts.servers.map(({ uid, name }) => {
              const off = facts.offline.has(uid);
              return [uid, off ? t("add.serverOff", { name }) : name, off] as const;
            }),
          )}
        </Group>
        <Group title="add.bulk.name">
          {select(
            "name",
            t("add.keep"),
            NAMES.map((n) => [n, t(`add.name.${n}`)] as const),
          )}
          {field(
            "firstId",
            input("firstId", badId(bulk) && "add.bulk.idBad"),
            <p className="sub">
              {t("add.bulk.idAbout")}{" "}
              <button
                type="button"
                className="lk lk-act"
                onClick={() => put({ firstId: bulk.firstId === NONE ? "" : NONE })}
              >
                {t(bulk.firstId === NONE ? "add.bulkKeep" : "add.auto")}
              </button>
            </p>,
          )}
        </Group>
        {cameras.length > 0 && (
          <Group title="add.bulk.record">
            {system.allows("ARCHIVES_SETUP") && (
              <>
                {field("archive", combo("archive", [{ value: NONE, label: t("add.notSet") }, ...archives]))}
                {select(
                  "record",
                  t("add.keep"),
                  // «none» хранилища не снимает: без записи — «Не задан» в хранилище
                  RECORD.map((m) => [m, t(m === "none" ? "scam.byRule" : `add.record.${m}`)] as const),
                  noArchive,
                )}
                {facts.schedules.length
                  ? select(
                      "schedule",
                      t("add.bulkKeep"),
                      facts.schedules.map((s) => [s.id, s.name] as const),
                      noArchive,
                    )
                  : field("schedule", <p className="sub rec-sched-none">{t("add.noSchedules")}</p>)}
              </>
            )}
            {field("folder", combo("folder", [{ value: NONE, label: t("add.byDefault") }, ...facts.folders]))}
          </Group>
        )}
        {rows.some((r) => hasField(modelSchema(system, r.device), "lat")) && cameras.length > 0 && (
          <Group title="add.bulk.geo">
            {GEO.map((k) => (
              <div key={k} style={{ display: "contents" }}>
                {field(k, input(k, badGeo(k, bulk[k]) && `add.err.${k}`))}
              </div>
            ))}
          </Group>
        )}
        {!cameras.length && <p className="sub plan-bulk-note">{t("add.bulk.noCameras")}</p>}
      </div>
      <div className="plan-bulk-ft">
        <Button small onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button small primary disabled={bad || Object.values(bulk).every((v) => v === "")} onClick={apply}>
          {t("add.bulkGo", { n: rows.length })}
        </Button>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: MessageKey; children: ReactNode }) {
  const t = useT();
  return (
    <div className="plan-bulk-g">
      <div className="plan-bulk-gh">{t(title)}</div>
      <div className="plan-bulk-grid">{children}</div>
    </div>
  );
}
