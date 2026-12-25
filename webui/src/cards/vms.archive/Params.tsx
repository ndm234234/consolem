import { useQuery } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { unitsQuery } from "../../core/units/lists";
import { archiveSpec, canEncrypt, noCameras, useArchiveWords } from "../../form/storage/archive";
import { factsOf } from "../../form/storage/archiveFacts";
import { ColorField } from "../../form/storage/ColorField";
import { Closed, FailoverNote } from "../../form/storage/Closed";
import { hasColorField } from "../../form/storage/colors";
import { Choice, Fixed, Input } from "../../form/storage/inputs";
import { useSizeText } from "../../form/storage/size";
import { useArchiveState } from "../../form/storage/useArchiveState";
import { SwitchRow, SwitchRows } from "../../form/storage/SwitchRow";
import { UnitLink } from "../../form/storage/UnitLink";
import { Refusals, useEdits } from "../../form/storage/useEdits";
import { useModeOptions } from "../../form/storage/useModeOptions";
import { useNames } from "../../form/RefField";
import { Icon } from "../../ui/Icon";
import { Tiles } from "../../ui/Tiles";
import { Card } from "../../ui/Card";
import { useFocusable } from "../../ui/fieldFocus";

/** Параметры хранилища. */
export function Params({ unit, volumes }: { unit: Unit; volumes: readonly Unit[] }) {
  const t = useT();
  const system = useSystem();
  const sizeText = useSizeText();
  const state = useArchiveState();
  const go = useNav((s) => s.go);
  const { kindFull } = useArchiveWords();
  const edits = useEdits(unit);
  const nameFocus = useFocusable(unit.uid, ["name"]);
  const spec = archiveSpec(system, unit.kind);
  const modes = useModeOptions(spec);
  const cameras = useQuery(unitsQuery({ implements: "vms.camera/1", archiveId: unit.uid })).data;
  const facts = factsOf(unit, volumes);
  const stateText = state(facts);
  const { storage, provider } = unit.properties;
  const type = spec.address === "bucket" ? "bucket" : storage === "object" ? "object" : "block";
  const canAdmit = spec.admits && !spec.serverWide && !noCameras(spec);
  const closed = edits.get("admits") === false;
  const encrypts = spec.encryption && system.feature("archiveEncryption");
  const mayEncrypt = canEncrypt(spec, storage);
  const mode = edits.get("recordMode");
  const server = useNames(unit.parentId === null ? [] : [unit.parentId]).get(unit.parentId ?? "") ?? "—";
  const hints = [
    canAdmit && closed && t("arc.closed"),
    encrypts && t(mayEncrypt ? "arc.encrypt.on" : "arc.encrypt.no"),
  ].filter(Boolean);
  return (
    <>
      <Card title={t("arc.params")}>
        <Refusals unit={unit} />
        <Owner unit={unit} />
        {facts.failover && <FailoverNote />}
        <Closed on={facts.failover}>
          <div className="g" style={{ marginBlockStart: 10 }}>
            <Input
              label="card.name"
              field="name"
              value={edits.name}
              disabled={!edits.canName}
              onChange={edits.rename}
              focus={nameFocus}
            />
            <Input
              label="arc.days"
              field="retentionDays"
              hint="rec.retentionHint"
              type="number"
              value={edits.get("retentionDays")}
              disabled={!edits.can("retentionDays")}
              onChange={(v) => {
                // Пустое поле и число меньше нуля — не «без ограничения»
                const days = Math.round(Number(v));
                if (v.trim() !== "" && days >= 0) edits.set("retentionDays", days);
              }}
            />
            <Fixed label="arc.kind" value={kindFull(unit.kind, provider)} />
            <Fixed label="arc.storage" hint="arc.storage.hint" value={t(`arc.storage.${type}`)} />
            {spec.archiveModes.length > 0 && (
              <Choice
                label="arc.mode"
                field="recordMode"
                hint={mode ? undefined : "arc.mode.autoHint"}
                value={typeof mode === "string" ? mode : ""}
                disabled={!edits.can("recordMode")}
                options={modes}
                onChange={(v) => edits.set("recordMode", v || undefined)}
              />
            )}
            {hasColorField(system, unit.kind) && (
              <ColorField
                value={edits.get("color")}
                saved={unit.properties["color"]}
                disabled={!edits.can("color")}
                onChange={(color) => edits.set("color", color)}
              />
            )}
          </div>
          {spec.serverWide && <div className="nt">{t("arc.serverWide")}</div>}
          <SwitchRows>
            {canAdmit && (
              <SwitchRow
                label="arc.admits"
                field="admits"
                on={!closed}
                disabled={!edits.can("admits")}
                onChange={(on) => edits.set("admits", on && unit.properties["admits"] === undefined ? undefined : on)}
              />
            )}
            {encrypts && (
              <SwitchRow
                label="arc.encrypt"
                field="encrypted"
                on={edits.get("encrypted") === true && mayEncrypt}
                disabled={!mayEncrypt || !edits.can("encrypted")}
                onChange={(on) => edits.set("encrypted", on)}
              />
            )}
          </SwitchRows>
          {hints.length > 0 && <p className="sub">{hints.join(" ")}</p>}
        </Closed>
        <div className="arc-tiles" style={{ marginBlockStart: 10 }}>
          <Tiles
            items={[
              {
                id: "cams",
                label: t("arc.tile.cams"),
                value: cameras?.length ?? "…",
                onOpen: spec.recordModes.length
                  ? () => go({ app: "hw", node: unit.uid, tab: "cams" }, { link: true })
                  : undefined,
              },
              { id: "vols", label: t("arc.tile.volumes"), value: facts.volumes },
              { id: "size", label: t("arc.tile.size"), value: sizeText(facts.sizeBytes) },
              ...(facts.used === null
                ? []
                : [
                    {
                      id: "used",
                      label: t("arc.tile.used"),
                      value:
                        facts.usedBytes === null
                          ? t("arc.used.percent", { n: facts.used })
                          : t(facts.approx ? "arc.used.approx" : "arc.used.exact", {
                              n: facts.used,
                              // Число и единица — на одной строке
                              size: sizeText(facts.usedBytes).replaceAll(" ", "\u00a0"),
                            }),
                      words: facts.usedBytes !== null,
                    },
                  ]),
              ...(facts.protectedBytes === null
                ? []
                : [{ id: "protected", label: t("arc.tile.protected"), value: sizeText(facts.protectedBytes) }]),
              ...(stateText === null ? [] : [{ id: "state", label: t("vol.state"), value: stateText, words: true }]),
            ]}
          />
        </div>
        <p className="sub" style={{ marginBlockStart: 10 }}>
          {unit.parentId === null ? (
            t("arc.note.domain")
          ) : (
            <>
              <FormattedMessage id="arc.note.ofServer" values={{ name: <b>{server}</b> }} />
              {spec.recordModes.some((m) => m !== "backup") && ` ${t("arc.note.server")}`}
            </>
          )}
        </p>
      </Card>
      {facts.noWrite && (
        <div className="nt bk-warn">
          <Icon name="triangle-alert" /> {t("arc.noWrite")}
        </div>
      )}
    </>
  );
}

function Owner({ unit: { parentId, domainId } }: { unit: Unit }) {
  const t = useT();
  const owner = parentId ?? domainId ?? null;
  const name = useNames(owner === null ? [] : [owner]).get(owner ?? "") ?? "—";
  if (owner === null) return null;
  return (
    <div className={parentId === null ? "nt" : "nt ok"}>
      {t(parentId === null ? "arc.ofDomain" : "arc.ofServer")} <UnitLink uid={owner}>{name}</UnitLink>
      {parentId === null && <> {t("arc.ofDomain.note")}</>}
    </div>
  );
}
