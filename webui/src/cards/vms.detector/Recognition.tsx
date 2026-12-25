import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { childrenQuery, unitQuery } from "../../core/units/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { serverDetectors } from "../../form/service/kinds";
import { openToServer } from "../../form/service/wizard";
import { RECOGNIZER } from "../../form/service/recognizer";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import type { Settings } from "../../form/detectors/family";
import { Help, Section, SwitchRow } from "../../form/detectors/rows";
import { useNames } from "../../form/RefField";
import { serverOf } from "./MainFields";

interface Props {
  unit: Unit;
  camera: Unit | null;
  settings: Settings;
}
/** Кто распознаёт лица: детектор или внешний сервер; собирать ли биометрию (профиль 1.17). */
export function Recognition({ unit, camera, settings: { values, has, set, open } }: Props) {
  const t = useT();
  const id = useId();
  const server = serverOf(unit, camera);
  const { data } = useQuery({ ...childrenQuery(server ?? ""), enabled: server !== null });
  const system = useSystem();
  const host = useQuery({ ...unitQuery(server ?? ""), enabled: server !== null }).data;
  // Распознавателя нужного сервера ещё нет: мастер «Добавить на сервер» открывается с сервером этого детектора
  const canAdd = !!host && serverDetectors(system).includes(RECOGNIZER);
  const now = typeof values["externalRecognizer"] === "string" ? values["externalRecognizer"] : "";
  const names = useNames(now ? [now] : []);
  // Как в старой: без поля «Биометрические данные» в профиле переключателя нет; нет значения — включено
  const bio = has("biometricData") && (
    <SwitchRow
      label={t("det.bio")}
      help={t("det.bio.help")}
      on={values["biometricData"] !== false}
      apart
      disabled={!open("biometricData")}
      onChange={(on) => set("biometricData", on, true)}
    />
  );
  if (!has("externalRecognizer")) return bio ? <Section title={t("det.recognition")}>{bio}</Section> : null;
  const list = (data ?? []).filter((u) => u.kind === "recognizer.ext");
  return (
    <Section title={t("det.recognition")}>
      <div className="dw-f">
        <label htmlFor={id}>{t("det.rec.label")}</label>
        <select
          id={id}
          value={now}
          disabled={!open("externalRecognizer")}
          onChange={(e) => set("externalRecognizer", e.target.value || null)}
        >
          <option value="">{t("det.rec.own")}</option>
          {list.map((u) => (
            <option key={u.uid} value={u.uid}>
              {u.name}
            </option>
          ))}
          {now && !list.some((u) => u.uid === now) && <option value={now}>{names.get(now) ?? now}</option>}
        </select>
        <Help>{t(list.length ? "det.rec.help" : "det.rec.none")}</Help>
        {canAdd && (
          <Button small className="dw-rec-add" style={{ marginBlockStart: 6 }} onClick={() => openToServer(host)}>
            <Icon name="plus" size={14} />
            {t("det.rec.add")}
          </Button>
        )}
      </div>
      {now && has("sendFaceImages") && (
        <SwitchRow
          label={t("det.rec.images")}
          help={t("det.rec.imagesHelp")}
          on={values["sendFaceImages"] === true}
          disabled={!open("sendFaceImages")}
          onChange={(on) => set("sendFaceImages", on)}
        />
      )}
      {bio}
    </Section>
  );
}
