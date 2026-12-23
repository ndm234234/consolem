import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { runUnitAction } from "../../core/api/gen/contract";
import type { ActionDescriptor, Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { canDelete } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { useRunAction } from "../../form/Commands";
import { archiveSpec } from "../../form/storage/archive";
import { volumeName } from "../../form/storage/volume";
import { LeftRows } from "../../form/storage/DiskLeft";
import { placeOf, useDiskRecords } from "../../form/storage/useVolumes";
import { checkSpec } from "../../form/storage/checkSpec";
import { draftValues } from "../../form/useUnitSchema";
import { DeleteDialog } from "../../tree/DeleteDialog";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import "../../form/storage/volume.css";

interface Props {
  unit: Unit;
  archive: Unit;
  /** Единственный том хранилища */
  last: boolean;
}
export function VolumeActions({ unit, archive, last }: Props) {
  const t = useT();
  const system = useSystem();
  const [removing, setRemoving] = useState(false);
  const spec = archiveSpec(system, archive.kind);
  const format = system.kinds.get(unit.kind)?.actions?.find((a) => a.id === "format");
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBlockStart: 10 }}>
      {spec.address === "disk" && unit.properties["mode"] === "part" && format && system.can("runUnitAction") && (
        <Format unit={unit} archive={archive} action={format} />
      )}
      {spec.check && system.can("runUnitAction") && <Check unit={unit} archive={archive} />}
      {canDelete(system, unit.kind) && (
        <Button small disabled={last} title={last ? t("vol.last") : undefined} onClick={() => setRemoving(true)}>
          {t("vol.delete")}
        </Button>
      )}
      {removing && <DeleteDialog ids={[unit.uid]} onClose={() => setRemoving(false)} />}
    </div>
  );
}

function Format({ unit, archive, action }: { unit: Unit; archive: Unit; action: ActionDescriptor }) {
  const t = useT();
  const system = useSystem();
  const disk = String(unit.properties["disk"]);
  const run = useRunAction(unit, {
    done: t("vol.format.done"),
    failed: (reason) => t("vol.format.failed", { disk, reason }),
  });
  const [asking, setAsking] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const agree = useRef<HTMLInputElement>(null);
  const agreeId = useId();
  const [busy, setBusy] = useState(false);
  const { data: server } = useQuery({ ...unitQuery(archive.parentId ?? ""), enabled: archive.parentId !== null });
  const why =
    busy || unit.properties["state"] === "format"
      ? t("vol.format.busy")
      : server?.status?.link === "offline"
        ? t("vol.format.offline")
        : undefined;
  // Раздел ещё не форматировали: на диске могли остаться записи хранилища, которого в системе уже нет
  const unformatted = asking && unit.properties["state"] === "unfmt";
  const { left, searching, unknown } = useDiskRecords(placeOf(system, archive), unformatted ? disk : null);
  const start = async () => {
    setBusy(true);
    await run(action, {});
    setBusy(false);
  };
  return (
    <>
      <Button
        small
        disabled={why !== undefined}
        title={why}
        onClick={() => {
          setAgreed(false);
          setAsking(true);
        }}
      >
        {t("vol.format")}
      </Button>
      {asking && (
        <Confirm
          title={t("vol.format.title")}
          action={t("vol.format.do")}
          danger
          off={searching ? t("stor.found.searching") : agreed ? undefined : t("vol.format.agreeFirst")}
          focus={agree}
          onConfirm={() => void start()}
          onClose={() => setAsking(false)}
        >
          <p>{t("vol.format.text", { disk, name: archive.name })}</p>
          <p className="sub">{t("vol.format.lost")}</p>
          {searching && <p className="sub">{t("stor.found.searching")}</p>}
          {left.length > 0 && (
            <div className="nt err vol-left-note">
              <div>{t("vol.format.left", { disk })}</div>
              <LeftRows left={left} />
            </div>
          )}
          {unknown && <p className="nt err">{t("vol.format.unknown", { disk })}</p>}
          <label className="vol-agree" htmlFor={agreeId}>
            <input
              ref={agree}
              id={agreeId}
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            {t("vol.format.agree", { disk })}
          </label>
        </Confirm>
      )}
    </>
  );
}

/** Проверить, пускает ли NAS или облако с этими параметрами, — вместе с правками, которые ещё не применили. */
function Check({ unit, archive }: { unit: Unit; archive: Unit }) {
  const t = useT();
  const system = useSystem();
  const problemText = useProblemText();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const [busy, setBusy] = useState(false);
  const place = placeOf(system, archive);
  const onBucket = place.address === "bucket";
  const check = async () => {
    setBusy(true);
    try {
      const props = draftValues(unit, draft);
      const answer = await runUnitAction(archive.uid, "check", {
        params: {
          provider: place.provider,
          volume: checkSpec(system, archive.kind, { name: volumeName(place, props), ...props }),
        },
      });
      const { ok, code } = ("result" in answer ? answer.result : {}) as { ok?: boolean; code?: string };
      toast(ok ? t(onBucket ? "stor.checked.bucket" : "stor.checked.nas") : problemText({ code: code ?? "" }));
    } catch (e) {
      toast(problemText(e));
    }
    setBusy(false);
  };
  return (
    <Button small busy={busy} onClick={() => void check()}>
      {t(onBucket ? "stor.check.bucket" : "stor.check.nas")}
    </Button>
  );
}
