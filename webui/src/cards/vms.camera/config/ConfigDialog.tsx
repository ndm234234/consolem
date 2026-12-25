import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { canEditField } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { asFields } from "../../../form/schema";
import { useValueText } from "../../../form/useValueText";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { SEND_PATH, type SendMode } from "../sendMode";
import { streamValueText } from "../streams/plan";
import { useCameraParts } from "../useChildren";
import { configRows, type ConfigRow, type Reported } from "./configRows";
import type { Command } from "./command";
import { noteCommand } from "./ConfigNote";

interface Props {
  unit: Unit;
  mode: SendMode;
  command: Command;
  reported: Reported;
  onClose: () => void;
}
/** Окно «Параметр — Сейчас — Станет»; «Добавить в план» кладёт значения в черновик. */
export function ConfigDialog({ unit, mode, command, reported, onClose }: Props) {
  const t = useT();
  const text = useText();
  const valueText = useValueText();
  const system = useSystem();
  const { kinds } = system;
  const drafts = useDrafts((s) => s.drafts);
  const parts = useCameraParts(unit.uid);
  if (!parts) return null;
  const reset = command === "defaults";
  const { streams } = parts;
  const schemaOf = (kind: string | undefined) => asFields(kinds.get(kind ?? "")?.schema);
  const rows = configRows(unit, schemaOf(unit.kind), streams, schemaOf(streams[0]?.kind), drafts, reported);
  const turnOn = reset && !mode.on && canEditField(system, unit, "streamsMode");
  const total = rows.length + (turnOn ? 1 : 0);
  const label = ({ unit: of, path, field }: ConfigRow) => {
    const name = text(field["x-label"]) || path[1];
    return `${of === unit ? text(field["x-ui-group"]) : `«${of.name}»`}: ${name ?? ""}`;
  };
  const add = () => {
    if (turnOn) editUnit(unit, SEND_PATH, "console");
    for (const { unit: of, path, to } of rows) editUnit(of, path, to);
    noteCommand(unit.uid, { command, rows: turnOn ? [...rows, { unit, path: SEND_PATH, to: "console" }] : rows });
    toast(t(reset ? "cam.cfg.resetAdded" : "cam.cfg.loadAdded"));
    onClose();
  };
  // Значения потоков — словами плана потока, как в старой: «12 к/с», «постоянный»
  const shownValue = ({ unit: of, path, field }: ConfigRow, value: unknown) =>
    (of !== unit && streamValueText(path[1] ?? "", value, t)) || valueText(field, value);
  const get = (name: string) => valueText({}, shown(unit, drafts[unit.uid], ["properties", name]) ?? "");
  return (
    <Dialog
      wide
      title={t(reset ? "cam.cfg.resetTitle" : "cam.cfg.loadTitle", { name: unit.name })}
      onClose={onClose}
      foot={
        total ? (
          <>
            <Button onClick={onClose}>{t("common.undo")}</Button>
            <Button primary onClick={add}>
              {t("cam.cfg.add", { n: total })}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>{t("common.close")}</Button>
        )
      }
    >
      <p>
        {reset ? t("cam.cfg.resetIntro", { model: `${get("vendor")} ${get("model")}`.trim() }) : t("cam.cfg.loadIntro")}
      </p>
      {total ? (
        <table className="bk-table cam-act-tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>{t("plan.param")}</th>
              <th>{t(reset ? "cam.cfg.now" : "cam.cfg.inConsole")}</th>
              <th>{t(reset ? "cam.cfg.will" : "cam.cfg.onCamera")}</th>
            </tr>
          </thead>
          <tbody>
            {turnOn && <Line no={1} label={t("cam.send")} from={t("common.off")} to={t("common.on")} />}
            {rows.map((r, i) => (
              <Line
                key={`${r.unit.uid}${r.path.join("/")}`}
                no={i + (turnOn ? 2 : 1)}
                label={label(r)}
                from={shownValue(r, r.from ?? r.field.default)}
                to={shownValue(r, r.to)}
              />
            ))}
          </tbody>
        </table>
      ) : (
        <div className="nt">
          <Icon name="check" /> {t(reset ? "cam.cfg.resetSame" : "cam.cfg.loadSame")}
        </div>
      )}
      {turnOn && (
        <div className="nt">
          <Icon name="triangle-alert" /> {t("cam.cfg.turnOn")}
        </div>
      )}
      {reset && total > 0 && (
        <div className="nt bk-warn">
          <Icon name="triangle-alert" /> {t("cam.cfg.restart")}
        </div>
      )}
      <p className="sub">{t("cam.cfg.keeps")}</p>
      {total > 0 && <p className="sub">{t(reset ? "cam.cfg.resetWhen" : "cam.cfg.loadWhen")}</p>}
    </Dialog>
  );
}

function Line({ no, label, from, to }: { no: number; label: string; from: string; to: string }) {
  return (
    <tr>
      <td className="bk-num">{no}</td>
      <td>{label}</td>
      <td className="bk-note">{from}</td>
      <td>
        <b>{to}</b>
      </td>
    </tr>
  );
}
