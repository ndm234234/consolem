import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import { deleteUnitPreset, putUnitPreset } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { scheduleDelete, usePending } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitKey } from "../../../core/units/queries";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { freePreset, readPresets, type Preset } from "./tours";

const MANY = 255;

/** Запрос пресета: ответ — камера целиком. true — принят. */
function useSave(uid: string) {
  const client = useQueryClient();
  const problemText = useProblemText();
  return async (call: () => Promise<Unit>) => {
    try {
      client.setQueryData(unitKey(uid), await call());
      return true;
    } catch (e) {
      toast(problemText(e));
      return false;
    }
  };
}

/** Пресеты камеры: записываются сразу, без плана. */
export function Presets({ unit, off, nat }: { unit: Unit; off: boolean; nat: boolean }) {
  const t = useT();
  const save = useSave(unit.uid);
  const { can } = useSystem();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const presets = readPresets(unit.properties["presets"]);
  const free = freePreset(presets, Number(unit.properties["presetMax"]) || MANY);
  const remember = async () => {
    if (free === null || busy) return;
    const title = name.trim();
    setBusy(true);
    if (await save(() => putUnitPreset(unit.uid, free, {}))) {
      if (title) await save(() => putUnitPreset(unit.uid, free, { name: title }));
      setName("");
      toast(title ? t("cam.ptz.savedNamed", { n: free, name: title }) : t("cam.ptz.saved", { n: free }));
    }
    setBusy(false);
  };
  return (
    <>
      {nat && <p className="sub cv-nat">{t("cam.ptz.natPresets")}</p>}
      {presets.length ? (
        <ul className="cv-pl">
          {presets.map((p) => (
            <PresetRow key={p.n} unit={unit} preset={p} off={off} nat={nat} />
          ))}
        </ul>
      ) : (
        <p className="sub cv-pl-empty">{t("cam.ptz.noPresets")}</p>
      )}
      {can("putUnitPreset") && (
        <div className="cv-pre-add">
          <input
            value={name}
            placeholder={free === null ? t("cam.ptz.full") : t("cam.ptz.preset", { n: free })}
            aria-label={t("cam.ptz.newName")}
            disabled={off || free === null}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void remember();
            }}
          />
          <Button
            small
            primary
            busy={busy}
            disabled={off || free === null}
            title={t("cam.ptz.rememberHint")}
            onClick={() => void remember()}
          >
            <Icon name="plus" />
            {t("cam.ptz.remember")}
          </Button>
        </div>
      )}
    </>
  );
}

function PresetRow({ unit, preset, off, nat }: { unit: Unit; preset: Preset; off: boolean; nat: boolean }) {
  const t = useT();
  const { can } = useSystem();
  const save = useSave(unit.uid);
  const [ask, setAsk] = useState<"write" | "remove" | null>(null);
  const intl = useIntl();
  const { n, savedOnDevice, pan, tilt, zoom } = preset;
  const num = (v: number) => intl.formatNumber(v, { maximumFractionDigits: 2 });
  const tip =
    savedOnDevice === false
      ? t("cam.ptz.nameOnly")
      : [
          pan !== undefined &&
            tilt !== undefined &&
            zoom !== undefined &&
            t("cam.ptz.position", { pan: num(pan), tilt: num(tilt), zoom: num(zoom) }),
          savedOnDevice && t("cam.ptz.onDevice"),
        ]
          .filter(Boolean)
          .join(" ") || undefined;
  const name = preset.name || t("cam.ptz.preset", { n });
  const key = `${unit.uid}#${n}`;
  const pending = usePending(key);
  const write = async () => {
    if (await save(() => putUnitPreset(unit.uid, n, {}))) toast(t("cam.ptz.saved", { n }));
  };
  return (
    <li>
      <span
        className="cv-pn"
        style={{ display: "grid", placeItems: "center", cursor: "default", padding: "1px 6px" }}
        data-preset-nopos={savedOnDevice === false ? "" : undefined}
        title={tip}
      >
        {n}
      </span>
      <input
        key={preset.name}
        defaultValue={preset.name}
        placeholder={t("cam.ptz.preset", { n })}
        aria-label={t("cam.ptz.presetName", { n })}
        readOnly={!can("putUnitPreset")}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const { value } = e.target;
          if (value.trim() !== preset.name) void save(() => putUnitPreset(unit.uid, n, { name: value.trim() }));
        }}
      />
      {can("putUnitPreset") && (
        <Button
          small
          className="btn-icon"
          disabled={off}
          aria-label={t("cam.ptz.write", { n })}
          title={t(nat ? "cam.ptz.natWrite" : "cam.ptz.writeHint")}
          onClick={() => {
            // Положения нет — терять нечего
            if (savedOnDevice === false) void write();
            else setAsk("write");
          }}
        >
          <Icon name="crosshair" />
        </Button>
      )}
      {can("deleteUnitPreset") && (
        <Button
          small
          className="btn-icon"
          disabled={pending !== undefined}
          aria-label={t("cam.ptz.remove", { n })}
          title={t("cam.ptz.removeHint")}
          onClick={() => setAsk("remove")}
        >
          <Icon name="trash" />
        </Button>
      )}
      {ask === "write" && (
        <Confirm
          title={t("cam.ptz.writeAsk")}
          action={t("cam.ptz.writeGo")}
          onConfirm={() => void write()}
          onClose={() => setAsk(null)}
        >
          <ul className="bk-del">
            <li>{t("cam.ptz.write1", { name })}</li>
            <li>{t("cam.ptz.write2")}</li>
            <li>{t("cam.ptz.write3")}</li>
          </ul>
        </Confirm>
      )}
      {ask === "remove" && (
        <Confirm
          danger
          count={1}
          title={t("cam.ptz.removeAsk")}
          action={t("cam.ptz.removeGo")}
          onConfirm={() =>
            scheduleDelete([key], t("cam.ptz.presetOf", { name }), () => void save(() => deleteUnitPreset(unit.uid, n)))
          }
          onClose={() => setAsk(null)}
        >
          <ul className="bk-del">
            <li>{t("cam.ptz.remove1", { name })}</li>
            <li>{t("cam.ptz.remove2")}</li>
            <li>{t("cam.ptz.remove3")}</li>
          </ul>
        </Confirm>
      )}
    </li>
  );
}
